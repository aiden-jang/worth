import { Archive, Tray } from '@phosphor-icons/react';
import type { ListSummary } from '../shared/models';
import { collectionFolderTone, starterCollectionCover } from '../shared/starter-covers';
import { CollectionArtwork } from './CollectionArtwork';
import { FolderIcon } from './FolderIcon';

type Source = {
  name: string;
  list?: ListSummary;
  unfiled: boolean;
};

export function DiscoverySource({ name, list, unfiled, location }: Source & { location?: string }) {
  return (
    <span className="discovery-source" data-folder={collectionFolderTone(name, list?.artwork)}>
      {unfiled ? <Tray size={17} aria-hidden="true" /> : <i aria-hidden="true" />}
      {unfiled ? 'Unfiled' : name}
      {location && <span className="area">· {location}</span>}
    </span>
  );
}

export function DiscoveryArtwork({
  name,
  list,
  unfiled,
  archived,
  large,
  photo,
}: Source & { archived?: boolean; large?: boolean; photo?: { src: string; alt: string } }) {
  const cover = list?.hasCoverPhoto
    ? `/api/lists/${list.id}/cover?v=${list.coverRevision ?? list.updatedAt}`
    : null;

  if (!photo && !large && !unfiled && !archived)
    return <FolderIcon name={name} artwork={list?.artwork} cover={cover} />;

  return (
    <div className={large ? 'choice-cover' : 'discovery-thumb'}>
      {photo ? (
        <img src={photo.src} alt={photo.alt} loading="lazy" />
      ) : archived ? (
        <Archive size={25} aria-hidden="true" />
      ) : unfiled ? (
        <Tray size={large ? 48 : 24} aria-hidden="true" />
      ) : (
        <CollectionArtwork name={name} cover={cover ?? starterCollectionCover(name, list?.artwork)} />
      )}
    </div>
  );
}
