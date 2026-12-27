// The counter: hold and talk, or type. Ties Billy (billy.js) and setup (setup.js) to the server.
// Both of those may be missing; the counter works without them.
import { checkModel, checkHTML, dinnerHTML } from "./check.js";

export const MAX_MS = 14500; // the server refuses more than 15 s
const MIN_MS = 350;
const SLIDE_PX = 80;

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
export function hintFor(state) {
  if (state?.dinner) return "Or type: nah, burgers";
  if (state?.check?.lines?.length) return "Or type: nah, half of that";
  return "Or type: two eggs and toast";
}
export function clockLabel(hhmm) {
  if (!hhmm) return "";
  const [h, m] = hhmm.split(":").map(Number);
  return `${h % 12 || 12}:${String(m).padStart(2, "0")} ${h < 12 ? "AM" : "PM"}`;
}

async function boot() {
  const $ = (id) => document.getElementById(id);
  const el = {
    clock: $("gc-clock"), billy: $("gc-billy"), bubble: $("gc-bubble"), say: $("gc-say"), heard: $("gc-heard"),
    paper: $("gc-check"), rail: $("gc-rail"), scroll: $("gc-scroll"), hold: $("gc-hold"), holdText: $("gc-hold-text"),
    form: $("gc-form"), input: $("gc-input"), send: $("gc-send"), lunch: $("gc-lunch"), four: $("gc-four"),
    table: $("gc-table"), wipe: $("gc-wipe"), overlay: $("gc-setup"), host: $("gc-setup-host"), back: $("gc-setup-back"),
  };
  let state = null;
  let busy = false;

  /* ---------- Billy ---------- */
  let billy = { setMood() {}, setMouth() {}, act() {} };
  const billyReady = import("./billy.js")
    .then(({ createBilly }) => {
      el.billy.replaceChildren();
      billy = createBilly(el.billy);
      if (state) billy.setMood(state.mood);
    })
    .catch(() => {});

  /* ---------- sound: iPhone plays nothing until a finger has unlocked it ---------- */
  let ctx = null;
  let playing = null;
  let lastSpeech = null;
  const session = (type) => { try { if (navigator.audioSession) navigator.audioSession.type = type; } catch {} };
  function unlock() {
    const AC = window.AudioContext || window.webkitAudioContext;
    if (!AC) return;
    if (!ctx) {
      session("playback"); // heard even with the ring switch off
      ctx = new AC();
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
  async function speak(text, speech) {
    if (!speech || !ctx) return mime(text);
    try {
      const bytes = Uint8Array.from(atob(speech), (c) => c.charCodeAt(0));
      const buffer = await new Promise((ok, no) => ctx.decodeAudioData(bytes.buffer, ok, no));
      hush();
      const src = ctx.createBufferSource();
      const analyser = ctx.createAnalyser();
      analyser.fftSize = 512;
      const frame = new Uint8Array(analyser.fftSize);
      src.buffer = buffer;
      src.connect(analyser);
      analyser.connect(ctx.destination);
      const p = (playing = { src });
      const move = () => {
        analyser.getByteTimeDomainData(frame);
        billy.setMouth(level(frame));
        p.raf = requestAnimationFrame(move);
      };
      src.onended = () => playing === p && hush();
      src.start();
      move();
    } catch {
      mime(text);
    }
  }
  function show(say, speech, heard) {
    el.heard.textContent = heard ? `You said: ${heard}` : "";
    el.say.textContent = say;
    el.bubble.classList.remove("gc-pop");
    void el.bubble.offsetWidth;
    el.bubble.classList.add("gc-pop");
    lastSpeech = speech || null;
    speak(say, speech);
  }
  el.bubble.addEventListener("click", () => {
    unlock();
    if (el.say.textContent) speak(el.say.textContent, lastSpeech);
  });

  /* ---------- paint ---------- */
  let painted = false;
  function apply(next, mood) {
    const prev = state;
    state = next;
    const model = checkModel(next, prev);
    el.paper.innerHTML = checkHTML(model);
    const dinnerChanged = JSON.stringify(prev?.dinner) !== JSON.stringify(next.dinner);
    if (dinnerChanged) el.rail.innerHTML = dinnerHTML(next.dinner, painted ? (prev?.dinner ?? undefined) : null);
    el.clock.textContent = clockLabel(next.clock);
    el.input.placeholder = hintFor(next);
    el.table.hidden = !setup;
    billy.setMood(mood || next.mood);
    paintHold();

    const changed = model.rows.find((r) => r.fresh || r.redone);
    if (changed) {
      billy.act("write");
      const li = el.paper.querySelector(`[data-id="${CSS.escape(String(changed.id))}"]`);
      if (li) el.scroll.scrollTo({ top: li.offsetTop + el.paper.offsetTop - 60, behavior: "smooth" });
    } else if (painted && dinnerChanged && next.dinner) {
      billy.act("serve");
      el.scroll.scrollTo({ top: 0, behavior: "smooth" });
    }
    painted = true;
  }

  /* ---------- server ---------- */
  async function api(path, options) {
    let res, data;
    try {
      res = await fetch(path, options);
      data = await res.json();
    } catch {
      throw { say: "The line to the kitchen is dead. Try that again." };
    }
    if (!res.ok) throw { say: data?.say || "Something's on fire back here. Try that again." };
    return data;
  }
  const post = (path, body) =>
    api(path, { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify(body ?? {}) });

  function setBusy(on) {
    busy = on;
    document.body.classList.toggle("gc-busy", on);
    for (const b of [el.send, el.lunch, el.four, el.wipe, el.table]) b.disabled = on;
    paintHold();
  }
  /** One request at a time: a double tap never writes a line twice. */
  async function order(run) {
    if (busy) return false;
    setBusy(true);
    hush();
    billy.setMood("taking");
    try {
      await run();
      return true;
    } catch (err) {
      billy.setMood(state?.mood || "worried");
      show(err.say || "Something's on fire back here. Try that again.");
      return false;
    } finally {
      setBusy(false);
    }
  }
  async function talk(options, pending) {
    show(pending);
    const out = await api("/api/talk", options);
    apply(out.state, out.mood);
    show(out.say, out.speech, out.heard);
  }
  function bellArrived(bell) {
    apply(bell.state, bell.mood);
    billy.act("ring");
    show(bell.say, bell.speech);
  }

  /* ---------- typing ---------- */
  const DRAFT = "gc-draft";
  const store = { get: () => { try { return localStorage.getItem(DRAFT); } catch { return ""; } },
                  set: (v) => { try { localStorage.setItem(DRAFT, v); } catch {} } };
  el.input.value = store.get() || "";
  el.input.addEventListener("input", () => store.set(el.input.value));
  el.form.addEventListener("submit", async (e) => {
    e.preventDefault();
    unlock();
    const text = el.input.value.trim();
    if (!text || busy) return;
    el.input.blur();
    const ok = await order(() =>
      talk({ method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify({ text }) }, "Hang on..."));
    if (ok) { el.input.value = ""; store.set(""); }
  });

  /* ---------- hold to talk ---------- */
  const canRecord = !!(navigator.mediaDevices?.getUserMedia && window.MediaRecorder);
  let take = null; // the press being held
  let micBlocked = false;
  const micOff = () => !canRecord || micBlocked || state?.canTalk === false;

  function paintHold(mode = take ? (take.recorder ? "live" : "wait") : "idle") {
    const off = micOff();
    el.hold.classList.toggle("gc-off", off);
    el.hold.classList.toggle("gc-live", mode === "live");
    el.hold.disabled = busy && !take;
    el.holdText.textContent =
      off ? "Type it below" :
      busy ? "He's on it" :
      mode === "live" ? (take.slid > SLIDE_PX ? "Let go to drop it" : "Listening. Let go to send") :
      mode === "wait" ? "Getting the mic" : "Hold and talk";
  }

  async function press(y) {
    unlock();
    if (busy || take) return;
    if (micOff()) return el.input.focus();
    hush();
    const mine = (take = { y, slid: 0, released: false, recorder: null });
    paintHold();
    session("play-and-record");
    let stream;
    try {
      stream = await navigator.mediaDevices.getUserMedia({ audio: true });
    } catch {
      take = null;
      micBlocked = true;
      session("playback");
      paintHold();
      return show("No mic? Fine. Type it, I can read.");
    }
    const release = () => { stream.getTracks().forEach((t) => t.stop()); session("playback"); };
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
      order(() => talk({ method: "POST", body: form }, "Hang on, I'm listening back..."));
    };
    mine.recorder = recorder;
    mine.started = Date.now();
    mine.timer = setTimeout(() => lift(), MAX_MS);
    recorder.start();
    billy.setMood("taking");
    navigator.vibrate?.(10);
    paintHold();
  }

  function lift(forced) {
    const mine = take;
    if (!mine) return;
    mine.released = true;
    if (!mine.recorder) return; // press() is still waiting for the mic and will tidy up
    take = null;
    clearTimeout(mine.timer);
    mine.verdict = forced || holdVerdict(Date.now() - mine.started, mine.slid);
    mine.recorder.stop();
    billy.setMood(state?.mood || "opening");
    paintHold();
  }

  el.hold.addEventListener("pointerdown", (e) => {
    if (!e.isPrimary || e.button > 0) return;
    try { el.hold.setPointerCapture(e.pointerId); } catch {}
    press(e.clientY);
  });
  el.hold.addEventListener("pointermove", (e) => {
    if (!take) return;
    const slid = Math.max(0, take.y - e.clientY);
    const flipped = slid > SLIDE_PX !== take.slid > SLIDE_PX;
    take.slid = slid;
    if (flipped) paintHold();
  });
  // iOS only lets audio start from the end of a touch, so unlock on both ends.
  el.hold.addEventListener("pointerup", () => { unlock(); lift(); });
  el.hold.addEventListener("pointercancel", () => lift("cancel"));
  el.hold.addEventListener("contextmenu", (e) => e.preventDefault());
  el.hold.addEventListener("keydown", (e) => {
    if (e.key !== " " && e.key !== "Enter") return;
    e.preventDefault();
    if (!e.repeat) press(0);
  });
  el.hold.addEventListener("keyup", (e) => { if (e.key === " " || e.key === "Enter") lift(); });
  document.addEventListener("keydown", (e) => { if (e.key === "Escape" && take) lift("cancel"); });
  document.addEventListener("visibilitychange", () => { if (document.hidden) { lift("cancel"); hush(); } });

  /* ---------- the judge's clock ---------- */
  const jump = (at) => () => {
    unlock();
    order(async () => bellArrived(await post("/api/bell", { at })));
  };
  el.lunch.addEventListener("click", jump("13:30"));
  el.four.addEventListener("click", jump("16:00"));

  /* ---------- wipe: two taps ---------- */
  let armed = 0;
  const disarm = () => { clearTimeout(armed); armed = 0; el.wipe.textContent = "Wipe"; el.wipe.classList.remove("gc-armed"); };
  el.wipe.addEventListener("click", () => {
    if (!armed) {
      el.wipe.textContent = "Tap to wipe";
      el.wipe.classList.add("gc-armed");
      armed = setTimeout(disarm, 3000);
      return;
    }
    disarm();
    order(async () => {
      const next = await post("/api/reset");
      state = null;
      painted = false;
      el.rail.innerHTML = "";
      apply(next);
      show("Clean counter. What are you eating?");
      if (!next.profile) openTable();
    });
  });

  /* ---------- setup ---------- */
  let setup = null;
  const closeTable = () => { el.overlay.hidden = true; el.host.replaceChildren(); };
  function openTable() {
    if (!setup) return;
    hush();
    el.host.replaceChildren();
    el.overlay.hidden = false;
    el.back.hidden = !state?.profile;
    setup(el.host, {
      profile: state?.profile ?? null,
      speak: (text) => { unlock(); show(text); },
      onDone: async (profile) => {
        unlock();
        closeTable();
        await order(async () => {
          apply(await post("/api/profile", { profile }));
          billy.act("wave");
          show("Got it. Now tell me what you're eating.");
        });
      },
    });
  }
  el.table.addEventListener("click", openTable);
  el.back.addEventListener("click", closeTable);
  document.addEventListener("keydown", (e) => { if (e.key === "Escape" && !el.back.hidden) closeTable(); });

  /* ---------- open the shop ---------- */
  let seenBell = "";
  async function listenForBell() {
    if (busy || take || document.hidden || !el.overlay.hidden) return;
    try {
      const bell = await api("/api/bell");
      if (!bell || busy || take || bell.say === seenBell) return;
      seenBell = bell.say;
      bellArrived(bell);
    } catch {}
  }
  async function start() {
    await Promise.all([billyReady, import("./setup.js").then((m) => (setup = m.openSetup)).catch(() => {})]);
    try {
      apply(await api("/api/state"));
    } catch (err) {
      el.say.textContent = err.say;
      return setTimeout(start, 4000);
    }
    show("What are you eating? Don't say nothing.");
    if (!state.profile) openTable();
    else listenForBell();
  }
  paintHold();
  await start();
  setInterval(listenForBell, 60000);
  document.addEventListener("visibilitychange", () => { if (!document.hidden) listenForBell(); });
}

if (typeof document !== "undefined") boot();
