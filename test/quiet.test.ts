import { expect, test } from "bun:test";
// The real server on a real port: somebody who reads for a while and then taps is still on the line.
test("fourteen quiet seconds, then a tap on the same line", async () => {
  const port = 8971;
  const server = Bun.spawn(["bun", "server.ts"], { cwd: import.meta.dir + "/..", env: { ...process.env, BILLY_FAKE: "1", BILLY_DB: ":memory:", PORT: String(port) }, stdout: "pipe", stderr: "ignore" });
  try {
    await server.stdout.getReader().read(); // «Billy's Galley on …»
    let heard = "", closed = false;
    const line = await Bun.connect({ hostname: "localhost", port, socket: { data: (_, d) => { heard += d.toString(); }, close: () => { closed = true; } } });
    const ask = () => line.write(`GET /manifest.json HTTP/1.1\r\nHost: localhost:${port}\r\n\r\n`);
    ask();
    await Bun.sleep(14_000);
    expect(closed).toBe(false);
    heard = "";
    ask();
    await Bun.sleep(500);
    expect(heard).toStartWith("HTTP/1.1 200");
    line.end();
  } finally { server.kill(); }
}, 20_000);
