import type { CollectionArt } from './models';

type FolderTone = CollectionArt['tone'] | 'gold';

const coversByName: Record<string, { src: string; tone: FolderTone }> = {
  drinks: { src: '/art/starter-covers/drinks-v2.svg', tone: 'sage' },
  movies: { src: '/art/starter-covers/movies-v2.svg', tone: 'clay' },
  places: { src: '/art/starter-covers/places-v2.svg', tone: 'butter' },
  cars: { src: '/art/starter-covers/cars-v2.svg', tone: 'sage' },
  skincare: { src: '/art/starter-covers/skincare.svg', tone: 'sage' },
  haircare: { src: '/art/starter-covers/haircare.svg', tone: 'clay' },
  makeup: { src: '/art/starter-covers/makeup.svg', tone: 'gold' },
  shows: { src: '/art/starter-covers/shows.svg', tone: 'sage' },
  experiences: { src: '/art/starter-covers/experiences.svg', tone: 'clay' },
  books: { src: '/art/starter-covers/books.svg', tone: 'gold' },
  music: { src: '/art/starter-covers/music.svg', tone: 'clay' },
  games: { src: '/art/starter-covers/games.svg', tone: 'sage' },
  fragrance: { src: '/art/starter-covers/fragrance.svg', tone: 'clay' },
  'food & snacks': { src: '/art/collection-choices/snack-clay.svg', tone: 'clay' },
  recipes: { src: '/art/starter-covers/recipes.svg', tone: 'gold' },
  'clothing & gear': { src: '/art/starter-covers/clothing.svg', tone: 'sage' },
};

const activityCovers: Record<string, string> = {
  gym: '/art/starter-covers/gym.svg',
  runs: '/art/collection-choices/sneaker-sage.svg',
  upkeep: '/art/starter-covers/upkeep.svg',
};

export function starterActivityCover(name: string): string | null {
  return activityCovers[name.trim().toLocaleLowerCase()] ?? null;
}

export function starterCollectionCover(name: string, artwork?: CollectionArt | null): string | null {
  if (artwork) return `/art/collection-choices/${artwork.object}-${artwork.tone}.svg`;
  return coversByName[name.trim().toLocaleLowerCase()]?.src ?? null;
}

export function monogramTone(name: string): CollectionArt['tone'] {
  const sum = Array.from(name.trim()).reduce((total, letter) => total + (letter.codePointAt(0) ?? 0), 0);
  return (['sage', 'clay', 'butter'] as const)[sum % 3];
}

export function collectionFolderTone(name: string, artwork?: CollectionArt | null): FolderTone {
  return artwork?.tone ?? coversByName[name.trim().toLocaleLowerCase()]?.tone ?? monogramTone(name);
}
