# Contributing to MyBookClub

MyBookClub is a self-hosted book club app with Hardcover integration. Read [README.md](README.md) for product behavior and [ROADMAP.md](ROADMAP.md) for milestone criteria and live integration evidence. Follow the existing workspace layout. The current app lives in `apps/web`. Add services or packages when the work needs them.

## Security and data ownership

- Enforce authentication and club membership on the server for every club resource and operation, including direct ID lookups and background jobs. Check the caller's role for administrative actions. Scope queries and writes to the authorized club or user.
- Keep club reading events, votes, and notes local to the club. Club completion applies across that club's lists. Personal reading status belongs to the member, and club activity must never trigger a personal Hardcover write. Share personal status through club views only with member consent.
- Keep credentials, tokens, session data, and private reading data out of commits, logs, fixtures, and client responses. Use environment variables or the deployment secret store for configuration. Store provider credentials with server-side encryption. Use synthetic fixtures in tests.
- Validate inputs at server boundaries, including provider responses. For Hardcover login, verify the issuer and signed identity, validate state and nonce, use PKCE, and link the verified issuer and subject to an internal user ID. Use expiring, single-use invitations.
- Require explicit consent before sharing private Hardcover list contents with a club. Use the authorized connection for each linked list. If access is lost, surface the disconnected state and preserve the last authorized snapshot according to the sharing policy.

## Code and integration

- Keep changes focused. Reuse existing code and conventions where they fit. Use descriptive names, straightforward control flow, and explicit types at application boundaries. Comment on invariants and provider quirks that the code cannot explain.
- Keep dependencies and abstractions proportional to the task. Keep provider-specific requests and mappings together when building the Hardcover adapter. Check the roadmap's live evidence before relying on a provider capability.
- Make imports, refreshes, and outbound jobs safe to retry. Use transactions for related writes and preserve existing data through migrations. Apply source removals only after a complete, successful fetch of all pages. Preserve local edits and club history across refreshes.
- Respect API quotas, paginate collection reads, and use bounded retries with backoff for transient failures. Preserve reading events on status changes. Verify provider behavior with a dedicated test account and get explicit authorization for live writes.

## Workflow and verification

- Check the working tree before editing and preserve unrelated work. Commit only files that belong to the requested change.
- Use the Node.js version pinned in `.nvmrc` and the pnpm version pinned in `package.json`. Install dependencies with `pnpm install --frozen-lockfile`. Use `pnpm dev` for the local app.
- Run the checks relevant to the change. For application changes, use `pnpm lint`, `pnpm type-check`, and `pnpm build`. Cover security and data integrity regressions with focused tests, especially cross-club access, authorization changes, and sync retries. For Markdown-only changes, review links and run `git diff --check`.
- Update the README or roadmap when a change affects setup, product behavior, or verified provider capabilities. Record the conditions and limits of live tests. Report which checks ran and any gaps in verification.
