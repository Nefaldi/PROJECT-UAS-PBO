<?php
// ============================================================
//  WARUNG PALU — AuthController.php
//  Menangani: login pelanggan, login kasir, logout, cek sesi
// ============================================================

require_once __DIR__ . '/../config/Database.php';

class AuthController {

    // ----------------------------------------------------------
    // POST /api/auth/login-customer
    // Body: { "meja": 5, "nama": "Budi" }
    // ----------------------------------------------------------
    public function loginCustomer(array $body): array {
        $meja = isset($body['meja']) ? (int)$body['meja'] : 0;
        $nama = trim($body['nama'] ?? 'Tamu');

        if ($meja < 1 || $meja > 50) {
            http_response_code(422);
            return ['error' => 'Nomor meja tidak valid. Masukkan angka 1–50.'];
        }

        if (session_status() === PHP_SESSION_NONE) session_start();

        $_SESSION['role']     = 'customer';
        $_SESSION['meja']     = $meja;
        $_SESSION['nama']     = $nama ?: 'Tamu';
        $_SESSION['login_at'] = time();

        return [
            'message' => "Selamat datang! Meja $meja",
            'session' => [
                'role' => 'customer',
                'meja' => $meja,
                'nama' => $_SESSION['nama'],
            ]
        ];
    }

    // ----------------------------------------------------------
    // POST /api/auth/login-kasir
    // Body: { "username": "admin", "password": "admin123" }
    // ----------------------------------------------------------
    public function loginKasir(array $body): array {
        $username = trim($body['username'] ?? '');
        $password = $body['password'] ?? '';

        if (!$username || !$password) {
            http_response_code(422);
            return ['error' => 'Username dan password wajib diisi.'];
        }

        $db   = Database::get();
        $stmt = $db->prepare('SELECT id, username, nama, password FROM kasir WHERE username = ? AND aktif = 1');
        $stmt->execute([$username]);
        $kasir = $stmt->fetch();

        // password_verify() digunakan karena password disimpan sebagai bcrypt hash
        // Untuk demo awal (sebelum hash diset), pakai perbandingan langsung
        $valid = $kasir && (
            password_verify($password, $kasir['password'])
            || $kasir['password'] === $password          // fallback plain-text (dev only)
        );

        if (!$valid) {
            http_response_code(401);
            return ['error' => 'Username atau password salah.'];
        }

        if (session_status() === PHP_SESSION_NONE) session_start();

        $_SESSION['role']     = 'cashier';
        $_SESSION['kasir_id'] = $kasir['id'];
        $_SESSION['username'] = $kasir['username'];
        $_SESSION['nama']     = $kasir['nama'];
        $_SESSION['login_at'] = time();

        return [
            'message' => 'Login berhasil! Selamat bekerja 👋',
            'session' => [
                'role'     => 'cashier',
                'username' => $kasir['username'],
                'nama'     => $kasir['nama'],
            ]
        ];
    }

    // ----------------------------------------------------------
    // POST /api/auth/logout
    // ----------------------------------------------------------
    public function logout(): array {
        if (session_status() === PHP_SESSION_NONE) session_start();
        session_destroy();
        return ['message' => 'Berhasil logout.'];
    }

    // ----------------------------------------------------------
    // GET /api/auth/me  — cek sesi aktif
    // ----------------------------------------------------------
    public function me(): array {
        if (session_status() === PHP_SESSION_NONE) session_start();

        if (empty($_SESSION['role'])) {
            http_response_code(401);
            return ['error' => 'Tidak ada sesi aktif.'];
        }

        $data = ['role' => $_SESSION['role']];

        if ($_SESSION['role'] === 'customer') {
            $data['meja'] = $_SESSION['meja'];
            $data['nama'] = $_SESSION['nama'];
        } else {
            $data['username'] = $_SESSION['username'];
            $data['nama']     = $_SESSION['nama'];
        }

        return $data;
    }
}
