<?php
// ============================================================
//  WARUNG PALU — OrderController.php
//  Menangani: buat pesanan, ambil pesanan, update status, stats
// ============================================================

require_once __DIR__ . '/../config/Database.php';
require_once __DIR__ . '/../middleware/Auth.php';

class OrderController {

    private PDO $db;

    public function __construct() {
        $this->db = Database::get();
    }

    // ----------------------------------------------------------
    // GET /api/pesanan
    //   - Kasir: semua pesanan (filter ?status=menunggu|diproses|selesai)
    //   - Pelanggan: pesanan meja sendiri (?meja=N)
    // ----------------------------------------------------------
    public function index(array $params = []): array {
        Auth::requireSession();
        $session = Auth::session();

        $where  = [];
        $values = [];

        // Pelanggan hanya bisa lihat pesanan mejanya sendiri
        if ($session['role'] === 'customer') {
            $where[]  = 'p.nomor_meja = ?';
            $values[] = (int)$session['meja'];
        } elseif (!empty($params['meja'])) {
            $where[]  = 'p.nomor_meja = ?';
            $values[] = (int)$params['meja'];
        }

        if (!empty($params['status'])) {
            $where[]  = 'p.status = ?';
            $values[] = $params['status'];
        }

        $sql = 'SELECT p.* FROM pesanan p';
        if ($where) $sql .= ' WHERE ' . implode(' AND ', $where);

        // Kasir: menunggu & diproses di atas (urgensi), selesai di bawah
        $sql .= " ORDER BY FIELD(p.status,'menunggu','diproses','selesai'), p.dibuat_at DESC";

        $stmt = $this->db->prepare($sql);
        $stmt->execute($values);
        $orders = $stmt->fetchAll();

        // Lampirkan items ke setiap pesanan
        foreach ($orders as &$order) {
            $order['total_harga'] = (int)$order['total_harga'];
            $order['items']       = $this->getOrderItems($order['id']);
        }

        return $orders;
    }

    // ----------------------------------------------------------
    // POST /api/pesanan  — pelanggan
    // Body: {
    //   "meja": 5,
    //   "nama_pelanggan": "Budi",
    //   "catatan": "Pedas",
    //   "items": [{ "id": "m1", "qty": 2 }, ...]
    // }
    // ----------------------------------------------------------
    public function store(array $body): array {
        Auth::requireSession();

        $session = Auth::session();
        $meja    = $session['role'] === 'customer'
                   ? (int)$session['meja']
                   : (int)($body['meja'] ?? 0);

        if ($meja < 1 || $meja > 50) {
            http_response_code(422);
            return ['error' => 'Nomor meja tidak valid.'];
        }

        $items = $body['items'] ?? [];
        if (empty($items) || !is_array($items)) {
            http_response_code(422);
            return ['error' => 'Pesanan harus memiliki minimal satu item.'];
        }

        // Generate ID (mirip format app.js: ORD-XXXXXX)
        $orderId = 'ORD-' . strtoupper(base_convert(time(), 10, 36))
                 . strtoupper(substr(md5(uniqid()), 0, 3));

        $this->db->beginTransaction();
        try {
            // Insert header pesanan
            $stmtOrder = $this->db->prepare('
                INSERT INTO pesanan (id, nomor_meja, nama_pelanggan, status, total_harga, catatan)
                VALUES (?, ?, ?, "menunggu", 0, ?)
            ');
            $stmtOrder->execute([
                $orderId,
                $meja,
                trim($body['nama_pelanggan'] ?? $session['nama'] ?? 'Tamu'),
                trim($body['catatan'] ?? ''),
            ]);

            // Insert items + hitung total
            $stmtMenu = $this->db->prepare(
                'SELECT id, nama, harga FROM menu_item WHERE id = ? AND tersedia = 1'
            );
            $stmtItem = $this->db->prepare('
                INSERT INTO item_pesanan (pesanan_id, menu_item_id, nama_item, harga_satuan, qty)
                VALUES (?, ?, ?, ?, ?)
            ');

            $total = 0;
            foreach ($items as $item) {
                $itemId = $item['id'] ?? '';
                $qty    = max(1, (int)($item['qty'] ?? 1));

                $stmtMenu->execute([$itemId]);
                $menuItem = $stmtMenu->fetch();
                if (!$menuItem) {
                    $this->db->rollBack();
                    http_response_code(422);
                    return ['error' => "Item menu '$itemId' tidak ditemukan atau sedang habis."];
                }

                $stmtItem->execute([
                    $orderId,
                    $menuItem['id'],
                    $menuItem['nama'],
                    $menuItem['harga'],
                    $qty,
                ]);

                $total += $menuItem['harga'] * $qty;
            }

            // Update total di header
            $this->db->prepare('UPDATE pesanan SET total_harga = ? WHERE id = ?')
                     ->execute([$total, $orderId]);

            $this->db->commit();

        } catch (Exception $e) {
            $this->db->rollBack();
            http_response_code(500);
            return ['error' => 'Gagal menyimpan pesanan: ' . $e->getMessage()];
        }

        http_response_code(201);
        return $this->findById($orderId);
    }

    // ----------------------------------------------------------
    // PATCH /api/pesanan/{id}/status  — kasir only
    // Body: { "status": "diproses" | "selesai" }
    // ----------------------------------------------------------
    public function updateStatus(string $id, array $body): array {
        Auth::requireCashier();

        $validStatus = ['menunggu', 'diproses', 'selesai'];
        $status = $body['status'] ?? '';

        if (!in_array($status, $validStatus)) {
            http_response_code(422);
            return ['error' => 'Status tidak valid. Gunakan: menunggu, diproses, atau selesai.'];
        }

        $order = $this->findById($id);
        if (!$order) {
            http_response_code(404);
            return ['error' => "Pesanan '$id' tidak ditemukan."];
        }

        $this->db->prepare('UPDATE pesanan SET status = ?, diubah_at = NOW() WHERE id = ?')
                 ->execute([$status, $id]);

        return $this->findById($id);
    }

    // ----------------------------------------------------------
    // GET /api/pesanan/stats  — kasir only
    // Mengembalikan statistik untuk dashboard (kartu angka)
    // ----------------------------------------------------------
    public function stats(): array {
        Auth::requireCashier();

        $stmt = $this->db->query("
            SELECT
              SUM(status = 'menunggu')  AS menunggu,
              SUM(status = 'diproses')  AS diproses,
              SUM(status = 'selesai')   AS selesai,
              IFNULL(SUM(
                CASE WHEN status = 'selesai' AND DATE(dibuat_at) = CURDATE()
                     THEN total_harga END
              ), 0) AS pendapatan_hari_ini
            FROM pesanan
        ");

        $row = $stmt->fetch();
        return [
            'menunggu'           => (int)$row['menunggu'],
            'diproses'           => (int)$row['diproses'],
            'selesai'            => (int)$row['selesai'],
            'pendapatan_hari_ini'=> (int)$row['pendapatan_hari_ini'],
        ];
    }

    // ----------------------------------------------------------
    // Helper: ambil detail satu pesanan beserta items-nya
    // ----------------------------------------------------------
    private function findById(string $id): ?array {
        $stmt = $this->db->prepare('SELECT * FROM pesanan WHERE id = ?');
        $stmt->execute([$id]);
        $order = $stmt->fetch() ?: null;
        if ($order) {
            $order['total_harga'] = (int)$order['total_harga'];
            $order['items']       = $this->getOrderItems($id);
        }
        return $order;
    }

    // ----------------------------------------------------------
    // Helper: ambil semua items dari satu pesanan
    // ----------------------------------------------------------
    private function getOrderItems(string $pesananId): array {
        $stmt = $this->db->prepare('
            SELECT
              ip.id,
              ip.menu_item_id AS item_id,
              ip.nama_item    AS nama,
              ip.harga_satuan AS harga,
              ip.qty,
              ip.subtotal
            FROM item_pesanan ip
            WHERE ip.pesanan_id = ?
            ORDER BY ip.id
        ');
        $stmt->execute([$pesananId]);
        $items = $stmt->fetchAll();

        foreach ($items as &$item) {
            $item['harga']    = (int)$item['harga'];
            $item['qty']      = (int)$item['qty'];
            $item['subtotal'] = (int)$item['subtotal'];
        }

        return $items;
    }
}
