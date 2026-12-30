import { sprites } from "../desktop/src/year/art";
// A single offline document avoids file:// canvas origin restrictions in WebKit.
const assets = await Promise.all(
  sprites.map(
    async (path) =>
      "data:image/png;base64," +
      Buffer.from(
        await Bun.file("desktop/public/" + path).arrayBuffer(),
      ).toString("base64"),
  ),
);
const result = await Bun.build({
  entrypoints: ["desktop/src/year/mac.ts"],
  target: "browser",
  format: "iife",
  minify: true,
});
if (!result.success) throw new AggregateError(result.logs);
await Bun.write(
  process.argv[2],
  `<!doctype html><meta charset="utf-8"><meta http-equiv="Content-Security-Policy" content="default-src 'none'; script-src 'unsafe-inline'; style-src 'unsafe-inline'; img-src data:"><body style="margin:0;background:#101334;overflow:hidden"><script>const assets=${JSON.stringify(assets)};${await result.outputs[0].text()}</script>`,
);
