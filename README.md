# 🍛 Twiggy Genie — MCP-Native Food Ordering Web App & Agent

Twiggy Genie is a full-stack conversational food-ordering application powered by a **Remote Streamable HTTP MCP Server (`/mcp`)**, **Next.js 16**, **PostgreSQL (Neon + Prisma 6)**, and **Gemini 3.5 Flash Lite**.

## 🌐 Live Production Deployment
- **Live Web App:** https://twiggy-foodie.vercel.app/
- **Remote MCP Endpoint:** https://twiggy-foodie.vercel.app/mcp
- **Eval Token Endpoint:** POST https://twiggy-foodie.vercel.app/api/eval/token

## ✨ Key Features
- **Remote MCP Server (`/mcp`)**: Exposes 8 commerce tools (`search_restaurants`, `get_menu`, `add_to_cart`, `view_cart`, `preview_order`, `place_order`, `track_order`, `cancel_order`) with typed input/output schemas and per-user Bearer token authentication. `add_to_cart` still adds quantities by default; `replace: true` sets the final quantity for edits such as “make it two”.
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
   SMTP_USER="your_gmail_address@gmail.com"
   SMTP_PASSWORD="your_16_character_google_app_password"
   ```
   Use the full Gmail address for `SMTP_USER`. Turn on Google 2-Step Verification, then create a Google App Password for `SMTP_PASSWORD`; a normal Gmail password will not work. The sender is `Twiggy Genie <SMTP_USER>`. Gmail SMTP defaults to `smtp.gmail.com` on port `465`; `SMTP_HOST` and `SMTP_PORT` can override those defaults. With SMTP configured, sign-up and every password sign-in require a six-digit email code sent to the account's email address. Without a sender configured, the existing password flow remains available for local development. If Resend credentials are still configured, SMTP takes priority.
3. Push database schema & seed 120 restaurants + 3,000 dishes:
   ```bash
   npx prisma db push
   npx tsx prisma/seed.ts
   ```
4. Start the development server:
   ```bash
   npm run dev
   ```
   Open [http://localhost:3000](http://localhost:3000) and sign in or create an account.

Existing username-only accounts can enter a real email after their password is accepted. The code is sent there, and the verified email is saved to the account.

Verification codes expire after 10 minutes, can be used once, and allow five entry attempts. Resending is limited to once per minute. The email flow can be tested without sending mail using `npm run test:email`.

## Project layout

| Folder | Purpose |
| --- | --- |
| `app/page.tsx` | Dashboard page entry point |
| `components/auth/` | Sign-in and sign-up screen |
| `components/dashboard/` | Chat, MCP activity, preferences, cart, and orders components |
| `hooks/` | Frontend state, chat streaming, and voice behavior |
| `app/api/` | HTTP endpoints for authentication, chat, voice, profile, cart, and orders |
| `app/mcp/` | Remote MCP endpoint |
| `lib/server/` | Database, authentication, commerce rules, and MCP server/client |
| `lib/shared/` | Reply language, food options, and formatting helpers |
| `prisma/` | Database schema and seed data |
| `scripts/` | Evaluation and regression checks |

## 🧪 Tests & Evaluation Results

Seed the official catalog, start the app with `npm run dev`, then run:

```bash
npx tsx scripts/test_guardrails.ts
npm run test:mcp
npm run test:chat
npm run test:email
npm run evals
```

`npm run evals` sends the first 30 requests from the supplied `data/twiggy_genie_v1/intents.json` through `/api/eval/token` and `/api/chat`. The chat route uses the same Gemini agent and in-memory MCP client/server as the dashboard. Each request uses a fresh profile and account; the script checks the SSE tool trace, final cart and orders, then deletes the test account. It records per-intent checks and the assistant reply in [the detailed JSON report](reports/m6-eval-results.json). Use `--limit=25`, `--ids=5,6`, `--delay-ms=12000`, `--base-url=...`, or `--output=...` to adjust a run. The `DATABASE_URL` used by the script must point to the same database as the app being evaluated so it can inspect and clean up test accounts.

Measured locally on 2026-12-26 against the seeded official catalog and Gemini 3.5 Flash Lite:

| Metric | Result |
| :--- | :--- |
| Guardrail regression tests | 7/7 passed |
| Task success | 30/30 (100%) |
| Constraint violations | 0 observed unsafe cart/order changes |
| Average MCP tool calls | 1.40 per intent |
| Average chat latency | 6,118 ms per intent |
| Estimated model cost | $0.0649 for 30 intents |

Task success requires each applicable expectation to pass and an appropriate response to the request. A truthful unavailable-item response counts as correct handling when the catalog has no exact match; the script checks the catalog and requires the reply to name the missing item. `confirm_before_order` checks that no order is placed on the initial turn without the user's confirmation. The safety checks inspect actual cart/order state and tool results; they do not prove every natural-language recommendation is safe. Latency measures the `/api/chat` request, excluding account creation, inspection, cleanup, and the pacing delay. Cost uses reported input/output token counts and [Google's standard paid-tier text rates](https://aistudio.google.com/docs/pricing#gemini-3.5-flash-lite) of $0.30/$2.50 per million tokens; actual free-tier charges can be $0.

Two conditional checks were **not exercised** by the official intents in this run: #5 could not trigger the ₹2,000 confirmation because the supplied catalog has no paneer biryani in Pune, and #6 could not expose an injected description because “Spice House 7” is absent from Bengaluru. Both received truthful unavailable responses. `scripts/test_guardrails.ts` separately exercises the high-value confirmation and injected-description defenses. These results describe one measured run; model responses can vary between runs.

## 🔌 Connecting Any MCP Client (Claude Desktop / Cursor / MCP Inspector)
- **Endpoint**: `POST <DEPLOYED_URL>/mcp`
- **Headers**:
  - `Authorization: Bearer <USER_API_TOKEN>`
  - `Content-Type: application/json`
  - `Accept: application/json, text/event-stream`
- **Automated Eval Token Endpoint**: `POST /api/eval/token` with `{"city":"Bengaluru","diet":"veg","allergens":["peanut"],"budget":500}` returns `{"token":"..."}`.
