import { useEffect, useRef, useState, useSyncExternalStore, type ChangeEvent, type CSSProperties, type DragEvent } from 'react';
import { Activity, AudioLines, Camera, Check, ChevronDown, ChevronLeft, ChevronRight, Circle, CircleHelp, Contrast, Download,
  Eye, EyeOff, FolderOpen, Grid2X2, Heart, Keyboard, LayoutGrid, Maximize, Monitor, PanelRight, Redo2, Search,
  Settings2, ShieldCheck, Shuffle, Square, Undo2, Upload, X } from 'lucide-react';
import { AudioController } from '../audio/controller';
import { palettes, sceneById, scenes, type Palette, type Scene, type SceneId } from '../engine/catalog';
import { Renderer } from '../engine/renderer';
import { Capture, download, extractPalette, loadAsset, openOutput, still, type Asset } from '../media';
import { applyPreset, aspects, loadLocalPresets, loadLocalProject, loadPreferences, qualities, randomScene,
  readLocal, readProject, shuffle, writeLocal, type Aspect, type Preferences, type Project, type SavedPreset } from '../state';
import { AudioDeck, clock } from './AudioDeck';
import { IconButton, Modal, SceneImage, Slider, Swatches, Switch, translator } from './controls';
import { Inspector, type InspectorTab } from './Inspector';

type Dialog = 'scenes' | 'presets' | 'palette' | 'settings' | 'record' | 'shortcuts' | 'output' | null;
const FORMAT_ORDER: Aspect[] = ['16:9', '9:16', '1:1'];
const offlineAvailable = () => typeof VideoEncoder !== 'undefined' && typeof AudioEncoder !== 'undefined';
const toolsHelp = [
  ['Space', 'Play / pause'], ['← / →', 'Previous / next scene'], ['G', 'Hide / show panels'],
  ['P', 'Palette'], ['Q', 'Presets'], ['X', 'Shuffle scene and palette'], ['N', 'Randomize scene settings'],
  ['A', 'Cycle aspect ratio'], ['F', 'Fullscreen'], ['R', 'Record / stop'], ['S', 'Save still'],
  ['D', 'Diagnostics'], ['O', 'Clean output'], ['B', 'Panic blackout'], ['Ctrl / ⌘ + Z', 'Undo'],
  ['Ctrl / ⌘ + Shift + Z', 'Redo'],
];

export function App() {
  const [audio] = useState(() => new AudioController());
  const session = useSyncExternalStore(audio.subscribe, audio.snapshot);
  const [project, setProject] = useState(loadLocalProject);
  const [prefs, setPrefs] = useState(loadPreferences);
  const [saved, setSaved] = useState(loadLocalPresets);
  const [favorites, setFavorites] = useState<SceneId[]>(() => {
    const value = readLocal<unknown>('favorites', []);
    return Array.isArray(value) ? value.filter(id => typeof id === 'string' && Object.hasOwn(sceneById, id)) : [];
  });
  const [tab, setTab] = useState<InspectorTab>('Scene');
  const [dialog, setDialog] = useState<Dialog>(null);
  const [hidden, setHidden] = useState(false);
  const [blackout, setBlackout] = useState(false);
  const [notice, setNotice] = useState('');
  const [error, setError] = useState('');
  const [dragging, setDragging] = useState(false);
  const [media, setMedia] = useState<Asset | null>(null);
  const [logo, setLogo] = useState<Asset<HTMLImageElement> | null>(null);
  const [recording, setRecording] = useState(false);
  const [busy, setBusy] = useState(false);
  const [elapsed, setElapsed] = useState(0);
  const [exportProgress, setExportProgress] = useState<number | null>(null);
  const [stats, setStats] = useState({ fps: 0, time: 0, p95: 0, width: 0, height: 0, hdr: false });
  const [query, setQuery] = useState('');
  const [family, setFamily] = useState('All');
  const [presetName, setPresetName] = useState('');
  const canvas = useRef<HTMLCanvasElement>(null);
  const stage = useRef<HTMLDivElement>(null);
  const audioFile = useRef<HTMLInputElement>(null);
  const mediaFile = useRef<HTMLInputElement>(null);
  const logoFile = useRef<HTMLInputElement>(null);
  const projectFile = useRef<HTMLInputElement>(null);
  const engine = useRef<Renderer | null>(null);
  const capture = useRef<Capture | null>(null);
  const popout = useRef<Window | null>(null);
  const live = useRef({ project, prefs });
  const recordRequest = useRef(false);
  const exportRequest = useRef<AbortController | null>(null);
  const mediaRequest = useRef(0);
  const logoRequest = useRef(0);
  const history = useRef({ undo: [] as Project[], redo: [] as Project[], group: '', last: 0 });
  const [, refreshHistory] = useState(0);
  const t = translator(prefs.language);
  const current = sceneById[project.scene];

  function change(update: Project | ((current: Project) => Project), group?: string) {
    const previous = live.current.project;
    const next = typeof update === 'function' ? update(previous) : update;
    if (previous === next) return;
    const past = history.current;
    const now = performance.now();
    if (!group || past.group !== group || now - past.last > 420) {
      past.undo.push(previous);
      if (past.undo.length > 50) past.undo.shift();
    }
    past.redo.length = 0;
    past.group = group ?? '';
    past.last = now;
    live.current.project = next;
    setProject(next);
    refreshHistory(index => index + 1);
  }

  function travelHistory(key: 'undo' | 'redo') {
    if (busy || recording) return;
    const stack = history.current;
    const previous = stack[key].pop();
    if (!previous) return;
    stack[key === 'undo' ? 'redo' : 'undo'].push(live.current.project);
    stack.group = '';
    live.current.project = previous;
    setProject(previous);
    refreshHistory(index => index + 1);
  }

  function preference<K extends keyof Preferences>(key: K, value: Preferences[K]) {
    const next = { ...live.current.prefs, [key]: value };
    live.current.prefs = next;
    setPrefs(next);
  }

  function selectScene(id: SceneId, preset = 0) {
    change(previous => applyPreset(previous, id, preset));
  }

  function stepScene(step: number) {
    const index = scenes.findIndex(scene => scene.id === live.current.project.scene);
    selectScene(scenes[(index + step + scenes.length) % scenes.length].id);
  }

  function openDialog(next: Dialog) {
    setQuery('');
    if (next === 'scenes') setFamily('All');
    if (next === 'presets') setPresetName('');
    setDialog(next);
  }

  function toggleFavorite(id: SceneId) {
    setFavorites(previous => previous.includes(id) ? previous.filter(item => item !== id) : [...previous, id]);
  }

  function setPalette(palette: Palette) {
    change(previous => ({ ...previous, palette }));
  }

  function showError(reason: unknown) {
    setNotice(reason instanceof Error ? reason.message : String(reason));
  }

  function toggleBlackout() { setBlackout(value => !value); }
  function toggleFullscreen() {
    if (document.fullscreenElement) void document.exitFullscreen().catch(showError);
    else if (stage.current?.requestFullscreen) void stage.current.requestFullscreen().catch(showError);
    else setNotice('Fullscreen is unavailable in this browser.');
  }

  useEffect(() => {
    if (!canvas.current) return;
    let renderer: Renderer;
    try {
      renderer = new Renderer(canvas.current, setError);
      engine.current = renderer;
    } catch (reason) {
      setError(reason instanceof Error ? reason.message : String(reason));
      return;
    }
    let handle = 0;
    let previous = 0;
    const loop = (now: number) => {
      const { project, prefs } = live.current;
      const interval = capture.current ? 1000 / prefs.fps : 1000 / 60;
      if (!exportRequest.current && now - previous >= interval - 1.2) {
        renderer.render(now, project, prefs, audio.frame, audio.sampleRate, audio.epoch);
        capture.current?.update(renderer.canvas);
        previous = now;
      }
      handle = requestAnimationFrame(loop);
    };
    handle = requestAnimationFrame(loop);
    return () => {
      cancelAnimationFrame(handle);
      capture.current?.cancel();
      exportRequest.current?.abort();
      popout.current?.close();
      renderer.dispose();
      engine.current = null;
    };
  }, [audio]);

  useEffect(() => {
    const timeout = setTimeout(() => writeLocal('project', project), 220);
    return () => clearTimeout(timeout);
  }, [project]);
  useEffect(() => {
    const flush = () => writeLocal('project', live.current.project);
    window.addEventListener('pagehide', flush);
    return () => window.removeEventListener('pagehide', flush);
  }, []);
  useEffect(() => writeLocal('presets', saved), [saved]);
  useEffect(() => writeLocal('favorites', favorites), [favorites]);
  useEffect(() => {
    writeLocal('preferences', prefs);
    document.documentElement.lang = prefs.language;
  }, [prefs]);
  useEffect(() => {
    audio.setAnalysis({ gain: prefs.analysisGain, decay: project.look.decay, low: prefs.low, high: prefs.high,
      manualBpm: prefs.manualBpm });
  }, [audio, prefs.analysisGain, prefs.low, prefs.high, prefs.manualBpm, project.look.decay]);
  useEffect(() => {
    if (!engine.current) return;
    const { project, prefs } = live.current;
    engine.current.setBlackout(blackout);
    engine.current.render(performance.now(), project, prefs, audio.frame, audio.sampleRate, audio.epoch);
    capture.current?.update(engine.current.canvas);
  }, [audio, blackout]);
  useEffect(() => {
    engine.current?.setMedia(media?.element ?? null);
    return () => media?.release();
  }, [media]);
  useEffect(() => {
    engine.current?.setLogo(logo?.element ?? null);
    return () => logo?.release();
  }, [logo]);
  useEffect(() => {
    if (!notice) return;
    const timeout = setTimeout(() => setNotice(''), 5200);
    return () => clearTimeout(timeout);
  }, [notice]);
  useEffect(() => {
    const interval = setInterval(() => {
      if (engine.current) setStats(engine.current.stats);
      if (capture.current) setElapsed((performance.now() - capture.current.startTime) / 1000);
    }, 350);
    return () => clearInterval(interval);
  }, []);

  async function saveStill() {
    const renderer = engine.current;
    if (!renderer || busy) return;
    renderer.lockResolution(true, true);
    try {
      const { project, prefs } = live.current;
      renderer.render(performance.now(), project, prefs, audio.frame, audio.sampleRate, audio.epoch);
      const blob = await still(renderer.canvas);
      download(blob, 'resonance-' + project.scene + '.png');
      setNotice('PNG saved · ' + aspects[project.aspect].join(' × '));
    } catch (reason) { showError(reason); }
    finally { renderer.lockResolution(false); }
  }

  function finishCapture() {
    capture.current = null;
    setRecording(false);
    setBusy(false);
    recordRequest.current = false;
  }

  function cancelCapture() {
    capture.current?.cancel();
    finishCapture();
    setNotice('Recording discarded.');
  }

  async function startCapture() {
    const renderer = engine.current;
    if (!renderer || recordRequest.current) return;
    recordRequest.current = true;
    setBusy(true);
    setDialog(null);
    try {
      const stream = await audio.prepareRecording();
      const { project, prefs } = live.current;
      capture.current = new Capture(renderer.canvas, stream, prefs.fps, aspects[project.aspect], (blob, capped) => {
        download(blob, 'resonance-' + project.scene + '.webm');
        setNotice(capped ? 'Recording reached the browser buffer limit and was saved.' : 'WebM recording saved.');
        finishCapture();
      }, message => {
        setNotice(message);
        finishCapture();
      });
      setElapsed(0);
      setRecording(true);
      setBusy(false);
      if (session.duration && !session.playing) void audio.play();
    } catch (reason) {
      showError(reason);
      finishCapture();
    }
  }

  function toggleCapture() {
    if (capture.current) {
      if (busy) return;
      setBusy(true);
      setRecording(false);
      capture.current.stop();
    } else openDialog('record');
  }

  async function exportTrack() {
    if (recordRequest.current || capture.current || exportRequest.current) return;
    if (media?.element instanceof HTMLVideoElement) {
      setNotice(t('Remove the video layer for offline export.'));
      return;
    }
    const controller = new AbortController();
    exportRequest.current = controller;
    setExportProgress(0);
    setBusy(true);
    setDialog(null);
    try {
      const { project, prefs } = live.current;
      const { renderWebm } = await import('../offline');
      const blob = await renderWebm({
        project, preferences: prefs, analysis: audio.settings, audio: audio.getBufferedSource(),
        image: media?.element instanceof HTMLImageElement ? media.element : undefined,
        logo: logo?.element, blackout, signal: controller.signal, progress: setExportProgress,
      });
      download(blob, 'resonance-' + project.scene + '-track.webm');
      setNotice(t('Offline WebM saved.'));
    } catch (reason) {
      if (controller.signal.aborted) setNotice(t('Export cancelled.'));
      else showError(reason);
    } finally {
      exportRequest.current = null;
      setExportProgress(null);
      setBusy(false);
    }
  }

  function projectOutput() {
    const renderer = engine.current;
    if (!renderer) return;
    if (popout.current && !popout.current.closed) {
      popout.current.focus();
      setDialog(null);
      return;
    }
    try {
      popout.current = openOutput(renderer.canvas, toggleBlackout);
      setDialog(null);
    } catch (reason) { showError(reason); }
  }

  function selectAspect(aspect: Aspect) {
    if (!recording && !busy) change(previous => ({ ...previous, aspect }));
  }

  async function importAsset(file: File, type: 'scene' | 'logo') {
    const counter = type === 'scene' ? mediaRequest : logoRequest;
    const request = ++counter.current;
    try {
      if (type === 'scene') {
        const asset = await loadAsset(file, 'scene');
        if (request !== counter.current) { asset.release(); return; }
        setMedia(asset);
        if (live.current.project.scene !== 'image-trip') selectScene('image-trip');
      } else {
        const asset = await loadAsset(file, 'logo');
        if (request !== counter.current) { asset.release(); return; }
        setLogo(asset);
      }
      setTab('Media');
      setNotice(file.name);
    } catch (reason) {
      if (request === counter.current) showError(reason);
    }
  }

  const withFile = (event: ChangeEvent<HTMLInputElement>, callback: (file: File) => void) => {
    const file = event.currentTarget.files?.[0];
    event.currentTarget.value = '';
    if (file) callback(file);
  };

  async function importProject(file: File) {
    if (busy || recording) return;
    try {
      if (file.size > 200_000) throw new Error('Choose a Resonance project JSON smaller than 200 KB.');
      change(readProject(JSON.parse(await file.text())));
      mediaRequest.current++;
      logoRequest.current++;
      setMedia(null);
      setLogo(null);
      setDialog(null);
      setNotice('Project loaded · ' + file.name);
    } catch (reason) { showError(reason); }
  }

  function drop(event: DragEvent) {
    event.preventDefault();
    setDragging(false);
    const file = event.dataTransfer.files[0];
    if (!file) return;
    if (/\.json$/i.test(file.name)) void importProject(file);
    else if (file.type.startsWith('audio/') || /\.(wav|mp3|flac|ogg|m4a|aac|aiff|opus)$/i.test(file.name)) {
      if (recording || busy) setNotice('Stop recording before changing the audio source.');
      else void audio.pickFile(file);
    } else void importAsset(file, 'scene');
  }

  function saveProject() {
    download(new Blob([JSON.stringify(live.current.project, null, 2)], { type: 'application/json' }), 'resonance-project.json');
    setNotice('Project JSON saved. Reattach local audio and media after importing.');
  }

  function savePreset() {
    const name = presetName.trim();
    if (!name) return;
    const currentProject = { ...live.current.project, preset: name };
    setSaved(previous => [...previous.slice(-99), { name, id: crypto.randomUUID(), project: currentProject }]);
    change(currentProject);
    setPresetName('');
    setNotice('Preset saved · ' + name);
  }

  function restorePreset(item: SavedPreset) {
    change(previous => ({ ...item.project, aspect: previous.aspect, overlay: previous.overlay }));
    setDialog(null);
  }

  useEffect(() => {
    const handle = (event: KeyboardEvent) => {
      const target = event.target as HTMLElement | null;
      if (target?.matches('input, textarea, select, [contenteditable=true]') || event.altKey || event.repeat) return;
      const key = event.key.toLowerCase();
      if (key === 'b' && !event.ctrlKey && !event.metaKey) {
        toggleBlackout();
        return;
      }
      if (dialog) return;
      if (event.ctrlKey || event.metaKey) {
        if (key === 'z') {
          event.preventDefault();
          travelHistory(event.shiftKey ? 'redo' : 'undo');
        }
        return;
      }
      if (key === ' ' && !target?.closest('button')) { event.preventDefault(); audio.toggle(); }
      else if (key === 'arrowleft' || key === 'arrowright') { event.preventDefault(); stepScene(key === 'arrowleft' ? -1 : 1); }
      else if (key === 'g') setHidden(value => !value);
      else if (key === 'p') openDialog('palette');
      else if (key === 'q') openDialog('presets');
      else if (key === 'x') change(shuffle);
      else if (key === 'n') change(randomScene);
      else if (key === 'a') selectAspect(FORMAT_ORDER[(FORMAT_ORDER.indexOf(project.aspect) + 1) % FORMAT_ORDER.length]);
      else if (key === 'f') toggleFullscreen();
      else if (key === 'r') toggleCapture();
      else if (key === 's') void saveStill();
      else if (key === 'd') preference('diagnostics', !prefs.diagnostics);
      else if (key === 'o') openDialog('output');
    };
    window.addEventListener('keydown', handle);
    return () => window.removeEventListener('keydown', handle);
  });

  function sceneButton(scene: Scene) {
    const active = scene.id === project.scene;
    const favorite = favorites.includes(scene.id);
    return <li key={scene.id} className={'scene-row' + (active ? ' scene-selected' : '')}>
      <button className="scene-action" type="button" aria-pressed={active} onClick={() => selectScene(scene.id)}>
        <SceneImage scene={scene}/><span><strong>{scene.name}</strong><small>{t(scene.family)}</small></span>
      </button>
      <button className={'favorite-button' + (favorite ? ' favorite-on' : '')} type="button"
        aria-label={t(favorite ? 'Remove from favorites' : 'Add to favorites') + ' · ' + scene.name}
        title={t(favorite ? 'Remove from favorites' : 'Add to favorites')} onClick={() => toggleFavorite(scene.id)}>
        {active && !favorite ? <i/> : <Heart size={13} fill={favorite ? 'currentColor' : 'none'}/>}
      </button>
    </li>;
  }

  const sceneMatches = scenes.filter(scene => {
    const matchesText = (scene.name + ' ' + scene.family + ' ' + scene.description).toLowerCase().includes(query.trim().toLowerCase());
    return matchesText && (family === 'All' || (family === 'Favorites' ? favorites.includes(scene.id) : scene.family === family));
  });
  const back = () => setDialog(null);
  const durationText = clock(elapsed);
  const dims = aspects[project.aspect];
  const aspectNumber = dims[0] / dims[1];

  return <div className={'studio-app' + (hidden ? ' panels-hidden' : '')} onDragOver={event => {
    if (!event.dataTransfer.types.includes('Files')) return;
    event.preventDefault();
    setDragging(true);
  }} onDragLeave={event => { if (!event.currentTarget.contains(event.relatedTarget as Node | null)) setDragging(false); }} onDrop={drop}>
    <input hidden ref={audioFile} type="file" accept="audio/*,.wav,.mp3,.flac,.ogg,.m4a,.aiff" onChange={event => withFile(event, file => void audio.pickFile(file))}/>
    <input hidden ref={mediaFile} type="file" accept="image/*,video/*,.svg" onChange={event => withFile(event, file => void importAsset(file, 'scene'))}/>
    <input hidden ref={logoFile} type="file" accept="image/*,.svg" onChange={event => withFile(event, file => void importAsset(file, 'logo'))}/>
    <input hidden ref={projectFile} type="file" accept=".json,application/json" onChange={event => withFile(event, file => void importProject(file))}/>

    <header className="app-header">
      <div className="brand"><div className="brand-icon"><AudioLines size={23} strokeWidth={2}/></div>
        <span className="brand-name">Resonance<span> Studio</span></span></div>
      <nav className="main-nav" aria-label="Workspace">
        <button className="nav-active" onClick={() => { setHidden(false); back(); }}><Activity size={15}/>{t('Studio')}</button>
        <button onClick={() => openDialog('scenes')}><LayoutGrid size={15}/>{t('Scenes')}</button>
        <button onClick={() => openDialog('presets')}><Square size={14}/>{t('Presets')}</button>
      </nav>
      <div className="header-actions">
        <span className="engine-pill"><i/>{t(recording ? 'Recording…' : 'Local session')}</span>
        <IconButton label={t('Settings')} onClick={() => openDialog('settings')}><Settings2 size={17}/></IconButton>
        <button className="output-button" onClick={() => openDialog('output')}><Monitor size={16}/>{t('Output')}<ChevronDown size={13}/></button>
      </div>
    </header>

    <main className="workspace">
      <aside className="scene-library" aria-label={t('Scene library')}>
        <header className="pane-heading"><span><LayoutGrid size={16}/>{t('Scene library')}</span>
          <IconButton label={t('Browse scenes')} onClick={() => openDialog('scenes')}><Search size={16}/></IconButton></header>
        <ul className="scene-list">{scenes.map(sceneButton)}</ul>
        <button className="browse-button" onClick={() => openDialog('scenes')}><Grid2X2 size={15}/>{t('Browse scenes')}<ChevronRight size={14}/></button>
        <div className="library-footer"><button onClick={() => openDialog('shortcuts')}><Keyboard size={15}/>{t('Keyboard shortcuts')}</button></div>
      </aside>

      <section className="canvas-workspace" aria-label={t('Live preview')}>
        <header className="canvas-heading">
          <div className="preview-heading"><span className="live-dot"/><h1>{t('Live preview')}</h1></div>
          <div className="canvas-actions">
            <IconButton label={t('Undo')} onClick={() => travelHistory('undo')} disabled={!history.current.undo.length || recording || busy}><Undo2 size={16}/></IconButton>
            <IconButton label={t('Redo')} onClick={() => travelHistory('redo')} disabled={!history.current.redo.length || recording || busy}><Redo2 size={16}/></IconButton>
            <i className="separator"/>
            <IconButton label={t('Show diagnostics')} onClick={() => preference('diagnostics', !prefs.diagnostics)}
              active={prefs.diagnostics}><Activity size={16}/></IconButton>
            <IconButton label={t(hidden ? 'Show panels' : 'Hide panels')} onClick={() => setHidden(!hidden)} active={hidden}><PanelRight size={16}/></IconButton>
          </div>
        </header>
        <div className="canvas-area" ref={stage}>
          <div className="frame-shell" style={{ '--aspect': aspectNumber } as CSSProperties}>
            <canvas className="visual-surface" ref={canvas} aria-label={current.name + ' visual output'}/>
            {blackout && <span className="preview-blackout"><EyeOff size={20}/>{t('Panic blackout')}</span>}
            {error && <div className="graphics-error" role="alert"><Activity size={23}/><p>{error}</p>
              <button onClick={() => window.location.reload()}>Reload studio</button></div>}
            {prefs.diagnostics && <div className="diagnostics">
              <strong>{stats.fps || '–'} FPS</strong><span>{stats.time} ms · p95 {stats.p95} ms · {stats.width}×{stats.height} · {stats.hdr ? 'HDR' : 'SDR'}</span>
              <span>{audio.sampleRate || '–'} Hz · {Math.round(audio.frame.dbfs)} dBFS · {audio.dropped} PCM drops</span>
              <span>{audio.frame.bpm ? audio.frame.bpm + ' BPM' : 'BPM —'} · RMS {audio.frame.rms.toFixed(3)}
                {' · '}{audio.frame.onsetId} onsets</span>
            </div>}
            {recording && <span className="record-badge"><i/>{durationText}</span>}
          </div>
        </div>

        <div className="canvas-caption"><div><strong>{current.name}</strong><span>{t(project.preset)}</span></div>
          <span className="canvas-resolution">{dims.join(' × ')}<i/> {project.aspect}</span></div>
        <div className="canvas-tools">
          <div className="tools-group scene-transport">
            <IconButton label={t('Previous scene')} onClick={() => stepScene(-1)}><ChevronLeft size={17}/></IconButton>
            <IconButton label={t('Browse scenes')} onClick={() => openDialog('scenes')}><Grid2X2 size={16}/></IconButton>
            <IconButton label={t('Next scene')} onClick={() => stepScene(1)}><ChevronRight size={17}/></IconButton>
            <i className="separator"/>
            <IconButton label={t('Shuffle scene and palette')} onClick={() => change(shuffle)}><Shuffle size={17}/></IconButton>
          </div>
          <button className="palette-button" onClick={() => openDialog('palette')} aria-label={t('Open palette browser')}>
            <Swatches palette={project.palette}/><span>{t(project.palette.name)}</span><ChevronDown size={13}/>
          </button>
          <div className="tools-group capture-tools">
            <label className="format-select" aria-label={t('Aspect ratio')} title={t('Aspect ratio')}>
              <select aria-label={t('Aspect ratio')} value={project.aspect} onChange={event => selectAspect(event.currentTarget.value as Aspect)}
                disabled={recording || busy}>{FORMAT_ORDER.map(aspect => <option key={aspect}>{aspect}</option>)}</select><ChevronDown size={12}/></label>
            <IconButton label={t('Fullscreen')} onClick={toggleFullscreen}><Maximize size={16}/></IconButton>
            <i className="separator"/>
            <IconButton label={t('Save still')} disabled={busy || !!error} onClick={() => void saveStill()}><Camera size={17}/></IconButton>
            <button type="button" className={'record-button' + (recording ? ' is-recording' : '')}
              disabled={busy || session.loading || !!error} onClick={toggleCapture} aria-label={t(recording ? 'Stop recording' : 'Record')}>
              {recording ? <Square size={12} fill="currentColor"/> : <Circle size={11} fill="currentColor"/>}
              {t(recording ? 'Stop' : 'Record')}
            </button>
          </div>
        </div>
        <div className="canvas-status"><span><i className="mini-dot"/>{stats.fps ? stats.fps + ' FPS' : t('Graphics ready')}</span>
          <div>{exportProgress !== null && <><progress aria-label={t('Export track')} value={exportProgress} max={1}/>
            <span>{Math.floor(exportProgress * 100)}%</span>
            <button className="link-button" onClick={() => exportRequest.current?.abort()}>{t('Cancel export')}</button></>}
            {recording && <button className="link-button" onClick={cancelCapture}>{t('Cancel recording')}</button>}
            <IconButton label={t('Panic blackout')} onClick={toggleBlackout} active={blackout}><Contrast size={15}/></IconButton></div></div>
      </section>

      <Inspector project={project} tab={tab} setTab={setTab} change={change} t={t} pickPalette={() => openDialog('palette')}
        pickMedia={() => mediaFile.current?.click()} pickLogo={() => logoFile.current?.click()} media={media} logo={logo}
        removeMedia={() => { mediaRequest.current++; setMedia(null); }} removeLogo={() => { logoRequest.current++; setLogo(null); }}
        extract={() => { if (media) { try { setPalette(extractPalette(media.element)); } catch (reason) { showError(reason); } } }}
        reset={() => selectScene(project.scene)} choosePreset={() => openDialog('presets')}/>
    </main>

    <AudioDeck audio={audio} t={t} openFile={() => audioFile.current?.click()} locked={recording || busy}/>
    {!prefs.acknowledged && <div className="safety-strip"><ShieldCheck size={14}/><span>{t('Visuals can contain flashes. Reduced flash is on by default.')}</span>
      <button aria-label={t('Dismiss')} onClick={() => preference('acknowledged', true)}><X size={14}/></button></div>}
    {notice && <div className="toast" role="status"><span>{notice}</span><IconButton label={t('Dismiss')} onClick={() => setNotice('')}><X size={14}/></IconButton></div>}
    {dragging && <div className="drop-layer"><Upload size={27}/><strong>Drop a local audio file, image, video or project</strong></div>}

    {dialog === 'scenes' && <Modal title={t('Scene library')} close={back} t={t} wide>
      <div className="dialog-content">
        <label className="search-field"><Search size={17}/><input autoFocus aria-label={t('Search')} placeholder={t('Search')} value={query} onChange={event => setQuery(event.currentTarget.value)}/></label>
        <div className="filter-row">{['All', 'Favorites', 'Organic', 'Fractal', 'Particles', 'Geometric', 'Media', 'Signal'].map(item =>
          <button type="button" key={item} aria-pressed={family === item} className={family === item ? 'filter-active' : ''} onClick={() => setFamily(item)}>{t(item)}</button>)}</div>
        <div className="scene-grid">{sceneMatches.map(scene => <button key={scene.id} className={scene.id === project.scene ? 'grid-active' : ''}
          onClick={() => { selectScene(scene.id); back(); }}><SceneImage scene={scene}/><strong>{scene.name}</strong><small>{t(scene.family)}</small></button>)}</div>
        {!sceneMatches.length && <p className="empty">{t('No scenes match the filter.')}</p>}
      </div>
    </Modal>}
    {dialog === 'palette' && <Modal title={t('Palette')} close={back} t={t}>
      <div className="dialog-content">
        <label className="search-field"><Search size={17}/><input autoFocus aria-label={t('Search')} placeholder={t('Search')} value={query} onChange={event => setQuery(event.currentTarget.value)}/></label>
        <div className="palette-grid">{palettes.filter(item => item.name.toLowerCase().includes(query.trim().toLowerCase())).map(item =>
          <button key={item.id} className={item.id === project.palette.id ? 'grid-active' : ''} onClick={() => { setPalette(item); back(); }}>
            <Swatches palette={item}/><span>{item.name}</span>{project.palette.id === item.id && <Check size={14}/>}</button>)}</div>
      </div>
    </Modal>}
    {dialog === 'presets' && <Modal title={t('Presets')} close={back} t={t}>
      <div className="dialog-content">
        <h3>{t('Scene presets')} · {current.name}</h3>
        <div className="preset-list">{current.presets.map((preset, index) => <button key={preset.name}
          type="button" onClick={() => { selectScene(current.id, index); back(); }}>
          <Swatches palette={palettes.find(item => item.id === preset.palette) ?? palettes[0]}/><span>{preset.name}</span>
          {project.preset === preset.name && <Check size={15}/>}</button>)}</div>
        <h3>{t('Your presets')}</h3>
        {saved.length ? <div className="preset-list">{saved.map(item => <div key={item.id} className="saved-row">
          <button onClick={() => restorePreset(item)}><Swatches palette={item.project.palette}/><span>{item.name}</span></button>
          <IconButton label={'Delete ' + item.name} onClick={() => setSaved(previous => previous.filter(entry => entry.id !== item.id))}><X size={14}/></IconButton></div>)}</div>
          : <p className="empty">{t('No saved presets yet.')}</p>}
        <form className="save-form" onSubmit={event => { event.preventDefault(); savePreset(); }}>
          <input value={presetName} aria-label={t('Enter a preset name')} placeholder={t('Enter a preset name')}
            onChange={event => setPresetName(event.currentTarget.value)} maxLength={60}/>
          <button className="primary-button" disabled={!presetName.trim()} type="submit">{t('Save preset')}</button>
        </form>
      </div>
    </Modal>}
    {dialog === 'settings' && <Modal title={t('Settings')} close={back} t={t}>
      <div className="dialog-content settings-content">
        <div className="settings-grid">
          <label className="select-field"><span>{t('Language')}</span><span className="select-wrap"><select value={prefs.language}
            onChange={event => preference('language', event.currentTarget.value as Preferences['language'])}>
            <option value="en">English</option><option value="ru">Русский</option></select><ChevronDown size={13}/></span></label>
          <label className="select-field"><span>{t('Preview quality')}</span><span className="select-wrap"><select value={prefs.quality}
            onChange={event => preference('quality', event.currentTarget.value as Preferences['quality'])}>{qualities.map(quality =>
              <option key={quality}>{quality}</option>)}</select><ChevronDown size={13}/></span></label>
          <label className="select-field"><span>{t('Recording frame rate')}</span><span className="select-wrap"><select value={prefs.fps} disabled={recording || busy}
            onChange={event => preference('fps', Number(event.currentTarget.value) === 60 ? 60 : 30)}>
            <option value={30}>30 FPS</option><option value={60}>60 FPS</option></select><ChevronDown size={13}/></span></label>
        </div>
        <Switch value={prefs.reducedFlash} label={t('Reduced flash')} onChange={value => preference('reducedFlash', value)}/>
        <Switch value={prefs.diagnostics} label={t('Show diagnostics')} onChange={value => preference('diagnostics', value)}/>
        <h3>{t('Audio source')}</h3>
        <Slider t={t} parameter={{ label: 'Input gain', min: -24, max: 24, step: 1 }} value={prefs.analysisGain} suffix="dB"
          onChange={value => preference('analysisGain', value)}/>
        <label className="select-field horizontal-field"><span>{t('Manual tempo')}</span><span className="select-wrap">
          <input type="number" min={0} max={200} value={prefs.manualBpm} title="0 = automatic"
            onChange={event => preference('manualBpm', Math.min(200, Math.max(0, Math.round(Number(event.currentTarget.value) || 0))))}/>
        </span></label>
        <div className="settings-grid">
          <Slider t={t} parameter={{ label: 'Low frequency', min: 20, max: 250, step: 1 }} value={prefs.low} suffix="Hz"
            onChange={value => preference('low', value)}/>
          <Slider t={t} parameter={{ label: 'High frequency', min: 500, max: 22000, step: 10 }} value={prefs.high} suffix="Hz"
            onChange={value => preference('high', value)}/>
        </div>
        <div className="dialog-buttons project-buttons">
          <button className="field-button" disabled={recording || busy} onClick={() => projectFile.current?.click()}><FolderOpen size={16}/>{t('Open project')}</button>
          <button className="field-button" onClick={saveProject}><Download size={16}/>{t('Save project')}</button>
          <button className="field-button" onClick={() => openDialog('shortcuts')} aria-label={t('Keyboard shortcuts')}><CircleHelp size={17}/></button>
        </div>
      </div>
    </Modal>}
    {dialog === 'shortcuts' && <Modal title={t('Keyboard shortcuts')} close={back} t={t}>
      <div className="dialog-content shortcut-list">{toolsHelp.map(([key, action]) =>
        <div key={key}><span>{t(action)}</span><kbd>{key}</kbd></div>)}</div>
    </Modal>}
    {dialog === 'record' && <Modal title={t('Record')} close={back} t={t}>
      <div className="dialog-content">
        <p>{t('Record a clean WebM with audio from the selected source.')}</p>
        <div className="record-details"><span>{dims.join(' × ')} · {project.aspect}</span><span>{prefs.fps} FPS</span><span>WebM</span></div>
        <div className="dialog-buttons">
          <button className="field-button" disabled={!session.duration || !offlineAvailable()} onClick={() => void exportTrack()}>
            <Download size={15}/>{t('Export track')}</button>
          <button className="primary-button" onClick={() => void startCapture()}><Circle size={12} fill="currentColor"/>{t('Start recording')}</button>
        </div>
      </div>
    </Modal>}
    {dialog === 'output' && <Modal title={t('Output')} close={back} t={t}>
      <div className="dialog-content"><p>{t('Projection can contain flashes.')}</p>
        <div className="dialog-buttons"><button className="field-button" onClick={() => {
          back();
          toggleBlackout();
        }}>{blackout ? <Eye size={16}/> : <EyeOff size={16}/>} {t('Panic blackout')}</button>
        <button className="primary-button" onClick={projectOutput}><Monitor size={16}/>{t('Open clean output')}</button></div>
      </div>
    </Modal>}
  </div>;
}
