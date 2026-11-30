import { createGoogleGenerativeAI } from "@ai-sdk/google";
import { streamText } from "ai";
import { logAiError, protectAiStreamErrors } from "@/lib/aiErrorLog";
import { sharedRateLimit } from "@/lib/sharedRateLimit";
import { getClientIp } from "@/lib/proxyRateLimit";
import { rateLimitMessage } from "@/lib/rateLimitMessage";
import { buildSystemPrompt } from "@/lib/systemPrompt";
import { hasTimestampTags } from "@/lib/transcript";
import { jsonError, readChatRequest } from "./request.ts";

// Explicitly configure the Google provider to ensure it uses the correct API key
const google = createGoogleGenerativeAI({
  apiKey: process.env.GOOGLE_GENERATIVE_AI_API_KEY,
});

// Vercel Serverless (Node.js) runtime
export const maxDuration = 60;

export async function POST(req: Request) {
  const input = await readChatRequest(req);
  if (input instanceof Response) return input;
  const { text, clips } = input;
  const requestId = crypto.randomUUID();

  // Without this the request reaches the provider, fails after the stream has
  // already returned 200, and the user sees an empty result with no reason.
  if (!process.env.GOOGLE_GENERATIVE_AI_API_KEY) {
    logAiError(requestId, "configuration", { name: "ConfigurationError", statusCode: 503 });
    return jsonError(
      503,
      "The analysis service is not configured right now. Please try again later.",
    );
  }

  // Admit only validated requests, before contacting the provider.
  const admission = await sharedRateLimit(getClientIp(req.headers));
  if (!admission.allowed) {
    const message = admission.status === 429
      ? rateLimitMessage(admission.retryAfter, admission.scope)
      : "Analysis is temporarily unavailable. Please try again in a minute.";
    const response = jsonError(admission.status, message);
    response.headers.set("Retry-After", String(admission.retryAfter));
    response.headers.set("Cache-Control", "no-store");
    return response;
  }

  try {
    const result = streamText({
      model: google("gemini-3.5-flash-lite"),
      system: buildSystemPrompt(clips.min, clips.max, hasTimestampTags(text)),
      messages: [
        {
          role: "user",
          content: `Transcript content:\n\n${text}`,
        },
      ],
      // A client disconnect cancels the provider request.
      abortSignal: req.signal,
      maxOutputTokens: 16000,
      // SDK telemetry integrations can receive raw provider errors and content.
      telemetry: { isEnabled: false },
      // Lazy stream failures surface after the response headers are sent.
      onError: ({ error }) => {
        logAiError(requestId, "provider", error);
      },
    });

    return protectAiStreamErrors(result.toTextStreamResponse(), requestId);
  } catch (err) {
    logAiError(requestId, "setup", err);
    return jsonError(
      500,
      "The analysis failed on our end. Please try again in a minute.",
    );
  }
}
