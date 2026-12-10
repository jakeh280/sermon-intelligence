import assert from "node:assert/strict";
import test from "node:test";
import { jsx } from "react/jsx-runtime";
import { renderToStaticMarkup } from "react-dom/server";
import { parseClipOptions } from "../lib/clipParsing.ts";
import { importNextModule } from "./importNextModule.ts";

const [{ ClipOptions }, { DualClipRangeSlider }] = await importNextModule(
  () => Promise.all([import("../components/ClipOptions.tsx"), import("../components/ClipRangeSlider.tsx")]),
  ["ClipOptions", "ClipRangeSlider"].map((name) => new URL(`../components/${name}.tsx`, import.meta.url)),
);

test("clip cards escape quoted text and omit fields that were never supplied", () => {
  const { preamble, clips } = parseClipOptions([
    "Suggested clips", "",
    "Option 1", "Title: Opening", "Transcript: <em>Faith & hope</em>", "",
    "Option 2", "Timestamps: 01:00 - 01:30", "Duration: 30 seconds", "Title: Closing",
    "Transcript: A closing sentence",
    "Description: A practical takeaway", "Why it works: Stands on its own",
  ].join("\n"));
  const html = renderToStaticMarkup(jsx(ClipOptions, { preamble, clips }));

  assert.match(html, /<p[^>]*>Suggested clips<\/p>/);
  assert.match(html, /<h3[^>]*>Opening<\/h3>/);
  assert.match(html, /<h3[^>]*>Closing<\/h3>/);
  assert.match(html, /<blockquote[^>]*>&lt;em&gt;Faith &amp; hope&lt;\/em&gt;<\/blockquote>/);
  assert.match(html, /<blockquote[^>]*>A closing sentence<\/blockquote>/);
  assert.match(html, /<p[^>]*>A practical takeaway<\/p>/);
  assert.match(html, /<span[^>]*>Why it works: <\/span>Stands on its own/);
  for (const field of ["01:00 - 01:30", "30 seconds", "A practical takeaway", "Stands on its own"]) {
    assert.equal(html.split(field).length - 1, 1, field);
  }
});

test("an exact clip duration still renders two named controls with the saved value", () => {
  const html = renderToStaticMarkup(jsx(DualClipRangeSlider, {
    range: { min: 75, max: 75 },
    onChange() {},
  }));
  const controls = html.match(/<input\b[^>]*>/g) ?? [];
  assert.equal(controls.length, 2);
  for (const [index, label] of ["Minimum clip length", "Maximum clip length"].entries()) {
    const control: string = controls[index];
    for (const attribute of [
      'type="range"', 'min="15"', 'max="600"', 'step="5"', 'value="75"', `aria-label="${label}"`,
    ]) {
      assert.ok(control.includes(attribute), attribute);
    }
  }
  assert.match(html, /style="left:[^;]+;width:0%"/);
});
