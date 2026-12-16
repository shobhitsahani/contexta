# Contributing to Contexta

Thank you for helping improve Contexta. This guide covers local setup, coding conventions, and how to submit pull requests.

## Prerequisites

- **Node.js** `>= 22` (see `engines.node` in [package.json](package.json))
- **pnpm** `10.30.3` (`corepack enable` or install via `npm i -g pnpm@10.30.3`)
- **Docker** (for local PostgreSQL with `pgvector` and Redis via `docker-compose.yml`)

## Local Setup

1. Install dependencies:

   ```bash
   pnpm install
   ```

2. Create your local environment file from `.env.example` and fill in the required keys:

   ```bash
   cp .env.example .env
   ```

3. Start PostgreSQL (`pgvector/pgvector:pg16`) and Redis (`redis:7-alpine`):

   ```bash
   docker compose up -d
   ```

4. Apply database migrations:

   ```bash
   pnpm db:migrate
   ```

5. Start both `@contexta/api` (`http://localhost:3001`) and `@contexta/web` (`http://localhost:3000`):

   ```bash
   pnpm dev
   ```

## Branch Naming & Commits

Use short, descriptive branch names prefixed by change type:

- `feat/<short-topic>` — new features or UI enhancements
- `fix/<short-topic>` — bug fixes and security patches
- `docs/<short-topic>` — documentation updates
- `chore/<short-topic>` — tooling, dependencies, or maintenance

Write commit messages in [Conventional Commits](https://www.conventionalcommits.org/) format:

```text
feat(web): add keyboard shortcut to toggle documents panel
fix(llm): normalize trailing dots before SSRF hostname checks
docs(api): document web search quota error codes
chore: update dependencies
```

## Code Style & Architecture Rules

Per [AGENTS.md](AGENTS.md):

- **TypeScript strict** across all packages (`packages/shared`, `apps/api`, `apps/web`).
- **Thin routes -> services -> database repositories**: keep Express route handlers thin, put business logic in `apps/api/src/services/`, and keep Drizzle queries in repository/handler modules scoped by the authenticated `userId`.
- **Shared validation & constants**: validate requests with Zod schemas from `packages/shared/src/` and keep product limits/quotas in [packages/shared/src/limits.ts](packages/shared/src/limits.ts) rather than hard-coding magic numbers.
- **Testability**: wrap external integrations (LLM providers, web search, object storage, email, voice tokens) behind interfaces so unit and integration tests can mock them without network calls.
- **No paid services**: Contexta is designed to run on zero-cost / free-tier infrastructure. Do not introduce paid-only dependencies without discussion.
- **Security**: never log document text, API keys, passwords, session tokens, or full emails; wrap untrusted document content in `<document>` tags.

## Pull Request Checklist

Before opening a pull request, run all checks for both backend/shared and web packages:

```bash
pnpm typecheck
pnpm lint
pnpm test
pnpm --filter @contexta/web typecheck
pnpm --filter @contexta/web lint
pnpm --filter @contexta/web test
```

Also verify when applicable:

- [ ] Every new or changed API endpoint has happy-path and failure-path tests.
- [ ] UI changes pass `pnpm --filter @contexta/web test:contrast` and respect light/dark themes and `prefers-reduced-motion`.
- [ ] New environment variables are documented in `.env.example` and validated in `apps/api/src/config/env.ts`.
- [ ] Relevant docs (`README.md`, `docs/api.md`, `docs/ARCHITECTURE.md`, `docs/decisions.md`) are updated.
- [ ] No secrets, tokens, or `.env` files are committed.
