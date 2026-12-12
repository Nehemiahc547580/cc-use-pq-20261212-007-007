export class MediaError extends Error {
  constructor(problem, place) {
    super(place ? place + " · " + problem : problem);
    this.name = "MediaError";
  }
}
export function expect(ok, problem, place) {
  if (!ok) throw new MediaError(problem, place);
}
export function ms(x, place) {
  expect(
    Number.isSafeInteger(x) && x >= 0 && x <= 86400000,
    "时间应为一天内的整数毫秒",
    place,
  );
  return x;
}
export function span(begin, end, place) {
  ms(begin, place);
  ms(end, place);
  expect(end > begin, "区间结束须晚于开始", place);
  return { begin, end };
}
export function stamp(time) {
  let s = Math.floor(time / 1000);
  return (
    [Math.floor(s / 3600), Math.floor(s / 60) % 60, s % 60]
      .map((x) => String(x).padStart(2, "0"))
      .join(":") +
    "." +
    String(time % 1000).padStart(3, "0")
  );
}
export function upper(points, time, field) {
  let low = 0,
    high = points.length;
  while (low < high) {
    let pivot = Math.floor((low + high) / 2);
    if (points[pivot][field] <= time) low = pivot + 1;
    else high = pivot;
  }
  return low;
}
export class Clock {
  constructor(anchors, name) {
    expect(
      Array.isArray(anchors) && anchors.length >= 2 && anchors.length <= 1000,
      "需要二到一千个校时点",
      name,
    );
    this.name = name;
    this.points = anchors
      .map((a) => {
        expect(a && typeof a === "object", "校时点须成对出现", name);
        return { local: ms(a.local, name), global: ms(a.global, name) };
      })
      .sort((a, b) => a.local - b.local);
    this.segments = [];
    for (let i = 1; i < this.points.length; i++) {
      let a = this.points[i - 1],
        b = this.points[i];
      expect(
        b.local > a.local && b.global > a.global,
        "校时序列重复或折返",
        name,
      );
      const rate = (b.global - a.global) / (b.local - a.local);
      expect(rate >= 0.9 && rate <= 1.1, "时钟漂移超出允许范围", name);
      this.segments.push({
        from: a.local,
        to: b.local,
        ppm: Math.round((rate - 1) * 1e6),
        offset: a.global - a.local,
      });
    }
  }
  project(time, inverse = false) {
    const [field, target] = inverse ? ["global", "local"] : ["local", "global"];
    ms(time, this.name);
    const index = upper(this.points, time, field) - 1;
    const start = this.points[index];
    expect(
      start && time <= this.points.at(-1)[field],
      "采样超出校时区间",
      this.name,
    );
    if (start[field] === time) return start[target];
    const end = this.points[index + 1];
    const source = BigInt(time - start[field]);
    const duration = BigInt(end[field] - start[field]);
    const delta = BigInt(end[target] - start[target]);
    return start[target] + Number((source * delta + duration / 2n) / duration);
  }
  range(record) {
    let { begin, end } = span(record.begin, record.end, this.name);
    return span(this.project(begin), this.project(end), this.name);
  }
  limits() {
    return { begin: this.points[0].global, end: this.points.at(-1).global };
  }
}
