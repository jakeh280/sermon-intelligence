import { Eye, EyeOff, History, Info } from "lucide-react";

export function SermonHeader({ isDemo, busy, onToggleDemo, onShowHistory }: {
  isDemo: boolean;
  busy: boolean;
  onToggleDemo: () => void;
  onShowHistory: () => void;
}) {
  return (
    <header className="mb-12 lg:mb-16">
      <div className="flex items-center justify-between mb-4">
        <a
          href="https://overflowcreative.net"
          target="_blank"
          rel="noopener noreferrer"
          className="group inline-flex items-center gap-2 text-xs font-semibold uppercase tracking-[0.24em] text-[#3B93E8] transition-colors hover:text-white"
        >
          Overflow Creative
          <span className="h-px w-6 bg-[#0B6ED0]/40 transition-all group-hover:w-12 group-hover:bg-[#0B6ED0]" />
        </a>

        <div className="flex items-center gap-2">
          <button
            onClick={onToggleDemo}
            aria-pressed={isDemo}
            disabled={busy}
            className={[
              "inline-flex items-center gap-2 px-3 py-1.5 rounded-full text-xs font-semibold transition-all cursor-pointer disabled:cursor-not-allowed disabled:opacity-40",
              isDemo
                ? "bg-[#0B6ED0] border border-[#0B6ED0] text-white shadow-lg shadow-indigo-500/20 hover:bg-[#3d8fe8]"
                : "bg-[#0B6ED0]/10 border border-[#0B6ED0]/20 text-[#7DBEF7] hover:bg-[#0B6ED0]/20 hover:text-white",
            ].join(" ")}
          >
            {isDemo ? (
              <>
                <EyeOff className="size-3.5" />
                Hide Demo
              </>
            ) : (
              <>
                <Eye className="size-3.5" />
                View Demo
              </>
            )}
          </button>
          <button
            onClick={onShowHistory}
            className="inline-flex items-center gap-2 px-3 py-1.5 rounded-full bg-white/5 border border-white/5 text-xs font-semibold text-zinc-400 hover:bg-white/10 hover:text-white transition-all cursor-pointer"
          >
            <History className="size-3.5" />
            History
          </button>
        </div>
      </div>

      <h1 className="text-5xl font-extrabold tracking-tight text-white sm:text-6xl">
        Sermon Intelligence
      </h1>

      <p className="mt-5 max-w-2xl text-base leading-relaxed text-zinc-400 font-medium">
        Generate YouTube titles and descriptions, chapter markers, and social clip suggestions from your sermon transcript.
      </p>

      <div
        className="mt-8 flex items-center gap-4 rounded-2xl border border-white/5 bg-white/5 p-4 backdrop-blur-md shadow-xl"
        role="note"
      >
        <div className="bg-[#0B6ED0]/10 p-2 rounded-xl shrink-0 h-fit">
          <Info className="size-5 text-[#5A9FE8]" aria-hidden />
        </div>
        <p className="text-base leading-7 text-zinc-400">
          Only have audio or video? Use a tool like{" "}
          <a
            href="https://transcrisper.com/"
            target="_blank"
            rel="noopener noreferrer"
            className="font-bold text-[#3B93E8] hover:text-[#7DBEF7] underline decoration-[#3B93E8]/40 underline-offset-4"
          >
            Transcrisper
          </a>{" "}
          to get a transcript first. Export as <span className="text-zinc-300 font-semibold">SRT</span> or <span className="text-zinc-300 font-semibold">VTT</span>, not TXT, so chapter and clip timestamps carry over.
        </p>
      </div>
    </header>
  );
}
