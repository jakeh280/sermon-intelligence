import { normalizeCaptions } from "./captionTranscript.ts";

// Editors export frames with a colon or semicolon and milliseconds with a dot or comma.
const TIMECODE = String.raw`\d{2}:\d{2}:\d{2}(?:[:;]\d{2}|[.,]\d{3})`;
const PREMIERE_RANGE = new RegExp(`^(${TIMECODE})\\s+-\\s+(${TIMECODE})$`);

const TIMECODE_PARTS = /^(\d{2}:\d{2}:\d{2})([:;.,])(\d{2,3})$/;

// DaVinci Resolve wraps the same range in square brackets.
function premiereRange(line: string): RegExpMatchArray | null {
  const trimmed = line.trim();
  const unwrapped =
    trimmed.startsWith("[") && trimmed.endsWith("]")
      ? trimmed.slice(1, -1).trim()
      : trimmed;
  return unwrapped.match(PREMIERE_RANGE);
}

function toPromptTag(timecode: string): string {
  const match = timecode.match(TIMECODE_PARTS);
  if (!match) return `[${timecode}]`;
  const [, clock, separator, subsecond] = match;
  const frames = separator === ":" || separator === ";" ? subsecond : "00";
  return `[${clock}:${frames}]`;
}

/** Premiere leaves unattributed blocks labelled "Unknown", sometimes with a colon. */
function isUnknownSpeaker(line: string): boolean {
  return line.trim().replace(/:$/, "").trim().toLowerCase() === "unknown";
}

function normalizeEditorRanges(lines: string[]): string | null {
  let output: string[] | undefined;
  let awaitingSpeaker = false;

  for (let index = 0; index < lines.length; index++) {
    const line = lines[index];
    const match = premiereRange(line);
    if (match) {
      output ??= lines.slice(0, index);
      output.push(toPromptTag(match[1]));
      awaitingSpeaker = true;
      continue;
    }

    if (awaitingSpeaker && line.trim()) {
      awaitingSpeaker = false;
      if (isUnknownSpeaker(line)) continue;
    }

    output?.push(line);
  }

  return output?.join("\n") ?? null;
}

/** Converts editor ranges or complete caption files into timestamp tags. */
export function normalizeTranscript(input: string): string {
  const lines = input.replace(/\r\n?/g, "\n").split("\n");
  return normalizeEditorRanges(lines) ?? normalizeCaptions(lines) ?? input;
}

const PROMPT_TAG = /\[\d{2}:\d{2}:\d{2}:\d{2}\]/;

/** Checks the normalized transcript for a timestamp the model can anchor to. */
export function hasTimestampTags(normalized: string): boolean {
  return PROMPT_TAG.test(normalized);
}
