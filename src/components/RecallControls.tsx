import {
  ArrowLeft,
  ArrowUpRight,
  BookOpen,
  CalendarBlank,
  CaretDown,
  ClockCounterClockwise,
  MagnifyingGlass,
  X,
} from '@phosphor-icons/react';
import type { ReactNode, Ref } from 'react';
import { Link } from 'react-router';
import '../recall.css';

export function RecallHeading({
  title,
  back = false,
  tools,
}: {
  title: string;
  back?: boolean;
  tools?: ReactNode;
}) {
  return (
    <header className={back ? 'recall-heading recall-heading-back' : 'recall-heading'}>
      {back && (
        <Link to="/patterns" className="recall-back" aria-label="Back to Look back">
          <ArrowLeft size={17} aria-hidden="true" />
          Look back
        </Link>
      )}
      <h1>{title}.</h1>
      {tools}
    </header>
  );
}

export function RecallSearch({
  value,
  onChange,
  placeholder,
  label = placeholder,
  ref,
  maxLength,
}: {
  value: string;
  onChange: (value: string) => void;
  placeholder: string;
  label?: string;
  ref?: Ref<HTMLInputElement>;
  maxLength?: number;
}) {
  return (
    <div className="recall-search">
      <MagnifyingGlass size={21} aria-hidden="true" />
      <input
        ref={ref}
        type="search"
        aria-label={label}
        placeholder={placeholder}
        value={value}
        maxLength={maxLength}
        onChange={(e) => onChange(e.target.value)}
      />
      {value && (
        <button
          type="button"
          aria-label="Clear search"
          onClick={(e) => {
            e.currentTarget.parentElement?.querySelector('input')?.focus();
            onChange('');
          }}
        >
          <X size={18} aria-hidden="true" />
        </button>
      )}
    </div>
  );
}

const timelineTools = [
  ['/patterns/remember?mode=saved', 'All memories', ClockCounterClockwise],
  ['/patterns/calendar', 'Journal calendar', CalendarBlank],
  ['/patterns/look-back', 'Period summary', BookOpen],
] as const;

const otherTools = [
  {
    name: 'Organize',
    links: [
      ['/patterns/boards', 'Boards'],
      ['/patterns/connections', 'Connections'],
    ],
  },
  {
    name: 'Share & plan',
    links: [
      ['/spaces', 'Shared spaces & two-person choices'],
      ['/capsules', 'Time capsules'],
      ['/patterns/field-guide', 'Make a field guide'],
    ],
  },
] as const;

export function RecallTools() {
  return (
    <details data-menu className="recall-tools recall-more">
      <summary className="outline">
        More tools <CaretDown size={16} aria-hidden="true" />
      </summary>
      <div>
        {timelineTools.map(([to, name, Icon]) => (
          <Link key={to} to={to}>
            <Icon size={18} aria-hidden="true" />
            {name}
            <span className="sr-only"> →</span>
          </Link>
        ))}
        {otherTools.map(({ name, links }) => (
          <details key={name} className="extra-tools">
            <summary>
              {name}
              <CaretDown size={16} aria-hidden />
            </summary>
            {links.map(([to, label]) => (
              <Link key={to} to={to}>
                <ArrowUpRight size={18} aria-hidden />
                {label}
                <span className="sr-only"> →</span>
              </Link>
            ))}
          </details>
        ))}
      </div>
    </details>
  );
}
