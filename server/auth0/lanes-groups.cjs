/** Auth0 Post Login Action. Configure LANES_CLIENT_ID as an Action secret. */
exports.onExecutePostLogin = async (event, api) => {
  if (
    !event.secrets?.LANES_CLIENT_ID ||
    event.client?.client_id !== event.secrets.LANES_CLIENT_ID
  )
    return;
  const allowed = new Set(["lanes-players", "lanes-admins"]);
  const roles = Array.isArray(event.authorization?.roles)
    ? event.authorization.roles
    : [];
  const groups = roles.filter((role) => allowed.has(role));
  api.idToken.setCustomClaim("https://lanes.example/claims/groups", [
    ...new Set(groups),
  ]);
};
