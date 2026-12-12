import test from "node:test";
import assert from "node:assert/strict";
import { Clock, span, stamp, upper } from "./time.js";
import { record } from "./session.js";
import { decode, session } from "./decode.js";
const points = [
  { local: 2000, global: 2100 },
  { local: 0, global: 50 },
  { local: 1000, global: 1050 },
];
test("输入乱序，以各自所在的相邻锚点校准", () => {
  let c = new Clock(points, "耳机");
  assert.equal(c.project(0), 50);
  assert.equal(c.project(1000), 1050);
  assert.equal(c.project(1500), 1575);
  assert.equal(c.project(1575, true), 1500);
  assert.equal(c.project(2000), 2100);
  assert.equal(c.project(2100, true), 2000);
  assert.equal(c.segments[1].ppm, 50000);
  assert.equal(points[0].local, 2000);
  assert.deepEqual(c.limits(), { begin: 50, end: 2100 });
});
test("分段映射半毫秒向上取整，逆向不能外推", () => {
  let c = new Clock(points);
  assert.equal(c.project(1010), 1061);
  assert.equal(c.project(1011), 1062);
  assert.throws(() => c.project(49, true), /超出/);
  assert.throws(() => c.project(2001), /超出/);
  assert.throws(() => c.range({ begin: 200, end: 2010 }), /超出/);
});
test("一整天上限的有理换算无溢出", () => {
  let c = new Clock([
    { local: 0, global: 0 },
    { local: 86400000, global: 81000000 },
  ]);
  assert.equal(c.project(86399984), 80999985);
  assert.equal(c.project(80999985, true), 86399984);
  assert.equal(stamp(86400000), "24:00:00.000");
  assert.equal(stamp(61002), "00:01:01.002");
});
test("校时出现异常时拒绝整个时钟", () => {
  assert.throws(() => new Clock([]));
  assert.throws(() => new Clock(points.slice(0, 1)));
  for (let extra of [
    { local: 1000, global: 1060 },
    { local: 1800, global: 800 },
    { local: 1900, global: 1950 },
    { local: 3000, global: NaN },
  ]) {
    assert.throws(() => new Clock(points.concat(extra)));
  }
  assert.throws(() => span(0, 0));
  assert.throws(() => span(1.5, 3));
});
test("同一人自相覆盖的转写不能作为多人对话", () => {
  const data = record(60).voice;
  const first = data.records[0];
  data.records.push({ ...first, id: "copy", speaker: "翻译" });
  const result = decode(data, "voice");
  assert.equal(result.rows[0].begin, 700);
  assert.equal(result.rows[1].begin, 700);
  data.records.at(-1).speaker = first.speaker;
  assert.throws(() => decode(data, "voice"), /重叠/);
});
test("设备编号在轨内唯一，跨轨相同可用", () => {
  const data = record(60);
  data.lens.records[0].id = data.watch.records[0].id;
  assert.ok(session(data));
  data.watch.records.reverse();
  assert.equal(decode(data.watch, "watch").rows[0].id, "w0");
  data.watch.records.push({ ...data.watch.records[0] });
  assert.throws(() => decode(data.watch, "watch"), /重复/);
});
test("无效帧或采样不能进入索引", () => {
  const raw = record(60);
  let lens = raw.lens.records[0];
  lens.tint = "blue";
  assert.throws(() => session(raw), /帧色/);
  lens.tint = "#FF00AA";
  raw.watch.records[1].pulse = 241;
  assert.throws(() => session(raw), /心率/);
  raw.watch.records[1].pulse = 120;
  raw.voice.records[0].words = "  ";
  assert.throws(() => session(raw), /文本/);
});
test("活动末尾截短而不是外推", () => {
  for (let seconds of [60, 61, 62, 100]) {
    const source = record(seconds);
    const decoded = session(source);
    assert.equal(decoded.end, seconds * 1000 + 700);
    for (let [name, track] of Object.entries(decoded.channels)) {
      assert.ok(track.rows.at(-1).end <= track.clock.limits().end, name);
      assert.equal(track.rows[0].source.begin, 0);
    }
  }
  assert.throws(() => record(59));
  assert.throws(() => record(7201));
});
test("相同界点的上界在最后一条同值记录之后", () => {
  let points = [{ t: 10 }, { t: 10 }, { t: 11 }];
  assert.equal(upper(points, 10, "t"), 2);
  assert.equal(upper(points, 9, "t"), 0);
  assert.equal(upper(points, 12, "t"), 3);
  assert.equal(upper([], 10, "t"), 0);
});
