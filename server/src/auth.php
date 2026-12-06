<?php
declare(strict_types=1);
namespace Lanes;
require_once __DIR__ . "/remember.php";
function auth(string $route, \PDO $db, array $config): void
{
    startSession($config);
    if ($route === "/auth/session") {
        requireThat(
            $_SERVER["REQUEST_METHOD"] === "GET",
            "Method not allowed.",
            405,
        );
        echo json_encode(["user" => publicAccount(identity($db, $config))]);
        return;
    }
    if ($route === "/auth/refresh") {
        requireThat(
            $_SERVER["REQUEST_METHOD"] === "POST",
            "Method not allowed.",
            405,
        );
        $data = jsonBody();
        $native = isset($data["remember"]);
        if (!$native) {
            checkOrigin($config);
        }
        $credential = $native
            ? $data["remember"]
            : $_COOKIE["lanes_remember"] ?? "";
        requireThat(is_string($credential), "Invalid remembered account.", 400);
        $result = refreshRemembered($db, $config, $credential);
        if ($native) {
            unset($result["sessionId"]);
            echo json_encode($result);
        } else {
            session_regenerate_id(true);
            $_SESSION["user_id"] = $result["user"]["id"];
            $_SESSION["expires_at"] = time() + 3600;
            $_SESSION["remember_id"] = $result["sessionId"];
            rememberedCookie($config, $result["remember"]);
            // The browser uses HttpOnly cookies; never return credentials to JS.
            query($db, "DELETE FROM api_tokens WHERE token_hash=?", [
                hash("sha256", $result["token"]),
            ]);
            echo json_encode(["user" => $result["user"]]);
        }
        return;
    }
    if ($route === "/auth/exchange") {
        requireThat(
            $_SERVER["REQUEST_METHOD"] === "POST",
            "Method not allowed.",
            405,
        );
        $data = jsonBody();
        $code = $data["code"] ?? "";
        $verifier = $data["verifier"] ?? "";
        requireThat(
            is_string($code) &&
                preg_match('/^[a-f0-9]{64}$/D', $code) &&
                is_string($verifier) &&
                preg_match('/^[a-zA-Z0-9_-]{43,128}$/D', $verifier),
            "Invalid sign-in exchange.",
            400,
        );
        $db->beginTransaction();
        try {
            $ticket = query(
                $db,
                "SELECT * FROM login_tickets WHERE code_hash=? AND expires_at>?",
                [hash("sha256", $code), time()],
            )->fetch();
            $challenge = rtrim(
                strtr(
                    base64_encode(hash("sha256", $verifier, true)),
                    "+/",
                    "-_",
                ),
                "=",
            );
            requireThat(
                is_array($ticket) &&
                    hash_equals($ticket["challenge"], $challenge),
                "Sign-in ticket is invalid or expired.",
                401,
            );
            $used = query($db, "DELETE FROM login_tickets WHERE code_hash=?", [
                $ticket["code_hash"],
            ]);
            requireThat($used->rowCount() === 1, "Ticket already used.", 401);
            $remember =
                ($data["remember"] ?? false) === true
                    ? createRemembered($db, $config, $ticket["user_id"])
                    : null;
            $result = issueAccess(
                $db,
                $ticket["user_id"],
                $remember["id"] ?? null,
            );
            if ($remember) {
                $result["remember"] = $remember["credential"];
            }
            $db->commit();
            echo json_encode($result);
            return;
        } catch (\Throwable $e) {
            if ($db->inTransaction()) {
                $db->rollBack();
            }
            throw $e;
        }
    }
    if ($route === "/auth/logout") {
        requireThat(
            $_SERVER["REQUEST_METHOD"] === "POST",
            "Method not allowed.",
            405,
        );
        $data = jsonBody();
        if (isset($data["remember"])) {
            requireThat(
                is_string($data["remember"]),
                "Invalid remembered account.",
                400,
            );
            $remember = checkRemembered($db, $data["remember"]);
            query($db, "UPDATE remembered_sessions SET revoked=1 WHERE id=?", [
                $remember["id"],
            ]);
        } else {
            identity($db, $config, true);
            if (isset($_SESSION["remember_id"])) {
                query(
                    $db,
                    "UPDATE remembered_sessions SET revoked=1 WHERE id=?",
                    [$_SESSION["remember_id"]],
                );
            }
        }
        $authorization = $_SERVER["HTTP_AUTHORIZATION"] ?? "";
        if (preg_match('/^Bearer (.+)$/', $authorization, $m)) {
            query(
                $db,
                "UPDATE remembered_sessions SET revoked=1 WHERE id IN (SELECT session_id FROM api_tokens WHERE token_hash=?)",
                [hash("sha256", $m[1])],
            );
            query($db, "DELETE FROM api_tokens WHERE token_hash=?", [
                hash("sha256", $m[1]),
            ]);
        }
        $_SESSION = [];
        rememberedCookie($config, "");
        session_destroy();
        echo '{"ok":true}';
        return;
    }
    requireThat(
        in_array($route, ["/auth/start", "/auth/callback"], true),
        "Not found.",
        404,
    );
    requireThat(
        $_SERVER["REQUEST_METHOD"] === "GET",
        "Method not allowed.",
        405,
    );
    foreach (["oidc_issuer", "oidc_client_id", "oidc_client_secret"] as $key) {
        requireThat(
            !empty($config[$key]),
            "Authentication has not been configured.",
            503,
        );
    }
    if ($route === "/auth/start") {
        unset($_SESSION["desktop"]);
        $_SESSION["remember_login"] = ($_GET["remember"] ?? "") === "1";
        if (isset($_GET["callback"])) {
            $callback = desktopCallback($_GET["callback"]);
            $state = $_GET["state"] ?? "";
            $challenge = $_GET["challenge"] ?? "";
            requireThat(
                is_string($state) &&
                    preg_match('/^[a-f0-9]{48}$/D', $state) &&
                    is_string($challenge) &&
                    preg_match('/^[a-zA-Z0-9_-]{43}$/D', $challenge),
                "Invalid desktop sign-in request.",
            );
            $_SESSION["desktop"] = [
                "callback" => $callback,
                "state" => $state,
                "challenge" => $challenge,
            ];
        }
    }
    $oidc = authClient($config);
    $oidc->setRedirectURL(
        rtrim($config["base_url"], "/") . "/api/auth/callback",
    );
    $oidc->setCodeChallengeMethod("S256");
    $oidc->addScope(["openid", "profile", "email"]);
    if (!empty($_SESSION["remember_login"])) {
        $grant = isset($_SESSION["user_id"])
            ? query(
                $db,
                "SELECT user_id FROM oidc_grants WHERE user_id=? AND invalidated=0",
                [$_SESSION["user_id"]],
            )->fetch()
            : false;
        $oidc->addAuthParam(
            $grant
                ? ["access_type" => "offline"]
                : ["access_type" => "offline", "prompt" => "consent"],
        );
    }
    $oidc->authenticate();
    $claims = (array) $oidc->getVerifiedClaims();
    // Identity subjects are exact, case-sensitive values. Never normalize them.
    limitedText($claims["sub"] ?? null, 255);
    limitedText($claims["iss"] ?? null, 500);
    $sub = (string) ($claims["sub"] ?? "");
    $issuer = (string) ($claims["iss"] ?? "");
    requireThat($sub !== "" && $issuer !== "", "Invalid identity claims.", 401);

    $validIssuer =
        rtrim($issuer, "/") === rtrim($config["oidc_issuer"], "/") ||
        (rtrim($config["oidc_issuer"], "/") === "https://accounts.google.com" &&
            rtrim($issuer, "/") === "accounts.google.com");
    requireThat($validIssuer, "Unexpected identity issuer.", 403);

    $email = (string) ($claims["email"] ?? "");
    $name = substr(
        (string) ($claims["name"] ??
            ($claims["preferred_username"] ??
                ($email !== "" ? strstr($email, "@", true) : "Player"))),
        0,
        60,
    );
    if ($name === "") {
        $name = "Player";
    }

    $user = query($db, "SELECT * FROM users WHERE issuer=? AND subject=?", [
        $issuer,
        $sub,
    ])->fetch();

    if ($user) {
        $userId = $user["id"];
        if ($name !== "" && $user["display_name"] !== $name) {
            query($db, "UPDATE users SET display_name=? WHERE id=?", [
                $name,
                $userId,
            ]);
        }
    } else {
        $initialAdmin = false;
        if (!empty($config["initial_admin_email"]) && $email !== "") {
            $initialAdmin =
                strcasecmp($config["initial_admin_email"], $email) === 0;
        }
        if (!$initialAdmin && !empty($config["initial_admin_subject"])) {
            $initialAdmin = $config["initial_admin_subject"] === $sub;
        }
        $role = $initialAdmin ? "admin" : "player";

        $userId = bin2hex(random_bytes(16));
        query(
            $db,
            "INSERT INTO users(id,issuer,subject,display_name,role,created_at) VALUES(?,?,?,?,?,?)",
            [$userId, $issuer, $sub, $name, $role, time()],
        );
    }
    $refresh = $oidc->getRefreshToken();
    if (
        !empty($_SESSION["remember_login"]) &&
        is_string($refresh) &&
        $refresh !== ""
    ) {
        $cipher = authCipher($config, $refresh, "grant:" . $userId);
        // Portable across MySQL and the isolated SQLite integration fixture.
        $existing = query(
            $db,
            "SELECT user_id FROM oidc_grants WHERE user_id=?",
            [$userId],
        )->fetch();
        if ($existing) {
            query(
                $db,
                "UPDATE oidc_grants SET refresh_cipher=?,checked_at=?,invalidated=0 WHERE user_id=?",
                [$cipher, time(), $userId],
            );
        } else {
            query(
                $db,
                "INSERT INTO oidc_grants(user_id,refresh_cipher,checked_at) VALUES(?,?,?)",
                [$userId, $cipher, time()],
            );
        }
    }
    session_regenerate_id(true);
    unset($_SESSION["remember_id"]);
    $_SESSION["user_id"] = $userId;
    $_SESSION["expires_at"] = time() + 28800;
    query($db, "DELETE FROM login_tickets WHERE expires_at<?", [time()]);
    query($db, "DELETE FROM api_tokens WHERE expires_at<?", [time()]);
    if (isset($_SESSION["desktop"])) {
        $desktop = $_SESSION["desktop"];
        unset($_SESSION["desktop"]);
        $code = bin2hex(random_bytes(32));
        query(
            $db,
            "INSERT INTO login_tickets(code_hash,user_id,challenge,expires_at) VALUES(?,?,?,?)",
            [
                hash("sha256", $code),
                $userId,
                $desktop["challenge"],
                time() + 90,
            ],
        );
        header(
            "Location: " .
                $desktop["callback"] .
                "?" .
                http_build_query([
                    "code" => $code,
                    "state" => $desktop["state"],
                ]),
        );
    } else {
        if (!empty($_SESSION["remember_login"])) {
            $remember = createRemembered($db, $config, $userId);
            if ($remember) {
                rememberedCookie($config, $remember["credential"]);
                $_SESSION["remember_id"] = $remember["id"];
                $_SESSION["expires_at"] = time() + 3600;
            }
        }
        header("Location: " . rtrim($config["base_url"], "/") . "/");
    }
    unset($_SESSION["remember_login"]);
    http_response_code(302);
}
