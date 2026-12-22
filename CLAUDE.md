# Attendance Tracker (LIVE) - project spec

Read this whole file before writing any code. Work in **Plan mode first**, then build stage by stage (see "Build stages"). Commit after each stage. Ask the owner before anything irreversible (deploying, deleting, changing security rules).

## 0. Context and hard constraints

- Owner is a student (Noida, India) with a working **local** attendance app (Python server + browser UI). A copy of its UI is in `reference/local-index.html`. **Never modify anything outside this project folder. The local app stays untouched.**
- This project is a separate **multi-user live website**:
  - Hosting: **GitHub Pages** (static files only, public repo, free).
  - Backend: **Firebase Spark (free) plan**: Authentication (Google sign-in) + Cloud Firestore. **No Cloud Functions, no Cloud Run, no paid services, no billing account.**
  - No build step, no framework, no npm needed to run it. Vanilla HTML/CSS/JS with ES modules. Firebase SDK imported from `https://www.gstatic.com/firebasejs/<exact pinned version>/...` (modular v10 or newer; check the current docs, pin an exact version, do not use "latest").
  - All paths must be **relative** (the site lives at `https://USER.github.io/REPO/`, not at the domain root).
- Dark UI only, animated, same look and feel as `reference/local-index.html` (reuse its CSS variables, statuses, colors, drawer, ring, count-up animations). Responsive, works on phones.
- Security first: the repo is public. Never commit secrets, service-account keys or private keys. (The Firebase *web config* object is public by design and is fine to commit. Data safety comes only from Firestore rules.)
- All user-controlled text (names, notes, class names, holiday names) must be rendered with `textContent` or escaped. **No `innerHTML` with user data** (XSS).

## 1. Users and roles

- **User**: signs in with Google, sees and edits only their own attendance.
- **Admin** (the owner): can read all users and their attendance (read-only), manage holidays and classes. Admin is decided by the existence of a document `admins/{uid}` that the owner creates by hand in the Firebase console. Do **not** hard-code an email or UID in code or rules.
- Admin never edits other people's attendance.

## 2. Features

### 2.1 Auth
- "Sign in with Google" using `signInWithPopup`. If the popup is blocked, fall back to `signInWithRedirect` and note in README that redirect sign-in can fail on browsers that block third-party storage; owner must test on a phone.
- Sign out button. Show name + photo.
- **Consent gate on first login:** show the privacy notice (see 2.9) with a required checkbox. Store `consentAt`. Block all app use until accepted.

### 2.2 Calendar (port from reference)
- Month grid, month navigation, Today button, animated cell pop-in and month slide.
- Statuses (keep keys identical to the local app so backups import): `school`, `leave`, `holiday`, `half`, `sick`, `exam`. Click a date -> side drawer (bottom sheet on mobile) with status buttons, a note field (max 300 chars), Clear button. Keyboard: 1-6 set status, Esc closes, arrows change month.
- Shared holidays (2.6) show on the calendar as "Holiday" unless the user marked that day themselves (user entry wins).

### 2.3 Attendance calculation (MUST match the local app exactly)
- Off days: every **Sunday**, and **2nd Saturday** (Saturday with date 8..14) by default. User setting `sat`: `"second"` (default) | `"all"` | `"none"`.
- Counting per marked day: `school` and `exam` = 1 attended; `half` = 0.5 attended + 0.5 absent; `leave` and `sick` = 1 absent; `holiday` = excluded.
- `attended = school + exam + 0.5*half`, `absent = leave + sick + 0.5*half`, `held = attended + absent` (this is "Working days").
- `pct = held ? attended / held * 100 : 0`.
- Marking a status on an off day still counts (it is just a marked day).
- Target `t = target/100` (default 75): if `pct >= target`: can_miss = `max(0, floor(attended / t - held))`; else: need_in_a_row = `ceil((t*held - attended) / (1 - t))`.
- Also show "N past working days unmarked, not counted" (past, non-off, not holiday, no entry).
- Streak: consecutive days back from today with `school`/`exam`/`half`; off days and holidays do not break it; an unmarked today does not break it.
- Views: "This month" and "All time" (all time = first entry to today).
- Use the **local** date (India time), never UTC, for date keys `YYYY-MM-DD`.
- **Test vector:** school=18, leave=2, half=1 -> attended 18.5, absent 2.5, held 21, pct 88.095..., target 75 -> can_miss = floor(18.5/0.75 - 21) = 3. Put this in a unit-style test file (`tests/calc.test.html` or a Node script) and keep the calculation in its own module (`calc.js`) with no DOM or Firebase dependency.

### 2.4 User settings
- Target % (1-100), Saturday rule, optional class code (see 2.7).
- **Import** from local app: textarea accepting the local app's backup text, which is JSON `{ "data": { "YYYY-MM-DD": { "s": "school", "n": "note" } }, "cfg": { "sat": "second"|"all"|"none"|true|false, "target": 75 } }`. Validate strictly, map legacy `sat` booleans to `"second"`, ask for confirmation, write in batches (max 500 writes per batch), never overwrite existing days unless the user ticks "overwrite".
- **Export** own data as JSON (same shape as the local backup) and CSV.
- **Delete my account and all my data**: delete every doc in `users/{uid}/days`, then `users/{uid}`, then the Auth user (handle `auth/requires-recent-login` by re-authenticating with Google and retrying). Confirmation required.

### 2.5 Extra user features
- Year heatmap (12 months, colored by status) and monthly attendance bar chart. Draw with inline SVG/CSS, **no chart libraries**.
- "What if" planner: slider for number of days I will skip / attend and the resulting %.
- Low-attendance banner when `pct < target`.
- Installable PWA: `manifest.json`, icons (generate simple SVG/PNG icons), service worker caching the app shell with relative scope, offline viewing and offline edits via Firestore persistent local cache.

### 2.6 Shared holidays (admin-managed)
- Collection `holidays/{autoId}`: `{ date: "YYYY-MM-DD", name: string, classId: string|null }`. `classId: null` applies to everyone; otherwise only to that class.
- Every signed-in user reads holidays where `classId == null` or `classId == their class` (two queries, merge, cache for the session).

### 2.7 Classes
- Collection `classes/{code}`: `{ name, createdAt }`. The document ID is the join code (6-8 random chars, e.g. `K7P4QX`).
- User joins by entering a code; the app does a `get` on `classes/{code}`; if it exists, saves `classId` on their user doc.
- Users may `get` a class by exact code but **must not be able to list classes** (codes must not be enumerable). Only admin can list/create/delete.

### 2.8 Admin dashboard (only rendered if `admins/{uid}` exists; rules enforce it anyway)
- Users table: avatar, name, email, class, **current-month attendance %**, month working days, last active, flag if below their own target. Sortable, searchable, filter by class.
- Click a user -> **read-only** calendar + stats + notes for that user.
- Holidays manager (add/delete, global or per class). Classes manager (create with generated code, rename, delete, copy code).
- Export current month for all users as CSV.
- **Read budget** (free tier is 50,000 reads/day): load the month for all users with **one collection-group query** on `days` filtered by `date` range (`where("date", ">=", start).where("date", "<=", end)`), compute stats client-side, cache the result for the session, no live listeners on other users' data, a manual "Refresh" button. Day documents therefore carry `uid` and `date` fields. Configure the needed collection-group index (provide `firestore.indexes.json` / field override instructions; the first failing query prints a console link that creates the index - tell the owner).

### 2.9 Privacy notice (shown at consent gate and at `privacy.html`)
Plain language, short. Must state: what is stored (Google name, email, photo, attendance entries and notes, class, settings); that **the admin can see all of it, including day-by-day entries and notes**; that data is stored in Google Firebase; do not write sensitive or personal information in notes; many users may be under 18 and should use the app only with parent/guardian knowledge; how to delete (the delete button, or contact the admin); no ads, no selling data, no tracking. Add a clearly marked `TODO(owner): review this text, including requirements for children's data under India's data protection law, before public launch.` Do not claim legal compliance anywhere.

## 3. Firestore data model

```
users/{uid}                 { name, email, photoURL, createdAt, lastActive, consentAt,
                              classId: string|null, cfg: { target: int 1..100, sat: "second"|"all"|"none" } }
users/{uid}/days/{YYYY-MM-DD}  { uid, date, s: status, n: string<=300 (optional), updatedAt }
admins/{uid}                { role: "admin" }          // created manually by owner
holidays/{id}               { date, name, classId|null }
classes/{code}              { name, createdAt }
```
- `lastActive` is written once per session at sign-in, not on every action.
- Day doc with no status and no note = delete the doc.
- Debounce note typing (>= 600 ms) to save writes (free tier: 20,000 writes/day).

## 4. Security rules (`firestore.rules`) - requirements

Write complete rules, default deny. Requirements:
- `isAdmin()` = `exists(/databases/$(database)/documents/admins/$(request.auth.uid))`.
- `users/{uid}`: owner create/read/update/delete. Admin read and list. Validate on write: only the allowed fields, types, `cfg.target` int 1..100, `cfg.sat` in the allowed set, `classId` null or string. Owner cannot write `admins`.
- `users/{uid}/days/{day}`: owner read/write/delete; doc ID must match `^[0-9]{4}-[0-9]{2}-[0-9]{2}$`; `request.resource.data.uid == request.auth.uid`; `date == day`; `s` in the six statuses; `n` a string <= 300 chars if present; no extra fields. Admin **read only**.
- Collection-group `days`: `match /{path=**}/days/{day} { allow read: if isAdmin(); }`. Users must NOT be able to read other users' days through a collection-group query.
- `admins/{id}`: a signed-in user may `get` only their own doc; nobody can write or list.
- `holidays/{id}`: read for any signed-in user; write only admin; validate fields.
- `classes/{code}`: `get` for any signed-in user, `list` and writes admin only.
- Never use `allow read, write: if true` or time-based open rules. Never weaken a rule to "make an error go away" - explain the error and ask the owner.

## 5. Tests

1. `calc.js` tests including the test vector in 2.3 and edge cases (empty month, 100%, 0%, month crossing, 2nd Saturday = dates 8..14, leap February).
2. If Node and Java are available: Firebase Emulator + `@firebase/rules-unit-testing` tests for every rule above (user A cannot read/write user B; non-admin cannot read admin docs or do collection-group reads; invalid docs rejected; class listing denied). If not available, say so and instead produce `TESTING.md` with a **manual two-account checklist** covering the same cases.
3. Manual checklist in `TESTING.md` (owner runs it with two different Google accounts before sharing the link).

## 6. Build stages (commit after each; stop and report after each)

1. Skeleton: file layout, dark UI shell, `firebase-config.js` (placeholder), Google sign-in/out, consent gate, user doc creation.
2. Calendar + drawer + saving/loading own days; Firestore persistent cache.
3. `calc.js` + stats panel, ring, streak, settings, import/export, delete account. Tests for `calc.js`.
4. `firestore.rules` + tests/`TESTING.md`. **Stop here and have the owner publish the rules and test with two accounts before continuing.**
5. Admin dashboard + user drill-down + CSV export + collection-group index.
6. Shared holidays + classes.
7. Extras: heatmap, bar chart, planner, banners.
8. PWA (manifest, service worker, icons) and offline behavior.
9. README (setup, deploy to GitHub Pages, how to make an admin), `privacy.html`, final review of rules and XSS, deploy checklist.

## 7. Owner steps (Claude Code must remind the owner at the right stage and wait)

- Create Firebase project (Spark, no billing), enable Google sign-in, add `USERNAME.github.io` to Authentication -> Settings -> Authorized domains, create Firestore (production mode, nearest region), register a Web app, paste `firebaseConfig` into `firebase-config.js`.
- Publish `firestore.rules` by pasting it into Firebase console -> Firestore -> Rules -> Publish (no CLI needed).
- Create the admin: after first sign-in copy the user's UID from Authentication -> Users; in Firestore create `admins/<that UID>` with field `role = "admin"`.
- Enable GitHub Pages (Settings -> Pages -> Deploy from branch -> main -> / root).
- Run the manual test checklist with two Google accounts before sharing.

## 8. Working agreement

- Ask before running `git push`, deploy commands, or anything that touches accounts. Never run commands with `--force`.
- Do not add dependencies, libraries or build tooling without asking. Prefer small, readable files over cleverness.
- After each stage, list what was built, what is untested, and what the owner must do next. Be honest about anything not verified.
