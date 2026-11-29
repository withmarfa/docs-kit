import { Step as BaseStep, Steps as BaseSteps } from 'fumadocs-ui/components/steps';
import defaultMdxComponents from 'fumadocs-ui/mdx';
import {
  Children,
  isValidElement,
  useCallback,
  useEffect,
  useLayoutEffect,
  useRef,
  useState,
  type ReactElement,
  type ReactNode,
} from 'react';
import { flushSync } from 'react-dom';
import { ChevronLeft, ChevronRight } from 'lucide-react';

export const Step = BaseStep;

/**
 * Fumadocs' Steps, numbering a `<Step>` or a `###` heading written straight
 * inside it (the styles number each such heading, and the content up to the
 * next one belongs to it). With `paged`, one step at a time in a card: a step
 * indicator and Previous and Next buttons in a row that stays put, the step,
 * and a button to the next one. Every step stays in the page, hidden with
 * `hidden="until-found"`, so the browser's find and a link to a heading inside
 * one still reach it, print and a page without script show them all, and the
 * Markdown copy keeps them all.
 */
export function Steps({ paged, children }: { paged?: boolean; children: ReactNode }) {
  if (!paged) return <BaseSteps>{children}</BaseSteps>;
  return <PagedSteps>{children}</PagedSteps>;
}

type WithChildren = { children?: ReactNode };

/** One page of a paged `Steps`: the step's name and what it shows. */
type PagedStep = { title: string; content: ReactNode };

/** The text of a node. */
function textOf(node: ReactNode): string {
  if (typeof node === 'string' || typeof node === 'number') return String(node);
  if (Array.isArray(node)) return node.map(textOf).join('');
  if (isValidElement<WithChildren>(node)) return textOf(node.props.children);
  return '';
}

/** A `###` heading written in Markdown: the plain element, or the one Fumadocs maps it to. */
const isStepHeading = (node: ReactNode) =>
  isValidElement(node) && (node.type === 'h3' || node.type === defaultMdxComponents.h3);

/**
 * The steps of a paged `Steps`. A `<Step>` is one step, named by its first
 * element, which is its heading. Without any `<Step>`, each `###` heading
 * starts a step that runs to the next one, and what comes before the first
 * heading goes with the first step.
 */
function pagedSteps(children: ReactNode): PagedStep[] {
  const nodes = Children.toArray(children);
  const elements = nodes.filter(isValidElement) as ReactElement<WithChildren>[];
  if (elements.some((element) => element.type === Step) || !elements.some(isStepHeading)) {
    return elements.map((step) => ({
      title: textOf(Children.toArray(step.props.children).find(isValidElement)).trim(),
      content: step.props.children,
    }));
  }
  const groups: { title: string; nodes: ReactNode[] }[] = [];
  let lead: ReactNode[] = [];
  for (const node of nodes) {
    if (isStepHeading(node)) {
      groups.push({ title: textOf(node).trim(), nodes: [...lead, node] });
      lead = [];
    } else if (groups.length > 0) {
      groups[groups.length - 1].nodes.push(node);
    } else {
      lead.push(node);
    }
  }
  return groups.map(({ title, nodes }) => ({ title, content: nodes }));
}

function PagedSteps({ children }: { children: ReactNode }) {
  const steps = pagedSteps(children);
  const titles = steps.map((step) => step.title);
  const [current, setCurrent] = useState(0);
  // Set when a link or a find opens a step, so the target can scroll into view once the step shows.
  const [reveal, setReveal] = useState<{ target: HTMLElement } | null>(null);
  const root = useRef<HTMLDivElement>(null);
  const body = useRef<HTMLDivElement>(null);
  const panels = useRef<(HTMLDivElement | null)[]>([]);
  // The body's height before a move, to animate from, and whether focus follows the move.
  const before = useRef<number | null>(null);
  const focusStep = useRef(false);
  const last = steps.length - 1;

  useLayoutEffect(() => {
    // React writes `hidden` as a boolean, so the until-found value is set here.
    panels.current.forEach((panel, index) => {
      if (panel && index !== current) panel.setAttribute('hidden', 'until-found');
    });
    if (focusStep.current) panels.current[current]?.focus({ preventScroll: true });
    focusStep.current = false;

    const element = body.current;
    const from = before.current;
    before.current = null;
    if (!element || from === null) return;
    // A move made while the last one still runs would otherwise measure the animated height.
    element.getAnimations().forEach((animation) => animation.cancel());
    const to = element.offsetHeight;
    if (from === to || window.matchMedia('(prefers-reduced-motion: reduce)').matches) return;
    element.style.overflow = 'clip';
    element
      .animate([{ height: `${from}px` }, { height: `${to}px` }], { duration: 200, easing: 'cubic-bezier(0.2, 0, 0, 1)' })
      .finished.catch(() => {})
      .finally(() => {
        // A cancelled animation settles after its successor starts, which still needs the clip.
        if (element.getAnimations().length === 0) element.style.overflow = '';
      });
  }, [current]);

  // `scroll-margin-top` holds only when the browser did not scroll before the step showed.
  useLayoutEffect(() => {
    reveal?.target.scrollIntoView({ block: 'start' });
  }, [reveal]);

  // A find or a link that lands in a hidden step opens it.
  useEffect(() => {
    const cleanups = panels.current.map((panel, index) => {
      if (!panel) return () => {};
      // Chrome scrolls right after this event, so the step must show by then.
      const open = () => flushSync(() => setCurrent(index));
      panel.addEventListener('beforematch', open);
      return () => panel.removeEventListener('beforematch', open);
    });
    const fromHash = () => {
      let id = '';
      try {
        id = decodeURIComponent(window.location.hash.slice(1));
      } catch {
        // A hash such as #100% names no heading.
      }
      const target = id ? document.getElementById(id) : null;
      const index = target ? panels.current.findIndex((panel) => panel?.contains(target)) : -1;
      if (target && index >= 0) {
        setCurrent(index);
        setReveal({ target });
      }
    };
    fromHash();
    window.addEventListener('hashchange', fromHash);
    return () => {
      cleanups.forEach((cleanup) => cleanup());
      window.removeEventListener('hashchange', fromHash);
    };
  }, []);

  const go = useCallback(
    (index: number, fromBelow = false) => {
      if (index < 0 || index > last) return;
      before.current = body.current?.offsetHeight ?? null;
      focusStep.current = fromBelow;
      setCurrent(index);
      // Back to the card's top when the reader has scrolled past it, below the sticky header.
      const card = root.current;
      if (card && card.getBoundingClientRect().top < parseFloat(getComputedStyle(card).scrollMarginTop || '0')) {
        card.scrollIntoView({ block: 'start' });
      }
    },
    [last],
  );

  return (
    <div ref={root} className="docs-kit-paged">
      <div className="docs-kit-paged-head">
        <div className="docs-kit-paged-indicator" aria-hidden="true">
          {`${current + 1} of ${steps.length}`}
        </div>
        <span className="sr-only" aria-live="polite">
          {`Step ${current + 1} of ${steps.length}: ${titles[current]}`}
        </span>
        <button
          type="button"
          className="docs-kit-paged-arrow"
          aria-label="Previous step"
          aria-disabled={current === 0}
          onClick={() => go(current - 1)}
        >
          <ChevronLeft strokeWidth={1.75} aria-hidden="true" />
        </button>
        <button
          type="button"
          className="docs-kit-paged-arrow"
          aria-label="Next step"
          aria-disabled={current === last}
          onClick={() => go(current + 1)}
        >
          <ChevronRight strokeWidth={1.75} aria-hidden="true" />
        </button>
      </div>
      <div ref={body}>
        {steps.map((step, index) => (
          <div
            key={index}
            ref={(element) => {
              panels.current[index] = element;
            }}
            className="docs-kit-paged-step"
            hidden={index !== current}
            role="group"
            aria-label={titles[index] || undefined}
            tabIndex={-1}
          >
            {step.content}
          </div>
        ))}
        {current < last ? (
          <button type="button" className="docs-kit-paged-next" onClick={() => go(current + 1, true)}>
            Next: {titles[current + 1]}
            <ChevronRight strokeWidth={1.75} aria-hidden="true" />
          </button>
        ) : null}
      </div>
    </div>
  );
}
