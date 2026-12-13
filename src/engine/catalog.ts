export type Family = 'Organic' | 'Fractal' | 'Media' | 'Signal' | 'Particles' | 'Geometric';
export type SceneId = 'silk-ink' | 'bulb-relic' | 'image-trip' | 'wave-lab' |
  'reaction-bloom' | 'star-swarm' | 'mirror-mandala' | 'light-tunnel';
export type Parameter = { label: string; min: number; max: number; step: number; options?: string[] };
export type Values = [number, number, number, number];
export type Palette = { id: string; name: string; colors: [string, string, string, string, string] };

export const palettes: Palette[] = [
  { id: 'spectral', name: 'Spectral Tide', colors: ['#030613', '#10265a', '#126e92', '#28d9c7', '#d2fff1'] },
  { id: 'orchid', name: 'Ultraviolet', colors: ['#090317', '#261052', '#6f2bc8', '#d052ef', '#ffd0ff'] },
  { id: 'ember', name: 'Ember Glass', colors: ['#100504', '#4b1515', '#a04723', '#fb9250', '#ffe1a0'] },
  { id: 'silver', name: 'Liquid Silver', colors: ['#080a0d', '#19202a', '#596779', '#b6c3d0', '#fdfcff'] },
  { id: 'lagoon', name: 'Nocturnal Lagoon', colors: ['#030e14', '#082b36', '#1d6458', '#72c795', '#d6f8bb'] },
  { id: 'plasma', name: 'Redshift', colors: ['#110611', '#3b1036', '#a02257', '#f74d83', '#ffcfb8'] },
  { id: 'ice', name: 'Polar Night', colors: ['#02091e', '#151f63', '#3658c0', '#7ea9ff', '#e3efff'] },
  { id: 'gold', name: 'Solar Flare', colors: ['#110908', '#46251a', '#9c6230', '#efbe59', '#fff0b0'] },
];

type ScenePreset = { name: string; palette: string; values: Values; seed: number };
export type Scene = {
  id: SceneId;
  name: string;
  family: Family;
  description: string;
  parameters: [Parameter, Parameter, Parameter, Parameter];
  presets: [ScenePreset, ScenePreset, ScenePreset];
};

const n = (label: string, min = 0, max = 1, step = .01): Parameter => ({ label, min, max, step });
const e = (label: string, options: string[]): Parameter => ({ label, min: 0, max: options.length - 1, step: 1, options });
const preset = (name: string, palette: string, values: Values, seed: number): ScenePreset => ({ name, palette, values, seed });

export const scenes: Scene[] = [
  { id: 'silk-ink', name: 'Silk Ink', family: 'Organic', description: 'Flowing fields of luminous liquid silk',
    parameters: [n('Flow speed', 0, 2), n('Warp'), n('Scale', .5, 2.5), n('Detail')],
    presets: [preset('Deep Current', 'spectral', [.60, .63, 1.15, .55], 231),
      preset('Molten Silver', 'silver', [.32, .36, 1.55, .81], 83),
      preset('Banded Agate', 'ember', [.46, .81, .78, .64], 481)] },
  { id: 'bulb-relic', name: 'Bulb Relic', family: 'Fractal', description: 'A slowly orbiting Mandelbulb sculpture',
    parameters: [n('Power', 6, 10), n('Tilt', -.8, .8), n('Zoom', .65, 1.6), n('Roughness')],
    presets: [preset('Amethyst Relic', 'orchid', [8, .11, 1, .52], 452),
      preset('Fossil Alloy', 'gold', [6.8, -.23, 1.15, .78], 35),
      preset('Glacial Core', 'ice', [9.4, .39, .87, .24], 525)] },
  { id: 'star-swarm', name: 'Star Swarm', family: 'Particles', description: 'Drifting constellations with eight particle forms',
    parameters: [e('Form', ['Sphere', 'Torus', 'Cube frame', 'Helix', 'Knot', 'Grid', 'Spiral', 'Octahedron']),
      n('Density', .1, 1), n('Point size', .35, 2), n('Inertia')],
    presets: [preset('Golden Orbit', 'gold', [1, .76, .9, .7], 142),
      preset('Soft Geometry', 'spectral', [7, .61, .65, .25], 608),
      preset('Strange Attractor', 'plasma', [4, .93, 1.04, .5], 79)] },
  { id: 'mirror-mandala', name: 'Mirror Mandala', family: 'Geometric', description: 'Polar folds and luminous geometric tracery',
    parameters: [n('Folds', 3, 12, 1), n('Recursion', 1, 5, 1), n('Rotation', -1, 1), n('Line width', .3, 2)],
    presets: [preset('Prismatic Organ', 'plasma', [7, 4, .35, .9], 197),
      preset('Compass Rose', 'gold', [5, 3, -.24, .73], 619),
      preset('Frozen Lotus', 'ice', [11, 5, .15, .66], 903)] },
  { id: 'light-tunnel', name: 'Light Tunnel', family: 'Geometric', description: 'An endless passage of luminous gates',
    parameters: [n('Travel speed', -2, 2), n('Density', .5, 3), n('Gate width', .6, 1.65), n('Direction', -1, 1)],
    presets: [preset('Event Horizon', 'ice', [1.06, 1.4, 1, .24], 740),
      preset('Tangerine Transit', 'ember', [.62, 2.3, 1.3, -.31], 235),
      preset('Terminal Green', 'lagoon', [-.65, .92, .8, .7], 873)] },
  { id: 'reaction-bloom', name: 'Reaction Bloom', family: 'Organic', description: 'Living patterns grown by reaction–diffusion',
    parameters: [n('Feed', .029, .061, .001), n('Kill', .052, .069, .001), n('Diffusion', .65, 1.25), n('Scale', .75, 2.5)],
    presets: [preset('Bioluminescence', 'lagoon', [.037, .059, 1, 1.06], 127),
      preset('Alveoli', 'orchid', [.048, .064, .91, 1.45], 626),
      preset('Dendrite', 'silver', [.031, .057, 1.02, .86], 418)] },
  { id: 'image-trip', name: 'Image Trip', family: 'Media', description: 'Spatial remapping of your image or video',
    parameters: [e('Mode', ['Clean', 'Smear', 'Mirror tunnel', 'Corridor', 'Melt', 'Prism']),
      n('Depth', .2, 2), n('Warp'), n('Speed', 0, 2)],
    presets: [preset('Chromatic Echo', 'orchid', [5, 1.12, .72, .57], 117),
      preset('Glass Corridor', 'spectral', [3, 1.5, .46, .72], 493),
      preset('Soft Focus', 'ember', [1, .82, .58, .36], 299)] },
  { id: 'wave-lab', name: 'Wave Lab', family: 'Signal', description: 'Spectrum, scope, spectrogram and stereo XY',
    parameters: [e('Display', ['Spectrum', 'Oscilloscope', 'Spectrogram', 'Stereo XY']),
      n('Amplitude', .5, 2.5), n('History', .25, 2), n('Persistence')],
    presets: [preset('Frequency Atlas', 'spectral', [0, 1, 1, .7], 212),
      preset('Phase Portrait', 'orchid', [3, 1.28, 1.2, .84], 359),
      preset('Waterfall', 'ember', [2, .92, .9, .5], 301)] },
];

export const sceneById = Object.fromEntries(scenes.map(scene => [scene.id, scene])) as Record<SceneId, Scene>;
export const paletteById = (id: string) => palettes.find(palette => palette.id === id) ?? palettes[0];
