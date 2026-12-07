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

The maintainer confirmed the web workspace loads through code-server. The spike below records test-client sign-in, owned-list access, catalogue and personal library reads, one Want to Read write, and an initial sync sample. The remaining live checks for this spike are a known reread fixture and an explicitly authorized Mark as Read operation if the initial-release completion workflow is to be verified here. A production callback and production registration still need verification before relying on Hardcover for deployed sign-in.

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

### Hardcover authentication and list access spike

| Capability | Evidence from production | Remaining test |
| --- | --- | --- |
| OAuth discovery | The discovery endpoint returned HTTP 200 and advertised authorization code, refresh token, and S256 PKCE. | Register a test web client and verify exact callback matching, state validation, code exchange, refresh rotation, and revocation. [Issue #1](https://github.com/JValentine9/MyBookClub/issues/1) |
| OpenID Connect and identity | Repeated Windows browser sign-ins for the same test account verified signed ID tokens and returned the same subject. UserInfo returned HTTP 403 `insufficient_scope`. | Confirm UserInfo permissions if profile enrichment is needed. [Issue #1](https://github.com/JValentine9/MyBookClub/issues/1) |
| Refresh and revocation | A live refresh returned a rotated refresh token and an access token that identified the same GraphQL reader. After revocation, the token endpoint rejected a second refresh of the rotated token with `invalid_grant`. | Separately confirm what happens to an already-issued access token if immediate access revocation is required. [Issue #1](https://github.com/JValentine9/MyBookClub/issues/1) |
| Existing list access | An authenticated first-page query returned two public and two private lists. Ranked public and private fixtures returned distinct first and second entry pages in increasing position order. Rereading page one returned the same entry ID and position. A later run reached the final empty page for two-entry public and private fixtures, with unique IDs in both. That run verified rank order for the private fixture. | Larger lists and lists owned by other readers remain outside the observed fixtures. [Issue #2](https://github.com/JValentine9/MyBookClub/issues/2) |
| Private-list access boundary | A public-only grant could read a public fixture by ID and could not read a private fixture. In a later live run, a public target was initially readable, then became unavailable after the maintainer changed it to private. The separate public control remained readable throughout. | Source deletion and access loss for a different owner were not exercised. [Issue #2](https://github.com/JValentine9/MyBookClub/issues/2) |

Adding `profile` produced `invalid_scope` before code exchange. The scope set used for the successful identity and list reads was `openid offline_access read:me:content read:lists:public read:lists:private`. The list probe prints counts and checks the first two entry pages of an owned public and private list when available, preferring ranked lists for the order test. It prints no list names or identifiers. [Hardcover server OAuth guide](https://github.com/hardcoverapp/hardcover-docs/blob/main/src/content/docs/api/OAuth/Getting-Started-Server.mdx)

The sign-in candidate is Hardcover OIDC with a verified issuer and subject linked to an internal user ID. The observed UserInfo denial leaves profile enrichment optional and unresolved. If Hardcover sign-in is unavailable for the production registration, use an independent application sign-in and let members connect Hardcover separately.

Use a dedicated test account and a confidential web application registered under Hardcover **Account → Developer apps**. The SDK specifies an exact registered callback URL and HTTPS except on loopback. A personal API token can exercise permitted API reads, while primary sign-in requires a successful OAuth/OIDC browser flow. [SDK authentication specification](https://github.com/hardcoverapp/hardcover-sdk/blob/main/spec/01-api-surface.md#oauth-flows)

The development-only [OAuth spike](scripts/hardcover-oauth-spike.mjs) uses the registered callback `http://127.0.0.1:3000/oauth/hardcover/callback`. Run the script with Node.js on the same computer as the browser, then open `http://127.0.0.1:3000`. Set `HARDCOVER_CLIENT_ID` and `HARDCOVER_CLIENT_SECRET` in the terminal that launches the script. Use `HARDCOVER_OAUTH_SCOPES` to match the app's registered scopes if needed. The output reports whether identity validation passed and whether Hardcover issued a refresh token.

To run the spike inside the development container instead, set `HARDCOVER_SPIKE_LISTEN_PORT=3100` and forward port 3000 on the browser machine to port 3100 on the container's loopback interface.

To opt into the token lifecycle test with the dedicated account, set `HARDCOVER_SPIKE_TEST_TOKEN_LIFECYCLE=1` before launch. This refreshes the grant obtained in that run, checks the renewed access token against the same reader, revokes the rotated refresh token, and checks that it can no longer refresh.

For the subject stability check, leave the spike running and open `http://127.0.0.1:3000/` twice in succession with the same Hardcover test account. The second successful callback compares the signed subject with the previous one in memory and prints only whether they match.

To test list access with a narrower grant, complete the normal sign-in with public and private fixture lists. With the same process and test account, open `http://127.0.0.1:3000/public-only`. The spike requests only `openid read:me:content read:lists:public` and attempts to look up both fixtures. The public fixture is the positive control. The probe reports visibility without logging list IDs.

For full-pagination evidence, use small ranked fixtures. The probe reads one entry per page, checks unique IDs and increasing positions, and looks for an empty final page. It counts up to 12 entries and reports whether the end was reached.

To verify an actual source visibility change, set `HARDCOVER_SPIKE_SOURCE_LIST` to the exact name of a disposable public list before starting the spike. Use a test account with another public list and a private list. Sign in at `/` and perform a baseline lookup at `/public-only`. After it reports both the target and public control readable, make only the target private in Hardcover and repeat `/public-only` in the same process. The retained fixture IDs let the spike compare the same lists before and after the change. Restore the original visibility afterward if desired.

### Catalogue and personal reading spike

To run the read-only probe, allow `read:catalog:search` and `read:library` on the Hardcover test app. Set `HARDCOVER_SPIKE_BOOK_QUERY` to the title of a known catalogue book, ideally one the test account has marked read with a finish date. Open `http://127.0.0.1:3000/reading`. The probe requests a separate read-only grant and reports counts for catalogue matches, owned library entries with statuses, and finished reading records. It also looks up search-result IDs directly in the library, independent of the first library page. [Hardcover SDK GraphQL queries](https://github.com/hardcoverapp/hardcover-sdk/tree/main/shared/operations/queries)

The first live `/reading` run verified the signed ID token, then the search request returned HTTP 403 `insufficient_scope`. The updated probe reports relevant grants when the token endpoint supplies them and continues to library reads after a search scope denial. If the app settings expose only the parent catalogue permission, set `HARDCOVER_SPIKE_CATALOGUE_SCOPE=read:catalog` to request that parent. [Live Hardcover capability map](https://api.hardcover.app/capabilities)

A subsequent live run reported `openid read:me:content read:catalog:search read:library` as granted. Search returned three book IDs. The first library page returned 25 entries with statuses, and the first reading-history page returned 25 completed records with finish dates. None of the three search IDs appeared on the first library page. A targeted lookup across the test account's library confirmed that one of the three catalogue book IDs had a personal reading status.

The maintainer authorized setting **The Quantum Thief** by Hannu Rajaniemi to **Want to Read** on the test account. The opt-in `/want-to-read` test resolved the exact title and author, received browser confirmation, and sent the status change for that book. The live read-back returned **Want to Read**, and the reading-event IDs and start and finish dates matched the pre-write snapshot. If the status is already Want to Read, the probe skips the mutation. This verified one status transition. Other status transitions and reread behavior remain open. [Hardcover SDK library mutations](https://github.com/hardcoverapp/hardcover-sdk/blob/main/shared/operations/mutations/library.graphql)

### Incremental sync and provider limits

With the same read-only scopes used by `/reading`, open `http://127.0.0.1:3000/sync`. The probe samples rate-limit headers, compares the provider's status table with the SDK enums, reads two incremental pages ordered by `(updated_at, id)`, compares canonical book and selected edition relationships, and looks for existing completed rereads. It uses the exact timestamp returned by the provider to resume paging. This probe makes no mutations and does not try to exhaust a limit. A sample with no timestamp tie, associated edition, or completed reread leaves that case unverified. [Hardcover API surface](https://github.com/hardcoverapp/hardcover-sdk/blob/main/spec/01-api-surface.md)

| Capability | Live test result | Remaining verification |
| --- | --- | --- |
| Rate-limit headers | The tested grant reported a window quota of 60, a burst of 30, and a daily quota of 50,000. Both standard and legacy counters were present. | Treat these values as specific to the tested grant. No live throttling or retry behavior was exercised. |
| Status mappings | All six SDK status IDs matched the live table. | The earlier authorized write verified Want to Read only. Other status transitions remain untested. |
| Incremental cursor | Two pages of two rows each were ordered and had distinct IDs. The page boundary had different timestamps. | A simulated test passed with a tied timestamp. A live tie, updates during paging, and deletions remain unverified. |
| Canonical book and edition IDs | Four of four canonical book relationships matched. Four of four selected editions matched their canonical book. | Edition changes and provider merges were outside the sample. |
| Rereads | No library entry had multiple distinct finished events among the 25 sampled events. | Check a known reread fixture to verify that separate completion events are preserved. The sample cannot establish whether the account has older rereads. |

The targeted read-only probe at `http://127.0.0.1:3000/reread` checks **The Quantum Thief** by Hannu Rajaniemi directly. It reports the count of visible events and distinct events with a finish date. It leaves the book's status and reading history untouched.

A known reread fixture needs two distinct finished events for the same library entry. A result with fewer events leaves reread behavior unverified. The existing write route exercises Want to Read only. A Mark as Read test needs a dedicated fixture and separate authorization so it can verify the resulting status and reading history.

Timestamp ties, changing or deleted rows during paging, and throttled responses can be exercised against synthetic data while live sign-in is unavailable. Keep those results distinct from live API observations. Before enabling linked-list refresh, verify how the provider represents a deleted source or lost access so a failed fetch cannot look like a successful empty list.
