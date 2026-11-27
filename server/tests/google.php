<?php
declare(strict_types=1);
require_once dirname(__DIR__) . "/src/google-config.php";

function checkGoogle(bool $valid, string $message): void
{
    if (!$valid) {
        throw new RuntimeException($message);
    }
}

$env = [
    "GOOGLE_CLIENT_ID" => "test-client-id.apps.googleusercontent.com",
    "GOOGLE_CLIENT_SECRET" => "test-secret-12345",
    "LANES_BASE_URL" => "https://sorryneedboost.com/lanes/public",
    "LANES_STORAGE_PATH" => sys_get_temp_dir(),
    "INITIAL_ADMIN_EMAIL" => "admin@example.com",
];

$read = static fn(string $key) => $env[$key] ?? false;
$config = \Lanes\googleConfig($read);

checkGoogle(
    $config["base_url"] === "https://sorryneedboost.com/lanes/public",
    "subpath service url",
);
checkGoogle(
    $config["oidc_issuer"] === "https://accounts.google.com",
    "google issuer",
);
checkGoogle(
    $config["oidc_client_id"] === "test-client-id.apps.googleusercontent.com" &&
        $config["oidc_client_secret"] === "test-secret-12345",
    "google credentials mapping",
);
checkGoogle(
    $config["initial_admin_email"] === "admin@example.com",
    "initial admin email",
);

// Invalid base URLs
foreach (
    [
        "http://sorryneedboost.com/lanes/public", // non-local http rejected
        "https://user:pass@sorryneedboost.com", // credentials rejected
        "https://sorryneedboost.com?query=1", // query rejected
    ]
    as $invalidUrl
) {
    try {
        \Lanes\googleConfig(
            static fn(string $name) => $name === "LANES_BASE_URL"
                ? $invalidUrl
                : $env[$name] ?? false,
        );
        throw new RuntimeException("invalid url accepted: " . $invalidUrl);
    } catch (\Lanes\HttpError $e) {
        checkGoogle($e->status === 503, "invalid base url rejected");
        checkGoogle(
            !str_contains($e->getMessage(), $env["GOOGLE_CLIENT_SECRET"]),
            "no credential leak",
        );
    }
}

// Dev URL
$local = \Lanes\googleConfig(
    static fn(string $key) => $key === "LANES_BASE_URL"
        ? "http://127.0.0.1:8080"
        : $env[$key] ?? false,
);
checkGoogle(
    $local["base_url"] === "http://127.0.0.1:8080",
    "local dev origin accepted",
);

echo "Google OAuth environment adapter: issuer/credentials/subpath/dev mapping and validation passed.\n";
