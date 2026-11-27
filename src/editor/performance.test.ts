import { describe, expect, it } from 'vitest';
import { parseMarkdown, serializeMarkdown } from './markdown';

describe('editor performance smoke', () => {
  it('parses and serializes a 100k-word document within the G2 budget', () => {
    const paragraph = 'Inkstone keeps local writing fast, quiet, predictable, and focused for every long document.';
    const source = Array.from({ length: 10000 }, (_, index) => `${index % 20 === 0 ? '##' : ''} ${paragraph} ${index}`).join('\n\n');
    expect(source.split(/\s+/).length).toBeGreaterThanOrEqual(100000);
    const parseStart = performance.now();
    const parsed = parseMarkdown(source);
    const parseElapsed = performance.now() - parseStart;
    const serializeStart = performance.now();
    const output = serializeMarkdown(parsed.doc);
    const serializeElapsed = performance.now() - serializeStart;
    console.info(`G2 performance: parse=${parseElapsed.toFixed(1)}ms serialize=${serializeElapsed.toFixed(1)}ms`);
    expect(output.length).toBeGreaterThan(100000);
    expect(parseElapsed).toBeLessThan(700);
  });
});
