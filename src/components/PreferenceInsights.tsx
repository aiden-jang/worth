import { useState } from 'react';
import { useQuery } from '@tanstack/react-query';
import { ArrowUpRight, CaretDown } from '@phosphor-icons/react';
import { Link } from 'react-router';
import { api } from '../api';
import { formatDate } from '../format';
import { decisionLabel } from '../shared/decisions';
import {
  memoryPhotoHref,
  memorySourceHref,
  type PreferenceGroup,
  type Preferences,
  type VisitChange,
} from '../shared/memories';
import type { ArchivePatterns, ListSummary } from '../shared/models';
import { preferenceKey, preferenceRecordsHref, summarizePreference } from '../shared/preference-summary';
import { requestAddEntry } from '../shared/quick-entry';
import { recordHref } from '../shared/record-links';
import { ArchiveIllustration } from './ArchiveIllustration';
import { CabinetEmptyState } from './CabinetEmptyState';
import { CallFace } from './PersonalCall';
import { PreferenceObservation } from './PreferenceObservation';
import { RecallCover } from './RecallCover';

export function PreferenceInsights({ patterns, lists }: { patterns: ArchivePatterns; lists: ListSummary[] }) {
  const [allGroups, setAllGroups] = useState(false);
  const hasRecords = patterns.totalRecords > 0;
  const query = useQuery({
    queryKey: ['patterns', 'preferences'],
    queryFn: api.preferences,
    enabled: hasRecords,
  });
  const groups = query.data?.groups ?? [];
  const pattern = groups.find((group) => {
    const { rated } = summarizePreference(group);
    return (
      group.basis === 'records' && group.kind !== 'collection' && rated >= 3 && group.favorite > rated / 2
    );
  });
  const byId = new Map(lists.map((list) => [list.id, list]));
  const change = query.data?.change;
  const returns = query.data?.returns.filter((row) => row.itemId !== change?.itemId) ?? [];
  const rediscover = query.data?.rediscover?.filter((row) => row.itemId !== change?.itemId) ?? [];
  return (
    <>
      {hasRecords && change && <ChangeStory key={change.itemId} change={change} />}
      {hasRecords ? (
        <section aria-labelledby="preference-heading">
          <div className="wi-intro spread">
            <h2 id="preference-heading" aria-label="Your calls.">
              Your calls
            </h2>
            {groups.length > 3 && (
              <button
                className="plain"
                type="button"
                aria-expanded={allGroups}
                aria-controls="wi-groups"
                aria-label={allGroups ? 'Show fewer groups' : `Show all ${groups.length} groups`}
                onClick={() => setAllGroups((value) => !value)}
              >
                {allGroups ? 'Show fewer' : `All ${groups.length} groups`} <CaretDown size={15} aria-hidden />
              </button>
            )}
          </div>
          {query.isPending && <p role="status">Reading your preferences…</p>}
          {query.isError && (
            <p role="alert">
              Preferences couldn’t load.{' '}
              <button type="button" className="outline" onClick={() => void query.refetch()}>
                Try again
              </button>
            </p>
          )}
          {query.data &&
            (groups.length ? (
              <>
                {pattern && (
                  <p className="wi-method">
                    <Link to={preferenceRecordsHref(pattern)}>
                      You marked {pattern.favorite} of {summarizePreference(pattern).rated} rated{' '}
                      {pattern.kind === 'label' ? 'items tagged' : 'items with the ' + pattern.kind} “
                      {pattern.name}” as Favorite in {pattern.listName}. See records →
                    </Link>
                  </p>
                )}
                <div className="wi-groups preference-grid" id="wi-groups">
                  {(allGroups ? groups : groups.slice(0, 3)).map((group) => (
                    <PreferenceCard key={preferenceKey(group)} group={group} list={byId.get(group.listId)} />
                  ))}
                </div>
                <p className="wi-method">
                  Only rated entries count. Overall calls go with saved things. Visit reactions belong to one
                  experience. Rankings stay separate.
                </p>
              </>
            ) : (
              <div className="wi-empty">
                <p>No calls to summarize yet. Browse what you saved.</p>
                <Link to="/patterns/remember?mode=saved">Browse saved things →</Link>
              </div>
            ))}
        </section>
      ) : (
        <CabinetEmptyState
          art={<ArchiveIllustration kind="memories" />}
          title="Too soon to tell."
          description="Your recorded calls and visits will appear here."
        >
          <button type="button" className="primary" onClick={() => requestAddEntry()}>
            Add a name
          </button>
        </CabinetEmptyState>
      )}
      <div className="wi-lower">
        {hasRecords && (returns.length > 0 || rediscover.length > 0) && (
          <ReturnHistory returns={returns} rediscover={rediscover} byId={byId} />
        )}
        <div>{hasRecords && <ArchiveTotals patterns={patterns} />}</div>
      </div>
    </>
  );
}

function ChangeStory({ change }: { change: VisitChange }) {
  const [failedPhoto, setFailedPhoto] = useState(false);
  const { history, split, visits, itemId, listId, title } = change;
  const source = (id: string) => ({
    kind: listId === null ? ('unfiled-visit' as const) : ('visit' as const),
    id,
    listId,
    itemId: listId === null && id === itemId ? null : itemId,
  });
  const first = history[0],
    last = history[history.length - 1];
  const start = first.date.slice(0, 4),
    end = last.date.slice(0, 4);
  const complete = visits === history.length;
  const numbers = ['zero', 'one', 'two', 'three', 'four', 'five', 'six', 'seven'];
  const before = decisionLabel(first.reaction);
  const after = decisionLabel(last.reaction);
  const initial = numbers[split],
    later = numbers[history.length - split];
  const description =
    complete && last.reaction === 'favorite'
      ? `You rated your first ${initial} visits ${before}. The next ${later} were all Favorites.`
      : `${complete ? 'You' : 'Looking at your last ' + numbers[history.length] + ' visits, you'} marked the first ${initial} visits “${before}” and the next ${later} “${after}”.`;
  return (
    <article className="visit-change">
      <div className="visit-change-top">
        {change.hasPhoto && !failedPhoto && (
          <img
            src={(listId ? '/api/items/' : '/api/inbox/') + itemId + '/photo'}
            alt=""
            onError={() => setFailedPhoto(true)}
          />
        )}
        <div>
          <p className="byline">A change of heart</p>
          <h2>
            <Link to={recordHref(listId, listId ? 'item' : 'inbox', itemId)}>{title}</Link>
          </h2>
          <p className="copy">{description}</p>
        </div>
        <div className="chart" aria-hidden="true">
          <p>
            Visit reactions <span>{start === end ? start : start + '–' + end}</span>
          </p>
          <div className="track">
            {history.map(({ date, reaction }, i) => (
              <span
                key={date}
                className={i < split ? 'old' : undefined}
                title={formatDate(date) + ' · ' + decisionLabel(reaction)}
              >
                <CallFace value={reaction} />
              </span>
            ))}
          </div>
          <div className="ends">
            {[first, last].map((day) => (
              <span key={day.date}>{formatDate(day.date).split(',')[0]}</span>
            ))}
          </div>
        </div>
      </div>
      {[history[split - 1], history[split]].some((v) => v.id && (v.note || v.hasPhoto)) && (
        <div className="turning-notes">
          {[history[split - 1], history[split]].map(
            (v) =>
              v.id && (
                <Link key={v.id} to={memorySourceHref(source(v.id))}>
                  {!!v.hasPhoto && <img loading="lazy" alt="" src={memoryPhotoHref(source(v.id))} />}
                  <span>
                    <span className="turning-date">
                      <CallFace value={v.reaction} />
                      {decisionLabel(v.reaction)} <time dateTime={v.date}>{formatDate(v.date)}</time>
                    </span>
                    {v.note && <span className="turning-copy">“{v.note}”</span>}
                  </span>
                  <ArrowUpRight size={17} aria-hidden />
                </Link>
              ),
          )}
        </div>
      )}
      <details>
        <summary>
          See {complete ? 'all' : 'last'} {history.length} visits <CaretDown aria-hidden />
        </summary>
        <div className="events">
          {history.map(({ date, reaction, id, note }) => (
            <div key={date}>
              {id ? (
                <Link to={memorySourceHref(source(id))}>
                  <time dateTime={date}>{formatDate(date)}</time>
                  {note && <small>{note}</small>}
                </Link>
              ) : (
                <time dateTime={date}>{formatDate(date)}</time>
              )}
              <span>
                <CallFace value={reaction} />
                {decisionLabel(reaction)}
              </span>
            </div>
          ))}
        </div>
      </details>
    </article>
  );
}

function PreferenceCard({ group, list }: { group: PreferenceGroup; list?: ListSummary }) {
  const { calls, rated, leading } = summarizePreference(group);
  const visit = group.basis === 'visits';
  const noun = visit ? (rated === 1 ? 'visit' : 'visits') : rated === 1 ? 'record' : 'records';
  const top = leading.length === 1 ? leading[0] : null;
  const note = [
    rated > 0 && rated < 3 && 'A small sample',
    group.unrated > 0 && `${group.unrated} without a ${visit ? 'reaction' : 'call'}`,
  ]
    .filter(Boolean)
    .join(' · ');
  return (
    <article>
      <header>
        <RecallCover className="wi-cover" list={list} listName={group.listName} listId={group.listId} />
        <div>
          <p className="muted">
            {group.kind !== 'collection' && `${group.listName} · `}
            {visit ? 'Visit reactions' : 'Overall calls'}
          </p>
          <h3>{group.kind === 'collection' ? group.listName : group.name}</h3>
        </div>
      </header>
      {rated > 0 ? (
        <>
          <p className="preference-observation sr-only">
            <PreferenceObservation group={group} />
          </p>
          <p className="wi-score" aria-hidden>
            {top ? (
              <>
                <span>{top.count}</span> of {rated}
              </>
            ) : (
              <>
                Tie <small> / {rated} rated</small>
              </>
            )}
          </p>
          <p className="wi-desc" aria-hidden>
            {top ? `${noun} marked ${top.label}` : `${leading.map((call) => call.label).join(' and ')} tied`}
          </p>
        </>
      ) : (
        <p className="preference-observation wi-unrated">
          {visit ? 'No reactions recorded yet.' : 'No calls recorded yet.'}
        </p>
      )}
      <CallCounts calls={calls} group={group} />
      <p className="wi-note">{note}</p>
      <Link className="spread" aria-label="See supporting records →" to={preferenceRecordsHref(group)}>
        See supporting records <ArrowUpRight size={18} aria-hidden />
      </Link>
    </article>
  );
}

function CallCounts({
  calls,
  group,
}: {
  calls: ReturnType<typeof summarizePreference>['calls'];
  group?: PreferenceGroup;
}) {
  return (
    <>
      <div className="wi-bar" aria-hidden>
        {calls.map(({ value, count }) => (
          <span key={value} hidden={!count} style={{ flex: count }} />
        ))}
      </div>
      <dl className={`wi-counts ${group ? 'preference-counts' : 'call-summary'}`}>
        {calls.map(({ value, label, count }) => (
          <div key={value}>
            <dt>
              <CallFace value={value} />
              {label}
            </dt>
            <dd>
              {group && count > 0 ? (
                <Link
                  to={preferenceRecordsHref(group) + '&call=' + value}
                  aria-label={`See ${count} marked ${label} in ${group.kind === 'collection' ? group.listName : group.name}`}
                >
                  {count} <ArrowUpRight size={14} aria-hidden />
                </Link>
              ) : (
                count
              )}
            </dd>
          </div>
        ))}
      </dl>
    </>
  );
}

function ReturnHistory({
  returns,
  rediscover,
  byId,
}: Pick<Preferences, 'returns' | 'rediscover'> & { byId: Map<string, ListSummary> }) {
  return (
    <div>
      {!!returns.length && (
        <section>
          <h2>Back for another</h2>
          {returns.map((record) => (
            <Link
              className="wi-return"
              key={record.itemId}
              to={recordHref(record.listId, record.listId ? 'item' : 'inbox', record.itemId)}
            >
              <RecallCover className="wi-cover" list={record.listId ? byId.get(record.listId) : null} />
              <span>
                <strong>{record.title}</strong>
                {record.visits} visits · {record.favorites} marked Favorite this time
              </span>
              <time dateTime={record.lastDate}>Last logged {formatDate(record.lastDate)}</time>
              <ArrowUpRight size={17} aria-hidden />
            </Link>
          ))}
        </section>
      )}
      {!!rediscover?.length && (
        <section>
          <h2>Still a Favorite</h2>
          <p className="muted">No visit logged in the last 90 days.</p>
          {rediscover.map((record) => (
            <Link
              className="wi-return"
              key={record.itemId}
              to={recordHref(record.listId, record.listId ? 'item' : 'inbox', record.itemId)}
            >
              <RecallCover className="wi-cover" list={record.listId ? byId.get(record.listId) : null} />
              <span>
                <strong>{record.title}</strong>Last logged{' '}
                <time dateTime={record.lastDate}>{formatDate(record.lastDate)}</time>
              </span>
              <ArrowUpRight size={17} aria-hidden />
            </Link>
          ))}
        </section>
      )}
    </div>
  );
}

function ArchiveTotals({ patterns }: { patterns: ArchivePatterns }) {
  const { calls } = summarizePreference({
    favorite: patterns.favoriteCount,
    meh: patterns.mehCount,
    notAgain: patterns.notAgainCount,
  });
  return (
    <details>
      <summary className="spread">
        Archive totals <CaretDown aria-hidden />
      </summary>
      <dl>
        <div className="spread">
          <dt>Saved records and visits</dt>
          <dd>{patterns.totalRecords}</dd>
        </div>
        <div className="spread">
          <dt>Ranked items</dt>
          <dd>{patterns.rankedItemCount}</dd>
        </div>
        <div className="spread">
          <dt>Dated experiences</dt>
          <dd>{patterns.revisitCount}</dd>
        </div>
      </dl>
      <h3 aria-label="Your overall calls.">Overall calls</h3>
      <CallCounts calls={calls} />
    </details>
  );
}
