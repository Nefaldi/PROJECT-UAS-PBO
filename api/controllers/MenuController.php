<?php
// ============================================================
//  WARUNG PALU — MenuController.php
//  Menangani CRUD menu (makanan, minuman, pencuci-mulut)
// ============================================================

require_once __DIR__ . '/../config/Database.php';
require_once __DIR__ . '/../middleware/Auth.php';

class MenuController {

    private PDO $db;

    public function __construct() {
        $this->db = Database::get();
    }

    // ----------------------------------------------------------
    // GET /api/menu
    // Query params opsional: ?kategori=makanan  ?tersedia=1
    // Bisa diakses publik (pelanggan + kasir)
    // ----------------------------------------------------------
    public function index(array $params = []): array {
        $where  = [];
        $values = [];

        if (!empty($params['kategori'])) {
            $where[]  = 'kategori = ?';
            $values[] = $params['kategori'];
        }

        if (isset($params['tersedia'])) {
            $where[]  = 'tersedia = ?';
            $values[] = (int)$params['tersedia'];
        }

        $sql = 'SELECT * FROM menu_item';
        if ($where) $sql .= ' WHERE ' . implode(' AND ', $where);
        $sql .= ' ORDER BY FIELD(kategori,"makanan","minuman","pencuci-mulut"), nama';

        $stmt = $this->db->prepare($sql);
        $stmt->execute($values);
        $items = $stmt->fetchAll();

        // Konversi tipe data agar konsisten dengan format app.js
        foreach ($items as &$item) {
            $item['harga']    = (int)$item['harga'];
            $item['tersedia'] = (bool)$item['tersedia'];
        }

        return $items;
    }

    // ----------------------------------------------------------
    // POST /api/menu  — kasir only
    // Body: { "id"?, "nama", "kategori", "harga", "deskripsi", "gambar_path", "tersedia" }
    // ----------------------------------------------------------
    public function store(array $body): array {
        Auth::requireCashier();

        $errors = $this->validate($body);
        if ($errors) {
            http_response_code(422);
            return ['error' => $errors];
        }

        // ID otomatis jika tidak disuplai
        $id = trim($body['id'] ?? '') ?: 'custom_' . time();

        $stmt = $this->db->prepare('
            INSERT INTO menu_item (id, nama, kategori, harga, deskripsi, gambar_path, tersedia)
            VALUES (?, ?, ?, ?, ?, ?, ?)
        ');
        $stmt->execute([
            $id,
            trim($body['nama']),
            $body['kategori'],
            (int)$body['harga'],
            trim($body['deskripsi'] ?? ''),
            trim($body['gambar_path'] ?? ''),
            isset($body['tersedia']) ? (int)(bool)$body['tersedia'] : 1,
        ]);

        http_response_code(201);
        return $this->findById($id);
    }

    // ----------------------------------------------------------
    // PUT /api/menu/{id}  — kasir only
    // ----------------------------------------------------------
    public function update(string $id, array $body): array {
        Auth::requireCashier();

        $item = $this->findById($id);
        if (!$item) {
            http_response_code(404);
            return ['error' => "Item menu '$id' tidak ditemukan."];
        }

        $errors = $this->validate($body);
        if ($errors) {
            http_response_code(422);
            return ['error' => $errors];
        }

        $stmt = $this->db->prepare('
            UPDATE menu_item
            SET nama        = ?,
                kategori    = ?,
                harga       = ?,
                deskripsi   = ?,
                gambar_path = ?,
                tersedia    = ?
            WHERE id = ?
        ');
        $stmt->execute([
            trim($body['nama']),
            $body['kategori'],
            (int)$body['harga'],
            trim($body['deskripsi'] ?? $item['deskripsi'] ?? ''),
            trim($body['gambar_path'] ?? $item['gambar_path'] ?? ''),
            isset($body['tersedia']) ? (int)(bool)$body['tersedia'] : (int)$item['tersedia'],
            $id,
        ]);

        return $this->findById($id);
    }

    // ----------------------------------------------------------
    // DELETE /api/menu/{id}  — kasir only
    // ----------------------------------------------------------
    public function destroy(string $id): array {
        Auth::requireCashier();

        $item = $this->findById($id);
        if (!$item) {
            http_response_code(404);
            return ['error' => "Item menu '$id' tidak ditemukan."];
        }

        // Cek apakah item dipakai di item_pesanan (hapus aman)
        $check = $this->db->prepare('SELECT COUNT(*) FROM item_pesanan WHERE menu_item_id = ?');
        $check->execute([$id]);
        if ((int)$check->fetchColumn() > 0) {
            // Soft-delete: tandai tidak tersedia saja
            $this->db->prepare('UPDATE menu_item SET tersedia = 0 WHERE id = ?')->execute([$id]);
            return ['message' => "Item '$id' telah dinonaktifkan (ada di riwayat pesanan)."];
        }

        $this->db->prepare('DELETE FROM menu_item WHERE id = ?')->execute([$id]);
        return ['message' => "Item '$id' berhasil dihapus."];
    }

    // ----------------------------------------------------------
    // Helper: cari satu item
    // ----------------------------------------------------------
    private function findById(string $id): ?array {
        $stmt = $this->db->prepare('SELECT * FROM menu_item WHERE id = ?');
        $stmt->execute([$id]);
        $item = $stmt->fetch() ?: null;
        if ($item) {
            $item['harga']    = (int)$item['harga'];
            $item['tersedia'] = (bool)$item['tersedia'];
        }
        return $item;
    }

    // ----------------------------------------------------------
    // Helper: validasi input
    // ----------------------------------------------------------
    private function validate(array $body): string {
        $validKategori = ['makanan', 'minuman', 'pencuci-mulut'];

        if (empty(trim($body['nama'] ?? '')))               return 'Nama menu wajib diisi.';
        if (!in_array($body['kategori'] ?? '', $validKategori)) return 'Kategori tidak valid.';
        if (!isset($body['harga']) || (int)$body['harga'] <= 0) return 'Harga harus lebih dari 0.';

        return '';
    }
}
