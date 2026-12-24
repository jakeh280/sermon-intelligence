// SRT uses commas before milliseconds. WebVTT uses dots, permits omitted
// hours, and can include cue settings after the end time.
// Minutes and seconds stop at 59, as in clip verification, so a file with an
// impossible clock is treated as untimed text instead of a false timeline.
const CUE_TIMESTAMP = String.raw`(?:\d{1,3}:)?[0-5]\d:[0-5]\d[.,]\d{3}`;
// Timing lines are trimmed. Requiring settings to start at the first nonspace
// gives the separator and settings a single boundary, keeping matching linear.
const CUE_TIMING = new RegExp(`^(${CUE_TIMESTAMP})\\s+-->\\s+${CUE_TIMESTAMP}(?:\\s+\\S.*)?$`);
const CUE_INDEX = /^\d{1,6}$/;
const VTT_METADATA = /^(?:WEBVTT|NOTE|STYLE|REGION)\b/;

function cueStartTag(timestamp: string): string {
  const [seconds, minutes, hours = "0"] = timestamp.slice(0, -4).split(":").reverse();
  // Preserve the clock and use zero frames for millisecond timestamps.
  return `[${hours.padStart(2, "0")}:${minutes}:${seconds}:00]`;
}

/** Converts complete SRT/WebVTT cues, preserving the original cue text. */
export function normalizeCaptions(lines: string[]): string | null {
  const output: string[] = [];
  let index = 0;

  while (index < lines.length) {
    const line = lines[index++].trim();
    if (!line) continue;

    if (VTT_METADATA.test(line)) {
      while (lines[index]?.trim()) index += 1;
      continue;
    }

    // An index is valid only when a timing line immediately follows it.
    const timingLine = CUE_INDEX.test(line) ? lines[index++]?.trim() : line;
    const timing = timingLine?.match(CUE_TIMING);
    if (!timing || !lines[index]?.trim()) return null;

    if (output.length > 0) output.push("");
    output.push(cueStartTag(timing[1]));
    while (index < lines.length) {
      const cueLine = lines[index];
      const trimmed = cueLine.trim();
      if (!trimmed) break;
      // A timing line without a blank separator makes the conversion ambiguous.
      if (CUE_TIMING.test(trimmed)) return null;
      output.push(cueLine);
      index += 1;
    }
  }

  return output.length > 0 ? output.join("\n") : null;
}
