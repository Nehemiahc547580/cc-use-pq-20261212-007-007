export function record(seconds = 3600) {
  if (!Number.isInteger(seconds) || seconds < 60 || seconds > 7200)
    throw Error("活动时长应为 60 至 7200 秒");
  const end = seconds * 1000;
  const track = (offset, bend) => ({
    anchors: [
      { local: 0, global: offset },
      { local: end / 2, global: end / 2 + offset + bend },
      { local: end, global: end + offset },
    ],
    records: [],
  });
  const watch = track(0, 1700);
  const lens = track(120, 990);
  const voice = track(700, -1500);
  const stages = ["出发", "林间", "桥头", "长坡", "补给", "折返"];
  const palette = [
    "#215e71",
    "#254a40",
    "#7e5536",
    "#594475",
    "#873c48",
    "#344e8b",
  ];
  for (let s = 0; s < seconds; s++) {
    let begin = s * 1000;
    let stage = Math.floor(s / 30) % stages.length;
    if (s % 61 !== 19)
      watch.records.push({
        id: "w" + s,
        begin,
        end: begin + 1000,
        pulse: 85 + Math.round(25 * Math.sin(s / 13)) + stage * 6,
        intensity: (s % 31) % 11,
      });
    if (s % 3 === 0)
      voice.records.push({
        id: "v" + s,
        begin,
        end: Math.min(end, begin + 1700),
        speaker: "领队",
        words: stages[stage] + " · 第 " + s + " 秒",
      });
    if (s % 13 === 1)
      voice.records.push({
        id: "r" + s,
        begin,
        end: begin + 500,
        speaker: "队员",
        words: "收到",
      });
    if (s % 17 !== 5)
      for (let f = 0; f < 5; f++) {
        let start = begin + f * 200;
        lens.records.push({
          id: "f" + s + "-" + f,
          begin: start,
          end: start + 200,
          caption: stages[stage] + " " + s + " / " + f,
          tint: palette[stage],
        });
      }
  }
  return {
    format: "field-1",
    id: "walk-" + seconds,
    title: "沿河步行 · " + seconds + " 秒",
    watch,
    lens,
    voice,
  };
}
