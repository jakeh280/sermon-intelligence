import assert from "node:assert/strict";
import test from "node:test";
import { verifyClipTiming } from "../lib/verifiedClips.ts";

const generated = (quote: string) => `### Titles\n\nA title\n\n### Clips\n\nOption 1\nTimestamps: 00:36 - 00:48\nDuration: 12 seconds\nTitle: A clip\nTranscript: ${quote}\nDescription: A description\nWhy it works: A reason`;

test("a source marker replaces an invented model timestamp", () => {
  const result = verifyClipTiming(generated("Second synthetic sentence."), "[00:00:00:00] First synthetic sentence. [00:01:00:00] Second synthetic sentence.");
  assert.match(result, /From source marker 01:00/);
  assert.doesNotMatch(result, /00:36|00:48|12 seconds/);
  assert.match(result, /Duration: Not available/);
});

test("matching a complete caption uses its supplied boundaries", () => {
  const source = "1\n00:01:00,000 --> 00:01:20,000\nSecond synthetic sentence.\n";
  const result = verifyClipTiming(generated("Second synthetic sentence."), source);
  assert.match(result, /01:00 - 01:20 \(source segment boundaries, approximate\)/);
  assert.match(result, /Approximately 20 seconds/);
});

test("a quote spanning whole captions uses the first start and last end", () => {
  const source = "WEBVTT\n\n01:00.000 --> 01:03.000\nFirst thought.\n\n01:05.000 --> 01:09.000\nSecond thought.";
  const result = verifyClipTiming(generated("First thought. Second thought."), source);
  assert.match(result, /01:00 - 01:09 \(source segment boundaries, approximate\)/);
  assert.match(result, /Duration: Approximately 9 seconds/);
});

test("partial, repeated, and altered quotes do not get invented timing", () => {
  const source = "[00:00:00:00] A repeated sentence. [00:01:00:00] A repeated sentence.";
  for (const quote of ["A repeated sentence.", "A changed sentence."]) {
    const result = verifyClipTiming(generated(quote), source);
    assert.match(result, /passage could not be matched uniquely/);
    assert.doesNotMatch(result, /00:36|00:48/);
  }
  const partial = verifyClipTiming(generated("synthetic sentence."), "1\n00:01:00,000 --> 00:01:20,000\nSecond synthetic sentence.\n");
  assert.match(partial, /From source marker 01:00/);
  assert.match(partial, /Duration: Not available/);
});

test("untimed and unstructured responses do not expose model clip timestamps", () => {
  assert.match(verifyClipTiming(generated("A sentence."), "A sentence."), /passage could not be matched uniquely/);
  assert.doesNotMatch(verifyClipTiming("Timestamps: 00:36 - 00:48", "A sentence."), /00:36/);
});

test("a complete editor range crossing an hour uses its original boundaries", () => {
  const source = "[00:59:58;12 - 01:00:04;09]\r\nUnknown:\r\nA complete thought.";
  const result = verifyClipTiming(generated("A complete thought."), source);

  assert.match(result, /^Timestamps: 59:58 - 1:00:04 \(source segment boundaries, approximate\)$/m);
  assert.match(result, /^Duration: Approximately 6 seconds$/m);
});

test("a quote ending partway through a later cue only gets a start marker", () => {
  const source = "WEBVTT\n\n00:10.000 --> 00:13.000\nFirst\tthought.\n\n00:14.000 --> 00:19.000\nSecond thought. Third thought.";
  const result = verifyClipTiming(generated("First thought. Second thought."), source);

  assert.match(result, /^Timestamps: From source marker 00:10 /m);
  assert.match(result, /^Duration: Not available/m);
  assert.doesNotMatch(result, /00:19|00:36|00:48|12 seconds/);
});

test("invalid or reversed cue end times cannot supply a duration", () => {
  for (const end of ["00:01:60,000", "00:00:59,000"]) {
    const source = `1\n00:01:00,000 --> ${end}\nA complete thought.`;
    const result = verifyClipTiming(generated("A complete thought."), source);

    assert.match(result, /^Timestamps: From source marker 01:00 /m, end);
    assert.match(result, /^Duration: Not available/m, end);
  }
});

test("an invalid source clock cannot be used as a clip marker", () => {
  const result = verifyClipTiming(generated("A complete thought."), "[00:60:00:00] A complete thought.");

  assert.match(result, /^Timestamps: Not available/m);
  assert.match(result, /^Duration: Not available/m);
  assert.doesNotMatch(result, /00:36|00:48|12 seconds/);
});

test("unparseable clip text is discarded while chapter suggestions are kept", () => {
  const output = "### Chapters\n00:00 Opening\n\n### Clips\nTimestamps: 00:36 - 00:48";
  const result = verifyClipTiming(output, "[00:00:00:00] A complete thought.");

  assert.match(result, /Chapter times are suggestions[^\n]*\n\n00:00 Opening/);
  assert.match(result, /Clip timing could not be verified/);
  assert.doesNotMatch(result, /00:36|00:48/);
});

test("a later Clips section can still use source timing after an unparseable one", () => {
  const invalid = "### Clips\nTimestamps: 00:36 - 00:48";
  const output = `${invalid}\n\n${generated("A complete thought.")}`;
  const source = "1\n00:01:00,000 --> 00:01:20,000\nA complete thought.";

  const result = verifyClipTiming(output, source);
  assert.match(result, /^### Clips\n\nClip timing could not be verified\./);
  assert.match(result, /^Timestamps: 01:00 - 01:20 \(source segment boundaries, approximate\)$/m);
  assert.doesNotMatch(result, /00:36|00:48/);
});
