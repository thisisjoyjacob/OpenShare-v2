# Graph Report - OpenShare-v2  (2026-06-03)

## Corpus Check
- 41 files · ~14,395 words
- Verdict: corpus is large enough that graph structure adds value.

## Summary
- 246 nodes · 410 edges · 18 communities (16 shown, 2 thin omitted)
- Extraction: 100% EXTRACTED · 0% INFERRED · 0% AMBIGUOUS
- Token cost: 0 input · 0 output

## Graph Freshness
- Built from commit: `8a0a9c75`
- Run `git rev-parse HEAD` and compare to check if the graph is stale.
- Run `graphify update .` after code changes (no API cost).

## Community Hubs (Navigation)
- [[_COMMUNITY_Community 0|Community 0]]
- [[_COMMUNITY_Community 1|Community 1]]
- [[_COMMUNITY_Community 2|Community 2]]
- [[_COMMUNITY_Community 3|Community 3]]
- [[_COMMUNITY_Community 4|Community 4]]
- [[_COMMUNITY_Community 5|Community 5]]
- [[_COMMUNITY_Community 6|Community 6]]
- [[_COMMUNITY_Community 7|Community 7]]
- [[_COMMUNITY_Community 8|Community 8]]
- [[_COMMUNITY_Community 10|Community 10]]
- [[_COMMUNITY_Community 11|Community 11]]
- [[_COMMUNITY_Community 12|Community 12]]
- [[_COMMUNITY_Community 13|Community 13]]
- [[_COMMUNITY_Community 14|Community 14]]
- [[_COMMUNITY_Community 15|Community 15]]
- [[_COMMUNITY_Community 16|Community 16]]

## God Nodes (most connected - your core abstractions)
1. `handleUpload()` - 18 edges
2. `compilerOptions` - 15 edges
3. `Production deployment — Cloudflare setup checklist` - 14 edges
4. `looksLikeId()` - 13 edges
5. `Openshare v2 — `freeshare.biz`` - 13 edges
6. `/autoplan Review — freeshare.biz` - 11 edges
7. `scripts` - 10 edges
8. `Bindings` - 10 edges
9. `handleLanding()` - 9 edges
10. `handleAdminDashboard()` - 8 edges

## Surprising Connections (you probably didn't know these)
- `seed()` --calls--> `insertFile()`  [EXTRACTED]
  tests/integration/cron.test.ts → src/lib/db.ts
- `isAdminAuthed()` --calls--> `parseCookie()`  [EXTRACTED]
  src/handlers/admin.ts → src/lib/cookies.ts
- `isAdminAuthed()` --calls--> `verifyUnlockToken()`  [EXTRACTED]
  src/handlers/admin.ts → src/lib/crypto.ts
- `handleAdminLogin()` --calls--> `signUnlockToken()`  [EXTRACTED]
  src/handlers/admin.ts → src/lib/crypto.ts
- `userHasUnlock()` --calls--> `verifyUnlockToken()`  [EXTRACTED]
  src/handlers/download.ts → src/lib/crypto.ts

## Import Cycles
- None detected.

## Communities (18 total, 2 thin omitted)

### Community 0 - "Community 0"
Cohesion: 0.18
Nodes (18): Ctx, handleUpload(), isAdmin(), getStorageBytesByIP(), getTotalStorageBytes(), generateFileId(), generateOwnerToken(), isReservedFilename() (+10 more)

### Community 1 - "Community 1"
Cohesion: 0.13
Nodes (21): baseCSS(), Ctx, escapeHtml(), formatBytes(), handleDownload(), handleLanding(), renderLanding(), renderNotFound() (+13 more)

### Community 2 - "Community 2"
Cohesion: 0.09
Nodes (32): runBackup(), TABLES, runCleanup(), Ctx, formatBytes(), handleAdminDashboard(), handleAdminFiles(), handleAdminForceDelete() (+24 more)

### Community 3 - "Community 3"
Cohesion: 0.08
Nodes (23): dependencies, hono, description, devDependencies, @cloudflare/vitest-pool-workers, @cloudflare/workers-types, typescript, vitest (+15 more)

### Community 4 - "Community 4"
Cohesion: 0.09
Nodes (21): 10. Configure Email Routing for `abuse@`, 11. Configure rate limiting, 12. Configure monitoring, 13. Cron Trigger, 1. Cloudflare account + Wrangler CLI, 2. Register the domain, 3. Create R2 bucket, 4. Create D1 database (+13 more)

### Community 5 - "Community 5"
Cohesion: 0.25
Nodes (7): Cleanup, Confirmed bugs (from review — fix before or shortly after launch), Design polish, Future features, Scaling (revisit when traffic grows), Tests (highest leverage — see test plan artifact), TODOS — freeshare.biz

### Community 6 - "Community 6"
Cohesion: 0.12
Nodes (16): compilerOptions, esModuleInterop, isolatedModules, jsx, jsxImportSource, lib, module, moduleResolution (+8 more)

### Community 7 - "Community 7"
Cohesion: 0.31
Nodes (12): Ctx, extractPassword(), handleUnlock(), bytesToHex(), hashPassword(), hexToBytes(), hmac(), pbkdf2() (+4 more)

### Community 8 - "Community 8"
Cohesion: 0.08
Nodes (24): API surface, Architecture, /autoplan Review — freeshare.biz, CEO Review (Strategy & Scope) — SELECTIVE EXPANSION, Completion Summary, Cost projection (monthly, light traffic), ⚠ Critical constraint: Workers request body size, Critical implementation details (+16 more)

### Community 10 - "Community 10"
Cohesion: 0.57
Nodes (4): Ctx, handleReport(), getClientIP(), hashIP()

### Community 11 - "Community 11"
Cohesion: 0.29
Nodes (6): args, command, env, type, mcpServers, code-review-graph

### Community 12 - "Community 12"
Cohesion: 0.40
Nodes (4): Key Tools, MCP Tools: code-review-graph, When to use graph tools FIRST, Workflow

### Community 13 - "Community 13"
Cohesion: 0.40
Nodes (4): Key Tools, MCP Tools: code-review-graph, When to use graph tools FIRST, Workflow

### Community 14 - "Community 14"
Cohesion: 0.40
Nodes (4): Key Tools, MCP Tools: code-review-graph, When to use graph tools FIRST, Workflow

## Knowledge Gaps
- **112 isolated node(s):** `code-review-graph`, `code-review-graph`, `command`, `args`, `type` (+107 more)
  These have ≤1 connection - possible missing edges or undocumented components.
- **2 thin communities (<3 nodes) omitted from report** — run `graphify query` to explore isolated nodes.

## Suggested Questions
_Questions this graph is uniquely positioned to answer:_

- **Why does `handleUpload()` connect `Community 0` to `Community 1`, `Community 10`, `Community 2`, `Community 7`?**
  _High betweenness centrality (0.014) - this node is a cross-community bridge._
- **Why does `Bindings` connect `Community 2` to `Community 0`, `Community 1`, `Community 10`, `Community 7`?**
  _High betweenness centrality (0.013) - this node is a cross-community bridge._
- **Why does `looksLikeId()` connect `Community 2` to `Community 0`, `Community 1`, `Community 10`, `Community 7`?**
  _High betweenness centrality (0.009) - this node is a cross-community bridge._
- **What connects `code-review-graph`, `code-review-graph`, `command` to the rest of the system?**
  _112 weakly-connected nodes found - possible documentation gaps or missing edges._
- **Should `Community 1` be split into smaller, more focused modules?**
  _Cohesion score 0.12873563218390804 - nodes in this community are weakly interconnected._
- **Should `Community 2` be split into smaller, more focused modules?**
  _Cohesion score 0.08943089430894309 - nodes in this community are weakly interconnected._
- **Should `Community 3` be split into smaller, more focused modules?**
  _Cohesion score 0.08333333333333333 - nodes in this community are weakly interconnected._