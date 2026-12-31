// The first screen, for somebody who has never been here: Billy, his line, and two ways in.
// Looking makes nothing on the server. It covers the counter; nothing of the counter can be reached under it.

export const HELLO = "I make sure you eat. You feed everybody else, I feed you.";
export const START = "Start using Billy";
export const DEMO = "Demo";
// One small line, under the buttons. The rest of the sign is in the setup, and on the counter after it.
export const FACTS = "I'm AI. Allergies? Read the label.";

function h(tag, attrs = {}, ...kids) {
  const node = document.createElement(tag);
  for (const [k, v] of Object.entries(attrs)) {
    if (k.startsWith("on")) node.addEventListener(k.slice(2), v);
    else node.setAttribute(k, v);
  }
  node.append(...kids);
  return node;
}

/** showWelcome({onSet, onDemo}) -> {close()} */
export function showWelcome({ onSet, onDemo }) {
  const room = document.querySelector(".gc-room");
  const cook = h("div", { class: "gc-hello-billy", "aria-hidden": "true" });
  const line = h("p", { class: "gc-hello-line", id: "gc-hello-line", tabindex: "-1" }, HELLO);
  const view = h("div", { class: "gc-welcome", role: "dialog", "aria-modal": "true", "aria-labelledby": "gc-hello-line" },
    h("div", { class: "gc-hello" },
      h("h2", { class: "gc-sign" }, "Billy's Galley"),
      cook,
      line,
      h("button", { type: "button", class: "gc-hello-set", onclick: onSet }, START),
      h("button", { type: "button", class: "gc-hello-demo", onclick: onDemo }, DEMO),
      h("p", { class: "gc-hello-facts" }, FACTS)));
  room.inert = true;
  document.body.append(view);
  line.focus({ preventScroll: true }); // the keys start here, with no ring on a button nobody chose
  import("./billy.js").then(({ createBilly }) => {
    if (!view.isConnected) return;
    const billy = createBilly(cook);
    billy.setMood("opening");
    billy.act("wave");
  }).catch(() => {});
  return {
    close() {
      room.inert = false;
      view.remove();
    },
  };
}
