-- Audit total v2026.12.17-5: peran IT + pengguna CONTOH lengkap 8 RS
-- (Kadep, Kanit, teknisi 4 grup keahlian per RS) agar alur tiap RS bisa diuji.
-- Hanya menambah yang belum ada (berdasarkan email); data lama tidak diubah.
INSERT INTO users (name, role, hospital_code, skill_group, shift, email, active)
SELECT 'IT MHG (CONTOH)', 'IT', 'MHG', '', 'Pagi', 'it.mhg@mayapadahospital.com', 1
WHERE NOT EXISTS (SELECT 1 FROM users WHERE lower(email) = 'it.mhg@mayapadahospital.com' OR name = 'IT MHG (CONTOH)');
--> statement-breakpoint
INSERT INTO users (name, role, hospital_code, skill_group, shift, email, active)
SELECT 'Kadep FMS MHJS (CONTOH)', 'Kadep FMS', 'MHJS', '', 'Pagi', 'kadep.fms.mhjs@mayapadahospital.com', 1
WHERE NOT EXISTS (SELECT 1 FROM users WHERE lower(email) = 'kadep.fms.mhjs@mayapadahospital.com' OR name = 'Kadep FMS MHJS (CONTOH)');
--> statement-breakpoint
INSERT INTO users (name, role, hospital_code, skill_group, shift, email, active)
SELECT 'Kanit FMS MHJS (CONTOH)', 'Kanit FMS', 'MHJS', '', 'Pagi', 'kanit.fms.mhjs@mayapadahospital.com', 1
WHERE NOT EXISTS (SELECT 1 FROM users WHERE lower(email) = 'kanit.fms.mhjs@mayapadahospital.com' OR name = 'Kanit FMS MHJS (CONTOH)');
--> statement-breakpoint
INSERT INTO users (name, role, hospital_code, skill_group, shift, email, active)
SELECT 'Teknisi HVAC MHJS (CONTOH)', 'Teknisi FMS', 'MHJS', 'HVAC', 'Pagi', 'teknisi.hvac.mhjs@mayapadahospital.com', 1
WHERE NOT EXISTS (SELECT 1 FROM users WHERE lower(email) = 'teknisi.hvac.mhjs@mayapadahospital.com' OR name = 'Teknisi HVAC MHJS (CONTOH)');
--> statement-breakpoint
INSERT INTO users (name, role, hospital_code, skill_group, shift, email, active)
SELECT 'Teknisi Electrical MHJS (CONTOH)', 'Teknisi FMS', 'MHJS', 'Electrical', 'Pagi', 'teknisi.electrical.mhjs@mayapadahospital.com', 1
WHERE NOT EXISTS (SELECT 1 FROM users WHERE lower(email) = 'teknisi.electrical.mhjs@mayapadahospital.com' OR name = 'Teknisi Electrical MHJS (CONTOH)');
--> statement-breakpoint
INSERT INTO users (name, role, hospital_code, skill_group, shift, email, active)
SELECT 'Teknisi MEP MHJS (CONTOH)', 'Teknisi FMS', 'MHJS', 'MEP', 'Siang', 'teknisi.mep.mhjs@mayapadahospital.com', 1
WHERE NOT EXISTS (SELECT 1 FROM users WHERE lower(email) = 'teknisi.mep.mhjs@mayapadahospital.com' OR name = 'Teknisi MEP MHJS (CONTOH)');
--> statement-breakpoint
INSERT INTO users (name, role, hospital_code, skill_group, shift, email, active)
SELECT 'Teknisi Sipil MHJS (CONTOH)', 'Teknisi FMS', 'MHJS', 'Sipil', 'Pagi', 'teknisi.sipil.mhjs@mayapadahospital.com', 1
WHERE NOT EXISTS (SELECT 1 FROM users WHERE lower(email) = 'teknisi.sipil.mhjs@mayapadahospital.com' OR name = 'Teknisi Sipil MHJS (CONTOH)');
--> statement-breakpoint
INSERT INTO users (name, role, hospital_code, skill_group, shift, email, active)
SELECT 'Kadep FMS MHTG (CONTOH)', 'Kadep FMS', 'MHTG', '', 'Pagi', 'kadep.fms.mhtg@mayapadahospital.com', 1
WHERE NOT EXISTS (SELECT 1 FROM users WHERE lower(email) = 'kadep.fms.mhtg@mayapadahospital.com' OR name = 'Kadep FMS MHTG (CONTOH)');
--> statement-breakpoint
INSERT INTO users (name, role, hospital_code, skill_group, shift, email, active)
SELECT 'Kanit FMS MHTG (CONTOH)', 'Kanit FMS', 'MHTG', '', 'Pagi', 'kanit.fms.mhtg@mayapadahospital.com', 1
WHERE NOT EXISTS (SELECT 1 FROM users WHERE lower(email) = 'kanit.fms.mhtg@mayapadahospital.com' OR name = 'Kanit FMS MHTG (CONTOH)');
--> statement-breakpoint
INSERT INTO users (name, role, hospital_code, skill_group, shift, email, active)
SELECT 'Teknisi HVAC MHTG (CONTOH)', 'Teknisi FMS', 'MHTG', 'HVAC', 'Pagi', 'teknisi.hvac.mhtg@mayapadahospital.com', 1
WHERE NOT EXISTS (SELECT 1 FROM users WHERE lower(email) = 'teknisi.hvac.mhtg@mayapadahospital.com' OR name = 'Teknisi HVAC MHTG (CONTOH)');
--> statement-breakpoint
INSERT INTO users (name, role, hospital_code, skill_group, shift, email, active)
SELECT 'Teknisi Electrical MHTG (CONTOH)', 'Teknisi FMS', 'MHTG', 'Electrical', 'Pagi', 'teknisi.electrical.mhtg@mayapadahospital.com', 1
WHERE NOT EXISTS (SELECT 1 FROM users WHERE lower(email) = 'teknisi.electrical.mhtg@mayapadahospital.com' OR name = 'Teknisi Electrical MHTG (CONTOH)');
--> statement-breakpoint
INSERT INTO users (name, role, hospital_code, skill_group, shift, email, active)
SELECT 'Teknisi MEP MHTG (CONTOH)', 'Teknisi FMS', 'MHTG', 'MEP', 'Siang', 'teknisi.mep.mhtg@mayapadahospital.com', 1
WHERE NOT EXISTS (SELECT 1 FROM users WHERE lower(email) = 'teknisi.mep.mhtg@mayapadahospital.com' OR name = 'Teknisi MEP MHTG (CONTOH)');
--> statement-breakpoint
INSERT INTO users (name, role, hospital_code, skill_group, shift, email, active)
SELECT 'Teknisi Sipil MHTG (CONTOH)', 'Teknisi FMS', 'MHTG', 'Sipil', 'Pagi', 'teknisi.sipil.mhtg@mayapadahospital.com', 1
WHERE NOT EXISTS (SELECT 1 FROM users WHERE lower(email) = 'teknisi.sipil.mhtg@mayapadahospital.com' OR name = 'Teknisi Sipil MHTG (CONTOH)');
--> statement-breakpoint
INSERT INTO users (name, role, hospital_code, skill_group, shift, email, active)
SELECT 'Kadep FMS MHKN (CONTOH)', 'Kadep FMS', 'MHKN', '', 'Pagi', 'kadep.fms.mhkn@mayapadahospital.com', 1
WHERE NOT EXISTS (SELECT 1 FROM users WHERE lower(email) = 'kadep.fms.mhkn@mayapadahospital.com' OR name = 'Kadep FMS MHKN (CONTOH)');
--> statement-breakpoint
INSERT INTO users (name, role, hospital_code, skill_group, shift, email, active)
SELECT 'Kanit FMS MHKN (CONTOH)', 'Kanit FMS', 'MHKN', '', 'Pagi', 'kanit.fms.mhkn@mayapadahospital.com', 1
WHERE NOT EXISTS (SELECT 1 FROM users WHERE lower(email) = 'kanit.fms.mhkn@mayapadahospital.com' OR name = 'Kanit FMS MHKN (CONTOH)');
--> statement-breakpoint
INSERT INTO users (name, role, hospital_code, skill_group, shift, email, active)
SELECT 'Teknisi HVAC MHKN (CONTOH)', 'Teknisi FMS', 'MHKN', 'HVAC', 'Pagi', 'teknisi.hvac.mhkn@mayapadahospital.com', 1
WHERE NOT EXISTS (SELECT 1 FROM users WHERE lower(email) = 'teknisi.hvac.mhkn@mayapadahospital.com' OR name = 'Teknisi HVAC MHKN (CONTOH)');
--> statement-breakpoint
INSERT INTO users (name, role, hospital_code, skill_group, shift, email, active)
SELECT 'Teknisi Electrical MHKN (CONTOH)', 'Teknisi FMS', 'MHKN', 'Electrical', 'Pagi', 'teknisi.electrical.mhkn@mayapadahospital.com', 1
WHERE NOT EXISTS (SELECT 1 FROM users WHERE lower(email) = 'teknisi.electrical.mhkn@mayapadahospital.com' OR name = 'Teknisi Electrical MHKN (CONTOH)');
--> statement-breakpoint
INSERT INTO users (name, role, hospital_code, skill_group, shift, email, active)
SELECT 'Teknisi MEP MHKN (CONTOH)', 'Teknisi FMS', 'MHKN', 'MEP', 'Siang', 'teknisi.mep.mhkn@mayapadahospital.com', 1
WHERE NOT EXISTS (SELECT 1 FROM users WHERE lower(email) = 'teknisi.mep.mhkn@mayapadahospital.com' OR name = 'Teknisi MEP MHKN (CONTOH)');
--> statement-breakpoint
INSERT INTO users (name, role, hospital_code, skill_group, shift, email, active)
SELECT 'Teknisi Sipil MHKN (CONTOH)', 'Teknisi FMS', 'MHKN', 'Sipil', 'Pagi', 'teknisi.sipil.mhkn@mayapadahospital.com', 1
WHERE NOT EXISTS (SELECT 1 FROM users WHERE lower(email) = 'teknisi.sipil.mhkn@mayapadahospital.com' OR name = 'Teknisi Sipil MHKN (CONTOH)');
--> statement-breakpoint
INSERT INTO users (name, role, hospital_code, skill_group, shift, email, active)
SELECT 'Kadep FMS MHBG (CONTOH)', 'Kadep FMS', 'MHBG', '', 'Pagi', 'kadep.fms.mhbg@mayapadahospital.com', 1
WHERE NOT EXISTS (SELECT 1 FROM users WHERE lower(email) = 'kadep.fms.mhbg@mayapadahospital.com' OR name = 'Kadep FMS MHBG (CONTOH)');
--> statement-breakpoint
INSERT INTO users (name, role, hospital_code, skill_group, shift, email, active)
SELECT 'Kanit FMS MHBG (CONTOH)', 'Kanit FMS', 'MHBG', '', 'Pagi', 'kanit.fms.mhbg@mayapadahospital.com', 1
WHERE NOT EXISTS (SELECT 1 FROM users WHERE lower(email) = 'kanit.fms.mhbg@mayapadahospital.com' OR name = 'Kanit FMS MHBG (CONTOH)');
--> statement-breakpoint
INSERT INTO users (name, role, hospital_code, skill_group, shift, email, active)
SELECT 'Teknisi HVAC MHBG (CONTOH)', 'Teknisi FMS', 'MHBG', 'HVAC', 'Pagi', 'teknisi.hvac.mhbg@mayapadahospital.com', 1
WHERE NOT EXISTS (SELECT 1 FROM users WHERE lower(email) = 'teknisi.hvac.mhbg@mayapadahospital.com' OR name = 'Teknisi HVAC MHBG (CONTOH)');
--> statement-breakpoint
INSERT INTO users (name, role, hospital_code, skill_group, shift, email, active)
SELECT 'Teknisi Electrical MHBG (CONTOH)', 'Teknisi FMS', 'MHBG', 'Electrical', 'Pagi', 'teknisi.electrical.mhbg@mayapadahospital.com', 1
WHERE NOT EXISTS (SELECT 1 FROM users WHERE lower(email) = 'teknisi.electrical.mhbg@mayapadahospital.com' OR name = 'Teknisi Electrical MHBG (CONTOH)');
--> statement-breakpoint
INSERT INTO users (name, role, hospital_code, skill_group, shift, email, active)
SELECT 'Teknisi MEP MHBG (CONTOH)', 'Teknisi FMS', 'MHBG', 'MEP', 'Siang', 'teknisi.mep.mhbg@mayapadahospital.com', 1
WHERE NOT EXISTS (SELECT 1 FROM users WHERE lower(email) = 'teknisi.mep.mhbg@mayapadahospital.com' OR name = 'Teknisi MEP MHBG (CONTOH)');
--> statement-breakpoint
INSERT INTO users (name, role, hospital_code, skill_group, shift, email, active)
SELECT 'Teknisi Sipil MHBG (CONTOH)', 'Teknisi FMS', 'MHBG', 'Sipil', 'Pagi', 'teknisi.sipil.mhbg@mayapadahospital.com', 1
WHERE NOT EXISTS (SELECT 1 FROM users WHERE lower(email) = 'teknisi.sipil.mhbg@mayapadahospital.com' OR name = 'Teknisi Sipil MHBG (CONTOH)');
--> statement-breakpoint
INSERT INTO users (name, role, hospital_code, skill_group, shift, email, active)
SELECT 'Kadep FMS MHBD (CONTOH)', 'Kadep FMS', 'MHBD', '', 'Pagi', 'kadep.fms.mhbd@mayapadahospital.com', 1
WHERE NOT EXISTS (SELECT 1 FROM users WHERE lower(email) = 'kadep.fms.mhbd@mayapadahospital.com' OR name = 'Kadep FMS MHBD (CONTOH)');
--> statement-breakpoint
INSERT INTO users (name, role, hospital_code, skill_group, shift, email, active)
SELECT 'Kanit FMS MHBD (CONTOH)', 'Kanit FMS', 'MHBD', '', 'Pagi', 'kanit.fms.mhbd@mayapadahospital.com', 1
WHERE NOT EXISTS (SELECT 1 FROM users WHERE lower(email) = 'kanit.fms.mhbd@mayapadahospital.com' OR name = 'Kanit FMS MHBD (CONTOH)');
--> statement-breakpoint
INSERT INTO users (name, role, hospital_code, skill_group, shift, email, active)
SELECT 'Teknisi HVAC MHBD (CONTOH)', 'Teknisi FMS', 'MHBD', 'HVAC', 'Pagi', 'teknisi.hvac.mhbd@mayapadahospital.com', 1
WHERE NOT EXISTS (SELECT 1 FROM users WHERE lower(email) = 'teknisi.hvac.mhbd@mayapadahospital.com' OR name = 'Teknisi HVAC MHBD (CONTOH)');
--> statement-breakpoint
INSERT INTO users (name, role, hospital_code, skill_group, shift, email, active)
SELECT 'Teknisi Electrical MHBD (CONTOH)', 'Teknisi FMS', 'MHBD', 'Electrical', 'Pagi', 'teknisi.electrical.mhbd@mayapadahospital.com', 1
WHERE NOT EXISTS (SELECT 1 FROM users WHERE lower(email) = 'teknisi.electrical.mhbd@mayapadahospital.com' OR name = 'Teknisi Electrical MHBD (CONTOH)');
--> statement-breakpoint
INSERT INTO users (name, role, hospital_code, skill_group, shift, email, active)
SELECT 'Teknisi MEP MHBD (CONTOH)', 'Teknisi FMS', 'MHBD', 'MEP', 'Siang', 'teknisi.mep.mhbd@mayapadahospital.com', 1
WHERE NOT EXISTS (SELECT 1 FROM users WHERE lower(email) = 'teknisi.mep.mhbd@mayapadahospital.com' OR name = 'Teknisi MEP MHBD (CONTOH)');
--> statement-breakpoint
INSERT INTO users (name, role, hospital_code, skill_group, shift, email, active)
SELECT 'Teknisi Sipil MHBD (CONTOH)', 'Teknisi FMS', 'MHBD', 'Sipil', 'Pagi', 'teknisi.sipil.mhbd@mayapadahospital.com', 1
WHERE NOT EXISTS (SELECT 1 FROM users WHERE lower(email) = 'teknisi.sipil.mhbd@mayapadahospital.com' OR name = 'Teknisi Sipil MHBD (CONTOH)');
--> statement-breakpoint
INSERT INTO users (name, role, hospital_code, skill_group, shift, email, active)
SELECT 'Kadep FMS MHSB (CONTOH)', 'Kadep FMS', 'MHSB', '', 'Pagi', 'kadep.fms.mhsb@mayapadahospital.com', 1
WHERE NOT EXISTS (SELECT 1 FROM users WHERE lower(email) = 'kadep.fms.mhsb@mayapadahospital.com' OR name = 'Kadep FMS MHSB (CONTOH)');
--> statement-breakpoint
INSERT INTO users (name, role, hospital_code, skill_group, shift, email, active)
SELECT 'Kanit FMS MHSB (CONTOH)', 'Kanit FMS', 'MHSB', '', 'Pagi', 'kanit.fms.mhsb@mayapadahospital.com', 1
WHERE NOT EXISTS (SELECT 1 FROM users WHERE lower(email) = 'kanit.fms.mhsb@mayapadahospital.com' OR name = 'Kanit FMS MHSB (CONTOH)');
--> statement-breakpoint
INSERT INTO users (name, role, hospital_code, skill_group, shift, email, active)
SELECT 'Teknisi HVAC MHSB (CONTOH)', 'Teknisi FMS', 'MHSB', 'HVAC', 'Pagi', 'teknisi.hvac.mhsb@mayapadahospital.com', 1
WHERE NOT EXISTS (SELECT 1 FROM users WHERE lower(email) = 'teknisi.hvac.mhsb@mayapadahospital.com' OR name = 'Teknisi HVAC MHSB (CONTOH)');
--> statement-breakpoint
INSERT INTO users (name, role, hospital_code, skill_group, shift, email, active)
SELECT 'Teknisi Electrical MHSB (CONTOH)', 'Teknisi FMS', 'MHSB', 'Electrical', 'Pagi', 'teknisi.electrical.mhsb@mayapadahospital.com', 1
WHERE NOT EXISTS (SELECT 1 FROM users WHERE lower(email) = 'teknisi.electrical.mhsb@mayapadahospital.com' OR name = 'Teknisi Electrical MHSB (CONTOH)');
--> statement-breakpoint
INSERT INTO users (name, role, hospital_code, skill_group, shift, email, active)
SELECT 'Teknisi MEP MHSB (CONTOH)', 'Teknisi FMS', 'MHSB', 'MEP', 'Siang', 'teknisi.mep.mhsb@mayapadahospital.com', 1
WHERE NOT EXISTS (SELECT 1 FROM users WHERE lower(email) = 'teknisi.mep.mhsb@mayapadahospital.com' OR name = 'Teknisi MEP MHSB (CONTOH)');
--> statement-breakpoint
INSERT INTO users (name, role, hospital_code, skill_group, shift, email, active)
SELECT 'Teknisi Sipil MHSB (CONTOH)', 'Teknisi FMS', 'MHSB', 'Sipil', 'Pagi', 'teknisi.sipil.mhsb@mayapadahospital.com', 1
WHERE NOT EXISTS (SELECT 1 FROM users WHERE lower(email) = 'teknisi.sipil.mhsb@mayapadahospital.com' OR name = 'Teknisi Sipil MHSB (CONTOH)');
--> statement-breakpoint
INSERT INTO users (name, role, hospital_code, skill_group, shift, email, active)
SELECT 'Kadep FMS MHJT (CONTOH)', 'Kadep FMS', 'MHJT', '', 'Pagi', 'kadep.fms.mhjt@mayapadahospital.com', 1
WHERE NOT EXISTS (SELECT 1 FROM users WHERE lower(email) = 'kadep.fms.mhjt@mayapadahospital.com' OR name = 'Kadep FMS MHJT (CONTOH)');
--> statement-breakpoint
INSERT INTO users (name, role, hospital_code, skill_group, shift, email, active)
SELECT 'Kanit FMS MHJT (CONTOH)', 'Kanit FMS', 'MHJT', '', 'Pagi', 'kanit.fms.mhjt@mayapadahospital.com', 1
WHERE NOT EXISTS (SELECT 1 FROM users WHERE lower(email) = 'kanit.fms.mhjt@mayapadahospital.com' OR name = 'Kanit FMS MHJT (CONTOH)');
--> statement-breakpoint
INSERT INTO users (name, role, hospital_code, skill_group, shift, email, active)
SELECT 'Teknisi HVAC MHJT (CONTOH)', 'Teknisi FMS', 'MHJT', 'HVAC', 'Pagi', 'teknisi.hvac.mhjt@mayapadahospital.com', 1
WHERE NOT EXISTS (SELECT 1 FROM users WHERE lower(email) = 'teknisi.hvac.mhjt@mayapadahospital.com' OR name = 'Teknisi HVAC MHJT (CONTOH)');
--> statement-breakpoint
INSERT INTO users (name, role, hospital_code, skill_group, shift, email, active)
SELECT 'Teknisi Electrical MHJT (CONTOH)', 'Teknisi FMS', 'MHJT', 'Electrical', 'Pagi', 'teknisi.electrical.mhjt@mayapadahospital.com', 1
WHERE NOT EXISTS (SELECT 1 FROM users WHERE lower(email) = 'teknisi.electrical.mhjt@mayapadahospital.com' OR name = 'Teknisi Electrical MHJT (CONTOH)');
--> statement-breakpoint
INSERT INTO users (name, role, hospital_code, skill_group, shift, email, active)
SELECT 'Teknisi MEP MHJT (CONTOH)', 'Teknisi FMS', 'MHJT', 'MEP', 'Siang', 'teknisi.mep.mhjt@mayapadahospital.com', 1
WHERE NOT EXISTS (SELECT 1 FROM users WHERE lower(email) = 'teknisi.mep.mhjt@mayapadahospital.com' OR name = 'Teknisi MEP MHJT (CONTOH)');
--> statement-breakpoint
INSERT INTO users (name, role, hospital_code, skill_group, shift, email, active)
SELECT 'Teknisi Sipil MHJT (CONTOH)', 'Teknisi FMS', 'MHJT', 'Sipil', 'Pagi', 'teknisi.sipil.mhjt@mayapadahospital.com', 1
WHERE NOT EXISTS (SELECT 1 FROM users WHERE lower(email) = 'teknisi.sipil.mhjt@mayapadahospital.com' OR name = 'Teknisi Sipil MHJT (CONTOH)');
--> statement-breakpoint
INSERT INTO users (name, role, hospital_code, skill_group, shift, email, active)
SELECT 'Kadep FMS MHNS (CONTOH)', 'Kadep FMS', 'MHNS', '', 'Pagi', 'kadep.fms.mhns@mayapadahospital.com', 1
WHERE NOT EXISTS (SELECT 1 FROM users WHERE lower(email) = 'kadep.fms.mhns@mayapadahospital.com' OR name = 'Kadep FMS MHNS (CONTOH)');
--> statement-breakpoint
INSERT INTO users (name, role, hospital_code, skill_group, shift, email, active)
SELECT 'Kanit FMS MHNS (CONTOH)', 'Kanit FMS', 'MHNS', '', 'Pagi', 'kanit.fms.mhns@mayapadahospital.com', 1
WHERE NOT EXISTS (SELECT 1 FROM users WHERE lower(email) = 'kanit.fms.mhns@mayapadahospital.com' OR name = 'Kanit FMS MHNS (CONTOH)');
--> statement-breakpoint
INSERT INTO users (name, role, hospital_code, skill_group, shift, email, active)
SELECT 'Teknisi HVAC MHNS (CONTOH)', 'Teknisi FMS', 'MHNS', 'HVAC', 'Pagi', 'teknisi.hvac.mhns@mayapadahospital.com', 1
WHERE NOT EXISTS (SELECT 1 FROM users WHERE lower(email) = 'teknisi.hvac.mhns@mayapadahospital.com' OR name = 'Teknisi HVAC MHNS (CONTOH)');
--> statement-breakpoint
INSERT INTO users (name, role, hospital_code, skill_group, shift, email, active)
SELECT 'Teknisi Electrical MHNS (CONTOH)', 'Teknisi FMS', 'MHNS', 'Electrical', 'Pagi', 'teknisi.electrical.mhns@mayapadahospital.com', 1
WHERE NOT EXISTS (SELECT 1 FROM users WHERE lower(email) = 'teknisi.electrical.mhns@mayapadahospital.com' OR name = 'Teknisi Electrical MHNS (CONTOH)');
--> statement-breakpoint
INSERT INTO users (name, role, hospital_code, skill_group, shift, email, active)
SELECT 'Teknisi MEP MHNS (CONTOH)', 'Teknisi FMS', 'MHNS', 'MEP', 'Siang', 'teknisi.mep.mhns@mayapadahospital.com', 1
WHERE NOT EXISTS (SELECT 1 FROM users WHERE lower(email) = 'teknisi.mep.mhns@mayapadahospital.com' OR name = 'Teknisi MEP MHNS (CONTOH)');
--> statement-breakpoint
INSERT INTO users (name, role, hospital_code, skill_group, shift, email, active)
SELECT 'Teknisi Sipil MHNS (CONTOH)', 'Teknisi FMS', 'MHNS', 'Sipil', 'Pagi', 'teknisi.sipil.mhns@mayapadahospital.com', 1
WHERE NOT EXISTS (SELECT 1 FROM users WHERE lower(email) = 'teknisi.sipil.mhns@mayapadahospital.com' OR name = 'Teknisi Sipil MHNS (CONTOH)');
DELETE FROM users
WHERE email = 'kanit.fms.mhjs@mayapadahospital.com'
  AND EXISTS (SELECT 1 FROM users u2 WHERE u2.name = users.name AND u2.id <> users.id)
  AND NOT EXISTS (SELECT 1 FROM schedules WHERE technician_id = users.id)
  AND NOT EXISTS (SELECT 1 FROM pm_results WHERE technician_id = users.id);
