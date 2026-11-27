const { test } = require("node:test");
const assert = require("node:assert/strict");
const { onExecutePostLogin } = require("../server/auth0/lanes-groups.cjs");
async function run(event) {
  const claims = [];
  await onExecutePostLogin(event, {
    idToken: { setCustomClaim: (...args) => claims.push(args) },
  });
  return claims;
}
test("Auth0 Action affects only the configured LANES application", async () => {
  assert.deepEqual(
    await run({
      client: { client_id: "another" },
      secrets: { LANES_CLIENT_ID: "lanes" },
    }),
    [],
  );
  assert.deepEqual(
    await run({ client: { client_id: "lanes" }, secrets: {} }),
    [],
  );
});
test("Auth0 claims use assigned provider roles and filter duplicate/unrelated roles", async () => {
  const claims = await run({
    client: { client_id: "lanes" },
    secrets: { LANES_CLIENT_ID: "lanes" },
    authorization: {
      roles: ["other", "lanes-players", "lanes-admins", "lanes-players"],
    },
  });
  assert.deepEqual(claims, [
    ["https://lanes.example/claims/groups", ["lanes-players", "lanes-admins"]],
  ]);
});
test("unassigned users cannot grant themselves access through profile metadata", async () => {
  const claims = await run({
    client: { client_id: "lanes" },
    secrets: { LANES_CLIENT_ID: "lanes" },
    user: { user_metadata: { roles: ["lanes-admins"] } },
  });
  assert.deepEqual(claims[0][1], []);
});
