import { STALL_TIMEOUT_MS, StalledResponseError } from "./requestErrors.ts";

const AI_LIMIT_NOTICE =
  "We have hit our free limit for the hour. Please try again in a few minutes.";
const GATEWAY_TIMEOUT_MESSAGE =
  "The server took too long to respond. Please try again.";

export function isAiLimitError(error: unknown): error is Error & { isAiLimit: true } {
  return typeof error === "object" && error !== null &&
    "isAiLimit" in error && error.isAiLimit === true;
}

export async function streamChatResponse(
  text: string,
  clipMinSec: number,
  clipMaxSec: number,
  controller: AbortController,
): Promise<string> {
  let stalled = false;
  let stallTimer: ReturnType<typeof setTimeout> | undefined;
  const armStallTimer = () => {
    clearTimeout(stallTimer);
    stallTimer = setTimeout(() => {
      stalled = true;
      controller.abort();
    }, STALL_TIMEOUT_MS);
  };

  armStallTimer();
  try {
    const response = await fetch("/api/chat", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ text, clipMinSec, clipMaxSec }),
      signal: controller.signal,
    });
    if (!response.ok) {
      if (response.status === 504) throw new Error(GATEWAY_TIMEOUT_MESSAGE);

      let bodyMessage: string | undefined;
      try {
        const error = (await response.json()) as { error?: string };
        bodyMessage = error.error;
      } catch { /* The proxy can return a non-JSON error. */ }

      if (response.status === 429) {
        throw Object.assign(new Error(bodyMessage || AI_LIMIT_NOTICE), { isAiLimit: true });
      }
      throw new Error(bodyMessage || response.statusText || "Request failed");
    }

    const reader = response.body?.getReader();
    if (!reader) throw new Error("No response body");

    const decoder = new TextDecoder();
    let output = "";
    while (true) {
      const { done, value } = await reader.read();
      if (done) break;
      // Each chunk resets the limit on silence, even in a long response.
      armStallTimer();
      output += decoder.decode(value, { stream: true });
    }
    return output + decoder.decode();
  } catch (error) {
    if (stalled) throw new StalledResponseError();
    throw error;
  } finally {
    clearTimeout(stallTimer);
  }
}
