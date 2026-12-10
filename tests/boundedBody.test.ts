import assert from "node:assert/strict";
import test from "node:test";

import { readBoundedBody } from "../lib/boundedBody.ts";

function streamFrom(chunks: (string | Uint8Array)[]): ReadableStream<Uint8Array> {
  const encoder = new TextEncoder();
  let index = 0;
  return new ReadableStream({
    pull(controller) {
      if (index >= chunks.length) {
        controller.close();
        return;
      }
      const chunk = chunks[index];
      controller.enqueue(typeof chunk === "string" ? encoder.encode(chunk) : chunk);
      index += 1;
    },
  });
}

test("a body under the cap is read back whole", async () => {
  const result = await readBoundedBody(
    streamFrom(['{"text":"hello"}']),
    null,
    1000,
  );
  assert.deepEqual(result, { ok: true, text: '{"text":"hello"}' });
});

test("a body split across multiple chunks is reassembled in order", async () => {
  const result = await readBoundedBody(
    streamFrom(["{\"text\":\"", "hello ", "world\"}"]),
    null,
    1000,
  );
  assert.deepEqual(result, { ok: true, text: '{"text":"hello world"}' });
});

test("a declared Content-Length over the cap is refused without reading the stream", async () => {
  // A bare `new ReadableStream()` can have its underlying source's `pull`
  // called eagerly by the engine to prime the internal queue, independent of
  // whether anything ever attaches a reader - so `getReader` itself (what
  // readBoundedBody would have to call to actually consume the stream) is
  // the precise thing to spy on here, not `pull`.
  const stream = streamFrom(["a".repeat(2000)]);
  let readerRequested = false;
  const realGetReader = stream.getReader.bind(stream);
  // readBoundedBody only ever calls the no-argument, default-reader overload,
  // so the spy doesn't need to reproduce ReadableStream.getReader's full
  // overload set - it only needs to intercept that one call shape.
  (stream as { getReader: () => ReadableStreamDefaultReader<Uint8Array> }).getReader =
    () => {
      readerRequested = true;
      return realGetReader();
    };

  const result = await readBoundedBody(stream, "2000", 1000);
  assert.deepEqual(result, { ok: false });
  assert.equal(readerRequested, false);
});

test("actual bytes crossing the cap are refused even with no Content-Length header", async () => {
  const result = await readBoundedBody(
    streamFrom(["a".repeat(600), "a".repeat(600)]),
    null,
    1000,
  );
  assert.deepEqual(result, { ok: false });
});

test("a lying Content-Length under the cap does not exempt the actual bytes from the check", async () => {
  const result = await readBoundedBody(
    streamFrom(["a".repeat(2000)]),
    "10",
    1000,
  );
  assert.deepEqual(result, { ok: false });
});

test("exactly at the cap is accepted, one byte over is refused", async () => {
  const atCap = await readBoundedBody(streamFrom(["a".repeat(1000)]), null, 1000);
  assert.equal(atCap.ok, true);

  const overCap = await readBoundedBody(streamFrom(["a".repeat(1001)]), null, 1000);
  assert.deepEqual(overCap, { ok: false });
});

test("a null body reads as empty text", async () => {
  const result = await readBoundedBody(null, null, 1000);
  assert.deepEqual(result, { ok: true, text: "" });
});

test("multi-byte UTF-8 text decodes correctly within the cap", async () => {
  const text = '{"text":"Grace and peace to you 🙏"}';
  const result = await readBoundedBody(streamFrom([text]), null, 1000);
  assert.deepEqual(result, { ok: true, text });
});

test("a UTF-8 BOM and a multibyte character can span chunks", async () => {
  const text = '{"text":"Peace 🙏"}';
  const bytes = new TextEncoder().encode("\uFEFF" + text);
  const chunks = Array.from(bytes, (byte) => Uint8Array.of(byte));

  const result = await readBoundedBody(streamFrom(chunks), null, bytes.length);
  assert.deepEqual(result, { ok: true, text });
});

test("only the first leading UTF-8 BOM is stripped", async () => {
  const result = await readBoundedBody(streamFrom(["\uFEFF", "\uFEFFtext"]), null, 1000);
  assert.deepEqual(result, { ok: true, text: "\uFEFFtext" });
});

test("an incomplete UTF-8 character at end of stream is replaced", async () => {
  const incomplete = new TextEncoder().encode("🙏").subarray(0, 3);
  const result = await readBoundedBody(streamFrom(["Peace ", incomplete]), null, 1000);
  assert.deepEqual(result, { ok: true, text: "Peace \uFFFD" });
});

test("the body reader releases its lock after success or a read error", async () => {
  const complete = streamFrom(["text"]);
  assert.deepEqual(await readBoundedBody(complete, null, 4), { ok: true, text: "text" });
  assert.equal(complete.locked, false);

  const interruption = new Error("read interrupted");
  const broken = new ReadableStream<Uint8Array>({
    pull(controller) { controller.error(interruption); },
  });
  await assert.rejects(readBoundedBody(broken, null, 4), interruption);
  assert.equal(broken.locked, false);
});

test("overflow still refuses the body and releases the reader when cancellation fails", async () => {
  let cancelled = false;
  const body = new ReadableStream<Uint8Array>({
    start(controller) { controller.enqueue(new Uint8Array(5)); },
    cancel() {
      cancelled = true;
      throw new Error("cancel failed");
    },
  });

  assert.deepEqual(await readBoundedBody(body, null, 4), { ok: false });
  assert.equal(cancelled, true);
  assert.equal(body.locked, false);
});
