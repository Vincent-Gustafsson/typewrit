# typewrit

An Overleaf-style editor for short university reports, for me and possibly classmates. Source editor on the left, live PDF preview on the right, optional real-time collaboration.

**This repo is a fresh rewrite.** The previous version lives in `../typewrit-old` (its own git repo, not copied here). Its `AGENTS.md` holds the decisions made so far (stack, design, editor, collaboration, and the "Next version" plan: auth, metrics, admin site, Umami, GDPR). Read it as reference; port ideas, not code.

## Motto (important)

**"Writing reports can be fun"** is the app's motto. Use exactly that wording on the home page, the login page and similar first-impression places, and let it guide the tone: friendly and light, never bureaucratic.

## Working rules for the agent

- Keep it minimal and pragmatic. No speculative abstractions.
- Ask before adding a dependency, a service or a new pattern.
- TypeScript only. Everything runs in containers; don't assume Node on the host.
- Commit only when asked. Keep this file up to date.
- The user wants to approve the work **stage by stage** (not every edit): finish a stage, report, wait.

## Status

- ✅ Repo skeleton: production Dockerfiles, `compose.yaml` for dev.
- ✅ Local Keycloak (headless, OAuth only) with the fake provider for tests.
- ✅ Login end to end: login page, `/welcome` sign-up, home placeholder, logout (see "Auth" below).
- ✅ Projects: table with a type, API, the old home page (welcome animation, project table) with a type choice in New project (see "Projects" below). `/p/:id` is a placeholder.
- ✅ **The editor**, in stages:
  1. ✅ Editor shell + files (see "Editor" below): the old project page 1:1 (file tree | Monaco | preview), the project's files as one Yjs document synced by Hocuspocus (as in typewrit-old; `yjs`, `y-monaco`, Hocuspocus approved), uploads. `presence` rows from Hocuspocus's connect/disconnect hooks.
  2. ✅ LaTeX: server compile (TeX Live, latexmk), PDF preview, error log, Download PDF. **Every compile logged in `compiles`.**
  3. ✅ Typst: typst.ts in a Web Worker, SVG pages, PDF export, packages and fonts through our server.
  4. ✅ Markdown: the web-page preview (markdown-it + KaTeX), sync scroll.
  5. ✅ Sharing and collaboration: roles (owner / editor / viewer), invite links, share dialog, live cursors, who's here. Download project (.zip).
  (4 and 5 were built together, to be reviewed together.)
- **Next:** the rest of "Metrics and analytics" below (countries, rollups, retention), the admin site, Umami, GDPR pages and actions.

**Roadmap, maybe later:** an "Export to PDF / Word" for Markdown through Pandoc on the server (or Typst with [cmarker](https://typst.app/universe/package/cmarker) + mitex, browser-side, needs Typst 0.15).

**Now: deployment (CI/CD)**, so every later feature ships by pushing to `main`. Built: the Helm chart, the Argo CD Application, the GitHub Actions workflow, the production realm file (see "Deployment" below and `deploy/README.md`). Waiting on: the GitHub repo (public, `Vincent-Gustafsson/typewrit`), the first CI run, and the friend's side (Keycloak at `auth.typewrit.app`, applying the Application). **No trial on Docker Desktop's Kubernetes** (the user's call): it goes straight to the friend's cluster. Umami joins the chart in its own stage.

## Keep it deployable (while developing locally)

Cheap now, annoying to fix later:
- **All settings from environment variables** (database URL, issuer, folders). No hard-coded hosts or addresses; the browser uses `location.origin`.
- **State only in Postgres and one folder** (`PROJECTS_DIR`), which becomes one volume in Kubernetes. Nothing important lives anywhere else in a container.
- **Migrations run when the server starts**, so deploying is just starting the new version.
- **Keep `/healthz` and `/readyz`** working in the real server (liveness without the database, readiness with it).
- **Auth like production:** a Keycloak in the local compose stands in for the friend's, with the same realm setup (providers `google`, `github`, `facebook`; the app's own buttons with `kc_idp_hint`). Switching to his is then only a change of issuer.
- Write down every new env var, service or volume in `compose.yaml` here, so the chart can be written from it later without guessing.

## Layout

```
compose.yaml   # dev: db (Postgres 18), keycloak, server, web
deploy/        # production: Helm chart, Argo CD Application, README (setup steps)
.github/       # CI: build images to GHCR, commit the tags to the chart
db/init/       # creates Keycloak's database (runs only when the Postgres volume is new)
keycloak/import/ # realms imported on Keycloak's first start: typewrit, dev-idp
keycloak/production/ # the production realm for the friend's Keycloak
server/        # API: Hono on Node 24, runs the .ts directly (type stripping)
  src/index.ts   # routes; runs the migrations at startup
  src/auth.ts    # token check, requireUser, TOS_VERSION
  src/projects.ts # /api/projects: list, get, create, rename / main file, delete, blobs (uploads)
  src/sharing.ts # members and roles, invite links (/api/invites), Download project (.zip)
  src/zip.ts     # a minimal zip writer (node:zlib), no dependency
  src/collab.ts  # Hocuspocus (port 3001): auth, the Yjs document in `documents`, new-project templates, presence rows, triggers LaTeX compiles
  src/compile.ts # LaTeX: writes the files, runs latexmk, logs into `compiles`
  src/typst.ts   # /api/typst: Typst packages and fonts, fetched once and cached in PROJECTS_DIR/.cache
  src/files.ts   # PROJECTS_DIR paths (blobs, PDF, cache), safePath
  src/db/        # Drizzle schema + generated SQL migrations
web/           # Svelte 5 + Vite + Carbon. Dockerfile: `dev` stage (Vite) for compose, default stage nginx with the static build
  src/App.svelte # theme, tiny router: /callback, /terms, /privacy, else login / sign-up / (header +) home
  src/login/     # AuthLayout (the old login page's hero + panel), Login, Signup, SkewedApp + MiniEditor (the demo card), LogoGoogle/LogoFacebook (Carbon has no such icons)
  src/home/      # Projects (the home page: welcome, search, table, New project), Welcome (the typed-name animation)
  src/project/   # the editor page, loaded lazily: Project (panes, Hocuspocus, who's here), Editor (Monaco + y-monaco), FileTree, FilePreview, QuickOpen (Ctrl+E),
                 # PdfView (LaTeX), TypstView, MarkdownView, ShareDialog (also opened from the home page)
  src/Doc.svelte # placeholder Terms / Privacy
  src/lib/       # auth.ts (oidc-client-ts), api.ts (fetch with the token), latex-language.ts + monaco-theme.ts (from typewrit-old), latex-lite.ts (the demo's toy preview),
                 # typst.ts + typst.worker.ts, markdown.ts, people.ts (initials and colours), download.ts (the zip)
```

## Dev

`docker compose up --watch`, then http://localhost:8173 (Vite proxies `/api` to the server's port 3000, `/collab` (WebSocket) to its port 3001, `/realms` and `/resources` to Keycloak). Port 8173 because Windows reserves 5141–5240. Credentials in `compose.yaml` are dev-only. Volumes: `typewrit_postgres` (app and Keycloak databases), `typewrit_projects` (the server's `PROJECTS_DIR`, `/data/projects`: uploads, LaTeX builds, `.cache` for Typst packages and fonts).

- **The user runs `docker compose up --watch`** in their own terminal. The agent works with the running stack (logs, exec, requests) and only restarts or rebuilds a single service when a change needs it, saying so. If the stack isn't running, ask the user to start it.
- A plain `docker compose up -d` doesn't rebuild: after changing `vite.config.ts`, `package.json` or a Dockerfile, use `--build` (or `--watch`, which rebuilds on those files).

### Keycloak (local stand-in for the friend's)

Keycloak 26.8 (`start-dev`), database `keycloak` in the shared Postgres. Admin console: http://localhost:8180/admin (`admin` / `admin`). Issuer: `http://localhost:8173/realms/typewrit` (Keycloak takes the host from the request; Vite keeps `Host` unchanged).

- **Realm `typewrit`** (`keycloak/import/typewrit-realm.json`), headless, like production:
  - Client `typewrit-web`: public, PKCE S256, redirects and post-logout redirects `http://localhost:8173/*`.
  - No registration, no password reset, no login with email, duplicate emails allowed, `VERIFY_PROFILE` off (or users without a last name get a Keycloak form).
  - Providers `google`, `github`, `facebook` (credentials from `.env`, see `.env.example`; `unset` without them) and the fake `dev`. All use the flow **"first login silent"**: only `idp-create-user-if-unique`, so first login creates the user without asking anything and never links to an existing user.
  - Facebook's button is greyed out ("Coming soon") until its OAuth app exists; the realm already has the provider. Usernames `<provider>.<id>` (username template mappers: `${ALIAS}.${CLAIM.sub}` for google and dev, `${ALIAS}.${CLAIM.id}` for github and facebook, whose profiles have `id`, not `sub`; the real providers' templates are untested until their OAuth apps exist).
- **Realm `dev-idp`** (dev only, never in production): the **fake provider** behind `dev`, so tests can log in without real Google/GitHub accounts. Users `dev`/`dev`, `ada`/`ada`, and `dev2`/`dev2`, which shares dev's email to check that the same email at two providers stays two users. Its login form is the only Keycloak page anyone sees, and only in dev.
  - The `dev` provider has `disableUserInfo`: the browser gets tokens via `localhost:8173` but Keycloak calls dev-idp as `keycloak:8080`, so the userinfo call fails the issuer check. The ID token carries everything.
- Realm files are imported only when the realm doesn't exist. After editing one: delete the realm (admin console or `DELETE /admin/realms/<name>`) and `docker compose restart keycloak`. `${VAR:default}` placeholders in them are filled from Keycloak's environment.
- Verified with a script that logs in like a browser (`kc_idp_hint=dev` → fake provider's form → back with a code → PKCE token exchange): no `typewrit` page shown; dev, ada and dev2 get their own `sub` (dev2 ≠ dev despite the same email); logging in again gives the same `sub`; tokens carry `given_name` and `email`. Browsers send Keycloak's `Secure` cookies to `http://localhost`; a test client must too.

- Keycloak's host port is **8180**, not 8080: CVAT's Traefik (another project on this machine, auto-restarting) holds 8080.

### Checks without Node on the host

Run them in a `node:24-slim` container on a copy of the folder (`cp -r /src /app` first, so no `node_modules` lands on the host):
- server: `npm ci && npx tsc`. Migrations: edit `src/db/schema.ts`, then `npx drizzle-kit generate --name <what>` and copy `src/db/migrations` back.
- web: `npm ci && npx svelte-check --threshold error && npx vite build`. The web app uses **TypeScript 6**: svelte-check needs `^6` or `^7.1`, and 7.1 isn't released yet. The server uses 7.0.
- Lockfiles: run `npm install` in such a container and copy `package-lock.json` back.

## Auth

- **Login:** the app's buttons call `loginWith(provider)` → `signinRedirect` with `kc_idp_hint` (PKCE, `oidc-client-ts`, user kept in sessionStorage, silent renewal with the refresh token). Keycloak redirects back to `/callback`, which `currentUser()` handles (and returns to the page you came from, e.g. an invite link). The browser learns the issuer and client id from `GET /api/config` (no auth; from the server's env: the first `OIDC_ISSUER`), so one build works with any Keycloak. "Continue as test user" (the fake provider) is shown only when the server has `DEV_LOGIN=true` (compose; never in production). Logout is `signoutRedirect` (sends the ID token, so Keycloak asks nothing) and ends the Keycloak session, but not the provider's: the next "Continue with X" logs straight back in as the same account.
- **Server** (`server/src/auth.ts`): `authenticated` checks the access token with `jose` (Keycloak's keys from `OIDC_JWKS_URL`, issuer from `OIDC_ISSUER` (comma-separated list allowed), `typ` Bearer, `azp` `OIDC_CLIENT_ID`; ID tokens are refused). `requireUser` additionally needs a `users` row with `tos_version >= TOS_VERSION`, else 403 `signup required`.
  - `GET /api/me`: `{ signedUp: true, user: { id, name } }` or `{ signedUp: false, suggestedName (given_name), tosVersion }`.
  - `POST /api/signup` `{ name (1–80 chars), tosVersion }`: creates or updates the row (name, email from the token, `tos_version`, `tos_accepted_at`). Every other `/api` route sits behind `requireUser`.
  - The display name is ours: nothing overwrites it from the token later.
- **`users`**: `id` (Keycloak `sub`), `name`, `email` (may repeat: no account linking), `tos_version`, `tos_accepted_at`, `created_at`. Raising `TOS_VERSION` sends everyone back to `/welcome` (the sign-up page, shown at whatever URL they opened).
- `/terms` and `/privacy` are placeholders (`Doc.svelte`) until the real texts exist.
- Server env (compose): `DATABASE_URL`, `OIDC_ISSUER`, `OIDC_JWKS_URL`, `OIDC_CLIENT_ID`, `PROJECTS_DIR`, `DEV_LOGIN`.
- Realm files take `${APP_URL:http://localhost:8173}` (the app's redirects) and `${KC_PUBLIC_URL:…}` (the dev-idp's browser-facing URL); the fake provider calls dev-idp at `http://localhost:8080` (Keycloak calling itself). `keycloak/production/typewrit-realm.json` is the production realm: no `dev` provider, redirects `https://typewrit.app/*`, provider credentials as placeholders.
- Theme: cookie `typewrit-theme` (`g10` / `g100`), else the OS; `index.html` sets it before CSS loads; the header toggles it.
- **Design rule:** screens copy typewrit-old's design exactly (its components, CSS and `design/DESIGN.md` in `../typewrit-old`); only what new features need changes. List the deliberate differences when porting.
- **Login and sign-up** = the old Keycloakify login page (`keycloak-theme/src/login/pages/Auth.svelte`), ported 1:1 into `login/AuthLayout.svelte`: left hero on the page colour (brand 32 px, "Writing reports can be **fun.**" 56/64 px light, the pitch, the demo card with real Monaco and the fake PDF, rising in once Monaco has drawn), right panel on `--cds-layer-01` with the theme toggle (48 px, top right) and a 400 px column; below 1000 px only the panel. Differences, because login is OAuth only: no email/password form, no Log in | Register switch, no "or with email", no remember me / forgot password; instead h2 "Welcome", full-width tertiary provider buttons (+ the dev-only test user) and the Terms/Privacy links. The sign-up page (`/welcome`, new) uses the same layout: h2 "Nice to meet you", the 48 px name field on `--cds-field-02`, the ToS checkbox, the 56 px `.btn-main` "Start writing". No app header on these pages.
- Brand (`web/src/app.css`, from typewrit-old, together with `--surface-shadow`, `--btn-*`, `--divider`, `--pdf-bg`, `--notice-shadow`, `.btn-main` and the header tweaks): `--brand-gradient` per theme (light `#0f62fe → #8a3ffc → #d02670`, dark `#78a9ff → #be95ff → #ff7eb6`), `.logo` (gradient square, italic Georgia ∂, 24 px; `.logo.big` 32 px), `.gradient-text` (the "fun" in the motto).
- Verified in headless Chrome, light and dark: login as dev → sign-up page with "Dev" prefilled → accept → "Welcome, Dev" → reload stays logged in → logout back to the login page. dev2 (same email) gets a separate `users` row. With a script: not signed up → `/api/me` says so and other routes answer 403; an ID token as Bearer → 401.

## Projects

- **Three types**, fixed when the project is created: `latex` (`main.tex`), `typst` (`main.typ`), `markdown` (`main.md`). `engine` (`pdflatex` default, `xelatex`, `lualatex`) is set only for LaTeX and is `null` otherwise (enforced by a check constraint).
- Tables: `projects` (`id` uuid, `name` 1–100, `type`, `engine`, `main_file`, `created_at`, `updated_at`), `project_members` (`project_id`, `user_id`, `role` `owner` | `editor` | `viewer`; deleting a project or user cascades) and `project_invites` (`token`, `project_id`, `role` `editor` | `viewer`, `created_by`, `created_at`; at most one per project and role).
- API (behind `requireUser`):
  - `GET /api/projects`: mine, with the `owner` name and `members` count, newest first.
  - `GET /api/projects/:id`.
  - `POST` `{ name, type }`.
  - `PATCH /:id` `{ name }` and/or `{ mainFile }`: not viewers.
  - `DELETE /:id`: owner only.
  - Someone else's project answers 404.
- The home page is typewrit-old's `Projects.svelte` and `Welcome.svelte`, 1:1. Deliberate differences:
  - New project's name field has a LaTeX | Typst | Markdown switch next to it (Carbon `ContentSwitcher`, LaTeX preselected).
  - The ⋮ menu: Rename (not for viewers), Share, Download project (.zip), Delete (owner) or Leave (everyone else, asks first).
  - The intro curtain (`index.html`) only shows after coming back from login (`/callback`), because the login page is now ours.
  - The animated welcome plays after login, after sign-up, and on the first home visit in a tab.
- **Where each type compiles** (decided; built with the editor):
  - **LaTeX:** on the server (TeX Live). The preview shows the PDF, as in typewrit-old.
  - **Typst:** **only in the browser**, with [typst.ts](https://github.com/Myriad-Dreamin/typst.ts) in a Web Worker. The pages render as SVG in the same preview panel, and PDF export also happens in the browser.
    - No server compile for now. Collaboration only syncs the text; each browser compiles its own copy.
    - The `typst` CLI goes on the server only if a feature needs it later (thumbnails, PDF links that work without the editor).
  - **Markdown:** the preview panel is a **rendered web page** (no pages, no zoom); the rest of the editor UI is the same. **No PDF and no "finished document":** the Markdown itself is the product. URL images work: the browser loads them directly, no proxy (the authors chose them; the privacy policy mentions it; a future CSP needs `img-src *`).
  - Markdown rendering (approved): `markdown-it` 15 with **raw HTML off** (collaborators can't inject scripts), `@mdit/plugin-footnote`, `@mdit/plugin-tasklist`, `@mdit/plugin-katex` (KaTeX 0.19, fonts served by us). Code blocks coloured with Monaco's `colorize`. markdown-it's source line maps drive sync scroll / click-to-source. Loaded only for Markdown projects.
  - Typst (approved): typst.ts **`0.8.0-rc4` pinned exactly** (= Typst 0.15; compiler and renderer packages on the same version); move to 0.8.0 final when released. One Typst version for everything.
- **Downloads**, two separate, clearly labelled actions:
  - **"Download PDF"**: in the preview toolbar, for LaTeX and Typst only.
  - **"Download project (.zip)"**: in the project menu and the home page's ⋮ menu, for all three types (sources and uploaded images; URL images stay URLs).
  - Typst packages and fonts come from our server (proxied or self-hosted), never straight from third parties (GDPR).

## Editor

- `/p/:id` = typewrit-old's project page: file tree (Carbon `Splitter`, 232 px, folds to a 48 px rail; width and folded remembered) | editor | preview (split and side swap remembered). Header shows the project name.
- **Files = one Yjs document per project** (`Y.Map` "files": path → `Y.Text`, or `{ blob, size }` for uploads), served by Hocuspocus at `/collab` (port 3001, same process as the API), stored in `documents` (bytea). Hocuspocus only lets in signed-up project members (token checked like the API). A new project gets its main file from a template per type.
- Uploads: `POST /api/projects/:id/blobs` (20 MB max) stores the bytes in `PROJECTS_DIR/<id>/.typewrit/blobs/<sha256>`; the document refers to them. Text-like extensions (`.tex`, `.typ`, `.md`, `.bib`, `.csv`…) are imported as text instead.
- File tree: new file / folder, upload (button or drop), rename, move by dragging, delete, "Set as main file" (files with the type's extension). Monaco: one model per file (undo and scroll per file), LaTeX highlighting for `.tex` and friends, Markdown for `.md`, Typst for `.typ`, plain text otherwise. Gear menu: minimap, word wrap, text size. Ctrl+E: go to file. Everything saves as you type; Ctrl+S only recompiles.
- `presence`: a row per connection (connected / disconnected); rows left open by a stopped server are closed at the next start.
- **Toolbar and symbol palette for all three types** (typewrit-old's were LaTeX only; same design), chosen by the open file's kind (`lib/kits.ts`; `.tex` → LaTeX, `.typ` → Typst, `.md` → Markdown, other files get none):
  - Toolbar: undo/redo, text style (LaTeX: Section…Paragraph; Typst `=`…`====`; Markdown `#`…`####`), bold/italic (Ctrl+B / Ctrl+I: `\textbf{}` / `*…*` / `**…**`), math, symbols, link, cross-reference and citation (not in Markdown), figure, table, lists, find, and "…" with the rest of the templates (Typst: page break; Markdown: quote, code block, task list, horizontal line). Templates are Monaco snippets: Tab from box to box. They're also in the command palette (F1) as "Insert: …". LaTeX templates and symbols add their package to the preamble (`usePackage`).
  - Symbol palette (`lib/symbols.ts`, ~180 symbols, open/closed remembered): LaTeX commands for LaTeX and Markdown (KaTeX), Typst names for Typst, taken from Typst 0.15's own symbol list (codex 0.3.0; a character with no name is inserted as itself).
  - Typst highlighting: a small Monarch tokenizer (`lib/typst-language.ts`), the same colours as LaTeX.
- **LaTeX compiling** (`server/src/compile.ts`), as in typewrit-old:
  - The server image is `texlive/texlive:latest` (full TeX Live, ~9 GB) with Node 24 copied in, running as its user `texlive` (uid 1000). A smaller scheme is an option later if the size hurts.
  - The server compiles when the document opens (if it has no build yet), 1 s after the last edit (by anyone; a change during a compile runs it again), and on Recompile / Ctrl+S. Files go to `PROJECTS_DIR/<id>/` (uploads copied from their blobs, deleted files removed via `.typewrit/files.json`), then `latexmk` with the project's engine, nonstop, halt on error, 20 s timeout (kills the process group). The PDF is kept as `.typewrit/output.pdf`, served by `GET /api/projects/:id/pdf`.
  - Results go to everyone in the project as Hocuspocus stateless messages (`compiling`, `compiled` with ok, log, pages, time); the browser fetches the PDF and draws it with `pdfjs-dist` (`PdfView.svelte`).
  - Preview toolbar: zoom, fit width, Download PDF, Print (Ctrl+P), Recompile. The first error shows as a notification with a jump to its line and the log (`lib/latex-log.ts`); errors are also Monaco markers. LaTeX completion (`lib/latex-completion.ts`: commands, environments, labels, citations from `.bib`, file names).
  - Every compile is a row in `compiles`: project, user (null for "open"), reason (`open` / `edit` / `recompile`), engine, started, `duration_ms`, ok, timed out, pages.
  - PDF uploads open in the same PDF viewer.
- **Typst compiling**, in the browser only:
  - typst.ts 0.8.0-rc4 in a Web Worker (`lib/typst.worker.ts`; `lib/typst.ts` is the page's side): compiler and renderer WASM (~30 MB + 1.3 MB, cached by the browser after the first Typst project), one compile at a time.
  - Each browser compiles 300 ms after any change to the project's files (its own or a collaborator's), and on Recompile / Ctrl+S. Uploads are fetched once per blob and handed to the compiler as files.
  - The result is typst.ts's SVG, split into one box per page (`TypstView.svelte`; glyphs and clip paths stay in one hidden SVG the pages refer to), with the PDF viewer's zoom, fit width and gaps. Zoom is CSS only.
  - Errors: the same notification, Log and Monaco markers as LaTeX, with Typst's exact ranges. A failed compile keeps the last good pages. typst.ts says "access denied" for missing files; the worker turns that into "file not found: <name>".
  - Download PDF and Print export the PDF only when clicked.
  - Packages (`@preview/…`) and Typst 0.15's default fonts (typst-assets v0.15.0: Libertinus Serif, New Computer Modern, NewCM Math, DejaVu Sans Mono) come from `GET /api/typst/packages/preview/<name>-<version>.tar.gz` and `GET /api/typst/fonts/<file>`. The server fetches each from packages.typst.org / jsDelivr once and keeps it in `PROJECTS_DIR/.cache` (only a cache: safe to delete). The browser never contacts them. No CJK or emoji fonts yet.
  - Not logged in `compiles` (the server never sees these compiles; see "Metrics").
- **Markdown preview** (`MarkdownView.svelte`, `lib/markdown.ts`): the open `.md` file (else the main file) as a small web page on `--cds-layer-01`, re-rendered as anyone types.
  - markdown-it 15 with raw HTML off, linkify, `@mdit/plugin-footnote`, `@mdit/plugin-tasklist` (read-only boxes), `@mdit/plugin-katex` (KaTeX 0.19, CSS and fonts bundled by Vite, so served by us; errors shown red, not thrown). Typography is our own CSS (Carbon resets plain HTML).
  - Every block carries `data-line` (its first source line). The preview follows the editor's top line (interpolated between blocks, again when the page changes height, e.g. an image arriving); one way only, the preview never scrolls the editor. A click on a block puts the editor's cursor on its line (not on links, checkboxes or while text is selected).
  - Images: URLs load directly; project files (`![](photo.png)`, relative to the `.md` file) are fetched with the token and shown as blob URLs. Links to other project files open them in the editor; external links open in a new tab (`noopener`).
  - Code blocks coloured with Monaco's `colorize` (the language after the ``` by id, alias or extension).
- **Sharing** (`server/src/sharing.ts`, `ShareDialog.svelte`; the email invitations of typewrit-old are gone: OAuth only):
  - Roles: `owner` (one, the creator), `editor`, `viewer`. Viewers connect to Hocuspocus read-only (`connectionConfig.readOnly`), can't rename, change the main file or upload (403), and get a read-only editor ("View only" in the file tree; no toolbar, palette, Insert actions, tree menu, drag or drop). They can still recompile, download the PDF and the zip.
  - **Invite links:** one shared (not personal) link per project and role, `/join/<token>`, made by the owner in the share dialog: Create link, copy, "New link" (the old one stops working), Turn off. Opening one: login and sign-up first if needed (the path survives the Keycloak round trip via the OIDC `state`), then `POST /api/invites/:token` adds you with that role (never lowers a role you have, raises a viewer to editor) and the project opens. A dead link says so.
  - The dialog is typewrit-old's (passive Carbon `Modal`, `ContainedList` of people with avatars, "Here now"). Differences: the invite links section instead of add-by-email, a Can edit / Can view dropdown per person for the owner, the role instead of the email under each name.
  - API: `GET /api/projects/:id/members` (id, name, role; no emails), `PATCH …/members/:userId` `{ role }` (owner), `DELETE …/members/:userId` (owner removes, anyone else can leave; the owner can't), `GET/POST …/invites` `{ role, reset? }`, `DELETE …/invites/:role` (owner only).
  - A role change applies at once to open connections (read-only flips, they refetch the project); a removed person gets `{ type: "removed" }`, their connections close and their page says "Not found". Everyone gets `{ type: "members" }` to refresh an open share dialog.
- **Who's here** (Hocuspocus awareness, as in typewrit-old): each browser sets `user: { id, name, color }` and `file`. Avatars in the header (one per person; tooltip with their file), dots in the file tree, other people's cursors and selections with a name tag in their colour. Colours and initials from the user id (`lib/people.ts`, Carbon's avatar colours).
- **Header tools** (`#header-tools` in `App.svelte`, filled by the project page): avatars, Download project (.zip), Share.
- **Download project (.zip)**: `GET /api/projects/:id/zip`: every file of the document (text as UTF-8, uploads from their blobs), sorted; a project never opened gets its template. Our own small zip writer (`zip.ts`, deflate via `node:zlib`, no new dependency).
- Not yet: version history, "Shared with you" grouping on the home page, profile pictures.

## Metrics and analytics (decided, from typewrit-old's "Next version")

- **Metrics in Postgres, not Prometheus.** The questions are per user and project (SQL), not time series.
  - `compiles`: project, triggered by (user), started, `duration_ms`, ok, engine, pages, timed out. One insert per server compile (LaTeX), with the reason (`open` / `edit` / `recompile`). Percentiles with `percentile_cont`.
    - Open: Typst compiles run in the browser, so the server never sees them. Suggestion: the browser reports them (duration, ok, pages) in batches, into the same table with a `where` column (`server` / `browser`). Decided to wait: **bring this up again when building the admin dashboard** (then: one row per Recompile / PDF export plus a summary per editing session, with a `where` column).
  - `presence`: user, project, connected, disconnected (Hocuspocus hooks). **No country.** Gives daily/weekly/monthly active users, session length, collaborators per project. "Online now" comes from Hocuspocus's open connections in memory.
  - **Countries without tracking people:** a user's country is never stored with their id beyond one period, or the rows become a per-person travel log. The country comes from Cloudflare's `CF-IPCountry` header (no IP stored, no geo database; empty locally; trustworthy only because the server is reachable through the tunnel alone).
    - `country_seen`: period (day / week / month), country, hash(user id + that period's salt). Counts distinct active users per country per period. The salt is deleted when the period ends, so the table is anonymous from then on (kept forever).
    - Sign-ups per country: a counter per country and month, incremented at sign-up. Users have no country field.
    - Given up on purpose: anything that follows one person's country over time.
  - **Storage use:** per project (the Yjs document's size in `documents` + its blobs on disk), per user (the projects they own) and in total (database and `PROJECTS_DIR`). Sampled nightly into a table (project, bytes in documents, bytes in blobs, number of files, date) so growth shows over time; the admin site shows the biggest projects and users and the total against the volume's size. Later maybe quotas (the admin site's settings).
  - Later `events` (user, name, props jsonb, time) for feature usage (toolbar, symbol palette…), sent in batches to `/api/events`.
  - **Retention:** detailed rows (`presence`, `compiles`, `events`) are kept 24 months (two academic years), then deleted. Before that, a nightly job rolls them up into `daily_stats` (no user ids, kept forever): active users, sessions, new users, compiles, compile times, with **weekly and monthly** distinct counts computed while the rows still exist (daily counts don't add up). Choose the rollup's columns generously: old data only answers the questions it has columns for.
- **Admin site** in the app at `/admin` (users get a `role`; the API checks it). Our own dashboard, no Grafana; charts with **Carbon Charts** (Svelte). Shows activity as totals, never as one person's timeline.
  - Overview: online now, active users, compiles per day, compile time p50/p95, failure rate, disk.
  - Users: search, last active, block, delete.
  - Projects: size, compiles, members, last error (not the contents).
  - Settings: registration open or invite-only, quotas.
- **Umami** (self-hosted, its own database on our Postgres) for **visits only**: page views, referrers, countries, browsers and devices, landing pages, how many visitors become users. Anonymous and cookieless. Not for app usage (that's our tables). No `umami.identify`. Automatic tracking off (`data-auto-track="false"`); `App.svelte`'s router reports each page with the **route, not the URL** (`/p/:id`, never a project id). Umami custom events only for anonymous visit questions (e.g. a landing-page button), never with ids.
- **GDPR:** analytics first-party, in our database, no cookies beyond the strictly necessary (session, theme), so no consent banner. Still needed: privacy policy and terms (list Umami and every other service), delete my account (everything, blobs and events too), download my data (projects as a zip), retention periods, EU hosting if possible, only name and email from the providers. The privacy policy is linked, not accepted (account data is processed because the service needs it, not by consent).
  - Keycloak keeps a user from the first login even if `/welcome` is never finished: a cleanup job deletes Keycloak users without a `users` row after a few days (Keycloak admin API).
- Suggested, not decided: nightly backups of Postgres and the projects volume, GlitchTip (browser errors), Uptime Kuma.

## Server basics

- `GET /healthz`: liveness, answers without touching the database (a database outage must not restart the pod).
- `GET /readyz`: readiness, `select 1` against Postgres; 503 takes the pod out of the Service without restarting it.
- Closes cleanly on SIGTERM. Production web image: `nginx-unprivileged` on port 8080, `/healthz`, SPA fallback to `index.html`, `/assets/` cached forever. No `/api` proxy in nginx: in production the **ingress** routes `/api` to the server's port 3000 and `/collab` (WebSocket) to its port 3001.

## Deployment (decided)

- Production at `typewrit.app`, on a friend's Kubernetes with Argo CD. **Prod only** (no dev/staging environment in the cluster).
- **A Helm chart in `deploy/`, not plain manifests.** No Bitnami charts.
- **Images:** GitHub Actions builds them to GHCR and **commits the new tags to the chart itself** (not Argo CD Image Updater). Argo deploys from the repo.
- **Postgres:** the friend runs the CloudNativePG operator; our chart only declares a `Cluster` (database `typewrit`) plus a role and a `Database` for Umami. The server reads CNPG's generated `<cluster>-app` Secret. Backups (to object storage) later.
- **Keycloak:** hosted by the friend, not in our chart. Our realm `typewrit` there (ideally reachable as `auth.typewrit.app`); the chart only gets the issuer URL. **No Keycloakify:** the login page is the app's own; its "Continue with Google / GitHub / Microsoft" buttons send `kc_idp_hint=<provider>` so Keycloak goes straight to the provider and never shows its own pages. Realm side: providers named `google`, `github`, `facebook`; first login asks nothing; no account linking; duplicate emails allowed. First login lands on the app's own `/welcome` (name, ToS).
- **Umami** for anonymous visit analytics, in the chart, using its own database in the same Postgres.
- Secrets are never committed. Until we know the friend's secrets tool, the chart expects Secrets with fixed names, created once by hand (listed in the chart's README).
- **The server:** exactly 1 replica with the `Recreate` strategy (collaboration and compile state live in memory, and the projects volume is ReadWriteOnce). Umami gets its own host, `umami.typewrit.app`; its database password must be URL-safe (it goes into a `postgresql://` URL), and its first login `admin` / `umami` must be changed right after the first deploy.
- **Traffic:** the friend's cluster opens no ports. A Cloudflare Tunnel (`typewrit`, configured in the Cloudflare dashboard) routes `typewrit.app` and `*.typewrit.app` to `http://traefik.kube-system.svc.cluster.local:80`, so **Traefik** is the ingress controller (`ingressClassName: traefik`) and our Ingress decides by host and path (`/api` → server, `/` → web). Cloudflare terminates TLS: no certificates or cert-manager in the cluster. New subdomains (`umami.`, later `auth.` if his Keycloak gets an Ingress) work without touching the tunnel, as long as they're one level deep (Cloudflare's certificate covers `*.typewrit.app`, not `a.b.typewrit.app`). WebSockets pass through both.
  - Traefik sees plain HTTP from cloudflared, so apps behind it see `X-Forwarded-Proto: http` unless Traefik trusts the tunnel's headers. Our app builds URLs from `location.origin` in the browser and doesn't care; Keycloak (his) needs a fixed `https://auth.typewrit.app` hostname or Traefik trusting the tunnel.
  - Visitor country and IP arrive as Cloudflare's `CF-IPCountry` / `CF-Connecting-IP` headers.
- **As built** (`deploy/`, details in `deploy/README.md`):
  - Chart `deploy/chart/typewrit`: server Deployment (1 replica, `Recreate`, uid/gid/fsGroup 1000 = TeX Live's `texlive`, probes `/healthz` startup+liveness and `/readyz` readiness), PVC `typewrit-projects` for `PROJECTS_DIR` (kept on uninstall), web Deployment (nginx, `/healthz`), CNPG `Cluster` `typewrit-db` (database and owner `typewrit`; the server reads `uri` from the generated `typewrit-db-app` Secret; kept on uninstall), one Ingress for `host` (`/api` → 3000, `/collab` → 3001, `/` → web 8080). Values: `serverTag` / `webTag` (written by CI), `host`, `oidc` (issuer, JWKS URL, client id), `devLogin` (false), sizes and storage classes.
  - `deploy/argocd/typewrit.yaml`: the Application (path `deploy/chart/typewrit`, release `typewrit`, namespace `typewrit`, automated sync with prune and self-heal).
  - `.github/workflows/build.yaml`: on push to `main` touching `server/`, `web/` or the workflow: builds only the changed images (the server job frees runner disk first: TeX Live), pushes `ghcr.io/vincent-gustafsson/typewrit-{server,web}:<short sha>` (labelled with the repo, so GHCR links them), then commits `deploy: <sha>` with the new tags to `values.yaml` (as `github-actions[bot]`; such commits start no workflow). Pull before pushing after a build.
  - Not needed yet: hand-made Secrets (none until Umami and the provider credentials, which live in his Keycloak).
- Checking a chart without a cluster: `helm lint` / `helm template` with the `alpine/helm:3` image in Docker, then `ghcr.io/yannh/kubeconform` with the datreeio CRD catalog for the CNPG kinds. Pinned images that exist: `ghcr.io/cloudnative-pg/postgresql:18`, `ghcr.io/umami-software/umami:3.5.1`.
- Open questions for the friend: CNPG version (the `Database` resource for Umami needs ≥ 1.25), storage class (`local-path` if it's k3s, which Traefik in `kube-system` suggests), secrets tool, backup bucket, `auth.typewrit.app`, realm-only admin access.
