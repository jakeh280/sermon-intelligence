import { Check, Copy, X } from "lucide-react";
import { useEffect, useRef, useState, type ReactNode } from "react";
import { ACCENT } from "@/lib/theme";

function SectionCopyButton({ text }: { text: string }) {
  const [copyState, setCopyState] = useState<"idle" | "copied" | "failed">("idle");
  const resetTimer = useRef(0);

  useEffect(() => () => window.clearTimeout(resetTimer.current), []);

  const handleCopy = async () => {
    if (!text) return;
    try {
      await navigator.clipboard.writeText(text);
      setCopyState("copied");
    } catch (err) {
      console.error("Failed to copy", err);
      setCopyState("failed");
    }
    window.clearTimeout(resetTimer.current);
    resetTimer.current = window.setTimeout(() => setCopyState("idle"), 2000);
  };

  return (
    <button
      type="button"
      onClick={handleCopy}
      className="inline-flex shrink-0 items-center gap-1.5 rounded-full bg-white/5 px-2.5 py-1 text-xs font-medium text-zinc-400 transition-colors hover:bg-white/10 hover:text-white"
      title="Copy section"
    >
      {copyState === "copied" ? (
        <Check className="size-3 text-emerald-400" aria-hidden />
      ) : copyState === "failed" ? (
        <X className="size-3 text-red-400" aria-hidden />
      ) : (
        <Copy className="size-3" aria-hidden />
      )}
      {copyState === "copied" ? "Copied" : copyState === "failed" ? "Copy failed" : "Copy"}
    </button>
  );
}

export type OutputCardProps = {
  title: string;
  body: string;
  streaming: boolean;
};

/**
 * The frame every output card shares: heading with the accent dot, a "Typing…"
 * hint until the section has text, and a copy button once it has finished.
 * `wide` is the larger, full-width treatment used for Titles and Clips.
 */
export function OutputCard({
  title,
  body,
  streaming,
  wide = false,
  enterClassName = "slide-in-from-bottom-2 duration-500",
  children,
}: OutputCardProps & {
  wide?: boolean;
  enterClassName?: string;
  children: ReactNode;
}) {
  return (
    <article
      className={[
        "flex min-h-[8rem] flex-col rounded-xl border border-white/5 bg-zinc-900/40 shadow-2xl backdrop-blur-xl transition-all hover:border-white/10 hover:shadow-indigo-500/5 animate-in fade-in",
        wide ? "p-6" : "p-5",
        enterClassName,
        wide ? "col-span-1 md:col-span-2" : "col-span-1",
      ].join(" ")}
    >
      <header
        className={[
          "flex flex-wrap items-start justify-between gap-3 border-b border-white/5",
          wide ? "mb-4 pb-4" : "mb-3 pb-3",
        ].join(" ")}
      >
        {wide ? (
          <h2 className="flex items-center gap-2 text-xl font-bold tracking-tight text-white/95 sm:text-2xl">
            <span
              className="inline-block h-2.5 w-2.5 shrink-0 rounded-full shadow-[0_0_12px_rgba(11,110,208,0.6)]"
              style={{ backgroundColor: ACCENT }}
              aria-hidden
            />
            {title}
          </h2>
        ) : (
          <h2 className="text-sm font-semibold tracking-tight text-white/90">
            <span
              className="mr-2 inline-block h-2 w-2 shrink-0 rounded-full align-middle shadow-[0_0_8px_rgba(11,110,208,0.5)]"
              style={{ backgroundColor: ACCENT }}
              aria-hidden
            />
            {title}
          </h2>
        )}
        <div className="flex items-center gap-3">
          {streaming && !body && (
            <span className="shrink-0 text-xs text-zinc-400 animate-pulse">Typing…</span>
          )}
          {body && !streaming && <SectionCopyButton text={body} />}
        </div>
      </header>
      {children}
    </article>
  );
}
