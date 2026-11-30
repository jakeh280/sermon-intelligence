// Match the prompt's order when interpreting field labels inside a quote.
export const CLIP_FIELD_LABELS = [
  "Timestamps",
  "Duration",
  "Title",
  "Transcript",
  "Description",
  "Why it works",
] as const;

type ClipFieldKey = (typeof CLIP_FIELD_LABELS)[number];

export type ParsedClip = Partial<Record<ClipFieldKey, string>> & {
  optionLabel: string;
};

function escapeRegExp(value: string) {
  return value.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
}

const CLIP_FIELD_ALIASES: Record<ClipFieldKey, string[]> = {
  Timestamps: ["Timestamps", "Timestamp", "Time", "Times"],
  Duration: ["Duration", "Length"],
  Title: ["Title", "Hook"],
  Transcript: ["Transcript", "Quote"],
  Description: ["Description", "Context"],
  "Why it works": ["Why it works", "Why this works", "Why"],
};

// Allow list and emphasis markers, but require a colon.
function fieldLabelPattern(aliases: string[]): RegExp {
  const alternatives = aliases.map(escapeRegExp).join("|");
  return new RegExp(
    `^\\s*(?:[-*+]\\s+)?[*_]{0,2}\\s*(?:${alternatives})\\s*[*_]{0,2}\\s*:\\s*[*_]{0,2}\\s*(.*)$`,
    "i",
  );
}

const CLIP_FIELD_PATTERNS = CLIP_FIELD_LABELS.map((key, index) => ({
  key,
  index,
  aliases: fieldLabelPattern(CLIP_FIELD_ALIASES[key]),
  canonical: fieldLabelPattern([key]),
}));

// Match whole lines so quoted references to options stay inside the clip.
const OPTION_HEADER =
  /^\s*(?:[-*+]\s+)?(?:#{1,6}\s*)?[*_]{0,2}\s*(?:option|clip)\s*#?\s*\d{1,2}\s*[*_]{0,2}\s*[:.)]?\s*[*_]{0,2}\s*$/i;

function cleanOptionLabel(line: string): string {
  const cleaned = line
    .replace(/[*_#]/g, "")
    .replace(/^\s*[-+]\s+/, "")
    .replace(/[:.)]\s*$/, "")
    .trim();
  return cleaned || "Option";
}

function parseClipFieldLines(
  lines: string[],
): Partial<Record<ClipFieldKey, string>> {
  const output: Partial<Record<ClipFieldKey, string>> = {};
  let current: (typeof CLIP_FIELD_PATTERNS)[number] | undefined;
  let buffer: string[] = [];

  const flush = () => {
    const text = buffer.join(" ").replace(/\s+/g, " ").replace(/\*\*/g, "").trim();
    if (current && text) output[current.key] = text;
  };

  for (const line of lines) {
    let matchedField: typeof current;
    let valuePart = "";

    for (const field of CLIP_FIELD_PATTERNS) {
      const match = field.aliases.exec(line);
      if (!match) continue;
      matchedField = field;
      valuePart = match[1].trim();
      break;
    }

    // From an open field, a loose alias only allows a transition to the next field.
    // An exact label can also skip ahead or fill a missing earlier field.
    if (matchedField && (
      !current ||
      matchedField.index === current.index + 1 ||
      (matchedField.canonical.test(line) &&
        (matchedField.index > current.index || !output[matchedField.key]))
    )) {
      flush();
      current = matchedField;
      buffer = valuePart ? [valuePart] : [];
    } else if (current && line.trim()) {
      buffer.push(line.trim());
    }
  }

  flush();
  return output;
}

function splitClipOptionBlocks(
  body: string,
): { preamble: string; blocks: string[][] } {
  const preamble: string[] = [];
  const blocks: string[][] = [];
  let current: string[] | null = null;

  for (const line of body.split("\n")) {
    if (OPTION_HEADER.test(line)) {
      current = [line];
      blocks.push(current);
    } else if (current) {
      current.push(line);
    } else {
      preamble.push(line);
    }
  }

  return { preamble: preamble.join("\n").trim(), blocks };
}

export function parseClipOptions(body: string): {
  preamble: string;
  clips: ParsedClip[];
} {
  const { preamble, blocks } = splitClipOptionBlocks(body);
  const clips = blocks.map(([header, ...lines]) => ({
    optionLabel: cleanOptionLabel(header),
    ...parseClipFieldLines(lines),
  }));
  return { preamble, clips };
}
