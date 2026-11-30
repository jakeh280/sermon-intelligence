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

// Mask headings only inside paired fences. Offsets still point into the original text.
function maskFencedLines(markdown: string): string {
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

function splitOnHeading(markdown: string): BentoSection[] {
  const parts: string[] = [];
  let start = 0;
  for (const match of maskFencedLines(markdown).matchAll(HEADING_MARKER)) {
    parts.push(markdown.slice(start, match.index));
    start = match.index + match[0].length;
  }
  parts.push(markdown.slice(start));
  const sections: BentoSection[] = [];

  const preamble = parts[0]?.trim() ?? "";
  if (preamble) {
    sections.push({ title: DRAFT_SECTION_TITLE, body: preamble });
  }

  for (let index = 1; index < parts.length; index += 1) {
    const chunk = parts[index] ?? "";
    const newline = chunk.indexOf("\n");
    const title = newline === -1 ? chunk.trim() : chunk.slice(0, newline).trim();
    const body = newline === -1 ? "" : chunk.slice(newline + 1).trimEnd();
    if (title || body) {
      sections.push({ title: title || "Section", body });
    }
  }

  return sections;
}

// Fold stray headings back into the previous section as list items.
function mergeStraySections(sections: BentoSection[]): BentoSection[] {
  const merged: BentoSection[] = [];

  for (const section of sections) {
    const previous = merged[merged.length - 1];
    if (canonicalSectionTitle(section.title) || section.title === DRAFT_SECTION_TITLE || !previous) {
      merged.push(section);
      continue;
    }

    const line = section.body ? `${section.title}\n${section.body}` : section.title;
    previous.body = previous.body ? `${previous.body}\n- ${line}` : `- ${line}`;
  }

  return merged;
}

export function parseBentoSections(markdown: string): BentoSection[] {
  const trimmed = markdown.replace(/^\uFEFF/, "");
  return mergeStraySections(splitOnHeading(trimmed));
}
