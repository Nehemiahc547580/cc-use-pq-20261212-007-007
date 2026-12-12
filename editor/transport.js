export class Shuttle {
  constructor({
    position,
    begin,
    end,
    notify,
    now = () => performance.now(),
    schedule = requestAnimationFrame,
    drop = cancelAnimationFrame,
  }) {
    this.render = position;
    this.begin = begin;
    this.end = end;
    this.notify = notify;
    this.now = now;
    this.schedule = schedule;
    this.drop = drop;
    this.generation = 0;
    this.running = false;
    this.loop = false;
  }
  stop() {
    this.generation++;
    if (this.next !== undefined) this.drop(this.next);
    this.next = undefined;
    this.running = false;
    this.notify(false);
  }
  start(where) {
    this.stop();
    let base =
      where >= this.end() - 1 ? this.begin() : Math.max(where, this.begin());
    const started = this.now();
    const active = this.generation;
    this.running = true;
    this.notify(true);
    const step = async () => {
      if (active !== this.generation) return;
      let time = base + Math.max(0, Math.floor(this.now() - started));
      const length = this.end() - this.begin();
      if (length <= 0) {
        this.stop();
        return;
      }
      const finished = time >= this.end() && !this.loop;
      if (time >= this.end())
        time = this.loop
          ? this.begin() + ((time - this.begin()) % length)
          : this.end() - 1;
      try {
        await this.render(time);
      } catch (error) {
        if (active === this.generation) {
          this.stop();
          this.notify(false, error);
        }
        return;
      }
      if (active !== this.generation) return;
      if (finished) this.stop();
      else this.next = this.schedule(step);
    };
    this.next = this.schedule(step);
  }
}
export function install(root, range, position, fail) {
  let play = document.createElement("button");
  let label = document.createElement("label");
  let box = document.createElement("input");
  box.type = "checkbox";
  label.append(box, " 循环当前视窗");
  let shuttle = new Shuttle({
    position,
    begin: () => range().begin,
    end: () => range().end,
    notify: (running, error) => {
      play.textContent = running ? "暂停" : "播放";
      if (error) fail(error);
    },
  });
  play.textContent = "播放";
  play.onclick = () =>
    shuttle.running ? shuttle.stop() : shuttle.start(root.valueAsNumber);
  box.onchange = () => (shuttle.loop = box.checked);
  root.parentElement.after(play, label);
  document.addEventListener("visibilitychange", () => {
    if (document.hidden) shuttle.stop();
  });
  document.addEventListener(
    "click",
    (event) => {
      if (event.target !== play && event.target !== box && event.target !== label)
        shuttle.stop();
    },
    true,
  );
  root.addEventListener("input", () => shuttle.stop(), true);
  return shuttle;
}
