import { getToken } from './auth';

export async function api<T>(path: string, init: RequestInit = {}): Promise<T> {
  const headers = new Headers(init.headers);
  headers.set('Authorization', `Bearer ${await getToken()}`);
  const res = await fetch(`/api${path}`, { ...init, headers });
  if (!res.ok) {
    const body = (await res.json().catch(() => null)) as { error?: string } | null;
    throw Object.assign(new Error(body?.error ?? `${init.method ?? 'GET'} /api${path}: ${res.status}`), { status: res.status });
  }
  return res.status === 204 ? (undefined as T) : res.json();
}

export const json = (method: string, body: unknown): RequestInit => ({
  method,
  headers: { 'Content-Type': 'application/json' },
  body: JSON.stringify(body),
});

export type Me =
  | { signedUp: true; user: { id: string; name: string } }
  | { signedUp: false; suggestedName: string; tosVersion: number };

export type ProjectType = 'latex' | 'typst' | 'markdown';
export type Project = {
  id: string; name: string; type: ProjectType; engine: string | null; mainFile: string; updatedAt: string;
  role: 'owner' | 'editor'; owner?: string; members?: number;
};
