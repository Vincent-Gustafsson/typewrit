// Initials and a colour derived from the user id, so a person looks the same everywhere

// Carbon's avatar colours, with the exact hex its avatars use in the light and the dark theme, for cursors, selections and
// scrollbar marks (so a person's avatar and cursor match). Each browser computes them from the id and its own theme.
const colors = [
  ['purple', '#8a3ffc', '#a56eff'],
  ['cyan', '#0072c3', '#1192e8'],
  ['teal', '#007d79', '#009d9a'],
  ['magenta', '#d02670', '#ee5396'],
  ['green', '#198038', '#24a148'],
  ['blue', '#0f62fe', '#4589ff'],
  ['red', '#da1e28', '#fa4d56'],
] as const;
export type AvatarColor = (typeof colors)[number][0];

function hash(s: string) {
  let h = 0;
  for (const c of s) h = (h * 31 + c.codePointAt(0)!) | 0;
  return Math.abs(h);
}

export const colorOf = (id: string) => colors[hash(id) % colors.length][0] as AvatarColor;
export const hexOf = (id: string, dark = false) => colors[hash(id) % colors.length][dark ? 2 : 1];

export function initialsOf(name: string) {
  const words = name.trim().split(/\s+/).filter(Boolean);
  const letters = words.length > 1 ? words[0][0] + words.at(-1)![0] : (words[0] ?? '?').slice(0, 1);
  return letters.toUpperCase();
}

/** Who's in the project right now, as Hocuspocus awareness carries it */
export type Presence = { id: string; name: string; color: string; file?: string };
