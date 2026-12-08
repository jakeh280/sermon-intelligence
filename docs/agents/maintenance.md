# Models, contacts, and dependency maintenance

### Under consideration: `gpt-5.6-luna` (not adopted, exploratory only)

Jake is evaluating OpenAI's `gpt-5.6-luna` as a possible alternative (2026-08-03).
Launched 2026-07-09 at $1/$6 per 1M input/output tokens; cut 80% on 2026-07-30 to
$0.20/$1.20 per 1M tokens. Still pricier per-token than `gemini-3.5-flash-lite`
(~$0.10/$0.40 per 1M), but at this app's traffic (rate-limited per IP per hour,
see `ADDRESS_LIMIT` in `workers/abuse-limiter/requestBudget.mjs`) the dollar difference
is cents/month either way — cost is not the deciding factor.

Switching would require adding an `@ai-sdk/openai` provider and reworking the
model init in `app/api/chat/route.ts`. Before switching, run a real transcript
through both models and compare adherence to the system prompt's strict
formatting rules (banned filler phrases, exact clip duration bounds, chapter
formatting) — pricing pages don't tell you that, and this project has already
been burned once by a model that silently failed (see `gemini-2.0-flash` above).
No decision made yet; revisit if/when explored further.

---

## Contact & Support

- **Creator:** Jake (Overflow Creative)
- **Feedback:** [Tally Form](https://tally.so/r/VL14Rg) (the form the app links to; `wkJPlj` is overflowcreative.net's contact form)
- **Instagram:** [@jake.crtv](https://www.instagram.com/jake.crtv/)
- **YouTube:** [@overflow.creative](https://www.youtube.com/@overflow.creative)

## Dependabot

- **Leave security updates ungrouped.** Grouped Dependabot titles carry no version pair, so `dependabot-auto-merge.yml` would hold every batch for a manual merge.
- The auto-merge workflow refused every Dependabot PR from 2026-09-07 while showing green; fixed 2026-09-30 (#39). Open alerts: 0 as of 2026-09-30, dependencies current.
- TypeScript 7 remains on hold. Major toolchain upgrades are evaluated separately from routine Dependabot updates.

---

**Last Updated:** 2026-10-20
**Status:** Active maintenance, occasional feature additions

## Dependency maintenance: 2026-10-13

Jake asked for security bumps and an in-range refresh. Next and its ESLint config
16.4.0, AI SDK 7.0.139, Google provider 4.0.95, lucide-react 1.56.0. ESLint 10 and
TypeScript 7 remain held. Lint, all 112 tests and the production build pass;
`npm audit --omit=dev` reports zero. `braces` under `eslint-config-next` has no patched
release (build-time only; the only fix npm offers is a downgrade to 14.x). The AI route
was exercised end to end on the Vercel preview before merging, and on production after.
The Mac's `.env.local` was refreshed from the existing Google AI Studio key on
2026-10-13. Google's model metadata endpoint authenticated successfully and returned
`models/gemini-3.5-flash-lite`; no generation was requested. The file is gitignored
and owner-readable only. The connected Vercel project has protected Production and
Preview keys, with no Development key, so `vercel env pull .env.local` cannot restore
this local credential. Retrieve the existing key from Google AI Studio when needed.

## Dependency maintenance: 2026-10-20

Jake requested a compatible dependency refresh and cleanup. Updated the lockfile
within the existing package ranges: Next and its ESLint config 16.4.2, AI SDK
7.0.148, Google provider 4.0.102, and lucide-react 1.60.0, plus compatible
transitive dependencies. ESLint 10 and TypeScript 7 remain held. Dependabot
continues to own routine updates; this refresh was explicitly requested.

All 112 tests, lint, and the production build pass. The production dependency
audit reports zero vulnerabilities. The full audit still reports five affected
development packages from the existing braces advisory, with no available fix.
No forced upgrades or dependency overrides were applied. The README now uses
the lockfile install command, states the CI Node version, lists accepted upload
formats, and includes validation commands. No live Gemini generation was run.

## Audit note: 2026-11-03

The full audit no longer lists `braces`. Its only advisory is `minimatch`
(GHSA-g3hv-75wg-m249, below 11.0.1) under ESLint and `eslint-config-next`.
Its only patched line is minimatch 11, and the packages that pull it in (ESLint 9 and its plugins, or the Sanity CLI tooling) need the 3.x API, so an override would break them; every fix npm offers is a major downgrade. It is a development-time denial of service only. No override was applied. `npm audit --omit=dev` reports zero.

## Security update: 2026-11-18

The lockfile refreshes typescript-eslint to 8.73.0, which brings a patched
minimatch without an override. The full npm audit reports zero vulnerabilities.

## AI SDK maintenance: 2026-11-23

Updated AI SDK 7.0.156 to 7.0.181 and the Google provider 4.0.107 to
4.0.125. The lockfile also updates Gateway to 4.0.154, Provider to 4.0.39,
and Provider Utils to 5.0.83. The patch release notes required no changes
to the text streaming route. Provider Utils dropped its Undici dependency
and no longer validates DNS at connection time by default for file
downloads. The route sends transcript text to Google and accepts no file
URLs for the SDK to fetch.

The full npm audit reported zero vulnerabilities before and after the update.
`npm audit fix --package-lock-only` found no fixes to apply. A clean install,
lint, all 139 tests, and the production build passed. A local SDK smoke test
verified request serialization and plain-text streaming with a mock Google
response.

## AI SDK maintenance: 2026-11-30

Refreshed the lockfile within the existing package ranges. AI SDK is at 7.0.186,
the Google provider at 4.0.129, Gateway at 4.0.159, and Provider Utils at
5.0.86. Provider Utils now bounds individual server-sent events in the Gemini
stream. The app uses `@ai-sdk/google`, and `@google/genai` is absent from the
dependency tree. Both full and production-only npm audits reported zero
vulnerabilities. The chat route tests use mock Gemini responses to verify text
streaming and error logging.

## Runtime dependency maintenance: 2026-12-07

Refreshed the lockfile within the existing package ranges. Next.js moved from
16.4.6 to 16.5.1, AI SDK from 7.0.186 to 7.1.1, and the Google provider from
4.0.129 to 4.0.133. The chat route tests verified the Gemini request, plain-text
streaming, and error handling with mock responses. The clean install, production
build, lint, type check, all 216 tests, and local Cloudflare runtime test passed.

## ESLint 10: 2026-12-07

Upgraded ESLint from 9.39.5 to 10.16.0 using the existing
`eslint-config-next@16.4.6` and lint rules. On Node 24, `npm ci` succeeded,
lint checked 88 files without diagnostics, and the build, type check, all
216 tests, and local Cloudflare runtime test passed. The import, JSX
accessibility, and React plugins still declare support through ESLint 9.
npm warns about those declarations and `npm ls eslint --all` flags them as
invalid. Next.js documents ESLint 10 support with these peer warnings.
