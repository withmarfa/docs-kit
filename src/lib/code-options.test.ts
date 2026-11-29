import { describe, expect, it } from 'vitest';
import { codeOptions } from './code-options';

type Parse = NonNullable<ReturnType<typeof codeOptions>['parseMetaString']>;
const parse = (meta: string) => (codeOptions().parseMetaString as Parse)(meta, {} as never, {} as never);

describe('codeOptions', () => {
  it('loads the same languages on every build, and adds a site\'s own after them', () => {
    expect(codeOptions().langs).toEqual(['yaml', 'markdown', 'json']);
    expect(codeOptions({ langs: ['sql'] }).langs).toEqual(['yaml', 'markdown', 'json', 'sql']);
  });

  it('hands the note and the status on as props, and leaves the rest to Fumadocs', () => {
    expect(parse('title="Response" note="Server-sent events" status="200"')).toMatchObject({
      title: 'Response',
      note: 'Server-sent events',
      status: '200',
    });
  });

  it('gives no note or status to a block without them', () => {
    const props = parse('title="Run"');
    expect(props).toMatchObject({ title: 'Run' });
    expect(props).not.toHaveProperty('note');
    expect(props).not.toHaveProperty('status');
  });
});
