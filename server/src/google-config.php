<?php
declare(strict_types=1);
namespace Lanes;
require_once __DIR__ . "/domain.php";

/** Server-only environment adapter; values must never be sent to the renderer. */
function googleConfig(?callable $read = null): array
{
    $read ??= static fn(string $key) => getenv($key);
    $value = static function (string $key, string $fallback = "") use ($read): string {
        $raw = $read($key);
        return is_string($raw) && $raw !== "" ? $raw : $fallback;
    };

    $base = $value("LANES_BASE_URL", "http://127.0.0.1:8080");
    $base = rtrim($base, "/");
    $url = parse_url($base);
    requireThat(
        is_array($url) &&
            !isset($url["user"]) &&
            !isset($url["pass"]) &&
            !isset($url["query"]) &&
            !isset($url["fragment"]) &&
            !empty($url["host"]) &&
            (($url["scheme"] ?? "") === "https" ||
                (($url["scheme"] ?? "") === "http" &&
                    in_array($url["host"], ["localhost", "127.0.0.1"], true))),
        "Configure LANES_BASE_URL as the service URL (e.g. https://sorryneedboost.com/lanes/public or http://127.0.0.1:8080).",
        503,
    );

    $clientId = $value("GOOGLE_CLIENT_ID");
    requireThat(
        $clientId !== "",
        "Configure GOOGLE_CLIENT_ID.",
        503,
    );

    $clientSecret = $value("GOOGLE_CLIENT_SECRET");
    requireThat(
        $clientSecret !== "",
        "Configure GOOGLE_CLIENT_SECRET.",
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
        "storage_path" => $value("LANES_STORAGE_PATH", dirname(__DIR__) . "/storage"),
        "oidc_issuer" => "https://accounts.google.com",
        "oidc_client_id" => $clientId,
        "oidc_client_secret" => $clientSecret,
        "initial_admin_email" => $value("INITIAL_ADMIN_EMAIL"),
    ];
}
