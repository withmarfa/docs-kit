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
  /** The pages listed before anything is typed, as `[name, url]`. */
  links?: SearchLink[];
  /** The search route. Defaults to `/api/search`. */
  api?: string;
};

/** The search box, for `<RootProvider search={{ SearchDialog }}>`. It asks the route that `createSearch` answers. */
export function SearchDialog({ links = [], api, ...props }: SearchDialogProps) {
  const { search, setSearch, query } = useDocsSearch({ client: fetchClient({ api }) });
  const pages = useMemo(
    () => links.map(([name, url]) => ({ type: 'page' as const, id: name, content: name, url })),
    [links],
  );
  const typed = search.trim() !== '';
  // Nothing while the first answer is on its way, or "No results found" would flash.
  const items = query.data !== 'empty' ? query.data : typed ? null : pages;

  return (
    <Dialog search={search} onSearchChange={setSearch} isLoading={query.isLoading} {...props}>
      <SearchDialogOverlay />
      <SearchDialogContent>
        <SearchDialogHeader>
          <SearchDialogIcon />
          <SearchDialogInput />
          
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
