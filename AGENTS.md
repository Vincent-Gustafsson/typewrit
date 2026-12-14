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

## ⚠️ URGENT: do this first

- **TOP PRIORITY, before everything else: the LaTeX preview shows no PDF.** Compiling works: Download PDF and Print give the correct PDF, so the server, `GET /api/projects/:id/pdf` and the file are fine. The fault is in drawing it in the preview pane (`project/PdfView.svelte`, `pdfjs-dist`, or how the `compiled` message triggers the fetch and render). Remove this item as soon as it's fixed.
- **High priority: a landing page.** Logged-out visitors currently land straight on the login page. Needs a real landing page that explains what typewrit is (LaTeX, Typst, Markdown, live preview, collaboration) with the motto "Writing reports can be fun" and a clear way to log in / start. Same design language as the login page (its hero, the demo card). Idea: an animated collaboration example, e.g. the demo card with a second, scripted cursor (name tag in its colour, as in the editor) typing alongside, and the preview updating. Decide with the user: the route (`/` for logged-out visitors vs `/login` separate), and which anonymous Umami events it sends (e.g. the call-to-action button). Report the plan before building. Remove this item once done.
- **High priority: stay logged in after closing the page, by moving auth to HttpOnly cookies (BFF).** Decided 2026-12-14 instead of the one-line `localStorage` fix.
  - **The bug:** `lib/auth.ts`'s `UserManager` has no `userStore`, so `oidc-client-ts` keeps the user and refresh token in `sessionStorage`, which is per tab: closing the tab or opening a new one shows the login page. Keycloak's session cookie logs you straight back in, but it costs a click every time.
  - **The plan:** the server does the OAuth login as a confidential client and keeps the tokens; the browser only gets an HttpOnly, `Secure`, `SameSite=Lax` session cookie. Tokens are never reachable from JavaScript (the OAuth browser-based-apps BCP's recommendation). Fits well: app, `/api` and `/collab` share one origin, so no cross-site cookies. XSS can still act as the user while the page is open, but can't steal a token.
  - **Server:**
    - `server/src/auth.ts`: new `/api/auth/login?provider=<google|github|facebook|dev>` (PKCE + state, `kc_idp_hint`, return path kept like today's invite-link round trip), `/api/auth/callback` (code exchange with plain `fetch` + the existing `jose`; no new dependency needed), `/api/auth/logout` (ends the Keycloak session too). Cookies with Hono's built-in cookie helper.
    - Sessions: a `sessions` table (id, user, refresh token, expiry; migration) or an encrypted cookie holding the tokens. Choose with the user. Refresh happens on the server.
    - `requireUser` / `authenticated` read the session cookie instead of `Bearer`; the `Bearer`-vs-ID-token checks go away.
    - `collab.ts`: Hocuspocus authenticates the WebSocket from the cookie on the upgrade request.
    - CSRF: `SameSite=Lax` plus an `Origin` check on state-changing routes.
  - **Web:** `oidc-client-ts`, the token part of `lib/auth.ts` and `getToken()` go; `api.ts`'s `fetch` sends the cookie by itself. `Login.svelte`'s buttons become links to `/api/auth/login?provider=…`, `App.svelte` loses the `/callback` route, `/api/config` no longer needs the issuer for the browser. `typst.ts` / `typst.worker.ts` and `Project.svelte` stop passing tokens. Markdown images and the PDF can become plain `<img src>` / URLs instead of token fetches into blob URLs.
  - **Keycloak:** `typewrit-web` becomes confidential (client secret) with redirect `…/api/auth/callback`: in `keycloak/import/typewrit-realm.json` and by hand in the production realm; its secret becomes one more Secret from the cluster owner (`deploy/README.md`, the chart's env). Raise "SSO Session Idle" / "SSO Session Max" (Keycloak defaults 30 min / 10 h; e.g. 14 days idle, 30–90 days max), since they cap how long a login lasts; the user has realm admin.
  - **Size:** about one stage (roughly a day). Re-test the whole login flow (dev provider script, sign-up, invite links, logout, account deletion), then update "Auth" below. Remove this item once done.
- **Deleting a user from the admin dashboard doesn't delete them in Keycloak** (production), even though the Secret `typewrit-keycloak` (client secret of `typewrit-server`) should be set up. Find out why and fix it before any other work. **Remove this item as soon as it's fixed.**
- **New project has no "Create project" button:** the only way to create is pressing Enter in the name field. Add a visible button. While there, change the name field's placeholder ("Name it, e.g. Lab 2: Step response" in `home/Projects.svelte`) to something more general (the login demo card in `login/SkewedApp.svelte` uses the same title; it can stay). Remove this item once done.
- **Remove the main file from Markdown projects** (decided). The preview already shows the open `.md` file; there's no PDF or "finished document" to build. So: no "Set as main file" for Markdown, `main_file` null for `markdown` (like `engine`, with a check constraint and a migration for existing projects), and the preview, when no `.md` file is open, falls back to e.g. the last `.md` file shown. Update "Projects" and "Editor" below. Remove this item once done.
- **PDF colour inversion ("dumb dark mode")** for the preview: a toggle in the preview toolbar that inverts the rendered pages, e.g. CSS `filter: invert(1) hue-rotate(180deg)` on the pages (keeps hues roughly right; images get inverted too, accepted). For LaTeX (`PdfView.svelte`) and Typst (`TypstView.svelte`); on screen only, never Download PDF or Print. Remembered like the other preview settings. Remove this item once done.
- **Lowest priority of these:** the editor's formatting toolbar (`project/EditorToolbar.svelte`) has too much space between buttons. Make the row tighter but keep the 18 px icons: e.g. 32×32 buttons instead of the shared 40×40 `.pane-bar` ones, separators with 4 px margins instead of 8, and update `BUTTON` / `SEP` in `fit()` to match (or buttons overflow into "…" too early). Only this toolbar; the rest of the pane bars stay 40 px. Remove this item once done.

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
- ✅ GDPR actions: Download my data, Delete my account, admin delete and the unfinished sign-up cleanup also in Keycloak (see "GDPR" below). Production needs the friend's Secret `typewrit-keycloak`.
- **Next:** Umami goes live once the friend's part exists (built and tested locally, off in the chart: "Metrics and analytics" below), then the privacy policy and terms.

**Roadmap, maybe later:** an "Export to PDF / Word" for Markdown through Pandoc on the server (or Typst with [cmarker](https://typst.app/universe/package/cmarker) + mitex, browser-side, needs Typst 0.15).

- Redesign the admin dashboard (`/admin`) without Carbon and Carbon Charts, more in the style of Umami.

✅ **Deployment (CI/CD):** live at https://typewrit.app on the friend's cluster since 2026-12-13. Pushing to `main` builds the changed images and Argo CD deploys them (see "Deployment" below and `deploy/README.md`). Umami joins in its own stage (its database from the cluster owner).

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
compose.yaml   # dev: db (Postgres 18), keycloak, server, web, umami
deploy/        # production: Helm chart, Argo CD Application, README (setup steps)
.github/       # CI: build images to GHCR, commit the tags to the chart
db/init/       # creates Keycloak's and Umami's databases (runs only when the Postgres volume is new)
keycloak/import/ # realms imported on Keycloak's first start: typewrit, dev-idp
server/        # API: Hono on Node 24, runs the .ts directly (type stripping)
  src/index.ts   # routes; runs the migrations at startup
  src/auth.ts    # token check, requireUser, TOS_VERSION
  src/projects.ts # /api/projects: list, get, create, rename / main file, delete, blobs (uploads)
  src/sharing.ts # members and roles, invite links (/api/invites), Download project (.zip)
  src/zip.ts     # a minimal zip writer (node:zlib), no dependency
  src/collab.ts  # Hocuspocus (port 3001): auth, the Yjs document in `documents`, new-project templates, presence rows, triggers LaTeX compiles
  src/compile.ts # LaTeX: writes the files, runs latexmk, logs into `compiles`
  src/typst.ts   # /api/typst: Typst packages and fonts, fetched once and cached in PROJECTS_DIR/.cache
  src/admin.ts   # /api/admin (realm role typewrit-admin): overview, users (block, delete), projects
  src/account.ts # /api/me/export (Download my data), DELETE /api/me, deleteAccount, the unfinished sign-up cleanup
  src/keycloak.ts # Keycloak's admin API (client typewrit-server): delete a user, list provider users
  src/metrics.ts # activity per country (hashed), sign-ups per country, /api/events, the hourly job: storage samples, daily_stats rollup, retention
  src/files.ts   # PROJECTS_DIR paths (blobs, PDF, cache), safePath
  src/db/        # Drizzle schema + generated SQL migrations
web/           # Svelte 5 + Vite + Carbon. Dockerfile: `dev` stage (Vite) for compose, default stage nginx with the static build
  src/App.svelte # theme, tiny router: /callback, /terms, /privacy, else login / sign-up / (header +) home
  src/login/     # AuthLayout (the old login page's hero + panel), Login, Signup, SkewedApp + MiniEditor (the demo card), LogoGoogle/LogoFacebook (Carbon has no such icons)
  src/home/      # Projects (the home page: welcome, search, table, New project), Welcome (the typed-name animation)
  src/project/   # the editor page, loaded lazily: Project (panes, Hocuspocus, who's here), Editor (Monaco + y-monaco), FileTree, FilePreview, QuickOpen (Ctrl+E),
                 # PdfView (LaTeX), TypstView, MarkdownView, ShareDialog (also opened from the home page)
  src/admin/     # Admin (the admin site at /admin, loaded lazily with Carbon Charts)
  src/Doc.svelte # placeholder Terms / Privacy
  src/Account.svelte # the header's account menu: Download my data, Delete my account (+ its dialog), Log out
  src/lib/       # auth.ts (oidc-client-ts), api.ts (fetch with the token), latex-language.ts + monaco-theme.ts (from typewrit-old), latex-lite.ts (the demo's toy preview),
                 # typst.ts + typst.worker.ts, markdown.ts, people.ts (initials and colours), download.ts (the zip), umami.ts (page views by route)
```

## Dev

`docker compose up --watch`, then http://localhost:8173 (Vite proxies `/api` to the server's port 3000, `/collab` (WebSocket) to its port 3001, `/realms` and `/resources` to Keycloak). Port 8173 because Windows reserves 5141–5240. Credentials in `compose.yaml` are dev-only. Volumes: `typewrit_postgres` (app and Keycloak databases), `typewrit_projects` (the server's `PROJECTS_DIR`, `/data/projects`: uploads, LaTeX builds, `.cache` for Typst packages and fonts).

- **The user runs `docker compose up --watch`** in their own terminal. The agent works with the running stack (logs, exec, requests) and only restarts or rebuilds a single service when a change needs it, saying so. If the stack isn't running, ask the user to start it.
- A plain `docker compose up -d` doesn't rebuild: after changing `vite.config.ts`, `package.json` or a Dockerfile, use `--build` (or `--watch`, which rebuilds on those files).

### Keycloak (local stand-in for the friend's)

Keycloak 26.8 (`start-dev`), database `keycloak` in the shared Postgres. Admin console: http://localhost:8180/admin (`admin` / `admin`). Issuer: `http://localhost:8173/realms/typewrit` (Keycloak takes the host from the request; Vite keeps `Host` unchanged).

- **Realm `typewrit`** (`keycloak/import/typewrit-realm.json`), headless, like production:
  - Client `typewrit-web`: public, PKCE S256, redirects and post-logout redirects `http://localhost:8173/*`.
  - Client `typewrit-server` (secret `dev-only`): confidential, service account only, with `realm-management` `manage-users` + `view-users` and the default client scope **`kc-admin-api`** (Keycloak 26.8 answers 401 to admin API tokens without its audience; the debug log says "Expected audience not available in the token").
  - No registration, no password reset, no login with email, duplicate emails allowed, `VERIFY_PROFILE` off (or users without a last name get a Keycloak form).
  - Providers `google`, `github`, `facebook` (credentials from `.env`, see `.env.example`; `unset` without them) and the fake `dev`. All use the flow **"first login silent"**: only `idp-create-user-if-unique`, so first login creates the user without asking anything and never links to an existing user.
  - Facebook's button is greyed out ("Coming soon") until its OAuth app exists; the realm already has the provider. Usernames `<provider>.<id>` (username template mappers: `${ALIAS}.${CLAIM.sub}` for google and dev, `${ALIAS}.${CLAIM.id}` for github and facebook, whose profiles have `id`, not `sub`; google's and github's templates are confirmed in production (`google.<number>`, `github.<number>`); facebook's is untested).
- **Realm `dev-idp`** (dev only, never in production): the **fake provider** behind `dev`, so tests can log in without real Google/GitHub accounts. Users `dev`/`dev`, `ada`/`ada`, and `dev2`/`dev2`, which shares dev's email to check that the same email at two providers stays two users. Its login form is the only Keycloak page anyone sees, and only in dev.
  - The `dev` provider has `disableUserInfo`: the browser gets tokens via `localhost:8173` but Keycloak calls dev-idp as `keycloak:8080`, so the userinfo call fails the issuer check. The ID token carries everything.
- Realm files are imported only when the realm doesn't exist. After editing one: delete the realm (admin console or `DELETE /admin/realms/<name>`) and `docker compose restart keycloak`. `${VAR:default}` placeholders in them are filled from Keycloak's environment.
- Verified with a script that logs in like a browser (`kc_idp_hint=dev` → fake provider's form → back with a code → PKCE token exchange): no `typewrit` page shown; dev, ada and dev2 get their own `sub` (dev2 ≠ dev despite the same email); logging in again gives the same `sub`; tokens carry `given_name` and `email`. Browsers send Keycloak's `Secure` cookies to `http://localhost`; a test client must too.

- Keycloak's host port is **8180**, not 8080: CVAT's Traefik (another project on this machine, auto-restarting) holds 8080.

### Checks without Node on the host

Run them in a `node:24-slim` container, **streaming the folder in with tar instead of a bind mount** (Docker Desktop has hung during bind-mounted checks on this machine): `tar -C web --exclude=node_modules --exclude=dist -cf - . | timeout 400 docker run -i --rm -e IBM_TELEMETRY_DISABLED=true node:24-slim sh -c "mkdir /app && cd /app && tar -xf - && …"`. Files to bring back (a lockfile, generated migrations) come out the same way (`tar -cf - …` to stdout).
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
- Server env (compose): `DATABASE_URL`, `OIDC_ISSUER`, `OIDC_JWKS_URL`, `OIDC_CLIENT_ID`, `PROJECTS_DIR`, `DEV_LOGIN`, `METRICS_TIMEZONE` (optional), `UMAMI_URL` + `UMAMI_WEBSITE_ID` (optional, both or nothing), `KEYCLOAK_URL` + `KEYCLOAK_CLIENT_SECRET` (optional, both or nothing: the admin API; `KEYCLOAK_REALM` default `typewrit`, `KEYCLOAK_CLIENT_ID` default `typewrit-server`).
- Realm files take `${APP_URL:http://localhost:8173}` (the app's redirects) and `${KC_PUBLIC_URL:…}` (the dev-idp's browser-facing URL); the fake provider calls dev-idp at `http://localhost:8080` (Keycloak calling itself). The production realm is set up by hand in the friend's Keycloak (no file; what it must contain is in `deploy/README.md`).
- Theme: cookie `typewrit-theme` (`g10` / `g100`), else the OS; `index.html` sets it before CSS loads; the header toggles it.
- **Design rule:** screens copy typewrit-old's design exactly (its components, CSS and `design/DESIGN.md` in `../typewrit-old`); only what new features need changes. List the deliberate differences when porting.
- **Login and sign-up** = the old Keycloakify login page (`keycloak-theme/src/login/pages/Auth.svelte`), ported 1:1 into `login/AuthLayout.svelte`: left hero on the page colour (brand 32 px, "Writing reports can be **fun.**" 56/64 px light, the pitch, the demo card with real Monaco and the fake PDF, rising in once Monaco has drawn), right panel on `--cds-layer-01` with the theme toggle (48 px, top right) and a 400 px column; below 1000 px only the panel. Differences, because login is OAuth only: no email/password form, no Log in | Register switch, no "or with email", no remember me / forgot password; instead h2 "Welcome", full-width tertiary provider buttons (+ the dev-only test user) and the Terms/Privacy links. The sign-up page (`/welcome`, new) uses the same layout: h2 "Nice to meet you", the 48 px name field on `--cds-field-02`, the ToS checkbox, the 56 px `.btn-main` "Start writing". No app header on these pages.
- Brand (`web/src/app.css`, from typewrit-old, together with `--surface-shadow`, `--btn-*`, `--divider`, `--pdf-bg`, `--notice-shadow`, `.btn-main` and the header tweaks): `--brand-gradient` per theme (light `#0f62fe → #8a3ffc → #d02670`, dark `#78a9ff → #be95ff → #ff7eb6`), `.logo` (gradient square, 24 px; `.logo.big` 32 px) around `lib/LogoGlyph.svelte`: the Georgia Italic ∂ traced to a path (as in `public/favicon.svg`, which switches light/dark with `prefers-color-scheme`), so it looks the same without Georgia (Linux), `.gradient-text` (the "fun" in the motto).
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
    - Typst compiles run in the browser, so the server never sees them. Decided (2026-12-14): **not counted for now**, kept as a maybe (the browser would report them in batches into `compiles` with a `where` column).
  - `presence`: user, project, connected, disconnected (Hocuspocus hooks). **No country.** Gives daily/weekly/monthly active users, session length, collaborators per project. "Online now" comes from Hocuspocus's open connections in memory.
  - **Countries without tracking people:** a user's country is never stored with their id beyond one period, or the rows become a per-person travel log. The country comes from Cloudflare's `CF-IPCountry` header (no IP stored, no geo database; empty locally; trustworthy only because the server is reachable through the tunnel alone).
    - `country_seen`: period (day / week / month), country, hash(user id + that period's salt). Counts distinct active users per country per period. The salt is deleted when the period ends, so the table is anonymous from then on (kept forever).
    - Sign-ups per country: a counter per country and month, incremented at sign-up. Users have no country field.
    - Given up on purpose: anything that follows one person's country over time.
  - **Storage use:** per project (the Yjs document's size in `documents` + its blobs on disk), per user (the projects they own) and in total (database and `PROJECTS_DIR`). Sampled nightly into a table (project, bytes in documents, bytes in blobs, number of files, date) so growth shows over time; the admin site shows the biggest projects and users and the total against the volume's size. Later maybe quotas (the admin site's settings).
  - `events` (user, name, props jsonb, time) for feature usage: `POST /api/events` `{ events: [{ name, props? }] }` (1–50, names `[a-z0-9_.:-]`, props a small object) is built; **nothing sends any yet** (decide what to track once the admin site shows the basics).
  - **Retention:** detailed rows (`presence`, `compiles`, `events`) are kept 24 months (two academic years), then deleted. Before that, a nightly job rolls them up into `daily_stats` (no user ids, kept forever): active users, sessions, new users, compiles, compile times, with **weekly and monthly** distinct counts computed while the rows still exist (daily counts don't add up). Choose the rollup's columns generously: old data only answers the questions it has columns for.
- **As built (stage 1, `server/src/metrics.ts`, migration `0005_metrics`):** days, weeks (from Monday) and months are calendar periods in `METRICS_TIMEZONE` (server env, default `Europe/Stockholm`: the admins' time zone; UTC until migration `0007` recomputed every day).
  - Every request through `requireUser` counts the user once a day (memo in memory): a `country_seen` row per period with `sha256(salt + user id)` and `CF-IPCountry` (`XX` if missing, e.g. locally), salts in `metric_salts` with `ends_at`; `users.last_active_at` updated.
  - `POST /api/signup` adds 1 to `signup_countries` (month, country) when it creates the row (not when someone re-accepts the ToS).
  - A job in the server (at start, then hourly; safe because there's exactly one replica; a CronJob isn't an allowed kind anyway): deletes ended salts; once a day `storage_samples` (per project: document bytes, blob bytes, whole folder, number of files; no foreign key, the history outlives the project) and the totals in `daily_stats` (database size, `PROJECTS_DIR`, volume size and free); rolls up every finished day missing in `daily_stats` (backfills from the first user); then deletes `presence`, `compiles`, `events` older than 24 months.
  - `daily_stats` columns: users total/new, active users (from `country_seen`, null before it existed), editors, sessions, session minutes total/p50/p95, projects edited/collaborative (2+ people)/total/per type/created, compiles total/failed/timed out/Recompile, compile ms p50/p95/max, pages p50, events. Weekly and monthly active users come straight from `country_seen` (calendar weeks and months, kept forever).
- **Admin site** in the app at `/admin`. **Admins are a Keycloak realm role `typewrit-admin`** (given in Keycloak's admin console, read from the access token's `realm_access.roles`; the user has admin rights in the friend's realm). The dev realm file defines the role (production: made by hand); locally the dev realm's `dev` provider has a claim-to-role mapper giving it to the `dev` test user only (`preferred_username` = `dev`). Our own dashboard, no Grafana; charts with **Carbon Charts** (`@carbon/charts-svelte`, approved; its stylesheet only touches `.cds--cc--` classes). Shows activity as totals, never as one person's timeline. No "registration open / invite-only" setting: strangers are welcome. Quotas maybe later.
  - **As built (stage 2):** `server/src/admin.ts` behind `requireUser` + the role (403 `admins only`); `/api/me` says `admin: true`. The header shows an Admin button (Dashboard icon) to admins; `/admin` loads `admin/Admin.svelte` lazily (its own ~400 KB chunk), tabs Overview / Users / Projects (`#users`, `#projects`).
  - Overview (`GET /api/admin/overview`, refreshed every 30 s): tiles (online now from Hocuspocus's open connections, active today / this week / this month, users with new today and blocked, projects, compiles today, storage = `PROJECTS_DIR` + database, with the free space of the disk underneath: the volume's own size isn't measurable, since `statfs` sees the whole disk it lives on, e.g. Docker's virtual disk locally, the node's disk with `local-path`); charts for the last 90 days (people per day: active, editing, new; weekly and monthly active; compiles per day ok/failed; compile time p50/p95; active this month and sign-ups by country; storage); biggest projects and users (latest storage sample).
  - Users (`GET /api/admin/users?q=`, name / email / id, 200 max): joined, last active, projects owned and shared, storage owned; ⋮ Block / Unblock (`POST …/users/:id/block { blocked }`) and Delete (`DELETE …/users/:id`, asks first). Not yourself.
    - **Blocked** (`users.blocked_at`): every API route answers 403 `blocked`, Hocuspocus refuses them, their open editors close; `/api/me` says `blocked: true` and the app shows "Your account is paused".
    - **Delete**: the user, the projects they own (rows and folders) and their memberships, in one transaction; open editors of them and of those projects close. Their Keycloak user is deleted too (`deleteAccount`, shared with Delete my account); if that fails, the admin sees a notice. Logging in again with the same provider account starts a new, empty account: blocking keeps someone out.
  - Projects (`GET /api/admin/projects?q=`, name or owner): type, owner, people, size and files (latest sample), LaTeX compiles in 30 days and failures, last failed compile, last edited. No contents, no link into the project.
  - Times come from the API as milliseconds, sizes as numbers. Shown as `en-GB` (13 Dec 2026, 24-hour clock) in the browser's time zone; the charts too.
  - Carbon Charts' install step runs IBM's telemetry (`@ibm/telemetry-js`) unless `IBM_TELEMETRY_DISABLED=true`: set in `web/Dockerfile` (so compose and CI) and in every check container.
- **Umami** (self-hosted, its own database on our Postgres) for **visits only**: page views, referrers, countries, browsers and devices, landing pages, how many visitors become users. Anonymous and cookieless. Not for app usage (that's our tables). No `umami.identify`. Automatic tracking off (`data-auto-track="false"`); `App.svelte`'s router reports each page with the **route, not the URL** (`/p/:id`, never a project id). Umami custom events only for anonymous visit questions (e.g. a landing-page button), never with ids.
  - **As built:** chart `templates/umami.yaml` (only with `umami.enabled`): Deployment + Service `typewrit-umami`, image `ghcr.io/umami-software/umami:3.5.1`, `DISABLE_TELEMETRY`, probes `/api/heartbeat`, 50m / 256Mi, 512Mi limit; values `umami.enabled` (false), `url`, `websiteId` (empty until the website exists). The server gets `UMAMI_URL` / `UMAMI_WEBSITE_ID` only when both are set, and `/api/config` passes them on (`umami: null` otherwise).
  - `web/src/lib/umami.ts` loads `<url>/script.js` with `data-auto-track="false"` and **`data-do-not-track="true"`** (decided), and `App.svelte` reports the page shown as a route: `/login`, `/welcome`, `/`, `/p/:id`, `/join/:token`, `/admin`, `/paused`, `/terms`, `/privacy` (url and title; never `/callback`, ids, tokens or query strings). The referrer is sent only when it's another site (Chrome trims it to the origin). No cookies or storage (checked).
  - Locally: service `umami` on http://localhost:3100 (`admin` / `umami`), database `umami` in the dev Postgres, the local website's id in `.env` (`UMAMI_WEBSITE_ID`). Umami silently drops headless browsers (`HeadlessChrome` user agent): tests must override the user agent.
- **GDPR:** analytics first-party, in our database, no cookies beyond the strictly necessary (session, theme), so no consent banner. Still needed: privacy policy and terms (list Umami and every other service), retention periods, EU hosting if possible, only name and email from the providers. The privacy policy is linked, not accepted (account data is processed because the service needs it, not by consent).
  - **As built:** the header's Log out button became an **account menu** (Carbon `ProfileMenu`, avatar with initials): Download my data, Delete my account, Log out.
    - **Download my data** (`GET /api/me/export`): a zip with `README.txt`, `account.json`, `projects.json` (projects you're in, your role), `sessions.json` (presence), `compiles.json`, `events.json` and `projects/<name>/…` (every project you're in, files as in Download project).
    - **Delete my account** (`DELETE /api/me` `{ name }`, must equal your display name, else 400): a danger dialog where you type your name, warns when projects you own are shared with others (they go too), offers Download my data first. Deletes the projects you own (rows and folders), the user row (memberships, presence, compiles, events cascade), closes open editors, then the Keycloak user. The browser drops its tokens and the login page says goodbye (`sessionStorage` `typewrit-goodbye`, shown once).
    - `country_seen` and `signup_countries` keep nothing that points to the person (salted hashes, counters); `daily_stats` has no user ids; `storage_samples` keeps project ids and sizes (the history outlives the project).
    - **Unfinished sign-ups:** Keycloak creates a user at the first login even if `/welcome` is never finished. The hourly job (`cleanupUnfinishedSignups`) deletes Keycloak users with a provider username (`google.`, `github.`, `facebook.`, `dev.`) older than 7 days without a `users` row (admins and service accounts are never touched).
    - All three need `KEYCLOAK_URL` + `KEYCLOAK_CLIENT_SECRET`; without them accounts are deleted in our database only and the cleanup does nothing.
- Suggested, not decided: nightly backups of Postgres and the projects volume, GlitchTip (browser errors), Uptime Kuma.

## Server basics

- `GET /healthz`: liveness, answers without touching the database (a database outage must not restart the pod).
- `GET /readyz`: readiness, `select 1` against Postgres; 503 takes the pod out of the Service without restarting it.
- Closes cleanly on SIGTERM. Production web image: `nginx-unprivileged` on port 8080, `/healthz`, SPA fallback to `index.html`, `/assets/` cached forever. No `/api` proxy in nginx: in production the **ingress** routes `/api` to the server's port 3000 and `/collab` (WebSocket) to its port 3001.

## Deployment (decided)

- Production at `typewrit.app`, on a friend's k3s cluster (the "cluster owner") with his Argo CD. **Prod only** (no dev/staging environment in the cluster). Set up together on his machine on 2026-12-13 (commits `4dd0a9a`, `77c33c9`); `deploy/README.md` is the contract between both sides.
- **A Helm chart in `deploy/`, not plain manifests.** No Bitnami charts. Release name `typewrit`, namespace `typewrit`.
- **The chart may only render Deployment, Service and PersistentVolumeClaim** (ConfigMap / SealedSecret if ever needed). No Ingress, Postgres `Cluster`, ServiceAccount or Secret: **check with the cluster owner before adding any other kind.** His Ingress and database depend on our names (Services `typewrit-server` with ports `api`/`collab`, `typewrit-web` with `http`, PVC `typewrit-projects`, Secret `typewrit-db-app`): tell him if they change.
- **Namespace quota:** CPU requests 2, memory requests 2Gi, memory limits 4Gi, storage 30Gi (including his 5Gi database), 20 pods. Every container sets requests and a memory limit. Now used: 260m CPU / 544Mi requests, 2176Mi limits, 20Gi + 5Gi storage.
- **Images:** GitHub Actions builds them to GHCR and **commits the new tags to the chart itself** (not Argo CD Image Updater). Argo deploys from the repo.
- **What the cluster owner provides:**
  - **Postgres** (CloudNativePG): `Cluster` `typewrit-db`, database and owner `typewrit`; the server reads `uri` from the generated Secret `typewrit-db-app`. Umami's database: ask him. Backups later.
  - **Ingress** for `typewrit.app` on a dedicated Traefik entrypoint: `/api` → server `api` (3000), `/collab` (WebSocket) → server `collab` (3001), `/` → web `http` (8080).
  - **Keycloak** at `https://auth.typewrit.app`, realm `typewrit` (already exists there: **never re-import or replace it**; realm changes are made by hand in his admin console; `deploy/README.md` lists what it must contain).
  - **His own Argo CD Application** (path `deploy/chart/typewrit`). `deploy/argocd/typewrit.yaml` is only for a cluster we'd own; not used on his.
- **No Keycloakify:** the login page is the app's own; its "Continue with Google / GitHub" buttons send `kc_idp_hint=<provider>` so Keycloak goes straight to the provider and never shows its own pages (Facebook greyed out until its OAuth app exists). Realm side: providers named `google`, `github`, `facebook`; first login asks nothing; no account linking; duplicate emails allowed. First login lands on the app's own `/welcome` (name, ToS).
- **Umami** for anonymous visit analytics, its own host `umami.typewrit.app`. **The friend provides** the role and database `umami` in `typewrit-db`, the Secret `typewrit-umami` (`DATABASE_URL`, `APP_SECRET`; created by him, values never in the repo, not even sealed: his wish) and the Ingress. Change its first login `admin` / `umami` right after the first start.
- **Secrets** are never committed, not even as SealedSecrets: the cluster owner creates the Secrets the chart reads (`typewrit-db-app` via CNPG, `typewrit-umami`, `typewrit-keycloak` with `KEYCLOAK_CLIENT_SECRET`, optional in the chart). His Sealed Secrets certificate exists if that ever changes (not in the repo).
- **The server:** exactly 1 replica with the `Recreate` strategy (collaboration and compile state live in memory, and the projects volume is ReadWriteOnce).
- **Traffic:** the friend's cluster opens no ports. A Cloudflare Tunnel routes `typewrit.app` and `*.typewrit.app` to his Traefik; Cloudflare terminates TLS. Subdomains must be one level deep (the certificate covers `*.typewrit.app`). WebSockets pass through.
  - Traefik sees plain HTTP from cloudflared; our app builds URLs from `location.origin` and doesn't care; Keycloak needs `KC_HOSTNAME=https://auth.typewrit.app` or trusted forwarded headers.
  - Visitor country and IP arrive as Cloudflare's `CF-IPCountry` / `CF-Connecting-IP` headers.
- **As built:**
  - Chart `deploy/chart/typewrit`: server Deployment (1 replica, `Recreate`, uid/gid/fsGroup 1000 = TeX Live's `texlive`, probes `/healthz` startup+liveness and `/readyz` readiness) and Service, PVC `typewrit-projects` for `PROJECTS_DIR` (kept on uninstall), web Deployment (nginx, `/healthz`) and Service. Values: `serverTag` / `webTag` (written by CI), `oidc` (issuer, JWKS URL, client id), `keycloak` (admin API: url, realm, clientId; the secret from the Secret `typewrit-keycloak`, `optional: true`), `devLogin` (false), sizes, storage class, resources.
  - `.github/workflows/build.yaml`: on push to `main` touching `server/`, `web/` or the workflow: builds only the changed images (the server job frees runner disk first: TeX Live), pushes `ghcr.io/vincent-gustafsson/typewrit-{server,web}:<short sha>` (public packages), then commits `deploy: <sha>` with the new tags to `values.yaml` (as `github-actions[bot]`; such commits start no workflow). **`git pull --rebase` before pushing after a build.**
- Checking the chart without a cluster: `helm lint` / `helm template` with the `alpine/helm:3` image in Docker; the render must contain only Deployment, Service and PersistentVolumeClaim.
- Open questions for the friend: backups, realm-only admin access for us.
