import assert from "node:assert/strict";
import test from "node:test";
import { updateClipRange } from "../lib/clipRange.ts";

test("moving one thumb snaps it and preserves the other saved bound until they cross", () => {
  const savedRange = { min: 23, max: 122 };

  assert.deepEqual(updateClipRange(savedRange, "min", 37), { min: 35, max: 122 });
  assert.deepEqual(updateClipRange(savedRange, "max", 113), { min: 23, max: 115 });
});

test("raising the minimum past the maximum moves both thumbs to the snapped minimum", () => {
  assert.deepEqual(updateClipRange({ min: 15, max: 120 }, "min", 123), { min: 125, max: 125 });
});

test("lowering the maximum past the minimum moves both thumbs to the snapped maximum", () => {
  assert.deepEqual(updateClipRange({ min: 45, max: 120 }, "max", 42), { min: 40, max: 40 });
});
