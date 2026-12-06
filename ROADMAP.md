# MyBookClub roadmap

This is an implementation and deployment plan, not a record of shipped features. All milestones are open. Deliver sequentially by acceptance criteria rather than calendar promises. See [README.md](README.md) for product behavior and integration boundaries.

## Decisions and open questions

Confirmed: purpose-built application; secure member access; multiple themed lists; member-created lists and nominations; vote-driven selection; cross-list completion within a club; bidirectional personal Hardcover read status; optional use of existing Hardcover lists; Hardcover-first login if supported; configurable reading format; multi-club design with one initial club; Audiobookshelf later.

Proposed defaults: TypeScript/Next.js/PostgreSQL, approval voting, 72-hour polls, 50% quorum, runoff ties, hourly inbound sync, one active read initially, and both copy-import and linked-list modes. Linked lists refresh inward only; personal reading status syncs both ways.

Resolve through discovery or maintainer decisions:

- OAuth client registration, usable scopes, callback URLs, and supported identity verification.
- Fallback authentication if Hardcover login cannot be used.
- Exact list API access, source ordering, pagination, and private-list sharing rules.
- Whether configurable reading format includes physical/ebook/audio preferences as well as concurrent reads.
- Final voting defaults, list editing permissions, and who can finalize club completion.
- Existing repository contents/license and the actual Unraid networking/storage setup.

## Milestone 0 — Repository, integration proof, and development environment

- [ ] Inspect repository files, branches, license, and any contributor instructions once access is available. Preserve existing work and reconcile these documents with it.
- [ ] Place README.md and ROADMAP.md at the repository root on a documentation branch. Review locally; pushing requires separate authorization.
- [ ] Choose and pin compatible runtime/package versions; record architecture decisions.
- [ ] Complete the Unraid editor setup described below and authenticate GitHub and Codex separately.
- [ ] Use a test Hardcover account to prove identity lookup, catalogue search, personal read retrieval, and an explicitly authorized read-status write followed by read-back.
- [ ] Verify OAuth registration, PKCE/callback validation, required scopes, refresh/revocation behavior, and a fallback login strategy.
- [ ] Prove enumeration of accessible existing lists, preview, stable IDs, order, pagination, and private/public access rules. Test a source that becomes unavailable.
- [ ] Record rate limits, status mappings, edition/canonical IDs, reread semantics, and sync cursor behavior using the actual API.

**Exit:** a reproducible development workspace and a documented capability matrix with tested results. Any unsupported operation has a visible fallback or is an explicit release blocker. SDK documentation alone is not an acceptance test.

The web workspace runs locally, and the maintainer confirmed the landing page loads through code-server in a signed-in browser session. Next, verify Hardcover authentication and access to existing lists with a test account, then record the results in the capability matrix.

## Milestone 1 — Foundation, accounts, and club isolation

- [ ] Scaffold web, worker, shared domain packages, database migrations, and development Compose configuration.
- [ ] Implement internal identities, selected login method, sessions, account linking, and logout/revocation.
- [ ] Create clubs, membership roles, single-use expiring invitations, and club switching.
- [ ] Enforce server-side authorization for every club resource and job.
- [ ] Encrypt provider credentials; add secret redaction and audit records.
- [ ] Add CI for formatting/linting, type checking, focused tests, and production build.

**Exit:** two test clubs remain isolated under direct URL/API requests; invitation reuse and expired invitations fail; removing membership revokes access. No provider credentials reach client responses or logs. A member can sign in independently of another member's integration.

## Milestone 2 — Catalogue, collaborative lists, and club history

- [ ] Implement canonical books, themed lists, entries, nomination notes, and attribution.
- [ ] Let members create lists and add books to multiple collaborative lists.
- [ ] Implement manual order, sequential/unordered modes, pause/archive, and accessible reordering.
- [ ] Add catalogue search/book URLs and selected author/series import; provide a local-entry path for missing books.
- [ ] Implement club reading events and derived completion across all lists in a club.
- [ ] Display separate personal and club completion indicators; preserve completed entries.
- [ ] Build the dashboard, list detail, book detail, and history views for mobile and desktop.

**Exit:** finishing a book in one list marks it completed in all lists of that club, without changing another club or any member's personal status. Removing or archiving a list preserves history. A personally read book remains eligible for the club.

## Milestone 3 — Use existing Hardcover lists

- [ ] Add a list picker for the connected account and a source preview with book count, order, access state, and sharing explanation.
- [ ] Implement import-a-copy and link-existing-list modes as distinct choices.
- [ ] Store provider/source IDs, connection owner, mode, refresh state, and last successful sync.
- [ ] Import all pages, deduplicate canonical books, and preserve source order where available. If the provider lacks reliable order, show that limitation and require local ordering.
- [ ] Refresh linked sources idempotently, with durable local additions, exclusions, notes, and club history.
- [ ] Keep source entries in source order and local additions in a separately ordered section. Detaching permits full local editing.
- [ ] Handle additions, removals, deleted/private sources, revoked credentials, disconnect, and owner departure. Require a newly authorized connection to resume; never silently transfer credentials.
- [ ] Keep refresh failures visible and provide retry, archive, and detach-to-copy actions.

**Exit:** a member selects an existing Hardcover list and uses it for club nominations. A second refresh produces no duplicate entries; partial fetches never trigger deletions. Local contributions and completed reads survive source changes. No club edit writes to Hardcover list membership in this release.

## Milestone 4 — Selection engine and democratic governance

- [ ] Implement next-eligible selection with club completion, skipped entries, active/scheduled books, order, and prerequisites.
- [ ] Offer continue-current-list, choose-another-list, and random-list nomination flows.
- [ ] Randomize equally across eligible lists by default; return a useful empty state when none qualify.
- [ ] Implement approval ballots, immutable poll rules/candidates/electorate, deadlines, vote edits, quorum, ties, and runoff behavior.
- [ ] Finalize once in a transaction and reserve the winning book. Reconcile conflicting concurrent polls before scheduling.
- [ ] Configure active-read limits and separate selected/scheduled reads from active reads.
- [ ] Record administrative actions without allowing silent result overrides.

**Exit:** random selection respects list order and never commits a read without a vote. Failed quorum and ties do not produce arbitrary winners. Retried poll closure cannot schedule a book twice. Simultaneous polls cannot violate active-read or book-reservation rules.

## Milestone 5 — Personal Hardcover synchronization

- [ ] Import personal reading statuses on connection and show consent-controlled member indicators for club books.
- [ ] Persist each local status change and its outbound job atomically.
- [ ] Implement queued outbound writes, read-back verification, initial/periodic/manual inbound sync, and rate-aware retry.
- [ ] Map read, reading, want-to-read, DNF, and completion dates where verified. Clearly identify any unsupported mappings.
- [ ] Detect conflicts using the last synchronized state; show both changes for resolution when necessary.
- [ ] Handle revoked tokens, outages, remote deletion, edition reconciliation, and rereads without losing history.
- [ ] Provide pending/synced/failed/conflict states, retry controls, and disconnect.

**Exit:** marking a personal book read updates Hardcover, and a change made in Hardcover appears locally. Repeated deliveries do not duplicate read events. Club completion causes no outbound personal write. Two members' connections remain isolated. The application continues to serve local lists during an API outage.

## Milestone 6 — Unraid pilot and release readiness

- [ ] Package reproducible web/worker images and a production Compose manifest with pinned versions, health checks, restart behavior, and controlled migrations.
- [ ] Document configuration in .env.example with placeholders only, plus a step-by-step deployment runbook.
- [ ] Configure HTTPS, proxy forwarding, canonical application URL, and tested login callbacks on the actual installation.
- [ ] Keep worker/database ports private and separate development from production networks, credentials, and persistent data.
- [ ] Back up PostgreSQL, configuration, and encryption keys; test restoring into a clean environment.
- [ ] Document upgrade/rollback, including database compatibility and when restore is required.
- [ ] Test keyboard/mobile flows, status privacy, membership revocation, CSRF/session controls, and cross-club access.
- [ ] Pilot with one club through a complete cycle: import/create lists, nominate, vote, read, complete, sync, and recover from an outage.
- [ ] Select/confirm a license and publish accurate installation and release notes.

**Exit:** a clean Unraid deployment and restore both succeed; invited members can securely complete the full workflow; required list selection and bidirectional personal-read sync work. A second test club proves isolation even though the real pilot uses one.

## Later milestones

- [ ] Audiobookshelf: match/link available ebooks and audiobooks first; scope progress sync separately.
- [ ] Optional list weights, cooldowns, priority flags, and richer prerequisite editing.
- [ ] Ranked-choice voting and additional governance options.
- [ ] Personal progress, ratings, and reviews sync with separate consent and conflict rules.
- [ ] Optional Hardcover list write-back only after ownership, permissions, destructive changes, and conflict behavior are explicitly designed.
- [ ] Notifications, discussion calendar, exports, and an Unraid Community Applications template.
- [ ] Acquisition integrations, if wanted, remain separate and disabled by default.

## Later Unraid VS Code and Codex setup

This section is a preparation sequence, not a tested installation recipe. Verify current images and host details when setup begins.

1. **Inventory the host.** Record Unraid version/CPU architecture, available memory, appdata pool, backup destination, Docker/Compose management, intended editor access route, existing reverse proxy/tunnel/Authelia configuration, and available ports. Do not collect secrets in chat.
2. **Choose the editor approach.** Evaluate a maintained browser-based VS Code environment such as code-server for the requested container workflow. Check image support, persistence, terminal behavior, and extension availability. If an extension is incompatible with that editor, use Codex CLI in its terminal or evaluate desktop VS Code with remote development.
3. **Create isolated persistent storage.** Reserve editor configuration and Git workspace directories, for example under `/mnt/user/appdata/mybookclub-dev/` and a dedicated development share. These are illustrative paths; choose actual pool locations and ownership after inspecting the host. Put the development database on suitable local storage. Keep production data separate.
4. **Secure editor access.** Start on LAN/VPN or an authenticated HTTPS endpoint. Use a non-root runtime where supported and mount only needed directories. Do not mount the host Docker socket by default: it grants broad host control. Decide how builds will run before granting such access.
5. **Install reproducible tooling.** Provide Git, a supported Node.js version, the selected package manager, and Codex CLI through the editor image or a documented bootstrap. Verify supported versions at setup time and persist necessary settings across container recreation.
6. **Connect GitHub.** Authenticate with a narrowly scoped credential or SSH key, verify repository access, clone MyBookClub into the persistent workspace, inspect existing files/instructions, and create a working branch. Compare and copy these two documents into the root without overwriting unrelated content. Commit locally for review; do not push without authorization.
7. **Connect Codex.** Follow the [official Codex CLI instructions](https://learn.chatgpt.com/docs/codex/cli) for installation and supported sign-in. Validate login from this container environment. Protect persisted authentication files and keep them out of Git and images. Codex is development tooling, not a runtime dependency of MyBookClub.
8. **Run the integration spike.** Use separate test credentials and a development callback URL. Complete the Hardcover capability matrix before committing to a login implementation or list synchronization contract.
9. **Start the application scaffold.** Create the proposed web/worker/database services, run migrations, and verify a minimal page and worker job. Development startup commands belong in the README only after they have been run successfully.
10. **Verify persistence and boundaries.** Recreate the editor container and confirm that workspace/configuration survive; verify development services cannot access production secrets; review Git status for accidental credentials. Then begin Milestone 1.

The first setup session needs the host inventory and repository access. No production deployment or public editor exposure is authorized merely by preparing this plan.

## Verification record

Prepared December 6, 2026 from all four user turns in the referenced Book Club Reading Lists conversation and the follow-up request. Earlier assistant recommendations are planning context, not evidence of implementation.

The repository webpage, public API endpoint, and raw README could not be retrieved from the available web tool; a read-only Git remote check failed because github.com did not resolve in the execution environment. This does not establish whether the repository is private, empty, or unavailable to its owner. No repository files were inspected or changed, and no push was performed.

The [official Hardcover SDK](https://github.com/hardcoverapp/hardcover-sdk) was accessible and advertises the relevant integration capabilities. Authenticated API operations, app registration, and this Unraid deployment remain untested. See also [Hardcover API documentation](https://docs.hardcover.app/api/getting-started/).
