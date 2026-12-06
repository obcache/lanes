# Google OAuth Integration

LANES uses Google OAuth (OpenID Connect) for authentication through its PHP gateway.
Access control and roles (`player`, `admin`) are managed directly in the MySQL database.

## Architecture

- **Authentication (Google)**:
  - Discovery: `https://accounts.google.com/.well-known/openid-configuration`
  - Scopes: `openid`, `profile`, `email`
  - Grant: Authorization Code Grant with S256 PKCE challenge
  - Claims used: `sub` (Google account ID), `email`, `name`
- **Authorization & Access Control (Database)**:
  - First-time login: Creates user row in `users` table with default role `'player'` (or `'admin'` if matching `initial_admin_email`).
  - Returning login: Authenticates the identity and preserves the database `role`.
  - Roles are administered directly in MySQL (`UPDATE users SET role = 'admin' WHERE ...`) or via database tools.

## Google Cloud Console Configuration

1. **OAuth Consent Screen**:
   - User Type: **External** (or **Internal** if using a Google Workspace organization)
   - App Name: `LANES`
   - Scopes: `openid`, `.../auth/userinfo.email`, `.../auth/userinfo.profile`
   - Test Users: Include developer and tester Google email addresses while in Testing status.
2. **Credentials**:
   - Type: **Web application**
   - Authorized redirect URIs:
     - Development: `http://127.0.0.1:8080/api/auth/callback`
     - Production: `https://sorryneedboost.com/lanes/public/api/auth/callback`

## Server Configuration

Server credentials reside in private configuration outside the public document root:
- `server/config.local.php` (or via `LANES_CONFIG` environment variable):
  ```php
  return [
      "base_url" => "https://sorryneedboost.com/lanes/public",
      "db_dsn" => "mysql:host=127.0.0.1;dbname=lanes;charset=utf8mb4",
      "db_user" => "lanes",
      "db_password" => "YOUR_DB_PASSWORD",
      "storage_path" => __DIR__ . "/storage",
      "oidc_issuer" => "https://accounts.google.com",
      "oidc_client_id" => "YOUR_GOOGLE_CLIENT_ID",
      "oidc_client_secret" => "YOUR_GOOGLE_CLIENT_SECRET",
      "initial_admin_email" => "admin@example.com",
  ];
  ```

## Local Verification Commands

Remembered login requires migration 006, OpenSSL and private writable `storage_path/auth/`. LANES requests offline access on remembered sign-in, with consent when a usable grant is absent. Validate initial consent and revoke/reconnect behavior in the deployed Google project. Google OAuth applications left in Testing can expire refresh grants according to the project's provider policy, requiring sign-in again. See [remembered login and deployment](remembered-login.md); no refresh/client secret is delivered to the renderer.

- `npm run api:google:check`: Inspects configuration and origin mapping without leaking secrets.
- `npm run test:google:live`: Live smoke test validating Google discovery, PKCE challenge, state, nonce, and HTTP 200 on Google sign-in.
