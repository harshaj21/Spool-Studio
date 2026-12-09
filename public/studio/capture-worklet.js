class Capture extends AudioWorkletProcessor {
  constructor() {
    super();
    this.samples = new Float32Array(1024);
    this.used = 0;
    this.ended = false;
    this.port.onmessage = () => {
      this.ended = true;
      if (this.used) this.port.postMessage(this.samples.slice(0, this.used));
      this.port.postMessage("end");
    };
  }
  process(inputs) {
    if (this.ended) return false;
    for (const sample of inputs[0]?.[0] || []) {
      this.samples[this.used++] = sample;
      if (this.used === this.samples.length) {
        this.port.postMessage(this.samples, [this.samples.buffer]);
        this.samples = new Float32Array(1024);
        this.used = 0;
      }
    }
    return true;
  }
}
registerProcessor("spool-capture", Capture);
