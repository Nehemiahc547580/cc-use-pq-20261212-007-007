import test from "node:test";
import assert from "node:assert/strict";
import { mkdtempSync, readFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { brotliDecompressSync } from "node:zlib";
import { build } from "../press.js";
import { studio } from "../studio.js";
import { Timeline } from "../timeline/index.js";
const root = mkdtempSync(join(tmpdir(), "field-release-"));
const sizes = build(root, 61);
test("每个发布资源均可从压缩文件无损读回", () => {
  for (let [name, spec] of Object.entries(sizes)) {
    let file = readFileSync(join(root, name));
    let zipped = readFileSync(join(root, name + ".br"));
    assert.equal(spec.raw, file.length);
    assert.equal(spec.br, zipped.length);
    assert.deepEqual(brotliDecompressSync(zipped), file);
  }
});
test("动态页面与处理器使用版本化地址，引用指向当前构建", () => {
  for (let [name, item] of Object.entries(sizes)) {
    if (!name.endsWith(".js")) continue;
    let text = readFileSync(join(root, name), "utf8");
    for (let child of item.imports)
      assert.ok(text.includes("?v=" + sizes[child].version), child);
  }
  const main = readFileSync(join(root, "editor/main.js"), "utf8");
  assert.match(main, /import\("\.\/cut.js\?v=/);
  assert.match(main, /import\("\.\/check.js\?v=/);
  assert.match(main, /new URL\("\.\/engine.js\?v=/);
});
test("打包后场记能按原时间读取，最后一句不越过录制终点", () => {
  const raw = JSON.parse(readFileSync(join(root, "editor/record.json")));
  let time = new Timeline(raw);
  assert.equal(time.info().id, "walk-61");
  assert.equal(time.info().end, 61700);
  assert.equal(time.at(61699).voice[0].id, "v60");
  assert.equal(time.at(61699).watch, null);
  assert.equal(time.at(61699).lens, null);
});
test("同一脚本版本命中可长存，旧版本请求不会收到新内容", async (t) => {
  const service = await studio(0, root);
  t.after(service.close);
  const main = await fetch(service.url);
  assert.equal(main.status, 200);
  assert.equal(main.headers.get("cache-control"), "no-store");
  const address = service.url + "/editor/main.js?v=";
  const ok = await fetch(address + sizes["editor/main.js"].version);
  assert.match(ok.headers.get("cache-control"), /immutable/);
  assert.equal(
    await ok.text(),
    readFileSync(join(root, "editor/main.js"), "utf8"),
  );
  assert.equal((await fetch(address + "old")).status, 410);
  assert.equal((await fetch(service.url + "/studio.js")).status, 404);
});
