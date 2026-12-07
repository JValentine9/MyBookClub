import { createHash, createPublicKey, randomBytes, verify } from "node:crypto";
import { createServer } from "node:http";

const origin = "http://127.0.0.1:3000";
const listenPort = process.env.HARDCOVER_SPIKE_LISTEN_PORT === "3100" ? 3100 : 3000;
const callbackPath = "/oauth/hardcover/callback";
const writePath = "/want-to-read";
const confirmWritePath = "/confirm-want-to-read";
const redirectUri = origin + callbackPath;
const issuer = "https://api.hardcover.app";
const { HARDCOVER_CLIENT_ID: clientId, HARDCOVER_CLIENT_SECRET: clientSecret } = process.env;

if (!clientId || !clientSecret) {
  console.error("Set HARDCOVER_CLIENT_ID and HARDCOVER_CLIENT_SECRET before starting the spike.");
  process.exit(1);
}

const scopes = process.env.HARDCOVER_OAUTH_SCOPES ||
  "openid offline_access read:lists:public read:lists:private";
const testTokenLifecycle = process.env.HARDCOVER_SPIKE_TEST_TOKEN_LIFECYCLE === "1";
const sourceListName = process.env.HARDCOVER_SPIKE_SOURCE_LIST;
const catalogueQuery = process.env.HARDCOVER_SPIKE_BOOK_QUERY?.trim();
const catalogueScope = process.env.HARDCOVER_SPIKE_CATALOGUE_SCOPE === "read:catalog"
  ? "read:catalog" : "read:catalog:search";
const readingScopes = ["openid", "read:me:content", "read:catalog", "read:catalog:search", "read:library"];
const allowStatusWrite = process.env.HARDCOVER_SPIKE_ALLOW_STATUS_WRITE === "1";
const targetTitle = "The Quantum Thief";
const targetAuthor = "Hannu Rajaniemi";
const wantToRead = 1;
const maxPreviewEntries = 12;
const cookieName = "mybookclub_hardcover_spike";
const writeCookieName = "mybookclub_hardcover_write";
let pending;
let previousSubject;
let listVisibilityFixtures;
let pendingWrite;
let writeAttempted = false;

const randomValue = () => randomBytes(32).toString("base64url");
const cookie = (value, seconds) =>
  `${cookieName}=${value}; Max-Age=${seconds}; Path=${callbackPath}; HttpOnly; SameSite=Lax`;
const writeCookie = (value, seconds) =>
  `${writeCookieName}=${value}; Max-Age=${seconds}; Path=${confirmWritePath}; HttpOnly; SameSite=Lax`;

async function readConfirmation(request) {
  if (request.headers["content-type"]?.split(";")[0] !== "application/x-www-form-urlencoded") {
    return;
  }
  request.setEncoding("utf8");
  let body = "";
  for await (const chunk of request) {
    body += chunk;
    if (body.length > 256) return;
  }
  const form = new URLSearchParams(body);
  if (form.getAll("confirmation").length === 1) return form.get("confirmation");
}

async function fetchJson(url, options, stage = "Hardcover request", reportHeaders) {
  const response = await fetch(url, {
    ...options,
    redirect: "error",
    signal: AbortSignal.timeout(10_000),
  });
  reportHeaders?.(response.headers);
  if (!response.ok) {
    const payload = await response.json().catch(() => ({}));
    const knownErrors = ["invalid_client", "invalid_grant", "invalid_scope", "insufficient_scope"];
    const error = knownErrors.includes(payload?.error) ? `, ${payload.error}` : "";
    console.error(`${stage}: HTTP ${response.status}${error}.`);
    if (payload?.error === "insufficient_scope" && stage === "Search") {
      const challenge = response.headers.get("www-authenticate") ?? "";
      const reported = challenge.match(/(?:^|[\s,])scope="([^"]+)"/i)?.[1] ?? payload.scope;
      const required = typeof reported === "string"
        ? reported.split(/\s+/).filter((scope) => readingScopes.includes(scope))
        : [];
      if (required.length) console.error(`Search scope requested by Hardcover: ${required.join(" ")}.`);
      return null;
    }
    if (stage === "UserInfo" && response.status === 403 && payload?.error === "insufficient_scope") {
      return null;
    }
    throw new Error("Hardcover request failed");
  }
  return response.json();
}

const readerIdQuery = "query GetMyId { me { id } }";

async function readGraphql(accessToken, operationName, query, variables, reportHeaders) {
  const result = await fetchJson(issuer + "/v1/graphql", {
    method: "POST",
    headers: {
      "Content-Type": "application/json",
      Authorization: `Bearer ${accessToken}`,
    },
    body: JSON.stringify({ operationName, query, variables }),
  }, operationName, reportHeaders);
  if (result === null && operationName === "Search") return null;
  if (result.errors?.length || !result.data) {
    console.error(`${operationName}: GraphQL did not return complete data.`);
    throw new Error("Hardcover GraphQL request failed");
  }
  return result.data;
}

function reportRateLimits(headers) {
  const policies = headers.get("ratelimit-policy") ?? "";
  const counters = headers.get("ratelimit") ?? "";
  const observations = [
    ["window quota", policies.match(/"[^"]+";\s*q=(\d+)/)?.[1]],
    ["burst", policies.match(/;\s*burst=(\d+)/)?.[1]],
    ["daily quota", policies.match(/"daily";\s*q=(\d+)/i)?.[1]],
    ["window remaining", counters.match(/"[^"]+";\s*r=(\d+)/)?.[1]],
    ["daily remaining", counters.match(/"daily";\s*r=(\d+)/i)?.[1]],
    ...["limit", "remaining", "reset"].map((key) => {
      const value = headers.get(`x-ratelimit-${key}`) ?? "";
      return [`legacy ${key}`, /^\d+$/.test(value) ? value : undefined];
    }),
  ].filter(([, value]) => value !== undefined);
  console.log(`Rate-limit response: ${observations.map(([name, value]) => `${name}=${value}`).join("; ") || "no recognized counters"}.`);
}

function compareCursor(left, right) {
  const elapsed = Date.parse(left.updated_at) - Date.parse(right.updated_at);
  if (elapsed) return elapsed;
  const microseconds = (value) => (value.match(/\.(\d+)/)?.[1] ?? "").padEnd(6, "0");
  return microseconds(left.updated_at).localeCompare(microseconds(right.updated_at)) || left.id - right.id;
}

async function checkSyncCapabilities(accessToken) {
  const { me } = await readGraphql(accessToken, "GetMyId", readerIdQuery, undefined, reportRateLimits);
  const userId = me?.[0]?.id;
  if (!Number.isInteger(userId)) throw new Error("Missing reader ID");
  const { user_book_statuses: statuses } = await readGraphql(accessToken, "GetUserBookStatuses", `
    query GetUserBookStatuses {
      user_book_statuses(order_by: { id: asc }) { id slug }
    }
  `);
  if (!Array.isArray(statuses)) throw new Error("Missing catalogue status mappings");
  const expectedStatuses = ["want-to-read", "currently-reading", "read", "paused", "did-not-finish", "ignored"];
  const matchingStatuses = expectedStatuses.filter((slug, index) =>
    statuses.some((status) => status.id === index + 1 && status.slug === slug)).length;
  console.log(`Status mappings: ${matchingStatuses} of ${expectedStatuses.length} documented IDs matched the live table.`);

  async function page({ updated_at: after, id: afterId }) {
    const { user_books: rows } = await readGraphql(accessToken, "GetLibraryChanges", `
      query GetLibraryChanges($userId: Int!, $after: timestamptz!, $afterId: Int!) {
        user_books(
          where: { user_id: { _eq: $userId }, _or: [
            { updated_at: { _gt: $after } },
            { updated_at: { _eq: $after }, id: { _gt: $afterId } }
          ] }
          order_by: [{ updated_at: asc }, { id: asc }]
          limit: 2
        ) { id updated_at book_id edition_id book { id } edition { id book_id } }
      }
    `, { userId, after, afterId });
    if (!Array.isArray(rows) || rows.length > 2 || !rows.every((row) =>
      Number.isInteger(row.id) && Number.isFinite(Date.parse(row.updated_at)))) {
      throw new Error("Malformed library cursor page");
    }
    return rows;
  }

  const first = await page({ updated_at: "1970-01-01T00:00:00Z", id: 0 });
  const cursor = first.at(-1);
  const second = cursor ? await page(cursor) : [];
  const rows = [...first, ...second];
  const progressed = second.length ? String(rows.every((row, index) =>
    index === 0 || compareCursor(row, rows[index - 1]) > 0) &&
    new Set(rows.map((row) => row.id)).size === rows.length) : "unverified (no second page rows)";
  const ties = second.length ? String(cursor.updated_at === second[0].updated_at) : "unverified";
  console.log(`Incremental cursor: first page=${first.length}; second page=${second.length}; ordered without duplicates=${progressed}; boundary timestamp tied=${ties}.`);
  const matchingBooks = rows.filter((row) => Number.isInteger(row.book_id) && row.book?.id === row.book_id).length;
  const editions = rows.filter((row) => Number.isInteger(row.edition_id));
  const matchingEditions = editions.filter((row) =>
    row.edition?.id === row.edition_id && row.edition.book_id === row.book_id).length;
  console.log(`Catalogue identity: canonical book links matched=${matchingBooks}/${rows.length}; edition-to-book links matched=${matchingEditions}/${editions.length}.`);

  const { user_book_reads: reads } = await readGraphql(accessToken, "GetFinishedReads", `
    query GetFinishedReads($userId: Int!) {
      user_book_reads(
        where: { user_book: { user_id: { _eq: $userId } }, finished_at: { _is_null: false } }
        order_by: [{ finished_at: desc }, { id: desc }]
        limit: 25
      ) { id user_book_id }
    }
  `, { userId });
  if (!Array.isArray(reads) || !reads.every((event) =>
    Number.isInteger(event.id) && Number.isInteger(event.user_book_id))) {
    throw new Error("Malformed completed reading events");
  }
  const perEntry = new Map();
  for (const event of reads) {
    if (!perEntry.has(event.user_book_id)) perEntry.set(event.user_book_id, new Set());
    perEntry.get(event.user_book_id).add(event.id);
  }
  const multiple = [...perEntry.values()].filter((events) => events.size > 1).length;
  console.log(`Existing rereads: ${multiple} library entries with multiple distinct finished events among ${reads.length} sampled events.`);
}

async function checkReadingAccess(accessToken) {
  const searchData = await readGraphql(accessToken, "Search", `
    query Search($query: String!) {
      search(query: $query, query_type: "book", page: 1, per_page: 5) {
        ids
        error
      }
    }
  `, { query: catalogueQuery });
  const search = searchData?.search;
  if (searchData && (search?.error || !Array.isArray(search?.ids) ||
      !search.ids.every((id) => Number.isInteger(id)))) {
    throw new Error("Catalogue search result missing or malformed");
  }
  if (search) console.log(`Catalogue search: ${search.ids.length} book IDs returned on page one.`);
  else console.log("Catalogue search: scope denied. Continuing with personal reading checks.");

  const { me } = await readGraphql(accessToken, "GetMyId", readerIdQuery);
  const userId = me?.[0]?.id;
  if (!Number.isInteger(userId)) throw new Error("Missing reader ID");

  const { user_books: entries } = await readGraphql(accessToken, "GetLibrary", `
    query GetLibrary($userId: Int!) {
      user_books(where: { user_id: { _eq: $userId } }, order_by: { id: asc }, limit: 25) {
        id
        book_id
        status_id
      }
    }
  `, { userId });
  if (!Array.isArray(entries) || !entries.every((entry) =>
    Number.isInteger(entry.id) && Number.isInteger(entry.book_id) && Number.isInteger(entry.status_id))) {
    throw new Error("Personal library response missing or malformed");
  }
  const matches = search
    ? ` ${entries.filter((entry) => search.ids.includes(entry.book_id)).length} match catalogue results.`
    : "";
  console.log(`Personal library: ${entries.length} entries with status on page one.${matches}`);

  if (search?.ids.length) {
    const { user_books: matchingBooks } = await readGraphql(accessToken, "FindSearchedBooksInLibrary", `
      query FindSearchedBooksInLibrary($userId: Int!, $bookIds: [Int!]!) {
        user_books(
          where: { user_id: { _eq: $userId }, book_id: { _in: $bookIds } }
          limit: 25
        ) { book_id status_id }
      }
    `, { userId, bookIds: search.ids });
    if (!Array.isArray(matchingBooks) || !matchingBooks.every((entry) =>
      search.ids.includes(entry.book_id) && Number.isInteger(entry.status_id))) {
      throw new Error("Targeted library response missing or malformed");
    }
    console.log(`Targeted library lookup: ${new Set(matchingBooks.map((entry) => entry.book_id)).size} catalogue book IDs have a personal status.`);
  }

  const { user_book_reads: reads } = await readGraphql(accessToken, "GetFinishedReads", `
    query GetFinishedReads($userId: Int!) {
      user_book_reads(
        where: { user_book: { user_id: { _eq: $userId } }, finished_at: { _is_null: false } }
        order_by: [{ finished_at: desc }, { id: desc }]
        limit: 25
      ) { id finished_at }
    }
  `, { userId });
  if (!Array.isArray(reads) || !reads.every((read) =>
    Number.isInteger(read.id) && typeof read.finished_at === "string")) {
    throw new Error("Completed reading response missing or malformed");
  }
  console.log(`Personal reading history: ${reads.length} completed records with a finish date on page one.`);
}

async function readTargetStatus(accessToken, userId, bookId) {
  const { user_books: entries } = await readGraphql(accessToken, "GetUserBookForBook", `
    query GetUserBookForBook($userId: Int!, $bookId: Int!) {
      user_books(where: { user_id: { _eq: $userId }, book_id: { _eq: $bookId } }, limit: 2) {
        id
        status_id
        user_book_reads(order_by: { id: asc }) { id started_at finished_at }
      }
    }
  `, { userId, bookId });
  if (!Array.isArray(entries) || entries.length > 1 || (entries.length &&
      (!Number.isInteger(entries[0].id) || !Number.isInteger(entries[0].status_id) ||
      !Array.isArray(entries[0].user_book_reads)))) {
    throw new Error("Unexpected personal library entry");
  }
  return entries[0];
}

async function readTargetBook(accessToken) {
  const { books } = await readGraphql(accessToken, "GetBookBySlug", `
    query GetBookBySlug($slug: String!) {
      books(where: { slug: { _eq: $slug } }, limit: 2) {
        id title contributions { author { name } }
      }
    }
  `, { slug: "the-quantum-thief" });
  const book = books?.[0];
  if (!Array.isArray(books) || books.length !== 1 || !Number.isInteger(book?.id) ||
      book.title !== targetTitle ||
      !book.contributions?.some(({ author }) => author?.name === targetAuthor)) {
    throw new Error("The authorized title and author could not be confirmed");
  }
  const { me } = await readGraphql(accessToken, "GetMyId", readerIdQuery);
  const userId = me?.[0]?.id;
  if (!Number.isInteger(userId)) throw new Error("Missing reader ID");
  const before = await readTargetStatus(accessToken, userId, book.id);
  return { accessToken, userId, bookId: book.id, before };
}

async function checkTargetRereads(accessToken) {
  const { before: entry } = await readTargetBook(accessToken);
  if (!entry) {
    console.log(`Target reread: ${targetTitle} has no personal library entry visible to this grant.`);
    return;
  }
  const events = entry.user_book_reads;
  if (!events.every((event) => Number.isInteger(event?.id) &&
      (event.finished_at === null || typeof event.finished_at === "string"))) {
    throw new Error("Malformed reading events for the target book");
  }
  const finished = new Set(events.filter((event) => event.finished_at).map((event) => event.id));
  console.log(`Target reread: ${targetTitle}; visible events=${events.length}; distinct finished events=${finished.size}; reread observed=${finished.size > 1}.`);
}

async function writeAndVerifyStatus({ accessToken, userId, bookId, before }) {
  const current = await readTargetStatus(accessToken, userId, bookId);
  if (JSON.stringify(current) !== JSON.stringify(before)) {
    throw new Error("The target entry changed after confirmation was prepared");
  }
  const history = before?.user_book_reads ?? [];
  const operationName = before ? "UpdateUserBook" : "AddUserBook";
  const query = before
    ? "mutation UpdateUserBook($id: Int!, $object: UserBookUpdateInput!) { update_user_book(id: $id, object: $object) { id error } }"
    : "mutation AddUserBook($object: UserBookCreateInput!) { insert_user_book(object: $object) { id error } }";
  const variables = before
    ? { id: before.id, object: { status_id: wantToRead } }
    : { object: { book_id: bookId, status_id: wantToRead } };
  const result = await fetchJson(issuer + "/v1/graphql", {
    method: "POST",
    headers: { "Content-Type": "application/json", Authorization: `Bearer ${accessToken}` },
    body: JSON.stringify({ operationName, query, variables }),
  }, operationName);
  const action = before ? result.data?.update_user_book : result.data?.insert_user_book;
  if (result.errors?.length || action?.error || !Number.isInteger(action?.id)) {
    throw new Error("Hardcover status mutation could not be confirmed");
  }
  const after = await readTargetStatus(accessToken, userId, bookId);
  if (after?.id !== action.id || after?.status_id !== wantToRead) {
    throw new Error("Status read-back did not match the authorized change");
  }
  const unchanged = JSON.stringify(after.user_book_reads) === JSON.stringify(history);
  console.log(`Want to Read write and read-back verified. Reading events unchanged: ${unchanged}.`);
  return unchanged;
}

async function checkOwnedLists(accessToken) {
  const { me } = await readGraphql(accessToken, "GetMyId", readerIdQuery);
  const userId = me?.[0]?.id;
  if (!Number.isInteger(userId)) throw new Error("Missing reader ID");

  const { lists } = await readGraphql(accessToken, "GetListsForUser", `
    query GetListsForUser($userId: Int!) {
      lists(where: { user_id: { _eq: $userId } }, order_by: { id: asc }, limit: 25) {
        id
        name
        privacy_setting_id
        ranked
      }
    }
  `, { userId });
  if (!Array.isArray(lists) || !lists.every((list) => Number.isInteger(list.id))) {
    throw new Error("Missing list identifiers");
  }
  const publicCount = lists.filter((list) => list.privacy_setting_id === 1).length;
  const privateCount = lists.filter((list) => list.privacy_setting_id === 3).length;
  console.log(`Owned list page: ${lists.length} total, ${publicCount} public, ${privateCount} private.`);

  const publicLists = lists.filter((list) => list.privacy_setting_id === 1);
  const namedSources = sourceListName ? publicLists.filter((list) => list.name === sourceListName) : [];
  if (sourceListName && (namedSources.length !== 1 || publicLists.length < 2)) {
    console.error("Source check needs one matching public test list and one other public control list.");
    throw new Error("Missing visibility fixtures");
  }
  const sourceList = namedSources[0];
  for (const [privacy, label] of [[1, "Public"], [3, "Private"]]) {
    const candidates = lists.filter((list) => list.privacy_setting_id === privacy);
    const preferred = privacy === 1 ? sourceList : undefined;
    const list = preferred ?? candidates.find((candidate) => candidate.ranked) ?? candidates[0];
    if (list) await checkListPreview(accessToken, list, label);
  }
  const publicList = publicLists.find((list) => list.id !== sourceList?.id);
  const privateList = lists.find((list) => list.privacy_setting_id === 3);
  listVisibilityFixtures = publicList && privateList
    ? { publicId: publicList.id, privateId: privateList.id, sourceId: sourceList?.id, userId }
    : undefined;
  return userId;
}

async function checkPublicOnlyVisibility(accessToken, fixtures) {
  const { me } = await readGraphql(accessToken, "GetMyId", readerIdQuery);
  if (me?.[0]?.id !== fixtures.userId) throw new Error("Public-only grant belongs to a different reader");

  async function canRead(id) {
    const { lists_by_pk: list } = await readGraphql(accessToken, "GetListVisibility", `
      query GetListVisibility($id: Int!) {
        lists_by_pk(id: $id) { id }
      }
    `, { id });
    if (list === null) return false;
    if (list?.id !== id) throw new Error("Unexpected list visibility response");
    return true;
  }

  const publicVisible = await canRead(fixtures.publicId);
  const privateHidden = !(await canRead(fixtures.privateId));
  console.log(`Public-only grant: public list readable=${publicVisible}; private list hidden=${privateHidden}.`);
  if (fixtures.sourceId !== undefined) {
    const sourceVisible = await canRead(fixtures.sourceId);
    console.log(`Source visibility: public control readable=${publicVisible}; target readable=${sourceVisible}.`);
  }
}

async function checkTokenLifecycle(refreshToken, userId) {
  if (typeof refreshToken !== "string" || !refreshToken || !Number.isInteger(userId)) {
    throw new Error("Lifecycle check needs a refresh token and a verified GraphQL reader");
  }
  const refreshed = await fetchJson(issuer + "/oauth2/token", {
    method: "POST",
    body: new URLSearchParams({
      grant_type: "refresh_token",
      client_id: clientId,
      client_secret: clientSecret,
      refresh_token: refreshToken,
    }),
  }, "Token refresh");
  const replacement = refreshed.refresh_token;
  if (typeof replacement !== "string" || !replacement || replacement === refreshToken ||
      typeof refreshed.access_token !== "string" || !refreshed.access_token) {
    throw new Error("Token refresh did not return a rotated grant");
  }
  console.log("Refresh token rotated: true");

  const { me } = await readGraphql(refreshed.access_token, "GetMyId", readerIdQuery);
  if (me?.[0]?.id !== userId) throw new Error("Refreshed token identifies a different reader");
  console.log("Refreshed access identifies the same reader: true");

  const credentials = { client_id: clientId, client_secret: clientSecret };
  const revoked = await fetch(issuer + "/oauth2/revoke", {
    method: "POST",
    redirect: "error",
    signal: AbortSignal.timeout(10_000),
    body: new URLSearchParams({ ...credentials, token: replacement, token_type_hint: "refresh_token" }),
  });
  if (!revoked.ok) {
    console.error(`Token revocation: HTTP ${revoked.status}.`);
    throw new Error("Revocation request failed");
  }
  const retry = await fetch(issuer + "/oauth2/token", {
    method: "POST",
    redirect: "error",
    signal: AbortSignal.timeout(10_000),
    body: new URLSearchParams({ ...credentials, grant_type: "refresh_token", refresh_token: replacement }),
  });
  const rejection = await retry.json().catch(() => ({}));
  if (retry.status !== 400 || rejection?.error !== "invalid_grant") {
    console.error(`Post-revocation refresh: HTTP ${retry.status}.`);
    throw new Error("Revoked refresh token rejection could not be confirmed");
  }
  console.log("Refresh rejected after revocation: true");
}

async function checkListPreview(accessToken, list, label) {
  async function readPage(offset) {
    const { lists_by_pk: preview } = await readGraphql(accessToken, "GetList", `
      query GetList($id: Int!, $offset: Int!) {
        lists_by_pk(id: $id) {
          id
          list_books(order_by: [{ position: asc }, { id: asc }], limit: 1, offset: $offset) {
            id
            position
          }
        }
      }
    `, { id: list.id, offset });
    if (preview?.id !== list.id || !Array.isArray(preview.list_books) ||
        preview.list_books.length > 1 || !preview.list_books.every((entry) => Number.isInteger(entry.id))) {
      throw new Error("List preview missing or malformed");
    }
    return preview.list_books[0];
  }

  const first = await readPage(0);
  if (!first) {
    console.log(`${label} preview: readable, empty list. Pagination and order unverified.`);
    return;
  }
  const second = await readPage(1);
  const repeated = await readPage(0);
  const stable = first.id === repeated?.id && first.position === repeated?.position;
  const distinct = second ? String(second.id !== first.id) : "unverified (one entry)";
  const ordered = list.ranked && Number.isInteger(first.position) && Number.isInteger(second?.position)
    ? String(second.position > first.position)
    : "unverified (need two ranked entries)";
  console.log(`${label} preview: first entry stable=${stable}; second page distinct=${distinct}; ranked order=${ordered}.`);

  const entries = [first];
  if (second) entries.push(second);
  let reachedEnd = !second;
  for (let offset = 2; !reachedEnd && offset <= maxPreviewEntries; offset++) {
    const entry = await readPage(offset);
    reachedEnd = !entry;
    if (entry && offset < maxPreviewEntries) entries.push(entry);
  }
  const unique = new Set(entries.map((entry) => entry.id)).size === entries.length;
  const fullOrder = list.ranked && entries.length > 1
    ? String(entries.every((entry, index) => Number.isInteger(entry.position) &&
      (index === 0 || entry.position > entries[index - 1].position)))
    : "unverified (need two ranked entries)";
  console.log(`${label} full pagination: entries=${entries.length}; reached end=${reachedEnd}; unique IDs=${unique}; ranked order=${fullOrder}.`);
}

async function confirmIdentity(idToken, nonce) {
  const parts = idToken.split(".");
  if (parts.length !== 3) throw new Error("Malformed ID token");
  const [encodedHeader, encodedClaims, signature] = parts;
  const header = JSON.parse(Buffer.from(encodedHeader, "base64url"));
  const claims = JSON.parse(Buffer.from(encodedClaims, "base64url"));
  if (header.alg !== "RS256" || typeof header.kid !== "string") {
    throw new Error("Unexpected ID token signing header");
  }

  const { keys } = await fetchJson(issuer + "/.well-known/jwks.json");
  const jwk = keys.find((key) => key.kid === header.kid && key.kty === "RSA");
  const validSignature = jwk && verify(
    "RSA-SHA256",
    Buffer.from(`${encodedHeader}.${encodedClaims}`),
    createPublicKey({ key: jwk, format: "jwk" }),
    Buffer.from(signature, "base64url"),
  );
  const audience = Array.isArray(claims.aud) ? claims.aud : [claims.aud];
  const now = Date.now() / 1000;
  if (!validSignature || claims.iss !== issuer || !audience.includes(clientId) ||
      ((audience.length > 1 || claims.azp !== undefined) && claims.azp !== clientId) ||
      typeof claims.exp !== "number" || claims.exp <= now ||
      typeof claims.iat !== "number" || claims.iat > now + 60 ||
      claims.nonce !== nonce || typeof claims.sub !== "string" || !claims.sub) {
    throw new Error("ID token validation failed");
  }
  return claims.sub;
}

const server = createServer(async (request, response) => {
  response.setHeader("Cache-Control", "no-store");
  response.setHeader("Referrer-Policy", "no-referrer");
  response.setHeader("Content-Type", "text/plain; charset=utf-8");
  if (request.headers.host !== "127.0.0.1:3000") {
    response.writeHead(400).end("Use the registered loopback address.");
    return;
  }

  const url = new URL(request.url, origin);
  const browserCookies = (request.headers.cookie ?? "").split(";").map((part) => part.trim());
  if (url.pathname === confirmWritePath) {
    const requestOrigin = request.headers.origin;
    const expected = pendingWrite;
    if (!allowStatusWrite || writeAttempted || request.method !== "POST" ||
        (requestOrigin && requestOrigin !== "null" && requestOrigin !== origin) ||
        !expected || Date.now() >= expected.expires ||
        !browserCookies.includes(`${writeCookieName}=${expected.browserBinding}`)) {
      response.writeHead(403).end("A fresh, matching write confirmation is required.");
      return;
    }
    const submitted = await readConfirmation(request).catch(() => undefined);
    if (pendingWrite !== expected || Date.now() >= expected.expires || submitted !== expected.confirmation) {
      response.writeHead(403).end("The confirmation form is invalid or expired. Reopen the test URL.");
      return;
    }
    pendingWrite = undefined;
    writeAttempted = true;
    response.setHeader("Set-Cookie", writeCookie("", 0));
    try {
      const unchanged = await writeAndVerifyStatus(expected);
      response.end(`Want to Read verified. Reading events unchanged: ${unchanged}.`);
    } catch {
      console.error("Status write or read-back could not be verified. Check the book in Hardcover before any retry.");
      response.writeHead(502).end("Status write or read-back could not be verified. Check Hardcover before any retry.");
    }
    return;
  }
  if (request.method !== "GET") {
    response.writeHead(405).end("Use GET to open the spike.");
    return;
  }

  if (url.pathname === "/" || url.pathname === "/public-only" || url.pathname === "/reading" ||
      url.pathname === "/sync" || url.pathname === "/reread" || url.pathname === writePath) {
    const writeOnly = url.pathname === writePath;
    const publicOnly = url.pathname === "/public-only";
    const readingOnly = url.pathname === "/reading";
    const syncOnly = url.pathname === "/sync";
    const rereadOnly = url.pathname === "/reread";
    if (publicOnly && !listVisibilityFixtures) {
      response.writeHead(409).end("Complete the normal sign-in with public and private test lists first.");
      return;
    }
    if (readingOnly && !catalogueQuery) {
      response.writeHead(409).end("Set HARDCOVER_SPIKE_BOOK_QUERY to a known test book title before starting.");
      return;
    }
    if (writeOnly && (!allowStatusWrite || writeAttempted)) {
      response.writeHead(403).end("This process is not enabled for a fresh status write.");
      return;
    }
    if (writeOnly) pendingWrite = undefined;
    const state = randomValue();
    const verifier = randomValue();
    const nonce = randomValue();
    const visibilityFixtures = publicOnly ? listVisibilityFixtures : undefined;
    pending = { state, verifier, nonce, visibilityFixtures, readingOnly, syncOnly, rereadOnly, writeOnly, expires: Date.now() + 300_000 };
    const requestedScopes = writeOnly ? "openid read:me:content read:catalog:search read:library write:library" :
      readingOnly || syncOnly || rereadOnly ? `openid read:me:content ${catalogueScope} read:library` :
      publicOnly ? "openid read:me:content read:lists:public" : scopes;
    const authorize = new URL("https://hardcover.app/oauth2/authorize");
    authorize.search = new URLSearchParams({
      client_id: clientId,
      redirect_uri: redirectUri,
      response_type: "code",
      scope: requestedScopes,
      state,
      nonce,
      code_challenge: createHash("sha256").update(verifier).digest("base64url"),
      code_challenge_method: "S256",
    });
    response.writeHead(302, { Location: authorize.href, "Set-Cookie": cookie(state, 300) }).end();
    return;
  }

  if (url.pathname !== callbackPath) {
    response.writeHead(404).end("Open the loopback home page to start the test.");
    return;
  }

  if (!pending || Date.now() >= pending.expires ||
      !browserCookies.includes(`${cookieName}=${pending.state}`) ||
      url.searchParams.getAll("state").length !== 1 ||
      url.searchParams.get("state") !== pending.state) {
    response.writeHead(400).end("Missing, expired, or mismatched sign-in attempt.");
    return;
  }

  const { verifier, nonce, visibilityFixtures, readingOnly, syncOnly, rereadOnly, writeOnly } = pending;
  pending = undefined;
  response.setHeader("Set-Cookie", cookie("", 0));
  const authorizationError = url.searchParams.get("error");
  if (url.searchParams.has("error")) {
    const reason = ["invalid_scope", "access_denied", "unauthorized_client", "invalid_request"].includes(authorizationError)
      ? authorizationError : "unrecognized error";
    console.error(`Hardcover authorization returned: ${reason}.`);
    response.writeHead(400).end(`Hardcover authorization returned: ${reason}.`);
    return;
  }

  const code = url.searchParams.get("code");
  if (!code || url.searchParams.getAll("code").length !== 1 ||
      url.searchParams.getAll("iss").length !== 1 ||
      url.searchParams.get("iss") !== issuer) {
    response.writeHead(400).end("Hardcover did not return a valid authorization response.");
    return;
  }

  let stage = "Code exchange";
  try {
    const tokens = await fetchJson(issuer + "/oauth2/token", {
      method: "POST",
      body: new URLSearchParams({
        grant_type: "authorization_code",
        client_id: clientId,
        client_secret: clientSecret,
        redirect_uri: redirectUri,
        code,
        code_verifier: verifier,
      }),
    }, stage);
    stage = "ID token validation";
    const subject = await confirmIdentity(tokens.id_token, nonce);
    console.log("Verified ID token signature and identity claims.");
    if (previousSubject !== undefined) {
      console.log(`Signed subject matches previous sign-in: ${subject === previousSubject}`);
    }
    previousSubject = subject;
    console.log(`Refresh token issued: ${typeof tokens.refresh_token === "string"}`);
    if (rereadOnly) {
      stage = "Target reread lookup";
      await checkTargetRereads(tokens.access_token);
      response.end("Read-only reread check finished. See the terminal for results.");
      return;
    }
    if (syncOnly) {
      stage = "Read-only sync capabilities";
      await checkSyncCapabilities(tokens.access_token);
      response.end("Read-only sync checks finished. See the terminal for results.");
      return;
    }
    if (writeOnly) {
      stage = "Prepare single status write";
      const target = await readTargetBook(tokens.access_token);
      if (target.before?.status_id === wantToRead) {
        console.log("Book already has Want to Read status. No write was needed.");
        response.end("The Quantum Thief is already Want to Read.");
        return;
      }
      const confirmation = randomValue();
      const browserBinding = randomValue();
      pendingWrite = { ...target, confirmation, browserBinding, expires: Date.now() + 300_000 };
      response.setHeader("Set-Cookie", [cookie("", 0), writeCookie(browserBinding, 300)]);
      response.setHeader("Content-Type", "text/html; charset=utf-8");
      response.setHeader("Referrer-Policy", "same-origin");
      response.setHeader("Content-Security-Policy", "default-src 'none'; form-action 'self'; frame-ancestors 'none'; base-uri 'none'");
      response.end(`<!doctype html><html lang="en"><meta charset="utf-8"><title>Confirm Hardcover test</title>
<h1>Set The Quantum Thief by Hannu Rajaniemi to Want to Read?</h1>
<p>Confirm only if you signed in with the dedicated Hardcover test account.</p>
<form action="${confirmWritePath}" method="post">
<input type="hidden" name="confirmation" value="${confirmation}">
<button>Set Want to Read</button></form></html>`);
      return;
    }
    if (readingOnly) {
      stage = "Catalogue and personal reading";
      if (typeof tokens.scope === "string") {
        const granted = tokens.scope.split(/\s+/).filter((scope) => readingScopes.includes(scope));
        console.log(`Relevant scopes reported by token endpoint: ${granted.join(" ") || "(none)"}.`);
      } else {
        console.log("Token endpoint did not report granted scopes.");
      }
      await checkReadingAccess(tokens.access_token);
      response.end("Read-only catalogue and personal reading checks finished. See the terminal for results.");
      return;
    }
    if (visibilityFixtures) {
      stage = "Public-only list visibility";
      if (typeof tokens.scope === "string" && /(?:^|\s)(?:all|read:lists|read:lists:private)(?:\s|$)/.test(tokens.scope)) {
        throw new Error("Public-only grant included broader scope");
      }
      await checkPublicOnlyVisibility(tokens.access_token, visibilityFixtures);
      response.end("Public-only list visibility check finished. See the terminal for results.");
      return;
    }
    stage = "UserInfo";
    const userInfo = await fetchJson(issuer + "/oauth2/userinfo", {
      headers: { Authorization: `Bearer ${tokens.access_token}` },
    }, stage);
    if (userInfo && userInfo.sub !== subject) throw new Error("UserInfo subject mismatch");

    if (userInfo) console.log("Verified matching UserInfo subject.");
    let userId;
    if (scopes.split(/\s+/).includes("read:me:content")) {
      stage = "Owned list enumeration";
      userId = await checkOwnedLists(tokens.access_token);
    }
    if (testTokenLifecycle) {
      stage = "Refresh and revocation";
      await checkTokenLifecycle(tokens.refresh_token, userId);
    }
    response.end(userInfo
      ? "Hardcover sign-in verified. See the terminal for results."
      : "Hardcover ID token verified. UserInfo access was denied. See the terminal for results.");
  } catch {
    console.error(`Hardcover spike stopped at: ${stage}.`);
    response.writeHead(502).end(`Hardcover spike stopped at: ${stage}. See the terminal for details.`);
  }
});

server.listen(listenPort, "127.0.0.1", () => {
  if (listenPort !== 3000) {
    console.log(`Forward browser port 3000 to this server's loopback port ${listenPort}.`);
  }
  console.log(`Open ${origin} in your browser to start.`);
});
