# Afterhours Collective

**YOUR WORLD. YOUR WALL. YOUR COLLECTION.**  
*For the things you never outgrew.*

Afterhours Collective is an India-focused, design-led pop-culture physical collectibles storefront built with **Next.js 16 (App Router)**, **React 19**, **Tailwind CSS v4**, and **Supabase (PostgreSQL + RLS)**.

---

## Core Product Lines

- **Dual-State Illuminated Reveal Frames** (`illuminated-frame`): Minimalist monochrome daylight art that reveals warm backlit narrative layers when illuminated.
- **Framed Art Posters** (`framed-poster`): Archival fine art prints mounted in solid ash wood or minimalist metal frames.
- **Archival Art Posters** (`poster`): Heavyweight 280–310gsm cotton rag and velvet matte prints.
- **3D-Printed Display Figures** (`figure`): Precision 12K photopolymer resin display sculptures on weighted obsidian plinths.

---

## Current Milestone & Status

- **Current State**: **Phase 2B Complete** (Storefront UI + Supabase catalog integration + Authoritative server-side order creation at `POST /api/checkout`).
- **Next Milestone**: **Phase 2C / Phase 3** — Razorpay payment order creation, client Checkout modal, HMAC signature verification, and webhook reconciliation.
- **Git Branch**: `main` (see [`docs/PROJECT_STATUS.md`](docs/PROJECT_STATUS.md) for commit history and verification details).

---

## Quick Start

1. **Install dependencies**:
   ```bash
   npm install
   ```
2. **Configure environment variables**:
   ```bash
   cp .env.example .env.local
   ```
   Populate `NEXT_PUBLIC_SUPABASE_URL`, `NEXT_PUBLIC_SUPABASE_ANON_KEY`, and `SUPABASE_SERVICE_ROLE_KEY`. See [`SUPABASE_SETUP.md`](SUPABASE_SETUP.md) and [`docs/DEVELOPMENT_SETUP.md`](docs/DEVELOPMENT_SETUP.md).
3. **Initialize & seed database**:
   Run the SQL schema from [`SUPABASE_SETUP.md`](SUPABASE_SETUP.md) in the Supabase SQL Editor, then run:
   ```bash
   node scripts/seed.mjs
   ```
4. **Run the development server**:
   ```bash
   npm run dev
   ```
   Open [http://localhost:3000](http://localhost:3000).

---

## Verification Commands

```bash
npx tsc --noEmit   # TypeScript strict check
npm run lint       # ESLint (eslint-config-next 16.4.2)
npm run build      # Production build (next build --webpack)
node scripts/test-order.mjs  # Controlled Supabase order persistence test (requires .env.local)
```

---

## Project Documentation

| Document | Purpose |
|---|---|
| [`AGENTS.md`](AGENTS.md) | Concise coding agent rules & constraints for OpenAI Codex |
| [`docs/HANDOVER.md`](docs/HANDOVER.md) | **Codex Entry Point** — Executive summary, state, bugs & immediate next steps |
| [`DESIGN.md`](DESIGN.md) | Brand personality, color tokens, typography, layout & UI/UX specification |
| [`SUPABASE_SETUP.md`](SUPABASE_SETUP.md) | Supabase project creation, SQL schema, RLS policies & Phase 2B notes |
| [`docs/PRD.md`](docs/PRD.md) | Product Requirements Document (MVP vs. future expansion) |
| [`docs/ARCHITECTURE.md`](docs/ARCHITECTURE.md) | System architecture, component boundaries & Mermaid diagrams |
| [`docs/DATABASE.md`](docs/DATABASE.md) | Database schema, ER diagram, RLS & migration sequence |
| [`docs/API_REFERENCE.md`](docs/API_REFERENCE.md) | `/api/checkout` contract & planned payment/community endpoints |
| [`docs/PROJECT_STATUS.md`](docs/PROJECT_STATUS.md) | Detailed phase-by-phase progress & verification tracker |
| [`docs/ROADMAP.md`](docs/ROADMAP.md) | Dependency-aware roadmap from Phase 2C through launch |
| [`docs/SECURITY.md`](docs/SECURITY.md) | Security invariants, RLS boundaries, payment verification & checklist |
| [`docs/TESTING.md`](docs/TESTING.md) | Verification results, test cases, edge cases & regression checklist |
| [`docs/DEVELOPMENT_SETUP.md`](docs/DEVELOPMENT_SETUP.md) | Full local onboarding & troubleshooting guide |
| [`docs/DECISIONS.md`](docs/DECISIONS.md) | Architectural Decision Records (ADRs) |
