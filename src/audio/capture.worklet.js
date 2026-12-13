const HOP = 512;

class PCMBridge extends AudioWorkletProcessor {
  constructor() {
    super();
    this.pool = Array.from({ length: 10 }, () => new Float32Array(HOP * 2));
    this.buffer = this.pool.pop();
    this.offset = 0;
    this.epoch = 0;
    this.dropped = 0;
    this.port.onmessage = ({ data }) => {
      if (data.port) {
        this.transfer = data.port;
        this.transfer.onmessage = ({ data: buffer }) => this.pool.push(buffer);
      } else {
        this.epoch = data.epoch;
        this.offset = 0;
        this.dropped = 0;
        if (!this.buffer) this.buffer = this.pool.pop();
        this.transfer?.postMessage({ reset: true, epoch: this.epoch });
      }
    };
  }

  process(inputs, outputs) {
    const input = inputs[0];
    const output = outputs[0];
    if (!input.length) return true;
    const left = input[0];
    const right = input[1] ?? left;
    output[0].set(left);
    output[1]?.set(right);
    if (!this.transfer) return true;
    for (let index = 0; index < left.length; index++) {
      if (this.buffer) {
        this.buffer[this.offset] = left[index];
        this.buffer[HOP + this.offset] = right[index];
      }
      this.offset++;
      if (this.offset === HOP) {
        if (this.buffer) {
          this.transfer.postMessage({
            block: this.buffer,
            time: (currentFrame + index + 1) / sampleRate,
            epoch: this.epoch,
            dropped: this.dropped,
          }, [this.buffer.buffer]);
        } else {
          this.dropped++;
        }
        this.buffer = this.pool.pop();
        this.offset = 0;
      }
    }
    return true;
  }
}

registerProcessor('resonance-pcm', PCMBridge);

class DesktopPCM extends AudioWorkletProcessor {
  constructor() {
    super();
    this.samples = new Float32Array(32768 * 2);
    this.read = 0;
    this.write = 0;
    this.started = false;
    this.port.onmessage = ({ data }) => {
      const count = data.length / 2;
      if (this.write - this.read + count >= 32767) this.read = this.write;
      for (let frame = 0; frame < count; frame++) {
        const base = (this.write % 32768) * 2;
        this.samples[base] = data[frame * 2];
        this.samples[base + 1] = data[frame * 2 + 1];
        this.write++;
      }
    };
  }

  process(_inputs, outputs) {
    const [left, right] = outputs[0];
    if (this.write - this.read > 1024) this.started = true;
    if (!this.started) return true;
    for (let frame = 0; frame < left.length; frame++) {
      if (this.read + 1 >= this.write) {
        this.started = false;
        break;
      }
      const integral = Math.floor(this.read);
      const fraction = this.read - integral;
      const base = (integral % 32768) * 2;
      const next = ((integral + 1) % 32768) * 2;
      left[frame] = this.samples[base] + (this.samples[next] - this.samples[base]) * fraction;
      right[frame] = this.samples[base + 1] + (this.samples[next + 1] - this.samples[base + 1]) * fraction;
      this.read += 48000 / sampleRate;
    }
    return true;
  }
}

registerProcessor('resonance-desktop-pcm', DesktopPCM);
