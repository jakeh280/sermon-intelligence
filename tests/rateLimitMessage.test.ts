import assert from "node:assert/strict";
import test from "node:test";

import { formatRetryAfter, rateLimitMessage } from "../lib/rateLimitMessage.ts";

test("short waits are said in minutes, rounded up", () => {
  assert.equal(formatRetryAfter(1), "1 minute");
  assert.equal(formatRetryAfter(59), "1 minute");
  assert.equal(formatRetryAfter(61), "2 minutes");
  assert.equal(formatRetryAfter(3600), "60 minutes");
  assert.equal(formatRetryAfter(119 * 60), "119 minutes");
});

test("a sitewide daily or monthly wait is said in hours or days", () => {
  assert.equal(formatRetryAfter(2 * 3600), "2 hours");
  assert.equal(formatRetryAfter(86_400), "24 hours");
  assert.equal(formatRetryAfter(47 * 3600 + 1), "2 days");
  assert.equal(formatRetryAfter(30 * 86_400), "30 days");
});

test("the message reads as a sentence", () => {
  assert.equal(rateLimitMessage(60), "Analysis limit reached. Try again in 1 minute.");
  assert.equal(rateLimitMessage(86_400), "Analysis limit reached. Try again in 24 hours.");
});

test("a sitewide limit says it applies to everyone", () => {
  assert.equal(rateLimitMessage(600, "address"), "Analysis limit reached. Try again in 10 minutes.");
  assert.equal(
    rateLimitMessage(86_400, "site"),
    "The site has reached its analysis limit for everyone. Try again in 24 hours.",
  );
});
