// WorkRadar app logic. Plain JavaScript, no build step: open index.html in a browser.
// "AI" layer = transparent priority scoring + summaries generated from rules over the mock data.
(function () {
  "use strict";

  // ---------- Helpers ----------
  const $ = (s, el = document) => el.querySelector(s);
  const esc = (s) => String(s == null ? "" : s).replace(/[&<>"']/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[c]));
  const SRC = { slack: "Slack", jira: "Jira", github: "GitHub", email: "Email", workradar: "WorkRadar" };
  const KEY = "wr_state_v1";
  const H = 36e5;

  let D = null;          // mock data
  let S = loadState();   // user changes (done / assign / snooze), kept in the browser
  const COLF0 = { owner: "all", st: "all", age: "all", q: "" };
  let feedFilter = { src: "all", status: "open", pri: "all", ...COLF0 };
  let feedView = localStorage.getItem("wr_view2") === "board" ? "board" : "list";

  let toastTimer = null;

  function loadState() {
    try {
      // Saved changes can be damaged or from an older version: keep only the parts that are usable
      const v = JSON.parse(localStorage.getItem(KEY)) || {};
      return { ov: v.ov && typeof v.ov === "object" && !Array.isArray(v.ov) ? v.ov : {}, log: Array.isArray(v.log) ? v.log : [] };
    }
    catch (e) { return { ov: {}, log: [] }; }
  }
  function save() { localStorage.setItem(KEY, JSON.stringify(S)); }

  function fmtDur(h) {
    if (h < 1) return Math.max(1, Math.round(h * 60)) + "m";
    if (h < 48) return Math.round(h) + "h";
    return Math.round(h / 24) + "d";
  }
  const ago = (h) => fmtDur(h) + " ago";

  function person(id) {
    if (!id) return null;
    if (id === "me") return Object.assign({}, D.manager, { name: D.manager.name + " (you)", role: D.manager.role });
    return D.team.find((p) => p.id === id) || null;
  }
  function avatar(p, lg) {
    if (!p) return `<span class="av none${lg ? " lg" : ""}" title="Unassigned">?</span>`;
    return `<span class="av${lg ? " lg" : ""}" title="${esc(p.name)}">${esc(p.initials)}</span>`;
  }
  const srcPill = (s) => `<span class="src">${SRC[s]}</span>`;
  const clock = (d) => d.toLocaleTimeString([], { hour: "numeric", minute: "2-digit" });

  // ---------- AI layer 1: priority score (urgency × impact, explained) ----------
  function scoreOf(it) {
    const r = [];
    const add = (label, pts) => { if (pts > 0) r.push({ label, pts }); };
    add(it.severity + " severity", { P1: 30, P2: 18, P3: 8 }[it.severity] || 0);
    if (it.dueH != null) {
      add(it.dueH <= 8 ? "Due in " + fmtDur(it.dueH) : it.dueH <= 24 ? "Due today" : "Due in " + fmtDur(it.dueH),
        it.dueH <= 8 ? 25 : it.dueH <= 24 ? 15 : it.dueH <= 48 ? 8 : 3);
    }
    if (it.customer) add("Customer-facing", 12);
    if (it.release) add("Affects release 4.2", 10);
    add("Reach " + it.reach + " of 5", it.reach * 3);
    if (it.mentionsMe) add("You were mentioned", 10);
    if (it.blocked) add("Someone blocked " + fmtDur(it.blocked.sinceH), 10 + Math.min(10, Math.round(it.blocked.sinceH / 6)));
    if (it.ageH > 48 && !it.blocked) add("Waiting " + fmtDur(it.ageH), 5);
    r.sort((a, b) => b.pts - a.pts);
    return { score: Math.min(99, r.reduce((a, x) => a + x.pts, 0)), reasons: r };
  }
  const level = (s) => (s >= 70 ? "critical" : s >= 45 ? "high" : s >= 25 ? "medium" : "low");
  const LEVEL_NAME = { critical: "Critical", high: "High", medium: "Medium", low: "Low" };

  function allItems() {
    const now = Date.now();
    return D.items.map((b) => {
      const it = Object.assign({}, b, S.ov[b.id] || {});
      it.snoozed = it.status === "open" && it.snoozeUntil && it.snoozeUntil > now;
      const sc = scoreOf(it);
      it.score = sc.score; it.reasons = sc.reasons;
      if (it.status === "done") it.doneH = it.doneAt ? (now - it.doneAt) / H : it.doneAgoH;
      return it;
    }).sort((a, b) => b.score - a.score);
  }
  const isActive = (i) => i.status === "open" && !i.snoozed;
  const getItem = (id) => allItems().find((i) => i.id === id);

  // ---------- AI layer 2: generated summaries ----------
  function morningBrief(items) {
    const open = items.filter(isActive);
    const need = open.filter((i) => i.score >= 70);
    const blocked = open.filter((i) => i.blocked);
    const blockedPeople = new Set(blocked.map((i) => i.owner));
    const rel = open.filter((i) => i.release);
    const relP1 = rel.filter((i) => i.severity === "P1");
    const decision = rel.find((i) => i.type === "Decision" && i.dueH != null);
    const doneToday = items.filter((i) => i.status === "done" && i.doneH <= 24);

    let head, deck;
    if (!need.length && !blocked.length) { head = "Nothing needs you right now."; deck = "Every urgent item is handled. Enjoy the quiet."; }
    else {
      head = need.length ? `${need.length} thing${need.length === 1 ? "" : "s"} need${need.length === 1 ? "s" : ""} you today.` : "Nothing urgent needs you today.";
      deck = blockedPeople.size
        ? `${blockedPeople.size} ${blockedPeople.size === 1 ? "person is" : "people are"} blocked${relP1.length ? ", and release 4.2 is at risk." : "."}`
        : relP1.length ? "Nobody is blocked, but release 4.2 is at risk." : "Nobody is blocked.";
    }
    const headline = head + " " + deck;
    const bullets = [];
    need.slice(0, 3).forEach((i) => bullets.push({
      cls: level(i.score) === "critical" ? "crit" : "warn",
      html: `<a href="#/item/${i.id}">${esc(i.title)}</a>: ${esc(i.reasons.slice(0, 2).map((r) => r.label.replace(/^(Due|Customer|Affects|Reach|You|Someone|Waiting)/, (w) => w.toLowerCase())).join(", "))}.`,
      text: `${i.title} (${i.reasons.slice(0, 2).map((r) => r.label.replace(/^(Due|Customer|Affects|Reach|You|Someone|Waiting)/, (w) => w.toLowerCase())).join(", ")})`
    }));
    const longest = blocked.slice().sort((a, b) => b.blocked.sinceH - a.blocked.sinceH)[0];
    if (longest) {
      const p = person(longest.owner);
      bullets.push({
        cls: "crit",
        html: `<b>${esc(p ? p.name : "Someone")}</b> has been blocked for ${fmtDur(longest.blocked.sinceH)}, waiting on ${esc(longest.blocked.by)}.`,
        text: `${p ? p.name : "Someone"} blocked ${fmtDur(longest.blocked.sinceH)} on ${longest.blocked.by}`
      });
    }
    if (rel.length) {
      bullets.push({
        cls: relP1.length ? "crit" : "warn",
        html: `Release 4.2 has ${rel.length} open item${rel.length === 1 ? "" : "s"}${relP1.length ? `, including ${relP1.map((i) => `<a href="#/item/${i.id}">${i.id}</a>`).join(", ")} (P1)` : ""}` +
          (decision ? `. The <a href="#/item/${decision.id}">ship decision</a> is due in ${fmtDur(decision.dueH)}.` : "."),
        text: `Release 4.2: ${rel.length} open items${relP1.length ? ", " + relP1.length + " P1" : ""}`
      });
    }
    if (doneToday.length) {
      bullets.push({
        cls: "ok",
        html: `${doneToday.length} thing${doneToday.length === 1 ? "" : "s"} closed today, including “${esc(doneToday[0].title)}”.`,
        text: `${doneToday.length} items closed today`
      });
    }
    // Progress: how many of this morning's "needs you" items have been handled
    const baseNeed = D.items.filter((b) => b.status === "open" && scoreOf(b).score >= 70).map((b) => b.id);
    const handled = baseNeed.filter((id) => {
      const it = items.find((x) => x.id === id);
      const o = S.ov[id] || {};
      return it.status === "done" || it.snoozed || (o.owner && o.owner !== D.items.find((b) => b.id === id).owner);
    }).length;
    return { head, deck, headline, bullets, handled, total: baseNeed.length, need, blocked, doneToday, open };
  }

  function itemSummary(it) {
    const last = it.thread[it.thread.length - 1];
    const owner = person(it.owner);
    let next;
    if (it.status === "done") next = { text: "Already done. Reopen it if the problem comes back.", act: null };
    else if (it.blocked && /reviewer/.test(it.blocked.by)) next = { text: `Find a reviewer: ask the backend team to pick this up. ${owner ? owner.name.split(" ")[0] : "The author"} has been waiting ${fmtDur(it.blocked.sinceH)}.`, act: "nudge", label: "Ask the team" };
    else if (it.blocked) next = { text: `Unblock it: nudge ${it.blocked.by.split(":")[0].trim()}. ${person(it.owner) ? person(it.owner).name.split(" ")[0] : "The owner"} has been waiting ${fmtDur(it.blocked.sinceH)}.`, act: "nudge", label: "Send nudge" };
    else if (!it.owner) next = { text: "Assign an owner. Nobody is on this yet.", act: "assign", label: "Assign owner" };
    else if (it.type === "Decision" || (it.mentionsMe && it.owner !== "me")) next = { text: `Reply to ${last.who.split(" (")[0]}. They asked for you directly.`, act: "reply", label: "Draft reply" };
    else if (it.owner === "me") next = { text: "This one is yours. Block 30 minutes for it or snooze it to a better time.", act: "snooze", label: "Snooze" };
    else next = { text: `${owner.name.split(" ")[0]} is on it. Keep an eye on it; no action needed from you yet.`, act: null };
    return { next };
  }

  function suggestAssignee(it) {
    const scores = D.team.map((p) => {
      let s = it.tags.includes(p.area) ? 3 : 0;
      if (it.type === "Pull request" && /Backend/.test(p.role) && p.id !== it.owner) s += 2;
      if (it.tags.includes("security") || it.tags.includes("infra")) s += p.area === "infra" ? 3 : 0;
      if (it.tags.includes("merchant") || it.tags.includes("settlements")) s += p.area === "ledger" || p.id === "u7" ? 2 : 0;
      const load = allItems().filter((x) => isActive(x) && x.owner === p.id).length;
      return { p, s: s - load * 0.3 };
    }).sort((a, b) => b.s - a.s);
    return scores[0] && scores[0].s > 0 ? scores[0].p.id : null;
  }

  // ---------- Components ----------
  function ring(s, lg) {
    const lv = level(s);
    const tip = `Priority score ${s} out of 100 (${LEVEL_NAME[lv]})`;
    if (!lg) {
      // Data bar (as in a Power BI table): the number, and a bar filled to the score out of 100 in the priority colour
      return `<div class="score db ${lv}" data-tip="${tip}" aria-label="${tip}" role="img"><span class="score-n" aria-hidden="true">${s}</span><span class="db-track" aria-hidden="true"><i style="width:${s}%"></i></span></div>`;
    }
    // Bullet scale: 0 to 100 split into the four priority bands; a marker shows where this score sits
    const bands = [["low", 0, 25], ["medium", 25, 45], ["high", 45, 70], ["critical", 70, 100]];
    return `<div class="score gauge ${lv}" role="img" aria-label="${tip}. Bands: low under 25, medium 25 to 44, high 45 to 69, critical 70 and above.">
      <div class="g-top" aria-hidden="true"><span class="g-n">${s}</span><span class="g-of">/ 100</span><span class="g-lv">${pri(s)}</span></div>
      <div class="g-scale" aria-hidden="true">
        <div class="g-bands">${bands.map(([b, a, z]) => `<span class="g-band ${b}${b === lv ? " here" : ""}" style="flex-grow:${z - a}"></span>`).join("")}</div>
        <span class="g-mark" style="left:${s}%"></span>
      </div>
      <div class="g-labels" aria-hidden="true">${bands.map(([b, a, z]) => `<span style="flex-grow:${z - a}" class="${b === lv ? "here" : ""}">${LEVEL_NAME[b]}</span>`).join("")}</div>
      <div class="g-ticks" aria-hidden="true"><span>0</span><span style="left:25%">25</span><span style="left:45%">45</span><span style="left:70%">70</span><span style="left:100%">100</span></div>
    </div>`;
  }
  // Priority signal icon: 4 bars like a phone signal; the level shows by shape, colour and word together
  function pri(s) {
    const lv = level(s), on = { critical: 4, high: 3, medium: 2, low: 1 }[lv];
    const bars = [0, 1, 2, 3].map((k) => `<rect class="${k < on ? "on" : ""}" x="${k * 3.6}" y="${12 - (k + 1) * 3}" width="2.6" height="${(k + 1) * 3}" rx="1"/>`).join("");
    return `<span class="pri ${lv}"><svg viewBox="0 0 14 12" aria-hidden="true">${bars}</svg><b>${LEVEL_NAME[lv]}</b></span>`;
  }
  // Calm radar drawing for empty states: rings and a sweep, but no blips, because nothing needs you
  const calmArt = `<svg class="art" viewBox="0 0 120 120" aria-hidden="true"><circle cx="60" cy="60" r="56" fill="#F0F8F8"/><circle cx="60" cy="60" r="44" fill="none" stroke="#CDE8E8" stroke-width="2"/><circle cx="60" cy="60" r="28" fill="none" stroke="#CDE8E8" stroke-width="2"/><circle cx="60" cy="60" r="12" fill="none" stroke="#CDE8E8" stroke-width="2"/><path d="M60 60V16a44 44 0 0 1 38 22Z" fill="#2C969C" fill-opacity=".16"/><path d="M60 60l38-22" stroke="#2C969C" stroke-width="3" stroke-linecap="round"/><circle cx="60" cy="60" r="4" fill="#0F7179"/></svg>`;
  const LEVELS = ["critical", "high", "medium", "low"];
  const LEVEL_RANGE = { critical: "70 and over", high: "45 to 69", medium: "25 to 44", low: "under 25" };

  // Chart: one tall bar split by priority level. Each part links to the feed filtered to that level.
  function mixChart(open, title, activePri) {
    const n = open.length;
    const counts = LEVELS.map((lv) => [lv, open.filter((i) => level(i.score) === lv).length]);
    const parts = counts.filter(([, c]) => c).map(([lv, c]) => {
      const tip = `${LEVEL_NAME[lv]}: ${c} of ${n} open items (score ${LEVEL_RANGE[lv]})`;
      return `<a class="${lv}${activePri === lv ? " on" : ""}" href="#/feed?pri=${lv}" style="flex-grow:${c}" data-tip="${tip}" aria-label="${tip}"></a>`;
    }).join("");
    return `<section class="mix" aria-label="${title}">
      <div class="mix-head"><h3>${title}</h3><span class="meta">${n} open item${n === 1 ? "" : "s"}. Select a colour to see those items.</span></div>
      <div class="mix-bar">${parts}</div>
      <ul class="legend">${counts.map(([lv, c]) => `<li><span class="sw ${lv}" aria-hidden="true"></span><a href="#/feed?pri=${lv}">${LEVEL_NAME[lv]}</a> <b>${c}</b></li>`).join("")}</ul>
    </section>`;
  }

  // Chart: open items per person, with the blocked part in red. Ranked, most loaded first.
  function teamLoad(items) {
    const open = items.filter(isActive);
    const rows = D.team.map((p) => {
      const mine = open.filter((i) => i.owner === p.id);
      return { p, n: mine.length, b: mine.filter((i) => i.blocked).length };
    }).filter((r) => r.n).sort((a, b) => b.n - a.n || b.b - a.b);
    const unowned = open.filter((i) => !i.owner).length;
    const max = Math.max(1, ...rows.map((r) => r.n));
    return `<ul class="legend" aria-hidden="true"><li><span class="sw blocked"></span>Blocked</li><li><span class="sw clear"></span>Not blocked</li></ul>
      <ul class="load">${rows.map((r) => {
        const tip = `${r.p.name}: ${r.n} open item${r.n === 1 ? "" : "s"}${r.b ? `, ${r.b} blocked` : ""}`;
        return `<li><button type="button" data-search="${esc(r.p.name)}" data-tip="${esc(tip)}" aria-label="${esc(tip)}. Search their work">
          <span class="load-top"><b>${esc(r.p.name)}</b><span>${r.n} open${r.b ? `, <span class="critical">${r.b} blocked</span>` : ""}${r.n >= 3 ? `, <span class="heavy">heavy load</span>` : ""}</span></span>
          <span class="hbar" style="width:${(r.n / max) * 100}%">${r.b ? `<i class="blocked" style="flex-grow:${r.b}"></i>` : ""}${r.n - r.b ? `<i style="flex-grow:${r.n - r.b}"></i>` : ""}</span>
        </button></li>`;
      }).join("")}</ul>${unowned ? `<p class="meta" style="margin-top:8px">${unowned} open item${unowned === 1 ? " has" : "s have"} no owner yet.</p>` : ""}`;
  }
  function flags(it) {
    let f = "";
    if (it.status === "done") f += `<span class="flag done">Done</span>`;
    else if (it.snoozed) f += `<span class="flag snoozed">Snoozed until ${esc(fmtTime(it.snoozeUntil))}</span>`;
    if (it.status === "open" && it.blocked) f += `<span class="flag blocked">Blocked</span>`;
    if (it.status === "open" && it.dueH != null && it.dueH <= 24) f += `<span class="flag due">Due in ${fmtDur(it.dueH)}</span>`;
    return f;
  }
  function actionButtons(it, big) {
    const c = big ? "btn" : "btn sm ghost";
    if (it.status === "done") return `<button class="${c}" data-act="reopen" data-id="${it.id}">Reopen</button>`;
    return `<button class="${c}" data-act="done" data-id="${it.id}" title="Mark done">Done</button>` +
      (it.snoozed ? `<button class="${c}" data-act="unsnooze" data-id="${it.id}">Wake up</button>`
        : `<button class="${c}" data-act="snooze" data-id="${it.id}" title="Snooze">Snooze</button>`) +
      `<button class="${c}" data-act="assign" data-id="${it.id}" title="Assign">Assign</button>`;
  }
  function row(it, q) {
    const hl = (t) => highlight(t, q);
    return `<div class="row${it.status === "done" ? " is-done" : ""}">
      ${ring(it.score)}
      <a class="row-main" href="#/item/${it.id}">
        <div class="row-title">${hl(it.title)}</div>
        <div class="row-meta">${pri(it.score)}${srcPill(it.source)}<span>${it.id}</span><span>${esc(it.type)}</span>${flags(it)}${it.tags.slice(0, 2).map((t) => `<span class="tag">#${hl(t)}</span>`).join("")}</div>
      </a>
      <div class="row-side">${avatar(person(it.owner))}<span>${ago(it.ageH)}</span></div>
      <div class="row-actions">${actionButtons(it)}</div>
    </div>`;
  }
  function empty(kind, title, text, btn) {
    return `<div class="empty ${kind || ""}">${kind === "calm" ? calmArt : ""}<div><h2>${title}</h2><p>${text}</p>${btn || ""}</div></div>`;
  }
  function highlight(text, q) {
    const t = esc(text);
    if (!q) return t;
    const words = q.trim().split(/\s+/).filter(Boolean).map((w) => esc(w).replace(/[.*+?^${}()|[\]\\]/g, "\\$&"));
    if (!words.length) return t;
    return t.replace(new RegExp("(" + words.join("|") + ")", "gi"), "<mark>$1</mark>");
  }
  function fmtTime(ts) {
    const d = new Date(ts), now = new Date();
    const time = d.toLocaleTimeString([], { hour: "numeric", minute: "2-digit" });
    if (d.toDateString() === now.toDateString()) return time;
    return d.toLocaleDateString([], { weekday: "short", day: "numeric", month: "short" }) + ", " + time;
  }

  // ---------- Pages ----------
  function renderDashboard() {
    const items = allItems();
    const b = morningBrief(items);
    const dueToday = b.open.filter((i) => i.dueH != null && i.dueH <= 24);
    const blockedPeople = new Set(b.blocked.map((i) => i.owner));
    const now = new Date();
    const today = now.toLocaleDateString([], { weekday: "long", day: "numeric", month: "long", year: "numeric" });
    const top = b.open.slice(0, 5);
    const counts = ["slack", "jira", "github", "email"].map((s) => `${D.items.filter((i) => i.source === s).length} from ${SRC[s]}`).join(", ");
    const fig = (label, n, cls, href) => `<a class="fig ${n ? cls : ""}" href="${href}"><span class="fig-n">${n}</span> <span class="fig-l">${label}</span></a>`;

    return `
    <header class="masthead">
      <div class="mast-line"><span>${today}</span><span>${esc(D.manager.name.split(" ")[0])}'s edition, ${esc(D.manager.role.split("·").pop().trim())} team</span></div>
      <h1 class="mast-title">The WorkRadar Brief</h1>
      <nav class="figures" aria-label="Today in numbers">
        ${fig("need you", b.need.length, "need", "#/feed?pri=critical")}
        ${fig(blockedPeople.size === 1 ? "person blocked" : "people blocked", blockedPeople.size, "crit", "#/feed/blocked")}
        ${fig("due today", dueToday.length, "warn", "#/feed")}
        ${fig("done today", b.doneToday.length, "ok", "#/feed/done")}
      </nav>
    </header>

    <div class="front">
      <article class="lead" aria-label="Morning brief">
        <section class="brief">
        <p class="dateline">Written by WorkRadar at ${clock(now)} from ${D.items.length} items: ${counts}.</p>
        <h2 class="lead-head">${esc(b.head)}</h2>
        <p class="lead-deck">${esc(b.deck)}</p>
        <ul class="lead-body">${b.bullets.map((x) => `<li class="${x.cls}">${x.html}</li>`).join("")}</ul>
        <div class="lead-foot">
          <span class="progress"><span class="bar"><i style="transform:scaleX(${b.total ? b.handled / b.total : 1})"></i></span>${b.handled} of ${b.total} handled</span>
          <span class="lead-actions"><button class="btn sm" data-act="copybrief">Copy as stakeholder update</button>${b.need.length ? `<button class="btn sm primary" data-act="triage">Start morning triage</button>` : `<a class="btn sm primary" href="#/feed">Open the full feed</a>`}</span>
        </div>
        </section>

        ${mixChart(b.open, "Today's open work by priority")}

        <section class="index">
          <div class="section-head"><h3>Top priorities</h3><a class="more" href="#/feed">All ${b.open.length} open items</a></div>
          ${top.length ? `<div class="list">${top.map((i) => row(i)).join("")}</div>`
            : empty("calm", "Nothing needs you right now.", "New work from Slack, Jira, GitHub and Email will appear here as it arrives.", `<a class="btn" href="#/feed/snoozed">See snoozed items</a>`)}
        </section>

        <section class="index happened">
          <div class="section-head"><h3>What happened today</h3><span class="meta">across Slack, Jira, GitHub and Email</span></div>
          ${renderTimeline(items)}
        </section>
      </article>

      <aside class="side">
        <section>
          <div class="section-head"><h3>Who is blocked</h3><span class="meta">${blockedPeople.size} ${blockedPeople.size === 1 ? "person" : "people"}</span></div>
          ${renderBlocked(b.blocked)}
        </section>
        <section>
          <div class="section-head"><h3>Team load</h3><span class="meta">open items each</span></div>
          ${teamLoad(items)}
        </section>
      </aside>
    </div>`;
  }

  function renderBlocked(blocked) {
    if (!blocked.length) return `<p class="muted">Nobody is blocked right now.</p>`;
    const sorted = blocked.slice().sort((a, b) => b.blocked.sinceH - a.blocked.sinceH);
    const max = sorted[0].blocked.sinceH;
    const total = sorted.reduce((s, i) => s + i.blocked.sinceH, 0);
    const people = [...new Set(sorted.map((i) => i.owner))].map(person);
    // Summary: faces of everyone waiting, the count, and how long the team has lost in total
    const summary = `<div class="blk-sum">
      <div class="stack" aria-hidden="true">${people.map((p) => avatar(p)).join("")}</div>
      <div><span class="blk-n">${people.length}</span> <span class="blk-l">${people.length === 1 ? "person" : "people"} waiting</span>
      <small>Longest ${fmtDur(max)}. ${fmtDur(total)} of waiting in total.</small></div></div>`;
    return summary + sorted.map((i) => {
      const p = person(i.owner);
      const tip = `${p ? p.name : "Unassigned"} has waited ${fmtDur(i.blocked.sinceH)}`;
      return `<div class="blocked-item">
        <div class="blocked-top"><b>${esc(p ? p.name : "Unassigned")}</b><span class="since">waiting ${fmtDur(i.blocked.sinceH)}</span></div>
        <span class="hbar track" data-tip="${esc(tip)}" role="img" aria-label="${esc(tip)}"><i class="wait ${i.blocked.sinceH > 24 ? "w3" : i.blocked.sinceH > 12 ? "w2" : "w1"}" style="width:${Math.max(6, (i.blocked.sinceH / max) * 100)}%"></i></span>
        <div class="by">Waiting on ${esc(i.blocked.by)}</div>
        <div class="blocked-foot"><a href="#/item/${i.id}">${i.id}</a><button class="btn sm ghost" data-act="nudge" data-id="${i.id}">Nudge</button></div>
      </div>`;
    }).join("");
  }

  function renderTimeline(items) {
    const ev = [];
    D.events.forEach((e) => ev.push({ h: e.agoH, src: e.source, text: esc(e.text), cls: "" }));
    items.filter((i) => i.status === "done" && !(S.ov[i.id] && S.ov[i.id].doneAt) && i.doneH <= 24)
      .forEach((i) => ev.push({ h: i.doneH, src: i.source, text: `Closed: <a href="#/item/${i.id}">${esc(i.title)}</a>`, cls: "done" }));
    S.log.forEach((l) => ev.push({ h: (Date.now() - l.t) / H, src: "workradar", text: `You ${l.text}`, cls: "you" }));
    ev.sort((a, b) => a.h - b.h);
    return `<ul class="timeline">${ev.slice(0, 8).map((e) => `<li class="${e.cls}"><span class="when">${clock(new Date(Date.now() - e.h * H))}</span><span class="what"><span class="src">${SRC[e.src]}</span> ${e.text}</span></li>`).join("")}</ul>`;
  }

  // ---------- Team: who is blocked and what each person is working on ----------
  const kpiCard = (n, label, sub, cls) => `<div class="kpi ${cls || ""}"><span class="kpi-l">${label}</span><span class="kpi-n">${n}</span><span class="kpi-s">${sub}</span></div>`;
  function teamItem(i) {
    const st = i.blocked ? ["blocked", `Blocked ${fmtDur(i.blocked.sinceH)}`] : i.dueH != null && i.dueH <= 24 ? ["due", `Due in ${fmtDur(i.dueH)}`] : null;
    return `<li><a href="#/item/${i.id}">${esc(i.title)}</a><span class="tm-meta">${pri(i.score)}<span>${i.id}</span>${st ? `<span class="st ${st[0]}">${st[1]}</span>` : ""}</span></li>`;
  }
  function renderTeam() {
    const open = allItems().filter(isActive);
    const rows = D.team.map((p) => ({ p, uid: p.id })).concat({ p: person("me"), uid: "me" }).map((r) => {
      const mine = open.filter((i) => i.owner === r.uid);
      const blk = mine.filter((i) => i.blocked).sort((a, b) => b.blocked.sinceH - a.blocked.sinceH);
      return { ...r, mine, blk, wait: blk.length ? blk[0].blocked.sinceH : 0 };
    }).sort((a, b) => b.wait - a.wait || (a.uid === "me") - (b.uid === "me") || b.mine.length - a.mine.length);
    const team = rows.filter((r) => r.uid !== "me");
    const stuck = team.filter((r) => r.blk.length), heavy = team.filter((r) => r.mine.length >= 3);
    const unowned = open.filter((i) => !i.owner);
    const names = (a) => a.map((r) => r.p.name.split(" ")[0]).join(", ");
    const cards = rows.map((r) => `<article class="tm-card${r.blk.length ? " is-blk" : ""}">
      <header class="tm-top">${avatar(r.p, true)}<div><h3>${esc(r.p.name)}</h3><p>${esc(r.p.role)}</p></div>
        ${r.mine.length ? `<a class="tm-count" href="#/feed?owner=${r.uid}" aria-label="See ${esc(r.p.name)}'s ${r.mine.length} open items in the Priority Feed"><b>${r.mine.length}</b> open</a>` : `<span class="tm-count">No open items</span>`}</header>
      ${r.blk.map((i) => `<div class="tm-blk"><p><b>Waiting ${fmtDur(i.blocked.sinceH)}</b> on ${esc(i.blocked.by)}</p><button class="btn sm" data-act="nudge" data-id="${i.id}" aria-label="Nudge about ${i.id}">Nudge</button></div>`).join("")}
      ${r.mine.length ? `<ul class="tm-items">${r.mine.map(teamItem).join("")}</ul>` : `<p class="muted">Free to pick something up.</p>`}
    </article>`).join("");
    return pageHead("Team", "Who is blocked and what each person is working on. People who are waiting come first.") +
      `<div class="kpis tm-kpis">
        ${kpiCard(team.length, "People", "on your team")}
        ${kpiCard(stuck.length, "Blocked", stuck.length ? `longest wait ${fmtDur(stuck[0].wait)}` : "nobody is waiting", "k-blk")}
        ${kpiCard(heavy.length, "Heavy load", heavy.length ? `${names(heavy)}, 3 or more open items` : "nobody has 3 or more items")}
        ${kpiCard(unowned.length, "No owner", unowned.length ? "open items to assign" : "everything has an owner")}
      </div>
      ${unowned.length ? `<section class="tm-unowned"><h2>Needs an owner</h2><ul>${unowned.map((i) => `<li><div><a href="#/item/${i.id}">${esc(i.title)}</a><span class="tm-meta">${pri(i.score)}<span>${i.id}</span></span></div><button class="btn sm" data-act="assign" data-id="${i.id}" aria-label="Assign ${i.id}">Assign</button></li>`).join("")}</ul></section>` : ""}
      <div class="tm-grid">${cards}</div>`;
  }

  // ---------- Activity: everything from the last 24 hours ----------
  let actFilter = "all";
  function activityEvents() {
    const ev = [];
    D.events.forEach((e) => ev.push({ h: e.agoH, src: e.source, k: "update", html: esc(e.text) }));
    allItems().forEach((i) => {
      const mineDone = S.ov[i.id] && S.ov[i.id].doneAt; // the manager's own closes are already in the log
      if (i.status === "done" && !mineDone && i.doneH <= 24) ev.push({ h: i.doneH, src: i.source, k: "closed", html: `Closed <a href="#/item/${i.id}">${esc(i.title)}</a>` });
      (i.thread || []).forEach((m) => ev.push({ h: m.agoH, src: i.source, k: "message", html: `<b>${esc(m.who)}</b> on <a href="#/item/${i.id}">${i.id}</a>: ${esc(m.text)}` }));
    });
    S.log.forEach((l) => ev.push({ h: (Date.now() - l.t) / H, src: "workradar", k: "you", html: `You ${l.text}` }));
    return ev.filter((e) => e.h <= 24).sort((a, b) => a.h - b.h);
  }
  function renderActivity() {
    const all = activityEvents();
    const KIND = { all: "All", closed: "Closed", message: "Messages", update: "Updates", you: "Your actions" };
    const LABEL = { closed: "Closed", message: "Message", update: "Update", you: "You" };
    const n = (k) => k === "all" ? all.length : all.filter((e) => e.k === k).length;
    const list = actFilter === "all" ? all : all.filter((e) => e.k === actFilter);
    const groups = [["Last 4 hours", 0, 4], ["4 to 12 hours ago", 4, 12], ["12 to 24 hours ago", 12, 25]]
      .map(([t, a, b]) => [t, list.filter((e) => e.h >= a && e.h < b)]).filter((g) => g[1].length);
    const body = groups.map(([t, g]) => `<section class="act-group"><h2>${t}</h2><ul>${g.map((e) => `<li class="act ${e.k}">
        <time>${clock(new Date(Date.now() - e.h * H))}</time><span class="act-dot" aria-hidden="true"></span>
        <div><p>${e.html}</p><span class="act-meta">${LABEL[e.k]}${e.k === "you" ? "" : `, from ${SRC[e.src]}`}</span></div></li>`).join("")}</ul></section>`).join("");
    const none = actFilter === "you"
      ? empty("", "You haven't done anything yet today.", "Mark an item done, assign it or send a nudge, and it will be listed here.", `<a class="btn" href="#/feed">Open the Priority Feed</a>`)
      : empty("", "Nothing here in the last 24 hours.", "Try another tab.", "");
    return pageHead("Activity", "What happened in the last 24 hours across Slack, Jira, GitHub and Email, newest first.") +
      `<div class="tabs act-tabs" role="group" aria-label="Filter activity">${Object.keys(KIND).map((k) => `<button type="button" class="${actFilter === k ? "on" : ""}" aria-pressed="${actFilter === k}" data-actf="${k}">${KIND[k]} <span>${n(k)}</span></button>`).join("")}</div>
      <div class="act-card">${body || none}</div>`;
  }

  function pageHead(title, sub, right) {
    return `<header class="page-head"><div><h1>${title}</h1>${sub ? `<p>${sub}</p>` : ""}</div>${right ? `<span class="meta">${right}</span>` : ""}</header>`;
  }

  function renderFeed(preset) {
    if (preset && ["open", "blocked", "snoozed", "done", "all"].includes(preset)) feedFilter.status = preset;
    const items = allItems();
    const f = feedFilter;
    const list = items.filter((i) => {
      if (f.src !== "all" && i.source !== f.src) return false;
      if (f.pri !== "all" && !f.pri.split(",").includes(level(i.score))) return false;
      if (!passCols(i, f)) return false;
      if (f.status === "open") return isActive(i);
      if (f.status === "blocked") return isActive(i) && i.blocked;
      if (f.status === "snoozed") return i.snoozed;
      if (f.status === "done") return i.status === "done";
      return true;
    });
    const snoozedN = items.filter((i) => i.snoozed).length;
    const filtered = f.src !== "all" || f.pri !== "all" || colActive(f);
    // Priority tiles: counts for the current status and source; each tile is also the priority filter
    const base = items.filter((i) => {
      if (f.src !== "all" && i.source !== f.src) return false;
      if (f.status === "open") return isActive(i);
      if (f.status === "blocked") return isActive(i) && i.blocked;
      if (f.status === "snoozed") return i.snoozed;
      if (f.status === "done") return i.status === "done";
      return true;
    });
    // Report header (Power BI style): KPI strip, then one stacked bar per priority showing where the risk is.
    // Each item is counted once: Blocked first, then Due today (24h), else On track.
    const openNow = base.filter((i) => i.status === "open");
    const cat = (i) => (i.status === "open" && i.blocked ? "blk" : i.status === "open" && i.dueH != null && i.dueH <= 24 ? "due" : "ok");
    const kpi = (n, label, sub, cls) => `<div class="kpi ${cls || ""}"><span class="kpi-l">${label}</span><span class="kpi-n">${n}</span><span class="kpi-s">${sub}</span></div>`;
    const dueN = openNow.filter((i) => i.dueH != null && i.dueH <= 24).length, blkN = openNow.filter((i) => i.blocked).length, unN = openNow.filter((i) => !i.owner).length;
    const critN = openNow.filter((i) => level(i.score) === "critical").length;
    const maxN = Math.max(1, ...LEVELS.map((lv) => base.filter((i) => level(i.score) === lv).length));
    const bars = LEVELS.map((lv) => {
      const g = base.filter((i) => level(i.score) === lv), n = g.length, on = f.pri === lv;
      const parts = [["blk", "Blocked"], ["due", "Due today"], ["ok", "On track"]].map(([k, l]) => [k, l, g.filter((i) => cat(i) === k).length]).filter((p) => p[2]);
      const tip = `${LEVEL_NAME[lv]}: ${n} item${n === 1 ? "" : "s"}${parts.length ? ", " + parts.map((p) => `${p[2]} ${p[1].toLowerCase()}`).join(", ") : ""}`;
      return `<button type="button" class="rbar${on ? " on" : ""}" data-filter="pri" data-val="${on ? "all" : lv}" aria-pressed="${on}" aria-label="${tip}. ${on ? "Clear filter" : "Show only these"}" data-tip="${tip}">
        <span class="rbar-l">${pri(lv === "critical" ? 99 : lv === "high" ? 50 : lv === "medium" ? 30 : 10)}</span>
        <span class="rbar-track"><span class="rbar-fill" style="width:${(n / maxN) * 100}%">${parts.map(([k, , c]) => `<i class="seg-${k}" style="flex-grow:${c}">${c}</i>`).join("")}</span></span>
        <b class="rbar-n">${n}</b>
      </button>`;
    }).join("");
    const tiles = `<section class="report" aria-label="Summary">
      <div class="kpis">
        ${kpi(base.length, f.status === "open" ? "Open items" : "Items shown", `${critN} critical`, "")}
        ${kpi(dueN, "Due today", dueN ? "within 24 hours" : "nothing due", "k-due")}
        ${kpi(blkN, "Blocked", blkN ? "waiting on someone" : "nobody waiting", "k-blk")}
        ${kpi(unN, "Unassigned", unN ? "need an owner" : "all owned", "")}
      </div>
      <div class="risk">
        <div class="risk-head"><h3>Where the risk is</h3><div class="legend"><span><i class="sw seg-blk"></i>Blocked</span><span><i class="sw seg-due"></i>Due today</span><span><i class="sw seg-ok"></i>On track</span></div></div>
        <div class="rbars">${bars}</div>
        <p class="meta risk-note">Select a bar to filter the list. Each item is counted once: blocked first, then due today.</p>
      </div>
    </section>`;
    const tabs = [["open", "Open"], ["blocked", "Blocked"], ["snoozed", "Snoozed"], ["done", "Done"], ["all", "All"]];
    const toolbar = `<div class="toolbar">
      <div class="tabs" role="group" aria-label="Show">${tabs.map(([v, l]) => {
        const c = v === "open" ? items.filter(isActive).length : v === "blocked" ? items.filter((i) => isActive(i) && i.blocked).length : v === "snoozed" ? snoozedN : v === "done" ? items.filter((i) => i.status === "done").length : items.length;
        return `<button type="button" class="${f.status === v ? "on" : ""}" data-filter="status" data-val="${v}" aria-pressed="${f.status === v}">${l} <span>${c}</span></button>`;
      }).join("")}</div>
      <div class="tool-right">
        <label class="select"><span class="sr-only">Source</span><select id="srcSelect">${[["all", "All sources"], ["slack", "Slack"], ["jira", "Jira"], ["github", "GitHub"], ["email", "Email"]].map(([v, l]) => `<option value="${v}"${f.src === v ? " selected" : ""}>${l}</option>`).join("")}</select></label>
        <div class="viewswitch" role="group" aria-label="View">
          <button type="button" data-view="list" aria-pressed="${feedView === "list"}" title="List view"><svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" aria-hidden="true"><path d="M8 6h13M8 12h13M8 18h13M3.5 6h.01M3.5 12h.01M3.5 18h.01"/></svg>List</button>
          <button type="button" data-view="board" aria-pressed="${feedView === "board"}" title="Board view"><svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linejoin="round" aria-hidden="true"><rect x="3" y="4" width="5" height="16" rx="1.5"/><rect x="10" y="4" width="5" height="11" rx="1.5"/><rect x="17" y="4" width="4" height="7" rx="1.5"/></svg>Board</button>
        </div>
      </div>
    </div>`;
    const chip = filtered ? `<p class="active-filters">Filtered by ${filterSummary(f)}. <button type="button" class="link-btn" data-act="clearfilters">Clear filters</button></p>` : "";
    let body;
    if (list.length || (feedView !== "board" && filtered)) body = feedView === "board" ? board(list) : table(list, base);
    else if (f.status === "open" && !filtered) body = empty("calm", "Nothing needs you right now.", "Every open item is handled or snoozed. Enjoy the quiet.", snoozedN ? `<button class="btn" data-filter="status" data-val="snoozed">See ${snoozedN} snoozed</button>` : "");
    else body = empty("", "Nothing matches these filters.", "Try another source or priority, or clear the filters.", `<button class="btn" data-act="clearfilters">Clear filters</button>`);

    return pageHead("Priority Feed", "Everything from Slack, Jira, GitHub and Email, ranked by urgency and impact.", `${list.length} item${list.length === 1 ? "" : "s"}`) +
      tiles + toolbar + slicerBar(base) + chip + body;
  }

  // ---------- Column slicers (Power BI style): tick one or more values per column; empty = all ----------
  const sel = (f, k) => (f[k] && f[k] !== "all" ? String(f[k]).split(",") : []);
  const stateOf = (i) => (i.status === "done" ? "done" : i.snoozed ? "snoozed" : i.blocked ? "blocked" : i.dueH != null && i.dueH <= 24 ? "due" : "open");
  const ageOf = (i) => (i.ageH < 24 ? "d1" : i.ageH < 72 ? "d3" : "old");
  const ST_NAME = { blocked: "Blocked", due: "Due today", open: "Open", snoozed: "Snoozed", done: "Done" };
  const AGE_NAME = { d1: "Under 24 hours", d3: "1 to 3 days", old: "Over 3 days" };
  let openColf = null;
  function passCols(i, f) {
    const o = sel(f, "owner"), s = sel(f, "st"), a = sel(f, "age"), q = (f.q || "").trim().toLowerCase();
    if (o.length && !o.includes(i.owner || "none")) return false;
    if (s.length && !s.includes(stateOf(i))) return false;
    if (a.length && !a.includes(ageOf(i))) return false;
    if (q && !(i.title + " " + i.id).toLowerCase().includes(q)) return false;
    return true;
  }
  const colActive = (f) => ["owner", "st", "age"].some((k) => sel(f, k).length) || !!(f.q || "").trim();
  function filterSummary(f) {
    const nm = (k, map) => sel(f, k).map(map).join(", ");
    return [
      f.pri !== "all" && "Priority: " + nm("pri", (v) => LEVEL_NAME[v]),
      f.src !== "all" && "Source: " + SRC[f.src],
      sel(f, "owner").length && "Owner: " + nm("owner", (v) => (v === "none" ? "Unassigned" : (person(v) || { name: v }).name.split(" ")[0])),
      sel(f, "st").length && "Status: " + nm("st", (v) => ST_NAME[v]),
      sel(f, "age").length && "Age: " + nm("age", (v) => AGE_NAME[v]),
      (f.q || "").trim() && `Item: “${esc(f.q.trim())}”`,
    ].filter(Boolean).join(" · ");
  }
  const FUNNEL = `<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linejoin="round" aria-hidden="true"><path d="M4 5h16l-6 7.5V19l-4 1.5v-8z"/></svg>`;
  function slicer(key, label, opts) {
    const on = sel(feedFilter, key), n = on.length;
    return `<details class="colf${n ? " on" : ""}" data-colf="${key}"${openColf === key ? " open" : ""}>
      <summary aria-label="Filter ${label}${n ? `, ${n} selected` : ""}">${label}${n ? `<b class="colf-n">${n}</b>` : ""}${FUNNEL}</summary>
      <div class="colf-panel" role="group" aria-label="Filter by ${label}">
        <div class="colf-head"><span>Filter ${label.toLowerCase()}</span>${n ? `<button type="button" class="link-btn" data-colf-clear="${key}">Clear</button>` : ""}</div>
        ${opts.map(([v, l, c]) => `<label class="colf-opt"><input type="checkbox" data-colf-key="${key}" value="${v}"${on.includes(v) ? " checked" : ""}><span>${l}</span><span class="meta">${c}</span></label>`).join("")}
      </div>
    </details>`;
  }
  // Slicer bar above the list or board: one dropdown per field, several values can be ticked
  function slicerBar(base) {
    const cnt = (fn) => base.filter(fn).length;
    const owners = [...new Set(base.map((i) => i.owner || "none"))].sort((a, b) => (a === "none") - (b === "none") || String(a).localeCompare(String(b)));
    const oOpts = owners.map((id) => { const p = person(id); return [id, id === "none" ? "Unassigned" : p ? p.name : id, cnt((i) => (i.owner || "none") === id)]; });
    return `<div class="slicers" role="group" aria-label="Filters">
      <label class="colq"><span class="sr-only">Filter items by title or ID</span>${FUNNEL}<input id="colQ" type="search" placeholder="Filter by title or ID" value="${esc(feedFilter.q || "")}" autocomplete="off"></label>
      ${slicer("pri", "Priority", LEVELS.map((lv) => [lv, LEVEL_NAME[lv], cnt((i) => level(i.score) === lv)]))}
      ${slicer("owner", "Owner", oOpts)}
      ${slicer("st", "Status", Object.keys(ST_NAME).map((k) => [k, ST_NAME[k], cnt((i) => stateOf(i) === k)]).filter((o) => o[2]))}
      ${slicer("age", "Age", Object.keys(AGE_NAME).map((k) => [k, AGE_NAME[k], cnt((i) => ageOf(i) === k)]))}
      ${feedFilter.pri !== "all" || colActive(feedFilter) ? `<button type="button" class="link-btn" data-act="clearfilters">Clear all</button>` : ""}
    </div>`;
  }
  function tableHead() {
    return `<div class="frow fhead" role="row"><span role="columnheader">Score</span><span role="columnheader">Item</span><span role="columnheader">Owner</span><span role="columnheader">Status</span><span role="columnheader">Age</span><span role="columnheader"><span class="sr-only">Actions</span></span></div>`;
  }


  // List view: one clear row per item with fixed columns, highest score first
  function table(list, base) {
    return `<div class="ftable" role="table" aria-label="Work items">
      ${tableHead()}
      ${list.length ? "" : `<div class="frow fnone" role="row"><span role="cell">No items match these filters. <button type="button" class="link-btn" data-act="clearfilters">Clear filters</button></span></div>`}
      ${list.map((it) => {
        const o = person(it.owner);
        const st = it.status === "done" ? `<span class="st done">Done</span>` : it.snoozed ? `<span class="st">Snoozed</span>` : it.blocked ? `<span class="st blocked">Blocked</span>` : it.dueH != null && it.dueH <= 24 ? `<span class="st due">Due in ${fmtDur(it.dueH)}</span>` : `<span class="st">Open</span>`;
        return `<div class="frow${it.status === "done" ? " is-done" : ""}" role="row">
          <span role="cell">${ring(it.score)}</span>
          <a role="cell" class="fmain" href="#/item/${it.id}"><span class="row-title">${esc(it.title)}</span><span class="row-meta">${pri(it.score)}${srcPill(it.source)}<span>${it.id}</span><span>${esc(it.type)}</span></span></a>
          <span role="cell" class="fowner">${avatar(o)}<span>${esc(o ? o.name.split(" ")[0] : "Unassigned")}</span></span>
          <span role="cell">${st}</span>
          <span role="cell" class="meta">${ago(it.ageH)}</span>
          <span role="cell" class="row-actions">${actionButtons(it)}</span>
        </div>`;
      }).join("")}</div>`;
  }

  // Board view: four columns by priority, cards inside, like a team board
  function board(list) {
    return `<div class="fboard">${LEVELS.map((lv) => {
      const col = list.filter((i) => level(i.score) === lv);
      return `<section class="fcol ${lv}" aria-label="${LEVEL_NAME[lv]}, ${col.length} items">
        <header>${pri(lv === "critical" ? 99 : lv === "high" ? 50 : lv === "medium" ? 30 : 10)}<span class="meta">${col.length}</span></header>
        ${col.map((it) => {
          const o = person(it.owner);
          return `<a class="fcard" href="#/item/${it.id}">
            <span class="fcard-top"><span class="meta">${srcPill(it.source)} ${it.id}</span><b class="fcard-score ${lv}">${it.score}</b></span>
            <span class="fcard-title">${esc(it.title)}</span>
            <span class="fcard-foot">${avatar(o)}${flags(it) || `<span class="meta">${ago(it.ageH)}</span>`}</span>
          </a>`;
        }).join("") || `<p class="meta fcol-empty">Nothing here.</p>`}
      </section>`;
    }).join("")}</div>`;
  }

  const ORDINALS = ["", "first", "second", "third", "fourth", "fifth", "sixth", "seventh", "eighth", "ninth", "tenth"];
  function renderDetail(id) {
    const items = allItems();
    const it = items.find((i) => i.id === id);
    if (!it) return empty("error", "We couldn't find that item.", `There is no item called “${esc(id)}”. It may have been removed from the source tool.`, `<a class="btn primary" href="#/feed">Back to the feed</a>`);
    const rank = items.filter(isActive).findIndex((i) => i.id === id) + 1;
    const sum = itemSummary(it);
    const last = it.thread[it.thread.length - 1];
    const owner = person(it.owner);
    const lv = level(it.score);
    const rankText = rank ? `It ranks ${ORDINALS[rank] || "#" + rank} of ${items.filter(isActive).length} open items today.` : "";
    return `<a class="back" href="#/feed">Back to the feed</a>
    <header class="detail-head"><div><h1>${esc(it.title)}</h1>
      <div class="row-meta">${srcPill(it.source)}<span>${it.id}</span><span>${esc(it.type)}</span>${flags(it)}${it.tags.map((t) => `<span class="tag">#${esc(t)}</span>`).join("")}</div></div>${ring(it.score, true)}</header>
    <div class="grid-main">
      <article class="story">
        <section class="sum">
          <div class="section-head"><h3>Summary</h3><span class="meta">from ${it.thread.length} message${it.thread.length === 1 ? "" : "s"} in ${SRC[it.source]}</span></div>
          <p class="sum-lead">${esc(it.snippet)}</p>
          <dl class="sum-facts">
            ${it.thread.length > 1 ? `<div><dt>Latest update</dt><dd>“${esc(last.text)}”<small>${esc(last.who)}, ${ago(last.agoH)}</small></dd></div>` : ""}
            <div><dt>Raised by</dt><dd>${esc(it.reporter)}, ${ago(it.ageH)}</dd></div>
            <div><dt>Now with</dt><dd>${owner ? esc(owner.name) : "Nobody yet"}</dd></div>
          </dl>
          <p class="meta sum-note">Written by WorkRadar using rules, so check the source before acting.</p>
        </section>

        <section class="next">
          <div class="section-head"><h3>What to do next</h3></div>
          <div class="next-step"><p>${esc(sum.next.text)}</p>${sum.next.act ? `<button class="btn primary" data-act="${sum.next.act}" data-id="${it.id}">${sum.next.label}</button>` : ""}</div>
        </section>

        <section>
          <div class="section-head"><h3>Why it ranks here</h3><span class="meta ${lv}">${LEVEL_NAME[lv]}</span></div>
          <p class="meta">${rankText} The score adds up these signals. Longer bars count for more.</p>
          <table class="why"><tbody>
            ${it.reasons.map((r) => `<tr><td>${esc(r.label)}</td><td class="viz" aria-hidden="true"><span class="contrib"><i style="width:${(r.pts / 30) * 100}%"></i></span></td><td class="pts">+${r.pts}</td></tr>`).join("")}
            <tr class="total ${lv}"><td>Priority score</td><td class="viz" aria-hidden="true"><span class="meter ${lv}" style="height:8px"><i style="width:${it.score}%"></i></span></td><td class="pts ${lv}">${it.score}</td></tr>
          </tbody></table>
        </section>

        <section>
          <div class="section-head"><h3>Activity</h3><span class="meta">${it.thread.length} update${it.thread.length === 1 ? "" : "s"}</span></div>
          <ul class="thread">${it.thread.map((m) => `<li><div class="who">${esc(m.who)}<span>${ago(m.agoH)}</span></div><p>${esc(m.text)}</p></li>`).join("")}</ul>
        </section>
      </article>

      <aside class="side-box">
        <div class="section-head"><h3>Details</h3></div>
        <dl class="facts">
          <dt>Owner</dt><dd>${avatar(owner)}${esc(owner ? owner.name : "Unassigned")}</dd>
          <dt>Status</dt><dd>${it.status === "done" ? "Done" : it.snoozed ? "Snoozed until " + esc(fmtTime(it.snoozeUntil)) : it.blocked ? `<span class="critical">Blocked</span>` : "Open"}</dd>
          ${it.blocked && it.status === "open" ? `<dt>Blocked by</dt><dd>${esc(it.blocked.by)}</dd>` : ""}
          <dt>Severity</dt><dd>${it.severity}</dd>
          <dt>Due</dt><dd>${it.dueH != null ? "In " + fmtDur(it.dueH) : "No deadline"}</dd>
          <dt>Raised</dt><dd>${ago(it.ageH)} by ${esc(it.reporter)}</dd>
          <dt>Impact</dt><dd>${[it.customer && "Customers", it.release && "Release 4.2", "Reach " + it.reach + " of 5"].filter(Boolean).join(" · ")}</dd>
        </dl>
        <div class="actions-col">${actionButtons(it, true)}
          <button class="btn ghost" data-act="source" data-id="${it.id}">Open in ${SRC[it.source]}</button></div>
      </aside>
    </div>`;
  }

  function searchHaystack(i) {
    const o = person(i.owner);
    return [i.id, i.title, i.snippet, i.type, i.reporter, i.tags.join(" "), SRC[i.source], o && o.name, i.blocked && "blocked " + i.blocked.by, i.status, i.severity].join(" ").toLowerCase();
  }
  function renderSearch(q) {
    q = (q || "").trim();
    const sugg = ["refunds", "Karthik", "release-4.2", "blocked", "review", "security"];
    const suggHtml = `<div class="suggest">${sugg.map((s) => `<button data-search="${esc(s)}">${esc(s)}</button>`).join("")}</div>`;
    if (!q) {
      return pageHead("Search", "Find any item, person or tag across Slack, Jira, GitHub and Email. Press / anywhere to start.") +
        `<section><div class="section-head"><h3>Try searching for</h3></div>${suggHtml}</section>`;
    }
    const words = q.toLowerCase().split(/\s+/);
    const all = allItems();
    const items = all.filter((i) => { const h = searchHaystack(i); return words.every((w) => h.includes(w)); });
    const people = D.team.filter((p) => { const h = (p.name + " " + p.role + " " + p.area).toLowerCase(); return words.every((w) => h.includes(w)); });
    const total = items.length + people.length;
    let body = "";
    if (people.length) {
      body += `<section><div class="section-head"><h3>People</h3><span class="meta">${people.length}</span></div><div class="people">${people.map((p) => {
        const mine = all.filter((i) => isActive(i) && i.owner === p.id);
        const bl = mine.filter((i) => i.blocked).length;
        return `<button type="button" class="person" data-search="${esc(p.name)}">${avatar(p, true)}<span><b>${highlight(p.name, q)}</b><span class="meta">${esc(p.role)} · ${mine.length} open${bl ? ` · <span class="critical">${bl} blocked</span>` : ""}</span></span></button>`;
      }).join("")}</div></section>`;
    }
    if (items.length) body += `<section><div class="section-head"><h3>Work items</h3><span class="meta">${items.length}</span></div><div class="list">${items.map((i) => row(i, q)).join("")}</div></section>`;
    if (!total) body = empty("", `No results for “${esc(q)}”.`, "Check the spelling, or try a person's name, a ticket ID like PAY-482, or a tag.", suggHtml);
    return pageHead("Search", `${total} result${total === 1 ? "" : "s"} for “${esc(q)}”`) + body;
  }

  function renderError() {
    const bad = `<svg viewBox="0 0 16 16" aria-hidden="true"><circle cx="8" cy="8" r="7" fill="currentColor"/><path d="M5.5 5.5l5 5M10.5 5.5l-5 5" stroke="#fff" stroke-width="1.8" stroke-linecap="round"/></svg>`;
    const good = `<svg viewBox="0 0 16 16" aria-hidden="true"><circle cx="8" cy="8" r="7" fill="currentColor"/><path d="M4.8 8.3l2.1 2.1 4.3-4.6" stroke="#fff" stroke-width="1.8" fill="none" stroke-linecap="round" stroke-linejoin="round"/></svg>`;
    const st = [["Slack", 0], ["Jira", 0], ["GitHub", 1], ["Email", 1]];
    return empty("error", "Couldn't load your work feed.",
      "Slack and Jira didn't respond in time, so this page can't show a complete picture. Nothing you did was lost.",
      `<ul class="src-status" aria-label="Connection status">${st.map(([n, ok]) => `<li><b>${n}</b><span class="state ${ok ? "good" : "bad"}">${ok ? good : bad}${ok ? "Connected" : "No response after 10 seconds"}</span></li>`).join("")}</ul>
      <button class="btn primary" data-act="retry">Try again</button>`);
  }
  // ---------- Empty and error states: every "nothing to show" screen in one place, built from today's data ----------
  function renderStates() {
    const items = allItems(), open = items.filter(isActive);
    const doneN = items.filter((i) => i.status === "done").length, snoozedN = items.filter((i) => i.snoozed).length;
    const top = open[0];
    const box = (n, title, when, inner) => `<section class="state-box"><div class="state-head"><span class="state-num">${n}</span><div><h3>${title}</h3><p class="meta">${when}</p></div></div><div class="state-body">${inner}</div></section>`;
    return pageHead("System messages", "Empty and error states: what WorkRadar shows when there is nothing to do, nothing matches, a tool doesn't respond, or data is still loading. Each example uses today's data.") +
      `<div class="states-grid">
      ${box(1, "All clear", `Shown on the Priority Feed when every open item is handled or snoozed. Today: ${doneN} done, ${snoozedN} snoozed, ${open.length} still open.`,
        empty("calm", "Nothing needs you right now.", `You closed ${doneN} item${doneN === 1 ? "" : "s"} today${snoozedN ? ` and ${snoozedN} ${snoozedN === 1 ? "is" : "are"} snoozed until tomorrow 9 AM` : ""}. Enjoy the quiet.`, `<a class="btn" href="#/feed/done">See what you closed</a>`))}
      ${box(2, "No search results", "Shown when a search finds nothing. It suggests real names, ticket IDs and tags from today's data.",
        empty("", "No results for “zestly refunds 2024”.", `Check the spelling, or try a person's name, a ticket ID like ${top ? top.id : "PAY-482"}, or a tag.`, `<div class="suggest">${["refunds", "Karthik", "release-4.2"].map((s) => `<button data-search="${s}">${s}</button>`).join("")}</div>`))}
      ${box(3, "No items match the filters", "Shown on the Priority Feed when the slicers or source filter leave no rows.",
        empty("", "Nothing matches these filters.", "Owner: Divya, Status: Blocked. Try another owner or status, or clear the filters.", `<a class="btn" href="#/feed">Clear filters</a>`))}
      ${box(4, "Data error", "Shown when a connected tool doesn't respond. It says which tools failed, and nothing is lost.", renderError())}
      ${box(5, "Loading", "Shown for a moment while WorkRadar reads Slack, Jira, GitHub and Email.", `<div class="state-load">${renderLoading()}</div>`)}
      </div>`;
  }

  function renderLoading() {
    return `<p class="sr-only" role="status">Loading your brief…</p><div class="skel" style="height:14px;width:30%"></div><div class="skel" style="height:34px;width:40%;margin:16px 0"></div>
      <div class="skel" style="height:2px;margin-bottom:24px"></div><div class="skel" style="height:44px;width:60%"></div>
      <div class="skel" style="height:20px;width:45%;margin:12px 0 32px"></div>${'<div class="skel" style="height:44px;margin-bottom:8px"></div>'.repeat(5)}`;
  }

  // ---------- Router ----------
  const FEED_TABS = ["open", "blocked", "snoozed", "done", "all"];
  // A mistyped address can hold text that can't be decoded: use it as it is instead of failing
  function decode(t) { try { return decodeURIComponent(t); } catch (e) { return t; } }
  function route() {
    const view = $("#view");
    const [path, query] = location.hash.replace(/^#\/?/, "").split("?");
    const parts = (path || "dashboard").split("/");
    const page = parts[0]; let arg = parts.slice(1).join("/");
    // "Item details" in the menu opens today's top-ranked open item
    if (page === "item" && !arg && D) { const top = allItems().filter(isActive)[0]; if (top) { arg = top.id; history.replaceState(null, "", "#/item/" + arg); } }
    if (page === "feed" && !query) {
      // A plain link to the feed (menu, dashboard figures) starts with fresh filters, so old ones never hide items
      feedFilter = { src: "all", status: FEED_TABS.includes(arg) ? arg : "open", pri: "all", ...COLF0 };
    }
    if (page === "feed" && query) {
      // Filters live in the address, so a reload or a shared link keeps them
      const p = new URLSearchParams(query);
      const one = (k, ok, dflt) => (ok.includes(p.get(k)) ? p.get(k) : dflt);
      const many = (k, ok) => (p.get(k) || "").split(",").filter((v) => ok.includes(v)).join(",") || "all";
      feedFilter = {
        status: one("status", FEED_TABS, "open"), src: one("src", Object.keys(SRC), "all"), pri: many("pri", LEVELS),
        owner: many("owner", ["none", "me"].concat(D ? D.team.map((t) => t.id) : [])), st: many("st", Object.keys(ST_NAME)), age: many("age", Object.keys(AGE_NAME)), q: p.get("q") || ""
      };
    }
    document.querySelectorAll("[data-nav]").forEach((a) => {
      const on = a.dataset.nav === page;
      a.classList.toggle("active", on);
      if (on) a.setAttribute("aria-current", "page"); else a.removeAttribute("aria-current");
    });

    if (D && !signedIn()) { $("#topCrumbs").innerHTML = ""; view.innerHTML = renderSignIn(); return; }
    if (!D || sessionStorage.getItem("wr_fail")) { $("#topCrumbs").innerHTML = crumbs(trailFor(page, arg)); view.innerHTML = renderError(); updateNav(); return; }
    let html;
    if (page === "feed") html = renderFeed(arg);
    else if (page === "item") html = renderDetail(decode(arg));
    else if (page === "team") html = renderTeam();
    else if (page === "activity") html = renderActivity();
    else if (page === "states") html = renderStates();
    else if (page === "search") {
      const q = decode(arg || "");
      if (document.activeElement !== $("#q")) $("#q").value = q;
      html = renderSearch(q);
    } else html = renderDashboard();
    $("#topCrumbs").innerHTML = crumbs(trailFor(page, arg));
    if (page === "search") showSearch(true);
    view.innerHTML = html;
    updateNav(); renderNotif();
  }
  function rerender() { const y = window.scrollY; route(); window.scrollTo(0, y); }
  function syncFeedUrl() {
    const f = feedFilter, p = new URLSearchParams();
    if (f.status !== "open") p.set("status", f.status);
    if (f.src !== "all") p.set("src", f.src);
    if (f.pri !== "all") p.set("pri", f.pri);
    ["owner", "st", "age", "q"].forEach((k) => { if (f[k] && f[k] !== "all") p.set(k, f[k]); });
    const qs = p.toString();
    history.replaceState(null, "", "#/feed" + (qs ? "?" + qs : "?status=open"));
  }
  function updateNav() {
    if (!D) return;
    const n = allItems().filter((i) => isActive(i) && i.score >= 70).length;
    $("#navCount").textContent = n || "";
  }

  // ---------- Actions ----------
  function setOv(id, patch) { S.ov[id] = Object.assign({}, S.ov[id] || {}, patch); }
  function logA(text) { S.log.push({ t: Date.now(), text }); }

  function change(id, patch, logText, msg) {
    const prevOv = S.ov[id] ? JSON.parse(JSON.stringify(S.ov[id])) : null;
    const prevLog = S.log.length;
    setOv(id, patch);
    if (logText) logA(logText);
    save(); rerender();
    toast(msg, () => {
      if (prevOv) S.ov[id] = prevOv; else delete S.ov[id];
      S.log.length = prevLog;
      save(); rerender(); toast("Undone");
    });
  }

  function doAction(act, id, el) {
    const it = id && getItem(id);
    switch (act) {
      case "done":
        return change(id, { status: "done", doneAt: Date.now(), snoozeUntil: null }, `marked done: <a href="#/item/${id}">${esc(it.title)}</a>`, `Marked “${it.title}” as done`);
      case "reopen":
        return change(id, { status: "open", doneAt: null }, `reopened <a href="#/item/${id}">${esc(it.title)}</a>`, "Reopened");
      case "unsnooze":
        return change(id, { snoozeUntil: null }, null, "Back in your feed");
      case "snooze": return openSnooze(it);
      case "assign": return openAssign(it);
      case "nudge": {
        const who = !it.blocked ? "the owner" : /reviewer/.test(it.blocked.by) ? "the backend team" : it.blocked.by.split(":")[0].trim();
        logA(`nudged ${esc(who)} about <a href="#/item/${id}">${id}</a>`); save(); rerender();
        return toast(`Nudge sent to ${who} on ${SRC[it.source]} (demo)`);
      }
      case "reply": return toast(`Would open a reply in ${SRC[it.source]}. Not connected in this demo.`);
      case "source": return toast(`Would open ${id} in ${SRC[it.source]}. This demo uses mock data.`);
      case "copybrief": return copyBrief();
      // Morning triage: walk through each "needs you" item, one decision at a time
      case "triage": {
        const q = allItems().filter((i) => isActive(i) && i.score >= 70).map((i) => i.id);
        triage = { q, i: 0, done: 0, snoozed: 0, skipped: 0 };
        return showTriage();
      }
      case "t-done": setOv(id, { status: "done", doneAt: Date.now(), snoozeUntil: null }); logA(`marked done: <a href="#/item/${id}">${esc(it.title)}</a>`); triage.done++; return nextTriage();
      case "t-snooze": {
        const t = new Date(); t.setDate(t.getDate() + 1); t.setHours(9, 0, 0, 0);
        setOv(id, { snoozeUntil: t.getTime() }); logA(`snoozed <a href="#/item/${id}">${id}</a> until tomorrow`); triage.snoozed++; return nextTriage();
      }
      case "t-skip": triage.skipped++; return nextTriage();
      case "t-open": closeModal(); location.hash = "#/item/" + id; return;
      case "t-finish": closeModal(); return rerender();
      case "clearfilters": feedFilter = { src: "all", status: feedFilter.status, pri: "all", ...COLF0 }; syncFeedUrl(); return rerender();
      case "retry":
        sessionStorage.removeItem("wr_fail");
        $("#view").innerHTML = renderLoading();
        return setTimeout(route, 600);
      case "pick-assign": {
        const uid = el.dataset.uid, p = person(uid);
        closeModal();
        return change(id, { owner: uid }, `assigned <a href="#/item/${id}">${id}</a> to ${esc(p.name)}`, `Assigned to ${p.name}`);
      }
      case "pick-snooze": {
        const until = Number(el.dataset.until);
        closeModal();
        return change(id, { snoozeUntil: until }, `snoozed <a href="#/item/${id}">${id}</a> until ${esc(fmtTime(until))}`, `Snoozed until ${fmtTime(until)}`);
      }
    }
  }

  let triage = null;
  function nextTriage() { save(); triage.i++; showTriage(); }
  function showTriage() {
    const t = triage, n = t.q.length;
    const dots = t.q.map((_, k) => `<i class="${k < t.i ? "past" : k === t.i ? "now" : ""}"></i>`).join("");
    let html;
    if (t.i >= n) {
      html = `<div class="triage-done">${calmArt}<h2 id="modal-title">Triage finished.</h2>
        <p class="sub">${t.done} done, ${t.snoozed} snoozed to tomorrow, ${t.skipped} left for later. Your brief is updated.</p>
        <button class="btn primary opt-like" data-act="t-finish">Back to the brief</button></div>`;
    } else {
      const it = getItem(t.q[t.i]), sum = itemSummary(it), owner = person(it.owner);
      html = `<div class="triage-top"><span class="meta">Morning triage, ${t.i + 1} of ${n}</span><span class="steps" aria-hidden="true">${dots}</span></div>
        <div class="triage-card">${ring(it.score, true)}<div><h2 id="modal-title">${esc(it.title)}</h2>
          <div class="row-meta">${pri(it.score)}${srcPill(it.source)}<span>${it.id}</span>${flags(it)}</div></div></div>
        <p class="triage-why">Why now: ${esc(it.reasons.slice(0, 3).map((r) => r.label).join(", "))}.</p>
        <p class="triage-next"><b>Suggested:</b> ${esc(sum.next.text)}</p>
        <p class="meta">Owner: ${esc(owner ? owner.name : "nobody yet")}</p>
        <div class="triage-actions">
          <button class="btn primary t-btn" data-act="t-done" data-id="${it.id}">Mark done</button>
          <button class="btn t-btn" data-act="t-snooze" data-id="${it.id}">Snooze to tomorrow</button>
          <button class="btn t-btn" data-act="t-open" data-id="${it.id}">Open details</button>
          <button class="btn ghost t-btn" data-act="t-skip" data-id="${it.id}">Skip</button>
        </div>`;
    }
    if ($("#modal").hidden) openModal(html, "triage");
    else { $("#modal .modal-body").innerHTML = html; const f = $("#modal .t-btn, #modal .opt-like"); if (f) f.focus(); }
  }

  function copyBrief() {
    const b = morningBrief(allItems());
    const text = `WorkRadar update, ${new Date().toLocaleDateString([], { day: "numeric", month: "short" })}\n${b.headline}\n` + b.bullets.map((x) => "• " + x.text).join("\n");
    let finished = false;
    const done = () => { if (finished) return; finished = true; toast("Brief copied. Paste it into Slack or email."); };
    if (navigator.clipboard && window.isSecureContext) {
      navigator.clipboard.writeText(text).then(done, fallback);
      setTimeout(fallback, 1500); // some browsers leave the request hanging; fall back instead of waiting forever
    } else fallback();
    function fallback() {
      if (finished) return;
      const t = document.createElement("textarea"); t.value = text; document.body.appendChild(t); t.select();
      try { document.execCommand("copy"); done(); } catch (e) { toast("Couldn't copy. Select the text manually."); }
      t.remove();
    }
  }

  // ---------- Modal ----------
  let modalOpener = null;
  function openModal(html, cls) {
    const m = $("#modal");
    modalOpener = document.activeElement;
    m.innerHTML = `<div class="modal ${cls || ""}" role="dialog" aria-modal="true" aria-labelledby="modal-title"><div class="modal-body">${html}</div><div class="modal-foot"><button class="btn ghost" data-act-close>${cls === "triage" ? "Close" : "Cancel"}</button></div></div>`;
    m.hidden = false;
    // Lock the page behind the dialog for keyboard and screen-reader users
    document.querySelectorAll(".sidebar, .main, .skip").forEach((el) => { el.inert = true; });
    const first = m.querySelector(".opt, .opt-like, .t-btn"); if (first) first.focus();
  }
  function closeModal() {
    if ($("#modal").hidden) return;
    if (triage) { triage = null; setTimeout(rerender, 0); }
    $("#modal").hidden = true; $("#modal").innerHTML = "";
    document.querySelectorAll(".sidebar, .main, .skip").forEach((el) => { el.inert = false; });
    // Return focus to the button that opened it, or its re-rendered twin, or the page
    const o = modalOpener;
    const twin = o && o.dataset && o.dataset.act && document.querySelector(`[data-act="${o.dataset.act}"][data-id="${o.dataset.id}"]`);
    const target = (o && document.contains(o) && o) || twin || $("#view");
    target.focus({ preventScroll: true });
  }
  function trapFocus(e) {
    const els = [...$("#modal").querySelectorAll("button")];
    if (!els.length) return;
    const first = els[0], last = els[els.length - 1];
    if (e.shiftKey && document.activeElement === first) { e.preventDefault(); last.focus(); }
    else if (!e.shiftKey && document.activeElement === last) { e.preventDefault(); first.focus(); }
  }

  function openAssign(it) {
    const sug = suggestAssignee(it);
    const all = allItems();
    const people = [D.manager.id].concat(D.team.map((p) => p.id)).map(person)
      .sort((a, b) => (b.id === sug) - (a.id === sug));
    openModal(`<h2 id="modal-title">Assign “${esc(it.title)}”</h2><p class="sub">${it.id}. Pick who should own this. The suggestion is based on their area and current load.</p>
      ${people.map((p) => {
        const load = all.filter((x) => isActive(x) && x.owner === p.id).length;
        return `<button class="opt${p.id === it.owner ? " current" : ""}" data-act="pick-assign" data-id="${it.id}" data-uid="${p.id}">${avatar(p)}<span class="grow">${esc(p.name)}<small>${esc(p.role)} · ${load} open item${load === 1 ? "" : "s"}</small></span>
          ${p.id === sug ? `<span class="badge-ai">Suggested</span>` : ""}${p.id === it.owner ? `<span class="meta">Current</span>` : ""}</button>`;
      }).join("")}`);
  }
  function openSnooze(it) {
    const now = new Date();
    const tomorrow = new Date(now); tomorrow.setDate(now.getDate() + 1); tomorrow.setHours(9, 0, 0, 0);
    const nextWeek = new Date(now); nextWeek.setDate(now.getDate() + ((8 - now.getDay()) % 7 || 7)); nextWeek.setHours(9, 0, 0, 0);
    const opts = [["In 1 hour", now.getTime() + H], ["Tomorrow morning", tomorrow.getTime()], ["Next week", nextWeek.getTime()]];
    const warn = it.dueH != null && it.dueH <= 24 ? `<p class="sub warn">Heads up: this is due in ${fmtDur(it.dueH)}.</p>` : "";
    openModal(`<h2 id="modal-title">Snooze “${esc(it.title)}”</h2><p class="sub">It will leave your feed and come back at the time you pick.</p>${warn}
      ${opts.map(([l, t]) => `<button class="opt" data-act="pick-snooze" data-id="${it.id}" data-until="${t}"><span class="grow">${l}<small>${esc(fmtTime(t))}</small></span></button>`).join("")}`);
  }

  // ---------- Toast ----------
  // One stable live region, so screen readers announce every message.
  // Messages with an Undo stay until dismissed or replaced; plain ones fade after 4 seconds.
  function toast(msg, undo) {
    const t = $("#toast");
    clearTimeout(toastTimer);
    t._undo = undo || null;
    t.innerHTML = `<span>${esc(msg)}</span>${undo ? `<button type="button" data-undo>Undo</button><button type="button" data-dismiss aria-label="Dismiss message">Dismiss</button>` : ""}`;
    t.classList.add("show");
    if (!undo) toastTimer = setTimeout(hideToast, 4000);
  }
  function hideToast() {
    const t = $("#toast");
    clearTimeout(toastTimer);
    t.classList.remove("show");
    t._undo = null;
    toastTimer = setTimeout(() => { t.innerHTML = ""; }, 200);
  }

  // ---------- Chart tooltip: on mouse hover and keyboard focus ----------
  const tipEl = document.createElement("div");
  tipEl.className = "tip"; tipEl.setAttribute("aria-hidden", "true");
  document.body.appendChild(tipEl);
  function showTip(el) {
    tipEl.textContent = el.dataset.tip;
    tipEl.classList.add("show");
    const r = el.getBoundingClientRect(), w = tipEl.offsetWidth, h = tipEl.offsetHeight;
    const x = Math.min(window.innerWidth - w - 8, Math.max(8, r.left + r.width / 2 - w / 2));
    const y = r.top - h - 8 < 8 ? r.bottom + 8 : r.top - h - 8;
    tipEl.style.left = x + "px"; tipEl.style.top = y + "px";
  }
  const hideTip = () => tipEl.classList.remove("show");
  document.addEventListener("mouseover", (e) => { const el = e.target.closest("[data-tip]"); if (el) showTip(el); else hideTip(); });
  document.addEventListener("focusin", (e) => { const el = e.target.closest("[data-tip]"); if (el) showTip(el); else hideTip(); });
  document.addEventListener("focusout", hideTip);
  window.addEventListener("scroll", hideTip, { passive: true });
  window.addEventListener("hashchange", hideTip);

  // ---------- Events ----------
  document.addEventListener("click", (e) => {
    const t = e.target;
    const undo = t.closest("[data-undo]");
    if (undo) { const fn = $("#toast")._undo; hideToast(); if (fn) fn(); return; }
    if (t.closest("[data-dismiss]")) return hideToast();
    if (t.closest(".skip")) { e.preventDefault(); return $("#view").focus(); }
    if (t.closest("[data-act-close]") || t.id === "modal") return closeModal();
    const a = t.closest("[data-act]");
    if (a) {
      e.preventDefault();
      // Pointer-clicked Done: let the row fade out first so the change is seen.
      // Keyboard presses (detail 0) and reduced-motion users get the instant change.
      const row = a.dataset.act === "done" && e.detail > 0 && !matchMedia("(prefers-reduced-motion: reduce)").matches && a.closest(".row");
      if (row) { row.classList.add("leaving"); return setTimeout(() => doAction("done", a.dataset.id, a), 160); }
      return doAction(a.dataset.act, a.dataset.id, a);
    }
    const f = t.closest("[data-filter]");
    if (f) { feedFilter[f.dataset.filter] = f.dataset.val; syncFeedUrl(); return rerender(); }
    const af = t.closest("[data-actf]");
    if (af) { actFilter = af.dataset.actf; rerender(); const b = document.querySelector(`[data-actf="${actFilter}"]`); if (b) b.focus(); return; }
    const s = t.closest("[data-search]");
    if (s) { $("#q").value = s.dataset.search; location.hash = "#/search/" + encodeURIComponent(s.dataset.search); return; }
    const d = t.closest("[data-demo]");
    if (d) {
      closePops();
      if (d.dataset.demo === "error") { sessionStorage.setItem("wr_fail", "1"); route(); }
      else { localStorage.removeItem(KEY); S = { ov: {}, log: [] }; feedFilter = { src: "all", status: "open", pri: "all", ...COLF0 }; sessionStorage.removeItem("wr_fail"); if (location.hash.startsWith("#/feed")) history.replaceState(null, "", "#/feed"); route(); toast("Demo data reset"); }
    }
  });
  document.addEventListener("keydown", (e) => {
    if (!$("#modal").hidden) {
      if (e.key === "Escape") return closeModal();
      if (e.key === "Tab") return trapFocus(e);
    }
    if (e.key === "Escape") hideTip();
    if (e.key === "Escape" && $("#toast").classList.contains("show")) return hideToast();
    const typing = /INPUT|TEXTAREA/.test(document.activeElement.tagName);
    if (e.key === "/" && !typing) { e.preventDefault(); openSearch(); }
  });
  $("#q").addEventListener("input", (e) => {
    const q = e.target.value;
    const target = "#/search/" + encodeURIComponent(q);
    if (location.hash.startsWith("#/search")) { history.replaceState(null, "", target); route(); }
    else location.hash = target;
  });
  window.addEventListener("hashchange", () => {
    route(); window.scrollTo(0, 0);
    // Move focus to the new page so keyboard and screen-reader users start at its top (not while typing a search)
    if (!location.hash.startsWith("#/search")) { showSearch(false); $("#q").value = ""; }
    if (document.activeElement !== $("#q")) $("#view").focus({ preventScroll: true });
  });

  // ---------- Breadcrumbs: where am I, one click back to any level ----------
  function crumbs(trail) {
    return `<nav class="crumbs" aria-label="Breadcrumb"><ol>${trail.map(([label, href], k) =>
      k === trail.length - 1 ? `<li aria-current="page">${esc(label)}</li>` : `<li><a href="${href}">${esc(label)}</a></li>`).join("")}</ol></nav>`;
  }
  function trailFor(page, arg) {
    const home = ["Home", "#/dashboard"];
    if (page === "feed") {
      const st = { blocked: "Blocked", snoozed: "Snoozed", done: "Done", all: "All items" }[feedFilter.status];
      return st ? [home, ["Priority Feed", "#/feed"], [st]] : [home, ["Priority Feed"]];
    }
    if (page === "item") return [home, ["Priority Feed", "#/feed"], [decode(arg)]];
    if (page === "team") return [home, ["Team"]];
    if (page === "activity") return [home, ["Activity"]];
    if (page === "states") return [home, ["System messages"]];
    if (page === "search") return arg ? [home, ["Search", "#/search"], [`"${decode(arg)}"`]] : [home, ["Search"]];
    return [home, ["Today's brief"]];
  }

  // ---------- Notifications panel (bell, top right) ----------
  let notifRead = sessionStorage.getItem("wr_notif_read") === "1";
  function notifications() {
    const items = allItems();
    const n = [];
    items.filter((i) => isActive(i) && i.mentionsMe).slice(0, 2).forEach((i) => {
      const last = i.thread[i.thread.length - 1];
      n.push({ h: last.agoH, kind: "mention", html: `<b>${esc(last.who.split(" (")[0])}</b> mentioned you on <a href="#/item/${i.id}">${i.id}</a>` });
    });
    items.filter((i) => isActive(i) && i.blocked).sort((a, b) => a.blocked.sinceH - b.blocked.sinceH).slice(0, 2).forEach((i) => {
      const p = person(i.owner);
      n.push({ h: i.blocked.sinceH, kind: "blocked", html: `<b>${esc(p ? p.name : "Someone")}</b> is blocked on <a href="#/item/${i.id}">${i.id}</a>` });
    });
    D.events.slice(0, 2).forEach((e) => n.push({ h: e.agoH, kind: "event", html: `${SRC[e.source]}: ${esc(e.text)}` }));
    return n.sort((a, b) => a.h - b.h);
  }
  const NOTE_ICON = {
    mention: `<svg viewBox="0 0 16 16" aria-hidden="true"><circle cx="8" cy="8" r="8" fill="currentColor" opacity=".14"/><path d="M10.5 8a2.5 2.5 0 1 1-1-2v2.6c0 .8 1.5.9 1.5-.6a3.5 3.5 0 1 0-1.4 2.8" fill="none" stroke="currentColor" stroke-width="1.3" stroke-linecap="round"/></svg>`,
    blocked: `<svg viewBox="0 0 16 16" aria-hidden="true"><circle cx="8" cy="8" r="8" fill="currentColor" opacity=".14"/><circle cx="8" cy="8" r="3.6" fill="none" stroke="currentColor" stroke-width="1.4"/><path d="M5.5 10.5l5-5" stroke="currentColor" stroke-width="1.4"/></svg>`,
    event: `<svg viewBox="0 0 16 16" aria-hidden="true"><circle cx="8" cy="8" r="8" fill="currentColor" opacity=".14"/><circle cx="8" cy="8" r="2.2" fill="currentColor"/></svg>`
  };
  function renderNotif() {
    const list = notifications();
    $("#bellDot").textContent = notifRead ? "" : list.length;
    $("#bellBtn").setAttribute("aria-label", notifRead ? "Notifications" : `Notifications, ${list.length} new`);
    const ok = `<svg viewBox="0 0 16 16" aria-hidden="true"><circle cx="8" cy="8" r="7" fill="currentColor"/><path d="M4.8 8.3l2.1 2.1 4.3-4.6" stroke="#fff" stroke-width="1.8" fill="none" stroke-linecap="round" stroke-linejoin="round"/></svg>`;
    $("#notifPanel").innerHTML = `<div class="panel-head"><b>Notifications</b>${notifRead ? "" : `<button type="button" class="link-btn" data-notif="read">Mark all as read</button>`}</div>
      <ul class="notes">${list.map((x) => `<li class="${x.kind}${notifRead ? "" : " unread"}">${NOTE_ICON[x.kind]}<span>${x.html}<small>${ago(x.h)}</small></span></li>`).join("")}</ul>
      <div class="panel-head sub-head"><b>Connected sources</b><span class="meta">mock data</span></div>
      <ul class="conn">${["Slack", "Jira", "GitHub", "Email"].map((s) => `<li>${ok}<span>${s}</span><small>synced 2m ago</small></li>`).join("")}</ul>`;
  }

  // ---------- Account: sign in / sign out (demo only, no real accounts) ----------
  const signedIn = () => localStorage.getItem("wr_signed_out") !== "1";
  function renderAcct() {
    const m = D && D.manager;
    if (!signedIn() || !m) { $("#acct").innerHTML = `<button type="button" class="btn primary sm" data-account="signin">Sign in</button>`; return; }
    $("#acct").innerHTML = `<button type="button" class="me-btn" id="acctBtn" aria-expanded="false" aria-controls="acctPanel" aria-label="Account: ${esc(m.name)}" title="${esc(m.name)}">${avatar(m)}<span class="me-txt"><b>${esc(m.name)}</b><small>${esc(m.role)}</small></span><svg class="me-chev" viewBox="0 0 12 12" aria-hidden="true"><path d="M3 7.5l3-3 3 3" fill="none" stroke="currentColor" stroke-width="1.5"/></svg></button>
      <div class="panel acct-panel up" id="acctPanel" hidden><div class="acct-who">${avatar(m, true)}<span><b>${esc(m.name)}</b><small>${esc(m.role)}</small></span></div>
      <div class="menu-label">Demo tools</div>
      <button type="button" class="menu-item sub" data-demo="error">Simulate data error</button>
      <button type="button" class="menu-item sub" data-demo="reset">Reset demo data</button>
      <button type="button" class="menu-item" data-account="signout">Sign out</button></div>`;
  }
  function renderSignIn() {
    return `<div class="signin"><div class="signin-card">
      <svg class="signin-logo" viewBox="0 0 32 32" aria-hidden="true"><rect width="32" height="32" rx="8" fill="#0F7179"/><circle cx="16" cy="16" r="10" fill="none" stroke="#fff" stroke-opacity=".35" stroke-width="1.5"/><circle cx="16" cy="16" r="5.5" fill="none" stroke="#fff" stroke-opacity=".55" stroke-width="1.5"/><path d="M16 16V6a10 10 0 0 1 9.6 7.2Z" fill="#fff" fill-opacity=".22"/><path d="M16 16l9.6-2.8" stroke="#fff" stroke-width="2" stroke-linecap="round"/><circle cx="16" cy="16" r="1.8" fill="#fff"/><circle cx="21.2" cy="9.6" r="2.3" fill="#FDB022"/></svg>
      <h1>Sign in to WorkRadar</h1>
      <p class="muted">One morning view of Slack, Jira, GitHub and Email.</p>
      <button type="button" class="btn primary wide" data-account="signin">Continue with Slack</button>
      <button type="button" class="btn wide" data-account="signin">Continue with Google</button>
      <p class="meta">Demo only: no real account or password is used. Either button signs you in as Shubham Yerpude.</p>
    </div></div>`;
  }
  function closePops(except) {
    [["#bellBtn", "#notifPanel"], ["#acctBtn", "#acctPanel"]].forEach(([b, p]) => {
      if (b === except || !$(p)) return;
      $(p).hidden = true; if ($(b)) $(b).setAttribute("aria-expanded", "false");
    });
  }
  function togglePop(b, p) {
    const open = $(p).hidden;
    closePops(b);
    $(p).hidden = !open; $(b).setAttribute("aria-expanded", String(open));
    if (open) { const f = $(p).querySelector("a, button"); if (f) f.focus(); }
  }
  document.addEventListener("click", (e) => {
    const t = e.target;
    if (t.closest("#bellBtn")) return togglePop("#bellBtn", "#notifPanel");
    if (t.closest("#acctBtn")) return togglePop("#acctBtn", "#acctPanel");
    if (t.closest("[data-notif]")) { notifRead = true; sessionStorage.setItem("wr_notif_read", "1"); renderNotif(); return $("#bellBtn").focus(); }
    const acc = t.closest("[data-account]");
    if (acc) {
      if (acc.dataset.account === "signout") localStorage.setItem("wr_signed_out", "1");
      else localStorage.removeItem("wr_signed_out");
      closePops(); renderAcct(); route();
      return toast(acc.dataset.account === "signout" ? "Signed out" : "Signed in as Shubham Yerpude");
    }
    if (!t.closest(".pop")) closePops();
    if (t.closest(".notes a")) closePops();
  });
  document.addEventListener("keydown", (e) => {
    if (e.key !== "Escape") return;
    const openP = !$("#notifPanel").hidden ? "#bellBtn" : $("#acctPanel") && !$("#acctPanel").hidden ? "#acctBtn" : null;
    if (openP) { closePops(); $(openP).focus(); }
  });

  // ---------- Ask WorkRadar: a small assistant that answers from today's data ----------
  // Rule-based on purpose (no AI keys in this demo): it matches the question to a topic and builds the answer from the mock data.
  const ASK_SUGGEST = ["Summarise my brief", "Who is blocked?", "What is due today?", "How is release 4.2?", "What is Priya working on?"];
  let askLog = [];
  function answer(qRaw) {
    const q = qRaw.toLowerCase();
    const items = allItems(), open = items.filter(isActive), b = morningBrief(items);
    const link = (i) => `<a href="#/item/${i.id}">${i.id}</a> ${esc(i.title)}`;
    const list = (arr) => `<ul>${arr.map((i) => `<li>${link(i)}</li>`).join("")}</ul>`;
    const p = D.team.find((m) => q.includes(m.name.split(" ")[0].toLowerCase()));
    const idm = q.match(/\b([a-z]{2,4}-\d{2,4})\b/i);
    if (idm) {
      const it = items.find((i) => i.id.toLowerCase() === idm[1].toLowerCase());
      if (!it) return `I couldn't find ${esc(idm[1].toUpperCase())} in today's data.`;
      return `${link(it)}: score ${it.score} (${LEVEL_NAME[level(it.score)]}). ${esc(itemSummary(it).next.text)}`;
    }
    if (p) {
      const mine = open.filter((i) => i.owner === p.id);
      if (!mine.length) return `${esc(p.name)} has no open items right now.`;
      const bl = mine.filter((i) => i.blocked);
      return `${esc(p.name)} (${esc(p.role)}) has ${mine.length} open item${mine.length === 1 ? "" : "s"}${bl.length ? `, ${bl.length} blocked on ${esc(bl[0].blocked.by)}` : ""}:${list(mine)}`;
    }
    if (/block|stuck|wait/.test(q)) {
      if (!b.blocked.length) return "Nobody is blocked right now.";
      return `${b.blocked.length} items are blocked. Longest wait first:<ul>${b.blocked.slice().sort((x, y) => y.blocked.sinceH - x.blocked.sinceH).map((i) => `<li><b>${esc((person(i.owner) || {}).name || "Unassigned")}</b>, ${fmtDur(i.blocked.sinceH)}, waiting on ${esc(i.blocked.by)} (<a href="#/item/${i.id}">${i.id}</a>)</li>`).join("")}</ul>`;
    }
    if (/due|today|deadline/.test(q)) {
      const due = open.filter((i) => i.dueH != null && i.dueH <= 24).sort((x, y) => x.dueH - y.dueH);
      return due.length ? `${due.length} items are due in the next 24 hours. Soonest first:<ul>${due.map((i) => `<li>${link(i)}, in ${fmtDur(i.dueH)}</li>`).join("")}</ul>` : "Nothing is due in the next 24 hours.";
    }
    if (/release|4\.2|ship/.test(q)) {
      const rel = open.filter((i) => i.release);
      const p1 = rel.filter((i) => i.severity === "P1").length;
      return `Release 4.2 has ${rel.length} open items${p1 ? `, ${p1} of them P1` : ""}. ${rel.filter((i) => i.blocked).length} are blocked.${list(rel)}`;
    }
    if (/done|closed|finish/.test(q)) return b.doneToday.length ? `${b.doneToday.length} items were closed today:${list(b.doneToday)}` : "Nothing has been closed today yet.";
    if (/top|first|priorit|urgent|important|need/.test(q)) return `Start with these ${Math.min(3, b.need.length)}:${list(b.need.slice(0, 3))}`;
    if (/summar|brief|overview|status|today/.test(q) || q.trim().length < 3) {
      return `<b>${esc(b.head)}</b> ${esc(b.deck)}<ul>${b.bullets.slice(0, 4).map((x) => `<li>${x.html}</li>`).join("")}</ul>`;
    }
    return `I can answer about today's brief, blocked people, due dates, release 4.2, a teammate's work or a ticket ID like PAY-482. Try one of the suggestions below.`;
  }
  function renderAsk() {
    $("#askLog").innerHTML = askLog.map((m) => `<div class="msg ${m.who}">${m.html}</div>`).join("") ||
      `<div class="msg bot">Hi Shubham. Ask me about today's work. I answer from your Slack, Jira, GitHub and Email items.</div>`;
    $("#askLog").scrollTop = 1e6;
  }
  function ask(q) {
    if (!q.trim()) return;
    askLog.push({ who: "me", html: esc(q) }, { who: "bot", html: answer(q) });
    renderAsk();
  }
  const askWrap = document.createElement("div");
  askWrap.className = "ask";
  askWrap.innerHTML = `<button type="button" class="ask-fab" id="askBtn" aria-expanded="false" aria-controls="askPanel"><svg viewBox="0 0 24 24" aria-hidden="true" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M12 3l1.8 4.6L18.5 9.4l-4.7 1.8L12 16l-1.8-4.8L5.5 9.4l4.7-1.8Z"/><path d="M19 15l.8 2 2 .8-2 .8-.8 2-.8-2-2-.8 2-.8Z"/></svg><span>Ask WorkRadar</span></button>
    <section class="ask-panel" id="askPanel" aria-label="Ask WorkRadar" hidden>
      <header><b>Ask WorkRadar</b><button type="button" class="link-btn" data-ask-close aria-label="Close assistant">Close</button></header>
      <div class="ask-log" id="askLog" role="log" aria-live="polite"></div>
      <div class="ask-sugg">${ASK_SUGGEST.map((s) => `<button type="button" data-ask="${esc(s)}">${esc(s)}</button>`).join("")}</div>
      <form class="ask-form" id="askForm"><label class="sr-only" for="askInput">Your question</label><input id="askInput" autocomplete="off" placeholder="Ask about today's work"><button class="btn primary sm" type="submit">Ask</button></form>
      <p class="ask-note">Answers come from rules over today's mock data, not a live AI model.</p>
    </section>`;
  document.body.appendChild(askWrap);
  function toggleAsk(open) {
    $("#askPanel").hidden = !open; $("#askBtn").setAttribute("aria-expanded", String(open));
    if (open) { renderAsk(); $("#askInput").focus(); } else $("#askBtn").focus();
  }
  document.addEventListener("click", (e) => {
    if (e.target.closest("#askBtn")) return toggleAsk($("#askPanel").hidden);
    if (e.target.closest("[data-ask-close]")) return toggleAsk(false);
    const s = e.target.closest("[data-ask]"); if (s) return ask(s.dataset.ask);
  });
  $("#askForm").addEventListener("submit", (e) => { e.preventDefault(); ask($("#askInput").value); $("#askInput").value = ""; });
  $("#askPanel").addEventListener("keydown", (e) => { if (e.key === "Escape") { e.stopPropagation(); toggleAsk(false); } });

  // ---------- Feed: list or board view, and the source dropdown ----------
  document.addEventListener("click", (e) => {
    const v = e.target.closest("[data-view]");
    if (v) { feedView = v.dataset.view; try { localStorage.setItem("wr_view2", feedView); } catch (err) {} rerender(); }
  });
  document.addEventListener("change", (e) => {
    if (e.target.id === "srcSelect") { feedFilter.src = e.target.value; syncFeedUrl(); rerender(); $("#srcSelect").focus(); }
  });

  // Column slicers: tick boxes keep the slicer open so several values can be picked; typing in Item filters as you go
  document.addEventListener("change", (e) => {
    const cb = e.target.closest("[data-colf-key]");
    if (!cb) return;
    const key = cb.dataset.colfKey;
    const vals = [...document.querySelectorAll(`[data-colf-key="${key}"]:checked`)].map((x) => x.value);
    feedFilter[key] = vals.length ? vals.join(",") : "all";
    openColf = key; syncFeedUrl(); rerender();
    const again = document.querySelector(`[data-colf-key="${key}"][value="${cb.value}"]`); if (again) again.focus();
  });
  document.addEventListener("input", (e) => {
    if (e.target.id !== "colQ") return;
    feedFilter.q = e.target.value; syncFeedUrl(); rerender();
    const q = $("#colQ"); if (q) { q.focus(); q.setSelectionRange(q.value.length, q.value.length); }
  });
  document.addEventListener("click", (e) => {
    const c = e.target.closest("[data-colf-clear]");
    if (c) { feedFilter[c.dataset.colfClear] = "all"; openColf = null; syncFeedUrl(); return rerender(); }
    if (!e.target.closest(".colf")) { openColf = null; document.querySelectorAll("details.colf[open]").forEach((d) => d.removeAttribute("open")); }
  });
  document.addEventListener("toggle", (e) => {
    const d = e.target;
    if (!d.matches || !d.matches("details.colf")) return;
    if (d.open) { openColf = d.dataset.colf; document.querySelectorAll("details.colf[open]").forEach((x) => { if (x !== d) x.removeAttribute("open"); }); }
    else if (openColf === d.dataset.colf) openColf = null;
  }, true);
  document.addEventListener("keydown", (e) => {
    if (e.key !== "Escape") return;
    const d = document.querySelector("details.colf[open]");
    if (d) { d.removeAttribute("open"); openColf = null; d.querySelector("summary").focus(); }
  });

  // Search is an icon beside the bell. It (or "/") opens the box; the box closes when empty and left, or with Esc
  function showSearch(open) {
    document.querySelector(".topbar").classList.toggle("searching", open);
    $("#searchBtn").setAttribute("aria-expanded", String(open));
  }
  function openSearch() { showSearch(true); $("#q").focus(); $("#q").select(); }
  $("#searchBtn").addEventListener("click", openSearch);
  $("#q").addEventListener("blur", () => { if (!location.hash.startsWith("#/search")) showSearch(false); });
  $("#q").addEventListener("keydown", (e) => {
    if (e.key !== "Escape" || location.hash.startsWith("#/search")) return;
    showSearch(false); $("#searchBtn").focus();
  });

  // ---------- Collapsible sidebar: remembers the choice between visits ----------
  function paintSideBtn() {
    const c = document.documentElement.getAttribute("data-side") === "collapsed";
    const b = $("#sideBtn");
    b.setAttribute("aria-expanded", String(!c));
    b.setAttribute("aria-label", c ? "Expand menu" : "Collapse menu");
    b.title = c ? "Expand menu" : "Collapse menu";
  }
  $("#sideBtn").addEventListener("click", () => {
    const c = document.documentElement.getAttribute("data-side") !== "collapsed";
    if (c) document.documentElement.setAttribute("data-side", "collapsed"); else document.documentElement.removeAttribute("data-side");
    try { localStorage.setItem("wr_side", c ? "collapsed" : "open"); } catch (e) {}
    paintSideBtn();
  });
  paintSideBtn();

  // ---------- Day / night switch ----------
  function paintThemeBtn() {
    const dark = document.documentElement.getAttribute("data-theme") === "dark";
    document.querySelector('meta[name="theme-color"]').setAttribute("content", dark ? "#0F1117" : "#F9FAFB");
    const b = $("#themeBtn");
    b.title = dark ? "Night mode is on" : "Night mode is off";
    b.setAttribute("aria-checked", String(dark));
  }
  document.addEventListener("click", (e) => {
    if (!e.target.closest("#themeBtn")) return;
    const next = document.documentElement.getAttribute("data-theme") === "dark" ? "light" : "dark";
    document.documentElement.setAttribute("data-theme", next);
    try { localStorage.setItem("wr_theme", next); } catch (e) {}
    paintThemeBtn();
  });
  paintThemeBtn();

  // ---------- Start ----------
  function start() {
    D = window.WR_DATA || null;
    $("#topDate").textContent = new Date().toLocaleDateString([], { weekday: "long", day: "numeric", month: "long", year: "numeric" });
    if (D) {
      const m = D.manager;
      renderAcct();
    }
    $("#view").innerHTML = renderLoading();
    setTimeout(route, 350); // brief loading state, as if fetching from the tools
  }
  start();
})();
