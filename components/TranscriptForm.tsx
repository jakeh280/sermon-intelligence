import { Check, FileUp, TriangleAlert, X } from "./icons";
import { useMemo, useRef, type DragEvent } from "react";
import type { ClipRange } from "@/lib/clipRange";
import { hasTimestampTags, normalizeTranscript } from "@/lib/transcript";
import { ACCEPTED_EXTENSIONS } from "@/lib/transcriptInput";
import { DualClipRangeSlider } from "./ClipRangeSlider";

const COMMUNITY_DISCLAIMER =
  "Sermon Intelligence is a free community tool. During times of high demand, processing may be temporarily limited to keep it free for everyone.";

const INPUT_MODES = [["upload", "File Drop"], ["paste", "Direct Paste"]] as const;
type InputMode = (typeof INPUT_MODES)[number][0];

export function TranscriptForm({
  inputMode, onInputMode, dragActive, onDragActive, fileName, onFiles,
  currentText, pastedText, onPaste, clipRange, onClipRangeChange, errorMessage, onGenerate,
}: {
  inputMode: InputMode;
  onInputMode: (mode: InputMode) => void;
  dragActive: boolean;
  onDragActive: (active: boolean) => void;
  fileName: string | null;
  onFiles: (files: FileList) => void;
  currentText: string;
  pastedText: string;
  onPaste: (text: string) => void;
  clipRange: ClipRange;
  onClipRangeChange: (bound: keyof ClipRange, seconds: number) => void;
  errorMessage: string | null;
  onGenerate: () => void;
}) {
  const inputRef = useRef<HTMLInputElement>(null);
  const missingTimestamps = useMemo(() => {
    const trimmed = currentText.trim();
    return trimmed ? !hasTimestampTags(normalizeTranscript(trimmed)) : false;
  }, [currentText]);

  const openFilePicker = () => inputRef.current?.click();
  const highlightDropZone = (event: DragEvent<HTMLDivElement>) => {
    event.preventDefault();
    onDragActive(true);
  };

  return (
    <div className="space-y-8 duration-500">
      <div className="flex justify-center">
        <div className="inline-flex p-1.5 rounded-2xl bg-white/5 border border-white/5 backdrop-blur-xl">
          {INPUT_MODES.map(([mode, label]) => (
            <button
              key={mode}
              type="button"
              onClick={() => onInputMode(mode)}
              className={[
                "cursor-pointer rounded-xl px-6 py-2.5 text-xs font-bold uppercase tracking-widest transition-all",
                inputMode === mode
                  ? "bg-[#0B6ED0] text-white shadow-lg shadow-indigo-500/20"
                  : "bg-transparent text-zinc-400 hover:text-white",
              ].join(" ")}
              aria-pressed={inputMode === mode}
            >
              {label}
            </button>
          ))}
        </div>
      </div>

      {inputMode === "upload" ? (
        <div className="relative group">
          <input
            ref={inputRef}
            type="file"
            accept={[...ACCEPTED_EXTENSIONS, "text/plain"].join(",")}
            // Keep the picker beside the keyboard-accessible drop zone.
            tabIndex={-1}
            aria-hidden="true"
            className="sr-only"
            onChange={(e) => {
              const f = e.target.files;
              if (f?.length) onFiles(f);
              e.target.value = "";
            }}
          />
          <div
            role="button"
            tabIndex={0}
            onKeyDown={(e) => {
              if (e.key === "Enter" || e.key === " ") {
                e.preventDefault();
                openFilePicker();
              }
            }}
            onDragEnter={highlightDropZone}
            onDragOver={highlightDropZone}
            onDragLeave={(e) => { e.preventDefault(); onDragActive(false); }}
            onDrop={(e) => {
              e.preventDefault();
              onDragActive(false);
              onFiles(e.dataTransfer.files);
            }}
            onClick={openFilePicker}
            className={[
              "cursor-pointer rounded-3xl border-2 border-dashed px-8 py-20 text-center transition-all duration-300",
              dragActive
                ? "border-[#0B6ED0] bg-[#0B6ED0]/10 ring-4 ring-indigo-500/10"
                : "border-white/10 bg-white/5 hover:border-white/20 hover:bg-white/[0.08]",
            ].join(" ")}
          >
            <div className="flex flex-col items-center">
              <div className="mb-4 p-4 rounded-full bg-white/5 border border-white/5 group-hover:scale-110 transition-transform">
                <FileUp className="size-8 text-[#0B6ED0]" />
              </div>
              <p className="text-lg font-bold text-white tracking-tight">
                Drop your transcript here
              </p>
              <p className="mt-2 text-sm text-zinc-400 font-medium">
                Supports <span className="text-zinc-300">.txt</span>, <span className="text-zinc-300">.srt</span>, or <span className="text-zinc-300">.vtt</span> files
              </p>
            </div>
          </div>
          {fileName && (
            <div className="absolute -bottom-6 left-1/2 -translate-x-1/2 flex items-center gap-2 px-3 py-1 rounded-full bg-white/10 border border-white/10">
              <Check className="size-3 text-emerald-400" />
              <span className="text-xs font-semibold text-white/90 truncate max-w-[200px]">{fileName}</span>
            </div>
          )}
        </div>
      ) : (
        <div>
          <label htmlFor="paste-input" className="sr-only">
            Sermon transcript
          </label>
          <textarea
            id="paste-input"
            value={pastedText}
            onChange={(e) => onPaste(e.target.value)}
            rows={10}
            placeholder="Paste your verbatim sermon transcript content here..."
            className="w-full rounded-3xl border border-white/10 bg-white/5 px-6 py-6 text-base leading-7 text-zinc-200 placeholder:text-zinc-400 outline-none transition-all focus:ring-4 focus:ring-[#0B6ED0]/20 focus:border-[#0B6ED0]/50"
          />
        </div>
      )}

      <p className="text-center text-xs text-zinc-400">
        Supports transcripts up to about 2 hours.
      </p>

      {missingTimestamps && (
        <div
          className="rounded-2xl border border-amber-400/20 bg-amber-400/5 px-6 py-4 text-center"
          role="status"
        >
          <p className="flex items-center justify-center gap-2 text-sm font-bold text-amber-100/90">
            <TriangleAlert className="size-4 shrink-0" />
            No timestamps found in this transcript
          </p>
          <p className="mt-1 text-xs text-amber-100/70">
            Chapters and clip timestamps need timing in the source, so they will come back marked as unavailable. If this came from Transcrisper, re-export as SRT or VTT instead of TXT to keep timing.
          </p>
        </div>
      )}

      <div className="flex flex-col gap-6">
        <div className="flex flex-col justify-center space-y-4 rounded-3xl border border-white/5 bg-white/5 px-6 py-6 backdrop-blur-xl shadow-2xl">
          <DualClipRangeSlider
            range={clipRange}
            onChange={onClipRangeChange}
          />
        </div>

        <div className="flex flex-col gap-4">
          {errorMessage && (
            <div
              className="rounded-2xl border border-red-500/20 bg-red-500/5 px-6 py-4 text-center duration-500"
              role="alert"
            >
              <p className="text-sm font-bold text-red-200/90 flex items-center justify-center gap-2">
                <X className="size-4" />
                {errorMessage}
              </p>
            </div>
          )}
          <p className="text-sm text-zinc-400" id="transcript-processing-notice">
            When you select Generate, we send your transcript to Google Gemini to create your results.
            Google may keep prompts and responses for a limited time under its paid API terms.
            Only submit transcripts you have permission to share. Remove private details, including
            prayer requests or personal stories that weren&apos;t meant to be shared.
          </p>
          <button
            type="button"
            aria-describedby="transcript-processing-notice"
            onClick={onGenerate}
            className="w-full inline-flex cursor-pointer items-center justify-center rounded-3xl bg-[#0B6ED0] py-5 text-sm font-bold uppercase tracking-[0.2em] text-white transition-all hover:bg-[#075BAE] hover:shadow-[0_0_25px_rgba(11,110,208,0.3)] active:scale-[0.98]"
          >
            Generate
          </button>
          <p className="px-4 text-center text-xs leading-relaxed text-zinc-400 font-semibold uppercase tracking-[0.12em]">
            {COMMUNITY_DISCLAIMER}
          </p>
        </div>
      </div>
    </div>
  );
}
