import { writable } from 'svelte/store';

export type EditorSettings = { minimap: boolean; wordWrap: boolean; fontSize: number; symbols: boolean; comments: boolean; spellcheck: boolean }; // symbols: the palette is open
export const fontSizes = [
  { id: '12', label: 'Small' },
  { id: '13.5', label: 'Medium' },
  { id: '15', label: 'Large' },
];

const key = 'typewrit-editor';
const defaults: EditorSettings = { minimap: false, wordWrap: true, fontSize: 13.5, symbols: false, comments: true, spellcheck: true };

function load(): EditorSettings {
  try {
    return { ...defaults, ...JSON.parse(localStorage.getItem(key) ?? '{}') };
  } catch {
    return defaults;
  }
}

export const editorSettings = writable(load());
editorSettings.subscribe((s) => localStorage.setItem(key, JSON.stringify(s)));
