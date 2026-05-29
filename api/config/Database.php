<?php
// ============================================================
//  WARUNG PALU — Database.php
//  Koneksi PDO dengan Singleton pattern
// ============================================================

class Database {
    private static ?PDO $instance = null;

    // Ubah sesuai konfigurasi server Anda
    private static string $host   = 'localhost';
    private static string $dbname = 'warung_palu';
    private static string $user   = 'root';
    private static string $pass   = '';           // ganti dengan password MySQL Anda
    private static string $charset = 'utf8mb4';

    private function __construct() {}
    private function __clone() {}

    public static function get(): PDO {
        if (self::$instance === null) {
            $dsn = "mysql:host=" . self::$host
                 . ";dbname=" . self::$dbname
                 . ";charset=" . self::$charset;

            $options = [
                PDO::ATTR_ERRMODE            => PDO::ERRMODE_EXCEPTION,
                PDO::ATTR_DEFAULT_FETCH_MODE => PDO::FETCH_ASSOC,
                PDO::ATTR_EMULATE_PREPARES   => false,
            ];

            try {
                self::$instance = new PDO($dsn, self::$user, self::$pass, $options);
            } catch (PDOException $e) {
                http_response_code(500);
                echo json_encode(['error' => 'Koneksi database gagal: ' . $e->getMessage()]);
                exit;
            }
        }

        return self::$instance;
    }
}
