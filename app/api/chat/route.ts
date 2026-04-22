/**
 * app/api/chat/route.ts
 * ─────────────────────────────────────────────────────────────────────────────
 * Optional Edge-runtime proxy for AI chat completions.
 *
 * This route exists to support scenarios where:
 *  - The client cannot reach the AI provider directly (CORS restrictions).
 *  - You want to inject server-side API keys via environment variables
 *    instead of storing them client-side.
 *
 * Usage: point the model endpoint to /api/chat in Settings.
 *
 * MEMORY TIER — IN-CACHE:
 *   If the request body contains `supportsPromptCaching: true`, the proxy
 *   adds the Anthropic caching header before forwarding.
 * ─────────────────────────────────────────────────────────────────────────────
 */

import { type NextRequest, NextResponse } from "next/server";

export const runtime = "edge";

export async function POST(req: NextRequest) {
  try {
    const body = await req.json();
    const { endpoint, supportsPromptCaching, ...chatPayload } = body as {
      endpoint: string;
      supportsPromptCaching?: boolean;
      [key: string]: unknown;
    };

    if (!endpoint) {
      return NextResponse.json(
        { error: "Missing 'endpoint' in request body." },
        { status: 400 }
      );
    }

    // Use server-side API key if provided via environment variable
    const apiKey =
      process.env.OPENAI_API_KEY ??
      process.env.ANTHROPIC_API_KEY ??
      (chatPayload as { apiKey?: string }).apiKey ??
      "";

    const headers: Record<string, string> = {
      "Content-Type": "application/json",
      Authorization: `Bearer ${apiKey}`,
    };

    // TIER 4 — IN-CACHE: inject Anthropic prompt-caching header
    if (supportsPromptCaching) {
      headers["anthropic-beta"] = "prompt-caching-2024-07-31";
    }

    const url = `${endpoint.replace(/\/$/, "")}/chat/completions`;

    const upstreamRes = await fetch(url, {
      method: "POST",
      headers,
      body: JSON.stringify(chatPayload),
    });

    // Stream the response back transparently
    return new Response(upstreamRes.body, {
      status: upstreamRes.status,
      headers: {
        "Content-Type": upstreamRes.headers.get("Content-Type") ?? "text/event-stream",
        "Cache-Control": "no-cache",
      },
    });
  } catch (err) {
    return NextResponse.json(
      { error: `Proxy error: ${(err as Error).message}` },
      { status: 500 }
    );
  }
}
