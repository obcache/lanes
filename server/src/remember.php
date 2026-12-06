<?php
declare(strict_types=1);
namespace Lanes;

function privateAuthFolder(array $config): string
{
    $folder = rtrim($config["storage_path"], "/\\") . "/auth";
    if (!is_dir($folder)) {
        requireThat(
            @mkdir($folder, 0700, true) || is_dir($folder),
            "Cannot open private authentication storage.",
            503,
        );
    }
    return $folder;
}
function authCipher(
    array $config,
    string $value,
    string $context,
    bool $decrypt = false,
): string {
    requireThat(
        extension_loaded("openssl"),
        "Authentication requires OpenSSL.",
        503,
    );
    $handle = fopen(privateAuthFolder($config) . "/key", "c+b");
    requireThat(
        $handle !== false && flock($handle, LOCK_EX),
        "Cannot open authentication key.",
        503,
    );
    try {
        $key = stream_get_contents($handle);
        if ($key === "") {
            $key = random_bytes(32);
            requireThat(
                fwrite($handle, $key) === 32 && fflush($handle),
                "Cannot save authentication key.",
                503,
            );
            @chmod(privateAuthFolder($config) . "/key", 0600);
        }
        requireThat(
            is_string($key) && strlen($key) === 32,
            "Invalid authentication key.",
            503,
        );
    } finally {
        flock($handle, LOCK_UN);
        fclose($handle);
    }
    if ($decrypt) {
        $bytes = base64_decode($value, true);
        requireThat(
            is_string($bytes) && strlen($bytes) > 28,
            "Invalid stored authentication grant.",
            503,
        );
        $plain = openssl_decrypt(
            substr($bytes, 28),
            "aes-256-gcm",
            $key,
            OPENSSL_RAW_DATA,
            substr($bytes, 0, 12),
            substr($bytes, 12, 16),
            $context,
        );
        requireThat(
            is_string($plain),
            "Cannot decrypt authentication grant.",
            503,
        );
        return $plain;
    }
    $iv = random_bytes(12);
    $tag = "";
    $encrypted = openssl_encrypt(
        $value,
        "aes-256-gcm",
        $key,
        OPENSSL_RAW_DATA,
        $iv,
        $tag,
        $context,
    );
    requireThat(
        is_string($encrypted),
        "Cannot protect authentication grant.",
        503,
    );
    return base64_encode($iv . $tag . $encrypted);
}
function publicAccount(array $user): array
{
    return [
        "id" => $user["id"],
        "displayName" => $user["display_name"],
        "role" => $user["role"],
    ];
}
function authClient(array $config): \Jumbojett\OpenIDConnectClient
{
    $autoload = __DIR__ . "/../vendor/autoload.php";
    requireThat(
        is_file($autoload),
        "Install the server Composer dependencies.",
        503,
    );
    require_once $autoload;
    return new \Jumbojett\OpenIDConnectClient(
        $config["oidc_issuer"],
        $config["oidc_client_id"],
        $config["oidc_client_secret"],
    );
}
function rememberedCookie(array $config, string $credential): void
{
    setcookie("lanes_remember", $credential, [
        "expires" => $credential === "" ? time() - 3600 : time() + 7776000,
        "path" =>
            rtrim(parse_url($config["base_url"], PHP_URL_PATH) ?: "", "/") .
            "/api/auth",
        "secure" => str_starts_with($config["base_url"], "https://"),
        "httponly" => true,
        "samesite" => "Lax",
    ]);
}
function checkRemembered(\PDO $db, string $credential): array
{
    requireThat(
        preg_match(
            '/^([a-f0-9]{32})\.([a-f0-9]{64})$/D',
            $credential,
            $match,
        ) === 1,
        "Sign in again to continue.",
        401,
    );
    $session = query(
        $db,
        "SELECT * FROM remembered_sessions WHERE id=? AND revoked=0 AND expires_at>?",
        [$match[1], time()],
    )->fetch();
    $hash = hash("sha256", $match[2]);
    $current =
        is_array($session) && hash_equals($session["secret_hash"], $hash);
    $previous =
        is_array($session) &&
        is_string($session["previous_hash"]) &&
        hash_equals($session["previous_hash"], $hash);
    if ($previous && (int) $session["previous_until"] < time()) {
        query($db, "UPDATE remembered_sessions SET revoked=1 WHERE id=?", [
            $session["id"],
        ]);
    }
    requireThat(
        $current || ($previous && (int) $session["previous_until"] >= time()),
        "Sign in again to continue.",
        401,
    );
    $session["is_current"] = $current;
    return $session;
}
function issueAccess(\PDO $db, string $userId, ?string $sessionId = null): array
{
    $token = bin2hex(random_bytes(32));
    $ttl = $sessionId === null ? 28800 : 3600;
    query(
        $db,
        "INSERT INTO api_tokens(token_hash,user_id,expires_at,session_id) VALUES(?,?,?,?)",
        [hash("sha256", $token), $userId, time() + $ttl, $sessionId],
    );
    $user = query($db, "SELECT * FROM users WHERE id=?", [$userId])->fetch();
    requireThat(
        is_array($user) && in_array($user["role"], ["player", "admin"], true),
        "Account access is unavailable.",
        401,
    );
    return [
        "token" => $token,
        "expiresIn" => $ttl,
        "user" => publicAccount($user),
    ];
}
function createRemembered(\PDO $db, array $config, string $userId): ?array
{
    $grant = query(
        $db,
        "SELECT user_id FROM oidc_grants WHERE user_id=? AND invalidated=0",
        [$userId],
    )->fetch();
    if (!$grant) {
        return null;
    }
    $id = bin2hex(random_bytes(16));
    $secret = bin2hex(random_bytes(32));
    query(
        $db,
        "INSERT INTO remembered_sessions(id,user_id,secret_hash,secret_cipher,expires_at) VALUES(?,?,?,?,?)",
        [
            $id,
            $userId,
            hash("sha256", $secret),
            authCipher($config, $secret, "session:" . $id),
            time() + 7776000,
        ],
    );
    return ["id" => $id, "credential" => $id . "." . $secret];
}
function refreshRemembered(\PDO $db, array $config, string $credential): array
{
    $session = checkRemembered($db, $credential);
    // Serialize provider refresh and local rotation across processes. A short
    // previous-secret grace lets a client recover a lost refresh response.
    $lock = fopen(
        privateAuthFolder($config) .
            "/user-" .
            hash("sha256", $session["user_id"]) .
            ".lock",
        "c+b",
    );
    requireThat(
        $lock !== false && flock($lock, LOCK_EX),
        "Authentication is temporarily unavailable.",
        503,
    );
    try {
        $session = checkRemembered($db, $credential);
        $grant = query(
            $db,
            "SELECT * FROM oidc_grants WHERE user_id=? AND invalidated=0",
            [$session["user_id"]],
        )->fetch();
        requireThat(
            is_array($grant),
            "Account authorization expired. Sign in again.",
            401,
        );
        if ((int) $grant["checked_at"] < time() - 5) {
            try {
                $result = authClient($config)->refreshToken(
                    authCipher(
                        $config,
                        $grant["refresh_cipher"],
                        "grant:" . $session["user_id"],
                        true,
                    ),
                );
            } catch (\Throwable) {
                throw new HttpError(
                    503,
                    "Cannot reach the account provider. Try again when online.",
                );
            }
            if (($result->error ?? "") === "invalid_grant") {
                query(
                    $db,
                    "UPDATE oidc_grants SET invalidated=1 WHERE user_id=?",
                    [$session["user_id"]],
                );
                query(
                    $db,
                    "UPDATE remembered_sessions SET revoked=1 WHERE user_id=?",
                    [$session["user_id"]],
                );
                throw new HttpError(
                    401,
                    "Account authorization was revoked. Sign in again.",
                );
            }
            requireThat(
                is_string($result->access_token ?? null) &&
                    $result->access_token !== "",
                "Account provider is temporarily unavailable.",
                503,
            );
            query(
                $db,
                "UPDATE oidc_grants SET refresh_cipher=?,checked_at=? WHERE user_id=?",
                [
                    isset($result->refresh_token)
                        ? authCipher(
                            $config,
                            $result->refresh_token,
                            "grant:" . $session["user_id"],
                        )
                        : $grant["refresh_cipher"],
                    time(),
                    $session["user_id"],
                ],
            );
        }
        if ($session["is_current"]) {
            $secret = bin2hex(random_bytes(32));
            query(
                $db,
                "UPDATE remembered_sessions SET previous_hash=secret_hash,previous_until=?,secret_hash=?,secret_cipher=?,expires_at=? WHERE id=? AND revoked=0",
                [
                    time() + 120,
                    hash("sha256", $secret),
                    authCipher($config, $secret, "session:" . $session["id"]),
                    time() + 7776000,
                    $session["id"],
                ],
            );
        } else {
            $secret = authCipher(
                $config,
                $session["secret_cipher"],
                "session:" . $session["id"],
                true,
            );
        }
        return issueAccess($db, $session["user_id"], $session["id"]) + [
            "remember" => $session["id"] . "." . $secret,
            "sessionId" => $session["id"],
        ];
    } finally {
        flock($lock, LOCK_UN);
        fclose($lock);
    }
}
