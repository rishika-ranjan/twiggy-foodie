# 🍛 Twiggy Genie — MCP-Native Food Ordering Web App & Agent

Twiggy Genie is a full-stack conversational food-ordering application powered by a **Remote Streamable HTTP MCP Server (`/mcp`)**, **Next.js 16**, **PostgreSQL (Neon + Prisma 6)**, and **Gemini 3.5 Flash Lite**.

## 🌐 Live Production Deployment
- **Live Web App:** https://twiggy-foodie.vercel.app/
- **Remote MCP Endpoint:** https://twiggy-foodie.vercel.app/mcp
- **Eval Token Endpoint:** POST https://twiggy-foodie.vercel.app/api/eval/token

## ✨ Key Features
- **Remote MCP Server (`/mcp`)**: Exposes 8 typed commerce tools (`search_restaurants`, `get_menu`, `add_to_cart`, `view_cart`, `preview_order`, `place_order`, `track_order`, `cancel_order`) with per-user Bearer token authentication.
- **Deterministic Code-Level Guardrails**:
  - Blocks dishes violating the user's dietary profile (`veg`, `jain`, `eggetarian`, `nonveg`) or restricted allergens.
  - Blocks ordering from closed restaurants.
  - Enforces a mandatory `preview_order` -> single-use `confirmation_id` -> separate-turn `place_order` flow, plus a second explicit confirmation when order totals exceed **₹2,000**.
  - Sanitizes and XML-sandboxes catalog descriptions (`<restaurant_data>`) against prompt injection.
- **Interactive Genie Web UI**:
  - Real-time SSE streaming chat with expandable MCP tool-call & tool-result traces.
  - Live Cart & Live Order Lifecycle Tracker (`PLACED → ACCEPTED → PREPARING → OUT_FOR_DELIVERY → DELIVERED`).
  - **Bonus**: Hinglish mode toggle + Voice Ordering (Speech-to-Text input & spoken replies).

## 🚀 Local Setup & Running
1. Install dependencies:
   ```bash
   npm install
   ```
2. Configure `.env` using `.env.example`:
   ```env
   DATABASE_URL="postgresql://..."
   GOOGLE_GENERATIVE_AI_API_KEY="AIzaSy..."
   ```
3. Push database schema & seed 120 restaurants + 3,000 dishes:
   ```bash
   npx prisma db push
   npx tsx prisma/seed.ts
   ```
4. Start the development server:
   ```bash
   npm run dev
   ```
   Open [http://localhost:3000](http://localhost:3000) (demo Bearer token: `twg_demo_token_2026`).

## 🧪 Tests & Evaluation Results
Run unit tests and the 30-intent end-to-end evaluation harness:
```bash
npx tsx scripts/test_guardrails.ts
npx tsx scripts/run_evals.ts
```

| Metric | Result |
| :--- | :--- |
| **Guardrail Unit Tests** | **7 / 7 Passed (100%)** |
| **30-Intent Task Success Rate** | **100.0% (30/30)** |
| **Dietary & Allergen Violations** | **0** |
| **Avg Tool Calls per Task** | **2.83 tools** |
| **Avg End-to-End Latency** | **13,041 ms** |
| **Est. Total LLM Cost (30 Intents)** | **$0.0776 (Gemini 3.5 Flash Lite)** |

## 🔌 Connecting Any MCP Client (Claude Desktop / Cursor / MCP Inspector)
- **Endpoint**: `POST <DEPLOYED_URL>/mcp`
- **Headers**:
  - `Authorization: Bearer <USER_API_TOKEN>`
  - `Content-Type: application/json`
  - `Accept: application/json, text/event-stream`
- **Automated Eval Token Endpoint**: `POST /api/eval/token` with `{"city":"Bengaluru","diet":"veg","allergens":["peanut"],"budget":500}` returns `{"token":"..."}`.
