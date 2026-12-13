import { FFT_SIZE, type AudioFrame } from '../audio/dsp';
import type { Palette, Values } from './catalog';

const ROWS = 72;
const COLS = 256;
const spectrumBins = 96;
const decibels = (magnitude: number) => 20 * Math.log10(Math.max(1e-6, magnitude));

function magnitudeAt(frame: AudioFrame, sampleRate: number, amount: number, width: number) {
  const hz = (ratio: number) => 27 * (Math.min(sampleRate / 2, 18500) / 27) ** ratio;
  const start = Math.max(1, Math.floor(hz(amount) * FFT_SIZE / sampleRate));
  const end = Math.min(frame.spectrum.length - 1, Math.ceil(hz(amount + width) * FFT_SIZE / sampleRate));
  let value = 0;
  for (let bin = start; bin <= end; bin++) value = Math.max(value, frame.spectrum[bin]);
  return value;
}

export class SignalView {
  readonly canvas = document.createElement('canvas');
  private ctx = this.canvas.getContext('2d')!;
  private spectrogram = document.createElement('canvas');
  private spec = this.spectrogram.getContext('2d')!;
  private column = this.spec.createImageData(1, ROWS);
  private peak = new Float32Array(spectrumBins);
  private timestamp = -1;
  private head = 0;
  private prior?: Float32Array;

  constructor() {
    this.spectrogram.width = COLS;
    this.spectrogram.height = ROWS;
  }

  reset() {
    this.peak.fill(0);
    this.timestamp = -1;
    this.head = 0;
    this.prior = undefined;
    this.spec.clearRect(0, 0, COLS, ROWS);
  }

  draw(width: number, height: number, frame: AudioFrame, sampleRate: number, palette: Palette, values: Values) {
    const scale = Math.min(1, 960 / Math.max(width, height));
    const w = Math.round(width * scale);
    const h = Math.round(height * scale);
    if (this.canvas.width !== w || this.canvas.height !== h) {
      this.canvas.width = w;
      this.canvas.height = h;
    }
    const ctx = this.ctx;
    const mode = Math.round(values[0]);
    const padding = Math.min(w, h) * .09;
    const left = padding * 1.24;
    const right = w - padding;
    const top = padding;
    const bottom = h - padding;
    const range = bottom - top;
    const time = frame.time;
    const accent = palette.colors[3];
    ctx.fillStyle = palette.colors[0];
    ctx.fillRect(0, 0, w, h);
    ctx.strokeStyle = '#9eaff024';
    ctx.fillStyle = '#a4b2c9';
    ctx.font = Math.max(8, Math.min(11, w / 57)) + 'px monospace';
    ctx.textAlign = 'right';
    if (mode === 0 || mode === 2) {
      for (let tick = 0; tick <= 6; tick++) {
        const y = top + range * tick / 6;
        ctx.beginPath();
        ctx.moveTo(left, y);
        ctx.lineTo(right, y);
        ctx.stroke();
        ctx.fillText(mode === 0 ? (tick * -12) + ' dB' : ['18k', '6k', '2k', '650', '220', '75', '27'][tick], left - 6, y + 3);
      }
    }
    if (mode === 0) {
      const binWidth = (right - left) / spectrumBins;
      const gradient = ctx.createLinearGradient(0, bottom, 0, top);
      gradient.addColorStop(0, palette.colors[1]);
      gradient.addColorStop(.52, accent);
      gradient.addColorStop(1, palette.colors[4]);
      for (let bin = 0; bin < spectrumBins; bin++) {
        const db = decibels(magnitudeAt(frame, sampleRate, bin / spectrumBins, 1 / spectrumBins));
        const level = Math.min(1, Math.max(0, (db + 72) / 72 * values[1]));
        this.peak[bin] = Math.max(level, this.peak[bin] - .027 * (1.02 - values[3]));
        const x = left + bin * binWidth;
        ctx.fillStyle = gradient;
        ctx.fillRect(x, bottom - range * level, binWidth * .72, range * level);
        ctx.fillStyle = palette.colors[4];
        if (this.peak[bin] > .01) ctx.fillRect(x, bottom - range * this.peak[bin], binWidth * .72, 1);
      }
      ctx.fillStyle = '#a4b2c9';
      ctx.textAlign = 'center';
      ['27 Hz', '100', '440', '1.8k', '7.5k', '18 kHz'].forEach((label, index) =>
        ctx.fillText(label, left + (right - left) * index / 5, bottom + 15));
    } else if (mode === 2) {
      if (time > this.timestamp + .027 * values[2]) {
        this.writeColumn(frame, sampleRate, palette, values[1]);
        this.timestamp = time;
      }
      ctx.imageSmoothingEnabled = false;
      const last = COLS - this.head;
      const timelineWidth = right - left;
      ctx.drawImage(this.spectrogram, this.head, 0, last, ROWS, left, top, timelineWidth * last / COLS, range);
      if (this.head) ctx.drawImage(this.spectrogram, 0, 0, this.head, ROWS,
        left + timelineWidth * last / COLS, top, timelineWidth * this.head / COLS, range);
    } else {
      this.trace(left, right, top, bottom, frame, values, accent, mode);
    }
  }

  private writeColumn(frame: AudioFrame, sampleRate: number, palette: Palette, gain: number) {
    const colors = palette.colors.map(color => [1, 3, 5].map(offset => parseInt(color.slice(offset, offset + 2), 16)));
    for (let row = 0; row < ROWS; row++) {
      const value = magnitudeAt(frame, sampleRate, (ROWS - row - 1) / ROWS, 1 / ROWS);
      const level = Math.max(0, Math.min(3.999, (decibels(value) + 77) / 77 * 4 * gain));
      const first = Math.floor(level);
      for (let channel = 0; channel < 3; channel++) {
        this.column.data[row * 4 + channel] = colors[first][channel]
          + (colors[first + 1][channel] - colors[first][channel]) * (level - first);
      }
      this.column.data[row * 4 + 3] = 255;
    }
    this.spec.putImageData(this.column, this.head, 0);
    this.head = (this.head + 1) % COLS;
  }

  private trace(left: number, right: number, top: number, bottom: number, frame: AudioFrame,
    values: Values, accent: string, mode: number) {
    const ctx = this.ctx;
    const x = (left + right) / 2;
    const y = (top + bottom) / 2;
    const half = Math.min(right - left, bottom - top) / 2;
    for (let index = -4; index <= 4; index++) {
      ctx.beginPath();
      ctx.moveTo(left, y + index * half / 4);
      ctx.lineTo(right, y + index * half / 4);
      ctx.moveTo(x + index * half / 4, top);
      ctx.lineTo(x + index * half / 4, bottom);
      ctx.stroke();
    }
    const draw = (l: Float32Array, r: Float32Array, alpha: number) => {
      let offset = 0;
      if (mode === 1) {
        while (offset < l.length / 3 && (l[offset] > 0 || l[offset + 1] <= 0)) offset++;
      }
      const length = mode === 1 ? Math.max(16, Math.floor((l.length - offset) / values[2])) : l.length;
      ctx.save();
      ctx.beginPath();
      ctx.rect(left, top, right - left, bottom - top);
      ctx.clip();
      ctx.beginPath();
      for (let index = 0; index < length; index++) {
        const sample = Math.min(l.length - 1, index + offset);
        const px = mode === 3 ? x + l[sample] * half * values[1] : left + index / (length - 1) * (right - left);
        const py = y - (mode === 3 ? r[sample] : l[sample]) * half * values[1];
        if (!index) ctx.moveTo(px, py);
        else ctx.lineTo(px, py);
      }
      ctx.globalAlpha = alpha;
      ctx.strokeStyle = accent;
      ctx.shadowColor = accent;
      ctx.shadowBlur = 7;
      ctx.lineWidth = 1.3;
      ctx.stroke();
      ctx.restore();
    };
    if (this.prior) draw(this.prior.subarray(0, frame.waveformL.length), this.prior.subarray(frame.waveformL.length), values[3] * .38);
    draw(frame.waveformL, frame.waveformR, 1);
    this.prior ??= new Float32Array(frame.waveformL.length * 2);
    this.prior.set(frame.waveformL);
    this.prior.set(frame.waveformR, frame.waveformL.length);
  }
}
