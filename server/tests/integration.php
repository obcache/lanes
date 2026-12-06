<?php
declare(strict_types=1);
// Isolated HTTP/database fixture. SQLite is used only here; production migrations target MySQL.
if (
    !extension_loaded("pdo_sqlite") ||
    !extension_loaded("curl") ||
    !extension_loaded("gd")
) {
    fwrite(
        STDERR,
        "Enable pdo_sqlite, curl and gd for this test. Use npm run test:api.\n",
    );
    exit(1);
}
$root = dirname(__DIR__, 2);
$tmp = sys_get_temp_dir() . "/lanes-api-" . bin2hex(random_bytes(5));
mkdir($tmp, 0700, true);
$db = new PDO("sqlite:" . $tmp . "/test.db");
$db->setAttribute(PDO::ATTR_ERRMODE, PDO::ERRMODE_EXCEPTION);
$db->exec(
    "CREATE TABLE users(id TEXT PRIMARY KEY,issuer TEXT,subject TEXT,display_name TEXT,role TEXT,background_asset TEXT,lane_asset TEXT,created_at INTEGER);CREATE TABLE api_tokens(token_hash TEXT PRIMARY KEY,user_id TEXT,expires_at INTEGER);CREATE TABLE login_tickets(code_hash TEXT PRIMARY KEY,user_id TEXT,challenge TEXT,expires_at INTEGER);CREATE TABLE charts(track_hash TEXT,track_id TEXT,title TEXT,artist TEXT,duration REAL,difficulty TEXT,chart_hash TEXT PRIMARY KEY,note_count INTEGER,chart_json TEXT);CREATE TABLE runs(id TEXT PRIMARY KEY,user_id TEXT,chart_hash TEXT,track_id TEXT,difficulty TEXT,total INTEGER,perfect INTEGER,good INTEGER,miss INTEGER,max_combo INTEGER,score INTEGER,accuracy REAL,submitted_at INTEGER);",
);
$db->exec(
    "CREATE TABLE schema_migrations(version INTEGER PRIMARY KEY,applied_at TEXT DEFAULT CURRENT_TIMESTAMP);INSERT INTO schema_migrations(version) VALUES(1)",
);
$db->exec(
    file_get_contents($root . "/server/database/migrations/002_theme.sql"),
);
$db->exec(
    file_get_contents($root . "/server/database/migrations/003_avatar.sql"),
);
// Translate MySQL-only table/index syntax for this isolated fixture; production uses unchanged 004.
$catalogSql = file_get_contents(
    $root . "/server/database/migrations/004_library_catalog.sql",
);
$catalogSql = preg_replace(
    '/^\s*(INDEX |UNIQUE KEY |FOREIGN KEY).*$/m',
    "",
    $catalogSql,
);
$catalogSql = str_replace(
    "BIGINT UNSIGNED AUTO_INCREMENT PRIMARY KEY",
    "INTEGER PRIMARY KEY AUTOINCREMENT",
    $catalogSql,
);
$catalogSql = preg_replace(
    "/\) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4;/",
    ");",
    $catalogSql,
);
$catalogSql = preg_replace("/,\s*\)/", ")", $catalogSql);
$db->exec($catalogSql);
$db->exec(
    file_get_contents(
        $root . "/server/database/migrations/005_catalog_leaderboards.sql",
    ),
);
$token = bin2hex(random_bytes(32));
$db->exec(
    str_replace(
        ") ENGINE=InnoDB DEFAULT CHARSET=utf8mb4;",
        ");",
        file_get_contents(
            $root . "/server/database/migrations/006_remembered_login.sql",
        ),
    ),
);
$otherToken = bin2hex(random_bytes(32));
$db->prepare(
    "INSERT INTO users(id,issuer,subject,display_name,role,created_at) VALUES(?,?,?,?,?,?)",
)->execute([
    "fixture",
    "https://fixture.invalid",
    "fixture",
    "Fixture Player",
    "player",
    time(),
]);
$db->prepare(
    "INSERT INTO users(id,issuer,subject,display_name,role,created_at) VALUES(?,?,?,?,?,?)",
)->execute([
    "other",
    "https://fixture.invalid",
    "other",
    "Other Player",
    "player",
    time(),
]);
$db->prepare(
    "INSERT INTO api_tokens(token_hash,user_id,expires_at) VALUES(?,?,?)",
)->execute([hash("sha256", $token), "fixture", time() + 300]);
$db->prepare(
    "INSERT INTO api_tokens(token_hash,user_id,expires_at) VALUES(?,?,?)",
)->execute([hash("sha256", $otherToken), "other", time() + 300]);
$socket = stream_socket_server("tcp://127.0.0.1:0");
$address = stream_socket_get_name($socket, false);
fclose($socket);
$port = (int) substr(strrchr($address, ":"), 1);
$base = "http://127.0.0.1:" . $port;
$providerSocket = stream_socket_server("tcp://127.0.0.1:0");
$providerAddress = stream_socket_get_name($providerSocket, false);
fclose($providerSocket);
$providerBase = "http://" . $providerAddress;
file_put_contents($tmp . "/provider-state.json", '"valid"');
file_put_contents(
    $tmp . "/provider.php",
    '<?php header("Content-Type: application/json"); $base="http://".$_SERVER["HTTP_HOST"]; if(str_contains($_SERVER["REQUEST_URI"],".well-known")) {echo json_encode(["issuer"=>$base,"token_endpoint"=>$base."/token","token_endpoint_auth_methods_supported"=>["client_secret_basic"]]);} else { $state=json_decode(file_get_contents(__DIR__."/provider-state.json")); if($state==="valid") echo json_encode(["access_token"=>"fixture-provider-access","token_type"=>"Bearer"]); else {http_response_code($state==="revoked"?400:503);echo json_encode(["error"=>$state==="revoked"?"invalid_grant":"temporarily_unavailable"]);} }',
);
$provider = proc_open(
    [PHP_BINARY, "-S", $providerAddress, $tmp . "/provider.php"],
    [
        0 => ["pipe", "r"],
        1 => ["file", $tmp . "/provider.log", "a"],
        2 => ["file", $tmp . "/provider.log", "a"],
    ],
    $providerPipes,
);
file_put_contents(
    $tmp . "/config.php",
    "<?php return " .
        var_export(
            [
                "base_url" => $base,
                "db_dsn" => "sqlite:" . $tmp . "/test.db",
                "storage_path" => $tmp . "/storage",
                "oidc_issuer" => $providerBase,
                "oidc_client_id" => "isolated-fixture",
                "oidc_client_secret" => "isolated-fixture-secret",
            ],
            true,
        ) .
        ";",
);
$env = getenv();
$env["LANES_CONFIG"] = $tmp . "/config.php";
$process = proc_open(
    [
        PHP_BINARY,
        "-d",
        "date.timezone=America/Chicago",
        "-d",
        "extension=pdo_sqlite",
        "-d",
        "extension=gd",
        "-d",
        "extension=curl",
        "-d",
        "extension=openssl",
        "-S",
        "127.0.0.1:" . $port,
        "-t",
        $root . "/server/public",
        $root . "/server/router.php",
    ],
    [
        0 => ["pipe", "r"],
        1 => ["file", $tmp . "/server.log", "a"],
        2 => ["file", $tmp . "/server.log", "a"],
    ],
    $pipes,
    $root,
    $env,
);
function req(
    string $path,
    string $method = "GET",
    ?array $body = null,
    ?string $auth = null,
): array {
    global $base;
    $curl = curl_init($base . "/api" . $path);
    $headers = ["Content-Type: application/json"];
    if ($auth) {
        $headers[] = "Authorization: Bearer " . $auth;
    }
    curl_setopt_array($curl, [
        CURLOPT_RETURNTRANSFER => true,
        CURLOPT_CUSTOMREQUEST => $method,
        CURLOPT_HTTPHEADER => $headers,
        CURLOPT_TIMEOUT => 5,
    ]);
    if ($body !== null) {
        curl_setopt(
            $curl,
            CURLOPT_POSTFIELDS,
            json_encode($body, JSON_PRESERVE_ZERO_FRACTION),
        );
    }
    $raw = curl_exec($curl);
    $status = curl_getinfo($curl, CURLINFO_RESPONSE_CODE);
    return [$status, is_string($raw) ? json_decode($raw, true) : null];
}
function test(bool $value, string $name): void
{
    if (!$value) {
        throw new RuntimeException("FAIL " . $name);
    }
    echo "PASS " . $name . "\n";
}
try {
    for ($i = 0; $i < 40; $i++) {
        usleep(50000);
        if (req("/health")[0] === 200) {
            break;
        }
    }
    test(
        (int) $db
            ->query("SELECT MAX(version) FROM schema_migrations")
            ->fetchColumn() === 6,
        "migrations 002 through 006 on schema-1 fixture",
    );
    test(req("/health")[0] === 200, "health route");
    test(req("/profile")[0] === 401, "authentication required");
    test(
        req("/profile", "GET", null, str_repeat("0", 64))[0] === 401,
        "reject forged bearer token",
    );
    test(
        req("/profile", "GET", null, $token)[1]["profile"]["displayName"] ===
            "Fixture Player",
        "authenticated profile",
    );
    $image = imagecreatetruecolor(32, 32);
    $color = imagecolorallocate($image, 170, 240, 80);
    imagefill($image, 0, 0, $color);
    ob_start();
    imagepng($image);
    $png = ob_get_clean();
    $uri = "data:image/png;base64," . base64_encode($png);
    test(
        req(
            "/profile",
            "PUT",
            [
                "schemaVersion" => 1,
                "displayName" => "Updated Player",
                "background" => $uri,
                "theme" => $uri,
                "avatar" => $uri,
                "laneSkin" => $uri,
            ],
            $token,
        )[0] === 200,
        "validated artwork upload",
    );
    $profile = req("/profile", "GET", null, $token)[1]["profile"];
    test(
        $profile["displayName"] === "Updated Player" &&
            str_starts_with($profile["background"], "data:image/png;base64,") &&
            str_starts_with($profile["theme"], "data:image/png;base64,") &&
            str_starts_with($profile["avatar"], "data:image/png;base64,"),
        "uploaded appearance round trip",
    );
    req(
        "/profile",
        "PUT",
        [
            "schemaVersion" => 1,
            "displayName" => "Older client",
            "background" => "",
            "laneSkin" => "",
        ],
        $token,
    );
    test(
        req("/profile", "GET", null, $token)[1]["profile"]["theme"] !== "" &&
            req("/profile", "GET", null, $token)[1]["profile"]["avatar"] !== "",
        "older client preserves theme and avatar",
    );
    req(
        "/profile",
        "PUT",
        [
            "schemaVersion" => 1,
            "displayName" => "Updated Player",
            "background" => $uri,
            "laneSkin" => $uri,
            "theme" => "",
        ],
        $token,
    );
    test(
        req("/profile", "GET", null, $token)[1]["profile"]["theme"] === "",
        "theme reset",
    );
    test(
        req(
            "/profile",
            "PUT",
            [
                "schemaVersion" => 1,
                "displayName" => "Updated Player",
                "background" => $uri,
                "laneSkin" => $uri,
                "theme" => "",
                "avatar" => "",
            ],
            $token,
        )[0] === 200 &&
            req("/profile", "GET", null, $token)[1]["profile"]["avatar"] === "",
        "profile picture reset",
    );
    test(
        req(
            "/profile",
            "PUT",
            [
                "schemaVersion" => 1,
                "displayName" => "Bad",
                "background" => "data:image/svg+xml;base64,PHN2Zy8+",
                "laneSkin" => "",
            ],
            $token,
        )[0] === 422,
        "reject executable artwork",
    );
    $chart = [
        "version" => 2,
        "difficulty" => "beginner",
        "notes" => [
            ["time" => 1, "lane" => 0, "duration" => 0.8],
            ["time" => 2, "lane" => 2],
        ],
    ];
    $serialized = json_encode($chart);
    $chartHash = hash("sha256", $serialized);
    $registration = [
        "trackId" => "demo-test",
        "title" => "Fixture Song",
        "artist" => "Test",
        "duration" => 3,
        "chart" => $chart,
        "serializedChart" => $serialized,
        "chartHash" => $chartHash,
    ];
    test(
        req("/charts", "POST", $registration, $token)[0] === 409,
        "unpublished charts cannot create online boards",
    );
    $publishedTrack = [
        "id" => "demo-test",
        "title" => "Fixture Song",
        "artist" => "Test",
        "duration" => 3,
        "bpm" => 120,
        "favorite" => false,
        "art" => 0,
        "importedAt" => "2026-11-07T12:00:00Z",
        "metadata" => [
            "album" => "",
            "trackNumber" => "",
            "year" => null,
            "duration" => null,
            "sampleRate" => null,
            "bitrate" => null,
            "albumArt" => "",
        ],
        "charts" => [],
    ];
    foreach (["beginner", "normal", "expert", "pro"] as $diff) {
        $publishedTrack["charts"][$diff] = [...$chart, "difficulty" => $diff];
    }
    $db->prepare("INSERT INTO library_catalog VALUES(?,?,1,0,0,1,?)")->execute([
        "demo-test",
        json_encode($publishedTrack),
        time(),
    ]);
    test(req("/catalog")[0] === 401, "catalog requires sign in");
    test(
        req("/catalog", "GET", null, $token)[1]["entries"][0]["track"]["id"] ===
            "demo-test",
        "game reads manager catalog truth",
    );
    test(
        req("/catalog/demo-test", "GET", null, $token)[1]["entry"][
            "revision"
        ] === 1,
        "single-song revision check reads same catalog",
    );
    test(
        req(
            "/leaderboards?track=demo-private&difficulty=beginner",
            "GET",
            null,
            $token,
        )[0] === 409,
        "unpublished leaderboard rejected",
    );
    test(
        req("/charts", "POST", $registration, $token)[0] === 200,
        "chart registration",
    );
    $db->prepare(
        "INSERT INTO charts(track_id,title,artist,duration,difficulty,chart_hash,note_count,chart_json) VALUES(?,?,?,?,?,?,?,?)",
    )->execute([
        "demo-test",
        "Legacy fixture",
        "Test",
        3,
        "beginner",
        $chartHash,
        2,
        $serialized,
    ]);
    test(
        req("/charts", "POST", $registration, $token)[0] === 200 &&
            $db
                ->query(
                    "SELECT catalog_hash FROM charts WHERE chart_hash='$chartHash'",
                )
                ->fetchColumn() !== null,
        "matching legacy registration is revalidated for historical boards",
    );
    test(
        req(
            "/charts",
            "POST",
            [...$registration, "chartHash" => str_repeat("0", 64)],
            $token,
        )[0] === 422,
        "reject mismatched chart hash",
    );
    $run = [
        "id" => "06021af8-6b5f-4826-9a1d-737c9983628e",
        "trackId" => "demo-test",
        "difficulty" => "beginner",
        "chartHash" => $chartHash,
        "total" => 2,
        "perfect" => 1,
        "good" => 1,
        "miss" => 0,
        "score" => 1500,
        "accuracy" => 75,
        "maxCombo" => 2,
    ];
    test(
        req("/runs", "POST", [...$run, "score" => 999999], $token)[0] === 422,
        "reject manipulated score",
    );
    test(req("/runs", "POST", $run, $token)[0] === 200, "score submission");
    test(
        req(
            "/runs",
            "POST",
            [...$run, "expectedUserId" => "other"],
            $token,
        )[0] === 409,
        "score cannot be reassigned during account switch",
    );
    test(
        req("/runs", "POST", $run, $token)[1]["duplicate"] === true,
        "idempotent score retry",
    );
    test(
        req("/runs", "POST", $run, $otherToken)[0] === 409,
        "run ownership boundary",
    );
    $board = req(
        "/leaderboards?track=demo-test&difficulty=beginner&chartHash=" .
            $chartHash,
        "GET",
        null,
        $token,
    );
    test(
        count($board[1]["entries"]) === 1 &&
            $board[1]["entries"][0]["score"] === 1500,
        "leaderboard population",
    );
    test(
        req("/profile", "GET", null, $token)[1]["stats"]["plays"] === 1,
        "aggregate statistics",
    );
    test(
        count(
            req(
                "/leaderboards?track=demo-test&difficulty=beginner&chartHash=" .
                    str_repeat("0", 64),
                "GET",
                null,
                $token,
            )[1]["entries"],
        ) === 1,
        "client hash cannot override canonical server board",
    );
    $second = [
        ...$run,
        "id" => "16021af8-6b5f-4826-9a1d-737c9983628e",
        "perfect" => 2,
        "good" => 0,
        "score" => 2000,
        "accuracy" => 100,
    ];
    test(req("/runs", "POST", $second, $token)[0] === 200, "improved score");
    $board = req(
        "/leaderboards?track=demo-test&difficulty=beginner&chartHash=" .
            $chartHash,
        "GET",
        null,
        $token,
    );
    test(
        count($board[1]["entries"]) === 1 &&
            $board[1]["entries"][0]["score"] === 2000,
        "one best score per player",
    );
    $twin = [
        ...$publishedTrack,
        "id" => "demo-twin",
        "title" => "Same pattern, another song",
    ];
    $db->prepare("INSERT INTO library_catalog VALUES(?,?,1,0,0,1,?)")->execute([
        "demo-twin",
        json_encode($twin),
        time(),
    ]);
    $twinRegistration = req(
        "/charts",
        "POST",
        [...$registration, "trackId" => "demo-twin"],
        $token,
    );
    test(
        $twinRegistration[0] === 200 &&
            $twinRegistration[1]["chartHash"] !== $chartHash,
        "identical patterns can register for different songs",
    );
    $twinRun = [
        ...$run,
        "id" => "46021af8-6b5f-4826-9a1d-737c9983628e",
        "trackId" => "demo-twin",
    ];
    test(
        req("/runs", "POST", $twinRun, $token)[0] === 200 &&
            req(
                "/leaderboards?track=demo-twin&difficulty=beginner",
                "GET",
                null,
                $token,
            )[1]["entries"][0]["score"] === 1500 &&
            req(
                "/leaderboards?track=demo-test&difficulty=beginner",
                "GET",
                null,
                $token,
            )[1]["entries"][0]["score"] === 2000,
        "identical patterns keep audio identities and boards separate",
    );
    $db->exec(
        "DELETE FROM runs WHERE id='46021af8-6b5f-4826-9a1d-737c9983628e'",
    );
    $edited = $chart;
    $edited["notes"][0]["time"] = 0.5;
    $editedJson = json_encode($edited);
    test(
        req(
            "/charts",
            "POST",
            [
                ...$registration,
                "chart" => $edited,
                "serializedChart" => $editedJson,
                "chartHash" => hash("sha256", $editedJson),
            ],
            $token,
        )[0] === 409,
        "private edited map rejected",
    );
    // Key order and numeric spelling must not split one published map into multiple boards.
    $equivalent = [
        "notes" => [
            ["duration" => 0.8, "lane" => 0, "time" => 1.0],
            ["lane" => 2, "time" => 2.0],
        ],
        "difficulty" => "beginner",
        "version" => 2,
    ];
    $equivalentJson = json_encode($equivalent, JSON_PRESERVE_ZERO_FRACTION);
    $equivalentHash = hash("sha256", $equivalentJson);
    test(
        req(
            "/charts",
            "POST",
            [
                ...$registration,
                "chart" => $equivalent,
                "serializedChart" => $equivalentJson,
                "chartHash" => $equivalentHash,
            ],
            $token,
        )[0] === 200,
        "equivalent JSON maps use canonical fingerprint",
    );
    test(
        req(
            "/runs",
            "POST",
            [
                ...$run,
                "id" => "26021af8-6b5f-4826-9a1d-737c9983628e",
                "chartHash" => $equivalentHash,
            ],
            $token,
        )[0] === 200,
        "equivalent map result accepted",
    );
    test(
        count(
            req(
                "/leaderboards?track=demo-test&difficulty=beginner",
                "GET",
                null,
                $token,
            )[1]["entries"],
        ) === 1,
        "equivalent JSON hashes share one best per player",
    );
    // Remove this extra fixture result so existing restore assertions retain their intended count.
    $db->exec(
        "DELETE FROM runs WHERE id='26021af8-6b5f-4826-9a1d-737c9983628e'",
    );
    $publishedTrack["charts"]["beginner"] = $edited;
    $db->prepare(
        "UPDATE library_catalog SET track_json=?,revision=2 WHERE track_id=?",
    )->execute([json_encode($publishedTrack), "demo-test"]);
    test(
        count(
            req(
                "/leaderboards?track=demo-test&difficulty=beginner",
                "GET",
                null,
                $token,
            )[1]["entries"],
        ) === 0,
        "catalog map revision excludes old scores without deleting history",
    );
    test(
        req(
            "/runs",
            "POST",
            [...$run, "id" => "36021af8-6b5f-4826-9a1d-737c9983628e"],
            $token,
        )[0] === 409,
        "stale published map score rejected",
    );
    $db->exec(
        "UPDATE library_catalog SET deleted=1 WHERE track_id='demo-test'",
    );
    test(
        req(
            "/leaderboards?track=demo-test&difficulty=beginner",
            "GET",
            null,
            $token,
        )[0] === 409,
        "removed song board unavailable",
    );
    $code = bin2hex(random_bytes(32));
    $verifier = rtrim(strtr(base64_encode(random_bytes(32)), "+/", "-_"), "=");
    $challenge = rtrim(
        strtr(base64_encode(hash("sha256", $verifier, true)), "+/", "-_"),
        "=",
    );
    $db->prepare("INSERT INTO login_tickets VALUES(?,?,?,?)")->execute([
        hash("sha256", $code),
        "fixture",
        $challenge,
        time() + 90,
    ]);
    test(
        req("/auth/exchange", "POST", [
            "code" => $code,
            "verifier" => str_repeat("x", 43),
        ])[0] === 401,
        "PKCE verifier enforced",
    );
    $exchanged = req("/auth/exchange", "POST", [
        "code" => $code,
        "verifier" => $verifier,
    ]);
    test(
        $exchanged[0] === 200 && strlen($exchanged[1]["token"]) === 64,
        "single-use desktop login exchange",
    );
    test(
        req("/auth/exchange", "POST", [
            "code" => $code,
            "verifier" => $verifier,
        ])[0] === 401,
        "replayed login ticket rejected",
    );
    require_once $root . "/server/src/bootstrap.php";
    require_once $root . "/server/src/remember.php";
    $fixtureConfig = require $tmp . "/config.php";
    $db->prepare(
        "INSERT INTO oidc_grants(user_id,refresh_cipher,checked_at) VALUES(?,?,?)",
    )->execute([
        "fixture",
        \Lanes\authCipher(
            $fixtureConfig,
            "fixture-provider-refresh",
            "grant:fixture",
        ),
        0,
    ]);
    $db->prepare("INSERT INTO login_tickets VALUES(?,?,?,?)")->execute([
        hash("sha256", $code),
        "fixture",
        $challenge,
        time() + 90,
    ]);
    $remembered = req("/auth/exchange", "POST", [
        "code" => $code,
        "verifier" => $verifier,
        "remember" => true,
    ]);
    test(
        $remembered[0] === 200 &&
            isset($remembered[1]["remember"]) &&
            $remembered[1]["user"]["id"] === "fixture",
        "desktop exchange issues remembered credential",
    );
    $secret = $remembered[1]["remember"];
    $renewed = req("/auth/refresh", "POST", ["remember" => $secret]);
    test(
        $renewed[0] === 200 &&
            $renewed[1]["remember"] !== $secret &&
            $renewed[1]["expiresIn"] === 3600,
        "real OIDC refresh and remembered-secret rotation",
    );
    $recovered = req("/auth/refresh", "POST", ["remember" => $secret]);
    test(
        $recovered[0] === 200 &&
            $recovered[1]["remember"] === $renewed[1]["remember"],
        "lost refresh response can recover inside rotation grace",
    );
    test(
        req("/auth/session", "GET", null, $renewed[1]["token"])[1]["user"][
            "id"
        ] === "fixture",
        "public session returns account without credentials",
    );
    test(
        req("/auth/refresh", "POST", [])[0] === 403,
        "cookie refresh requires same origin",
    );
    file_put_contents($tmp . "/provider-state.json", '"offline"');
    $db->exec("UPDATE oidc_grants SET checked_at=0");
    test(
        req("/auth/refresh", "POST", [
            "remember" => $renewed[1]["remember"],
        ])[0] === 503 &&
            (int) $db
                ->query("SELECT revoked FROM remembered_sessions LIMIT 1")
                ->fetchColumn() === 0,
        "provider outage preserves remembered account",
    );
    file_put_contents($tmp . "/provider-state.json", '"revoked"');
    test(
        req("/auth/refresh", "POST", [
            "remember" => $renewed[1]["remember"],
        ])[0] === 401,
        "provider invalidation requires fresh login",
    );
    test(
        req("/auth/session", "GET", null, $renewed[1]["token"])[0] === 401,
        "provider revocation also invalidates active access token",
    );
    $db->exec("UPDATE oidc_grants SET invalidated=0");
    file_put_contents($tmp . "/provider-state.json", '"valid"');
    $logoutSession = \Lanes\createRemembered($db, $fixtureConfig, "fixture");
    test(
        req("/auth/logout", "POST", [
            "remember" => $logoutSession["credential"],
        ])[0] === 200 &&
            req("/auth/refresh", "POST", [
                "remember" => $logoutSession["credential"],
            ])[0] === 401,
        "logout revokes remembered device even without access token",
    );
    test(req("/auth/logout", "POST", [], $token)[0] === 200, "logout");
    test(
        req("/profile", "GET", null, $token)[0] === 401,
        "revoked token rejected",
    );
    test(
        req("/profile", "GET", null, $otherToken)[1]["profile"]["avatar"] ===
            "",
        "profile pictures stay account scoped",
    );
    // Verify a closed test database can be backed up and restored without losing score data.
    $db = null;
    copy($tmp . "/test.db", $tmp . "/backup.db");
    $restored = new PDO("sqlite:" . $tmp . "/backup.db");
    test(
        (int) $restored->query("SELECT COUNT(*) FROM runs")->fetchColumn() ===
            2,
        "backup restore fixture",
    );
    $rollback005 = file_get_contents(
        $root . "/server/database/rollback/005_catalog_leaderboards.sql",
    );
    $rollback005 = str_replace(" ON charts;", ";", $rollback005);
    $rollback006 = str_replace(
        " ON api_tokens;",
        ";",
        file_get_contents(
            $root . "/server/database/rollback/006_remembered_login.sql",
        ),
    );
    $restored->exec($rollback006);
    $restored->exec($rollback005);
    $restored->exec(
        file_get_contents(
            $root . "/server/database/rollback/004_library_catalog.sql",
        ),
    );
    test(
        (int) $restored->query("SELECT COUNT(*) FROM runs")->fetchColumn() ===
            2 &&
            (int) $restored
                ->query("SELECT MAX(version) FROM schema_migrations")
                ->fetchColumn() === 3,
        "catalog rollback preserves original scores",
    );
    $restored->exec(
        file_get_contents($root . "/server/database/rollback/003_avatar.sql"),
    );
    test(
        (int) $restored
            ->query("SELECT MAX(version) FROM schema_migrations")
            ->fetchColumn() === 2,
        "avatar rollback migration record",
    );
    $restored->exec(
        file_get_contents($root . "/server/database/rollback/002_theme.sql"),
    );
    test(
        (int) $restored
            ->query("SELECT MAX(version) FROM schema_migrations")
            ->fetchColumn() === 1 &&
            (int) $restored
                ->query("SELECT COUNT(*) FROM runs")
                ->fetchColumn() === 2,
        "theme rollback preserves scores in restored fixture",
    );
    $restored = null;
    echo "HTTP integration passed. Production MySQL and real identity-provider login still require deployment verification.\n";
} finally {
    proc_terminate($provider);
    proc_close($provider);
    proc_terminate($process);
    proc_close($process);
    $db = null;
    $items = new RecursiveIteratorIterator(
        new RecursiveDirectoryIterator($tmp, FilesystemIterator::SKIP_DOTS),
        RecursiveIteratorIterator::CHILD_FIRST,
    );
    foreach ($items as $item) {
        $item->isDir()
            ? rmdir($item->getPathname())
            : unlink($item->getPathname());
    }
    rmdir($tmp);
}
