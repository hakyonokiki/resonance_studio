import { describe, expect, it } from 'vitest';
import { palettes, scenes } from '../src/engine/catalog';
import { applyPreset, initialProject, randomScene, readProject, shuffle } from '../src/state';

describe('projects and presets', () => {
  it('round-trips every bundled preset', () => {
    for (const scene of scenes) {
      expect(scene.presets).toHaveLength(3);
      for (let index = 0; index < scene.presets.length; index++) {
        const project = applyPreset(initialProject, scene.id, index);
        expect(readProject(JSON.parse(JSON.stringify(project)))).toEqual(project);
        expect(palettes.some(palette => palette.id === project.palette.id)).toBe(true);
      }
    }
  });

  it('validates input without evaluating imported properties', () => {
    expect(() => readProject({ schemaVersion: 3, scene: 'silk-ink' })).toThrow();
    expect(() => readProject({ schemaVersion: 1, scene: '__proto__' })).toThrow();
    const validated = readProject({ ...initialProject, aspect: 'toString', values: [Infinity, 90, -5],
      look: { heat: 60, tiles: 2.4 }, palette: { colors: Array(5).fill('url(https://example.com/)') } });
    expect(validated.aspect).toBe('16:9');
    expect(validated.values).toEqual([.6, 1, .5, .55]);
    expect(validated.look.heat).toBe(1);
    expect(validated.look.tiles).toBe(2);
    expect(validated.palette).toEqual(initialProject.palette);
  });

  it('preserves independent composition settings during randomization', () => {
    const project = { ...initialProject, aspect: '9:16' as const, overlay: { ...initialProject.overlay, text: 'Live' } };
    expect(randomScene(project)).toMatchObject({ scene: project.scene, overlay: project.overlay, aspect: '9:16' });
    const next = shuffle(project);
    expect(next.scene).not.toBe(project.scene);
    expect(next).toMatchObject({ look: project.look, overlay: project.overlay, aspect: '9:16' });
  });
});
