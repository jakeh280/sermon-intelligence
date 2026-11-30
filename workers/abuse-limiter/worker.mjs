import { readBoundedJson } from '../../lib/boundedBody.ts';
import { isAddressDigest } from './requestBudget.mjs';

function sameSecret(actual, expected) {
  if (!expected || !actual || actual.length !== expected.length) return false;
  let difference = 0;
  for (let i = 0; i < expected.length; i++) difference |= actual.charCodeAt(i) ^ expected.charCodeAt(i);
  return difference === 0;
}

const worker = {
  async fetch(request, env) {
    const path = new URL(request.url).pathname;
    const health = request.method === 'GET' && ['/health/production', '/health/preview'].includes(path);
    const consume = request.method === 'POST' && ['/consume/production', '/consume/preview'].includes(path);
    if (!health && !consume) {
      return new Response(null, { status: 404 });
    }
    if (!sameSecret(request.headers.get('Authorization'), `Bearer ${env.LIMITER_SECRET || ''}`) || !env.LIMITER_SECRET) {
      return new Response(null, { status: 401 });
    }
    const id = env.BUDGET.idFromName(path.endsWith('/production') ? 'production' : 'preview');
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
