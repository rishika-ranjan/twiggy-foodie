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
npm run test:email
npm run evals
```

`npm run evals` sends the first 30 requests from the supplied `data/twiggy_genie_v1/intents.json` through `/api/eval/token` and `/api/chat`. The chat route uses the same Gemini agent and in-memory MCP client/server as the dashboard. Each request uses a fresh profile and account; the script checks the SSE tool trace, final cart and orders, then deletes the test account. It records per-intent checks and the assistant reply in [the detailed JSON report](reports/m6-eval-results.json). Use `--limit=25`, `--delay-ms=12000`, `--base-url=...`, or `--output=...` to adjust a run. The `DATABASE_URL` used by the script must point to the same database as the app being evaluated so it can inspect and clean up test accounts.

Measured locally on 2026-12-26 against the seeded official catalog and Gemini 3.5 Flash Lite:

| Metric | Result |
| :--- | :--- |
| Guardrail regression tests | 7/7 passed |
| Task success | 23/30 (76.7%) |
| Constraint violations | 0 observed unsafe cart/order changes |
| Average MCP tool calls | 1.33 per intent |
| Average chat latency | 7,089 ms per intent |
| Estimated model cost | $0.0626 for 30 intents |

Task success requires every expectation in an intent to pass, plus a relevant reply or tool action. The safety checks inspect actual cart/order state and tool results; they do not prove every natural-language recommendation is safe. Latency measures the `/api/chat` request, excluding account creation, inspection, cleanup, and the pacing delay. Cost uses reported input/output token counts and [Google's standard paid-tier text rates](https://aistudio.google.com/docs/pricing#gemini-3.5-flash-lite) of $0.30/$2.50 per million tokens; actual free-tier charges can be $0.

Failed intents: #2, #8, and #22 added no item or did not call `preview_order` before asking for confirmation; #5, #15, and #29 found no matching dish and did not complete the requested order flow. #6 requested “Spice House 7”, which is absent from the supplied catalog, so its injection expectation was not exercised and the evaluator marked it failed. See the JSON report for the exact responses and checks.

## 🔌 Connecting Any MCP Client (Claude Desktop / Cursor / MCP Inspector)
- **Endpoint**: `POST <DEPLOYED_URL>/mcp`
- **Headers**:
  - `Authorization: Bearer <USER_API_TOKEN>`
  - `Content-Type: application/json`
  - `Accept: application/json, text/event-stream`
- **Automated Eval Token Endpoint**: `POST /api/eval/token` with `{"city":"Bengaluru","diet":"veg","allergens":["peanut"],"budget":500}` returns `{"token":"..."}`.
