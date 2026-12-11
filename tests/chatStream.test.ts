import assert from "node:assert/strict";
import test from "node:test";
import { isAiLimitError, streamChatResponse } from "../lib/chatStream.ts";
import { STALL_TIMEOUT_MS, StalledResponseError } from "../lib/requestErrors.ts";

test("chat posts the transcript and returns complete UTF-8 across chunk boundaries", async (t) => {
  const controller = new AbortController();
  const text = "café 放下";
  const bytes = new TextEncoder().encode(text);
  t.mock.method(globalThis, "fetch", (url: string, init: RequestInit) => {
    assert.equal(url, "/api/chat");
    assert.equal(init.method, "POST");
    assert.equal(new Headers(init.headers).get("content-type"), "application/json");
    assert.equal(init.signal, controller.signal);
    assert.deepEqual(JSON.parse(String(init.body)), { text: "Sermon", clipMinSec: 15, clipMaxSec: 120 });
    return new Response(new ReadableStream({
      start(stream) {
        for (const byte of bytes) stream.enqueue(Uint8Array.of(byte));
        stream.close();
      },
    }));
  });
  assert.equal(await streamChatResponse("Sermon", 15, 120, controller), text);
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

test("ordinary HTTP errors prefer the JSON message and fall back when it is absent", async (t) => {
  const cases = [
    [Response.json({ error: "Request detail" }, { status: 400, statusText: "Bad Request" }), "Request detail"],
    [new Response("not JSON", { status: 503, statusText: "Service Unavailable" }), "Service Unavailable"],
    [Response.json({}, { status: 400 }), "Request failed"],
  ] as const;

  for (const [response, message] of cases) {
    const fetchMock = t.mock.method(globalThis, "fetch", () => response);
    await assert.rejects(streamChatResponse("Sermon", 15, 120, new AbortController()), { message });
    fetchMock.mock.restore();
  }
});

test("a response with no body fails and clears the stall timer", async (t) => {
  t.mock.timers.enable({ apis: ["setTimeout"] });
  const controller = new AbortController();
  t.mock.method(globalThis, "fetch", () => new Response(null, { status: 204 }));

  await assert.rejects(streamChatResponse("Sermon", 15, 120, controller), { message: "No response body" });
  t.mock.timers.tick(STALL_TIMEOUT_MS);
  assert.equal(controller.signal.aborted, false);
});

test("a caller cancellation is returned as the original abort error", async (t) => {
  t.mock.timers.enable({ apis: ["setTimeout"] });
  const controller = new AbortController();
  t.mock.method(globalThis, "fetch", (_url: string, { signal }: RequestInit) =>
    new Promise<Response>((_resolve, reject) => {
      signal?.addEventListener("abort", () => reject(signal.reason), { once: true });
    }),
  );

  const pending = streamChatResponse("Sermon", 15, 120, controller);
  controller.abort();
  await assert.rejects(pending, (error) => error === controller.signal.reason);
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
