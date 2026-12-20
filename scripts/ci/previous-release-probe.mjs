// Requests every GET endpoint of an OpenAPI document, once bare and once per optional
// parameter, and exits 1 unless each answers 2xx. Run by previous-release-check.sh in
// the backend image, whose Node it uses:
//
//   node - <base url> < previous-release-probe.mjs      with the document in $OPENAPI
const base = process.argv[2];
const { paths } = JSON.parse(process.env.OPENAPI);

async function get(path) {
  try {
    const response = await fetch(base + path, {
      signal: AbortSignal.timeout(20_000),
    });
    return {
      ok: response.ok,
      status: response.status,
      body: await response.text(),
    };
  } catch (error) {
    return { ok: false, status: 0, body: String(error) };
  }
}

const failures = [];
async function check(path) {
  const answer = await get(path);
  if (!answer.ok) failures.push(`  ${answer.status} ${path}`);
  return answer;
}

/** The id of a list endpoint's first record; its data is an array or a page of one. */
async function firstId(path) {
  const { ok, body } = await check(path);
  if (!ok) return undefined;
  const { data } = JSON.parse(body);
  const records = Array.isArray(data)
    ? data
    : Object.values(data).find(Array.isArray);
  if (!records?.length)
    failures.push(`  ${path} lists nothing to request by id`);
  return records?.[0]?.id;
}

const ids = {};
for (const resource of [
  "leagues",
  "committees",
  "clubs",
  "championships",
  "teams",
  "players",
  "matches",
]) {
  ids[resource] = await firstId(`/api/${resource}`);
}
const championship = await get(`/api/championships/${ids.championships}`);
ids.pools = championship.ok
  ? JSON.parse(championship.body).data.pools[0].id
  : undefined;

const byName = {
  committeeId: ids.committees,
  leagueId: ids.leagues,
  clubId: ids.clubs,
  poolId: ids.pools,
  date: "2026-11-07",
  search: "bas",
};
const value = ({ name, schema }) =>
  byName[name] ?? schema.enum?.[0] ?? schema.items?.enum?.[0] ?? 1;

const requests = [];
for (const [path, { get: operation }] of Object.entries(paths)) {
  // /api/health also checks the disk, which says nothing about the schema.
  if (!operation || !path.startsWith("/api/") || path === "/api/health")
    continue;
  const id = ids[path.split("/")[2]];
  // Its list failed, which is reported already.
  if (path.includes("{id}") && id === undefined) continue;
  // A required parameter goes on every request, the bare one included: without
  // it the answer is a 400 whatever the schema.
  const query = (parameters) =>
    parameters
      .map((p) => `${p.name}=${encodeURIComponent(value(p))}`)
      .join("&");
  const queryParameters = (operation.parameters ?? []).filter(
    (parameter) => parameter.in === "query",
  );
  const required = queryParameters.filter((parameter) => parameter.required);
  const url = path.replace("{id}", id);
  const bare = required.length ? `${url}?${query(required)}` : url;
  requests.push(bare);
  for (const parameter of queryParameters) {
    if (!parameter.required)
      requests.push(`${url}?${query([...required, parameter])}`);
  }
}

for (const request of requests) await check(request);

const failed = new Set(failures);
for (const failure of failed) console.log(failure);
console.log(`${requests.length} requests, ${failed.size} failed`);
process.exit(failed.size ? 1 : 0);
