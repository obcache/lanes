<?php
declare(strict_types=1);
namespace Lanes;
require dirname(__DIR__,2).'/src/bootstrap.php';
require dirname(__DIR__,2).'/src/library-manager.php';
header('Content-Type: application/json; charset=utf-8');
header('Cache-Control: no-store');
header('X-Content-Type-Options: nosniff');
header('Referrer-Policy: no-referrer');
try {
    $path=parse_url($_SERVER['REQUEST_URI'],PHP_URL_PATH);
    $route=preg_replace('#^.*?/manager-api(?=/|$)#','',$path);
    $method=$_SERVER['REQUEST_METHOD'];
    $config=config();$db=db($config);$user=identity($db,$config,$method!=='GET');
    managerRoute($db,$config,$user,$route,$method);
} catch(HttpError $error) {
    http_response_code($error->status);echo json_encode(['error'=>$error->getMessage()]);
} catch(\Throwable $error) {
    error_log('LANES manager API: '.$error->getMessage());
    http_response_code(503);echo json_encode(['error'=>'Manager catalog unavailable. Verify migration 004, private storage, and server logs.']);
}
