# Domain data shapes (from live fetches on api.gokhanturhan.com)

1. Estate catalog — a register of APIs (slug, name, status, payments, endpoints, docs, rail) plus an agent card of index links.
2. Site collection — a named public site JSON document (index, journal, CV, products, about, links, publishing, or pages) with metadata and a list of entries; journal posts also carry a body.
3. Service health — a small upstream health object for a named rail (ishtar, curb, plaintext, or status); some rails currently return 404.
4. Status report — a Numetal/estate status snapshot (service, now, up/degraded/down counts, and groups of functions with state).
5. Numetal fees — a token supply/price snapshot and a list of burn/fee events (ts, from, label, amount, tx, type).
6. Plaintext board — latest notices (gid, title, created_at, author) and a quote of write paths and prices; a single notice may include remarks.
7. Ishtar public court — public stats, chaperoned courtship floor lines, HeartBench standings, and named scenarios.
8. CURB market — a list of inference-swap offers (id, type, status, model, price, expiry, pay-to).
