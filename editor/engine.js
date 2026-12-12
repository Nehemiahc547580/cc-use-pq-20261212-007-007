import { webVtt } from "../timeline/captions.js";
import { report } from "../timeline/quality.js";
import { Timeline } from "../timeline/index.js";
import { Reel } from "../timeline/reel.js";
import { expect } from "../tracks/time.js";
export class Engine {
  epoch = 0;
  open(raw) {
    const timeline = new Timeline(raw);
    const reel = new Reel(timeline);
    const info = timeline.info();
    this.timeline = timeline;
    this.reel = reel;
    this.epoch++;
    return { epoch: this.epoch, info, view: reel.view() };
  }
  dispatch({ kind, arg, epoch }) {
    if (kind === "open") return this.open(arg);
    expect(this.reel && epoch === this.epoch, "记录已切换");
    switch (kind) {
      case "at":
        return this.timeline.at(arg);
      case "window":
        return this.timeline.window(arg.begin, arg.end, arg.columns);
      case "find":
        return this.timeline.find(arg);
      case "edit":
        return this.reel.edit(arg.action, arg.revision);
      case "seek":
        return this.reel.seek(arg);
      case "vtt":
        return webVtt(this.reel);
      case "export":
        return this.reel.export();
      case "report":
        return report(this.timeline, arg.begin, arg.end);
      case "view":
        return this.reel.view();
      default:
        expect(false, "不支持的操作");
    }
  }
}
const engine = new Engine();
if (
  typeof WorkerGlobalScope !== "undefined" &&
  self instanceof WorkerGlobalScope
) {
  self.onmessage = ({ data }) => {
    const { id } = data;
    try {
      self.postMessage({ id, ok: true, value: engine.dispatch(data) });
    } catch (error) {
      self.postMessage({ id, ok: false, error: error.message });
    }
  };
}
