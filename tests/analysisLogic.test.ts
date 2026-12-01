import assert from "node:assert/strict";
import test from "node:test";

import {
  CLIP_CEIL_SEC,
  CLIP_FLOOR_SEC,
  formatDurationSec,
  parseClipBounds,
  snapClipSec,
} from "../lib/clipRange.ts";
import { HISTORY_LIMIT, parseHistory } from "../lib/history.ts";
import { parseClipOptions } from "../lib/clipParsing.ts";
import { canonicalSectionTitle, parseBentoSections } from "../lib/sectionParsing.ts";
import { normalizeTranscript } from "../lib/transcript.ts";

test("clip bounds snap and clamp", () => {
  assert.equal(snapClipSec(17), 15);
  assert.equal(snapClipSec(18), 20);
  assert.equal(snapClipSec(-200), CLIP_FLOOR_SEC);
  assert.equal(snapClipSec(900), CLIP_CEIL_SEC);
});

test("durations use compact readable labels", () => {
  assert.equal(formatDurationSec(45), "45s");
  assert.equal(formatDurationSec(60), "1m");
  assert.equal(formatDurationSec(125), "2m 5s");
});

test("duration formatting rounds before converting to minutes and clamps negatives", () => {
  assert.equal(formatDurationSec(-2), "0s");
  assert.equal(formatDurationSec(59.49), "59s");
  assert.equal(formatDurationSec(59.5), "1m");
  assert.equal(formatDurationSec(60.5), "1m 1s");
});

test("API clip bounds use the shared slider rules", () => {
  assert.deepEqual(
    parseClipBounds({ clipMinSec: 18, clipMaxSec: 123 }),
    { min: 20, max: 125 },
  );
  assert.deepEqual(
    parseClipBounds({ clipMinSec: -10, clipMaxSec: 900 }),
    { min: CLIP_FLOOR_SEC, max: CLIP_CEIL_SEC },
  );
  assert.equal(parseClipBounds({ clipMinSec: 120, clipMaxSec: 15 }), null);
  assert.equal(parseClipBounds({ clipMinSec: "15", clipMaxSec: 120 }), null);
  assert.equal(parseClipBounds(null), null);
});

// Equal min/max is a valid slider position (an exact duration target), not
// an error - parseClipBounds already allowed it (min <= max); this pins that
// down at both the extremes and an interior value.
test("equal min and max bounds are accepted as an exact duration target", () => {
  assert.deepEqual(
    parseClipBounds({ clipMinSec: 60, clipMaxSec: 60 }),
    { min: 60, max: 60 },
  );
  assert.deepEqual(
    parseClipBounds({ clipMinSec: CLIP_FLOOR_SEC, clipMaxSec: CLIP_FLOOR_SEC }),
    { min: CLIP_FLOOR_SEC, max: CLIP_FLOOR_SEC },
  );
  assert.deepEqual(
    parseClipBounds({ clipMinSec: CLIP_CEIL_SEC, clipMaxSec: CLIP_CEIL_SEC }),
    { min: CLIP_CEIL_SEC, max: CLIP_CEIL_SEC },
  );
});

test("clip bounds reject nonfinite values on either end", () => {
  for (const value of [NaN, Infinity, -Infinity]) {
    assert.equal(parseClipBounds({ clipMinSec: value, clipMaxSec: 120 }), null);
    assert.equal(parseClipBounds({ clipMinSec: 15, clipMaxSec: value }), null);
  }
});

test("bounds that round to the same slider step are accepted", () => {
  assert.equal(snapClipSec(17.5), 20);
  assert.deepEqual(parseClipBounds({ clipMinSec: 22, clipMaxSec: 18 }), { min: 20, max: 20 });
});

test("markdown sections preserve a preamble and headings", () => {
  const sections = parseBentoSections(
    "\uFEFFUseful opening\n\n### Titles\nOne\n\n### Description\nTwo",
  );
  assert.deepEqual(sections, [
    { title: "Draft", body: "Useful opening" },
    { title: "Titles", body: "One" },
    { title: "Description", body: "Two" },
  ]);
});

test("structured clips tolerate bold labels and multiline fields", () => {
  const parsed = parseClipOptions(`A short preamble.

Option 1
**Timestamps**: 01:20 to 02:05
**Duration**: 45 seconds
**Title**: A Useful Moment
**Transcript**: First line
continues here
**Why it works**: Clear tension

Option 2
Title: Second Moment
Description: Plain labels also work`);

  assert.equal(parsed.preamble, "A short preamble.");
  assert.equal(parsed.clips.length, 2);
  assert.equal(parsed.clips[0]?.Transcript, "First line continues here");
  assert.equal(parsed.clips[1]?.Title, "Second Moment");
  assert.equal(parsed.clips[1]?.Description, "Plain labels also work");
});

test("clip section matching is specific", () => {
  assert.equal(canonicalSectionTitle("  CLIPS for Social "), "Clips");
  assert.equal(canonicalSectionTitle("Longer Clips"), undefined);
  assert.equal(canonicalSectionTitle("Clipstream"), undefined);
});

test("history parsing discards corruption instead of crashing the page", () => {
  assert.deepEqual(parseHistory("not json"), []);
  assert.deepEqual(parseHistory('{"wrong":true}'), []);
  const parsed = parseHistory(JSON.stringify([
    {
      id: "good",
      timestamp: 1,
      label: "Sunday",
      output: "Result",
      clipMinSec: 15,
      clipMaxSec: 120,
    },
    { id: "broken" },
  ]));
  assert.equal(parsed.length, 1);
  assert.equal(parsed[0]?.id, "good");
});

test("history parsing caps at HISTORY_LIMIT, same as writeHistory's cap", () => {
  const item = (id: string) => ({
    id,
    timestamp: 1,
    label: "Sunday",
    output: "Result",
    clipMinSec: 15,
    clipMaxSec: 120,
  });
  const many = Array.from({ length: HISTORY_LIMIT + 4 }, (_, i) =>
    item(`id-${i}`),
  );
  const parsed = parseHistory(JSON.stringify(many));
  assert.equal(parsed.length, HISTORY_LIMIT);
  assert.equal(parsed[0]?.id, "id-0");
});

test("history drops malformed records before applying the cap and preserves valid order", () => {
  const valid = {
    id: "first",
    timestamp: 1,
    label: "Sunday",
    output: "Result",
    clipMinSec: 15,
    clipMaxSec: 120,
  };
  const corrupt = [null, [], { ...valid, output: {} }, { ...valid, clipMinSec: "15" }];
  const later = Array.from({ length: HISTORY_LIMIT }, (_, i) => ({ ...valid, id: `later-${i}` }));

  assert.deepEqual(parseHistory(JSON.stringify([valid, ...corrupt, ...later])), [
    valid,
    ...later.slice(0, HISTORY_LIMIT - 1),
  ]);
});

test("JSON numbers that overflow are rejected in every numeric history field", () => {
  const valid = '{"id":"good","timestamp":1,"label":"Sunday","output":"Result","clipMinSec":15,"clipMaxSec":120}';
  for (const field of ["timestamp", "clipMinSec", "clipMaxSec"]) {
    const overflow = valid.replace(new RegExp(`"${field}":\\d+`), `"${field}":1e309`);
    assert.deepEqual(parseHistory(`[${overflow},${valid}]`), [JSON.parse(valid)], field);
  }
});

test("Premiere transcript blocks become prompt timestamp tags", () => {
  const premiere = `00:00:00:03 - 00:00:23:14
Unknown
Synthetic opening sentence for transcript normalization.

00:00:23:16 - 00:00:48:21
Unknown
Synthetic second sentence for transcript normalization.`;
  assert.equal(
    normalizeTranscript(premiere),
    `[00:00:00:03]
Synthetic opening sentence for transcript normalization.

[00:00:23:16]
Synthetic second sentence for transcript normalization.`,
  );
});

test("plain and already tagged transcripts pass through", () => {
  const tagged = "\uFEFF[00:01:02:03]\r\nAlready ready.\r\n\r\n\r\n";
  const plain = "  Plain transcript text.  \r\n\r\nSecond paragraph.\r\n";
  assert.equal(normalizeTranscript(tagged), tagged);
  assert.equal(normalizeTranscript(plain), plain);
});

test("SRT cues become prompt timestamp tags", () => {
  const srt = "1\r\n00:00:01,000 --> 00:00:03,000\r\nSynthetic caption text.\r\n";
  assert.equal(
    normalizeTranscript(srt),
    "[00:00:01:00]\nSynthetic caption text.",
  );
});

test("mixed tagged and Premiere blocks preserve useful speaker labels", () => {
  const mixed = `[00:00:01:02]
Already tagged text.

00:00:10:00 - 00:00:20:00
Pastor
Named speaker text.

00:00:20:01 - 00:00:30:00

UNKNOWN
Unknown speaker text.`;
  assert.equal(
    normalizeTranscript(mixed),
    `[00:00:01:02]
Already tagged text.

[00:00:10:00]
Pastor
Named speaker text.

[00:00:20:01]

Unknown speaker text.`,
  );
});
