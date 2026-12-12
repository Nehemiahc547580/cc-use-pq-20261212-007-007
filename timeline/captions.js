import { stamp, expect } from "../tracks/time.js";
export function subtitles(reel) {
  const { clips } = reel.view();
  expect(clips.length, "片单为空");
  let cues = [];
  for (let clip of clips) {
    const events = [];
    for (let row of reel.timeline.tracks.voice.between(clip.begin, clip.end)) {
      events.push({ time: Math.max(row.begin, clip.begin), open: true, row });
      events.push({ time: Math.min(row.end, clip.end), open: false, row });
    }
    events.sort((a, b) => a.time - b.time || Number(a.open) - Number(b.open));
    let audible = new Map(),
      previous = clip.begin;
    for (let e of events) {
      if (e.time > previous && audible.size) {
        const lines = [...audible.values()].map(
          (row) => row.speaker + " · " + row.words,
        );
        cues.push({
          clip: clip.id,
          begin: clip.start + previous - clip.begin,
          end: clip.start + e.time - clip.begin,
          lines,
        });
      }
      previous = e.time;
      if (e.open) audible.set(e.row.id, e.row);
      else audible.delete(e.row.id);
    }
  }
  return cues;
}
function escape(line) {
  return line
    .replaceAll("&", "&amp;")
    .replaceAll("<", "&lt;")
    .replaceAll(">", "&gt;")
    .replace(/[\r\n\u0000]+/g, " ");
}
export function webVtt(reel) {
  const cues = subtitles(reel);
  let output = ["WEBVTT", ""];
  for (let [i, cue] of cues.entries()) {
    output.push(cue.clip + "-" + (i + 1));
    output.push(stamp(cue.begin) + " --> " + stamp(cue.end));
    output.push(...cue.lines.map(escape));
    output.push("");
  }
  return output.join("\n") + "\n";
}
