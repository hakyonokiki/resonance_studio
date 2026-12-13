import { useEffect, useRef, useState, useSyncExternalStore, type CSSProperties } from 'react';
import { AudioLines, ChevronDown, Disc3, FileAudio, Headphones, Mic, Monitor, Pause, Play, Repeat2, SkipBack, Volume2, VolumeX } from 'lucide-react';
import type { AudioController } from '../audio/controller';
import { makeDemo } from '../audio/demo';
import { IconButton, type T } from './controls';

let demoPeaks: Float32Array | undefined;
function demoWaveform() {
  if (demoPeaks) return demoPeaks;
  const { left } = makeDemo(8000);
  demoPeaks = new Float32Array(220);
  const block = Math.floor(left.length / demoPeaks.length);
  for (let bin = 0; bin < demoPeaks.length; bin++) {
    for (let index = bin * block; index < (bin + 1) * block; index += 2) {
      demoPeaks[bin] = Math.max(demoPeaks[bin], Math.abs(left[index]));
    }
  }
  return demoPeaks;
}

export const clock = (seconds: number) => {
  const minutes = Math.floor(Math.max(0, seconds) / 60);
  return String(minutes).padStart(2, '0') + ':' + String(Math.floor(Math.max(0, seconds)) % 60).padStart(2, '0');
};

export function AudioDeck({ audio, t, openFile, locked }: {
  audio: AudioController; t: T; openFile: () => void; locked: boolean;
}) {
  const state = useSyncExternalStore(audio.subscribe, audio.snapshot);
  const [menu, setMenu] = useState(false);
  const [clockState, setClockState] = useState({ position: 0, rms: 0, bpm: null as number | null, peak: 0 });
  const canvas = useRef<HTMLCanvasElement>(null);
  const menuRef = useRef<HTMLDivElement>(null);
  const live = state.source === 'mic' || state.source === 'display' || state.source === 'system';
  useEffect(() => {
    const tick = () => setClockState({ position: audio.position, rms: audio.frame.rms, bpm: audio.frame.bpm,
      peak: audio.frame.peak });
    tick();
    const timer = setInterval(tick, 75);
    return () => clearInterval(timer);
  }, [audio]);
  useEffect(() => {
    if (!menu) return;
    const dismiss = (event: PointerEvent) => {
      if (!menuRef.current?.contains(event.target as Node)) setMenu(false);
    };
    document.addEventListener('pointerdown', dismiss);
    return () => document.removeEventListener('pointerdown', dismiss);
  }, [menu]);
  useEffect(() => {
    const item = canvas.current;
    const ctx = item?.getContext('2d');
    if (!item || !ctx) return;
    const draw = () => {
      const rect = item.getBoundingClientRect();
      const resolution = Math.min(2, devicePixelRatio);
      const width = Math.round(rect.width * resolution);
      const height = Math.round(rect.height * resolution);
      if (item.width !== width || item.height !== height) {
        item.width = width;
        item.height = height;
      }
      ctx.clearRect(0, 0, width, height);
      const waveform = live ? audio.frame.waveformL : audio.waveform ?? demoWaveform();
      const count = Math.max(24, Math.min(182, Math.round(width / resolution / 4)));
      const step = width / count;
      const progress = state.duration ? clockState.position / state.duration : 0;
      for (let index = 0; index < count; index++) {
        const sample = Math.floor(index / count * waveform.length);
        const amplitude = Math.abs(waveform[sample]);
        const bar = Math.max(2 * resolution, Math.min(height - 6, Math.pow(amplitude, .88) * height * 1.16));
        ctx.fillStyle = index < count * progress || live ? '#45e4c8' : '#43515c';
        ctx.fillRect(index * step, (height - bar) / 2, Math.max(1.2, step * .50), bar);
      }
    };
    draw();
    const observer = new ResizeObserver(draw);
    observer.observe(item);
    return () => observer.disconnect();
  }, [audio, state.duration, state.source, clockState.position, clockState.rms, live]);
  const sourceNames = { demo: 'Built-in demo', file: 'Open audio file', mic: 'Microphone', display: 'Share tab or system audio', system: 'System audio' };
  const strength = Math.min(12, Math.round(Math.sqrt(clockState.rms) * 18));
  return <section className="audio-deck" aria-label={t('Audio deck')}>
    <div className="deck-source" ref={menuRef}>
      <div className="deck-label"><AudioLines size={13}/>{t('Audio source')}</div>
      <button className="source-button" aria-label={t('Source menu')} aria-expanded={menu} disabled={locked || state.loading}
        onClick={() => setMenu(!menu)} onKeyDown={event => { if (event.key === 'Escape') setMenu(false); }}>
        <span className="source-icon">{state.source === 'mic' ? <Mic size={17} /> : (state.source === 'display' || state.source === 'system') ? <Monitor size={17} />
          : state.source === 'file' ? <FileAudio size={17} /> : <Disc3 size={17} />}</span>
        <span className="source-text"><strong>{t(sourceNames[state.source])}</strong>
          <small>{state.loading ? '…' : state.title}</small></span><ChevronDown size={14} />
      </button>
      {menu && <div className="source-menu">
        <button onClick={() => { setMenu(false); void audio.pickDemo(); }}><Disc3 size={16}/>{t('Built-in demo')}</button>
        <button onClick={() => { setMenu(false); openFile(); }}><FileAudio size={16}/>{t('Open audio file')}</button>
        <button onClick={() => { setMenu(false); void audio.pickLive('mic'); }}><Mic size={16}/>{t('Microphone')}</button>
        {window.resonanceDesktop
          ? ['linux', 'win32'].includes(window.resonanceDesktop.platform) && <button onClick={() => { setMenu(false); void audio.pickSystem(); }}><Monitor size={16}/>{t('System audio')}</button>
          : <button onClick={() => { setMenu(false); void audio.pickLive('display'); }}><Monitor size={16}/>{t('Share tab or system audio')}</button>}
      </div>}
    </div>
    <div className="deck-transport">
      <IconButton label={t('Replay from start')} onClick={() => audio.seek(0)} disabled={live}><SkipBack size={16}/></IconButton>
      <IconButton className="play-button" label={t(state.playing ? 'Pause' : 'Play')} onClick={audio.toggle}
        disabled={state.loading}>{state.playing ? <Pause size={18} fill="currentColor"/> : <Play size={18} fill="currentColor"/>}</IconButton>
      <IconButton label={t('Loop')} onClick={() => audio.setLoop(!state.loop)} active={state.loop} disabled={live}><Repeat2 size={17}/></IconButton>
    </div>
    <div className="deck-wave">
      <div className="wave-header"><span>{live ? t('Live input') : state.title}</span>
        <span>{clockState.bpm ? clockState.bpm + ' BPM' : (state.source === 'demo' ? '120 BPM' : '')}</span></div>
      <div className="waveform">
        <canvas ref={canvas} aria-hidden="true" />
        {!!state.duration && <><span className="wave-playhead" style={{ left: (clockState.position / state.duration * 100) + '%' }}/>
          <input type="range" className="seek" aria-label={t('Seek')} min={0} max={state.duration} step={.01}
            value={clockState.position} onChange={event => {
              const position = Number(event.currentTarget.value);
              audio.seek(position);
              setClockState(previous => ({ ...previous, position }));
            }}/></>}
      </div>
      <div className="wave-times"><span>{clock(clockState.position)}</span><span>{live ? 'LIVE' : clock(state.duration)}</span></div>
    </div>
    <div className="deck-monitor">
      <div className="deck-label"><Headphones size={13}/>{t('Volume')}</div>
      <div className="monitor-row">
        <IconButton label={t('Volume')} onClick={() => audio.setVolume(state.volume > 0 ? 0 : .72)} disabled={live}
          >{state.volume > 0 && !live ? <Volume2 size={16}/> : <VolumeX size={16}/>}</IconButton>
        <input className="range volume-range" type="range" aria-label={t('Volume') + ' level'} disabled={live}
          min={0} max={1} step={.01} value={state.volume} onChange={event => audio.setVolume(Number(event.currentTarget.value))}
          style={{ '--range-fill': (state.volume * 100) + '%' } as CSSProperties}/>
      </div>
    </div>
    <div className="deck-meter" aria-label={'Peak ' + Math.round(20 * Math.log10(clockState.peak || 1e-6)) + ' dBFS'}>
      <div className="meter-bars">{Array.from({ length: 12 }, (_, index) => <i key={index} data-lit={index < strength}/>)}</div>
      <small>{clockState.rms > 0 ? Math.round(20 * Math.log10(clockState.rms)) + ' dBFS' : '−∞ dBFS'}</small>
    </div>
    {state.error && <div className="audio-error" role="status">{state.error}</div>}
  </section>;
}
