import { writable } from 'svelte/store';
import type { Me } from './api';

export const theme = writable<'g10' | 'g100'>('g10');
export const me = writable<Me | undefined>();
export const welcome = writable(false);
// The open project's name, shown in the header
export const crumb = writable('');

export function toggleTheme() {
  theme.update((t) => {
    const next = t === 'g100' ? 'g10' : 'g100';
    document.cookie = `typewrit-theme=${next}; Path=/; Max-Age=31536000; SameSite=Lax`;
    document.documentElement.setAttribute('theme', next);
    return next;
  });
}
