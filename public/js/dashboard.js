/* Revision dashboard: strengths and weak spots per subject/topic, a "practise this next" list and an exam
   countdown. Read-only over the existing progress data (attempts, mistakes); only the exam date is stored (d.dash.exam). */
IB.page = function () {
  const app = IB.qs("#app");
  const DAY = 86400000;
  const WEAK = 55, STRONG = 80;
  let focus = IB.param("subject") || "";

  function analyse(d) {
    const now = Date.now();
    const out = [];
    IB.subjectList().forEach((s) => {
      s.topics.forEach((t) => {
        const rows = d.attempts.filter((a) => a.t === t.id);
        const m = IB.mastery(t.id, d);
        const unfixed = Object.values(d.mistakes || {}).filter((x) => x.t === t.id && !x.fixed).length;
        const last = rows.length ? rows[rows.length - 1].at : 0;
        const stale = last ? Math.floor((now - last) / DAY) : 0;
        const level = m === null ? "new" : m < WEAK ? "weak" : m < STRONG ? "mid" : "strong";
        let score = 0, why = "";
        if (m === null) { score = 50; why = "You haven't tried this topic yet."; }
        else {
          score = 100 - m + Math.min(unfixed, 5) * 3 + (m < 90 ? Math.min(stale, 30) * 0.5 : 0) + (rows.length < 3 ? 5 : 0);
          why = m < WEAK ? `Mastery ${m}% - your weakest area.` : m < STRONG ? `Mastery ${m}% - close to strong.` : `Mastery ${m}% - keep it fresh.`;
          if (unfixed) why += ` ${unfixed} unfixed mistake${unfixed === 1 ? "" : "s"}.`;
          if (stale >= 14 && m < 90) why += ` Not practised for ${stale} days.`;
        }
        out.push({ s, t, m, n: rows.length, unfixed, level, score, why });
      });
    });
    return out;
  }

  const LABEL = { weak: "Weak", mid: "Developing", strong: "Strong", new: "Not started" };
  const bq = (r) => `questionbank.html?subject=${r.s.id}&topic=${r.t.id}${r.m === null ? "&status=new" : r.m < STRONG ? "&status=weak" : ""}`;

  function render() {
    const d = IB.store.get();
    const all = analyse(d);
    const exam = d.dash && d.dash.exam ? d.dash.exam : "";
    const subs = IB.subjectList();
    if (focus && !subs.some((s) => s.id === focus)) focus = "";
    const rows = focus ? all.filter((r) => r.s.id === focus) : all;
    const cnt = (l) => rows.filter((r) => r.level === l).length;

    let countdown = `<div class="small muted">Add your exam date to see how many days you have left.</div>`;
    if (exam) {
      const days = Math.ceil((new Date(exam + "T00:00:00").getTime() - Date.now()) / DAY);
      const todo = rows.filter((r) => r.level !== "strong").length;
      countdown = days > 0
        ? `<div style="display:flex;align-items:baseline;gap:10px;flex-wrap:wrap"><span class="stat-big">${days}</span><span>days to go (${Math.ceil(days / 7)} weeks)</span></div><div class="small muted">${todo} topic${todo === 1 ? "" : "s"} not yet strong${todo && days >= 7 ? ` - about ${Math.max(1, Math.ceil(todo / Math.ceil(days / 7)))} per week keeps you on track` : ""}.</div>`
        : `<div class="stat-big">${days === 0 ? "Today" : "Done"}</div><div class="small muted">${days === 0 ? "Good luck!" : "Your exam date has passed - set a new one if needed."}</div>`;
    }

    const next = rows.slice().sort((a, b) => b.score - a.score).slice(0, 5);
    const chips = `<a class="pill ${focus ? "" : "active"}" href="dashboard.html" style="${focus ? "" : "font-weight:800"}">All subjects</a> ` + subs.map((s) => `<a class="pill ${s.id}" href="dashboard.html?subject=${s.id}" style="${focus === s.id ? `font-weight:800;outline:2px solid ${s.color}` : ""}">${s.short}</a>`).join(" ");

    app.innerHTML = `<h1 style="margin-bottom:.2em">Dashboard</h1>
      <p class="muted" style="margin-top:0">Your strengths, your weak spots and what to practise next, worked out from the questions you've answered.</p>
      <div class="btn-row" style="margin-bottom:12px;flex-wrap:wrap">${chips}</div>
      <section class="grid grid-2">
        <div class="card"><h3 style="margin-top:0">Exam countdown</h3>${countdown}
          <label class="field" style="margin-top:10px">Exam date<input type="date" id="examDate" value="${exam}"></label></div>
        <div class="card"><h3 style="margin-top:0">Topic strength</h3>
          <div style="display:flex;height:16px;border-radius:999px;overflow:hidden;background:var(--surface-2)">
            ${["strong", "mid", "weak"].map((l) => `<span title="${LABEL[l]}: ${cnt(l)}" style="width:${IB.pct(cnt(l), rows.length)}%;background:${l === "strong" ? "var(--good, #2f9e44)" : l === "mid" ? "var(--warn, #f08c00)" : "var(--bad, #e03131)"}"></span>`).join("")}</div>
          <div class="small" style="margin-top:8px;display:flex;gap:14px;flex-wrap:wrap"><span>🟢 Strong ${cnt("strong")}</span><span>🟠 Developing ${cnt("mid")}</span><span>🔴 Weak ${cnt("weak")}</span><span class="muted">⚪ Not started ${cnt("new")}</span></div>
        </div>
      </section>
      <h2>Practise this next</h2>
      <div class="card">${d.attempts.length ? "" : `<p class="small muted" style="margin-top:0">You haven't answered anything yet, so these are starting points. Each answer sharpens the list.</p>`}
        ${next.map((r, i) => `<div class="dash-next" style="--c:${r.s.color};padding:10px 0;${i ? "border-top:1px solid var(--line, rgba(128,128,128,.25))" : ""}">
          <div><span class="pill ${r.s.id}">${r.s.short}</span> <strong>${IB.esc(r.t.code)} ${IB.esc(r.t.title)}</strong></div>
          <div class="small muted" style="margin:2px 0 8px">${IB.esc(r.why)}</div>
          <div class="btn-row"><a class="btn small primary" href="${bq(r)}">Practise questions</a><a class="btn small" href="notes.html?subject=${r.s.id}&topic=${r.t.id}">Notes</a></div></div>`).join("") || `<p class="muted" style="margin:0">No topics found.</p>`}
      </div>
      <h2>Weak spots and strengths</h2>
      <div class="grid grid-2">
        <div class="card"><h3 style="margin-top:0">🔴 Needs work</h3>${list(rows.filter((r) => r.level === "weak").sort((a, b) => a.m - b.m).slice(0, 8), "Nothing below " + WEAK + "% - nice.")}</div>
        <div class="card"><h3 style="margin-top:0">🟢 Your strengths</h3>${list(rows.filter((r) => r.level === "strong").sort((a, b) => b.m - a.m).slice(0, 8), "Answer more questions to build strengths.")}</div>
      </div>
      ${subs.filter((s) => !focus || s.id === focus).map((s) => {
        const sr = all.filter((r) => r.s.id === s.id);
        const tried = sr.filter((r) => r.m !== null);
        const avg = tried.length ? Math.round(tried.reduce((n, r) => n + r.m, 0) / tried.length) : null;
        return `<div class="card" style="margin-top:16px;--c:${s.color}"><div style="display:flex;justify-content:space-between;align-items:center;gap:10px"><h3 style="margin:0">${s.name}</h3><span class="small muted">${avg === null ? "No attempts yet" : `${tried.length}/${sr.length} topics tried · avg ${avg}%`}</span></div>
          <div style="margin-top:10px">${sr.map((r) => `<div class="mastery-row"><a href="${bq(r)}">${IB.esc(r.t.code)} ${IB.esc(r.t.title)}</a><div class="bar"><span style="width:${r.m ?? 0}%;background:${r.level === "strong" ? "var(--good, #2f9e44)" : r.level === "mid" ? "var(--warn, #f08c00)" : "var(--bad, #e03131)"}"></span></div><span class="small ${r.m === null ? "muted" : ""}">${r.m === null ? "-" : r.m + "%"}</span></div>`).join("")}</div></div>`;
      }).join("")}
      <p class="small muted" style="margin-top:12px">Mastery is a recency-weighted average of your last 20 attempts per topic. Weak is under ${WEAK}%, strong is ${STRONG}% or more. Full history is on the <a href="progress.html">Progress</a> page.</p>`;

    IB.qs("#examDate").onchange = (e) => { IB.store.update((x) => { x.dash = x.dash || {}; x.dash.exam = e.target.value; }); render(); };
  }

  function list(rs, empty) {
    return rs.length ? rs.map((r) => `<div class="mastery-row" style="--c:${r.s.color};grid-template-columns:1fr 48px"><a href="${bq(r)}"><span class="pill ${r.s.id}">${r.s.short}</span> ${IB.esc(r.t.title)}</a><span class="small">${r.m}%</span></div>`).join("") : `<p class="muted small" style="margin:0">${empty}</p>`;
  }
  render();
};
