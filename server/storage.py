# -*- coding: utf-8 -*-
"""Слой хранения: пользователи, их данные (JSON-документ + версия) и файлы.

Два бэкенда за одним интерфейсом:
- PostgresStorage — продакшен (Railway/Render/VPS), DATABASE_URL=postgres://...
- SQLiteStorage  — локальная разработка и запасной однокомпьютерный режим.

Оптимистичная блокировка: save_user_data сохраняет только если version в базе
совпадает с той, что была при загрузке, — иначе запрос честно повторяется
поверх свежих данных (см. main.py). Это защита от «потерянных обновлений»
при работе с двух устройств одновременно.
"""

import json
import os
import sqlite3
import threading
from pathlib import Path


class SQLiteStorage:
    def __init__(self, path):
        self.path = str(path)
        self._lock = threading.Lock()
        self._init_schema()

    def _connect(self):
        con = sqlite3.connect(self.path)
        con.row_factory = sqlite3.Row
        con.execute("PRAGMA foreign_keys = ON")
        return con

    def _init_schema(self):
        with self._lock, self._connect() as con:
            con.executescript("""
                CREATE TABLE IF NOT EXISTS users (
                    id INTEGER PRIMARY KEY AUTOINCREMENT,
                    login TEXT UNIQUE NOT NULL,
                    pw_hash TEXT NOT NULL,
                    salt TEXT NOT NULL,
                    created TEXT DEFAULT CURRENT_TIMESTAMP);
                CREATE TABLE IF NOT EXISTS user_data (
                    user_id INTEGER PRIMARY KEY REFERENCES users(id) ON DELETE CASCADE,
                    data TEXT NOT NULL,
                    version INTEGER NOT NULL DEFAULT 0,
                    updated_at TEXT DEFAULT CURRENT_TIMESTAMP);
                CREATE TABLE IF NOT EXISTS user_files (
                    id INTEGER PRIMARY KEY AUTOINCREMENT,
                    user_id INTEGER NOT NULL REFERENCES users(id) ON DELETE CASCADE,
                    kind TEXT NOT NULL,
                    name TEXT,
                    mime TEXT,
                    bytes BLOB NOT NULL,
                    created TEXT DEFAULT CURRENT_TIMESTAMP);
                CREATE TABLE IF NOT EXISTS app_meta (
                    key TEXT PRIMARY KEY,
                    value TEXT NOT NULL);
            """)

    def get_meta(self, key):
        with self._connect() as con:
            row = con.execute("SELECT value FROM app_meta WHERE key = ?", (key,)).fetchone()
            return row["value"] if row else None

    def set_meta(self, key, value):
        with self._lock, self._connect() as con:
            con.execute("INSERT OR REPLACE INTO app_meta (key, value) VALUES (?, ?)",
                        (key, value))

    # -- пользователи --

    def create_user(self, login, pw_hash, salt, initial_data):
        with self._lock, self._connect() as con:
            try:
                cur = con.execute(
                    "INSERT INTO users (login, pw_hash, salt) VALUES (?, ?, ?)",
                    (login, pw_hash, salt))
            except sqlite3.IntegrityError:
                return None
            user_id = cur.lastrowid
            con.execute("INSERT INTO user_data (user_id, data, version) VALUES (?, ?, 0)",
                        (user_id, json.dumps(initial_data, ensure_ascii=False)))
            return user_id

    def get_user(self, login):
        with self._connect() as con:
            row = con.execute("SELECT * FROM users WHERE login = ?", (login,)).fetchone()
            return dict(row) if row else None

    # -- данные --

    def load_user_data(self, user_id):
        with self._connect() as con:
            row = con.execute("SELECT data, version FROM user_data WHERE user_id = ?",
                              (user_id,)).fetchone()
            if row is None:
                return None, None
            return json.loads(row["data"]), row["version"]

    def save_user_data(self, user_id, data, expected_version):
        with self._lock, self._connect() as con:
            cur = con.execute(
                "UPDATE user_data SET data = ?, version = version + 1, "
                "updated_at = CURRENT_TIMESTAMP WHERE user_id = ? AND version = ?",
                (json.dumps(data, ensure_ascii=False), user_id, expected_version))
            return cur.rowcount == 1

    # -- файлы --

    def save_file(self, user_id, kind, name, mime, blob):
        with self._lock, self._connect() as con:
            cur = con.execute(
                "INSERT INTO user_files (user_id, kind, name, mime, bytes) "
                "VALUES (?, ?, ?, ?, ?)", (user_id, kind, name, mime, blob))
            return cur.lastrowid

    def get_file(self, user_id, file_id):
        with self._connect() as con:
            row = con.execute(
                "SELECT name, mime, bytes FROM user_files WHERE id = ? AND user_id = ?",
                (file_id, user_id)).fetchone()
            return dict(row) if row else None

    def file_exists(self, user_id, file_id):
        with self._connect() as con:
            row = con.execute("SELECT 1 FROM user_files WHERE id = ? AND user_id = ?",
                              (file_id, user_id)).fetchone()
            return row is not None

    def delete_file(self, user_id, file_id):
        with self._lock, self._connect() as con:
            con.execute("DELETE FROM user_files WHERE id = ? AND user_id = ?",
                        (file_id, user_id))


class PostgresStorage:
    """То же самое поверх PostgreSQL (psycopg3 + пул соединений)."""

    def __init__(self, dsn):
        from psycopg_pool import ConnectionPool
        # Railway/Render дают postgres://, psycopg хочет postgresql://
        if dsn.startswith("postgres://"):
            dsn = "postgresql://" + dsn[len("postgres://"):]
        self.pool = ConnectionPool(dsn, min_size=1, max_size=8, open=True)
        self._init_schema()

    def _init_schema(self):
        with self.pool.connection() as con:
            con.execute("""
                CREATE TABLE IF NOT EXISTS users (
                    id SERIAL PRIMARY KEY,
                    login TEXT UNIQUE NOT NULL,
                    pw_hash TEXT NOT NULL,
                    salt TEXT NOT NULL,
                    created TIMESTAMPTZ DEFAULT now());
            """)
            con.execute("""
                CREATE TABLE IF NOT EXISTS user_data (
                    user_id INT PRIMARY KEY REFERENCES users(id) ON DELETE CASCADE,
                    data JSONB NOT NULL,
                    version INT NOT NULL DEFAULT 0,
                    updated_at TIMESTAMPTZ DEFAULT now());
            """)
            con.execute("""
                CREATE TABLE IF NOT EXISTS user_files (
                    id SERIAL PRIMARY KEY,
                    user_id INT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
                    kind TEXT NOT NULL,
                    name TEXT,
                    mime TEXT,
                    bytes BYTEA NOT NULL,
                    created TIMESTAMPTZ DEFAULT now());
            """)
            con.execute("""
                CREATE TABLE IF NOT EXISTS app_meta (
                    key TEXT PRIMARY KEY,
                    value TEXT NOT NULL);
            """)

    def get_meta(self, key):
        with self.pool.connection() as con:
            row = con.execute("SELECT value FROM app_meta WHERE key = %s", (key,)).fetchone()
            return row[0] if row else None

    def set_meta(self, key, value):
        with self.pool.connection() as con:
            con.execute("INSERT INTO app_meta (key, value) VALUES (%s, %s) "
                        "ON CONFLICT (key) DO UPDATE SET value = EXCLUDED.value",
                        (key, value))

    def create_user(self, login, pw_hash, salt, initial_data):
        with self.pool.connection() as con:
            try:
                row = con.execute(
                    "INSERT INTO users (login, pw_hash, salt) VALUES (%s, %s, %s) "
                    "RETURNING id", (login, pw_hash, salt)).fetchone()
            except Exception:
                return None
            user_id = row[0]
            con.execute("INSERT INTO user_data (user_id, data, version) VALUES (%s, %s, 0)",
                        (user_id, json.dumps(initial_data, ensure_ascii=False)))
            return user_id

    def get_user(self, login):
        with self.pool.connection() as con:
            row = con.execute(
                "SELECT id, login, pw_hash, salt FROM users WHERE login = %s",
                (login,)).fetchone()
            if row is None:
                return None
            return {"id": row[0], "login": row[1], "pw_hash": row[2], "salt": row[3]}

    def load_user_data(self, user_id):
        with self.pool.connection() as con:
            row = con.execute("SELECT data, version FROM user_data WHERE user_id = %s",
                              (user_id,)).fetchone()
            if row is None:
                return None, None
            data = row[0] if isinstance(row[0], dict) else json.loads(row[0])
            return data, row[1]

    def save_user_data(self, user_id, data, expected_version):
        with self.pool.connection() as con:
            cur = con.execute(
                "UPDATE user_data SET data = %s, version = version + 1, "
                "updated_at = now() WHERE user_id = %s AND version = %s",
                (json.dumps(data, ensure_ascii=False), user_id, expected_version))
            return cur.rowcount == 1

    def save_file(self, user_id, kind, name, mime, blob):
        with self.pool.connection() as con:
            row = con.execute(
                "INSERT INTO user_files (user_id, kind, name, mime, bytes) "
                "VALUES (%s, %s, %s, %s, %s) RETURNING id",
                (user_id, kind, name, mime, blob)).fetchone()
            return row[0]

    def get_file(self, user_id, file_id):
        with self.pool.connection() as con:
            row = con.execute(
                "SELECT name, mime, bytes FROM user_files WHERE id = %s AND user_id = %s",
                (file_id, user_id)).fetchone()
            if row is None:
                return None
            return {"name": row[0], "mime": row[1], "bytes": bytes(row[2])}

    def file_exists(self, user_id, file_id):
        with self.pool.connection() as con:
            row = con.execute("SELECT 1 FROM user_files WHERE id = %s AND user_id = %s",
                              (file_id, user_id)).fetchone()
            return row is not None

    def delete_file(self, user_id, file_id):
        with self.pool.connection() as con:
            con.execute("DELETE FROM user_files WHERE id = %s AND user_id = %s",
                        (file_id, user_id))


class UserFiles:
    """Адаптер файлов одного пользователя — то, что получает Api как self.files."""

    def __init__(self, storage, user_id):
        self.storage = storage
        self.user_id = user_id

    @staticmethod
    def _fid(value):
        """id файла из значения в данных; None для пустых и старых строковых путей."""
        return value if isinstance(value, int) else None

    def url(self, value):
        fid = self._fid(value)
        return f"/files/{fid}" if fid is not None else None

    def exists(self, value):
        fid = self._fid(value)
        return fid is not None and self.storage.file_exists(self.user_id, fid)

    def delete(self, value):
        fid = self._fid(value)
        if fid is not None:
            self.storage.delete_file(self.user_id, fid)


def make_storage():
    """Бэкенд по DATABASE_URL: postgres://… -> Postgres, иначе локальный SQLite."""
    dsn = os.environ.get("DATABASE_URL", "").strip()
    if dsn.startswith(("postgres://", "postgresql://")):
        return PostgresStorage(dsn)
    path = os.environ.get("SQLITE_PATH",
                          str(Path(__file__).resolve().parent.parent / "system_web.db"))
    return SQLiteStorage(path)
