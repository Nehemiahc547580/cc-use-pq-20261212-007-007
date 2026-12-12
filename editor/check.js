import { stamp } from "../tracks/time.js";
export function showReport(box, value, choose) {
  let { complete, blank, tracks, first, best } = value;
  const labels = { lens: "画面", watch: "手表", voice: "字幕" };
  function p(text) {
    let line = document.createElement("p");
    line.textContent = text;
    box.append(line);
  }
  function jump(label, item) {
    if (!item) return;
    let button = document.createElement("button");
    button.textContent =
      label + " " + stamp(item.begin) + " 至 " + stamp(item.end);
    button.onclick = () => choose(item);
    box.append(button);
  }
  box.replaceChildren();
  p("三轨齐全 " + complete + " 毫秒 · 全空 " + blank + " 毫秒");
  for (let [name, result] of Object.entries(tracks)) {
    p(
      labels[name] +
        "缺失 " +
        result.missing +
        " 毫秒，分布在 " +
        result.gaps +
        " 段",
    );
    jump("最大空档", result.longest);
  }
  if (first) p("最先缺少 " + first.absent.map((name) => labels[name]).join("、"));
  jump("第一处缺失", first);
  jump("最长连续齐全区间", best);
}
