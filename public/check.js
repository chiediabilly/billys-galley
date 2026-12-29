// The guest check: state in, HTML out. No DOM here, so it can be tested.

export const esc = (v) =>
  String(v ?? "").replace(/[&<>"']/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" })[c]);

/** Every hour on the page is written like the clock on the wall. */
export function clockLabel(hhmm) {
  if (!hhmm) return "";
  const [h, m] = hhmm.split(":").map(Number);
  return `${h % 12 || 12}:${String(m).padStart(2, "0")} ${h < 12 ? "AM" : "PM"}`;
}

/** What to draw, and what changed since the last paint. */
export function checkModel(state, prev, seat = null) {
  const names = (state.profile?.table ?? []).map((p) => (p.kind === "me" ? state.profile.name || p.name : p.name));
  // One person's placemat: their lines and their own total. A name no longer there shows everybody.
  const mine = names.length > 1 && names.includes(seat) ? seat : null;
  const many = (state.profile?.table?.length ?? 0) > 1;
  const before = prev && new Map(prev.check.lines.map((l) => [l.id, l]));
  const lines = mine ? state.check.lines.filter((l) => l.who === mine) : state.check.lines;
  const rows = lines.map((l) => {
    const old = before?.get(l.id);
    return {
      ...l,
      who: many && !mine ? l.who : "",
      fresh: !!before && !old,
      redone: !!old && (old.what !== l.what || old.rev !== l.rev),
    };
  });
  // The tally, the word for the day and what is missing are the customer's own, on nobody else's placemat.
  const own = !mine || mine === state.profile?.name;
  const tally = (own && state.tally) || null;
  const drawn = !!prev && !!tally && tally.strokes > (prev.tally?.strokes ?? 0);
  return { rows, tally, drawn, missing: (own && state.missing) || null, ...(mine ? { seat: mine } : {}) };
}

/** Pencil strokes, one for each time they fed themselves, the fifth struck across the four. */
function strokesHTML(n, drawn) {
  const groups = [];
  for (let i = 0; i < n; i += 5) {
    const marks = Array.from({ length: Math.min(5, n - i) }, (_, k) => {
      const cls = [k === 4 && "gc-slash", drawn && i + k === n - 1 && "gc-new"].filter(Boolean).join(" ");
      return `<i${cls ? ` class="${cls}"` : ""}></i>`;
    });
    groups.push(`<span class="gc-five">${marks.join("")}</span>`);
  }
  return `<span class="gc-strokes" role="img" aria-label="Fed ${n} ${n === 1 ? "time" : "times"} today">${groups.join("")}</span>`;
}

function tallyHTML(model) {
  const t = model.tally;
  const missing = model.missing ? `<p class="gc-missing">Missin': ${esc(model.missing)}</p>` : "";
  if (!t || (!t.strokes && !t.word)) return missing;
  return `<div class="gc-tally">${t.strokes ? strokesHTML(t.strokes, model.drawn) : ""}${t.word ? `<b class="gc-word">${esc(t.word)}</b>` : ""}</div>${missing}`;
}

function rowHTML(r) {
  const was = !r.wasWhat ? "" : `<s class="gc-was">${esc(r.wasWhat)}</s> `;
  const cls = ["gc-line", r.fresh && "gc-fresh", r.redone && "gc-redone"].filter(Boolean).join(" ");
  return `<li class="${cls}" data-id="${esc(r.id)}" tabindex="0" role="button" aria-haspopup="dialog">
<div class="gc-item">${was}<span class="gc-what">${esc(r.what)}</span></div>
<time class="gc-at">${esc(clockLabel(r.at))}</time>${r.who || r.table ? `
<div class="gc-sub">${r.who ? `<span>${esc(r.who)}</span>` : ""}${r.table ? `<span class="gc-place">${esc(r.table)}</span>` : ""}</div>` : ""}
</li>`;
}

export function checkHTML(model) {
  const head = `<header class="gc-head"><h2>Guest check</h2></header>`;
  const foot = `<p class="gc-due">Amount due: somebody set the table</p>`;
  if (!model.rows.length)
    return `${head}<p class="gc-empty">${model.seat ? `Nothing on ${esc(model.seat)}'s check.` : "Nothing on the check."} Say what you're about to eat.</p>${tallyHTML(model)}${foot}`;
  return `${head}<ol class="gc-lines">${model.rows.map(rowHTML).join("")}</ol>
${tallyHTML(model)}${foot}`;
}

/** How much of today is in, for the coffee pot. Nothing when the kitchen does not say, or on somebody else's placemat. */
export function potModel(state, seat = null) {
  const p = state?.progress;
  if (!p || !Number.isFinite(p.part) || (seat && state.profile && seat !== state.profile.name)) return null;
  return { part: Math.min(1, Math.max(0, p.part)), word: String(p.word ?? ""), left: (p.left ?? []).filter(Boolean).slice(0, 3) };
}
/** The slip under the pot: what is still owed today, in his pencil. */
export function leftHTML(pot) {
  if (pot.left.length) return `<h2>Still to eat today</h2><ul>${pot.left.map((f) => `<li>${esc(f)}</li>`).join("")}</ul>`;
  return `<p>${pot.part >= 1 ? "Nothin' left. You're covered." : "Ask me what's left."}</p>`;
}

/** A placemat tab per person, only when more than one is at the table. Names only: nobody is compared. */
export function placematsHTML(people, seat) {
  if (people.length < 2) return "";
  const tab = (name, label) =>
    `<button type="button" data-seat="${esc(name)}" aria-pressed="${name === (seat ?? "")}">${esc(label)}</button>`;
  return tab("", "Everybody") + people.map((n) => tab(n, n)).join("");
}

/** The check he is already writing when a stranger walks in. Nobody's: it never reaches the server. */
export const SAMPLE = {
  rows: [{ id: "sample", at: "", who: "", what: "Cereal over the sink" }],
  tally: { strokes: 1, word: "Somethin' in the tank" }, drawn: false, missing: null,
};

const day = (date) => {
  const d = new Date(`${date}T12:00:00Z`);
  return Number.isNaN(d.getTime()) ? String(date ?? "")
    : new Intl.DateTimeFormat("en-US", { weekday: "short", month: "short", day: "numeric", timeZone: "UTC" }).format(d);
};

/** A tapped line: half, double, other words, who ate it, off the check. */
export function lineSheetHTML(line, people = []) {
  const off = line.unknown ? " disabled" : "";
  const who = people.length < 2 ? "" : `<p class="gc-label">Who ate it</p><div class="gc-row">${people.map((n) =>
    `<button type="button" data-who="${esc(n)}" aria-pressed="${n === line.who}">${esc(n)}</button>`).join("")}</div>`;
  return `<h2 id="gc-sheet-title">${esc(line.what)}</h2>
<div class="gc-row"><button type="button" data-factor="0.5"${off}>Half</button><button type="button" data-factor="2"${off}>Double</button></div>
<form class="gc-words" autocomplete="off"><input name="words" type="text" maxlength="200" enterkeyhint="done" aria-label="Change the words" value="${esc(line.what)}"><button type="submit">Change</button></form>
${who}<button type="button" class="gc-off-check" data-do="remove">Take it off</button>
<button type="button" data-do="close">Close</button>`;
}

const minutesOf = (hhmm) => { const [h, m] = String(hhmm ?? "").split(":").map(Number); return h * 60 + m; };
const SOON = 60; // breakfast an hour from now is this breakfast

/** Yesterday's carbon copy: what was eaten by about this hour is ticked, the rest of the day waits unticked. */
export function copySheetHTML(yesterday, clock) {
  const later = (l) => minutesOf(l.at) > minutesOf(clock) + SOON; // no hour on either: ticked, as it always was
  const rows = (lines, on) => `<ul class="gc-ticks">${lines.map((l) => `<li><label class="gc-tick">
<input type="checkbox" value="${esc(l.id)}"${on ? " checked" : ""}><span>${esc(l.what)}</span></label></li>`).join("")}</ul>`;
  const all = yesterday?.lines ?? [];
  const now = all.filter((l) => !later(l)), rest = all.filter(later);
  return `<h2 id="gc-sheet-title">Yesterday's copy</h2>${now.length ? rows(now, true) : ""}${rest.length ? `<p class="gc-label">Later today</p>${rows(rest, false)}` : ""}
<button type="button" class="gc-big" data-do="copy">Copy it</button>
<button type="button" class="gc-shut-sheet" data-do="close">Close</button>`;
}

/** Tonight's special: who is eating it. Alone at the table there is nothing to pick. */
export function claimSheetHTML(dinner, people = []) {
  const many = people.length > 1;
  const rows = !many ? "" : `<ul class="gc-ticks">${people.map((n) => `<li><label class="gc-tick">
<input type="checkbox" value="${esc(n)}"><span>${esc(n)}</span></label></li>`).join("")}</ul>
<button type="button" data-do="everybody">Everybody</button>`;
  return `<h2 id="gc-sheet-title">${esc(dinner.plate)} <span>${many ? "Who's eating?" : ""}</span></h2>${rows}
<button type="button" class="gc-big" data-do="claim">${many ? "Put it on the check" : "I'm eating it"}</button>
<button type="button" class="gc-shut-sheet" data-do="close">Close</button>`;
}

/** Everything he kept: one little check a day. */
export function chestHTML(chest) {
  const days = chest?.days ?? [];
  if (!days.length) return "";
  const card = (d, i) => `<li class="gc-old" style="--i:${Math.min(i, 6)}"><h3>${esc(day(d.date))}</h3><ul>${(d.lines ?? [])
    .map((l) => `<li><span>${esc(l.what)}</span></li>`).join("")}</ul></li>`;
  return `<div class="gc-trunk" aria-hidden="true"><i></i><b></b></div>
<h2 id="gc-chest-title">He kept them.</h2><p>Every check you ever had.</p>
<ol class="gc-fan">${days.map(card).join("")}</ol>
<button type="button" class="gc-shut">Shut the chest</button>`;
}

/** The recipe: what to buy for this table, then the steps. */
export function recipeSheetHTML(dinner) {
  const card = dinner.card;
  return `<h2 id="gc-sheet-title">${esc(dinner.plate)} <span>${esc(card.minutes)} min · for ${esc(card.for)}</span></h2>
<div class="gc-recipe"><h3>What you need</h3><ul>${card.buy.map((b) => `<li>${esc(b)}</li>`).join("")}</ul>
<h3>Do this</h3><ol>${card.steps.map((s) => `<li>${esc(s)}</li>`).join("")}</ol></div>
<button type="button" class="gc-big" data-do="eat">I'm eating it</button>
<button type="button" class="gc-shut-sheet" data-do="close">Close</button>`;
}

export function dinnerHTML(dinner, prev) {
  if (!dinner) return "";
  const changed = !!prev && prev.plate !== dinner.plate;
  const swing = changed || prev === undefined ? " gc-swing" : "";
  if (dinner.card) return `<article class="gc-ticket gc-cook${swing}">
<button type="button" class="gc-open-recipe" data-do="recipe" aria-haspopup="dialog">
<span class="gc-kicker">Tonight</span>
${dinner.crossed ? `<span class="gc-crossed"><s>${esc(dinner.crossed)}</s></span>` : ""}
<span class="gc-plate">${esc(dinner.plate)} <span>for ${esc(dinner.for)}</span></span>
${dinner.because ? `<span class="gc-because">${esc(dinner.because)}</span>` : ""}
${dinner.pull ? `<span class="gc-pull">Pull this now: <b>${esc(dinner.pull)}</b></span>` : ""}
<span class="gc-claim">Shopping and steps</span></button>
<button type="button" class="gc-eat" data-do="eat" aria-haspopup="dialog">I'm eating it</button>
</article>`;
  return `<article class="gc-ticket${swing}" tabindex="0" role="button" aria-haspopup="dialog">
<h2>Tonight</h2>
${dinner.crossed ? `<p class="gc-crossed"><s>${esc(dinner.crossed)}</s></p>` : ""}
<p class="gc-plate">${esc(dinner.plate)} <span>for ${esc(dinner.for)}</span></p>
${dinner.pull ? `<p class="gc-pull">Out of the freezer now: <b>${esc(dinner.pull)}</b></p>` : ""}
${dinner.because ? `<p class="gc-because">${esc(dinner.because)}</p>` : ""}
<p class="gc-claim">Tap when you're eating it</p>
</article>`;
}
