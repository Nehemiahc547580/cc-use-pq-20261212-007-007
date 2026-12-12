import { stamp } from "../tracks/time.js";
export function paint(canvas, data) {
  const { width, height } = canvas;
  const ctx = canvas.getContext("2d");
  ctx.clearRect(0, 0, width, height);
  const unit = width / data.bins.length;
  for (let [i, bin] of data.bins.entries()) {
    let x = i * unit;
    if (bin.max !== null) {
      ctx.fillStyle = bin.peak > 7 ? "#ffc275" : "#73e2ca";
      let y = 92 - (bin.max - 25) * 0.35;
      ctx.fillRect(x, y, unit, 2 + (bin.max - bin.min) * 0.35);
    }
    if (bin.speakers) {
      ctx.fillStyle = bin.speakers > 1 ? "#fbe995" : "#9d98ed";
      ctx.fillRect(x, 98, unit, 10);
    }
    if (bin.tint) {
      ctx.fillStyle = bin.tint;
      ctx.fillRect(x, 114, unit, 9);
    }
  }
  ctx.font = "13px monospace";
  ctx.fillStyle = "white";
  ctx.fillText(stamp(data.begin), 4, height - 2);
  ctx.fillText(stamp(data.end), width - 102, height - 2);
}
export function display(frame) {
  const item = (id) => document.getElementById(id);
  item("position").textContent = stamp(frame.time);
  item("lens").style.backgroundColor = frame.lens?.tint || "transparent";
  item("lens").textContent = frame.lens?.caption ?? "画面空缺";
  item("voice").replaceChildren(
    ...frame.voice.map((line) => {
      let row = document.createElement("p");
      row.textContent = line.speaker + " · " + line.words;
      return row;
    }),
  );
  if (!frame.voice.length) item("voice").textContent = "无字幕";
  item("watch").textContent = frame.watch
    ? frame.watch.pulse + " 次/分 · 强度 " + frame.watch.intensity
    : "未采样";
}
export function describe(info) {
  const labels = { watch: "手表", voice: "耳机", lens: "眼镜" };
  return info.tracks
    .flatMap((track) => [
      labels[track.name] + " · " + track.count + " 条",
      ...track.segments.map((s) =>
        [
          s.from + "–" + s.to + " ms",
          "初偏 " + s.offset + " ms",
          "漂移 " + s.ppm + " ppm",
        ].join("　"),
      ),
    ])
    .join("\n");
}
