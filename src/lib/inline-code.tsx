import type { ReactNode } from 'react';

const CODE_SPAN = /`([^`]+)`/g;

/** Turns the inline code in a one-line Markdown description into `<code>`. Every other character stays text, which React escapes. */
export function renderInlineCode(text: string): ReactNode[] {
  const nodes: ReactNode[] = [];
  let end = 0;
  for (const match of text.matchAll(CODE_SPAN)) {
    if (match.index > end) nodes.push(text.slice(end, match.index));
    nodes.push(<code key={match.index}>{match[1]}</code>);
    end = match.index + match[0].length;
  }
  if (end < text.length) nodes.push(text.slice(end));
  return nodes;
}
