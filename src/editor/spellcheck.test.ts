import { describe, expect, it } from 'vitest';
import { shouldCreateSpellchecker } from './spellcheck';

describe('shouldCreateSpellchecker', () => {
  it('skips empty and English punctuation-only documents', () => {
    expect(shouldCreateSpellchecker('', 'en')).toBe(false);
    expect(shouldCreateSpellchecker('  \n\n  ', 'en')).toBe(false);
    expect(shouldCreateSpellchecker('--- 123 !!!', 'en')).toBe(false);
  });

  it('skips pure Chinese documents for the bundled English dictionary', () => {
    expect(shouldCreateSpellchecker('这是一份只包含中文的技术文档。', 'en')).toBe(false);
  });

  it('loads when Latin words are present', () => {
    expect(shouldCreateSpellchecker('This sentence has a misspeled word.', 'en')).toBe(true);
    expect(shouldCreateSpellchecker('中文 mixed with Inkstone', 'en')).toBe(true);
  });

  it('keeps custom dictionaries available for letter-based text', () => {
    expect(shouldCreateSpellchecker('这是一份中文文档', 'custom-zh')).toBe(true);
  });
});