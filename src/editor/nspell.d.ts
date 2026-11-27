declare module 'nspell' {
  export interface NSpell {
    dictionary(aff: string | Uint8Array, dic: string | Uint8Array): NSpell;
    add(word: string): NSpell;
    correct(word: string): boolean;
    suggest(word: string): string[];
  }
  export default function nspell(aff?: string | Uint8Array, dic?: string | Uint8Array): NSpell;
}

