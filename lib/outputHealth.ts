import { CLIP_FIELD_LABELS, parseClipOptions } from "./clipParsing.ts";
import { canonicalSectionTitle, DRAFT_SECTION_TITLE, parseBentoSections, SECTION_TITLES } from "./sectionParsing.ts";

type OutputIssueCode =
  | "empty"
  | "unstructured"
  | "missing-sections"
  | "incomplete-clips"
  | "unexpected-han-script";

export type OutputIssue = {
  code: OutputIssueCode;
  message: string;
};

const EXPECTED_CLIP_COUNT = 3;
const HAN_SCRIPT = /\p{Script=Han}/u;

const EMPTY_OUTPUT_MESSAGE =
  "The AI returned an empty response. Nothing was generated, so please try again.";

function listSectionNames(names: string[]): string {
  if (names.length === 1) return names[0] ?? "";
  return `${names.slice(0, -1).join(", ")} and ${names[names.length - 1]}`;
}

/** Call once streaming finishes, when missing sections indicate partial output. */
export function describeOutputIssues(output: string, transcript?: string): OutputIssue[] {
  const issues = describeStructureIssues(output);
  if (transcript !== undefined && HAN_SCRIPT.test(output) && !HAN_SCRIPT.test(transcript)) {
    issues.push({
      code: "unexpected-han-script",
      message: "The response contains Han characters that weren’t in the transcript. Review the text before copying, or generate again.",
    });
  }
  return issues;
}

function describeStructureIssues(output: string): OutputIssue[] {
  if (!output.trim()) {
    return [{ code: "empty", message: EMPTY_OUTPUT_MESSAGE }];
  }

  const headed = parseBentoSections(output).filter(({ title }) => title !== DRAFT_SECTION_TITLE);

  if (headed.length === 0) {
    return [
      {
        code: "unstructured",
        message:
          "The AI response came back without any section headings, so it is shown below as plain text.",
      },
    ];
  }

  // An empty section counts as missing, including when its heading arrived.
  const missing = SECTION_TITLES.filter((title) =>
    !headed.find((section) => canonicalSectionTitle(section.title) === title)?.body.trim(),
  );

  if (missing.length > 0) {
    return [
      {
        code: "missing-sections",
        message: `This response looks incomplete. ${listSectionNames(
          missing,
        )} ${missing.length === 1 ? "is" : "are"} missing, so generate again for a full result.`,
      },
    ];
  }

  const clipsSection = headed.find((section) => canonicalSectionTitle(section.title) === "Clips");
  const clips = clipsSection ? parseClipOptions(clipsSection.body).clips : [];

  if (clips.length < EXPECTED_CLIP_COUNT) {
    return [
      {
        code: "incomplete-clips",
        message: `This response looks incomplete. Only ${clips.length} of ${EXPECTED_CLIP_COUNT} expected clips arrived, so generate again for a full result.`,
      },
    ];
  }

  const incompleteClip = clips.find((clip) =>
    CLIP_FIELD_LABELS.some((label) => !clip[label]?.trim()),
  );

  if (incompleteClip) {
    return [
      {
        code: "incomplete-clips",
        message: `This response looks incomplete. ${incompleteClip.optionLabel} is missing a field, so generate again for a full result.`,
      },
    ];
  }

  return [];
}
