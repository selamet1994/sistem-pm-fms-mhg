-- Sinkronisasi v2026.12.17-2: penugasan terbuka lama yang lintas RS
-- (teknisi dari RS berbeda dengan peralatan), ke pengguna bukan teknisi,
-- atau ke teknisi non-aktif dibersihkan menjadi Belum dibagi.
-- Riwayat PM selesai tidak diubah; data contoh tetap utuh.
UPDATE schedules
SET technician_id = NULL,
    planned_date = '',
    assigned_by = '',
    status = 'Belum dibagi'
WHERE status IN ('Terjadwal', 'Terlambat', 'Belum dibagi')
  AND technician_id IS NOT NULL
  AND EXISTS (
    SELECT 1
    FROM equipment e
    LEFT JOIN users u ON u.id = schedules.technician_id
    WHERE e.id = schedules.equipment_id
      AND (u.id IS NULL OR u.role <> 'Teknisi FMS' OR u.active <> 1
           OR u.hospital_code <> e.hospital_code)
  );
--> statement-breakpoint
-- Normalisasi: pekerjaan terbuka tanpa teknisi atau tanpa hari rencana
-- selalu berstatus Belum dibagi (bukan Terjadwal/Terlambat).
UPDATE schedules
SET status = 'Belum dibagi'
WHERE status IN ('Terjadwal', 'Terlambat')
  AND (technician_id IS NULL OR planned_date = '');
