import test from "node:test";
import assert from "node:assert/strict";
import { limiterHealth, sharedRateLimit } from "../lib/sharedRateLimit.ts";
const settings = { url: "https://limits.example/consume/production", secret: "test-secret", required: true };
test("health checks authenticate against the matching environment without consuming admission", async () => {
  for (const environment of ["production", "preview"]) {
    assert.equal(await limiterHealth({ ...settings, url: `https://limits.example/consume/${environment}` }, async (url, init) => {
      assert.equal(String(url), `https://limits.example/health/${environment}`);
      assert.equal(init?.method ?? "GET", "GET");
      assert.equal(init?.body, undefined);
      assert.equal(new Headers(init?.headers).get("Authorization"), `Bearer ${settings.secret}`);
      assert.equal(init?.cache, "no-store");
      assert.equal(init?.redirect, "error");
      return Response.json({ healthy: true });
    }), true);
  }
  assert.equal(await limiterHealth({ ...settings, secret: undefined }), false);
  for (const answer of [() => new Response(null, { status: 401 }), () => new Response(null, { status: 500 }), () => Response.json({}), () => Response.json({ healthy: "true" }), () => { throw new TypeError("network failure"); }]) {
    assert.equal(await limiterHealth(settings, async () => answer()), false);
  }
});
test("limiter HTTP diagnostics identify failure without logging credentials or bodies", async (t) => {
  const logs: unknown[][] = [];
  t.mock.method(console, "error", (...args: unknown[]) => logs.push(args));
  for (const status of [401, 429, 500, 503]) {
    const result = await sharedRateLimit("private-address", settings, async () => new Response("private-body", { status }));
    assert.deepEqual(result, { allowed: false, status: 503, retryAfter: 60 });
    assert.deepEqual(logs.at(-1), ["ABUSE_LIMITER_UNAVAILABLE", { reason: "http_error", status }]);
  }
  const logged = JSON.stringify(logs);
  for (const privateValue of [settings.secret, settings.url, "private-address", "private-body"]) {
    assert.equal(logged.includes(privateValue), false);
  }
});
test("shared admission hashes addresses and sends no transcript", async () => {
  const result = await sharedRateLimit("192.0.2.10", settings, async (url, init) => {
    assert.equal(String(url), settings.url);
    assert.equal(init?.method, "POST");
    const headers = new Headers(init?.headers);
    assert.equal(headers.get("Authorization"), `Bearer ${settings.secret}`);
    assert.equal(headers.get("Content-Type"), "application/json");
    const body = JSON.parse(String(init?.body));
    assert.match(body.ip, /^[a-f0-9]{64}$/);
    assert.equal(String(init?.body).includes("192.0.2.10"), false);
    assert.deepEqual(Object.keys(body), ["ip"]);
    assert.equal(init?.cache, "no-store");
    assert.equal(init?.redirect, "error");
    return Response.json({ allowed: true });
  });
  assert.deepEqual(result, { allowed: true });
});
test("shared limits round up the reset time and failures never admit a provider call", async () => {
  assert.deepEqual(await sharedRateLimit("test", settings, async () => Response.json({ allowed: false, retryAfter: 600.5 })), { allowed: false, status: 429, retryAfter: 601, scope: "address" });
  for (const response of [() => Response.json({}), () => Response.json({ allowed: false, retryAfter: -1 }), () => Response.json({ allowed: "true" }), () => new Response("unavailable", { status: 503 }), () => { throw Error("timeout"); }]) {
    assert.deepEqual(await sharedRateLimit("test", settings, async () => response()), { allowed: false, status: 503, retryAfter: 60 });
  }
  assert.deepEqual(await sharedRateLimit("test", { url: undefined, secret: undefined, required: true }), { allowed: false, status: 503, retryAfter: 60 });
  assert.deepEqual(await sharedRateLimit("test", { url: undefined, secret: undefined, required: false }), { allowed: true });
});
test("both limiter requests reject invalid URLs and only health requires a standard path", async (t) => {
  t.mock.method(console, "error", () => {});
  let requests = 0;
  const send: typeof fetch = async () => {
    requests += 1;
    return Response.json({ allowed: true, healthy: true });
  };
  for (const url of ["http://limits.example", "https://user:pass@limits.example", "not a URL"]) {
    assert.equal(await limiterHealth({ ...settings, url }, send), false);
    assert.deepEqual(await sharedRateLimit("test", { ...settings, url }, send), {
      allowed: false, status: 503, retryAfter: 60,
    });
  }
  const custom = { ...settings, url: "https://limits.example/custom" };
  assert.equal(await limiterHealth(custom, send), false);
  assert.equal(requests, 0);
  assert.deepEqual(await sharedRateLimit("test", custom, send), { allowed: true });
  assert.equal(requests, 1);
});
test("a sitewide refusal is told apart from a per-address one", async () => {
  const answer = (body: object) => sharedRateLimit("test", settings, async () => Response.json(body));
  assert.deepEqual(await answer({ allowed: false, retryAfter: 600, scope: "address" }), { allowed: false, status: 429, retryAfter: 600, scope: "address" });
  assert.deepEqual(await answer({ allowed: false, retryAfter: 86_400, scope: "site" }), { allowed: false, status: 429, retryAfter: 86_400, scope: "site" });
  assert.deepEqual(await answer({ allowed: false, retryAfter: 600, scope: "unexpected" }), { allowed: false, status: 429, retryAfter: 600, scope: "address" });
});

test("unexpected Worker response bodies fail closed", async (t) => {
  t.mock.method(console, "error", () => {});
  for (const reply of [
    new Response("not JSON"),
    Response.json(null),
    Response.json({ allowed: false, retryAfter: 0 }),
    Response.json({ allowed: false, retryAfter: "60" }),
  ]) {
    assert.deepEqual(await sharedRateLimit("test", settings, async () => reply), {
      allowed: false, status: 503, retryAfter: 60,
    });
  }
});
