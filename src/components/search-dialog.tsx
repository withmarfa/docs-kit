import { useDocsSearch } from 'fumadocs-core/search/client';
import { fetchClient } from 'fumadocs-core/search/client/fetch';
import {
  SearchDialog as Dialog,
  SearchDialogClose,
  SearchDialogContent,
  SearchDialogHeader,
  SearchDialogIcon,
  SearchDialogInput,
  SearchDialogList,
  SearchDialogListItem,
  SearchDialogOverlay,
} from 'fumadocs-ui/components/dialog/search';
import type { SearchLink, SharedProps } from 'fumadocs-ui/contexts/search';
import { useMemo } from 'react';

export type SearchDialogProps = SharedProps & {
  /** The pages the box lists before anything is typed, as Fumadocs's `links` option gives them: `[name, url]`. */
  links?: SearchLink[];
  /** The search route. Defaults to `/api/search`. */
  api?: string;
};

/**
 * The search box, for `<RootProvider search={{ SearchDialog }}>`. It asks the
 * route that `createSearch` answers and shows what it gets on one line each:
 * the page's title, then at most three matches under it. Before anything is
 * typed it lists the pages in `links`, or says what to type.
 */
export function SearchDialog({ links = [], api, ...props }: SearchDialogProps) {
  const { search, setSearch, query } = useDocsSearch({ client: fetchClient({ api }) });
  const pages = useMemo(
    () => links.map(([name, url]) => ({ type: 'page' as const, id: name, content: name, url })),
    [links],
  );
  const typed = search.trim() !== '';
  // While the first answer for a typed query is on its way, show nothing: an
  // empty list would flash "No results found".
  const items = query.data !== 'empty' ? query.data : typed ? null : pages;

  return (
    <Dialog search={search} onSearchChange={setSearch} isLoading={query.isLoading} {...props}>
      <SearchDialogOverlay />
      <SearchDialogContent>
        <SearchDialogHeader>
          <SearchDialogIcon />
          <SearchDialogInput />
          {/* A phone has no Escape key, so there the chip is a plain word. "Close" is part of the button's name, "Close search". */}
          <SearchDialogClose className="max-md:border-transparent max-md:bg-transparent max-md:font-sans max-md:text-sm max-md:text-fd-foreground">
            <span className="max-md:hidden">ESC</span>
            <span className="md:hidden">Close</span>
          </SearchDialogClose>
        </SearchDialogHeader>
        <SearchDialogList
          items={items}
          Empty={() => (
            <div role="status" className="docs-kit-search-empty">
              {typed ? 'No results found' : 'Type to search the docs'}
            </div>
          )}
          Item={(item) => <SearchDialogListItem {...item} className="docs-kit-search-item" />}
        />
      </SearchDialogContent>
    </Dialog>
  );
}
