import test from "node:test";
import assert from "node:assert/strict";
import { Engine } from "./engine.js";
import { Shuttle } from "./transport.js";
import { Link } from "./link.js";
import { record } from "../tracks/session.js";
function rig() {
  let now = 0;
  let queue = new Map(),
    serial = 0;
  let frames = [],
    states = [];
  const s = new Shuttle({
    begin: () => 100,
    end: () => 300,
    now: () => now,
    notify: (running, err) => states.push({ running, err }),
    schedule: (fn) => {
      queue.set(++serial, fn);
      return serial;
    },
    drop: (id) => queue.delete(id),
    position: (at) => frames.push(at),
  });
  return {
    s,
    frames,
    queue,
    states,
    step: async (ms) => {
      now += ms;
      let [id, fn] = [...queue.entries()][0];
      queue.delete(id);
      await fn();
    },
  };
}
test("播放依照时钟而非回调次数，末帧只取一次", async () => {
  const { s, step, frames, queue } = rig();
  s.start(100);
  await step(12);
  await step(55);
  await step(220);
  assert.deepEqual(frames, [112, 167, 299]);
  assert.equal(queue.size, 0);
  assert.equal(s.running, false);
});
test("长帧跨过多圈也能落到正确采集点", async () => {
  const { s, step, frames, queue } = rig();
  s.loop = true;
  s.start(230);
  await step(495);
  assert.deepEqual(frames, [125]);
  s.stop();
  assert.equal(queue.size, 0);
  s.start(299);
  await step(1);
  assert.equal(frames.at(-1), 101);
});
test("播放中异步切换活动，旧回调不得发起下一帧", async () => {
  const { s, step, queue } = rig();
  let release;
  s.render = () => new Promise((resolve) => (release = resolve));
  s.start(100);
  const pending = step(20);
  s.stop();
  s.start(200);
  release();
  await pending;
  assert.equal(queue.size, 1);
});
test("渲染失败结束播放并告知原因", async () => {
  const { s, step, states, queue } = rig();
  s.render = () => {
    throw Error("采集点已失效");
  };
  s.start(100);
  await step(20);
  assert.equal(states.at(-1).err.message, "采集点已失效");
  assert.equal(queue.size, 0);
});
test("视窗乱序回报只交付最后选择", async () => {
  const worker = {
    postMessage(m) {
      this.latest = m;
    },
  };
  let link = new Link(worker);
  let one = link.newest("time", "at", 100);
  const id = worker.latest.id;
  let two = link.newest("time", "at", 200);
  worker.onmessage({ data: { id: worker.latest.id, ok: true, value: 200 } });
  worker.onmessage({ data: { id, ok: true, value: 100 } });
  assert.equal(await two, 200);
  assert.equal(await one, undefined);
  assert.equal(link.pending.size, 0);
});
test("旧记录迟到的失败不能影响新场记", async () => {
  let requests = [];
  let worker = { postMessage: (m) => requests.push(m) };
  const link = new Link(worker);
  let stale = link.newest("find", "find", {});
  let opening = link.open({});
  worker.onmessage({
    data: { id: requests[1].id, ok: true, value: { epoch: 3 } },
  });
  await opening;
  worker.onmessage({ data: { id: requests[0].id, ok: false, error: "过时" } });
  assert.equal(await stale, undefined);
  assert.equal(link.epoch, 3);
});
test("处理器退出时拒绝待处理调用并释放引用", async () => {
  let ended = false;
  let link = new Link({
    postMessage() {},
    terminate() {
      ended = true;
    },
  });
  let result = link.send("at", 0);
  link.close();
  await assert.rejects(result, /中断/);
  await assert.rejects(link.send("at", 1), /不可用/);
  assert.equal(link.pending.size, 0);
  assert.equal(ended, true);
});
test("整轨导入失败仍可使用原剪辑，成功换源拒绝迟到的剪辑", () => {
  let engine = new Engine();
  let raw = record(61);
  let { epoch } = engine.open(raw);
  const edit = {
    kind: "edit",
    epoch,
    arg: {
      revision: 0,
      action: {
        op: "append",
        clip: { id: "intro", begin: 700, end: 2900, title: "片头" },
      },
    },
  };
  assert.equal(engine.dispatch(edit).duration, 2200);
  raw.watch.anchors[0].global = 50000;
  assert.throws(() => engine.open(raw), /折返/);
  assert.equal(engine.dispatch({ kind: "export", epoch }).source, "walk-61");
  engine.open(record(90));
  assert.throws(() => engine.dispatch(edit), /已切换/);
  assert.equal(engine.dispatch({ kind: "view", epoch: 2 }).duration, 0);
});
test("从字幕检索进入剪辑，回读后跳回原画面且缺帧可辨", () => {
  const engine = new Engine();
  const { epoch } = engine.open(record(3600));
  function command(kind, arg) {
    return engine.dispatch({ kind, arg, epoch });
  }
  const found = command("find", { term: "领队", limit: 3 });
  assert.equal(found.count, 1200);
  const first = found.hits[0];
  let frame = command("at", first.begin);
  assert.equal(frame.voice[0].id, first.id);
  const range = { begin: first.begin, end: 6200 };
  const coverage = command("report", range);
  assert.equal(coverage.tracks.lens.gaps, 1);
  assert.ok(coverage.complete > 0);
  const edit = (revision, action) => command("edit", { revision, action });
  let view = edit(0, {
    op: "append",
    clip: { ...range, id: "c", title: "起点" },
  });
  assert.equal(view.duration, 5500);
  const cut = command("export");
  assert.equal(cut.sequence[0].media.lens.missing.length, 1);
  assert.equal(command("seek", 4800).frame.lens, null);
  assert.match(command("vtt"), /领队/);
  edit(1, { op: "remove", id: "c" });
  assert.throws(() => command("export"), /为空/);
  edit(2, { op: "load", file: cut });
  assert.deepEqual(command("seek", 0).frame, frame);
  assert.deepEqual(command("export"), cut);
});
