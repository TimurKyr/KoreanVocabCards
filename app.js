/* 한국어 카드 — карточки корейских слов. Без фреймворков. */
(() => {
  "use strict";

  const STORE_PROGRESS = "kvc.progress.v1";
  const STORE_SETTINGS = "kvc.settings.v1";
  const SWIPE_DISTANCE = 90;   // px, после которых свайп засчитывается
  const SWIPE_VELOCITY = 0.55; // px/ms, быстрый «смах» засчитывается и с меньшим сдвигом
  const FLY_MS = 260;

  const DEFAULT_SETTINGS = {
    mode: "cards",        // cards | study
    filter: "all",        // all | unknown | known
    shuffle: true,
    direction: "ko-ru",   // ko-ru | ru-ko
    randomSize: 20,       // 10 | 20 | 50 | 0 (все)
    autoplay: false,
    slowSpeech: false,
    swap: false,          // false: «Не знаю» справа; true: «Знаю» справа
  };

  const app = document.getElementById("app");
  let data = null;
  let progress = load(STORE_PROGRESS, {});
  let settings = { ...DEFAULT_SETTINGS, ...load(STORE_SETTINGS, {}) };
  let screen = { name: "home" };
  let session = null;

  // ---------- хранилище ----------

  function load(key, fallback) {
    try {
      const v = JSON.parse(localStorage.getItem(key));
      return v && typeof v === "object" ? v : fallback;
    } catch {
      return fallback;
    }
  }
  function saveProgress() { localStorage.setItem(STORE_PROGRESS, JSON.stringify(progress)); }
  function saveSettings() { localStorage.setItem(STORE_SETTINGS, JSON.stringify(settings)); }

  // ---------- утилиты ----------

  const esc = (s) => String(s).replace(/[&<>"']/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[c]));
  const statusOf = (w) => progress[w.id]; // "known" | "unknown" | undefined
  const plural = (n, one, few, many) => {
    const m10 = n % 10, m100 = n % 100;
    if (m10 === 1 && m100 !== 11) return one;
    if (m10 >= 2 && m10 <= 4 && (m100 < 12 || m100 > 14)) return few;
    return many;
  };
  const words = (n) => `${n} ${plural(n, "слово", "слова", "слов")}`;

  function shuffled(arr) {
    const a = arr.slice();
    for (let i = a.length - 1; i > 0; i--) {
      const j = Math.floor(Math.random() * (i + 1));
      [a[i], a[j]] = [a[j], a[i]];
    }
    return a;
  }

  function koSize(ko) {
    const len = ko.replace(/\s|\(.*?\)/g, "").length;
    if (len <= 3) return "xl";
    if (len <= 5) return "l";
    return "m";
  }

  function toast(text) {
    document.querySelector(".toast")?.remove();
    const el = document.createElement("div");
    el.className = "toast";
    el.textContent = text;
    document.body.appendChild(el);
    setTimeout(() => el.remove(), 2500);
  }

  // ---------- озвучка (встроенный синтез речи) ----------

  const tts = {
    voice: null,
    supported: "speechSynthesis" in window,
    init() {
      if (!this.supported) return;
      const pick = () => {
        const ko = speechSynthesis.getVoices().filter((v) => v.lang.replace("_", "-").toLowerCase().startsWith("ko"));
        // Eddy, Flo, Grandma… — «игрушечные» голоса Apple, их пропускаем
        const odd = /eddy|flo|grandma|grandpa|reed|rocko|sandy|shelley/i;
        const normal = ko.filter((v) => !odd.test(v.name));
        this.voice = normal.find((v) => /yuna/i.test(v.name))
          || normal.find((v) => /sora|minsu|jian|suhyun|google/i.test(v.name))
          || normal.find((v) => v.localService) || normal[0] || ko[0] || null;
      };
      pick();
      speechSynthesis.addEventListener?.("voiceschanged", pick);
    },
    speak(text, btn) {
      if (!this.supported) { toast("Озвучка не поддерживается в этом браузере"); return; }
      speechSynthesis.cancel();
      const u = new SpeechSynthesisUtterance(text.replace(/\(([^)]*)\)/g, ", $1"));
      u.lang = "ko-KR";
      if (this.voice) u.voice = this.voice;
      u.rate = settings.slowSpeech ? 0.6 : 0.9;
      if (btn) {
        btn.classList.add("playing");
        const off = () => btn.classList.remove("playing");
        u.onend = off;
        u.onerror = off;
        setTimeout(off, 3000);
      }
      speechSynthesis.speak(u);
    },
  };

  // ---------- наборы слов ----------

  function categoryWords() {
    return data.words.filter((w) => w.category === "1gup");
  }

  function deckWords(deck) {
    const all = categoryWords();
    switch (deck.kind) {
      case "priority": return all.filter((w) => w.priority === 1);
      case "set": return all.filter((w) => w.sets.includes(deck.id));
      case "topic": return all.filter((w) => w.topic === deck.id);
      case "random": return all;
      case "list": return deck.words;
      default: return [];
    }
  }

  function filterWords(list, filter) {
    if (filter === "known") return list.filter((w) => statusOf(w) === "known");
    if (filter === "unknown") return list.filter((w) => statusOf(w) !== "known");
    return list;
  }

  function counts(list) {
    let known = 0, unknown = 0;
    for (const w of list) {
      const s = statusOf(w);
      if (s === "known") known++;
      else if (s === "unknown") unknown++;
    }
    return { total: list.length, known, unknown, fresh: list.length - known - unknown };
  }

  function bar(c) {
    if (!c.total) return "";
    const k = (c.known / c.total) * 100, u = (c.unknown / c.total) * 100;
    return `<div class="bar"><i class="k" style="width:${k}%"></i><i class="u" style="width:${u}%"></i></div>`;
  }

  // ---------- экраны ----------

  function go(next) {
    screen = next;
    render();
    window.scrollTo(0, 0);
  }

  function render() {
    if (screen.name === "home") renderHome();
    else if (screen.name === "setup") renderSetup();
    else if (screen.name === "session") renderSession();
    else if (screen.name === "summary") renderSummary();
    else if (screen.name === "settings") renderSettings();
  }

  const GEAR = `<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><circle cx="12" cy="12" r="3"/><path d="M19.4 15a1.7 1.7 0 0 0 .3 1.8l.1.1a2 2 0 1 1-2.8 2.8l-.1-.1a1.7 1.7 0 0 0-1.8-.3 1.7 1.7 0 0 0-1 1.5V21a2 2 0 1 1-4 0v-.1a1.7 1.7 0 0 0-1.1-1.5 1.7 1.7 0 0 0-1.8.3l-.1.1a2 2 0 1 1-2.8-2.8l.1-.1a1.7 1.7 0 0 0 .3-1.8 1.7 1.7 0 0 0-1.5-1H3a2 2 0 1 1 0-4h.1a1.7 1.7 0 0 0 1.5-1.1 1.7 1.7 0 0 0-.3-1.8l-.1-.1a2 2 0 1 1 2.8-2.8l.1.1a1.7 1.7 0 0 0 1.8.3H9a1.7 1.7 0 0 0 1-1.5V3a2 2 0 1 1 4 0v.1a1.7 1.7 0 0 0 1 1.5 1.7 1.7 0 0 0 1.8-.3l.1-.1a2 2 0 1 1 2.8 2.8l-.1.1a1.7 1.7 0 0 0-.3 1.8V9a1.7 1.7 0 0 0 1.5 1H21a2 2 0 1 1 0 4h-.1a1.7 1.7 0 0 0-1.5 1z"/></svg>`;
  const BACK = `<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round"><path d="M15 18l-6-6 6-6"/></svg>`;
  const CLOSE = `<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round"><path d="M6 6l12 12M18 6L6 18"/></svg>`;

  function renderHome() {
    const cat = data.categories[0];
    const all = categoryWords();
    const prio = all.filter((w) => w.priority === 1);
    const cPrio = counts(prio);
    const cAll = counts(all);

    const sets = data.sets.filter((s) => s.main).map((s) => {
      const c = counts(deckWords({ kind: "set", id: s.id }));
      return `<button class="tile" data-deck="set:${s.id}">
        <div class="tile-title">${esc(s.name)}</div>
        <div class="tile-sub">${esc(s.hint)}</div>
        <div class="tile-sub">${c.known} / ${c.total}</div>
        ${bar(c)}
      </button>`;
    }).join("");

    const books = data.sets.filter((s) => !s.main).map((s) => {
      const c = counts(deckWords({ kind: "set", id: s.id }));
      return `<button class="tile" data-deck="set:${s.id}">
        <div class="tile-main">
          <div class="tile-emoji">📘</div>
          <div class="tile-text"><div class="tile-title">${esc(s.name)}</div><div class="tile-sub">${esc(s.hint)}</div></div>
          <div class="tile-count">${c.known} / ${c.total}</div>
        </div>
        ${bar(c)}
      </button>`;
    }).join("");

    const topics = data.topics.map((t) => {
      const list = deckWords({ kind: "topic", id: t.id });
      if (!list.length) return "";
      const c = counts(list);
      return `<button class="tile" data-deck="topic:${t.id}">
        <div class="tile-main">
          <div class="tile-emoji">${t.emoji}</div>
          <div class="tile-text"><div class="tile-title">${esc(t.name)}</div></div>
          <div class="tile-count">${c.known} / ${c.total}</div>
        </div>
        ${bar(c)}
      </button>`;
    }).join("");

    app.innerHTML = `<div class="screen">
      <div class="topbar">
        <h1>한국어 카드</h1>
        <button class="icon-btn" data-act="settings" aria-label="Настройки">${GEAR}</button>
      </div>
      <div class="category-pill"><b>${esc(cat.name)}</b><span>${esc(cat.subtitle)} · ${words(cAll.total)}</span></div>

      <div class="section-title">⭐ Главное</div>
      <button class="tile star" data-deck="priority:1">
        <div class="tile-main">
          <div class="tile-emoji">⭐</div>
          <div class="tile-text"><div class="tile-title">Все главные слова</div><div class="tile-sub">слова с фото учебника</div></div>
          <div class="tile-count">${cPrio.known} / ${cPrio.total}</div>
        </div>
        ${bar(cPrio)}
      </button>
      <div class="grid-2">${sets}</div>

      <div class="section-title">Повторение</div>
      <button class="tile random" data-deck="random:all">
        <div class="tile-main">
          <div class="tile-emoji">🎲</div>
          <div class="tile-text"><div class="tile-title">Рандом</div><div class="tile-sub">случайные слова из всего 1급</div></div>
          <div class="tile-count">${cAll.known} / ${cAll.total}</div>
        </div>
        ${bar(cAll)}
      </button>

      ${books ? `<div class="section-title">Словари</div><div class="list">${books}</div>` : ""}

      <div class="section-title">Темы</div>
      <div class="list">${topics}</div>
    </div>`;
  }

  function deckFromKey(key) {
    const [kind, id] = key.split(":");
    if (kind === "priority") return { kind, id, title: "Главные слова", emoji: "⭐" };
    if (kind === "random") return { kind, id, title: "Рандом", emoji: "🎲" };
    if (kind === "set") {
      const s = data.sets.find((x) => x.id === id);
      return { kind, id, title: s.name, emoji: "📘" };
    }
    const t = data.topics.find((x) => x.id === id);
    return { kind, id, title: t.name, emoji: t.emoji };
  }

  // Для «Рандома» и больших наборов можно выбрать, сколько карточек брать за раз.
  const BIG_DECK = 30;
  function isLimited(deck) {
    return deck.kind === "random" || deckWords(deck).length > BIG_DECK;
  }

  function sessionCount(deck) {
    const n = filterWords(deckWords(deck), settings.filter).length;
    if (isLimited(deck) && settings.randomSize) return Math.min(n, settings.randomSize);
    return n;
  }

  function seg(name, value, options) {
    return `<div class="segmented" role="radiogroup">${options.map(([v, label, sub, disabled]) =>
      `<button role="radio" aria-checked="${v === value}" class="${v === value ? "on" : ""}" data-set="${name}" data-val="${v}" ${disabled ? "disabled" : ""}>${label}${sub !== undefined ? `<small>${sub}</small>` : ""}</button>`
    ).join("")}</div>`;
  }

  function sw(name, on, title, sub) {
    return `<button class="row" data-toggle="${name}" role="switch" aria-checked="${on}">
      <div class="row-text">${title}${sub ? `<small>${sub}</small>` : ""}</div>
      <div class="switch ${on ? "on" : ""}"></div>
    </button>`;
  }

  function renderSetup() {
    const deck = screen.deck;
    const list = deckWords(deck);
    const c = counts(list);
    const n = sessionCount(deck);
    const isRandom = deck.kind === "random";

    app.innerHTML = `<div class="screen">
      <div class="topbar">
        <button class="icon-btn" data-act="home" aria-label="Назад">${BACK}</button>
        <h1 class="small">${esc(deck.title)}</h1>
        <div class="spacer"></div>
      </div>

      <div class="deck-head">
        <div class="emoji">${deck.emoji}</div>
        <h2>${esc(deck.title)}</h2>
        <div class="stats">
          <span class="chip">${words(c.total)}</span>
          <span class="chip k">знаю ${c.known}</span>
          <span class="chip u">не знаю ${c.unknown}</span>
          <span class="chip">новые ${c.fresh}</span>
        </div>
      </div>

      <div class="field">
        <div class="field-label">Режим</div>
        ${seg("mode", settings.mode, [
          ["cards", "Карточки", "тап — перевод"],
          ["study", "Изучение", "всё видно сразу"],
        ])}
      </div>

      <div class="field">
        <div class="field-label">Какие слова</div>
        ${seg("filter", settings.filter, [
          ["all", "Все", c.total],
          ["unknown", "Неизвестные", c.total - c.known],
          ["known", "Известные", c.known],
        ])}
      </div>

      ${isLimited(deck) ? `<div class="field">
        <div class="field-label">Сколько карточек за раз</div>
        ${seg("randomSize", String(settings.randomSize), [["10", "10"], ["20", "20"], ["50", "50"], ["0", "Все"]])}
      </div>` : ""}

      ${settings.mode === "cards" ? `<div class="field">
        <div class="field-label">Сторона карточки</div>
        ${seg("direction", settings.direction, [
          ["ko-ru", "한국어 → RU", "корейский сначала"],
          ["ru-ko", "RU → 한국어", "русский сначала"],
        ])}
      </div>` : ""}

      ${isRandom ? "" : sw("shuffle", settings.shuffle, "Перемешать", "иначе по порядку: сначала слова с фото, потом учебник 1A, потом TOPIK")}

      <button class="primary" data-act="start" ${n ? "" : "disabled"}>${n ? `Начать · ${words(n)}` : "Нет слов"}</button>
      ${n ? "" : `<p class="note">${settings.filter === "known" ? "Пока нет слов с отметкой «Знаю»." : "Все слова уже отмечены как известные 🎉"}</p>`}
    </div>`;
  }

  function renderSettings() {
    const voiceName = tts.voice ? tts.voice.name : null;
    app.innerHTML = `<div class="screen">
      <div class="topbar">
        <button class="icon-btn" data-act="home" aria-label="Назад">${BACK}</button>
        <h1 class="small">Настройки</h1>
        <div class="spacer"></div>
      </div>

      <div class="section-title">Озвучка</div>
      ${sw("autoplay", settings.autoplay, "Автоозвучка", "слово звучит само, когда видна корейская сторона")}
      ${sw("slowSpeech", settings.slowSpeech, "Медленно", "произносить медленнее")}
      <button class="row" data-act="test-voice">
        <div class="row-text">🔊 Проверить голос<small>${voiceName ? `Голос: ${esc(voiceName)}` : "Корейский голос не найден, будет голос по умолчанию"}</small></div>
      </button>
      ${voiceName ? "" : `<p class="note">iPhone: Настройки → Универсальный доступ → Устный контент → Голоса → Корейский — скачай голос (например, Yuna).</p>`}

      <div class="section-title">Карточки</div>
      ${sw("swap", settings.swap, "Поменять стороны", settings.swap ? "сейчас: «Знаю» справа, «Не знаю» слева" : "сейчас: «Не знаю» справа, «Знаю» слева")}

      <div class="section-title">Прогресс</div>
      <button class="row danger" data-act="reset"><div class="row-text">Сбросить все отметки «Знаю / Не знаю»</div></button>
      <p class="note">Прогресс хранится только на этом телефоне.<br>Словарь: ${words(data.words.length)} · версия ${data.version}</p>
    </div>`;
  }

  // ---------- сессия ----------

  function startSession(deck, list) {
    let cards = list || filterWords(deckWords(deck), settings.filter);
    if (!list) {
      if (deck.kind === "random" || settings.shuffle) cards = shuffled(cards);
      if (isLimited(deck) && settings.randomSize) cards = cards.slice(0, settings.randomSize);
    }
    if (!cards.length) return;
    session = {
      deck,
      cards,
      index: 0,
      flipped: false,
      results: {},   // id → known | unknown (в этой сессии)
      history: [],   // для «Отменить»
      mode: settings.mode,
      direction: settings.mode === "study" ? "ko-ru" : settings.direction,
    };
    go({ name: "session" });
  }

  // сторона экрана (-1 слева, +1 справа) для ответа
  const sideOf = (answer) => (answer === "unknown") === !settings.swap ? 1 : -1;
  const answerOfSide = (side) => (side > 0) === !settings.swap ? "unknown" : "known";

  function cardHTML(w, cls) {
    const st = statusOf(w);
    const dot = st ? `<div class="status-dot ${st}"></div>` : "";
    const speak = `<button class="speak" data-speak aria-label="Произнести">🔊</button>`;
    const koBlock = `<div class="ko ${koSize(w.ko)}" lang="ko">${esc(w.ko)}</div>`;
    const left = sideOf("known") < 0 ? "known" : "unknown";
    const right = left === "known" ? "unknown" : "known";
    const label = { known: "Знаю", unknown: "Не знаю" };
    const stamps = `<div class="tint"></div>
      <div class="stamp left ${left}">${label[left]}</div>
      <div class="stamp right ${right}">${label[right]}</div>`;

    if (session.mode === "study") {
      return `<div class="card ${cls}">${stamps}<div class="card-inner"><div class="face front">
        ${dot}${koBlock}<div class="divider"></div><div class="ru">${esc(w.ru)}</div>${speak}
      </div></div></div>`;
    }

    const front = session.direction === "ko-ru"
      ? `<div class="face-tag">한국어</div>${dot}${koBlock}${speak}<div class="tap-hint">нажми — перевод</div>`
      : `<div class="face-tag">русский</div>${dot}<div class="ru-big">${esc(w.ru)}</div><div class="tap-hint">нажми — по-корейски</div>`;
    const back = `${dot}${koBlock}<div class="divider"></div><div class="ru">${esc(w.ru)}</div>${speak}`;

    const flipped = cls === "top" && session.flipped ? "flipped" : "";
    return `<div class="card ${cls}">${stamps}<div class="card-inner ${flipped}">
      <div class="face front">${front}</div>
      <div class="face back">${back}</div>
    </div></div>`;
  }

  function renderSession() {
    const s = session;
    const total = s.cards.length;
    const knownBtn = `<button class="answer known" data-answer="known">✓ Знаю</button>`;
    const unknownBtn = `<button class="answer unknown" data-answer="unknown">✗ Не знаю</button>`;
    const undo = `<button class="undo" data-act="undo" aria-label="Отменить" ${s.history.length ? "" : "disabled"}>↩</button>`;
    const leftBtn = sideOf("known") < 0 ? knownBtn : unknownBtn;
    const rightBtn = sideOf("known") < 0 ? unknownBtn : knownBtn;

    app.innerHTML = `<div class="session">
      <div class="session-top">
        <button class="icon-btn" data-act="end" aria-label="Закончить">${CLOSE}</button>
        <div class="progress">
          <div class="progress-label">${Math.min(s.index + 1, total)} / ${total}</div>
          <div class="progress-track"><i style="width:${(s.index / total) * 100}%"></i></div>
        </div>
        <button class="icon-btn ${settings.autoplay ? "on" : ""}" data-act="autoplay" aria-label="Автоозвучка">${settings.autoplay ? "🔊" : "🔈"}</button>
      </div>
      <div class="stage" id="stage"></div>
      <div class="actions ${settings.swap ? "swapped" : ""}">${leftBtn}${undo}${rightBtn}</div>
    </div>`;
    renderStage();
  }

  function renderStage(enterFrom) {
    const s = session;
    const stage = document.getElementById("stage");
    const w = s.cards[s.index];
    const next = s.cards[s.index + 1];
    stage.innerHTML = (next ? cardHTML(next, "behind") : "") + cardHTML(w, "top");
    const top = stage.querySelector(".card.top");

    if (enterFrom) {
      // карточка возвращается после «Отменить»
      top.style.transform = `translateX(${enterFrom * window.innerWidth}px) rotate(${enterFrom * 20}deg)`;
      void top.offsetWidth; // зафиксировать стартовую позицию перед анимацией
      top.classList.add("enter");
      top.style.transform = "";
    }

    const label = document.querySelector(".progress-label");
    if (label) label.textContent = `${s.index + 1} / ${s.cards.length}`;
    const bar = document.querySelector(".progress-track i");
    if (bar) bar.style.width = `${(s.index / s.cards.length) * 100}%`;
    const undoBtn = document.querySelector("[data-act=undo]");
    if (undoBtn) undoBtn.disabled = !s.history.length;

    attachSwipe(top);
    if (settings.autoplay && koVisible()) tts.speak(w.ko);
  }

  function koVisible() {
    return session.mode === "study" || session.direction === "ko-ru" || session.flipped;
  }

  function flip() {
    if (session.mode === "study") return;
    session.flipped = !session.flipped;
    const inner = document.querySelector(".card.top .card-inner");
    inner?.classList.toggle("flipped", session.flipped);
    if (session.flipped && settings.autoplay && session.direction === "ru-ko") tts.speak(session.cards[session.index].ko);
  }

  let busy = false;

  function answer(result, fromSwipe) {
    const s = session;
    if (busy || !s || s.index >= s.cards.length) return;
    busy = true;
    const w = s.cards[s.index];
    s.history.push({ index: s.index, id: w.id, prev: progress[w.id], prevResult: s.results[w.id], side: sideOf(result) });
    progress[w.id] = result;
    s.results[w.id] = result;
    saveProgress();

    const top = document.querySelector(".card.top");
    const side = sideOf(result);
    if (top) {
      const tint = top.querySelector(".tint");
      if (tint) {
        tint.style.background = result === "known" ? "var(--known-bg)" : "var(--unknown-bg)";
        tint.style.opacity = 1;
      }
      top.querySelector(`.stamp.${side > 0 ? "right" : "left"}`).style.opacity = 1;
      top.style.transition = `transform ${FLY_MS}ms ease-in`;
      const dy = fromSwipe ? fromSwipe.dy : 0;
      top.style.transform = `translate(${side * window.innerWidth * 1.3}px, ${dy}px) rotate(${side * 28}deg)`;
    }
    window.speechSynthesis?.cancel();
    setTimeout(() => {
      busy = false;
      if (session !== s || screen.name !== "session") return; // сессию закрыли во время анимации
      s.index++;
      s.flipped = false;
      if (s.index >= s.cards.length) go({ name: "summary" });
      else renderStage();
    }, top ? FLY_MS : 0);
  }

  function undo() {
    const s = session;
    if (busy || !s.history.length) return;
    const h = s.history.pop();
    if (h.prev === undefined) delete progress[h.id]; else progress[h.id] = h.prev;
    if (h.prevResult === undefined) delete s.results[h.id]; else s.results[h.id] = h.prevResult;
    saveProgress();
    s.index = h.index;
    s.flipped = false;
    if (screen.name !== "session") { screen = { name: "session" }; renderSession(); return; }
    renderStage(h.side);
  }

  function attachSwipe(card) {
    let startX = 0, startY = 0, dx = 0, dy = 0, t0 = 0, dragging = false, active = false, pid = null;
    const stamps = { left: card.querySelector(".stamp.left"), right: card.querySelector(".stamp.right") };
    const tint = card.querySelector(".tint");

    card.addEventListener("pointerdown", (e) => {
      if (busy || e.target.closest("[data-speak]")) return;
      active = true;
      dragging = false;
      pid = e.pointerId;
      startX = e.clientX;
      startY = e.clientY;
      dx = dy = 0;
      t0 = performance.now();
      card.classList.remove("enter");
      card.style.transition = "none";
    });

    card.addEventListener("pointermove", (e) => {
      if (!active || e.pointerId !== pid) return;
      dx = e.clientX - startX;
      dy = e.clientY - startY;
      if (!dragging && Math.abs(dx) > 8) {
        dragging = true;
        try { card.setPointerCapture(pid); } catch {}
      }
      if (!dragging) return;
      card.style.transform = `translate(${dx}px, ${dy * 0.25}px) rotate(${dx / 18}deg)`;
      const p = Math.min(Math.abs(dx) / SWIPE_DISTANCE, 1);
      const side = dx > 0 ? "right" : "left";
      const other = dx > 0 ? "left" : "right";
      stamps[side].style.opacity = p;
      stamps[other].style.opacity = 0;
      const result = answerOfSide(dx > 0 ? 1 : -1);
      tint.style.background = result === "known" ? "var(--known-bg)" : "var(--unknown-bg)";
      tint.style.opacity = p;
    });

    const end = (e) => {
      if (!active || e.pointerId !== pid) return;
      active = false;
      if (!dragging) {
        card.style.transition = "";
        if (e.type === "pointerup") flip();
        return;
      }
      const v = Math.abs(dx) / Math.max(performance.now() - t0, 1);
      if (Math.abs(dx) > SWIPE_DISTANCE || (v > SWIPE_VELOCITY && Math.abs(dx) > 30)) {
        answer(answerOfSide(dx > 0 ? 1 : -1), { dy: dy * 0.25 });
      } else {
        card.style.transition = "transform .25s cubic-bezier(.2,.8,.3,1.2)";
        card.style.transform = "";
        stamps.left.style.opacity = stamps.right.style.opacity = 0;
        tint.style.opacity = 0;
      }
    };
    card.addEventListener("pointerup", end);
    card.addEventListener("pointercancel", end);
  }

  function renderSummary() {
    const s = session;
    const ids = Object.keys(s.results);
    const unknown = s.cards.filter((w) => s.results[w.id] === "unknown");
    const known = ids.length - unknown.length;
    const list = unknown.map((w) => `<div><b lang="ko">${esc(w.ko)}</b><span>${esc(w.ru)}</span></div>`).join("");

    app.innerHTML = `<div class="screen">
      <div class="topbar">
        <div class="spacer"></div>
        <h1 class="small">${esc(s.deck.title)}</h1>
        <div class="spacer"></div>
      </div>
      <div class="deck-head"><div class="emoji">${unknown.length ? "💪" : "🎉"}</div><h2>${unknown.length ? "Сессия пройдена" : "Все слова знаешь!"}</h2></div>
      <div class="summary-big">
        <div class="k"><b>${known}</b>знаю</div>
        <div class="u"><b>${unknown.length}</b>не знаю</div>
      </div>
      ${unknown.length ? `<button class="primary" data-act="repeat-unknown">Повторить неизвестные · ${unknown.length}</button>` : ""}
      <button class="secondary" data-act="again">Пройти заново</button>
      <button class="secondary" data-act="undo">↩ Отменить последний ответ</button>
      <button class="secondary" data-act="home">На главную</button>
      ${list ? `<div class="section-title">Не знаю</div><div class="word-list">${list}</div>` : ""}
    </div>`;
  }

  // ---------- обработка нажатий ----------

  app.addEventListener("click", (e) => {
    const t = e.target.closest("button");
    if (!t || t.disabled) return;

    if (t.dataset.deck) {
      go({ name: "setup", deck: deckFromKey(t.dataset.deck) });
      return;
    }
    if (t.dataset.set) {
      const name = t.dataset.set;
      settings[name] = name === "randomSize" ? Number(t.dataset.val) : t.dataset.val;
      saveSettings();
      render();
      return;
    }
    if (t.dataset.toggle) {
      settings[t.dataset.toggle] = !settings[t.dataset.toggle];
      saveSettings();
      render();
      return;
    }
    if (t.dataset.answer) { answer(t.dataset.answer); return; }
    if (t.hasAttribute("data-speak")) {
      e.stopPropagation();
      tts.speak(session.cards[session.index].ko, t);
      return;
    }

    switch (t.dataset.act) {
      case "home": go({ name: "home" }); break;
      case "settings": go({ name: "settings" }); break;
      case "start": startSession(screen.deck); break;
      case "undo": undo(); break;
      case "end":
        if (Object.keys(session.results).length) go({ name: "summary" });
        else go({ name: "setup", deck: session.deck });
        break;
      case "autoplay":
        settings.autoplay = !settings.autoplay;
        saveSettings();
        t.classList.toggle("on", settings.autoplay);
        t.textContent = settings.autoplay ? "🔊" : "🔈";
        toast(settings.autoplay ? "Автоозвучка включена" : "Автоозвучка выключена");
        if (settings.autoplay && koVisible()) tts.speak(session.cards[session.index].ko);
        break;
      case "repeat-unknown":
        startSession(session.deck, shuffled(session.cards.filter((w) => session.results[w.id] === "unknown")));
        break;
      case "again": startSession(session.deck); break;
      case "test-voice": tts.speak("안녕하세요. 한국어 공부해요.", null); break;
      case "reset":
        if (confirm("Сбросить все отметки «Знаю / Не знаю»? Это нельзя отменить.")) {
          progress = {};
          saveProgress();
          toast("Прогресс сброшен");
          render();
        }
        break;
    }
  });

  document.addEventListener("keydown", (e) => {
    if (screen.name !== "session" || !session) return;
    if (e.key === "ArrowRight") answer(answerOfSide(1));
    else if (e.key === "ArrowLeft") answer(answerOfSide(-1));
    else if (e.key === " " || e.key === "Enter") { e.preventDefault(); flip(); }
    else if (e.key === "Backspace" || (e.key === "z" && (e.metaKey || e.ctrlKey))) undo();
    else if (e.key === "s") tts.speak(session.cards[session.index].ko);
  });

  // ---------- запуск ----------

  async function init() {
    tts.init();
    try {
      const res = await fetch("data/words.json", { cache: "no-cache" });
      if (!res.ok) throw new Error(res.status);
      data = await res.json();
    } catch (err) {
      app.innerHTML = `<div class="error">Не удалось загрузить словарь (${esc(err.message)}).<br>Открой приложение через интернет хотя бы один раз.</div>`;
      return;
    }
    render();
    if ("serviceWorker" in navigator && location.protocol.startsWith("http")) {
      navigator.serviceWorker.register("sw.js").catch(() => {});
    }
  }

  init();
})();
