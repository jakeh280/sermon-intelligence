import assert from "node:assert/strict";
import test from "node:test";
import { faqs, faqJsonLd } from "../lib/faq.ts";
import { appJsonLd, serializeJsonLd } from "../lib/site.ts";
import { importNextModule } from "./importNextModule.ts";

test("the sitemap and WebApplication markup use the canonical site origin", async () => {
  const { default: sitemap } = await importNextModule(() => import("../app/sitemap.ts"));
  assert.deepEqual(sitemap().map(({ url }) => url), ["https://www.sermonintelligence.com"]);
  assert.equal(appJsonLd.url, sitemap()[0].url);
  assert.equal(appJsonLd["@type"], "WebApplication");
  assert.deepEqual(appJsonLd.offers, { "@type": "Offer", price: "0", priceCurrency: "USD" });
});

test("FAQ markup publishes the same questions and full answers as the page", () => {
  assert.equal(faqJsonLd["@type"], "FAQPage");
  assert.deepEqual(faqJsonLd.mainEntity.map(({ name, acceptedAnswer }) => ({
    q: name, a: acceptedAnswer.text,
  })), faqs);
});

test("JSON-LD keeps script-like text inside the data and preserves its value", () => {
  const data = { name: "Example </script><p>label</p>", nested: { count: 1 } };
  const serialized = serializeJsonLd(data);
  assert.ok(!serialized.includes("<"));
  assert.deepEqual(JSON.parse(serialized), data);
});
