/* Flashcards with spaced repetition.
   Cards are built automatically from every topic's key terms (t.terms: [term, definition]) for the levels the
   student has switched on. Scheduling is SM-2 style (Again / Hard / Good / Easy). Progress lives in the progress
   store as d.cards = { cardId: { e: ease, i: interval days, r: reps, l: lapses, f: first-seen day, due: day, up: ms } }
   so it syncs with the rest of the student's data (see merge in cloud.js). */
(function () {
  "use strict";
  const IB = window.IB;

  // ---------- days (local time, so "due today" flips at the student's midnight) ----------
  const dayNo = (t = Date.now()) => { const d = new Date(t); return Math.floor(Date.UTC(d.getFullYear(), d.getMonth(), d.getDate()) / 864e5); };
  const dayLabel = (n) => (n <= 0 ? "now" : n === 1 ? "1 day" : n < 30 ? n + " days" : n < 365 ? Math.round(n / 30) + " mo" : "1 yr+");

  // ---------- building cards from the notes ----------
  const hash = (s) => { let h = 5381; for (let i = 0; i < s.length; i++) h = ((h * 33) ^ s.charCodeAt(i)) >>> 0; return h.toString(36); };
  const plain = (h) => String(h).replace(/<[^>]+>/g, "").replace(/\s+/g, " ").trim();

  IB.cards = {
    dayNo,
    // All cards for the subjects/levels currently switched on.
    all() {
      const out = [], seen = new Set();
      IB.subjectList().forEach((s) => s.topics.forEach((t) => (t.terms || []).forEach(([term, def]) => {
        if (!term || !def) return;
        const id = t.id + ":" + hash(plain(term).toLowerCase());
        if (seen.has(id)) return;
        seen.add(id);
        out.push({ id, s: s.id, t: t.id, topic: t.title, code: t.code, front: term, back: def });
      })));
      return out;
    },
    state: () => IB.store.get().cards || {},
    // SM-2 style update. grade: 0 Again, 1 Hard, 2 Good, 3 Easy. Returns the new state without saving.
    next(st, grade, today = dayNo()) {
      const p = st || { e: 2.5, i: 0, r: 0, l: 0, f: today };
      let { e, i, r, l } = p;
      if (grade === 0) { r = 0; i = 0; l++; e = Math.max(1.3, e - 0.2); }
      else if (grade === 1) { i = r === 0 ? 1 : Math.max(i + 1, Math.round(i * 1.2)); r++; e = Math.max(1.3, e - 0.15); }
      else if (grade === 2) { i = r === 0 ? 1 : r === 1 ? 3 : Math.max(i + 1, Math.round(i * e)); r++; }
      else { i = r === 0 ? 3 : Math.max(i + 2, Math.round(i * e * 1.3)); r++; e = e + 0.15; }
      return { e: Math.round(e * 100) / 100, i, r, l, f: p.f || today, due: today + i, up: Date.now() };
    },
    // What each button would schedule, e.g. { 0: "now", 1: "1 day", 2: "3 days", 3: "7 days" }.
    preview(st) { const o = {}; [0, 1, 2, 3].forEach((g) => (o[g] = dayLabel(IB.cards.next(st, g).i))); return o; },
    rate(id, grade) {
      let res;
      IB.store.update((d) => { d.cards = d.cards || {}; res = d.cards[id] = IB.cards.next(d.cards[id], grade); });
      return res;
    },
    // Counts for a list of cards: due today, new (never seen), learned (interval of 21+ days).
    stats(list, today = dayNo()) {
      const st = IB.cards.state();
      let due = 0, fresh = 0, learned = 0, seen = 0;
      list.forEach((c) => {
        const x = st[c.id];
        if (!x) fresh++;
        else { seen++; if (x.due <= today) due++; if (x.i >= 21) learned++; }
      });
      return { total: list.length, due, fresh, learned, seen };
    },
    newToday(today = dayNo()) { return Object.values(IB.cards.state()).filter((x) => x.f === today).length; },
  };

  const LIMIT_KEY = "ibrev:cards:newPerDay";
  const getLimit = () => { const n = Number(localStorage.getItem(LIMIT_KEY)); return [5, 10, 20, 50].includes(n) ? n : 10; };

  function css() {
    if (document.getElementById("cardsCss")) return;
    const l = document.createElement("link");
    l.id = "cardsCss"; l.rel = "stylesheet"; l.href = "css/cards.css?v=" + Date.now().toString(36).slice(0, 4);
    document.head.appendChild(l);
  }

  IB.page = function () {
    css();
    const app = IB.qs("#app");
    let sid = IB.param("subject") || "all";
    let tid = IB.param("topic") || "all";
    let sess = null; // { queue, done, total, flipped }

    app.innerHTML = `<h1 style="margin-bottom:.2em">Flashcards</h1>
      <p class="muted" style="margin-top:0">Every key term from your notes, shown again just before you would forget it. Say the definition out loud, flip, then rate how it went. Cards you know come back less often.</p>
      <div id="fcHome"></div><div id="fcRun" hidden></div>`;

    const cardsFor = () => IB.cards.all().filter((c) => (sid === "all" || c.s === sid) && (tid === "all" || c.t === tid));

    function home() {
      sess = null;
      IB.qs("#fcRun").hidden = true;
      const box = IB.qs("#fcHome");
      box.hidden = false;
      const today = dayNo();
      const everything = IB.cards.all();
      const list = cardsFor();
      const st = IB.cards.stats(list, today);
      const limit = getLimit();
      const newLeft = Math.max(0, limit - IB.cards.newToday(today));
      const newNow = Math.min(st.fresh, newLeft);
      const subs = IB.subjectList().filter((x) => everything.some((c) => c.s === x.id));
      const topics = sid === "all" ? [] : IB.subjects[sid].topics.filter((t) => (t.terms || []).length);
      const toStudy = st.due + newNow;
      box.innerHTML = `
        <div class="subject-tabs" id="fcSubs">${[`<button data-s="all" class="${sid === "all" ? "active" : ""}" style="--c:#0F1B2D">All subjects</button>`]
          .concat(subs.map((x) => {
            const n = IB.cards.stats(everything.filter((c) => c.s === x.id), today).due;
            return `<button data-s="${x.id}" class="${sid === x.id ? "active" : ""}" style="--c:${x.color}">${IB.esc(x.name)}${n ? ` <span class="count">${n}</span>` : ""}</button>`;
          })).join("")}</div>
        <div class="mk-bar card fc-bar">
          ${topics.length ? `<label class="small">Topic <select id="fcTopic"><option value="all">All topics</option>${topics.map((t) => `<option value="${t.id}"${t.id === tid ? " selected" : ""}>${IB.esc((t.code ? t.code + " " : "") + t.title)}</option>`).join("")}</select></label>` : ""}
          <label class="small">New cards per day <select id="fcLimit">${[5, 10, 20, 50].map((n) => `<option${n === limit ? " selected" : ""}>${n}</option>`).join("")}</select></label>
        </div>
        <div class="mk-stats">
          <div class="stat-tile card"><span class="stat-big">${st.due}</span><span class="muted">due today</span></div>
          <div class="stat-tile card"><span class="stat-big">${newNow}</span><span class="muted">new today${st.fresh > newNow ? ` · ${st.fresh - newNow} more waiting` : ""}</span></div>
          <div class="stat-tile card"><span class="stat-big">${st.learned}</span><span class="muted">well known · ${st.total} cards</span></div>
        </div>
        <div class="card fc-start">
          ${st.total ? (toStudy
            ? `<button class="btn primary fc-go" id="fcGo">Start · ${toStudy} card${toStudy === 1 ? "" : "s"}</button><p class="small muted">About ${Math.max(1, Math.round(toStudy * 0.4))} min. Due cards first, then new ones.</p>`
            : `<p><strong>All done for today 🎉</strong></p><p class="small muted">${st.seen ? "Nothing is due. Come back tomorrow, or raise the new cards per day." : "Raise the new cards per day to start more."}</p>${st.fresh ? `<button class="btn" id="fcMore">Study 10 extra new cards</button>` : ""}`)
            : `<p class="muted">No key terms for this choice.</p>`}
        </div>`;
      IB.qsa("#fcSubs button").forEach((b) => (b.onclick = () => { sid = b.dataset.s; tid = "all"; home(); }));
      const tsel = IB.qs("#fcTopic");
      if (tsel) tsel.onchange = () => { tid = tsel.value; home(); };
      IB.qs("#fcLimit").onchange = (e) => { localStorage.setItem(LIMIT_KEY, e.target.value); home(); };
      const go = IB.qs("#fcGo");
      if (go) go.onclick = () => start(false);
      const more = IB.qs("#fcMore");
      if (more) more.onclick = () => start(true);
    }

    function start(extra) {
      const today = dayNo();
      const st = IB.cards.state();
      const list = cardsFor();
      const due = list.filter((c) => st[c.id] && st[c.id].due <= today).sort((a, b) => st[a.id].due - st[b.id].due);
      const fresh = list.filter((c) => !st[c.id]);
      const take = extra ? 10 : Math.max(0, getLimit() - IB.cards.newToday(today));
      const queue = due.concat(fresh.slice(0, take));
      if (!queue.length) return home();
      sess = { queue, total: queue.length, done: 0, flipped: false, again: 0 };
      IB.qs("#fcHome").hidden = true;
      IB.qs("#fcRun").hidden = false;
      show();
    }

    function show() {
      const box = IB.qs("#fcRun");
      if (!sess.queue.length) return finish();
      const c = sess.queue[0];
      const x = IB.cards.state()[c.id];
      const prev = IB.cards.preview(x);
      const s = IB.subjects[c.s];
      box.innerHTML = `
        <div class="fc-top"><button class="btn small" id="fcQuit">← Stop</button>
          <div class="fc-prog" role="progressbar" aria-valuemin="0" aria-valuemax="${sess.total}" aria-valuenow="${sess.done}"><span style="width:${Math.round((sess.done / sess.total) * 100)}%"></span></div>
          <span class="small muted">${sess.done}/${sess.total}</span></div>
        <div class="fc-card card ${sess.flipped ? "flipped" : ""}" id="fcCard" style="--c:${s ? s.color : "var(--primary)"}" tabindex="0">
          <div class="fc-meta small muted"><span class="pill ${c.s}">${s ? IB.esc(s.short) : ""}</span> ${IB.esc((c.code ? c.code + " " : "") + c.topic)}${x ? "" : ` · <b>New</b>`}</div>
          <div class="fc-front">${c.front}</div>
          ${sess.flipped ? `<div class="fc-back">${c.back}</div>` : `<div class="fc-hint small muted">Tap to show the definition</div>`}
        </div>
        ${sess.flipped
          ? `<div class="fc-rate">
              <button class="fc-b again" data-g="0"><b>Again</b><span>${prev[0]}</span></button>
              <button class="fc-b hard" data-g="1"><b>Hard</b><span>${prev[1]}</span></button>
              <button class="fc-b good" data-g="2"><b>Good</b><span>${prev[2]}</span></button>
              <button class="fc-b easy" data-g="3"><b>Easy</b><span>${prev[3]}</span></button>
            </div>`
          : `<div class="fc-rate one"><button class="btn primary fc-flip" id="fcFlip">Show answer</button></div>`}
        <p class="small muted fc-keys">Keyboard: Space to flip, then 1 Again · 2 Hard · 3 Good · 4 Easy</p>`;
      IB.qs("#fcQuit").onclick = home;
      IB.qs("#fcCard").onclick = () => { if (!sess.flipped) flip(); };
      const fb = IB.qs("#fcFlip");
      if (fb) fb.onclick = flip;
      IB.qsa(".fc-b", box).forEach((b) => (b.onclick = () => grade(Number(b.dataset.g))));
      IB.math(box);
    }
    const flip = () => { sess.flipped = true; show(); };
    function grade(g) {
      const c = sess.queue.shift();
      IB.cards.rate(c.id, g);
      if (g === 0) { sess.again++; sess.queue.splice(Math.min(3, sess.queue.length), 0, c); } else sess.done++;
      sess.flipped = false;
      show();
    }
    function finish() {
      const box = IB.qs("#fcRun");
      const total = sess.total, again = sess.again;
      box.innerHTML = `<div class="card fc-start"><h2 style="margin-top:0">Session complete 🎉</h2>
        <p>${total} card${total === 1 ? "" : "s"} reviewed${again ? `, ${again} needed another go` : ""}. They will come back when you are about to forget them.</p>
        <button class="btn primary" id="fcBack">Back to flashcards</button></div>`;
      IB.qs("#fcBack").onclick = home;
      sess = null;
    }

    // Keyboard shortcuts (desktop). Removed again when the page is replaced.
    if (IB._fcKey) document.removeEventListener("keydown", IB._fcKey);
    IB._fcKey = (e) => {
      if (!sess || !IB.qs("#fcRun") || e.target.matches("input,select,textarea") || e.ctrlKey || e.metaKey) return;
      if (!sess.flipped && (e.key === " " || e.key === "Enter")) { e.preventDefault(); flip(); }
      else if (sess.flipped && "1234".includes(e.key) && e.key) grade(Number(e.key) - 1);
    };
    document.addEventListener("keydown", IB._fcKey);
    home();
  };
})();
