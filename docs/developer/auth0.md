# Auth0 integration

LANES uses Auth0 through its existing PHP OpenID Connect gateway. Browser users
get server sessions; the Windows app still opens the system browser and exchanges
its one-use PKCE-bound ticket for a main-process-only API token. Authentication
uses the established Jumbojett OIDC library. No Auth0 client secret or login token
is placed in React, local user settings, or the Windows package.

## Provisioning completed

The official local Auth0 MCP `auth0_onboarding` and `auth0_get_quickstart_guide`
tools created the application for this React project. Their SPA quickstart was
adapted to LANES' existing PHP authentication boundary: the resulting application
is a **Regular Web Application**, with `client_secret_basic`, authorization-code
grant and RS256. Its callbacks are the supplied public origin plus
`/api/auth/callback`, and `http://127.0.0.1:8080/api/auth/callback` for development.
Browser portal and API remain on one origin; no Auth0 browser CORS origins are
needed. The quickstart enabled the non-verifiable callback confirmation bypass;
the final configuration explicitly restores that setting to false.

The MCP saved public React quickstart settings in ignored root `.env.local`, and
server credentials separately in ignored `server/.env.local`. The React quickstart
variables are unused by LANES' gateway flow. Do not move a client secret into a
`VITE_` variable. The application/domain/action IDs and actual public URL belong
to ignored `server/.auth0-setup.json`, rather than committed source or docs.
Credentials stay in the protected environment file and Auth0's system keychain;
do not print, commit or copy them into artifacts.

`server/auth0/lanes-groups.cjs` is the source of the deployed Post Login Action.
Its `LANES_CLIENT_ID` Action secret scopes execution to this application. It emits
the array-valued ID-token claim `https://lanes.example/claims/groups` from assigned
Auth0 roles, allowing only `lanes-players` and `lanes-admins`. The claim name is a
stable namespace identifier; it is not an endpoint that LANES contacts. User-editable
profile metadata never grants access. The Action is deployed and bound to post-login.
The MCP exposes Action deployment but not trigger binding, so the binding was
completed with the official Auth0 Management SDK using the same authorized session,
preserving existing bindings. The previous binding inventory is in ignored
`.tmp/auth0/bindings-before.json` for rollback.

## Activate the public service

1. Configure a valid HTTPS certificate for the service hostname. The supplied
   public hostname failed certificate hostname validation during this integration;
   do not bypass that check. Confirm the chain and hostname before testing callbacks.
2. Apply the existing database migrations and configure MySQL/private storage as
   described in [deployment](deployment.md). This integration adds no migration.
3. Deploy the rebuilt `dist/server/` tree with `public/` as the sole DocumentRoot.
   Use a private PHP wrapper as `LANES_CONFIG`, requiring the deployed
   `src/auth0-config.php` and returning `\Lanes\auth0Config()`.
4. Supply these **server environment** variables through the host's private
   configuration. PHP/Apache does not automatically load a `.env.local` file:

   - `AUTH0_DOMAIN`, `AUTH0_CLIENT_ID`, `AUTH0_CLIENT_SECRET` from the MCP-saved
     server environment file. Keep it outside the document root and artifacts.
   - `AUTH0_CALLBACK_URL` from that file, or explicit `LANES_BASE_URL` containing
     the public HTTPS origin, without `/api` or a path. The adapter can derive the
     origin from the saved callback's `/api/auth/callback` suffix.
   - `LANES_DB_DSN`, `LANES_DB_USER`, `LANES_DB_PASSWORD` for MySQL/MariaDB.
   - `LANES_STORAGE_PATH`, an external writable directory for private artwork.
   - Optional `AUTH0_GROUPS_CLAIM`, `LANES_PLAYER_GROUP`, `LANES_ADMIN_GROUP` only
     if the Action and server are deliberately changed together.
5. In Auth0 **User Management → Roles**, create `lanes-players` and `lanes-admins`
   if absent and assign them to intended accounts. Admin includes player access.
   No end-user accounts or role assignments were created by onboarding; identities
   without either role receive 403. Assign admins by exact identity, never by a
   display name or by automatically granting the first login.
6. Set the app's Settings API URL to the public origin plus `/api`, and use
   **Profile → Sign in with SSO**. Test browser and Windows sign-in, an unassigned
   account, logout, image sync and score submission. LANES logout revokes its own
   session/token; it does not terminate other applications' Auth0 SSO sessions.

## Local commands and verification

`npm run api:auth0:check` runtime-loads the ignored server environment and reports
only the origin, issuer, callback, claim name and configuration-presence flags.
It never displays the secret and does not test the database connection. Set
`LANES_AUTH0_ENV_FILE` to use a different private filename.

After configuring local MySQL and `LANES_STORAGE_PATH`, run `npm run build` then
`npm run api:dev:auth0`. This launcher uses the registered local port 8080 and
supplies the environment to PHP. `LANES_DEV_BASE_URL` may override the local HTTP
origin, but register the matching callback in Auth0 first.

PHP needs an up-to-date CA trust store for discovery/JWKS/token requests. Set
`curl.cainfo` and `openssl.cafile` in the host's PHP configuration. The local
launcher and live smoke accept `LANES_CA_BUNDLE` as a per-process bundle override.
During QA, a public Mozilla bundle was downloaded over verified HTTPS from
`https://curl.se/ca/cacert.pem` into ignored `.tmp/tools/auth0-cacert.pem`; system
trust and TLS verification were not changed. For that local test session:

```powershell
$env:LANES_CA_BUNDLE = (Resolve-Path '.tmp/tools/auth0-cacert.pem').Path
npm run test:auth0:live
```

`npm test` covers the config adapter, role enforcement, Action client scoping and
untrusted metadata. `test:auth0:live` uses a temporary SQLite fixture solely to
exercise the real Auth0 discovery and redirect, checking authorization-code flow,
S256 challenge, state, nonce, registered callback and Universal Login form. It
does not enter credentials, complete a user login, touch production SQL, or prove
the public host's deployment. Existing `test:api` covers local token exchange and
API authorization. A full real-user callback remains an activation check.
Set `LANES_AUTH0_TEST_DIST=1` to run that live smoke against the rebuilt server
artifact instead of the source tree.

## Rollback

Keep the prior server artifact and private provider config. To revert provider
selection, restore that config and remove only the LANES Action binding from
post-login, preserving all other bindings. The created application can remain
disabled/unreferenced until an operator chooses to remove it. Revoking Auth0's
MCP session is separate from LANES end-user sessions. No schema or local music
data rollback is needed; existing provider identities remain separate by issuer
and subject. Do not automatically merge accounts from different issuers.
