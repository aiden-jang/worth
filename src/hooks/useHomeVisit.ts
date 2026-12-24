import { useState } from 'react';
import { useLocation } from 'react-router';
import { useQueryClient } from '@tanstack/react-query';

// A reader has its own history key. Reuse the Home visit that opened it
// when returning from an editor, including its private, tab-only search.
export function useHomeVisit() {
  const client = useQueryClient();
  const { key } = useLocation();
  const [visit] = useState(() => client.getQueryData<string>(['home-visit', key]) ?? key);
  return visit;
}
