import assert from "node:assert/strict";
import test, { type TestContext } from "node:test";
import { buildSystemPrompt } from "../lib/systemPrompt.ts";
import { MAX_REQUEST_BODY_BYTES, MAX_TRANSCRIPT_CHARACTERS, TOO_LONG_MESSAGE } from "../lib/transcriptInput.ts";
import { importNextModule } from "./importNextModule.ts";

const fixtureApiKey = "local-chat-test";
process.env.GOOGLE_GENERATIVE_AI_API_KEY = fixtureApiKey;
delete process.env.ABUSE_LIMITER_URL;
delete process.env.ABUSE_LIMITER_SECRET;
delete process.env.VERCEL_ENV;

const { POST } = await importNextModule(() => import("../app/api/chat/route.ts"));

const limiterUrl = "https://limits.example/consume/production";

function configureAdmission(t: TestContext) {
  process.env.VERCEL_ENV = "production";
  process.env.ABUSE_LIMITER_URL = limiterUrl;
  process.env.ABUSE_LIMITER_SECRET = "chat-limiter-fixture";
  t.after(() => {
    delete process.env.VERCEL_ENV;
    delete process.env.ABUSE_LIMITER_URL;
    delete process.env.ABUSE_LIMITER_SECRET;
  });
}

function chatRequest(text = "A sermon.", signal?: AbortSignal) {
  return new Request("https://example.test/api/chat", {
    method: "POST",
    headers: { "content-type": "application/json" },
    body: JSON.stringify({ text, clipMinSec: 15, clipMaxSec: 60 }),
    signal,
  });
}

test("chat checks the complete JSON media type and accepts parameters", async () => {
  for (const [type, status] of [
    ["application/jsonp", 415],
    ["Application/JSON; charset=utf-8", 400],
  ] as const) {
    const request = new Request("https://example.test/api/chat", {
      method: "POST", headers: { "content-type": type }, body: "{",
    });
    assert.equal((await POST(request)).status, status);
  }
});

test("an interrupted chat upload returns the existing invalid JSON response", async () => {
  const request = new Request("https://example.test/api/chat", {
    method: "POST", headers: { "content-type": "application/json" }, body: new ReadableStream({
      start(controller) { controller.error(new Error("upload interrupted")); },
    }), duplex: "half",
  } as RequestInit);
  const response = await POST(request);
  assert.equal(response.status, 400);
  assert.deepEqual(await response.json(), { error: "Invalid JSON body" });
});

test("chat preserves validation order, status codes, and messages", async () => {
  for (const [body, length, status, message] of [
    ["{}", MAX_REQUEST_BODY_BYTES + 1, 413, TOO_LONG_MESSAGE],
    ["null", 4, 400, "Missing or empty `text` in request body"],
    [JSON.stringify({ text: "a".repeat(MAX_TRANSCRIPT_CHARACTERS + 1) }), 0, 400, TOO_LONG_MESSAGE],
    [JSON.stringify({ text: "A sermon.", clipMinSec: 90, clipMaxSec: 15 }), 0, 400, "Invalid clip settings."],
  ] as const) {
    const response = await POST(new Request("https://example.test/api/chat", {
      method: "POST",
      headers: { "content-type": "application/json", "content-length": String(length || body.length) },
      body,
    }));
    assert.equal(response.status, status);
    assert.equal(response.headers.get("content-type"), "application/json");
    assert.deepEqual(await response.json(), { error: message });
  }
});

test("chat rejects invalid input before contacting the configured limiter", async (t) => {
  configureAdmission(t);
  const send = t.mock.method(globalThis, "fetch", async () => {
    throw new Error("Unexpected fetch");
  });

  const response = await POST(chatRequest("   "));
  assert.equal(response.status, 400);
  assert.equal(send.mock.callCount(), 0);
});

test("chat enforces actual UTF-8 byte length before admission", async (t) => {
  configureAdmission(t);
  const send = t.mock.method(globalThis, "fetch", async () => {
    throw new Error("Unexpected fetch");
  });
  // The transcript itself is short. The raw JSON envelope crosses the byte cap.
  const body = JSON.stringify({ text: "A sermon.", padding: "é".repeat(MAX_REQUEST_BODY_BYTES / 2) });
  assert.ok(body.length < MAX_REQUEST_BODY_BYTES);
  const response = await POST(new Request("https://example.test/api/chat", {
    method: "POST",
    headers: { "content-type": "application/json" },
    body,
  }));

  assert.equal(response.status, 413);
  assert.deepEqual(await response.json(), { error: TOO_LONG_MESSAGE });
  assert.equal(send.mock.callCount(), 0);
});

test("chat without a Gemini key returns a configuration error before admission", async (t) => {
  configureAdmission(t);
  delete process.env.GOOGLE_GENERATIVE_AI_API_KEY;
  t.after(() => { process.env.GOOGLE_GENERATIVE_AI_API_KEY = fixtureApiKey; });
  const send = t.mock.method(globalThis, "fetch", async () => {
    throw new Error("Unexpected fetch");
  });
  const log = t.mock.method(console, "error", () => {});

  const response = await POST(chatRequest());
  assert.equal(response.status, 503);
  assert.deepEqual(await response.json(), {
    error: "The analysis service is not configured right now. Please try again later.",
  });
  assert.equal(send.mock.callCount(), 0);
  assert.equal(log.mock.callCount(), 1);
  assert.equal(log.mock.calls[0].arguments[0].errorName, "ConfigurationError");
});

test("chat returns the limiter refusal and never contacts Gemini", async (t) => {
  configureAdmission(t);
  t.mock.method(console, "error", () => {});
  const cases = [
    {
      reply: Response.json({ allowed: false, retryAfter: 60.5 }),
      status: 429,
      retry: "61",
      error: "Analysis limit reached. Try again in 2 minutes.",
    },
    {
      reply: Response.json({ allowed: false, retryAfter: 86_400, scope: "site" }),
      status: 429,
      retry: "86400",
      error: "The site has reached its analysis limit for everyone. Try again in 24 hours.",
    },
    {
      reply: new Response(null, { status: 502 }),
      status: 503,
      retry: "60",
      error: "Analysis is temporarily unavailable. Please try again in a minute.",
    },
    {
      reply: Response.json({ allowed: "true" }),
      status: 503,
      retry: "60",
      error: "Analysis is temporarily unavailable. Please try again in a minute.",
    },
  ];
  const send = t.mock.method(globalThis, "fetch", async () => {
    throw new Error("Unexpected fetch");
  });

  for (const [index, { reply, status, retry, error }] of cases.entries()) {
    send.mock.mockImplementationOnce(async () => reply);
    const response = await POST(chatRequest());
    assert.equal(response.status, status);
    assert.equal(response.headers.get("retry-after"), retry);
    assert.equal(response.headers.get("cache-control"), "no-store");
    assert.equal(response.headers.get("content-type"), "application/json");
    assert.deepEqual(await response.json(), { error });
    assert.equal(send.mock.callCount(), index + 1);
    assert.equal(String(send.mock.calls[index].arguments[0]), limiterUrl);
  }
});

test("chat sends normalized input to Gemini only after admission and returns plain text", { timeout: 5000 }, async (t) => {
  configureAdmission(t);
  const chunk = {
    candidates: [{
      content: { parts: [{ text: "Synthetic result" }], role: "model" },
      finishReason: "STOP",
    }],
  };
  const admission = Promise.withResolvers<Response>();
  const admissionStarted = Promise.withResolvers<void>();
  const fetchAdmitted: typeof fetch = async (url) => {
    if (String(url) === limiterUrl) {
      admissionStarted.resolve();
      return admission.promise;
    }
    assert.match(String(url), /\/models\/gemini-3\.5-flash-lite:streamGenerateContent\?alt=sse$/);
    return new Response(`data: ${JSON.stringify(chunk)}\n\n`, {
      headers: { "content-type": "text/event-stream" },
    });
  };
  const send = t.mock.method(globalThis, "fetch", fetchAdmitted);
  const pending = POST(new Request("https://example.test/api/chat", {
    method: "POST",
    headers: { "content-type": "application/json" },
    body: JSON.stringify({ text: "1\n00:00:05,000 --> 00:00:25,000\nGrace.", clipMinSec: 18, clipMaxSec: 123 }),
  }));
  // If the route returns early, fail the request-count assertion instead of
  // waiting for an admission call that will never arrive.
  await Promise.race([admissionStarted.promise, pending]);
  assert.equal(send.mock.callCount(), 1);
  assert.equal(String(send.mock.calls[0].arguments[0]), limiterUrl);
  assert.equal(send.mock.calls[0].arguments[1]?.method, "POST");
  admission.resolve(Response.json({ allowed: true }));
  const response = await pending;
  assert.equal(response.status, 200);
  assert.equal(response.headers.get("content-type"), "text/plain; charset=utf-8");
  const text = await response.text();
  assert.equal(send.mock.callCount(), 2);
  const [, init] = send.mock.calls[1].arguments;
  const payload = JSON.parse(String(init?.body));
  assert.deepEqual(payload.systemInstruction, { parts: [{ text: buildSystemPrompt(20, 125, true) }] });
  assert.deepEqual(payload.contents, [{
    role: "user",
    parts: [{ text: "Transcript content:\n\n[00:00:05:00]\nGrace." }],
  }]);
  assert.equal(payload.generationConfig.maxOutputTokens, 16000);
  assert.equal(text, "Synthetic result");
});

test("canceling a chat request aborts the pending Gemini fetch", { timeout: 5000 }, async (t) => {
  const controller = new AbortController();
  t.after(() => controller.abort());
  const providerStarted = Promise.withResolvers<AbortSignal | null | undefined>();
  const send = t.mock.method(globalThis, "fetch", (_url: RequestInfo | URL, init?: RequestInit) => {
    const signal = init?.signal;
    providerStarted.resolve(signal);
    if (!signal) return Promise.resolve(new Response(null, { status: 400 }));
    return new Promise<Response>((_, reject) => {
      signal.addEventListener("abort", () => reject(signal.reason), { once: true });
    });
  });

  const response = await POST(chatRequest("An untimed sermon.", controller.signal));
  assert.equal(response.status, 200);
  const body = response.text();
  const providerSignal = await Promise.race([providerStarted.promise, body.then(() => undefined)]);
  assert.ok(providerSignal);
  assert.equal(providerSignal.aborted, false);
  const payload = JSON.parse(String(send.mock.calls[0].arguments[1]?.body));
  assert.deepEqual(payload.systemInstruction, { parts: [{ text: buildSystemPrompt(15, 60, false) }] });

  controller.abort();

  assert.equal(providerSignal.aborted, true);
  assert.equal(await body, "");
  assert.equal(send.mock.callCount(), 1);
});

test("chat logs Gemini HTTP and streaming failures without private data", async (t) => {
  const privateData = "synthetic provider response and secret";
  const providerBody = JSON.stringify({
    error: { code: 403, status: "PERMISSION_DENIED", message: privateData },
  });
  const provider = t.mock.method(globalThis, "fetch", async () =>
    new Response(providerBody, {
      status: 403,
      headers: { "content-type": "application/json", "x-provider-secret": privateData },
    }),
  );
  const log = t.mock.method(console, "error", () => {});
  const request = () => new Request("https://example.test/api/chat", {
    method: "POST",
    headers: { "content-type": "application/json", "x-request-id": privateData },
    body: JSON.stringify({ text: "Private sermon fixture", clipMinSec: 15, clipMaxSec: 60 }),
  });

  await (await POST(request())).text();
  provider.mock.mockImplementation(async () => new Response(`data: ${providerBody}\n\n`, {
    headers: { "content-type": "text/event-stream", "x-provider-secret": privateData },
  }));
  await (await POST(request())).text();

  assert.equal(provider.mock.callCount(), 2);
  assert.equal(new Headers(provider.mock.calls[0].arguments[1]?.headers).get("x-goog-api-key"), fixtureApiKey);
  const entries = log.mock.calls.map(({ arguments: args }) => args);
  assert.equal(entries.length, 2);
  const requestIds = entries.map(([entry]) => entry.requestId);
  assert.notEqual(requestIds[0], requestIds[1]);
  for (const requestId of requestIds) {
    assert.match(requestId, /^[\da-f]{8}-[\da-f]{4}-4[\da-f]{3}-[89ab][\da-f]{3}-[\da-f]{12}$/);
  }
  assert.deepEqual(entries, ["AI_APICallError", "AI_StreamProviderError"].map((errorName, index) => [{
    event: "AI_ROUTE_ERROR",
    errorName,
    statusCode: 403,
    providerCode: "PERMISSION_DENIED",
    requestId: requestIds[index],
    message: "AI provider request failed",
  }]));
});
