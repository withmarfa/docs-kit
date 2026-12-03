import { Sidebar, SidebarCollapseTrigger, SidebarProvider, SidebarTrigger, useSidebar } from 'fumadocs-ui/layouts/notebook/slots/sidebar';
import type { DocsSlots } from 'fumadocs-ui/layouts/notebook';
import { createElement } from 'react';
import { SectionList, type Section } from './section-nav';

// Fumadocs' tab dropdown lists the page tree's root folders, and a section need not be one (a playground, say), so the sections are drawn from the site's own list.
export function sidebarWithSections(sections: Section[]): DocsSlots['sidebar'] {
  const Root: DocsSlots['sidebar']['root'] = ({ banner, ...props }) => (
    <Sidebar
      {...props}
      banner={
        <>
          <SectionList sections={sections} className="docs-kit-sections border-b pb-3 lg:hidden" />
          {typeof banner === 'function' ? createElement(banner, {}) : banner}
        </>
      }
    />
  );
  return { provider: SidebarProvider, root: Root, trigger: SidebarTrigger, collapseTrigger: SidebarCollapseTrigger, useSidebar };
}
