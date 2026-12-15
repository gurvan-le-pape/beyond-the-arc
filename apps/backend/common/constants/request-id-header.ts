// apps/backend/common/constants/request-id-header.ts

/**
 * The response header carrying the request correlation id.
 *
 * Named once because two places have to agree on it: `mintRequestId` writes
 * it on the response, and `main.ts`'s CORS `exposedHeaders` decides whether a
 * cross-origin browser is allowed to read it at all. A mismatch between those
 * is silent — the header is still sent, the browser just never sees it.
 */
export const REQUEST_ID_HEADER = "x-request-id";
