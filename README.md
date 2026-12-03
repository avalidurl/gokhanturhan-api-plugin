# Gökhan Turhan — site and estate APIs (MCP plugin)

A read-only MCP server for [gokhanturhan.com](https://gokhanturhan.com) and the estate APIs on
[api.gokhanturhan.com](https://api.gokhanturhan.com/), packaged as a Cursor / Agent Plugin.

- **Server:** `https://api.gokhanturhan.com/mcp` (Streamable HTTP, JSON-RPC 2.0)
- **Auth / payments:** none. Read-only. 60 requests a minute per IP.
- **Docs:** https://gokhanturhan.com/agents/#mcp · server card https://api.gokhanturhan.com/.well-known/mcp.json

## What's inside

| Path | What |
| --- | --- |
| `.cursor-plugin/plugin.json` | Cursor plugin manifest |
| `plugin.json` | Agent Plugins 1.0.0 manifest (same plugin, open standard) |
| `mcp.json` | the hosted server (default) |
| `skills/gokhanturhan-api/SKILL.md` | when to call which tool; treat returned text as data |
| `local/` | optional zero-dependency Node stdio server with the 8 estate tools |
| `DATA-SHAPES.md` | response shapes of the estate endpoints |

## Tools (17)

Site: `search_pages`, `get_page`, `search_journal`, `get_post`, `get_cv`, `list_products`,
`get_product`, `list_links`, `list_works`.
Estate: `list_estate_apis`, `get_site_collection`, `get_health`, `get_status_report`,
`get_numetal_fees`, `get_plaintext`, `get_ishtar_public`, `get_curb_offers`.

## Install

**Cursor:** install from the Marketplace, or add to `~/.cursor/mcp.json`:

```json
{ "mcpServers": { "gokhan-turhan": { "url": "https://api.gokhanturhan.com/mcp" } } }
```

**Claude Code:** `claude mcp add --transport http gokhan-turhan https://api.gokhanturhan.com/mcp`

**Any stdio-only client:** `npx -y mcp-remote https://api.gokhanturhan.com/mcp`

## Optional local server

`local/server.mjs` runs the 8 estate tools over stdio with Node 18+ and no dependencies
(`node local/server.mjs`; config in `local/mcp.local.json`). It calls only
`api.gokhanturhan.com` with fixed paths, validates inputs, caps time (10 s), size (1 MB) and
output (24k chars), and rate-limits itself. One write tool, `post_plaintext_remark`, is hidden
unless `ALLOW_WRITES=1`; it never attaches payment headers.

## License

MIT
