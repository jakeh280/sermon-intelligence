type OversizedBody = { ok: false };
type BoundedBodyResult = { ok: true; text: string } | OversizedBody;

/**
 * Check both the declared length and the bytes read. Cancel the stream as
 * soon as it crosses the cap, before decoding the oversized chunk.
 */
export async function readBoundedBody(
  body: ReadableStream<Uint8Array> | null,
  contentLength: string | null,
  maxBytes: number,
): Promise<BoundedBodyResult> {
  const declared = contentLength === null ? NaN : Number(contentLength);
  if (Number.isFinite(declared) && declared > maxBytes) {
    return { ok: false };
  }

  if (!body) return { ok: true, text: "" };

  const reader = body.getReader();
  const decoder = new TextDecoder("utf-8", { ignoreBOM: true });
  let text = "";
  let total = 0;

  try {
    while (true) {
      const { done, value } = await reader.read();
      if (done) break;

      total += value.byteLength;
      if (total > maxBytes) {
        await reader.cancel().catch(() => {
          // The stream is being abandoned either way; a failed cancel doesn't
          // change that.
        });
        return { ok: false };
      }

      text += decoder.decode(value, { stream: true });
    }

    // Strip one leading BOM from the whole body, regardless of chunk boundaries.
    return { ok: true, text: (text + decoder.decode()).replace(/^\uFEFF/, "") };
  } finally {
    reader.releaseLock();
  }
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
