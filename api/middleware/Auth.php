<?php
// ============================================================
//  WARUNG PALU — Auth.php
//  Middleware: Cek sesi login sebelum akses endpoint protected
// ============================================================

class Auth {

    /**
     * Pastikan kasir sudah login.
     * Jika tidak, kirim 401 dan hentikan eksekusi.
     */
    public static function requireCashier(): void {
        if (session_status() === PHP_SESSION_NONE) session_start();

        if (empty($_SESSION['role']) || $_SESSION['role'] !== 'cashier') {
            http_response_code(401);
            echo json_encode(['error' => 'Akses ditolak. Silakan login sebagai kasir.']);
            exit;
        }
    }

    /**
     * Pastikan sudah ada sesi aktif (pelanggan atau kasir).
     */
    public static function requireSession(): void {
        if (session_status() === PHP_SESSION_NONE) session_start();

        if (empty($_SESSION['role'])) {
            http_response_code(401);
            echo json_encode(['error' => 'Sesi tidak ditemukan. Silakan login.']);
            exit;
        }
    }

    /**
     * Ambil data sesi saat ini.
     */
    public static function session(): array {
        if (session_status() === PHP_SESSION_NONE) session_start();
        return $_SESSION ?? [];
    }
}
