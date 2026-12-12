import { stamp } from "../tracks/time.js";
import { paint, display, describe } from "./draw.js";
import { Link } from "./link.js";
const $ = (id) => document.getElementById(id);
const link = new Link(
  new Worker(new URL("./engine.js", import.meta.url), { type: "module" }),
);
let info,
  windowRange,
  loading = false,
  editor;
function handle(fn) {
  return async (...args) => {
    $("error").textContent = "";
    try {
      await fn(...args);
    } catch (err) {
      $("error").textContent = err.message;
    }
  };
}
function click(id, fn) {
  $(id).onclick = handle(fn);
}
async function load(provider) {
  if (loading) return;
  if (editor?.dirty() && !confirm("新记录会替换当前片单，是否继续？")) return;
  loading = true;
  $("file").disabled = $("sample").disabled = true;
  try {
    const raw = await provider();
    const snapshot = await link.open(raw);
    info = snapshot.info;
    editor = null;
    $("quality").replaceChildren();
    $("editing").replaceChildren();
    $("hits").replaceChildren();
    $("name").textContent = info.title;
    $("work").hidden = false;
    $("summary").textContent = "三轨校时 · " + stamp(info.end - info.begin);
    $("clocks").textContent = describe(info);
    $("begin").value = info.begin;
    $("end").value = Math.min(info.end, info.begin + 5000);
    await zoom(info.begin, info.end);
  } finally {
    loading = false;
    $("file").disabled = $("sample").disabled = false;
    $("file").value = "";
  }
}
click("sample", () =>
  load(async () => {
    let response = await fetch("record.json");
    if (!response.ok) throw Error("无法读取场记");
    return response.json();
  }),
);
$("file").onchange = handle(async () => {
  let file = $("file").files[0];
  if (!file) return;
  if (file.size > 32000000) throw Error("文件超出 32 MB");
  await load(async () => JSON.parse(await file.text()));
});
function bounds() {
  return { begin: $("begin").valueAsNumber, end: $("end").valueAsNumber };
}
async function position(t) {
  const { begin, end } = windowRange;
  let at = Math.min(end - 1, Math.max(begin, t));
  $("cursor").value = at;
  const frame = await link.newest("frame", "at", at);
  if (frame) display(frame);
}
async function zoom(begin, end) {
  const slice = await link.newest("window", "window", {
    begin,
    end,
    columns: 550,
  });
  if (!slice) return;
  windowRange = { begin, end };
  $("cursor").min = begin;
  $("cursor").max = end - 1;
  paint($("chart"), slice);
  await position(begin);
}
$("cursor").oninput = handle(() => position($("cursor").valueAsNumber));
$("chart").onclick = handle((event) => {
  let rect = $("chart").getBoundingClientRect();
  let { begin, end } = windowRange;
  return position(
    begin +
      Math.floor(((event.clientX - rect.left) / rect.width) * (end - begin)),
  );
});
click("back", () => position($("cursor").valueAsNumber - 1000));
click("next", () => position($("cursor").valueAsNumber + 1000));
click("in", () => {
  $("begin").value = $("cursor").value;
});
click("out", () => {
  $("end").value = $("cursor").valueAsNumber + 1;
});
click("zoom", () => zoom(bounds().begin, bounds().end));
click("all", () => zoom(info.begin, info.end));
async function locate(time) {
  if (time < windowRange.begin || time >= windowRange.end)
    await zoom(info.begin, info.end);
  await position(time);
}
async function search(term, offset = 0) {
  const result = await link.newest("search", "find", { term, offset, limit: 12 });
  if (!result) return;
  const hits = $("hits");
  hits.replaceChildren("共 " + result.count + " 条");
  const list = document.createElement("ol");
  list.start = offset + 1;
  for (let row of result.hits) {
    let li = document.createElement("li");
    let btn = document.createElement("button");
    btn.textContent = stamp(row.begin) + " " + row.label;
    btn.onclick = handle(() => {
      $("begin").value = row.begin;
      $("end").value = row.end;
      return locate(row.begin);
    });
    li.append(btn);
    list.append(li);
  }
  hits.append(list);
  for (let [delta, caption] of [
    [-12, "前一页"],
    [12, "后一页"],
  ]) {
    if (offset + delta < 0 || offset + delta >= result.count) continue;
    let btn = document.createElement("button");
    btn.textContent = caption;
    btn.onclick = handle(() => search(term, offset + delta));
    hits.append(btn);
  }
}
click("search", () => search($("keyword").value));
click("cut", async () => {
  const epoch = link.epoch;
  if (!editor) {
    const { mount } = await import("./cut.js");
    if (epoch !== link.epoch || editor) return;
    editor = mount({ link, handle, bounds, locate, root: $("editing") });
  }
  $("editing").scrollIntoView();
});
import { install } from "./transport.js";
install(
  $("cursor"),
  () => windowRange,
  position,
  (e) => ($("error").textContent = e.message),
);
click("check", async () => {
  const epoch = link.epoch;
  let { showReport } = await import("./check.js");
  if (link.epoch !== epoch) return;
  const value = await link.newest("report", "report", bounds());
  if (value)
    showReport(
      $("quality"),
      value,
      handle(async (item) => {
        $("begin").value = item.begin;
        $("end").value = item.end;
        await zoom(item.begin, item.end);
      }),
    );
});
