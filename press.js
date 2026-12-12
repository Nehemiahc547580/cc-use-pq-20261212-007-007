import { mkdirSync, readFileSync, writeFileSync } from "node:fs";
import { join, dirname } from "node:path";
import { createHash } from "node:crypto";
import { brotliCompressSync, constants } from "node:zlib";
import { pathToFileURL } from "node:url";
import { record } from "./tracks/session.js";
const inputs = [
  "editor/main.js",
  "editor/link.js",
  "editor/transport.js",
  "editor/check.js",
  "timeline/quality.js",
  "editor/draw.js",
  "editor/index.html",
  "editor/style.css",
  "tracks/time.js",
  "tracks/decode.js",
  "editor/engine.js",
  "editor/cut.js",
  "timeline/index.js",
  "timeline/reel.js",
  "timeline/captions.js",
];
export function build(root = "dist", seconds = 3600) {
  const versions = new Map();
  function compile(path) {
    if (versions.has(path)) return versions.get(path);
    let data = readFileSync(path, "utf8");
    let references = [];
    data = data.replace(/"(\.\.?\/[\w./-]+\.js)"/g, (_, spec) => {
      let child = join(dirname(path), spec);
      if (!inputs.includes(child)) throw Error("缺少应用模块 " + child);
      const item = compile(child);
      references.push(child);
      return '"' + spec + "?v=" + item.version + '"';
    });
    let version = createHash("sha256").update(data).digest("hex").slice(0, 12);
    let item = { version, data, references };
    versions.set(path, item);
    return item;
  }
  for (let name of inputs) compile(name);
  let page = versions.get("editor/index.html");
  page.data = page.data.replace(
    'src="main.js"',
    'src="main.js?v=' + versions.get("editor/main.js").version + '"',
  );
  versions.set("editor/record.json", {
    data: JSON.stringify(record(seconds)),
    references: [],
  });
  const sizes = {};
  for (let [path, item] of versions) {
    let target = join(root, path);
    mkdirSync(dirname(target), { recursive: true });
    let bytes = Buffer.from(item.data);
    const br = brotliCompressSync(bytes, {
      params: { [constants.BROTLI_PARAM_QUALITY]: 5 },
    });
    writeFileSync(target, bytes);
    writeFileSync(target + ".br", br);
    sizes[path] = {
      raw: bytes.length,
      br: br.length,
      version: item.version,
      imports: item.references,
    };
  }
  writeFileSync(join(root, "sizes.json"), JSON.stringify(sizes, null, 2));
  return sizes;
}
if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href)
  console.log(build());
