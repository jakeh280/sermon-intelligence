import { Check, Copy, Eye, TriangleAlert } from "./icons";
import { useMemo, type RefObject } from "react";
import type { OutputIssue } from "@/lib/outputHealth";
import { parseBentoSections } from "@/lib/sectionParsing";
import { OutputSections } from "./OutputCards";

export type DemoAttribution = typeof import("@/lib/demoContent").DEMO_ATTRIBUTION;

export function SermonResults({
  resultRef, output, streaming, processingLabel, demoAttribution, copied, outputIssues,
  historySaveFailed, onCopy, onReset,
}: {
  resultRef: RefObject<HTMLDivElement | null>;
  output: string;
  streaming: boolean;
  processingLabel: string;
  demoAttribution: DemoAttribution | null;
  copied: boolean;
  outputIssues: OutputIssue[];
  historySaveFailed: boolean;
  onCopy: () => void;
  onReset: () => void;
}) {
  const sections = useMemo(() => parseBentoSections(output), [output]);

  return (
    <div ref={resultRef} id="strategy-output" className="space-y-6 pt-8 border-t border-white/5">
      <div className="flex flex-col gap-4 sm:flex-row sm:items-center sm:justify-between">
        <div>
          <h2 className="text-xs font-semibold uppercase tracking-[0.2em] text-zinc-400 mb-1">
            Strategy Output
          </h2>
          <p className="text-xs text-zinc-400 font-medium">
            Content derived from <span className="text-white">{processingLabel}</span>
          </p>
        </div>
        <div className="flex flex-col gap-2 sm:flex-row">
          <button
            type="button"
            onClick={onReset}
            // Enabled while streaming, even before the first chunk, so a
            // slow or stuck generation always has a way out.
            disabled={!streaming && !output.trim()}
            className="inline-flex cursor-pointer items-center justify-center rounded-xl border border-white/10 bg-transparent px-5 py-2 text-xs font-bold text-zinc-300 transition-all hover:bg-white/5 hover:text-white disabled:opacity-30"
          >
            {streaming
              ? "Cancel"
              : demoAttribution
                ? "Try Your Own Transcript"
                : "Analyze Another Sermon"}
          </button>
          <button
            type="button"
            onClick={onCopy}
            disabled={!output.trim()}
            className="inline-flex cursor-pointer items-center justify-center gap-2 rounded-xl border border-white/10 bg-white/5 px-5 py-2 text-xs font-bold text-white backdrop-blur-md transition-all hover:bg-white/10 disabled:opacity-30"
          >
            {copied ? (
              <Check className="size-3.5 text-emerald-400" />
            ) : (
              <Copy className="size-3.5" />
            )}
            {copied ? "Copied All" : "Copy Full Markdown"}
          </button>
        </div>
      </div>

      {demoAttribution && (
        <div
          className="flex flex-wrap items-center gap-2 rounded-2xl border border-[#0B6ED0]/20 bg-[#0B6ED0]/5 px-6 py-4 text-sm text-zinc-300"
          role="status"
        >
          <Eye className="size-4 shrink-0 text-[#5A9FE8]" />
          <span className="font-bold text-white">You&apos;re viewing a demo.</span>
          <span>
            Real sermon by {demoAttribution.speaker} at{" "}
            <a
              href={demoAttribution.url}
              target="_blank"
              rel="noopener noreferrer"
              className="font-semibold text-[#3B93E8] underline decoration-[#3B93E8]/40 underline-offset-2 hover:text-[#7DBEF7]"
            >
              {demoAttribution.church}
            </a>
            , used with permission. Upload your own transcript above to try it for real.
          </span>
        </div>
      )}

      {!streaming && outputIssues.length > 0 && (
        <div
          className="rounded-2xl border border-amber-400/20 bg-amber-400/5 px-6 py-4"
          role="status"
        >
          {outputIssues.map((issue) => (
            <p
              key={issue.code}
              className="flex items-center justify-center gap-2 text-center text-sm font-bold text-amber-100/90"
            >
              <TriangleAlert className="size-4 shrink-0" />
              {issue.message}
            </p>
          ))}
        </div>
      )}

      {!streaming && !demoAttribution && historySaveFailed && (
        <div
          className="rounded-2xl border border-amber-400/20 bg-amber-400/5 px-6 py-4"
          role="status"
        >
          <p className="flex items-center justify-center gap-2 text-center text-sm font-bold text-amber-100/90">
            <TriangleAlert className="size-4 shrink-0" />
            This result could not be saved to History. Your
            browser&apos;s local storage may be full or unavailable;
            copy it below before leaving this page.
          </p>
        </div>
      )}

      <OutputSections sections={sections} streaming={streaming} />
    </div>
  );
}
