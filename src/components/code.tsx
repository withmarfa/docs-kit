import { CodeBlock, Pre } from 'fumadocs-ui/components/codeblock';
import { buttonVariants } from 'fumadocs-ui/components/ui/button';
import { useCopyButton } from 'fumadocs-ui/utils/use-copy-button';
import { Check, Copy } from 'lucide-react';
import {
  Children,
  createContext,
  createElement,
  isValidElement,
  useRef,
  useState,
  type ComponentProps,
  type ReactElement,
  type ReactNode,
} from 'react';
import { cn } from '../lib/cn';
import { statusLabel, statusTone } from '../lib/http-status';

/** Lines above which a code block or terminal body folds to its first lines. */
export const FOLD_AT = 24;

/** True inside a code tab set, where the tabs are the block's header row. */
export const InCodeTabs = createContext(false);

type Props = { className?: string; children?: ReactNode; dangerouslySetInnerHTML?: { __html: string } };

/** The lines in a highlighted block, counted from Shiki's `span.line`s, so it works on the server before anything is measured. An MDX page's block holds them as HTML. */
export function countLines(pre: ReactNode): number {
  if (!isValidElement<Props>(pre)) return 0;
  const code = Children.toArray(pre.props.children).find(isValidElement) as ReactElement<Props> | undefined;
  const html = code?.props.dangerouslySetInnerHTML?.__html;
  if (html !== undefined) return html.match(/<span class="line[ "]/g)?.length ?? 0;
  return Children.toArray(code?.props.children).filter(
    (child) => isValidElement<Props>(child) && child.props.className?.split(' ').includes('line'),
  ).length;
}

type BlockProps = Omit<ComponentProps<'pre'>, 'title'> & {
  title?: string;
  note?: string;
  status?: string | number;
  allowCopy?: boolean | string;
  icon?: unknown;
};

const NO_TITLE = <></>;

function Status({ code }: { code: string }) {
  const tone = statusTone(code);
  return (
    <span className="docs-kit-code-status" data-tone={tone}>
      {statusLabel(code)}
    </span>
  );
}

// Reads the block's first `pre`, as Fumadocs does, so a terminal's output is left out, and writes `.nd-copy-ignore` spans as line breaks.
function CopyCode() {
  const button = useRef<HTMLButtonElement>(null);
  const [checked, onClick] = useCopyButton(() => {
    const pre = button.current?.closest('figure')?.getElementsByTagName('pre').item(0);
    if (!pre) return;
    const clone = pre.cloneNode(true) as HTMLElement;
    clone.querySelectorAll('.nd-copy-ignore').forEach((node) => node.replaceWith('\n'));
    return navigator.clipboard.writeText(clone.textContent ?? '');
  });
  return (
    <button
      ref={button}
      type="button"
      data-checked={checked || undefined}
      aria-live="polite"
      className={buttonVariants({
        size: 'icon-xs',
        className: 'hover:text-fd-accent-foreground data-checked:text-fd-accent-foreground',
      })}
      onClick={onClick}
    >
      {checked ? <Check /> : <Copy />}
      <span className="sr-only">{checked ? 'Copied text' : 'Copy text'}</span>
    </button>
  );
}

// Fumadocs calls this where it draws its Copy button, so the extras share the row, and it stands in for the button itself.
function actions(note: string | undefined, status: string | undefined) {
  return function Actions({ className, children }: ComponentProps<'div'>) {
    return (
      <>
        {note ? <span className="docs-kit-code-note">{note}</span> : null}
        {status ? <Status code={status} /> : null}
        <div className={cn('empty:hidden', className)}>{children ? <CopyCode /> : null}</div>
      </>
    );
  };
}

/** The `pre` of every Markdown code block, folded past `FOLD_AT` lines. The fold hides lines from view only: Copy and the Markdown copy take them all. */
export function FoldingCodeBlock({ title, note, status, icon: _icon, ...props }: BlockProps) {
  return (
    <CodeBlockCard
      lines={countLines(createElement('pre', props))}
      title={title}
      note={note}
      status={status === undefined ? undefined : String(status)}
      block={props as ComponentProps<typeof CodeBlock>}
    >
      <Pre>{props.children}</Pre>
    </CodeBlockCard>
  );
}

function CodeBlockCard({
  lines,
  title,
  note,
  status,
  block,
  children,
}: {
  lines: number;
  title?: string;
  note?: string;
  status?: string;
  block: ComponentProps<typeof CodeBlock>;
  children: ReactNode;
}) {
  return (
    <InCodeTabs.Consumer>
      {(inTabs) => {
        const header = !inTabs && Boolean(title || note || status);
        const card = (
          <CodeBlock
            {...block}
            title={header ? title || NO_TITLE : undefined}
            Actions={actions(header ? note : undefined, header ? status : undefined)}
          >
            {children}
          </CodeBlock>
        );
        return lines > FOLD_AT ? (
          <Fold lines={lines} inTabs={inTabs}>
            {card}
          </Fold>
        ) : (
          card
        );
      }}
    </InCodeTabs.Consumer>
  );
}

function Fold({ lines, inTabs, children }: { lines: number; inTabs: boolean; children: ReactNode }) {
  const [open, setOpen] = useState(false);
  return (
    <div className="docs-kit-fold" data-in-tabs={inTabs || undefined} data-open={open || undefined}>
      {children}
      <button type="button" className="docs-kit-fold-button" aria-expanded={open} onClick={() => setOpen(!open)}>
        {open ? 'Show less' : `Show all ${lines} lines`}
      </button>
    </div>
  );
}

function findBlock(node: ReactNode): ReactElement<BlockProps> | undefined {
  if (!isValidElement<{ children?: ReactNode }>(node)) return undefined;
  if (node.type === FoldingCodeBlock) return node as ReactElement<BlockProps>;
  for (const child of Children.toArray(node.props.children)) {
    const found = findBlock(child);
    if (found) return found;
  }
  return undefined;
}

/** A command and its output as one block, written in MDX as two fenced blocks inside `<Terminal>`. Copy takes the command only. */
export function Terminal({ children }: { children: ReactNode }) {
  const [command, output] = Children.toArray(children).filter(isValidElement);
  const first = findBlock(command);
  const second = findBlock(output);
  if (!first || !second) return <>{children}</>;
  const { title: _title, note: _note, status: _status, icon: _icon, ...block } = first.props;
  return (
    <CodeBlockCard
      lines={countLines(createElement('pre', first.props)) + countLines(createElement('pre', second.props))}
      title="Terminal"
      block={{ ...block, className: cn(block.className, 'docs-kit-terminal') } as ComponentProps<typeof CodeBlock>}
    >
      <Pre>{first.props.children}</Pre>
      <Pre className="docs-kit-terminal-output">{second.props.children}</Pre>
    </CodeBlockCard>
  );
}
