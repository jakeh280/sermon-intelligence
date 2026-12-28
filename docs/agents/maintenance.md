# Model choice, contacts, and dependency maintenance

What changed and when is in the pull requests. Keep only what still matters here.

## Model choice

The app stays on `gemini-3.5-flash-lite`. An evaluation of other models is closed.
Before any switch, run real transcripts through both models and compare how well each
follows the system prompt's formatting rules (banned filler phrases, exact clip lengths,
chapter format). Price pages do not show that, and `gemini-2.0-flash` once failed silently.

## Contact & Support

- **Creator:** Jake (Overflow Creative)
- **Feedback:** [Tally Form](https://tally.so/r/VL14Rg) (the form the app links to; `wkJPlj` is overflowcreative.net's contact form)
- **Instagram:** [@jake.crtv](https://www.instagram.com/jake.crtv/)
- **YouTube:** [@overflow.creative](https://www.youtube.com/@overflow.creative)

## Dependencies

- Dependabot owns routine updates. **Leave security updates ungrouped.** Grouped titles
  carry no version pair, so `dependabot-auto-merge.yml` would hold every batch for a
  manual merge.
- **TypeScript 7 is held.** The reason is in `.github/dependabot.yml`.
- **ESLint is on 10** (since 2026-12-07). The import, JSX accessibility and React plugins
  still declare support only through ESLint 9, so npm warns about peer versions and
  `npm ls eslint --all` calls them invalid. Next.js documents this as expected.
- After an AI SDK or Google provider update, run the chat route tests. They check the
  Gemini request, plain-text streaming and error handling with mock responses.

## Local API key

Vercel has the key for Production and Preview only, so `vercel env pull .env.local` cannot
restore a lost local key. Copy it from Google AI Studio.
