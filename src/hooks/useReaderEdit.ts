import { useEffect, useLayoutEffect, useMemo, useRef } from 'react';
import { useQueryClient } from '@tanstack/react-query';
import { useLocation, useNavigate } from 'react-router';

// Editing pushes one history entry. Only the editor we opened may return to
// that reader. Direct URLs do not get a return destination.
export function useReaderEdit() {
  const location = useLocation();
  const navigate = useNavigate();
  const client = useQueryClient();
  const origin = location.state?.readerKey;
  const fromReader = typeof origin === 'string' && !!origin;
  const active = useRef<string | null>(null);
  useLayoutEffect(() => {
    active.current = location.key;
    return () => {
      active.current = null;
    };
  }, [location.key]);
  const saved = useMemo(
    () => client.getQueryData(['reader-saved', location.key]) === true,
    [client, location.key],
  );
  useEffect(() => {
    if (saved) client.removeQueries({ queryKey: ['reader-saved', location.key], exact: true });
  }, [client, location.key, saved]);
  function finish(success: boolean) {
    if (!fromReader || active.current !== location.key) return;
    active.current = null;
    if (success) client.setQueryData(['reader-saved', origin], true);
    void navigate(-1);
  }
  return {
    saved,
    fromReader,
    open: (to: string) =>
      void navigate(to, {
        state: { readerKey: location.key, savedNoticeId: location.state?.savedNoticeId },
        preventScrollReset: true,
      }),
    cancel: () => finish(false),
    confirm: () => finish(true),
  };
}
