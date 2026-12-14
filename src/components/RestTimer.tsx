import { ArrowCounterClockwise, CaretDown, Pause, Play, Timer } from '@phosphor-icons/react';
import { useEffect, useRef, useState } from 'react';
import { useAccountId } from '../hooks/useAccountId';
import { readRestTimer, type SavedRestTimer } from '../shared/device-data';
import '../set-entry.css';

function load(key: string | null) {
  try {
    return key ? readRestTimer(localStorage.getItem(key)) : null;
  } catch {
    return null;
  }
}

type TimerProps = {
  workoutId: string;
  plannedSeconds?: number | null;
  variant?: 'training';
};

export function RestTimer({ workoutId, ...props }: TimerProps) {
  const owner = useAccountId();
  const storageKey = owner ? `worth:rest:${owner}:${workoutId}` : null;
  return <Countdown key={workoutId} storageKey={storageKey} {...props} />;
}

type TimerChange = { key: string; timer: SavedRestTimer | null };

function Countdown({
  storageKey,
  plannedSeconds,
  variant,
}: Omit<TimerProps, 'workoutId'> & { storageKey: string | null }) {
  const settings = useRef<HTMLDetailsElement>(null);
  const [timer, setTimer] = useState(() => load(storageKey));
  const [now, setNow] = useState(Date.now);
  const [chosen, choose] = useState<number | null>(null);
  const deadline = timer && 'deadline' in timer ? timer.deadline : 0;
  const paused = timer && 'paused' in timer ? timer.paused : 0;
  const running = deadline > now;
  const complete = deadline > 0 && !running;
  const seconds = (running || paused ? timer?.duration : null) ?? chosen ?? plannedSeconds ?? 60;
  const remaining = paused || Math.max(0, Math.ceil((deadline - now) / 1000));

  useEffect(() => {
    if (!storageKey) return;
    function sync(event: Event) {
      if (event instanceof StorageEvent && event.key && event.key !== storageKey) return;
      const change = (event as CustomEvent<TimerChange>).detail;
      if (change && change.key !== storageKey) return;
      setTimer(change ? change.timer : load(storageKey));
      setNow(Date.now());
    }
    window.addEventListener('storage', sync);
    window.addEventListener('worth:rest-changed', sync);
    return () => {
      window.removeEventListener('storage', sync);
      window.removeEventListener('worth:rest-changed', sync);
    };
  }, [storageKey]);

  useEffect(() => {
    if (!running) return;
    const tick = () => setNow(Date.now());
    const interval = setInterval(tick, 500);
    document.addEventListener('visibilitychange', tick);
    return () => {
      document.removeEventListener('visibilitychange', tick);
      clearInterval(interval);
    };
  }, [running]);

  function change(value: SavedRestTimer | null) {
    setTimer(value);
    setNow(Date.now());
    if (!storageKey) return;
    try {
      if (value) localStorage.setItem(storageKey, JSON.stringify(value));
      else localStorage.removeItem(storageKey);
    } catch {
      // Keep the mounted workout and editor in sync even without device storage.
    }
    window.dispatchEvent(
      new CustomEvent<TimerChange>('worth:rest-changed', {
        detail: { key: storageKey, timer: value },
      }),
    );
  }

  function start(duration: number) {
    change({ deadline: Date.now() + duration * 1000, duration: seconds });
  }

  function pause() {
    const updatedAt = Date.now();
    const left = Math.ceil((deadline - updatedAt) / 1000);
    if (left > 0) change({ paused: left, duration: seconds, updatedAt });
    else setNow(updatedAt);
  }

  function addTime() {
    const updatedAt = Date.now();
    if (deadline > updatedAt) change({ deadline: deadline + 15_000, duration: seconds });
    else change({ paused: (paused || (timer ? 0 : seconds)) + 15, duration: seconds, updatedAt });
  }

  function closeSettings() {
    if (!settings.current?.open) return;
    settings.current.open = false;
    settings.current.querySelector('summary')?.focus();
  }

  const duration = (
    <select
      aria-label="Rest duration"
      value={seconds}
      disabled={Boolean(remaining)}
      onChange={(e) => {
        choose(Number(e.target.value));
        change(null);
        closeSettings();
      }}
    >
      {[...new Set([30, 60, 90, 120, 180, plannedSeconds ?? 60, seconds])]
        .sort((a, b) => a - b)
        .map((n) => (
          <option value={n} key={n}>
            {n < 60 || n % 60 ? `${n}s` : `${n / 60} min`}
            {n === plannedSeconds ? ' · planned' : ''}
          </option>
        ))}
    </select>
  );
  const cancel = () => {
    change(null);
    closeSettings();
  };
  const label = `${remaining} seconds remaining`;
  const status = complete && <span role="status">Rest complete.</span>;
  const display = timer ? remaining : seconds;
  const minutes = String(Math.floor(display / 60));
  const suffix = String(display % 60).padStart(2, '0');

  if (variant !== 'training')
    return (
      <div className="rest-timer" aria-label="Rest timer">
        <label>Rest {duration}</label>
        <span className="rest-time" aria-label={label}>
          {timer ? minutes + ':' + suffix : '—'}
        </span>
        <button
          type="button"
          className="button button-outline"
          onClick={remaining ? cancel : () => start(seconds)}
        >
          {remaining ? 'Cancel timer' : 'Start rest'}
        </button>
        {status}
      </div>
    );

  const ticks = (60 * display) / Math.max(1, seconds);
  return (
    <div className="tg-clock training-ui" role="group" aria-label="Rest timer">
      <details
        ref={settings}
        className="tg-timerOptions"
        data-menu
        onBlur={(e) => {
          if (!e.currentTarget.contains(e.relatedTarget)) e.currentTarget.open = false;
        }}
        onKeyDown={(e) => {
          if (e.key === 'Escape' && e.currentTarget.open) {
            e.preventDefault();
            closeSettings();
          }
        }}
      >
        <summary className="tg-timerLabel" aria-label="Rest timer settings">
          <Timer size={18} />
          Rest timer
          <CaretDown size={14} />
        </summary>
        <div>
          <label>Rest duration{duration}</label>
          {remaining > 0 && (
            <button type="button" className="tg-simple" onClick={cancel}>
              Cancel timer
            </button>
          )}
        </div>
      </details>
      <div className="tg-dial" role="timer" aria-label={timer ? label : `${seconds} seconds ready`}>
        <svg viewBox="0 0 200 200" aria-hidden="true">
          {Array.from({ length: 60 }, (_, i) => (
            <path
              key={i}
              d={'M100 6V' + (i % 5 ? 14 : 19)}
              stroke={i < ticks ? 'var(--acid)' : '#484a3e'}
              strokeWidth={i % 5 ? 2.4 : 3}
              strokeLinecap="round"
              transform={`rotate(${i * 6},100,100)`}
            />
          ))}
        </svg>
        <div>
          <span className={minutes.length > 2 ? 'tg-wideTime' : undefined}>
            {minutes.padStart(2, '0')}:{suffix}
          </span>
          <small>{running ? 'Remaining' : paused ? 'Paused' : complete ? 'Rest over' : 'Ready'}</small>
        </div>
      </div>
      <div className="tg-clockCtl">
        <button type="button" className="tg-icon" aria-label="Restart timer" onClick={() => start(seconds)}>
          <ArrowCounterClockwise size={20} />
        </button>
        <button
          type="button"
          className="tg-icon tg-play"
          aria-label={running ? 'Pause timer' : paused ? 'Resume timer' : 'Start timer'}
          onClick={running ? pause : () => start(paused || seconds)}
        >
          {running ? <Pause weight="fill" size={18} /> : <Play weight="fill" size={18} />}
        </button>
        <button
          type="button"
          className="tg-icon"
          aria-label="Add 15 seconds"
          onClick={addTime}
          disabled={display > 86400 - 15}
        >
          +15s
        </button>
      </div>
      {complete && <div className="sr-only">{status}</div>}
    </div>
  );
}
