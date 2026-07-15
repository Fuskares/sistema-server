/* ============ Система — фронтенд ============
   Веб-версия: общается с сервером по HTTP (/api, /auth, /upload, /files).
   Сессия — HttpOnly-cookie; работает в любом браузере, включая мобильный. */

"use strict";

window.APP_BUILD = "web1";

const $ = sel => document.querySelector(sel);

let CONST = null;     // константы из бэкенда
let STATE = null;     // текущее состояние (get_state)
let openModals = [];  // стек открытых окон

/* ---------- HTTP-мост к серверу ----------
   Сессия — HttpOnly-cookie, поэтому картинки/музыка в <img>/<audio> работают
   без токенов. «Сегодня» сервер узнаёт из X-Client-Date — иначе день закрывался
   бы по часовому поясу сервера, а не твоему. */

async function api(name, ...args) {
  const r = await fetch("/api/" + name, {
    method: "POST",
    headers: {
      "Content-Type": "application/json",
      "X-Client-Date": localISO(new Date()),
    },
    body: JSON.stringify(args),
  });
  if (r.status === 401) {
    showAuthScreen();
    throw new Error("unauthorized");
  }
  if (!r.ok) {
    let msg = "api " + name + " failed";
    try {
      const j = await r.json();
      if (j && j.error) { toast(j.error, "", 2400); msg = j.error; }
    } catch (e) { /* не JSON */ }
    console.error("api error", name, msg);
    throw new Error(msg);
  }
  return r.json();
}

/* Загрузка файла на сервер. Возвращает {path: id, data: url, name} —
   ту же форму, что раньше давали pick_*-диалоги, — или null при отмене. */
function uploadFile(kind, { multiple = false } = {}) {
  return new Promise(resolve => {
    const inp = document.createElement("input");
    inp.type = "file";
    inp.accept = kind === "music" ? "audio/*" : "image/*";
    inp.multiple = multiple;
    inp.onchange = async () => {
      const files = [...inp.files];
      if (!files.length) return resolve(null);
      const out = [];
      for (const f of files) {
        const fd = new FormData();
        fd.append("file", f);
        try {
          const r = await fetch("/upload/" + kind, { method: "POST", body: fd });
          const j = await r.json();
          if (j.ok) out.push(j);
          else toast(j.error || "Не удалось загрузить файл", "", 2200);
        } catch (e) {
          toast("Не удалось загрузить файл", "", 2200);
        }
      }
      resolve(multiple ? out : (out[0] || null));
    };
    inp.click();
  });
}

/* ---------- утилиты ---------- */

function esc(s) {
  return String(s ?? "").replace(/[&<>"']/g, c =>
    ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[c]));
}

function fmtMoney(n) {
  return Math.round(n).toLocaleString("ru-RU") + " ₽";
}

function fileName(p) {
  return String(p || "").split(/[\\/]/).pop();
}

function localISO(d) {
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}-${String(d.getDate()).padStart(2, "0")}`;
}

/* ---------- иконки (тонкая линия) ---------- */

function svg(inner) {
  return `<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.7" stroke-linecap="round" stroke-linejoin="round">${inner}</svg>`;
}

const I = {
  bolt: svg('<path d="M13 2 4 14h6l-1 8 9-12h-6l1-8z"/>'),
  calendar: svg('<rect x="3" y="5" width="18" height="16" rx="2"/><path d="M8 3v4M16 3v4M3 10h18"/>'),
  list: svg('<path d="M4 6h16M4 12h16M4 18h10"/>'),
  journal: svg('<path d="M5 4a2 2 0 0 1 2-2h11a1 1 0 0 1 1 1v18a1 1 0 0 1-1 1H7a2 2 0 0 1-2-2z"/><path d="M9 2v20"/>'),
  note: svg('<path d="M5 3h14a1 1 0 0 1 1 1v12l-5 5H6a1 1 0 0 1-1-1z"/><path d="M15 21v-5h5"/>'),
  books: svg('<path d="M4 19.5A2.5 2.5 0 0 1 6.5 17H20"/><path d="M6.5 2H20v20H6.5A2.5 2.5 0 0 1 4 19.5v-15A2.5 2.5 0 0 1 6.5 2z"/>'),
  coins: svg('<circle cx="12" cy="12" r="9"/><path d="M10 16.5v-9h3a2.25 2.25 0 0 1 0 4.5h-3M9 14.5h4"/>'),
  gear: svg('<circle cx="12" cy="12" r="3"/><path d="M19.4 15a1.7 1.7 0 0 0 .34 1.87l.06.06a2 2 0 1 1-2.83 2.83l-.06-.06a1.7 1.7 0 0 0-1.87-.34 1.7 1.7 0 0 0-1 1.55V21a2 2 0 1 1-4 0v-.09a1.7 1.7 0 0 0-1.11-1.55 1.7 1.7 0 0 0-1.87.34l-.06.06a2 2 0 1 1-2.83-2.83l.06-.06a1.7 1.7 0 0 0 .34-1.87 1.7 1.7 0 0 0-1.55-1H3a2 2 0 1 1 0-4h.09a1.7 1.7 0 0 0 1.55-1.11 1.7 1.7 0 0 0-.34-1.87l-.06-.06A2 2 0 1 1 7.07 4.2l.06.06a1.7 1.7 0 0 0 1.87.34h.08a1.7 1.7 0 0 0 1-1.55V3a2 2 0 1 1 4 0v.09a1.7 1.7 0 0 0 1 1.55h.08a1.7 1.7 0 0 0 1.87-.34l.06-.06a2 2 0 1 1 2.83 2.83l-.06.06a1.7 1.7 0 0 0-.34 1.87v.08a1.7 1.7 0 0 0 1.55 1H21a2 2 0 1 1 0 4h-.09a1.7 1.7 0 0 0-1.55 1z"/>'),
  sliders: svg('<path d="M4 21v-7M4 10V3M12 21v-9M12 8V3M20 21v-5M20 12V3"/><path d="M2 14h4M10 8h4M18 16h4"/>'),
  plus: svg('<path d="M12 5v14M5 12h14"/>'),
  x: svg('<path d="M18 6 6 18M6 6l12 12"/>'),
  pencil: svg('<path d="M17 3a2.8 2.8 0 1 1 4 4L7.5 20.5 2 22l1.5-5.5z"/>'),
  undo: svg('<path d="M3 7v6h6"/><path d="M3 13a9 9 0 1 0 3-7.7L3 7"/>'),
  check: svg('<path d="M20 6 9 17l-5-5"/>'),
  chevL: svg('<path d="M15 18l-6-6 6-6"/>'),
  chevR: svg('<path d="M9 18l6-6-6-6"/>'),
  filter: svg('<path d="M22 3H2l8 9.5V19l4 2v-8.5L22 3z"/>'),
  target: svg('<circle cx="12" cy="12" r="8"/><path d="M12 2v4M12 18v4M2 12h4M18 12h4"/><circle cx="12" cy="12" r="1.5"/>'),
  timer: svg('<circle cx="12" cy="13" r="8"/><path d="M12 9.5v3.5l2.5 2.5"/><path d="M9 2h6"/>'),
  project: svg('<rect x="3" y="7" width="18" height="13" rx="2"/><path d="M9 7V5a2 2 0 0 1 2-2h2a2 2 0 0 1 2 2v2"/>'),
  home: svg('<path d="M3 11.5 12 4l9 7.5"/><path d="M5.5 10v9a1 1 0 0 0 1 1H9v-5a1 1 0 0 1 1-1h4a1 1 0 0 1 1 1v5h2.5a1 1 0 0 0 1-1v-9"/>'),
  chevDown: svg('<path d="M6 9l6 6 6-6"/>'),
  dots: '<svg viewBox="0 0 24 24" fill="currentColor"><circle cx="5" cy="12" r="2"/><circle cx="12" cy="12" r="2"/><circle cx="19" cy="12" r="2"/></svg>',
};

/* ---------- ранги ---------- */

function rankCls(r) { return "rank-" + (r === "S+" ? "Splus" : r); }
function rankTitle(r) { return (CONST && CONST.rank_labels && CONST.rank_labels[r]) || ""; }
function rankChip(r) {
  return `<span class="rank-chip ${rankCls(r)}" title="${esc(rankTitle(r))}">ранг ${r}</span>`;
}

/* ---------- звук (файлы из assets/sounds, стиль sci-fi UI) ---------- */

const Sound = {
  ctx: null,
  buffers: {},
  loadPromise: null,
  get on() { return !!(STATE && STATE.settings && STATE.settings.sound); },
  ensure() {
    if (!this.ctx) {
      try { this.ctx = new (window.AudioContext || window.webkitAudioContext)(); }
      catch (e) { return null; }
    }
    if (this.ctx.state === "suspended") this.ctx.resume();
    return this.ctx;
  },
  load() {
    if (!this.loadPromise) this.loadPromise = this._load();
    return this.loadPromise;
  },
  async _load() {
    const ctx = this.ensure();
    if (!ctx) return;
    let files;
    try { files = await api("get_sounds"); }
    catch (e) { console.warn("sounds fetch failed", e); return; }
    for (const [name, uri] of Object.entries(files || {})) {
      try {
        const resp = await fetch(uri);
        const raw = await resp.arrayBuffer();
        const buffer = await ctx.decodeAudioData(raw);
        // пропускаем тишину в начале записи, чтобы клик был мгновенным
        const ch = buffer.getChannelData(0);
        let start = 0;
        while (start < ch.length && Math.abs(ch[start]) < 0.012) start++;
        this.buffers[name] = { buffer, offset: Math.max(0, start / buffer.sampleRate - 0.005) };
      } catch (e) {
        console.warn("sound decode failed:", name, e);
      }
    }
  },
  play(name, gain = 0.5, maxDur = null) {
    if (!this.on) return;
    const ctx = this.ensure();
    const b = this.buffers[name];
    if (!ctx || !b) return;
    const src = ctx.createBufferSource();
    src.buffer = b.buffer;
    const g = ctx.createGain();
    g.gain.value = gain;
    if (maxDur && b.buffer.duration - b.offset > maxDur) {
      // мягко гасим длинную запись, а не обрезаем щелчком
      const t0 = ctx.currentTime;
      g.gain.setValueAtTime(gain, t0 + maxDur - 0.3);
      g.gain.linearRampToValueAtTime(0.0001, t0 + maxDur);
      src.stop(t0 + maxDur + 0.05);
    }
    src.connect(g).connect(ctx.destination);
    src.start(0, b.offset);
  },
  click() { this.play("click", 0.3); },        // сухой клик интерфейса
  open() { this.play("open", 0.28); },         // появление окна
  done() { this.play("done", 0.5); },          // завершение задачи
  positive() { this.play("positive", 0.5, 2.2); }, // закрытие цели
  hint() { this.play("hint", 0.6, 1.6); },     // звонок Pomodoro
  deep() { this.play("deep", 0.55); },         // закрытие дня / повышение ранга
};

/* ---------- музыка ---------- */

const Music = {
  loadedPath: null,
  pending: false,
  async apply() {
    const s = STATE.settings;
    const player = $("#music-player");
    player.volume = s.music_volume ?? 0.4;
    if (s.music_on && s.music_path) {
      if (this.loadedPath !== s.music_path) {
        const data = await api("get_music");
        if (data) { player.src = data; this.loadedPath = s.music_path; }
        else return;
      }
      player.play().catch(() => { this.pending = true; });
    } else {
      player.pause();
    }
  },
};

async function saveSettings(patch) {
  Object.assign(STATE.settings, patch);
  await api("save_settings", STATE.settings);
  Music.apply();
}

/* ---------- тосты (по центру экрана) ---------- */

function toast(text, cls = "", dur = 1500) {
  const el = document.createElement("div");
  el.className = "toast " + cls;
  el.textContent = text;
  $("#toast-root").appendChild(el);
  requestAnimationFrame(() => requestAnimationFrame(() => el.classList.add("show")));
  setTimeout(() => {
    el.classList.remove("show");
    setTimeout(() => el.remove(), 250);
  }, dur);
}

/* ---------- модальные окна ---------- */

function openModal(title, { width = 480, onClose = null } = {}) {
  document.dispatchEvent(new CustomEvent("mnav:willOpenModal"));
  const overlay = document.createElement("div");
  overlay.className = "overlay";
  overlay.innerHTML = `<div class="modal" style="max-width:${width}px">
    <div class="modal-head"><h3>${esc(title)}</h3><button class="modal-close">${I.x}</button></div>
    <div class="modal-body"></div>
    <div class="modal-foot" style="display:none"></div>
  </div>`;
  $("#modal-root").appendChild(overlay);
  const m = {
    overlay,
    body: overlay.querySelector(".modal-body"),
    foot: overlay.querySelector(".modal-foot"),
    onClose, rerender: null, closed: false,
    close() {
      if (m.closed) return;
      m.closed = true;
      openModals = openModals.filter(x => x !== m);
      if (m.onClose) m.onClose();
      overlay.classList.remove("show");
      setTimeout(() => overlay.remove(), 200);
      // все окна закрыты — мы снова на дашборде
      if (!openModals.length && typeof setMnavActive === "function") setMnavActive("home");
    },
    setFoot(html) {
      m.foot.style.display = "flex";
      m.foot.innerHTML = html;
    },
    setTitle(t) { overlay.querySelector(".modal-head h3").textContent = t; },
  };
  overlay.querySelector(".modal-close").onclick = () => m.close();
  let downOnOverlay = false;
  overlay.addEventListener("pointerdown", e => { downOnOverlay = e.target === overlay; });
  overlay.addEventListener("click", e => { if (e.target === overlay && downOnOverlay) m.close(); });
  openModals.push(m);
  requestAnimationFrame(() => requestAnimationFrame(() => overlay.classList.add("show")));
  Sound.open();
  return m;
}

function uiConfirm(title, text, { danger = false, okLabel = "Да" } = {}) {
  return new Promise(res => {
    let settled = false;
    const m = openModal(title, { width: 380, onClose: () => { if (!settled) res(false); } });
    m.body.innerHTML = `<div style="font-size:13.5px;line-height:1.5;color:var(--text-2)">${esc(text)}</div>`;
    m.setFoot(`<div class="spacer"></div>
      <button class="soft-btn" data-role="cancel">Отмена</button>
      <button class="${danger ? "soft-btn danger" : "accent-btn"}" data-role="ok">${esc(okLabel)}</button>`);
    m.foot.querySelector('[data-role=cancel]').onclick = () => m.close();
    m.foot.querySelector('[data-role=ok]').onclick = () => { settled = true; res(true); m.close(); };
  });
}

function uiPrompt(title, { label = "", value = "", number = false, hint = "" } = {}) {
  return new Promise(res => {
    let settled = false;
    const m = openModal(title, { width: 380, onClose: () => { if (!settled) res(null); } });
    m.body.innerHTML = `${hint ? `<div class="hint" style="margin-bottom:8px">${esc(hint)}</div>` : ""}
      <div class="field">${label ? `<label>${esc(label)}</label>` : ""}
      <input type="text" data-role="inp" ${number ? 'inputmode="decimal"' : ""}></div>`;
    const inp = m.body.querySelector("[data-role=inp]");
    inp.value = value ?? "";
    m.setFoot(`<div class="spacer"></div>
      <button class="soft-btn" data-role="cancel">Отмена</button>
      <button class="accent-btn" data-role="ok">Ок</button>`);
    const submit = () => {
      const v = inp.value.trim();
      if (!v) { inp.classList.add("invalid"); return; }
      if (number && isNaN(parseFloat(v.replace(",", ".")))) { inp.classList.add("invalid"); return; }
      settled = true;
      res(v);
      m.close();
    };
    m.foot.querySelector("[data-role=cancel]").onclick = () => m.close();
    m.foot.querySelector("[data-role=ok]").onclick = submit;
    inp.addEventListener("keydown", e => { if (e.key === "Enter") submit(); });
    setTimeout(() => inp.focus(), 60);
  });
}

function qualityDialog(title, options) {
  return new Promise(res => {
    let settled = false;
    const m = openModal("Оцени качество", { width: 400, onClose: () => { if (!settled) res(null); } });
    m.body.innerHTML = `<div style="font-weight:600;margin-bottom:4px">${esc(title)}</div>
      <div class="hint" style="margin-bottom:12px">Насколько глубоко ты в это погрузился?</div>
      ${options.map((o, i) => `<button class="quality-option" data-i="${i}">
        <span class="q-label">${esc(o.label)}</span><span class="q-xp">+${o.xp} XP</span>
      </button>`).join("")}`;
    m.body.querySelectorAll(".quality-option").forEach(btn => {
      btn.onclick = () => { settled = true; res(options[+btn.dataset.i].mult); m.close(); };
    });
  });
}

/* ---------- прогресс-бары (анимация от старого значения) ---------- */

const lastPct = {};

function setBar(el, key, pct) {
  if (!el) return;
  const i = el.querySelector("i");
  const from = lastPct[key] ?? 0;
  i.style.transition = "none";
  i.style.width = from + "%";
  requestAnimationFrame(() => requestAnimationFrame(() => {
    i.style.transition = "";
    i.style.width = pct + "%";
  }));
  lastPct[key] = pct;
}

/* ---------- часы и таймер до полуночи ---------- */

/* ---------- Pomodoro ----------
   Состояние живёт на уровне приложения: окно можно закрыть,
   таймер продолжает тикать. XP не даёт — это чистый инструмент фокуса.
   Фазы не переключаются сами: после каждого интервала приложение
   спрашивает пользователя, что дальше. */

const Pomo = {
  running: false,
  phase: "work",     // 'work' | 'rest' | 'work_done' | 'rest_done'
  endsAt: null,      // timestamp конца текущей фазы (null в фазах ожидания)
  timer: null,
  onUpdate: null,    // колбэк открытого окна Pomodoro

  cfg() {
    const s = (STATE && STATE.settings) || {};
    return { work: s.pomo_work || 25, rest: s.pomo_rest || 5 };
  },
  beginPhase(p) {
    closePomoPrompt();
    this.phase = p;
    this.endsAt = Date.now() + this.cfg()[p] * 60000;
    if (!this.timer) this.timer = setInterval(() => this.tick(), 500);
    this.tick();
  },
  start() {
    this.running = true;
    this.beginPhase("work");
  },
  startRest() { this.beginPhase("rest"); },
  backToWork() { this.beginPhase("work"); },
  stop() {
    closePomoPrompt();
    this.running = false;
    this.endsAt = null;
    if (this.timer) { clearInterval(this.timer); this.timer = null; }
    updatePomoChip();
    if (this.onUpdate) this.onUpdate();
  },
  remain() {
    return this.running && this.endsAt ? Math.max(0, this.endsAt - Date.now()) : 0;
  },
  tick() {
    if (!this.running) return;
    if (this.endsAt && Date.now() >= this.endsAt) {
      if (this.phase === "work") {
        this.phase = "work_done";
        this.endsAt = null;
        // три звоночка после работы
        Sound.hint();
        setTimeout(() => Sound.hint(), 900);
        setTimeout(() => Sound.hint(), 1800);
      } else if (this.phase === "rest") {
        this.phase = "rest_done";
        this.endsAt = null;
        Sound.hint();
      }
      showPomoPrompt();
    }
    updatePomoChip();
    if (this.onUpdate) this.onUpdate();
  },
  fmt(ms) {
    const s = Math.ceil(ms / 1000);
    return `${String(Math.floor(s / 60)).padStart(2, "0")}:${String(s % 60).padStart(2, "0")}`;
  },
  phaseLabel() {
    return { work: "работа", rest: "отдых",
             work_done: "работа окончена", rest_done: "отдых окончен" }[this.phase];
  },
};

/* Окошко после истечения интервала: следующий этап — только по действию пользователя. */
let pomoPromptModal = null;

function closePomoPrompt() {
  if (!pomoPromptModal) return;
  const p = pomoPromptModal;
  pomoPromptModal = null;
  p.close();
}

function showPomoPrompt() {
  if (pomoPromptModal || !Pomo.running) return;
  const isWork = Pomo.phase === "work_done";
  const m = openModal("Pomodoro", { width: 360, onClose: () => { pomoPromptModal = null; } });
  pomoPromptModal = m;
  const cfg = Pomo.cfg();
  m.body.innerHTML = isWork
    ? `<div class="pomo-big-box">
        <div class="cap">время работы вышло</div>
        <div class="pomo-big num">${String(cfg.work).padStart(2, "0")}:00</div>
        <div class="hint" style="margin-top:10px">Интервал работы (${cfg.work} мин) завершён. Что дальше?</div>
      </div>`
    : `<div class="pomo-big-box">
        <div class="cap">отдых окончен</div>
        <div class="pomo-big num">${String(cfg.rest).padStart(2, "0")}:00</div>
        <div class="hint" style="margin-top:10px">Отдых (${cfg.rest} мин) завершён.</div>
      </div>`;
  m.setFoot(isWork
    ? `<div class="spacer"></div>
       <button class="soft-btn" data-role="finish">Закончить работу</button>
       <button class="accent-btn" data-role="rest">Отдохнуть</button>`
    : `<div class="spacer"></div>
       <button class="accent-btn" data-role="work">Вернуться к работе</button>`);
  if (isWork) {
    m.foot.querySelector("[data-role=rest]").onclick = () => Pomo.startRest();
    m.foot.querySelector("[data-role=finish]").onclick = () => Pomo.stop();
  } else {
    m.foot.querySelector("[data-role=work]").onclick = () => Pomo.backToWork();
  }
}

function updatePomoChip() {
  const el = $("#pomo-box");
  if (!el) return;
  if (!Pomo.running) { el.hidden = true; return; }
  el.hidden = false;
  el.querySelector(".pomo-time").textContent = Pomo.endsAt ? Pomo.fmt(Pomo.remain()) : "00:00";
  el.querySelector(".pomo-phase").textContent = Pomo.phaseLabel();
  el.classList.toggle("rest", Pomo.phase === "rest");
}

function showPomodoro() {
  const m = openModal("Pomodoro", { width: 380, onClose: () => { Pomo.onUpdate = null; } });
  let renderedPhase = null;

  function render() {
    const cfg = Pomo.cfg();
    renderedPhase = Pomo.running ? Pomo.phase : "off";
    if (Pomo.running && (Pomo.phase === "work" || Pomo.phase === "rest")) {
      const total = cfg[Pomo.phase] * 60000;
      m.body.innerHTML = `
        <div class="pomo-big-box">
          <div class="cap">сейчас — <span data-role="pphase">${Pomo.phaseLabel()}</span></div>
          <div class="pomo-big num" data-role="ptime">${Pomo.fmt(Pomo.remain())}</div>
          <div class="bar ${Pomo.phase === "rest" ? "success" : ""}" data-role="pbar" style="margin-top:12px"><i style="width:${100 - Pomo.remain() / total * 100}%"></i></div>
          <div class="hint" style="margin-top:10px">работа ${cfg.work} мин · отдых ${cfg.rest} мин · следующий этап — после твоего подтверждения</div>
        </div>`;
      m.setFoot(`<div class="spacer"></div><button class="soft-btn" data-role="stop">Стоп</button>`);
      m.foot.querySelector("[data-role=stop]").onclick = () => { Pomo.stop(); render(); };
    } else if (Pomo.running && Pomo.phase === "work_done") {
      m.body.innerHTML = `
        <div class="pomo-big-box">
          <div class="cap">время работы вышло</div>
          <div class="pomo-big num">00:00</div>
          <div class="hint" style="margin-top:10px">Интервал работы (${cfg.work} мин) завершён. Что дальше?</div>
        </div>`;
      m.setFoot(`<div class="spacer"></div>
        <button class="soft-btn" data-role="finish">Закончить работу</button>
        <button class="accent-btn" data-role="rest">Отдохнуть</button>`);
      m.foot.querySelector("[data-role=rest]").onclick = () => Pomo.startRest();
      m.foot.querySelector("[data-role=finish]").onclick = () => Pomo.stop();
    } else if (Pomo.running && Pomo.phase === "rest_done") {
      m.body.innerHTML = `
        <div class="pomo-big-box">
          <div class="cap">отдых окончен</div>
          <div class="pomo-big num">00:00</div>
          <div class="hint" style="margin-top:10px">Отдых (${cfg.rest} мин) завершён.</div>
        </div>`;
      m.setFoot(`<div class="spacer"></div>
        <button class="accent-btn" data-role="work">Вернуться к работе</button>`);
      m.foot.querySelector("[data-role=work]").onclick = () => Pomo.backToWork();
    } else {
      m.body.innerHTML = `
        <div class="hint" style="margin-bottom:12px">Работа и отдых чередуются, но следующий этап начинается
        только после твоего подтверждения. Таймер тикает в фоне, даже если это окно закрыто —
        статус виден в шапке. XP за таймер не начисляется.</div>
        <div class="field-row">
          <div class="field"><label>Работа, минут</label>
            <input type="text" data-role="pwork" inputmode="numeric" value="${cfg.work}"></div>
          <div class="field"><label>Отдых, минут</label>
            <input type="text" data-role="prest" inputmode="numeric" value="${cfg.rest}"></div>
        </div>`;
      m.setFoot(`<div class="spacer"></div><button class="accent-btn" data-role="start">Старт</button>`);
      m.foot.querySelector("[data-role=start]").onclick = async () => {
        const w = m.body.querySelector("[data-role=pwork]");
        const r = m.body.querySelector("[data-role=prest]");
        if (!/^\d+$/.test(w.value.trim()) || +w.value < 1) { w.classList.add("invalid"); return; }
        if (!/^\d+$/.test(r.value.trim()) || +r.value < 1) { r.classList.add("invalid"); return; }
        await api("save_settings", { pomo_work: +w.value, pomo_rest: +r.value });
        STATE.settings.pomo_work = +w.value;
        STATE.settings.pomo_rest = +r.value;
        Pomo.start();
      };
    }
  }

  Pomo.onUpdate = () => {
    const nowPhase = Pomo.running ? Pomo.phase : "off";
    if (nowPhase !== renderedPhase) { render(); return; }
    const t = m.body.querySelector("[data-role=ptime]");
    if (!t || !Pomo.endsAt) return;
    const tot = Pomo.cfg()[Pomo.phase] * 60000;
    t.textContent = Pomo.fmt(Pomo.remain());
    const bar = m.body.querySelector("[data-role=pbar]");
    bar.querySelector("i").style.width = `${100 - Pomo.remain() / tot * 100}%`;
  };
  render();
}

function updateClock() {
  const el = $("#clock-time");
  if (!el) return;
  const d = new Date();
  el.textContent = d.toLocaleTimeString("ru-RU");
  $("#clock-date").textContent = d.toLocaleDateString("ru-RU",
    { day: "numeric", month: "long", weekday: "long" });
}

function updateMidnight() {
  const els = document.querySelectorAll("[data-role=midnight]");
  if (!els.length) return;
  const now = new Date();
  const mid = new Date(now);
  mid.setHours(24, 0, 0, 0);
  let s = Math.max(0, Math.floor((mid - now) / 1000));
  const h = Math.floor(s / 3600), m = Math.floor((s % 3600) / 60), sec = s % 60;
  const txt = `${String(h).padStart(2, "0")}:${String(m).padStart(2, "0")}:${String(sec).padStart(2, "0")}`;
  els.forEach(e => { e.textContent = txt; });
}

function startClock() {
  setInterval(() => {
    updateClock();
    updateMidnight();
    if (STATE && localISO(new Date()) !== STATE.today_iso) refresh();
  }, 1000);
}

/* ---------- основной рендер ---------- */

async function refresh() {
  STATE = await api("get_state");
  renderTopbar();
  renderStats();
  renderToday();
  renderDailyChip();
  Music.apply();
  for (const m of [...openModals]) if (m.rerender) m.rerender();
}

function renderTopbar() {
  const p = STATE.profile, lv = STATE.level;
  $("#topbar").innerHTML = `
    <div id="profile-box" title="профиль">
      ${p.avatar
        ? `<img class="avatar" src="${p.avatar}" alt="">`
        : `<div class="avatar avatar-fallback">${esc((p.name[0] || "?").toUpperCase())}</div>`}
      <div>
        <div class="profile-name">${esc(p.name)}</div>
        <div class="profile-sub">
          <span class="num level-num">Уровень ${lv.level}</span>
          <div class="bar" id="level-bar" style="width:110px"><i></i></div>
          <span class="num">${lv.into}/${lv.step}</span>
        </div>
      </div>
    </div>
    <div id="pomo-box" hidden title="Pomodoro — открыть">
      <div class="pomo-time num"></div>
      <div class="cap">pomodoro · <span class="pomo-phase"></span></div>
    </div>
    <div id="clock-box">
      <div id="clock-time" class="num"></div>
      <div id="clock-date"></div>
    </div>`;
  setBar($("#level-bar"), "__level", lv.into / lv.step * 100);
  $("#profile-box").onclick = () => showProfile();
  $("#pomo-box").onclick = () => showPomodoro();
  updateClock();
  updatePomoChip();
}

const NAV_ITEMS = [
  ["daily", I.bolt, "Ежедневный квест", () => showDaily(), true],
  ["calendar", I.calendar, "Календарь", () => showCalendar()],
  ["quests", I.list, "Все квесты", () => showAllQuests()],
  ["projects", I.project, "Проекты", () => showProjects()],
  ["pomodoro", I.timer, "Pomodoro", () => showPomodoro()],
  ["diary", I.journal, "Дневник", () => showDiary()],
  ["notes", I.note, "Заметки", () => showNotes()],
  ["library", I.books, "Библиотека", () => showLibrary()],
  ["finance", I.coins, "Финансы", () => showFinance()],
  ["settings", I.gear, "Настройки", () => showSettings()],
];

function buildNav() {
  $("#nav").innerHTML = NAV_ITEMS.map(([key, icon, label, , primary]) =>
    `<button class="nav-btn ${primary ? "primary" : ""}" data-nav="${key}">${icon}<span>${label}</span></button>`
  ).join("");
  NAV_ITEMS.forEach(([key, , , fn]) => {
    $(`[data-nav=${key}]`).onclick = fn;
  });
  $("#btn-manager").onclick = () => showManager();
  $("#btn-add").onclick = () => showAddChooser();
  buildMobileNav();
}

/* ---------- нижняя навигация на телефоне (по макету) ----------
   Одна цельная панель. Свёрнута: 4 частые иконки + круглая кнопка
   «три точки» по центру, высота ~60px. Тап по центру — вся панель
   плавно растёт вверх, открывая сетку 3×3 со всеми разделами;
   иконка центра меняется на крестик. Активный раздел подсвечен. */

let mnavActive = "home";

function setMnavActive(key) {
  mnavActive = key;
  document.querySelectorAll("#mnav-quick [data-mnav]").forEach(b =>
    b.classList.toggle("active", b.dataset.mnav === key));
}

function collapseMnav() {
  document.body.classList.remove("mnav-open");
  const c = document.querySelector(".mnav-center");
  if (c) c.innerHTML = I.dots;
}

function mnavGo(key, fn) {
  collapseMnav();
  [...openModals].forEach(m => m.close());
  setMnavActive(key);
  if (fn) fn();
}

/* самые частые (особенно срочные) разделы — в свёрнутом ряду;
   в раскрытой сетке их нет, чтобы не дублировать */
const MNAV_QUICK = ["calendar", "quests", "notes", "finance"];

function buildMobileNav() {
  const byKey = Object.fromEntries(NAV_ITEMS.map(it => [it[0], it]));
  const quick = MNAV_QUICK.map(k => byKey[k]);
  // «Ежедневный квест» слит с дашбордом, частые — уже в нижнем ряду
  const gridItems = NAV_ITEMS.filter(([k]) => k !== "daily" && !MNAV_QUICK.includes(k));

  const quickBtn = ([key, icon, label]) =>
    `<button class="mnav-btn" data-mnav="${key}" title="${esc(label)}">${icon}</button>`;

  $("#mnav").innerHTML = `
    <div id="mnav-grid">
      ${gridItems.map(([key, icon, label]) =>
        `<button class="mnav-grid-btn" data-mnav-grid="${key}">${icon}<span>${esc(label)}</span></button>`).join("")}
    </div>
    <div id="mnav-quick">
      ${quickBtn(quick[0])}${quickBtn(quick[1])}
      <button class="mnav-btn mnav-center" data-mnav-toggle title="Все разделы">${I.dots}</button>
      ${quickBtn(quick[2])}${quickBtn(quick[3])}
    </div>`;

  const panel = $("#mnav");
  quick.forEach(([key, , , fn]) => {
    panel.querySelector(`[data-mnav="${key}"]`).onclick = () => mnavGo(key, fn);
  });
  gridItems.forEach(([key, , , fn]) => {
    panel.querySelector(`[data-mnav-grid="${key}"]`).onclick = () => mnavGo(key, fn);
  });
  panel.querySelector("[data-mnav-toggle]").onclick = () => {
    const open = document.body.classList.toggle("mnav-open");
    panel.querySelector(".mnav-center").innerHTML = open ? I.x : I.dots;
  };
}

function statNote(x) {
  // S+ — без потолка и без шкалы: просто текущее XP как есть.
  // S — обычная шкала до порога S+ (100 000).
  if (x.rank === "S+") return `${x.value.toLocaleString("ru-RU")} XP`;
  return `${x.value.toLocaleString("ru-RU")} / ${x.hi.toLocaleString("ru-RU")} XP · осталось ${x.remain.toLocaleString("ru-RU")} до ранга ${x.next_rank}`;
}

let statsJustDragged = false;

function renderStats() {
  const el = $("#stats-list");
  el.innerHTML = STATE.categories.map(c => {
    const peak = c.peak_rank !== c.rank ? ` · пик: ${c.peak_rank}` : "";
    return `<div class="stat-card" data-key="${c.key}" draggable="true" title="перетащи, чтобы изменить порядок">
      <div class="stat-top">
        <span class="stat-name">${esc(c.name)}</span>
        <div class="stat-badges">
          ${c.decaying ? '<span class="decay-chip">затухает</span>' : ""}
          ${rankChip(c.rank)}
        </div>
      </div>
      ${c.rank === "S+" ? "" : '<div class="bar"><i></i></div>'}
      <div class="stat-note">${statNote(c)}${peak}</div>
    </div>`;
  }).join("");
  el.querySelectorAll(".stat-card").forEach(card => {
    const key = card.dataset.key;
    const c = STATE.categories.find(x => x.key === key);
    const bar = card.querySelector(".bar");
    if (bar) setBar(bar, "cat:" + key, c.pct);
    card.onclick = () => { if (!statsJustDragged) showCategoryDetail(key); };

    card.addEventListener("dragstart", e => {
      card.classList.add("dragging");
      e.dataTransfer.effectAllowed = "move";
      e.dataTransfer.setData("text/plain", key);
    });
    card.addEventListener("dragend", async () => {
      card.classList.remove("dragging");
      statsJustDragged = true;
      setTimeout(() => { statsJustDragged = false; }, 250);
      const order = [...el.querySelectorAll(".stat-card")].map(x => x.dataset.key);
      const current = STATE.categories.map(x => x.key);
      if (JSON.stringify(order) !== JSON.stringify(current)) {
        await api("reorder_categories", order);
        refresh();
      }
    });
  });
  if (!el._dndWired) {
    el._dndWired = true;
    el.addEventListener("dragover", e => {
      e.preventDefault();
      const dragging = el.querySelector(".stat-card.dragging");
      if (!dragging) return;
      const others = [...el.querySelectorAll(".stat-card:not(.dragging)")];
      const after = others.find(c => e.clientY < c.getBoundingClientRect().top + c.offsetHeight / 2);
      if (after) el.insertBefore(dragging, after);
      else el.appendChild(dragging);
    });
  }
}

function renderDailyChip() {
  const d = STATE.daily;
  // чип живёт в двух местах: в панели «Сегодня» (ПК) и в шапке (телефон)
  for (const el of [$("#daily-chip"), $("#daily-chip-m")]) {
    if (!el) continue;
    if (!d.total) { el.innerHTML = ""; continue; }
    const allDone = d.done === d.total;
    el.innerHTML = `<div class="daily-chip-inner ${allDone ? "done-all" : ""}">
      ${I.bolt}
      <span class="daily-chip-label">Дневной минимум: <b class="num">${d.done}/${d.total}</b>${d.bonus_granted ? " · Дисциплина +" + d.bonus_xp + " начислена" : ""}</span>
      <span class="daily-chip-timer" data-role="midnight"></span>
    </div>`;
    el.querySelector(".daily-chip-inner").onclick = () => showDaily();
  }
  updateMidnight();
}

/* ---------- строки списков ---------- */

function rowHTML(item, kind, opts = {}) {
  const done = !!item.done;
  const showActions = opts.actions !== false;
  let lead;
  if (done) {
    lead = `<div class="check checked">${I.check}</div>`;
  } else if (kind === "goal" && item.has_subtasks) {
    lead = `<div class="pct-badge num">${item.pct}%</div>`;
  } else {
    lead = `<div class="check" data-act="complete" title="клик — выполнить · правый клик — уточнить"></div>`;
  }
  const timeChip = item.time_start
    ? `<span class="time-chip num">${item.time_start}–${item.time_end}</span>` : "";
  const metas = [];
  if (kind === "task" && item.due_date) {
    metas.push(item.overdue
      ? `<span class="overdue">просрочено · до ${item.due_date}</span>`
      : `до ${item.due_date}`);
  }
  if (kind === "goal" && item.has_subtasks) metas.push(`${item.n_done}/${item.n_total} подзадач`);
  if (item.duration) metas.push(`≈ ${item.duration} мин`);
  const titleCls = (kind === "goal" && item.has_subtasks && !done) ? "row-title link" : "row-title";
  let actions = "";
  if (showActions) {
    actions = done
      ? `<button class="iconbtn" data-act="undo" title="отменить выполнение">${I.undo}</button>`
      : `<button class="iconbtn" data-act="edit" title="изменить">${I.pencil}</button>
         <button class="iconbtn danger" data-act="del" title="удалить">${I.x}</button>`;
  }
  return `<div class="row ${done ? "done" : ""}" data-kind="${kind}" data-id="${item.id}">
    ${lead}
    ${timeChip}
    <div class="row-main">
      <div class="${titleCls}">${esc(item.title)}</div>
      ${metas.length ? `<div class="row-meta">${metas.join(" · ")}</div>` : ""}
    </div>
    <span class="xp-chip">+${item.xp} <b>${esc(item.cat_name)}</b></span>
    ${actions ? `<div class="row-actions">${actions}</div>` : ""}
  </div>`;
}

function wireRows(container) {
  container.querySelectorAll(".row").forEach(row => {
    const kind = row.dataset.kind, id = +row.dataset.id;
    const title = row.querySelector(".row-title")?.textContent || "";
    const check = row.querySelector(".check[data-act=complete]");
    if (check) {
      check.onclick = () => handleComplete(kind, id, 1.0);
      check.oncontextmenu = e => { e.preventDefault(); handleQuality(kind, id); };
    }
    row.querySelectorAll("[data-act]").forEach(btn => {
      const act = btn.dataset.act;
      if (act === "undo") btn.onclick = () => handleUndo(kind, id);
      if (act === "edit") btn.onclick = () => editItem(kind, id);
      if (act === "del") btn.onclick = () => deleteItem(kind, id, title);
    });
    const link = row.querySelector(".row-title.link");
    if (link) link.onclick = () => showGoalDetail(id);
  });
}

/* Делит рутины и задачи дня на «по времени» (сортировка по началу окна)
   и «в течение дня» (без фиксированного времени). */
function splitByWindow(t) {
  const all = [
    ...t.routines.map(r => ({ ...r, _kind: "routine" })),
    ...t.tasks_due.map(x => ({ ...x, _kind: "task" })),
    ...t.tasks_done.map(x => ({ ...x, _kind: "task" })),
  ];
  const byTime = (a, b) => (a.done - b.done) || (a.time_start < b.time_start ? -1 : 1);
  const timed = all.filter(x => x.time_start).sort(byTime);
  const flexible = all.filter(x => !x.time_start)
    .sort((a, b) => (a.done - b.done) || (a._kind === b._kind ? 0 : a._kind === "routine" ? -1 : 1));
  return { timed, flexible };
}

/* ---------- сворачиваемые группы списка «Сегодня» ---------- */

let collapsedGroups = {};
try { collapsedGroups = JSON.parse(localStorage.getItem("collapsedGroups") || "{}"); } catch (e) {}

function groupHTML(key, label, innerHtml) {
  const collapsed = !!collapsedGroups[key];
  return `<div class="today-group ${collapsed ? "collapsed" : ""}" data-group="${key}">
    <button class="group-head">
      <span class="group-label">${esc(label)}</span>
      <span class="group-chevron">${I.chevDown}</span>
    </button>
    <div class="group-body">${innerHtml}</div>
  </div>`;
}

function wireGroups(root) {
  root.querySelectorAll(".today-group .group-head").forEach(btn => {
    btn.onclick = () => {
      const group = btn.closest(".today-group");
      const key = group.dataset.group;
      const nowCollapsed = !group.classList.contains("collapsed");
      group.classList.toggle("collapsed", nowCollapsed);
      collapsedGroups[key] = nowCollapsed;
      localStorage.setItem("collapsedGroups", JSON.stringify(collapsedGroups));
    };
  });
}

function renderToday() {
  const t = STATE.today;
  const { timed, flexible } = splitByWindow(t);
  let html = "";
  if (!timed.length && !flexible.length) {
    html += `<div class="empty-note">на сегодня ничего не запланировано</div>`;
  }
  if (timed.length) {
    html += groupHTML("timed", "по времени", timed.map(x => rowHTML(x, x._kind)).join(""));
  }
  if (flexible.length) {
    html += groupHTML("flexible", "в течение дня · без фиксированного времени",
      flexible.map(x => rowHTML(x, x._kind)).join(""));
  }
  if (t.future_count) {
    html += `<div class="future-note">запланировано: ${t.future_count} (см. календарь)</div>`;
  }
  if (t.goals.length) {
    html += groupHTML("goals", "цели", t.goals.map(g => rowHTML(g, "goal")).join(""));
  }
  const el = $("#today-list");
  el.innerHTML = html;
  wireRows(el);
  wireGroups(el);
}

/* ---------- выполнение / отмена ---------- */

async function handleComplete(kind, id, mult = 1.0) {
  const res = await api("complete_item", kind, id, mult);
  if (!res.ok) return;
  Sound.done();
  toast(`${res.cat_name}: +${res.gained} XP`);
  let delay = 800;
  if (res.discipline) {
    setTimeout(() => {
      toast(`Дисциплина: +${res.discipline.xp} XP — день закрыт полностью`, "success", 2100);
      Sound.deep();
    }, delay);
    delay += 900;
  }
  if (res.rank_up) {
    setTimeout(() => {
      toast(`Ранг повышен · ${res.cat_name} ${res.rank_before} → ${res.rank_after}`, "rank", 2200);
      Sound.deep();
    }, delay);
  }
  refresh();
}

async function handleQuality(kind, id) {
  const p = await api("completion_preview", kind, id);
  if (!p.ok) return;
  const mult = await qualityDialog(p.title, p.options);
  if (mult == null) return;
  handleComplete(kind, id, mult);
}

async function handleUndo(kind, id) {
  const r = await api("undo_item", kind, id);
  if (r.ok) refresh();
}

async function editItem(kind, id) {
  const item = await api("get_item", kind, id);
  if (!item) return;
  if (kind === "routine") showRoutineForm(item);
  else if (kind === "task") showTaskForm(item);
  else showGoalForm(item);
}

async function deleteItem(kind, id, title) {
  const ok = await uiConfirm("Удалить", `Удалить «${title}»?`, { danger: true, okLabel: "Удалить" });
  if (!ok) return;
  await api({ routine: "delete_routine", task: "delete_task", goal: "delete_goal" }[kind], id);
  refresh();
}

/* ---------- выбор категории/подкатегории в формах ---------- */

function catPickerHTML() {
  return `<div class="field-row">
    <div class="field"><label>Характеристика</label><select data-role="cat"></select></div>
    <div class="field"><label>Подкатегория</label><select data-role="sub"></select></div>
  </div>`;
}

function durationFieldHTML() {
  return `<div class="field"><label>Длительность, минут (необязательно)</label>
    <input type="text" data-role="duration" inputmode="numeric" placeholder="например, 45"></div>`;
}

function windowFieldHTML() {
  return `<div class="field"><label>Временное окно (необязательно)</label>
    <div style="display:flex;gap:8px;align-items:center">
      <input type="time" data-role="tstart" style="flex:1">
      <span style="color:var(--text-3)">—</span>
      <input type="time" data-role="tend" style="flex:1">
      <button class="ghost-btn" data-role="tclear" title="очистить окно">убрать</button>
    </div></div>`;
}

function wireWindowField(root, existing) {
  const s = root.querySelector("[data-role=tstart]");
  const e = root.querySelector("[data-role=tend]");
  if (existing?.time_start) s.value = existing.time_start;
  if (existing?.time_end) e.value = existing.time_end;
  root.querySelector("[data-role=tclear]").onclick = () => { s.value = ""; e.value = ""; };
}

/* Читает окно; возвращает {ok, start, end}. Валидацию целиком делает и бэкенд. */
function collectWindow(root) {
  const s = root.querySelector("[data-role=tstart]").value;
  const e = root.querySelector("[data-role=tend]").value;
  if (!s && !e) return { ok: true, start: null, end: null };
  if (!s || !e) {
    toast("У временного окна нужны и начало, и конец", "", 1800);
    return { ok: false };
  }
  if (e <= s) {
    toast("Конец окна должен быть позже начала", "", 1800);
    return { ok: false };
  }
  return { ok: true, start: s, end: e };
}

/* Читает поле длительности; возвращает {ok, value} — value null, если пусто. */
function collectDuration(root) {
  const inp = root.querySelector("[data-role=duration]");
  const raw = inp.value.trim();
  if (!raw) return { ok: true, value: null };
  if (!/^\d+$/.test(raw) || +raw <= 0) {
    inp.classList.add("invalid");
    toast("Длительность — целое число минут", "", 1700);
    return { ok: false, value: null };
  }
  return { ok: true, value: +raw };
}

function wireCatPicker(root, initCat, initSub) {
  const catSel = root.querySelector("[data-role=cat]");
  const subSel = root.querySelector("[data-role=sub]");
  const cats = STATE.categories.filter(c => !c.protected);
  catSel.innerHTML = cats.map(c => `<option value="${c.key}">${esc(c.name)}</option>`).join("");
  if (initCat && cats.some(c => c.key === initCat)) catSel.value = initCat;
  function loadSubs(sel) {
    const cat = cats.find(c => c.key === catSel.value);
    subSel.innerHTML = cat.subs.map(s => `<option value="${s.key}">${esc(s.name)}</option>`).join("");
    if (sel && cat.subs.some(s => s.key === sel)) subSel.value = sel;
  }
  catSel.onchange = () => loadSubs();
  loadSubs(initSub);
  return { get: () => ({ category: catSel.value, subcategory: subSel.value }) };
}

/* ---------- добавление: выбор типа ---------- */

function showAddChooser() {
  const m = openModal("Добавить", { width: 340 });
  const kinds = [
    ["routine", "Рутина", "повторяется по дням недели"],
    ["task", "Задача", "разовая, можно со сроком"],
    ["goal", "Цель", "крупная, можно с подзадачами"],
  ];
  m.body.innerHTML = kinds.map(([k, label, sub]) =>
    `<button class="quality-option" data-kind="${k}">
      <span class="q-label">${label}</span>
      <span class="q-xp" style="font-family:var(--sans);font-size:11px;color:var(--text-3)">${sub}</span>
    </button>`).join("");
  m.body.querySelectorAll("[data-kind]").forEach(btn => {
    btn.onclick = () => {
      const k = btn.dataset.kind;
      m.close();
      if (k === "routine") showRoutineForm(null);
      else if (k === "task") showTaskForm(null);
      else showGoalForm(null);
    };
  });
}

/* ---------- форма рутины ---------- */

function showRoutineForm(existing) {
  const m = openModal(existing ? "Изменить рутину" : "Новая рутина");
  const diffOpts = CONST.difficulty.map(d =>
    `<option value="${d.key}">${d.label} (${d.xp} XP)</option>`).join("");
  m.body.innerHTML = `
    <div class="field"><label>Название</label><input type="text" data-role="title"></div>
    ${catPickerHTML()}
    <div class="field"><label>Сложность</label><select data-role="diff">${diffOpts}</select></div>
    <div class="field-row">${durationFieldHTML()}</div>
    ${windowFieldHTML()}
    <div class="field"><label>Дни недели</label>
      <div class="day-toggles">${CONST.weekdays.map((w, i) =>
        `<button class="day-toggle" data-day="${i}">${w}</button>`).join("")}</div>
      <button class="ghost-btn" data-role="alldays" style="margin-top:6px">каждый день</button>
    </div>`;
  m.setFoot(`<div class="spacer"></div>
    <button class="soft-btn" data-role="cancel">Отмена</button>
    <button class="accent-btn" data-role="save">${existing ? "Сохранить" : "Добавить"}</button>`);

  const titleInp = m.body.querySelector("[data-role=title]");
  titleInp.value = existing ? existing.title : "";
  const picker = wireCatPicker(m.body, existing?.category, existing?.subcategory);
  const diffSel = m.body.querySelector("[data-role=diff]");
  if (existing) diffSel.value = existing.difficulty;
  if (existing?.duration) m.body.querySelector("[data-role=duration]").value = existing.duration;
  wireWindowField(m.body, existing);

  const days = new Set(existing ? existing.days : [0, 1, 2, 3, 4, 5, 6]);
  const toggles = m.body.querySelectorAll(".day-toggle");
  function paintDays() {
    toggles.forEach(t => t.classList.toggle("on", days.has(+t.dataset.day)));
  }
  toggles.forEach(t => {
    t.onclick = () => {
      const d = +t.dataset.day;
      days.has(d) ? days.delete(d) : days.add(d);
      paintDays();
    };
  });
  m.body.querySelector("[data-role=alldays]").onclick = () => {
    for (let i = 0; i < 7; i++) days.add(i);
    paintDays();
  };
  paintDays();

  m.foot.querySelector("[data-role=cancel]").onclick = () => m.close();
  m.foot.querySelector("[data-role=save]").onclick = async () => {
    const title = titleInp.value.trim();
    if (!title) { titleInp.classList.add("invalid"); return; }
    if (!days.size) { toast("Отметь хотя бы один день недели", "", 1700); return; }
    const dur = collectDuration(m.body);
    if (!dur.ok) return;
    const win = collectWindow(m.body);
    if (!win.ok) return;
    const r = await api("save_routine", {
      id: existing ? existing.id : null,
      title, ...picker.get(),
      difficulty: diffSel.value, days: [...days], duration: dur.value,
      time_start: win.start, time_end: win.end,
    });
    if (!r.ok) { toast(r.error || "Не сохранилось", "", 1700); return; }
    m.close();
    refresh();
  };
  setTimeout(() => titleInp.focus(), 60);
}

/* ---------- форма задачи ---------- */

function showTaskForm(existing, presetDue) {
  const m = openModal(existing ? "Изменить задачу" : "Новая задача");
  let due = existing ? existing.due_date : (presetDue || null);
  const diffOpts = CONST.difficulty.map(d =>
    `<option value="${d.key}">${d.label} (${d.xp} XP)</option>`).join("");
  m.body.innerHTML = `
    <div class="field"><label>Название</label><input type="text" data-role="title"></div>
    ${catPickerHTML()}
    <div class="field"><label>Сложность</label><select data-role="diff">${diffOpts}</select></div>
    <div class="field-row">${durationFieldHTML()}</div>
    ${windowFieldHTML()}
    <div class="field"><label>Срок</label>
      <div style="display:flex;gap:8px;align-items:center">
        <span class="num" data-role="duelabel" style="flex:1;color:var(--text-2);font-size:12.5px"></span>
        <button class="soft-btn" data-role="pickdate">выбрать день</button>
        <button class="ghost-btn" data-role="cleardate">убрать</button>
      </div>
    </div>`;
  m.setFoot(`<div class="spacer"></div>
    <button class="soft-btn" data-role="cancel">Отмена</button>
    <button class="accent-btn" data-role="save">${existing ? "Сохранить" : "Добавить"}</button>`);

  const titleInp = m.body.querySelector("[data-role=title]");
  titleInp.value = existing ? existing.title : "";
  const picker = wireCatPicker(m.body, existing?.category, existing?.subcategory);
  const diffSel = m.body.querySelector("[data-role=diff]");
  if (existing) diffSel.value = existing.difficulty;
  if (existing?.duration) m.body.querySelector("[data-role=duration]").value = existing.duration;
  wireWindowField(m.body, existing);

  const dueLabel = m.body.querySelector("[data-role=duelabel]");
  const updDue = () => { dueLabel.textContent = due || "без срока"; };
  updDue();
  m.body.querySelector("[data-role=pickdate]").onclick = async () => {
    const iso = await calendarPickDialog(due);
    if (iso) { due = iso; updDue(); }
  };
  m.body.querySelector("[data-role=cleardate]").onclick = () => { due = null; updDue(); };

  m.foot.querySelector("[data-role=cancel]").onclick = () => m.close();
  m.foot.querySelector("[data-role=save]").onclick = async () => {
    const title = titleInp.value.trim();
    if (!title) { titleInp.classList.add("invalid"); return; }
    const dur = collectDuration(m.body);
    if (!dur.ok) return;
    const win = collectWindow(m.body);
    if (!win.ok) return;
    const r = await api("save_task", {
      id: existing ? existing.id : null,
      title, ...picker.get(),
      difficulty: diffSel.value, due_date: due, duration: dur.value,
      time_start: win.start, time_end: win.end,
    });
    if (!r.ok) { toast(r.error || "Не сохранилось", "", 1700); return; }
    m.close();
    refresh();
  };
  setTimeout(() => titleInp.focus(), 60);
}

/* ---------- форма цели ---------- */

function showGoalForm(existing) {
  const m = openModal(existing ? "Изменить цель" : "Новая цель");
  const sizeOpts = CONST.goal_sizes.map(s =>
    `<option value="${s.key}">${s.label} (${s.xp} XP)</option>`).join("");
  m.body.innerHTML = `
    <div class="field"><label>Название</label><input type="text" data-role="title"></div>
    ${catPickerHTML()}
    <div class="field"><label>Масштаб</label><select data-role="size">${sizeOpts}</select></div>
    <div class="field"><label>Подзадачи — разбей цель на шаги (необязательно)</label>
      <div data-role="subs"></div>
      <button class="ghost-btn" data-role="addsub">+ подзадача</button>
    </div>`;
  m.setFoot(`<div class="spacer"></div>
    <button class="soft-btn" data-role="cancel">Отмена</button>
    <button class="accent-btn" data-role="save">${existing ? "Сохранить" : "Добавить"}</button>`);

  const titleInp = m.body.querySelector("[data-role=title]");
  titleInp.value = existing ? existing.title : "";
  const picker = wireCatPicker(m.body, existing?.category, existing?.subcategory);
  const sizeSel = m.body.querySelector("[data-role=size]");
  sizeSel.value = existing ? existing.size : "medium";

  const subsBox = m.body.querySelector("[data-role=subs]");
  let subRows = (existing?.subtasks || []).map(s => ({ ...s }));
  function renderSubs() {
    subsBox.innerHTML = subRows.map((s, idx) => `<div class="subtask-edit-row">
      ${s.done ? `<span class="done-mark">✓</span>` : ""}
      <input type="text" data-idx="${idx}" value="${esc(s.title || "")}" placeholder="шаг ${idx + 1}">
      <button class="iconbtn danger" data-del="${idx}" title="убрать">${I.x}</button>
    </div>`).join("");
    subsBox.querySelectorAll("input").forEach(inp => {
      inp.oninput = () => { subRows[+inp.dataset.idx].title = inp.value; };
    });
    subsBox.querySelectorAll("[data-del]").forEach(btn => {
      btn.onclick = () => { subRows.splice(+btn.dataset.del, 1); renderSubs(); };
    });
  }
  renderSubs();
  m.body.querySelector("[data-role=addsub]").onclick = () => {
    subRows.push({ id: null, title: "", done: false, done_date: null });
    renderSubs();
    const inputs = subsBox.querySelectorAll("input");
    if (inputs.length) inputs[inputs.length - 1].focus();
  };

  m.foot.querySelector("[data-role=cancel]").onclick = () => m.close();
  m.foot.querySelector("[data-role=save]").onclick = async () => {
    const title = titleInp.value.trim();
    if (!title) { titleInp.classList.add("invalid"); return; }
    const r = await api("save_goal", {
      id: existing ? existing.id : null,
      title, ...picker.get(),
      size: sizeSel.value, subtasks: subRows,
    });
    if (!r.ok) { toast(r.error || "Не сохранилось", "", 1700); return; }
    m.close();
    refresh();
  };
  setTimeout(() => titleInp.focus(), 60);
}

/* ---------- сетка месяца ---------- */

function monthGridHTML(data) {
  return `<div class="cal-nav">
      <button class="iconbtn" data-role="prev">${I.chevL}</button>
      <div class="cal-title">${esc(data.label)}</div>
      <button class="iconbtn" data-role="next">${I.chevR}</button>
    </div>
    <div class="cal-grid">
      ${data.weekdays.map(w => `<div class="cal-wd">${w}</div>`).join("")}
      ${data.weeks.map(wk => wk.map(day => day
        ? `<button class="cal-day ${day.today ? "today" : ""}" data-iso="${day.iso}">${day.day}${day.count ? '<span class="dot"></span>' : ""}</button>`
        : `<div class="cal-day empty"></div>`
      ).join("")).join("")}
    </div>`;
}

function wireMonthNav(container, ym, rerender) {
  container.querySelector("[data-role=prev]").onclick = () => {
    ym.month--;
    if (ym.month === 0) { ym.month = 12; ym.year--; }
    rerender();
  };
  container.querySelector("[data-role=next]").onclick = () => {
    ym.month++;
    if (ym.month === 13) { ym.month = 1; ym.year++; }
    rerender();
  };
}

function calendarPickDialog(initialIso) {
  return new Promise(res => {
    let settled = false;
    const d = initialIso ? new Date(initialIso) : new Date();
    const ym = { year: d.getFullYear(), month: d.getMonth() + 1 };
    const m = openModal("Выбор дня", { width: 360, onClose: () => { if (!settled) res(null); } });
    async function render() {
      const data = await api("get_month", ym.year, ym.month, "none");
      m.body.innerHTML = monthGridHTML(data);
      wireMonthNav(m.body, ym, render);
      m.body.querySelectorAll(".cal-day[data-iso]").forEach(b => {
        b.onclick = () => { settled = true; res(b.dataset.iso); m.close(); };
      });
    }
    render();
  });
}

/* ---------- ежедневный квест ---------- */

function showDaily() {
  const m = openModal("Ежедневный квест", { width: 440 });
  m.rerender = render;
  function render() {
    const d = STATE.daily;
    const rows = STATE.today.routines;
    let note;
    if (!d.total) note = "На сегодня рутин не запланировано.";
    else if (d.bonus_granted) note = `Выполнено ${d.done} из ${d.total} · Дисциплина +${d.bonus_xp} уже начислена`;
    else note = `Выполнено ${d.done} из ${d.total} · закрой все — получишь Дисциплина +${d.bonus_xp}`;
    m.body.innerHTML = `
      <div style="font-weight:600;font-size:13.5px;margin-bottom:4px">Дневной минимум</div>
      <div class="daily-progress-note ${d.bonus_granted ? "granted" : ""}">${note}</div>
      <div class="bar ${d.total && d.done === d.total ? "success" : ""}" data-role="dbar"><i></i></div>
      <div style="margin-top:12px">
        ${(() => {
          const timed = rows.filter(r => r.time_start);
          const flexible = rows.filter(r => !r.time_start);
          let h = "";
          if (timed.length && flexible.length) {
            h += `<div class="section-label">по времени</div>`
              + timed.map(r => rowHTML(r, "routine", { actions: false })).join("")
              + `<div class="section-label">в течение дня</div>`
              + flexible.map(r => rowHTML(r, "routine", { actions: false })).join("");
          } else {
            h += rows.map(r => rowHTML(r, "routine", { actions: false })).join("");
          }
          return h;
        })()}
      </div>
      <div class="daily-timer-box">
        <div class="cap">до конца дня</div>
        <div class="daily-timer" data-role="midnight"></div>
      </div>`;
    setBar(m.body.querySelector("[data-role=dbar]"), "__daily", d.total ? d.done / d.total * 100 : 0);
    wireRows(m.body);
    updateMidnight();
  }
  render();
}

/* ---------- календарь (задачи по дням) ---------- */

function showCalendar() {
  const now = new Date();
  const ym = { year: now.getFullYear(), month: now.getMonth() + 1 };
  const m = openModal("Календарь", { width: 400 });
  m.rerender = render;
  async function render() {
    const data = await api("get_month", ym.year, ym.month, "tasks");
    m.body.innerHTML = `<div class="hint" style="margin-bottom:10px">Нажми на день, чтобы добавить туда задачу. Точка — на день есть активные задачи.</div>`
      + monthGridHTML(data);
    wireMonthNav(m.body, ym, render);
    m.body.querySelectorAll(".cal-day[data-iso]").forEach(b => {
      b.onclick = () => showTaskForm(null, b.dataset.iso);
    });
  }
  render();
}

/* ---------- все квесты ---------- */

function showAllQuests() {
  const m = openModal("Все квесты", { width: 500 });
  let mode = "routines";
  m.rerender = render;

  function questRow(r, kind, { done = false, meta = "" } = {}) {
    return `<div class="row ${done ? "done" : ""}" data-kind="${kind}" data-id="${r.id}">
      <div class="row-main">
        <div class="row-title">${esc(r.title)}</div>
        <div class="row-meta">${esc(meta)}</div>
      </div>
      <span class="xp-chip">+${r.xp} <b>${esc(r.cat_name)}</b></span>
      <div class="row-actions">
        ${done ? "" : `<button class="iconbtn" data-act="edit" title="изменить">${I.pencil}</button>`}
        <button class="iconbtn danger" data-act="del" title="удалить">${I.x}</button>
      </div>
    </div>`;
  }

  async function render() {
    const q = await api("get_all_quests");
    let html = `<div class="tabs">
      <button class="tab ${mode === "routines" ? "active" : ""}" data-m="routines">рутины</button>
      <button class="tab ${mode === "tasks" ? "active" : ""}" data-m="tasks">задачи</button>
    </div>`;
    const withDur = (base, x) =>
      base
      + (x.time_start ? ` · ${x.time_start}–${x.time_end}` : "")
      + (x.duration ? ` · ≈ ${x.duration} мин` : "");
    if (mode === "routines") {
      html += q.routines.length
        ? q.routines.map(r => questRow(r, "routine", { meta: withDur(r.days_label, r) })).join("")
        : `<div class="empty-note">Рутин пока нет.</div>`;
    } else {
      const p = q.tasks.pending, dn = q.tasks.done;
      if (!p.length && !dn.length) html += `<div class="empty-note">Задач пока нет.</div>`;
      if (p.length) html += `<div class="section-label">активные</div>`
        + p.map(t => questRow(t, "task", { meta: withDur(t.due_date ? "до " + t.due_date : "без срока", t) })).join("");
      if (dn.length) html += `<div class="section-label">выполненные</div>`
        + dn.map(t => questRow(t, "task", { done: true, meta: withDur(t.due_date ? "до " + t.due_date : "без срока", t) })).join("");
    }
    m.body.innerHTML = html;
    m.body.querySelectorAll(".tab").forEach(t => {
      t.onclick = () => { mode = t.dataset.m; render(); };
    });
    m.body.querySelectorAll(".row").forEach(row => {
      const kind = row.dataset.kind, id = +row.dataset.id;
      const title = row.querySelector(".row-title").textContent;
      row.querySelectorAll("[data-act]").forEach(btn => {
        if (btn.dataset.act === "edit") btn.onclick = () => editItem(kind, id);
        if (btn.dataset.act === "del") btn.onclick = () => deleteItem(kind, id, title);
      });
    });
  }
  render();
}

/* ---------- детали цели (подзадачи) ---------- */

function showGoalDetail(goalId) {
  const m = openModal("Цель", { width: 460 });
  m.rerender = render;

  async function doSubtask(g, subId, mult) {
    const res = await api("complete_subtask", g.id, subId, mult);
    if (!res.ok) return;
    Sound.done();
    toast(`${res.cat_name}: +${res.gained} XP`);
    let delay = 800;
    if (res.goal_completed) {
      setTimeout(() => {
        toast(res.bonus > 0 ? `Цель закрыта · бонус +${res.bonus} XP` : "Цель закрыта", "success", 2100);
        Sound.positive();
      }, delay);
      delay += 900;
    }
    if (res.rank_up) {
      setTimeout(() => {
        toast(`Ранг повышен · ${res.cat_name} ${res.rank_before} → ${res.rank_after}`, "rank", 2200);
        Sound.deep();
      }, delay);
    }
    refresh();
  }

  async function render() {
    const g = await api("get_goal", goalId);
    if (!g) { m.close(); return; }
    m.setTitle(g.title);
    m.body.innerHTML = `
      <div class="hint" style="margin-bottom:8px">${esc(g.cat_name)} · ${g.size_label} цель · всего ${g.total_xp} XP</div>
      <div class="bar ${g.pct === 100 ? "success" : ""}" data-role="gbar"><i></i></div>
      <div class="stat-note" style="margin-bottom:8px">Выполнено ${g.n_done} из ${g.n_total} · ${g.pct}%</div>
      ${g.subtasks.map(s => `<div class="row ${s.done ? "done" : ""}" data-sub="${s.id}">
        ${s.done
          ? `<div class="check checked">${I.check}</div>`
          : `<div class="check" data-act="complete" title="клик — выполнить · правый клик — уточнить"></div>`}
        <div class="row-main"><div class="row-title">${esc(s.title)}</div></div>
        <span class="xp-chip">+${g.each_xp}</span>
        ${s.done ? `<div class="row-actions"><button class="iconbtn" data-act="undo" title="отменить">${I.undo}</button></div>` : ""}
      </div>`).join("")}
      ${g.pct === 100 && g.n_total ? `<div class="empty-note" style="color:var(--success)">Все подзадачи закрыты — бонус +${g.bonus_xp} XP уже начислен</div>` : ""}
      ${!g.n_total ? `<div class="empty-note">У этой цели нет подзадач — её можно закрыть с главного экрана.</div>` : ""}`;
    setBar(m.body.querySelector("[data-role=gbar]"), "goal:" + goalId, g.pct);
    m.body.querySelectorAll("[data-sub]").forEach(row => {
      const subId = +row.dataset.sub;
      const sub = g.subtasks.find(s => s.id === subId);
      const check = row.querySelector(".check[data-act=complete]");
      if (check) {
        check.onclick = () => doSubtask(g, subId, 1.0);
        check.oncontextmenu = async e => {
          e.preventDefault();
          const options = CONST.quality.map(q => ({ ...q, xp: Math.round(g.each_xp * q.mult) }));
          const mult = await qualityDialog(sub.title, options);
          if (mult != null) doSubtask(g, subId, mult);
        };
      }
      const undo = row.querySelector("[data-act=undo]");
      if (undo) undo.onclick = async () => {
        await api("undo_subtask", g.id, subId);
        refresh();
      };
    });
  }
  render();
}

/* ---------- детали характеристики ---------- */

function showCategoryDetail(catKey) {
  const m = openModal("Характеристика", { width: 440 });
  m.rerender = render;
  async function render() {
    const cats = await api("get_categories");
    const c = cats.find(x => x.key === catKey);
    if (!c) { m.close(); return; }
    m.setTitle(c.name);
    m.body.innerHTML = `
      ${c.protected ? `<div class="hint" style="margin-bottom:10px">Защищённая характеристика: растёт только автоматически, когда закрыты все рутины дня.</div>` : ""}
      ${c.subs.map(s => `<div class="subcat-card">
        <div class="stat-top">
          <span class="stat-name">${esc(s.name)}</span>
          <div class="stat-badges">${rankChip(s.rank)}</div>
        </div>
        ${s.rank === "S+" ? "" : `<div class="bar" data-sub="${s.key}"><i></i></div>`}
        <div class="stat-note">${statNote(s)}</div>
        <div style="display:flex;align-items:center;gap:4px;margin-top:6px">
          <span style="font-size:11px;color:var(--text-3);flex:1">затухание: ${s.override ? "своё" : "как у категории"}</span>
          ${c.protected ? "" : `<button class="ghost-btn" data-cal="${s.key}">откалибровать</button>`}
          <button class="ghost-btn" data-decay="${s.key}">затухание</button>
        </div>
      </div>`).join("")}`;
    c.subs.forEach(s => {
      const bar = m.body.querySelector(`.bar[data-sub="${s.key}"]`);
      if (bar) setBar(bar, `sub:${catKey}:${s.key}`, s.pct);
    });
    m.body.querySelectorAll("[data-decay]").forEach(btn => {
      btn.onclick = async () => {
        const subKey = btn.dataset.decay;
        const s = c.subs.find(x => x.key === subKey);
        const res = await showDecayEditor({ current: s.decay, allowInherit: true, isInherited: !s.override });
        if (res == null) return;
        await api("set_decay", catKey, subKey, res);
        refresh();
      };
    });
    m.body.querySelectorAll("[data-cal]").forEach(btn => {
      btn.onclick = () => {
        const s = c.subs.find(x => x.key === btn.dataset.cal);
        calibrateDialog(catKey, s.key, s.name, s.rank);
      };
    });
  }
  render();
}

/* ---------- калибровка уровня ---------- */

function rankSelectHTML(role, selected = "E") {
  return `<select data-role="${role}">${CONST.ranks.map(([r, thr]) =>
    `<option value="${r}" ${r === selected ? "selected" : ""}>${r} — ${esc(rankTitle(r))} (${thr.toLocaleString("ru-RU")} XP)</option>`).join("")}</select>`;
}

const CALIBRATE_WARNING = "Калибровка должна отражать реальный текущий уровень, а не желаемый. " +
  "Это честная ручная настройка, не способ накрутить прогресс.";

function calibrateDialog(catKey, subKey, subName, currentRank) {
  const m = openModal("Калибровка уровня", { width: 420 });
  const startSel = ["E", "D", "C", "B", "A", "S"].includes(currentRank) ? currentRank : "E";
  m.body.innerHTML = `
    <div style="font-weight:600;margin-bottom:6px">${esc(subName)}</div>
    <div class="hint" style="margin-bottom:12px">${CALIBRATE_WARNING}</div>
    <div class="field"><label>Реальный текущий уровень</label>${rankSelectHTML("rank", startSel)}</div>
    <div class="hint">Текущее и пиковое значение XP будут выставлены на порог выбранного ранга.</div>`;
  m.setFoot(`<div class="spacer"></div>
    <button class="soft-btn" data-role="cancel">Отмена</button>
    <button class="accent-btn" data-role="ok">Применить</button>`);
  m.foot.querySelector("[data-role=cancel]").onclick = () => m.close();
  m.foot.querySelector("[data-role=ok]").onclick = async () => {
    const rank = m.body.querySelector("[data-role=rank]").value;
    const r = await api("calibrate_subcategory", catKey, subKey, rank);
    if (!r.ok) { toast(r.error || "Не получилось", "", 1800); return; }
    m.close();
    toast(`Откалибровано: ${subName} → ранг ${rank}`, "", 1800);
    refresh();
  };
}

function newSubcategoryDialog(catKey) {
  const m = openModal("Новая подкатегория", { width: 420 });
  m.body.innerHTML = `
    <div class="field"><label>Название</label><input type="text" data-role="name"></div>
    <div class="field"><label>Стартовый уровень (необязательно)</label>${rankSelectHTML("rank", "E")}</div>
    <div class="hint">${CALIBRATE_WARNING}</div>`;
  m.setFoot(`<div class="spacer"></div>
    <button class="soft-btn" data-role="cancel">Отмена</button>
    <button class="accent-btn" data-role="ok">Добавить</button>`);
  const nameInp = m.body.querySelector("[data-role=name]");
  m.foot.querySelector("[data-role=cancel]").onclick = () => m.close();
  m.foot.querySelector("[data-role=ok]").onclick = async () => {
    const name = nameInp.value.trim();
    if (!name) { nameInp.classList.add("invalid"); return; }
    const rank = m.body.querySelector("[data-role=rank]").value;
    const r = await api("add_subcategory", catKey, name, rank);
    if (!r.ok) { toast(r.error || "Не получилось", "", 1800); return; }
    m.close();
    refresh();
  };
  setTimeout(() => nameInp.focus(), 60);
}

/* ---------- редактор затухания ---------- */

function showDecayEditor({ current = null, allowInherit = false, isInherited = false } = {}) {
  return new Promise(res => {
    let settled = false;
    const m = openModal("Скорость затухания", { width: 420, onClose: () => { if (!settled) res(null); } });
    const presets = Object.entries(CONST.decay_presets);
    const matched = presets.find(([, p]) =>
      current && p.grace === current.grace && p.floor === current.floor && p.rate === current.rate)?.[0] || null;
    let choice = (allowInherit && isInherited) ? "inherit" : (matched || (current ? "custom" : "medium"));
    const base = { grace: 5, floor: 55, rate: 2.2, ...(current || {}) };
    let noDecay = base.grace === null;

    function readCustom() {
      const g = m.body.querySelector("[data-role=grace]");
      const f = m.body.querySelector("[data-role=floor]");
      const r = m.body.querySelector("[data-role=rate]");
      if (g && !g.disabled && g.value.trim() !== "") base.grace = g.value.trim();
      if (f) base.floor = f.value.trim();
      if (r) base.rate = r.value.trim();
    }

    function render() {
      const opts = [];
      if (allowInherit) opts.push(["inherit", "как у категории"]);
      presets.forEach(([k, p]) => opts.push([k, p.label]));
      opts.push(["custom", "своё"]);
      m.body.innerHTML = `
        <div class="hint" style="margin-bottom:10px">Как быстро характеристика теряется без практики? Штрафов нет: значение просто постепенно снижается к «полу», пока не вернёшься к практике.</div>
        ${opts.map(([k, l]) => `<button class="decay-option ${choice === k ? "on" : ""}" data-k="${k}">
          <span class="radio"></span>${esc(l)}</button>`).join("")}
        <div class="decay-custom" style="display:${choice === "custom" ? "block" : "none"}">
          <label style="display:flex;align-items:center;gap:8px;margin-bottom:10px;font-size:12.5px;color:var(--text-2);cursor:pointer">
            <div class="switch ${noDecay ? "on" : ""}" data-role="nodecay"></div> не затухает
          </label>
          <div class="field"><label>Льгота, дней</label>
            <input type="text" data-role="grace" value="${noDecay ? "" : esc(base.grace ?? 5)}" ${noDecay ? "disabled" : ""}></div>
          <div class="field"><label>Пол, % от пика</label>
            <input type="text" data-role="floor" value="${esc(base.floor ?? 55)}"></div>
          <div class="field"><label>Потеря, % в день</label>
            <input type="text" data-role="rate" value="${esc(base.rate ?? 2.2)}"></div>
        </div>`;
      m.body.querySelectorAll(".decay-option").forEach(btn => {
        btn.onclick = () => { readCustom(); choice = btn.dataset.k; render(); };
      });
      const nd = m.body.querySelector("[data-role=nodecay]");
      if (nd) nd.onclick = () => { readCustom(); noDecay = !noDecay; render(); };
    }
    render();

    m.setFoot(`<div class="spacer"></div>
      <button class="soft-btn" data-role="cancel">Отмена</button>
      <button class="accent-btn" data-role="ok">Ок</button>`);
    m.foot.querySelector("[data-role=cancel]").onclick = () => m.close();
    m.foot.querySelector("[data-role=ok]").onclick = () => {
      if (choice === "inherit") { settled = true; res("inherit"); m.close(); return; }
      if (choice !== "custom") {
        const p = CONST.decay_presets[choice];
        settled = true;
        res({ grace: p.grace, floor: p.floor, rate: p.rate });
        m.close();
        return;
      }
      readCustom();
      const floor = parseInt(base.floor, 10);
      const rate = parseFloat(String(base.rate).replace(",", "."));
      let grace = null;
      if (!noDecay) {
        grace = parseInt(base.grace, 10);
        if (isNaN(grace) || grace < 0) { toast("Льгота — целое число дней", "", 1800); return; }
      }
      if (isNaN(floor) || floor < 0 || floor > 100) { toast("Пол — число от 0 до 100", "", 1800); return; }
      if (isNaN(rate) || rate < 0) { toast("Потеря — число, можно дробное", "", 1800); return; }
      settled = true;
      res({ grace, floor, rate });
      m.close();
    };
  });
}

/* ---------- менеджер характеристик ---------- */

function showManager() {
  const m = openModal("Характеристики", { width: 520 });
  m.rerender = render;

  async function editDecay(catKey, subKey, current, isInherited) {
    const res = await showDecayEditor({
      current, allowInherit: !!subKey, isInherited,
    });
    if (res == null) return;
    await api("set_decay", catKey, subKey, res);
    refresh();
  }

  async function render() {
    const cats = await api("get_categories");
    m.body.innerHTML = cats.map(c => `<div class="cat-block" data-cat="${c.key}">
      <div class="cat-block-head">
        <span class="c-name">${esc(c.name)}</span>
        ${c.protected ? '<span class="protected-note">защищена</span>' : ""}
        <button class="iconbtn" data-act="decay" title="затухание">${I.sliders}</button>
        ${c.protected ? "" : `
          <button class="iconbtn" data-act="rename" title="переименовать">${I.pencil}</button>
          <button class="iconbtn" data-act="addsub" title="+ подкатегория">${I.plus}</button>
          <button class="iconbtn danger" data-act="delcat" title="удалить">${I.x}</button>`}
      </div>
      <div class="cat-decay-note">${esc(c.decay_label)}</div>
      ${c.subs.map(s => `<div class="sub-row" data-sub="${s.key}">
        <span class="s-name">${esc(s.name)}${s.override ? " <span style='color:var(--accent)'>*</span>" : ""}</span>
        <span class="s-note num">${s.value.toLocaleString("ru-RU")} XP · ${s.rank}</span>
        <button class="iconbtn" data-act="subdecay" title="затухание">${I.sliders}</button>
        ${c.protected ? "" : `
          <button class="iconbtn" data-act="subcal" title="откалибровать уровень">${I.target}</button>
          <button class="iconbtn" data-act="subrename" title="переименовать">${I.pencil}</button>
          <button class="iconbtn danger" data-act="subdel" title="удалить">${I.x}</button>`}
      </div>`).join("")}
    </div>`).join("")
      + `<div class="hint" style="margin-top:2px">* — у подкатегории своё затухание</div>`;

    m.body.querySelectorAll(".cat-block").forEach(block => {
      const catKey = block.dataset.cat;
      const c = cats.find(x => x.key === catKey);
      block.querySelectorAll(".cat-block-head [data-act]").forEach(btn => {
        const act = btn.dataset.act;
        if (act === "decay") btn.onclick = () => editDecay(catKey, null, c.decay, false);
        if (act === "rename") btn.onclick = async () => {
          const name = await uiPrompt("Переименовать", { label: "Новое название", value: c.name });
          if (!name) return;
          const r = await api("rename_category", catKey, name);
          if (!r.ok) toast(r.error, "", 1800);
          refresh();
        };
        if (act === "addsub") btn.onclick = () => newSubcategoryDialog(catKey);
        if (act === "delcat") btn.onclick = async () => {
          let msg = `Удалить категорию «${c.name}»?`;
          if (c.affected) msg += ` Связанные пункты (${c.affected}) тоже будут удалены.`;
          const ok = await uiConfirm("Удалить категорию", msg, { danger: true, okLabel: "Удалить" });
          if (!ok) return;
          const r = await api("delete_category", catKey);
          if (!r.ok) toast(r.error, "", 1800);
          refresh();
        };
      });
      block.querySelectorAll(".sub-row").forEach(rowEl => {
        const subKey = rowEl.dataset.sub;
        const s = c.subs.find(x => x.key === subKey);
        rowEl.querySelectorAll("[data-act]").forEach(btn => {
          const act = btn.dataset.act;
          if (act === "subdecay") btn.onclick = () => editDecay(catKey, subKey, s.decay, !s.override);
          if (act === "subcal") btn.onclick = () => calibrateDialog(catKey, subKey, s.name, s.rank);
          if (act === "subrename") btn.onclick = async () => {
            const name = await uiPrompt("Переименовать", { label: "Новое название", value: s.name });
            if (!name) return;
            const r = await api("rename_subcategory", catKey, subKey, name);
            if (!r.ok) toast(r.error, "", 1800);
            refresh();
          };
          if (act === "subdel") btn.onclick = async () => {
            let msg = `Удалить подкатегорию «${s.name}»?`;
            if (s.affected) msg += ` Связанные пункты (${s.affected}) тоже будут удалены.`;
            const ok = await uiConfirm("Удалить подкатегорию", msg, { danger: true, okLabel: "Удалить" });
            if (!ok) return;
            const r = await api("delete_subcategory", catKey, subKey);
            if (!r.ok) toast(r.error, "", 1800);
            refresh();
          };
        });
      });
    });
  }

  m.setFoot(`<button class="soft-btn" data-role="addcat">+ категория</button>
    <div class="spacer"></div>
    <button class="accent-btn" data-role="done">Готово</button>`);
  m.foot.querySelector("[data-role=addcat]").onclick = async () => {
    const name = await uiPrompt("Новая категория", { label: "Название" });
    if (!name) return;
    const decay = await showDecayEditor({});
    if (decay == null || decay === "inherit") return;
    const r = await api("add_category", name, decay);
    if (!r.ok) toast(r.error, "", 1800);
    refresh();
  };
  m.foot.querySelector("[data-role=done]").onclick = () => m.close();
  render();
}

/* ---------- финансы ---------- */

/* ---------- финансы ---------- */

const FIN_COLORS = ["#5b93ff", "#a78bfa", "#fbbf24", "#34d399", "#f472b6",
  "#38bdf8", "#fb923c", "#f87171", "#c4b5fd", "#86efac"];
const FIN_NOCAT_COLOR = "#8b96c4";

function finFmt(v) { return Math.round(v).toLocaleString("ru-RU"); }
function finFmtShort(v) {
  return v >= 10000 ? Math.round(v / 1000).toLocaleString("ru-RU") + "к"
    : v >= 1000 ? (Math.round(v / 100) / 10).toLocaleString("ru-RU") + "к" : finFmt(v);
}

/* цвет категории — по её позиции в списке пользователя, стабильный */
function finColorMap(cats) {
  const map = new Map();
  cats.forEach((c, i) => map.set(c.id, FIN_COLORS[i % FIN_COLORS.length]));
  return id => id == null ? FIN_NOCAT_COLOR : (map.get(id) || FIN_NOCAT_COLOR);
}

/* --- графики (чистый SVG, без библиотек) --- */

function finDonutSVG(items, colorOf, totalLabel) {
  const total = items.reduce((s, x) => s + x.total, 0);
  if (!total) return `<div class="empty-note" style="text-align:center;padding:30px 0">нет расходов за период</div>`;
  const C = 2 * Math.PI * 44;
  let off = 0;
  const segs = items.map(x => {
    const len = Math.max(0, x.total / total * C - 2);
    const s = `<circle cx="70" cy="70" r="44" fill="none" stroke="${colorOf(x.id)}"
      stroke-width="15" stroke-linecap="butt"
      stroke-dasharray="${len} ${C - len}" stroke-dashoffset="${-off}"/>`;
    off += x.total / total * C;
    return s;
  }).join("");
  return `<div class="fin-donut-wrap">
    <svg viewBox="0 0 140 140" class="fin-donut">
      <g transform="rotate(-90 70 70)">${segs}</g>
      <text x="70" y="67" text-anchor="middle" class="donut-total">${finFmtShort(total)} ₽</text>
      <text x="70" y="82" text-anchor="middle" class="donut-cap">${esc(totalLabel)}</text>
    </svg>
    <div class="fin-legend">
      ${items.map(x => `<div class="legend-row">
        <span class="legend-dot" style="background:${colorOf(x.id)}"></span>
        <span class="legend-name">${esc(x.name)}</span>
        <span class="legend-val num">${finFmt(x.total)} ₽ · ${x.pct}%</span>
      </div>`).join("")}
    </div>
  </div>`;
}

function finTrendSVG(pts) {
  if (pts.length < 2) return `<div class="empty-note" style="text-align:center;padding:30px 0">мало данных для тренда — нужно хотя бы два дня операций</div>`;
  const W = 560, H = 170, padL = 8, padR = 8, padT = 16, padB = 24;
  const vals = pts.map(p => p.balance);
  let lo = Math.min(...vals), hi = Math.max(...vals);
  if (hi === lo) { hi += 1; lo -= 1; }
  const x = i => padL + i / (pts.length - 1) * (W - padL - padR);
  const y = v => padT + (1 - (v - lo) / (hi - lo)) * (H - padT - padB);
  const line = pts.map((p, i) => `${i ? "L" : "M"}${x(i).toFixed(1)},${y(p.balance).toFixed(1)}`).join(" ");
  const area = `${line} L${x(pts.length - 1).toFixed(1)},${H - padB} L${padL},${H - padB} Z`;
  const grid = [0.25, 0.5, 0.75].map(f =>
    `<line x1="${padL}" x2="${W - padR}" y1="${padT + f * (H - padT - padB)}" y2="${padT + f * (H - padT - padB)}" class="grid"/>`).join("");
  const dLabel = iso => iso.slice(8, 10) + "." + iso.slice(5, 7);
  return `<svg viewBox="0 0 ${W} ${H}" class="fin-chart-svg">
    <defs><linearGradient id="trend-fill" x1="0" y1="0" x2="0" y2="1">
      <stop offset="0" stop-color="#5b93ff" stop-opacity="0.3"/>
      <stop offset="1" stop-color="#5b93ff" stop-opacity="0"/>
    </linearGradient></defs>
    ${grid}
    <path d="${area}" fill="url(#trend-fill)"/>
    <path d="${line}" fill="none" stroke="#5b93ff" stroke-width="2"/>
    <circle cx="${x(pts.length - 1)}" cy="${y(pts[pts.length - 1].balance)}" r="3.5" fill="#5b93ff"/>
    <text x="${padL}" y="${H - 8}" class="ax">${dLabel(pts[0].date)}</text>
    <text x="${W - padR}" y="${H - 8}" text-anchor="end" class="ax">${dLabel(pts[pts.length - 1].date)}</text>
    <text x="${padL}" y="${padT - 5}" class="ax">max ${finFmtShort(hi)}</text>
    <text x="${W - padR}" y="${padT - 5}" text-anchor="end" class="ax">min ${finFmtShort(lo)}</text>
  </svg>`;
}

function finBarsSVG(months) {
  const W = 560, H = 190, padB = 26, padT = 20;
  const maxV = Math.max(1, ...months.map(mo => Math.max(mo.income, mo.expense)));
  const groupW = W / months.length, barW = Math.min(26, groupW / 3);
  const bars = months.map((mo, i) => {
    const cx = groupW * i + groupW / 2;
    const hI = mo.income / maxV * (H - padT - padB);
    const hE = mo.expense / maxV * (H - padT - padB);
    return `
      <rect x="${cx - barW - 2}" y="${H - padB - hI}" width="${barW}" height="${Math.max(1, hI)}" rx="3" fill="#34d399" opacity="0.9"/>
      <rect x="${cx + 2}" y="${H - padB - hE}" width="${barW}" height="${Math.max(1, hE)}" rx="3" fill="#ef5a6f" opacity="0.9"/>
      ${mo.income ? `<text x="${cx - barW / 2 - 2}" y="${H - padB - hI - 4}" text-anchor="middle" class="ax">${finFmtShort(mo.income)}</text>` : ""}
      ${mo.expense ? `<text x="${cx + barW / 2 + 2}" y="${H - padB - hE - 4}" text-anchor="middle" class="ax">${finFmtShort(mo.expense)}</text>` : ""}
      <text x="${cx}" y="${H - 8}" text-anchor="middle" class="ax">${mo.label}</text>`;
  }).join("");
  return `<svg viewBox="0 0 ${W} ${H}" class="fin-chart-svg">${bars}</svg>
    <div class="fin-bar-legend">
      <span><i style="background:#34d399"></i>доход</span>
      <span><i style="background:#ef5a6f"></i>расход</span>
    </div>`;
}

function finSankeySVG(byCat, incomeTotal, colorOf) {
  const flows = byCat.filter(x => x.total > 0);
  if (!flows.length) return `<div class="empty-note" style="text-align:center;padding:30px 0">нет расходов за период — поток рисовать не из чего</div>`;
  const W = 560, nodeW = 10, gap = 10;
  const H = Math.max(150, flows.length * 44 + 20);
  const totalFlow = flows.reduce((s, x) => s + x.total, 0);
  const usableRight = H - 20 - gap * (flows.length - 1);
  const heights = flows.map(f => Math.max(4, f.total / totalFlow * usableRight));
  const leftH = heights.reduce((s, h) => s + h, 0);
  const leftX = 96, rightX = W - 156;
  const leftY0 = (H - leftH) / 2;
  let ly = leftY0, ry = 10;
  const defs = [], ribbons = [], nodes = [], labels = [];
  nodes.push(`<rect x="${leftX - nodeW}" y="${leftY0}" width="${nodeW}" height="${leftH}" rx="3" fill="#34d399"/>`);
  labels.push(`<text x="${leftX - nodeW - 6}" y="${leftY0 + leftH / 2 + 4}" text-anchor="end" class="sankey-label">Доход${incomeTotal ? ` · ${finFmtShort(incomeTotal)}` : ""}</text>`);
  flows.forEach((f, i) => {
    const h = heights[i];
    const color = colorOf(f.id);
    const mx = (leftX + rightX) / 2;
    defs.push(`<linearGradient id="sank${i}" x1="0" y1="0" x2="1" y2="0">
      <stop offset="0" stop-color="#34d399" stop-opacity="0.4"/>
      <stop offset="1" stop-color="${color}" stop-opacity="0.6"/></linearGradient>`);
    ribbons.push(`<path d="M${leftX},${ly} C${mx},${ly} ${mx},${ry} ${rightX},${ry}
      L${rightX},${ry + h} C${mx},${ry + h} ${mx},${ly + h} ${leftX},${ly + h} Z"
      fill="url(#sank${i})"/>`);
    nodes.push(`<rect x="${rightX}" y="${ry}" width="${nodeW}" height="${h}" rx="3" fill="${color}"/>`);
    labels.push(`<text x="${rightX + nodeW + 6}" y="${ry + h / 2 + 4}" class="sankey-label">${esc(f.name)} · ${finFmtShort(f.total)}</text>`);
    ly += h;
    ry += h + gap;
  });
  return `<svg viewBox="0 0 ${W} ${H}" class="fin-chart-svg sankey">
    <defs>${defs.join("")}</defs>${ribbons.join("")}${nodes.join("")}${labels.join("")}
  </svg>
  <div class="hint" style="text-align:center;margin-top:4px">толщина потока пропорциональна сумме расходов категории за период</div>`;
}

function finLimitsHTML(limits) {
  if (!limits.length) return "";
  return `<div class="section-label" style="margin-top:12px">лимиты на месяц</div>
    ${limits.map(l => {
      const ratio = l.spent / l.limit;
      const cls = ratio > 1 ? "over" : ratio >= 0.8 ? "warn" : "";
      return `<div class="limit-row ${cls}">
        <div class="limit-top">
          <span>${esc(l.name)} — лимит ${finFmt(l.limit)} ₽/мес</span>
          <span class="num">${finFmt(l.spent)} / ${finFmt(l.limit)}</span>
        </div>
        <div class="bar limit-bar"><i style="width:${Math.min(100, ratio * 100)}%"></i></div>
      </div>`;
    }).join("")}`;
}

function showFinance() {
  const m = openModal("Финансы", { width: 720 });
  let mode = "all";
  let chart = "donut";
  const FILTERS = [["today", "сегодня"], ["week", "неделя"], ["month", "месяц"], ["all", "всё время"]];
  const CHARTS = [["donut", "структура"], ["trend", "тренд баланса"],
                  ["bars", "по месяцам"], ["sankey", "поток"]];
  m.rerender = render;

  function addEntryDialog(entryType, categories) {
    const md = openModal(entryType === "income" ? "Доход" : "Расход", { width: 380 });
    const cats = categories[entryType];
    md.body.innerHTML = `
      <div class="field"><label>Сумма</label><input type="text" data-role="amount" inputmode="decimal"></div>
      <div class="field"><label>Описание</label><input type="text" data-role="note"></div>
      <div class="field-row">
        <div class="field"><label>Категория (необязательно)</label>
          <select data-role="cat"><option value="">— без категории —</option>
            ${cats.map(c => `<option value="${c.id}">${esc(c.name)}</option>`).join("")}</select></div>
        <div class="field"><label>Подкатегория</label>
          <select data-role="sub" disabled><option value="">—</option></select></div>
      </div>`;
    md.setFoot(`<div class="spacer"></div>
      <button class="soft-btn" data-role="cancel">Отмена</button>
      <button class="accent-btn" data-role="ok">Добавить</button>`);
    const amountInp = md.body.querySelector("[data-role=amount]");
    const noteInp = md.body.querySelector("[data-role=note]");
    const catSel = md.body.querySelector("[data-role=cat]");
    const subSel = md.body.querySelector("[data-role=sub]");
    catSel.onchange = () => {
      const c = cats.find(x => x.id === +catSel.value);
      subSel.innerHTML = `<option value="">—</option>` +
        (c ? c.subs.map(s => `<option value="${s.id}">${esc(s.name)}</option>`).join("") : "");
      subSel.disabled = !c || !c.subs.length;
    };
    const submit = async () => {
      const v = parseFloat(amountInp.value.replace(",", "."));
      if (isNaN(v)) { amountInp.classList.add("invalid"); return; }
      await api("add_finance", entryType, v, noteInp.value,
        catSel.value ? +catSel.value : null, subSel.value ? +subSel.value : null);
      md.close();
      refresh();
    };
    md.foot.querySelector("[data-role=cancel]").onclick = () => md.close();
    md.foot.querySelector("[data-role=ok]").onclick = submit;
    amountInp.addEventListener("keydown", e => { if (e.key === "Enter") submit(); });
    noteInp.addEventListener("keydown", e => { if (e.key === "Enter") submit(); });
    setTimeout(() => amountInp.focus(), 60);
  }

  async function render() {
    const f = await api("get_finance", mode);
    const colorOf = finColorMap(f.categories.expense);
    let chartHTML;
    if (chart === "donut") {
      chartHTML = finDonutSVG(f.by_category, colorOf, "расход за период") + finLimitsHTML(f.limits);
    } else if (chart === "trend") {
      chartHTML = finTrendSVG(f.trend);
    } else if (chart === "bars") {
      chartHTML = finBarsSVG(f.monthly);
    } else {
      chartHTML = finSankeySVG(f.by_category, f.period.income, colorOf);
    }

    m.body.innerHTML = `
      <div class="fin-balance">
        <div class="money">${fmtMoney(f.balance)}</div>
        <div class="cap">текущий баланс</div>
      </div>
      <div style="display:flex;gap:6px;justify-content:center;margin:12px 0 10px;flex-wrap:wrap">
        <button class="soft-btn" data-role="income">+ доход</button>
        <button class="soft-btn" data-role="expense">+ расход</button>
        <button class="soft-btn" data-role="fincats">категории</button>
        <button class="soft-btn" data-role="setbal">задать баланс</button>
        <button class="soft-btn danger" data-role="resetfin">сбросить</button>
      </div>
      <div class="tabs" style="justify-content:center">
        ${FILTERS.map(([k, l]) => `<button class="tab ${mode === k ? "active" : ""}" data-f="${k}">${l}</button>`).join("")}
      </div>
      <div class="fin-period">за период: <span class="plus">+${finFmt(f.period.income)}</span> / <span class="minus">−${finFmt(f.period.expense)}</span> · итог ${finFmt(f.period.net)} ₽</div>
      <div class="tabs fin-chart-tabs">
        ${CHARTS.map(([k, l]) => `<button class="tab ${chart === k ? "active" : ""}" data-c="${k}">${l}</button>`).join("")}
      </div>
      <div class="fin-chart-panel">${chartHTML}</div>
      <div class="section-label" style="margin-top:14px">последние операции</div>
      ${f.entries.length
        ? f.entries.map(e => `<div class="fin-row" data-id="${e.id}">
            <span class="f-date">${e.date}</span>
            <span class="f-note">${esc(e.note) || '<span style="color:var(--text-3)">без описания</span>'}</span>
            ${e.cat_name ? `<span class="fin-chip" style="border-color:${e.type === "expense" ? colorOf(e.category) : "rgba(52,211,153,0.6)"};color:${e.type === "expense" ? colorOf(e.category) : "#6ee7b7"}">${esc(e.cat_name)}</span>` : ""}
            ${e.sub_name ? `<span class="fin-chip sub">${esc(e.sub_name)}</span>` : ""}
            <span class="f-amount ${e.type}">${e.type === "income" ? "+" : "−"}${finFmt(e.amount)} ₽</span>
            <button class="iconbtn danger" data-del="${e.id}" title="удалить">${I.x}</button>
          </div>`).join("")
        : `<div class="empty-note" style="text-align:center">нет операций за этот период</div>`}`;

    m.body.querySelectorAll(".tab[data-f]").forEach(t => {
      t.onclick = () => { mode = t.dataset.f; render(); };
    });
    m.body.querySelectorAll(".tab[data-c]").forEach(t => {
      t.onclick = () => { chart = t.dataset.c; render(); };
    });
    m.body.querySelector("[data-role=income]").onclick = () => addEntryDialog("income", f.categories);
    m.body.querySelector("[data-role=expense]").onclick = () => addEntryDialog("expense", f.categories);
    m.body.querySelector("[data-role=fincats]").onclick = () => finCategoryManager(render);
    m.body.querySelector("[data-role=setbal]").onclick = async () => {
      const v = await uiPrompt("Задать баланс", {
        label: "Актуальный баланс, ₽", number: true,
        hint: `Текущий расчётный баланс: ${fmtMoney(f.balance)}. Разница запишется как корректировка.`,
      });
      if (v == null) return;
      await api("set_balance", v);
      refresh();
    };
    m.body.querySelector("[data-role=resetfin]").onclick = async () => {
      const ok = await uiConfirm("Сбросить финансы",
        "Вся история доходов и расходов будет удалена. Продолжить?",
        { danger: true, okLabel: "Сбросить" });
      if (!ok) return;
      await api("reset_finance");
      const v = await uiPrompt("Начальный баланс", { label: "Актуальный баланс на сейчас, ₽", number: true });
      if (v != null) {
        const num = parseFloat(v.replace(",", "."));
        await api("add_finance", num >= 0 ? "income" : "expense", Math.abs(num), "Начальный баланс");
      }
      refresh();
    };
    m.body.querySelectorAll("[data-del]").forEach(btn => {
      btn.onclick = async () => {
        await api("delete_finance", +btn.dataset.del);
        refresh();
      };
    });
  }
  render();
}

/* менеджер категорий финансов — тот же паттерн, что у характеристик */
function finCategoryManager(onChange) {
  const m = openModal("Категории финансов", { width: 460, onClose: onChange });
  let kind = "expense";

  async function render() {
    const cats = (await api("get_fin_categories"))[kind];
    m.body.innerHTML = `
      <div class="tabs" style="margin-bottom:12px">
        <button class="tab ${kind === "expense" ? "active" : ""}" data-k="expense">расходы</button>
        <button class="tab ${kind === "income" ? "active" : ""}" data-k="income">доходы</button>
      </div>
      ${cats.map(c => `<div class="fincat-block" data-cat="${c.id}">
        <div class="sub-row" style="font-weight:600">
          <span class="s-name">${esc(c.name)}</span>
          <span class="s-note num">${kind === "expense" ? (c.limit ? `лимит ${finFmt(c.limit)} ₽` : "") : ""}</span>
          ${kind === "expense" ? `<button class="iconbtn" data-act="limit" title="месячный лимит">${I.sliders}</button>` : ""}
          <button class="iconbtn" data-act="addsub" title="добавить подкатегорию">${I.plus}</button>
          <button class="iconbtn" data-act="rename" title="переименовать">${I.pencil}</button>
          <button class="iconbtn danger" data-act="del" title="удалить">${I.x}</button>
        </div>
        ${c.subs.map(s => `<div class="sub-row" data-sub="${s.id}" style="margin-left:18px">
          <span class="s-name">— ${esc(s.name)}</span>
          <button class="iconbtn" data-act="subrename" title="переименовать">${I.pencil}</button>
          <button class="iconbtn danger" data-act="subdel" title="удалить">${I.x}</button>
        </div>`).join("")}
      </div>`).join("")}`;
    m.setFoot(`<button class="soft-btn" data-role="addcat">+ категория</button><div class="spacer"></div>
      <button class="accent-btn" data-role="close">Готово</button>`);

    m.body.querySelectorAll(".tab[data-k]").forEach(t => {
      t.onclick = () => { kind = t.dataset.k; render(); };
    });
    m.foot.querySelector("[data-role=addcat]").onclick = async () => {
      const name = await uiPrompt("Новая категория", { label: "Название" });
      if (!name) return;
      const r = await api("add_fin_category", kind, name);
      if (!r.ok) toast(r.error || "Не получилось", "", 1700);
      render();
    };
    m.foot.querySelector("[data-role=close]").onclick = () => m.close();

    m.body.querySelectorAll(".fincat-block").forEach(block => {
      const catId = +block.dataset.cat;
      const cat = cats.find(x => x.id === catId);
      block.querySelectorAll("[data-act]").forEach(btn => {
        const act = btn.dataset.act;
        const subRow = btn.closest("[data-sub]");
        const subId = subRow ? +subRow.dataset.sub : null;
        btn.onclick = async () => {
          if (act === "limit") {
            const v = await uiPrompt("Месячный лимит", {
              label: `Лимит для «${cat.name}», ₽/мес`, number: true,
              value: cat.limit || "",
              hint: "Лимит только показывает превышение, но не запрещает траты. Пусто — убрать лимит.",
            });
            if (v == null) return;
            await api("set_fin_limit", catId, v.trim() === "" ? null : v);
          }
          if (act === "addsub") {
            const name = await uiPrompt("Новая подкатегория", { label: `Внутри «${cat.name}»` });
            if (name) await api("add_fin_subcategory", kind, catId, name);
          }
          if (act === "rename") {
            const name = await uiPrompt("Переименовать категорию", { label: "Название", value: cat.name });
            if (name) await api("rename_fin_category", kind, catId, name);
          }
          if (act === "del") {
            const ok = await uiConfirm("Удалить категорию",
              `Удалить «${cat.name}»? Операции останутся, но потеряют эту категорию.`,
              { danger: true, okLabel: "Удалить" });
            if (ok) await api("delete_fin_category", kind, catId);
          }
          if (act === "subrename") {
            const s = cat.subs.find(x => x.id === subId);
            const name = await uiPrompt("Переименовать подкатегорию", { label: "Название", value: s.name });
            if (name) await api("rename_fin_subcategory", kind, catId, subId, name);
          }
          if (act === "subdel") {
            await api("delete_fin_subcategory", kind, catId, subId);
          }
          render();
        };
      });
    });
  }
  render();
}

/* ---------- дневник ---------- */

function showDiary() {
  const m = openModal("Дневник", { width: 480 });
  let mode = "list";
  const now = new Date();
  const ym = { year: now.getFullYear(), month: now.getMonth() + 1 };
  m.rerender = render;

  async function render() {
    const tabs = `<div class="tabs">
      <button class="tab ${mode === "list" ? "active" : ""}" data-m="list">список</button>
      <button class="tab ${mode === "calendar" ? "active" : ""}" data-m="calendar">календарь</button>
      <button class="soft-btn" style="margin-left:auto" data-role="today">сегодня</button>
    </div>`;
    let inner;
    if (mode === "list") {
      const list = await api("get_diary");
      inner = list.length
        ? list.map(r => `<div class="diary-row" data-date="${r.date}">
            <div class="d-top"><span class="d-title">${esc(r.title || r.preview || r.label)}</span>
            ${r.mood ? `<span class="d-mood">${esc(r.mood)}</span>` : ""}</div>
            <div class="d-under">${esc(r.label)}</div>
          </div>`).join("")
        : `<div class="empty-note">Пока нет ни одной записи. Нажми «сегодня», чтобы начать.</div>`;
    } else {
      const data = await api("get_month", ym.year, ym.month, "diary");
      inner = monthGridHTML(data);
    }
    m.body.innerHTML = tabs + inner;
    m.body.querySelectorAll(".tab").forEach(t => {
      t.onclick = () => { mode = t.dataset.m; render(); };
    });
    m.body.querySelector("[data-role=today]").onclick = () => showDiaryEntry(localISO(new Date()));
    m.body.querySelectorAll(".diary-row").forEach(r => {
      r.onclick = () => showDiaryEntry(r.dataset.date);
    });
    if (mode === "calendar") {
      wireMonthNav(m.body, ym, render);
      m.body.querySelectorAll(".cal-day[data-iso]").forEach(b => {
        b.onclick = () => showDiaryEntry(b.dataset.iso);
      });
    }
  }
  render();
}

const MOOD_COLORS = { 1: "#ef5a6f", 2: "#fb923c", 3: "#8b96c4", 4: "#5b93ff", 5: "#34d399" };

function ruWords(n) {
  const t = n % 100, u = n % 10;
  const w = (t >= 11 && t <= 14) ? "слов" : u === 1 ? "слово" : (u >= 2 && u <= 4) ? "слова" : "слов";
  return `${n} ${w}`;
}

async function showDiaryEntry(dateIso) {
  const day = await api("get_diary_day", dateIso);
  const e = day.entry || {};
  const m = openModal(day.label, { width: 580, onClose: () => flushSave() });
  let mood = e.mood || 0;
  let mode = e.mode || "template";
  let saveTimer = null;
  let lastSaved = "";

  const weekday = new Date(dateIso + "T12:00:00")
    .toLocaleDateString("ru-RU", { weekday: "long" });

  const s = day.summary;
  const sumLines = [];
  if (s.count) {
    const parts = s.by_cat.map(x => `${esc(x.name)} <span class="d-accent num">+${x.xp}</span>`).join(", ");
    sumLines.push(`Выполнено: ${s.count} · <span class="d-accent num">+${s.total_xp} XP</span> (${parts})`);
  } else {
    sumLines.push(`<span class="muted">В этот день ничего не отмечено выполненным.</span>`);
  }
  if (s.finance) {
    sumLines.push(`Финансы: <span class="plus num">+${Math.round(s.finance.income).toLocaleString("ru-RU")} ₽</span> · <span class="minus num">−${Math.round(s.finance.expense).toLocaleString("ru-RU")} ₽</span>`);
  }
  if (s.growth.available) {
    sumLines.push(s.growth.items.length
      ? `Изменение за день: ${s.growth.items.map(x => `${esc(x.name)} <span class="d-accent num">${x.delta > 0 ? "+" : ""}${x.delta}</span>`).join(", ")}`
      : `<span class="muted">Изменение за день: без изменений</span>`);
  } else {
    sumLines.push(`<span class="muted" style="font-size:11px">Рост/падение недоступны — нет снимка за этот период.</span>`);
  }

  const yearAgoHTML = (day.year_ago || []).map(ya => `
    <div class="yearago-strip">
      <span class="ya-label">${ya.years === 1 ? "Год назад" : ya.years + " г. назад"}</span>
      <span class="ya-quote">в этот день: «${esc(ya.quote)}»</span>
    </div>`).join("");

  m.body.innerHTML = `
    <div class="d-head-row">
      <span class="d-date-cap">${esc(weekday)}, ${esc(day.label)}</span>
      <span class="save-dot" data-role="saved">● сохранено</span>
    </div>
    <input type="text" class="d-title-input" data-role="dtitle" placeholder="Заголовок (необязательно)">
    ${yearAgoHTML}
    <div class="diary-summary">${sumLines.join("<br>")}</div>
    <div class="section-label" style="margin-top:12px">как прошёл день?</div>
    <div class="mood-cards">${CONST.moods.map(md =>
      `<button class="mood-card" data-mood="${md.val}">
        <span class="mood-dot" style="background:${MOOD_COLORS[md.val]}"></span>
        <span>${md.label}</span>
      </button>`).join("")}</div>
    <div class="mode-pills">
      <button class="mode-pill" data-mode="template">по шаблону</button>
      <button class="mode-pill" data-mode="freeform">свободно</button>
    </div>
    <div data-frame="template">
      <div class="field"><label>Что получилось</label><textarea class="d-text small" data-role="good"></textarea></div>
      <div class="field"><label>Что не получилось</label><textarea class="d-text small" data-role="bad"></textarea></div>
      <div class="field"><label>Корректировка на завтра</label><textarea class="d-text small" data-role="adjust"></textarea></div>
    </div>
    <div data-frame="freeform" style="display:none">
      <textarea class="d-text main" data-role="text"
        placeholder="О чём хочется написать сегодня? Не обязательно обо всём — достаточно того, что реально зацепило."></textarea>
    </div>
    <div class="photo-strip" data-role="photos"></div>
    <div class="d-foot-row">
      <span class="d-words" data-role="words"></span>
    </div>`;
  m.setFoot(`${day.entry ? `<button class="soft-btn danger" data-role="del">Удалить</button>` : ""}
    <div class="spacer"></div>
    <button class="accent-btn" data-role="closebtn">Закрыть запись</button>`);

  const F = r => m.body.querySelector(`[data-role=${r}]`);
  F("dtitle").value = e.title || "";
  F("good").value = e.good || "";
  F("bad").value = e.bad || "";
  F("adjust").value = e.adjust || "";
  F("text").value = e.text || "";

  /* --- автосохранение --- */
  function payload() {
    return { mood: mood || null, mode,
      title: F("dtitle").value, good: F("good").value,
      bad: F("bad").value, adjust: F("adjust").value, text: F("text").value };
  }
  let savedFade = null;
  async function doSave() {
    const p = payload();
    const key = JSON.stringify(p);
    if (key === lastSaved) return;
    lastSaved = key;
    await api("save_diary", dateIso, p);
    const dot = F("saved");
    if (dot) {
      dot.classList.add("show");
      clearTimeout(savedFade);
      savedFade = setTimeout(() => dot.classList.remove("show"), 1600);
    }
    refresh();
  }
  function scheduleSave() {
    clearTimeout(saveTimer);
    saveTimer = setTimeout(doSave, 900);
  }
  function flushSave() {
    clearTimeout(saveTimer);
    doSave();
  }
  lastSaved = JSON.stringify(payload());

  /* --- счётчик слов --- */
  function updateWords() {
    const src = mode === "freeform" ? F("text").value
      : [F("good").value, F("bad").value, F("adjust").value].join(" ");
    const n = (src.trim().match(/\S+/g) || []).length;
    F("words").textContent = ruWords(n);
  }

  ["dtitle", "good", "bad", "adjust", "text"].forEach(r => {
    F(r).addEventListener("input", () => { scheduleSave(); updateWords(); });
  });

  /* --- настроение --- */
  function paintMood() {
    m.body.querySelectorAll(".mood-card").forEach(b =>
      b.classList.toggle("on", +b.dataset.mood === mood));
  }
  m.body.querySelectorAll(".mood-card").forEach(b => {
    b.onclick = () => {
      mood = (mood === +b.dataset.mood) ? 0 : +b.dataset.mood;
      paintMood();
      flushSave();
    };
  });
  paintMood();

  /* --- режим --- */
  function paintMode() {
    m.body.querySelectorAll(".mode-pill").forEach(t =>
      t.classList.toggle("active", t.dataset.mode === mode));
    m.body.querySelector("[data-frame=template]").style.display = mode === "template" ? "" : "none";
    m.body.querySelector("[data-frame=freeform]").style.display = mode === "freeform" ? "" : "none";
    updateWords();
  }
  m.body.querySelectorAll(".mode-pill").forEach(t => {
    t.onclick = () => { mode = t.dataset.mode; paintMode(); flushSave(); };
  });
  paintMode();

  /* --- фотографии --- */
  function renderPhotos(photos) {
    const box = F("photos");
    box.innerHTML = `
      ${(photos || []).map((p, i) => `<div class="photo-thumb" data-i="${i}">
        <img src="${p.uri}" alt="">
        <button class="photo-del" data-path="${esc(p.path)}" title="убрать фото">${I.x}</button>
      </div>`).join("")}
      <button class="photo-add" title="прикрепить фотографии">${I.plus}</button>`;
    box.querySelectorAll(".photo-thumb img").forEach((img, i) => {
      img.onclick = () => {
        const v = openModal(day.label, { width: 640 });
        v.body.innerHTML = `<img src="${photos[i].uri}" style="max-width:100%;border-radius:10px" alt="">`;
      };
    });
    box.querySelectorAll(".photo-del").forEach(btn => {
      btn.onclick = async () => {
        await api("remove_diary_photo", dateIso, btn.dataset.path);
        const d2 = await api("get_diary_day", dateIso);
        renderPhotos(d2.photos);
        refresh();
      };
    });
    box.querySelector(".photo-add").onclick = async () => {
      await flushSave();
      const uploaded = await uploadFile("photo", { multiple: true });
      if (!uploaded || !uploaded.length) return;
      const r = await api("attach_diary_photos", dateIso, uploaded.map(u => u.path));
      if (r.added) {
        const d2 = await api("get_diary_day", dateIso);
        renderPhotos(d2.photos);
        Sound.click();
        refresh();
      }
    };
  }
  renderPhotos(day.photos);

  m.foot.querySelector("[data-role=closebtn]").onclick = () => m.close();
  const delBtn = m.foot.querySelector("[data-role=del]");
  if (delBtn) delBtn.onclick = async () => {
    const ok = await uiConfirm("Удалить запись",
      "Удалить дневниковую запись за этот день вместе с фотографиями?",
      { danger: true, okLabel: "Удалить" });
    if (!ok) return;
    lastSaved = JSON.stringify(payload()); // не дать автосохранению воскресить запись
    clearTimeout(saveTimer);
    await api("delete_diary", dateIso);
    m.close();
    refresh();
  };
  setTimeout(() => (mode === "freeform" ? F("text") : F("good")).focus(), 80);
}

/* ---------- заметки ---------- */

function applyLinePrefix(ta, prefixFn) {
  const v = ta.value;
  const selS = ta.selectionStart, selE = ta.selectionEnd;
  const start = v.lastIndexOf("\n", selS - 1) + 1;
  let end = v.indexOf("\n", selE);
  if (end === -1) end = v.length;
  const lines = v.slice(start, end).split("\n");
  const out = lines.map((ln, i) => prefixFn(i + 1) + ln).join("\n");
  ta.value = v.slice(0, start) + out + v.slice(end);
  ta.focus();
  ta.selectionStart = ta.selectionEnd = start + out.length;
}

function bindListContinuation(ta) {
  ta.addEventListener("keydown", e => {
    if (e.key !== "Enter" || e.shiftKey) return;
    const v = ta.value, pos = ta.selectionStart;
    const lineStart = v.lastIndexOf("\n", pos - 1) + 1;
    let lineEnd = v.indexOf("\n", pos);
    if (lineEnd === -1) lineEnd = v.length;
    const line = v.slice(lineStart, lineEnd);
    const insert = (txt) => {
      e.preventDefault();
      ta.value = v.slice(0, pos) + txt + v.slice(ta.selectionEnd);
      ta.selectionStart = ta.selectionEnd = pos + txt.length;
    };
    let mt;
    if ((mt = line.match(/^(\s*)• (.*)$/))) {
      if (mt[2].trim() === "") {
        e.preventDefault();
        ta.value = v.slice(0, lineStart) + v.slice(lineEnd);
        ta.selectionStart = ta.selectionEnd = lineStart;
      } else insert("\n" + mt[1] + "• ");
    } else if ((mt = line.match(/^(\s*)(\d+)\. (.*)$/))) {
      if (mt[3].trim() === "") {
        e.preventDefault();
        ta.value = v.slice(0, lineStart) + v.slice(lineEnd);
        ta.selectionStart = ta.selectionEnd = lineStart;
      } else insert("\n" + mt[1] + (parseInt(mt[2], 10) + 1) + ". ");
    }
  });
}

function textToolbarHTML() {
  return `<div class="text-toolbar">
    <button data-t="bullet">• список</button>
    <button data-t="number">1. список</button>
  </div>`;
}

function wireTextToolbar(root, ta) {
  root.querySelector("[data-t=bullet]").onclick = () => applyLinePrefix(ta, () => "• ");
  root.querySelector("[data-t=number]").onclick = () => applyLinePrefix(ta, i => `${i}. `);
  bindListContinuation(ta);
}

function showNotes() {
  const m = openModal("Заметки", { width: 440 });
  m.rerender = render;
  async function render() {
    const notes = await api("get_notes");
    m.body.innerHTML = notes.length
      ? notes.map(n => `<div class="note-row" data-id="${n.id}">
          <div class="n-title">${esc(n.title || n.preview)}</div>
          <div class="n-date">${esc(n.updated.replace("T", " "))}</div>
        </div>`).join("")
      : `<div class="empty-note">Пока нет заметок.</div>`;
    m.body.querySelectorAll(".note-row").forEach(r => {
      r.onclick = () => showNoteEditor(+r.dataset.id);
    });
  }
  m.setFoot(`<div class="spacer"></div><button class="accent-btn" data-role="new">+ заметка</button>`);
  m.foot.querySelector("[data-role=new]").onclick = () => showNoteEditor(null);
  render();
}

async function showNoteEditor(noteId) {
  const note = noteId != null ? await api("get_note", noteId) : { text: "" };
  if (!note) return;
  const m = openModal("Заметка", { width: 470 });
  m.body.innerHTML = `
    <div class="field"><label>Заголовок (необязательно)</label><input type="text" data-role="ntitle"></div>
    ${textToolbarHTML()}
    <div class="field"><textarea data-role="text" style="min-height:210px"></textarea></div>`;
  const ta = m.body.querySelector("[data-role=text]");
  const titleInp = m.body.querySelector("[data-role=ntitle]");
  ta.value = note.text || "";
  titleInp.value = note.title || "";
  wireTextToolbar(m.body, ta);
  m.setFoot(`${noteId != null ? `<button class="soft-btn danger" data-role="del">Удалить</button>` : ""}
    <div class="spacer"></div>
    <button class="soft-btn" data-role="cancel">Отмена</button>
    <button class="accent-btn" data-role="save">Сохранить</button>`);
  m.foot.querySelector("[data-role=cancel]").onclick = () => m.close();
  m.foot.querySelector("[data-role=save]").onclick = async () => {
    await api("save_note", noteId, ta.value, titleInp.value);
    m.close();
    refresh();
  };
  const delBtn = m.foot.querySelector("[data-role=del]");
  if (delBtn) delBtn.onclick = async () => {
    const ok = await uiConfirm("Удалить заметку", "Удалить эту заметку?", { danger: true, okLabel: "Удалить" });
    if (!ok) return;
    await api("delete_note", noteId);
    m.close();
    refresh();
  };
  setTimeout(() => (note.title ? ta : titleInp).focus(), 60);
}

/* ---------- библиотека ---------- */

function showLibrary() {
  const m = openModal("Библиотека", { width: 680 });
  const st = { shelf: null, sort: "alpha", tags: new Set() };
  m.rerender = render;

  async function render() {
    const lib = await api("get_library", st.shelf, st.sort, [...st.tags]);
    st.shelf = lib.current;
    m.body.innerHTML = `
      <div class="lib-controls">
        <select data-role="shelf">${lib.shelves.map(s =>
          `<option value="${s.key}" ${s.key === st.shelf ? "selected" : ""}>${esc(s.name)} (${s.count})</option>`).join("")}</select>
        <button class="iconbtn" data-role="addshelf" title="новая полка">${I.plus}</button>
        <button class="iconbtn" data-role="renshelf" title="переименовать полку">${I.pencil}</button>
        <button class="iconbtn danger" data-role="delshelf" title="удалить полку">${I.x}</button>
        <select data-role="sort">
          <option value="alpha" ${st.sort === "alpha" ? "selected" : ""}>по алфавиту</option>
          <option value="rating" ${st.sort === "rating" ? "selected" : ""}>по оценке</option>
        </select>
        <button class="soft-btn ${st.tags.size ? "active" : ""}" data-role="tags">${I.filter} теги${st.tags.size ? " · " + st.tags.size : ""}</button>
        <button class="accent-btn" data-role="additem" style="margin-left:auto">+ добавить</button>
      </div>
      ${lib.items.length
        ? `<div class="lib-grid">${lib.items.map(i => `<div class="lib-card" data-id="${i.id}">
            ${i.cover
              ? `<img class="lib-cover" src="${i.cover}" alt="">`
              : `<div class="lib-cover lib-cover-fallback">${esc(i.title)}</div>`}
            <div class="lib-title">${esc(i.title)}</div>
            ${i.author ? `<div class="lib-author">${esc(i.author)}</div>` : ""}
            <div class="lib-rating">${i.rating ? `<span class="star">★</span> ${i.rating}/10` : "без оценки"}</div>
          </div>`).join("")}</div>`
        : `<div class="empty-note" style="text-align:center;padding:30px 0">На этой полке пока пусто.</div>`}`;

    m.body.querySelector("[data-role=shelf]").onchange = e => {
      st.shelf = e.target.value;
      st.tags = new Set();
      render();
    };
    m.body.querySelector("[data-role=sort]").onchange = e => { st.sort = e.target.value; render(); };
    m.body.querySelector("[data-role=addshelf]").onclick = async () => {
      const name = await uiPrompt("Новая полка", { label: "Название" });
      if (!name) return;
      const r = await api("add_shelf", name);
      if (r.ok) st.shelf = r.key;
      render();
    };
    m.body.querySelector("[data-role=renshelf]").onclick = async () => {
      const cur = lib.shelves.find(s => s.key === st.shelf);
      const name = await uiPrompt("Переименовать полку", { label: "Название", value: cur?.name || "" });
      if (!name) return;
      await api("rename_shelf", st.shelf, name);
      render();
    };
    m.body.querySelector("[data-role=delshelf]").onclick = async () => {
      const cur = lib.shelves.find(s => s.key === st.shelf);
      let msg = `Удалить полку «${cur?.name}»?`;
      if (cur?.count) msg += ` Записи на ней (${cur.count}) тоже будут удалены.`;
      const ok = await uiConfirm("Удалить полку", msg, { danger: true, okLabel: "Удалить" });
      if (!ok) return;
      const r = await api("delete_shelf", st.shelf);
      if (!r.ok) toast(r.error, "", 1800);
      st.shelf = null;
      st.tags = new Set();
      render();
    };
    m.body.querySelector("[data-role=tags]").onclick = () => {
      const md = openModal("Фильтр по тегам", { width: 380 });
      md.body.innerHTML = lib.all_tags.length
        ? `<div class="tag-chips">${lib.all_tags.map(t =>
            `<span class="tag-chip filter-toggle ${st.tags.has(t) ? "on" : ""}" data-tag="${esc(t)}">${esc(t)}</span>`).join("")}</div>`
        : `<div class="empty-note">На этой полке пока нет тегов.</div>`;
      md.setFoot(`<button class="soft-btn" data-role="clear">Сбросить</button>
        <div class="spacer"></div>
        <button class="accent-btn" data-role="apply">Применить</button>`);
      const selected = new Set(st.tags);
      md.body.querySelectorAll(".filter-toggle").forEach(chip => {
        chip.onclick = () => {
          const t = chip.dataset.tag;
          selected.has(t) ? selected.delete(t) : selected.add(t);
          chip.classList.toggle("on", selected.has(t));
        };
      });
      md.foot.querySelector("[data-role=clear]").onclick = () => {
        selected.clear();
        md.body.querySelectorAll(".filter-toggle").forEach(c => c.classList.remove("on"));
      };
      md.foot.querySelector("[data-role=apply]").onclick = () => {
        st.tags = selected;
        md.close();
        render();
      };
    };
    m.body.querySelector("[data-role=additem]").onclick = () => showLibItem(null, st.shelf, lib.shelves);
    m.body.querySelectorAll(".lib-card").forEach(card => {
      card.onclick = () => showLibItem(+card.dataset.id, st.shelf, lib.shelves);
    });
  }
  render();
}

async function showLibItem(itemId, defaultShelf, shelves) {
  const item = itemId != null ? await api("get_lib_item", itemId) : null;
  const m = openModal(item ? "Изменить запись" : "Новая запись", { width: 560 });
  let coverPath = item?.cover_path || null;
  let coverData = item?.cover || null;

  m.body.innerHTML = `
    <div style="display:flex;gap:14px">
      <div class="cover-edit-box">
        <div data-role="coverbox"></div>
        <button class="soft-btn" data-role="pickcover">обложка…</button>
        <button class="ghost-btn" data-role="clearcover">убрать</button>
      </div>
      <div style="flex:1;min-width:0">
        <div class="field"><label>Название</label><input type="text" data-role="title"></div>
        <div class="field"><label>Автор</label><input type="text" data-role="author"></div>
        <div class="field"><label>Полка</label><select data-role="shelf">${shelves.map(s =>
          `<option value="${s.key}">${esc(s.name)}</option>`).join("")}</select></div>
        <div class="field"><label>Оценка</label><select data-role="rating">
          <option value="">без оценки</option>
          ${Array.from({ length: 10 }, (_, i) => `<option value="${i + 1}">${i + 1}</option>`).join("")}
        </select></div>
      </div>
    </div>
    <div class="field" style="margin-top:10px"><label>Теги</label><div data-role="tagbox" class="tag-input-box"></div></div>
    <div class="field"><label>Мысли / рецензия</label>
      ${textToolbarHTML()}
      <textarea data-role="review" style="min-height:110px"></textarea>
    </div>`;
  m.setFoot(`${item ? `<button class="soft-btn danger" data-role="del">Удалить</button>` : ""}
    <div class="spacer"></div>
    <button class="soft-btn" data-role="cancel">Отмена</button>
    <button class="accent-btn" data-role="save">${item ? "Сохранить" : "Добавить"}</button>`);

  const titleInp = m.body.querySelector("[data-role=title]");
  const authorInp = m.body.querySelector("[data-role=author]");
  const shelfSel = m.body.querySelector("[data-role=shelf]");
  const ratingSel = m.body.querySelector("[data-role=rating]");
  const reviewTa = m.body.querySelector("[data-role=review]");

  titleInp.value = item?.title || "";
  authorInp.value = item?.author || "";
  shelfSel.value = item?.shelf || defaultShelf || shelves[0]?.key;
  ratingSel.value = item?.rating ? String(item.rating) : "";
  reviewTa.value = item?.review || "";
  wireTextToolbar(m.body, reviewTa);

  function updCover() {
    const box = m.body.querySelector("[data-role=coverbox]");
    box.innerHTML = coverData
      ? `<img class="lib-cover" src="${coverData}" alt="">`
      : `<div class="lib-cover lib-cover-fallback">${esc(titleInp.value.trim() || "без обложки")}</div>`;
  }
  updCover();
  titleInp.addEventListener("input", () => { if (!coverData) updCover(); });
  m.body.querySelector("[data-role=pickcover]").onclick = async () => {
    const r = await uploadFile("cover");
    if (r) { coverPath = r.path; coverData = r.data; updCover(); }
  };
  m.body.querySelector("[data-role=clearcover]").onclick = () => {
    coverPath = null;
    coverData = null;
    updCover();
  };

  // теги-чипы
  const tagBox = m.body.querySelector("[data-role=tagbox]");
  let tags = [...(item?.tags || [])];
  function renderTags() {
    tagBox.innerHTML = `<div class="tag-chips">${tags.map(t =>
      `<span class="tag-chip">${esc(t)}<button data-rm="${esc(t)}">✕</button></span>`).join("")}</div>
      <input type="text" data-role="taginp" placeholder="тег + Enter или запятая">`;
    tagBox.querySelectorAll("[data-rm]").forEach(b => {
      b.onclick = () => { tags = tags.filter(t => t !== b.dataset.rm); renderTags(); };
    });
    const inp = tagBox.querySelector("[data-role=taginp]");
    inp.addEventListener("keydown", e => {
      if (e.key === "Enter" || e.key === ",") {
        e.preventDefault();
        const t = inp.value.replace(",", "").trim();
        if (t && !tags.includes(t)) { tags.push(t); renderTags(); tagBox.querySelector("[data-role=taginp]").focus(); }
        else inp.value = "";
      }
    });
  }
  renderTags();

  m.foot.querySelector("[data-role=cancel]").onclick = () => m.close();
  m.foot.querySelector("[data-role=save]").onclick = async () => {
    const title = titleInp.value.trim();
    if (!title) { titleInp.classList.add("invalid"); return; }
    const leftover = tagBox.querySelector("[data-role=taginp]").value.replace(",", "").trim();
    if (leftover && !tags.includes(leftover)) tags.push(leftover);
    const r = await api("save_lib_item", {
      id: item ? item.id : null,
      title, author: authorInp.value,
      shelf: shelfSel.value,
      rating: ratingSel.value ? +ratingSel.value : null,
      tags, review: reviewTa.value, cover_path: coverPath,
    });
    if (!r.ok) { toast(r.error || "Не сохранилось", "", 1700); return; }
    m.close();
    refresh();
  };
  const delBtn = m.foot.querySelector("[data-role=del]");
  if (delBtn) delBtn.onclick = async () => {
    const ok = await uiConfirm("Удалить", `Удалить «${item.title}» из библиотеки?`,
      { danger: true, okLabel: "Удалить" });
    if (!ok) return;
    await api("delete_lib_item", item.id);
    m.close();
    refresh();
  };
}

/* ---------- профиль ---------- */

function fieldDialog(existing) {
  return new Promise(res => {
    let settled = false;
    const m = openModal(existing ? "Изменить поле" : "Новое поле",
      { width: 360, onClose: () => { if (!settled) res(null); } });
    m.body.innerHTML = `
      <div class="field"><label>Название (например, Возраст)</label><input type="text" data-role="label"></div>
      <div class="field"><label>Значение</label><input type="text" data-role="value"></div>`;
    const labelInp = m.body.querySelector("[data-role=label]");
    const valueInp = m.body.querySelector("[data-role=value]");
    labelInp.value = existing?.label || "";
    valueInp.value = existing?.value || "";
    m.setFoot(`<div class="spacer"></div>
      <button class="soft-btn" data-role="cancel">Отмена</button>
      <button class="accent-btn" data-role="ok">${existing ? "Сохранить" : "Добавить"}</button>`);
    m.foot.querySelector("[data-role=cancel]").onclick = () => m.close();
    m.foot.querySelector("[data-role=ok]").onclick = () => {
      const label = labelInp.value.trim();
      if (!label) { labelInp.classList.add("invalid"); return; }
      settled = true;
      res({ label, value: valueInp.value.trim() });
      m.close();
    };
    setTimeout(() => labelInp.focus(), 60);
  });
}

async function showProfile() {
  const p = await api("get_profile");
  const m = openModal("Профиль", { width: 440 });
  let avatarPath = p.avatar_path;
  let avatarData = p.avatar;
  let nameVal = p.name;
  let fields = p.fields.map(f => ({ ...f }));

  function render() {
    m.body.innerHTML = `
      <div class="avatar-edit">
        <div data-role="avbox">${avatarData
          ? `<img class="avatar" src="${avatarData}" alt="">`
          : `<div class="avatar avatar-fallback">${esc((nameVal[0] || "?").toUpperCase())}</div>`}</div>
        <div style="flex:1">
          <div class="field"><label>Имя</label><input type="text" data-role="name"></div>
          <div style="display:flex;gap:6px">
            <button class="soft-btn" data-role="pickav">выбрать аватар</button>
            <button class="ghost-btn" data-role="clearav">убрать</button>
          </div>
        </div>
      </div>
      <div class="field" style="margin-top:16px"><label>О себе</label>
        <div class="profile-fields">${fields.map((f, i) => `<div class="p-row">
          <span class="p-text"><b>${esc(f.label)}:</b> ${esc(f.value)}</span>
          <button class="iconbtn" data-editf="${i}">${I.pencil}</button>
          <button class="iconbtn danger" data-delf="${i}">${I.x}</button>
        </div>`).join("")}</div>
        <button class="ghost-btn" data-role="addf">+ поле</button>
      </div>`;
    const nameInp = m.body.querySelector("[data-role=name]");
    nameInp.value = nameVal;
    nameInp.oninput = () => { nameVal = nameInp.value; };
    m.body.querySelector("[data-role=pickav]").onclick = async () => {
      const r = await uploadFile("avatar");
      if (r) { avatarPath = r.path; avatarData = r.data; render(); }
    };
    m.body.querySelector("[data-role=clearav]").onclick = () => {
      avatarPath = null;
      avatarData = null;
      render();
    };
    m.body.querySelector("[data-role=addf]").onclick = async () => {
      const f = await fieldDialog(null);
      if (f) { fields.push({ id: null, ...f }); render(); }
    };
    m.body.querySelectorAll("[data-editf]").forEach(btn => {
      btn.onclick = async () => {
        const i = +btn.dataset.editf;
        const f = await fieldDialog(fields[i]);
        if (f) { Object.assign(fields[i], f); render(); }
      };
    });
    m.body.querySelectorAll("[data-delf]").forEach(btn => {
      btn.onclick = () => { fields.splice(+btn.dataset.delf, 1); render(); };
    });
  }
  render();

  m.setFoot(`<div class="spacer"></div>
    <button class="soft-btn" data-role="cancel">Отмена</button>
    <button class="accent-btn" data-role="save">Сохранить</button>`);
  m.foot.querySelector("[data-role=cancel]").onclick = () => m.close();
  m.foot.querySelector("[data-role=save]").onclick = async () => {
    await api("save_profile", nameVal, fields, avatarPath);
    m.close();
    refresh();
  };
}

/* ---------- настройки ---------- */

function showSettings() {
  const m = openModal("Настройки", { width: 460 });
  m.rerender = render;
  function render() {
    const s = STATE.settings;
    m.body.innerHTML = `
      <div class="setting-row">
        <div class="s-label"><div class="title">Звуковые эффекты</div>
          <div class="sub">клики, завершение задач, закрытие дня</div></div>
        <div class="switch ${s.sound ? "on" : ""}" data-role="sound"></div>
      </div>
      <div class="setting-row">
        <div class="s-label"><div class="title">Фоновая музыка</div>
          <div class="sub">${s.music_path ? "файл выбран" : "файл не выбран"}</div></div>
        <div class="switch ${s.music_on ? "on" : ""}" data-role="music"></div>
      </div>
      <div class="setting-row">
        <div class="s-label"><div class="title">Громкость музыки</div></div>
        <input type="range" min="0" max="100" value="${Math.round((s.music_volume ?? 0.4) * 100)}" data-role="vol">
      </div>
      <div class="setting-row">
        <div class="s-label"><div class="title">Файл музыки</div>
          <div class="sub">mp3 / ogg / wav — трек будет зациклен</div></div>
        <button class="soft-btn" data-role="pickmusic">выбрать…</button>
      </div>
      <div class="setting-row">
        <div class="s-label"><div class="title">Профиль на этом устройстве</div>
          <div class="sub">данные синхронизируются через сервер</div></div>
        <button class="soft-btn" data-role="logout">выйти</button>
      </div>
      <div class="setting-row">
        <div class="s-label"><div class="title" style="color:var(--danger)">Сбросить прогресс</div>
          <div class="sub">весь опыт и история обнулятся; рутины, задачи и цели останутся</div></div>
        <button class="soft-btn danger" data-role="reset">сбросить</button>
      </div>`;
    m.body.querySelector("[data-role=sound]").onclick = async () => {
      await saveSettings({ sound: !s.sound });
      Sound.click();
      render();
    };
    m.body.querySelector("[data-role=music]").onclick = async () => {
      if (!s.music_on && !s.music_path) {
        const r = await uploadFile("music");
        if (!r) return;
        await saveSettings({ music_path: r.path, music_on: true });
        Music.loadedPath = null;
        Music.apply();
      } else {
        await saveSettings({ music_on: !s.music_on });
      }
      render();
    };
    const vol = m.body.querySelector("[data-role=vol]");
    vol.oninput = () => { $("#music-player").volume = vol.value / 100; };
    vol.onchange = () => saveSettings({ music_volume: vol.value / 100 });
    m.body.querySelector("[data-role=pickmusic]").onclick = async () => {
      const r = await uploadFile("music");
      if (r) {
        await saveSettings({ music_path: r.path });
        Music.loadedPath = null;
        Music.apply();
        render();
      }
    };
    m.body.querySelector("[data-role=logout]").onclick = async () => {
      const ok = await uiConfirm("Выйти из профиля",
        "Выйти на этом устройстве? Данные останутся на сервере.");
      if (!ok) return;
      await fetch("/auth/logout", { method: "POST" });
      location.reload();
    };
    m.body.querySelector("[data-role=reset]").onclick = async () => {
      const ok = await uiConfirm("Сбросить прогресс",
        "Весь опыт и история выполнения обнулятся. Характеристики, рутины, задачи и цели останутся. Продолжить?",
        { danger: true, okLabel: "Сбросить" });
      if (!ok) return;
      await api("reset_progress");
      toast("Прогресс сброшен", "", 1700);
      refresh();
    };
  }
  render();
}

/* ---------- глобальные слушатели ---------- */

function bindGlobal() {
  document.addEventListener("keydown", e => {
    if (e.key === "Escape" && openModals.length) {
      openModals[openModals.length - 1].close();
    } else if (e.key === "Escape" && document.body.classList.contains("mnav-open")) {
      collapseMnav();
    }
  });
  // открыли любое окно поверх — сворачиваем нижнюю панель, чтобы не путалась под ним
  document.addEventListener("mnav:willOpenModal", () => collapseMnav());
  document.addEventListener("contextmenu", e => {
    if (e.target.closest("input, textarea")) return;
    e.preventDefault();
  });
  // тихий клик на интерактивных элементах
  document.addEventListener("pointerdown", e => {
    if (Music.pending) {
      Music.pending = false;
      $("#music-player").play().catch(() => {});
    }
    if (e.target.closest("button, .check, .switch, .cal-day, .row-title.link, .lib-card, .diary-row, .note-row, .tag-chip.filter-toggle, .daily-chip-inner, .stat-card, #profile-box, #balance-box, select")) {
      Sound.click();
    }
  }, { capture: true });
}

/* ---------- проекты ----------
   Проект — открытый процесс (не Цель): задачи появляются по ходу дела,
   общего «% выполнения» нет, награда за реализацию — только явным действием. */

async function showProjects(selectId = null) {
  const m = openModal("Проекты", { width: 860 });
  let selected = selectId;

  async function render() {
    const list = await api("get_projects");
    if (!list.length) {
      m.body.innerHTML = `<div class="empty-note" style="padding:30px 0;text-align:center">
        Проектов пока нет.<br><span class="hint">Проект — это открытый процесс: бизнес, поступление, разработка.
        Задачи добавляются по ходу дела.</span></div>`;
      m.setFoot(`<div class="spacer"></div><button class="accent-btn" data-role="new">+ новый проект</button>`);
      m.foot.querySelector("[data-role=new]").onclick = () => projectForm(null, render);
      return;
    }
    if (!selected || !list.some(p => p.id === selected)) selected = list[0].id;
    const detail = await api("get_project", selected);

    m.body.innerHTML = `<div class="proj-layout">
      <div class="proj-list">
        ${list.map(p => `<div class="proj-card ${p.id === selected ? "sel" : ""}" data-id="${p.id}">
          <span class="proj-ico" style="background:${esc(p.color)}22;border-color:${esc(p.color)}55">${esc(p.icon)}</span>
          <span class="proj-card-main">
            <span class="proj-card-title">${esc(p.title)}
              ${p.status !== "active" ? `<span class="proj-status st-${p.status}">${esc(p.status_label)}</span>` : ""}</span>
            <span class="proj-card-sub">${p.active_milestone ? "Этап: " + esc(p.active_milestone) : "без этапов"}</span>
          </span>
        </div>`).join("")}
        <button class="soft-btn" data-role="new" style="width:100%">+ новый проект</button>
      </div>
      <div class="proj-detail" data-role="detail"></div>
    </div>`;
    m.body.querySelectorAll(".proj-card").forEach(c => {
      c.onclick = () => { selected = +c.dataset.id; render(); };
    });
    m.body.querySelector("[data-role=new]").onclick = () => projectForm(null, async () => {
      const l2 = await api("get_projects");
      selected = l2.length ? l2[l2.length - 1].id : null;
      render();
    });
    m.setFoot("");
    m.foot.style.display = "none";
    renderProjectDetail(m.body.querySelector("[data-role=detail]"), detail, render);
  }

  m.rerender = render;
  await render();
}

function ptaskRowHTML(t, { showAssign = false } = {}) {
  return `<div class="row ${t.done ? "done" : ""}" data-pt="${t.id}">
    ${t.done ? `<div class="check checked" data-act="ptundo" title="клик — отменить">${I.check}</div>`
             : `<div class="check" data-act="ptdone" title="клик — выполнить · правый клик — уточнить"></div>`}
    <div class="row-main"><div class="row-title ${t.done ? "strike" : ""}">${esc(t.title)}</div></div>
    <span class="xp-chip">+${t.xp} <b>${esc(t.cat_name)}</b></span>
    <div class="row-actions">
      ${showAssign && !t.done ? `<button class="iconbtn" data-act="ptassign" title="привязать к этапу">${I.target}</button>` : ""}
      <button class="iconbtn" data-act="ptedit" title="изменить">${I.pencil}</button>
      <button class="iconbtn danger" data-act="ptdel" title="удалить">${I.x}</button>
    </div>
  </div>`;
}

function renderProjectDetail(root, p, rerender) {
  const active = p.milestones.find(x => x.id === p.active_id) || null;
  const hasMs = p.milestones.length > 0;
  const allTasks = hasMs ? null : p.backlog;

  const trackHTML = hasMs ? `<div class="ms-track">
    ${p.milestones.map((ms, i) => `
      ${i ? `<div class="ms-line ${ms.status === "done" || p.milestones[i - 1].status === "done" ? "on" : ""}"></div>` : ""}
      <div class="ms-node ${ms.status}" data-ms="${ms.id}" title="клик — действия с этапом">
        <span class="ms-dot"></span>
        <span class="ms-name">${esc(ms.title)}</span>
        <span class="ms-state">${ms.status === "done" ? "завершён" : ms.status === "active" ? "сейчас" : "впереди"}</span>
      </div>`).join("")}
  </div>` : "";

  const activeBlock = active ? `
    <div class="section-label">прогресс текущего этапа</div>
    <div class="bar ${active.total && active.done_count === active.total ? "success" : ""}" data-role="msbar"><i></i></div>
    <div class="stat-note" style="margin-bottom:10px">${active.done_count} / ${active.total} задач</div>
    <div class="section-label">задачи этапа
      <button class="ghost-btn" data-role="addtask">+ задача</button></div>
    <div data-role="mstasks">${active.tasks.map(t => ptaskRowHTML(t)).join("")
      || `<div class="empty-note">пока пусто — добавь первую задачу этапа</div>`}</div>`
    : hasMs ? `<div class="hint" style="margin:10px 0">Нет активного этапа — кликни по этапу на дорожке и сделай его активным.</div>` : `
    <div class="section-label">задачи
      <button class="ghost-btn" data-role="addtask">+ задача</button></div>
    <div data-role="mstasks">${allTasks.map(t => ptaskRowHTML(t)).join("")
      || `<div class="empty-note">пока пусто — добавь первую задачу</div>`}</div>`;

  const backlogBlock = hasMs ? `
    <div class="section-label" style="margin-top:14px">бэклог (пока не привязано к этапу)
      <button class="ghost-btn" data-role="addbacklog">+ в бэклог</button></div>
    <div data-role="backlog">${p.backlog.map(t => ptaskRowHTML(t, { showAssign: true })).join("")
      || `<div class="empty-note">бэклог пуст</div>`}</div>` : "";

  const plaque = active
    ? `При закрытии этапа «${esc(active.title)}» — бонус ≈ 30% от суммы XP его задач (сейчас ~${active.bonus_preview} XP).
       Полные ${p.reward_xp} XP «за реализацию» начислятся только при завершении всего проекта.`
    : `Бонус ≈ 30% от суммы XP задач этапа начисляется при закрытии этапа.
       Полные ${p.reward_xp} XP «за реализацию» начислятся только при завершении всего проекта.`;

  root.innerHTML = `
    <div class="proj-head">
      <span class="proj-ico big" style="background:${esc(p.color)}22;border-color:${esc(p.color)}55">${esc(p.icon)}</span>
      <div class="proj-head-main">
        <div class="proj-title-line">
          <span class="proj-title">${esc(p.title)}</span>
          <span class="proj-status st-${p.status}">${esc(p.status_label)}</span>
        </div>
        <div class="hint">категория задач — любая · горизонт: ${esc(p.horizon_label)}</div>
      </div>
      <div class="reward-plaque ${p.reward_claimed ? "claimed" : ""}">
        <span class="cap">${p.reward_claimed ? "получено" : "за реализацию"}</span>
        <span class="num">${p.reward_xp} XP</span>
      </div>
    </div>
    ${trackHTML}
    ${hasMs ? `<button class="ghost-btn" data-role="addms" style="margin:2px 0 8px">+ этап</button>` : ""}
    ${activeBlock}
    ${backlogBlock}
    <div class="proj-plaque">${plaque}</div>
    <div class="proj-foot">
      ${!hasMs ? `<button class="ghost-btn" data-role="addms">+ этап</button>` : ""}
      <button class="ghost-btn" data-role="edit">редактировать</button>
      <button class="ghost-btn danger" data-role="delproj">удалить</button>
      <div class="spacer"></div>
      ${p.status === "done"
        ? `<button class="soft-btn" data-role="reopen">открыть заново</button>`
        : `<button class="accent-btn gold" data-role="finish">Завершить проект</button>`}
    </div>`;

  if (active) setBar(root.querySelector("[data-role=msbar]"), `ms:${p.id}:${active.id}`,
    active.total ? active.done_count / active.total * 100 : 0);

  // --- дорожка этапов ---
  root.querySelectorAll(".ms-node").forEach(node => {
    node.onclick = () => milestoneMenu(p, p.milestones.find(x => x.id === +node.dataset.ms), rerender);
  });
  root.querySelectorAll("[data-role=addms]").forEach(b => b.onclick = async () => {
    const title = await uiPrompt("Новый этап", { label: "Название этапа" });
    if (!title) return;
    const r = await api("add_milestone", p.id, title);
    if (!r.ok) { toast(r.error || "Не получилось", "", 1700); return; }
    rerender();
  });

  // --- задачи ---
  const addTaskBtn = root.querySelector("[data-role=addtask]");
  if (addTaskBtn) addTaskBtn.onclick = () =>
    projectTaskForm(p.id, { milestoneId: active ? active.id : null, onSaved: rerender });
  const addBacklogBtn = root.querySelector("[data-role=addbacklog]");
  if (addBacklogBtn) addBacklogBtn.onclick = () =>
    projectTaskForm(p.id, { milestoneId: null, onSaved: rerender });

  const allRows = [...root.querySelectorAll(".row[data-pt]")];
  const findTask = id => (active ? active.tasks : []).concat(p.backlog, ...(p.milestones.map(x => x.tasks)))
    .find(t => t && t.id === id);
  allRows.forEach(row => {
    const tid = +row.dataset.pt;
    const t = findTask(tid);
    row.querySelectorAll("[data-act]").forEach(el => {
      const act = el.dataset.act;
      if (act === "ptdone") {
        el.onclick = () => handleProjectComplete(p.id, tid, 1.0, rerender);
        el.oncontextmenu = async e => {
          e.preventDefault();
          const prev = await api("project_completion_preview", p.id, tid);
          if (!prev.ok) return;
          const mult = await qualityDialog(prev.title, prev.options);
          if (mult == null) return;
          handleProjectComplete(p.id, tid, mult, rerender);
        };
      }
      if (act === "ptundo") el.onclick = async () => {
        const r = await api("undo_project_task", p.id, tid);
        if (!r.ok) toast("Отменить можно только в день выполнения", "", 1900);
        rerender(); refresh();
      };
      if (act === "ptedit") el.onclick = () => projectTaskForm(p.id, { existing: t, onSaved: rerender });
      if (act === "ptdel") el.onclick = async () => {
        const ok = await uiConfirm("Удалить задачу", `Удалить «${t.title}»?`, { danger: true, okLabel: "Удалить" });
        if (!ok) return;
        await api("delete_project_task", p.id, tid);
        rerender();
      };
      if (act === "ptassign") el.onclick = () => assignTaskDialog(p, t, rerender);
    });
  });

  // --- проект целиком ---
  root.querySelector("[data-role=edit]").onclick = () => projectForm(p, rerender);
  root.querySelector("[data-role=delproj]").onclick = async () => {
    const ok = await uiConfirm("Удалить проект",
      `Удалить проект «${p.title}» со всеми этапами и задачами? Уже начисленный XP останется.`,
      { danger: true, okLabel: "Удалить" });
    if (!ok) return;
    await api("delete_project", p.id);
    rerender();
  };
  const finishBtn = root.querySelector("[data-role=finish]");
  if (finishBtn) finishBtn.onclick = () => completeProjectFlow(p, rerender);
  const reopenBtn = root.querySelector("[data-role=reopen]");
  if (reopenBtn) reopenBtn.onclick = async () => {
    const ok = await uiConfirm("Открыть заново",
      `Проект снова станет активным, а начисленные ${p.reward_xp} XP награды будут отозваны. Продолжить?`);
    if (!ok) return;
    await api("reopen_project", p.id);
    rerender(); refresh();
  };
}

async function handleProjectComplete(pid, tid, mult, rerender) {
  const res = await api("complete_project_task", pid, tid, mult);
  if (!res.ok) return;
  Sound.done();
  toast(`${res.cat_name}: +${res.gained} XP`);
  let delay = 800;
  if (res.milestone) {
    setTimeout(() => {
      toast(`Этап «${res.milestone.title}» закрыт · бонус +${res.milestone.bonus} XP → ${res.milestone.cat_name}`, "success", 2400);
      Sound.positive();
    }, delay);
    delay += 1000;
  }
  if (res.rank_up) {
    setTimeout(() => {
      toast(`Ранг повышен · ${res.cat_name} ${res.rank_before} → ${res.rank_after}`, "rank", 2200);
      Sound.deep();
    }, delay);
  }
  rerender(); refresh();
}

function milestoneMenu(p, ms, rerender) {
  const m = openModal(`Этап «${ms.title}»`, { width: 360 });
  m.body.innerHTML = `
    <div class="hint" style="margin-bottom:10px">${ms.done_count} / ${ms.total} задач ·
      ${ms.status === "done" ? "завершён" : ms.status === "active" ? "активный сейчас" : "не начат"}
      ${ms.bonus_awarded ? " · бонус уже начислен" : ""}</div>
    ${ms.status !== "active" ? `<button class="quality-option" data-act="activate"><span class="q-label">Сделать активным</span></button>` : ""}
    <button class="quality-option" data-act="rename"><span class="q-label">Переименовать</span></button>
    <button class="quality-option" data-act="delete"><span class="q-label" style="color:var(--danger)">Удалить (задачи уйдут в бэклог)</span></button>`;
  m.body.querySelectorAll("[data-act]").forEach(b => {
    b.onclick = async () => {
      const act = b.dataset.act;
      if (act === "activate") await api("set_active_milestone", p.id, ms.id);
      if (act === "rename") {
        const t = await uiPrompt("Переименовать этап", { label: "Название", value: ms.title });
        if (t) await api("rename_milestone", p.id, ms.id, t);
      }
      if (act === "delete") {
        const ok = await uiConfirm("Удалить этап", `Удалить этап «${ms.title}»? Его задачи уйдут в бэклог.`,
          { danger: true, okLabel: "Удалить" });
        if (!ok) { m.close(); rerender(); return; }
        await api("delete_milestone", p.id, ms.id);
      }
      m.close();
      rerender();
    };
  });
}

function assignTaskDialog(p, t, rerender) {
  const m = openModal("Привязать к этапу", { width: 360 });
  m.body.innerHTML = `
    <div style="font-weight:600;margin-bottom:10px">${esc(t.title)}</div>
    ${p.milestones.map(ms => `<button class="quality-option" data-ms="${ms.id}">
      <span class="q-label">${esc(ms.title)}</span>
      <span class="q-xp">${ms.status === "done" ? "завершён" : ms.status === "active" ? "активный" : ""}</span>
    </button>`).join("")}`;
  m.body.querySelectorAll("[data-ms]").forEach(b => {
    b.onclick = async () => {
      await api("assign_project_task", p.id, t.id, +b.dataset.ms);
      m.close();
      rerender();
    };
  });
}

function projectTaskForm(pid, { existing = null, milestoneId = null, onSaved = null } = {}) {
  const m = openModal(existing ? "Изменить задачу" : "Новая задача проекта", { width: 440 });
  const diffOpts = CONST.difficulty.map(d =>
    `<option value="${d.key}">${d.label} (${d.xp} XP)</option>`).join("");
  m.body.innerHTML = `
    <div class="field"><label>Название</label><input type="text" data-role="title"></div>
    ${catPickerHTML()}
    <div class="field"><label>Сложность</label><select data-role="diff">${diffOpts}</select></div>`;
  const titleInp = m.body.querySelector("[data-role=title]");
  titleInp.value = existing ? existing.title : "";
  const picker = wireCatPicker(m.body, existing?.category, existing?.subcategory);
  const diffSel = m.body.querySelector("[data-role=diff]");
  if (existing) diffSel.value = existing.difficulty;
  m.setFoot(`<div class="spacer"></div>
    <button class="soft-btn" data-role="cancel">Отмена</button>
    <button class="accent-btn" data-role="save">${existing ? "Сохранить" : "Добавить"}</button>`);
  m.foot.querySelector("[data-role=cancel]").onclick = () => m.close();
  m.foot.querySelector("[data-role=save]").onclick = async () => {
    const title = titleInp.value.trim();
    if (!title) { titleInp.classList.add("invalid"); return; }
    const r = await api("save_project_task", pid, {
      id: existing ? existing.id : null, title, ...picker.get(),
      difficulty: diffSel.value,
      milestone_id: existing ? existing.milestone_id : milestoneId,
    });
    if (!r.ok) { toast(r.error || "Не получилось", "", 1800); return; }
    m.close();
    if (onSaved) onSaved();
  };
  setTimeout(() => titleInp.focus(), 60);
}

function projectForm(existing, onSaved) {
  const m = openModal(existing ? "Изменить проект" : "Новый проект", { width: 500 });
  const H = CONST.project_horizons;
  const horizonOpts = Object.entries(H).map(([k, h]) =>
    `<option value="${k}">${h.label} · ${h.min}–${h.max} XP</option>`).join("");
  const statusOpts = ["active", "paused", "dropped"].map(s =>
    `<option value="${s}">${CONST.project_statuses[s]}</option>`).join("");

  m.body.innerHTML = `
    <div class="field"><label>Название</label><input type="text" data-role="title"></div>
    <div class="field-row">
      <div class="field"><label>Иконка (эмодзи или символ)</label>
        <input type="text" data-role="icon" maxlength="4" style="text-align:center">
        <div class="icon-presets">${CONST.project_icons.map(i => `<button class="icon-preset" data-i="${i}">${i}</button>`).join("")}</div>
      </div>
      <div class="field"><label>Цвет</label>
        <div class="color-swatches">${CONST.project_colors.map(c =>
          `<button class="color-swatch" data-c="${c}" style="background:${c}"></button>`).join("")}</div>
      </div>
    </div>
    ${existing ? (existing.status !== "done"
      ? `<div class="field"><label>Статус</label><select data-role="status">${statusOpts}</select></div>` : "")
    : `
    <div class="field"><label>Горизонт</label><select data-role="horizon">${horizonOpts}</select></div>
    <div class="field"><label>Награда за полную реализацию</label>
      <div style="display:flex;gap:10px;align-items:center">
        <input type="range" data-role="rewardslider" style="flex:1">
        <input type="text" data-role="reward" inputmode="numeric" style="width:76px;text-align:center">
      </div>
      <div class="hint" data-role="rewardhint"></div>
    </div>
    <div class="field"><label>Этапы (необязательно — можно добавить потом)</label>
      <div data-role="mslist"></div>
      <button class="ghost-btn" data-role="addmsrow">+ этап</button>
    </div>`}
    ${existing ? `<div class="hint">Горизонт (${esc(existing.horizon_label)}) и награда (${existing.reward_xp} XP) фиксируются при создании.</div>` : ""}`;

  const titleInp = m.body.querySelector("[data-role=title]");
  const iconInp = m.body.querySelector("[data-role=icon]");
  titleInp.value = existing ? existing.title : "";
  iconInp.value = existing ? existing.icon : CONST.project_icons[0];
  let color = existing ? existing.color : CONST.project_colors[0];

  const paintSwatches = () => m.body.querySelectorAll(".color-swatch").forEach(s =>
    s.classList.toggle("sel", s.dataset.c === color));
  m.body.querySelectorAll(".color-swatch").forEach(s => {
    s.onclick = () => { color = s.dataset.c; paintSwatches(); };
  });
  paintSwatches();
  m.body.querySelectorAll(".icon-preset").forEach(b => {
    b.onclick = () => { iconInp.value = b.dataset.i; };
  });

  if (!existing) {
    const horizonSel = m.body.querySelector("[data-role=horizon]");
    const slider = m.body.querySelector("[data-role=rewardslider]");
    const rewardInp = m.body.querySelector("[data-role=reward]");
    const hintEl = m.body.querySelector("[data-role=rewardhint]");
    const applyHorizon = () => {
      const h = H[horizonSel.value];
      slider.min = h.min; slider.max = h.max; slider.step = 50;
      slider.value = h.min;
      rewardInp.value = h.min;
      hintEl.textContent = `диапазон для этого горизонта: ${h.min}–${h.max} XP`;
    };
    horizonSel.value = "medium";
    applyHorizon();
    horizonSel.onchange = applyHorizon;
    slider.oninput = () => { rewardInp.value = slider.value; };
    rewardInp.oninput = () => {
      const v = parseInt(rewardInp.value, 10);
      if (!isNaN(v)) slider.value = Math.max(+slider.min, Math.min(+slider.max, v));
    };
    const msList = m.body.querySelector("[data-role=mslist]");
    const addMsRow = (val = "") => {
      const row = document.createElement("div");
      row.className = "subtask-edit-row";
      row.innerHTML = `<input type="text" placeholder="например, MVP" value="${esc(val)}">
        <button class="iconbtn danger">${I.x}</button>`;
      row.querySelector("button").onclick = () => row.remove();
      msList.appendChild(row);
    };
    m.body.querySelector("[data-role=addmsrow]").onclick = () => addMsRow();
  } else if (existing.status !== "done") {
    m.body.querySelector("[data-role=status]").value = existing.status;
  }

  m.setFoot(`<div class="spacer"></div>
    <button class="soft-btn" data-role="cancel">Отмена</button>
    <button class="accent-btn" data-role="save">${existing ? "Сохранить" : "Создать"}</button>`);
  m.foot.querySelector("[data-role=cancel]").onclick = () => m.close();
  m.foot.querySelector("[data-role=save]").onclick = async () => {
    const title = titleInp.value.trim();
    if (!title) { titleInp.classList.add("invalid"); return; }
    const payload = { id: existing ? existing.id : null, title, icon: iconInp.value.trim(), color };
    if (existing) {
      const st = m.body.querySelector("[data-role=status]");
      if (st) payload.status = st.value;
    } else {
      payload.horizon = m.body.querySelector("[data-role=horizon]").value;
      const raw = m.body.querySelector("[data-role=reward]").value.trim();
      if (!/^\d+$/.test(raw)) { m.body.querySelector("[data-role=reward]").classList.add("invalid"); return; }
      payload.reward_xp = +raw;
      payload.milestones = [...m.body.querySelectorAll("[data-role=mslist] input")]
        .map(i => i.value.trim()).filter(Boolean);
    }
    const r = await api("save_project", payload);
    if (!r.ok) { toast(r.error || "Не получилось", "", 1900); return; }
    m.close();
    if (onSaved) onSaved();
  };
  setTimeout(() => titleInp.focus(), 60);
}

async function completeProjectFlow(p, rerender) {
  const prev = await api("project_reward_preview", p.id);
  if (!prev.ok) return;
  const m = openModal("Завершить проект", { width: 420 });
  m.body.innerHTML = `
    <div style="font-weight:600;margin-bottom:8px">${esc(p.title)}</div>
    <div class="hint" style="margin-bottom:10px">Награда за реализацию начисляется один раз.
      ${prev.parts.length > 1 ? "Она разделится между характеристиками пропорционально вкладу выполненных задач:" :
        "Она будет зачислена:"}</div>
    ${prev.parts.map(x => `<div class="row" style="padding:7px 10px">
      <div class="row-main"><div class="row-title">${esc(x.cat_name)}</div></div>
      <span class="xp-chip gold-text">+${x.xp} XP</span></div>`).join("")}`;
  m.setFoot(`<div class="spacer"></div>
    <button class="soft-btn" data-role="cancel">Отмена</button>
    <button class="accent-btn gold" data-role="ok">Завершить · +${prev.reward} XP</button>`);
  m.foot.querySelector("[data-role=cancel]").onclick = () => m.close();
  m.foot.querySelector("[data-role=ok]").onclick = async () => {
    const res = await api("complete_project", p.id);
    m.close();
    if (!res.ok) return;
    toast(`Проект «${p.title}» реализован · +${res.reward} XP`, "rank", 2600);
    Sound.deep();
    rerender(); refresh();
  };
}

/* ---------- заставка ---------- */

const SPLASH_MIN_MS = 2000;
const splashStart = performance.now();

function dismissSplash() {
  const s = $("#splash");
  if (!s) return;
  const wait = Math.max(0, SPLASH_MIN_MS - (performance.now() - splashStart));
  setTimeout(() => {
    s.classList.add("hide");
    setTimeout(() => s.remove(), 500);
  }, wait);
}

/* ---------- вход и регистрация ---------- */

let authScreenShown = false;

function showAuthScreen() {
  if (authScreenShown) return;
  authScreenShown = true;
  $("#splash")?.remove();
  let mode = "login"; // 'login' | 'register'
  const el = document.createElement("div");
  el.id = "auth-screen";
  document.body.appendChild(el);

  function render() {
    el.innerHTML = `
      <div class="auth-card glass">
        <div class="auth-word">СИСТЕМА</div>
        <div class="auth-sub">${mode === "login" ? "вход в профиль" : "новый профиль"}</div>
        <div class="field"><label>Логин</label>
          <input type="text" data-role="login" autocomplete="username"></div>
        <div class="field"><label>Пароль</label>
          <input type="password" data-role="password"
            autocomplete="${mode === "login" ? "current-password" : "new-password"}"></div>
        <div class="field" data-role="coderow" style="display:none">
          <label>Код приглашения</label><input type="text" data-role="code"></div>
        <div class="auth-error" data-role="error"></div>
        <button class="accent-btn" data-role="submit" style="width:100%">
          ${mode === "login" ? "Войти" : "Создать профиль"}</button>
        <button class="ghost-btn" data-role="switch" style="width:100%;margin-top:8px">
          ${mode === "login" ? "нет профиля? создать" : "уже есть профиль? войти"}</button>
      </div>`;
    const F = r => el.querySelector(`[data-role=${r}]`);
    F("switch").onclick = () => { mode = mode === "login" ? "register" : "login"; render(); };
    const submit = async () => {
      const payload = {
        login: F("login").value.trim(),
        password: F("password").value,
        code: F("code") ? F("code").value.trim() : "",
      };
      const r = await fetch("/auth/" + mode, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(payload),
      });
      const j = await r.json().catch(() => ({}));
      if (!r.ok || !j.ok) {
        // сервер с кодом приглашения подскажет 403 — покажем поле
        if (r.status === 403 && mode === "register") F("coderow").style.display = "";
        F("error").textContent = j.error || "Не получилось, попробуй ещё раз.";
        return;
      }
      el.remove();
      authScreenShown = false;
      bootApp();
    };
    F("submit").onclick = submit;
    el.querySelectorAll("input").forEach(i =>
      i.addEventListener("keydown", e => { if (e.key === "Enter") submit(); }));
    setTimeout(() => F("login").focus(), 60);
  }
  render();
}

/* ---------- запуск ---------- */

let appBooted = false;

async function bootApp() {
  let lastErr = null;
  for (let attempt = 0; attempt < 4; attempt++) {
    try {
      CONST = await api("get_constants");
      STATE = await api("get_state");
      lastErr = null;
      break;
    } catch (err) {
      if (String(err && err.message) === "unauthorized") return; // покажется экран входа
      lastErr = err;
      await new Promise(r => setTimeout(r, 600));
    }
  }
  if (lastErr) {
    window.__initError = String((lastErr && lastErr.stack) || lastErr);
    $("#splash")?.remove();
    document.body.insertAdjacentHTML("beforeend",
      `<div style="position:fixed;inset:0;display:flex;align-items:center;justify-content:center;z-index:200;color:#ef5a6f;font-size:14px;background:rgba(6,10,22,.8)">Сервер недоступен. Обнови страницу через минуту.</div>`);
    console.error(lastErr);
    return;
  }
  buildNav();
  renderTopbar();
  renderStats();
  renderToday();
  renderDailyChip();
  Music.apply();
  if (!appBooted) {
    appBooted = true;
    startClock();
    bindGlobal();
  }
  Sound.load();
  dismissSplash();
}

bootApp();
