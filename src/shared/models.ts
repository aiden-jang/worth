import type { ActivityMeasurement, ExerciseAlias, RoutineTarget } from './activity-plans';

export type CollectionArt = {
  object: 'cup' | 'ticket' | 'place' | 'car' | 'snack' | 'bag' | 'ramen' | 'sneaker' | 'plant' | 'camera';
  tone: 'sage' | 'clay' | 'butter';
};
type ExerciseSet = { reps: number | null; weight: number | null };

export type ListKind = 'collection' | 'activity';
export type ItemDecision = 'favorite' | 'meh' | 'would_not_again';

export interface ListSummary {
  id: string;
  name: string;
  kind: ListKind;
  description: string;
  itemCount: number;
  logCount: number;
  rankedCount: number;
  favoriteCount: number;
  archived?: boolean;
  artwork?: CollectionArt | null;
  hasCoverPhoto: boolean;
  coverRevision?: number;
  updatedAt: number;
}

export interface ListDetail extends ListSummary {
  exerciseAliases?: ExerciseAlias[];
  exerciseAliasRevision?: number;
  workspace?: import('./workspace').CollectionWorkspace;
  rankedIds: string[];
  rankRevision: number;
}

export interface Item {
  context?: import('./item-context').ItemContext;
  contextRevision?: number;
  wantToTry?: boolean;
  tried?: boolean;
  mergedIntoId?: string | null;
  mergedIds?: string[];
  revisitQueued?: boolean;
  id: string;
  listId: string;
  title: string;
  type: string;
  note: string;
  decision: ItemDecision | null;
  startedOn: string | null;
  endedOn: string | null;
  hasPhoto: boolean;
  createdAt: number;
  updatedAt: number;
  logCount: number;
  lastLoggedOn: string | null;
}

export interface WorkoutRoutine {
  targets?: RoutineTarget[];
  revision?: number;
  id: string;
  listId: string;
  title: string;
  exercises: string[];
  createdAt: number;
  updatedAt: number;
}

export interface WorkoutSession {
  targets?: RoutineTarget[];
  revision?: number;
  status?: 'active' | 'finished';
  skippedExercises?: string[];
  plannedExercises?: string[];
  id: string;
  listId: string;
  title: string;
  happenedOn: string;
  createdAt: number;
  updatedAt: number;
}

export interface Log {
  exercise?: boolean;
  measurements?: ActivityMeasurement[];
  context?: import('./visit-context').VisitContext;
  revision?: number;
  workoutId?: string | null;
  exerciseSets?: ExerciseSet[];
  weightUnit?: 'kg' | 'lb';
  id: string;
  listId: string;
  itemId: string | null;
  title: string;
  happenedOn: string;
  note: string;
  amount: number | null;
  unit: string;
  sets: number | null;
  reps: number | null;
  hasPhoto: boolean;
  createdAt: number;
  updatedAt: number;
}

export interface ShareSummary {
  id: string;
  title: string;
  createdAt: number;
  expiresAt: number;
  revokedAt: number | null;
}

export interface PublicShare {
  title: string;
  entries: { rank: number; title: string; type: string }[];
  createdAt: number;
}

interface RecentEntry {
  type?: string;
  detail?: string;
  visitCount?: number;
  note?: string;
  hasPhoto?: boolean;
  id: string;
  listId: string;
  listName: string;
  kind: ListKind;
  recordKind: 'item' | 'log';
  decision: ItemDecision | null;
  itemId: string | null;
  title: string;
  happenedOn: string | null;
  recordedAt: number;
  amount: number | null;
  unit: string;
  sets: number | null;
  reps: number | null;
}

export interface Overview {
  lists: ListSummary[];
  recent: RecentEntry[];
  ranked: RankedPick[];
  favorites: DecisionPick[];
  notAgain: DecisionPick[];
  lastTimes: LastTime[];
}

interface RankedPick {
  listId: string;
  listName: string;
  itemId: string;
  title: string;
  type: string;
  rank: number;
}

export interface ArchivePatterns {
  totalRecords: number;
  totalCollections: number;
  rankedItemCount: number;
  revisitCount: number;
  favoriteCount: number;
  notAgainCount: number;
  mehCount: number;
  mostReturned: {
    listId: string | null;
    itemId: string;
    listName: string;
    title: string;
    count: number;
  } | null;
  newestCollection: {
    id: string;
    name: string;
    itemCount: number;
  } | null;
  lastTouchedCollection: {
    id: string;
    name: string;
    itemCount: number;
  } | null;
  mostKeptCollection: {
    id: string;
    name: string;
    itemCount: number;
  } | null;
}

interface LastTime {
  id: string;
  listId: string;
  listName: string;
  title: string;
  happenedOn: string;
}

interface DecisionPick {
  listId: string;
  listName: string;
  itemId: string;
  title: string;
  type: string;
  decision: ItemDecision;
}

export interface SearchResult {
  date?: string;
  location?: string;
  hasPhoto?: boolean;
  listArchived?: boolean;
  id: string;
  listId: string;
  listName: string;
  kind: 'list' | 'item' | 'log' | 'inbox';
  itemId: string | null;
  title: string;
  detail: string;
  matches?: { detail?: string; note?: string };
  decision?: ItemDecision | null;
  visitReaction?: boolean;
  visitId?: string;
  wantToTry?: boolean;
}

export interface TrashEntry {
  id: string;
  kind: 'list' | 'item' | 'log' | 'inbox' | 'visit';
  title: string;
  listId: string;
  listName: string;
  trashedAt: number;
  expiresAt: number;
}
