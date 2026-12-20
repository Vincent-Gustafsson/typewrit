import { reportError } from './report';
async function request(path: string, init: RequestInit = {}) {
  const res = await fetch(`/api${path}`, init);
  if (!res.ok) {
    if (res.status >= 500) reportError(new Error(`${init.method ?? 'GET'} /api${path}: ${res.status}`), 'api');
    const body = (await res.json().catch(() => null)) as { error?: string; conflicts?: string[] } | null;
    throw Object.assign(new Error(body?.error ?? `${init.method ?? 'GET'} /api${path}: ${res.status}`), { status: res.status, body });
  }
  return res;
}

export async function api<T>(path: string, init: RequestInit = {}): Promise<T> {
  const res = await request(path, init);
  return res.status === 204 ? (undefined as T) : res.json();
}

export const apiBytes = async (path: string) => new Uint8Array(await (await request(path)).arrayBuffer());

export const json = (method: string, body: unknown): RequestInit => ({
  method,
  headers: { 'Content-Type': 'application/json' },
  body: JSON.stringify(body),
});

export type Me =
  | { signedUp: true; user: { id: string; name: string }; admin?: boolean; blocked?: boolean; tipsSeen?: boolean }
  | { signedUp: false; suggestedName: string; returning?: boolean; tosVersion: number };

export type Role = 'owner' | 'editor' | 'viewer';
export type Member = { id: string; name: string; role: Role; editRequested: boolean };
export type Invite = { role: 'viewer'; token: string };
export type LibraryTemplate = {
  token: string; name: string; type: ProjectType; uses: number; updatedAt: string; hasThumb: boolean; excerpt: string | null; author?: string | null;
  projectId?: string; listing?: 'none' | 'named' | 'anonymous'; // only on my own
};
export type Template = { token: string; updatedAt: string; uses: number; listing: 'none' | 'named' | 'anonymous' };
export type ProjectType = 'latex' | 'typst' | 'markdown';
export type Project = {
  id: string; name: string; type: ProjectType; engine: string | null; mainFile: string | null; thumbAt: string | null; excerpt: string | null; updatedAt: string;
  role: Role; owner?: string; members?: number;
};
