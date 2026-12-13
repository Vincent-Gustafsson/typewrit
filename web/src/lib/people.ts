// How a person looks in the app: initials on a colour that comes from their user id, so it's the
// same everywhere (avatars, their cursor in the editor) and on every device. No uploads yet.

// Carbon's avatar colours, with the matching 60-grade hex for cursors and selections
const colors = [
  ['purple', '#8a3ffc'],
  ['cyan', '#1192e8'],
  ['teal', '#007d79'],
  ['magenta', '#d02670'],
  ['green', '#198038'],
  ['blue', '#0f62fe'],
  ['red', '#da1e28'],
] as const;
export type AvatarColor = (typeof colors)[number][0];

function hash(s: string) {
  let h = 0;
  for (const c of s) h = (h * 31 + c.codePointAt(0)!) | 0;
  return Math.abs(h);
}

export const colorOf = (id: string) => colors[hash(id) % colors.length][0] as AvatarColor;
export const hexOf = (id: string) => colors[hash(id) % colors.length][1];

export function initialsOf(name: string) {
  const words = name.trim().split(/\s+/).filter(Boolean);
  const letters = words.length > 1 ? words[0][0] + words.at(-1)![0] : (words[0] ?? '?').slice(0, 1);
  return letters.toUpperCase();
}

/** Who's in the project right now, as Hocuspocus awareness carries it */
export type Presence = { id: string; name: string; color: string; file?: string };
