// The guest check: state in, HTML out. No DOM here, so it can be tested.

export const esc = (v) =>
  String(v ?? "").replace(/[&<>"']/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" })[c]);

/** What to draw, and what changed since the last paint. */
export function checkModel(state, prev) {
  const many = (state.profile?.table?.length ?? 0) > 1;
  const before = prev && new Map(prev.check.lines.map((l) => [l.id, l]));
  const rows = state.check.lines.map((l) => {
    const old = before?.get(l.id);
    return {
      ...l,
      who: many ? l.who : "",
      fresh: !!before && !old,
      redone: !!old && old.kcal !== l.kcal,
    };
  });
  return { rows, totals: state.check.totals };
}

const macros = (o) => [["Protein", o.protein], ["Carbs", o.carbs], ["Fat", o.fat]];
const spans = (list) => list.map(([name, g]) => `<span>${name} ${esc(g)}g</span>`).join("");
// A line leaves a macro of nothing off; the foot shows all three, or none when there is nothing at all.
const grams = (o) => spans(macros(o).filter(([, g]) => g > 0));
const footGrams = (o) => (macros(o).some(([, g]) => g > 0) ? spans(macros(o)) : "");

export const amount = (kcal) =>
  kcal == null ? "?" : kcal === 0 ? "next to nothing" : `about ${esc(kcal)}`;

function rowHTML(r) {
  const was = !r.was ? "" : `<s class="gc-was"><span>${esc(r.was)}</span></s>`;
  const cls = ["gc-line", r.fresh && "gc-fresh", r.redone && "gc-redone"].filter(Boolean).join(" ");
  return `<li class="${cls}" data-id="${esc(r.id)}">
<div class="gc-item"><span class="gc-what">${esc(r.what)}</span><span class="gc-num">${was}<b${r.kcal == null ? ' title="No number yet" aria-label="no number yet"' : ""}>${amount(r.kcal)}</b></span></div>
<div class="gc-sub"><time>${esc(r.at)}</time>${r.who ? `<span>${esc(r.who)}</span>` : ""}${grams(r)}</div>
</li>`;
}

export function checkHTML(model) {
  const head = `<header class="gc-head"><h2>Guest check</h2><span>calories are rough</span></header>`;
  const foot = `<p class="gc-due">Amount due: somebody set the table</p>`;
  if (!model.rows.length)
    return `${head}<p class="gc-empty">Nothing on the check. Say what you're about to eat.</p>${foot}`;
  const t = model.totals;
  // With a "?" on the check the total is only part of it, and says so.
  const unknown = model.rows.filter((r) => r.kcal == null).length;
  const sum = unknown === model.rows.length ? "?" : amount(t.kcal);
  const soFar = unknown && sum !== "?" ? "So far, without the\u00a0?" : "So far";
  return `${head}<ol class="gc-lines">${model.rows.map(rowHTML).join("")}</ol>
<div class="gc-total"><div class="gc-item"><span>${soFar}</span><b>${sum}</b></div>
<div class="gc-sub">${footGrams(t)}</div></div>${foot}`;
}

export function dinnerHTML(dinner, prev) {
  if (!dinner) return "";
  const changed = !!prev && prev.plate !== dinner.plate;
  return `<article class="gc-ticket${changed || prev === undefined ? " gc-swing" : ""}">
<h2>Tonight</h2>
${dinner.crossed ? `<p class="gc-crossed"><s>${esc(dinner.crossed)}</s></p>` : ""}
<p class="gc-plate">${esc(dinner.plate)} <span>for ${esc(dinner.for)}</span></p>
${dinner.pull ? `<p class="gc-pull">Out of the freezer now: <b>${esc(dinner.pull)}</b></p>` : ""}
${dinner.because ? `<p class="gc-because">${esc(dinner.because)}</p>` : ""}
</article>`;
}
