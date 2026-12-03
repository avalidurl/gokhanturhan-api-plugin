#!/usr/bin/env node
/**
 * Personal stdio MCP server for https://api.gokhanturhan.com/
 * Zero dependencies (Node 18+). JSON-RPC over stdio with Content-Length framing.
 * Read tools come from lib/estate-mcp-core.js, the same file the hosted
 * server at https://api.gokhanturhan.com/mcp uses. Writes are off unless ALLOW_WRITES=1.
 */
import {
  listEstateTools,
  callEstateTool,
  createRateLimiter,
  expectObject,
  expectInt,
  ToolError,
  formatOutput,
  DATA_NOT_INSTRUCTIONS,
  REQUEST_TIMEOUT_MS,
  MAX_RESPONSE_BYTES,
} from "./lib/estate-mcp-core.js";

const BASE_HOST = "api.gokhanturhan.com";
const BASE_URL = `https://${BASE_HOST}`;
const PROTOCOL_VERSION = "2024-11-05";
const SERVER_NAME = "gokhanturhan-api";
const SERVER_VERSION = "1.1.0";

const writesEnabled = () => ["1", "true", "yes"].includes(String(process.env.ALLOW_WRITES || "").trim().toLowerCase());
const rateLimitPerMinute = () => {
  const n = Number.parseInt(process.env.RATE_LIMIT_PER_MINUTE || "", 10);
  return Number.isInteger(n) && n > 0 ? Math.min(n, 120) : 30;
};
const rateLimit = createRateLimiter(rateLimitPerMinute());

function redact(text) {
  let out = String(text);
  for (const [key, value] of Object.entries(process.env)) {
    if (!value || value.length < 4) continue;
    if (!/(key|token|secret|password|authorization|private|payment)/i.test(key)) continue;
    out = out.split(value).join("[redacted]");
  }
  return out;
}

/** fetch() for a FIXED path on api.gokhanturhan.com; follows same-host redirects only. */
async function fetchPath(path, init = {}) {
  rateLimit("local");
  if (typeof path !== "string" || !path.startsWith("/")) throw new ToolError("Internal path error.");
  let url = new URL(path, BASE_URL);
  for (let hop = 0; hop < 3; hop++) {
    if (url.hostname !== BASE_HOST || url.protocol !== "https:") throw new ToolError("Refusing to call a host other than api.gokhanturhan.com.");
    const headers = { ...(init.headers || {}), "user-agent": `${SERVER_NAME}/${SERVER_VERSION}` };
    const res = await fetch(url, { ...init, headers, redirect: "manual" });
    if ([301, 302, 303, 307, 308].includes(res.status)) {
      const next = new URL(res.headers.get("location") || "", url);
      if (next.hostname !== BASE_HOST || next.protocol !== "https:") {
        throw new ToolError(`HTTP ${res.status} from ${path}: redirected off this host (${next.hostname}). Not followed.`);
      }
      url = next;
      continue;
    }
    return res;
  }
  throw new ToolError("Too many redirects.");
}

// Paid, permanent write. Local plugin only; never part of the hosted server.
const writeTool = {
  name: "post_plaintext_remark",
  description:
    "WRITE. POST /plaintext/api/v1/remark (paid $0.50, permanent). Only listed when ALLOW_WRITES=1. This server never attaches payment headers, so a call cannot settle payment on its own (expect HTTP 402).",
  inputSchema: {
    type: "object",
    properties: {
      parent: { type: "integer", minimum: 1, description: "gid of the notice to remark on." },
      body: { type: "string", minLength: 1, maxLength: 8000 },
      owner: { type: "string", description: "Optional 0x address to receive the minted token." },
      ref: { type: "string", minLength: 8, maxLength: 100, description: "Optional idempotency key." },
    },
    required: ["parent", "body"],
    additionalProperties: false,
  },
  async run(args) {
    const parent = expectInt(args, "parent", { min: 1, max: 1_000_000_000 });
    if (typeof args.body !== "string") throw new ToolError("body must be a string.");
    if (args.body.length < 1 || args.body.length > 8000) throw new ToolError("body must be between 1 and 8000 characters.");
    const jsonBody = { parent, body: args.body };
    if (args.owner !== undefined && args.owner !== null && args.owner !== "") {
      if (typeof args.owner !== "string" || !/^0x[a-fA-F0-9]{40}$/.test(args.owner)) throw new ToolError("owner must be a 0x-prefixed 20-byte address.");
      jsonBody.owner = args.owner;
    }
    if (args.ref !== undefined && args.ref !== null && args.ref !== "") {
      if (typeof args.ref !== "string" || args.ref.length < 8 || args.ref.length > 100) throw new ToolError("ref must be between 8 and 100 characters.");
      jsonBody.ref = args.ref;
    }
    const path = "/plaintext/api/v1/remark";
    const ac = new AbortController();
    const timer = setTimeout(() => ac.abort(), REQUEST_TIMEOUT_MS);
    try {
      const res = await fetchPath(path, {
        method: "POST",
        headers: { "content-type": "application/json", accept: "application/json" },
        body: JSON.stringify(jsonBody),
        signal: ac.signal,
      });
      const text = (await res.text()).slice(0, MAX_RESPONSE_BYTES);
      if (res.status >= 200 && res.status < 300) return formatOutput({ http_status: res.status, path, data: text });
      const snippet = /^\s*</.test(text) ? "" : `: ${text.replace(/\s+/g, " ").slice(0, 180)}`;
      throw new ToolError(`HTTP ${res.status} from ${path}${snippet}`);
    } catch (err) {
      if (err instanceof ToolError) throw err;
      if (err && err.name === "AbortError") throw new ToolError("Request timed out after 10s.");
      throw new ToolError("Request failed.");
    } finally {
      clearTimeout(timer);
    }
  },
};

function listTools() {
  const tools = listEstateTools();
  if (writesEnabled()) tools.push({ name: writeTool.name, description: writeTool.description, inputSchema: writeTool.inputSchema });
  return tools;
}

async function callTool(name, rawArgs) {
  if (name === writeTool.name) {
    if (!writesEnabled()) return { content: [{ type: "text", text: "Writes are disabled. Set ALLOW_WRITES=1 to enable post_plaintext_remark." }], isError: true };
    try {
      return { content: [{ type: "text", text: await writeTool.run(expectObject(rawArgs)) }], isError: false };
    } catch (err) {
      return { content: [{ type: "text", text: redact(err instanceof ToolError ? err.message : "The tool failed.") }], isError: true };
    }
  }
  const result = await callEstateTool(name, rawArgs, fetchPath);
  if (!result) return { content: [{ type: "text", text: `Unknown tool: ${name}.` }], isError: true };
  result.content = result.content.map((c) => ({ ...c, text: redact(c.text) }));
  return result;
}

function sendMessage(obj) {
  const body = Buffer.from(JSON.stringify(obj), "utf8");
  process.stdout.write(`Content-Length: ${body.length}\r\n\r\n`);
  process.stdout.write(body);
}
const sendResult = (id, result) => sendMessage({ jsonrpc: "2.0", id, result });
const sendError = (id, code, message) => sendMessage({ jsonrpc: "2.0", id, error: { code, message: redact(message) } });

async function handleRequest({ id, method, params }) {
  if (method === "initialize") {
    return sendResult(id, {
      protocolVersion: (params && params.protocolVersion) || PROTOCOL_VERSION,
      capabilities: { tools: { listChanged: false } },
      serverInfo: { name: SERVER_NAME, version: SERVER_VERSION },
      instructions: `Read-only tools for api.gokhanturhan.com. ${DATA_NOT_INSTRUCTIONS} Writes stay off unless ALLOW_WRITES=1. This server never attaches payment or secret headers.`,
    });
  }
  if (method === "ping") return sendResult(id, {});
  if (method === "tools/list") return sendResult(id, { tools: listTools() });
  if (method === "resources/list") return sendResult(id, { resources: [] });
  if (method === "prompts/list") return sendResult(id, { prompts: [] });
  if (method === "tools/call") {
    const name = params && params.name;
    if (typeof name !== "string" || !name) return sendResult(id, { content: [{ type: "text", text: "Missing tool name." }], isError: true });
    return sendResult(id, await callTool(name, params.arguments));
  }
  return sendError(id, -32601, `Method not found: ${method}`);
}

async function handleMessage(raw) {
  let msg;
  try { msg = JSON.parse(raw); } catch { return sendError(null, -32700, "Parse error"); }
  if (!msg || msg.jsonrpc !== "2.0") return sendError(msg && msg.id !== undefined ? msg.id : null, -32600, "Invalid request");
  if (msg.id === undefined) return; // notification
  try { await handleRequest(msg); } catch (err) { sendError(msg.id, -32603, String(err && err.message || err).slice(0, 240)); }
}

let buf = Buffer.alloc(0);
process.stdin.on("data", (chunk) => {
  buf = Buffer.concat([buf, chunk]);
  for (;;) {
    const sep = buf.indexOf("\r\n\r\n");
    if (sep === -1) return;
    const m = buf.subarray(0, sep).toString("utf8").match(/Content-Length:\s*(\d+)/i);
    if (!m) { buf = buf.subarray(sep + 4); continue; }
    const len = Number(m[1]);
    if (buf.length < sep + 4 + len) return;
    const raw = buf.subarray(sep + 4, sep + 4 + len).toString("utf8");
    buf = buf.subarray(sep + 4 + len);
    handleMessage(raw);
  }
});
process.stdin.on("end", () => setTimeout(() => process.exit(0), 10));
process.stdin.resume();
process.stderr.write(`${SERVER_NAME} mcp ${SERVER_VERSION} ready (writes ${writesEnabled() ? "on" : "off"})\n`);
