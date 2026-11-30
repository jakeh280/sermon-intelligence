import { readBoundedJson, requestMediaType } from "@/lib/boundedBody";
import { parseClipBounds } from "@/lib/clipRange";
import { normalizeTranscript } from "@/lib/transcript";
import {
  MAX_REQUEST_BODY_BYTES,
  MAX_TRANSCRIPT_CHARACTERS,
  TOO_LONG_MESSAGE,
} from "@/lib/transcriptInput";

export function jsonError(status: number, message: string): Response {
  return new Response(JSON.stringify({ error: message }), {
    status,
    headers: { "Content-Type": "application/json" },
  });
}

export async function readChatRequest(req: Request) {
  // Require JSON so a cross-site form POST cannot bypass preflight.
  if (requestMediaType(req) !== "application/json") {
    return jsonError(415, "Expected a JSON request body.");
  }

  let body: unknown;
  try {
    const bounded = await readBoundedJson(req, MAX_REQUEST_BODY_BYTES);
    if (!bounded.ok) return jsonError(413, TOO_LONG_MESSAGE);
    body = bounded.value;
  } catch {
    return jsonError(400, "Invalid JSON body");
  }

  const rawText =
    typeof body === "object" && body !== null && "text" in body && typeof body.text === "string"
      ? body.text.trim()
      : "";
  const text = normalizeTranscript(rawText);

  if (!text) {
    return jsonError(400, "Missing or empty `text` in request body");
  }

  if (text.length > MAX_TRANSCRIPT_CHARACTERS) {
    return jsonError(400, TOO_LONG_MESSAGE);
  }

  const clips = parseClipBounds(body);
  if (!clips) {
    return jsonError(400, "Invalid clip settings.");
  }

  return { text, clips };
}
