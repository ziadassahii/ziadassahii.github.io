# Ziad As-Sahi — Personal Website

Software engineer (AI + full-stack) personal site: oxblood design, dark/light themes,
EN/AR (RTL)/DE/ES, GitHub + LeetCode widgets, animated intro, section panels with a
tab-fill opener, and an **Ask Me Anything** system wired to X.

- Live (GitHub Pages): https://ziadassahii.github.io/
- Custom domain (pending is-a.dev approval): https://ziadassahi.is-a.dev/
- Cloudflare Pages (recommended host + Ask backend): https://ziadassahi.pages.dev/ *(after setup below)*

## Latest updates

- **Ask Me Anything — classic Twitter navy theme** (`#15202b` / `#1da1f2`), bird logo in the
  home bar, dialog title and feed badge; the home bar is one step darker than the dialog.
- **Ask backend (Cloudflare Pages Functions + D1)** — see below. Questions are stored,
  emailed to the owner, answered from the site (Reply/Quote/Post on X), and **deleted from
  the public site lists as soon as they are answered** (the answer lives on the X post).
- **Weekly filter:** pending questions older than 7 days expire; a weekly cleanup endpoint
  deletes them (and prunes posted rows after 90 days) and can email a weekly digest.
- **Intro restored** to the transparent glass stage (floating tools/hardware) with a CRT/TV
  finish: power-on beam, scanlines + aperture grille, rolling hum bar, phosphor/RGB fringe,
  pointer parallax. One single intro; click/key/wheel skips; reduced-motion skips instantly.
- **Tab opener matched to the reference video:** the clicked tab's pill fills out to a
  full-bleed sheet with big rounded corners (radius eases out linearly), the page you are on
  stays visible underneath (no home flash between tabs), then the colour washes away over
  the incoming panel.
- **Decorative arrows + bio project chips** (ALIGN, Dental Palace, and future bio projects)
  in warm beige; hero-note/photo-hint words beside the arrows share the beige.
- **Browser tab:** photo favicon (128px + apple-touch 180px) and title
  `Assahi - Software Engineer` in every language.
- **Contact panel:** availability pill under the social icons
  (“Available now · I reply within 24 hours”, translated).
- **About panel:** sticky mini-index (Overview / Tools / How I can help) that tracks the
  section on screen — handy on mobile long scrolls.
- **Work hover:** hovering the Work tab opens the project sheet only; a project's floating
  preview appears only when you hover that project row (chip + arrow flip together).
- **LeetCode widget** back to the original solved/bars presentation.
- New CV (`design/brief-v8/Ziad_As-Sahi_CV.pdf`), upgraded duotone/glossy icon system,
  Work vertical sheet with floating previews, ANYFIX “coming soon” row.

## Run locally

```bash
python3 -m http.server 8765   # from this folder
# site:    http://localhost:8765/
# preview: http://localhost:8765/design/brief-v8/index.html?v=r31
```

## Deploy — GitHub Pages (static)

Push this folder's contents to the `ziadassahii.github.io` repo (`main` branch); Pages
rebuilds automatically on every push. When the is-a.dev PR is merged, the `CNAME` file in
this root already points to `ziadassahi.is-a.dev` — then set the same custom domain under
Repo → Settings → Pages → Custom domain and enable **Enforce HTTPS**.

## Deploy — Cloudflare Pages + Ask backend (recommended, free)

One project serves the static site **and** the Ask API (`/functions`).

1. Push this repo to GitHub.
2. Cloudflare dashboard → **Workers & Pages → Create → Pages → Connect to Git** → select
   the repo. Build settings: framework preset **None**, build command **empty**,
   output directory `.`. (Or CLI: `npx wrangler pages deploy . --project-name ziadassahi`.)
3. Create the database: `npx wrangler d1 create ziad-ask`, paste the printed
   `database_id` into `wrangler.toml`, then run the schema:
   `npx wrangler d1 execute ziad-ask --file=schema.sql --remote`
   (or paste `schema.sql` into the D1 console).
4. Set environment variables (Pages project → Settings → Variables and Secrets):

   | Variable | Required | What it does |
   |---|---|---|
   | `ADMIN_PASSWORD` | yes, to answer | Owner sign-in password for answering |
   | `CRON_SECRET` | yes, for weekly cleanup | Shared secret for the cleanup endpoint |
   | `RESEND_API_KEY` + `NOTIFY_EMAIL` | optional | Email notifications (new question + weekly digest) |
   | `NOTIFY_FROM` | optional | From address shown on those emails |
   | `X_ACCESS_TOKEN` | optional | Publishes answers directly on X via the X API |
   | `X_HANDLE` | optional | Defaults to `ziadassahi` |

5. The site auto-detects `*.pages.dev` and calls same-origin `/api/ask`,
   `/api/questions`, `/api/answer`. Everywhere else (localhost, GitHub Pages) it keeps the
   no-backend flow: questions open an X compose intent and are stored locally only.
6. Custom domain later: Pages → Custom domains → add `ziadassahi.is-a.dev` (after the
   is-a.dev PR) or your own `.me` domain, with a CNAME to `<project>.pages.dev`.

Local Functions dev: copy `.dev.vars.example` to `.dev.vars` (never commit it — it's
gitignored), then `npx wrangler pages dev . --d1=DB`.

## Ask Me Anything — flow

- **Visitor asks** (home bar or dialog) → `POST /api/ask` saves it as `pending`,
  rate-limited to 10/hour per IP (IP stored hashed only), and emails the owner via Resend
  when configured.
- **Public feed** (`GET /api/questions`) lists **pending** questions only. Pending older
  than 7 days expire on read.
- **Owner answers:** open the site on the `.pages.dev` domain → Ask → **“I'm Ziad — owner
  sign-in”** → enter `ADMIN_PASSWORD` (kept in `sessionStorage` only) → answer boxes appear.
  - With `X_ACCESS_TOKEN` set: Reply/Quote/Post publishes via X API v2 and returns the
    tweet URL.
  - Without it: the answer is saved and you get an X compose-intent link to finish posting
    in one click.
  - Either way the question becomes `posted` and **leaves the site lists immediately** —
    the answer lives on the X post. Rows are kept admin-side only and pruned after 90 days.
- **Weekly cleanup:** schedule a free cron (e.g. cron-job.org) once a week:
  `GET https://<project>.pages.dev/api/cleanup?secret=$CRON_SECRET`
  (or header `x-cron-secret`). It emails a digest of pending questions, deletes pending
  older than 7 days, and prunes posted rows older than 90 days.

### Gmail notifications (Resend)

Create a Resend account → API key → set `RESEND_API_KEY` and
`NOTIFY_EMAIL=ziad.assahi.contact@gmail.com`. Until you verify a sending domain, mail is
sent from `onboarding@resend.dev` (fine for personal notifications; may land in spam —
verify your domain in Resend and set `NOTIFY_FROM` for clean delivery).

### Direct posting on X (optional)

Create an app at developer.x.com with OAuth2 scopes including `tweet.write`, generate a
long-lived user access token, and store it as `X_ACCESS_TOKEN`. Never put X secrets in
frontend files. Check the current API plan/pricing in the developer portal — tiers change.

## Project map

| Path | What |
|---|---|
| `index.html`, `styles/`, `scripts/`, `assets/` | Live static site |
| `design/brief-v8/` | Latest design preview (promote to root when ready) |
| `functions/api/ask.js` | Receive + store + email new questions |
| `functions/api/questions.js` | Public pending list (7-day lazy expiry) |
| `functions/api/answer.js` | Owner-only answer + X posting + remove from site |
| `functions/api/cleanup.js` | Weekly digest + expire/prune |
| `functions/_lib.js` | Shared helpers (JSON, email, owner auth) |
| `schema.sql` / `wrangler.toml` | D1 schema + Cloudflare config |

## Security notes

- Secrets (`ADMIN_PASSWORD`, `CRON_SECRET`, `RESEND_API_KEY`, `X_ACCESS_TOKEN`) live only
  in Cloudflare environment variables — never in this repo or the frontend.
- `/api/answer` requires the owner password; `/api/cleanup` requires `CRON_SECRET`.
- Question text is length-capped (1000 chars) and stored as plain text (rendered safely
  by the frontend via `textContent`).
