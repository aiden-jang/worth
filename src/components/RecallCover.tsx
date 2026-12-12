import { Tray } from '@phosphor-icons/react';
import { useState } from 'react';
import type { ListSummary } from '../shared/models';
import { monogramTone, starterActivityCover, starterCollectionCover } from '../shared/starter-covers';

const tones = { sage: '#bec7ad', clay: '#cdb0a4', butter: '#d8cf9d' };

/** A collection marker, separate from the photo and reaction on an individual visit. */
export function RecallCover({
  list,
  listId = list?.id,
  listName = list?.name,
  activity = list?.kind === 'activity',
  className,
}: {
  list?: ListSummary | null;
  listId?: string | null;
  listName?: string;
  activity?: boolean;
  className?: string;
}) {
  const [failedCover, setFailedCover] = useState<string>();
  if (!listId || listId === 'inbox' || !listName)
    return <Tray className={className} size={26} aria-hidden="true" />;

  const photo = list?.hasCoverPhoto
    ? `/api/lists/${list.id}/cover?v=${list.coverRevision ?? list.updatedAt}`
    : null;
  const art = activity ? starterActivityCover(listName) : starterCollectionCover(listName, list?.artwork);
  const src = photo && photo !== failedCover ? photo : art;
  if (src)
    return (
      <img
        className={className}
        src={src}
        alt=""
        loading="lazy"
        onError={src === photo ? () => setFailedCover(src) : undefined}
      />
    );

  return (
    <svg className={className} viewBox="0 0 160 100" preserveAspectRatio="xMidYMid slice" aria-hidden="true">
      <rect width="160" height="100" fill={tones[monogramTone(listName)]} />
      <g transform="rotate(-7 80 50)">
        <rect x="56" y="20" width="48" height="60" rx="6" fill="#eae5d5" stroke="#34382d" />
        <text x="80" y="61" textAnchor="middle" fontSize="30" fill="#34382d">
          {Array.from(listName.trim())[0]}
        </text>
      </g>
    </svg>
  );
}
