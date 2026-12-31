// The judges' 90 seconds: four beats on the real page, for somebody who never met him.
// The server keeps the beat and the seat; this draws them. His fixed lines live here, for both sides.
export const JUDGE = {
  start: "You're the chef. You just fed forty people. What did YOU eat?",
  four: "Dinner time, and you forgot again! What's in the fridge? Gimme two things.",
  fridge: "What's in the fridge? Gimme two things.",
  rid: "Go on. Try and get ridda me.",
  bye: "I make sure you eat. You feed everybody else, I feed you.",
};
export const READY = { 1: ["Two forkfuls of my kid's spaghetti", "Nothing"], 3: ["Cheddar and crackers"] };
// His written answers to the ready ones. BITE is what the check says next, EAT the same as an order.
export const SAID = {
  [READY[1][0]]: "Two forkfuls? That ain't lunch, that's shopliftin'. BITE. Now.",
  [READY[1][1]]: "Forty plates out, none in. You're fired. EAT, you're hired back.",
  [READY[3][0]]: "Cheddar on a cracker. First one's yours. I'll watch the grill.",
};
export const HOW = {
  1: "Hold and talk, type, or tap one.",
  2: "You forgot again.",
  3: "Tap it, or tell him yours.",
  4: "Now try to get rid of him.",
};

/** Never ordered, never been back: the one who is offered the way in. */
export const isNew = (state, met = false) => !met && !!state && !state.profile && !state.check?.lines?.length && !state.yesterday && (state.days || 1) <= 1;

const PICTURE_MS = 4500;
const LOOK_MS = 3600; // long enough to see what his answer did before the last card
const CLOCK_MS = 800;
const EASE = "cubic-bezier(.32, .72, 0, 1)";

/**
 * app: { post, apply, show, unlock, ding, order, tell, clock(hhmm), calm, state(), fresh(), keep() }
 */
export function createTour(app) {
  const $ = (id) => document.getElementById(id);
  const el = { meet: $("gc-meet"), tour: $("gc-tour"), how: $("gc-how"), ready: $("gc-ready"), jump: $("gc-jump"), skip: $("gc-skipbeat"),
    picture: $("gc-picture"), body: $("gc-picture-body"), end: $("gc-end"), line: $("gc-end-line"), keep: $("gc-keepit"), again: $("gc-again") };
  const body = document.body;
  // The address alone starts nothing: only a demo under way goes on, at the same beat, after a reload.
  const AT = "gc-demo";
  const under = (value) => {
    try {
      if (value === undefined) return sessionStorage.getItem(AT) === "1";
      if (value) sessionStorage.setItem(AT, "1");
      else sessionStorage.removeItem(AT);
    } catch {}
    return false;
  };
  const asked = new URLSearchParams(location.search).has("judge");
  if (!asked) under(false);
  let on = asked && under();
  let beat = 0;
  let dead = false; // the demo was asked for and the kitchen never answered
  let waiting = 0; // the picture's and the last card's timers
  let carding = 0;
  const MET_HIM = "gc-toured"; // kept him once: not offered again
  const met = () => { try { return localStorage.getItem(MET_HIM) === "1"; } catch { return false; } };

  function chips() {
    el.ready.replaceChildren(...(READY[beat] ?? []).map((words) =>
      Object.assign(document.createElement("button"), { type: "button", className: "gc-answer", textContent: words })));
    el.jump.hidden = beat !== 2;
    if (beat !== 2) return;
    el.ready.append(el.jump);
  }

  function hidePicture() {
    clearTimeout(waiting);
    if (el.picture.hidden) return;
    el.picture.classList.remove("gc-down");
    waiting = setTimeout(() => { el.picture.hidden = true; }, 320);
  }
  function showPicture(picture) {
    clearTimeout(waiting);
    el.body.textContent = picture.body;
    el.picture.hidden = false;
    void el.picture.offsetWidth; // from off the top, every time
    el.picture.classList.add("gc-down");
    waiting = setTimeout(hidePicture, PICTURE_MS);
  }

  function card(wait) {
    clearTimeout(carding);
    carding = setTimeout(() => {
      el.line.textContent = JUDGE.bye;
      el.end.hidden = false;
      el.keep.focus({ preventScroll: true });
    }, wait);
  }

  /** Whatever the server says the beat is. */
  function paint(state) {
    const offered = !on && isNew(state, met());
    body.classList.toggle("gc-new", offered);
    el.meet.hidden = !offered;
    const next = state?.judge?.beat;
    if (!on || !next || next === beat) return;
    const first = !beat;
    beat = next;
    draw();
    if (beat < 5) { clearTimeout(carding); el.end.hidden = true; }
    else card(first ? 0 : LOOK_MS);
  }

  function draw() {
    el.tour.hidden = !on;
    el.how.textContent = HOW[beat] ?? "";
    el.tour.querySelectorAll("[data-punch]").forEach((dot) => {
      const n = Number(dot.dataset.punch);
      dot.classList.toggle("gc-punched", n < beat);
      dot.classList.toggle("gc-now", n === beat);
      if (n === beat) dot.setAttribute("aria-current", "step");
      else dot.removeAttribute("aria-current");
    });
    el.skip.hidden = beat > 4;
    chips();
  }

  /** The first tap answers on screen before the kitchen does. */
  function enter(what) {
    on = true;
    under(true);
    body.classList.add("gc-touring");
    body.classList.remove("gc-new");
    el.meet.hidden = true;
    el.end.hidden = true;
    hidePicture();
    clearTimeout(carding);
    beat = 1;
    draw();
    app.show(JUDGE.start);
    dead = true;
    return app.order(async () => {
      beat = 0;
      const out = await app.post("/api/judge", { do: what });
      dead = false;
      app.fresh();
      app.apply(out.state, out.mood);
      app.show(out.say, out.speech);
    });
  }

  /** From the welcome or from «Meet Billy»: the address says the demo is on, and it starts from the top. */
  function start() {
    const url = new URL(location.href);
    url.searchParams.set("judge", "");
    history.replaceState(null, "", url);
    return enter("again");
  }
  el.meet.addEventListener("click", () => { app.unlock(); start(); });
  el.again.addEventListener("click", () => { app.unlock(); enter("again"); });
  el.keep.addEventListener("click", () => {
    app.keep();
    under(false);
    try { localStorage.setItem(MET_HIM, "1"); } catch {}
    const url = new URL(location.href);
    url.searchParams.delete("judge");
    location.replace(url);
  });
  el.ready.addEventListener("click", (e) => {
    const chip = e.target.closest(".gc-answer");
    if (!chip) return;
    app.unlock();
    hidePicture();
    app.tell(chip.textContent);
  });
  el.jump.addEventListener("click", () => {
    app.unlock();
    app.order(async () => {
      const from = app.state()?.clock;
      const out = await app.post("/api/judge", { do: "four" });
      app.ding();
      app.apply(out.state, out.mood);
      run(from, out.state.clock);
      app.ring();
      app.show(out.say, out.speech);
      showPicture(out.picture);
    });
  });
  el.skip.addEventListener("click", () => {
    app.unlock();
    hidePicture();
    if (dead) return void enter("again");
    app.order(async () => {
      const out = await app.post("/api/judge", { do: "skip" });
      app.apply(out.state, out.mood);
      if (out.say) app.show(out.say, out.speech);
    });
  });
  el.picture.addEventListener("click", hidePicture);

  /** The hands go round: the minutes between, shown in a blink. */
  function run(from, to) {
    const minutes = (hhmm) => Number(hhmm.slice(0, 2)) * 60 + Number(hhmm.slice(3));
    if (!from || app.calm.matches) return;
    const start = minutes(from), end = minutes(to);
    if (!(end > start)) return;
    let began = 0;
    const tick = (ms) => {
      began ||= ms;
      const part = Math.min(1, (ms - began) / CLOCK_MS);
      const at = Math.round((start + (end - start) * part) / 5) * 5;
      app.clock(part === 1 ? to : `${String(Math.floor(at / 60)).padStart(2, "0")}:${String(at % 60).padStart(2, "0")}`);
      if (part < 1) requestAnimationFrame(tick);
    };
    requestAnimationFrame(tick);
  }

  body.classList.toggle("gc-touring", on);
  if (on) { beat = 1; draw(); beat = 0; }
  return {
    get on() { return on; },
    start,
    paint,
    busy(off) { for (const b of [el.jump, el.skip, el.meet, el.again, ...el.ready.children]) b.disabled = off; },
    /** A reload, or the address itself: the same beat as before. */
    async open() {
      const out = await app.post("/api/judge", { do: "open" }, true);
      app.apply(out.state, out.mood);
      if (out.say) app.show(out.say, out.speech);
    },
  };
}
