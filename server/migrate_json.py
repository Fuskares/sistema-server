# -*- coding: utf-8 -*-
"""Импорт данных из десктопной версии (system_data.json) в веб-базу.

Создаёт пользователя и переносит его данные; файлы с диска (аватар, обложки,
фото дневника, музыка) загружаются в базу, а пути в данных заменяются на id.

Запуск (из папки проекта):
    python -m server.migrate_json --login vanya --password секрет123 \
        --json system_data.json

Куда импортировать — решает DATABASE_URL (Postgres) или его отсутствие (SQLite).
Для импорта в облачную базу возьми DATABASE_URL из панели Railway/Render:
    set DATABASE_URL=postgresql://...   (Windows)
    export DATABASE_URL=postgresql://... (Linux/Mac)
"""

import argparse
import json
import mimetypes
from pathlib import Path

from . import auth as auth_mod
from . import core
from .api import ensure_settings
from .storage import make_storage


ASSETS_DIR = None  # задаётся из --assets: запасной поиск файлов по имени


def import_file(storage, user_id, kind, path):
    """Файл с диска -> user_files; None, если файла нет.
    Если абсолютный путь из JSON не существует (перенос на другую машину/ОС) —
    ищем файл по имени внутри папки --assets."""
    if not path:
        return None
    p = Path(path)
    if not p.is_file() and ASSETS_DIR is not None:
        # путь с другой машины: пробуем найти по имени файла
        name = path.replace("\\", "/").rsplit("/", 1)[-1]
        found = next(ASSETS_DIR.rglob(name), None)
        if found is not None:
            p = found
    if not p.is_file():
        print(f"  ! файл не найден, пропускаю: {path}")
        return None
    mime = mimetypes.guess_type(p.name)[0] or "application/octet-stream"
    fid = storage.save_file(user_id, kind, p.name, mime, p.read_bytes())
    print(f"  + {kind}: {p.name} -> файл #{fid}")
    return fid


def main():
    ap = argparse.ArgumentParser(description="Импорт system_data.json в веб-базу")
    ap.add_argument("--login", required=True)
    ap.add_argument("--password", required=True)
    ap.add_argument("--json", required=True, help="путь к system_data.json")
    ap.add_argument("--assets", default=None,
                    help="папка assets для поиска картинок/музыки по имени, "
                         "если абсолютные пути из JSON не существуют")
    args = ap.parse_args()

    global ASSETS_DIR
    if args.assets:
        ASSETS_DIR = Path(args.assets)

    raw = json.loads(Path(args.json).read_text(encoding="utf-8"))
    data = core.ensure_defaults(core.migrate_v2_to_v3(core.migrate_legacy_v1(raw)))
    ensure_settings(data)

    storage = make_storage()
    pw_hash, salt = auth_mod.hash_password(args.password)
    user_id = storage.create_user(args.login.strip().lower(), pw_hash, salt, {})
    if user_id is None:
        raise SystemExit(f"Логин «{args.login}» уже занят — выбери другой.")
    print(f"Пользователь #{user_id} ({args.login}) создан.")

    # файлы: пути на диске -> id в базе
    prof = data.get("profile", {})
    prof["avatar_path"] = import_file(storage, user_id, "avatar", prof.get("avatar_path"))

    for item in data.get("library", {}).get("items", []):
        item["cover_path"] = import_file(storage, user_id, "cover", item.get("cover_path"))

    for entry in data.get("diary", {}).values():
        photos = []
        for ph in entry.get("photos", []):
            fid = import_file(storage, user_id, "photo", ph)
            if fid is not None:
                photos.append(fid)
        entry["photos"] = photos

    settings = data.get("settings", {})
    settings["music_path"] = import_file(storage, user_id, "music", settings.get("music_path"))

    _, version = storage.load_user_data(user_id)
    if not storage.save_user_data(user_id, data, version):
        raise SystemExit("Не удалось сохранить данные (гонка версий?)")
    print("Данные перенесены. Можно входить в веб-версию.")


if __name__ == "__main__":
    main()
