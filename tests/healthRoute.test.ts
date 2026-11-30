import assert from "node:assert/strict";
import test, { type TestContext } from "node:test";
import { importNextModule } from "./importNextModule.ts";

const { GET } = await importNextModule(() => import("../app/api/health/route.ts"));

const healthSettings = {
  VERCEL_ENV: "production",
  GOOGLE_GENERATIVE_AI_API_KEY: "test-provider-key",
  ABUSE_LIMITER_URL: "https://limits.example/consume/production",
  ABUSE_LIMITER_SECRET: "test-limiter-secret",
};

function configureHealth(t: TestContext, overrides: Partial<Record<keyof typeof healthSettings, string | undefined>> = {}) {
  for (const [name, value] of Object.entries({ ...healthSettings, ...overrides })) {
    const original = process.env[name];
    if (value === undefined) delete process.env[name];
    else process.env[name] = value;
    t.after(() => {
      if (original === undefined) delete process.env[name];
      else process.env[name] = original;
    });
  }
}

async function assertHealth(response: Response, healthy: boolean) {
  assert.equal(response.status, healthy ? 200 : 503);
  assert.equal(response.headers.get("content-type"), "application/json");
  assert.equal(response.headers.get("cache-control"), "public, max-age=0, s-maxage=60");
  assert.deepEqual(await response.json(), { healthy });
}

test("health returns 503 and skips the Worker when the Gemini key is missing", async (t) => {
  configureHealth(t, { GOOGLE_GENERATIVE_AI_API_KEY: undefined });
  const send = t.mock.method(globalThis, "fetch", async () => Response.json({ healthy: true }));

  await assertHealth(await GET(), false);
  assert.equal(send.mock.callCount(), 0);
});

test("health checks the configured Worker environment and exposes only the health flag", async (t) => {
  configureHealth(t, {
    VERCEL_ENV: "preview",
    ABUSE_LIMITER_URL: "https://limits.example/consume/preview",
  });
  const send = t.mock.method(globalThis, "fetch", async () =>
    Response.json({ healthy: true, internal: "test-worker-detail" }),
  );

  await assertHealth(await GET(), true);
  assert.equal(send.mock.callCount(), 1);
  const [url, init] = send.mock.calls[0].arguments;
  assert.equal(String(url), "https://limits.example/health/preview");
  assert.ok(init);
  assert.equal(init.method ?? "GET", "GET");
  assert.equal(init.body, undefined);
  assert.equal(new Headers(init.headers).get("authorization"), "Bearer test-limiter-secret");
});

test("health requires Worker credentials on Vercel and can run locally without them", async (t) => {
  configureHealth(t, { ABUSE_LIMITER_SECRET: undefined, ABUSE_LIMITER_URL: undefined });
  const send = t.mock.method(globalThis, "fetch", async () => Response.json({ healthy: true }));

  for (const environment of ["production", "preview"]) {
    process.env.VERCEL_ENV = environment;
    await assertHealth(await GET(), false);
  }
  delete process.env.VERCEL_ENV;
  await assertHealth(await GET(), true);
  assert.equal(send.mock.callCount(), 0);
});

test("health reports Worker HTTP errors, invalid JSON and network failures as unavailable", async (t) => {
  configureHealth(t);
  const log = t.mock.method(console, "error", () => {});
  const send = t.mock.method(globalThis, "fetch", async () => {
    throw new TypeError("test-network-detail");
  });
  send.mock.mockImplementationOnce(async () => new Response("test-http-detail", { status: 502 }), 0);
  send.mock.mockImplementationOnce(async () => new Response("test-invalid-json"), 1);

  for (let attempt = 0; attempt < 3; attempt++) {
    await assertHealth(await GET(), false);
  }
  assert.equal(send.mock.callCount(), 3);
  assert.deepEqual(log.mock.calls.map(({ arguments: args }) => args), [
    ["ABUSE_LIMITER_HEALTH_FAILED", { status: 502 }],
    ["ABUSE_LIMITER_HEALTH_FAILED", { reason: "SyntaxError" }],
    ["ABUSE_LIMITER_HEALTH_FAILED", { reason: "TypeError" }],
  ]);
});
