import { Sidebar, SidebarCollapseTrigger, SidebarProvider, SidebarTrigger, useSidebar } from 'fumadocs-ui/layouts/notebook/slots/sidebar';
import type { DocsSlots } from 'fumadocs-ui/layouts/notebook';
import { createElement } from 'react';
import { SectionList, type Section } from './section-nav';

// The notebook layout's sidebar with the site's sections at the top of its
// header, which is what the phone drawer shows. Fumadocs gives the sidebar a
// `banner` and a tab dropdown, but the dropdown lists the page tree's root
// folders, and a section need not be one (a playground, say), so the sections
// are drawn here from the site's own list.
//
// The desktop sidebar carries the list as well, below 1024px, where the top
// bar's pills are hidden. From 1024px the list hides, and `styles.css` hides
// the header around it when the list was all it held.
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
