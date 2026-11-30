type OversizedBody = { ok: false; reason: "too-large" };
type BoundedBodyResult = { ok: true; text: string } | OversizedBody;

/**
 * Check both the declared length and the bytes read. Cancel the stream as
 * soon as it crosses the cap, before buffering or decoding the rest.
 */
export async function readBoundedBody(
  body: ReadableStream<Uint8Array> | null,
  contentLength: string | null,
  maxBytes: number,
): Promise<BoundedBodyResult> {
  const declared = contentLength === null ? NaN : Number(contentLength);
  if (Number.isFinite(declared) && declared > maxBytes) {
    return { ok: false, reason: "too-large" };
  }

  if (!body) return { ok: true, text: "" };

  const reader = body.getReader();
  const chunks: Uint8Array[] = [];
  let total = 0;

  while (true) {
    const { done, value } = await reader.read();
    if (done) break;

    total += value.byteLength;
    if (total > maxBytes) {
      await reader.cancel().catch(() => {
        // The stream is being abandoned either way; a failed cancel doesn't
        // change that.
      });
      return { ok: false, reason: "too-large" };
    }

    chunks.push(value);
  }

  const combined = new Uint8Array(total);
  let offset = 0;
  for (const chunk of chunks) {
    combined.set(chunk, offset);
    offset += chunk.byteLength;
  }

  return { ok: true, text: new TextDecoder().decode(combined) };
}

export async function readBoundedJson(
  request: Request,
  maxBytes: number,
): Promise<{ ok: true; value: unknown } | OversizedBody> {
  const body = await readBoundedBody(request.body, request.headers.get("content-length"), maxBytes);
  return body.ok ? { ok: true, value: JSON.parse(body.text) } : body;
}

export function requestMediaType(request: Request): string | undefined {
  return request.headers.get("content-type")?.split(";", 1)[0].trim().toLowerCase();
}
