import { useState } from 'react';
import { useQuery } from '@tanstack/react-query';
import { Link, useSearchParams } from 'react-router';
import { ArrowUpRight, CaretDown } from '@phosphor-icons/react';
import { api } from '../api';
import { memorySourceHref, memoryPhotoHref } from '../shared/memories';
import { useReturnFocus } from '../hooks/useReturnFocus';
import { recordHref } from '../shared/record-links';
import type { ReviewCounts, YearReview } from '../shared/year-review';
import '../year-review.css';

function timeline(period: string, mode: 'saved' | 'visits', favorite = false) {
  const annual = period.length === 4;
  const from = annual ? period + '-01-01' : period + '-01';
  const end = new Date(from + 'T00:00:00Z');
  end.setUTCMonth(end.getUTCMonth() + (annual ? 12 : 1), 0);
  const params = new URLSearchParams({ mode, from, to: end.toISOString().slice(0, 10) });
  if (favorite) params.set('call', 'favorite');
  return '/patterns/remember?' + params;
}

function count(value: number, label: string) {
  return `${value} ${label}${value === 1 ? '' : 's'}`;
}

// Pass only the public fields into the renderer. The preview and download use the same bytes.
function shareCard(year: string, { saved, favorites, visits }: ReviewCounts) {
  const canvas = document.createElement('canvas');
  canvas.width = 1080;
  canvas.height = 1080;
  const ctx = canvas.getContext('2d');
  if (!ctx) throw new Error('No drawing context');
  ctx.fillStyle = '#eae5d5';
  ctx.fillRect(0, 0, 1080, 1080);
  ctx.fillStyle = '#181915';
  ctx.font = '600 54px "DM Sans", sans-serif';
  ctx.fillText('worth', 80, 130);
  ctx.font = '500 118px "DM Sans", sans-serif';
  ctx.fillText(year + ' in Worth.', 80, 355, 920);
  const rows = [
    ['Saved', saved],
    ['Favorites', favorites],
    ['Visits', visits],
  ] as const;
  rows.forEach(([label, value], i) => {
    const y = 530 + i * 180;
    ctx.fillStyle = '#b7b3a5';
    ctx.fillRect(80, y - 85, 920, 2);
    ctx.fillStyle = '#181915';
    ctx.textAlign = 'left';
    ctx.font = '500 48px "DM Sans", sans-serif';
    ctx.fillText(label, 80, y + 26);
    ctx.textAlign = 'right';
    ctx.font = '500 92px "DM Sans", sans-serif';
    ctx.fillText(String(value), 1000, y + 26, 530);
  });
  return canvas.toDataURL('image/png');
}

export function YearReviewPanel() {
  const [params, setParams] = useSearchParams();
  const current = new Date().toISOString().slice(0, 4);
  const requested = params.get('year') ?? '';
  const year = /^\d{4}$/.test(requested) ? requested : current;
  const query = useQuery({
    queryKey: ['patterns', 'year-review', year],
    queryFn: ({ signal }) => api.yearReview(year, signal),
  });
  const review = query.data;
  const years = [...new Set([year, current, ...(review?.years ?? [])])].sort().reverse();
  const [preview, setPreview] = useState<{ key: string; image: string } | null>(null);
  const key = JSON.stringify([year, review?.saved, review?.favorites, review?.visits]);
  const showing = preview?.key === key;
  const empty = review && !review.visits && !review.saved;
  function toggle() {
    if (!review || showing) {
      setPreview(null);
      return;
    }
    const { saved, visits, favorites } = review;
    try {
      setPreview({ key, image: shareCard(year, { saved, visits, favorites }) });
    } catch {
      setPreview({ key, image: '' });
    }
  }
  return (
    <section className="year-review" aria-label="Year in review">
      <div className="year-controls">
        <select
          id="review-year"
          aria-label="Review year"
          value={year}
          onChange={(event) => {
            const next = new URLSearchParams(params);
            next.set('year', event.target.value);
            setPreview(null);
            setParams(next);
          }}
        >
          {years.map((value) => (
            <option key={value}>{value}</option>
          ))}
        </select>
        {review && !empty && (
          <>
            {!showing && (
              <span className="year-private">Share preview includes only the year and totals.</span>
            )}
            <button aria-expanded={showing} onClick={toggle}>
              {showing ? 'Close preview' : 'Preview share'}
            </button>
          </>
        )}
      </div>
      {query.isPending && <p role="status">Reading your journal…</p>}
      {query.isError && (
        <p role="alert">
          This year couldn’t load. <button onClick={() => void query.refetch()}>Try again</button>
        </p>
      )}
      {empty && (
        <p role="status">
          No saves or visits in {year}.{years.length > 1 ? ' Choose another year.' : ''}
        </p>
      )}
      {review &&
        !empty &&
        (showing ? (
          <section aria-label="Share preview" className="year-preview">
            {preview.image ? (
              <>
                <img
                  src={preview.image}
                  alt={`${year} in Worth. ${review.saved} saved, ${count(review.favorites, 'favorite')}, ${count(review.visits, 'visit')}.`}
                />
                <p>Only the year and totals appear on this card. Nothing has been posted.</p>
                <a className="button button-accent" download={`worth-${year}.png`} href={preview.image}>
                  Download PNG
                </a>
              </>
            ) : (
              <p role="alert">Couldn’t make the image. Close the preview and try again.</p>
            )}
          </section>
        ) : (
          <ReviewSlip key={year} review={review} />
        ))}
    </section>
  );
}

function MonthIndex({ months, year }: Pick<YearReview, 'months' | 'year'>) {
  const peak = Math.max(...months.map((row) => row.saved + row.visits));
  if (!peak) return null;
  const entries = new Map(months.map((row) => [row.month, row]));
  function reveal(month: string) {
    const row = document.getElementById('month-' + month);
    if (!row) return;
    const details = row.closest('details');
    if (details) details.open = true;
    row.focus({ preventScroll: true });
    row.scrollIntoView({ block: 'center' });
  }
  return (
    <div className="month-index" role="group" aria-label="Jump to month">
      <p>Saves and visits</p>
      <div>
        {Array.from({ length: 12 }, (_, i) => {
          const month = year + '-' + String(i + 1).padStart(2, '0');
          const name = new Date(month + '-01T00:00:00Z').toLocaleDateString('en-US', {
            month: 'long',
            timeZone: 'UTC',
          });
          const { saved, visits } = entries.get(month) ?? { saved: 0, visits: 0 };
          const total = saved + visits;
          const label = `${name}, ${saved} saved, ${count(visits, 'visit')}`;
          return (
            <button
              type="button"
              key={month}
              disabled={!total}
              onClick={() => reveal(month)}
              title={label}
              aria-label={label}
            >
              <span style={{ height: total ? Math.max(3, (42 * total) / peak) : 2 }} />
              {name.slice(0, 3)}
            </button>
          );
        })}
      </div>
    </div>
  );
}
function ReviewSlip({ review }: { review: YearReview }) {
  const { year, saved, favorites, visits, mostVisited, finds, months } = review;
  const [failed, setFailed] = useState<string[]>([]);
  const rememberOpener = useReturnFocus(true, undefined, 'review-year');
  const source = (key: string) => ({ id: `review-${year}-${key}`, onClick: rememberOpener });
  const available = (src?: string | null) => (src && !failed.includes(src) ? src : null);
  const hero = available(mostVisited?.photo);
  const illustrated =
    !!hero ||
    finds.some((find) => available(find.photo)) ||
    months.some(({ highlight }) => highlight?.hasPhoto && available(memoryPhotoHref(highlight)));
  const image = (src: string, lazy = false) => (
    <img
      loading={lazy ? 'lazy' : undefined}
      src={src}
      alt=""
      onError={() => setFailed((prev) => [...prev, src])}
    />
  );
  const opening = (
    <>
      <h2>{year} in Worth.</h2>
      <div className="year-totals">
        <Link {...source('saved')} to={timeline(year, 'saved')}>
          {saved} saved
        </Link>{' '}
        ·{' '}
        <Link {...source('favorites')} to={timeline(year, 'saved', true)}>
          {count(favorites, 'favorite')}
        </Link>{' '}
        ·{' '}
        <Link {...source('visits')} to={timeline(year, 'visits')}>
          {count(visits, 'visit')}
        </Link>
      </div>

      {mostVisited && (
        <div className={illustrated ? 'repeat' : 'year-row'}>
          <h3 className="kicker">Most revisited</h3>
          <Link
            {...source('repeat-' + mostVisited.id)}
            state={{ returnToJournal: true }}
            to={recordHref(mostVisited.listId, mostVisited.listId ? 'item' : 'inbox', mostVisited.id)}
          >
            {mostVisited.title}
            {!illustrated && ' · ' + count(mostVisited.visits, 'visit')}{' '}
            <ArrowUpRight size={illustrated ? 22 : 16} aria-hidden />
          </Link>
          {illustrated && <p>{count(mostVisited.visits, 'visit')}</p>}
        </div>
      )}
    </>
  );
  const breakdown = months.map(({ month, saved, visits, highlight }) => {
    const photo = highlight?.hasPhoto && available(memoryPhotoHref(highlight));
    const name = new Date(month + '-01T00:00:00Z').toLocaleDateString('en-US', {
      month: 'long',
      timeZone: 'UTC',
    });
    return (
      <div
        tabIndex={-1}
        id={'month-' + month}
        className={highlight ? 'year-row has-moment' : 'year-row'}
        key={month}
      >
        <h3>{name}</h3>
        {highlight && (
          <Link
            {...source(month + '-highlight-' + highlight.id)}
            state={{ returnToJournal: true }}
            className="private-entry"
            to={memorySourceHref(highlight)}
          >
            {photo && image(photo, true)}
            <span>
              <strong>
                {highlight.title} <ArrowUpRight size={15} aria-hidden />
              </strong>
              <small>
                <time dateTime={highlight.date}>
                  {new Date(highlight.date + 'T00:00:00Z').toLocaleDateString('en-US', {
                    month: 'short',
                    day: 'numeric',
                    timeZone: 'UTC',
                  })}
                </time>
                {highlight.note && ' · ' + highlight.note}
              </small>
            </span>
          </Link>
        )}
        <div>
          {!!saved && (
            <Link
              aria-label={`${name} · ${saved} saved`}
              {...source(month + '-saved')}
              to={timeline(month, 'saved')}
            >
              {saved} saved ↗
            </Link>
          )}
          {!!visits && (
            <Link
              aria-label={`${name} · ${count(visits, 'visit')}`}
              {...source(month + '-visits')}
              to={timeline(month, 'visits')}
            >
              {count(visits, 'visit')} ↗
            </Link>
          )}
        </div>
      </div>
    );
  });
  return (
    <>
      <article className={illustrated ? 'year-slip year-photos' : 'year-slip'}>
        {illustrated ? (
          <div className="opening">
            <div className="lead">{opening}</div>
            {hero && <div className="hero-shot">{image(hero)}</div>}
          </div>
        ) : (
          opening
        )}
        {!!finds.length && (
          <div className={illustrated ? 'find-strip' : 'year-row'}>
            <h3>Favorite finds</h3>
            <div className={illustrated ? 'finds' : undefined}>
              {finds.map((find) => {
                const src = available(find.photo);
                return (
                  <Link
                    key={find.id}
                    {...source('find-' + find.id)}
                    state={{ returnToJournal: true }}
                    to={recordHref(find.listId, find.listId ? 'item' : 'inbox', find.id)}
                  >
                    {src && image(src)}
                    <span>
                      {find.title} <ArrowUpRight size={16} aria-hidden />
                    </span>
                  </Link>
                );
              })}
            </div>
          </div>
        )}
        <MonthIndex year={year} months={months} />
        {illustrated && months.length > 0 ? (
          <details className="months">
            <summary>
              Month by month <CaretDown aria-hidden />
            </summary>
            {breakdown}
          </details>
        ) : (
          breakdown
        )}
      </article>
      <p className="year-method">
        Saves use the first save date in UTC. Favorites reflect your current calls on those saves. Visits use
        the dates you logged. Archived collections stay out of this review.
      </p>
    </>
  );
}
