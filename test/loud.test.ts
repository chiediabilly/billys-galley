// The iPhone with the ring switch off: the page has to be in «playback» whenever he opens his mouth.
import { describe, expect, test } from "bun:test";
import { createLoud } from "../public/loud.js";

function phone() {
  const log: string[] = [];
  let type = "auto";
  const audioSession = { get type() { return type; }, set type(v: string) { type = v; log.push(v); } };
  const players: any[] = [];
  const makeAudio = () => {
    const a: any = {
      attrs: {} as Record<string, string>, playing: false, src: "",
      setAttribute(k: string, v: string) { this.attrs[k] = v; },
      removeAttribute(k: string) { if (k === "src") this.src = ""; },
      load() {},
      play() { this.playing = true; return Promise.resolve(); },
      pause() { this.playing = false; },
    };
    players.push(a);
    return a;
  };
  const loud = createLoud({ nav: { audioSession }, makeAudio });
  const took = () => log.splice(0);
  return { loud, took, players, player: () => players[0] };
}
const settle = () => new Promise((done) => setTimeout(done, 0));

describe("the order of values", () => {
  test("first tap, line, microphone, line after the microphone, back from hidden", async () => {
    const { loud, took } = phone();
    loud.tap();
    expect(took()).toEqual(["playback"]);
    loud.speaking();
    expect(took()).toEqual([]);
    loud.mic();
    expect(took()).toEqual(["play-and-record"]);
    loud.micDone();
    expect(took()).toEqual(["playback"]);
    loud.speaking(); // saying «playback» again does nothing on WebKit: a real change does
    expect(took()).toEqual(["auto", "playback"]);
    loud.speaking();
    expect(took()).toEqual([]);
    loud.gone();
    expect(took()).toEqual([]);
    loud.tap();
    expect(took()).toEqual(["auto", "playback"]);
  });

  test("a context that was interrupted counts as sound away", () => {
    const { loud, took } = phone();
    loud.tap();
    took();
    loud.lost();
    loud.speaking();
    expect(took()).toEqual(["auto", "playback"]);
  });

  test("nothing touches the session while the microphone is open", () => {
    const { loud, took, player } = phone();
    loud.tap();
    loud.mic();
    took();
    loud.tap();
    loud.speaking();
    loud.heard();
    loud.lost();
    loud.gone();
    loud.tap();
    expect(took()).toEqual([]);
    expect(player().playing).toBe(false);
  });

  test("a phone without audioSession is left alone", () => {
    const loud = createLoud({ nav: {}, makeAudio: () => null });
    expect(() => { loud.tap(); loud.speaking(); loud.mic(); loud.micDone(); loud.quiet(); loud.gone(); }).not.toThrow();
  });
});

describe("the silent loop", () => {
  test("is made inside the first tap, looping, off the lock screen and AirPlay, and stops by itself", async () => {
    const { loud, player, players } = phone();
    expect(players).toHaveLength(0);
    loud.tap();
    expect(player().playing).toBe(true); // play() called with the finger still down
    await settle();
    expect(player().playing).toBe(false);
    expect(player()).toMatchObject({ loop: true, disableRemotePlayback: true });
    expect(player().attrs["x-webkit-airplay"]).toBe("deny");
    loud.tap();
    expect(players).toHaveLength(1);
  });

  test("runs only while he speaks", async () => {
    const { loud, player } = phone();
    loud.tap();
    loud.speaking();
    await settle();
    expect(player().playing).toBe(true); // the first tap's late stop must not cut the line
    loud.quiet();
    expect(player().playing).toBe(false);
  });

  test("is dropped when the page goes away or the microphone opens, and comes back for the next line", () => {
    const { loud, player } = phone();
    loud.tap();
    for (const leave of [() => loud.gone(), () => loud.mic()]) {
      loud.speaking();
      leave();
      expect(player().playing).toBe(false);
      expect(player().src).toBe("");
      loud.micDone();
      loud.speaking();
      expect(player().playing).toBe(true);
    }
  });

  test("is a real, silent WAV", () => {
    const { loud, player } = phone();
    loud.tap();
    const [head, data] = player().src.split(",");
    expect(head).toBe("data:audio/wav;base64");
    const file = Buffer.from(data, "base64");
    expect(file.toString("latin1", 0, 4) + file.toString("latin1", 8, 16)).toBe("RIFFWAVEfmt ");
    expect(file.readUInt32LE(40)).toBe(file.length - 44);
    expect(file.subarray(44).every((b) => b === 128)).toBe(true);
  });
});

describe("the page uses it", () => {
  test("only loud.js writes the session; the bell, the lines, the mic and hiding all go through it", async () => {
    const js = await Bun.file(new URL("../public/app.js", import.meta.url)).text();
    expect(js).not.toContain("audioSession");
    for (const call of ["loud.tap()", "loud.speaking()", "loud.quiet()", "loud.mic()", "loud.micDone()", "loud.gone()", "loud.lost()"])
      expect(js).toContain(call);
  });
});
