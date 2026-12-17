DROP TABLE IF EXISTS entries;
--> statement-breakpoint
DROP TABLE IF EXISTS entry_details;
--> statement-breakpoint
CREATE TABLE hospitals (code TEXT PRIMARY KEY, name TEXT NOT NULL);
--> statement-breakpoint
CREATE TABLE users (id INTEGER PRIMARY KEY AUTOINCREMENT, name TEXT NOT NULL, role TEXT NOT NULL, hospital_code TEXT NOT NULL DEFAULT 'MHKN', skill_group TEXT NOT NULL DEFAULT '', shift TEXT NOT NULL DEFAULT 'Pagi', email TEXT NOT NULL DEFAULT '', active INTEGER NOT NULL DEFAULT 1);
--> statement-breakpoint
CREATE TABLE sops (id INTEGER PRIMARY KEY AUTOINCREMENT, no_sop TEXT NOT NULL, title TEXT NOT NULL, category TEXT NOT NULL, skill_group TEXT NOT NULL DEFAULT '', revision TEXT NOT NULL DEFAULT '00', effective_date TEXT NOT NULL DEFAULT '', status TEXT NOT NULL DEFAULT 'Aktif');
--> statement-breakpoint
CREATE TABLE sop_frequencies (id INTEGER PRIMARY KEY AUTOINCREMENT, sop_id INTEGER NOT NULL, frequency TEXT NOT NULL, interval_months REAL NOT NULL DEFAULT 1, no_form TEXT NOT NULL DEFAULT '', revision TEXT NOT NULL DEFAULT '00', duration_minutes INTEGER NOT NULL DEFAULT 60, covers_smaller INTEGER NOT NULL DEFAULT 1);
--> statement-breakpoint
CREATE TABLE form_items (id INTEGER PRIMARY KEY AUTOINCREMENT, frequency_id INTEGER NOT NULL, code TEXT NOT NULL, description TEXT NOT NULL, type TEXT NOT NULL DEFAULT 'yesno', unit TEXT NOT NULL DEFAULT '', min_value REAL, max_value REAL, photo_required INTEGER NOT NULL DEFAULT 0, sort_order INTEGER NOT NULL DEFAULT 0);
--> statement-breakpoint
CREATE TABLE equipment (id INTEGER PRIMARY KEY AUTOINCREMENT, asset_id TEXT NOT NULL, hospital_code TEXT NOT NULL, name TEXT NOT NULL, category TEXT NOT NULL, brand TEXT NOT NULL DEFAULT '', model TEXT NOT NULL DEFAULT '', serial_no TEXT NOT NULL DEFAULT '', building TEXT NOT NULL DEFAULT '', floor TEXT NOT NULL DEFAULT '', room TEXT NOT NULL DEFAULT '', install_year INTEGER, capacity TEXT NOT NULL DEFAULT '', status TEXT NOT NULL DEFAULT 'Aktif', risk TEXT NOT NULL DEFAULT 'Sedang', sop_id INTEGER, redundant_group TEXT NOT NULL DEFAULT '', suspend_reason TEXT NOT NULL DEFAULT '', is_example INTEGER NOT NULL DEFAULT 0);
--> statement-breakpoint
CREATE TABLE annual_plans (id INTEGER PRIMARY KEY AUTOINCREMENT, hospital_code TEXT NOT NULL, year INTEGER NOT NULL, status TEXT NOT NULL DEFAULT 'Draf', approved_by TEXT NOT NULL DEFAULT '', approved_at TEXT NOT NULL DEFAULT '');
--> statement-breakpoint
CREATE TABLE blackouts (id INTEGER PRIMARY KEY AUTOINCREMENT, hospital_code TEXT NOT NULL, date TEXT NOT NULL, kind TEXT NOT NULL DEFAULT 'Blackout ruang kritis', note TEXT NOT NULL DEFAULT '');
--> statement-breakpoint
CREATE TABLE schedules (id INTEGER PRIMARY KEY AUTOINCREMENT, equipment_id INTEGER NOT NULL, frequency_id INTEGER NOT NULL, frequency TEXT NOT NULL, year INTEGER NOT NULL, week_start TEXT NOT NULL, week_end TEXT NOT NULL, original_week_start TEXT NOT NULL, planned_date TEXT NOT NULL DEFAULT '', technician_id INTEGER, status TEXT NOT NULL DEFAULT 'Terjadwal', duration_minutes INTEGER NOT NULL DEFAULT 60, reschedule_reason TEXT NOT NULL DEFAULT '', assigned_by TEXT NOT NULL DEFAULT '', is_example INTEGER NOT NULL DEFAULT 0);
--> statement-breakpoint
CREATE TABLE pm_results (id INTEGER PRIMARY KEY AUTOINCREMENT, schedule_id INTEGER NOT NULL, equipment_id INTEGER NOT NULL, technician_id INTEGER, technician_name TEXT NOT NULL DEFAULT '', no_form TEXT NOT NULL DEFAULT '', form_revision TEXT NOT NULL DEFAULT '00', started_at TEXT NOT NULL, finished_at TEXT NOT NULL, verification_status TEXT NOT NULL DEFAULT 'Menunggu Verifikasi', verifier TEXT NOT NULL DEFAULT '', verified_at TEXT NOT NULL DEFAULT '', verify_note TEXT NOT NULL DEFAULT '', signature TEXT NOT NULL DEFAULT '', qr_confirmed INTEGER NOT NULL DEFAULT 0, cancelled_reason TEXT NOT NULL DEFAULT '');
--> statement-breakpoint
CREATE TABLE pm_answers (id INTEGER PRIMARY KEY AUTOINCREMENT, result_id INTEGER NOT NULL, item_code TEXT NOT NULL, description TEXT NOT NULL DEFAULT '', value TEXT NOT NULL DEFAULT '', abnormal INTEGER NOT NULL DEFAULT 0, note TEXT NOT NULL DEFAULT '', photo_key TEXT NOT NULL DEFAULT '', photo_name TEXT NOT NULL DEFAULT '', portal_id INTEGER);
--> statement-breakpoint
CREATE TABLE portals (id INTEGER PRIMARY KEY AUTOINCREMENT, number TEXT NOT NULL, equipment_id INTEGER NOT NULL, result_id INTEGER, item_code TEXT NOT NULL DEFAULT '', source TEXT NOT NULL DEFAULT 'Temuan PM', title TEXT NOT NULL, description TEXT NOT NULL DEFAULT '', status TEXT NOT NULL DEFAULT 'Dibuka', opened_at TEXT NOT NULL, closed_at TEXT NOT NULL DEFAULT '', downtime_hours REAL NOT NULL DEFAULT 0, not_operating INTEGER NOT NULL DEFAULT 0, sync_status TEXT NOT NULL DEFAULT 'Terkirim ke Portal', retry_count INTEGER NOT NULL DEFAULT 0, reporter TEXT NOT NULL DEFAULT '');
--> statement-breakpoint
CREATE TABLE notifications (id INTEGER PRIMARY KEY AUTOINCREMENT, user_name TEXT NOT NULL, email TEXT NOT NULL DEFAULT '', kind TEXT NOT NULL, title TEXT NOT NULL, body TEXT NOT NULL DEFAULT '', link_label TEXT NOT NULL DEFAULT '', status TEXT NOT NULL DEFAULT 'Terkirim (simulasi email)', created_at TEXT NOT NULL);
--> statement-breakpoint
CREATE TABLE audit_logs (id INTEGER PRIMARY KEY AUTOINCREMENT, actor TEXT NOT NULL, action TEXT NOT NULL, entity TEXT NOT NULL, entity_id TEXT NOT NULL DEFAULT '', old_value TEXT NOT NULL DEFAULT '', new_value TEXT NOT NULL DEFAULT '', created_at TEXT NOT NULL);
--> statement-breakpoint
CREATE TABLE settings (key TEXT PRIMARY KEY, value TEXT NOT NULL);
--> statement-breakpoint
CREATE UNIQUE INDEX equipment_asset_id_unique ON equipment(asset_id);
--> statement-breakpoint
CREATE INDEX schedules_week_idx ON schedules(week_start);
--> statement-breakpoint
CREATE INDEX schedules_equipment_idx ON schedules(equipment_id);
