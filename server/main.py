# -*- coding: utf-8 -*-
"""Система — веб-сервер: FastAPI поверх той же игровой логики.

Маршруты:
  POST /auth/register, /auth/login, /auth/logout; GET /auth/me
  POST /api/{method}   — диспетчер методов Api (аргументы — JSON-массив)
  POST /upload/{kind}  — загрузка файлов (avatar|cover|photo|music)
  GET  /files/{id}     — отдача файлов пользователя
  /assets, /           — статика (звуки и фронтенд из web/)

Дата «сегодня» берётся из заголовка X-Client-Date (часовой пояс клиента).
Сохранение — с оптимистичной блокировкой и повтором при гонке двух устройств.

Локальный запуск:  python -m uvicorn server.main:app --reload
"""

import datetime
import os
import re
from pathlib import Path

from fastapi import FastAPI, Request, Response, UploadFile, File
from fastapi.responses import JSONResponse
from fastapi.staticfiles import StaticFiles

from . import auth as auth_mod
from . import core
from .api import Api, ensure_settings
from .storage import UserFiles, make_storage

ROOT = Path(__file__).resolve().parent.parent
INVITE_CODE = os.environ.get("INVITE_CODE", "").strip()  # пусто — регистрация открыта
LOGIN_RE = re.compile(r"^[a-zA-Z0-9_.-]{3,32}$")

UPLOAD_KINDS = {
    "avatar": {"mimes": ("image/",), "max": 10 * 2 ** 20},
    "cover":  {"mimes": ("image/",), "max": 10 * 2 ** 20},
    "photo":  {"mimes": ("image/",), "max": 10 * 2 ** 20},
    "music":  {"mimes": ("audio/",), "max": 25 * 2 ** 20},
}

storage = make_storage()
tokens = auth_mod.TokenService(auth_mod.get_secret(storage))

# Белый список эндпоинтов: только публичные методы Api
API_METHODS = frozenset(
    name for name in dir(Api)
    if not name.startswith("_") and callable(getattr(Api, name)))

app = FastAPI(title="Система", docs_url=None, redoc_url=None)


# ---------- помощники ----------

def current_user_id(request: Request):
    token = request.cookies.get(auth_mod.COOKIE_NAME)
    return tokens.verify(token) if token else None


def err(status, message):
    return JSONResponse({"ok": False, "error": message}, status_code=status)


def set_session_cookie(request: Request, response: Response, token: str):
    # Secure — только когда сайт реально за https (на PaaS — за прокси)
    https = (request.headers.get("x-forwarded-proto", request.url.scheme) == "https")
    response.set_cookie(
        auth_mod.COOKIE_NAME, token,
        max_age=auth_mod.TOKEN_TTL_DAYS * 86400,
        httponly=True, samesite="lax", secure=https)


def fresh_user_data(login):
    data = core.ensure_defaults(core.default_data())
    ensure_settings(data)
    data["profile"]["name"] = login
    return data


# ---------- аутентификация ----------

@app.post("/auth/register")
async def register(request: Request):
    body = await request.json()
    login = (body.get("login") or "").strip().lower()
    password = body.get("password") or ""
    if not LOGIN_RE.match(login):
        return err(400, "Логин: 3–32 символа, латиница/цифры/точка/дефис/подчёркивание.")
    if len(password) < 6:
        return err(400, "Пароль — минимум 6 символов.")
    if INVITE_CODE and (body.get("code") or "").strip() != INVITE_CODE:
        return err(403, "Неверный код приглашения.")
    pw_hash, salt = auth_mod.hash_password(password)
    user_id = storage.create_user(login, pw_hash, salt, fresh_user_data(login))
    if user_id is None:
        return err(409, "Такой логин уже занят.")
    resp = JSONResponse({"ok": True, "login": login})
    set_session_cookie(request, resp, tokens.issue(user_id))
    return resp


@app.post("/auth/login")
async def login(request: Request):
    body = await request.json()
    user = storage.get_user((body.get("login") or "").strip().lower())
    if user is None or not auth_mod.verify_password(
            body.get("password") or "", user["salt"], user["pw_hash"]):
        return err(401, "Неверный логин или пароль.")
    resp = JSONResponse({"ok": True, "login": user["login"]})
    set_session_cookie(request, resp, tokens.issue(user["id"]))
    return resp


@app.post("/auth/logout")
async def logout():
    resp = JSONResponse({"ok": True})
    resp.delete_cookie(auth_mod.COOKIE_NAME)
    return resp


@app.get("/auth/me")
async def me(request: Request):
    if current_user_id(request) is None:
        return err(401, "Не авторизован.")
    return {"ok": True}


# ---------- диспетчер API ----------

@app.post("/api/{method}")
async def api_dispatch(method: str, request: Request):
    user_id = current_user_id(request)
    if user_id is None:
        return err(401, "Не авторизован.")
    if method not in API_METHODS:
        return err(404, f"Нет такого метода: {method}")
    try:
        args = await request.json()
    except Exception:
        args = []
    if not isinstance(args, list):
        return err(400, "Аргументы — JSON-массив.")

    # «сегодня» глазами клиента — важно для рутин и дневного бонуса
    client_date = request.headers.get("X-Client-Date", "")
    token = None
    if re.fullmatch(r"\d{4}-\d{2}-\d{2}", client_date):
        try:
            token = core.CLIENT_TODAY.set(datetime.date.fromisoformat(client_date))
        except ValueError:
            token = None

    try:
        # оптимистичная блокировка: при гонке двух устройств повторяем
        # запрос поверх свежих данных, а не затираем чужие изменения
        for _ in range(4):
            data, version = storage.load_user_data(user_id)
            if data is None:
                return err(404, "Данные пользователя не найдены.")
            data = core.ensure_defaults(data)
            ensure_settings(data)
            snapshots_before = set(data.get("snapshots", {}))
            core.take_snapshot(data)
            api = Api(data, UserFiles(storage, user_id))
            if set(data.get("snapshots", {})) != snapshots_before:
                api.dirty = True  # появился дневной снимок — сохранить
            try:
                result = getattr(api, method)(*args)
            except TypeError as e:
                return err(400, f"Неверные аргументы: {e}")
            if not api.dirty:
                return JSONResponse(result)
            if storage.save_user_data(user_id, data, version):
                return JSONResponse(result)
        return err(409, "Не удалось сохранить: слишком много одновременных изменений.")
    finally:
        if token is not None:
            core.CLIENT_TODAY.reset(token)


# ---------- файлы ----------

@app.post("/upload/{kind}")
async def upload(kind: str, request: Request, file: UploadFile = File(...)):
    user_id = current_user_id(request)
    if user_id is None:
        return err(401, "Не авторизован.")
    spec = UPLOAD_KINDS.get(kind)
    if spec is None:
        return err(404, "Неизвестный тип загрузки.")
    mime = file.content_type or "application/octet-stream"
    if not any(mime.startswith(p) for p in spec["mimes"]):
        return err(400, "Неподходящий тип файла.")
    blob = await file.read()
    if len(blob) > spec["max"]:
        return err(413, f"Файл больше лимита ({spec['max'] // 2 ** 20} МБ).")
    if not blob:
        return err(400, "Пустой файл.")
    file_id = storage.save_file(user_id, kind, file.filename, mime, blob)
    # форма ответа совпадает со старыми pick_*: {path, data, name}
    return {"ok": True, "path": file_id, "data": f"/files/{file_id}",
            "name": file.filename}


@app.get("/files/{file_id}")
async def get_file(file_id: int, request: Request):
    user_id = current_user_id(request)
    if user_id is None:
        return err(401, "Не авторизован.")
    f = storage.get_file(user_id, file_id)
    if f is None:
        return err(404, "Файл не найден.")
    return Response(content=f["bytes"], media_type=f["mime"] or "application/octet-stream",
                    headers={"Cache-Control": "private, max-age=86400"})


# ---------- статика ----------

app.mount("/assets", StaticFiles(directory=str(ROOT / "assets")), name="assets")
app.mount("/", StaticFiles(directory=str(ROOT / "web"), html=True), name="web")
