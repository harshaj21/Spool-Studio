// One active take owns a worker, a microphone stream and the ordered phrase queue.
export class Recording {
  constructor(language, events) {
    Object.assign(this, {
      language,
      events,
      frames: [],
      queue: [],
      count: 0,
      quiet: 0,
      voiced: false,
      total: 0,
    });
  }
  async start(sample = false, file = null) {
    try {
      this.context = new AudioContext({ sampleRate: 16000 });
      await this.context.resume();
      if (this.closed) return;
      if (!sample && !file) {
        if (!navigator.mediaDevices?.getUserMedia)
          throw Error("Use an HTTPS browser tab with a microphone.");
        this.events.status("Preparing", "Allow microphone access…");
        const stream = await navigator.mediaDevices.getUserMedia({
          audio: {
            channelCount: 1,
            echoCancellation: true,
            noiseSuppression: true,
          },
        });
        if (this.closed) {
          stream.getTracks().forEach((t) => t.stop());
          return;
        }
        this.stream = stream;
        stream.getTracks().forEach((t) => {
          t.enabled = false;
        });
      }
      this.worker = new Worker("/studio/speech-worker.js", { type: "module" });
      this.worker.onerror = () =>
        this.finish(
          "The speech engine could not start. Reload the page and try again.",
        );
      this.worker.onmessage = ({ data }) => {
        if (this.closed) return;
        if (data.type === "progress")
          return this.events.status("Preparing", data.message);
        if (data.type === "error") return this.finish(data.message);
        if (data.type === "ready")
          return void this.beginCapture(sample, file).catch((e) =>
            this.finish(e.message),
          );
        if (data.type === "result") {
          this.busy = false;
          if (data.text?.trim()) this.events.text(data.text.trim());
          this.drain();
        }
      };
      this.events.status("Preparing", "Loading Whisper on this device…");
      this.worker.postMessage({ type: "load" });
    } catch (e) {
      if (this.closed) return;
      this.finish(
        e.name === "NotAllowedError"
          ? "Microphone access was declined. Allow it in your browser or play the sample."
          : e.name === "NotFoundError"
            ? "No microphone was found. Connect one or run the sample model test."
            : e.message,
      );
    }
  }
  async beginCapture(sample, file) {
    if (file) {
      this.events.status("Model test", "Decoding audio file…");
      const pcm = await this.context.decodeAudioData(await file.arrayBuffer());
      if (this.closed) return;
      if (pcm.duration > 600) throw Error("Choose an audio clip under 10 minutes.");
      const offline = new OfflineAudioContext(1, Math.ceil(pcm.duration * 16000), 16000);
      const source = offline.createBufferSource(); source.buffer = pcm; source.connect(offline.destination); source.start();
      const converted = await offline.startRendering();
      if (this.closed) return;
      const mono = converted.getChannelData(0);
      this.events.time(Math.round(pcm.duration));
      this.events.status("Model test", "Transcribing audio file…");
      for(let i=0;i<mono.length;i+=96000) {
        const chunk=mono.slice(i,i+96000);
        if (chunk.some(v=>Math.abs(v)>.008)) this.queue.push(chunk);
      }
      this.flushed = true; this.drain(); return;
    }
    if (sample) {
      this.events.status("Model test", "Transcribing the English soundcheck…");
      const response = await fetch("/studio/soundcheck.wav");
      if (!response.ok) throw Error("The soundcheck could not be loaded.");
      const pcm = await this.context.decodeAudioData(
        await response.arrayBuffer(),
      );
      if (this.closed) return;
      this.events.time(Math.round(pcm.duration));
      this.queue.push(new Float32Array(pcm.getChannelData(0)));
      this.flushed = true;
      this.drain();
      return;
    }
    await this.context.audioWorklet.addModule("/studio/capture-worklet.js");
    if (this.closed) return;
    this.source = this.context.createMediaStreamSource(this.stream);
    this.tap = new AudioWorkletNode(this.context, "spool-capture");
    const mute = this.context.createGain();
    mute.gain.value = 0;
    this.source
      .connect(this.tap)
      .connect(mute)
      .connect(this.context.destination);
    this.tap.port.onmessage = ({ data }) => {
      if (data === "end") {
        this.flushPhrase();
        this.flushed = true;
        this.releaseAudio();
        this.drain();
        return;
      }
      if (!this.closed) this.receive(data);
    };
    this.stream.getTracks().forEach((t) => {
      t.enabled = true;
      t.onended = () => this.stop();
    });
    this.events.status("Recording", "Microphone on");
  }
  receive(frame) {
    this.total += frame.length;
    this.frames.push(frame);
    this.count += frame.length;
    const rms = Math.sqrt(frame.reduce((n, s) => n + s * s, 0) / frame.length);
    this.events.meter(Math.min(1, rms * 9));
    this.events.time(Math.floor(this.total / 16000));
    if (rms > 0.006) {
      this.voiced = true;
      this.quiet = 0;
    } else this.quiet += frame.length;
    // Prefer a pause after 1.5 seconds, cap continuous speech at six seconds.
    if (this.count >= 96000 || (this.count >= 24000 && this.quiet >= 6400)) {
      this.flushPhrase();
      this.drain();
    }
    if (this.queue.length >= 10 && !this.stopping) {
      this.warning =
        "Capture stopped while this device caught up with the speech.";
      this.stop();
    }
  }
  flushPhrase() {
    if (this.voiced && this.count >= 1600) {
      const audio = new Float32Array(this.count);
      let at = 0;
      for (const f of this.frames) {
        audio.set(f, at);
        at += f.length;
      }
      this.queue.push(audio);
    }
    this.frames = [];
    this.count = 0;
    this.quiet = 0;
    this.voiced = false;
  }
  drain() {
    if (this.busy || this.closed) return;
    const audio = this.queue.shift();
    if (audio) {
      this.busy = true;
      this.worker.postMessage(
        { type: "transcribe", audio, language: this.language },
        [audio.buffer],
      );
    } else if (this.flushed) this.finish(this.warning);
  }
  stop() {
    if (this.closed || this.stopping) return;
    this.stopping = true;
    if (!this.tap) {
      this.finish();
      return;
    }
    this.events.status("Finishing", "Transcribing the last phrase…");
    this.tap.port.postMessage("stop");
  }
  releaseAudio() {
    this.stream?.getTracks().forEach((t) => {
      t.onended = null;
      t.stop();
    });
    this.tap?.disconnect();
    this.source?.disconnect();
    if (this.context && this.context.state !== "closed")
      void this.context.close().catch(() => {});
    this.context = null;
  }
  finish(message) {
    if (this.closed) return;
    this.closed = true;
    this.releaseAudio();
    this.worker?.terminate();
    this.events.meter(0);
    this.events.done(message);
  }
}
