import { writable } from 'svelte/store';
import { goto } from '$app/navigation';
import type { Me, ProjectType } from './api';

export const theme = writable<'g10' | 'g100'>('g10');
export const me = writable<Me | undefined>();
export const welcome = writable(false);
// The open project's name, shown in the header
export const crumb = writable<{ name: string; type: ProjectType } | undefined>();

// Set while the loading screen fades in before the editor page opens
export const opening = writable<{ name: string } | undefined>();

export function openProject(id: string, name: string, query = '') {
  const reduced = typeof matchMedia === 'function' && matchMedia('(prefers-reduced-motion: reduce)').matches;
  opening.set({ name });
  setTimeout(() => goto(`/p/${id}${query}`), reduced ? 0 : 250);
  setTimeout(() => opening.set(undefined), 15000);
}

export function toggleTheme() {
  theme.update((t) => {
    const next = t === 'g100' ? 'g10' : 'g100';
    document.cookie = `typewrit-theme=${next}; Path=/; Max-Age=31536000; SameSite=Lax`;
    document.documentElement.setAttribute('theme', next);
    return next;
  });
}
