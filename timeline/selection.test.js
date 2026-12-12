import test from "node:test";
import assert from "node:assert/strict";
import { record } from "../tracks/session.js";
import { Intervals, Timeline } from "./index.js";
import { Reel } from "./reel.js";
import { report } from "./quality.js";
import { subtitles, webVtt } from "./captions.js";
function fixture() {
  let raw = record(60);
  for (let name of ["lens", "voice", "watch"])
    raw[name].anchors = [
      { local: 0, global: 0 },
      { local: 60000, global: 60000 },
    ];
  return new Timeline(raw);
}
const line = fixture();
const add = (id, begin, end) => ({
  op: "append",
  clip: { id, title: id, begin, end },
});
test("长句中插入短句时仍可找到已开始的长句", () => {
  let index = new Intervals([
    { begin: 0, end: 500 },
    { begin: 50, end: 70 },
    { begin: 60, end: 95 },
    { begin: 700, end: 800 },
  ]);
  assert.equal(index.sample(100).length, 1);
  assert.equal(index.sample(60).length, 3);
  assert.equal(index.sample(95).length, 1);
  assert.equal(index.sample(500).length, 0);
  assert.deepEqual(index.coverage(20, 750), [{ begin: 500, end: 700 }]);
  assert.deepEqual(index.coverage(520, 620), [{ begin: 520, end: 620 }]);
  assert.deepEqual(index.coverage(90, 100), []);
});
test("精确边界采用右边一帧，缺口不使用上次读数", () => {
  assert.equal(line.at(199).lens.id, "f0-0");
  assert.equal(line.at(200).lens.id, "f0-1");
  assert.equal(line.at(5000).lens, null);
  assert.equal(line.at(6000).lens.id, "f6-0");
  assert.equal(line.at(19000).watch, null);
  assert.equal(line.at(1200).voice.length, 2);
  assert.throws(() => line.at(60000));
});
test("选区视窗分箱保留峰值、重叠人数和空帧", () => {
  const result = line.window(0, 6000, 6);
  assert.equal(result.bins.length, 6);
  assert.equal(result.bins[1].speakers, 2);
  assert.equal(result.bins[5].tint, null);
  const packed = line.window(0, 6000, 1);
  assert.equal(packed.bins[0].max, Math.max(...result.bins.map((r) => r.max)));
  assert.equal(packed.bins[0].peak, 5);
  assert.equal(line.window(0, 11, 5).bins.at(-1).right, 11);
  assert.throws(() => line.window(0, 60001, 1));
  assert.throws(() => line.window(2, 23, 0));
});
test("搜索支持标题和字幕，页边不能吞掉同刻素材", () => {
  let first = line.find({ term: "出发", limit: 1 });
  let second = line.find({ term: "出发", offset: 1, limit: 2 });
  assert.equal(first.hits[0].begin, 0);
  assert.notEqual(first.hits[0].id, second.hits[0].id);
  assert.equal(first.count, second.count);
  let part = line.find({ term: "领队", begin: 100, end: 800 });
  assert.equal(part.hits[0].begin, 100);
  assert.equal(part.hits[0].end, 800);
  assert.equal(line.find({ term: "无人区" }).count, 0);
  assert.throws(() => line.find({ term: " " }));
});
test("多人同时讲话在覆盖时长内只算一次", () => {
  const value = report(line, 0, 6000);
  assert.equal(value.complete, 3400);
  assert.equal(value.tracks.voice.missing, 2600);
  assert.equal(value.tracks.lens.missing, 1000);
  assert.deepEqual(value.best, { begin: 0, end: 1700 });
  assert.equal(value.blank, 0);
  assert.deepEqual(value.first.absent, ["voice"]);
});
test("三条空轨也能说明整段缺失", () => {
  let raw = record(60);
  for (let k of ["voice", "watch", "lens"]) raw[k].records = [];
  let empty = new Timeline(raw);
  let value = report(empty, 0, 6000);
  assert.equal(value.complete, 0);
  assert.equal(value.blank, 6000);
  assert.equal(value.best, null);
  assert.equal(value.tracks.watch.gaps, 1);
});
test("成片可重复引用原段，定位尊重重排和裁切", () => {
  let reel = new Reel(line);
  reel.edit(add("a", 100, 2000), 0);
  reel.edit(add("b", 1000, 1400), 1);
  assert.equal(reel.seek(1899).position, 1999);
  assert.equal(reel.seek(1900).position, 1000);
  assert.equal(reel.seek(1900).clip, "b");
  let view = reel.edit({ op: "move", id: "b", to: 0 }, 2);
  assert.equal(view.duration, 2300);
  assert.equal(reel.seek(400).position, 100);
  view = reel.edit({ op: "trim", id: "a", begin: 5000, end: 7000 }, 3);
  assert.deepEqual(view.clips[1].holes, [{ begin: 5000, end: 6000 }]);
  assert.equal(reel.seek(401).frame.lens, null);
  assert.throws(() => reel.seek(2400));
  assert.throws(() => reel.seek(-1));
});
test("导出覆盖拆段并维持成片时间，空档跟随", () => {
  let reel = new Reel(line);
  reel.edit(add("start", 1000, 1500), 0);
  reel.edit(add("end", 4950, 6300), 1);
  let exported = reel.export();
  let lens = exported.sequence[1].media.lens;
  assert.equal(lens.rows[0].begin, 500);
  assert.equal(lens.rows[0].in, 4950);
  assert.equal(lens.rows[0].out, 5000);
  assert.deepEqual(lens.missing, [{ begin: 550, end: 1550 }]);
  assert.equal(lens.rows.at(-1).end, 1850);
  exported.clips[0].begin = 1234;
  assert.equal(reel.seek(0).position, 1000);
});
test("读回重建来源片段，不接受换源或伪造派生结果", () => {
  let reel = new Reel(line);
  reel.edit(add("a", 20, 1300), 0);
  const result = reel.export();
  result.sequence = [];
  result.duration = 9000;
  let next = new Reel(line);
  assert.equal(next.edit({ op: "load", file: result }, 0).duration, 1280);
  assert.deepEqual(next.export(), reel.export());
  assert.throws(
    () => next.edit({ op: "load", file: { ...result, source: "other" } }, 1),
    /来源/,
  );
  assert.equal(next.revision, 1);
});
test("失败写入不清除撤销后的重做机会", () => {
  let reel = new Reel(line);
  reel.edit(add("s", 100, 900), 0);
  reel.edit({ op: "remove", id: "s" }, 1);
  assert.throws(() => reel.export());
  reel.edit({ op: "undo" }, 2);
  assert.throws(() => reel.edit(add("s", 1000, 1500), 3));
  assert.throws(() => reel.edit(add("y", 1000, 1005), 3));
  assert.throws(() => reel.edit({ op: "redo" }, 1));
  assert.equal(reel.view().canRedo, true);
  assert.equal(reel.edit({ op: "redo" }, 3).clips.length, 0);
  reel.edit({ op: "undo" }, 4);
  reel.edit(add("x", 800, 1000), 5);
  assert.equal(reel.view().canRedo, false);
});
test("双声字幕在进入和退出时完整切换，不越剪辑接缝", () => {
  let reel = new Reel(line);
  reel.edit(add("s", 950, 1600), 0);
  reel.edit(add("b", 1200, 1400), 1);
  const cues = subtitles(reel);
  assert.deepEqual(
    cues.map((c) => c.lines.length),
    [1, 2, 1, 2],
  );
  assert.deepEqual(
    cues.map((c) => c.begin),
    [0, 50, 550, 650],
  );
  assert.equal(cues.at(-1).end, 850);
  assert.match(webVtt(reel), /00:00:00.650 --> 00:00:00.850/);
});
test("文本中的控制字符和标记不会另开时间段", () => {
  let raw = record(60);
  raw.voice.records[0].words = "换行\n\n--> & <i>";
  let reel = new Reel(new Timeline(raw));
  reel.edit(add("a", 700, 900), 0);
  assert.match(webVtt(reel), /换行 --&gt; &amp; &lt;i&gt;/);
});
