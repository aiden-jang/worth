import { BookOpen, CalendarDots, ChartBar } from '@phosphor-icons/react';
import { useQuery } from '@tanstack/react-query';
import { useSearchParams } from 'react-router';
import { api } from '../api';
import { usePageTitle } from '../hooks/usePageTitle';
import { PreferenceInsights } from '../components/PreferenceInsights';
import { RecallHeading, RecallTools } from '../components/RecallControls';
import { YearReviewPanel } from '../components/YearReviewPanel';
import { MemoryPage } from './MemoryPage';
import '../recall-insights.css';

export function PatternsPage() {
  usePageTitle('Look back');
  const [params, setParams] = useSearchParams();
  const year = params.get('view') === 'year';
  const insights = params.get('view') === 'insights';

  function changeView(value: 'memories' | 'insights' | 'year') {
    const next = new URLSearchParams(params);
    if (value === 'memories') next.delete('view');
    else next.set('view', value);
    setParams(next);
  }

  return (
    <main className="recall-page everyday-recall">
      <RecallHeading title="Look back" tools={<RecallTools />} />
      <nav className="tabs" aria-label="Look back views">
        <button type="button" aria-pressed={!insights && !year} onClick={() => changeView('memories')}>
          <BookOpen size={18} aria-hidden /> Memories
        </button>
        <button type="button" aria-pressed={insights} onClick={() => changeView('insights')}>
          <ChartBar size={18} aria-hidden /> Insights
        </button>
        <button type="button" aria-pressed={year} onClick={() => changeView('year')}>
          <CalendarDots size={18} aria-hidden /> Year in review
        </button>
      </nav>
      {year ? <YearReviewPanel /> : insights ? <Insights /> : <MemoryPage embedded />}
    </main>
  );
}

function Insights() {
  const patterns = useQuery({ queryKey: ['patterns'], queryFn: api.patterns });
  const lists = useQuery({ queryKey: ['lists'], queryFn: api.lists });
  return (
    <section aria-label="Insights" className="wi">
      {patterns.isPending && <p role="status">Reading your saved entries…</p>}
      {patterns.isError && (
        <p className="form-error" role="alert">
          Insights couldn’t load.{' '}
          <button type="button" className="outline" onClick={() => void patterns.refetch()}>
            Try again
          </button>
        </p>
      )}
      {patterns.data && <PreferenceInsights patterns={patterns.data} lists={lists.data?.lists ?? []} />}
      {lists.isError && (
        <p role="alert">
          Collections couldn’t load.{' '}
          <button type="button" className="outline" onClick={() => void lists.refetch()}>
            Try again
          </button>
        </p>
      )}
    </section>
  );
}
