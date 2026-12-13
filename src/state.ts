import { palettes, sceneById, scenes, type Palette, type SceneId, type Values } from './engine/catalog';

export const lookControls = {
  react: { label: 'Audio response', min: 0, max: 2, step: .01, default: 1 },
  chaos: { label: 'Chaos', min: 0, max: 1, step: .01, default: .22 },
  trails: { label: 'Trails', min: 0, max: 1, step: .01, default: .16 },
  heat: { label: 'Glow', min: 0, max: 1, step: .01, default: .48 },
  exposure: { label: 'Exposure', min: -2, max: 2, step: .01, default: 0 },
  decay: { label: 'Decay', min: .05, max: 2, step: .01, default: .24 },
  symmetry: { label: 'Symmetry folds', min: 0, max: 12, step: 1, default: 0 },
  tiles: { label: 'Tiles', min: 1, max: 8, step: 1, default: 1 },
  twist: { label: 'Twist', min: -1, max: 1, step: .01, default: 0 },
  slice: { label: 'Slice', min: 0, max: 1, step: .01, default: 0 },
  lens: { label: 'Lens', min: 0, max: 1, step: .01, default: 0 },
  lensMode: { label: 'Lens mode', min: 0, max: 6, step: 1, default: 0 },
  spin: { label: 'Spin', min: -1, max: 1, step: .01, default: 0 },
  hue: { label: 'Hue drift', min: 0, max: 1, step: .01, default: 0 },
  vignette: { label: 'Vignette', min: 0, max: 1, step: .01, default: .34 },
  fade: { label: 'Fade', min: 0, max: 1, step: .01, default: 1 },
} as const;

export type LookKey = keyof typeof lookControls;
export type Look = Record<LookKey, number>;
export const defaultLook = Object.fromEntries(Object.entries(lookControls).map(([key, value]) => [key, value.default])) as Look;
export const aspects = { '16:9': [1920, 1080], '9:16': [1080, 1920], '1:1': [1080, 1080] } as const;
export type Aspect = keyof typeof aspects;
export type Quality = 'Low' | 'Medium' | 'High' | 'Ultra';
export const qualities: Quality[] = ['Low', 'Medium', 'High', 'Ultra'];

export type Overlay = { text: string; x: number; y: number; scale: number; opacity: number; rotation: number; pulse: number };
export type Modulation = { target: LookKey; source: 'bass' | 'mids' | 'highs' | 'energy' | 'kick'; amount: number };
export type Layer = { scene: SceneId; mix: number; mode: 'Normal' | 'Add' | 'Screen' | 'Multiply' | 'Difference' };
export const blendModes: Layer['mode'][] = ['Normal', 'Add', 'Screen', 'Multiply', 'Difference'];

export interface Project {
  schemaVersion: 1;
  scene: SceneId;
  preset: string;
  palette: Palette;
  values: Values;
  seed: number;
  look: Look;
  aspect: Aspect;
  overlay: Overlay;
  modulation: Modulation | null;
  layer: Layer | null;
}

export type SavedPreset = { id: string; name: string; project: Project };
export type Preferences = { reducedFlash: boolean; acknowledged: boolean; quality: Quality; language: 'en' | 'ru'; analysisGain: number; manualBpm: number; low: number; high: number; fps: 30 | 60; diagnostics: boolean };
export const initialPreferences: Preferences = { reducedFlash: true, acknowledged: false, quality: 'High', language: 'en',
  analysisGain: 0, manualBpm: 0, low: 25, high: 16000, fps: 30, diagnostics: false };

export function applyPreset(project: Project, scene: SceneId, index = 0): Project {
  const preset = sceneById[scene].presets[index];
  return { ...project, scene, preset: preset.name, palette: palettes.find(palette => palette.id === preset.palette) ?? palettes[0],
    values: [...preset.values], seed: preset.seed, layer: project.layer?.scene === scene ? null : project.layer };
}

const start: Project = {
  schemaVersion: 1, scene: 'silk-ink', palette: palettes[0], preset: '', values: [0, 0, 0, 0],
  seed: 1, look: { ...defaultLook }, aspect: '16:9',
  overlay: { text: '', x: .5, y: .83, scale: .23, opacity: 1, rotation: 0, pulse: 0 },
  modulation: null, layer: null,
};
export const initialProject = applyPreset(start, 'silk-ink');

export const limited = (value: number, min: number, max: number) => Math.min(max, Math.max(min, value));
const object = (value: unknown): Record<string, unknown> => value && typeof value === 'object'
  ? value as Record<string, unknown> : {};
const numeric = (value: unknown, min: number, max: number, fallback: number) =>
  typeof value === 'number' && Number.isFinite(value) ? limited(value, min, max) : fallback;
const hasScene = (value: unknown): value is SceneId => typeof value === 'string' && Object.hasOwn(sceneById, value);

export function readProject(value: unknown): Project {
  const data = object(value);
  if (data.schemaVersion !== 1 || !hasScene(data.scene)) throw new Error('Unsupported or invalid Resonance project.');
  const project = applyPreset(initialProject, data.scene);
  const look = object(data.look);
  const overlay = object(data.overlay);
  for (const key of Object.keys(lookControls) as LookKey[]) {
    const meta = lookControls[key];
    const value = numeric(look[key], meta.min, meta.max, meta.default);
    project.look = { ...project.look, [key]: meta.step === 1 ? Math.round(value) : value };
  }
  project.preset = typeof data.preset === 'string' && data.preset.length <= 60 ? data.preset : project.preset;
  project.seed = Math.round(numeric(data.seed, 0, 99999, project.seed));
  const values = Array.isArray(data.values) ? data.values : [];
  project.values = project.values.map((fallback, index) => {
    const parameter = sceneById[project.scene].parameters[index];
    const value = numeric(values[index], parameter.min, parameter.max, fallback);
    return parameter.step === 1 ? Math.round(value) : value;
  }) as Values;
  const palette = object(data.palette);
  if (Array.isArray(palette.colors) && palette.colors.length === 5 &&
      palette.colors.every(color => typeof color === 'string' && /^#[a-f\d]{6}$/i.test(color))) {
    project.palette = { id: typeof palette.id === 'string' ? palette.id.slice(0, 40) : 'custom',
      name: typeof palette.name === 'string' ? palette.name.slice(0, 50) : 'Custom', colors: [...palette.colors] as Palette['colors'] };
  }
  if (typeof data.aspect === 'string' && Object.hasOwn(aspects, data.aspect)) project.aspect = data.aspect as Aspect;
  project.overlay = {
    text: typeof overlay.text === 'string' ? overlay.text.slice(0, 160) : '',
    x: numeric(overlay.x, 0, 1, .5), y: numeric(overlay.y, 0, 1, .83),
    scale: numeric(overlay.scale, .04, .7, .23), opacity: numeric(overlay.opacity, 0, 1, 1),
    rotation: numeric(overlay.rotation, -180, 180, 0), pulse: numeric(overlay.pulse, 0, 1, 0),
  };
  const mod = object(data.modulation);
  const sources: Modulation['source'][] = ['bass', 'mids', 'highs', 'energy', 'kick'];
  if (typeof mod.target === 'string' && Object.hasOwn(lookControls, mod.target) && sources.includes(mod.source as Modulation['source'])) {
    project.modulation = { target: mod.target as LookKey, source: mod.source as Modulation['source'],
      amount: numeric(mod.amount, -1, 1, 0) };
  }
  const layer = object(data.layer);
  if (hasScene(layer.scene) && layer.scene !== project.scene && blendModes.includes(layer.mode as Layer['mode'])) {
    project.layer = { scene: layer.scene, mix: numeric(layer.mix, 0, 1, .4), mode: layer.mode as Layer['mode'] };
  }
  return project;
}

export function readLocal<T>(key: string, fallback: T): T {
  try {
    const saved = localStorage.getItem('resonance.' + key);
    return saved ? JSON.parse(saved) as T : fallback;
  } catch {
    return fallback;
  }
}

export function writeLocal(key: string, data: unknown) {
  try { localStorage.setItem('resonance.' + key, JSON.stringify(data)); }
  catch { /* The in-memory project remains usable when storage is disabled. */ }
}

export function loadLocalProject() {
  try { return readProject(readLocal('project', initialProject)); }
  catch { return initialProject; }
}

export function loadLocalPresets(): SavedPreset[] {
  const saved = readLocal<unknown>('presets', []);
  if (!Array.isArray(saved)) return [];
  return saved.slice(0, 100).flatMap(entry => {
    const data = object(entry);
    if (typeof data.id !== 'string' || typeof data.name !== 'string') return [];
    try { return [{ id: data.id, name: data.name.slice(0, 60), project: readProject(data.project) }]; }
    catch { return []; }
  });
}

export function loadPreferences(): Preferences {
  const saved = object(readLocal('preferences', {}));
  return {
    reducedFlash: saved.reducedFlash !== false,
    acknowledged: saved.acknowledged === true,
    quality: qualities.includes(saved.quality as Quality) ? saved.quality as Quality : initialPreferences.quality,
    language: saved.language === 'ru' ? 'ru' : 'en', fps: saved.fps === 60 ? 60 : 30,
    diagnostics: saved.diagnostics === true,
    analysisGain: numeric(saved.analysisGain, -24, 24, 0), manualBpm: numeric(saved.manualBpm, 0, 200, 0),
    low: numeric(saved.low, 20, 250, 25), high: numeric(saved.high, 500, 22000, 16000),
  };
}

export function randomScene(project: Project): Project {
  const values = sceneById[project.scene].parameters.map(parameter =>
    Number(limited(parameter.min + Math.round(Math.random() * (parameter.max - parameter.min) / parameter.step)
      * parameter.step, parameter.min, parameter.max).toFixed(3))) as Values;
  return { ...project, values, seed: Math.floor(Math.random() * 99999), preset: 'Custom' };
}

export function shuffle(project: Project): Project {
  const choices = scenes.filter(scene => scene.id !== project.scene);
  const scene = choices[Math.floor(Math.random() * choices.length)];
  return applyPreset(project, scene.id, Math.floor(Math.random() * 3));
}
