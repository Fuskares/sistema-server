# -*- coding: utf-8 -*-
"""Аутентификация: пароли (scrypt, стандартная библиотека) и подписанные
сессионные токены в HttpOnly-cookie. Никаких внешних зависимостей.

Секрет подписи: env SECRET_KEY, а если не задан — генерируется один раз
и хранится в app_meta, чтобы сессии переживали перезапуск."""

import base64
import hashlib
import hmac
import os
import secrets
import time

TOKEN_TTL_DAYS = 90
COOKIE_NAME = "system_session"


def hash_password(password, salt_hex=None):
    salt_hex = salt_hex or secrets.token_hex(16)
    digest = hashlib.scrypt(password.encode("utf-8"), salt=bytes.fromhex(salt_hex),
                            n=2 ** 14, r=8, p=1, dklen=32)
    return digest.hex(), salt_hex


def verify_password(password, salt_hex, pw_hash_hex):
    digest, _ = hash_password(password, salt_hex)
    return hmac.compare_digest(digest, pw_hash_hex)


def get_secret(storage):
    env = os.environ.get("SECRET_KEY", "").strip()
    if env:
        return env.encode("utf-8")
    stored = storage.get_meta("secret_key")
    if not stored:
        stored = secrets.token_hex(32)
        storage.set_meta("secret_key", stored)
    return stored.encode("utf-8")


class TokenService:
    def __init__(self, secret: bytes):
        self.secret = secret

    def _sign(self, payload: str) -> str:
        return hmac.new(self.secret, payload.encode("utf-8"), hashlib.sha256).hexdigest()

    def issue(self, user_id: int) -> str:
        payload = f"{user_id}.{int(time.time()) + TOKEN_TTL_DAYS * 86400}"
        body = base64.urlsafe_b64encode(payload.encode("utf-8")).decode("ascii")
        return f"{body}.{self._sign(payload)}"

    def verify(self, token: str):
        """user_id либо None. Подпись и срок проверяются, содержимому не доверяем."""
        try:
            body, sig = token.rsplit(".", 1)
            payload = base64.urlsafe_b64decode(body.encode("ascii")).decode("utf-8")
            if not hmac.compare_digest(sig, self._sign(payload)):
                return None
            user_id, expires = payload.split(".")
            if int(expires) < time.time():
                return None
            return int(user_id)
        except Exception:
            return None
