\# Twiggy Genie — System Architecture



\## 1. High-Level Overview

Twiggy Genie is an MCP-native conversational food-ordering web application built with \*\*Next.js 16\*\*, \*\*Prisma 6 (Neon Postgres)\*\*, \*\*MCP TypeScript SDK (Streamable HTTP)\*\*, and \*\*Vercel AI SDK (`gemini-3.5-flash-lite`)\*\*.



\## 2. Core Layers

1\. \*\*Commerce \& Guardrail Engine (`lib/server/commerce.ts`)\*\*:

&#x20;  - Single source of truth shared by both the REST API routes and the Remote MCP Server.

&#x20;  - Computes dynamic delivery ETAs using Haversine distance (`prep\_minutes + travel\_minutes`).

&#x20;  - Enforces hard code-level guardrails: dietary hierarchy (`jain`, `veg`, `eggetarian`, `nonveg`), normalized allergen blocking, closed-restaurant blocking, single-use expiring `confirmation\_id` tokens (10-min TTL), separate-turn user confirmation enforcement, and two-step approval for orders exceeding ₹2,000.

2\. \*\*Remote Streamable HTTP MCP Server (`app/mcp/route.ts` \& `lib/server/mcp-server.ts`)\*\*:

&#x20;  - Exposes 8 typed MCP tools (`search\_restaurants`, `get\_menu`, `add\_to\_cart`, `view\_cart`, `preview\_order`, `place\_order`, `track\_order`, `cancel\_order`) over Streamable HTTP (`/mcp`).

&#x20;  - Authenticates every request via `Authorization: Bearer <token>` and scopes all queries, carts, and orders strictly to the authenticated user's `userId`.

3\. \*\*Genie Streaming Web Agent (`app/api/chat/route.ts` \& `app/page.tsx`)\*\*:

&#x20;  - Streams assistant text deltas and collapsible MCP tool-call execution traces over Server-Sent Events (SSE).

&#x20;  - Injects past-order preference memory into the system prompt and enforces single clarifying questions for underspecified requests.

&#x20;  - Supports \*\*Hinglish\*\* responses and \*\*Voice Ordering\*\* (Web Speech API STT + TTS).



\## 3. Defense-in-Depth Security (`lib/server/sanitize.ts` \& `lib/server/commerce.ts`)

\- \*\*Prompt Injection Defense\*\*: Restaurant descriptions are stripped of instruction-override patterns and wrapped in `<restaurant\_data>...</restaurant\_data>` XML delimiters.

\- \*\*Code-Enforced Safety\*\*: Even if an LLM attempts to bypass prompt rules, `addToCartSafe` and `placeOrderForUser` reject unsafe dishes, closed restaurants, missing/same-turn confirmation IDs, or unapproved >₹2,000 carts at the database transaction layer.




## 4. Hybrid Semantic RAG (Neon pgvector + gemini-embedding-001)
- Two-Stage Retrieval: searchRestaurantsForUser executes fast deterministic SQL filters first; when keyword matching returns 0 results for vibe-based requests, it embeds the query into a 768-dimensional vector, queries Neon pgvector via cosine similarity, and pipes candidates through the exact same diet, allergen, price, and ETA guardrails.
