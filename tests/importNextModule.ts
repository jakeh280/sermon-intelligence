import { readFileSync } from "node:fs";
import { registerHooks } from "node:module";
import ts from "typescript";

export async function importNextModule<T>(load: () => Promise<T>, jsxModules: URL[] = []): Promise<T> {
  const jsxFiles = new Set(jsxModules.map((url) => url.href));
  const hooks = registerHooks({
    resolve(specifier, context, nextResolve) {
      // The Node test runner does not apply Next's aliases or extension resolution.
      if (specifier.startsWith("@/")) {
        return nextResolve(new URL(`../${specifier.slice(2)}.ts`, import.meta.url).href, context);
      }
      return nextResolve(specifier === "next/server" ? "next/server.js" : specifier, context);
    },
    load(url, context, nextLoad) {
      if (!jsxFiles.has(url)) return nextLoad(url, context);
      // Node strips TypeScript types but does not transform JSX.
      const { outputText } = ts.transpileModule(readFileSync(new URL(url), "utf8"), {
        compilerOptions: { jsx: ts.JsxEmit.ReactJSX, module: ts.ModuleKind.ESNext },
      });
      return { format: "module", shortCircuit: true, source: outputText };
    },
  });
  try {
    return await load();
  } finally {
    hooks.deregister();
  }
}
