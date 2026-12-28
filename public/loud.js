// An iPhone with the ring switch off plays the page only while it is in «playback». WebKit drops it back to
// the muted kind, and saying «playback» again does nothing there (bug 323104): a real change of value does.

/** Half a second of nothing: 8 kHz, one 8-bit channel, where 128 is silence. */
function silentWav(samples = 4000) {
  const le = (n, size) => Array.from({ length: size }, (_, i) => String.fromCharCode((n >> (8 * i)) & 255)).join("");
  return "data:audio/wav;base64," + btoa(
    "RIFF" + le(36 + samples, 4) + "WAVEfmt " + le(16, 4) + le(1, 2) + le(1, 2) + le(8000, 4) + le(8000, 4) + le(1, 2) + le(8, 2) +
    "data" + le(samples, 4) + "\x80".repeat(samples));
}

export function createLoud({ nav = navigator, makeAudio = () => document.createElement("audio") } = {}) {
  let recording = false; // the microphone is open: the session is not to be touched
  let away = false; // something since the last line may have muted the page
  let wanted = false; // he is speaking
  let primed = false; // the loop has been started by a finger once
  let player = null;
  const SRC = silentWav();
  const set = (type) => { try { nav.audioSession.type = type; } catch {} };

  function heard() {
    const s = nav.audioSession;
    if (recording || !s) return;
    if (away && s.type === "playback") set("auto");
    if (s.type !== "playback") set("playback");
    away = false;
  }

  // The second belt: an <audio> element playing silence keeps the iPhone on the loud side.
  function run() {
    if (!player) {
      player = makeAudio();
      if (!player) return;
      player.loop = true;
      player.disableRemotePlayback = true;
      player.setAttribute("x-webkit-airplay", "deny");
      player.setAttribute("playsinline", "");
    }
    if (!player.src) player.src = SRC;
    player.play()?.then(() => { primed = true; if (!wanted) player.pause(); }, () => {});
  }
  function quiet() {
    wanted = false;
    player?.pause();
  }
  /** Stopped and emptied, so no player is left on the lock screen or over the microphone. */
  function drop() {
    quiet();
    if (!player?.src) return;
    player.removeAttribute("src");
    player.load();
  }

  return {
    heard,
    quiet,
    /** A finger on the screen. */
    tap() {
      if (recording) return;
      heard();
      if (!primed) run();
    },
    speaking() {
      if (recording) return;
      heard();
      wanted = true;
      run();
    },
    mic() {
      drop();
      recording = away = true;
      set("play-and-record");
    },
    micDone() {
      recording = false;
      set("playback"); // still «away»: the next line passes through once more
    },
    gone() {
      away = true;
      drop();
    },
    lost() {
      away = true;
    },
  };
}
