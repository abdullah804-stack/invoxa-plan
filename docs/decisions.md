# Decisions

Week 1 asks for several product decisions up front. Each one is recorded here with the date
it was made, so later weeks do not reopen it by accident.

## 21 November 2026 — Week 1

### Package manager and workspaces

**npm workspaces**, committed `package-lock.json`. Node 22+ everywhere. The plan allows "npm or
pnpm"; npm ships with Node, keeps the lockfile single-file and is what CI uses with `npm ci`.

### Extra invoice languages: **Spanish and French**

English is required. Spanish and French were chosen because both are widely traded invoicing
languages and **neither needs right-to-left layout**, which the plan flags as extra work and an
extra embedded font for Urdu or Arabic. Adding Arabic or Urdu later is a separate decision with
a real budget, not a swap of a dictionary file.

### Gemini free tier

**Accepted for real customers, with the one-time notice the plan requires** (prompts go to
Google and may be used to improve its products; no addresses, emails or invoices are sent).
Model name stays in `GEMINI_MODEL` so it can change without a release. If a paid tier becomes
necessary, the manual form always remains the fallback and nothing else in the product breaks.

### Free hosts

- API: **Render free web service** (512 MB, sleeps after 15 minutes) — see `docs/limits.md`.
- Web build: **Netlify free** (commercial use allowed; Vercel free is non-commercial).
- Database: **MongoDB Atlas free cluster** (512 MB including indexes).
- Both host accounts still need to be created; nothing is deployed in M0/M1.

### Brand defaults

The "Paper and Sage" light palette from the plan is the default brand colour (`#1F5F4A`), with
the Classic template and the Manrope/Inter pairing. Both themes ship from M4.

### Repository visibility

The plan calls for a **private** repository. The connected repository
(`abdullah804-stack/invoxa-plan`) is currently **public**. This needs a decision from the owner:
either switch it to private in GitHub settings, or accept that the code is public. No secrets
are ever committed either way, but a public repo exposes the product before release.

## 21 November 2026 — Week 2

### bcryptjs instead of native bcrypt

The plan says "bcrypt cost 12". `bcryptjs` is used because it is the same bcrypt algorithm
(cost 12, `$2b$` hashes are interchangeable) without a native build step, which fails often on
Windows and needs a compiler on the deploy host. Hashes produced here verify with any bcrypt
library, so this is a packaging choice, not a change of algorithm.

### API framework: Fastify 5

The plan allows Fastify or Express. Fastify gives schema-level body limits, a first-class
error handler and `inject()` for tests without an open port.

### Rate limiting details

`@fastify/rate-limit` v10 throws the `errorResponseBuilder` result at the error handler, so the
builder returns an `Error` carrying `statusCode: 429`; the response body is still the one
`{ error: { code, message, details } }` shape. Health checks are exempt so a keep-warm ping is
never throttled. Rate-limit bucketing decodes the JWT subject without verifying the signature —
it is used only to pick a bucket, never to authorise.

### CI secret scan: gitleaks binary, not gitleaks-action

The plan asks for gitleaks in CI; it does not require the wrapper action. `gitleaks-action@v2`
failed on this repository and its log is only readable with admin rights, so CI installs the
pinned release (`8.30.1`) and runs `gitleaks git .` with the committed `.gitleaks.toml`. One
false positive came from the deterministic test signing key; the key is now assembled at
runtime and the historical fixture is allowlisted by content, so the whole history scans clean.

## 21 November 2026 — Week 3

### One permission helper

`scoped.ts` had `assertAction`, an exact copy of `requireAction` in `tenant.ts`. The copy was
removed; `requireAction` is now the only role check a route can call after `resolveTenant`.

### Numbering is a counter on the business

The plan's rule is an atomic `findOneAndUpdate` with `$inc`. The counter lives on the business
(`counters.invoice`, `counters.estimate`, `counters.credit_note`), so two parallel issues of
different documents serialise on that one document and can never take the same number. The
number is formatted from the business prefix and the returned counter. A failed save after the
increment leaves a gap, which the plan allows; nothing ever reuses a number.

### Mark paid records a settlement payment

`paid` is set when the balance reaches zero, and `paid = sum of payments`. Mark paid therefore
records a payment for the remaining balance (method `other`) flagged internally as a settlement;
undo to sent removes exactly that payment and leaves real recorded payments alone. Without this,
an invoice marked paid would report money as received that no payment record accounts for.

### Delete a client: archive when history needs it

An unused client is deleted. A client referenced by any non-draft document is archived instead,
so an issued invoice keeps the client name it was sent with. Drafts that pointed at a deleted
client keep their own client snapshot.

### List paging uses keyset cursors

Lists return `{ documents, nextCursor }`; the cursor carries the last row's sort value and id and
the next query continues strictly after it. This avoids `skip` slowing down and avoids rows
repeating while new documents arrive.

### Still open

- Final name check against app stores, trademark databases and `.com`/`.app` domains.
- A real Android phone for dev-build testing (PDF sharing and notifications).
- Accounts: MongoDB Atlas, Google AI Studio, Expo, Render, Netlify.

## 23 November 2026 — Week 4

### Expo Router with one gate in the root layout

The route tree is `welcome`, `login`, `register`, `(tabs)/index`, `(tabs)/invoices`,
`(tabs)/settings` and `onboarding` as a modal. One effect in `app/_layout.tsx` owns the gate, so
adding a screen cannot accidentally leave a signed-out user inside the app or a signed-in user
on an auth screen. There are no per-group guard layouts to keep in sync.

### Session snapshot in SecureStore, not a network call at boot

Starting the app restores the token, user and business list from SecureStore and then refreshes
`GET /auth/me` in the background. The alternative (a required network round trip at boot) made
"restart and still be signed in" depend on Render's free host being awake. A 401 still clears
SecureStore; a network failure keeps the snapshot.

### No gesture library for one row action

`react-native-gesture-handler` 3.3 (the version Expo SDK 58 installs) no longer ships the legacy
`Swipeable`, and its replacement needs Reanimated and a Babel plugin. Swipe-to-duplicate is one
interaction, so `SwipeRow` is a small `PanResponder` + `Animated` component instead. It works on
iOS, Android and web without another native dependency; the dependency was removed again.

### Native brand preview until the real renderer arrives

The plan suggests a simple HTML preview in week 4. Rendering HTML needs `react-native-webview`,
another native dependency that the real renderer replaces in M6 anyway. `BrandPreview` draws the
same header, bill-to, one line and total natively from the chosen colour and logo, so the
onboarding preview is live and M6 swaps the component for `renderInvoiceHtml` without touching
the flow.

### Theme preference and tokens

`src/theme/tokens.ts` holds one light and one dark palette, spacing, radii, the type scale and
the contrast helper. The preference (light, dark or system) is stored in SecureStore rather than
adding AsyncStorage for one string. On the web build SecureStore is unavailable, so a small
storage wrapper falls back to `localStorage` and then to memory.

### React Query for the API cache

The app uses one query client. Query keys include the active business ID, so a future business
switch cannot show another business's cached figures. Lists use cursor paging through
`useInfiniteQuery`, matching the M3 API; nothing is fetched with `skip`.

### Versions installed for M4

Expo SDK 58 with React 19.3 and React Native 0.88, Expo Router 58, React Query 5, Manrope and
Inter through `@expo-google-fonts`. `npm audit` reports three moderate advisories from Expo's
`@expo/fingerprint` → `minimatch` chain with no high or critical findings; CI gates on high and
above. They are build-time tooling, not shipped code, and Expo owns the fix.

## 23 November 2026 — Week 5

### Client totals come from one server read

The client screen needs billed, paid and outstanding per currency. Folding the client's document
list on the phone would be wrong past one page and would duplicate cancellation rules. M5 adds
`GET /clients/:id`, which reads that client's documents and reuses `computeOutstanding` exactly
as the dashboard summary does, so both screens can never disagree. The response carries the
client, one row per currency and the 20 most recently touched documents.

### The editor previews with the shared totals function, the server stores its own

The editor calls `computeTotals` on every keystroke for the live total and the per-line nets.
The API ignores those numbers: it recomputes and stores `totals` on save, so a preview bug can
never change what is owed. Prices are parsed from text into minor units with `majorToMinor`, and
lines the parser cannot read are left out of the preview rather than treated as zero.

### Drafts only, currency from the profile

The editor only writes drafts; issuing is a separate action on the detail screen, so an accidental
tap cannot spend a number. New documents take the business currency and tax defaults from the
profile. Saved line items are offered only when their currency matches the document, because
inserting a USD price into a EUR invoice would silently change the amount.

### A logo is shown only after the server has it

Onboarding used to set the picked image as the current logo before the upload answered, so a
failed upload looked saved and the preview and the next step disagreed. The preview now changes
only from the upload response; a failure keeps the previous logo (or none) and shows the error.

## 23 November 2026 — Week 6

### The PDF is made on the phone, from shared HTML

The renderer lives in `packages/shared` as a pure string function: it takes the document, the
business and the client, and returns the HTML the browser prints. On the phone `expo-print`
turns that same HTML into a PDF and `expo-sharing` opens the share sheet. There is no headless
Chromium on the API: the free Render instance has 512 MB, Chromium is hundreds of megabytes and
would turn a free host into a paid one, and rendering on the phone also works offline. The
renderer computes totals with `computeTotals` instead of accepting them, so the PDF cannot
disagree with the stored document.

### One HTML, two audiences

The in-app preview is that HTML in a `WebView`, with scripts disabled and a screen-only media
query that fits the page to the phone. Print and PDF keep the physical page (`@page size: A4`
or `letter`, 12–14 mm margins), so what the preview shows and what the client receives are the
same markup. The web build has no web view, so it keeps the native `BrandPreview` in onboarding
and says plainly that PDF export is a phone feature.

### Fonts are system fonts

The plan's font pairs are honoured as families, not embedded font files: a Lora pair uses the
platform serif, the others the platform sans with Manrope-like metrics. Downloading Google Fonts
at print time would make the PDF depend on the network and leak a request to a third party for
every invoice, and embedding three weights of two families costs hundreds of kilobytes in every
PDF. The brand colour, logo, template and layout carry the identity instead.

### Issued documents keep the logo they were issued with

The brand snapshot stores asset IDs, not image bytes, so a later logo change must not rewrite
history. Week 6 adds `GET /brand-assets/:id`, which returns one stored asset scoped to the
business; the preview fetches the snapshot's asset when it differs from the profile's current
one. Viewers can read assets because they can read documents.

### Templates are chosen in onboarding

The renderer supports classic, modern and minimal, so the brand step now lets an owner pick one
and saves it with the colour. Existing businesses keep classic. An issued document renders with
the template frozen in its snapshot.

### New mobile dependencies

`expo-print`, `expo-sharing` and `react-native-webview`, all installed with `expo install` at the
SDK 58 versions. They are official Expo modules and do not need a paid service. `npm audit` still
reports only the three moderate Expo tooling advisories noted in week 4.

## 23 November 2026 — Week 7

### The assistant suggests, Invoxa decides

`POST /ai/draft` returns a suggestion and writes nothing: no document, no number, no email. The
app creates a normal draft from it with the same endpoint a manual draft uses, then opens the
editor, so every rule (currency from the profile, totals computed on the server, numbers only on
issue) still holds. A model reply that cannot be parsed becomes `AI_FAILED` rather than a
half-filled invoice.

### Decimal prices from the model, integer money in the app

The model is asked for decimal amounts in the business currency; the server converts them with
`majorToMinor` and validates the result against the shared `aiDraftSuggestionSchema`. Prices are
clamped, empty descriptions dropped, at most 20 lines kept, and the currency is forced to the
business currency instead of trusting the model's guess. Tax mode comes from the business, and a
rate is only applied when the user stated one.

### Prompts carry nothing from the database

No business details, client records, invoices or saved items are attached to a prompt. Email
addresses and links typed by the user are replaced with `[email removed]` and `[link removed]`
before sending, because the free Gemini tier may use prompts to improve Google's products. The
app shows that notice once and refuses to send until it is accepted.

### Caps are ours, not Google's

Rate limits on the free tier vary per project and change without notice, so Invoxa keeps its own:
5 requests a minute on the route and `AI_DAILY_LIMIT` (30) a day per user, stored in `aiUsage`
keyed by business, user and the user's own date. A call that failed did not use the assistant, so
its count is refunded; an attempt that already exceeded the cap is decremented back too.

### Plain `fetch`, no Gemini SDK

The REST call is one `fetch` with an `x-goog-api-key` header (never a query string, so keys stay
out of URL logs), a response schema and a 20-second abort. That avoids a dependency whose version
would age against the model name, which already lives in `GEMINI_MODEL`.

### Voice input is not in this week

On-device speech recognition needs a development build and cannot run in Expo Go, and no phone is
attached to this workspace. Shipping a screen that cannot be tested would be worse than leaving
it out, so week 7 ships typing, with the notice and quota machinery voice will reuse. Voice stays
on the list for the first milestone with a device.

## 24 November 2026 — Week 8

### Reminders are local notifications, not email

A reminder email needs a mail provider, a sending domain and a paid tier once volume grows, and
the free stack has none. The phone already holds the due dates, so reminders are local
notifications scheduled at `due date − warning days`, plus a Home card for anything overdue. The
business profile keeps `enabled`, `hour` and `daysBefore`; the app reconciles the phone's schedule
on every Home refresh, so a changed setting takes effect without a background service. The
notification permission is requested only when reminders are switched on, never at launch.

### A schedule repeats an invoice; there is no second builder

Creating schedules from an existing invoice means one editor, one client picker and one set of
lines. The schedule stores the fields it repeats as a copy, so editing the original later does not
change what already runs and deleting it does not break the schedule.

### Occurrences are drafts and idempotent

Every occurrence becomes an ordinary draft with that occurrence's date as its issue date and the
schedule's payment terms; numbering, issuing and sending stay manual. `recurringRuns` has a unique
`(schedule, scheduledFor)` index, so a cron run that fires twice, a retried request or two workers
cannot create the same draft twice. The schedule advances only after a successful draft, a failed
one removes its run row and records the message, and a long outage creates at most 12 occurrences
per schedule so nobody is flooded.

### Month-end dates keep their anchor

`nextRunDate` computes from the schedule's start day instead of the last clamped result: 31 January
goes to 28 February and back to 31 March, and 29 February yearly goes to 28 February in later
years. This is unit-tested rather than left to `Date.setMonth`.

### Reminders and schedules are business-scoped like everything else

`GET /reminders` needs `documents:read`, schedule writes need `drafts:create`, and every query goes
through the scoped helper, so a viewer can see what is due but cannot schedule or stop anything.
The job secret is the only unauthenticated path, and it only runs schedules; it cannot read data.

### New mobile dependency

`expo-notifications` at the SDK 58 version, installed with `expo install`. It is an official Expo
module, needs no paid service and is used for local notifications only. `npm audit` still reports
only the three moderate Expo tooling advisories noted in week 4.

### The daily run is a scheduled workflow, not a timer in the API

The free Render instance sleeps after 15 minutes without traffic, so an in-process timer would
rarely fire and would be lost on every spin-down. A GitHub Actions schedule calls the idempotent
run endpoint instead: 06:23 UTC daily plus manual dispatch, authenticated with the `JOB_SECRET`
header from repository secrets (never a file in the repo). GitHub can delay or drop cron runs, which
is why the app still calls the same endpoint on open and why a repeated run cannot duplicate a
draft. With no deployment yet, a missing `API_URL` or `JOB_SECRET` skips the run with a warning
rather than failing every morning.

## 24 November 2026 — Week 9

### Expenses are their own records, not invoice lines

A receipt must never change what a client owes, so expenses live in their own collection with
their own permissions. A later milestone can bill one by copying it into a line; until then the two
ledgers cannot interfere. The amount is the gross money that left the account, the optional tax part
is kept only for reclaiming, and everything is integer minor units like every other amount.

### Totals are per currency, computed on the server

`GET /expenses` returns the totals for the current filter and for the current month, each grouped
by currency and never summed together — the same rule the dashboard uses. Doing it on the server
means the list and the header cannot disagree, and the app does not have to fetch every page to
show a month.

### Categories come from the shared enum

The plan fixes seven categories, and `expenseCategorySchema` was already defined for them, so the
API validates against it and the app renders `EXPENSE_CATEGORY_LABELS` from the shared package.
A new category is one edit in both places, not a string typed in a screen.

### No receipt upload in this milestone

The plan's storage decision is that receipt photos never reach the server; uploading them would
also need a paid bucket or a second file API. The expense keeps the vendor, date, amount and note,
which is what the totals need, and a receipt can stay in the phone's photos.

## 24 November 2026 — Week 10

### Time is an immutable snapshot, billing is a draft

A time entry stores the rate it was worked at, so a later rate change cannot silently reprice past
work. Billing only ever produces a **draft**: the lines are grouped by description and rate, each
line keeps the entry ids that made it, and every entry records the draft it is on. Until the draft
is issued it can be deleted, and deleting releases those entries to unbilled — which is why billed
entries refuse edits and deletes. A wrong number is fixed by deleting the draft, correcting the
time, and billing again.

### Project writes follow the client permission

The permission list has `projects:read` but no `projects:write`, and projects are the same kind of
administrative record as clients, so writes reuse `clients:write` (owner and staff). Tracking time
has its own `time:write`, which staff also hold; a viewer sees projects, totals and invoices but
cannot add hours.

### Projects are archived, not deleted, once they carry work

A project with time or invoices returns 409 on delete and can be set to archived. That keeps
invoices that reference the project resolvable and makes the time ledger auditable. Only an unused
project can be removed.

### The invoice editor still picks its client, not its project

Billing a project sets the project on the draft it creates; invoices written by hand keep their
existing client snapshot. An optional project picker in the editor is a later, smaller change.

## 24 November 2026 — Week 11

### Dictionaries live beside the renderer, not in the app

The PDF is produced from shared HTML, so the labels must travel with that HTML. `labels.ts` holds
one complete dictionary per language and the renderer reads only from the dictionary of the
document's language. A test asserts that Spanish and French have exactly the English keys and that
no value is blank, which is what keeps a new label from silently appearing in English on a French
invoice.

### Regional tags resolve to their base language

A business may store `es-MX` or `fr-CA`; the base language picks the dictionary while `Intl` still
formats money and dates with the full tag. Unknown languages fall back to English, and `<html lang>`
names the dictionary that was actually used rather than a language with no labels.

### Language is a business setting frozen per document

The business profile's existing `language` field now has a Settings control. Documents copy the
language into their brand snapshot when they are created, so changing the setting only affects new
invoices — an issued invoice is never reprinted in a different language. The app's own screens stay
English in this milestone; translating the product UI is a larger, separate job from translating
the invoice a client receives.

### The invoice language is also picked during onboarding

A new business chooses its invoice language on the brand step, next to the template, so the first
invoice it sends can already be Spanish or French. The choice is saved with the same brand update
and the live preview renders in it, so the effect is visible before the flow is finished. Settings
keeps the same control for changing it later.

## 24 November 2026 — Week 10 follow-up: the editor's project picker

### The draft carries the project, and saving pulls the time

Week 10 deferred the editor's project picker because billing created its own draft. Now a draft
stores an optional `projectId`, and saving it with `billProjectTime` appends the project's unbilled
billable time as lines grouped by rate and description — the same grouping the one-step bill uses.
Because the entries are marked with the draft as they are added, a second save finds nothing new and
never bills the same hours twice.

### Removing or changing the project releases its time

Every pulled line stores the `timeEntryIds` it was grouped from. Clearing the project (or pointing
the draft at another one) removes those lines and puts their entries back on the unbilled list, so
the same time cannot be sold on two invoices. The editor sends existing line links back on save for
the same reason. Drafts billed before this change carry no line links; for them the fallback is to
release every entry billed to that draft.

### The project must fit the draft

A project bills in one currency and belongs to at most one client, so saving a draft with a project
in another currency is a validation error on `projectId`, and so is a project whose client differs
from the chosen one. A project outside the business is a 404, like every other tenant lookup. The
picker only offers active projects, narrowed to the chosen client when there is one.

## 24 November 2026 — Week 12

### Billable expenses ride on the invoice line that carries them

An expense is still its own record, but marking it billable lets a draft line carry its id in
`expenseIds`. The server reads those ids from the lines, checks that each expense is billable, is in
the draft's currency, and is not already on another draft, then marks it with this draft. Any expense
billed to the draft but no longer referenced by a line goes back to unbilled, so removing a line can
never strand a receipt. Deleting the draft releases them all, the same rule billed time already used.

### The timer lives on the server, one per person

A timer on the phone would lose its start time with a dead battery or a second device, so it is one
document per business and person: start, stop or discard. Stopping banks an ordinary time entry at
the project's rate, with the business's 5- or 15-minute rounding applied once; a tracked minute is
never rounded to nothing. The Work tab is the place for it, and projects moved there from Settings.

### Receipt photos are read once and dropped

`POST /ai/scan-receipt` takes one already-shrunk JPEG data URL, asks Gemini for vendor, date,
description, category, total and tax, converts the amounts to minor units in code, and returns a
suggestion. The image is never written to the database, a log or a file, and no expense exists until
the user reviews the form and saves it. Scanning shares the drafting daily cap, so the free tier
cannot be doubled by using both features.

### A late fee is one owner-confirmed adjustment

Late fees are off by default. The business rule is a percentage in basis points or a fixed amount,
plus grace days; the server, not the request, computes the fee from the invoice balance, refuses to
add a second one, and refuses a document that is still inside its grace period. The app shows the
amount in the confirmation so nobody applies a fee blind, and the fee is a normal adjustment the
renderer already prints.

### The expense report never adds currencies together

`GET /reports/expenses` returns totals per currency and per category, with a count, for a date
range. Adding dollars to euros would produce a number that means nothing, so every currency is its
own row, as on the dashboard.

## 24 November 2026 — Week 13

### One person, several businesses, one active tenant

A business is the tenant, and a membership is the only key to it. `X-Business-Id` selects which
membership a request uses, so the same account can be an owner of a shop and staff in a studio
without any endpoint learning about it. Creating a business writes the business and its owner
membership together, exactly like registration; every business starts with its own counters, so
both first invoices are `INV-0001`. The app shows a switcher only when there is more than one.

### Invite codes are hashed, single use and short-lived

`POST /invites` returns eight characters from an alphabet without look-alikes; the database keeps
only a SHA-256 hash, so a stolen database dump cannot be replayed in the app. Accepting a code
looks up the hash among unused, unrevoked, unexpired rows, refuses an existing member with 409 and
marks the row used in the same request. An unknown code, an expired one and a revoked one are all
the same 404, so codes cannot be probed. TTL on `expiresAt` also removes dead rows.

### Roles are one matrix, checked before any data is read

Owner, staff and viewer already existed in the schema; week 13 is where every team action uses them.
`members:read` was added so viewers can see who else works here, while `invites:manage`,
`members:manage` and `activity:read` stay owner (and staff for the log). Ownership moves only by
transfer, which makes the target owner and the actor staff in one request, so a business can never
be left without one: leaving, removing the last owner and changing an owner's role are all refused.

### The activity log never fails the action it describes

One row per meaningful event (issues, voids, payments, late fees, clients, expenses, time, team and
settings), with the actor's name copied at write time so a removed member still reads. The newest
250 rows per business are kept; older rows are deleted as new ones arrive, which is the retention
rule that keeps a free 512 MB database from filling with history. Logging wraps its own failures:
an invoice is issued whether or not its log row was written.

## 24 November 2026 — Week 14

### A backup is the same JSON the restore accepts

`GET /backup` writes one file: the business profile and brand, clients, projects, documents with
their payments and late fees, expenses, tracked time and saved items. There is no second format to
keep in sync, because `POST /backup/preview` and `/backup/restore` parse the exported file with one
Zod schema before touching the database. The restore route takes an 8 MB body so a few hundred
invoices with signatures fit; every other route keeps its 1 MB limit.

### Restore merges, and numbers start again

Clients and projects match by name, documents by `clientUuid` (the device ID that already makes
draft creation idempotent), and expenses, time entries and saved items by their contents, so running
the same file twice adds nothing twice. A restored document gets a fresh number from the receiving
business's series rather than the number in the file: two businesses would otherwise both claim
`INV-0007`, and the file's number could belong to a document that still exists. Totals are always
recomputed from the restored lines and payments, never trusted from the file.

### The app lock is local, so the server cannot switch it off

The setting and the inactivity timeout live in SecureStore and are checked with the OS biometric
API, with a full-screen cover over every screen. The server never learns whether the lock is on, and
no token is revoked, so a locked app resumes exactly where it was. Where the device has no enrolled
fingerprint or face (including the web build) the switch is disabled rather than pretending to
protect anything.

### Deleting an account removes the records, not just the login

"Delete account" used to remove the user, the business and its brand images, which would have left
clients, invoices and expenses behind. Deletion now goes through one `purgeBusiness` helper that
removes every collection carrying the business ID. It still refuses while anyone else belongs to a
business the user owns, so nobody loses access to a shared workspace by someone else's deletion.

### Retention is two explicit rules

The activity log keeps the newest 250 entries per business, trimmed as new ones arrive. AI daily
usage rows carry a 30-day TTL index, so the counters vanish without a job. Both are described on the
privacy screen, and issued documents are voided rather than deleted so numbers stay meaningful.

## 25 November 2026 — Week 16

### The web build is one page, the API is a native Node service

`expo export --platform web` writes a single-page bundle, so `netlify.toml` serves `index.html` for
every route and caches the hashed `_expo/static` files for a year. The API stays a Fastify service
built from the repository root (`npm ci`, shared package, then TypeScript) and hosted on Render's
free plan; no container image is introduced, because Render can run the Node build directly.

### Keep-warm is a cost decision, not a switch

Render sleeps a free service after 15 idle minutes. A GitHub Actions cron every 10 minutes would be
about 4,320 runs a month, and Actions bills at least one minute per run — more than the included
allowance. An external 5-minute monitor keeps the service awake but spends roughly 720 of the 750
free instance-hours. So the default stays the app's "Waking the server" message (with retry where a
request can be retried), and a ping is an owner decision documented in `docs/release.md`, not part
of the code.

### Release text lives next to the code it describes

The privacy policy and store listing are in `docs/`, written from the app's actual behaviour: what
the server stores, what stays on the phone, what Gemini receives, how long each thing is kept, and
how to export or delete. Placeholders remain for the contact email, the public URL and the store
account details, because publishing them needs the owner's identity and a hosted page.

### Version numbers are local, not guessed

`app.json` is at `1.0.0` with Android `versionCode: 1` and iOS `buildNumber: "1"`, and the EAS
config uses `appVersionSource: local`. Every store upload must bump them deliberately, so a build
number never changes under the project's feet.

## 25 November 2026 — Week 15

### A backup is complete, not a page

The export used to pass a 2,000-row limit to `find()` and say nothing about it, so a business with
more records silently lost the rest, and recurring schedules were not in the file at all. Export and
restore now walk each collection in 500-row `_id` order until it is exhausted. A schedule is stored
with its source invoice's device ID (`clientUuid`) rather than its database ID, so a restore into a
fresh business can point the schedule at the copied invoice. Restore merges schedules by source
document, start date and interval, and an active restored schedule resumes at today: the missed
months are already in the file as ordinary drafts, so backfilling would duplicate them. A schedule
whose source invoice is not in the file is counted as skipped instead of being attached to a guess.

Array maxima in the shared schema were raised from 2,000 to 20,000 for this reason: they are a
sanity bound against a hand-made file, not a page size. The 8 MB restore body still binds first, so
any file this server writes can be read back. Team members, invites and the activity log remain out
of the file on purpose — they belong to people and the audit trail, not to billing records — and the
Backup screen now says so.

### Hardening is measured, not asserted

Week 15 records numbers instead of adjectives: the dependency audit result, the contrast ratio of
every palette pair (lowest 5.29:1), and the stored size of a realistic invoice (≈ 1.7 KB) and
expense (≈ 0.4 KB), which produce the capacity estimate in `docs/limits.md`. Moderate
`minimatch` advisories inside Expo's build tooling are accepted with a reason, because the only
offer is a forced downgrade of Expo from 58 to 52. Anything that needs a phone — scrolling, cold
start, PDF time, 200% font layout — is listed as unverified in `docs/hardening.md` rather than
claimed.

### A file too big for one request is sent in parts

Raising the restore body limit until it fits every business would trade a silent truncation for an
out-of-memory crash on a 512 MB host. Instead the app splits the exported file with
`splitBackupForUpload` (shared with the API tests) into parts of at most 6 MB, in dependency order:
clients, projects, documents, recurring schedules, expenses, time entries, saved items, settings,
then the two brand images. Restore already merges by `clientUuid`, name and contents, so a sequence
of parts is equivalent to one request, and it stays exactly as idempotent: sending the same file
again adds nothing. A single record larger than a part is refused with a clear error instead of
being cut in half. Each part carries a `part: { index, total }` marker, which the schema drops; the
route validates the marker and logs one activity row only on the last part, so a large restore does
not fill the log with one row per request.

Parts are also retried. The backup routes allow 30 parts a minute rather than 10, because ten was
less than a real large restore needs; and the app retries a part up to six times when the server
answers 429, 502–504, or the request times out or cannot connect. It waits for the `retry-after`
the rate limiter sends, then backs off exponentially. Sending a part twice is harmless because
restore merges, which is what makes retrying safe at all. If a restore still stops part-way, the
error says how many parts were kept and to run Restore again; the query cache is cleared on failure
as well as on success, so no screen shows totals from before a partial import.

### Whole-business routes get their own limits

`GET /backup`, `/backup/preview` and `/backup/restore` read or write an entire business and accept
an 8 MB body, so they carry tighter limits (20 and 30 a minute) than the general 120. The restore
limit is 30 because a large backup arrives as many parts. The general limit still protects every
other route, and health stays exempt so a wake-up ping is never throttled.
