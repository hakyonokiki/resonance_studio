import { AudioLines, ChevronDown, ImagePlus, Layers2, Palette as PaletteIcon, Plus, RotateCcw, SlidersHorizontal, Trash2, WandSparkles } from 'lucide-react';
import { palettes, sceneById, scenes, type Palette, type SceneId } from '../engine/catalog';
import type { Asset } from '../media';
import { blendModes, defaultLook, lookControls, type Layer, type LookKey, type Modulation, type Overlay, type Project } from '../state';
import { IconButton, Slider, Swatches, type T } from './controls';

export type InspectorTab = 'Scene' | 'Look' | 'FX' | 'Media';
const tabs: InspectorTab[] = ['Scene', 'Look', 'FX', 'Media'];

type Change = (project: Project | ((current: Project) => Project), group?: string) => void;

export function Inspector({ project, tab, setTab, change, t, pickPalette, pickMedia, pickLogo, media, logo,
  removeMedia, removeLogo, extract, reset, choosePreset }: {
  project: Project; tab: InspectorTab; setTab: (tab: InspectorTab) => void; change: Change; t: T; pickPalette: () => void;
  pickMedia: () => void; pickLogo: () => void; media: Asset | null; logo: Asset | null; removeMedia: () => void;
  removeLogo: () => void; extract: () => void; reset: () => void; choosePreset: () => void;
}) {
  const scene = sceneById[project.scene];
  const setLook = (key: LookKey, value: number) => change(current => ({ ...current, look: { ...current.look, [key]: value } }), key);
  const control = (key: LookKey, suffix = '', accent = false) => <Slider key={key} t={t} parameter={lookControls[key]}
    value={project.look[key]} suffix={suffix} accent={accent} onChange={value => setLook(key, value)}
    onReset={() => setLook(key, lookControls[key].default)} />;
  const setOverlay = <K extends keyof Overlay>(key: K, value: Overlay[K]) =>
    change(current => ({ ...current, overlay: { ...current.overlay, [key]: value } }), 'overlay-' + key);
  function setLayer<K extends keyof Layer>(key: K, value: Layer[K]) {
    change(current => current.layer ? ({ ...current, layer: { ...current.layer, [key]: value } }) : current,
      key === 'mix' ? 'layer-mix' : undefined);
  }
  function setMod<K extends keyof Modulation>(key: K, value: Modulation[K]) {
    change(current => current.modulation
      ? ({ ...current, modulation: { ...current.modulation, [key]: value } }) : current, key === 'amount' ? 'mod-amount' : undefined);
  }
  function colorAt(index: number, color: string) {
    const colors = [...project.palette.colors] as Palette['colors'];
    colors[index] = color;
    change(current => ({ ...current, palette: { id: 'custom', name: 'Custom', colors } }), 'color-' + index);
  }
  return <aside className="inspector" aria-label={t('Inspector')}>
    <header className="pane-heading"><span><SlidersHorizontal size={16}/>{t('Inspector')}</span>
      <IconButton label={t(tab === 'Look' || tab === 'FX' ? 'Reset look' : 'Reset scene')}
        onClick={() => tab === 'Look' || tab === 'FX' ? change(current => ({ ...current, look: { ...defaultLook } })) : reset()}>
        <RotateCcw size={14}/></IconButton>
    </header>
    <div className="inspector-tabs" aria-label={t('Inspector')}>
      {tabs.map(item => <button key={item} type="button" className={item === tab ? 'tab-active' : ''}
        aria-pressed={item === tab} onClick={() => setTab(item)}>{t(item)}</button>)}
    </div>
    <div className="inspector-scroll">
      {tab === 'Scene' && <>
        <section className="inspector-section scene-summary">
          <div className="scene-family"><i />{t(scene.family)}</div>
          <h2>{scene.name}</h2>
          <p>{scene.description}</p>
          <button className="field-button" onClick={choosePreset} aria-label={t('Current preset')}>
            <span><WandSparkles size={14}/>{t(project.preset)}</span><ChevronDown size={14}/>
          </button>
        </section>
        <section className="inspector-section">
          <h3>{t('Scene settings')}</h3>
          {scene.parameters.map((parameter, index) => <Slider key={parameter.label} parameter={parameter} t={t}
            value={project.values[index]} onChange={value => change(current => {
              const values = [...current.values] as Project['values'];
              values[index] = value;
              return { ...current, values, preset: 'Custom' };
            }, 'scene-' + index)} onReset={() => change(current => {
              const values = [...current.values] as Project['values'];
              values[index] = scene.presets.find(preset => preset.name === current.preset)?.values[index] ?? scene.presets[0].values[index];
              return { ...current, values };
            })}/>)}
        </section>
        <section className="inspector-section reactivity">
          <h3><AudioLines size={14}/>{t('Audio reactivity')}</h3>
          {control('react', '×', true)}{control('decay', 's')}{control('heat')}
        </section>
      </>}
      {tab === 'Look' && <>
        <section className="inspector-section">
          <h3><PaletteIcon size={14}/>{t('Palette')}</h3>
          <button className="field-button" onClick={pickPalette}><span><Swatches palette={project.palette}/>{t(project.palette.name)}</span><ChevronDown size={14}/></button>
          <div className="custom-swatches">{project.palette.colors.map((color, index) => <input key={index} aria-label={'Color ' + (index + 1)}
            type="color" value={color} onChange={event => colorAt(index, event.currentTarget.value)}/>)}</div>
        </section>
        <section className="inspector-section">
          <h3><AudioLines size={14}/>{t('Audio reactivity')}</h3>
          {control('react', '×', true)}{control('decay', 's')}{control('chaos')}{control('heat')}{control('exposure', 'EV')}
          {control('hue')}{control('vignette')}{control('fade')}
        </section>
        <section className="inspector-section">
          <h3>{t('Audio modulation')}</h3>
          <label className="select-field"><span>{t('Modulation target')}</span><span className="select-wrap">
            <select value={project.modulation?.target ?? ''} onChange={event => {
              const target = event.currentTarget.value as LookKey;
              change(current => ({ ...current, modulation: target ? { target, source: current.modulation?.source ?? 'bass',
                amount: current.modulation?.amount ?? .45 } : null }));
            }}><option value="">{t('Off')}</option>
              {(['react', 'chaos', 'trails', 'heat', 'exposure', 'twist', 'lens', 'hue', 'vignette', 'fade'] as LookKey[])
                .map(key => <option key={key} value={key}>{t(lookControls[key].label)}</option>)}
            </select><ChevronDown size={13}/>
          </span></label>
          {project.modulation && <>
            <label className="select-field"><span>{t('Audio source')}</span><span className="select-wrap"><select
              value={project.modulation.source} onChange={event => setMod('source', event.currentTarget.value as Modulation['source'])}>
              <option value="bass">Bass</option><option value="mids">Mids</option><option value="highs">Highs</option>
              <option value="energy">Energy</option><option value="kick">Kick</option>
            </select><ChevronDown size={13}/></span></label>
            <Slider parameter={{ label: 'Amount', min: -1, max: 1, step: .01 }} value={project.modulation.amount}
              onChange={value => setMod('amount', value)} t={t}/>
          </>}
        </section>
      </>}
      {tab === 'FX' && <>
        <section className="inspector-section">
          <h3>{t('Frame processing')}</h3>
          {(project.scene === 'wave-lab' || project.scene === 'image-trip' && project.values[0] === 0) && !project.layer
            ? <p className="section-note">This scene uses clean output. Add a layer to enable frame effects.</p> : null}
          {control('trails')}{control('symmetry')}{control('tiles')}{control('twist')}{control('slice')}{control('spin')}
          <Slider parameter={{ ...lookControls.lensMode, options: ['Barrel', 'Chromatic split', 'Glass', 'Glitch', 'Anamorphic', 'Melt', 'Fly-eye'] }}
            value={project.look.lensMode} t={t} onChange={value => setLook('lensMode', value)}/>
          {control('lens')}
        </section>
        <section className="inspector-section">
          <h3><Layers2 size={14}/>{t('Second scene')}</h3>
          <label className="select-field"><span>{t('Scene')}</span><span className="select-wrap">
            <select value={project.layer?.scene ?? ''} onChange={event => {
              const value = event.currentTarget.value as SceneId;
              change(current => ({ ...current, layer: value ? { scene: value, mix: .35, mode: 'Screen' } : null }));
            }}><option value="">{t('Off')}</option>
              {scenes.filter(item => item.id !== project.scene).map(item => <option key={item.id} value={item.id}>{item.name}</option>)}
            </select><ChevronDown size={13}/>
          </span></label>
          {project.layer && <>
            <label className="select-field"><span>{t('Blend mode')}</span><span className="select-wrap">
              <select value={project.layer.mode} onChange={event => setLayer('mode', event.currentTarget.value as Layer['mode'])}>
                {blendModes.map(mode => <option key={mode}>{mode}</option>)}
              </select><ChevronDown size={13}/>
            </span></label>
            <Slider t={t} parameter={{ label: 'Layer mix', min: 0, max: 1, step: .01 }} value={project.layer.mix}
              onChange={value => setLayer('mix', value)}/>
          </>}
        </section>
      </>}
      {tab === 'Media' && <>
        <section className="inspector-section">
          <h3><ImagePlus size={14}/>{t('Photo or video')}</h3>
          <button className="field-button" onClick={pickMedia}><span><Plus size={14}/>{t('Load media')}</span></button>
          {media && <><div className="file-row"><span>{media.name}</span>
            <IconButton label={t('Remove media')} onClick={removeMedia}><Trash2 size={14}/></IconButton></div>
          <button className="field-button" onClick={extract}><span><PaletteIcon size={14}/>{t('Extract palette')}</span></button></>}
        </section>
        <section className="inspector-section">
          <h3>{t('Logo overlay')}</h3>
          <button className="field-button" onClick={pickLogo}><span><Plus size={14}/>{t('Load logo')}</span></button>
          {logo && <div className="file-row"><span>{logo.name}</span>
            <IconButton label={t('Remove logo')} onClick={removeLogo}><Trash2 size={14}/></IconButton></div>}
          <label className="select-field"><span>{t('Overlay text')}</span><textarea rows={2} maxLength={160} value={project.overlay.text}
            onChange={event => setOverlay('text', event.currentTarget.value)} /></label>
          {([
            ['x', 'Horizontal position', 0, 1], ['y', 'Vertical position', 0, 1], ['scale', 'Scale', .04, .7],
            ['opacity', 'Opacity', 0, 1], ['rotation', 'Rotation', -180, 180], ['pulse', 'Audio pulse', 0, 1],
          ] as const).map(([key, label, min, max]) => <Slider key={key} t={t} parameter={{ label, min, max, step: key === 'rotation' ? 1 : .01 }}
            value={project.overlay[key]} onChange={value => setOverlay(key, value)}/>)}
        </section>
      </>}
      {tab === 'Look' && project.palette.id === 'custom' && <section className="inspector-section">
        <button className="field-button" onClick={() => change(current => ({ ...current, palette: palettes[0] }))}>{t('Palette')} · Spectral Tide</button>
      </section>}
    </div>
  </aside>;
}
