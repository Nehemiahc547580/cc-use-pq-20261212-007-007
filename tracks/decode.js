import { Clock, expect, ms, span } from "./time.js";
export const names = ["watch", "voice", "lens"];
export function text(value, max, place) {
  expect(
    typeof value === "string" && value.trim() && value.length <= max,
    "文本为空或过长",
    place,
  );
  return value.trim();
}
export function key(value) {
  expect(
    typeof value === "string" && /^[a-z0-9_-]{1,64}$/i.test(value),
    "无效记录编号",
  );
  return value;
}
function watch(row) {
  let { pulse, intensity } = row;
  expect(
    Number.isInteger(pulse) && pulse >= 25 && pulse <= 240,
    "心率超出记录范围",
    row.id,
  );
  expect(
    Number.isInteger(intensity) && intensity >= 0 && intensity <= 10,
    "强度超出记录范围",
    row.id,
  );
  return { pulse, intensity };
}
function voice(row) {
  return {
    speaker: text(row.speaker, 32, row.id),
    words: text(row.words, 1024, row.id),
  };
}
function lens(row) {
  expect(/^#[0-9a-f]{6}$/i.test(row.tint), "帧色无效", row.id);
  return { caption: text(row.caption, 200, row.id), tint: row.tint };
}
const adapters = { watch, voice, lens };
export function decode(track, name) {
  expect(
    names.includes(name) && track && Array.isArray(track.records),
    "轨道不完整",
    name,
  );
  const clock = new Clock(track.anchors, name);
  const ids = new Set();
  expect(track.records.length <= 100000, "单轨样本过多", name);
  const rows = track.records
    .map((raw) => {
      expect(raw && typeof raw === "object", "记录无效", name);
      const id = key(raw.id);
      expect(!ids.has(id), "编号重复", id);
      ids.add(id);
      const payload = adapters[name](raw);
      const source = span(raw.begin, raw.end, id);
      return { id, source, ...payload, ...clock.range(source) };
    })
    .sort(
      (a, b) => a.begin - b.begin || a.end - b.end || a.id.localeCompare(b.id),
    );
  let previous;
  const lastBySpeaker = new Map();
  for (let row of rows) {
    if (name === "voice") previous = lastBySpeaker.get(row.speaker);
    expect(!previous || previous.end <= row.begin, "同一通道记录重叠", row.id);
    if (name === "voice") lastBySpeaker.set(row.speaker, row);
    else previous = row;
  }
  return { clock, rows, name };
}
export function session(raw) {
  expect(raw?.format === "field-1", "无法识别记录格式");
  const id = key(raw.id),
    title = text(raw.title, 100, id);
  const channels = Object.fromEntries(
    names.map((name) => [name, decode(raw[name], name)]),
  );
  let limits = names.map((name) => channels[name].clock.limits());
  let begin = Math.min(...limits.map((t) => t.begin)),
    end = Math.max(...limits.map((t) => t.end));
  return { channels, id, title, begin, end };
}
