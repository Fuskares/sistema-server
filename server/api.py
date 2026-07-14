# -*- coding: utf-8 -*-
"""Система — серверный API поверх той же игровой логики (server/core.py).

Порт класса Api из десктопного app.py:
- вместо записи в файл — dirty-флаг (данные сохраняет слой хранения);
- вместо путей на диске и data-URI — файловый адаптер (id -> /files/{id});
- никаких pywebview-диалогов: файлы приходят через /upload/{kind}.
"""

import calendar as cal_module
import datetime
import re
from pathlib import Path

from . import core

SOUNDS_DIR = Path(__file__).resolve().parent.parent / "assets" / "sounds"

RU_MONTHS = ["Январь", "Февраль", "Март", "Апрель", "Май", "Июнь",
             "Июль", "Август", "Сентябрь", "Октябрь", "Ноябрь", "Декабрь"]

DEFAULT_SETTINGS = {"sound": False, "music_on": False, "music_volume": 0.4, "music_path": None,
                    "pomo_work": 25, "pomo_rest": 5}


def ensure_settings(data):
    s = data.setdefault("settings", {})
    for k, v in DEFAULT_SETTINGS.items():
        s.setdefault(k, v)
    return s


def _parse_duration(value):
    """Оценка длительности в минутах: целое число > 0, иначе None."""
    try:
        v = int(value)
        return v if v > 0 else None
    except (TypeError, ValueError):
        return None


def _parse_window(payload):
    """Временное окно 'HH:MM'–'HH:MM'. Возвращает (start, end, error).
    Пустое окно — это нормально: (None, None, None)."""
    start = (payload.get("time_start") or "").strip()
    end = (payload.get("time_end") or "").strip()
    if not start and not end:
        return None, None, None
    if not (re.fullmatch(r"\d{2}:\d{2}", start) and re.fullmatch(r"\d{2}:\d{2}", end)):
        return None, None, "У временного окна нужны и начало, и конец (например 12:00–13:00)."
    if end <= start:
        return None, None, "Конец временного окна должен быть позже начала."
    return start, end, None


def _decay_label(cfg):
    for preset in core.DECAY_PRESETS.values():
        if (preset["grace"], preset["floor"], preset["rate"]) == \
                (cfg.get("grace"), cfg.get("floor"), cfg.get("rate")):
            return preset["label"]
    if cfg.get("grace") is None:
        return "Не затухает"
    rate = cfg.get("rate")
    rate_txt = f"{rate:g}"
    return f"Своё: льгота {cfg['grace']} дн · пол {cfg['floor']}% · −{rate_txt}%/день"


DEFAULT_FIN_CATEGORIES = {
    "expense": [("Еда", ["Продукты", "Кафе"]), ("Транспорт", []), ("Жильё", []),
                ("Развлечения", []), ("Здоровье", []), ("Прочее", [])],
    "income": [("Работа", []), ("Подработка", []), ("Прочее", [])],
}

MONTHS_SHORT_RU = ["янв", "фев", "мар", "апр", "май", "июн",
                   "июл", "авг", "сен", "окт", "ноя", "дек"]


class Api:
    """Все публичные методы — эндпоинты /api/{имя}. files — адаптер хранилища
    файлов пользователя: save/delete/url (см. server/storage.py)."""

    def __init__(self, data, files):
        self.data = data
        self.files = files
        self.dirty = False
        data.setdefault("projects", [])
        for kind in ("project", "milestone", "projecttask", "fincat", "finsub"):
            data["next_ids"].setdefault(kind, 1)
        if "categories" not in data["finance"]:
            cats = {}
            for kind, defaults in DEFAULT_FIN_CATEGORIES.items():
                cats[kind] = [{"id": core.new_id(data, "fincat"), "name": name,
                               "limit": None,
                               "subs": [{"id": core.new_id(data, "finsub"), "name": s}
                                        for s in subs]}
                              for name, subs in defaults]
            data["finance"]["categories"] = cats

    # ---------- внутренние помощники (не видны фронтенду) ----------

    def _save(self):
        self.dirty = True

    def _cat_name(self, cat_key):
        cat = self.data["categories"].get(cat_key)
        return cat["name"] if cat else "?"

    def _find(self, kind, item_id):
        key = {"routine": "routines", "task": "tasks", "goal": "goals"}[kind]
        return next((x for x in self.data[key] if x["id"] == item_id), None)

    def _award_discipline(self):
        data = self.data
        if core.discipline_bonus_granted_today(data) or not core.all_routines_done_today(data):
            return None
        bonus = core.discipline_bonus_amount(data)
        core.add_xp(data, core.PROTECTED_CATEGORY, "general", bonus)
        data["completions"].append({
            "date": core.today().isoformat(), "type": "discipline_bonus", "ref_id": "daily",
            "category": core.PROTECTED_CATEGORY, "subcategory": "general",
            "xp": bonus,
        })
        return bonus

    def _revoke_discipline(self):
        data = self.data
        if core.all_routines_done_today(data):
            return False
        t = core.today().isoformat()
        entry = next((c for c in data["completions"]
                      if c["date"] == t and c["type"] == "discipline_bonus"), None)
        if entry is None:
            return False
        core.subtract_xp(data, entry["category"], entry["subcategory"], entry["xp"])
        data["completions"].remove(entry)
        return True

    def _completion_base(self, item, kind):
        if kind == "goal":
            return core.GOAL_XP[item["size"]], 1.0
        base = core.DIFFICULTY_XP[item["difficulty"]]
        return base, core.repeat_multiplier(self.data, item["subcategory"])

    def _cat_rank(self, cat_key):
        return core.rank_for_xp(core.category_total(self.data, cat_key))

    # ---------- константы и общее состояние ----------

    def get_constants(self):
        return {
            "difficulty": [{"key": k, "label": core.DIFFICULTY_LABELS[k], "xp": v}
                           for k, v in core.DIFFICULTY_XP.items()],
            "goal_sizes": [{"key": k, "label": core.GOAL_LABELS[k], "xp": v}
                           for k, v in core.GOAL_XP.items()],
            "quality": [{"label": label, "mult": mult} for label, mult in core.QUALITY_MULTIPLIERS],
            "weekdays": core.WEEKDAY_NAMES,
            "moods": [{"val": v, "label": label} for v, label in core.MOOD_LABELS.items()],
            "decay_presets": {k: dict(p) for k, p in core.DECAY_PRESETS.items()},
            "ranks": [[name, thr] for name, thr in core.RANKS],
            "rank_labels": dict(core.RANK_LABELS),
            "protected_key": core.PROTECTED_CATEGORY,
            "project_horizons": {k: dict(v) for k, v in core.PROJECT_HORIZONS.items()},
            "project_statuses": dict(core.PROJECT_STATUS_LABELS),
            "project_colors": ["#5b93ff", "#34d399", "#fbbf24", "#f472b6",
                               "#a78bfa", "#f87171", "#38bdf8", "#fb923c"],
            "project_icons": ["💼", "🎓", "📚", "🚀", "🛠️", "🏋️", "🎨", "🌱", "💡", "🎯"],
        }

    def get_state(self):
        data = self.data
        core.take_snapshot(data)  # при смене суток во время работы — новый снимок
        level, into, step = core.profile_level(data)
        t_iso = core.today().isoformat()

        cats = []
        for cat_key, cat in data["categories"].items():
            value = core.category_total(data, cat_key)
            rank = core.rank_for_xp(value)
            lo, hi = core.prev_threshold(value), core.next_threshold(value)
            pct = 100 if hi == lo else (value - lo) / (hi - lo) * 100
            decaying = False
            for sub_key, sub in cat["subcategories"].items():
                cfg = core.get_decay_cfg(data, cat_key, sub_key)
                _, days = core.effective_value(cfg, sub)
                if cfg["grace"] is not None and days > cfg["grace"]:
                    decaying = True
            peak_rank = core.rank_for_xp(core.category_peak_total(data, cat_key))
            cats.append({
                "key": cat_key, "name": cat["name"], "value": value, "rank": rank,
                "pct": round(pct, 1), "hi": hi, "remain": hi - value,
                "next_rank": core.next_rank_letter(rank), "peak_rank": peak_rank,
                "decaying": decaying, "sub_count": len(cat["subcategories"]),
                "protected": cat_key == core.PROTECTED_CATEGORY,
                "subs": [{"key": sk, "name": s["name"]} for sk, s in cat["subcategories"].items()],
            })

        routines = []
        for r in data["routines"]:
            if not core.routine_active_today(r):
                continue
            routines.append({
                "id": r["id"], "title": r["title"],
                "xp": core.DIFFICULTY_XP[r["difficulty"]],
                "cat_name": self._cat_name(r["category"]),
                "duration": r.get("duration"),
                "time_start": r.get("time_start"), "time_end": r.get("time_end"),
                "done": core.routine_done_today(data, r["id"]),
            })
        # сначала невыполненные; внутри — по времени начала, без окна — в конец
        routines.sort(key=lambda x: (x["done"], x["time_start"] or "99:99"))

        tasks_due, tasks_done, future = [], [], 0
        for t in data["tasks"]:
            row = {"id": t["id"], "title": t["title"], "xp": core.DIFFICULTY_XP[t["difficulty"]],
                   "cat_name": self._cat_name(t["category"]), "due_date": t.get("due_date"),
                   "overdue": bool(t.get("due_date")) and not t["done"] and t["due_date"] < t_iso,
                   "duration": t.get("duration"),
                   "time_start": t.get("time_start"), "time_end": t.get("time_end"),
                   "done": t["done"]}
            if not t["done"] and (not t["due_date"] or t["due_date"] <= t_iso):
                tasks_due.append(row)
            elif t["done"] and t.get("done_date") == t_iso:
                tasks_done.append(row)
            elif not t["done"]:
                future += 1
        tasks_due.sort(key=lambda x: (x["time_start"] or "99:99", x["due_date"] or "9999"))

        goals = []
        for g in data["goals"]:
            done_today = g["done"] and g.get("done_date") == t_iso
            if g["done"] and not done_today:
                continue
            subs = g.get("subtasks") or []
            goals.append({"id": g["id"], "title": g["title"], "xp": core.GOAL_XP[g["size"]],
                          "cat_name": self._cat_name(g["category"]), "done": g["done"],
                          "has_subtasks": bool(subs), "pct": core.goal_progress_pct(g) or 0,
                          "n_done": sum(1 for s in subs if s["done"]), "n_total": len(subs)})
        goals.sort(key=lambda x: x["done"])

        done_r, active_r = core.routines_today_progress(data)
        granted_entry = next((c for c in data["completions"]
                              if c["date"] == t_iso and c["type"] == "discipline_bonus"), None)

        return {
            "today_iso": t_iso,
            "profile": {
                "name": data["profile"]["name"],
                "avatar": self.files.url(data["profile"].get("avatar_path")),
            },
            "level": {"level": level, "into": into, "step": step},
            "balance": core.finance_balance(data),
            "categories": cats,
            "today": {"routines": routines, "tasks_due": tasks_due, "tasks_done": tasks_done,
                      "future_count": future, "goals": goals},
            "daily": {"done": len(done_r), "total": len(active_r),
                      "bonus_granted": granted_entry is not None,
                      "bonus_xp": granted_entry["xp"] if granted_entry
                      else core.discipline_bonus_amount(data)},
            "settings": ensure_settings(data),
        }

    # ---------- выполнение ----------

    def completion_preview(self, kind, item_id):
        item = self._find(kind, item_id)
        if item is None:
            return {"ok": False}
        base, rep = self._completion_base(item, kind)
        options = [{"label": label, "mult": mult, "xp": round(base * mult * rep)}
                   for label, mult in core.QUALITY_MULTIPLIERS]
        return {"ok": True, "title": item["title"], "options": options}

    def complete_item(self, kind, item_id, mult=1.0):
        data = self.data
        item = self._find(kind, item_id)
        if item is None:
            return {"ok": False}
        base, rep = self._completion_base(item, kind)
        rank_before = self._cat_rank(item["category"])
        gained = round(base * mult * rep)
        core.add_xp(data, item["category"], item["subcategory"], gained)
        data["completions"].append({
            "date": core.today().isoformat(), "type": kind, "ref_id": item["id"],
            "category": item["category"], "subcategory": item["subcategory"], "xp": gained,
        })
        if kind in ("task", "goal"):
            item["done"] = True
            item["done_date"] = core.today().isoformat()
        discipline = None
        if kind == "routine":
            awarded = self._award_discipline()
            if awarded:
                discipline = {"xp": awarded}
        self._save()
        rank_after = self._cat_rank(item["category"])
        return {"ok": True, "gained": gained, "cat_name": self._cat_name(item["category"]),
                "rank_up": rank_after != rank_before,
                "rank_before": rank_before, "rank_after": rank_after,
                "discipline": discipline}

    def undo_item(self, kind, item_id):
        data = self.data
        item = self._find(kind, item_id)
        if item is None:
            return {"ok": False}
        t_iso = core.today().isoformat()
        entry = next((c for c in data["completions"]
                      if c["date"] == t_iso and c["type"] == kind and c["ref_id"] == item_id), None)
        if entry is None:
            return {"ok": False}
        core.subtract_xp(data, entry["category"], entry["subcategory"], entry["xp"])
        data["completions"].remove(entry)
        if kind in ("task", "goal"):
            item["done"] = False
            item["done_date"] = None
        if kind == "routine":
            self._revoke_discipline()
        self._save()
        return {"ok": True}

    # ---------- рутины / задачи / цели ----------

    def get_item(self, kind, item_id):
        item = self._find(kind, item_id)
        return dict(item) if item else None

    def save_routine(self, payload):
        data = self.data
        if payload["category"] == core.PROTECTED_CATEGORY:
            return {"ok": False, "error": "Дисциплина растёт только автоматически."}
        t_start, t_end, t_err = _parse_window(payload)
        if t_err:
            return {"ok": False, "error": t_err}
        fields = {"title": payload["title"].strip(), "category": payload["category"],
                  "subcategory": payload["subcategory"], "difficulty": payload["difficulty"],
                  "days": sorted(payload["days"]),
                  "duration": _parse_duration(payload.get("duration")),
                  "time_start": t_start, "time_end": t_end}
        if not fields["title"] or not fields["days"]:
            return {"ok": False, "error": "Нужно название и хотя бы один день недели."}
        if payload.get("id") is not None:
            item = self._find("routine", payload["id"])
            if item is None:
                return {"ok": False}
            item.update(fields)
        else:
            data["routines"].append({"id": core.new_id(data, "routine"), **fields})
        self._save()
        return {"ok": True}

    def delete_routine(self, item_id):
        self.data["routines"] = [r for r in self.data["routines"] if r["id"] != item_id]
        self._save()
        return {"ok": True}

    def save_task(self, payload):
        data = self.data
        if payload["category"] == core.PROTECTED_CATEGORY:
            return {"ok": False, "error": "Дисциплина растёт только автоматически."}
        t_start, t_end, t_err = _parse_window(payload)
        if t_err:
            return {"ok": False, "error": t_err}
        fields = {"title": payload["title"].strip(), "category": payload["category"],
                  "subcategory": payload["subcategory"], "difficulty": payload["difficulty"],
                  "due_date": payload.get("due_date"),
                  "duration": _parse_duration(payload.get("duration")),
                  "time_start": t_start, "time_end": t_end}
        if not fields["title"]:
            return {"ok": False, "error": "Нужно название."}
        if payload.get("id") is not None:
            item = self._find("task", payload["id"])
            if item is None:
                return {"ok": False}
            item.update(fields)
        else:
            data["tasks"].append({"id": core.new_id(data, "task"), "done": False,
                                  "done_date": None, **fields})
        self._save()
        return {"ok": True}

    def delete_task(self, item_id):
        self.data["tasks"] = [t for t in self.data["tasks"] if t["id"] != item_id]
        self._save()
        return {"ok": True}

    def save_goal(self, payload):
        data = self.data
        if payload["category"] == core.PROTECTED_CATEGORY:
            return {"ok": False, "error": "Дисциплина растёт только автоматически."}
        title = payload["title"].strip()
        if not title:
            return {"ok": False, "error": "Нужно название."}
        subs_in = payload.get("subtasks") or []
        existing_ids = [s["id"] for s in subs_in if s.get("id") is not None]
        next_local = max(existing_ids, default=0) + 1
        subtasks = []
        for s in subs_in:
            st_title = (s.get("title") or "").strip()
            if not st_title:
                continue
            sid = s.get("id")
            if sid is None:
                sid = next_local
                next_local += 1
            subtasks.append({"id": sid, "title": st_title, "done": bool(s.get("done")),
                             "done_date": s.get("done_date")})
        fields = {"title": title, "category": payload["category"],
                  "subcategory": payload["subcategory"], "size": payload["size"],
                  "subtasks": subtasks}
        if payload.get("id") is not None:
            item = self._find("goal", payload["id"])
            if item is None:
                return {"ok": False}
            item.update(fields)
        else:
            data["goals"].append({"id": core.new_id(data, "goal"), "done": False,
                                  "done_date": None, **fields})
        self._save()
        return {"ok": True}

    def delete_goal(self, item_id):
        self.data["goals"] = [g for g in self.data["goals"] if g["id"] != item_id]
        self._save()
        return {"ok": True}

    def get_all_quests(self):
        data = self.data
        routines = [{"id": r["id"], "title": r["title"],
                     "xp": core.DIFFICULTY_XP[r["difficulty"]],
                     "cat_name": self._cat_name(r["category"]),
                     "duration": r.get("duration"),
                     "time_start": r.get("time_start"), "time_end": r.get("time_end"),
                     "days_label": core.format_routine_days(r)}
                    for r in data["routines"]]
        pending = sorted([t for t in data["tasks"] if not t["done"]],
                         key=lambda t: t["due_date"] or "9999")
        done = [t for t in data["tasks"] if t["done"]]

        def task_row(t):
            return {"id": t["id"], "title": t["title"], "xp": core.DIFFICULTY_XP[t["difficulty"]],
                    "cat_name": self._cat_name(t["category"]), "due_date": t.get("due_date"),
                    "duration": t.get("duration"),
                    "time_start": t.get("time_start"), "time_end": t.get("time_end"),
                    "done": t["done"]}

        return {"routines": routines,
                "tasks": {"pending": [task_row(t) for t in pending],
                          "done": [task_row(t) for t in done]}}

    # ---------- цель: подзадачи ----------

    def get_goal(self, goal_id):
        g = self._find("goal", goal_id)
        if g is None:
            return None
        subs = g.get("subtasks") or []
        each = core.subtask_xp_each(g)
        return {
            "id": g["id"], "title": g["title"], "cat_name": self._cat_name(g["category"]),
            "size_label": core.GOAL_LABELS[g["size"]], "total_xp": core.GOAL_XP[g["size"]],
            "each_xp": each, "bonus_xp": core.goal_bonus_xp(g),
            "pct": core.goal_progress_pct(g) or 0,
            "n_done": sum(1 for s in subs if s["done"]), "n_total": len(subs),
            "done": g["done"],
            "subtasks": [{"id": s["id"], "title": s["title"], "done": s["done"]} for s in subs],
        }

    def complete_subtask(self, goal_id, sub_id, mult=1.0):
        data = self.data
        goal = self._find("goal", goal_id)
        if goal is None:
            return {"ok": False}
        subtask = next((s for s in goal.get("subtasks", []) if s["id"] == sub_id), None)
        if subtask is None or subtask["done"]:
            return {"ok": False}
        rank_before = self._cat_rank(goal["category"])
        each = core.subtask_xp_each(goal)
        gained = round(each * mult)
        core.add_xp(data, goal["category"], goal["subcategory"], gained)
        data["completions"].append({
            "date": core.today().isoformat(), "type": "subtask",
            "ref_id": f"{goal['id']}:{subtask['id']}",
            "category": goal["category"], "subcategory": goal["subcategory"], "xp": gained,
        })
        subtask["done"] = True
        subtask["done_date"] = core.today().isoformat()

        goal_completed, bonus = False, 0
        if all(s["done"] for s in goal["subtasks"]):
            bonus = core.goal_bonus_xp(goal)
            if bonus > 0:
                core.add_xp(data, goal["category"], goal["subcategory"], bonus)
                data["completions"].append({
                    "date": core.today().isoformat(), "type": "goal", "ref_id": goal["id"],
                    "category": goal["category"], "subcategory": goal["subcategory"], "xp": bonus,
                })
            goal["done"] = True
            goal["done_date"] = core.today().isoformat()
            goal_completed = True

        self._save()
        rank_after = self._cat_rank(goal["category"])
        return {"ok": True, "gained": gained, "cat_name": self._cat_name(goal["category"]),
                "goal_completed": goal_completed, "bonus": bonus,
                "rank_up": rank_after != rank_before,
                "rank_before": rank_before, "rank_after": rank_after}

    def undo_subtask(self, goal_id, sub_id):
        data = self.data
        goal = self._find("goal", goal_id)
        if goal is None:
            return {"ok": False}
        subtask = next((s for s in goal.get("subtasks", []) if s["id"] == sub_id), None)
        if subtask is None:
            return {"ok": False}
        t_iso = core.today().isoformat()
        ref = f"{goal['id']}:{subtask['id']}"
        entry = next((c for c in data["completions"]
                      if c["date"] == t_iso and c["type"] == "subtask" and c["ref_id"] == ref), None)
        if entry is None:
            return {"ok": False}
        core.subtract_xp(data, entry["category"], entry["subcategory"], entry["xp"])
        data["completions"].remove(entry)
        subtask["done"] = False
        subtask["done_date"] = None
        if goal.get("done"):
            bonus_entry = next((c for c in data["completions"]
                                if c["date"] == t_iso and c["type"] == "goal"
                                and c["ref_id"] == goal["id"]), None)
            if bonus_entry:
                core.subtract_xp(data, bonus_entry["category"], bonus_entry["subcategory"],
                                 bonus_entry["xp"])
                data["completions"].remove(bonus_entry)
            goal["done"] = False
            goal["done_date"] = None
        self._save()
        return {"ok": True}

    # ---------- календарь ----------

    def get_month(self, year, month, source="tasks"):
        counts = {}
        if source == "tasks":
            for t in self.data["tasks"]:
                if t["due_date"] and not t["done"]:
                    counts[t["due_date"]] = counts.get(t["due_date"], 0) + 1
        elif source == "diary":
            counts = {d: 1 for d in self.data["diary"]}
        weeks_raw = cal_module.Calendar(firstweekday=0).monthdayscalendar(year, month)
        t_iso = core.today().isoformat()
        weeks = []
        for wk in weeks_raw:
            row = []
            for day in wk:
                if day == 0:
                    row.append(None)
                    continue
                iso = datetime.date(year, month, day).isoformat()
                row.append({"day": day, "iso": iso, "today": iso == t_iso,
                            "count": counts.get(iso, 0)})
            weeks.append(row)
        return {"year": year, "month": month, "label": f"{RU_MONTHS[month - 1]} {year}",
                "weekdays": core.WEEKDAY_NAMES, "weeks": weeks}

    # ---------- характеристики (менеджер) ----------

    def get_categories(self):
        data = self.data
        out = []
        for cat_key, cat in data["categories"].items():
            subs = []
            for sub_key, sub in cat["subcategories"].items():
                cfg = core.get_decay_cfg(data, cat_key, sub_key)
                value, _ = core.effective_value(cfg, sub)
                rank = core.rank_for_xp(value)
                lo, hi = core.prev_threshold(value), core.next_threshold(value)
                pct = 100 if hi == lo else (value - lo) / (hi - lo) * 100
                subs.append({
                    "key": sub_key, "name": sub["name"], "value": value, "rank": rank,
                    "pct": round(pct, 1), "hi": hi, "remain": hi - value,
                    "next_rank": core.next_rank_letter(rank),
                    "override": bool(sub.get("decay_override")),
                    "decay": cfg, "decay_label": _decay_label(cfg),
                    "affected": core._items_referencing(data, cat_key, sub_key),
                })
            out.append({
                "key": cat_key, "name": cat["name"],
                "protected": cat_key == core.PROTECTED_CATEGORY,
                "decay": cat["decay"], "decay_label": _decay_label(cat["decay"]),
                "affected": core._items_referencing(data, cat_key),
                "subs": subs,
            })
        return out

    def reorder_categories(self, keys):
        """Новый порядок карточек характеристик (drag-and-drop на дашборде).
        Порядок хранится как порядок ключей в словаре категорий."""
        data = self.data
        if set(keys) != set(data["categories"].keys()) or len(keys) != len(data["categories"]):
            return {"ok": False}
        data["categories"] = {k: data["categories"][k] for k in keys}
        self._save()
        return {"ok": True}

    def add_category(self, name, decay):
        data = self.data
        name = name.strip()
        if not name:
            return {"ok": False, "error": "Нужно название."}
        key = f"cat{core.new_id(data, 'category')}"
        data["categories"][key] = {
            "name": name, "decay": decay,
            "subcategories": {f"sub{core.new_id(data, 'subcategory')}": {
                "name": "Общее", "baseline": 0, "peak": 0,
                "last_activity": core.today().isoformat(), "decay_override": None}},
        }
        self._save()
        return {"ok": True}

    def rename_category(self, key, name):
        if key == core.PROTECTED_CATEGORY:
            return {"ok": False, "error": "Дисциплину нельзя переименовать."}
        name = name.strip()
        if not name:
            return {"ok": False, "error": "Нужно название."}
        self.data["categories"][key]["name"] = name
        self._save()
        return {"ok": True}

    def delete_category(self, key):
        data = self.data
        if key == core.PROTECTED_CATEGORY:
            return {"ok": False, "error": "Дисциплину нельзя удалить."}
        if len(data["categories"]) <= 1:
            return {"ok": False, "error": "Должна остаться хотя бы одна категория."}
        core._remove_items_referencing(data, category=key)
        del data["categories"][key]
        self._save()
        return {"ok": True}

    def add_subcategory(self, cat_key, name, start_rank=None):
        data = self.data
        if cat_key == core.PROTECTED_CATEGORY:
            return {"ok": False, "error": "Дисциплина растёт только автоматически — подкатегории ей не нужны."}
        name = name.strip()
        if not name:
            return {"ok": False, "error": "Нужно название."}
        thresholds = dict(core.RANKS)
        start_xp = thresholds.get(start_rank, 0)
        key = f"sub{core.new_id(data, 'subcategory')}"
        data["categories"][cat_key]["subcategories"][key] = {
            "name": name, "baseline": start_xp, "peak": start_xp,
            "last_activity": core.today().isoformat(), "decay_override": None}
        self._save()
        return {"ok": True}

    def calibrate_subcategory(self, cat_key, sub_key, rank):
        """Ручная калибровка: выставляет текущее и пиковое значение на порог ранга."""
        data = self.data
        if cat_key == core.PROTECTED_CATEGORY:
            return {"ok": False, "error": "Дисциплина растёт только автоматически."}
        thresholds = dict(core.RANKS)
        if rank not in thresholds:
            return {"ok": False, "error": "Неизвестный ранг."}
        sub = data["categories"][cat_key]["subcategories"].get(sub_key)
        if sub is None:
            return {"ok": False}
        sub["baseline"] = thresholds[rank]
        sub["peak"] = thresholds[rank]
        sub["last_activity"] = core.today().isoformat()
        self._save()
        return {"ok": True}

    def rename_subcategory(self, cat_key, sub_key, name):
        if cat_key == core.PROTECTED_CATEGORY:
            return {"ok": False, "error": "Дисциплину нельзя менять."}
        name = name.strip()
        if not name:
            return {"ok": False, "error": "Нужно название."}
        self.data["categories"][cat_key]["subcategories"][sub_key]["name"] = name
        self._save()
        return {"ok": True}

    def delete_subcategory(self, cat_key, sub_key):
        data = self.data
        if cat_key == core.PROTECTED_CATEGORY:
            return {"ok": False, "error": "Дисциплину нельзя менять."}
        subs = data["categories"][cat_key]["subcategories"]
        if len(subs) <= 1:
            return {"ok": False, "error": "В категории должна остаться хотя бы одна подкатегория."}
        core._remove_items_referencing(data, category=cat_key, subcategory=sub_key)
        del subs[sub_key]
        self._save()
        return {"ok": True}

    def set_decay(self, cat_key, sub_key, decay):
        """decay — {grace,floor,rate} или строка 'inherit' (только для подкатегории)."""
        data = self.data
        if sub_key:
            sub = data["categories"][cat_key]["subcategories"][sub_key]
            sub["decay_override"] = None if decay == "inherit" else decay
        else:
            data["categories"][cat_key]["decay"] = decay
        self._save()
        return {"ok": True}

    # ---------- профиль ----------

    def get_profile(self):
        p = self.data["profile"]
        return {"name": p["name"], "fields": p.get("fields", []),
                "avatar": self.files.url(p.get("avatar_path")), "avatar_path": p.get("avatar_path")}

    def save_profile(self, name, fields, avatar_path):
        data = self.data
        old_avatar = data["profile"].get("avatar_path")
        if old_avatar and old_avatar != avatar_path:
            self.files.delete(old_avatar)
        data["profile"]["name"] = (name or "").strip() or "Охотник"
        clean = []
        for f in fields:
            label = (f.get("label") or "").strip()
            if not label:
                continue
            fid = f.get("id")
            if fid is None:
                fid = core.new_id(data, "field")
            clean.append({"id": fid, "label": label, "value": (f.get("value") or "").strip()})
        data["profile"]["fields"] = clean
        data["profile"]["avatar_path"] = avatar_path
        self._save()
        return {"ok": True}

    # ---------- финансы ----------

    # -- категории доходов/расходов --

    def _fin_cat(self, kind, cat_id):
        return next((c for c in self.data["finance"]["categories"][kind]
                     if c["id"] == cat_id), None)

    def _fin_names(self, entry):
        """(имя категории, имя подкатегории) операции — None, если не задано/удалено."""
        cat = self._fin_cat(entry["type"], entry.get("category")) \
            if entry.get("category") is not None else None
        sub = None
        if cat and entry.get("subcategory") is not None:
            sub = next((s for s in cat["subs"] if s["id"] == entry["subcategory"]), None)
        return (cat["name"] if cat else None, sub["name"] if sub else None)

    def get_fin_categories(self):
        return {k: [dict(c, subs=[dict(s) for s in c["subs"]]) for c in v]
                for k, v in self.data["finance"]["categories"].items()}

    def add_fin_category(self, kind, name):
        name = (name or "").strip()
        if not name:
            return {"ok": False, "error": "Нужно название."}
        self.data["finance"]["categories"][kind].append(
            {"id": core.new_id(self.data, "fincat"), "name": name, "limit": None, "subs": []})
        self._save()
        return {"ok": True}

    def rename_fin_category(self, kind, cat_id, name):
        cat = self._fin_cat(kind, cat_id)
        name = (name or "").strip()
        if cat is None or not name:
            return {"ok": False}
        cat["name"] = name
        self._save()
        return {"ok": True}

    def delete_fin_category(self, kind, cat_id):
        data = self.data
        data["finance"]["categories"][kind] = \
            [c for c in data["finance"]["categories"][kind] if c["id"] != cat_id]
        for e in data["finance"]["entries"]:
            if e["type"] == kind and e.get("category") == cat_id:
                e["category"] = None
                e["subcategory"] = None
        self._save()
        return {"ok": True}

    def add_fin_subcategory(self, kind, cat_id, name):
        cat = self._fin_cat(kind, cat_id)
        name = (name or "").strip()
        if cat is None or not name:
            return {"ok": False, "error": "Нужно название."}
        cat["subs"].append({"id": core.new_id(self.data, "finsub"), "name": name})
        self._save()
        return {"ok": True}

    def rename_fin_subcategory(self, kind, cat_id, sub_id, name):
        cat = self._fin_cat(kind, cat_id)
        sub = next((s for s in cat["subs"] if s["id"] == sub_id), None) if cat else None
        name = (name or "").strip()
        if sub is None or not name:
            return {"ok": False}
        sub["name"] = name
        self._save()
        return {"ok": True}

    def delete_fin_subcategory(self, kind, cat_id, sub_id):
        cat = self._fin_cat(kind, cat_id)
        if cat is None:
            return {"ok": False}
        cat["subs"] = [s for s in cat["subs"] if s["id"] != sub_id]
        for e in self.data["finance"]["entries"]:
            if e["type"] == kind and e.get("subcategory") == sub_id:
                e["subcategory"] = None
        self._save()
        return {"ok": True}

    def set_fin_limit(self, cat_id, limit):
        """Месячный лимит категории расходов; None/пусто — убрать. Только индикатор,
        траты сверх лимита не блокируются."""
        cat = self._fin_cat("expense", cat_id)
        if cat is None:
            return {"ok": False}
        if limit in (None, ""):
            cat["limit"] = None
        else:
            try:
                v = float(str(limit).replace(",", "."))
            except (TypeError, ValueError):
                return {"ok": False, "error": "Введи число."}
            cat["limit"] = round(v, 2) if v > 0 else None
        self._save()
        return {"ok": True}

    # -- сводка, операции, данные графиков --

    @staticmethod
    def _period_start(mode):
        t = core.today()
        if mode == "today":
            return t
        if mode == "week":
            return t - datetime.timedelta(days=t.weekday())
        if mode == "month":
            return t.replace(day=1)
        return None

    def _fin_by_category(self, entries, kind):
        totals = {}
        for e in entries:
            if e["type"] != kind:
                continue
            totals[e.get("category")] = totals.get(e.get("category"), 0) + e["amount"]
        grand = sum(totals.values())
        out = []
        order = [c["id"] for c in self.data["finance"]["categories"][kind]]
        for cat_id in sorted(totals, key=lambda c: (order.index(c) if c in order else 999)):
            cat = self._fin_cat(kind, cat_id) if cat_id is not None else None
            out.append({"id": cat_id, "name": cat["name"] if cat else "Без категории",
                        "total": round(totals[cat_id], 2),
                        "pct": round(totals[cat_id] / grand * 100) if grand else 0})
        out.sort(key=lambda x: -x["total"])
        return out

    def _fin_limits(self):
        """Потрачено за ТЕКУЩИЙ месяц по каждой категории расходов с лимитом."""
        start = core.today().replace(day=1).isoformat()
        out = []
        for cat in self.data["finance"]["categories"]["expense"]:
            if not cat.get("limit"):
                continue
            spent = sum(e["amount"] for e in self.data["finance"]["entries"]
                        if e["type"] == "expense" and e.get("category") == cat["id"]
                        and e["date"] >= start)
            out.append({"id": cat["id"], "name": cat["name"],
                        "limit": cat["limit"], "spent": round(spent, 2)})
        return out

    def _fin_trend(self, mode):
        """Баланс во времени: накопительная сумма по дням, срез по периоду."""
        daily = {}
        for e in self.data["finance"]["entries"]:
            delta = e["amount"] if e["type"] == "income" else -e["amount"]
            daily[e["date"]] = daily.get(e["date"], 0) + delta
        pts, bal = [], 0
        for d in sorted(daily):
            bal += daily[d]
            pts.append({"date": d, "balance": round(bal, 2)})
        start = self._period_start(mode)
        if start is not None:
            start_iso = start.isoformat()
            base = next((p["balance"] for p in reversed(pts) if p["date"] < start_iso), 0)
            pts = [p for p in pts if p["date"] >= start_iso]
            if not pts or pts[0]["date"] != start_iso:
                pts.insert(0, {"date": start_iso, "balance": base})
        today_iso = core.today().isoformat()
        if pts and pts[-1]["date"] != today_iso:
            pts.append({"date": today_iso, "balance": pts[-1]["balance"]})
        return pts

    def _fin_monthly(self, n=6):
        """Доход/расход по последним n календарным месяцам."""
        t = core.today()
        months = []
        y, mm = t.year, t.month
        for _ in range(n):
            months.append((y, mm))
            mm -= 1
            if mm == 0:
                mm, y = 12, y - 1
        months.reverse()
        sums = {k: {"income": 0, "expense": 0} for k in months}
        for e in self.data["finance"]["entries"]:
            d = datetime.date.fromisoformat(e["date"])
            key = (d.year, d.month)
            if key in sums:
                sums[key][e["type"]] += e["amount"]
        return [{"label": MONTHS_SHORT_RU[mm - 1], "year": y,
                 "income": round(sums[(y, mm)]["income"], 2),
                 "expense": round(sums[(y, mm)]["expense"], 2)}
                for y, mm in months]

    def get_finance(self, mode="all"):
        data = self.data
        entries = data["finance"]["entries"]
        start = self._period_start(mode)
        if start is not None:
            entries = [e for e in entries if datetime.date.fromisoformat(e["date"]) >= start]
        income = sum(e["amount"] for e in entries if e["type"] == "income")
        expense = sum(e["amount"] for e in entries if e["type"] == "expense")
        rows = sorted(entries, key=lambda x: (x["date"], x["id"]), reverse=True)

        def row(e):
            cat_name, sub_name = self._fin_names(e)
            return dict(e, cat_name=cat_name, sub_name=sub_name)

        return {"balance": core.finance_balance(data),
                "period": {"income": income, "expense": expense, "net": income - expense},
                "entries": [row(e) for e in rows],
                "categories": self.get_fin_categories(),
                "by_category": self._fin_by_category(entries, "expense"),
                "income_by_category": self._fin_by_category(entries, "income"),
                "limits": self._fin_limits(),
                "trend": self._fin_trend(mode),
                "monthly": self._fin_monthly()}

    def add_finance(self, entry_type, amount, note, category=None, subcategory=None):
        data = self.data
        try:
            amount = float(str(amount).replace(",", "."))
        except (TypeError, ValueError):
            return {"ok": False, "error": "Введи число, например 1500."}
        if category is not None and self._fin_cat(entry_type, category) is None:
            category, subcategory = None, None
        data["finance"]["entries"].append({
            "id": core.new_id(data, "finance"), "date": core.today().isoformat(),
            "type": entry_type, "amount": abs(amount), "note": (note or "").strip(),
            "category": category, "subcategory": subcategory})
        self._save()
        return {"ok": True}

    def delete_finance(self, entry_id):
        data = self.data
        data["finance"]["entries"] = [e for e in data["finance"]["entries"] if e["id"] != entry_id]
        self._save()
        return {"ok": True}

    def set_balance(self, value):
        data = self.data
        try:
            value = float(str(value).replace(",", "."))
        except (TypeError, ValueError):
            return {"ok": False, "error": "Введи число."}
        current = core.finance_balance(data)
        diff = round(value - current, 2)
        if diff != 0:
            data["finance"]["entries"].append({
                "id": core.new_id(data, "finance"), "date": core.today().isoformat(),
                "type": "income" if diff > 0 else "expense", "amount": abs(diff),
                "note": "Корректировка баланса"})
            self._save()
        return {"ok": True}

    def reset_finance(self):
        self.data["finance"]["entries"] = []
        self._save()
        return {"ok": True}

    # ---------- дневник ----------

    def get_diary(self):
        data = self.data
        out = []
        for date_iso in sorted(data["diary"].keys(), reverse=True):
            entry = data["diary"][date_iso]
            d = datetime.date.fromisoformat(date_iso)
            mood = entry.get("mood")
            out.append({"date": date_iso, "label": core.format_date_ru(d),
                        "mood": core.MOOD_LABELS.get(mood) if mood else None,
                        "title": entry.get("title", ""),
                        "preview": core.diary_preview(entry)})
        return out

    # -- фотографии дневника: та же схема хранения, что у обложек библиотеки --

    def attach_diary_photos(self, date_iso, file_ids):
        """Привязка уже загруженных (через /upload/photo) фото к записи дня."""
        data = self.data
        entry = data["diary"].setdefault(date_iso, {
            "mood": None, "mode": "freeform", "title": "", "good": "", "bad": "",
            "adjust": "", "text": "", "photos": [],
            "updated": datetime.datetime.now().isoformat(timespec="minutes")})
        entry.setdefault("photos", [])
        added = 0
        for fid in file_ids or []:
            if self.files.exists(fid) and fid not in entry["photos"]:
                entry["photos"].append(fid)
                added += 1
        self._save()
        return {"ok": True, "added": added}

    def remove_diary_photo(self, date_iso, file_id):
        entry = self.data["diary"].get(date_iso)
        if entry is None or file_id not in entry.get("photos", []):
            return {"ok": False}
        entry["photos"].remove(file_id)
        self.files.delete(file_id)
        self._save()
        return {"ok": True}

    def get_diary_day(self, date_iso):
        data = self.data
        d = datetime.date.fromisoformat(date_iso)
        entry = data["diary"].get(date_iso)

        comps = [c for c in data["completions"] if c["date"] == date_iso]
        by_cat = {}
        for c in comps:
            name = self._cat_name(c["category"])
            by_cat[name] = by_cat.get(name, 0) + c["xp"]

        fin = [e for e in data["finance"]["entries"] if e["date"] == date_iso]
        finance = None
        if fin:
            finance = {"income": sum(e["amount"] for e in fin if e["type"] == "income"),
                       "expense": sum(e["amount"] for e in fin if e["type"] == "expense")}

        growth_raw = core.diary_growth(data, date_iso)
        if growth_raw is None:
            growth = {"available": False, "items": []}
        else:
            items = [{"name": self._cat_name(k), "delta": v}
                     for k, v in growth_raw.items() if v != 0]
            growth = {"available": True, "items": items}

        # «Год назад в этот день»: записи за ту же календарную дату прошлых лет
        year_ago = []
        mmdd = date_iso[5:]
        for other_iso, other in data["diary"].items():
            if other_iso[5:] == mmdd and other_iso[:4] < date_iso[:4]:
                raw = (other.get("text")
                       or " ".join(filter(None, [other.get("good"), other.get("bad"),
                                                 other.get("adjust")]))
                       or other.get("title", "")).strip()
                raw = " ".join(raw.split())
                if raw:
                    quote = raw[:120] + ("…" if len(raw) > 120 else "")
                    year_ago.append({"years": int(date_iso[:4]) - int(other_iso[:4]),
                                     "quote": quote})
        year_ago.sort(key=lambda x: x["years"])

        photos = [{"path": ph, "uri": self.files.url(ph)}
                  for ph in (entry.get("photos", []) if entry else [])]
        photos = [p for p in photos if p["uri"]]

        return {"label": core.format_date_ru(d), "entry": entry,
                "weekday": core.WEEKDAY_NAMES_FULL[d.weekday()]
                if hasattr(core, "WEEKDAY_NAMES_FULL") else None,
                "year_ago": year_ago, "photos": photos,
                "summary": {"count": len(comps), "total_xp": sum(c["xp"] for c in comps),
                            "by_cat": [{"name": n, "xp": x} for n, x in by_cat.items()],
                            "finance": finance, "growth": growth}}

    def save_diary(self, date_iso, entry):
        data = self.data
        photos = (data["diary"].get(date_iso) or {}).get("photos", [])
        entry = {
            "mood": entry.get("mood") or None,
            "mode": entry.get("mode", "template"),
            "title": (entry.get("title") or "").strip(),
            "good": (entry.get("good") or "").strip(),
            "bad": (entry.get("bad") or "").strip(),
            "adjust": (entry.get("adjust") or "").strip(),
            "text": (entry.get("text") or "").strip(),
            "photos": photos,
            "updated": datetime.datetime.now().isoformat(timespec="minutes"),
        }
        if not any([entry["good"], entry["bad"], entry["adjust"], entry["text"],
                    entry["mood"], entry["title"], entry["photos"]]):
            data["diary"].pop(date_iso, None)
        else:
            data["diary"][date_iso] = entry
        self._save()
        return {"ok": True}

    def delete_diary(self, date_iso):
        entry = self.data["diary"].pop(date_iso, None)
        if entry:
            for ph in entry.get("photos", []):
                self.files.delete(ph)
        self._save()
        return {"ok": True}

    # ---------- заметки ----------

    def get_notes(self):
        notes = sorted(self.data["notes"], key=lambda n: n["updated"], reverse=True)
        return [{"id": n["id"], "title": n.get("title", ""),
                 "preview": core.note_preview(n) or "(пусто)",
                 "updated": n["updated"]} for n in notes]

    def get_note(self, note_id):
        n = next((x for x in self.data["notes"] if x["id"] == note_id), None)
        return {"id": n["id"], "text": n["text"], "title": n.get("title", "")} if n else None

    def save_note(self, note_id, text, title=""):
        data = self.data
        text = (text or "").strip()
        title = (title or "").strip()
        now = datetime.datetime.now().isoformat(timespec="minutes")
        existing = next((x for x in data["notes"] if x["id"] == note_id), None) \
            if note_id is not None else None
        if not text and not title:
            if existing:
                data["notes"].remove(existing)
        elif existing:
            existing["text"] = text
            existing["title"] = title
            existing["updated"] = now
        else:
            data["notes"].append({"id": core.new_id(data, "note"), "text": text,
                                  "title": title, "created": now, "updated": now})
        self._save()
        return {"ok": True}

    def delete_note(self, note_id):
        self.data["notes"] = [n for n in self.data["notes"] if n["id"] != note_id]
        self._save()
        return {"ok": True}

    # ---------- проекты ----------
    # Проект — открытый процесс: задачи появляются по ходу дела, общий XP не
    # фиксирован, единого «% выполнения» нет. Не путать с Целью.

    def _find_project(self, project_id):
        return next((p for p in self.data["projects"] if p["id"] == project_id), None)

    @staticmethod
    def _find_ms(project, ms_id):
        return next((m for m in project["milestones"] if m["id"] == ms_id), None)

    @staticmethod
    def _find_ptask(project, task_id):
        return next((t for t in project["tasks"] if t["id"] == task_id), None)

    def _ptask_row(self, t):
        return {"id": t["id"], "title": t["title"], "category": t["category"],
                "subcategory": t["subcategory"], "difficulty": t["difficulty"],
                "xp": core.DIFFICULTY_XP[t["difficulty"]],
                "cat_name": self._cat_name(t["category"]),
                "milestone_id": t.get("milestone_id"), "done": t["done"]}

    def _active_ms(self, project):
        return next((m for m in project["milestones"] if m["status"] == "active"), None)

    def get_projects(self):
        out = []
        for p in self.data["projects"]:
            active = self._active_ms(p)
            out.append({"id": p["id"], "title": p["title"], "icon": p["icon"],
                        "color": p["color"], "status": p["status"],
                        "status_label": core.PROJECT_STATUS_LABELS[p["status"]],
                        "active_milestone": active["title"] if active else None})
        return out

    def get_project(self, project_id):
        p = self._find_project(project_id)
        if p is None:
            return None
        ms_list = []
        for m in p["milestones"]:
            tasks = [self._ptask_row(t) for t in p["tasks"] if t.get("milestone_id") == m["id"]]
            total_xp = sum(t["xp"] for t in tasks)
            ms_list.append({"id": m["id"], "title": m["title"], "status": m["status"],
                            "bonus_awarded": m.get("bonus_awarded", False),
                            "bonus_preview": core.bonus_30(total_xp),
                            "done_count": sum(1 for t in tasks if t["done"]),
                            "total": len(tasks), "tasks": tasks})
        active = next((m for m in ms_list if m["status"] == "active"), None)
        return {"id": p["id"], "title": p["title"], "icon": p["icon"], "color": p["color"],
                "status": p["status"], "status_label": core.PROJECT_STATUS_LABELS[p["status"]],
                "horizon": p["horizon"],
                "horizon_label": core.PROJECT_HORIZONS[p["horizon"]]["label"],
                "reward_xp": p["reward_xp"], "reward_claimed": p.get("reward_claimed", False),
                "milestones": ms_list, "active_id": active["id"] if active else None,
                "backlog": [self._ptask_row(t) for t in p["tasks"] if t.get("milestone_id") is None]}

    def save_project(self, payload):
        data = self.data
        title = (payload.get("title") or "").strip()
        if not title:
            return {"ok": False, "error": "Нужно название."}
        icon = (payload.get("icon") or "").strip() or "📁"
        color = payload.get("color") or "#5b93ff"
        if payload.get("id") is not None:
            p = self._find_project(payload["id"])
            if p is None:
                return {"ok": False}
            p["title"], p["icon"], p["color"] = title, icon, color
            status = payload.get("status")
            # «завершён» назначается только явным действием complete_project
            if status in ("active", "paused", "dropped") and p["status"] != "done":
                p["status"] = status
        else:
            horizon = payload.get("horizon")
            if horizon not in core.PROJECT_HORIZONS:
                return {"ok": False, "error": "Выбери горизонт проекта."}
            rng = core.PROJECT_HORIZONS[horizon]
            try:
                reward = int(payload.get("reward_xp"))
            except (TypeError, ValueError):
                return {"ok": False, "error": "Награда за реализацию — целое число XP."}
            reward = max(rng["min"], min(rng["max"], reward))
            p = {"id": core.new_id(data, "project"), "title": title, "icon": icon,
                 "color": color, "status": "active", "horizon": horizon,
                 "reward_xp": reward, "reward_claimed": False,
                 "created": core.today().isoformat(), "milestones": [], "tasks": []}
            for i, ms_title in enumerate(payload.get("milestones") or []):
                ms_title = (ms_title or "").strip()
                if not ms_title:
                    continue
                p["milestones"].append({"id": core.new_id(data, "milestone"),
                                        "title": ms_title,
                                        "status": "active" if i == 0 else "idle",
                                        "bonus_awarded": False})
            data["projects"].append(p)
        self._save()
        return {"ok": True, "id": p["id"]}

    def delete_project(self, project_id):
        data = self.data
        data["projects"] = [p for p in data["projects"] if p["id"] != project_id]
        self._save()
        return {"ok": True}

    def add_milestone(self, project_id, title):
        p = self._find_project(project_id)
        title = (title or "").strip()
        if p is None or not title:
            return {"ok": False, "error": "Нужно название этапа."}
        ms = {"id": core.new_id(self.data, "milestone"), "title": title,
              "status": "idle", "bonus_awarded": False}
        if self._active_ms(p) is None:
            ms["status"] = "active"
        p["milestones"].append(ms)
        self._save()
        return {"ok": True}

    def rename_milestone(self, project_id, ms_id, title):
        p = self._find_project(project_id)
        ms = self._find_ms(p, ms_id) if p else None
        title = (title or "").strip()
        if ms is None or not title:
            return {"ok": False}
        ms["title"] = title
        self._save()
        return {"ok": True}

    def delete_milestone(self, project_id, ms_id):
        p = self._find_project(project_id)
        if p is None:
            return {"ok": False}
        p["milestones"] = [m for m in p["milestones"] if m["id"] != ms_id]
        for t in p["tasks"]:
            if t.get("milestone_id") == ms_id:
                t["milestone_id"] = None  # задачи уходят в бэклог
        self._save()
        return {"ok": True}

    def set_active_milestone(self, project_id, ms_id):
        p = self._find_project(project_id)
        ms = self._find_ms(p, ms_id) if p else None
        if ms is None:
            return {"ok": False}
        for m in p["milestones"]:
            if m["status"] == "active":
                m["status"] = "idle"
        ms["status"] = "active"
        self._save()
        return {"ok": True}

    def save_project_task(self, project_id, payload):
        p = self._find_project(project_id)
        if p is None:
            return {"ok": False}
        if payload["category"] == core.PROTECTED_CATEGORY:
            return {"ok": False, "error": "Дисциплина растёт только автоматически."}
        title = (payload.get("title") or "").strip()
        if not title:
            return {"ok": False, "error": "Нужно название."}
        fields = {"title": title, "category": payload["category"],
                  "subcategory": payload["subcategory"], "difficulty": payload["difficulty"]}
        if payload.get("id") is not None:
            t = self._find_ptask(p, payload["id"])
            if t is None:
                return {"ok": False}
            t.update(fields)
        else:
            p["tasks"].append({"id": core.new_id(self.data, "projecttask"), **fields,
                               "milestone_id": payload.get("milestone_id"),
                               "done": False, "done_date": None})
        self._save()
        return {"ok": True}

    def delete_project_task(self, project_id, task_id):
        p = self._find_project(project_id)
        if p is None:
            return {"ok": False}
        p["tasks"] = [t for t in p["tasks"] if t["id"] != task_id]
        self._save()
        return {"ok": True}

    def assign_project_task(self, project_id, task_id, ms_id):
        """Привязка задачи к этапу (или обратно в бэклог при ms_id=None)."""
        p = self._find_project(project_id)
        t = self._find_ptask(p, task_id) if p else None
        if t is None or (ms_id is not None and self._find_ms(p, ms_id) is None):
            return {"ok": False}
        t["milestone_id"] = ms_id
        self._save()
        return {"ok": True}

    @staticmethod
    def _ms_bonus_target(p, ms_tasks):
        """Куда зачислять бонус этапа: характеристика, внёсшая больше всего XP."""
        weights = {}
        for t in ms_tasks:
            key = (t["category"], t["subcategory"])
            weights[key] = weights.get(key, 0) + core.DIFFICULTY_XP[t["difficulty"]]
        return max(weights, key=lambda k: weights[k])

    def complete_project_task(self, project_id, task_id, mult=1.0):
        data = self.data
        p = self._find_project(project_id)
        t = self._find_ptask(p, task_id) if p else None
        if t is None or t["done"]:
            return {"ok": False}
        rank_before = self._cat_rank(t["category"])
        gained = round(core.DIFFICULTY_XP[t["difficulty"]] * mult)
        core.add_xp(data, t["category"], t["subcategory"], gained)
        data["completions"].append({
            "date": core.today().isoformat(), "type": "project_task",
            "ref_id": f"{p['id']}:{t['id']}",
            "category": t["category"], "subcategory": t["subcategory"], "xp": gained,
        })
        t["done"] = True
        t["done_date"] = core.today().isoformat()

        milestone = None
        ms = self._find_ms(p, t.get("milestone_id")) if t.get("milestone_id") else None
        if ms is not None:
            ms_tasks = [x for x in p["tasks"] if x.get("milestone_id") == ms["id"]]
            if ms_tasks and all(x["done"] for x in ms_tasks):
                ms["status"] = "done"
                if not ms.get("bonus_awarded"):
                    total = sum(core.DIFFICULTY_XP[x["difficulty"]] for x in ms_tasks)
                    bonus = core.bonus_30(total)
                    cat, sub = self._ms_bonus_target(p, ms_tasks)
                    core.add_xp(data, cat, sub, bonus)
                    data["completions"].append({
                        "date": core.today().isoformat(), "type": "milestone_bonus",
                        "ref_id": f"{p['id']}:{ms['id']}",
                        "category": cat, "subcategory": sub, "xp": bonus,
                    })
                    ms["bonus_awarded"] = True
                    milestone = {"title": ms["title"], "bonus": bonus,
                                 "cat_name": self._cat_name(cat)}
        self._save()
        rank_after = self._cat_rank(t["category"])
        return {"ok": True, "gained": gained, "cat_name": self._cat_name(t["category"]),
                "rank_up": rank_after != rank_before,
                "rank_before": rank_before, "rank_after": rank_after,
                "milestone": milestone}

    def undo_project_task(self, project_id, task_id):
        data = self.data
        p = self._find_project(project_id)
        t = self._find_ptask(p, task_id) if p else None
        if t is None:
            return {"ok": False}
        t_iso = core.today().isoformat()
        ref = f"{p['id']}:{t['id']}"
        entry = next((c for c in data["completions"]
                      if c["date"] == t_iso and c["type"] == "project_task"
                      and c["ref_id"] == ref), None)
        if entry is None:
            return {"ok": False}
        core.subtract_xp(data, entry["category"], entry["subcategory"], entry["xp"])
        data["completions"].remove(entry)
        t["done"] = False
        t["done_date"] = None
        ms = self._find_ms(p, t.get("milestone_id")) if t.get("milestone_id") else None
        if ms is not None and ms["status"] == "done":
            # этап снова не полон: отзываем сегодняшний бонус, возвращаем статус
            bonus_ref = f"{p['id']}:{ms['id']}"
            bonus_entry = next((c for c in data["completions"]
                                if c["date"] == t_iso and c["type"] == "milestone_bonus"
                                and c["ref_id"] == bonus_ref), None)
            if bonus_entry:
                core.subtract_xp(data, bonus_entry["category"], bonus_entry["subcategory"],
                                 bonus_entry["xp"])
                data["completions"].remove(bonus_entry)
                ms["bonus_awarded"] = False
            ms["status"] = "idle" if self._active_ms(p) else "active"
        self._save()
        return {"ok": True}

    def project_completion_preview(self, project_id, task_id):
        p = self._find_project(project_id)
        t = self._find_ptask(p, task_id) if p else None
        if t is None:
            return {"ok": False}
        base = core.DIFFICULTY_XP[t["difficulty"]]
        return {"ok": True, "title": t["title"],
                "options": [{"label": label, "mult": mult, "xp": round(base * mult)}
                            for label, mult in core.QUALITY_MULTIPLIERS]}

    def _project_reward_parts(self, p):
        """Пропорциональный делёж награды между характеристиками выполненных задач."""
        done = [t for t in p["tasks"] if t["done"]]
        reward = p["reward_xp"]
        if not done:
            cat_key = next(iter(self.data["categories"]))
            sub_key = next(iter(self.data["categories"][cat_key]["subcategories"]))
            return [(cat_key, sub_key, reward)]
        weights = {}
        for t in done:
            key = (t["category"], t["subcategory"])
            weights[key] = weights.get(key, 0) + core.DIFFICULTY_XP[t["difficulty"]]
        total = sum(weights.values())
        parts, fracs, given = [], [], 0
        for key, w in weights.items():
            exact = reward * w / total
            xp = int(exact)
            parts.append([key, xp])
            fracs.append([key, exact - xp])
            given += xp
        # остаток — тем, у кого больше дробная часть, чтобы сумма была точной
        fracs.sort(key=lambda x: -x[1])
        for i in range(reward - given):
            key = fracs[i % len(fracs)][0]
            next(pp for pp in parts if pp[0] == key)[1] += 1
        return [(k[0], k[1], xp) for k, xp in parts if xp > 0]

    def project_reward_preview(self, project_id):
        p = self._find_project(project_id)
        if p is None:
            return {"ok": False}
        parts = self._project_reward_parts(p)
        return {"ok": True, "reward": p["reward_xp"],
                "parts": [{"cat_name": self._cat_name(c), "xp": xp} for c, s, xp in parts]}

    def complete_project(self, project_id):
        """Явное завершение всего проекта — единственный путь получить награду."""
        data = self.data
        p = self._find_project(project_id)
        if p is None or p.get("reward_claimed") or p["status"] == "done":
            return {"ok": False}
        parts = self._project_reward_parts(p)
        for cat, sub, xp in parts:
            core.add_xp(data, cat, sub, xp)
            data["completions"].append({
                "date": core.today().isoformat(), "type": "project_reward",
                "ref_id": p["id"], "category": cat, "subcategory": sub, "xp": xp,
            })
        p["status"] = "done"
        p["reward_claimed"] = True
        self._save()
        return {"ok": True, "reward": p["reward_xp"],
                "parts": [{"cat_name": self._cat_name(c), "xp": xp} for c, s, xp in parts]}

    def reopen_project(self, project_id):
        """Открыть завершённый проект заново — награда честно отзывается."""
        data = self.data
        p = self._find_project(project_id)
        if p is None or p["status"] != "done":
            return {"ok": False}
        for entry in [c for c in data["completions"]
                      if c["type"] == "project_reward" and c["ref_id"] == p["id"]]:
            core.subtract_xp(data, entry["category"], entry["subcategory"], entry["xp"])
            data["completions"].remove(entry)
        p["status"] = "active"
        p["reward_claimed"] = False
        self._save()
        return {"ok": True}

    # ---------- библиотека ----------

    def get_library(self, shelf_key=None, sort="alpha", tags=None):
        data = self.data
        shelves = [{"key": k, "name": v["name"],
                    "count": sum(1 for i in data["library"]["items"] if i["shelf"] == k)}
                   for k, v in data["library"]["shelves"].items()]
        keys = [s["key"] for s in shelves]
        if shelf_key not in keys:
            shelf_key = keys[0] if keys else None

        all_tags = set()
        items = []
        for i in data["library"]["items"]:
            if i["shelf"] != shelf_key:
                continue
            all_tags.update(i.get("tags", []))
            items.append(i)
        tags = set(tags or [])
        if tags:
            items = [i for i in items if set(i.get("tags", [])) & tags]
        if sort == "alpha":
            items.sort(key=lambda i: i["title"].lower())
        else:
            items.sort(key=lambda i: (i["rating"] is None, -(i["rating"] or 0)))

        return {"shelves": shelves, "current": shelf_key, "all_tags": sorted(all_tags),
                "items": [{"id": i["id"], "title": i["title"], "author": i.get("author", ""),
                           "rating": i.get("rating"), "tags": i.get("tags", []),
                           "cover": self.files.url(i.get("cover_path"))} for i in items]}

    def add_shelf(self, name):
        data = self.data
        name = name.strip()
        if not name:
            return {"ok": False, "error": "Нужно название."}
        key = f"shelf{core.new_id(data, 'shelf')}"
        data["library"]["shelves"][key] = {"name": name}
        self._save()
        return {"ok": True, "key": key}

    def rename_shelf(self, key, name):
        name = name.strip()
        if not name:
            return {"ok": False, "error": "Нужно название."}
        self.data["library"]["shelves"][key]["name"] = name
        self._save()
        return {"ok": True}

    def delete_shelf(self, key):
        data = self.data
        if len(data["library"]["shelves"]) <= 1:
            return {"ok": False, "error": "Должна остаться хотя бы одна полка."}
        for i in data["library"]["items"]:
            if i["shelf"] == key:
                self.files.delete(i.get("cover_path"))
        data["library"]["items"] = [i for i in data["library"]["items"] if i["shelf"] != key]
        del data["library"]["shelves"][key]
        self._save()
        return {"ok": True}

    def get_lib_item(self, item_id):
        i = next((x for x in self.data["library"]["items"] if x["id"] == item_id), None)
        if i is None:
            return None
        return {"id": i["id"], "title": i["title"], "author": i.get("author", ""),
                "shelf": i["shelf"], "rating": i.get("rating"), "tags": i.get("tags", []),
                "review": i.get("review", ""), "cover_path": i.get("cover_path"),
                "cover": self.files.url(i.get("cover_path"))}

    def save_lib_item(self, payload):
        data = self.data
        title = (payload.get("title") or "").strip()
        if not title:
            return {"ok": False, "error": "Нужно название."}
        editing = payload.get("id") is not None
        item = None
        if editing:
            item = next((x for x in data["library"]["items"] if x["id"] == payload["id"]), None)
            if item is None:
                return {"ok": False}
            item_id = item["id"]
        else:
            item_id = core.new_id(data, "libitem")

        # обложка уже загружена через /upload/cover — здесь только id
        old_cover = item.get("cover_path") if item else None
        stored = payload.get("cover_path")
        if old_cover and old_cover != stored:
            self.files.delete(old_cover)

        fields = {"title": title, "shelf": payload["shelf"],
                  "rating": payload.get("rating"), "tags": payload.get("tags", []),
                  "review": (payload.get("review") or "").strip(),
                  "author": (payload.get("author") or "").strip(),
                  "cover_path": stored}
        if editing:
            item.update(fields)
        else:
            data["library"]["items"].append({"id": item_id,
                                             "added": core.today().isoformat(), **fields})
        self._save()
        return {"ok": True}

    def delete_lib_item(self, item_id):
        data = self.data
        item = next((i for i in data["library"]["items"] if i["id"] == item_id), None)
        if item:
            self.files.delete(item.get("cover_path"))
        data["library"]["items"] = [i for i in data["library"]["items"] if i["id"] != item_id]
        self._save()
        return {"ok": True}

    # ---------- звук / музыка / настройки ----------

    def get_sounds(self):
        """Звуки интерфейса -> {имя: URL статики}. Файлы с Mixkit
        (Sound Effects Free License — без указания авторства)."""
        out = {}
        if SOUNDS_DIR.is_dir():
            for p in sorted(SOUNDS_DIR.glob("*.mp3")):
                out[p.stem] = f"/assets/sounds/{p.name}"
        return out

    def get_music(self):
        s = ensure_settings(self.data)
        return self.files.url(s.get("music_path"))

    def save_settings(self, settings):
        s = ensure_settings(self.data)
        if "music_path" in settings and s.get("music_path") \
                and settings["music_path"] != s.get("music_path"):
            self.files.delete(s["music_path"])
        for k in DEFAULT_SETTINGS:
            if k in settings:
                s[k] = settings[k]
        for k in ("pomo_work", "pomo_rest"):
            try:
                s[k] = max(1, min(240, int(s[k])))
            except (TypeError, ValueError):
                s[k] = DEFAULT_SETTINGS[k]
        self._save()
        return {"ok": True}

    # ---------- сброс ----------

    def reset_progress(self):
        data = self.data
        t = core.today().isoformat()
        for cat in data["categories"].values():
            for sub in cat["subcategories"].values():
                sub["baseline"] = 0
                sub["peak"] = 0
                sub["last_activity"] = t
        data["completions"] = []
        for task in data["tasks"]:
            task["done"] = False
            task["done_date"] = None
        for goal in data["goals"]:
            goal["done"] = False
            goal["done_date"] = None
        self._save()
        return {"ok": True}
