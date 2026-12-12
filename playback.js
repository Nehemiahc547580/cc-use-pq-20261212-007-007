import { createRequire } from "node:module";
import { readFileSync } from "node:fs";
import assert from "node:assert/strict";
import { studio } from "./studio.js";
const require = createRequire(import.meta.url);
const api =
  process.env.STUDIO_PLAYWRIGHT ||
  "/opt/ccusr/browser-runtime/node_modules/playwright";
assert.equal(require(api + "/package.json").version, "1.56.1");
const { chromium } = require(api);
const sizes = JSON.parse(readFileSync("dist/sizes.json"));
const browser = await chromium.launch();
const service = await studio();
async function play(width) {
  const context = await browser.newContext({ viewport: { width, height: 840 } });
  let requests = [],
    faults = [],
    seen = new Set();
  context.on("response", (res) => {
    const name = new URL(res.url()).pathname.slice(1);
    if (!name.endsWith(".js")) return;
    requests.push({
      name,
      status: res.status(),
      bytes: Number(res.headers()["content-length"]),
      encoding: res.headers()["content-encoding"],
    });
  });
  const page = await context.newPage();
  page.setDefaultTimeout(6000);
  page.on("pageerror", (err) => faults.push(err.message));
  const session = await context.newCDPSession(page);
  await session.send("Emulation.setCPUThrottlingRate", { rate: 2 });
  await page.addInitScript(() => {
    window.timing = { long: [], shifts: [] };
    for (let [type, name] of [
      ["longtask", "long"],
      ["layout-shift", "shifts"],
    ]) {
      new PerformanceObserver((list) => {
        for (let e of list.getEntries())
          window.timing[name].push({
            start: e.startTime,
            value: e.value ?? e.duration,
            user: e.hadRecentInput,
          });
      }).observe({ type, buffered: true });
    }
  });
  const phases = [];
  async function inspect(label, limit) {
    await page.evaluate(
      () =>
        new Promise((resolve) =>
          requestAnimationFrame(() => requestAnimationFrame(() => resolve())),
        ),
    );
    let loaded = requests.splice(0);
    let total = 0;
    for (let row of loaded) {
      assert.equal(row.status, 200);
      assert.equal(row.encoding, "br");
      assert.equal(row.bytes, sizes[row.name].br);
      total += row.bytes;
      seen.add(row.name);
    }
    phases.push({
      label,
      loaded,
      total,
      at: await page.evaluate(() => performance.now()),
    });
    assert.ok(total <= limit, JSON.stringify(phases));
  }
  await page.goto(service.url);
  await page.locator("#sample").click();
  await page.getByText("画面空缺").waitFor();
  await inspect("三轨就绪", 18 * 1024);
  assert(!seen.has("editor/cut.js"));
  assert(!seen.has("editor/check.js"));
  assert(seen.has("editor/engine.js"));
  await page.locator("#cursor").evaluate((el) => {
    for (let x = 0; x < 120; x++) {
      el.value = x * 1000;
      el.dispatchEvent(new Event("input"));
    }
    el.value = 5500;
    el.dispatchEvent(new Event("input"));
  });
  await page.getByText("00:00:05.500", { exact: true }).waitFor();
  assert.equal(await page.locator("#lens").textContent(), "画面空缺");
  await page.locator("#check").click();
  await page
    .getByText(/三轨齐全/)
    .first()
    .waitFor();
  await inspect("选区核对", 2048);
  await page.locator("#keyword").fill("桥头");
  await page.locator("#search").click();
  await page.locator("#hits li button").first().click();
  await page.locator("#lens").filter({ hasText: "桥头" }).waitFor();
  await page.locator("#cut").click();
  await page.getByPlaceholder("片段名称").fill("桥头原声");
  const click = (name) =>
    page.getByRole("button", { name, exact: true }).first().click();
  await click("收进片单");
  await page.locator("#editing li").first().waitFor();
  await inspect("首次剪辑", 3072);
  await click("撤销");
  await page.getByText(/^0 段/).waitFor();
  await click("重做");
  await page.getByText(/^1 段/).waitFor();
  await click("按成片定位");
  await page.getByText(/原始位置/).waitFor();
  let download = page.waitForEvent("download");
  await click("下载片单");
  let file = await (await download).path();
  let reel = JSON.parse(readFileSync(file));
  assert.equal(reel.clips[0].title, "桥头原声");
  assert(reel.sequence[0].media.lens.rows.length > 0);
  await click("移除");
  await page.getByText(/^0 段/).waitFor();
  await page.locator("#editing input[type=file]").setInputFiles(file);
  await page.getByText(/^1 段/).waitFor();
  await inspect("读回", 0);
  assert.deepEqual(faults, []);
  console.log(
    JSON.stringify({
      width,
      chromium: browser.version(),
      phases,
      timing: await page.evaluate(() => window.timing),
      clip: reel.clips[0],
      duration: reel.duration,
    }),
  );
  await context.close();
}
try {
  for (let width of [390, 1200, 390]) await play(width);
} finally {
  await browser.close();
  service.close();
}
