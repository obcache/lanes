<?php
declare(strict_types=1);
namespace Lanes;
require_once __DIR__ . "/domain.php";

/** Server-only environment adapter; values must never be sent to the renderer. */
function auth0Config(?callable $read = null): array
{
    $read ??= static fn(string $key) => getenv($key);
    $value = static function (string $key, string $fallback = "") use (
        $read,
    ): string {
        $raw = $read($key);
        return is_string($raw) && $raw !== "" ? $raw : $fallback;
    };
    $domain = trim($value("AUTH0_DOMAIN"));
    if (str_starts_with($domain, "https://")) {
        $domain = substr($domain, 8);
    }
    $domain = rtrim($domain, "/");
    requireThat(
        (bool) preg_match(
            '/^(?=.{1,253}$)(?:[a-z0-9](?:[a-z0-9-]*[a-z0-9])?\.)+[a-z]{2,}$/iD',
            $domain,
        ),
        "Configure AUTH0_DOMAIN as an HTTPS tenant hostname.",
        503,
    );
    $callback = $value("AUTH0_CALLBACK_URL");
    $suffix = "/api/auth/callback";
    $base = $value(
        "LANES_BASE_URL",
        str_ends_with($callback, $suffix)
            ? substr($callback, 0, -strlen($suffix))
            : "",
    );
    $base = rtrim($base, "/");
    $url = parse_url($base);
    requireThat(
        is_array($url) &&
            !isset($url["user"]) &&
            !isset($url["pass"]) &&
            !isset($url["query"]) &&
            !isset($url["fragment"]) &&
            empty($url["path"]) &&
            !empty($url["host"]) &&
            (($url["scheme"] ?? "") === "https" ||
                (($url["scheme"] ?? "") === "http" &&
                    in_array($url["host"], ["localhost", "127.0.0.1"], true))),
        "Configure LANES_BASE_URL as the HTTPS service origin (local HTTP is allowed).",
        503,
    );
    return [
        "base_url" => $base,
        "db_dsn" => $value(
            "LANES_DB_DSN",
            "mysql:host=127.0.0.1;dbname=lanes;charset=utf8mb4",
        ),
        "db_user" => $value("LANES_DB_USER", "lanes"),
        "db_password" => $value("LANES_DB_PASSWORD"),
        "storage_path" => $value("LANES_STORAGE_PATH"),
        "oidc_issuer" => "https://" . strtolower($domain) . "/",
        "oidc_client_id" => $value("AUTH0_CLIENT_ID"),
        "oidc_client_secret" => $value("AUTH0_CLIENT_SECRET"),
        // A stable claim identifier, not a URL that LANES fetches.
        "oidc_groups_claim" => $value(
            "AUTH0_GROUPS_CLAIM",
            "https://lanes.example/claims/groups",
        ),
        "player_group" => $value("LANES_PLAYER_GROUP", "lanes-players"),
        "admin_group" => $value("LANES_ADMIN_GROUP", "lanes-admins"),
    ];
}
