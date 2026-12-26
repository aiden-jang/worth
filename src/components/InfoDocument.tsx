import { ArrowUp, CaretDown, ListBullets } from '@phosphor-icons/react';
import { useState, Children, Fragment, cloneElement, isValidElement, type ReactNode } from 'react';

function documentNodes(children: ReactNode): ReactNode[] {
  return Children.toArray(children).flatMap((child) =>
    isValidElement<{ children?: ReactNode }>(child) && child.type === Fragment
      ? documentNodes(child.props.children)
      : [child],
  );
}

type Topic = { id: string; title: string };

function Contents({ title, sections }: { title: string; sections: Topic[] }) {
  const [filter, setFilter] = useState('');
  const term = filter.trim().toLowerCase();
  const matches = sections.filter((section) => section.title.toLowerCase().includes(term));
  return (
    <details className="info-contents">
      <summary>
        <ListBullets size={20} aria-hidden />
        <span>On this page</span>
        <CaretDown size={17} aria-hidden />
      </summary>
      {sections.length > 8 && (
        <input
          type="search"
          aria-label="Filter topics"
          placeholder="Filter topics"
          value={filter}
          onChange={(e) => setFilter(e.target.value)}
        />
      )}
      <nav aria-label={`${title.replace(/\.$/, '')} sections`}>
        {matches.map((section) => (
          <a key={section.id} href={`#${section.id}`}>
            {section.title}
          </a>
        ))}
        {!matches.length && <p role="status">No matching topics.</p>}
      </nav>
    </details>
  );
}

export function InfoDocument({
  title,
  context,
  children,
}: {
  title: string;
  context?: string;
  children: ReactNode;
}) {
  const sections: Topic[] = [];
  const content = documentNodes(children).map((child) => {
    if (!isValidElement<{ children?: ReactNode; id?: string }>(child) || child.type !== 'section')
      return child;
    const heading = Children.toArray(child.props.children).find(
      (node) => isValidElement(node) && node.type === 'h2',
    );
    if (!isValidElement<{ children: string }>(heading) || typeof heading.props.children !== 'string')
      return child;
    const title = heading.props.children;
    const id = `info-${title
      .toLowerCase()
      .replace(/[^a-z0-9]+/g, '-')
      .replace(/^-|-$/g, '')}`;
    sections.push({ id, title });
    return cloneElement(child, { id });
  });
  return (
    <div className="info-document" id="info-top">
      <header className="info-title">
        <h1>{title}</h1>
        {context && <p>{context}</p>}
      </header>
      {!!sections.length && <Contents key={title} sections={sections} title={title} />}
      <article className="info-content">
        {content}
        {!!sections.length && (
          <a className="info-top-link" href="#info-top">
            <ArrowUp size={18} aria-hidden /> Back to top
          </a>
        )}
      </article>
    </div>
  );
}
