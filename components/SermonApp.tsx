"use client";

import { Clock, Loader2 } from "./icons";
import dynamic from "next/dynamic";
import { useEffect, useRef, useState } from "react";
import {
  loadClipVerification,
  loadDemoContent,
  loadHistoryModal,
  loadResults,
  prefetchLazyParts,
  prefetchMarkdown,
} from "@/components/lazyParts";
import { SermonHeader } from "@/components/SermonHeader";
import type { DemoAttribution } from "@/components/SermonResults";
import { TranscriptForm } from "@/components/TranscriptForm";
import { isAiLimitError, streamChatResponse } from "@/lib/chatStream";
import { CLIP_FLOOR_SEC, updateClipRange, type ClipRange } from "@/lib/clipRange";
import type { HistoryItem } from "@/lib/history";
import {
  clearStoredHistory,
  createHistoryId,
  historyStorage,
  readHistory,
  updateHistory,
} from "@/lib/historyStorage";
import { describeOutputIssues, type OutputIssue } from "@/lib/outputHealth";
import { describeRequestFailure } from "@/lib/requestErrors";
import {
  ACCEPTED_EXTENSIONS_LABEL,
  decodeTranscriptBytes,
  describeFileProblem,
  describeTranscriptProblem,
} from "@/lib/transcriptInput";

const SermonResults = dynamic(() => loadResults().then((m) => m.SermonResults));
const HistoryModal = dynamic(() => loadHistoryModal().then((m) => m.HistoryModal));

const FULL_COPY_ATTRIBUTION =
  "Generated with [sermonintelligence.com](https://sermonintelligence.com/)";

// The interactive tool. app/page.tsx renders the static shell, FAQ and footer
// on the server around it.
export function SermonApp() {
  const strategyOutputRef = useRef<HTMLDivElement>(null);
  const [inputMode, setInputMode] = useState<"upload" | "paste">("upload");
  const [dragActive, setDragActive] = useState(false);
  const [fileName, setFileName] = useState<string | null>(null);
  const [uploadedText, setUploadedText] = useState("");
  const [pastedText, setPastedText] = useState("");
  const [clipRange, setClipRange] = useState<ClipRange>({ min: CLIP_FLOOR_SEC, max: 120 });
  const [processingLabel, setProcessingLabel] = useState("");
  const [output, setOutput] = useState("");
  const [status, setStatus] = useState<"idle" | "loading" | "error">("idle");
  const streaming = status === "loading";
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
  // The same list for callbacks that finish after a later render.
  const historyRef = useRef(history);
  const [showHistory, setShowHistory] = useState(false);
  const [demoAttribution, setDemoAttribution] = useState<DemoAttribution | null>(null);
  const isDemo = demoAttribution !== null;

  // Keep the history dialog in sync with what storage could save.
  function showHistoryItems(items: HistoryItem[]) {
    historyRef.current = items;
    setHistory(items);
  }

  function saveToHistory(label: string, text: string, min: number, max: number) {
    const newItem: HistoryItem = {
      id: createHistoryId(),
      timestamp: Date.now(),
      label,
      output: text,
      clipMinSec: min,
      clipMaxSec: max,
    };
    const storage = historyStorage();
    const result = updateHistory(storage, historyRef.current, (items) => [newItem, ...items]);
    showHistoryItems(result);
    // Without storage the result is kept only until a reload, so say so.
    setHistorySaveFailed(!storage || result[0]?.id !== newItem.id);
  }

  const deleteHistoryItem = (id: string) => {
    showHistoryItems(
      updateHistory(historyStorage(), historyRef.current, (items) =>
        items.filter((i) => i.id !== id),
      ),
    );
  };

  const clearHistory = () => {
    showHistoryItems([]);
    clearStoredHistory(historyStorage());
  };

  const openHistory = () => {
    // Another tab may have added or deleted results since this one loaded.
    const storage = historyStorage();
    if (storage) showHistoryItems(readHistory(storage));
    setShowHistory(true);
  };

  const loadFromHistory = (item: HistoryItem) => {
    if (streaming) return;
    setOutput(item.output);
    setClipRange({ min: item.clipMinSec, max: item.clipMaxSec });
    setProcessingLabel(item.label);
    setShowHistory(false);
    resetResultState();

    // History can contain empty entries saved by older versions.
    const issues = describeOutputIssues(item.output);
    const empty = issues.find((issue) => issue.code === "empty");
    if (!empty) prefetchMarkdown();
    setStatus(empty ? "error" : "idle");
    setErrorMessage(empty ? empty.message : null);
    setOutputIssues(empty ? [] : issues);
  };

  const applyClipRange = (bound: keyof ClipRange, seconds: number) => {
    setClipRange((range) => updateClipRange(range, bound, seconds));
  };

  // Abort superseded requests and ignore their pending state updates.
  const generationIdRef = useRef(0);
  const activeControllerRef = useRef<AbortController | null>(null);

  function resetResultState(attribution: DemoAttribution | null = null) {
    setErrorMessage(null);
    setLimitNotice(null);
    setOutputIssues([]);
    setHistorySaveFailed(false);
    setDemoAttribution(attribution);
  }

  async function runWithText(text: string, label: string, minSec: number, maxSec: number) {
    activeControllerRef.current?.abort();
    const controller = new AbortController();
    activeControllerRef.current = controller;

    const generationId = (generationIdRef.current += 1);
    const isCurrent = () => generationIdRef.current === generationId;

    setProcessingLabel(label);
    setOutput("");
    resetResultState();
    setStatus("loading");

    try {
      const response = streamChatResponse(text, minSec, maxSec, controller);
      // Fetch result code while the request is in flight. Await verification
      // only after receiving output that can use it.
      void loadClipVerification().catch(() => {});
      prefetchMarkdown();
      const result = await response;

      if (!isCurrent()) return;

      const issues = describeOutputIssues(result, text);
      const empty = issues.find((issue) => issue.code === "empty");
      if (empty) {
        setOutput("");
        setStatus("error");
        setErrorMessage(empty.message);
        return;
      }

      const { verifyClipTiming } = await loadClipVerification();
      if (!isCurrent()) return;
      const verified = verifyClipTiming(result, text);
      setOutput(verified);
      saveToHistory(label, verified, minSec, maxSec);
      setOutputIssues(issues);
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
  }

  // Ignore any file read superseded by a newer selection.
  const fileReadIdRef = useRef(0);

  function handleFiles(files: FileList) {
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
  }

  const copyOutput = async () => {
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
  };

  // Stops a generation in progress but keeps the transcript, so the user can
  // change the clip range and generate again without re-uploading.
  const cancelGeneration = () => {
    generationIdRef.current += 1;
    activeControllerRef.current?.abort();
    activeControllerRef.current = null;
    setOutput("");
    setProcessingLabel("");
    resetResultState();
    setStatus("idle");
  };

  const analyzeAnotherSermon = () => {
    cancelGeneration();
    // Drop any file still being read, so it can't refill the upload we clear.
    fileReadIdRef.current += 1;
    setFileName(null);
    setUploadedText("");
    setPastedText("");
    setCopied(false);
    window.scrollTo({ top: 0, behavior: "smooth" });
  };

  const viewDemo = async () => {
    const busy = () => statusRef.current === "loading";
    if (busy()) return;
    const demo = loadDemoContent();
    prefetchMarkdown();
    const { DEMO_ATTRIBUTION, DEMO_LABEL, DEMO_OUTPUT } = await demo;
    // A generation may have started while the demo text was loading.
    if (busy()) return;
    // Drop any file still being read, so it can't refill the upload the demo clears.
    fileReadIdRef.current += 1;
    setOutput(DEMO_OUTPUT);
    setProcessingLabel(DEMO_LABEL);
    setFileName(null);
    setUploadedText("");
    setPastedText("");
    resetResultState(DEMO_ATTRIBUTION);
    setStatus("idle");
    setCopied(false);
  };

  // Warm the results shell and dialogs off the critical path.
  useEffect(() => {
    if (typeof requestIdleCallback === "function") {
      const id = requestIdleCallback(prefetchLazyParts);
      return () => cancelIdleCallback(id);
    }
    const timer = setTimeout(prefetchLazyParts, 1500);
    return () => clearTimeout(timer);
  }, []);

  // Scroll once the demo results have mounted.
  useEffect(() => {
    if (isDemo) {
      strategyOutputRef.current?.scrollIntoView({ block: "start" });
    }
  }, [isDemo]);

  const currentText = inputMode === "paste" ? pastedText : uploadedText;

  const handleGenerate = () => {
    if (streaming) return;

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
    void runWithText(trimmed, label, clipRange.min, clipRange.max);
  };

  const showBento = output.trim().length > 0 || streaming;

  return (
    <>
      <div className="relative mx-auto flex w-full max-w-6xl flex-1 flex-col px-6 pb-16 pt-12 sm:pt-16 lg:px-8">
        <SermonHeader
          isDemo={isDemo}
          busy={streaming}
          onToggleDemo={isDemo ? analyzeAnotherSermon : viewDemo}
          onShowHistory={openHistory}
        />

        <section className="flex flex-col gap-8">
          {limitNotice && (
            <div
              className="rounded-2xl border border-amber-500/20 bg-amber-500/5 px-6 py-4 text-center backdrop-blur-md"
              role="status"
            >
              <p className="text-sm font-semibold text-amber-200/90 flex items-center justify-center gap-2">
                <Clock className="size-4 shrink-0" />
                {limitNotice}
              </p>
            </div>
          )}

          {!streaming && (
            <TranscriptForm
              inputMode={inputMode}
              onInputMode={setInputMode}
              dragActive={dragActive}
              onDragActive={setDragActive}
              fileName={fileName}
              onFiles={handleFiles}
              currentText={currentText}
              pastedText={pastedText}
              onPaste={setPastedText}
              clipRange={clipRange}
              onClipRangeChange={applyClipRange}
              errorMessage={status === "error" ? errorMessage : null}
              onGenerate={handleGenerate}
            />
          )}

          {streaming && (
            <div
              className="flex flex-col items-center justify-center gap-6 rounded-3xl border border-white/10 bg-white/5 py-24 px-6 text-center backdrop-blur-3xl duration-500"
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
              demoAttribution={demoAttribution}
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
          busy={streaming}
        />
      )}
    </>
  );
}
