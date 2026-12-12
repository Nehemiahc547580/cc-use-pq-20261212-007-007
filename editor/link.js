export class Link {
  constructor(worker) {
    this.worker = worker;
    this.epoch = 0;
    this.pending = new Map();
    this.serial = 0;
    this.channels = new Map();
    worker.onmessage = ({ data }) => {
      const pair = this.pending.get(data.id);
      if (!pair) return;
      this.pending.delete(data.id);
      if (data.ok) pair.resolve(data.value);
      else pair.reject(Error(data.error));
    };
    worker.onerror = () => this.close();
  }
  close() {
    for (let pair of this.pending.values())
      pair.reject(Error("媒体处理已中断，请刷新"));
    this.pending.clear();
    this.worker.terminate();
    this.closed = true;
  }
  send(kind, arg) {
    if (this.closed) return Promise.reject(Error("处理器不可用"));
    let id = ++this.serial;
    return new Promise((resolve, reject) => {
      this.pending.set(id, { resolve, reject });
      try {
        this.worker.postMessage({ id, kind, arg, epoch: this.epoch });
      } catch (e) {
        this.pending.delete(id);
        reject(e);
      }
    });
  }
  async newest(channel, kind, arg) {
    let request = Symbol(channel);
    let epoch = this.epoch;
    this.channels.set(channel, request);
    let current = () =>
      this.channels.get(channel) === request && this.epoch === epoch;
    try {
      const value = await this.send(kind, arg);
      if (current()) return value;
    } catch (e) {
      if (current()) throw e;
    }
  }
  async open(data) {
    let result = await this.send("open", data);
    this.epoch = result.epoch;
    this.channels.clear();
    return result;
  }
}
