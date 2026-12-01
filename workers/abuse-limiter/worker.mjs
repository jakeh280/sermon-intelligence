import { readBoundedJson } from '../../lib/boundedBody.ts';
import { isAddressDigest } from './requestBudget.mjs';

function sameSecret(actual, expected) {
  if (!actual || actual.length !== expected.length) return false;
  let difference = 0;
  for (let i = 0; i < expected.length; i++) difference |= actual.charCodeAt(i) ^ expected.charCodeAt(i);
  return difference === 0;
}

const worker = {
  async fetch(request, env) {
    const route = /^\/(health|consume)\/(production|preview)$/.exec(new URL(request.url).pathname);
    if (!route) return new Response(null, { status: 404 });
    const [, action, environment] = route;
    const health = action === 'health';
    if (request.method !== (health ? 'GET' : 'POST')) {
      return new Response(null, { status: 404 });
    }
    const secret = env.LIMITER_SECRET;
    if (!secret || !sameSecret(request.headers.get('Authorization'), `Bearer ${secret}`)) {
      return new Response(null, { status: 401 });
    }
    const id = env.BUDGET.idFromName(environment);
    if (health) return env.BUDGET.get(id).fetch(new Request('https://internal/health'));
    let body;
    try {
      const bounded = await readBoundedJson(request, 128);
      if (!bounded.ok) return new Response(null, { status: 413 });
      body = bounded.value;
    } catch {
      return new Response(null, { status: 400 });
    }
    const ip = body?.ip;
    if (!isAddressDigest(ip)) return new Response(null, { status: 400 });
    return env.BUDGET.get(id).fetch(new Request('https://internal/consume', {
      method: 'POST', body: JSON.stringify({ ip }),
    }));
  },
};

export default worker;
