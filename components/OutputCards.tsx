"use client";

import { Loader2, TriangleAlert } from "lucide-react";
import dynamic from "next/dynamic";
import Link from "next/link";
import { useMemo } from "react";
import { parseClipOptions } from "@/lib/clipParsing";
import { canonicalSectionTitle, type BentoSection } from "@/lib/sectionParsing";
import { ACCENT } from "@/lib/theme";
import { ClipOptions } from "./ClipOptions";
import { OutputCard, type OutputCardProps } from "./OutputCard";
import { markdownComponents, titleMarkdownComponents } from "./markdownComponents";

// The homepage prefetches the Markdown renderer once idle.
export const loadMarkdown = () => import("@/components/Markdown");
const Markdown = dynamic(loadMarkdown);

function MarkdownSectionCard({ title, body, streaming, wide }: OutputCardProps & { wide: boolean }) {
  return (
    <OutputCard title={title} body={body} streaming={streaming} wide={wide}>
      <div className={wide
        ? "min-w-0 flex-1 whitespace-pre-wrap text-zinc-300 w-full"
        : "min-w-0 flex-1 whitespace-pre-wrap text-zinc-300"
      }>
        {body ? (
          <Markdown components={wide ? titleMarkdownComponents : markdownComponents}>{body}</Markdown>
        ) : streaming ? (
          wide ? (
            <div className="flex flex-col md:flex-row gap-4 w-full">
              <div className="h-20 flex-1 animate-pulse rounded-2xl bg-white/5" />
              <div className="h-20 flex-1 animate-pulse rounded-2xl bg-white/5" />
              <div className="h-20 flex-1 animate-pulse rounded-2xl bg-white/5" />
            </div>
          ) : (
            <div className="space-y-2">
              <div className="h-4 w-3/4 animate-pulse rounded bg-white/5" />
              <div className="h-4 w-1/2 animate-pulse rounded bg-white/5" />
            </div>
          )
        ) : null}
      </div>
    </OutputCard>
  );
}

function ClipsSectionCard({ title, body, streaming }: OutputCardProps) {
  const { preamble, clips } = useMemo(() => parseClipOptions(body), [body]);
  const showClipGrid = clips.some((c) =>
    Boolean(c.Title || c.Timestamps || c.Transcript || c.Description || c.Duration),
  );

  return (
    <OutputCard
      title={title}
      body={body}
      streaming={streaming}
      wide
      enterClassName="slide-in-from-bottom-4 duration-700"
    >
      {showClipGrid ? (
        <ClipOptions preamble={preamble} clips={clips} />
      ) : (
        <div className="min-w-0 flex-1 whitespace-pre-wrap text-zinc-300">
          {body ? (
            <Markdown components={markdownComponents}>{body}</Markdown>
          ) : streaming ? (
            <div className="flex flex-col gap-2">
              <div className="h-4 w-full animate-pulse rounded bg-white/5" />
              <div className="h-4 w-5/6 animate-pulse rounded bg-white/5" />
            </div>
          ) : null}
        </div>
      )}
    </OutputCard>
  );
}

function PromoCard() {
  return (
    <article className="relative col-span-1 overflow-hidden rounded-xl border border-white/5 bg-gradient-to-br from-zinc-900/80 via-zinc-900/40 to-[#0B6ED0]/10 p-6 shadow-2xl backdrop-blur-xl transition-all hover:border-white/10 group md:col-span-2">
      <div
        className="pointer-events-none absolute -right-16 -top-16 h-40 w-40 rounded-full opacity-25 blur-3xl transition-transform group-hover:scale-125"
        style={{ backgroundColor: ACCENT }}
        aria-hidden
      />
      <div className="relative">
        <p className="text-xs font-semibold uppercase tracking-[0.2em] text-[#7EB8F0]/80">
          Overflow Creative
        </p>
        <p className="mt-2 max-w-xl text-lg font-bold tracking-tight text-white sm:text-2xl">
          Elevate Your Church Video Production
        </p>
        <p className="mt-2 text-sm leading-relaxed text-zinc-400">
          The complete masterclass for creators building the next generation of sermon content.
        </p>
        <Link
          href="https://overflowcreative.net/betterchurchvideo"
          target="_blank"
          rel="noopener noreferrer"
          className="mt-6 inline-flex items-center gap-2 rounded-full bg-[#0B6ED0] px-5 py-2 text-xs font-bold text-white transition-all hover:bg-[#3d8fe8] hover:shadow-[0_0_15px_rgba(11,110,208,0.4)]"
        >
          Explore the Course
          <span aria-hidden className="transition-transform group-hover:translate-x-1">→</span>
        </Link>
      </div>
    </article>
  );
}

/** The bento grid: one card per parsed section, then the promo once streaming ends. */
export function OutputSections({
  sections,
  streaming,
}: {
  sections: BentoSection[];
  streaming: boolean;
}) {
  return (
    <div className="grid grid-cols-1 gap-6 md:grid-cols-2">
      {sections.length > 0 ? (
        sections.map(({ title, body }, index) => {
          const kind = canonicalSectionTitle(title);
          const key = `${title}-${index}`;
          const props = { title, body, streaming: streaming && index === sections.length - 1 };

          return kind === "Clips"
            ? <ClipsSectionCard key={key} {...props} />
            : <MarkdownSectionCard key={key} {...props} wide={kind === "Titles"} />;
        })
      ) : streaming ? (
        <div className="col-span-1 md:col-span-2 py-20 text-center rounded-3xl border border-dashed border-white/5 bg-white/5">
          <Loader2 className="size-10 animate-spin text-zinc-800 mx-auto mb-4" />
          <p className="text-sm text-zinc-400 font-bold uppercase tracking-widest">Constructing View...</p>
        </div>
      ) : (
        // A finished response with nothing parseable in it would
        // otherwise spin here forever, which reads as a hung page.
        <div className="col-span-1 md:col-span-2 py-20 text-center rounded-3xl border border-dashed border-white/5 bg-white/5">
          <TriangleAlert className="size-10 text-amber-300/70 mx-auto mb-4" />
          <p className="text-sm text-zinc-400 font-bold uppercase tracking-widest">
            Nothing to display
          </p>
        </div>
      )}

      {!streaming && <PromoCard />}
    </div>
  );
}
