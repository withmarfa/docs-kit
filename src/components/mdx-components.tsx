import defaultMdxComponents from 'fumadocs-ui/mdx';
import { Accordion, Accordions } from 'fumadocs-ui/components/accordion';
import { File, Files as BaseFiles, Folder } from 'fumadocs-ui/components/files';
import { Tab, Tabs } from 'fumadocs-ui/components/tabs';
import { TypeTable } from 'fumadocs-ui/components/type-table';
import type { MDXComponents } from 'mdx/types';
import type { ComponentProps } from 'react';
import { cn } from '../lib/cn';
import { Callout } from './callout';
import { Card, Cards } from './cards';
import { FoldingCodeBlock, Terminal } from './code';
import { CodeBlockTabs } from './code-tabs';
import { Step, Steps } from './steps';

// Fumadocs draws a file tree with a control's corner; this gives it the
// container corner and spacing that Cards, Callout and paged steps use.
function Files({ className, ...props }: ComponentProps<typeof BaseFiles>) {
  return <BaseFiles className={cn('my-6 rounded-xl', className)} {...props} />;
}

// Fumadocs' table wrapper, named so the stylesheet can ask how wide the column
// is, not the screen, when it decides to stack a table into entries.
function Table(props: ComponentProps<'table'>) {
  return (
    <div className="docs-kit-table relative my-6 overflow-auto prose-no-margin">
      <table {...props} />
    </div>
  );
}

/**
 * The components an MDX page can use without importing them. A site extends the
 * map with its own, which win over the kit's of the same name:
 *
 * ```tsx
 * export const getMDXComponents = (components?: MDXComponents) =>
 *   getDocsKitMDXComponents({ Changelog, ...components });
 * ```
 */
export function getDocsKitMDXComponents(components?: MDXComponents): MDXComponents {
  return {
    ...defaultMdxComponents,
    Callout,
    Card,
    CodeBlockTabs,
    Cards,
    Accordion,
    Accordions,
    File,
    Files,
    Folder,
    Step,
    Steps,
    Tab,
    Tabs,
    Terminal,
    table: Table,
    pre: FoldingCodeBlock,
    TypeTable,
    ...components,
  };
}
