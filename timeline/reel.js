import { key, text, names } from "../tracks/decode.js";
import { expect, ms, upper } from "../tracks/time.js";
function material(timeline, fragment, output) {
  const { begin, end, id } = fragment;
  let media = {};
  for (let name of names) {
    let index = timeline.tracks[name];
    let rows = [];
    for (let row of index.between(begin, end)) {
      let start = Math.max(begin, row.begin);
      let stop = Math.min(end, row.end);
      let clock = timeline.event.channels[name].clock;
      rows.push({
        sourceId: row.id,
        in: clock.project(start, true),
        out: clock.project(stop, true),
        begin: output + start - begin,
        end: output + stop - begin,
      });
    }
    media[name] = {
      rows,
      missing: index.coverage(begin, end).map((gap) => ({
        begin: gap.begin + output - begin,
        end: gap.end + output - begin,
      })),
    };
  }
  return {
    id,
    title: fragment.title,
    begin: output,
    end: output + end - begin,
    media,
  };
}
export class Reel {
  constructor(timeline) {
    this.timeline = timeline;
    this.clips = [];
    this.revision = 0;
    this.undo = [];
    this.redo = [];
  }
  check(clips) {
    expect(Array.isArray(clips) && clips.length <= 100, "最多保留一百段");
    let ids = new Set(),
      length = 0;
    return clips.map((c) => {
      let id = key(c?.id);
      expect(!ids.has(id), "片段编号重复", id);
      ids.add(id);
      const { begin, end } = c;
      this.timeline.validate(begin, end);
      expect(end - begin >= 100, "片段不能短于一百毫秒");
      length += end - begin;
      expect(length <= 3600000, "成片不得长于一小时");
      return { id, begin, end, title: text(c.title, 60, id) };
    });
  }
  view() {
    let duration = 0;
    const clips = this.clips.map((c) => {
      const start = duration;
      duration += c.end - c.begin;
      return {
        ...c,
        start,
        stop: duration,
        holes: this.timeline.tracks.lens.coverage(c.begin, c.end),
      };
    });
    return {
      clips,
      duration,
      revision: this.revision,
      canUndo: !!this.undo.length,
      canRedo: !!this.redo.length,
    };
  }
  edit(action, version) {
    expect(version === this.revision, "片单已改变，请重读");
    if (action?.op === "undo" || action?.op === "redo") {
      const [out, into] =
        action.op === "undo" ? [this.undo, this.redo] : [this.redo, this.undo];
      expect(out.length, "没有可恢复的操作");
      into.push(this.clips);
      this.clips = out.pop();
    } else {
      let next = this.clips.slice();
      let index = next.findIndex((c) => c.id === action?.id);
      switch (action?.op) {
        case "append":
          next.push(action.clip);
          break;
        case "remove":
          expect(index >= 0, "片段不存在");
          next.splice(index, 1);
          break;
        case "trim":
          expect(index >= 0, "片段不存在");
          next[index] = { ...next[index], begin: action.begin, end: action.end };
          break;
        case "move":
          expect(
            index >= 0 &&
              Number.isInteger(action.to) &&
              action.to >= 0 &&
              action.to < next.length,
            "目标位置无效",
          );
          next.splice(action.to, 0, next.splice(index, 1)[0]);
          break;
        case "load":
          expect(
            action.file?.format === "reel-1" &&
              action.file.source === this.timeline.event.id,
            "片单来源不匹配",
          );
          next = action.file.clips;
          break;
        default:
          expect(false, "未知剪辑操作");
      }
      const checked = this.check(next);
      this.undo.push(this.clips);
      if (this.undo.length > 40) this.undo.shift();
      this.clips = checked;
      this.redo = [];
    }
    this.revision++;
    return this.view();
  }
  seek(time) {
    ms(time);
    let { clips, duration } = this.view();
    expect(time < duration, "超出成片范围");
    let clip = clips[upper(clips, time, "start") - 1];
    let position = clip.begin + time - clip.start;
    return { clip: clip.id, position, frame: this.timeline.at(position) };
  }
  export() {
    let view = this.view();
    expect(view.duration > 0, "片单为空");
    return {
      format: "reel-1",
      source: this.timeline.event.id,
      duration: view.duration,
      clips: structuredClone(this.clips),
      sequence: view.clips.map((c) => material(this.timeline, c, c.start)),
    };
  }
}
