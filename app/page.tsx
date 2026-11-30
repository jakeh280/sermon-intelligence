"use client";

import { Clock, Loader2 } from "lucide-react";
import { useCallback, useEffect, useRef, useState } from "react";
import { Faq } from "@/components/Faq";
import { HistoryModal } from "@/components/HistoryModal";
import { loadMarkdown } from "@/components/OutputCards";
import { PrivacyDialog } from "@/components/PrivacyDialog";
import { SermonHeader } from "@/components/SermonHeader";
import { SermonResults } from "@/components/SermonResults";
import { SiteFooter } from "@/components/SiteFooter";
import { TranscriptForm } from "@/components/TranscriptForm";
import { isAiLimitError, streamChatResponse } from "@/lib/chatStream";
import { snapClipSec } from "@/lib/clipRange";
import { DEMO_LABEL, DEMO_OUTPUT } from "@/lib/demoContent";
import type { HistoryItem } from "@/lib/history";
import {
  clearStoredHistory,
  createHistoryId,
  historyStorage,
  readHistory,
  writeHistory,
} from "@/lib/historyStorage";
import { describeOutputIssues, type OutputIssue } from "@/lib/outputHealth";
import { describeRequestFailure } from "@/lib/requestErrors";
import {
  ACCEPTED_EXTENSIONS_LABEL,
  decodeTranscriptBytes,
  describeFileProblem,
  describeTranscriptProblem,
} from "@/lib/transcriptInput";
import { verifyClipTiming } from "@/lib/verifiedClips";

const FULL_COPY_ATTRIBUTION =
  "Generated with [sermonintelligence.com](https://sermonintelligence.com/)";

export default function Home() {
  const inputRef = useRef<HTMLInputElement>(null);
  const strategyOutputRef = useRef<HTMLDivElement>(null);
  const [inputMode, setInputMode] = useState<"upload" | "paste">("upload");
  const [dragActive, setDragActive] = useState(false);
  const [fileName, setFileName] = useState<string | null>(null);
  const [uploadedText, setUploadedText] = useState("");
  const [pastedText, setPastedText] = useState("");
  const [clipMinSec, setClipMinSec] = useState(15);
  const [clipMaxSec, setClipMaxSec] = useState(120);
  const [processingLabel, setProcessingLabel] = useState("");
  const [output, setOutput] = useState("");
  const [status, setStatus] = useState<"idle" | "loading" | "error">("idle");
  // FileReader callbacks need the current status when they finish.
  const statusRef = useRef(status);
  useEffect(() => {
    statusRef.current = status;
  }, [status]);
  const [errorMessage, setErrorMessage] = useState<string | null>(null);
  const [limitNotice, setLimitNotice] = useState<string | null>(null);
  const [outputIssues, setOutputIssues] = useState<OutputIssue[]>([]);
  const [historySaveFailed, setHistorySaveFailed] = useState(false);
  const [copied, setCopied] = useState(false);

  const [history, setHistory] = useState<HistoryItem[]>(() =>
    readHistory(historyStorage()),
  );
  const [showHistory, setShowHistory] = useState(false);
  const [showDisclaimer, setShowDisclaimer] = useState(false);
  const [isDemo, setIsDemo] = useState(false);

  // Keep the history dialog in sync with what storage could save.
  const saveToHistory = useCallback((label: string, text: string, min: number, max: number) => {
    const newItem: HistoryItem = {
      id: createHistoryId(),
      timestamp: Date.now(),
      label,
      output: text,
      clipMinSec: min,
      clipMaxSec: max,
    };
    setHistory((prev) => {
      const result = writeHistory(historyStorage(), [newItem, ...prev]);
      setHistorySaveFailed(result[0]?.id !== newItem.id);
      return result;
    });
  }, []);

  const deleteHistoryItem = (id: string) => {
    setHistory((prev) =>
      writeHistory(
        historyStorage(),
        prev.filter((i) => i.id !== id),
      ),
    );
  };

  const clearHistory = () => {
    setHistory([]);
    clearStoredHistory(historyStorage());
  };

  const loadFromHistory = (item: HistoryItem) => {
    if (status === "loading") return;
    setOutput(item.output);
    setClipMinSec(item.clipMinSec);
    setClipMaxSec(item.clipMaxSec);
    setProcessingLabel(item.label);
    setShowHistory(false);
    resetResultState(false);

    // History can contain empty entries saved by older versions.
    const issues = describeOutputIssues(item.output);
    const empty = issues.find((issue) => issue.code === "empty");
    setStatus(empty ? "error" : "idle");
    setErrorMessage(empty ? empty.message : null);
    setOutputIssues(empty ? [] : issues);
  };

  const applyClipMin = useCallback((raw: number) => {
    const v = snapClipSec(raw);
    setClipMinSec(v);
    setClipMaxSec((m) => (m < v ? v : m));
  }, []);

  const applyClipMax = useCallback((raw: number) => {
    const v = snapClipSec(raw);
    setClipMaxSec(v);
    setClipMinSec((m) => (m > v ? v : m));
  }, []);

  // Abort superseded requests and ignore their pending state updates.
  const generationIdRef = useRef(0);
  const activeControllerRef = useRef<AbortController | null>(null);

  const resetResultState = useCallback((isDemo: boolean) => {
    setErrorMessage(null);
    setLimitNotice(null);
    setOutputIssues([]);
    setHistorySaveFailed(false);
    setIsDemo(isDemo);
  }, []);

  const runWithText = useCallback(
    async (
      text: string,
      label: string,
      minSec: number,
      maxSec: number,
    ) => {
      activeControllerRef.current?.abort();
      const controller = new AbortController();
      activeControllerRef.current = controller;

      const generationId = (generationIdRef.current += 1);
      const isCurrent = () => generationIdRef.current === generationId;

      setProcessingLabel(label);
      setOutput("");
      resetResultState(false);
      setStatus("loading");

      try {
        const result = await streamChatResponse(text, minSec, maxSec, controller);

        if (!isCurrent()) return;

        const issues = describeOutputIssues(result);
        const empty = issues.find((issue) => issue.code === "empty");
        if (empty) {
          setOutput("");
          setStatus("error");
          setErrorMessage(empty.message);
          return;
        }

        const verified = verifyClipTiming(result, text);
        setOutput(verified);
        saveToHistory(label, verified, minSec, maxSec);
        setOutputIssues(issues);
        setLimitNotice(null);
        setStatus("idle");
      } catch (e) {
        if (!isCurrent()) return;
        if (isAiLimitError(e)) {
          setLimitNotice(e.message);
          setErrorMessage(null);
          setStatus("idle");
          return;
        }
        setStatus("error");
        setErrorMessage(describeRequestFailure(e));
      } finally {
        if (activeControllerRef.current === controller) {
          activeControllerRef.current = null;
        }
      }
    },
    [resetResultState, saveToHistory],
  );

  // Ignore any file read superseded by a newer selection.
  const fileReadIdRef = useRef(0);

  const handleFiles = useCallback(
    (files: FileList) => {
      const file = files[0];
      if (!file) return;

      const readId = (fileReadIdRef.current += 1);
      const isCurrentRead = () => fileReadIdRef.current === readId;

      const fileProblem = describeFileProblem(file);
      if (fileProblem) {
        setStatus("error");
        setErrorMessage(fileProblem);
        return;
      }

      const reader = new FileReader();
      reader.onload = () => {
        if (!isCurrentRead()) return;

        // Read as bytes rather than text so a byte order mark can pick the
        // encoding. Windows transcript exports are still often UTF-16.
        const buffer =
          reader.result instanceof ArrayBuffer ? reader.result : new ArrayBuffer(0);
        const text = decodeTranscriptBytes(new Uint8Array(buffer));

        const textProblem = describeTranscriptProblem(text, "upload");
        if (textProblem) {
          setFileName(null);
          setUploadedText("");
          setErrorMessage(textProblem);
          // A read can update the file while a generation keeps its loading status.
          if (statusRef.current !== "loading") setStatus("error");
          return;
        }

        setFileName(file.name);
        setUploadedText(text);
        setErrorMessage(null);
        if (statusRef.current !== "loading") setStatus("idle");
      };
      reader.onerror = () => {
        if (!isCurrentRead()) return;
        setErrorMessage("Could not read that file.");
        if (statusRef.current !== "loading") setStatus("error");
      };
      reader.readAsArrayBuffer(file);
    },
    [],
  );

  const copyOutput = useCallback(async () => {
    if (!output.trim()) return;
    try {
      await navigator.clipboard.writeText(
        `${output.trimEnd()}\n\n${FULL_COPY_ATTRIBUTION}`,
      );
      setCopied(true);
      window.setTimeout(() => setCopied(false), 2000);
    } catch {
      setErrorMessage("Could not copy to clipboard.");
      setStatus("error");
    }
  }, [output]);

  const stopGeneration = useCallback(() => {
    generationIdRef.current += 1;
    activeControllerRef.current?.abort();
    activeControllerRef.current = null;
  }, []);

  // Stops a generation in progress but keeps the transcript, so the user can
  // change the clip range and generate again without re-uploading.
  const cancelGeneration = useCallback(() => {
    stopGeneration();
    setOutput("");
    setProcessingLabel("");
    resetResultState(false);
    setStatus("idle");
  }, [resetResultState, stopGeneration]);

  const analyzeAnotherSermon = useCallback(() => {
    cancelGeneration();
    setFileName(null);
    setUploadedText("");
    setPastedText("");
    setCopied(false);
    if (inputRef.current) inputRef.current.value = "";
    window.scrollTo({ top: 0, behavior: "smooth" });
  }, [cancelGeneration]);

  const viewDemo = useCallback(() => {
    if (status === "loading") return;
    setOutput(DEMO_OUTPUT);
    setProcessingLabel(DEMO_LABEL);
    setFileName(null);
    setUploadedText("");
    setPastedText("");
    resetResultState(true);
    setStatus("idle");
    setCopied(false);
  }, [resetResultState, status]);

  // Prefetch the Markdown renderer off the critical path, so it is ready
  // before anyone can produce output.
  useEffect(() => {
    if (typeof requestIdleCallback === "function") {
      const id = requestIdleCallback(() => void loadMarkdown());
      return () => cancelIdleCallback(id);
    }
    const timer = setTimeout(() => void loadMarkdown(), 1500);
    return () => clearTimeout(timer);
  }, []);

  // Scroll once the demo results have mounted.
  useEffect(() => {
    if (isDemo) {
      strategyOutputRef.current?.scrollIntoView({ block: "start" });
    }
  }, [isDemo]);

  const currentText = inputMode === "paste" ? pastedText : uploadedText;

  const handleGenerate = useCallback(() => {
    if (status === "loading") return;

    setLimitNotice(null);

    const trimmed = currentText.trim();
    const problem =
      inputMode === "upload" && !fileName
        ? `Please upload a ${ACCEPTED_EXTENSIONS_LABEL} file before generating.`
        : describeTranscriptProblem(trimmed, inputMode);
    if (problem) {
      setStatus("error");
      setErrorMessage(problem);
      if (inputMode === "paste") {
        document.getElementById("paste-input")?.focus();
      } else {
        window.scrollTo({ top: 0, behavior: "smooth" });
      }
      return;
    }
    const label =
      inputMode === "upload"
        ? fileName ?? "File Upload"
        : `Pasted Text (${trimmed.split(/\s+/).length} words)`;
    void runWithText(trimmed, label, clipMinSec, clipMaxSec);
  }, [
    clipMaxSec,
    clipMinSec,
    currentText,
    fileName,
    inputMode,
    runWithText,
    status,
  ]);

  const streaming = status === "loading";
  const showBento = output.trim().length > 0 || streaming;

  return (
    <main className="flex min-h-full flex-col bg-zinc-950 text-zinc-100 font-sans selection:bg-[#0B6ED0]/30 selection:text-white">
      {/* Background Glow */}
      <div className="fixed inset-0 overflow-hidden pointer-events-none" aria-hidden="true">
        <div className="absolute -top-[15%] -left-[10%] w-[50%] h-[50%] bg-[#0B6ED0]/10 rounded-full blur-[120px]" />
        <div className="absolute top-[20%] -right-[10%] w-[40%] h-[40%] bg-indigo-600/5 rounded-full blur-[100px]" />
      </div>

      <div className="relative mx-auto flex w-full max-w-6xl flex-1 flex-col px-6 pb-16 pt-12 sm:pt-16 lg:px-8">
        <SermonHeader
          isDemo={isDemo}
          busy={streaming}
          onToggleDemo={isDemo ? analyzeAnotherSermon : viewDemo}
          onShowHistory={() => setShowHistory(true)}
        />

        <section className="flex flex-col gap-8">
          {limitNotice && (
            <div
              className="rounded-2xl border border-amber-500/20 bg-amber-500/5 px-6 py-4 text-center backdrop-blur-md animate-in slide-in-from-top-2"
              role="status"
            >
              <p className="text-sm font-semibold text-amber-200/90 flex items-center justify-center gap-2">
                <Clock className="size-4 shrink-0" aria-hidden />
                {limitNotice}
              </p>
            </div>
          )}

          {status !== "loading" && (
            <TranscriptForm
              inputRef={inputRef}
              inputMode={inputMode}
              onInputMode={setInputMode}
              dragActive={dragActive}
              onDragActive={setDragActive}
              fileName={fileName}
              onFiles={handleFiles}
              currentText={currentText}
              pastedText={pastedText}
              onPaste={setPastedText}
              clipMinSec={clipMinSec}
              clipMaxSec={clipMaxSec}
              onMinChange={applyClipMin}
              onMaxChange={applyClipMax}
              errorMessage={status === "error" ? errorMessage : null}
              onGenerate={handleGenerate}
            />
          )}

          {status === "loading" && (
            <div
              className="flex flex-col items-center justify-center gap-6 rounded-3xl border border-white/10 bg-white/5 py-24 px-6 text-center backdrop-blur-3xl animate-in zoom-in-95 duration-500"
              aria-live="polite"
              aria-busy="true"
            >
              <div className="relative">
                <div className="absolute inset-0 size-16 bg-[#0B6ED0] blur-2xl opacity-20 animate-pulse" />
                <Loader2 className="size-16 animate-spin text-[#0B6ED0]" strokeWidth={1.5} />
              </div>
              <div className="space-y-2">
                <p className="text-xl font-bold text-white tracking-tight">
                  Processing: <span className="text-[#7EB8F0]">{processingLabel}</span>
                </p>
                <p className="text-sm text-zinc-400 font-medium">
                  Designing your digital strategy. This takes a few moments.
                </p>
              </div>
            </div>
          )}

          {showBento && (
            <SermonResults
              resultRef={strategyOutputRef}
              output={output}
              streaming={streaming}
              processingLabel={processingLabel}
              isDemo={isDemo}
              copied={copied}
              outputIssues={outputIssues}
              historySaveFailed={historySaveFailed}
              onCopy={copyOutput}
              onReset={streaming ? cancelGeneration : analyzeAnotherSermon}
            />
          )}
        </section>
      </div>

      {showHistory && (
        <HistoryModal
          items={history}
          onSelect={loadFromHistory}
          onDelete={deleteHistoryItem}
          onClear={clearHistory}
          onClose={() => setShowHistory(false)}
          busy={status === "loading"}
        />
      )}

      {showDisclaimer && <PrivacyDialog onClose={() => setShowDisclaimer(false)} />}

      <Faq />
      <SiteFooter onShowPrivacy={() => setShowDisclaimer(true)} />
    </main>
  );
}
