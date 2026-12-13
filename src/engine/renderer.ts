import { type AudioFrame, silence } from '../audio/dsp';
import { aspects, blendModes, limited, lookControls, type Project, type Quality } from '../state';
import { sceneById, type Palette, type SceneId, type Values } from './catalog';
import { colorValues, Program, Target, texture, upload, webgl } from './gl';
import { SignalView } from './signal';
import silk from './glsl/silk-ink.glsl?raw';
import bulb from './glsl/bulb-relic.glsl?raw';
import mandala from './glsl/mirror-mandala.glsl?raw';
import tunnel from './glsl/light-tunnel.glsl?raw';
import image from './glsl/image-trip.glsl?raw';
import reaction from './glsl/reaction-bloom.glsl?raw';
import simulation from './glsl/reaction-step.glsl?raw';
import starsVertex from './glsl/stars.vert?raw';
import starsFragment from './glsl/stars.frag?raw';
import starBackground from './glsl/star-background.glsl?raw';
import post from './glsl/pass.glsl?raw';
import output from './glsl/output.glsl?raw';

const signalShader = 'uniform sampler2D uSignal; void main(){outColor=vec4(linearColor(texture(uSignal,vUv).rgb),1.0);}';
const shaders: Record<SceneId, string> = {
  'silk-ink': silk, 'bulb-relic': bulb, 'mirror-mandala': mandala, 'light-tunnel': tunnel,
  'image-trip': image, 'reaction-bloom': reaction, 'star-swarm': starBackground, 'wave-lab': signalShader,
};

const qualitySettings: Record<Quality, { scale: number; steps: number; particles: number; grid: number }> = {
  Low: { scale: .54, steps: 0, particles: 10000, grid: 128 },
  Medium: { scale: .74, steps: .4, particles: 28000, grid: 192 },
  High: { scale: .93, steps: .73, particles: 52000, grid: 256 },
  Ultra: { scale: 1.15, steps: 1, particles: 100000, grid: 384 },
};

export type VisualMedia = HTMLImageElement | HTMLVideoElement;
type RenderSettings = { quality: Quality; reducedFlash: boolean };
const emptyFrame = silence();

export class Renderer {
  private gl: WebGL2RenderingContext;
  private vao: WebGLVertexArrayObject;
  private hdr: boolean;
  private programs = new Map<string, Program>();
  private source?: Target;
  private layer?: Target;
  private feedback: Target[] = [];
  private feedbackIndex = 0;
  private simulation: Target[] = [];
  private simIndex = 0;
  private simGrid = 0;
  private simAccumulator = 0;
  private lastKick = 0;
  private drawTime = 0;
  private travel = new Map<SceneId, number>();
  private lastScene = '';
  private lastEpoch = -1;
  private lastSeed = -1;
  private previous = 0;
  private frameId = 0;
  private pendingSize = true;
  private locked = false;
  private fullQuality = false;
  private softwareScale = 1;
  private lost = false;
  private mediaTexture: WebGLTexture;
  private logoTexture: WebGLTexture;
  private textTexture: WebGLTexture;
  private signalTexture: WebGLTexture;
  private media: VisualMedia | null = null;
  private logo: HTMLImageElement | null = null;
  private mediaRatio = 1;
  private logoRatio = 1;
  private textRatio = 1;
  private mediaTime = -1;
  private lastText = '';
  private palette?: Palette;
  private colors = new Float32Array(15);
  private signal = new SignalView();
  private safeEnvelope = [0, 0, 0, 0, 0, 0];
  private dynamicMod = 0;
  private blackout = false;
  private readonly resize: ResizeObserver;
  stats = { fps: 0, time: 0, p95: 0, width: 0, height: 0, hdr: false };
  private times = new Float32Array(60);
  private timeIndex = 0;
  private lastStats = 0;

  constructor(readonly canvas: HTMLCanvasElement, private error: (message: string) => void) {
    this.gl = webgl(canvas);
    const rendererInfo = this.gl.getExtension('WEBGL_debug_renderer_info');
    if (rendererInfo && /swiftshader|llvmpipe|software/i.test(this.gl.getParameter(rendererInfo.UNMASKED_RENDERER_WEBGL))) {
      this.softwareScale = .55;
    }
    this.vao = this.gl.createVertexArray()!;
    this.hdr = Boolean(this.gl.getExtension('EXT_color_buffer_float'));
    this.mediaTexture = texture(this.gl);
    this.logoTexture = texture(this.gl);
    this.textTexture = texture(this.gl);
    this.signalTexture = texture(this.gl);
    this.resize = new ResizeObserver(() => { this.pendingSize = true; });
    this.resize.observe(canvas);
    canvas.addEventListener('webglcontextlost', this.onLost);
    canvas.addEventListener('webglcontextrestored', this.onRestore);
  }

  private onLost = (event: Event) => {
    event.preventDefault();
    this.lost = true;
    this.error('The graphics context was lost. Waiting for the browser to restore it.');
  };

  private onRestore = () => {
    this.programs.clear();
    this.source = this.layer = undefined;
    this.feedback = [];
    this.simulation = [];
    this.vao = this.gl.createVertexArray()!;
    this.hdr = Boolean(this.gl.getExtension('EXT_color_buffer_float'));
    this.mediaTexture = texture(this.gl);
    this.logoTexture = texture(this.gl);
    this.textTexture = texture(this.gl);
    this.signalTexture = texture(this.gl);
    if (this.media) this.setMedia(this.media);
    if (this.logo) this.setLogo(this.logo);
    this.lastText = '';
    this.pendingSize = true;
    this.lost = false;
    this.error('');
  };

  setMedia(media: VisualMedia | null) {
    this.media = media;
    this.mediaTime = -1;
    if (media instanceof HTMLImageElement) {
      this.mediaRatio = media.naturalWidth / media.naturalHeight;
      upload(this.gl, this.mediaTexture, media);
    }
  }

  setLogo(logo: HTMLImageElement | null) {
    this.logo = logo;
    if (!logo) return;
    this.logoRatio = logo.naturalWidth / logo.naturalHeight;
    upload(this.gl, this.logoTexture, logo);
  }

  setBlackout(value: boolean) { this.blackout = value; }
  lockResolution(value: boolean, fullQuality = false) {
    this.locked = value;
    this.fullQuality = fullQuality;
    this.pendingSize = true;
  }

  private program(id: string, fragment: string, vertex?: string) {
    let program = this.programs.get(id);
    if (!program) {
      program = new Program(this.gl, fragment, vertex);
      this.programs.set(id, program);
    }
    return program;
  }

  private resizeTargets(project: Project, quality: Quality) {
    const dims = aspects[project.aspect];
    const max = this.gl.getParameter(this.gl.MAX_TEXTURE_SIZE) as number;
    const rect = this.canvas.getBoundingClientRect();
    const fit = Math.max(.11, Math.min(1, rect.width / dims[0], rect.height / dims[1]));
    const previewScale = fit * Math.min(devicePixelRatio, 1.5) * qualitySettings[quality].scale * this.softwareScale;
    const outputScale = this.locked ? 1 : Math.min(1, previewScale);
    const sceneScale = this.locked && !this.fullQuality
      ? Math.min(1, qualitySettings[quality].scale * this.softwareScale)
      : outputScale;
    const dimension = (size: number, scale: number) => Math.min(size, max, Math.max(2, Math.round(size * scale / 2) * 2));
    const width = dimension(dims[0], sceneScale);
    const height = dimension(dims[1], sceneScale);
    const outputWidth = dimension(dims[0], outputScale);
    const outputHeight = dimension(dims[1], outputScale);
    if (this.canvas.width !== outputWidth || this.canvas.height !== outputHeight) {
      this.canvas.width = outputWidth;
      this.canvas.height = outputHeight;
    }
    if (this.source?.width === width && this.source.height === height) return;
    this.source?.dispose();
    this.layer?.dispose();
    this.layer = undefined;
    for (const target of this.feedback) target.dispose();
    this.source = new Target(this.gl, width, height, this.hdr);
    this.feedback = [new Target(this.gl, width, height, this.hdr), new Target(this.gl, width, height, this.hdr)];
    this.feedbackIndex = 0;
  }

  private setup(program: Program, width: number, height: number, seed: number, values: Values,
    audio: number[], quality: Quality, chaos: number, heat: number, dt: number) {
    program.use();
    program.v2('uResolution', width, height);
    program.f('uTime', this.drawTime);
    program.f('uDelta', dt);
    program.f('uSeed', seed);
    program.f('uBass', audio[0]);
    program.f('uMid', audio[1]);
    program.f('uHigh', audio[2]);
    program.f('uKick', audio[3]);
    program.f('uAccent', audio[4]);
    program.f('uEnergy', audio[5]);
    program.f('uChaos', chaos);
    program.f('uHeat', heat);
    program.f('uQuality', qualitySettings[quality].steps);
    program.v4('uParams', ...values);
    program.colors(this.colors);
  }

  private triangle() { this.gl.drawArrays(this.gl.TRIANGLES, 0, 3); }
  private clear(target: Target) {
    target.bind();
    this.gl.clearColor(0, 0, 0, 1);
    this.gl.clear(this.gl.COLOR_BUFFER_BIT);
  }

  private updateSimulation(values: Values, quality: Quality, seed: number, dt: number, inject: number, reset: boolean) {
    const gl = this.gl;
    const grid = qualitySettings[quality].grid;
    if (this.simGrid !== grid || !this.simulation.length) {
      for (const item of this.simulation) item.dispose();
      this.simulation = [new Target(gl, grid, grid, this.hdr, true, false), new Target(gl, grid, grid, this.hdr, true, false)];
      this.simGrid = grid;
      reset = true;
    }
    const program = this.program('reaction-step', simulation);
    program.use();
    program.v2('uResolution', grid, grid);
    program.v4('uParams', ...values);
    program.f('uSeed', seed);
    const step = (initial: boolean, hit: number) => {
      const next = 1 - this.simIndex;
      this.simulation[next].bind();
      program.texture('uSimulation', this.simulation[this.simIndex].texture, 0);
      program.f('uReset', Number(initial));
      program.f('uInject', hit);
      this.triangle();
      this.simIndex = next;
    };
    if (reset) {
      step(true, 0);
      for (let index = 0; index < 43; index++) step(false, 0);
      this.simAccumulator = 0;
    }
    this.simAccumulator = Math.min(12, this.simAccumulator + dt * 146);
    while (this.simAccumulator >= 1) {
      step(false, inject);
      inject = 0;
      this.simAccumulator--;
    }
  }

  private scene(target: Target, id: SceneId, values: Values, seed: number,
    audio: number[], frame: AudioFrame, rate: number, project: Project, settings: RenderSettings,
    heat: number, dt: number, kick: number, reset: boolean) {
    const gl = this.gl;
    const program = this.program(id, shaders[id]);
    if (id === 'reaction-bloom') this.updateSimulation(values, settings.quality, seed, dt, kick, reset);
    if (id === 'wave-lab') {
      this.signal.draw(target.width, target.height, frame, rate, project.palette, values);
      upload(gl, this.signalTexture, this.signal.canvas);
    }
    target.bind();
    this.setup(program, target.width, target.height, seed, values, audio, settings.quality, project.look.chaos, heat, dt);
    if (id === 'reaction-bloom') {
      program.texture('uSimulation', this.simulation[this.simIndex].texture, 0);
      program.f('uGrid', this.simGrid);
    }
    if (id === 'light-tunnel') {
      const position = (this.travel.get(id) ?? 0) + values[0] * (1 + audio[0] * .33) * dt;
      this.travel.set(id, position);
      program.f('uTravel', position);
    }
    if (id === 'wave-lab') program.texture('uSignal', this.signalTexture, 0);
    if (id === 'image-trip') {
      program.texture('uMedia', this.mediaTexture, 0);
      program.f('uHasMedia', this.media ? 1 : 0);
      program.f('uMediaRatio', this.mediaRatio);
    }
    this.triangle();
    if (id === 'star-swarm') {
      const particles = this.program('star-particles', starsFragment, starsVertex);
      this.setup(particles, target.width, target.height, seed, values, audio, settings.quality, project.look.chaos, heat, dt);
      gl.enable(gl.BLEND);
      gl.blendFunc(gl.ONE, gl.ONE);
      gl.drawArrays(gl.POINTS, 0, Math.round(qualitySettings[settings.quality].particles * values[1]));
      gl.disable(gl.BLEND);
    }
  }

  private updateMedia(text: string) {
    if (this.media instanceof HTMLVideoElement && this.media.readyState >= 2 && this.media.currentTime !== this.mediaTime) {
      this.mediaTime = this.media.currentTime;
      this.mediaRatio = this.media.videoWidth / this.media.videoHeight;
      upload(this.gl, this.mediaTexture, this.media);
    }
    if (text === this.lastText) return;
    this.lastText = text;
    if (!text.trim()) return;
    const canvas = document.createElement('canvas');
    const ctx = canvas.getContext('2d')!;
    const font = '600 72px system-ui, sans-serif';
    const lines = text.trim().split('\n').slice(0, 5);
    ctx.font = font;
    canvas.width = Math.min(2048, Math.ceil(Math.max(...lines.map(line => ctx.measureText(line).width))) + 24);
    canvas.height = lines.length * 89 + 12;
    this.textRatio = canvas.width / canvas.height;
    ctx.font = font;
    ctx.fillStyle = '#fff';
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    ctx.shadowColor = '#0008';
    ctx.shadowBlur = 12;
    lines.forEach((line, index) => ctx.fillText(line, canvas.width / 2, index * 89 + 54, canvas.width - 22));
    upload(this.gl, this.textTexture, canvas);
  }

  render(now: number, project: Project, settings: RenderSettings, frame = emptyFrame, rate = 48000, epoch = 0) {
    if (this.lost) return;
    try {
      this.draw(now, project, settings, frame, rate || 48000, epoch);
    } catch (error) {
      this.lost = true;
      this.error(error instanceof Error ? error.message : 'The visual engine stopped.');
    }
  }

  private draw(now: number, project: Project, settings: RenderSettings, frame: AudioFrame, rate: number, epoch: number) {
    const gl = this.gl;
    const elapsed = this.previous ? (now - this.previous) / 1000 : 1 / 60;
    const dt = limited(elapsed, 0, .05);
    this.previous = now;
    this.drawTime += dt;
    const sceneKey = project.scene + '/' + (project.layer?.scene ?? '');
    const reset = this.lastScene !== sceneKey || this.lastEpoch !== epoch || this.lastSeed !== project.seed;
    const kick = frame.kickId !== this.lastKick && !reset ? frame.kickId : 0;
    this.lastKick = frame.kickId;
    this.lastScene = sceneKey;
    this.lastSeed = project.seed;
    this.lastEpoch = epoch;
    if (reset) {
      this.travel.clear();
      this.signal.reset();
      this.safeEnvelope.fill(0);
    }
    gl.bindVertexArray(this.vao);
    if (this.pendingSize || this.frameId % 16 === 0) {
      this.resizeTargets(project, settings.quality);
      this.pendingSize = false;
    }
    if (this.palette !== project.palette) {
      this.palette = project.palette;
      this.colors = colorValues(project.palette.colors);
    }
    this.updateMedia(project.overlay.text);
    const look = { ...project.look };
    const envelope = [Math.max(frame.bands[0], frame.bands[1]), Math.max(frame.bands[2], frame.bands[3]),
      Math.max(frame.bands[4], frame.bands[5]), frame.kickPulse, frame.accent, frame.energy];
    if (project.modulation) {
      const { source, target, amount } = project.modulation;
      const slots = { bass: 0, mids: 1, highs: 2, energy: 5, kick: 3 };
      const targetLevel = envelope[slots[source]];
      this.dynamicMod += (targetLevel - this.dynamicMod) * (1 - Math.exp(-dt / (targetLevel > this.dynamicMod ? .085 : .27)));
      const meta = lookControls[target];
      look[target] = limited(look[target] + this.dynamicMod * amount * (meta.max - meta.min), meta.min, meta.max);
    }
    const intensity = look.react * (settings.reducedFlash ? .74 : 1);
    for (let index = 0; index < envelope.length; index++) {
      const next = limited(envelope[index] * intensity, 0, 1.6);
      if (settings.reducedFlash) {
        this.safeEnvelope[index] += (next - this.safeEnvelope[index]) * (1 - Math.exp(-dt / (.072 + index * .005)));
      } else {
        this.safeEnvelope[index] = next;
      }
    }
    const { width, height } = this.source!;
    const heat = Math.min(look.heat, settings.reducedFlash ? .64 : 1);
    this.scene(this.source!, project.scene, project.values, project.seed, this.safeEnvelope, frame, rate, project, settings, heat, dt, kick, reset);
    const second = project.layer && project.layer.scene !== project.scene ? project.layer : null;
    if (second && second.mix > 0) {
      this.layer ??= new Target(gl, width, height, this.hdr);
      const preset = sceneById[second.scene].presets[0];
      this.scene(this.layer, second.scene, preset.values, preset.seed, this.safeEnvelope, frame, rate, project, settings, heat, dt, kick, reset);
    } else if (this.layer) {
      this.layer.dispose();
      this.layer = undefined;
    }
    const clean = (project.scene === 'image-trip' && project.values[0] === 0 || project.scene === 'wave-lab') && !second;
    if (reset) this.feedback.forEach(target => this.clear(target));
    let image = this.source!.texture;
    if (!clean) {
      const destination = this.feedback[1 - this.feedbackIndex];
      destination.bind();
      const pass = this.program('post', post);
      pass.use();
      pass.v2('uResolution', width, height);
      pass.texture('uSource', image, 0);
      pass.texture('uPrevious', this.feedback[this.feedbackIndex].texture, 1);
      pass.texture('uSecond', this.layer?.texture ?? image, 2);
      pass.f('uTrail', look.trails > .01 ? Math.exp(-dt / (.026 + look.trails ** 2 * .7)) : 0);
      pass.f('uLayerMix', second?.mix ?? 0);
      pass.i('uBlend', blendModes.indexOf(second?.mode ?? 'Normal'));
      pass.f('uTime', this.drawTime);
      pass.f('uHeat', heat);
      pass.f('uSafe', Number(settings.reducedFlash));
      pass.v4('uTransform', look.symmetry, look.tiles, look.twist, look.slice);
      pass.v4('uLens', look.lens, look.spin, 0, 0);
      pass.i('uLensMode', look.lensMode);
      this.triangle();
      this.feedbackIndex = 1 - this.feedbackIndex;
      image = destination.texture;
    }
    gl.bindFramebuffer(gl.FRAMEBUFFER, null);
    gl.viewport(0, 0, this.canvas.width, this.canvas.height);
    const final = this.program('output', output);
    final.use();
    final.texture('uSource', image, 0);
    final.texture('uOverlay', this.logoTexture, 1);
    final.texture('uText', this.textTexture, 2);
    final.v2('uResolution', this.canvas.width, this.canvas.height);
    final.f('uTime', this.drawTime);
    final.f('uClean', Number(clean));
    final.f('uSafe', Number(settings.reducedFlash));
    final.f('uBlackout', Number(this.blackout));
    final.f('uHasOverlay', Number(!!this.logo));
    final.f('uHasText', Number(!!this.lastText.trim()));
    final.f('uOverlayRatio', this.logoRatio);
    final.f('uTextRatio', this.textRatio);
    final.f('uOverlayAngle', project.overlay.rotation * Math.PI / 180);
    final.v4('uOverlaySettings', project.overlay.x, 1 - project.overlay.y,
      project.overlay.scale * (1 + this.safeEnvelope[3] * project.overlay.pulse * .24), project.overlay.opacity);
    final.v4('uGrade', look.exposure, look.vignette, look.hue, look.fade);
    this.triangle();
    this.frameId++;
    this.times[this.timeIndex++ % this.times.length] = elapsed;
    if (now - this.lastStats > 400) {
      const count = Math.min(this.timeIndex, this.times.length);
      const mean = this.times.reduce((sum, value) => sum + value, 0) / count;
      const ordered = this.times.slice(0, count).sort();
      const p95 = Math.round(ordered[Math.ceil(count * .95) - 1] * 10000) / 10;
      this.stats = { fps: Math.round(1 / mean), time: Math.round(mean * 10000) / 10, p95, width, height, hdr: this.hdr };
      this.lastStats = now;
    }
  }

  dispose() {
    this.resize.disconnect();
    this.canvas.removeEventListener('webglcontextlost', this.onLost);
    this.canvas.removeEventListener('webglcontextrestored', this.onRestore);
    this.programs.forEach(program => program.dispose());
    this.source?.dispose();
    this.layer?.dispose();
    for (const target of [...this.feedback, ...this.simulation]) target.dispose();
    for (const item of [this.mediaTexture, this.logoTexture, this.textTexture, this.signalTexture]) this.gl.deleteTexture(item);
    this.gl.deleteVertexArray(this.vao);
  }
}
