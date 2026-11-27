<?php
// LANES Google OAuth server configuration.
// Supply environment variables in Apache/PHP's environment or .env.local; never in public/.
require_once __DIR__ . "/src/google-config.php";
return \Lanes\googleConfig();
