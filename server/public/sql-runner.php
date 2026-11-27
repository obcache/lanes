<?php
declare(strict_types=1);

// LANES Temporary Database Migration & SQL Runner
// SECURITY NOTICE: DELETE THIS FILE FROM YOUR SERVER ONCE YOUR DATABASE SETUP IS COMPLETE!

$host = $_POST['host'] ?? '127.0.0.1';
$dbname = $_POST['dbname'] ?? 'amnibros_db7';
$user = $_POST['user'] ?? 'amnibros_db7';
$password = $_POST['password'] ?? '';
$sql = $_POST['sql'] ?? '';

$resultHtml = '';
$errorHtml = '';

if ($_SERVER['REQUEST_METHOD'] === 'POST' && $sql !== '') {
    try {
        $dsn = "mysql:host={$host};dbname={$dbname};charset=utf8mb4";
        $options = [
            PDO::ATTR_ERRMODE => PDO::ERRMODE_EXCEPTION,
            PDO::ATTR_DEFAULT_FETCH_MODE => PDO::FETCH_ASSOC,
            PDO::ATTR_EMULATE_PREPARES => false,
        ];
        if (defined('PDO::MYSQL_ATTR_MULTI_STATEMENTS')) {
            $options[PDO::MYSQL_ATTR_MULTI_STATEMENTS] = true;
        }

        $pdo = new PDO($dsn, $user, $password, $options);

        $trimmed = trim($sql);
        $isSelect = (bool) preg_match('/^\s*(SELECT|SHOW|DESCRIBE|EXPLAIN)\b/i', $trimmed);

        if ($isSelect) {
            $stmt = $pdo->query($sql);
            $rows = $stmt->fetchAll();
            $count = count($rows);

            $resultHtml .= "<div class='notice success'><strong>Success:</strong> Retrieved {$count} row(s).</div>";

            if ($count > 0) {
                $columns = array_keys($rows[0]);
                $resultHtml .= "<div class='table-wrap'><table><thead><tr>";
                foreach ($columns as $col) {
                    $resultHtml .= "<th>" . htmlspecialchars((string)$col, ENT_QUOTES, 'UTF-8') . "</th>";
                }
                $resultHtml .= "</tr></thead><tbody>";
                foreach ($rows as $row) {
                    $resultHtml .= "<tr>";
                    foreach ($row as $val) {
                        $displayVal = $val === null ? "<em>NULL</em>" : htmlspecialchars((string)$val, ENT_QUOTES, 'UTF-8');
                        $resultHtml .= "<td>{$displayVal}</td>";
                    }
                    $resultHtml .= "</tr>";
                }
                $resultHtml .= "</tbody></table></div>";
            }
        } else {
            $affected = $pdo->exec($sql);
            $affectedMsg = $affected !== false ? "Affected row count: {$affected}." : "";
            $resultHtml .= "<div class='notice success'><strong>Success:</strong> SQL statements executed successfully. {$affectedMsg}</div>";
        }
    } catch (\Throwable $e) {
        $errorHtml = "<div class='notice error'><strong>Execution Error:</strong> " . htmlspecialchars($e->getMessage(), ENT_QUOTES, 'UTF-8') . "</div>";
    }
}
?>
<!DOCTYPE html>
<html lang="en">
<head>
  <meta charset="UTF-8">
  <meta name="viewport" content="width=device-width, initial-scale=1.0">
  <title>LANES - SQL Runner</title>
  <style>
    :root {
      --bg: #090d16;
      --card: #131b2e;
      --border: #23314e;
      --text: #f1f5f9;
      --muted: #94a3b8;
      --accent: #38bdf8;
      --accent-hover: #0ea5e9;
      --success: #22c55e;
      --error: #ef4444;
      --warning: #f59e0b;
    }
    * { box-sizing: border-box; margin: 0; padding: 0; }
    body {
      font-family: -apple-system, BlinkMacSystemFont, "Segoe UI", Roboto, Helvetica, Arial, sans-serif;
      background-color: var(--bg);
      color: var(--text);
      line-height: 1.5;
      padding: 2rem 1rem;
    }
    .container { max-width: 960px; margin: 0 auto; }
    .warning-banner {
      background: rgba(245, 158, 11, 0.15);
      border: 1px solid var(--warning);
      color: #fef3c7;
      padding: 1rem 1.25rem;
      border-radius: 8px;
      margin-bottom: 1.5rem;
      font-weight: 500;
    }
    .card {
      background: var(--card);
      border: 1px solid var(--border);
      border-radius: 10px;
      padding: 1.5rem;
      margin-bottom: 1.5rem;
      box-shadow: 0 4px 20px rgba(0,0,0,0.3);
    }
    h1 { font-size: 1.5rem; margin-bottom: 0.5rem; color: #fff; }
    p.desc { color: var(--muted); font-size: 0.9rem; margin-bottom: 1.5rem; }
    .grid {
      display: grid;
      grid-template-columns: repeat(auto-fit, minmax(200px, 1fr));
      gap: 1rem;
      margin-bottom: 1.25rem;
    }
    label { display: block; font-size: 0.8rem; font-weight: 600; text-transform: uppercase; letter-spacing: 0.05em; color: var(--muted); margin-bottom: 0.35rem; }
    input[type="text"], input[type="password"], textarea {
      width: 100%;
      background: #0b1120;
      border: 1px solid var(--border);
      border-radius: 6px;
      padding: 0.65rem 0.85rem;
      color: #fff;
      font-family: inherit;
      font-size: 0.95rem;
      outline: none;
      transition: border-color 0.15s;
    }
    input:focus, textarea:focus { border-color: var(--accent); }
    textarea {
      font-family: "Consolas", "Monaco", "Courier New", monospace;
      font-size: 0.9rem;
      line-height: 1.45;
      resize: vertical;
      min-height: 180px;
    }
    .presets {
      display: flex;
      flex-wrap: wrap;
      gap: 0.5rem;
      margin-bottom: 1rem;
    }
    .btn-preset {
      background: #1e293b;
      border: 1px solid #334155;
      color: #cbd5e1;
      padding: 0.35rem 0.65rem;
      border-radius: 4px;
      font-size: 0.8rem;
      cursor: pointer;
      transition: all 0.15s;
    }
    .btn-preset:hover {
      background: #334155;
      color: #fff;
      border-color: var(--accent);
    }
    .btn-submit {
      background: var(--accent);
      color: #0b1120;
      font-weight: 700;
      border: none;
      border-radius: 6px;
      padding: 0.75rem 1.75rem;
      font-size: 1rem;
      cursor: pointer;
      transition: background-color 0.15s;
    }
    .btn-submit:hover { background: var(--accent-hover); }
    .notice {
      padding: 1rem;
      border-radius: 6px;
      margin-bottom: 1.25rem;
      font-size: 0.95rem;
    }
    .notice.success {
      background: rgba(34, 197, 94, 0.15);
      border: 1px solid var(--success);
      color: #bbf7d0;
    }
    .notice.error {
      background: rgba(239, 68, 68, 0.15);
      border: 1px solid var(--error);
      color: #fecaca;
    }
    .table-wrap {
      overflow-x: auto;
      margin-top: 1rem;
      border: 1px solid var(--border);
      border-radius: 6px;
    }
    table {
      width: 100%;
      border-collapse: collapse;
      font-size: 0.85rem;
      text-align: left;
    }
    th, td {
      padding: 0.65rem 0.85rem;
      border-bottom: 1px solid var(--border);
    }
    th {
      background: #0b1120;
      font-weight: 600;
      color: var(--accent);
      position: sticky;
      top: 0;
    }
    tr:nth-child(even) { background: rgba(255,255,255,0.02); }
    tr:hover { background: rgba(56, 189, 248, 0.05); }
  </style>
</head>
<body>
<div class="container">
  <div class="warning-banner">
    ⚠️ <strong>Important Security Reminder:</strong> This script allows direct SQL execution. Delete <code>sql-runner.php</code> from your server as soon as you finish running your statements.
  </div>

  <div class="card">
    <h1>LANES Database SQL Runner</h1>
    <p class="desc">Execute database setup queries directly via PDO while phpMyAdmin is under maintenance.</p>

    <?php echo $errorHtml; ?>
    <?php echo $resultHtml; ?>

    <form method="POST" action="">
      <div class="grid">
        <div>
          <label for="host">DB Host</label>
          <input type="text" id="host" name="host" value="<?php echo htmlspecialchars($host, ENT_QUOTES, 'UTF-8'); ?>" required>
        </div>
        <div>
          <label for="dbname">DB Name</label>
          <input type="text" id="dbname" name="dbname" value="<?php echo htmlspecialchars($dbname, ENT_QUOTES, 'UTF-8'); ?>" required>
        </div>
        <div>
          <label for="user">DB User</label>
          <input type="text" id="user" name="user" value="<?php echo htmlspecialchars($user, ENT_QUOTES, 'UTF-8'); ?>" required>
        </div>
        <div>
          <label for="password">Password</label>
          <input type="password" id="password" name="password" placeholder="Enter DB Password" value="<?php echo htmlspecialchars($password, ENT_QUOTES, 'UTF-8'); ?>" required autocomplete="current-password">
        </div>
      </div>

      <label>Quick Presets (Click to Load SQL):</label>
      <div class="presets">
        <button type="button" class="btn-preset" onclick="loadAllMigrations()">✨ All Migrations (001-003)</button>
        <button type="button" class="btn-preset" onclick="loadMigration1()">001_initial.sql</button>
        <button type="button" class="btn-preset" onclick="loadMigration2()">002_theme.sql</button>
        <button type="button" class="btn-preset" onclick="loadMigration3()">003_avatar.sql</button>
        <button type="button" class="btn-preset" onclick="loadShowTables()">SHOW TABLES</button>
        <button type="button" class="btn-preset" onclick="loadCheckMigrations()">Check Migrations</button>
        <button type="button" class="btn-preset" onclick="loadCheckUsers()">View Users</button>
      </div>

      <div style="margin-bottom: 1.25rem;">
        <label for="sql">SQL Statements</label>
        <textarea id="sql" name="sql" rows="12" placeholder="Paste your SQL statements here..."><?php echo htmlspecialchars($sql, ENT_QUOTES, 'UTF-8'); ?></textarea>
      </div>

      <button type="submit" class="btn-submit">⚡ Execute SQL</button>
    </form>
  </div>
</div>

<script>
const sqlEl = document.getElementById('sql');

const MIGRATION_1 = `CREATE TABLE schema_migrations (version INT PRIMARY KEY, applied_at TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP);
CREATE TABLE users (
 id CHAR(32) PRIMARY KEY, issuer VARCHAR(500) COLLATE utf8mb4_bin NOT NULL, subject VARCHAR(255) COLLATE utf8mb4_bin NOT NULL,
 display_name VARCHAR(60) NOT NULL, role VARCHAR(16) NOT NULL,
 background_asset CHAR(64) NULL, lane_asset CHAR(64) NULL, created_at BIGINT NOT NULL,
 UNIQUE KEY identity_subject (issuer,subject)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4;
CREATE TABLE api_tokens (token_hash CHAR(64) PRIMARY KEY,user_id CHAR(32) NOT NULL,expires_at BIGINT NOT NULL,INDEX(expires_at),FOREIGN KEY(user_id) REFERENCES users(id) ON DELETE CASCADE) ENGINE=InnoDB;
CREATE TABLE login_tickets (code_hash CHAR(64) PRIMARY KEY,user_id CHAR(32) NOT NULL,challenge VARCHAR(128) NOT NULL,expires_at BIGINT NOT NULL,INDEX(expires_at),FOREIGN KEY(user_id) REFERENCES users(id) ON DELETE CASCADE) ENGINE=InnoDB;
CREATE TABLE charts (
 chart_hash CHAR(64) PRIMARY KEY,track_id VARCHAR(80) NOT NULL,title VARCHAR(200) NOT NULL,artist VARCHAR(200) NOT NULL,
 duration DOUBLE NOT NULL,difficulty VARCHAR(16) NOT NULL,note_count INT NOT NULL,chart_json MEDIUMTEXT NOT NULL,
 INDEX track_difficulty(track_id,difficulty)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4;
CREATE TABLE runs (
 id CHAR(36) PRIMARY KEY,user_id CHAR(32) NOT NULL,chart_hash CHAR(64) NOT NULL,track_id VARCHAR(80) NOT NULL,
 difficulty VARCHAR(16) NOT NULL,total INT NOT NULL,perfect INT NOT NULL,good INT NOT NULL,miss INT NOT NULL,
 max_combo INT NOT NULL,score INT NOT NULL,accuracy DECIMAL(5,2) NOT NULL,submitted_at BIGINT NOT NULL,
 INDEX leaderboard(track_id,difficulty,chart_hash,score),INDEX user_time(user_id,submitted_at),
 FOREIGN KEY(user_id) REFERENCES users(id) ON DELETE CASCADE,FOREIGN KEY(chart_hash) REFERENCES charts(chart_hash)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4;
INSERT INTO schema_migrations(version) VALUES(1);`;

const MIGRATION_2 = `ALTER TABLE users ADD COLUMN theme_asset CHAR(64) NULL;
INSERT INTO schema_migrations(version) VALUES(2);`;

const MIGRATION_3 = `ALTER TABLE users ADD COLUMN avatar_asset CHAR(64) NULL;
INSERT INTO schema_migrations(version) VALUES(3);`;

function loadMigration1() { sqlEl.value = MIGRATION_1; }
function loadMigration2() { sqlEl.value = MIGRATION_2; }
function loadMigration3() { sqlEl.value = MIGRATION_3; }
function loadAllMigrations() {
  sqlEl.value = MIGRATION_1 + "\\n\\n" + MIGRATION_2 + "\\n\\n" + MIGRATION_3;
}
function loadShowTables() { sqlEl.value = "SHOW TABLES;"; }
function loadCheckMigrations() { sqlEl.value = "SELECT * FROM schema_migrations ORDER BY version ASC;"; }
function loadCheckUsers() { sqlEl.value = "SELECT id, issuer, subject, display_name, role, created_at FROM users;"; }
</script>
</body>
</html>
