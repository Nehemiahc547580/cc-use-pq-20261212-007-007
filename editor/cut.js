import { stamp } from "../tracks/time.js";
function node(tag, content = "") {
  const element = document.createElement(tag);
  element.textContent = content;
  return element;
}
export function mount({ link, handle, bounds, locate, root }) {
  const epoch = link.epoch;
  let view = { revision: 0, clips: [], duration: 0 };
  let locked = false,
    saved = 0;
  const title = node("input");
  title.placeholder = "片段名称";
  title.maxLength = 60;
  const file = node("input");
  file.type = "file";
  file.accept = ".json";
  const seek = node("input");
  seek.type = "number";
  seek.min = 0;
  seek.value = 0;
  const list = node("ol");
  const summary = node("h3");
  const preview = node("output");
  const current = () => epoch === link.epoch;
  function button(label, action) {
    let b = node("button", label);
    b.onclick = handle(async () => {
      if (locked || !current()) return;
      await action();
    });
    return b;
  }
  async function edit(action) {
    if (!current()) return;
    locked = true;
    try {
      let updated = await link.send("edit", { revision: view.revision, action });
      if (current()) {
        view = updated;
        render();
      }
    } finally {
      locked = false;
    }
  }
  const undo = button("撤销", () => edit({ op: "undo" }));
  const redo = button("重做", () => edit({ op: "redo" }));
  const add = button("收进片单", async () => {
    await edit({
      op: "append",
      clip: { ...bounds(), id: crypto.randomUUID(), title: title.value },
    });
    title.value = "";
  });
  const captions = button("下载字幕", async () => {
    let revision = view.revision;
    let data = await link.send("vtt");
    if (!current() || view.revision !== revision) return;
    const address = URL.createObjectURL(new Blob([data], { type: "text/vtt" }));
    const linkNode = node("a");
    linkNode.download = "片单字幕.vtt";
    linkNode.href = address;
    linkNode.click();
    setTimeout(() => URL.revokeObjectURL(address), 1000);
  });
  const exportFile = button("下载片单", async () => {
    const revision = view.revision;
    const data = await link.send("export");
    if (!current() || view.revision !== revision) return;
    const address = URL.createObjectURL(
      new Blob([JSON.stringify(data)], { type: "application/json" }),
    );
    let a = node("a");
    a.href = address;
    a.download = data.source + ".json";
    a.click();
    saved = revision;
    setTimeout(() => URL.revokeObjectURL(address), 1000);
  });
  file.onchange = handle(async () => {
    const selected = file.files[0];
    if (!selected || locked) return;
    const revision = view.revision;
    file.value = "";
    if (selected.size > 64000000) throw Error("片单文件超过限制");
    const data = JSON.parse(await selected.text());
    if (revision !== view.revision || locked) throw Error("读取期间片单已改变");
    await edit({ op: "load", file: data });
  });
  const show = button("按成片定位", async () => {
    let result = await link.newest("output", "seek", seek.valueAsNumber);
    if (!result || !current()) return;
    let clip = view.clips.find((c) => c.id === result.clip);
    if (!clip) return;
    preview.textContent = clip.title + " · 原始位置 " + stamp(result.position);
    await locate(result.position);
  });
  function render() {
    list.replaceChildren();
    summary.textContent = view.clips.length + " 段 · " + stamp(view.duration);
    undo.disabled = !view.canUndo;
    redo.disabled = !view.canRedo;
    show.disabled = captions.disabled = exportFile.disabled = !view.duration;
    preview.textContent = "";
    for (let [index, c] of view.clips.entries()) {
      let li = node(
        "li",
        c.title + " · " + stamp(c.start) + " 到 " + stamp(c.stop),
      );
      if (c.holes.length)
        li.append(node("strong", "　画面空缺 " + c.holes.length + " 处"));
      const earlier = button("上移", () =>
        edit({ op: "move", id: c.id, to: index - 1 }),
      );
      earlier.disabled = !index;
      const later = button("下移", () =>
        edit({ op: "move", id: c.id, to: index + 1 }),
      );
      later.disabled = index === view.clips.length - 1;
      li.append(
        earlier,
        later,
        button("用选区替换", () => edit({ op: "trim", id: c.id, ...bounds() })),
        button("移除", () => edit({ op: "remove", id: c.id })),
      );
      list.append(li);
    }
  }
  const importLabel = node("label", "读回片单 ");
  importLabel.append(file);
  root.replaceChildren(
    summary,
    title,
    add,
    undo,
    redo,
    list,
    node("label", "成片毫秒 "),
    seek,
    show,
    preview,
    node("hr"),
    exportFile,
    captions,
    importLabel,
  );
  render();
  return { dirty: () => saved !== view.revision };
}
