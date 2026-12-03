/**
 * A rehype plugin that names each cell's column on the cell as `data-label`, for the phone layout that stacks a table into entries.
 * The first cell of a row is the entry's title and is never labelled. Short inline code gets `data-short`, so a name such as `invalid-argument` does not split at its hyphen.
 * In a table, long code gets a `<wbr>` at each separator and camelCase seam, which adds no character to a copy.
 * Stacking drops table semantics in some browsers, so every part also gets its ARIA role.
 */

export type HastNode = {
  type: string;
  tagName?: string;
  value?: string;
  properties?: Record<string, unknown>;
  children?: HastNode[];
};

function text(node: HastNode): string {
  if (node.type === 'text') return node.value ?? '';
  return (node.children ?? []).map(text).join('');
}

function elements(node: HastNode, tagName: string): HastNode[] {
  const found: HastNode[] = [];
  const visit = (current: HastNode) => {
    for (const child of current.children ?? []) {
      if (child.type !== 'element') continue;
      if (child.tagName === tagName) found.push(child);
      else if (child.tagName !== 'table') visit(child);
    }
  };
  visit(node);
  return found;
}

const roles: Record<string, string> = {
  table: 'table',
  thead: 'rowgroup',
  tbody: 'rowgroup',
  tfoot: 'rowgroup',
  tr: 'row',
  td: 'cell',
};

function giveRoles(table: HastNode): void {
  const visit = (node: HastNode, inHead: boolean) => {
    if (node.type !== 'element' || !node.tagName) return;
    const role = node.tagName === 'th' ? (inHead ? 'columnheader' : 'rowheader') : roles[node.tagName];
    if (role) node.properties = { ...node.properties, role };
    for (const child of node.children ?? []) {
      if (child.type === 'element' && child.tagName === 'table') continue;
      visit(child, inHead || node.tagName === 'thead');
    }
  };
  visit(table, false);
}

function markShortCode(tree: HastNode): void {
  const visit = (node: HastNode) => {
    for (const child of node.children ?? []) {
      if (child.type !== 'element') continue;
      if (child.tagName === 'pre') continue;
      if (child.tagName === 'code' && text(child).trim().length <= shortCodeLength) {
        child.properties = { ...child.properties, dataShort: '' };
      }
      visit(child);
    }
  };
  visit(tree);
}

const shortCodeLength = 24;
const separators = '_-./';

function breakOffsets(value: string): number[] {
  const offsets: number[] = [];
  for (let i = 1; i < value.length; i++) {
    const previous = value[i - 1]!;
    const next = value[i]!;
    const afterSeparator = separators.includes(previous) && !separators.includes(next);
    const beforeCapital = /[a-z0-9]/.test(previous) && /[A-Z]/.test(next);
    if (afterSeparator || beforeCapital) offsets.push(i);
  }
  return offsets;
}

function addBreaks(node: HastNode): void {
  const children: HastNode[] = [];
  for (const child of node.children ?? []) {
    if (child.type === 'text') {
      const value = child.value ?? '';
      let start = 0;
      for (const offset of breakOffsets(value)) {
        children.push({ type: 'text', value: value.slice(start, offset) });
        children.push({ type: 'element', tagName: 'wbr', properties: {}, children: [] });
        start = offset;
      }
      children.push({ type: 'text', value: value.slice(start) });
    } else {
      if (child.type === 'element') addBreaks(child);
      children.push(child);
    }
  }
  node.children = children;
}

function breakCodeInCells(table: HastNode): void {
  const visit = (node: HastNode, inCell: boolean) => {
    for (const child of node.children ?? []) {
      if (child.type !== 'element' || child.tagName === 'pre' || child.tagName === 'table') continue;
      if (inCell && child.tagName === 'code') {
        if (text(child).trim().length > shortCodeLength) addBreaks(child);
        continue;
      }
      visit(child, inCell || child.tagName === 'td' || child.tagName === 'th');
    }
  };
  visit(table, false);
}

export function labelTable(table: HastNode): void {
  giveRoles(table);
  breakCodeInCells(table);
  const [head] = elements(table, 'thead');
  const [headRow] = head ? elements(head, 'tr') : [];
  if (!headRow) return;
  const names = elements(headRow, 'th').map((cell) => text(cell).trim());
  for (const body of elements(table, 'tbody')) {
    for (const row of elements(body, 'tr')) {
      elements(row, 'td').forEach((cell, index) => {
        if (index === 0 || !names[index]) return;
        cell.properties = { ...cell.properties, dataLabel: names[index] };
      });
    }
  }
}

export function rehypeTableLabels() {
  return (tree: HastNode) => {
    markShortCode(tree);
    const visit = (node: HastNode) => {
      if (node.type === 'element' && node.tagName === 'table') labelTable(node);
      for (const child of node.children ?? []) visit(child);
    };
    visit(tree);
  };
}
