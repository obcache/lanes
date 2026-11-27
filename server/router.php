<?php
$path = parse_url($_SERVER["REQUEST_URI"], PHP_URL_PATH);
if (str_starts_with($path, "/manager-api")) {
    require __DIR__ . "/public/manager-api/index.php";
    return true;
}
if (str_starts_with($path, "/api")) {
    require __DIR__ . "/public/api/index.php";
    return true;
}
return false;
