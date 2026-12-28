// The guest check: state in, HTML out. No DOM here, so it can be tested.

export const esc = (v) =>
  String(v ?? "").replace(/[&<>"']/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" })[c]);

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
      redone: !!old && old.kcal !== l.kcal,
    };
  });
  if (!mine) return { rows, totals: state.check.totals };
  const totals = { kcal: 0, protein: 0, carbs: 0, fat: 0 };
  for (const l of lines) for (const k of Object.keys(totals)) totals[k] += l[k] ?? 0;
  return { rows, totals, seat: mine };
}

const macros = (o) => [["Protein", o.protein], ["Carbs", o.carbs], ["Fat", o.fat]];
const spans = (list) => list.map(([name, g]) => `<span class="gc-g">${name} ${esc(g)}g</span>`).join("");
// A line leaves a macro of nothing off; the foot shows all three, or none when there is nothing at all.
const grams = (o) => spans(macros(o).filter(([, g]) => g > 0));
const footGrams = (o) => (macros(o).some(([, g]) => g > 0) ? spans(macros(o)) : "");

export const amount = (kcal) =>
  kcal == null ? "?" : kcal === 0 ? "next to nothing" : `about ${esc(kcal)}`;

function rowHTML(r) {
  const was = !r.was ? "" : `<s class="gc-was"><span>${esc(r.was)}</span></s>`;
  const cls = ["gc-line", r.fresh && "gc-fresh", r.redone && "gc-redone"].filter(Boolean).join(" ");
  return `<li class="${cls}" data-id="${esc(r.id)}" tabindex="0" role="button" aria-haspopup="dialog">
<div class="gc-item"><span class="gc-what">${esc(r.what)}</span><span class="gc-num">${was}<b${r.kcal == null ? ' title="No number yet" aria-label="no number yet"' : ""}>${amount(r.kcal)}</b></span></div>
<div class="gc-sub"><time>${esc(r.at)}</time>${r.who ? `<span>${esc(r.who)}</span>` : ""}${r.table ? `<span class="gc-place">${esc(r.table)}</span>` : ""}${grams(r)}</div>
</li>`;
}

export function checkHTML(model, { open = false } = {}) {
  const head = `<header class="gc-head"><h2>Guest check</h2><span>calories are rough</span></header>`;
  const foot = `<p class="gc-due">Amount due: somebody set the table</p>`;
  if (!model.rows.length)
    return `${head}<p class="gc-empty">${model.seat ? `Nothing on ${esc(model.seat)}'s check.` : "Nothing on the check."} Say what you're about to eat.</p>${foot}`;
  const t = model.totals;
  // With a "?" on the check the total is only part of it, and says so.
  const unknown = model.rows.filter((r) => r.kcal == null).length;
  const sum = unknown === model.rows.length ? "?" : amount(t.kcal);
  const soFar = unknown && sum !== "?" ? "So far, without the\u00a0?" : "So far";
  // Protein, carbs and fat wait behind a tap on the total; the rough number is always up.
  const grams = footGrams(t);
  const row = `<span class="gc-item"><span>${soFar}</span><b>${sum}</b></span>`;
  const total = grams
    ? `<button type="button" class="gc-total gc-more" aria-expanded="${open}">${row}<span class="gc-sub">${grams}</span><span class="gc-hint">Protein, carbs, fat</span></button>`
    : `<div class="gc-total">${row}</div>`;
  return `${head}<ol class="gc-lines">${model.rows.map(rowHTML).join("")}</ol>
${total}${foot}`;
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
  rows: [{ id: "sample", at: "", who: "", what: "Cereal over the sink", kcal: 250, was: null, protein: 0, carbs: 0, fat: 0 }],
  totals: { kcal: 250, protein: 0, carbs: 0, fat: 0 },
};

const day = (date) => {
  const d = new Date(`${date}T12:00:00Z`);
  return Number.isNaN(d.getTime()) ? String(date ?? "")
    : new Intl.DateTimeFormat("en-US", { weekday: "short", month: "short", day: "numeric", timeZone: "UTC" }).format(d);
};

/** A tapped line: half, double, other words, who ate it, off the check. */
export function lineSheetHTML(line, people = []) {
  const off = line.kcal == null ? " disabled" : "";
  const who = people.length < 2 ? "" : `<p class="gc-label">Who ate it</p><div class="gc-row">${people.map((n) =>
    `<button type="button" data-who="${esc(n)}" aria-pressed="${n === line.who}">${esc(n)}</button>`).join("")}</div>`;
  const how = line.counted && line.kcal != null ? `<p class="gc-counted">${esc(line.counted)}</p>` : "";
  return `<h2 id="gc-sheet-title">${esc(line.what)} <span>${amount(line.kcal)}</span></h2>
${how}<div class="gc-row"><button type="button" data-factor="0.5"${off}>Half</button><button type="button" data-factor="2"${off}>Double</button></div>
<form class="gc-words" autocomplete="off"><input name="words" type="text" maxlength="200" enterkeyhint="done" aria-label="Change the words" value="${esc(line.what)}"><button type="submit">Change</button></form>
${who}<button type="button" class="gc-off-check" data-do="remove">Take it off</button>
<button type="button" data-do="close">Close</button>`;
}

/** Yesterday's carbon copy: every line ticked, untick what's different. */
export function copySheetHTML(yesterday) {
  const rows = (yesterday?.lines ?? []).map((l) => `<li><label class="gc-tick">
<input type="checkbox" value="${esc(l.id)}" checked><span>${esc(l.what)}</span><b>${amount(l.kcal)}</b></label></li>`).join("");
  return `<h2 id="gc-sheet-title">Yesterday's copy</h2><ul class="gc-ticks">${rows}</ul>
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
    .map((l) => `<li><span>${esc(l.what)}</span><b>${amount(l.kcal)}</b></li>`).join("")}</ul></li>`;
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
