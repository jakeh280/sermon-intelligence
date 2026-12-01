import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { registerHooks } from "node:module";
import test from "node:test";
import { jsx } from "react/jsx-runtime";
import { renderToStaticMarkup } from "react-dom/server";
import ts from "typescript";

async function loadMarkdownRenderer() {
  const jsxFiles = new Set([
    new URL("../components/Markdown.tsx", import.meta.url).href,
    new URL("../components/markdownComponents.tsx", import.meta.url).href,
  ]);
  // Node strips types in the test runner, but these two modules also need JSX.
  const hooks = registerHooks({
    load(url, context, nextLoad) {
      if (!jsxFiles.has(url)) return nextLoad(url, context);
      const { outputText } = ts.transpileModule(readFileSync(new URL(url), "utf8"), {
        compilerOptions: { jsx: ts.JsxEmit.ReactJSX, module: ts.ModuleKind.ESNext },
      });
      return { format: "module", shortCircuit: true, source: outputText };
    },
  });
  try {
    const [{ default: Markdown }, { markdownComponents, titleMarkdownComponents }] = await Promise.all([
      import("../components/Markdown.tsx"),
      import("../components/markdownComponents.tsx"),
    ]);
    return { Markdown, layouts: { normal: markdownComponents, titles: titleMarkdownComponents } };
  } finally {
    hooks.deregister();
  }
}

const { Markdown, layouts } = await loadMarkdownRenderer();

test("both Markdown layouts escape raw HTML and omit Markdown images", () => {
  const source = [
    '<strong data-example="markup">Literal text</strong>',
    "",
    "![Example image](https://images.example.test/sermon.png)",
  ].join("\n");

  for (const [layout, components] of Object.entries(layouts)) {
    const html = renderToStaticMarkup(jsx(Markdown, { components, children: source }));
    assert.match(html, /&lt;strong data-example=&quot;markup&quot;&gt;Literal text&lt;\/strong&gt;/, layout);
    assert.doesNotMatch(html, /<strong\b|<img\b|images\.example\.test/, layout);
  }
});

test("both Markdown layouts retain ordinary links and exclude disallowed URL schemes", () => {
  const source = [
    "1. [Read the guide](https://example.test/docs)",
    "2. [Read inline data](data:text/plain,example)",
  ].join("\n");

  for (const [layout, components] of Object.entries(layouts)) {
    const html = renderToStaticMarkup(jsx(Markdown, { components, children: source }));
    const link = html.match(/<a\b[^>]*>Read the guide<\/a>/)?.[0];
    assert.ok(link, layout);
    assert.match(link, /href="https:\/\/example\.test\/docs"/, layout);
    assert.match(link, /target="_blank"/, layout);
    assert.match(link, /rel="noopener noreferrer"/, layout);
    assert.match(html, />Read inline data</, layout);
    assert.doesNotMatch(html, /href="data:/, layout);
  }
});
