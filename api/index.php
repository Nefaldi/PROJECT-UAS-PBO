<?php
// ============================================================
//  WARUNG PALU — index.php  (Router utama)
//  Semua request API masuk ke file ini via .htaccess
//
//  Base URL  : http://localhost/warung-palu/api/
//  Contoh    : GET  /api/menu
//              POST /api/pesanan
// ============================================================

// --- CORS (sesuaikan origin jika frontend berbeda host) ---
header('Access-Control-Allow-Origin: http://localhost');   // ganti jika perlu
header('Access-Control-Allow-Credentials: true');
header('Access-Control-Allow-Methods: GET, POST, PUT, PATCH, DELETE, OPTIONS');
header('Access-Control-Allow-Headers: Content-Type, Accept');
header('Content-Type: application/json; charset=utf-8');

// Preflight OPTIONS request
if ($_SERVER['REQUEST_METHOD'] === 'OPTIONS') {
    http_response_code(204);
    exit;
}

// --- Autoload controllers & helpers ---
require_once __DIR__ . '/config/Database.php';
require_once __DIR__ . '/middleware/Auth.php';
require_once __DIR__ . '/controllers/AuthController.php';
require_once __DIR__ . '/controllers/MenuController.php';
require_once __DIR__ . '/controllers/OrderController.php';

// --- Parse request ---
$method  = $_SERVER['REQUEST_METHOD'];
$uri     = parse_url($_SERVER['REQUEST_URI'], PHP_URL_PATH);

// Hapus prefix sampai /api/
$uri = preg_replace('#^.*?/api/?#', '', $uri);
$uri = trim($uri, '/');

// Baca JSON body (untuk POST/PUT/PATCH)
$body = [];
$raw  = file_get_contents('php://input');
if ($raw) {
    $body = json_decode($raw, true) ?? [];
}

// Query params
$params = $_GET;

// --- Router ---
$segments = $uri ? explode('/', $uri) : [];
$resource = $segments[0] ?? '';   // "auth" | "menu" | "pesanan"
$subPath  = $segments[1] ?? '';   // id atau "stats"
$action   = $segments[2] ?? '';   // "status"

try {
    $response = match ($resource) {

        // ======================================================
        // /api/auth/*
        // ======================================================
        'auth' => (function () use ($method, $subPath, $body) {
            $ctrl = new AuthController();
            return match ($subPath) {
                'login-customer' => $method === 'POST' ? $ctrl->loginCustomer($body)
                                                       : notAllowed(),
                'login-kasir'    => $method === 'POST' ? $ctrl->loginKasir($body)
                                                       : notAllowed(),
                'logout'         => $method === 'POST' ? $ctrl->logout()
                                                       : notAllowed(),
                'me'             => $method === 'GET'  ? $ctrl->me()
                                                       : notAllowed(),
                default          => notFound("Route auth/$subPath tidak ditemukan"),
            };
        })(),

        // ======================================================
        // /api/menu  dan  /api/menu/{id}
        // ======================================================
        'menu' => (function () use ($method, $subPath, $body, $params) {
            $ctrl = new MenuController();
            if (!$subPath) {
                return match ($method) {
                    'GET'  => $ctrl->index($params),
                    'POST' => $ctrl->store($body),
                    default => notAllowed(),
                };
            }
            return match ($method) {
                'PUT'    => $ctrl->update($subPath, $body),
                'DELETE' => $ctrl->destroy($subPath),
                default  => notAllowed(),
            };
        })(),

        // ======================================================
        // /api/pesanan
        // /api/pesanan/stats
        // /api/pesanan/{id}/status
        // ======================================================
        'pesanan' => (function () use ($method, $subPath, $action, $body, $params) {
            $ctrl = new OrderController();

            // /api/pesanan/stats
            if ($subPath === 'stats') {
                return $method === 'GET' ? $ctrl->stats() : notAllowed();
            }

            // /api/pesanan/{id}/status
            if ($action === 'status') {
                return $method === 'PATCH' ? $ctrl->updateStatus($subPath, $body)
                                           : notAllowed();
            }

            // /api/pesanan
            if (!$subPath) {
                return match ($method) {
                    'GET'  => $ctrl->index($params),
                    'POST' => $ctrl->store($body),
                    default => notAllowed(),
                };
            }

            notFound("Route pesanan/$subPath tidak ditemukan");
        })(),

        // ======================================================
        // Root — health-check
        // ======================================================
        '' => ['status' => 'ok', 'api' => 'Warung Palu API', 'version' => '1.0'],

        default => notFound("Resource '$resource' tidak ditemukan"),
    };

} catch (Throwable $e) {
    http_response_code(500);
    $response = ['error' => 'Internal server error: ' . $e->getMessage()];
}

echo json_encode($response, JSON_UNESCAPED_UNICODE | JSON_PRETTY_PRINT);

// --- Helper functions ---
function notFound(string $msg = 'Not found'): array {
    http_response_code(404);
    return ['error' => $msg];
}

function notAllowed(): array {
    http_response_code(405);
    return ['error' => 'Method tidak diizinkan untuk endpoint ini.'];
}
