# MyBookClub

A self-hosted book club application for progressing through themed reading lists, choosing books by vote, and keeping members' personal reading history in sync with Hardcover.

**Status: development foundation.** The Next.js workspace serves a development landing page. Authentication, Hardcover integration, database services, and club features are planned.

**AI-assisted beta disclaimer.** MyBookClub is under active development with AI assistance. Expect bugs and changes during the beta.

Repository: [JValentine9/MyBookClub](https://github.com/JValentine9/MyBookClub) · Implementation plan: [ROADMAP.md](ROADMAP.md)

## Why MyBookClub?

A club might maintain a Cosmere list, an author list, and a science-fiction list. After finishing a book, members can nominate the next book in the same list, move to another list, or randomly choose a list and nominate its next eligible book. Voting determines the selection.

Randomization chooses a **list first**, preserving reading order within a series. A long list should not dominate merely because it contains more books.

## Confirmed requirements

- Build a purpose-built application, self-hosted on Unraid and securely accessible to other members.
- Support multiple clubs in the design, initially operating one.
- Let members create themed lists and add books to different lists.
- Track both planned reading and completed club reading without deleting completed books from lists.
- Continue the current list, choose another list, or randomize the next list.
- Use voting to determine club selections.
- Apply a club's completion of a book across every list in that club, independently of other clubs.
- Show which members have personally read a book. Personal completion does not remove or disqualify that book from club lists.
- Synchronize personal reading status in both directions with Hardcover, including marking a book read in MyBookClub.
- Prefer Hardcover as primary sign-in **if supported for this application**.
- Allow selecting existing Hardcover lists as club lists.
- Make reading format configurable. The earlier plan interpreted this as one or multiple concurrent reads; support that configuration and confirm whether print/ebook/audio preferences are also intended.
- Add Audiobookshelf integration after the initial release.

## Planned member experience

The responsive interface will provide a club dashboard, current reads, themed lists, book discovery, nominations, voting, reading history, member management, club settings, and personal integration settings.

Lists support a name, description, theme, manual ordering, and active/paused/archived state. Sequential lists expose their next eligible book; unordered lists allow eligible nominations. Members can add nomination notes. Completed and personally read books remain visible with distinct indicators.

Proposed population methods include Hardcover search, book URLs, selected author/series books, existing Hardcover lists, copying entries between club lists, and local manual entries when provider metadata is missing. Local entries can later be mapped to a canonical Hardcover book.

### Selection and voting

Eligibility excludes club-completed, skipped, already scheduled, or active books and respects sequential order and prerequisites. A paused or exhausted list is excluded from random selection. Personal read status never excludes a book by default.

Randomization nominates a candidate; it does not bypass voting. Equal probability per eligible list is the proposed default. Optional weights and cooldowns can follow the core selection engine.

Proposed voting defaults are approval voting, a 72-hour deadline, 50% quorum rounded up, hidden ballots until closure, vote changes before closure, and a runoff for ties. Failed quorum produces no selection. These defaults are proposals, not previously confirmed requirements. Snapshot rules, candidates, and the eligible electorate when a poll opens; finalize results transactionally. Administrative changes must be visible in the audit history.

Distinguish selected, scheduled, active, completed, skipped, and abandoned club reads. Configure the maximum number of active reads, with optional start, completion target, and discussion dates.

## Existing Hardcover lists

Members should be able to connect their Hardcover account, browse lists available to that account, preview a list, and choose how to use it in a club. Public-list URL selection can be supported where the API permits it. Private sources require explicit authorization and confirmation that their selected contents will be shared with club members.

Two proposed modes make the new requirement concrete:

| Mode | Behavior |
| --- | --- |
| Import a copy | Copy available books and order into an editable club list. Later Hardcover changes do not affect it. |
| Link an existing list | Retain its provider ID and authorized connection; refresh source books and order into a club list while keeping club history, votes, and local annotations independent. |

For a linked list, the proposed initial policy is **one-way source refresh**, separate from bidirectional personal reading-status sync. Preserve source order, allow local additions in a separately ordered section, and retain local exclusions and annotations during refresh. To freely reorder the entire list, detach it into a local copy. Editing a club list does not write to the source Hardcover list in the first release.

Remote additions appear after a successful refresh. Remote removals leave an archived membership record and cannot delete books, club reads, votes, personal statuses, or local additions. Only apply removals after a complete, successful paginated fetch. Deduplicate by canonical book ID. Repeated imports and refreshes must be idempotent.

If a source is deleted, becomes private, or loses authorization, stop refreshing and show a disconnected state. Retain the last authorized club snapshot according to the agreed sharing policy; an administrator can archive it or detach it into a local copy. Never substitute another member's credentials automatically. The list-selection workflow and access permissions must be demonstrated against the live API before this feature is considered implemented.

## Hardcover integration

The [official Hardcover SDK](https://github.com/hardcoverapp/hardcover-sdk) currently documents OAuth/PKCE, token refresh, personal tokens, library/read operations, list operations, and incremental library sync. Its TypeScript implementation is an early 0.x release. This documentation is evidence of advertised capabilities, not proof that this application has approved OAuth registration or all necessary permissions.

The first technical milestone will verify application registration, identity, redirect handling, required scopes, list access/order/pagination, and personal reading writes. Use an internal user ID independent of Hardcover. If primary Hardcover login is unavailable, use a supported application authentication method and let members connect Hardcover separately. A personal API token is an integration credential, not a substitute for a secure application login.

### Synchronization boundaries

| Data | Planned behavior |
| --- | --- |
| Catalogue metadata | Hardcover to MyBookClub |
| Personal read status | Bidirectional; required for initial release |
| Reading / want-to-read / DNF and completion dates | Planned initial scope, subject to verified provider mappings |
| Existing list membership and order | Optional import or linked inbound refresh |
| Club completion, selections, votes, and notes | Local only |
| Progress, ratings, reviews, and list write-back | Later, separately scoped |
| Private personal notes | Not synchronized |

An explicit personal action queues an outbound update. Initial import, periodic inbound refresh, and manual refresh bring remote changes back. Proposed inbound interval: hourly, adjusted to verified API limits. Show pending, synced, failed, and conflict states with last successful sync time.

Use durable jobs, bounded retries with backoff, per-account throttling, and idempotent writes. Track the last synchronized state and detect divergent edits rather than blindly trusting timestamps. Preserve unrelated ratings/reviews and existing completion dates. A repeat delivery must not create a reread; logging a reread is a separate action. Remote deletions and edition mappings require explicit handling.

**Club completion never marks every member read in Hardcover.** Nominating a book or joining a club never changes a member's personal library. Members authorize only their own connection, and can revoke it independently of club membership. Club views expose relevant personal statuses only with member consent, not a member's whole library.

## Proposed architecture

Use a TypeScript modular monolith with a web service, background worker, and PostgreSQL database. This is a proposed baseline; pin supported versions and record compatibility during implementation.

| Layer | Proposal |
| --- | --- |
| Web | Next.js / React, Tailwind CSS, shadcn/ui |
| Ordering | dnd-kit with accessible keyboard controls |
| Persistence | PostgreSQL and Drizzle migrations |
| Authentication | Auth.js if compatible with the verified provider; fallback OIDC or secure local authentication |
| Integration | Hardcover adapter around the official SDK/API |
| Background jobs | pg-boss, sharing PostgreSQL |
| Validation | Zod |
| Tests | Vitest, database integration tests, Playwright |
| Packaging | Docker Compose for Unraid |

The workspace starts with `apps/web/`. The remaining entries show the planned layout.

```text
apps/web/                 Web UI and server endpoints
apps/worker/              Synchronization and scheduled jobs
packages/domain/         Lists, eligibility, voting, and club reading rules
packages/database/       Schema and migrations
packages/hardcover/      Provider adapter and synchronization
packages/authorization/  Membership and permission checks
tests/                   Integration and browser scenarios
deploy/unraid/           Deployment configuration and runbook
docs/                    Decisions, operations, and integration findings
```

### Data and permission boundaries

Canonical books are shared metadata. Lists and their entries, memberships, invitations, polls, votes, and club reading events belong to a club. Personal statuses belong to a user. Provider connections, source-list links, sync cursors, durable outbound operations, and audit records have explicit ownership.

Store club completion once per club/book and derive its display across lists. Keep historical read events for rereads. Removing a list entry never deletes reading history. Every club operation must enforce membership on the server, including worker jobs and direct identifier access.

Members create lists, contribute books, nominate, vote, and update their own status. Club administrators manage invitations, membership, settings, and the club reading lifecycle. Instance administrators operate the service; their role does not grant application permission to alter members' personal Hardcover records.

## Security and deployment target

Use invitation-only membership, expiring single-use invitations, secure sessions, CSRF defenses, request validation, rate limiting, encrypted provider credentials, and audit events. Keep secrets out of browsers, logs, source control, and container images.

Target three services on Unraid: web, worker, and PostgreSQL. Expose the web service through HTTPS and the site's chosen reverse proxy/tunnel. Keep the database and worker private. The earlier conversation proposed Cloudflare Tunnel, Nginx Proxy Manager, and optional Authelia; verify the actual installation before configuring them. An external login gate does not replace application membership checks.

Use persistent local storage appropriate for PostgreSQL, separate development and production databases/secrets, health checks, migrations, and tested backups. Back up encryption keys securely along with the data they protect. Document rollback and restore before inviting the club.

## Getting started

Use Node.js **26.14.0** and pnpm **12.26.0**, pinned in `.nvmrc` and `package.json`. From the repository root, run:

```sh
node --version
pnpm --version
pnpm install --frozen-lockfile
pnpm dev
```

Open `http://127.0.0.1:3000` on the machine running Next.js. The landing page starts without environment variables or credentials. From a separate terminal at the repository root, run:

```sh
pnpm lint
pnpm type-check
pnpm build
```

### Preview through code-server

Run the server from the code-server terminal so its built-in proxy can reach the app on the container's loopback interface. If code-server is served at the root of its origin, use:

```sh
CODE_SERVER_PREVIEW_BASE_PATH=/absproxy/3000 CODE_SERVER_PREVIEW_HOSTNAME=code-server.example.test pnpm dev
```

Replace `code-server.example.test` with your browser's code-server hostname without the scheme or port, then open `/absproxy/3000` on that same signed-in origin. The `absproxy` route preserves the prefix that Next.js uses for page and asset URLs. If you prefer to persist the settings, copy [the example](apps/web/.env.example) to `apps/web/.env.local` and uncomment and edit both values before running `pnpm dev`. See [code-server's proxy guide](https://coder.com/docs/code-server/guide#accessing-web-services).

The maintainer confirmed the landing page loads in a signed-in code-server browser session.

See [Milestone 0](ROADMAP.md) for the remaining development and integration work. The editor container and a future deployed application are separate environments.

## Codebase guide

| Start here | What it does today |
| --- | --- |
| [package.json](package.json) and [pnpm-workspace.yaml](pnpm-workspace.yaml) | Pin the package manager, declare workspace directories, and expose the dev, lint, type-check, and build commands. `apps/web` is the only workspace package today. |
| [apps/web/app/page.tsx](apps/web/app/page.tsx), [layout.tsx](apps/web/app/layout.tsx), and [globals.css](apps/web/app/globals.css) | Render the static landing page at `/`. The layout provides the HTML shell and metadata. Global CSS provides the page styling. |
| [apps/web/next.config.ts](apps/web/next.config.ts) and [.env.example](apps/web/.env.example) | Configure the optional code-server preview base path and allowed hostname during development. The web dev command binds to loopback. |
| [scripts/hardcover-oauth-spike.mjs](scripts/hardcover-oauth-spike.mjs) | Runs a separate, loopback-only Node server for live Hardcover capability checks. It keeps the pending sign-in in memory and verifies the OAuth callback and signed ID token before making API requests. The Next.js app does not call it. |

### Contributor example — Trace the read-only sync check

1. Set `HARDCOVER_CLIENT_ID` and `HARDCOVER_CLIENT_SECRET` in the launching terminal for a dedicated test app with the scopes described in the [roadmap](ROADMAP.md#incremental-sync-and-provider-limits). Register `http://127.0.0.1:3000/oauth/hardcover/callback`, run `node scripts/hardcover-oauth-spike.mjs`, and open `http://127.0.0.1:3000/sync`. If the web preview already uses port 3000, stop it first.
2. Follow the `/sync` route through the callback to `checkSyncCapabilities`. The check uses the signed-in reader's ID to fetch two small library pages. It passes the last row's original `updated_at` and `id` into the next query. A later timestamp advances the cursor, and a larger ID advances it when timestamps tie.
3. Check the terminal for page counts, ordering, duplicate detection, and whether the page boundary exercised a timestamp tie. The same run samples rate-limit headers, compares status and edition mappings, and checks a recent sample for rereads. Record the sample and any unexercised cases in the roadmap.

For another provider check, follow the same pattern: scope reads to the signed-in account, request only the fields needed, validate responses before using them, and report counts or outcomes without printing private records. The sync probe samples two pages. A production sync will also need durable checkpoints and handling for concurrent updates and deletions.

Run `node --check scripts/hardcover-oauth-spike.mjs` for a credential-free syntax check. The workspace lint, type-check, and build commands cover the web package.

## Contributing and license

Work in focused branches with reviewable changes and tests for important domain and security behavior. Do not commit credentials or real private reading data. Record integration decisions and limitations as they are verified.

MyBookClub is distributed under the [MIT License](LICENSE).

## References

- [Hardcover API documentation](https://docs.hardcover.app/api/getting-started/)
- [Official Hardcover SDK](https://github.com/hardcoverapp/hardcover-sdk)
- [Codex CLI documentation](https://learn.chatgpt.com/docs/codex/cli)

Requirements originate in the Book Club Reading Lists discussion and its follow-up configuration. Earlier suggestions are labeled as proposals, and the new existing-list requirement supersedes the earlier local-only list plan.
