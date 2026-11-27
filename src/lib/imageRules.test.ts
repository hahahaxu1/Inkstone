import { describe, expect, it } from 'vitest';
import { DEFAULT_SETTINGS } from './types';
import { resolveImageStorageRule } from './imageRules';

describe('image storage rules', () => {
  it('uses preferences when front matter has no image rule', () => {
    expect(resolveImageStorageRule('# Note', { ...DEFAULT_SETTINGS, imageStorage: 'sameFolder' })).toEqual({
      storageMode: 'sameFolder',
      customFolder: null
    });
  });

  it('reads Typora-compatible image folders from front matter', () => {
    const markdown = '---\r\ntypora-copy-images-to: ./media\r\n---\r\n\r\n# Note';
    expect(resolveImageStorageRule(markdown, DEFAULT_SETTINGS)).toEqual({
      storageMode: 'custom',
      customFolder: './media'
    });
  });

  it('maps the current folder and assets shorthand', () => {
    expect(resolveImageStorageRule('---\nimage-folder: .\n---', DEFAULT_SETTINGS).storageMode).toBe('sameFolder');
    expect(resolveImageStorageRule('---\nimage-folder: assets\n---', DEFAULT_SETTINGS).storageMode).toBe('assets');
  });
});