import { draftLifetime } from '../shared/device-data';
import { useAccountId } from './useAccountId';
import { useCallback, useEffect, useRef, useState, type Dispatch, type SetStateAction } from 'react';

// Account and list scope prevent a shared device from restoring someone else's draft.
export function useDraft<T>(name: string, initial: T, validate: (value: unknown) => value is T) {
  const owner = useAccountId();
  const key = owner ? `worth:draft:v1:${owner}:${name}` : null;
  const read = () => {
    try {
      const value = key ? JSON.parse(localStorage.getItem(key) ?? 'null') : null;
      if (value && value.updatedAt > Date.now() - draftLifetime && validate(value.form)) return value;
      if (key) localStorage.removeItem(key);
      return null;
    } catch {
      return null;
    }
  };
  const [loaded] = useState(read);
  const [form, setForm] = useState<T>(loaded?.form ?? initial);
  const operationId = useRef<string>(
    typeof loaded?.operationId === 'string' ? loaded.operationId : crypto.randomUUID(),
  );
  const savedId = useRef<string | null>(typeof loaded?.savedId === 'string' ? loaded.savedId : null);
  const cleared = useRef(!loaded);
  const baseline = useRef(initial);
  const previous = useRef(form);
  const stored = useRef<string | null>(loaded ? JSON.stringify(loaded) : null);
  const retryWrite = useRef(false);
  const [status, setStatus] = useState(loaded ? 'Draft restored from this device.' : '');
  const latest = useRef(form);
  latest.current = form;
  const persist = useCallback(() => {
    if (!key || cleared.current) return;
    try {
      const value = JSON.stringify({
        form: latest.current,
        operationId: operationId.current,
        savedId: savedId.current,
        updatedAt: Date.now(),
      });
      localStorage.setItem(key, value);
      stored.current = value;
      retryWrite.current = false;
      setStatus('Draft saved on this device.');
    } catch {
      retryWrite.current = true;
      setStatus('Draft could not be saved on this device. Keep this page open.');
    }
  }, [key]);
  const remove = useCallback(() => {
    cleared.current = true;
    retryWrite.current = false;
    try {
      // Only remove the exact snapshot that this editor loaded or wrote.
      if (key && stored.current && localStorage.getItem(key) === stored.current) localStorage.removeItem(key);
      stored.current = null;
      setStatus('');
    } catch {
      setStatus('Draft could not be cleared on this device.');
    }
  }, [key]);
  useEffect(() => {
    // An edit can bring the form back to its restored value after undo.
    const value = JSON.stringify(form);
    if (value === JSON.stringify(previous.current)) return;
    previous.current = form;
    if (!savedId.current && value === JSON.stringify(baseline.current)) {
      remove();
      return;
    }
    cleared.current = false;
    persist();
  }, [form, persist, remove]);
  useEffect(() => {
    // Replaying a successful write when a tab closes could overwrite
    // a more recent change in another tab.
    const leave = (event: BeforeUnloadEvent) => {
      if (!cleared.current && JSON.stringify(latest.current) !== JSON.stringify(baseline.current)) {
        if (retryWrite.current) persist();
        event.preventDefault();
      }
    };
    const hide = () => {
      if (document.visibilityState === 'hidden' && retryWrite.current) persist();
    };
    window.addEventListener('beforeunload', leave);
    document.addEventListener('visibilitychange', hide);
    return () => {
      window.removeEventListener('beforeunload', leave);
      document.removeEventListener('visibilitychange', hide);
    };
  }, [persist]);
  function clear(next: T = latest.current) {
    baseline.current = next;
    previous.current = next;
    remove();
  }
  function rememberSaved(id: string) {
    cleared.current = false;
    savedId.current = id;
    persist();
  }
  function checkpoint(next: T) {
    // Persist a retry payload before starting a request whose response may be lost.
    cleared.current = false;
    previous.current = next;
    latest.current = next;
    setForm(next);
    persist();
  }
  return {
    form,
    setForm: setForm as Dispatch<SetStateAction<T>>,
    clear,
    status,
    savedId,
    operationId,
    rememberSaved,
    checkpoint,
  };
}
