import { upper, ms, span, expect } from "../tracks/time.js";
import { names, session, text } from "../tracks/decode.js";
export class Intervals {
  constructor(rows) {
    this.rows = rows;
    this.ends = [];
    let horizon = 0;
    for (let row of rows) {
      horizon = Math.max(horizon, row.end);
      this.ends.push({ end: horizon });
    }
  }
  *between(begin, end) {
    let first = upper(this.ends, begin, "end");
    for (let i = first; i < this.rows.length; i++) {
      let row = this.rows[i];
      if (row.begin >= end) break;
      if (row.end > begin) yield row;
    }
  }
  sample(at) {
    return [...this.between(at, at + 1)];
  }
  coverage(begin, end) {
    let cursor = begin;
    const missing = [];
    for (let r of this.between(begin, end)) {
      if (cursor < r.begin) missing.push({ begin: cursor, end: r.begin });
      cursor = Math.max(cursor, r.end);
    }
    if (cursor < end) missing.push({ begin: cursor, end });
    return missing;
  }
}
export class Timeline {
  constructor(raw) {
    this.event = session(raw);
    this.tracks = {};
    for (let k of names)
      this.tracks[k] = new Intervals(this.event.channels[k].rows);
  }
  info() {
    const { id, title, begin, end, channels } = this.event;
    return {
      id,
      title,
      begin,
      end,
      tracks: names.map((name) => ({
        name,
        count: channels[name].rows.length,
        limits: channels[name].clock.limits(),
        segments: channels[name].clock.segments,
      })),
    };
  }
  validate(begin, end) {
    span(begin, end);
    expect(begin >= this.event.begin && end <= this.event.end, "超出场记范围");
  }
  at(time) {
    this.validate(time, time + 1);
    return {
      time,
      watch: this.tracks.watch.sample(time)[0] ?? null,
      lens: this.tracks.lens.sample(time)[0] ?? null,
      voice: this.tracks.voice.sample(time),
    };
  }
  window(begin, end, columns) {
    this.validate(begin, end);
    expect(
      Number.isInteger(columns) && columns > 0 && columns <= 1024,
      "显示精度不正确",
    );
    const step = Math.ceil((end - begin) / columns);
    let bins = [];
    for (let left = begin; left < end; left += step) {
      const right = Math.min(left + step, end);
      let min = null,
        max = null,
        peak = 0;
      for (let row of this.tracks.watch.between(left, right)) {
        max = max === null ? row.pulse : Math.max(max, row.pulse);
        min = min === null ? row.pulse : Math.min(min, row.pulse);
        peak = Math.max(peak, row.intensity);
      }
      let speakers = new Set();
      for (let row of this.tracks.voice.between(left, right))
        speakers.add(row.speaker);
      const frame = this.tracks.lens.between(left, right).next().value;
      bins.push({
        left,
        right,
        min,
        max,
        peak,
        speakers: speakers.size,
        tint: frame?.tint ?? null,
      });
    }
    return { begin, end, bins };
  }
  find({
    term,
    begin = this.event.begin,
    end = this.event.end,
    offset = 0,
    limit = 30,
  }) {
    const needle = text(term, 60, "搜索").normalize("NFKC").toLowerCase();
    this.validate(begin, end);
    expect(
      Number.isInteger(offset) &&
        offset >= 0 &&
        Number.isInteger(limit) &&
        limit > 0 &&
        limit <= 80,
      "分页范围不正确",
    );
    let hits = [];
    for (let track of ["voice", "lens"]) {
      for (let row of this.tracks[track].between(begin, end)) {
        const label =
          track === "lens" ? row.caption : row.speaker + " " + row.words;
        if (!label.normalize("NFKC").toLowerCase().includes(needle)) continue;
        hits.push({
          track,
          id: row.id,
          label,
          begin: Math.max(begin, row.begin),
          end: Math.min(end, row.end),
        });
      }
    }
    hits.sort(
      (a, b) =>
        a.begin - b.begin ||
        a.track.localeCompare(b.track) ||
        a.id.localeCompare(b.id),
    );
    return {
      count: hits.length,
      offset,
      hits: hits.slice(offset, offset + limit),
    };
  }
}
