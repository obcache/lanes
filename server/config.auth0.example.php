<?php
// Use as LANES_CONFIG, or copy this adapter beside the server's src/ directory.
// Supply environment variables in Apache/PHP's environment; never in public/.
require_once __DIR__ . "/src/auth0-config.php";
return \Lanes\auth0Config();
