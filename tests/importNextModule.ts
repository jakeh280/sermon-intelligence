import { registerHooks } from "node:module";

export async function importNextModule<T>(load: () => Promise<T>): Promise<T> {
  const hooks = registerHooks({
    resolve(specifier, context, nextResolve) {
      // The Node test runner does not apply Next's aliases or extension resolution.
      if (specifier.startsWith("@/")) {
        return nextResolve(new URL(`../${specifier.slice(2)}.ts`, import.meta.url).href, context);
      }
      return nextResolve(specifier === "next/server" ? "next/server.js" : specifier, context);
    },
  });
  try {
    return await load();
  } finally {
    hooks.deregister();
  }
}
