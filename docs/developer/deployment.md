# Deployment Guide

## Runtime layout

The desktop app and PHP service are independent deployments. Build with `npm run api:dependencies`, `npm run manager:stage`, `npm run package`, and `npm run package:installer`; run `npm run deploy:check` before delivery. Staging uses the adjacent companion's built web UI and installer. See [Library Manager integration](library-manager.md) for its release manifest, source contract, migration 004/005 and rollback details. No external host is deployed by the build.

Ship `dist/installer/LANES-<version>-x64.exe` or the complete `dist/LANES-win32-x64/` directory to Windows users. The `-x64` name matches `installer/lanes.iss`; older `-Setup.exe` files can be stale. User data lives outside the installation; uninstalling the app should preserve it. Sign the executable/installer with the organization's certificate before public release if required by its distribution policy.

Upload the complete `dist/server/` tree to a private application directory and expose **only** its `public/` directory. Keep `src/`, `vendor/`, database scripts and configuration outside the public root. PHP 8.2+, MySQL 8+ or MariaDB 10.6+, Apache mod_rewrite and headers support are required. Enable the directory's `.htaccess` overrides, including `Options -Indexes` and `DirectoryIndex`. Root and subdirectory hosting are supported; configure Google base_url and the app's API URL consistently. The shared web manager is at `<public-base>/manager/?page=server`; the manager API is `<public-base>/manager-api`.

Enable PDO MySQL, curl, openssl, GD with PNG/JPEG/WebP support, mbstring, and fileinfo. Set request/body limits high enough for the bounded JSON artwork upload (API cap 30 MB; each of four images capped at 5 MB before base64) and PHP memory sufficient for a 4096×4096 image decode (256 MB recommended). The desktop resizes profile pictures, but the server still bounds and validates every client independently. HTTPS is required except for loopback development. Node is not needed on the PHP host.

## Database and private files

1. Create an empty LANES database using utf8mb4 and a dedicated application account.
2. Back up the database and private assets. Apply migrations 001 through 006 in order on a fresh database, or only unapplied versions on an existing service. Migration 004 is shared with the companion manager and runs once; 005 adds canonical-board/source hashes and indexes; 006 adds remembered account grants/devices and the nullable API-token session link. Existing profiles/scores remain intact. Check schema_migrations first; MySQL DDL commits independently. Deploy this API after its columns/tables exist. Startup never migrates automatically.
3. Copy `server/config.example.php` to an absolute private path outside the document root and artifacts. Fill database connection values, canonical `base_url` (no trailing `/api`), identity-provider settings, and an external writable `storage_path`.
4. Set Apache's `LANES_CONFIG` environment variable to that private filename. PHP reads this variable directly; it does not automatically load `.env` files. Ensure PHP's process can read the config and write private storage and session files. Keep database passwords and OIDC secrets out of the renderer, repository, and `dist/`.
5. Restrict the runtime database user to the application tables. DDL privileges are only needed by the operator applying migrations.

Artwork is decoded and re-encoded to PNG, then stored by hash under the private `storage_path/assets/`. The API returns it only through authenticated profiles. It never serves original executable uploads. Files replaced by a profile are retained for operator cleanup/backup; no automatic garbage collector is included.

## Organization OIDC

Google OAuth is the selected identity provider; see [Google setup](google-oauth.md). The earlier Auth0 integration remains an archived alternative and is not the current authorization policy.

Register the exact `<public-base>/api/auth/callback` URI in Google's web application configuration, including any hosting subpath. Set the private issuer/client credentials and canonical base_url. The established Jumbojett OIDC gateway validates authorization-code/PKCE responses. New Google identities receive the player role unless they match an explicitly configured initial administrator; returning users retain their database role. No renderer-side provider token or client secret is used.

Manage player/admin assignments in MySQL using the existing operator workflow. Admins inherit player reads and can publish/remove catalog songs through the companion manager; all mutations enforce the database role. Protect bootstrap settings and use verified identity values. Operators can revoke remembered devices via `remembered_sessions.revoked` or invalidate a user's `oidc_grants` and associated devices. Existing legacy tokens expire after eight hours; remembered access tokens last one hour.

The desktop opens system-browser sign-in and listens only on a random `127.0.0.1` port. The PHP callback returns a 90-second one-use ticket bound to the desktop's S256 challenge and state. Only a verifier exchange returns an opaque API token. Remembered sign-in requests Google offline access/initial consent, stores the provider refresh grant encrypted on the server, and stores the device credential using Windows encryption. The private key is generated in `storage_path/auth/key`; retain it with protected database backups. A device expires after 90 idle days and rotates at renewal. Provider revocation is checked during renewal; outages retain the remembered login. Tokens never enter renderer/local JSON. Browser users use HttpOnly SameSite=Lax cookies, with origin validation on writes/refresh. Browser portal and API must share an origin. See [remembered login details](remembered-login.md), including logout, acceptance and rollback.

## Verify activation

1. Confirm `/api/health` returns API version 1. This is a liveness check, not a database/auth readiness check.
2. Sign in with a player account on the browser portal; save/load all four profile images and reset theme/avatar. Confirm an older client omitting those fields preserves them, and another account cannot read the picture.
3. Set the desktop Settings API URL to `https://your-host/api` and sign in from Profile.
4. Publish a controlled song/map as an administrator, sync it as a player and complete it. Confirm local results, server statistics and one-best-score boards. Private or older maps must remain local. Verify web manager links, missing-song selection and manager installer download from the deployed subpath.
5. Verify player mutations and forged tokens are refused, repeated score submission is idempotent, and catalog revision/removal/restoration policies preserve personal copies.

Actual MySQL deployment and provider login are external acceptance steps. Automated API integration tests use a temporary SQLite fixture, not a production database or real IdP. Community scores remain unverified client claims despite consistency, checksum, ownership, and rate checks. Do not treat these boards as an anti-cheat system.

## Backup and rollback

Back up the MySQL database, private artwork storage, private configuration, and any session data required by the operator. Protect backups as credentials and user data. Restore into a separate test database/storage directory, verify users/assets/chart hashes/run totals and one best score per player, then switch configuration. Test restoration on the actual MySQL/MariaDB version before going live; only a fixture restore has been automated here.

To roll back app code, redeploy the previous complete `dist/server/` artifact and previous desktop installer. Keep runtime data separate. Migration 001 is additive initial schema; `database/rollback/001_initial.sql` is destructive and intended only for an unused failed initial deployment. For a live deployment, restore a verified pre-migration database backup instead. Do not drop shared tables as a routine code rollback.

Prefer leaving the nullable theme column when rolling back code. `database/rollback/002_theme.sql` removes theme references and its migration record; back up first and retain private artwork files. Older clients cannot read format-2 local maps: restore a pre-upgrade JSON export for a desktop rollback rather than discarding the current library. Format-1 server chart/run records remain intact.

Likewise, prefer leaving `avatar_asset` during a code rollback. `database/rollback/003_avatar.sql` removes picture references and version 3 but retains private files. Back up current local JSON before a desktop rollback: older clients can omit/strip new metadata and avatar fields when they write. Restore the saved JSON when returning to the current client. No production migration or asset cleanup is performed by packaging.
