import assert from "node:assert/strict";
import test from "node:test";
import { NextRequest } from "next/server.js";
import { BURST_MAX_REQUESTS, BURST_WINDOW_MS } from "../lib/rateLimitConfig.ts";
import { importNextModule } from "./importNextModule.ts";

const { config, proxy } = await importNextModule(() => import("../proxy.ts"));

test("the proxy rejects chat bursts for one visitor and admits them again when the window expires", async (t) => {
  t.mock.timers.enable({ apis: ["Date"], now: new Date("2026-10-01T12:00:00Z") });
  assert.equal(config.matcher, "/api/chat");
  const chat = (address: string) => proxy(new NextRequest("https://example.test/api/chat", {
    method: "POST",
    headers: { "x-forwarded-for": address },
  }));
  const address = "192.0.2.1";

  for (let attempt = 0; attempt < BURST_MAX_REQUESTS; attempt++) {
    assert.equal(chat(address).headers.get("x-middleware-next"), "1");
  }

  const refused = chat(address);
  assert.equal(refused.status, 429);
  assert.equal(refused.headers.get("retry-after"), "60");
  assert.equal(refused.headers.get("cache-control"), "no-store");
  assert.equal(refused.headers.get("content-type"), "application/json");
  assert.deepEqual(await refused.json(), {
    error: "Too many requests at once. Please wait a minute and try again.",
  });

  const health = proxy(new NextRequest("https://example.test/api/health", {
    headers: { "x-forwarded-for": address },
  }));
  assert.equal(health.headers.get("x-middleware-next"), "1");
  assert.equal(chat("192.0.2.2").headers.get("x-middleware-next"), "1");
  t.mock.timers.tick(BURST_WINDOW_MS);
  assert.equal(chat(address).headers.get("x-middleware-next"), "1");
});
