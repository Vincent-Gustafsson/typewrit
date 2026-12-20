import { createHash } from "node:crypto";
import { mkdir, readFile, writeFile } from "node:fs/promises";
import { dirname } from "node:path";
import { Server } from "@hocuspocus/server";
import { Database } from "@hocuspocus/extension-database";
import { eq, isNull, sql } from "drizzle-orm";
import * as Y from "yjs";
import { findUser, identityFromHeaders, type User } from "./auth.ts";
import { db } from "./db/index.ts";
import { commentDocs, documents, presence, projects, type ProjectType } from "./db/schema.ts";
import { roleIn } from "./projects.ts";
import { touch } from "./metrics.ts";
import { log } from "./telemetry.ts";
import { blobPath } from "./files.ts";
import { compileNow, isCompiling, lastBuild, scheduleCompile, type CompileMessage } from "./compile.ts";

// The file a new project starts with
export const FIRST_FILE: Record<ProjectType, string> = { latex: "main.tex", typst: "main.typ", markdown: "main.md" };

const templates: Record<ProjectType, string> = {
  latex: String.raw`\documentclass[a4paper]{article}
\usepackage[T1]{fontenc}

\title{My report}
\author{}
\date{\today}

\begin{document}
\maketitle

\section{Introduction}
Writing reports can be fun. Start typing, and the preview follows.

\end{document}
`,
  typst: `#set document(title: "My report")
#set page(numbering: "1")
#set heading(numbering: "1.")
#set math.equation(numbering: "(1)")

#align(center, text(17pt)[*My report*])

= Introduction
Writing reports can be fun. Start typing, and the preview follows.
`,
  markdown: `# My report

## Introduction

Writing reports can be fun. Start typing, and the preview follows.
`,
};

// A user's first project starts as a small sample report instead
const SAMPLE_DIR = new URL("./samples/", import.meta.url);
const SAMPLE_FILES: Record<ProjectType, string[]> = { latex: ["main.tex", "refs.bib"], typst: ["main.typ", "refs.bib"], markdown: ["main.md"] };

/** Stores text files (a guest's demo document) as a new project's document */
export async function storeFiles(projectId: string, texts: Record<string, string>) {
  const doc = new Y.Doc();
  const files = doc.getMap<Y.Text>("files");
  for (const [path, text] of Object.entries(texts)) files.set(path, new Y.Text(text));
  await db.insert(documents).values({ projectId, state: Y.encodeStateAsUpdate(doc) });
}

/** Stores an imported zip's files as a new project's document: text as Yjs text, the rest as uploads */
export async function storeImported(projectId: string, files: { path: string; data: Buffer; text?: string }[]) {
  const doc = new Y.Doc();
  const map = doc.getMap<Y.Text | { blob: string; size: number }>("files");
  for (const f of files) {
    if (f.text !== undefined) {
      map.set(f.path, new Y.Text(f.text));
      continue;
    }
    const blob = createHash("sha256").update(f.data).digest("hex");
    await mkdir(dirname(blobPath(projectId, blob)), { recursive: true });
    await writeFile(blobPath(projectId, blob), f.data);
    map.set(f.path, { blob, size: f.data.length });
  }
  await db.insert(documents).values({ projectId, state: Y.encodeStateAsUpdate(doc) });
}

/** Adds an imported zip's files to an open or closed project, under `folder`; live editors see them appear */
export async function addFiles(
  projectId: string,
  user: User,
  files: { path: string; data: Buffer; text?: string }[],
  folder: string,
  onExisting?: "skip" | "replace",
): Promise<{ conflicts: string[] } | { added: number; replaced: number; left: string[] }> {
  const named = files.map((f) => ({ ...f, path: folder ? `${folder}/${f.path}` : f.path }));
  const existing = new Set((await projectFiles(projectId)).map(([k]) => k));
  // A name that is a file here but a folder there (or the other way round) can never be added
  const blocked = (p: string) => [...existing].some((e) => p.startsWith(`${e}/`) || e.startsWith(`${p}/`));
  const left = named.filter((f) => blocked(f.path)).map((f) => f.path);
  const todo = named.filter((f) => !blocked(f.path));
  const conflicts = todo.filter((f) => existing.has(f.path)).map((f) => f.path);
  if (conflicts.length && !onExisting) return { conflicts };
  const blobs = new Map<string, { blob: string; size: number }>();
  for (const f of todo) {
    if (f.text !== undefined || (existing.has(f.path) && onExisting === "skip")) continue;
    const blob = createHash("sha256").update(f.data).digest("hex");
    await mkdir(dirname(blobPath(projectId, blob)), { recursive: true });
    await writeFile(blobPath(projectId, blob), f.data);
    blobs.set(f.path, { blob, size: f.data.length });
  }
  let added = 0;
  let replaced = 0;
  const connection = await collab.hocuspocus.openDirectConnection(projectId, { user });
  try {
    await connection.transact((doc) => {
      const map = doc.getMap<Y.Text | { blob: string; size: number }>("files");
      for (const f of todo) {
        const cur = map.get(f.path);
        if (cur && onExisting === "skip") continue;
        if (cur instanceof Y.Text && f.text !== undefined) {
          cur.delete(0, cur.length); // in place, so open cursors survive
          cur.insert(0, f.text);
        } else map.set(f.path, f.text !== undefined ? new Y.Text(f.text) : blobs.get(f.path)!);
        if (cur) replaced++;
        else added++;
      }
    });
  } finally {
    await connection.disconnect();
  }
  return { added, replaced, left };
}

/** Stores the sample report as a new project's document */
export async function storeSample(projectId: string, type: ProjectType) {
  const doc = new Y.Doc();
  const files = doc.getMap<Y.Text | { blob: string; size: number }>("files");
  for (const name of SAMPLE_FILES[type]) files.set(name, new Y.Text(await readFile(new URL(name, SAMPLE_DIR), "utf8")));
  const png = await readFile(new URL("plot.png", SAMPLE_DIR));
  const blob = createHash("sha256").update(png).digest("hex");
  await mkdir(dirname(blobPath(projectId, blob)), { recursive: true });
  await writeFile(blobPath(projectId, blob), png);
  files.set("plot.png", { blob, size: png.length });
  await db.insert(documents).values({ projectId, state: Y.encodeStateAsUpdate(doc) });
}

type Context = { user: User; presenceId?: number };
// A project has two documents: its files (named by the project id) and its comments ("<id>:comments")
const COMMENTS = ":comments";
const isComments = (name: string) => name.endsWith(COMMENTS);
const projectOf = (name: string) => (isComments(name) ? name.slice(0, -COMMENTS.length) : name);
const latexDocs = new Set<string>(); // open LaTeX documents

// The comments document is written by every member, viewers too, so the server checks what a browser did after the fact:
// authorship is stamped (a comment or reply always carries the real author), a comment is deleted only by its author or the
// owner, and a comment's text and author can't be rewritten. A change that breaks a rule is put back.
type Known = { authorId: string; json: Record<string, unknown>; replies: Map<string, Record<string, unknown>> };
const known = new Map<string, Map<string, Known>>();
const queue = new Map<string, Promise<unknown>>();
const commentMap = (doc: Y.Doc) => doc.getMap<Y.Map<unknown>>("comments");
const repliesOf = (m: Y.Map<unknown>) => ((m.get("replies") as Y.Array<Record<string, unknown>> | undefined)?.toArray() ?? []);

function snapshotComments(doc: Y.Doc) {
  const out = new Map<string, Known>();
  for (const [id, m] of commentMap(doc)) {
    const json: Record<string, unknown> = {};
    for (const [k, v] of m) if (k !== "replies") json[k] = v;
    out.set(id, { authorId: String(m.get("authorId")), json, replies: new Map(repliesOf(m).map((r) => [String(r.id), r])) });
  }
  return out;
}

async function checkComments(doc: Y.Doc, name: string, user: User) {
  const before = known.get(name) ?? new Map<string, Known>();
  const owner = (await roleIn(projectOf(name), user.id)) === "owner";
  const map = commentMap(doc);
  doc.transact(() => {
    for (const [id, p] of before) {
      if (map.has(id) || owner || p.authorId === user.id) continue;
      const m = new Y.Map<unknown>();
      map.set(id, m);
      for (const [k, v] of Object.entries(p.json)) m.set(k, v);
      m.set("replies", Y.Array.from([...p.replies.values()]));
    }
    for (const [id, m] of map) {
      const p = before.get(id);
      if (!p) {
        if (m.get("authorId") !== user.id) m.set("authorId", user.id);
        if (m.get("authorName") !== user.name) m.set("authorName", user.name);
      } else {
        for (const k of ["authorId", "authorName", "text", "at", "quote"]) if (m.get(k) !== p.json[k]) m.set(k, p.json[k]);
      }
      const now = repliesOf(m);
      const want = [...(p?.replies.values() ?? []), ...now.filter((r) => !p?.replies.has(String(r.id))).map((r) => ({ ...r, authorId: user.id, authorName: user.name }))];
      if (JSON.stringify(want) !== JSON.stringify(now)) {
        const list = (m.get("replies") as Y.Array<Record<string, unknown>> | undefined) ?? (() => { const a = new Y.Array<Record<string, unknown>>(); m.set("replies", a); return a; })();
        list.delete(0, list.length);
        list.push(want);
      }
    }
  });
  known.set(name, snapshotComments(doc));
}

export const collab = new Server<Context>({
  port: 3001,
  quiet: true,
  stopOnSignals: false,

  async onAuthenticate({ requestHeaders, documentName, connectionConfig }) {
    const identity = await identityFromHeaders(requestHeaders);
    const user = identity && (await findUser(identity.sub));
    const role = user && (await roleIn(projectOf(documentName), user.id));
    if (!role || user.blockedAt) throw new Error("not a member of this project");
    connectionConfig.readOnly = role === "viewer" && !isComments(documentName); // viewers can comment
    return { user };
  },

  extensions: [
    new Database({
      async fetch({ documentName }) {
        if (isComments(documentName)) {
          const [c] = await db.select({ state: commentDocs.state }).from(commentDocs).where(eq(commentDocs.projectId, projectOf(documentName)));
          return c?.state ?? null;
        }
        const [row] = await db.select({ state: documents.state }).from(documents).where(eq(documents.projectId, documentName));
        return row?.state ?? null;
      },
      async store({ documentName, state }) {
        if (isComments(documentName)) {
          await db
            .insert(commentDocs)
            .values({ projectId: projectOf(documentName), state })
            .onConflictDoUpdate({ target: commentDocs.projectId, set: { state, updatedAt: sql`now()` } });
          return;
        }
        await db
          .insert(documents)
          .values({ projectId: documentName, state })
          .onConflictDoUpdate({ target: documents.projectId, set: { state, updatedAt: sql`now()` } });
        await db.update(projects).set({ updatedAt: sql`now()` }).where(eq(projects.id, documentName));
      },
    }),
  ],

  async afterLoadDocument({ document, documentName }) {
    if (isComments(documentName)) return void known.set(documentName, snapshotComments(document));
    const files = document.getMap<Y.Text>("files");
    const [p] = await db.select().from(projects).where(eq(projects.id, documentName));
    if (!p) return;
    if (!files.size) document.transact(() => files.set(FIRST_FILE[p.type], new Y.Text(templates[p.type])));
    if (p.type !== "latex") return;
    latexDocs.add(documentName);
    if (!lastBuild(documentName)) compileNow(documentName, document, notifyAll(document), "open");
  },

  async afterUnloadDocument({ documentName }) {
    latexDocs.delete(documentName);
    known.delete(documentName);
    queue.delete(documentName);
  },

  async connected({ context, documentName, connection }) {
    if (isComments(documentName)) return touch(context.user.id);
    const [row] = await db.insert(presence).values({ userId: context.user.id, projectId: documentName }).returning({ id: presence.id });
    context.presenceId = row.id;
    touch(context.user.id);
    const send = (msg: CompileMessage) => connection.sendStateless(JSON.stringify(msg));
    const last = lastBuild(documentName);
    if (last) send({ type: "compiled", ...last });
    if (isCompiling(documentName)) send({ type: "compiling" });
  },

  async onChange({ document, documentName, context }) {
    if ((context as Context | undefined)?.user) touch((context as Context).user.id);
    if (isComments(documentName)) {
      const user = (context as Context | undefined)?.user;
      if (user) queue.set(documentName, (queue.get(documentName) ?? Promise.resolve()).then(() => checkComments(document, documentName, user)).catch((e) => log.error("comments check failed", { error: String(e) })));
      return;
    }
    if (latexDocs.has(documentName)) scheduleCompile(documentName, document, notifyAll(document), (context as Context | undefined)?.user?.id);
  },

  async onStateless({ payload, document, documentName, connection }) {
    const msg = (() => { try { return JSON.parse(payload); } catch { return null; } })();
    if ((msg?.type === "compile" || (msg?.type === "clean" && !connection.readOnly)) && latexDocs.has(documentName))
      compileNow(documentName, document, notifyAll(document), "recompile", (connection.context as Context).user.id, msg.type === "clean");
  },

  async onDisconnect({ context }) {
    if (context.presenceId) await db.update(presence).set({ disconnectedAt: sql`now()` }).where(eq(presence.id, context.presenceId));
  },
});

const notifyAll = (document: { broadcastStateless(msg: string): void }) => (msg: CompileMessage) =>
  document.broadcastStateless(JSON.stringify(msg));

// Presence rows left open by the previous process
export const closeStalePresence = () => db.update(presence).set({ disconnectedAt: sql`now()` }).where(isNull(presence.disconnectedAt));

/** The project's files: from the open document, else from the database */
export async function projectFiles(projectId: string) {
  let doc: Y.Doc | undefined = collab.hocuspocus.documents.get(projectId);
  if (!doc) {
    const [row] = await db.select({ state: documents.state }).from(documents).where(eq(documents.projectId, projectId));
    doc = new Y.Doc();
    if (row) Y.applyUpdate(doc, row.state);
    else {
      const [p] = await db.select().from(projects).where(eq(projects.id, projectId));
      if (p) doc.getMap("files").set(FIRST_FILE[p.type], new Y.Text(templates[p.type])); // never opened yet
    }
  }
  return [...doc.getMap<Y.Text | { blob: string; size: number }>("files").entries()];
}

/** Applies a role change to open connections, or closes them if the member was removed */
export function memberChanged(projectId: string, userId: string, role: string | null) {
  for (const name of [projectId, projectId + COMMENTS]) {
    for (const connection of collab.hocuspocus.documents.get(name)?.getConnections() ?? []) {
      if ((connection.context as Context).user.id !== userId) continue;
      if (role) {
        if (isComments(name)) continue; // everyone in the project can comment
        connection.readOnly = role === "viewer";
        connection.sendStateless(JSON.stringify({ type: "project" }));
      } else {
        connection.sendStateless(JSON.stringify({ type: "removed" }));
        connection.close();
      }
    }
  }
}

/** Closes the matching editor connections, telling the browser it was removed */
export function closeConnections(match: (projectId: string, userId: string) => boolean) {
  for (const [name, doc] of collab.hocuspocus.documents) {
    for (const connection of doc.getConnections()) {
      if (!match(projectOf(name), (connection.context as Context).user.id)) continue;
      connection.sendStateless(JSON.stringify({ type: "removed" }));
      connection.close();
    }
  }
}

/** Runs `fn` on a project's comments document (live, so open editors see the change) */
async function withComments<T>(projectId: string, fn: (comments: Y.Map<Y.Map<unknown>>) => T): Promise<T> {
  const connection = await collab.hocuspocus.openDirectConnection(projectId + COMMENTS, {} as Context);
  try {
    let out!: T;
    await connection.transact((doc) => void (out = fn(doc.getMap<Y.Map<unknown>>("comments"))));
    return out;
  } finally {
    await connection.disconnect();
  }
}

/** Every comment and reply a person wrote, in any project (for Download my data) */
export async function commentsBy(userId: string) {
  const out: { projectId: string; file: unknown; quote: unknown; text: unknown; at: unknown; resolved: boolean; replyTo?: unknown }[] = [];
  for (const { projectId } of await db.select({ projectId: commentDocs.projectId }).from(commentDocs)) {
    await withComments(projectId, (comments) => {
      for (const m of comments.values()) {
        const mine = m.get("authorId") === userId;
        if (mine) out.push({ projectId, file: m.get("file"), quote: m.get("quote"), text: m.get("text"), at: m.get("at"), resolved: !!m.get("resolved") });
        for (const r of repliesOf(m)) {
          if (r.authorId === userId) out.push({ projectId, file: m.get("file"), quote: m.get("quote"), text: r.text, at: r.at, resolved: !!m.get("resolved"), replyTo: m.get("text") });
        }
      }
    });
  }
  return out;
}

/** Removes the comments a person started (with their threads) and their replies, in every project */
export async function removeCommentsBy(userId: string, except: string[] = []) {
  for (const { projectId } of await db.select({ projectId: commentDocs.projectId }).from(commentDocs)) {
    if (except.includes(projectId)) continue;
    await withComments(projectId, (comments) => {
      for (const [id, m] of [...comments.entries()]) {
        if (m.get("authorId") === userId) {
          comments.delete(id);
          continue;
        }
        const replies = m.get("replies") as Y.Array<Record<string, unknown>> | undefined;
        for (let i = (replies?.length ?? 0) - 1; i >= 0; i--) if (replies!.get(i).authorId === userId) replies!.delete(i, 1);
      }
    });
  }
}

/** Ids of the people with an editor open right now */
export function onlineUsers() {
  const people = new Set<string>();
  for (const doc of collab.hocuspocus.documents.values()) for (const c of doc.getConnections()) people.add((c.context as Context).user.id);
  return people;
}

/** Open editors right now: connections, people, projects */
export function onlineNow() {
  const people = new Set<string>();
  let connections = 0;
  let projects = 0;
  for (const [name, doc] of collab.hocuspocus.documents) {
    if (isComments(name)) continue; // the same people, already counted with the files
    const list = doc.getConnections();
    if (list.length) projects++;
    connections += list.length;
    for (const c of list) people.add((c.context as Context).user.id);
  }
  return { connections, people: people.size, projects };
}

/** Sends a stateless message to everyone in the project */
export function tellProject(projectId: string, msg: { type: string }) {
  collab.hocuspocus.documents.get(projectId)?.broadcastStateless(JSON.stringify(msg));
}
