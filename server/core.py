# -*- coding: utf-8 -*-
"""Чистая игровая логика «Системы»: ранги, затухание, бонусы, схема данных.

Извлечено из system.py для веб-сервера. Никакого UI и никакого файлового IO:
персистентность — забота слоя хранения (server/storage.py), поэтому save_data
здесь — заглушка, а «сегодня» может переопределяться датой клиента
(часовой пояс пользователя важнее часового пояса сервера).
"""

import calendar as cal_module
import datetime
import json
import re
from contextvars import ContextVar

# Дата «сегодня» глазами клиента (заголовок X-Client-Date) — на время запроса.
CLIENT_TODAY: ContextVar = ContextVar("CLIENT_TODAY", default=None)


def today():
    override = CLIENT_TODAY.get()
    return override if override is not None else datetime.date.today()


def save_data(data):
    """Заглушка для совместимости: в вебе данные сохраняет слой хранения
    после каждого запроса, менявшего их."""


DECAY_PRESETS = {
    "fast":   {"label": "Быстро (2 дня льготы, пол 40%)",    "grace": 2,    "floor": 40,  "rate": 4.5},
    "medium": {"label": "Средне (5 дней льготы, пол 55%)",    "grace": 5,    "floor": 55,  "rate": 2.2},
    "slow":   {"label": "Медленно (10 дней льготы, пол 70%)", "grace": 10,   "floor": 70,  "rate": 1.2},
    "none":   {"label": "Не затухает",                         "grace": None, "floor": 100, "rate": 0},
}

DEFAULT_CATEGORY_PRESETS = {
    "body":       {"name": "Тело",       "decay": "fast"},
    "mind":       {"name": "Разум",      "decay": "medium"},
    "craft":      {"name": "Мастерство", "decay": "slow"},
    "discipline": {"name": "Дисциплина", "decay": "fast"},
    "venture":    {"name": "Дело",       "decay": "none"},
}

# Пороги рангов: модель Дрейфуса + ориентир «10000 часов до экспертизы».
# Диапазон S — 65 000..99 999; S+ начинается с 100 000, потолка нет,
# шкала прогресса для S+ не показывается.
RANKS = [("E", 0), ("D", 500), ("C", 8000), ("B", 20000), ("A", 40000), ("S", 65000)]
SPLUS_THRESHOLD = 100_000
RANK_LABELS = {"E": "Новичок", "D": "Продвинутый новичок", "C": "Компетентный практик",
               "B": "Профессионал", "A": "Эксперт", "S": "Мастер", "S+": "Мастер+"}
DIFFICULTY_XP = {"light": 5, "medium": 15, "heavy": 35}
DIFFICULTY_LABELS = {"light": "лёгкая", "medium": "средняя", "heavy": "тяжёлая"}
GOAL_XP = {"small": 80, "medium": 200, "large": 450}
GOAL_SUBTASK_SHARE = 0.8

def subtask_xp_each(goal):
    subs = goal.get("subtasks") or []
    if not subs:
        return 0
    total = GOAL_XP[goal["size"]]
    return round(total * GOAL_SUBTASK_SHARE / len(subs))


def goal_bonus_xp(goal):
    subs = goal.get("subtasks") or []
    total = GOAL_XP[goal["size"]]
    if not subs:
        return total
    return total - subtask_xp_each(goal) * len(subs)


def goal_progress_pct(goal):
    subs = goal.get("subtasks") or []
    if not subs:
        return None
    done = sum(1 for s in subs if s["done"])
    return round(done / len(subs) * 100)
GOAL_LABELS = {"small": "небольшая", "medium": "средняя", "large": "крупная"}
QUALITY_MULTIPLIERS = [
    ("Сделал меньше, чем планировал", 0.5),
    ("Сделал, как планировал", 1.0),
    ("Сделал больше или лучше, чем планировал", 1.5),
]
LEVEL_XP_STEP = 200
WEEKDAY_NAMES = ["Пн", "Вт", "Ср", "Чт", "Пт", "Сб", "Вс"]
MOOD_LABELS = {1: "тяжело", 2: "так себе", 3: "обычно", 4: "хорошо", 5: "отлично"}
RU_MONTHS_GEN = ["января", "февраля", "марта", "апреля", "мая", "июня",
                 "июля", "августа", "сентября", "октября", "ноября", "декабря"]


def format_date_ru(d):
    return f"{d.day} {RU_MONTHS_GEN[d.month - 1]} {d.year}"

BG = "#080b14"
SURFACE = "#111a2e"
SURFACE_ALT = "#0c1120"
BORDER = "#26324f"
BORDER_SOFT = "#1a2338"
TEXT_PRIMARY = "#e7edfb"
TEXT_SECONDARY = "#aab6da"
TEXT_MUTED = "#7c88ad"
TEXT_FAINT = "#57628a"
ACCENT = "#3d7dff"
ACCENT_DIM = "#1f3d78"
DANGER = "#ef5a6f"
SUCCESS = "#34d399"
def new_id(data, kind):
    n = data["next_ids"][kind]
    data["next_ids"][kind] = n + 1
    return n


def decay_values(preset_key):
    p = DECAY_PRESETS[preset_key]
    return {"grace": p["grace"], "floor": p["floor"], "rate": p["rate"]}


def default_data():
    t = today().isoformat()
    categories = {}
    for key, preset in DEFAULT_CATEGORY_PRESETS.items():
        categories[key] = {
            "name": preset["name"],
            "decay": decay_values(preset["decay"]),
            "subcategories": {"general": {"name": "Общее", "baseline": 0, "peak": 0, "last_activity": t,
                                           "decay_override": None}},
        }
    return {
        "profile": {"name": "Охотник", "avatar_path": None, "fields": []},
        "categories": categories,
        "routines": [
            {"id": 2, "title": "Физика: раздел курса", "category": "mind", "subcategory": "general",
             "difficulty": "medium", "days": list(range(7))},
        ],
        "tasks": [],
        "goals": [
            {"id": 1, "title": "Довести food-to-go до тестовых продаж", "category": "venture",
             "subcategory": "general", "size": "large", "done": False, "done_date": None},
        ],
        "completions": [],
        "finance": {"entries": []},
        "diary": {},
        "snapshots": {},
        "notes": [],
        "library": {
            "shelves": {"shelf1": {"name": "Книги"}, "shelf2": {"name": "Фильмы"}},
            "items": [],
        },
        "next_ids": {"routine": 3, "task": 1, "goal": 2, "finance": 1, "category": 1, "subcategory": 1,
                     "field": 1, "note": 1, "shelf": 3, "libitem": 1},
    }


def migrate_legacy_v1(data):
    """Очень старый формат (плоские stats без категорий) -> v2 (категории/подкатегории)."""
    if "categories" in data:
        return data
    new_categories = {}
    for key, sub_data in data.get("stats", {}).items():
        preset = DEFAULT_CATEGORY_PRESETS.get(key, {"name": key.capitalize(), "decay": "medium"})
        new_categories[key] = {
            "name": preset["name"], "decay": preset["decay"],
            "subcategories": {"general": {
                "name": "Общее",
                "baseline": sub_data.get("baseline", 0),
                "peak": sub_data.get("peak", 0),
                "last_activity": sub_data.get("last_activity", today().isoformat()),
            }},
        }
    new_quests = []
    for q in data.get("quests", []):
        new_quests.append({"id": q["id"], "title": q["title"], "category": q.get("stat", "body"),
                            "subcategory": "general", "difficulty": q["difficulty"], "type": q["type"]})
    new_completions = []
    for c in data.get("completions", []):
        new_completions.append({"date": c["date"], "quest_id": c["quest_id"],
                                 "category": c.get("stat", "body"), "subcategory": "general", "xp": c["xp"]})
    max_id = max([q["id"] for q in new_quests], default=0)
    return {
        "profile": {"name": "Охотник", "avatar_path": None},
        "categories": new_categories,
        "quests": new_quests,
        "completions": new_completions,
        "next_quest_id": data.get("next_quest_id", max_id + 1),
        "next_cat_id": 1,
        "next_sub_id": 1,
    }


def migrate_v2_to_v3(data):
    """Квесты daily/weekly -> рутины/задачи/цели."""
    if "routines" in data:
        return data
    routines, goals, completions = [], [], []
    for q in data.get("quests", []):
        if q["type"] == "daily":
            routines.append({"id": q["id"], "title": q["title"], "category": q["category"],
                              "subcategory": q["subcategory"], "difficulty": q["difficulty"],
                              "days": list(range(7))})
        else:
            goals.append({"id": q["id"], "title": q["title"], "category": q["category"],
                           "subcategory": q["subcategory"], "size": "medium", "done": False, "done_date": None})
    routine_ids = {r["id"] for r in routines}
    for c in data.get("completions", []):
        if c["quest_id"] in routine_ids:
            completions.append({"date": c["date"], "type": "routine", "ref_id": c["quest_id"],
                                 "category": c["category"], "subcategory": c["subcategory"], "xp": c["xp"]})
    next_ids = {
        "routine": max([r["id"] for r in routines], default=0) + 1,
        "task": 1,
        "goal": max([g["id"] for g in goals], default=0) + 1,
        "finance": 1,
        "category": data.get("next_cat_id", 1),
        "subcategory": data.get("next_sub_id", 1),
    }
    return {
        "profile": data.get("profile", {"name": "Охотник", "avatar_path": None}),
        "categories": data["categories"],
        "routines": routines,
        "tasks": [],
        "goals": goals,
        "completions": completions,
        "finance": {"entries": []},
        "next_ids": next_ids,
    }


def ensure_defaults(data):
    data["profile"].setdefault("fields", [])
    data["next_ids"].setdefault("field", 1)
    data.setdefault("diary", {})
    data.setdefault("snapshots", {})
    data.setdefault("notes", [])
    data.setdefault("library", {"shelves": {"shelf1": {"name": "Книги"}, "shelf2": {"name": "Фильмы"}},
                                 "items": []})
    data["next_ids"].setdefault("note", 1)
    data["next_ids"].setdefault("shelf", 3)
    data["next_ids"].setdefault("libitem", 1)
    for goal in data.get("goals", []):
        goal.setdefault("subtasks", [])
    # Дисциплина теперь защищённая, автоматическая характеристика — убираем то, что раньше
    # могло на неё напрямую ссылаться (старый стартовый квест "Подъём в 5:30" и подобное).
    data["routines"] = [r for r in data.get("routines", []) if r["category"] != "discipline"]
    data["tasks"] = [t for t in data.get("tasks", []) if t["category"] != "discipline"]
    data["goals"] = [g for g in data.get("goals", []) if g["category"] != "discipline"]
    for cat in data["categories"].values():
        if isinstance(cat["decay"], str):
            cat["decay"] = decay_values(cat["decay"])
        for sub in cat["subcategories"].values():
            sub.setdefault("decay_override", None)
    return data


def finance_balance(data):
    return sum(e["amount"] if e["type"] == "income" else -e["amount"] for e in data["finance"]["entries"])


def rank_for_xp(xp):
    if xp >= SPLUS_THRESHOLD:
        return "S+"
    rank = RANKS[0][0]
    for name, threshold in RANKS:
        if xp >= threshold:
            rank = name
        else:
            break
    return rank


def next_rank_letter(current_rank):
    if current_rank in ("S", "S+"):
        return "S+"
    letters = [r[0] for r in RANKS]
    idx = letters.index(current_rank)
    return letters[idx + 1] if idx + 1 < len(letters) else "S+"


def next_threshold(xp):
    for _, threshold in RANKS:
        if xp < threshold:
            return threshold
    # диапазон S: следующий порог — S+ (100 000); выше — потолка нет
    return SPLUS_THRESHOLD


def prev_threshold(xp):
    prev = 0
    for _, threshold in RANKS:
        if xp >= threshold:
            prev = threshold
        else:
            break
    return SPLUS_THRESHOLD if xp >= SPLUS_THRESHOLD else prev


def effective_value(cfg, sub_data):
    baseline = sub_data["baseline"]
    peak = sub_data["peak"]
    last = datetime.date.fromisoformat(sub_data["last_activity"])
    days_since = (today() - last).days
    if cfg["grace"] is None or days_since <= cfg["grace"] or peak == 0:
        return baseline, days_since
    drop = peak * (cfg["rate"] / 100) * (days_since - cfg["grace"])
    floor_value = peak * cfg["floor"] / 100
    return round(max(floor_value, baseline - drop)), days_since


def get_decay_cfg(data, cat_key, sub_key=None):
    cat = data["categories"][cat_key]
    if sub_key is not None:
        override = cat["subcategories"][sub_key].get("decay_override")
        if override is not None:
            return override
    return cat["decay"]


def category_total(data, cat_key):
    """Среднее эффективных значений подкатегорий. Именно среднее, а не сумма:
    категория не должна раздуваться до высокого ранга от одного лишь
    количества подкатегорий."""
    cat = data["categories"][cat_key]
    subs = cat["subcategories"]
    if not subs:
        return 0
    total = 0
    for sub_key, sub in subs.items():
        cfg = get_decay_cfg(data, cat_key, sub_key)
        total += effective_value(cfg, sub)[0]
    return round(total / len(subs))


def category_peak_total(data, cat_key):
    subs = data["categories"][cat_key]["subcategories"]
    if not subs:
        return 0
    return round(sum(sub["peak"] for sub in subs.values()) / len(subs))


def take_snapshot(data):
    """Раз в день сохраняет текущее эффективное значение каждой характеристики —
    без этого нельзя честно посчитать 'рост/падение за день' в дневнике."""
    date_iso = today().isoformat()
    if date_iso in data["snapshots"]:
        return
    snap = {}
    for cat_key, cat in data["categories"].items():
        snap[cat_key] = {}
        for sub_key, sub in cat["subcategories"].items():
            cfg = get_decay_cfg(data, cat_key, sub_key)
            snap[cat_key][sub_key] = effective_value(cfg, sub)[0]
    data["snapshots"][date_iso] = snap
    save_data(data)


def _snapshot_mean(sub_values):
    """Среднее значений подкатегорий из снимка — та же агрегация, что у category_total."""
    if not sub_values:
        return 0
    return round(sum(sub_values.values()) / len(sub_values))


def diary_growth(data, date_iso):
    """Изменение по каждой категории за указанный день. None, если нет данных для сравнения
    (снимок не был сделан в этот или соседний день)."""
    if date_iso not in data["snapshots"]:
        return None
    start_snap = data["snapshots"][date_iso]
    if date_iso == today().isoformat():
        end_totals = {k: category_total(data, k) for k in data["categories"]}
    else:
        next_date = (datetime.date.fromisoformat(date_iso) + datetime.timedelta(days=1)).isoformat()
        if next_date not in data["snapshots"]:
            return None
        end_snap = data["snapshots"][next_date]
        end_totals = {k: _snapshot_mean(end_snap.get(k, {})) for k in data["categories"]}
    start_totals = {k: _snapshot_mean(start_snap.get(k, {})) for k in data["categories"]}
    return {k: end_totals.get(k, 0) - start_totals.get(k, 0) for k in data["categories"]}


def add_xp(data, cat_key, sub_key, gained):
    cfg = get_decay_cfg(data, cat_key, sub_key)
    sub = data["categories"][cat_key]["subcategories"][sub_key]
    cur, _ = effective_value(cfg, sub)
    new_value = cur + gained
    sub["baseline"] = new_value
    sub["peak"] = max(sub["peak"], new_value)
    sub["last_activity"] = today().isoformat()


def subtract_xp(data, cat_key, sub_key, amount):
    cfg = get_decay_cfg(data, cat_key, sub_key)
    sub = data["categories"][cat_key]["subcategories"][sub_key]
    cur, _ = effective_value(cfg, sub)
    sub["baseline"] = max(0, cur - amount)
    sub["last_activity"] = today().isoformat()


def profile_level(data):
    total = sum(category_total(data, k) for k in data["categories"])
    level = total // LEVEL_XP_STEP + 1
    into_level = total % LEVEL_XP_STEP
    return int(level), int(into_level), LEVEL_XP_STEP


def repeat_multiplier(data, sub_key):
    t = today().isoformat()
    count = sum(1 for c in data["completions"]
                if c["date"] == t and c["subcategory"] == sub_key and c["type"] in ("routine", "task"))
    if count == 0:
        return 1.0
    if count == 1:
        return 0.7
    return 0.4


def routine_active_today(routine):
    return today().weekday() in routine["days"]


def routine_done_today(data, routine_id):
    t = today().isoformat()
    return any(c["date"] == t and c["type"] == "routine" and c["ref_id"] == routine_id
               for c in data["completions"])


DISCIPLINE_BONUS_RATE = 0.30
DISCIPLINE_BONUS_MIN = 5
DISCIPLINE_BONUS_MAX = 30
PROTECTED_CATEGORY = "discipline"


def bonus_30(total_xp):
    """Единая формула пропорционального бонуса: 30% от суммы XP, округление до целого.
    Используется для дневного бонуса Дисциплины и бонуса за этап Проекта."""
    return int(total_xp * 0.30 + 0.5)


def discipline_bonus_amount(data):
    """Бонус за закрытие всех рутин дня: 30% от суммы XP запланированных на сегодня
    рутин, но не меньше 5 и не больше 30. Плоский бонус был лазейкой: день с одной
    лёгкой рутиной давал бонус втрое больше самой рутины."""
    total = sum(DIFFICULTY_XP[r["difficulty"]] for r in data["routines"] if routine_active_today(r))
    return max(DISCIPLINE_BONUS_MIN, min(DISCIPLINE_BONUS_MAX, bonus_30(total)))


# --- Проекты: открытые процессы, в отличие от Целей с фиксированным списком подзадач ---

PROJECT_HORIZONS = {
    "short": {"label": "короткий (~3 мес)", "min": 300, "max": 600},
    "medium": {"label": "средний (3–12 мес)", "min": 600, "max": 1500},
    "long": {"label": "длинный (1+ год)", "min": 1500, "max": 4000},
}
PROJECT_STATUS_LABELS = {"active": "активен", "paused": "на паузе",
                         "done": "завершён", "dropped": "заброшен"}


def discipline_bonus_granted_today(data):
    t = today().isoformat()
    return any(c["date"] == t and c["type"] == "discipline_bonus" for c in data["completions"])


def routines_today_progress(data):
    active = [r for r in data["routines"] if routine_active_today(r)]
    done = [r for r in active if routine_done_today(data, r["id"])]
    return done, active


def all_routines_done_today(data):
    done, active = routines_today_progress(data)
    return bool(active) and len(done) == len(active)



def _items_referencing(data, category, subcategory=None):
    def match(item):
        if item["category"] != category:
            return False
        return subcategory is None or item["subcategory"] == subcategory
    return sum(match(x) for x in data["routines"]) + sum(match(x) for x in data["tasks"]) + \
        sum(match(x) for x in data["goals"])


def _remove_items_referencing(data, category, subcategory=None):
    def keep(item):
        if item["category"] != category:
            return True
        return subcategory is not None and item["subcategory"] != subcategory
    data["routines"] = [r for r in data["routines"] if keep(r)]
    data["tasks"] = [t for t in data["tasks"] if keep(t)]
    data["goals"] = [g for g in data["goals"] if keep(g)]



def format_routine_days(routine):
    if set(routine["days"]) == set(range(7)):
        return "каждый день"
    return " ".join(WEEKDAY_NAMES[d] for d in sorted(routine["days"]))



def diary_preview(entry):
    if not entry:
        return ""
    if entry.get("mode") == "freeform":
        text = entry.get("text", "")
    else:
        text = entry.get("good") or entry.get("bad") or entry.get("adjust") or ""
    text = text.strip().replace("\n", " ")
    return (text[:60] + "…") if len(text) > 60 else text



def note_preview(note):
    text = note.get("text", "").strip().replace("\n", " ")
    return (text[:70] + "…") if len(text) > 70 else text

