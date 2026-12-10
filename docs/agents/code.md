# Code organization, patterns, debugging, common tasks

## Code Organization

```
sermon-intelligence/
├── app/
│   ├── page.tsx              # Server-rendered shell: background, SermonApp, FAQ, footer
│   ├── layout.tsx            # RootLayout, metadata
│   ├── globals.css           # Tailwind imports, CSS variables
│   ├── error.tsx             # Friendly route error recovery
│   ├── favicon.ico           # Browser icon served by Next.js
│   ├── opengraph-image.tsx   # Generated social sharing image
│   └── api/
│       └── chat/
│           ├── request.ts    # JSON validation, transcript normalization, clip bounds
│           └── route.ts      # Admission and Gemini API streaming
├── components/
│   ├── ClipRangeSlider.tsx   # Two-thumb clip duration slider
│   ├── FooterLegal.tsx       # Footer copyright and Privacy button (client island, lazy dialog)
│   ├── Faq.tsx               # FAQ section below the tool
│   ├── HistoryModal.tsx      # Saved results dialog (lazy chunk)
│   ├── icons.tsx             # Inline Lucide SVG icons (no icon library runtime)
│   ├── lazyParts.ts          # Chunk loaders and the idle prefetch for lazy parts
│   ├── Markdown.tsx          # react-markdown + remark-gfm, loaded on demand
│   ├── markdownComponents.tsx # Markdown element overrides (drops images)
│   ├── ModalFrame.tsx        # Dialog shell: focus trap, Escape, scroll lock
│   ├── ClipOptions.tsx       # Structured clip options
│   ├── OutputCard.tsx        # Shared result card frame and copy button
│   ├── OutputCards.tsx       # Result grid and section layout selection
│   ├── PrivacyDialog.tsx     # Privacy panel content (lazy chunk)
│   ├── SermonApp.tsx         # Client island: input, generation, results and history state
│   ├── SermonHeader.tsx      # Intro, demo toggle, and History button
│   ├── SermonResults.tsx     # Result actions, notices, and cards (lazy chunk)
│   ├── TranscriptForm.tsx    # Upload, paste, clip range, and Generate
│   └── SiteFooter.tsx        # Footer links (server component)
├── lib/
│   ├── boundedBody.ts        # Bounded stream and JSON reads, media type parsing
│   ├── chatStream.ts        # Browser request, stall timer, and response decoding
│   ├── clipParsing.ts       # Clip options and fields
│   ├── clipRange.ts          # Clip range constants, snapping, and labels
│   ├── demoContent.ts        # Frozen, attributed output for the "View Demo" button
│   ├── history.ts            # Safe browser history decoding
│   ├── historyStorage.ts     # localStorage access that cannot throw
│   ├── outputHealth.ts       # Empty, unstructured, and truncated response checks
│   ├── sectionParsing.ts     # Markdown sections and canonical headings
│   ├── proxyRateLimit.ts     # Pure rate limit decision logic, called from proxy.ts
│   ├── requestErrors.ts      # Stall timeout and user facing failure messages
│   ├── rateLimitConfig.ts    # rate limit window and request count, read by proxy.ts
│   ├── site.ts               # canonical site metadata and structured data
│   ├── systemPrompt.ts       # buildSystemPrompt(min, max) function
│   ├── theme.ts              # Brand accent colour and its contrast rule
│   ├── transcript.ts         # Premiere, SRT, and WebVTT normalization
│   └── transcriptInput.ts    # Accepted formats, limits, encoding
├── tests/
│   ├── analysisLogic.test.ts # Parser, range, and history regression tests
│   ├── boundedBody.test.ts           # Request body size cap
│   ├── browserResilience.test.ts     # Storage, upload, and request failures
│   ├── demoContent.test.ts           # Demo output stays in sync with the system prompt
│   ├── siteMetadata.test.ts          # Canonical sitemap and structured data
│   ├── verifiedClips.test.ts         # Clip timing grounded in source transcript
│   ├── outputHealth.test.ts          # Malformed response detection
│   ├── outputParsingResilience.test.ts # Model formatting drift
│   ├── proxyRateLimit.test.ts         # Rate limit window, reset message, per-IP keying
│   ├── systemPrompt.test.ts          # Prompt construction and timestamp rules
│   └── transcriptFormats.test.ts     # Timestamp and caption formats
├── public/                   # Static assets: robots.txt, llms.txt
├── proxy.ts                  # Next.js middleware (Next 16 convention): per-IP rate limiting
├── tsconfig.json
├── next.config.ts            # Security response headers
├── postcss.config.mjs
├── package.json
├── CLAUDE.md                 # Points to AGENTS.md
└── AGENTS.md                 # This file
```

---

## Coding Patterns

### State Management
- React hooks only (no external state library)
- Use `useCallback` when a consumer relies on a stable function identity.
- `useMemo` for expensive parsing (output sections, clip options)
- `useRef` for file input and slider refs

### TypeScript
- All components typed; no `any`
- Use `type` for discriminated unions (e.g., `"upload" | "paste"`)
- Props interfaces defined inline for small components

### First-load JavaScript
- `app/page.tsx` is a server component. Only `SermonApp` and `FooterLegal` hydrate; the FAQ and footer links ship as HTML.
- `components/lazyParts.ts` keeps the results shell, dialogs, Markdown renderer, clip verification, and demo text out of the first-load chunk. Only the results shell and dialogs warm up when the browser is idle.
- Markdown warms up when a user generates a result, opens the demo, or selects a saved result. Clip verification loads during generation. The frozen demo text and its attribution load together only from View Demo, and the results shell receives the attribution as a prop.
- Result components, dialogs, and the clip slider inherit their client environment from `SermonApp` or `FooterLegal`. The Markdown renderer skips reparsing when its text and component map have stayed the same.
- The results promo uses a normal link for its external destination, so the results chunk does not need Next.js link handling.
- Icons come from `components/icons.tsx`. To add one, copy its paths from lucide.dev into a new `icon(...)` export.

### Markdown Rendering
React-Markdown with custom component overrides (`components/markdownComponents.tsx`):
- Title lists use the same overrides with a tile layout for the list elements
- Links open in new tab with underline
- Headings reduced to `<h4>` for hierarchy
- Code blocks and blockquotes styled with Tailwind
- Tables with borders and hover effects
- `tests/markdownRendering.test.ts` checks both component maps for HTML
  escaping, image omission, safe links, and structural Markdown rendering.
- `tests/clipRendering.test.ts` renders partial clip cards with literal quote
  text and checks both range controls for an exact-duration selection.

### Structured Data

The layout and FAQ render JSON-LD with `serializeJsonLd` from `lib/site.ts`.
It escapes less-than signs so data cannot close the script element.

---

## Debugging Tips

### Silent Failure (Model Issue)
If app loads then returns to homepage with no errors:
1. Check `app/api/chat/route.ts` model name; it must be `gemini-3.5-flash-lite`
2. Verify `process.env.GOOGLE_GENERATIVE_AI_API_KEY` exists in Vercel settings
3. Test the endpoint directly with curl/Postman

### Streaming Not Working
- Check DevTools Network tab for `/api/chat` request
- Verify response `Content-Type` is `text/plain; charset=utf-8`
- Ensure `result.toTextStreamResponse()` is used (not `.text()`)

### Clip Parsing Broken
- Verify AI output includes exact field labels (case-insensitive): `Timestamps`, `Duration`, `Title`, `Transcript`, `Description`, `Why it works`
- Check system prompt hasn't changed the output format
- Test with `parseClipOptions()` in browser console

---

## Quick Reference: Common Tasks

### Add a New AI Feature
1. Update `lib/systemPrompt.ts`
2. Update section or clip parsing if the output format changes
3. Add a new card type in `components/OutputCards.tsx` if special rendering is needed

### Update System Prompt
1. Edit `lib/systemPrompt.ts`
2. Ensure server still uses `gemini-3.5-flash-lite`
3. Test with a real transcript locally, then deploy to Vercel

### Add a New Input Format
1. Update `ACCEPTED_EXTENSIONS` in `lib/transcriptInput.ts`
2. Update the supported formats hint in `components/TranscriptForm.tsx` (the file picker's `accept` attribute is derived from `ACCEPTED_EXTENSIONS`)
3. Add normalization to `lib/transcript.ts`, keeping it all or nothing
4. Cover it in `tests/transcriptFormats.test.ts` with synthetic fixtures only

### Modify Clip Validation
1. Change `CLIP_FLOOR_SEC`, `CLIP_CEIL_SEC`, `CLIP_STEP`
2. Update `snapClipSec()`
3. The slider in `components/ClipRangeSlider.tsx` reads these constants, so it needs no edit
4. Update system prompt clip duration bounds

---

