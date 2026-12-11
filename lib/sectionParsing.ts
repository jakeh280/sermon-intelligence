export type BentoSection = { title: string; body: string };

export const DRAFT_SECTION_TITLE = "Draft";
export const SECTION_TITLES = ["Titles", "Description", "Chapters", "Clips"] as const;

const SECTION_PATTERNS = SECTION_TITLES.map((title) => ({
  title,
  pattern: new RegExp(`^${title}\\b`, "i"),
}));

export function canonicalSectionTitle(title: string) {
  const trimmed = title.trim();
  return SECTION_PATTERNS.find(({ pattern }) => pattern.test(trimmed))?.title;
}

const FENCE_DELIMITER = /^(?:```|~~~)/;
const FENCE_DELIMITER_LINE = /(?:^|\n)(?:```|~~~)/;

// Mask headings only inside paired fences. Offsets still point into the original text.
function maskFencedLines(markdown: string): string {
  // The fence loop splits on LF, so use the same line boundaries for this check.
  if (!FENCE_DELIMITER_LINE.test(markdown)) return markdown;
  let inFence = false;
  const lines = markdown.split("\n").map((line) => {
    if (FENCE_DELIMITER.test(line)) {
      inFence = !inFence;
    } else if (inFence && line.startsWith("#")) {
      return "x" + line.slice(1);
    }
    return line;
  });
  return inFence ? markdown : lines.join("\n");
}

const HEADING_MARKER = /^#{2,3}\s+/gm;

export function parseBentoSections(markdown: string): BentoSection[] {
  const text = markdown.replace(/^\uFEFF/, "");
  const parts: string[] = [];
  let start = 0;
  for (const match of maskFencedLines(text).matchAll(HEADING_MARKER)) {
    parts.push(text.slice(start, match.index));
    start = match.index + match[0].length;
  }
  parts.push(text.slice(start));
  const sections: BentoSection[] = [];

  const preamble = parts.shift()?.trim() ?? "";
  if (preamble) {
    sections.push({ title: DRAFT_SECTION_TITLE, body: preamble });
  }

  for (const chunk of parts) {
    const newline = chunk.indexOf("\n");
    const heading = (newline === -1 ? chunk : chunk.slice(0, newline)).trim();
    const body = newline === -1 ? "" : chunk.slice(newline + 1).trimEnd();
    if (!heading && !body) continue;

    const title = heading || "Section";
    const previous = sections[sections.length - 1];
    if (canonicalSectionTitle(title) || title === DRAFT_SECTION_TITLE || !previous) {
      sections.push({ title, body });
      continue;
    }

    // Fold stray headings back into the previous section as list items.
    const line = body ? `${title}\n${body}` : title;
    previous.body = previous.body ? `${previous.body}\n- ${line}` : `- ${line}`;
  }

  return sections;
}
