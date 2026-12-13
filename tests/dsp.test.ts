import { describe, expect, it } from 'vitest';
import { Analyzer, HOP } from '../src/audio/dsp';

const run = (analyzer: Analyzer, seconds: number, signal: (time: number) => [number, number]) => {
  const events: number[] = [];
  const left = new Float32Array(HOP);
  const right = new Float32Array(HOP);
  for (let block = 0; block < Math.floor(seconds * analyzer.sampleRate / HOP); block++) {
    for (let index = 0; index < HOP; index++) {
      [left[index], right[index]] = signal((block * HOP + index) / analyzer.sampleRate);
    }
    const time = ((block + 1) * HOP) / analyzer.sampleRate;
    const frame = analyzer.push(left, right, time);
    if (frame.onset) events.push(time);
  }
  return events;
};

describe('stereo PCM analysis', () => {
  it.each([[44100, 43, 0], [48000, 110, 1], [96000, 1000, 3], [48000, 8000, 5]])(
    '%i Hz sample rate with a %i Hz tone peaks in its expected band', (rate, hz, band) => {
      const analyzer = new Analyzer(rate);
      run(analyzer, .4, time => {
        const sample = .2 * Math.sin(time * hz * Math.PI * 2);
        return [sample, sample];
      });
      const { bands, centroid, dbfs, correlation } = analyzer.frame;
      expect(bands.indexOf(Math.max(...bands))).toBe(band);
      expect(centroid).toBeCloseTo(hz, -1);
      expect(dbfs).toBeCloseTo(-17, 0);
      expect(correlation).toBeCloseTo(1, 4);
    },
  );

  it('keeps RMS and spectral energy in opposite-phase channels', () => {
    const analyzer = new Analyzer(48000);
    run(analyzer, .4, time => {
      const sample = .27 * Math.sin(time * 120 * Math.PI * 2);
      return [sample, -sample];
    });
    expect(analyzer.frame.correlation).toBeCloseTo(-1, 4);
    expect(analyzer.frame.rms).toBeGreaterThan(.18);
    expect(analyzer.frame.bands[1]).toBeGreaterThan(.6);
  });

  it('keeps silence below the detection threshold and retains clipped peaks', () => {
    const analyzer = new Analyzer(48000);
    const onsets = run(analyzer, .4, () => [0, 0]);
    expect(onsets).toEqual([]);
    expect(analyzer.frame.silent).toBe(true);
    expect(analyzer.frame.dbfs).toBe(-120);
    const full = new Analyzer(48000);
    run(full, .2, time => {
      const clipped = Math.sign(Math.sin(time * 81 * Math.PI * 2));
      return [clipped, clipped];
    });
    expect(full.frame.peak).toBe(1);
    expect(full.frame.dbfs).toBeCloseTo(0, 1);
  });

  it('detects at least 95% of isolated 120 BPM kicks within 50 ms', () => {
    const analyzer = new Analyzer(48000);
    const positions = Array.from({ length: 15 }, (_, index) => (index + 1) * .5);
    const onsets = run(analyzer, 7.8, time => {
      const beat = time % .5;
      const sample = time < .5 || beat > .165 ? 0
        : .56 * Math.sin(2 * Math.PI * (47 * beat + 3.9 * (1 - Math.exp(-beat * 24))))
          * Math.exp(-beat * 22);
      return [sample, sample];
    });
    const correct = positions.filter(position => onsets.some(onset => Math.abs(onset - position) <= .05)).length;
    const falsePositives = onsets.filter(onset => !positions.some(position => Math.abs(onset - position) <= .05)).length;
    expect(correct / positions.length).toBeGreaterThanOrEqual(.95);
    expect(falsePositives / positions.length).toBeLessThanOrEqual(.05);
    expect(analyzer.frame.bpm).toBeCloseTo(120, -1);
    const reset = new Analyzer(48000);
    expect(reset.frame.bpm).toBeNull();
    expect(reset.frame.onsetId).toBe(0);
  });
});
