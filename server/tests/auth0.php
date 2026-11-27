<?php
declare(strict_types=1);
require_once dirname(__DIR__) . "/src/auth0-config.php";
function checkAuth0(bool $valid, string $message): void
{
    if (!$valid) {
        throw new RuntimeException($message);
    }
}
$env = [
    "AUTH0_DOMAIN" => "tenant.auth0.com",
    "AUTH0_CLIENT_ID" => "fixture-client",
    "AUTH0_CLIENT_SECRET" => "fixture-only-not-a-real-secret",
    "AUTH0_CALLBACK_URL" => "https://lanes.example/api/auth/callback",
    "LANES_STORAGE_PATH" => sys_get_temp_dir(),
];
$read = static fn(string $key) => $env[$key] ?? false;
$config = \Lanes\auth0Config($read);
checkAuth0(
    $config["base_url"] === "https://lanes.example",
    "callback-derived origin",
);
checkAuth0(
    $config["oidc_issuer"] === "https://tenant.auth0.com/",
    "trailing issuer slash",
);
checkAuth0(
    $config["oidc_client_id"] === "fixture-client" &&
        $config["oidc_client_secret"] === $env["AUTH0_CLIENT_SECRET"],
    "server-only credential mapping",
);
checkAuth0(
    $config["oidc_groups_claim"] === "https://lanes.example/claims/groups",
    "Action claim contract",
);
checkAuth0(
    \Lanes\groupRole(["lanes-players"], $config) === "player",
    "player membership",
);
checkAuth0(
    \Lanes\groupRole(["lanes-players", "lanes-admins"], $config) === "admin",
    "admin precedence",
);
try {
    \Lanes\groupRole([], $config);
    throw new RuntimeException("unassigned identity accepted");
} catch (\Lanes\HttpError $e) {
    checkAuth0($e->status === 403, "unassigned identity rejected");
}
foreach (
    [
        ["AUTH0_DOMAIN", "http://tenant.auth0.com"],
        ["AUTH0_DOMAIN", "tenant.auth0.com/path"],
        ["AUTH0_DOMAIN", "user@tenant.auth0.com"],
        ["LANES_BASE_URL", "http://lanes.example"],
        ["LANES_BASE_URL", "https://user@lanes.example"],
        ["LANES_BASE_URL", "https://lanes.example/portal"],
        ["LANES_BASE_URL", "https://lanes.example?next=evil"],
    ]
    as [$key, $invalid]
) {
    try {
        \Lanes\auth0Config(
            static fn(string $name) => $name === $key
                ? $invalid
                : $env[$name] ?? false,
        );
        throw new RuntimeException("invalid environment accepted");
    } catch (\Lanes\HttpError $e) {
        checkAuth0($e->status === 503, "invalid environment rejected");
        checkAuth0(
            !str_contains($e->getMessage(), $env["AUTH0_CLIENT_SECRET"]),
            "no credential leak",
        );
    }
}
$local = \Lanes\auth0Config(
    static fn(string $key) => $key === "LANES_BASE_URL"
        ? "http://127.0.0.1:8080"
        : $env[$key] ?? false,
);
checkAuth0(
    $local["base_url"] === "http://127.0.0.1:8080",
    "explicit dev origin",
);
echo "Auth0 environment adapter: issuer/callback/credentials/claim mapping, local override, invalid origins and role enforcement passed.\n";
