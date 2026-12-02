// Fumadocs prints its labels in title case, and the style guide asks for
// sentence case. A key is the label's English text followed by its context in
// brackets, as listed in `.translations/keys.json.js` in `fumadocs-ui`, and a value
// replaces the whole label. A site adds the labels of other Fumadocs packages
// it uses to this map.
export const translations: Record<string, string> = {
  'Back to Home(404 not found page)': 'Back to home',
  'Close Banner(banner)(aria-label)': 'Close banner',
  'Close Search(search dialog)(aria-label)': 'Close search',
  'Close Sidebar(aria-label)': 'Close sidebar',
  'Close Sidebar(sidebar)(aria-label)': 'Close sidebar',
  'Collapse Sidebar(sidebar)(aria-label)': 'Collapse sidebar',
  'Copied Anchor Link(heading anchor)(aria-label)': 'Copied anchor link',
  'Copied Link(accordion)(aria-label)': 'Copied link',
  'Copied Text(code block)(aria-label)': 'Copied text',
  'Copy Anchor Link(heading anchor)(aria-label)': 'Copy anchor link',
  'Copy Link(accordion)(aria-label)': 'Copy link',
  'Copy Text(code block)(aria-label)': 'Copy text',
  'Hide Sidebar(sidebar)': 'Hide sidebar',
  'Image Viewer(image zoom)(aria-label)': 'Image viewer',
  'Layout Tab(layout tab trigger)': 'Layout tab',
  'Next Image(image zoom)(aria-label)': 'Next image',
  'Next Page(pagination)': 'Next page',
  'No Headings(table of contents)': 'No headings',
  'Open Search(search trigger)(aria-label)': 'Open search',
  'Open Sidebar(sidebar)(aria-label)': 'Open sidebar',
  'Page Not Found(404 not found page)': 'Page not found',
  'Previous Image(image zoom)(aria-label)': 'Previous image',
  'Previous Page(pagination)': 'Previous page',
  'Show Sidebar(sidebar)': 'Show sidebar',
  'Skip to Content(skip link)': 'Skip to content',
  'Table of Contents(inline table of contents)': 'Table of contents',
  'Toggle Menu(home layout header)(aria-label)': 'Toggle menu',
  'Toggle Theme(theme switcher)(aria-label)': 'Toggle theme',
};
