// The counter: hold and talk, or type. Ties Billy (billy.js) and setup (setup.js) to the server.
// Both of those may be missing; the counter works without them.
import { quicken, PACE, DEEP } from "./voice.js";
import { checkModel, checkHTML, dinnerHTML, chestHTML, copySheetHTML, clockLabel, lineSheetHTML, claimSheetHTML, recipeSheetHTML, placematsHTML, potModel, leftHTML } from "./check.js";
import { showSign, forgetSign, tellAllergy } from "./sign.js";
import { createTour } from "./judge.js";
import { createLoud } from "./loud.js";
import { showWelcome } from "./welcome.js";

export const MAX_MS = 14500; // the server refuses more than 15 s
const MIN_MS = 350;
const SLIDE_PX = 80;
const AWAY_MS = 30000;
const LATE_MS = 8000; // a voice this late gets a silent mouth instead
const THINK_MS = 2100; // one round of his thinking move

export function pickMime(supported) {
  return ["audio/mp4", "audio/webm;codecs=opus", "audio/webm"].find(supported) ?? "";
}
/** Loudness of one analyser frame (bytes centered on 128), 0 to 1. */
export function level(bytes) {
  let sum = 0;
  for (const b of bytes) sum += ((b - 128) / 128) ** 2;
  return Math.min(1, Math.sqrt(sum / bytes.length) * 3.2);
}
export function holdVerdict(ms, slid) {
  if (slid > SLIDE_PX) return "cancel";
  return ms < MIN_MS ? "short" : "send";
}
export const QUIET_MS = 1200;
/** Hands-free: fed each loudness with its time, true once somebody has spoken and then stopped. */
export function quietEar() {
  let floor = 1;
  let spoke = null;
  return (loudness, ms) => {
    floor = Math.min(floor, loudness);
    if (loudness > Math.min(0.35, Math.max(0.08, floor * 2 + 0.02))) spoke = ms;
    return spoke !== null && ms - spoke >= QUIET_MS;
  };
}
export const isTap = (ms, slid) => ms < MIN_MS && slid <= SLIDE_PX;
export function hintFor(state) {
  if (state?.dinner) return "Or type: nah, burgers";
  if (state?.check?.lines?.length) return "Or type: nah, half of that";
  return "Or type: two eggs and toast";
}
/** Which of the buttons under his bubble stand, for what the server says is open. */
export const nudgeButtons = (nudge) => (nudge?.off ? ["back"] : nudge?.buttons ?? []);
/** What he says when the page opens. The server sends fridgeLine only on a day that is covered: then he asks for nothing. */
export const openerFor = (state) => (state.nudge?.off ? "Aye, Chef." : state.nudge?.say
  ?? (state.fridgeLine ? "You're fed. Don't touch anything, I just wiped it." : state.profile ? "What are you eating? Don't say nothing." : "What're you having?"));
export { clockLabel };

const EDGE = 10; // over his words, and between them and his hat
const CHECK_PX = 96, SLIVER_PX = 44, SHORT_PX = 12; // what the check keeps, and keeps when there is nothing else left to give
/**
 * Who gets how much of the room between the header and the dock. The words always get what they need; the check
 * gives way first, then he gets smaller, and beside his words if that leaves him bigger. Never hidden, never covered.
 * base: the stage as the screen sizes it · room: stage and check together, 0 where the check is not under him
 * over, side: the height of the words above him, and beside him · low: the part of side that runs under both
 * column: the tallest he can be in the side column · short: a short phone, he always stands beside
 */
export function stagePlan({ base, room, over, side, low = 0, column, short }) {
  const upTo = (need, keep) => (room ? Math.max(base, Math.min(need, room - keep)) : base);
  const words = side + EDGE;
  const beside = { side: true, stage: upTo(words, short ? SHORT_PX : SLIVER_PX) };
  beside.him = Math.min(column, beside.stage - EDGE - low);
  if (short) return { ...beside, cut: words > beside.stage };
  const full = base * 0.74, least = full * 0.6;
  let stage = upTo(over + EDGE + full, CHECK_PX);
  if (stage - over - EDGE < least) stage = upTo(over + EDGE + least, SLIVER_PX);
  const him = Math.min(full, stage - over - EDGE);
  if (him < Math.min(150, full) && beside.him > him) return { ...beside, cut: words > beside.stage };
  return { side: false, stage, him: Math.max(0, him), cut: over + EDGE > stage };
}

export const BUG_TITLE = "BILLY: when did you eat?";

/** What to show about messages on this device. An iPhone only takes them from the home-screen icon. */
export function pushOffer({ supported, ios, home, permission, on }) {
  if (ios && !home) return "home";
  if (!supported) return "none";
  if (permission === "denied") return "denied";
  return on && permission === "granted" ? "on" : "offer";
}
export const PUSH_LINES = {
  offer: "Yell at me when I forget",
  home: "To get yelled at, add me to your home screen first: Share, then Add to Home Screen.",
  phone: "Messages are blocked. Turn them back on in Settings, Notifications, Billy.",
  computer: "Messages are blocked. Turn them back on in your browser's settings for this site.",
  on: "He messages this device when you forget to eat.",
};

/** A newcomer, for the welcome screen: nobody at the table, nothing on the check now or yesterday, never let in. */
// Somebody who is already ordering has no use for a screen laid over their check.
export const firstVisit = (state, met, ordering) => !met && !ordering && !state?.profile && !state?.check?.lines?.length && !state?.yesterday;
/** A table with only the allergies known: what the one short sheet saves. */
export function quickProfile(allergies, tz = Intl.DateTimeFormat().resolvedOptions().timeZone || "UTC") {
  return {
    name: "pal", table: [{ name: "pal", kind: "me", nevers: [] }], plates: [], allergies, nevers: [],
    loud: "loud", checkAfterHours: 4, dinnerAt: "16:00", tz,
  };
}
/** His pencil: 1 is new, 0 a stub. Shorter every visit day, a stub by the seventh. */
export const pencilFor = (days) => 1 - Math.min(6, Math.max(1, days || 1) - 1) / 6;

async function boot() {
  const $ = (id) => document.getElementById(id);
  const el = {
    clock: $("gc-clock"), billy: $("gc-billy"), bubble: $("gc-bubble"), say: $("gc-say"), heard: $("gc-heard"),
    paper: $("gc-check"), rail: $("gc-rail"), scroll: $("gc-scroll"), hold: $("gc-hold"), holdText: $("gc-hold-text"),
    form: $("gc-form"), input: $("gc-input"), send: $("gc-send"), lunch: $("gc-lunch"), four: $("gc-four"),
    table: $("gc-table"), overlay: $("gc-setup"), host: $("gc-setup-host"), skip: $("gc-skip"), brass: $("gc-brass"),
    chest: $("gc-chest"), fridge: $("gc-fridge"),
    carbon: $("gc-carbon"), free: $("gc-free"), mats: $("gc-mats"), undo: $("gc-undo"), sheet: $("gc-sheet"), card: $("gc-card"),
    nudge: $("gc-nudge"), later: $("gc-back"), stage: $("gc-stage"), ding: $("gc-ding"), bug: $("gc-bug"), pushLine: $("gc-pushline"), sign: document.querySelector(".gc-sign"),
    talk: document.querySelector(".gc-talk"), pot: $("gc-pot"), potWord: $("gc-potword"), left: $("gc-left"),
  };
  const calm = window.matchMedia("(prefers-reduced-motion: reduce)");
  let state = null;
  let busy = false;
  let tour = null; // the judges' 90 seconds (judge.js)

  /* ---------- Billy ---------- */
  let billy = { setMood() {}, setMouth() {}, act() {} };
  let moves = [];
  const billyReady = import("./billy.js")
    .then(({ createBilly, ACTS }) => {
      el.billy.replaceChildren();
      billy = createBilly(el.billy);
      moves = ACTS ?? [];
      if (state) billy.setMood(state.mood);
    })
    .catch(() => {});
  /** A new move if this Billy has it; otherwise the old one, or nothing. */
  const play = (name, instead) => {
    const move = moves.includes(name) ? name : instead;
    if (move) billy.act(move);
  };

  /* ---------- sound: iPhone plays nothing until a finger has unlocked it ---------- */
  let ctx = null;
  let playing = null;
  let lastSpeech = null;
  const loud = createLoud(); // heard even with the ring switch off
  function unlock() {
    loud.tap();
    const AC = window.AudioContext || window.webkitAudioContext;
    if (!AC) return;
    if (!ctx) {
      ctx = new AC();
      ctx.onstatechange = () => { if (ctx.state !== "running") loud.lost(); };
      const s = ctx.createBufferSource();
      s.buffer = ctx.createBuffer(1, 1, 22050);
      s.connect(ctx.destination);
      s.start(0);
    }
    if (ctx.state !== "running") ctx.resume().catch(() => {});
  }
  function hush() {
    if (!playing) return;
    const p = playing;
    playing = null;
    loud.quiet();
    cancelAnimationFrame(p.raf);
    clearInterval(p.timer);
    try { p.src?.stop(); } catch {}
    billy.setMouth(0);
  }
  /** No sound to measure (silent line, audio blocked): flap the mouth for about as long as the line. */
  function mime(text) {
    hush();
    const end = Date.now() + Math.min(5000, 45 * text.length);
    const p = (playing = {});
    p.timer = setInterval(() => {
      if (Date.now() > end) return hush();
      billy.setMouth(Math.random() * 0.8);
    }, 110);
  }
  let saying = 0; // a line still being decoded when something else happens is never started
  async function speak(text, speech) {
    const mine = ++saying;
    el.ding.hidden = true;
    if (!speech) {
      timed();
      return mime(text);
    }
    loud.heard();
    if (ctx && ctx.state !== "running")
      await Promise.race([ctx.resume().catch(() => {}), new Promise((done) => setTimeout(done, 250))]);
    if (mine !== saying) return;
    // The browser will not play until a finger says so: the words are up, the bell plays them.
    if (!ctx || ctx.state !== "running") {
      el.ding.hidden = false;
      fitSay();
      timed();
      return mime(text);
    }
    try {
      const bytes = Uint8Array.from(atob(speech), (c) => c.charCodeAt(0));
      const buffer = await new Promise((ok, no) => ctx.decodeAudioData(bytes.buffer, ok, no)?.catch(() => {}));
      if (mine !== saying) return;
      hush();
      const src = ctx.createBufferSource();
      const analyser = ctx.createAnalyser();
      analyser.fftSize = 512;
      const frame = new Uint8Array(analyser.fftSize);
      const fast = quicken(buffer.getChannelData(0), buffer.sampleRate, PACE / DEEP);
      src.buffer = ctx.createBuffer(1, fast.length, buffer.sampleRate);
      src.buffer.getChannelData(0).set(fast);
      src.playbackRate.value = DEEP;
      src.connect(analyser);
      analyser.connect(ctx.destination);
      const p = (playing = { src });
      const listen = () => {
        analyser.getByteTimeDomainData(frame);
        billy.setMouth(level(frame));
        p.raf = requestAnimationFrame(listen);
      };
      src.onended = () => playing === p && hush();
      loud.speaking();
      src.start();
      timed(true);
      listen();
    } catch {
      timed();
      mime(text);
    }
  }

  /* ---------- words first, then his voice ---------- */
  let pondering = null; // the voice still on its way
  let lines = 0; // which line is in the bubble
  function stopPondering() {
    if (!pondering) return;
    clearInterval(pondering.loop);
    clearTimeout(pondering.timer);
    pondering = null;
    billy.act("rest");
  }
  /** Something else is happening: nothing he was about to say may talk over it. */
  function silence() {
    saying++;
    stopPondering();
    hush();
    timed();
  }
  function ponder(text, ticket) {
    const mine = (pondering = { line: lines, late: false });
    const think = () => billy.act("think", { still: true });
    billy.setMouth(0);
    think();
    mine.loop = setInterval(think, THINK_MS);
    mine.timer = setTimeout(() => {
      stopPondering();
      mine.late = true;
      timed();
      mime(text);
    }, LATE_MS);
    api(`/api/voice?t=${ticket}`).then((got) => got.speech, () => null).then((speech) => {
      if (mine.line === lines) lastSpeech = speech; // still on screen: a tap on the bubble plays it
      if (pondering !== mine) return;
      stopPondering();
      speak(text, speech);
    });
  }

  /* ---------- how long he took ---------- */
  let timing = null; // the turn under way
  let report = ""; // the last one, sent along with the next request
  /** The turn's figures are complete, or as complete as they will get. An unanswered turn is not one. */
  function timed(sounded) {
    if (timing?.words == null) return;
    report = `${timing.kind},${timing.words},${sounded ? Math.round(performance.now() - timing.at) : ""}`;
    timing = null;
  }
  function startClock(kind, from = performance.now()) {
    timed();
    timing = tour?.on ? null : { kind, from, words: null };
  }
  function wordsUp() {
    if (!timing || timing.words != null) return;
    timing.at = performance.now();
    timing.words = Math.round(timing.at - timing.from);
  }
  /* ---------- him and his words: both whole, whatever else is up ---------- */
  const wideRoom = window.matchMedia("(min-width: 62rem) and (min-height: 560px)");
  const shortRoom = window.matchMedia("(max-height: 700px)");
  function fitSay() {
    const style = el.stage.style;
    const px = (name, n) => (n == null ? style.removeProperty(name) : style.setProperty(name, `${Math.floor(n)}px`));
    for (const name of ["--gc-stage", "--gc-him", "--gc-words"]) px(name);
    el.stage.classList.remove("gc-side");
    el.say.classList.remove("gc-below");
    el.say.scrollTop = 0;
    const typing = document.body.classList.contains("gc-typing");
    const base = el.stage.clientHeight;
    const own = wideRoom.matches || typing; // the stage has its own place: nothing to take from the check
    const room = own ? 0 : base + el.scroll.clientHeight;
    const over = el.talk.offsetHeight;
    // The same words, narrower: measured where they would stand.
    el.stage.classList.add("gc-side");
    px("--gc-stage", 2000);
    const tall = (node) => (node.hidden ? 0 : node.offsetHeight + 6);
    const low = el.nudge.offsetHeight; // hidden is 0
    const plan = stagePlan({ base, room, over, low,
      side: el.bubble.offsetHeight + tall(el.ding) + low, column: el.billy.clientWidth / 0.9, short: shortRoom.matches && !wideRoom.matches });
    el.stage.classList.toggle("gc-side", plan.side);
    px("--gc-stage", own ? null : plan.stage);
    px("--gc-him", plan.side ? null : plan.him);
    if (plan.cut && !plan.side) px("--gc-words", plan.stage - EDGE);
    el.say.classList.toggle("gc-below", el.say.scrollHeight - el.say.clientHeight > 1);
    keepInView();
  }
  // The Judges plate, the tour's strip, a keyboard: whatever takes room, he is measured again.
  const around = new ResizeObserver(() => fitSay());
  for (const node of [document.querySelector(".gc-top"), document.querySelector(".gc-dock")]) around.observe(node);
  el.say.addEventListener("scroll", () => {
    if (el.say.scrollTop + el.say.clientHeight >= el.say.scrollHeight - 2) el.say.classList.remove("gc-below");
  });
  window.addEventListener("resize", fitSay);
  function show(say, speech, heard, ticket, waiting) {
    saying++;
    stopPondering();
    lines++;
    el.heard.textContent = heard ? `You said: ${heard}` : "";
    el.say.textContent = say;
    if (!waiting) fitSay(); // «Hang on...» keeps the room as it is: nothing jumps twice
    el.bubble.classList.remove("gc-pop");
    void el.bubble.offsetWidth;
    el.bubble.classList.add("gc-pop");
    lastSpeech = speech || null;
    if (!ticket) return void speak(say, speech);
    hush();
    ponder(say, ticket);
  }
  const again = () => {
    unlock();
    if (!pondering && el.say.textContent) speak(el.say.textContent, lastSpeech);
  };
  el.bubble.addEventListener("click", again);
  el.ding.addEventListener("click", again);

  /** Two strikes on the counter bell, made here so there is no file to load. */
  function ding() {
    if (!ctx || ctx.state !== "running") return;
    loud.speaking();
    setTimeout(() => playing?.src || loud.quiet(), 900); // a line that began meanwhile keeps it
    for (const start of [0, 0.22]) {
      for (const [hz, loud] of [[1760, 0.16], [2637, 0.07]]) {
        const osc = ctx.createOscillator();
        const gain = ctx.createGain();
        const t = ctx.currentTime + start;
        osc.frequency.value = hz;
        gain.gain.setValueAtTime(loud, t);
        gain.gain.exponentialRampToValueAtTime(0.001, t + 0.6);
        osc.connect(gain);
        gain.connect(ctx.destination);
        osc.start(t);
        osc.stop(t + 0.6);
      }
    }
  }

  /* ---------- flash ---------- */
  const move = (node, frames, ms) => { if (!calm.matches) node.animate?.(frames, { duration: ms, easing: "cubic-bezier(.23, 1, .32, 1)" }); };
  const flicker = () => {
    el.sign.classList.remove("gc-lit");
    void el.sign.offsetWidth;
    el.sign.classList.add("gc-lit");
  };
  let shownMood = null;
  function setMood(mood) {
    billy.setMood(mood);
    if (mood === "fired" && shownMood !== "fired")
    {
      move(el.stage, [0, -9, 8, -6, 4, -2, 0].map((x) => ({ transform: `translateX(${x}px)` })), 340);
      setTimeout(() => { if (shownMood === "fired" && !take && !busy) play("fan"); }, 2600);
    }
    shownMood = mood;
  }
  /** The paper feeds out of the slot in printer jerks, then swings to rest. */
  const feed = () => move(el.paper, [
    { transform: "translateY(-46px)", offset: 0 }, { transform: "translateY(-30px)", offset: 0.1 },
    { transform: "translateY(-30px)", offset: 0.16 }, { transform: "translateY(-13px)", offset: 0.26 },
    { transform: "translateY(-13px)", offset: 0.32 }, { transform: "translateY(0) rotate(0deg)", offset: 0.44 },
    { transform: "rotate(1.4deg)", offset: 0.6 }, { transform: "rotate(-.8deg)", offset: 0.76 },
    { transform: "rotate(.3deg)", offset: 0.89 }, { transform: "rotate(0deg)", offset: 1 },
  ], 900);
  /* ---------- paint ---------- */
  let painted = false;
  let follow = null; // the line that just changed: in view until a finger goes elsewhere
  function keepInView() {
    if (!follow?.isConnected) return;
    let top = 0;
    for (let at = follow; at && at !== el.scroll; at = at.offsetParent) top += at.offsetTop;
    const from = el.scroll.scrollTop + 20; // the printer's slot hangs over the first pixels
    if (top >= from && top + follow.offsetHeight <= el.scroll.scrollTop + el.scroll.clientHeight) return;
    el.scroll.scrollTo({ top: top - 28, behavior: calm.matches ? "auto" : "smooth" });
  }
  document.addEventListener("pointerdown", () => { follow = null; });
  const SEAT = "gc-seat";
  // In from the welcome; the demo's «Keep him» asks for the table next; a demo he was kept from.
  const WELCOMED = "gc-welcomed", SET_NEXT = "gc-set-next", TOURED = "gc-toured";
  const keep = {
    get: (k) => { try { return localStorage.getItem(k); } catch { return null; } },
    set: (k, v) => { try { v == null ? localStorage.removeItem(k) : localStorage.setItem(k, v); } catch {} },
  };
  let seat = keep.get(SEAT); // whose placemat is up; null is everybody
  function apply(next, mood) {
    const prev = state;
    state = next;
    const names = peopleNow();
    // Something written for somebody else: everybody's check, so it is seen.
    const elsewhere = prev && seat && next.check.lines.some((l) => l.who !== seat && !prev.check.lines.some((p) => p.id === l.id));
    if (seat && (elsewhere || !names.includes(seat))) sit(null);
    paintMats();
    const model = checkModel(next, prev, seat);
    el.paper.innerHTML = checkHTML(model);
    const dinnerChanged = JSON.stringify(prev?.dinner) !== JSON.stringify(next.dinner);
    if (dinnerChanged) el.rail.innerHTML = dinnerHTML(next.dinner, painted ? (prev?.dinner ?? undefined) : null);
    if (dinnerChanged) tellAllergy(el.rail);
    el.clock.textContent = clockLabel(next.clock);
    paintPot();
    paintSkip();
    el.input.placeholder = hintFor(next);
    el.table.hidden = !setup;
    el.carbon.hidden = !next.yesterday?.lines?.length;
    el.undo.hidden = !next.canUndo;
    paintNudge(next.nudge);
    billy.setPencil?.(pencilFor(next.days));
    setMood(mood || next.mood);
    paintHold();

    const changed = model.rows.find((r) => r.fresh || r.redone);
    const line = (id) => el.paper.querySelector(`[data-id="${CSS.escape(String(id))}"]`);
    if (changed) {
      if (changed.fresh) feed();
      if (changed.redone) play("patch", "write");
      else billy.act("write");
      follow = line(changed.id);
      keepInView();
    } else if (painted && dinnerChanged && next.dinner) {
      if (next.dinner.crossed && prev?.dinner) play("patch", "serve");
      else billy.act("serve");
      el.scroll.scrollTo({ top: 0, behavior: "smooth" });
    }
    painted = true;
    openChest(next.chest);
    tour?.paint(next);
    if (aheadFor !== undefined && !tour?.on && (next.fridgeLine ?? null) !== aheadFor) fetchAhead();
  }

  /* ---------- the coffee pot: how much of today is in, and what is left ---------- */
  const showLeft = (on) => { el.left.hidden = !on; el.pot.setAttribute("aria-expanded", String(on)); };
  function paintPot() {
    const pot = potModel(state, seat);
    showLeft(false);
    el.pot.hidden = !pot;
    if (!pot) return;
    el.pot.style.setProperty("--gc-part", pot.part);
    el.potWord.textContent = pot.word;
    el.pot.setAttribute("aria-label", `Today's food: ${pot.word || `${Math.round(pot.part * 10)} tenths`}. What's left`);
    el.left.innerHTML = leftHTML(pot);
  }
  el.pot.addEventListener("click", () => showLeft(el.left.hidden));
  // A finger anywhere else puts the slip away.
  document.addEventListener("pointerdown", (e) => { if (!e.target.closest("#gc-pot, #gc-left")) showLeft(false); });
  document.addEventListener("keydown", (e) => { if (e.key === "Escape") showLeft(false); });

  /* ---------- three answers when he yells ---------- */
  function paintNudge(nudge) {
    const names = nudgeButtons(nudge);
    for (const b of el.nudge.children) b.hidden = !names.includes(b.dataset.nudge);
    el.nudge.hidden = !names.length;
    const pencilled = !!nudge?.back && el.later.hidden;
    el.later.hidden = !nudge?.back;
    el.later.textContent = nudge?.back ? `Back at ${clockLabel(nudge.back)}` : "";
    // The first-visit notice can push the slip out of sight: bring it up.
    if (pencilled) el.scroll.scrollTo({ top: el.later.offsetTop - 20, behavior: "smooth" });
    el.sign.classList.toggle("gc-86", !!nudge?.off);
    if (nudge?.off) quiet(); // nothing he started stays in the tab's name
    fitSay();
  }
  el.nudge.addEventListener("click", async (e) => {
    const what = e.target.closest("[data-nudge]")?.dataset.nudge;
    if (!what || busy) return;
    unlock();
    closeSheet();
    await order(async () => {
      const out = await post("/api/nudge", { do: what });
      apply(out.state, out.mood);
      if (out.say) show(out.say, out.speech);
      if (out.ask) askBack();
    });
  });
  /** «What was it?»: the mic is right there; a keyboard is already under a Mac's hands. */
  const askBack = () => {
    if (window.matchMedia("(pointer: fine)").matches) setTimeout(() => el.input.focus({ preventScroll: true }), 0);
  };

  /* ---------- placemats ---------- */
  function sit(name) {
    seat = name || null;
    keep.set(SEAT, seat);
  }
  function paintMats() {
    el.mats.innerHTML = placematsHTML(peopleNow(), seat);
  }
  el.mats.addEventListener("click", (e) => {
    const tab = e.target.closest("[data-seat]");
    if (!tab) return;
    sit(tab.dataset.seat);
    paintMats();
    paintPot();
    el.paper.innerHTML = checkHTML(checkModel(state, state, seat));
  });

  /* ---------- a newcomer: the welcome, and nothing else to read ---------- */
  let welcome = null;
  const leaveWelcome = () => { welcome?.close(); welcome = null; };
  /** They are on the counter for good: the sign hangs there, and the welcome does not come back. */
  function letIn() {
    keep.set(WELCOMED, "1");
    show(openerFor(state));
    showSign();
  }
  function openWelcome() {
    welcome = showWelcome({
      onSet: () => { unlock(); openTable(letIn, true); leaveWelcome(); el.host.querySelector(".su-ask")?.focus({ preventScroll: true }); },
      onDemo: () => { unlock(); leaveWelcome(); tour.start(); },
    });
  }

  /* ---------- the chest ---------- */
  let opened = false;
  function openChest(chest) {
    if (opened || !chest?.days?.length) return;
    opened = true;
    el.chest.innerHTML = chestHTML(chest);
    el.chest.hidden = false;
    const shut = el.chest.querySelector(".gc-shut");
    shut.addEventListener("click", () => { el.chest.hidden = true; el.chest.replaceChildren(); });
    shut.focus({ preventScroll: true });
    el.chest.scrollTop = 0;
    // He keeps sending it until he hears it was seen. A server without that route answers 404: fine.
    fetch("/api/chest/seen", zoned({ method: "POST" })).catch(() => {});
  }
  document.addEventListener("keydown", (e) => { if (e.key === "Escape" && !el.chest.hidden) el.chest.querySelector(".gc-shut").click(); });

  /* ---------- server ---------- */
  // Every call says which time zone this is, so his clock is theirs before there is a profile.
  // The guided path has a seat of its own on the server: every call from it says so.
  const zoned = (options = {}) => {
    const took = report;
    report = "";
    return { ...options, headers: { ...options.headers, "x-zone": Intl.DateTimeFormat().resolvedOptions().timeZone || "",
      ...(tour?.on ? { "x-seat": "judge" } : {}), ...(took ? { "x-took": took } : {}) } };
  };
  // The first answer from the kitchen brings the cookie. A line sent before it waits, so it lands on the
  // same counter and the late answer cannot paint over it.
  let arrived;
  const firstAnswer = new Promise((done) => (arrived = done));
  // Until the kitchen has given a counter, one POST at a time: two firsts together would make two.
  let seated = false, queue = Promise.resolve();
  function oneAtATime(run) {
    if (seated) return run();
    const turn = queue.then(run);
    queue = turn.then(() => { seated = true; }, () => {});
    return turn;
  }
  async function api(path, options, first) {
    if (!first) await firstAnswer;
    return options?.method === "POST" ? oneAtATime(() => send(path, options)) : send(path, options);
  }
  async function send(path, options) {
    let res, data;
    try {
      res = await fetch(path, zoned(options));
      data = await res.json();
    } catch {
      throw { say: "The line to the kitchen is dead. Try that again." };
    }
    if (!res.ok) throw { say: data?.say || "Something's on fire back here. Try that again." };
    return data;
  }
  const post = (path, body, first) =>
    api(path, { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify(body ?? {}) }, first);

  function setBusy(on) {
    busy = on;
    document.body.classList.toggle("gc-busy", on);
    for (const b of [el.send, el.lunch, el.four, el.table, el.fridge, el.carbon, el.undo, ...el.nudge.children]) b.disabled = on;
    tour?.busy(on);
    paintHold();
  }
  /** One request at a time: a double tap never writes a line twice. */
  async function order(run) {
    if (busy) return false;
    dropOpen();
    setBusy(true);
    silence();
    setMood("taking");
    play("think");
    try {
      await run();
      return true;
    } catch (err) {
      setMood(state?.mood || "worried");
      show(err.say || "Something's on fire back here. Try that again.");
      return false;
    } finally {
      setBusy(false);
    }
  }
  async function talk(options, pending) {
    show(pending, null, "", null, true);
    // His voice is asked for apart, so the words do not wait for it. The tour keeps the old way.
    const out = await api("/api/talk", tour.on ? options : { ...options, headers: { ...options.headers, "x-voice": "apart" } });
    atDoor = false; // the kitchen knows now
    if (ahead && !ahead.speech) fetchAhead(); // somebody new has a counter now, so his voice can be bought
    apply(out.state, out.mood);
    wordsUp();
    show(out.say, out.speech, out.heard, out.voice);
    if (out.ask) askBack();
    if (out.open === "copy") openCopy();
    if (out.open === "recipe") openRecipe();
    // A dinner named before he ever asked: ask now, and the server drops it if it is not safe.
    if (out.state.dinner && !out.state.profile) setTimeout(() => askAllergies(), 900);
  }
  function bellArrived(bell) {
    atDoor = false;
    apply(bell.state, bell.mood);
    if (bell.quiet) return; // 86'd: the clock moved, he did not
    play("hat", "ring");
    show(bell.say, bell.speech);
  }

  /* ---------- the sheet: it grows from whatever was tapped ---------- */
  let back = null; // where the finger was, to hand focus back
  function closeSheet() {
    if (el.sheet.hidden) return;
    el.sheet.hidden = true;
    el.card.replaceChildren();
    back?.focus?.({ preventScroll: true });
  }
  function openSheet(html, from) {
    silence();
    dropOpen();
    back = from ?? null;
    el.card.innerHTML = html;
    el.sheet.hidden = false;
    const card = el.card.getBoundingClientRect();
    const tapped = from?.getBoundingClientRect();
    el.card.style.transformOrigin = tapped ? `50% ${Math.round(tapped.top + tapped.height / 2 - card.top)}px` : "50% 100%";
    // Never the text box first: the keyboard would jump up over the other choices.
    el.card.querySelector("button:not(:disabled)")?.focus({ preventScroll: true });
  }
  /** A tap that changes the check: the server answers with the words and the check. */
  function change(path, body, pending) {
    if (busy) return false;
    unlock();
    closeSheet();
    return order(async () => {
      if (pending) show(pending);
      const out = await post(path, body);
      apply(out.state, out.mood);
      show(out.say, out.speech);
    });
  }
  const openCopy = () => state?.yesterday?.lines?.length && openSheet(copySheetHTML(state.yesterday, state.clock), el.carbon);
  el.carbon.addEventListener("click", openCopy);
  /** Who can have eaten something: «me» goes by the name on the profile. */
  const peopleNow = () => (state?.profile?.table ?? []).map((s) => (s.kind === "me" ? state.profile.name || s.name : s.name));
  const openRecipe = () => state?.dinner?.card && openSheet(recipeSheetHTML(state.dinner), el.rail.querySelector(".gc-ticket"));
  function openClaim(e) {
    const ticket = e.target.closest(".gc-ticket");
    if (!ticket || !state?.dinner || busy) return false;
    // A ticket with a recipe: the slip opens it, its own button is for eating it.
    if (state.dinner.card && e.target.closest("[data-do]")?.dataset.do !== "eat") openRecipe();
    else openSheet(claimSheetHTML(state.dinner, peopleNow()), ticket);
    return true;
  }
  el.rail.addEventListener("click", openClaim);
  el.rail.addEventListener("keydown", (e) => {
    // Real buttons answer the keys by themselves.
    if (!e.target.closest("button") && (e.key === "Enter" || e.key === " ") && openClaim(e)) e.preventDefault();
  });
  let tapped = null; // the line the sheet is about
  function openLine(e) {
    const row = e.target.closest(".gc-line");
    const line = row && state?.check.lines.find((l) => String(l.id) === row.dataset.id);
    if (!line || busy) return false;
    tapped = line.id;
    openSheet(lineSheetHTML(line, peopleNow()), row);
    return true;
  }
  el.paper.addEventListener("click", openLine);
  el.paper.addEventListener("keydown", (e) => {
    if ((e.key === "Enter" || e.key === " ") && openLine(e)) e.preventDefault();
  });
  el.sheet.addEventListener("submit", (e) => {
    e.preventDefault();
    const words = new FormData(e.target).get("words").trim();
    const old = state.check.lines.find((l) => l.id === tapped)?.what;
    if (!words || words === old) return closeSheet();
    change("/api/line", { id: tapped, text: words }, "Hang on...");
  });
  el.undo.addEventListener("click", () => change("/api/undo"));
  el.sheet.addEventListener("click", (e) => {
    if (e.target === el.sheet) return closeSheet();
    const { factor, who } = e.target.closest("button")?.dataset ?? {};
    if (factor) change("/api/line", { id: tapped, factor: Number(factor) });
    if (who) change("/api/line", { id: tapped, who });
    const what = e.target.closest("[data-do]")?.dataset.do;
    if (what === "remove") change("/api/line", { id: tapped, remove: true });
    if (what === "close") closeSheet();
    if (what === "everybody") for (const box of el.card.querySelectorAll("input")) box.checked = true;
    if (what === "eat" && state.dinner) openSheet(claimSheetHTML(state.dinner, peopleNow()), el.rail.querySelector(".gc-ticket"));
    if (what === "claim") change("/api/claim", { who: [...el.card.querySelectorAll("input:checked")].map((i) => i.value) });
    if (what === "copy") change("/api/copy", { ids: [...el.card.querySelectorAll("input:checked")].map((i) => Number(i.value)) });
  });
  document.addEventListener("keydown", (e) => { if (e.key === "Escape") closeSheet(); });

  /* ---------- typing ---------- */
  const DRAFT = "gc-draft";
  const store = { get: () => { try { return localStorage.getItem(DRAFT); } catch { return ""; } },
                  set: (v) => { try { localStorage.setItem(DRAFT, v); } catch {} } };
  el.input.value ||= store.get() || ""; // typed before this ran: left alone
  el.input.addEventListener("input", () => {
    if (pondering) silence();
    store.set(el.input.value);
  });
  el.form.addEventListener("submit", async (e) => {
    e.preventDefault();
    unlock();
    const text = el.input.value.trim();
    if (!text || busy) return;
    el.input.blur();
    const ok = await tell(text);
    if (ok) { el.input.value = ""; store.set(""); }
  });
  el.send.disabled = false; // off until here, so an early Enter cannot reload the page

  /* ---------- the keyboard: his head and what he says, in what is left of the screen ---------- */
  const view = window.visualViewport;
  let tall = innerHeight;
  let wide = innerWidth;
  function fitKeyboard() {
    if (innerWidth !== wide) [wide, tall] = [innerWidth, innerHeight];
    const focused = document.activeElement === el.input;
    if (!focused) tall = Math.max(tall, innerHeight);
    // A keyboard takes far more than a browser's own bars ever do.
    const typing = focused && !!view && tall - view.height > 150;
    const root = document.documentElement.style;
    if (typing) {
      root.setProperty("--gc-seen", `${view.height}px`);
      root.setProperty("--gc-seen-top", `${view.offsetTop}px`);
    }
    document.body.classList.toggle("gc-roomy", typing && view.height > 440);
    if (document.body.classList.contains("gc-typing") === typing) return;
    document.body.classList.toggle("gc-typing", typing);
    fitSay();
  }
  view?.addEventListener("resize", fitKeyboard);
  view?.addEventListener("scroll", fitKeyboard);
  el.input.addEventListener("focus", fitKeyboard);
  el.input.addEventListener("blur", fitKeyboard);
  // The button stays under the finger: tapping it must not put the keyboard away first.
  el.send.addEventListener("pointerdown", (e) => e.preventDefault());

  /** A line of words to him, typed or tapped. */
  const tell = (text, kind = "type") => {
    if (!busy) startClock(kind);
    return order(() => talk({ method: "POST", headers: { "content-type": "application/json" },
      body: JSON.stringify({ text, ...(seat ? { who: seat } : {}), ...(atDoor && !tour.on ? { fridge: true } : {}) }) }, "Hang on..."));
  };

  /* ---------- the fridge: his question is on the phone already ---------- */
  let ahead = null; // his line, mood and voice, fetched once the shop is open
  let aheadFor; // the state's own fridge line it was fetched for, null for the usual one; undefined before the shop is open
  function fetchAhead() {
    const line = (aheadFor = state?.fridgeLine ?? null);
    return api("/api/fridge").then((got) => { if (got?.say && aheadFor === line) ahead = { ...got, line }; }).catch(() => {});
  }
  /** Fed for today: that is what he says at the fridge, and he waits for no foods. The customer's own placemat only. */
  function fedAtFridge(said) {
    const line = state.fridgeLine;
    atDoor = false;
    setMood("taking");
    wordsUp();
    if (ahead?.line === line) return show(line, ahead.speech, said);
    show(line, null, said); // the words now, his voice when it lands
    const mine = lines;
    fetchAhead().then(() => {
      if (mine !== lines || ahead?.line !== line || !ahead.speech) return;
      lastSpeech = ahead.speech;
      speak(line, lastSpeech);
    });
  }
  let atDoor = false; // said here; the kitchen is told with the next thing they say
  /** Somebody being slowed down gets more than the question: that one is the kitchen's to write. */
  function slows() {
    const mat = (state?.profile?.table ?? []).find((s) => (seat ? (s.kind === "me" ? state.profile.name || s.name : s.name) === seat : s.kind === "me"));
    return ["slow", "both"].includes(mat?.goal ?? (!seat || mat?.kind === "me" ? state?.goal : undefined));
  }
  el.fridge.addEventListener("click", () => {
    unlock();
    const said = "I'm at the fridge";
    const fed = !tour.on && state?.fridgeLine && (!seat || seat === state.profile?.name);
    if (!fed && (tour.on || !ahead || (!ahead.speech && state?.canTalk) || ahead.line || slows())) return tell(said, "fridge-asked");
    if (busy) return;
    dropOpen();
    closeSheet();
    silence();
    startClock("fridge");
    if (fed) return fedAtFridge(said);
    atDoor = true;
    setMood(ahead.mood);
    wordsUp();
    show(ahead.say, ahead.speech, said);
  });

  /* ---------- hold to talk ---------- */
  const canRecord = !!(navigator.mediaDevices?.getUserMedia && window.MediaRecorder);
  let take = null; // the press being held
  let micBlocked = false;
  const micOff = () => !canRecord || micBlocked || state?.canTalk === false;
  const FREE = "gc-free";
  let free = keep.get(FREE) === "1"; // one tap starts, he hears when you stop
  /** A tapped recording has no finger on it: anything else the customer does drops it. */
  function dropOpen() {
    if (take?.open) lift("cancel");
  }

  function paintHold(mode = take ? (take.recorder ? "live" : "wait") : "idle") {
    const off = micOff();
    el.hold.classList.toggle("gc-off", off);
    el.hold.classList.toggle("gc-live", mode === "live");
    el.hold.disabled = busy && !take;
    el.free.hidden = off;
    el.free.setAttribute("aria-checked", String(free));
    el.holdText.textContent =
      off ? "Type it below" :
      busy ? "He's on it" :
      mode === "live" ? (take.open ? "Listening. Tap to send" : take.slid > SLIDE_PX ? "Let go to drop it" : "Listening. Let go to send") :
      mode === "wait" ? "Getting the mic" : free ? "Tap and talk" : "Hold and talk";
  }

  async function press(y) {
    unlock();
    if (take?.open) return lift();
    if (busy || take) return;
    if (micOff()) return el.input.focus();
    silence();
    const mine = (take = { y, slid: 0, released: false, recorder: null, pressed: Date.now(), open: false, ear: 0 });
    paintHold();
    loud.mic();
    let stream;
    try {
      stream = await navigator.mediaDevices.getUserMedia({ audio: true });
    } catch {
      take = null;
      micBlocked = true;
      loud.micDone();
      paintHold();
      return show("No mic? Fine. Type it, I can read.");
    }
    const release = () => {
      clearInterval(mine.ear);
      stream.getTracks().forEach((t) => t.stop());
      loud.micDone();
    };
    // Let go while the phone was still asking for permission: nothing was said.
    if (mine.released || take !== mine) {
      release();
      if (take === mine) take = null;
      paintHold();
      return show("Mic's on. Now hold the button while you talk.");
    }
    const type = pickMime((t) => MediaRecorder.isTypeSupported(t));
    const recorder = new MediaRecorder(stream, type ? { mimeType: type } : undefined);
    const chunks = [];
    recorder.ondataavailable = (e) => e.data.size && chunks.push(e.data);
    recorder.onstop = () => {
      release();
      if (mine.verdict === "cancel") return show("Dropped it. Nothing on the check.");
      if (mine.verdict === "short") return show("Hold it down while you talk.");
      const blob = new Blob(chunks, { type: recorder.mimeType || type });
      const form = new FormData();
      form.append("audio", blob, blob.type.includes("mp4") ? "take.mp4" : "take.webm");
      if (seat) form.append("who", seat);
      if (atDoor && !tour.on) form.append("fridge", "1");
      if (!busy) startClock("hold", mine.lifted);
      order(() => talk({ method: "POST", body: form }, "Hang on, I'm listening back..."));
    };
    const broke = () => {
      release();
      clearTimeout(mine.timer);
      if (take === mine) take = null;
      rest();
      setMood(state?.mood || "opening");
      paintHold();
      show("Mic choked. Try again, or type it.");
    };
    recorder.onerror = () => { recorder.onstop = null; broke(); };
    try { recorder.start(); } catch { return broke(); }
    mine.recorder = recorder;
    mine.started = Date.now();
    mine.timer = setTimeout(() => lift(), MAX_MS);
    if (free) listenForQuiet(mine, stream);
    setMood("taking");
    play("lean");
    navigator.vibrate?.(10);
    paintHold();
  }

  /** Where the phone gives no loudness to measure, the cap still ends the recording. */
  function listenForQuiet(mine, stream) {
    try {
      const analyser = ctx.createAnalyser();
      analyser.fftSize = 512;
      ctx.createMediaStreamSource(stream).connect(analyser);
      const frame = new Uint8Array(analyser.fftSize);
      const ear = quietEar();
      mine.ear = setInterval(() => {
        analyser.getByteTimeDomainData(frame);
        if (ear(level(frame), Date.now() - mine.started) && mine.open && take === mine) lift();
      }, 100);
    } catch {}
  }

  /** Every lean gets its rest: sent, dropped or gone wrong. */
  const rest = () => { if (moves.includes("lean")) billy.act("rest"); };

  function lift(forced) {
    const mine = take;
    if (!mine) return;
    if (!forced && free && !mine.open && isTap(Date.now() - mine.pressed, mine.slid)) {
      mine.open = true;
      return paintHold();
    }
    mine.released = true;
    mine.lifted = performance.now();
    if (!mine.recorder) return; // press() is still waiting for the mic and will tidy up
    take = null;
    clearTimeout(mine.timer);
    clearInterval(mine.ear);
    mine.verdict = forced || holdVerdict(Date.now() - mine.started, mine.slid);
    if (mine.open && mine.verdict === "short") mine.verdict = "cancel"; // two quick taps
    try { mine.recorder.stop(); } catch {}
    rest();
    setMood(state?.mood || "opening");
    paintHold();
  }

  el.hold.addEventListener("pointerdown", (e) => {
    if (!e.isPrimary || e.button > 0) return;
    try { el.hold.setPointerCapture(e.pointerId); } catch {}
    press(e.clientY);
  });
  el.hold.addEventListener("pointermove", (e) => {
    if (!take || take.open) return;
    const slid = Math.max(0, take.y - e.clientY);
    const flipped = slid > SLIDE_PX !== take.slid > SLIDE_PX;
    take.slid = slid;
    if (flipped) paintHold();
  });
  // iOS only lets audio start from the end of a touch, so unlock on both ends.
  el.hold.addEventListener("pointerup", () => { unlock(); lift(); });
  el.hold.addEventListener("pointercancel", () => lift("cancel"));
  el.free.addEventListener("click", () => {
    dropOpen();
    free = !free;
    keep.set(FREE, free ? "1" : null);
    paintHold();
  });
  el.hold.addEventListener("contextmenu", (e) => e.preventDefault());
  el.hold.addEventListener("keydown", (e) => {
    if (e.key !== " " && e.key !== "Enter") return;
    e.preventDefault();
    if (!e.repeat) press(0);
  });
  el.hold.addEventListener("keyup", (e) => { if (e.key === " " || e.key === "Enter") lift(); });
  document.addEventListener("keydown", (e) => { if (e.key === "Escape" && take) lift("cancel"); });
  document.addEventListener("visibilitychange", () => { if (document.hidden) { lift("cancel"); silence(); loud.gone(); } });

  /* ---------- the judge's clock, out of the daily view ---------- */
  const showBrass = (on) => { el.brass.hidden = !on; el.skip.setAttribute("aria-expanded", String(on)); };
  /** A jump is on: the same chip is the way back to the real hour. */
  function paintSkip() {
    const skipped = !!state?.skipped;
    el.skip.textContent = skipped ? "Back to now" : "Skip ahead";
    if (skipped) showBrass(false);
  }
  const toNow = () => {
    unlock();
    return order(async () => {
      const out = await post("/api/bell", { at: "now" });
      atDoor = false;
      apply(out.state, out.mood);
      if (out.say) show(out.say, out.speech);
    });
  };
  el.skip.addEventListener("click", () => (state?.skipped ? toNow() : showBrass(el.brass.hidden)));
  const ring = (at) => order(async () => bellArrived(await post("/api/bell", { at })));
  const jump = (at) => () => {
    unlock();
    showBrass(false); // tapped, it has done its job: the room goes to him
    // Dinner is never called for a table he has not asked about.
    if (at === "16:00" && state && !state.profile) return askAllergies(() => ring(at));
    ring(at);
  };
  el.lunch.addEventListener("click", jump("13:30"));
  el.four.addEventListener("click", jump("16:00"));

  /* ---------- my table: setup, the allergy sheet, wipe ---------- */
  let setup = null;
  let allergySheet = null;
  const closeTable = () => {
    el.overlay.hidden = true;
    el.overlay.classList.remove("gc-over");
    el.host.replaceChildren();
    flicker();
  };
  /** True once it is wiped. A line that drops is tried once more by itself; after that the sheet says so. */
  const wipe = () => {
    if (tour?.on) return false; // the tour never touches their own table: the server refuses it too
    return order(async () => {
      const next = await post("/api/reset").catch(async () => {
        await new Promise((done) => setTimeout(done, 700));
        return post("/api/reset");
      });
      closeTable();
      atDoor = false;
      state = null;
      painted = false;
      seenBell = "";
      opened = false;
      el.rail.innerHTML = "";
      el.input.value = "";
      store.set("");
      keep.set(WELCOMED, null);
      keep.set(TOURED, null);
      sit(null);
      forgetSign();
      await dropPush();
      phone = phone && { ...phone, on: false, devices: 0, from: "22:00", to: "08:00" };
      keep.set(TOLD, null);
      paintPush();
      apply(next);
      openWelcome(); // the next visit is a first visit, and it starts now
    });
  };
  /** then: after it is closed or sent. first: straight from the welcome, with nothing but the setup on it. */
  function openTable(then, first) {
    if (!setup || tour?.on) return;
    silence();
    dropOpen();
    el.host.replaceChildren();
    el.overlay.hidden = false;
    setup(el.host, {
      profile: state?.profile ?? null,
      goal: state?.goal ?? null,
      speak: (text) => { unlock(); show(text); },
      onClose: () => { closeTable(); then?.(); },
      onWipe: wipe,
      onDone: async (profile) => {
        unlock();
        let next;
        const saved = await order(async () => { next = await post("/api/profile", { profile }); });
        if (!saved) return false; // setup stays up with all they typed
        return () => {
          closeTable();
          apply(next);
          billy.act("wave");
          show("Got it. Now tell me what you're eating.");
          if (then) { keep.set(WELCOMED, "1"); showSign(); }
        };
      },
    });
    addMessages();
    if (!first) addSkips();
  }
  /** Somebody new has the way in where the skips were: the skips are kept here. */
  function addSkips() {
    const scroll = el.host.querySelector(".su-scroll");
    if (!scroll || !document.body.classList.contains("gc-new")) return;
    const skips = document.createElement("section");
    skips.className = "gc-msgs";
    const head = Object.assign(document.createElement("h3"), { className: "gc-msgs-head", textContent: "Skip ahead" });
    const ways = state?.skipped ? [["Back to now", toNow]] : [["I forgot lunch", jump("13:30")], ["Make it 4 PM", jump("16:00")]];
    const row = Object.assign(document.createElement("div"), { className: "gc-skips" });
    row.append(...ways.map(([textContent, go]) =>
      Object.assign(document.createElement("button"), { type: "button", className: "gc-chip", textContent,
        onclick: () => { closeTable(); go(); } })));
    skips.append(head, row);
    scroll.append(skips);
  }
  /** On, off and the quiet hours, under My table. */
  function addMessages() {
    const scroll = el.host.querySelector(".su-scroll");
    if (!scroll) return;
    msgs = document.createElement("section");
    msgs.className = "gc-msgs";
    scroll.insertBefore(msgs, scroll.children[1] ?? null);
    paintMessages();
  }
  function askAllergies(then) {
    // Without setup.js there is no sheet, and so no dinner call for a stranger.
    if (tour?.on || !allergySheet || !el.overlay.hidden) return;
    silence();
    el.host.replaceChildren();
    el.overlay.classList.add("gc-over");
    el.overlay.hidden = false;
    allergySheet(el.host, {
      speak: (text) => { unlock(); show(text); },
      onClose: closeTable,
      onDone: async (allergies) => {
        unlock();
        closeTable();
        const saved = await order(async () => apply(await post("/api/profile", { profile: quickProfile(allergies) })));
        if (saved) then?.();
      },
    });
  }
  el.table.addEventListener("click", () => openTable());

  /* ---------- he bugs you ---------- */
  const title = document.title;
  const quiet = () => { document.title = title; };
  const supported = "serviceWorker" in navigator && "PushManager" in window && "Notification" in window;
  const ios = /iP(hone|ad|od)/.test(navigator.userAgent) || (navigator.platform === "MacIntel" && navigator.maxTouchPoints > 1);
  const home = navigator.standalone === true || window.matchMedia("(display-mode: standalone)").matches;
  const PUSH = "gc-push", TOLD = "gc-push-denied";
  let worker = null, phone = null, sub = null; // the service worker, the server's side, this device's address
  let msgs = null; // the part under My table
  const offer = () => pushOffer({ supported, ios, home, permission: supported ? Notification.permission : "default", on: !!(sub && phone?.on && keep.get(PUSH)) });
  const blocked = () => (ios || /Android/.test(navigator.userAgent) ? PUSH_LINES.phone : PUSH_LINES.computer);
  let toldNow = false;
  function paintPush() {
    const what = offer();
    el.bug.hidden = what !== "offer";
    // Where to turn it back on is said once, then left alone.
    if (what === "denied" && !keep.get(TOLD)) { toldNow = true; keep.set(TOLD, "1"); }
    const line = what === "home" ? PUSH_LINES.home : what === "denied" && toldNow ? blocked() : "";
    el.pushLine.textContent = line;
    el.pushLine.hidden = !line;
    paintMessages();
  }
  async function initPush() {
    paintPush();
    if (!supported) return;
    try {
      worker = await navigator.serviceWorker.register("sw.js");
      navigator.serviceWorker.addEventListener("message", (e) => { if (e.data?.billy === "call") seen(); });
      phone = await api("/api/push");
      sub = await worker.pushManager.getSubscription();
      // An address made for another server's key is no use: drop it, so the next tap makes a good one.
      const key = sub?.options?.applicationServerKey;
      if (key && btoa(String.fromCharCode(...new Uint8Array(key))).replace(/\+/g, "-").replace(/\//g, "_").replace(/=+$/, "") !== phone.key) {
        await sub.unsubscribe();
        sub = null;
      }
      // Sent again on every visit: the address can change, and so can the cookie.
      if (sub && keep.get(PUSH) && Notification.permission === "granted") phone = await post("/api/push", { do: "on", sub: sub.toJSON() });
    } catch {}
    paintPush();
  }
  const bytes = (key) => Uint8Array.from(atob(key.replace(/-/g, "+").replace(/_/g, "/")), (c) => c.charCodeAt(0));
  async function turnOn() {
    unlock();
    if (!worker || !phone) return show("Still tyin' my apron. Tap it again.");
    try {
      // Asked for first thing, on the finger: an iPhone refuses anything later.
      sub = await worker.pushManager.subscribe({ userVisibleOnly: true, applicationServerKey: bytes(phone.key) });
      phone = await post("/api/push", { do: "on", sub: sub.toJSON() });
      keep.set(PUSH, "1");
      show("Good. Forget to eat and you'll hear from me.");
    } catch {
      sub = null;
      if (Notification.permission === "denied") { keep.set(TOLD, "1"); show(blocked()); } // said here, not a second time below
      else show("Couldn't turn 'em on. Try that again.");
    }
    paintPush();
  }
  async function dropPush() {
    const endpoint = sub?.endpoint;
    keep.set(PUSH, null);
    try { await sub?.unsubscribe(); } catch {}
    sub = null;
    return endpoint;
  }
  async function turnOff() {
    const endpoint = await dropPush();
    try { phone = await post("/api/push", { do: "off", endpoint }); } catch (err) { show(err.say); }
    paintPush();
  }
  async function setQuiet(from, to) {
    if (!from || !to) return;
    try { phone = await post("/api/push", { do: "quiet", from, to }); } catch (err) { show(err.say); }
  }
  function paintMessages() {
    if (!msgs) return;
    const what = offer();
    const part = (tag, cls, text) => Object.assign(document.createElement(tag), { className: cls, textContent: text ?? "" });
    const button = (cls, text, run) => Object.assign(part("button", cls, text), { type: "button", onclick: run });
    const kids = [part("h3", "gc-msgs-head", "Messages")];
    if (what === "offer") kids.push(button("gc-chip gc-msgs-on", PUSH_LINES.offer, turnOn));
    else if (what === "home") kids.push(part("p", "", PUSH_LINES.home));
    else if (what === "denied") kids.push(part("p", "", blocked()));
    else if (what === "on") {
      const times = part("div", "gc-quiet");
      const time = (label, value) => {
        const wrap = part("label", "", label);
        const input = Object.assign(document.createElement("input"), { type: "time", value, required: true });
        wrap.append(input);
        times.append(wrap);
        return input;
      };
      const from = time("Quiet from", phone.from), to = time("until", phone.to);
      from.onchange = to.onchange = () => setQuiet(from.value, to.value);
      kids.push(part("p", "", PUSH_LINES.on), times, button("gc-chip gc-msgs-off", "Turn messages off", turnOff));
    }
    msgs.hidden = what === "none";
    msgs.replaceChildren(...kids);
  }
  el.bug.addEventListener("click", turnOn);
  /** He is being looked at: a message waiting becomes his call, mic and typing ready. */
  async function seen() {
    const url = new URL(location.href);
    const tapped = url.searchParams.has("call");
    if (tapped) { url.searchParams.delete("call"); history.replaceState(null, "", url); }
    if (tour.on || (!tapped && !keep.get(PUSH))) return;
    try {
      const out = await post("/api/push", { do: "seen" });
      if (!out.say || busy || take) return;
      closeSheet();
      atDoor = false;
      apply(out.state, out.mood);
      show(out.say);
      askBack();
    } catch {}
  }
  function bug() {
    ding();
    document.title = BUG_TITLE;
  }
  document.addEventListener("pointerdown", quiet);
  document.addEventListener("touchstart", () => {}, { passive: true }); // an iPhone shows :active only with one
  document.addEventListener("keydown", quiet);

  /* ---------- left alone ---------- */
  let idle = [];
  function settle() {
    idle.forEach(clearTimeout);
    const alone = (name) => () => { if (!document.hidden && !busy && !take && el.overlay.hidden && el.chest.hidden) play(name); };
    idle = [setTimeout(alone("oops"), 60000), setTimeout(alone("sing"), 150000)];
  }
  document.addEventListener("pointerdown", settle);
  document.addEventListener("keydown", settle);
  settle();

  /* ---------- open the shop ---------- */
  let seenBell = "";
  async function listenForBell() {
    if (busy || take || !el.overlay.hidden || tour.on) return;
    try {
      // Midnight ends an 86 by itself: the stamp comes off without a touch.
      if (state?.nudge?.off) {
        const next = await api("/api/state");
        if (!next.nudge?.off && !busy && !take) apply(next);
      }
      const bell = await api("/api/bell");
      const key = bell && `${new Date().toDateString()} ${bell.state.clock} ${bell.say}`;
      if (!bell || bell.quiet || busy || take || key === seenBell) return;
      seenBell = key;
      bellArrived(bell);
      bug();
    } catch {}
  }
  tour = createTour({
    apply, show, unlock, ding, order, tell, post, calm,
    state: () => state,
    ring: () => play("hat", "ring"),
    clock: (hhmm) => { el.clock.textContent = clockLabel(hhmm); },
    // Another check is coming: nothing of the last one is compared with it.
    fresh: () => { state = null; painted = false; seat = null; atDoor = false; el.rail.innerHTML = ""; },
    // They keep him: the normal page, and their own table is what comes up on it.
    keep: () => keep.set(SET_NEXT, "1"),
  });
  // Probably new: the counter is not shown for a blink before the welcome covers it.
  if (!tour.on && ![WELCOMED, TOURED, "gc-met", SET_NEXT].some(keep.get)) document.body.classList.add("gc-arriving");
  const arrivedOnScreen = () => document.body.classList.remove("gc-arriving");
  async function start() {
    await Promise.all([billyReady, import("./setup.js").then((m) => { setup = m.openSetup; allergySheet = m.openAllergies; }).catch(() => {})]);
    try {
      if (tour.on) await tour.open();
      else apply(await api("/api/state", {}, true));
    } catch (err) {
      el.say.textContent = err.say;
      arrivedOnScreen();
      arrived();
      return setTimeout(start, 4000);
    }
    arrived();
    flicker();
    if (tour.on) return;
    fetchAhead();
    initPush();
    const kept = keep.get(SET_NEXT);
    keep.set(SET_NEXT, null);
    if (kept && setup) openTable(letIn, true);
    // Without setup.js there is nothing for the big button to open: the plain counter.
    else if (setup && firstVisit(state, keep.get(WELCOMED) || keep.get(TOURED), busy)) openWelcome();
    else if (!busy) show(openerFor(state));
    arrivedOnScreen();
    await seen();
    if (state.profile || state.nudge) listenForBell();
  }
  paintHold();
  await start();
  setInterval(listenForBell, 60000);
  let left = 0;
  document.addEventListener("visibilitychange", () => {
    if (document.hidden) { left = Date.now(); return; }
    // The door just went. If a guy asks, he ain't here.
    if (left && Date.now() - left > AWAY_MS) play("duck");
    quiet();
    seen().then(listenForBell);
  });
}

if (typeof document !== "undefined") boot();
