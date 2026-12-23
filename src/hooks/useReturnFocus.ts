import { useQueryClient } from '@tanstack/react-query';
import { useLayoutEffect, useRef, type MouseEvent } from 'react';
import { useLocation, useNavigationType } from 'react-router';

// Keep the opener in the current tab, scoped to one history entry. React Router
// restores page scroll separately, but items can move when their contents change.
export function useReturnFocus(ready: boolean, returnId?: string, fallbackId?: string, scope = 'page') {
  const client = useQueryClient();
  const { key } = useLocation();
  const navigation = useNavigationType();
  const restored = useRef<string | null>(null);
  useLayoutEffect(() => {
    if (!ready) {
      restored.current = null;
      return;
    }
    if (restored.current === key) return;
    restored.current = key;
    const queryKey = ['return-focus', key, scope];
    const id = navigation === 'POP' ? client.getQueryData<string>(queryKey) : returnId;
    if (!id) return;
    client.removeQueries({ queryKey, exact: true });
    const target = document.getElementById(id) ?? (fallbackId && document.getElementById(fallbackId));
    if (!target) return;
    // A return link can be inside a disclosure that remounts closed.
    const disclosure = target.closest('details');
    if (disclosure && !target.closest('summary')) disclosure.open = true;
    target.focus({ preventScroll: true });
    target.scrollIntoView?.({ block: 'nearest', inline: 'nearest' });
  }, [client, key, navigation, ready, returnId, fallbackId, scope]);

  return (event: MouseEvent<HTMLAnchorElement> | string) => {
    if (typeof event === 'string') {
      client.setQueryData(['return-focus', key, scope], event);
      return;
    }
    if (
      event.defaultPrevented ||
      event.button !== 0 ||
      event.metaKey ||
      event.ctrlKey ||
      event.altKey ||
      event.shiftKey
    )
      return;
    client.setQueryData(['return-focus', key, scope], event.currentTarget.id);
  };
}
