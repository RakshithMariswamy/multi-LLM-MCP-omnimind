/**
 * app/api/mcp/route.ts
 * ─────────────────────────────────────────────────────────────────────────────
 * Edge-runtime proxy for MCP server calls.
 *
 * Forwards JSON-RPC requests from the browser to an MCP server.
 * This avoids CORS issues when the MCP server is on a different origin
 * (e.g., localhost:3001 from the browser at localhost:3000).
 * ─────────────────────────────────────────────────────────────────────────────
 */

import { type NextRequest, NextResponse } from "next/server";

export const runtime = "edge";

export async function POST(req: NextRequest) {
  try {
    const { serverUrl, payload } = (await req.json()) as {
      serverUrl: string;
      payload: unknown;
    };

    if (!serverUrl) {
      return NextResponse.json(
        { error: "Missing 'serverUrl'" },
        { status: 400 }
      );
    }

    const res = await fetch(serverUrl, {
      method: "POST",
      headers: {
        "Content-Type": "application/json",
        // Required by the MCP Streamable HTTP transport spec —
        // servers return 406 without this header.
        "Accept": "application/json, text/event-stream",
      },
      body: JSON.stringify(payload),
      signal: AbortSignal.timeout(10_000),
    });

    const contentType = res.headers.get("content-type") ?? "";

    // SSE responses: unwrap the first "data: {...}" line and return the JSON payload
    if (contentType.includes("text/event-stream")) {
      const text = await res.text();
      const dataLine = text.split("\n").find((l) => l.startsWith("data:"));
      const jsonStr = dataLine ? dataLine.slice(5).trim() : "{}";
      try {
        const json = JSON.parse(jsonStr);
        return NextResponse.json(json, { status: res.status });
      } catch {
        return new NextResponse(text, {
          status: res.status,
          headers: { "Content-Type": "text/event-stream" },
        });
      }
    }

    const json = await res.json();
    return NextResponse.json(json, {
      status: res.status,
      headers: {
        // Forward session ID so the client can use it in subsequent requests
        ...(res.headers.has("mcp-session-id")
          ? { "mcp-session-id": res.headers.get("mcp-session-id")! }
          : {}),
      },
    });
  } catch (err) {
    const msg = (err as Error).message ?? String(err);
    const isUnreachable =
      msg.includes("ECONNREFUSED") ||
      msg.includes("ENOTFOUND") ||
      msg.includes("fetch failed") ||
      msg.includes("Failed to fetch");

    return NextResponse.json(
      {
        error: isUnreachable
          ? `Cannot reach MCP server — make sure it is running and the URL is correct.`
          : `MCP proxy error: ${msg}`,
      },
      { status: 502 }
    );
  }
}
