import { timingSafeEqual } from "node:crypto";
import { callTool, ToolError, TOOLS } from "@/lib/server/tools";

// Servidor MCP mínimo (Streamable HTTP, sin estado, respuestas JSON).
// URL del conector: https://<tu-app>.vercel.app/api/mcp/<MCP_SECRET>

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

const SUPPORTED_VERSIONS = ["2025-06-18", "2025-03-26", "2024-11-05"];

const INSTRUCTIONS = `Pendientes es la lista de pendientes personal de Alejos, separada en laboral y personal, con proyectos y componentes.
Cuando te pida "anotá", "recordame" o "agregá un pendiente", usá add_task. Si menciona un proyecto, primero usá list_projects para ubicarlo; si no existe, preguntá antes de crearlo.
Escribí títulos cortos y accionables y poné el contexto y los links en notes. Prioridad por defecto: media.`;

type RpcMessage = { jsonrpc: "2.0"; id?: string | number | null; method?: string; params?: Record<string, unknown> };

function authorized(secret: string): boolean {
  const expected = process.env.MCP_SECRET;
  if (!expected || expected.length < 16) return false;
  const a = Buffer.from(secret);
  const b = Buffer.from(expected);
  return a.length === b.length && timingSafeEqual(a, b);
}

function result(id: RpcMessage["id"], value: unknown) {
  return { jsonrpc: "2.0", id, result: value };
}

function rpcError(id: RpcMessage["id"], code: number, message: string) {
  return { jsonrpc: "2.0", id: id ?? null, error: { code, message } };
}

async function handle(msg: RpcMessage) {
  const id = msg.id;
  switch (msg.method) {
    case "initialize": {
      const requested = String(msg.params?.protocolVersion ?? "");
      return result(id, {
        protocolVersion: SUPPORTED_VERSIONS.includes(requested) ? requested : SUPPORTED_VERSIONS[0],
        capabilities: { tools: { listChanged: false } },
        serverInfo: { name: "pendientes", version: "0.1.0" },
        instructions: INSTRUCTIONS,
      });
    }
    case "ping":
      return result(id, {});
    case "tools/list":
      return result(id, { tools: TOOLS });
    case "tools/call": {
      const name = String(msg.params?.name ?? "");
      const args = (msg.params?.arguments ?? {}) as Record<string, unknown>;
      try {
        const out = await callTool(name, args);
        return result(id, { content: [{ type: "text", text: JSON.stringify(out, null, 2) }] });
      } catch (e) {
        const text = e instanceof ToolError ? e.message : "Error interno del servidor.";
        if (!(e instanceof ToolError)) console.error(e);
        return result(id, { content: [{ type: "text", text }], isError: true });
      }
    }
    case "resources/list":
      return result(id, { resources: [] });
    case "prompts/list":
      return result(id, { prompts: [] });
    default:
      return rpcError(id, -32601, `Método no soportado: ${msg.method}`);
  }
}

export async function POST(req: Request, ctx: { params: Promise<{ secret: string }> }) {
  const { secret } = await ctx.params;
  if (!authorized(secret)) return new Response("Not found", { status: 404 });

  let body: RpcMessage | RpcMessage[];
  try {
    body = await req.json();
  } catch {
    return Response.json(rpcError(null, -32700, "JSON inválido"), { status: 400 });
  }

  const messages = Array.isArray(body) ? body : [body];
  const responses = [];
  for (const m of messages) {
    // Las notificaciones (sin id) no llevan respuesta.
    if (m.id === undefined || m.id === null) continue;
    responses.push(await handle(m));
  }
  if (!responses.length) return new Response(null, { status: 202 });
  return Response.json(Array.isArray(body) ? responses : responses[0]);
}

export async function GET(_req: Request, ctx: { params: Promise<{ secret: string }> }) {
  const { secret } = await ctx.params;
  if (!authorized(secret)) return new Response("Not found", { status: 404 });
  // Sin stream SSE: el servidor es sin estado.
  return new Response("Method Not Allowed", { status: 405, headers: { Allow: "POST" } });
}

export async function DELETE() {
  return new Response(null, { status: 405 });
}
