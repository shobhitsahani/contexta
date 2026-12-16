## Summary

<!-- Describe what this PR changes and why. -->

## Type of Change

- [ ] Bug fix (`fix`)
- [ ] New feature (`feat`)
- [ ] Refactor / chore (`refactor` / `chore`)
- [ ] Documentation (`docs`)

## Linked Issue

<!-- e.g. Closes #123 -->

## Testing Checklist

Run checks locally before requesting review:

- [ ] `pnpm typecheck`
- [ ] `pnpm lint`
- [ ] `pnpm test`
- [ ] `pnpm --filter @contexta/web typecheck`
- [ ] `pnpm --filter @contexta/web lint`
- [ ] `pnpm --filter @contexta/web test`
- [ ] Added or updated unit / integration / E2E tests for changed behavior

## Security & Environment Checklist

- [ ] Queries and mutations are scoped to the authenticated `userId`
- [ ] New API inputs are validated with Zod schemas from `packages/shared`
- [ ] No secrets, tokens, keys, or raw document text are logged or committed
- [ ] Any new environment variables are documented in `.env.example` and `apps/api/src/config/env.ts`
