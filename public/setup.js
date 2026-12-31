// Setup: Billy takes your order in five steps. Somebody who has a table gets the five parts as a list instead.
// openSetup(el, {profile, onDone(profile), speak(text), onClose(), onWipe() -> true once it is wiped}) -> {close()}
// onDone saves: false when it did not, else what to run once setup is off the screen.
// openAllergies(el, {onDone(allergies), onClose(), speak(text)}) -> {close()}

import { allergyLine, noticeButton } from "./sign.js";

const DRAFT_KEY = "su-draft";
const STEPS = 5;
const MAX_STOOLS = 7;

export const PLATES = [
  ["Burgers", "🍔"], ["Tacos", "🌮"], ["Pizza", "🍕"], ["Spaghetti and meatballs", "🍝"],
  ["Chicken and rice", "🍗"], ["Pancakes", "🥞"], ["Eggs and toast", "🍳"], ["Mac and cheese", "🧀"],
  ["Tomato soup and grilled cheese", "🥪"], ["Stir-fry", "🥦"], ["Burritos", "🌯"], ["Salmon and potatoes", "🐟"],
  ["Big salad", "🥗"], ["Ramen", "🍜"], ["Curry", "🍛"], ["Hot dogs", "🌭"],
];
export const ALLERGIES = ["peanuts", "tree nuts", "dairy", "eggs", "gluten", "shellfish", "fish", "soy", "sesame"];
// What he is here for, asked of each grown-up. What is drawn as chosen is what is saved: you start on the first,
// anybody else on the last.
export const GOALS = [
  ["feed", "Make me eat", "I forget"],
  ["slow", "Slow me down", "I overdo it"],
  ["both", "Bit of both", "nothing all day, everything at night"],
  ["write", "Just write it down", ""],
];
const GOAL_ASK = "What am I here for?";
const NOT_SAVED = "That didn't save, pal. Hit it again.";
export const NEVERS = ["mushrooms", "onions", "olives", "spicy food", "pork", "beef", "seafood"];
const LOUD = [["easy", "Easy"], ["loud", "Loud"], ["newyork", "New York"]];

const localZone = () => Intl.DateTimeFormat().resolvedOptions().timeZone || "UTC";
const person = (name, kind) => ({ name, kind, nevers: [] });

export function demoProfile() {
  return {
    name: "Sam",
    table: [person("Sam", "me"), person("Robin", "adult"), person("Pip", "kid"), person("Dot", "kid")],
    plates: ["Burgers", "Tacos", "Spaghetti and meatballs", "Chicken and rice", "Pancakes", "Tomato soup and grilled cheese"],
    allergies: ["peanuts"],
    nevers: ["mushrooms"],
    loud: "loud",
    checkAfterHours: 4,
    dinnerAt: "16:00",
    tz: localZone(),
  };
}

const words = (text) => String(text || "").split(",").map((s) => s.trim().toLowerCase()).filter(Boolean);
const unique = (list) => [...new Set(list)];

function draftFrom(p) {
  const table = p?.table || [];
  return {
    step: 0,
    name: p?.name && p.name !== "pal" ? p.name : "", // «pal» is the stand-in from the allergy sheet, not a name
    me: table[0]?.nevers || [],
    goal: table[0]?.goal || "feed",
    stools: table.slice(1).map((s) => ({ name: s.name, kind: s.kind, nevers: s.nevers || [], goal: s.goal })),
    plates: [...(p?.plates || [])],
    allergies: [...(p?.allergies || [])],
    nevers: [...(p?.nevers || [])],
    extraAllergy: "",
    extraNever: "",
    loud: p?.loud || "loud",
    checkAfterHours: p?.checkAfterHours || 4,
    dinnerAt: p?.dinnerAt || "16:00",
  };
}

export function buildProfile(d) {
  const name = d.name.trim() || "Stranger";
  const stools = d.stools.map((s, i) => ({
    name: s.name.trim() || `${s.kind === "kid" ? "Kid" : "Guest"} ${i + 1}`,
    kind: s.kind,
    nevers: s.nevers || [],
    ...(s.kind !== "kid" ? { goal: s.goal || "write" } : {}),
  }));
  return {
    name,
    table: [{ name, kind: "me", nevers: d.me || [], goal: d.goal || "feed" }, ...stools],
    plates: d.plates.length ? [...d.plates] : demoProfile().plates,
    allergies: unique([...d.allergies, ...words(d.extraAllergy)]),
    nevers: unique([...d.nevers, ...words(d.extraNever)]),
    loud: d.loud,
    checkAfterHours: d.checkAfterHours,
    dinnerAt: d.dinnerAt || "16:00",
    tz: localZone(),
  };
}

/** The five parts, for somebody who has a table: what each is called, and how it stands now. */
export function partsOf(d) {
  const list = (all, none) => (all.length ? all.join(", ") : none);
  const off = unique([...d.allergies, ...words(d.extraAllergy), ...d.nevers, ...words(d.extraNever)]);
  return [
    ["Your name", d.name.trim() || "Stranger"],
    ["Who's at the table", [d.stools.length ? `${d.stools.length + 1} of you` : "Just you", GOALS.find(([v]) => v === (d.goal || "feed"))[1]].join(" · ")],
    ["What you eat", list(d.plates, "Whatever he makes")],
    ["Off the menu", list(off, "Nothing")],
    ["How loud, and when", `${LOUD.find(([v]) => v === d.loud)?.[1] ?? "Loud"} · bugs you after ${d.checkAfterHours} hours`],
  ];
}

const QUESTIONS = [
  "What do I call you?",
  "Who's at the table?",
  "What do you actually eat?",
  "What never hits the plate?",
  "How loud do you want me?",
];

// What Billy says about the answer to step i.
function reaction(i, d) {
  if (i === 0) {
    const n = d.name.trim();
    return n ? `${n}. Fine. I've yelled worse.` : "No name? You're Stranger.";
  }
  if (i === 1) {
    const n = d.stools.length;
    if (!n) return "Party of one. More elbow room.";
    return n === 1 ? "Two of you. Cozy. Disgusting." : `${n + 1} mouths. I'm gonna need a bigger pan.`;
  }
  if (i === 2) {
    const n = d.plates.length;
    if (!n) return "Nothing? Then you eat what I make.";
    if (n < 3) return "That's a short menu, pal.";
    return n > 8 ? "You eat like a sailor. Good." : "Now that's a menu.";
  }
  if (i === 3) {
    const a = unique([...d.allergies, ...words(d.extraAllergy)]).length;
    const n = unique([...d.nevers, ...words(d.extraNever)]).length;
    if (a) return "Allergy. Got it. That never leaves my kitchen.";
    return n ? "Picky. I wrote it down anyway." : "You'll eat anything. I like that.";
  }
  if (d.loud === "easy") return "Easy. I'll use my library voice.";
  return d.loud === "newyork" ? "NEW YORK! Now you're talkin'!" : "Loud. The regular.";
}

// How he takes the answer to step i: a face, and something to do with his hands.
export function manner(i, d) {
  if (i === 0) return d.name.trim() ? ["soft", "wave"] : ["suspicious", "point"];
  if (i === 1) {
    if (!d.stools.length) return ["soft", "point"];
    return d.stools.length > 2 ? ["worried", "slam"] : ["taking", "write"];
  }
  if (i === 2) {
    const n = d.plates.length;
    if (n < 3) return ["suspicious", "point"];
    return n > 8 ? ["soft", "serve"] : ["taking", "write"];
  }
  if (i === 3) {
    if (unique([...d.allergies, ...words(d.extraAllergy)]).length) return ["worried", "write"];
    return unique([...d.nevers, ...words(d.extraNever)]).length ? ["suspicious", "write"] : ["opening", "wave"];
  }
  if (d.loud === "easy") return ["soft", "wave"];
  return d.loud === "newyork" ? ["fired", "slam"] : ["opening", "ring"];
}

function h(tag, attrs = {}, ...kids) {
  const node = document.createElement(tag);
  for (const [k, v] of Object.entries(attrs)) {
    if (k.startsWith("on")) node.addEventListener(k.slice(2), v);
    else if (v !== false && v != null) node.setAttribute(k, v === true ? "" : v);
  }
  node.append(...kids.filter((c) => c != null && c !== false));
  return node;
}

function loadStyles() {
  const href = new URL("setup.css", import.meta.url).href;
  if ([...document.styleSheets].some((s) => s.href === href)) return;
  if (document.querySelector("link[data-su]")) return;
  document.head.append(h("link", { rel: "stylesheet", href, "data-su": true }));
}

function readDraft() {
  try { return JSON.parse(sessionStorage.getItem(DRAFT_KEY)); } catch { return null; }
}

export function openSetup(el, { profile = null, onDone = () => () => {}, speak = () => {}, onClose = null, onWipe = null, goal = null } = {}) {
  loadStyles();
  const d = (!profile && readDraft()) || draftFrom(profile);
  if (goal) d.goal = goal; // what they said out loud shows as chosen
  let finished = false;
  const listed = !!profile; // they have a table: the list, one tap to each part
  let listing = false;
  const before = JSON.stringify(buildProfile(d));

  const save = () => {
    if (profile) return;
    try { sessionStorage.setItem(DRAFT_KEY, JSON.stringify(d)); } catch { /* private mode */ }
  };
  // Billy stands here too; the steps work without him.
  let billy = null;
  let face = "opening";
  let talking = 0;
  const flap = (text) => {
    clearInterval(talking);
    const end = Date.now() + Math.min(3500, 40 * text.length);
    talking = setInterval(() => {
      const on = Date.now() < end && form.isConnected;
      billy?.setMouth(on ? Math.random() * 0.8 : 0);
      if (!on) clearInterval(talking);
    }, 110);
  };
  const say = (text) => {
    flap(text);
    try { Promise.resolve(speak(text)).catch(() => {}); } catch { /* voice is a bonus */ }
  };
  const stageShake = () => {
    if (!matchMedia("(prefers-reduced-motion: reduce)").matches)
      stage.animate?.([0, -9, 8, -6, 4, -2, 0].map((x) => ({ transform: `translateX(${x}px)` })), { duration: 340 });
  };
  const mood = (next) => {
    if (next === "fired" && face !== "fired") stageShake();
    face = next;
    billy?.setMood(next);
  };
  /** The words and the face for what was just answered. */
  const answer = (i, act = true) => {
    react.textContent = reaction(i, d);
    const [m, gesture] = manner(i, d);
    mood(m);
    if (act) billy?.act(gesture);
  };

  const leave = () => { close(); onClose(); };
  /** Closing the list saves it. Nothing changed: nothing is sent. */
  const saveAndLeave = () => {
    const now = buildProfile(d);
    if (JSON.stringify(now) === before && profile.table?.[0]?.goal) return onClose ? leave() : finish(now);
    finish(now);
  };
  const goBack = () => {
    if (finished) return; // it is on its way to the kitchen
    if (listed) return listing ? saveAndLeave() : openList();
    if (d.step) go(d.step - 1);
    else if (onClose) leave();
  };
  const back = h("button", { type: "button", class: "su-btn su-back", "aria-label": "Back", onclick: goBack }, "‹");
  const skip = h("button", { type: "button", class: "su-btn su-skip", onclick: () => (listed && onClose ? leave() : finish(profile || buildProfile(d))) },
    profile ? "Never mind" : "Just feed me");
  const rail = h("ol", { class: "su-rail", "aria-hidden": "true" },
    ...Array.from({ length: STEPS }, (_, i) => h("li", { class: "su-stub" }, h("span", {}, String(i + 1)))));
  const count = h("p", { class: "su-count" });
  const react = h("p", { class: "su-react", "aria-live": "polite" });
  const ask = h("h2", { class: "su-ask", tabindex: "-1", id: "su-ask" });
  const pane = h("div", { class: "su-pane" });
  const cook = h("div", { class: "su-billy" });
  const stage = h("div", { class: "su-stage" }, h("div", { class: "su-bubble" }, react, ask), cook);
  // Wipe lives here, out of the daily view, and always asks first.
  const wiper = onWipe && h("button", { type: "button", class: "su-btn su-wipe", onclick: () => confirmWipe() }, "Wipe everything");
  const scroll = h("div", { class: "su-scroll" }, pane, noticeButton(), wiper);
  function confirmWipe() {
    const done = () => { veil.remove(); wiper.focus(); };
    const keepIt = h("button", { type: "button", class: "su-btn su-next su-keep", onclick: done }, "Keep it");
    const word = h("p", { role: "status" }, "Your check, your table and everything he remembers about you. There is no getting it back.");
    let wiping = false;
    const burn = h("button", { type: "button", class: "su-btn su-burn", onclick: async () => {
      if (wiping) return;
      wiping = burn.disabled = keepIt.disabled = true;
      burn.textContent = "Wiping it...";
      const gone = await Promise.resolve(onWipe()).catch(() => false);
      if (gone) {
        try { sessionStorage.removeItem(DRAFT_KEY); } catch { /* private mode */ }
        veil.remove();
        return close();
      }
      wiping = burn.disabled = keepIt.disabled = false;
      word.textContent = "That didn't go through. I tried it twice.";
      burn.textContent = "Try again";
      burn.focus();
    } }, "Wipe it");
    const veil = h("div", { class: "su-veil" }, h("div", { class: "su-sheet", role: "alertdialog", "aria-modal": "true", "aria-label": "Wipe everything?" },
      h("h2", { class: "su-ask" }, "Wipe everything?"),
      word, burn, keepIt));
    veil.addEventListener("keydown", (e) => { if (e.key === "Escape") { e.stopPropagation(); if (!wiping) done(); } });
    form.append(veil);
    keepIt.focus();
  }
  const next = h("button", { type: "submit", class: "su-btn su-next" });
  const form = h("form", { class: "su-root", role: "dialog", "aria-modal": "true", "aria-labelledby": "su-ask", novalidate: true },
    h("header", { class: "su-top" }, back, h("p", { class: "su-sign" }, "Billy's Galley"), skip),
    h("div", { class: "su-rail-wrap" }, rail, count),
    stage,
    scroll,
    h("footer", { class: "su-foot" }, next));

  form.addEventListener("submit", (e) => {
    e.preventDefault();
    if (listed) return goBack();
    if (d.step < STEPS - 1) go(d.step + 1);
    else finish(buildProfile(d), reaction(STEPS - 1, d));
  });
  form.addEventListener("keydown", (e) => {
    if (e.key === "Escape") goBack();
  });
  form.addEventListener("touchstart", () => {}, { passive: true }); // lets :active show on iPhone

  // A toggle that redraws nothing: it flips its own pressed state.
  function toggle(list, value, cls, ...kids) {
    const b = h("button", { type: "button", class: `su-btn ${cls}`, "aria-pressed": String(list.includes(value)) }, ...kids);
    b.addEventListener("click", () => {
      const at = list.indexOf(value);
      if (at < 0) list.push(value); else list.splice(at, 1);
      b.setAttribute("aria-pressed", String(at < 0));
      answer(d.step);
      save();
    });
    return b;
  }

  function field(label, value, oninput, extra = {}) {
    const input = h("input", { class: "su-input", type: "text", value, maxlength: "40", autocomplete: "off", enterkeyhint: "next", ...extra });
    input.addEventListener("input", () => { oninput(input.value); save(); });
    return h("label", { class: "su-field" }, h("span", { class: "su-label" }, label), input);
  }

  const views = [
    () => [field("Your name", d.name, (v) => { d.name = v; mood(v.trim() ? "soft" : "opening"); }, { autocapitalize: "words", placeholder: "Say it or type it" })],

    function table() {
      const list = h("ul", { class: "su-stools" });
      const add = h("button", { type: "button", class: "su-btn su-add" }, "Pull up a stool");
      const sync = () => {
        add.hidden = d.stools.length >= MAX_STOOLS;
        answer(1);
        save();
      };
      const row = (s) => {
        const kind = h("button", { type: "button", class: "su-btn su-kind" });
        const label = () => {
          kind.textContent = s.kind === "kid" ? "Kid" : "Grown-up";
          kind.setAttribute("aria-label", `${kind.textContent}. Tap to change`);
        };
        label();
        // A kid's seat is never asked.
        const pick = h("select", { class: "su-input su-goal" },
          ...GOALS.map(([value, name]) => h("option", { value }, name)));
        const hint = h("small", {});
        const explain = () => { hint.textContent = GOALS.find(([value]) => value === pick.value)[2]; };
        pick.value = s.goal || "write";
        explain();
        pick.addEventListener("change", () => { s.goal = pick.value; explain(); save(); });
        const asked = h("label", { class: "su-goal-row" }, h("span", { class: "su-label" }, GOAL_ASK), pick, hint);
        asked.hidden = s.kind === "kid";
        kind.addEventListener("click", () => { s.kind = s.kind === "kid" ? "adult" : "kid"; asked.hidden = s.kind === "kid"; label(); save(); });
        const input = h("input", { class: "su-input", type: "text", value: s.name, maxlength: "40", placeholder: "Name", "aria-label": "Name", autocapitalize: "words", autocomplete: "off" });
        input.addEventListener("input", () => { s.name = input.value; save(); });
        const li = h("li", { class: "su-stool" }, h("span", { class: "su-seat", "aria-hidden": "true" }), input, kind);
        li.append(h("button", { type: "button", class: "su-btn su-remove", "aria-label": "Remove this stool", onclick: () => {
          d.stools.splice(d.stools.indexOf(s), 1);
          li.remove();
          sync();
        } }, "×"), asked);
        return li;
      };
      list.append(...d.stools.map(row));
      add.addEventListener("click", () => {
        const s = { name: "", kind: "adult", nevers: [] };
        d.stools.push(s);
        const li = row(s);
        li.classList.add("su-pulled");
        list.append(li);
        sync();
        li.querySelector("input").focus();
      });
      add.hidden = d.stools.length >= MAX_STOOLS;
      const me = h("div", { class: "su-stool su-me" }, h("span", { class: "su-seat", "aria-hidden": "true" }),
        h("span", { class: "su-myname" }, d.name.trim() || "Stranger"), h("span", { class: "su-you" }, "you"));
      const goals = h("div", { class: "su-goals", role: "group", "aria-label": GOAL_ASK }, ...GOALS.map(([value, name, why]) =>
        h("button", { type: "button", class: "su-btn su-chip su-wants", "data-goal": value, "aria-pressed": String((d.goal || "feed") === value), onclick: () => {
          d.goal = value;
          for (const b of goals.children) b.setAttribute("aria-pressed", String(b.dataset.goal === value));
          billy?.act("write");
          save();
        } }, h("span", {}, name), why && h("small", {}, why))));
      return [me, h("h3", { class: "su-h" }, GOAL_ASK), goals, h("h3", { class: "su-h" }, "Anybody else?"), list, add];
    },

    () => [h("div", { class: "su-plates" }, ...PLATES.map(([name, food]) =>
      toggle(d.plates, name, "su-plate",
        h("span", { class: "su-china", "aria-hidden": "true" }, food),
        h("span", { class: "su-plate-name" }, name))))],

    () => [
      h("h3", { class: "su-h" }, "Allergies"),
      allergyLine(),
      h("div", { class: "su-chips" }, ...ALLERGIES.map((a) => toggle(d.allergies, a, "su-chip su-allergy", a))),
      field("Another allergy", d.extraAllergy, (v) => { d.extraAllergy = v; answer(3, false); }, { maxlength: "300" }),
      h("h3", { class: "su-h" }, "Just won't eat"),
      h("div", { class: "su-chips" }, ...NEVERS.map((n) => toggle(d.nevers, n, "su-chip", n))),
      field("Anything else", d.extraNever, (v) => { d.extraNever = v; answer(3, false); }, { maxlength: "300" }),
    ],

    function volume() {
      const knob = h("div", { class: "su-knob", role: "slider", tabindex: "0", "aria-label": "How loud", "aria-valuemin": "0", "aria-valuemax": "2" },
        h("span", { class: "su-cap", "aria-hidden": "true" }));
      const marks = LOUD.map(([value, label], i) =>
        h("button", { type: "button", class: `su-btn su-mark su-mark-${i}`, onclick: () => set(i) }, label));
      const box = h("div", { class: "su-volume" }, knob, ...marks);
      function set(i, quiet) {
        const at = Math.max(0, Math.min(2, i));
        const changed = d.loud !== LOUD[at][0];
        d.loud = LOUD[at][0];
        box.dataset.loud = d.loud;
        knob.setAttribute("aria-valuenow", String(at));
        knob.setAttribute("aria-valuetext", LOUD[at][1]);
        marks.forEach((m, n) => m.setAttribute("aria-pressed", String(n === at)));
        if (!quiet) { answer(4, changed); save(); }
      }
      const index = () => LOUD.findIndex(([v]) => v === d.loud);
      // Drag around the knob, or tap it to click to the next notch.
      let dragging = false, moved = false, startX = 0, startY = 0;
      knob.addEventListener("pointerdown", (e) => {
        dragging = true; moved = false; startX = e.clientX; startY = e.clientY;
        knob.setPointerCapture(e.pointerId);
      });
      knob.addEventListener("pointermove", (e) => {
        if (!dragging) return;
        if (Math.hypot(e.clientX - startX, e.clientY - startY) < 8 && !moved) return;
        moved = true;
        const r = knob.getBoundingClientRect();
        const deg = Math.atan2(e.clientX - (r.left + r.width / 2), r.top + r.height / 2 - e.clientY) * 180 / Math.PI;
        set(deg < -30 ? 0 : deg > 30 ? 2 : 1);
      });
      knob.addEventListener("pointerup", () => { if (dragging && !moved) set((index() + 1) % 3); dragging = false; });
      knob.addEventListener("pointercancel", () => { dragging = false; });
      knob.addEventListener("keydown", (e) => {
        const by = { ArrowRight: 1, ArrowUp: 1, ArrowLeft: -1, ArrowDown: -1 }[e.key];
        if (by) { e.preventDefault(); set(index() + by); }
      });
      set(index() < 0 ? 1 : index(), true);

      const hours = h("div", { class: "su-chips" }, ...[3, 4, 5].map((n) =>
        h("button", { type: "button", class: "su-btn su-chip su-hours", "aria-pressed": String(d.checkAfterHours === n), onclick: (e) => {
          d.checkAfterHours = n;
          for (const b of hours.children) b.setAttribute("aria-pressed", String(b === e.currentTarget));
          billy?.act("write");
          save();
        } }, `${n} hours`)));
      return [
        box,
        h("h3", { class: "su-h" }, "Bug me if I haven't eaten in"),
        hours,
        field("Call dinner at", d.dinnerAt, (v) => { d.dinnerAt = v; }, { type: "time", maxlength: false }),
      ];
    },
  ];

  /** A new page on the pane, coming in from the side it lives on. */
  function turn(kids, from) {
    pane.replaceChildren(...kids);
    pane.dataset.from = from;
    pane.style.animation = "none";
    void pane.offsetWidth; // restart the entrance
    pane.style.animation = "";
    scroll.scrollTop = 0;
  }

  function openList(from = "left") {
    const was = listing ? null : d.step;
    listing = true;
    form.classList.add("su-listing");
    form.classList.remove("su-one");
    react.textContent = "";
    ask.textContent = "What're we changin'?";
    const rows = partsOf(d).map(([name, now], i) => h("li", {}, h("button", { type: "button", class: "su-btn su-part", onclick: () => openPart(i) },
      h("span", { class: "su-part-name" }, name), h("span", { class: "su-part-now" }, now), h("span", { class: "su-part-go", "aria-hidden": "true" }, "›"))));
    turn([h("ul", { class: "su-parts" }, ...rows)], from);
    next.textContent = "Done";
    mood("opening");
    if (from) rows[was]?.firstChild.focus({ preventScroll: true });
    else { say(ask.textContent); ask.focus({ preventScroll: true }); } // the keys work from the first moment
  }
  function openPart(i) {
    listing = false;
    d.step = i;
    form.classList.remove("su-listing");
    form.classList.add("su-one");
    react.textContent = "";
    ask.textContent = QUESTIONS[i];
    turn(views[i](), "right");
    next.textContent = "Back to the list";
    ask.focus({ preventScroll: true });
  }

  function go(step, first) {
    const from = d.step;
    const forward = step > from;
    d.step = Math.max(0, Math.min(STEPS - 1, step));
    save();
    const line = forward ? reaction(from, d) : "";
    react.textContent = line || (d.step === 0 ? "Sit down. I'm Billy." : "");
    ask.textContent = QUESTIONS[d.step];
    turn(views[d.step](), first ? "" : forward ? "right" : "left");
    back.disabled = d.step === 0 && !onClose;
    next.textContent = d.step === STEPS - 1 ? "Send it to the kitchen" : "Next";
    count.textContent = `${d.step + 1} of ${STEPS}`;
    [...rail.children].forEach((li, i) => {
      li.classList.toggle("su-done", i < d.step);
      li.classList.toggle("su-now", i === d.step);
    });
    if (forward && !first) { const [m, gesture] = manner(from, d); mood(m); billy?.act(gesture); }
    else mood("opening");
    say(`${react.textContent} ${ask.textContent}`.trim());
    if (!first) ask.focus({ preventScroll: true });
  }

  function close() {
    form.remove();
  }

  /** Nothing typed is let go, and nothing closes, until the kitchen has it. */
  async function finish(result, line) {
    if (finished) return;
    finished = true;
    const backWas = back.disabled;
    scroll.inert = back.disabled = skip.disabled = next.disabled = true;
    const saved = await Promise.resolve(onDone(result)).catch(() => false);
    if (!saved) {
      finished = scroll.inert = skip.disabled = next.disabled = false;
      back.disabled = backWas;
      react.textContent = NOT_SAVED;
      mood("worried");
      say(NOT_SAVED);
      return;
    }
    try { sessionStorage.removeItem(DRAFT_KEY); } catch { /* private mode */ }
    if (!line) { close(); saved(); return; }
    react.textContent = line;
    mood(manner(STEPS - 1, d)[0]);
    billy?.act("serve");
    say(line);
    form.append(h("p", { class: "su-stamp", role: "status" }, "Order in!"));
    form.classList.add("su-leaving");
    setTimeout(() => { close(); saved(); }, 700);
  }

  el.append(form);
  if (listed) openList("");
  else go(d.step, true);
  // Tied to the keyboard, not to focus: a tap elsewhere must not move the button under the finger.
  const view = window.visualViewport;
  const sized = () => {
    if (!form.isConnected) return view.removeEventListener("resize", sized);
    form.classList.toggle("su-typing", view.height < document.documentElement.clientHeight * 0.75);
  };
  view?.addEventListener("resize", sized);
  import("./billy.js").then(({ createBilly }) => {
    billy = createBilly(cook);
    billy.setMood(face);
    billy.act("wave");
    flap(`${react.textContent} ${ask.textContent}`);
  }).catch(() => {});
  return { close };
}

/** The one question asked before a first dinner: a short sheet, and «none» is one tap. */
export function openAllergies(el, { onDone = () => {}, onClose = () => {}, speak = () => {} } = {}) {
  loadStyles();
  const picked = [];
  let extra = "";
  const all = () => unique([...picked, ...words(extra)]);
  const close = () => veil.remove();
  const go = h("button", { type: "submit", class: "su-btn su-next" }, "None. Feed us.");
  const relabel = () => { go.textContent = all().length ? "Got it. Call dinner." : "None. Feed us."; };
  const chips = ALLERGIES.map((a) => {
    const b = h("button", { type: "button", class: "su-btn su-chip su-allergy", "aria-pressed": "false" }, a);
    b.addEventListener("click", () => {
      const at = picked.indexOf(a);
      if (at < 0) picked.push(a); else picked.splice(at, 1);
      b.setAttribute("aria-pressed", String(at < 0));
      relabel();
    });
    return b;
  });
  const input = h("input", { class: "su-input", type: "text", maxlength: "300", autocomplete: "off", enterkeyhint: "done" });
  input.addEventListener("input", () => { extra = input.value; relabel(); });
  const sheet = h("form", { class: "su-sheet", role: "dialog", "aria-modal": "true", "aria-labelledby": "su-allergic", novalidate: true },
    h("h2", { class: "su-ask", id: "su-allergic", tabindex: "-1" }, "Anybody allergic?"),
    h("p", {}, "I ask before I call dinner. Once."),
    allergyLine(),
    h("div", { class: "su-chips" }, ...chips),
    h("label", { class: "su-field" }, h("span", { class: "su-label" }, "Another allergy"), input),
    go,
    h("button", { type: "button", class: "su-btn su-later", onclick: () => { close(); onClose(); } }, "Not now"));
  const veil = h("div", { class: "su-veil" }, sheet);
  sheet.addEventListener("submit", (e) => { e.preventDefault(); const list = all(); close(); onDone(list); });
  sheet.addEventListener("keydown", (e) => { if (e.key === "Escape") { close(); onClose(); } });
  sheet.addEventListener("touchstart", () => {}, { passive: true });
  el.append(veil);
  sheet.querySelector("h2").focus({ preventScroll: true });
  speak("Anybody allergic? I ask before I call dinner.");
  return { close };
}
