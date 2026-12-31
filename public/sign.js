// The sign on the counter: who Billy is not, and the small print.
// showSign() after the first laugh · noticeButton() under My table · tellAllergy(rail) on the first dinner call.

const SIGN = "gc-sign"; // "up" until Fine, then "fine"
const DINNER = "gc-sign-dinner";
const AFTER_MS = 700; // a beat after the laugh

export const NOTICE = "NOTICE FROM THE MANAGEMENT";
export const INTRO = "Billy is a cartoon run by AI. He is not a doctor, a dietitian or a nurse. He once put a Band-Aid on a ham.";
export const SERIOUS = [
  "His count is a guess, kept out of sight. Don't make medical decisions with it.",
  "Allergies: he can get it wrong. Read the label, every time.",
  "If food or your health worries you, talk to a real person who went to school for it.",
];
export const LUNCH = "About lunch, though, listen to him.";
export const ALLERGY_LINE = "He can get it wrong. Read the label, every time.";
// Every claim here is read off the code; test/sign.test.ts holds the numbers to it.
export const SMALL_PRINT = [
  "What you say or type is sent to AI services: ElevenLabs hears your voice and speaks his lines, Anthropic does the thinking.",
  "With it go your name and the names at your table, who is a kid, allergies and foods you never eat, the time, today's check, tonight's dinner, his last few lines and the last things you said.",
  "He keeps a rough count you never see: food tables from USDA FoodData Central (U.S.) and CREA (Italy), with our own names and portion sizes.",
  "This app does not store your recordings.",
  "If you turn on messages, the push service of your device (Apple, Google, Mozilla or Microsoft) carries them, sealed so it cannot read them. Its address for your device is kept until you turn them off, Wipe, or your counter is erased; your quiet hours stay with your counter.",
  "No sign-up. A cookie with a random number, “billy”, keeps your counter yours. The guided tour adds a second, “billy-judge”, so it never touches your own check. Each lasts 30 days after it was last used.",
  "Your checks and your table are kept until 30 days after your last visit, then erased. So are his notes: what you turned down for dinner, his last few lines, your time zone, the day you sounded low, and how he read a phrase of yours.",
  "He also times himself: how long an answer took (when, what kind of turn, milliseconds), under that random number, never what you said or ate. Only the newest 300 of everybody's are kept, and Wipe erases yours.",
  "His spoken lines are saved for 7 days, so he need not record one twice. Anything he says that is about you is saved for you alone.",
  "Wipe everything, under My table, erases your checks, your table, what he remembers and your saved lines, at once. Bare counts of your turns and the voice you used stay under a new random number for up to 8 days, so the daily limits hold. Safety copies are made daily and go within 3 days after a Wipe. Wipe cannot call back what already went to the AI services.",
  "Your own phone keeps a few notes too: a line you typed and have not sent, a table you have not finished setting, and which cards and buttons you have used.",
  "Billy is made for grown-ups.",
];

const get = (k) => { try { return localStorage.getItem(k); } catch { return null; } };
const set = (k, v) => { try { v == null ? localStorage.removeItem(k) : localStorage.setItem(k, v); } catch {} };

function h(tag, attrs = {}, ...kids) {
  const node = document.createElement(tag);
  for (const [k, v] of Object.entries(attrs)) {
    if (k.startsWith("on")) node.addEventListener(k.slice(2), v);
    else node.setAttribute(k, v);
  }
  node.append(...kids);
  return node;
}
const button = (cls, label, onclick) => h("button", { type: "button", class: `sg-btn ${cls}`, onclick }, label);

function board(onFine, onPrint) {
  return h("div", { class: "sg-board" },
    h("h2", { class: "sg-title" }, NOTICE),
    h("p", { class: "sg-text" }, INTRO),
    ...SERIOUS.map((line) => h("p", { class: "sg-text sg-serious" }, line)),
    h("div", { class: "sg-row" }, button("sg-print", "The small print", onPrint), button("sg-fine", "Fine", onFine)),
    h("p", { class: "sg-lunch" }, LUNCH));
}

let waiting = 0;
const counterSign = () => document.querySelector(".sg-counter");

function putAway() {
  clearTimeout(waiting);
  set(SIGN, "fine");
  counterSign()?.remove();
}

/** A sheet over everything: the sign again, or its small print. */
function open(view) {
  const sheet = h("dialog", { class: "sg-sheet", tabindex: "-1", "aria-label": "Notice from the management" });
  const shut = () => { sheet.close(); sheet.remove(); };
  const print = () => {
    sheet.replaceChildren(h("div", { class: "sg-paper" },
      h("h2", { class: "sg-head", tabindex: "-1" }, "The small print"),
      ...SMALL_PRINT.map((line) => h("p", {}, line)),
      button("sg-done", "Done", shut)));
    sheet.scrollTop = 0;
    sheet.querySelector("h2").focus({ preventScroll: true });
  };
  sheet.addEventListener("cancel", (e) => { e.preventDefault(); shut(); });
  sheet.addEventListener("keydown", (e) => e.stopPropagation()); // Esc here is not Esc in the setup behind
  sheet.addEventListener("click", (e) => { if (e.target === sheet) shut(); });
  if (view !== "print") sheet.append(board(() => { putAway(); shut(); }, print));
  document.body.append(sheet);
  sheet.showModal();
  sheet.focus({ preventScroll: true }); // no ring on a button nobody chose
  if (view === "print") print();
}

// On the counter, above the check. Nothing is covered: he can be talked to with it still up.
function mount() {
  const counter = document.getElementById("gc-scroll");
  if (!counter || counterSign()) return;
  counter.prepend(h("aside", { class: "sg-counter", "aria-label": "Notice from the management" },
    board(putAway, () => open("print"))));
}

/** First visit only, after the first laugh. */
export function showSign() {
  if (get(SIGN)) return;
  set(SIGN, "up");
  waiting = setTimeout(mount, AFTER_MS);
}

/** Wipe: the next visit is a first visit. */
export function forgetSign() {
  clearTimeout(waiting);
  counterSign()?.remove();
  set(SIGN, null);
  set(DINNER, null);
}

export const noticeButton = () => button("sg-again", "The house notice", () => open("sign"));
export const allergyLine = () => h("p", { class: "sg-allergy" }, ALLERGY_LINE);

let firstCall = false;
/** The first dinner he ever calls carries the allergy line on its ticket. */
export function tellAllergy(rail) {
  const ticket = rail.firstElementChild;
  if (!ticket) return;
  // Dinner comes before the sign: it moves under the check.
  const sign = counterSign();
  if (sign) document.getElementById("gc-check").after(sign);
  if (!get(DINNER)) { firstCall = true; set(DINNER, "1"); }
  if (firstCall && !ticket.querySelector(".sg-allergy")) ticket.append(allergyLine());
}

// Put up on an earlier look and never answered: still there.
if (typeof document !== "undefined" && get(SIGN) === "up") mount();
