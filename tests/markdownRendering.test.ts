import assert from "node:assert/strict";
import test from "node:test";
import { jsx } from "react/jsx-runtime";
import { renderToStaticMarkup } from "react-dom/server";
import { importNextModule } from "./importNextModule.ts";

const [{ default: Markdown }, { markdownComponents, titleMarkdownComponents }] = await importNextModule(
  () => Promise.all([import("../components/Markdown.tsx"), import("../components/markdownComponents.tsx")]),
  ["Markdown", "markdownComponents"].map((name) => new URL(`../components/${name}.tsx`, import.meta.url)),
);
const layouts = { normal: markdownComponents, titles: titleMarkdownComponents };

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

test("result Markdown preserves structured content and keeps parser nodes out of the DOM", () => {
  const source = [
    "# Top heading", "## Second heading", "### Third heading", "#### Fourth heading", "",
    "- **Strong** and *emphasized* text with `inline code`", "",
    "> A quoted sentence", "", "***", "",
    "~~~text", "<literal>", "~~~", "",
    "| Chapter | Time |", "| --- | --- |", "| Opening | 0:00 |",
  ].join("\n");

  for (const [layout, components] of Object.entries(layouts)) {
    const html = renderToStaticMarkup(jsx(Markdown, { components, children: source }));
    for (const heading of ["Top", "Second", "Third", "Fourth"]) {
      assert.match(html, new RegExp(`<h4[^>]*>${heading} heading</h4>`), layout);
    }
    assert.match(html, /<ul[^>]*>\s*<li[^>]*><strong[^>]*>Strong<\/strong> and <em[^>]*>emphasized<\/em>/, layout);
    assert.match(html, /<code[^>]*>inline code<\/code>/, layout);
    assert.match(html, /<blockquote[^>]*>\s*<p[^>]*>A quoted sentence<\/p>\s*<\/blockquote>/, layout);
    assert.match(html, /<hr\b/, layout);
    assert.match(html, /<pre[^>]*><code class="language-text">&lt;literal&gt;\n<\/code><\/pre>/, layout);
    assert.match(html, /<table[^>]*><thead[^>]*><tr><th[^>]*>Chapter<\/th>/, layout);
    assert.match(html, /<td[^>]*>Opening<\/td><td[^>]*>0:00<\/td>/, layout);
    assert.doesNotMatch(html, /\snode=/, layout);
  }
});
