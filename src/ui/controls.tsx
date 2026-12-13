import { useEffect, useRef, type CSSProperties, type ReactNode } from 'react';
import { Check, ChevronDown, Image as ImageIcon, X } from 'lucide-react';
import type { Palette, Parameter, Scene } from '../engine/catalog';

export type T = (text: string) => string;

const russian: Record<string, string> = {
  Studio: 'Студия', Scenes: 'Сцены', Presets: 'Пресеты', Settings: 'Настройки',
  Output: 'Вывод', 'Open clean output': 'Открыть чистый вывод', 'Scene library': 'Каталог сцен',
  'Browse scenes': 'Все сцены', Scene: 'Сцена', Look: 'Стиль', Media: 'Медиа', Inspector: 'Параметры',
  Palette: 'Палитра', 'Scene settings': 'Настройки сцены', 'Audio reactivity': 'Реакция на звук',
  'Audio response': 'Сила реакции', 'Flow speed': 'Скорость потока', Warp: 'Искажение',
  Scale: 'Масштаб', Detail: 'Детали', Decay: 'Затухание', Trails: 'Следы', Glow: 'Свечение',
  Exposure: 'Экспозиция', Chaos: 'Хаос', 'Live preview': 'Живой предпросмотр', 'Aspect ratio': 'Формат кадра',
  'Previous scene': 'Предыдущая сцена', 'Next scene': 'Следующая сцена', 'Shuffle scene and palette': 'Случайная сцена и палитра',
  Fullscreen: 'Полный экран', 'Save still': 'Сохранить кадр', Record: 'Запись', Stop: 'Стоп', 'Stop recording': 'Остановить запись',
  'Save preset': 'Сохранить пресет', 'Apply preset': 'Применить пресет', Customize: 'Настроить', Search: 'Поиск',
  'Built-in demo': 'Встроенное демо', 'Open audio file': 'Открыть аудиофайл', Microphone: 'Микрофон',
  'System audio': 'Системный звук', 'Share tab or system audio': 'Звук вкладки или системы', 'Audio source': 'Источник звука',
  'Audio deck': 'Аудиоплеер', Play: 'Воспроизвести', Pause: 'Пауза', Loop: 'Повтор', Volume: 'Громкость',
  'Show diagnostics': 'Диагностика', 'Panic blackout': 'Затемнение', Undo: 'Отменить', Redo: 'Повторить',
  'Reset scene': 'Сбросить сцену', 'Reset look': 'Сбросить стиль', 'Open project': 'Открыть проект',
  'Save project': 'Сохранить проект', 'Reduced flash': 'Уменьшить вспышки', 'Preview quality': 'Качество предпросмотра',
  Language: 'Язык', 'Recording frame rate': 'Частота кадров записи', 'Input gain': 'Усиление анализа',
  'Manual tempo': 'Ручной темп', 'Low frequency': 'Нижняя частота', 'High frequency': 'Верхняя частота',
  'Keyboard shortcuts': 'Горячие клавиши', Close: 'Закрыть', Back: 'Назад', 'Save PNG': 'Сохранить PNG',
  Organic: 'Органика', Fractal: 'Фракталы', Particles: 'Частицы', Geometric: 'Геометрия', Signal: 'Сигнал',
  All: 'Все', Favorites: 'Избранное', 'No scenes match the filter.': 'Подходящих сцен нет.',
  'Photo or video': 'Фото или видео', 'Load media': 'Загрузить медиа', 'Extract palette': 'Извлечь палитру',
  'Load logo': 'Загрузить логотип', 'Logo overlay': 'Логотип поверх сцены', 'Overlay text': 'Текст поверх сцены',
  Opacity: 'Прозрачность', Rotation: 'Поворот', 'Audio pulse': 'Пульсация от звука', 'Remove media': 'Убрать медиа',
  'Remove logo': 'Убрать логотип', 'Second scene': 'Вторая сцена', 'Layer mix': 'Микс сцен', 'Blend mode': 'Режим смешивания',
  'Audio modulation': 'Модуляция звуком', 'Modulation target': 'Что модулировать', Amount: 'Амплитуда',
  Off: 'Выкл.', On: 'Вкл.', Custom: 'Свой', 'Add to favorites': 'В избранное', 'Remove from favorites': 'Убрать из избранного',
  'Hide panels': 'Скрыть панели', 'Show panels': 'Показать панели',
  'Visuals can contain flashes. Reduced flash is on by default.': 'Визуализация может содержать вспышки. Смягчение вспышек включено.',
  Dismiss: 'Закрыть', 'Enter a preset name': 'Введите имя пресета', 'Your presets': 'Ваши пресеты',
  'No saved presets yet.': 'Сохранённых пресетов пока нет.', 'Scene presets': 'Пресеты сцены',
  'Record a clean WebM with audio from the selected source.': 'Запись чистого WebM со звуком выбранного источника.',
  'Export track': 'Экспорт трека', 'Cancel export': 'Отменить экспорт', 'Offline WebM saved.': 'WebM сохранён.',
  'Export cancelled.': 'Экспорт отменён.', 'Remove the video layer for offline export.': 'Уберите слой видео для офлайн-экспорта.',
  'Start recording': 'Начать запись', 'Cancel recording': 'Отменить запись', 'Projection can contain flashes.': 'Проекция может содержать вспышки.',
  'Local session': 'Локальная сессия', 'Graphics ready': 'Графика готова', 'Recording…': 'Идёт запись…', 'Live input': 'Живой звук',
  'Project settings': 'Настройки проекта', 'Open palette browser': 'Открыть палитры', 'Current preset': 'Текущий пресет',
  'Replay from start': 'В начало', 'Source menu': 'Выбор источника', Seek: 'Перемотка',
  'Frame processing': 'Обработка кадра', 'Start the demo or open an audio file.': 'Запустите демо или откройте аудиофайл.',
};

export const translator = (language: 'en' | 'ru'): T => text => language === 'ru' ? russian[text] ?? text : text;

export function IconButton({ label, children, onClick, active, disabled, className = '' }: {
  label: string; children: ReactNode; onClick: () => void; active?: boolean; disabled?: boolean; className?: string;
}) {
  return <button type="button" className={'icon-button ' + className} aria-label={label} title={label}
    aria-pressed={active} disabled={disabled} onClick={onClick}>{children}</button>;
}

export function Swatches({ palette, className = '' }: { palette: Palette; className?: string }) {
  return <span aria-hidden="true" className={'swatches ' + className}>
    {palette.colors.map((color, index) => <i key={index} style={{ backgroundColor: color }} />)}
  </span>;
}

export function SceneImage({ scene }: { scene: Scene }) {
  const tones = {
    'silk-ink': '#246878', 'bulb-relic': '#6a3496', 'star-swarm': '#b47a2c', 'mirror-mandala': '#b1296a',
    'light-tunnel': '#2d44ac', 'reaction-bloom': '#407868', 'image-trip': '#7139a5', 'wave-lab': '#297476',
  };
  return <span className={'scene-image thumb-' + scene.id} style={{ '--scene-tone': tones[scene.id] } as CSSProperties}>
    <ImageIcon size={16} aria-hidden="true" />
    <img alt="" src={import.meta.env.BASE_URL + 'scenes/' + scene.id + '.webp'} loading="lazy"
      onError={event => { event.currentTarget.hidden = true; }} />
  </span>;
}

export function Slider({ parameter, value, onChange, onReset, t, suffix = '', accent = false }: {
  parameter: Parameter; value: number; onChange: (value: number) => void; onReset?: () => void;
  t: T; suffix?: string; accent?: boolean;
}) {
  const { min, max, step, options } = parameter;
  const label = t(parameter.label);
  const decimal = step >= 1 ? 0 : step >= .01 ? 2 : 3;
  const displayed = value.toFixed(decimal);
  if (options) return <label className="select-field">
    <span>{label}</span>
    <span className="select-wrap"><select value={value} onChange={event => onChange(Number(event.currentTarget.value))}>
      {options.map((option, index) => <option key={option} value={index}>{t(option)}</option>)}
    </select><ChevronDown size={13} /></span>
  </label>;
  return <div className={'slider-field' + (accent ? ' slider-accent' : '')}>
    <label className="slider-title">
      <span>{label}</span>
      <span className="slider-number">
        <input aria-label={label + ' value'} type="number" min={min} max={max} step={step} value={displayed}
          onChange={event => {
            const next = event.currentTarget.valueAsNumber;
            if (Number.isFinite(next)) onChange(Math.max(min, Math.min(max, next)));
          }} />
        {suffix && <small>{suffix}</small>}
      </span>
    </label>
    <input aria-label={label} className="range" type="range" min={min} max={max} value={value} step={step}
      style={{ '--range-fill': ((value - min) / (max - min) * 100) + '%' } as CSSProperties}
      onChange={event => onChange(Number(event.currentTarget.value))} onDoubleClick={onReset} />
  </div>;
}

export function Modal({ title, children, close, t, wide }: {
  title: string; children: ReactNode; close: () => void; t: T; wide?: boolean;
}) {
  const dialog = useRef<HTMLDialogElement>(null);
  useEffect(() => {
    const element = dialog.current;
    element?.showModal();
    return () => element?.close();
  }, []);
  return <dialog ref={dialog} className={'dialog ' + (wide ? 'dialog-wide' : '')} aria-label={title}
    onCancel={event => { event.preventDefault(); close(); }}
    onClick={event => { if (event.target === event.currentTarget) close(); }}>
    <div className="dialog-inner">
      <header className="dialog-header"><h2>{title}</h2><IconButton label={t('Close')} onClick={close}><X size={17} /></IconButton></header>
      {children}
    </div>
  </dialog>;
}

export function Switch({ label, value, onChange }: { label: string; value: boolean; onChange: (value: boolean) => void }) {
  return <button className="switch-row" type="button" role="switch" aria-checked={value} onClick={() => onChange(!value)}>
    <span>{label}</span><span className={'switch-track' + (value ? ' switch-on' : '')}>{value && <Check size={10} />}</span>
  </button>;
}
