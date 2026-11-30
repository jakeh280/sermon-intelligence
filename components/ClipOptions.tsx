import type { ParsedClip } from "@/lib/clipParsing";

export function ClipOptions({ preamble, clips }: { preamble: string; clips: ParsedClip[] }) {
  return (
    <>
      {preamble ? (
        <p className="mb-6 max-w-3xl text-base leading-7 text-zinc-400">{preamble}</p>
      ) : null}

      <div className="grid grid-cols-1 gap-5 md:grid-cols-3">
        {clips.map((clip, i) => (
          <div
            key={`${clip.optionLabel}-${i}`}
            className="flex flex-col rounded-xl border border-white/5 bg-black/20 p-5 transition-transform hover:scale-[1.02] hover:bg-black/30"
          >
            <div className="mb-3 flex flex-col gap-2 border-b border-white/5 pb-3">
              {clip.Duration ? (
                <span className="text-xs font-semibold tabular-nums tracking-widest text-zinc-400">
                  {clip.Duration}
                </span>
              ) : null}
              {clip.Timestamps ? (
                <p className="font-mono text-xs font-semibold tracking-tighter text-[#5A9FE8]">
                  {clip.Timestamps}
                </p>
              ) : null}
              {clip.Title ? (
                <h3 className="text-base font-semibold leading-tight text-white/90">
                  {clip.Title}
                </h3>
              ) : null}
            </div>
            {clip.Transcript ? (
              <blockquote className="mb-4 grow border-l-2 border-[#0B6ED0]/30 pl-3 text-base italic leading-7 text-zinc-400">
                {clip.Transcript}
              </blockquote>
            ) : null}
            {clip.Description ? (
              <p className="mb-3 text-base leading-7 text-zinc-300">{clip.Description}</p>
            ) : null}
            {clip["Why it works"] ? (
              <p className="mt-auto text-base leading-7 text-zinc-400 italic">
                <span className="font-semibold text-zinc-400">Why it works: </span>
                {clip["Why it works"]}
              </p>
            ) : null}
          </div>
        ))}
      </div>
    </>
  );
}
