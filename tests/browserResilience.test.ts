import assert from "node:assert/strict";
import test from "node:test";

import type { HistoryItem } from "../lib/history.ts";
import {
  clearStoredHistory,
  createHistoryId,
  HISTORY_KEY,
  historyStorage,
  readHistory,
  updateHistory,
  writeHistory,
  type HistoryStorage,
} from "../lib/historyStorage.ts";
import {
  describeRequestFailure,
  GENERIC_MESSAGE,
  OFFLINE_MESSAGE,
  STALL_MESSAGE,
  StalledResponseError,
} from "../lib/requestErrors.ts";
import {
  decodeTranscriptBytes,
  describeFileProblem,
  describeTranscriptProblem,
  MAX_TRANSCRIPT_BYTES,
  MAX_TRANSCRIPT_CHARACTERS,
  TOO_LONG_MESSAGE,
} from "../lib/transcriptInput.ts";
import { normalizeTranscript } from "../lib/transcript.ts";

function item(id: string, output = "Synthetic output"): HistoryItem {
  return {
    id,
    timestamp: 1,
    label: "Synthetic label",
    output,
    clipMinSec: 15,
    clipMaxSec: 120,
  };
}

function fakeStorage(options: { maxLength?: number } = {}): HistoryStorage & {
  value: string | null;
} {
  const max = options.maxLength ?? Infinity;
  return {
    value: null,
    getItem() {
      return this.value;
    },
    setItem(_key: string, value: string) {
      if (value.length > max) throw new Error("QuotaExceededError");
      this.value = value;
    },
    removeItem() {
      this.value = null;
    },
  };
}

test("history survives storage being unavailable entirely", () => {
  assert.deepEqual(readHistory(null), []);
  assert.deepEqual(writeHistory(null, [item("a")]), [item("a")]);
  assert.doesNotThrow(() => clearStoredHistory(null));
});

test("history handles a browser that throws when localStorage is accessed", (t) => {
  const original = Object.getOwnPropertyDescriptor(globalThis, "window");
  const getStorage = t.mock.fn(() => { throw new DOMException("Blocked", "SecurityError"); });
  Object.defineProperty(globalThis, "window", {
    configurable: true,
    value: { get localStorage() { return getStorage(); } },
  });
  t.after(() => {
    if (original) Object.defineProperty(globalThis, "window", original);
    else Reflect.deleteProperty(globalThis, "window");
  });

  assert.equal(historyStorage(), null);
  assert.equal(getStorage.mock.callCount(), 1);
});

test("history survives a storage that throws on read", () => {
  const hostile: HistoryStorage = {
    getItem() {
      throw new Error("SecurityError");
    },
    setItem() {},
    removeItem() {},
  };
  assert.deepEqual(readHistory(hostile), []);
});

test("a write that fits is persisted and read back", () => {
  const storage = fakeStorage();
  const saved = writeHistory(storage, [item("a"), item("b")]);
  assert.equal(saved.length, 2);
  assert.deepEqual(readHistory(storage), saved);
  assert.equal(storage.value !== null, true);
});

test("writes are capped at ten entries", () => {
  const storage = fakeStorage();
  const many = Array.from({ length: 14 }, (_, i) => item(`id-${i}`));
  const saved = writeHistory(storage, many);
  assert.equal(saved.length, 10);
  assert.equal(saved[0]?.id, "id-0");
});

test("a quota failure drops the oldest entries instead of throwing", () => {
  const three = [item("newest"), item("middle"), item("oldest")];
  const expected = three.slice(0, 2);
  const roomForTwo = JSON.stringify(expected).length;

  const capped = fakeStorage({ maxLength: roomForTwo });
  const saved = writeHistory(capped, three);

  assert.deepEqual(saved, expected);
  assert.deepEqual(readHistory(capped), expected);
});

test("a storage that refuses every write reports an empty history", () => {
  const refusing = fakeStorage({ maxLength: 0 });
  assert.deepEqual(writeHistory(refusing, [item("a")]), []);
  assert.equal(refusing.value, null);
});

// A write that doesn't fit anywhere, even at a single item, isn't evidence
// the list already on disk is bad - it's evidence this particular write is
// too big. The old fallback called clearStoredHistory() here, which
// destroyed a previously persisted history over an unrelated write failure.
// Reads and removal still working (as this fakeStorage's do) is exactly the
// case where that used to happen silently.
test("a write that cannot fit at all leaves the existing history untouched", () => {
  const existing = [item("kept")];
  const roomForExisting = JSON.stringify(existing).length;
  const storage = fakeStorage({ maxLength: roomForExisting });

  assert.deepEqual(writeHistory(storage, existing), existing);

  const tooBig = [item("new", "x".repeat(roomForExisting))];
  const result = writeHistory(storage, tooBig);

  assert.deepEqual(result, existing);
  assert.deepEqual(readHistory(storage), existing);
});

test("deleting down to zero items actually clears storage instead of restoring what was deleted", () => {
  // Reproduces a real bug: writeHistory([]) has nothing to attempt (the
  // shrink loop never runs for a zero-length list), so it used to fall into
  // the "every attempt failed, leave storage alone" fallback and read back
  // the item this call was asked to delete - undoing the deletion.
  const storage = fakeStorage();
  writeHistory(storage, [item("only")]);

  const result = writeHistory(storage, []);

  assert.deepEqual(result, []);
  assert.deepEqual(readHistory(storage), []);
  assert.equal(storage.value, null);
});

test("history ids are unique and survive crypto.randomUUID being unavailable", () => {
  const ids = new Set(Array.from({ length: 50 }, () => createHistoryId()));
  assert.equal(ids.size, 50);

  const original = globalThis.crypto.randomUUID;
  Object.defineProperty(globalThis.crypto, "randomUUID", {
    configurable: true,
    value: () => {
      throw new Error("SecurityError");
    },
  });
  try {
    const fallback = createHistoryId();
    assert.equal(typeof fallback, "string");
    assert.equal(fallback.length > 0, true);
    assert.notEqual(fallback, createHistoryId());
  } finally {
    Object.defineProperty(globalThis.crypto, "randomUUID", {
      configurable: true,
      value: original,
    });
  }
});

test("clearing removes the stored entry", () => {
  const storage = fakeStorage();
  writeHistory(storage, [item("a")]);
  clearStoredHistory(storage);
  assert.equal(storage.getItem(HISTORY_KEY), null);
});

test("clearing history survives storage denying removal", (t) => {
  const storage = fakeStorage();
  const remove = t.mock.method(storage, "removeItem", () => {
    throw new DOMException("Blocked", "SecurityError");
  });

  assert.doesNotThrow(() => clearStoredHistory(storage));
  assert.deepEqual(remove.mock.calls.map(({ arguments: args }) => args), [[HISTORY_KEY]]);
});

test("request failures are described in words a user can act on", () => {
  assert.equal(describeRequestFailure(new StalledResponseError()), STALL_MESSAGE);

  const aborted = new Error("The user aborted a request.");
  aborted.name = "AbortError";
  assert.equal(describeRequestFailure(aborted), STALL_MESSAGE);

  assert.equal(
    describeRequestFailure(new TypeError("Failed to fetch")),
    OFFLINE_MESSAGE,
  );
  assert.equal(
    describeRequestFailure(new Error("Transcript is too long.")),
    "Transcript is too long.",
  );
  assert.equal(describeRequestFailure(new Error("   ")), GENERIC_MESSAGE);
  assert.equal(describeRequestFailure("a bare string"), GENERIC_MESSAGE);
  assert.equal(describeRequestFailure(undefined), GENERIC_MESSAGE);
});

test("accepted uploads are limited by extension and size", () => {
  assert.equal(describeFileProblem({ name: "sermon.txt", size: 1000 }), null);
  assert.equal(describeFileProblem({ name: "sermon.srt", size: 1000 }), null);
  assert.equal(describeFileProblem({ name: "sermon.vtt", size: 1000 }), null);
  assert.equal(describeFileProblem({ name: "SERMON.TXT", size: 1000 }), null);
  assert.equal(describeFileProblem({ name: "sermon.vtt", size: MAX_TRANSCRIPT_BYTES }), null);

  assert.match(
    describeFileProblem({ name: "sermon.docx", size: 1000 }) ?? "",
    /\.txt, \.srt, or \.vtt/,
  );
  assert.match(
    describeFileProblem({ name: "noextension", size: 1000 }) ?? "",
    /\.txt, \.srt, or \.vtt/,
  );
  assert.match(
    describeFileProblem({ name: "sermon.txt", size: MAX_TRANSCRIPT_BYTES + 1 }) ?? "",
    /larger than this tool can read/,
  );
});

test("blank and oversized transcripts are refused before the request", () => {
  assert.match(describeTranscriptProblem("   \n ", "paste") ?? "", /Please paste/);
  assert.match(
    describeTranscriptProblem("", "upload") ?? "",
    /no readable text/,
  );
  assert.equal(
    describeTranscriptProblem("a".repeat(MAX_TRANSCRIPT_CHARACTERS + 1), "paste"),
    TOO_LONG_MESSAGE,
  );
  assert.equal(
    describeTranscriptProblem("a".repeat(MAX_TRANSCRIPT_CHARACTERS), "paste"),
    null,
  );
  assert.equal(describeTranscriptProblem("Synthetic transcript.", "upload"), null);
});

test("upload validation uses the last extension even when an earlier one looks valid", () => {
  assert.equal(describeFileProblem({ name: "sunday.final.VtT", size: 100 }), null);
  assert.match(describeFileProblem({ name: "sunday.txt.zip", size: 100 }) ?? "", /\.txt, \.srt, or \.vtt/);
});

test("malformed captions must fit the character limit without a partial conversion", () => {
  const firstCue = "1\n00:00:01,000 --> 00:00:03,000\n";
  const text = "a".repeat(MAX_TRANSCRIPT_CHARACTERS - firstCue.length - 1);
  assert.equal(describeTranscriptProblem(`${firstCue}${text}`, "upload"), null);
  assert.equal(describeTranscriptProblem(`${firstCue}${text}\n\n2`, "upload"), TOO_LONG_MESSAGE);
});

test("caption files are measured after normalization, as the route measures them", () => {
  const cues: string[] = [];
  for (let i = 0; cues.join("\n").length <= MAX_TRANSCRIPT_CHARACTERS; i += 1) {
    const seconds = String(i % 60).padStart(2, "0");
    const minutes = String(Math.floor(i / 60) % 60).padStart(2, "0");
    cues.push(
      `${i + 1}\n00:${minutes}:${seconds},000 --> 00:${minutes}:${seconds},900\nAnd grace.\n`,
    );
  }
  const srt = cues.join("\n");
  assert.ok(srt.length > MAX_TRANSCRIPT_CHARACTERS);
  assert.ok(normalizeTranscript(srt).length <= MAX_TRANSCRIPT_CHARACTERS);
  assert.equal(describeTranscriptProblem(srt, "upload"), null);
});

test("uploads are decoded according to their byte order mark", () => {
  const text = "Synthetic transcript. Café, שלום, 🎵";

  const utf8 = new TextEncoder().encode(text);
  assert.equal(decodeTranscriptBytes(utf8), text);

  const utf8Bom = new Uint8Array([0xef, 0xbb, 0xbf, ...utf8]);
  assert.equal(decodeTranscriptBytes(utf8Bom), text);

  const utf16le = new Uint8Array(2 + text.length * 2);
  utf16le[0] = 0xff;
  utf16le[1] = 0xfe;
  const leView = new DataView(utf16le.buffer);
  for (let i = 0; i < text.length; i += 1) {
    leView.setUint16(2 + i * 2, text.charCodeAt(i), true);
  }
  assert.equal(decodeTranscriptBytes(utf16le), text);

  const utf16be = new Uint8Array(2 + text.length * 2);
  utf16be[0] = 0xfe;
  utf16be[1] = 0xff;
  const beView = new DataView(utf16be.buffer);
  for (let i = 0; i < text.length; i += 1) {
    beView.setUint16(2 + i * 2, text.charCodeAt(i), false);
  }
  assert.equal(decodeTranscriptBytes(utf16be), text);

  assert.equal(decodeTranscriptBytes(new Uint8Array(0)), "");
});

test("decoding preserves readable text around incomplete Unicode sequences", () => {
  const invalidUtf8 = Uint8Array.of(0xef, 0xbb, 0xbf, 0x41, 0xe2, 0x82, 0x42);
  const oddUtf16 = Uint8Array.of(0xfe, 0xff, 0x00, 0x41, 0x42);

  assert.equal(decodeTranscriptBytes(invalidUtf8), "A\uFFFDB");
  assert.equal(decodeTranscriptBytes(oddUtf16), "A\uFFFD");
});

test("a second tab's saved result survives a save or delete made here", () => {
  const storage = fakeStorage();
  // This tab loaded an empty list, then another tab saved "other".
  const loadedHere = readHistory(storage);
  writeHistory(storage, [item("other")]);

  const saved = updateHistory(storage, loadedHere, (items) => [item("mine"), ...items]);
  assert.deepEqual(saved.map((entry) => entry.id), ["mine", "other"]);

  const afterDelete = updateHistory(storage, loadedHere, (items) =>
    items.filter((entry) => entry.id !== "mine"),
  );
  assert.deepEqual(afterDelete.map((entry) => entry.id), ["other"]);
});

test("without storage the list in memory is what changes", () => {
  const list = updateHistory(null, [item("a")], (items) => [item("b"), ...items]);
  assert.deepEqual(list.map((entry) => entry.id), ["b", "a"]);
});
