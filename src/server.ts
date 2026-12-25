export { prefersMarkdown } from './lib/accept';
export { createIndexBuilders } from './lib/docs-map';
export type { IndexOptions } from './lib/docs-map';
export {
  DEFAULT_SEARCH_LIMIT,
  MAX_SEARCH_LIMIT,
  MAX_SNIPPETS_PER_PAGE,
  createSearch,
  namesAnIdentifier,
  pathToSlugs,
  tokenizeSearchText,
  trimPassage,
} from './lib/search';
export type { PageSearchServer, Search, SearchHit, SearchPage, SearchRanking, SearchSource } from './lib/search';
export { sidebarLabelPlugin } from './lib/sidebar-label';
export { buildSitemap, robotsTxt, sitemapXml } from './lib/sitemap';
export { createSourceHelpers } from './lib/source';
export type { DocsSource, SourceHelpers, SourceHelpersOptions, SourcePage } from './lib/source';
export { compose, createWorkerHandler, markdownNegotiation, searchWarmup, staticAssets, trailingSlash } from './lib/worker';
export type { Assets, MarkdownPages, Next, SearchWarmupOptions, Stage, WorkerOptions } from './lib/worker';
