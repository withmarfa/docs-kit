import {
  MarkdownCopyButton,
  ViewOptionsPopover,
} from 'fumadocs-ui/layouts/notebook/page';

// An empty string as the popover's children strips its default "Open" label. On a phone the label is clipped out of sight,
// not removed, so it stays for screen readers. Fumadocs swaps the label to "Copied Markdown" inside a polite live region.
export function PageActions({
  markdownUrl,
  githubUrl,
}: {
  markdownUrl: string;
  githubUrl?: string;
}) {
  return (
    // No `overflow-hidden`, which would clip the halves' focus rings, so each half rounds its own outer corners.
    <div className="inline-flex h-8 items-center rounded-md border bg-fd-card text-fd-foreground">
      <MarkdownCopyButton
        markdownUrl={markdownUrl}
        title="Copy Markdown"
        className="h-full gap-1.5 rounded-none rounded-l-[9px] border-0 bg-transparent px-3 text-[0.8125rem] font-medium hover:bg-fd-accent max-sm:w-[34px] max-sm:justify-start max-sm:gap-9 max-sm:overflow-hidden max-sm:whitespace-nowrap max-sm:[&_svg]:shrink-0 max-sm:px-2.5"
      />
      <div className="h-4 w-px shrink-0 bg-fd-border" aria-hidden />
      <ViewOptionsPopover
        markdownUrl={markdownUrl}
        githubUrl={githubUrl}
        aria-label="More options"
        className="h-full rounded-none rounded-r-[9px] border-0 bg-transparent px-2 text-fd-muted-foreground hover:bg-fd-accent hover:text-fd-foreground"
      >
        {''}
      </ViewOptionsPopover>
    </div>
  );
}
