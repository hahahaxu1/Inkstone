import { describe, expect, it } from 'vitest';
import { normalizeLanguage, translate } from './i18n';

describe('i18n', () => {
  it('normalizes unsupported languages to Simplified Chinese', () => {
    expect(normalizeLanguage('fr-FR')).toBe('zh-CN');
    expect(normalizeLanguage('en-US')).toBe('en-US');
  });

  it('interpolates variables', () => {
    expect(translate('zh-CN', 'status.chars', { count: 12 })).toContain('12');
    expect(translate('en-US', 'status.chars', { count: 12 })).toContain('12');
  });
});
