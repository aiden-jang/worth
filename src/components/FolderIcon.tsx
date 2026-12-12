import type { CollectionArt } from '../shared/models';
import { collectionFolderTone, starterCollectionCover } from '../shared/starter-covers';
import { CollectionArtwork } from './CollectionArtwork';

export function FolderIcon({
  name,
  artwork,
  cover,
  size = 'small',
}: {
  name: string;
  artwork?: CollectionArt | null;
  cover?: string | null;
  size?: 'small' | 'large';
}) {
  return (
    <div
      className="folder-icon"
      data-size={size}
      data-folder={collectionFolderTone(name, artwork)}
      data-photo={!!cover || undefined}
      aria-hidden="true"
    >
      <CollectionArtwork name={name} cover={cover || starterCollectionCover(name, artwork)} />
    </div>
  );
}
