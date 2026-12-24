import assert from "node:assert/strict";
import { execFileSync } from "node:child_process";
import test from "node:test";

import { hasTimestampTags, normalizeTranscript } from "../lib/transcript.ts";
import { normalizeCaptions as normalizeLegacyCaptions } from "./fixtures/legacyCaptionTranscript.ts";

function generatedCaption(seed: number, srt: boolean): string {
  const newline = ["\n", "\r\n", "\r"][seed % 3];
  const spacing = [" ", "\t", " \t ", "\u00a0\u2003"][seed % 4];
  const separator = srt ? "," : ".";
  const blocks = srt ? [] : [seed % 2 ? "\uFEFFWEBVTT" : "WEBVTT Synthetic captions"];
  if (!srt && seed % 3 === 0) blocks.push(`NOTE Synthetic metadata${newline}Second line`);

  for (let index = 0; index < 1 + (seed % 8); index += 1) {
    const seconds = (seed % 40) + index * 2;
    const hours = srt ? "00:" : ["", "00:", "07:", "123:"][(seed + index) % 4];
    const milliseconds = String((seed * 17 + index * 41) % 1000).padStart(3, "0");
    const start = `${hours}12:${String(seconds).padStart(2, "0")}${separator}${milliseconds}`;
    const end = `${hours}12:${String(seconds + 1).padStart(2, "0")}${separator}${milliseconds}`;
    const settings = ["", "align:start", "position:25% line:90%", "size:80% align:end"][(seed + index) % 4];
    const suffix = !srt && settings ? spacing + settings : "";
    const cue = srt ? [String(index + 1)] : [];
    cue.push(`${start}${spacing}-->${spacing}${end}${suffix}`);
    cue.push(`  Synthetic <i>caption</i> ${seed}.${index} café  `);
    if (index % 2 === 0) cue.push("Second line with an arrow --> in the text.");
    blocks.push(cue.join(newline));
  }

  return blocks.join(newline + newline) + newline;
}

test("512 generated SRT and WebVTT files match the legacy output byte for byte", () => {
  for (const srt of [true, false]) {
    for (let seed = 0; seed < 256; seed += 1) {
      const input = generatedCaption(seed, srt);
      const expected = normalizeLegacyCaptions(input.replace(/\r\n?/g, "\n").split("\n"));
      const label = `${srt ? "SRT" : "WebVTT"} sample ${seed}`;
      assert.notEqual(expected, null, label);
      assert.equal(normalizeTranscript(input), expected, label);
    }
  }
});

test("timing settings accept Unicode whitespace before the first setting", () => {
  const timing = "00:01.000 --> 00:02.000\t\u2028\u2029 align:start";
  const lines = ["WEBVTT", "", timing, "Synthetic cue."];
  const expected = normalizeLegacyCaptions(lines);
  assert.equal(expected, "[00:00:01:00]\nSynthetic cue.");
  assert.equal(normalizeTranscript(lines.join("\n")), expected);
});

function assertNormalizesWithinDeadline(input: string, expected: string): void {
  // A test runner timer cannot interrupt a synchronous regex. Run in a child
  // process so a regression fails at the deadline without stalling the suite.
  const moduleUrl = new URL("../lib/transcript.ts", import.meta.url).href;
  execFileSync(process.execPath, ["--experimental-strip-types", "--input-type=module", "--eval", `
    import assert from "node:assert/strict";
    import { readFileSync } from "node:fs";
    import { normalizeTranscript } from ${JSON.stringify(moduleUrl)};
    const [input, expected] = JSON.parse(readFileSync(0, "utf8"));
    assert.equal(normalizeTranscript(input), expected);
  `], {
    input: JSON.stringify([input, expected]),
    timeout: 5_000,
    killSignal: "SIGKILL",
  });
}

test("malformed caption timing with a long settings separator passes through within the deadline", () => {
  const input = `WEBVTT\n\n00:01.000 --> 00:02.000${" ".repeat(120_000)}align:start\u2028size:80%\nSynthetic cue.`;
  assertNormalizesWithinDeadline(input, input);
});

test("malformed timing inside a cue is preserved as text within the deadline", () => {
  const body = `Synthetic cue.\n00:02.000 --> 00:03.000${"\t".repeat(120_000)}line:90%\u2029size:80%`;
  const input = `WEBVTT\n\n00:01.000 --> 00:02.000\n${body}`;
  assertNormalizesWithinDeadline(input, `[00:00:01:00]\n${body}`);
});

test("captions with an impossible minute or second stay untimed text", () => {
  for (const clock of ["00:60:00", "00:00:60", "00:99:99"]) {
    const input = `1\n${clock},000 --> 01:59:59,000\nSynthetic cue.`;
    assert.equal(normalizeTranscript(input), input, clock);
    assert.equal(hasTimestampTags(normalizeTranscript(input)), false, clock);
  }
  assert.equal(
    normalizeTranscript("1\n00:59:59,000 --> 01:00:00,000\nSynthetic cue."),
    "[00:59:59:00]\nSynthetic cue.",
  );
});
