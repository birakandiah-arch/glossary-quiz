
/* Glossary Quiz Pro - Vanilla JS SPA (GitHub Pages friendly) */
(() => {
  const $ = (sel, el=document) => el.querySelector(sel);
  const $$ = (sel, el=document) => Array.from(el.querySelectorAll(sel));

  const SETTINGS_KEY = "gq_settings_v1";
  const state = {
    glossary: [],
    screen: "home",
    mode: null,              // "mcq" | "input"
    settings: {
      numQuestions: 12,
      acceptFR: true,
      showHints: true,
      soundFX: true,
      hardMode: false,
    },
    game: null,
  };

  // ---------- Utils ----------
  const clamp = (n, a, b) => Math.max(a, Math.min(b, n));
  const shuffle = (arr) => {
    const a = arr.slice();
    for (let i=a.length-1; i>0; i--) {
      const j = Math.floor(Math.random() * (i+1));
      [a[i], a[j]] = [a[j], a[i]];
    }
    return a;
  };
  const escapeRegExp = (s) => s.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
  const escapeHTML = (s) => (s ?? "").toString()
    .replaceAll("&", "&amp;")
    .replaceAll("<", "&lt;")
    .replaceAll(">", "&gt;")
    .replaceAll('"', "&quot;")
    .replaceAll("'", "&#039;");

  const normalize = (s) => (s ?? "")
    .toString()
    .trim()
    .toLowerCase()
    .normalize("NFD")
    .replace(/\p{Diacritic}/gu, "")
    .replace(/[\s\-_–—'’"“”,.;:!?(){}\[\]<>/\\|]/g, "");

  function makeBlankedContextHtml(context, term) {
    // 1) exact match (case-insensitive)
    const safe = escapeHTML(context);
    let m = null;

    try {
      const reExact = new RegExp(escapeRegExp(term), "i");
      m = context.match(reExact);
    } catch (_) {}

    // 2) flexible match: treat spaces/hyphens/dashes as interchangeable
    if (!m) {
      const parts = term.split(/[\s\-–—]+/).filter(Boolean).map(escapeRegExp);
      if (parts.length) {
        let pat = parts.join("[\\s\\-–—]+");
        // allow a simple plural at the end (controllers -> controller)
        if (!/s$/i.test(term)) pat += "s?";
        try {
          const reFlex = new RegExp(pat, "i");
          m = context.match(reFlex);
        } catch (_) {}
      }
    }

    if (m && typeof m.index === "number") {
      const idx = m.index;
      const len = m[0].length;
      const before = escapeHTML(context.slice(0, idx));
      const after  = escapeHTML(context.slice(idx + len));
      return `${before}<span class="blank">_____</span>${after}`;
    }

    // fallback: no match
    return `${safe} <span class="blank">_____</span>`;
  }

  function pickQuestions(glossary, n) {
    const pool = shuffle(glossary);
    const count = clamp(n, 1, pool.length);
    return pool.slice(0, count).map((item) => ({
      term_en: item.term_en,
      term_fr: item.term_fr,
      context: item.context,
      contextHtml: null,
      choices: null,
      userAnswer: null,
      isCorrect: null,
    }));
  }

  function buildChoices(glossary, correctTerm, n=4) {
    const others = glossary
      .filter(x => x.term_en !== correctTerm)
      .map(x => x.term_en);
    const distractors = shuffle(others).slice(0, n-1);
    return shuffle([correctTerm, ...distractors]);
  }

  // Simple, lightweight sound FX (no assets)
  const audio = {
    enabled: true,
    ctx: null,
    beep(freq=440, duration=0.07, type="sine", gain=0.035) {
      if (!audio.enabled) return;
      try {
        audio.ctx = audio.ctx || new (window.AudioContext || window.webkitAudioContext)();
        const t0 = audio.ctx.currentTime;
        const osc = audio.ctx.createOscillator();
        const g = audio.ctx.createGain();
        osc.type = type;
        osc.frequency.setValueAtTime(freq, t0);
        g.gain.setValueAtTime(gain, t0);
        g.gain.exponentialRampToValueAtTime(0.0001, t0 + duration);
        osc.connect(g).connect(audio.ctx.destination);
        osc.start(t0);
        osc.stop(t0 + duration);
      } catch (_) {}
    },
    correct() { audio.beep(740, 0.08, "triangle", 0.05); },
    wrong() { audio.beep(220, 0.12, "sine", 0.06); },
    click() { audio.beep(520, 0.05, "square", 0.02); },
  };

  function saveSettings() {
    localStorage.setItem(SETTINGS_KEY, JSON.stringify(state.settings));
  }
  function loadSettings() {
    try {
      const raw = localStorage.getItem(SETTINGS_KEY);
      if (!raw) return;
      const s = JSON.parse(raw);
      state.settings = { ...state.settings, ...s };
    } catch (_) {}
  }

  // ---------- Screens ----------
  function render() {
    const app = $("#app");
    if (!app) return;

    if (state.screen === "loading") {
      app.innerHTML = `
        <div class="card">
          <div class="hero">
            <h1>Chargement…</h1>
            <p>On prépare ton quiz à partir du glossary.</p>
          </div>
        </div>`;
      return;
    }

    if (state.screen === "error") {
      app.innerHTML = `
        <div class="card">
          <div class="hero">
            <h1>Oups 😅</h1>
            <p>Impossible de charger <code>data/glossary.json</code>.</p>
            <div class="ctaRow">
              <button class="btn primary" id="btnReload">Réessayer</button>
            </div>
          </div>
        </div>`;
      $("#btnReload")?.addEventListener("click", () => location.reload());
      return;
    }

    if (state.screen === "home") {
      app.innerHTML = `
        <div class="grid">
          <section class="hero">
            <h1>Choisis ton mode</h1>
            <p>${state.glossary.length} termes chargés. Chaque question affiche un contexte avec un mot manquant.</p>
            <div class="ctaRow">
              <button class="btn ghost" id="btnRandomMode">🎲 Surprise</button>
              <button class="btn" id="btnQuickStart">Démarrer (QCM)</button>
            </div>
          </section>

          <section class="grid cols2">
            <div class="modeCard" id="modeMcq" role="button" tabindex="0">
              <h3>Mode QCM (4 choix)</h3>
              <p>Rapide et efficace : clique sur la bonne réponse parmi 4 propositions.</p>
              <div class="pillRow">
                <span class="pill">Clavier 1–4</span>
                <span class="pill">Feedback immédiat</span>
                <span class="pill">Design “pro”</span>
              </div>
            </div>

            <div class="modeCard" id="modeInput" role="button" tabindex="0">
              <h3>Mode Saisie libre</h3>
              <p>Tu écris le mot manquant. Plus exigeant et très formateur.</p>
              <div class="pillRow">
                <span class="pill">Entrée pour valider</span>
                <span class="pill">Tolérance accents</span>
                <span class="pill">Option FR</span>
              </div>
            </div>
          </section>

          <section class="card">
            <div class="grid cols2">
              <div>
                <div class="badge">⭐ Astuce</div>
                <p style="margin:10px 0 0; color:var(--muted); font-size:13px; line-height:1.55">
                  Les contextes viennent de ton Excel (colonne <em>Example in CV / Job Context</em>).
                  Le mot manquant est le terme du glossary.
                </p>
              </div>
              <div>
                <div class="badge">📌 GitHub</div>
                <p style="margin:10px 0 0; color:var(--muted); font-size:13px; line-height:1.55">
                  Déploie en 2 minutes avec <b>GitHub Pages</b>. Tout est en HTML/CSS/JS.
                </p>
              </div>
            </div>
          </section>
        </div>
      `;

      const go = (mode) => startGame(mode);
      const wireCard = (id, mode) => {
        const el = $(id);
        el?.addEventListener("click", () => go(mode));
        el?.addEventListener("keydown", (e) => {
          if (e.key === "Enter" || e.key === " ") { e.preventDefault(); go(mode); }
        });
      };
      wireCard("#modeMcq", "mcq");
      wireCard("#modeInput", "input");
      $("#btnQuickStart")?.addEventListener("click", () => go("mcq"));
      $("#btnRandomMode")?.addEventListener("click", () => go(Math.random() < 0.5 ? "mcq" : "input"));
      return;
    }

    if (state.screen === "game") {
      renderGame();
      return;
    }

    if (state.screen === "result") {
      renderResult();
      return;
    }
  }

  function startGame(mode) {
    audio.click();
    state.mode = mode;
    const n = Number(state.settings.numQuestions) || 12;

    const questions = pickQuestions(state.glossary, n);
    for (const q of questions) {
      q.contextHtml = makeBlankedContextHtml(q.context, q.term_en);
      if (mode === "mcq") {
        q.choices = buildChoices(state.glossary, q.term_en, 4);
      }
    }

    state.game = {
      idx: 0,
      score: 0,
      streak: 0,
      startedAt: Date.now(),
      questions,
      locked: false,
    };
    state.screen = "game";
    render();
  }

  function renderGame() {
    const app = $("#app");
    const g = state.game;
    if (!g) return;

    const q = g.questions[g.idx];
    const total = g.questions.length;
    const pct = Math.round(((g.idx) / total) * 100);

    const modeLabel = state.mode === "mcq" ? "QCM" : "Saisie libre";
    const hintAllowed = state.settings.showHints && !(state.settings.hardMode);

    app.innerHTML = `
      <div class="hud">
        <div class="hudLeft">
          <span class="badge">Mode : <b>${modeLabel}</b></span>
          <span class="badge">Score : <b>${g.score}</b> / ${total}</span>
          <span class="badge">Série : <b>${g.streak}</b></span>
        </div>
        <div class="hudRight">
          <button class="btn ghost" id="btnHome">← Accueil</button>
        </div>
        <div class="progressWrap" aria-label="Progression">
          <div class="progressBar" style="width:${pct}%"></div>
        </div>
      </div>

      <section class="questionCard">
        <div class="badge">Question ${g.idx + 1} / ${total}</div>
        <p class="context" id="context">${q.contextHtml}</p>
        ${state.settings.hardMode ? `<div class="hint">Mode difficile : pas d’indice 😈</div>` : (state.settings.showHints ? `<div class="hint">Indice : la traduction FR sera affichée après ta réponse.</div>` : `<div class="hint">Indices désactivés.</div>`)}

        <div id="interaction"></div>

        <div id="feedback" class="feedback" aria-live="polite"></div>

        <div class="actions">
          <button class="btn" id="btnSkip">Passer</button>
          <button class="btn primary" id="btnNext" disabled>Suivant →</button>
        </div>
      </section>
    `;

    $("#btnHome")?.addEventListener("click", () => {
      audio.click();
      state.screen = "home";
      state.game = null;
      render();
    });

    $("#btnSkip")?.addEventListener("click", () => {
      audio.click();
      lockQuestion(true);
      showFeedback({ skipped: true });
      $("#btnNext").disabled = false;
      g.streak = 0;
      q.userAnswer = "";
      q.isCorrect = false;
      q.wasSkipped = true;
      bindNext();
      updateHudAfterAnswer();
    });

    const interaction = $("#interaction");
    if (state.mode === "mcq") {
      interaction.innerHTML = `
        <div class="choices" id="choices">
          ${q.choices.map((choice, i) => `
            <button class="choiceBtn" data-choice="${escapeHTML(choice)}" data-idx="${i}" aria-label="Choix ${i+1}">
              <span class="choiceKey">${i+1}</span>
              <span class="choiceText">${escapeHTML(choice)}</span>
            </button>
          `).join("")}
        </div>
      `;
      $$("#choices .choiceBtn").forEach(btn => {
        btn.addEventListener("click", () => onPickChoice(btn.getAttribute("data-choice")));
      });

      // Keyboard shortcuts 1-4
      const onKey = (e) => {
        if (g.locked) return;
        const k = e.key;
        if (["1","2","3","4"].includes(k)) {
          const idx = Number(k) - 1;
          const choice = q.choices[idx];
          if (choice) onPickChoice(choice);
        }
      };
      window.addEventListener("keydown", onKey, { once: true });
      g._onKey = onKey;
    } else {
      interaction.innerHTML = `
        <div class="answerRow">
          <input id="answerInput" type="text" placeholder="Écris le mot manquant…" autocomplete="off" />
          <button class="btn primary" id="btnValidate">Valider</button>
        </div>
      `;
      const input = $("#answerInput");
      const validate = () => {
        if (g.locked) return;
        const val = input.value;
        onValidateInput(val);
      };
      $("#btnValidate")?.addEventListener("click", validate);
      input?.addEventListener("keydown", (e) => {
        if (e.key === "Enter") validate();
      });
      setTimeout(() => input?.focus(), 50);
    }

    bindNext();
  }

  function lockQuestion(locked=true) {
    const g = state.game;
    if (!g) return;
    g.locked = locked;
    // disable interactive controls
    $$("#choices .choiceBtn").forEach(b => b.disabled = locked);
    $("#answerInput") && ($("#answerInput").disabled = locked);
    $("#btnValidate") && ($("#btnValidate").disabled = locked);
  }

  function updateHudAfterAnswer() {
    // Re-render only badges + progress might be overkill: easiest is re-render whole screen? Not needed.
    // We'll just update the score badge text quickly.
    const g = state.game;
    if (!g) return;
    const total = g.questions.length;
    const badges = $$(".hud .badge");
    // badge[1] is score (depends on DOM); fallback: do nothing if not found.
    const scoreBadge = badges.find(b => b.textContent?.includes("Score"));
    if (scoreBadge) scoreBadge.innerHTML = `Score : <b>${g.score}</b> / ${total}`;
    const streakBadge = badges.find(b => b.textContent?.includes("Série"));
    if (streakBadge) streakBadge.innerHTML = `Série : <b>${g.streak}</b>`;
  }

  function showFeedback({ correct=false, user="", skipped=false } = {}) {
    const g = state.game;
    if (!g) return;
    const q = g.questions[g.idx];

    const fb = $("#feedback");
    if (!fb) return;

    const showHints = state.settings.showHints;
    const lines = [];

    if (skipped) {
      lines.push(`<p class="line">⏭️ <strong>Passé.</strong> La bonne réponse était <strong>${escapeHTML(q.term_en)}</strong>.</p>`);
    } else if (correct) {
      lines.push(`<p class="line">✅ <strong>Correct !</strong> ${escapeHTML(q.term_en)}</p>`);
    } else {
      lines.push(`<p class="line">❌ <strong>Raté.</strong> Ta réponse : <strong>${escapeHTML(user || "—")}</strong></p>`);
      lines.push(`<p class="line">Bonne réponse : <strong>${escapeHTML(q.term_en)}</strong></p>`);
    }

    if (showHints) {
      lines.push(`<div class="meta">Traduction FR : <strong>${escapeHTML(q.term_fr)}</strong></div>`);
    }

    fb.innerHTML = lines.join("");
    fb.classList.add("show");
  }

  function onPickChoice(choice) {
    const g = state.game;
    if (!g || g.locked) return;
    const q = g.questions[g.idx];
    const isCorrect = choice === q.term_en;

    audio[isCorrect ? "correct" : "wrong"]();

    q.userAnswer = choice;
    q.isCorrect = isCorrect;
    q.wasSkipped = false;

    // lock + decorate
    lockQuestion(true);
    $$("#choices .choiceBtn").forEach(btn => {
      const c = btn.getAttribute("data-choice");
      if (c === q.term_en) btn.classList.add("correct");
      else if (c === choice) btn.classList.add("wrong");
      btn.disabled = true;
    });

    // scoring
    if (isCorrect) {
      g.score += 1;
      g.streak += 1;
    } else {
      g.streak = 0;
    }
    updateHudAfterAnswer();

    showFeedback({ correct: isCorrect, user: choice });
    $("#btnNext").disabled = false;
  }

  function onValidateInput(value) {
    const g = state.game;
    if (!g || g.locked) return;
    const q = g.questions[g.idx];

    const user = (value ?? "").trim();
    const nUser = normalize(user);
    const nEn = normalize(q.term_en);
    const nFr = normalize(q.term_fr);

    const acceptFR = !!state.settings.acceptFR;
    const isCorrect = nUser.length > 0 && (nUser === nEn || (acceptFR && nUser === nFr));

    audio[isCorrect ? "correct" : "wrong"]();

    q.userAnswer = user;
    q.isCorrect = isCorrect;
    q.wasSkipped = false;

    lockQuestion(true);

    if (isCorrect) {
      g.score += 1;
      g.streak += 1;
    } else {
      g.streak = 0;
    }
    updateHudAfterAnswer();

    showFeedback({ correct: isCorrect, user });
    $("#btnNext").disabled = false;
  }

  function bindNext() {
    $("#btnNext")?.addEventListener("click", () => {
      audio.click();
      const g = state.game;
      if (!g) return;

      g.locked = false;
      // next question
      if (g.idx < g.questions.length - 1) {
        g.idx += 1;
        renderGame();
      } else {
        state.screen = "result";
        render();
      }
    });
  }

  function renderResult() {
    const app = $("#app");
    const g = state.game;
    if (!g) return;

    const total = g.questions.length;
    const score = g.score;
    const pct = Math.round((score / total) * 100);
    const dur = Math.round((Date.now() - g.startedAt) / 1000);
    const mm = Math.floor(dur / 60);
    const ss = dur % 60;

    const label = pct === 100 ? "Masterclass 🏆" : (pct >= 80 ? "Très solide 💪" : (pct >= 60 ? "Bien joué 👏" : "On s'entraîne 😄"));

    app.innerHTML = `
      <section class="card result">
        <h2>${label}</h2>
        <p>Fin de partie — mode <b>${state.mode === "mcq" ? "QCM" : "Saisie libre"}</b></p>
        <div class="bigScore">${score} / ${total}</div>

        <div class="kpiRow">
          <div class="kpi">
            <div class="k">Réussite</div>
            <div class="v">${pct}%</div>
          </div>
          <div class="kpi">
            <div class="k">Temps</div>
            <div class="v">${mm}m ${ss}s</div>
          </div>
          <div class="kpi">
            <div class="k">Termes</div>
            <div class="v">${total}</div>
          </div>
        </div>

        <div class="ctaRow" style="justify-content:center; margin-top:14px">
          <button class="btn primary" id="btnPlayAgain">Rejouer</button>
          <button class="btn" id="btnSwitchMode">Changer de mode</button>
          <button class="btn ghost" id="btnCopy">Partager le score</button>
        </div>

        <div class="review">
          <div class="badge">📌 Récap</div>
          <div style="margin-top:10px">
            ${g.questions.map((q, i) => `
              <div class="reviewItem">
                <div class="q"><b>#${i+1}</b> ${escapeHTML(q.context)}</div>
                <div class="a">Réponse : <b>${escapeHTML(q.term_en)}</b> — FR : <b>${escapeHTML(q.term_fr)}</b><br/>
                  Ta réponse : <b>${escapeHTML(q.userAnswer || (q.wasSkipped ? "(passé)" : "—"))}</b>
                </div>
                <span class="tag ${q.isCorrect ? "ok" : "ko"}">${q.isCorrect ? "OK" : "KO"}</span>
              </div>
            `).join("")}
          </div>
        </div>
      </section>
    `;

    $("#btnPlayAgain")?.addEventListener("click", () => startGame(state.mode));
    $("#btnSwitchMode")?.addEventListener("click", () => startGame(state.mode === "mcq" ? "input" : "mcq"));
    $("#btnCopy")?.addEventListener("click", async () => {
      audio.click();
      const text = `Glossary Quiz Pro — ${state.mode === "mcq" ? "QCM" : "Saisie libre"} : ${score}/${total} (${pct}%)`;
      try {
        await navigator.clipboard.writeText(text);
        toast("Copié ✅");
      } catch (_) {
        toast("Impossible de copier 😅");
      }
    });

    if (pct === 100) confetti();
  }

  // ---------- Toast ----------
  let toastTimer = null;
  function toast(msg) {
    clearTimeout(toastTimer);
    let el = $("#toast");
    if (!el) {
      el = document.createElement("div");
      el.id = "toast";
      el.style.position = "fixed";
      el.style.left = "50%";
      el.style.bottom = "70px";
      el.style.transform = "translateX(-50%)";
      el.style.padding = "10px 14px";
      el.style.borderRadius = "14px";
      el.style.background = "rgba(18,26,50,.92)";
      el.style.border = "1px solid rgba(255,255,255,.10)";
      el.style.boxShadow = "0 12px 40px rgba(0,0,0,.45)";
      el.style.color = "rgba(234,240,255,.95)";
      el.style.fontWeight = "700";
      el.style.zIndex = "99";
      el.style.opacity = "0";
      el.style.transition = "opacity .16s ease, transform .16s ease";
      document.body.appendChild(el);
    }
    el.textContent = msg;
    el.style.opacity = "1";
    el.style.transform = "translateX(-50%) translateY(-2px)";
    toastTimer = setTimeout(() => {
      el.style.opacity = "0";
      el.style.transform = "translateX(-50%) translateY(0)";
    }, 1200);
  }

  // ---------- Confetti (tiny canvas) ----------
  function confetti() {
    const canvas = document.createElement("canvas");
    canvas.width = window.innerWidth;
    canvas.height = window.innerHeight;
    canvas.style.position = "fixed";
    canvas.style.inset = "0";
    canvas.style.pointerEvents = "none";
    canvas.style.zIndex = "80";
    document.body.appendChild(canvas);

    const ctx = canvas.getContext("2d");
    const pieces = Array.from({length: 160}, () => ({
      x: Math.random() * canvas.width,
      y: -20 - Math.random() * canvas.height * 0.2,
      r: 3 + Math.random() * 4,
      vy: 2 + Math.random() * 4,
      vx: -1 + Math.random() * 2,
      rot: Math.random() * Math.PI,
      vr: -0.2 + Math.random() * 0.4,
      a: 0.85,
    }));

    const tEnd = performance.now() + 2200;

    function step(t) {
      ctx.clearRect(0,0,canvas.width,canvas.height);
      for (const p of pieces) {
        p.x += p.vx;
        p.y += p.vy;
        p.rot += p.vr;
        p.vy *= 0.995;
        p.a *= 0.997;

        ctx.save();
        ctx.translate(p.x, p.y);
        ctx.rotate(p.rot);
        ctx.globalAlpha = Math.max(0, p.a);
        ctx.fillStyle = "white";
        ctx.fillRect(-p.r, -p.r, p.r*2, p.r*2);
        ctx.restore();
      }
      if (t < tEnd) requestAnimationFrame(step);
      else canvas.remove();
    }
    requestAnimationFrame(step);
  }

  // ---------- Settings Modal ----------
  function openSettings() {
    audio.click();
    $("#settingsOverlay")?.classList.remove("hidden");
    // Sync current
    $("#numQuestions").value = String(state.settings.numQuestions);
    $("#acceptFR").checked = !!state.settings.acceptFR;
    $("#showHints").checked = !!state.settings.showHints;
    $("#soundFX").checked = !!state.settings.soundFX;
    $("#hardMode").checked = !!state.settings.hardMode;
  }
  function closeSettings() {
    $("#settingsOverlay")?.classList.add("hidden");
  }
  function saveSettingsFromUI() {
    state.settings.numQuestions = Number($("#numQuestions").value) || 12;
    state.settings.acceptFR = $("#acceptFR").checked;
    state.settings.showHints = $("#showHints").checked;
    state.settings.soundFX = $("#soundFX").checked;
    state.settings.hardMode = $("#hardMode").checked;
    audio.enabled = !!state.settings.soundFX;
    saveSettings();
    toast("Paramètres enregistrés ✅");
    closeSettings();
  }

  // ---------- Init ----------
  async function init() {
    loadSettings();
    audio.enabled = !!state.settings.soundFX;

    $("#btnSettings")?.addEventListener("click", openSettings);
    $("#btnCloseSettings")?.addEventListener("click", closeSettings);
    $("#btnSaveSettings")?.addEventListener("click", saveSettingsFromUI);
    $("#settingsOverlay")?.addEventListener("click", (e) => {
      if (e.target?.id === "settingsOverlay") closeSettings();
    });

    state.screen = "loading";
    render();

    try {
      const res = await fetch("./data/glossary.json", { cache: "no-store" });
      if (!res.ok) throw new Error("HTTP " + res.status);
      const data = await res.json();

      // basic validation + cleaning
      state.glossary = (data || [])
        .map(x => ({
          term_en: (x.term_en ?? "").toString().trim(),
          term_fr: (x.term_fr ?? "").toString().trim(),
          context:  (x.context  ?? "").toString().trim(),
        }))
        .filter(x => x.term_en && x.context);

      if (!state.glossary.length) throw new Error("Empty glossary");

      state.screen = "home";
      render();
    } catch (err) {
      console.error(err);
      state.screen = "error";
      render();
    }
  }

  init();
})();
