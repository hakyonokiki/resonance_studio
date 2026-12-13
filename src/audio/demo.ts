export const DEMO_DURATION = 24;
export const DEMO_TITLE = 'Resonance Loop';

export function makeDemo(sampleRate: number, duration = DEMO_DURATION) {
  const length = Math.round(duration * sampleRate);
  const left = new Float32Array(length);
  const right = new Float32Array(length);
  const notes = [55, 55, 65.406, 49, 55, 73.416, 65.406, 49];
  let seed = 1342;
  for (let index = 0; index < length; index++) {
    const time = index / sampleRate;
    const beat = time % .5;
    const step = time % .25;
    const bar = Math.floor(time / 2);
    seed = (Math.imul(seed, 1664525) + 1013904223) >>> 0;
    const noise = seed / 2147483648 - 1;
    const tau = 2 * Math.PI;
    const kick = .55 * Math.sin(tau * (45 * beat + 4.5 * (1 - Math.exp(-beat * 25))))
      * Math.exp(-beat * 16) * Math.min(beat * 600, 1);
    const hat = noise * (index % 2 ? 1 : -1) * .075 * Math.exp(-step * 57);
    const snare = Math.floor(time * 2) % 2 ? noise * .10 * Math.exp(-beat * 28) : 0;
    const root = notes[bar % notes.length];
    const bassAge = time % .375;
    const bass = .12 * Math.sin(tau * root * bassAge) * Math.min(bassAge * 45, 1) * Math.exp(-bassAge * 5);
    const noteAge = time % .25;
    const tone = root * [4, 6, 8, 10, 8, 6, 12, 6][Math.floor(time * 4) % 8];
    const envelope = Math.min(noteAge * 65, 1) * Math.exp(-noteAge * 11);
    const synth = .10 * envelope * (Math.sin(tau * tone * noteAge) + .25 * Math.sin(tau * tone * 2 * noteAge));
    const pad = .032 * Math.sin(tau * root * 4 * time) * (.6 + .4 * Math.cos(time));
    const fade = Math.min(numericalFade(time), numericalFade(duration - time));
    left[index] = (kick + bass + hat + snare + synth + pad) * fade;
    right[index] = (kick + bass + hat * .7 + snare + synth * .7 - pad * .35) * fade;
  }
  return { left, right };
}

const numericalFade = (seconds: number) => Math.max(0, Math.min(1, seconds * 120));
