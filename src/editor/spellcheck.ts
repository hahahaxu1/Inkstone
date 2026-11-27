import type { NSpell } from 'nspell';
import { api } from '../lib/tauri';
import { Decoration, DecorationSet } from 'prosemirror-view';
import type { Node as PMNode } from 'prosemirror-model';
import { Plugin, PluginKey } from 'prosemirror-state';
import type { EditorState, Transaction } from 'prosemirror-state';

const skippedParents = new Set(['code_block', 'math_block', 'diagram_block', 'html_block', 'front_matter']);
const latinWordPattern = /[A-Za-z][A-Za-z'’-]+/;
const letterWordPattern = /[\p{L}][\p{L}'’-]+/u;

export function shouldCreateSpellchecker(text: string, language: string): boolean {
  if (!text.trim()) return false;
  return (language === 'en' ? latinWordPattern : letterWordPattern).test(text);
}
const wordPattern = /[\p{L}][\p{L}'’\-]{1,}/gu;

export class Spellchecker {
  private readonly spell: NSpell;
  private readonly cache = new Map<string, boolean>();
  private readonly language: string;
  private readonly learned = new Set<string>();

  constructor(spell: NSpell, language: string) {
    this.spell = spell;
    this.language = language;
  }

  correct(word: string): boolean {
    const normalized = word.toLocaleLowerCase();
    if (this.learned.has(normalized)) return true;
    const cached = this.cache.get(normalized);
    if (cached !== undefined) return cached;
    const result = this.spell.correct(word);
    this.cache.set(normalized, result);
    return result;
  }

  suggest(word: string): string[] {
    return this.spell.suggest(word).slice(0, 8);
  }

  add(word: string): void {
    const normalized = word.trim();
    if (!normalized) return;
    this.spell.add(normalized);
    this.learned.add(normalized.toLocaleLowerCase());
    this.cache.set(normalized.toLocaleLowerCase(), true);
    void api.addSpellWord(this.language, normalized);
  }
}

function personalWords(content: string): string[] {
  return content
    .split(/\r?\n/)
    .slice(1)
    .map((line) => line.split('/')[0].trim())
    .filter(Boolean);
}

export async function createSpellchecker(language = 'en', userIds: string[] = []): Promise<Spellchecker> {
  const dictionaries = await Promise.all(
    Array.from(new Set([language, ...userIds].filter((id) => id !== 'en')))
      .map((id) => api.readSpellDictionary(id).then((dictionary) => ({ id, dictionary })).catch(() => null))
  );
  let aff: string;
  let dic: string;
  if (language === 'en') {
    const [affResponse, dicResponse] = await Promise.all([
      fetch('/dictionaries/en/index.aff'),
      fetch('/dictionaries/en/index.dic')
    ]);
    if (!affResponse.ok || !dicResponse.ok) throw new Error('Bundled English spell dictionary is unavailable.');
    aff = await affResponse.text();
    dic = await dicResponse.text();
  } else {
    const base = dictionaries.find((item) => item?.id === language)?.dictionary;
    if (!base) throw new Error(`Spell dictionary is unavailable for ${language}.`);
    aff = base.aff;
    dic = base.dic;
  }
  const { default: createNSpell } = await import('nspell');
  const spell = createNSpell(aff, dic);
  for (const entry of dictionaries) {
    if (!entry || entry.id === language) continue;
    for (const word of personalWords(entry.dictionary.dic)) spell.add(word);
  }
  return new Spellchecker(spell, language);
}
function spellDecorations(doc: PMNode, checker: Spellchecker | null): DecorationSet {
  if (!checker) return DecorationSet.empty;
  const decorations: Decoration[] = [];
  doc.descendants((node, position, parent) => {
    if (!node.isText || !node.text || parent?.type.name && skippedParents.has(parent.type.name)) return;
    if (node.marks.some((mark) => mark.type.name === 'code' || mark.type.name === 'link')) return;
    for (const match of node.text.matchAll(wordPattern)) {
      const word = match[0];
      if (word.length < 2 || checker.correct(word)) continue;
      const from = position + (match.index ?? 0);
      decorations.push(Decoration.inline(from, from + word.length, {
        class: 'spell-error',
        'data-spell-word': word,
        'data-spell-pos': String(from),
        'data-spell-len': String(word.length)
      }));
    }
  });
  return DecorationSet.create(doc, decorations);
}

const spellcheckPluginKey = new PluginKey<DecorationSet>('inkstone-spellcheck');

export function createSpellcheckerPlugin(
  enabled: () => boolean,
  checker: () => Spellchecker | null
): Plugin<DecorationSet> {
  return new Plugin<DecorationSet>({
    key: spellcheckPluginKey,
    state: {
      init: (_config: unknown, state: EditorState) => spellDecorations(state.doc, enabled() ? checker() : null),
      apply(transaction: Transaction, previous: DecorationSet, _oldState: EditorState, newState: EditorState) {
        if (!enabled()) return DecorationSet.empty;
        if (transaction.docChanged || transaction.getMeta('inkstone-spellcheck-refresh')) {
          return spellDecorations(newState.doc, checker());
        }
        return previous.map(transaction.mapping, transaction.doc);
      }
    },
    view(_view) {
      let timer = 0;
      return {
        update(nextView, previousState) {
          if (!enabled() || nextView.state.doc.eq(previousState.doc)) return;
          window.clearTimeout(timer);
          timer = window.setTimeout(() => {
            if (nextView.isDestroyed) return;
            nextView.dispatch(nextView.state.tr.setMeta('inkstone-spellcheck-refresh', true));
          }, 280);
        },
        destroy() {
          window.clearTimeout(timer);
        }
      };
    },
    props: {
      decorations(state: EditorState) {
        return spellcheckPluginKey.getState(state) ?? DecorationSet.empty;
      }
    }
  });
}





