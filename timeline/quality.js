import { names } from "../tracks/decode.js";
export function report(timeline, begin, end) {
  timeline.validate(begin, end);
  const tracks = {};
  const edges = new Set([begin, end]);
  for (let name of names) {
    const gaps = timeline.tracks[name].coverage(begin, end);
    let total = 0,
      longest = null;
    for (let gap of gaps) {
      edges.add(gap.begin);
      edges.add(gap.end);
      let length = gap.end - gap.begin;
      total += length;
      if (!longest || length > longest.end - longest.begin) longest = gap;
    }
    tracks[name] = { gaps: gaps.length, missing: total, longest };
  }
  const boundaries = [...edges].sort((a, b) => a - b);
  let complete = 0,
    blank = 0;
  let first = null,
    best = null;
  let open = null;
  for (let i = 1; i < boundaries.length; i++) {
    const a = boundaries[i - 1],
      b = boundaries[i];
    const absent = names.filter(
      (name) => !timeline.tracks[name].sample(a).length,
    );
    if (!absent.length) {
      complete += b - a;
      if (!open) open = { begin: a, end: b };
      else open.end = b;
      if (best === null || open.end - open.begin > best.end - best.begin)
        best = open;
    } else {
      open = null;
      if (absent.length === 3) blank += b - a;
      if (first === null) first = { begin: a, end: b, absent };
    }
  }
  return { begin, end, tracks, complete, blank, first, best };
}
