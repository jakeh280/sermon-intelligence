import assert from "node:assert/strict";
import test from "node:test";
import { isAiLimitError, streamChatResponse } from "../lib/chatStream.ts";
import { STALL_TIMEOUT_MS, StalledResponseError } from "../lib/requestErrors.ts";

test("chat posts the transcript and returns complete UTF-8 across chunk boundaries", async (t) => {
  const controller = new AbortController();
  const bytes = new TextEncoder().encode("café");
  t.mock.method(globalThis, "fetch", (url: string, init: RequestInit) => {
    assert.equal(url, "/api/chat");
    assert.equal(init.method, "POST");
    assert.equal(new Headers(init.headers).get("content-type"), "application/json");
    assert.equal(init.signal, controller.signal);
    assert.deepEqual(JSON.parse(String(init.body)), { text: "Sermon", clipMinSec: 15, clipMaxSec: 120 });
    return new Response(new ReadableStream({
      start(stream) {
        stream.enqueue(bytes.subarray(0, 4));
        stream.enqueue(bytes.subarray(4));
        stream.close();
      },
    }));
  });
  assert.equal(await streamChatResponse("Sermon", 15, 120, controller), "café");
});

test("chat uses rate-limit details and keeps gateway timeouts distinct", async (t) => {
  for (const [response, limited, message] of [
    [Response.json({ error: "Try again in 2 minutes." }, { status: 429 }), true, "Try again in 2 minutes."],
    [new Response("unavailable", { status: 429 }), true, "We have hit our free limit for the hour. Please try again in a few minutes."],
    [new Response("unavailable", { status: 504 }), false, "The server took too long to respond. Please try again."],
  ] as const) {
    const fetchMock = t.mock.method(globalThis, "fetch", () => response);
    await assert.rejects(streamChatResponse("Sermon", 15, 120, new AbortController()), (error) => {
      assert.ok(error instanceof Error);
      assert.equal(isAiLimitError(error), limited);
      assert.equal(error.message, message);
      return true;
    });
    fetchMock.mock.restore();
  }
});

test("chat resets the stall timer when a chunk arrives and aborts on silence", async (t) => {
  t.mock.timers.enable({ apis: ["setTimeout"] });
  const { readable, writable } = new TransformStream<Uint8Array, Uint8Array>();
  const writer = writable.getWriter();
  const controller = new AbortController();
  controller.signal.addEventListener("abort", () => { void writer.abort(controller.signal.reason); });
  t.mock.method(globalThis, "fetch", () => new Response(readable));

  const pending = streamChatResponse("Sermon", 15, 120, controller);
  const rejection = assert.rejects(pending, StalledResponseError);
  t.mock.timers.tick(STALL_TIMEOUT_MS - 1);
  await writer.write(new Uint8Array([65]));
  t.mock.timers.tick(STALL_TIMEOUT_MS - 1);
  assert.equal(controller.signal.aborted, false);
  t.mock.timers.tick(1);
  await rejection;
  assert.equal(controller.signal.aborted, true);
});
