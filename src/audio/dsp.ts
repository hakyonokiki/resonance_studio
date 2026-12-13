export const FFT_SIZE = 2048;
export const HOP = 512;
export const BANDS = [25, 60, 180, 500, 2000, 6000, 16000] as const;
export const WAVE_SIZE = 256;

export interface AudioFrame {
  time: number;
  rms: number;
  peak: number;
  dbfs: number;
  bands: Float32Array;
  spectrum: Float32Array;
  waveformL: Float32Array;
  waveformR: Float32Array;
  centroid: number;
  flux: number;
  correlation: number;
  energy: number;
  energyTrend: number;
  kick: number;
  snare: number;
  hats: number;
  onset: number;
  kickPulse: number;
  accent: number;
  bpm: number | null;
  beatPhase: number;
  beatConfidence: number;
  silent: boolean;
  onsetId: number;
  kickId: number;
}

export function silence(): AudioFrame {
  return {
    time: 0, rms: 0, peak: 0, dbfs: -120, bands: new Float32Array(6),
    spectrum: new Float32Array(FFT_SIZE / 2),
    waveformL: new Float32Array(WAVE_SIZE), waveformR: new Float32Array(WAVE_SIZE),
    centroid: 0, flux: 0, correlation: 0, energy: 0, energyTrend: 0,
    kick: 0, snare: 0, hats: 0, onset: 0, kickPulse: 0, accent: 0,
    bpm: null, beatPhase: 0, beatConfidence: 0, silent: true, onsetId: 0, kickId: 0,
  };
}

const unit = (value: number) => Math.min(1, Math.max(0, value));
const window = Float32Array.from({ length: FFT_SIZE }, (_, index) =>
  0.5 - 0.5 * Math.cos(2 * Math.PI * index / (FFT_SIZE - 1)));
const reversed = Uint16Array.from({ length: FFT_SIZE }, (_, index) => {
  let bits = 0;
  for (let mask = FFT_SIZE; mask > 1; mask >>= 1) {
    bits = (bits << 1) | (index & 1);
    index >>= 1;
  }
  return bits;
});
const cosine = Float32Array.from({ length: FFT_SIZE / 2 }, (_, index) => Math.cos(2 * Math.PI * index / FFT_SIZE));
const sine = Float32Array.from({ length: FFT_SIZE / 2 }, (_, index) => -Math.sin(2 * Math.PI * index / FFT_SIZE));

function fft(real: Float32Array, imaginary: Float32Array) {
  for (let size = 2; size <= FFT_SIZE; size *= 2) {
    const half = size / 2;
    const stride = FFT_SIZE / size;
    for (let start = 0; start < FFT_SIZE; start += size) {
      for (let offset = 0; offset < half; offset++) {
        const a = start + offset;
        const b = a + half;
        const rotation = offset * stride;
        const re = real[b] * cosine[rotation] - imaginary[b] * sine[rotation];
        const im = real[b] * sine[rotation] + imaginary[b] * cosine[rotation];
        real[b] = real[a] - re;
        imaginary[b] = imaginary[a] - im;
        real[a] += re;
        imaginary[a] += im;
      }
    }
  }
}

export interface AnalysisSettings {
  gain: number;
  decay: number;
  low: number;
  high: number;
  manualBpm: number;
}

export const ANALYSIS_DEFAULTS: AnalysisSettings = { gain: 0, decay: .24, low: 25, high: 16000, manualBpm: 0 };

export class Analyzer {
  readonly frame = silence();
  private left = new Float32Array(FFT_SIZE);
  private right = new Float32Array(FFT_SIZE);
  private realL = new Float32Array(FFT_SIZE);
  private realR = new Float32Array(FFT_SIZE);
  private imaginaryL = new Float32Array(FFT_SIZE);
  private imaginaryR = new Float32Array(FFT_SIZE);
  private previous = new Float32Array(FFT_SIZE / 2);
  private bandPower = new Float32Array(6);
  private bandFlux = new Float32Array(6);
  private intervals: number[] = [];
  private calculations = 0;
  private cursor = 0;
  private lastOnset = -10;
  private lastKick = -10;
  private lastAccent = -10;
  private fluxMean = 0;
  private fluxVariance = 0;
  private priorRms = 0;
  private priorBass = 0;
  private ceiling = .22;

  constructor(readonly sampleRate: number, public settings = { ...ANALYSIS_DEFAULTS }) {}

  push(left: Float32Array, right: Float32Array, time: number): AudioFrame {
    for (let index = 0; index < left.length; index++) {
      this.left[this.cursor] = left[index];
      this.right[this.cursor] = right[index];
      this.cursor = (this.cursor + 1) % FFT_SIZE;
    }
    const dt = left.length / this.sampleRate;
    const frame = this.frame;
    const gain = 10 ** (this.settings.gain / 20);
    const smooth = (previous: number, next: number, release: number, attack = .017) =>
      previous + (next - previous) * (1 - Math.exp(-dt / (next > previous ? attack : release)));
    let energyL = 0;
    let energyR = 0;
    let stereo = 0;
    let peak = 0;
    this.imaginaryL.fill(0);
    this.imaginaryR.fill(0);
    for (let index = 0; index < FFT_SIZE; index++) {
      const cursor = (this.cursor + index) % FFT_SIZE;
      const l = this.left[cursor];
      const r = this.right[cursor];
      this.realL[reversed[index]] = l * window[index];
      this.realR[reversed[index]] = r * window[index];
      energyL += l * l;
      energyR += r * r;
      stereo += l * r;
      peak = Math.max(peak, Math.abs(l), Math.abs(r));
      if (index % (FFT_SIZE / WAVE_SIZE) === 0) {
        frame.waveformL[index / (FFT_SIZE / WAVE_SIZE)] = l;
        frame.waveformR[index / (FFT_SIZE / WAVE_SIZE)] = r;
      }
    }
    fft(this.realL, this.imaginaryL);
    fft(this.realR, this.imaginaryR);

    this.bandPower.fill(0);
    this.bandFlux.fill(0);
    let centroidSum = 0;
    let total = 0;
    let flux = 0;
    let band = 0;
    const factor = 4 / FFT_SIZE;
    for (let bin = 1; bin < frame.spectrum.length; bin++) {
      const frequency = bin * this.sampleRate / FFT_SIZE;
      const power = .5 * factor ** 2 * (
        this.realL[bin] ** 2 + this.imaginaryL[bin] ** 2
        + this.realR[bin] ** 2 + this.imaginaryR[bin] ** 2);
      const magnitude = Math.sqrt(power);
      frame.spectrum[bin] = magnitude;
      centroidSum += frequency * power;
      total += power;
      const delta = Math.max(0, magnitude - this.previous[bin]);
      this.previous[bin] = magnitude;
      if (frequency < Math.max(BANDS[0], this.settings.low) ||
          frequency > Math.min(BANDS[6], this.settings.high)) continue;
      while (band < 5 && frequency >= BANDS[band + 1]) band++;
      this.bandPower[band] += power;
      this.bandFlux[band] += delta;
      flux += delta;
    }

    frame.time = time;
    frame.rms = Math.sqrt((energyL + energyR) / (2 * FFT_SIZE));
    frame.peak = peak;
    frame.dbfs = Math.max(-120, 20 * Math.log10(frame.rms || 1e-6));
    frame.correlation = energyL * energyR > 1e-12 ? stereo / Math.sqrt(energyL * energyR) : 0;
    frame.centroid = total > 1e-12 ? centroidSum / total : 0;
    frame.flux = flux;
    frame.silent = frame.rms < .001;
    this.ceiling = Math.max(.22, smooth(this.ceiling, frame.rms * gain * 1.4, 9, 1));
    const level = frame.silent ? 0 : unit(frame.rms * gain / this.ceiling);
    frame.energy = smooth(frame.energy, level, this.settings.decay);
    frame.energyTrend = smooth(frame.energyTrend, level, 1.2, .5);
    for (let index = 0; index < frame.bands.length; index++) {
      const value = frame.silent ? 0 : unit(Math.sqrt(this.bandPower[index]) * gain / this.ceiling);
      frame.bands[index] = smooth(frame.bands[index], value, this.settings.decay);
    }

    const bass = Math.sqrt(this.bandPower[0] + this.bandPower[1]);
    const lowFlux = this.bandFlux[0] + this.bandFlux[1];
    const transient = this.calculations > 1 && !frame.silent && frame.rms > .004
      && time - this.lastOnset >= .12
      && flux > Math.max(.045, this.fluxMean + 2.3 * Math.sqrt(this.fluxVariance))
      && (frame.rms > this.priorRms * 1.025 || flux > this.fluxMean * 3);
    const kick = transient && time - this.lastKick > .18
      && bass > .029 && bass > this.priorBass * 1.1 && lowFlux > flux * .17;
    frame.onset = Number(transient);
    frame.kick = Number(kick);
    frame.snare = Number(transient && !kick && this.bandFlux[2] + this.bandFlux[3] > flux * .36);
    frame.hats = Number(transient && !kick && this.bandFlux[4] + this.bandFlux[5] > flux * .4);
    frame.kickPulse = kick ? 1 : frame.kickPulse * Math.exp(-dt / this.settings.decay);
    frame.accent *= Math.exp(-dt / .38);
    if (transient) {
      frame.onsetId++;
      this.lastOnset = time;
    }
    if (kick) {
      frame.kickId++;
      const interval = time - this.lastKick;
      if (interval >= .3 && interval <= 1) {
        this.intervals.push(interval);
        if (this.intervals.length > 10) this.intervals.shift();
      }
      this.lastKick = time;
      if (time - this.lastAccent > 1.2 && bass > .14) {
        frame.accent = unit(bass * 2.8);
        this.lastAccent = time;
      }
    }
    if (time - this.lastKick > 2.4) this.intervals.length = 0;
    const mean = this.intervals.reduce((sum, item) => sum + item, 0) / this.intervals.length;
    const deviation = this.intervals.reduce((sum, item) => sum + Math.abs(item - mean), 0) / this.intervals.length;
    const inferred = this.intervals.length >= 4 ? unit(1 - deviation / .055) : 0;
    frame.beatConfidence = this.settings.manualBpm ? 1 : inferred;
    frame.bpm = this.settings.manualBpm || (inferred > .57 ? Math.round(60 / mean) : null);
    const beatStart = this.settings.manualBpm ? 0 : this.lastKick;
    frame.beatPhase = frame.bpm ? ((time - beatStart) * frame.bpm / 60) % 1 : 0;
    const change = flux - this.fluxMean;
    this.fluxMean += .05 * change;
    this.fluxVariance = .95 * this.fluxVariance + .05 * change * change;
    this.priorRms = frame.rms;
    this.priorBass = bass;
    this.calculations++;
    return frame;
  }
}
