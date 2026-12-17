import { defineAction, z, type ActionsModule, type Ctx } from "@hatch/space-sdk";
import { asc, desc, eq } from "drizzle-orm";
import * as schema from "./schema";

const okRes = z.object({ ok: z.boolean(), message: z.string(), id: z.number() });
const actor = z.string().max(120).default("Pengguna");
type Db = ReturnType<Ctx["db"]>;

function nowIso(): string {
  return new Date().toISOString();
}
function dateKey(d: Date): string {
  return d.toISOString().slice(0, 10);
}
function todayWib(): string {
  return new Intl.DateTimeFormat("en-CA", { timeZone: "Asia/Jakarta" }).format(new Date());
}
function isValidDateKey(v: string): boolean {
  if (!/^\d{4}-\d{2}-\d{2}$/.test(v)) return false;
  const d = new Date(`${v}T00:00:00Z`);
  return !Number.isNaN(d.getTime()) && dateKey(d) === v;
}
const RS_CODES = ["MHJS", "MHTG", "MHKN", "MHBG", "MHBD", "MHSB", "MHJT", "MHNS"];
const CATEGORIES = ["HVAC", "Electrical", "MEP", "Sipil"];
const ROLES = ["FMS Corporate", "Kadep FMS", "Kanit FMS", "Teknisi FMS", "Pelapor", "Pemantau", "IT"];
const CORPORATE_ROLES = ["FMS Corporate", "Pemantau", "IT"];
function addDays(key: string, days: number): string {
  const d = new Date(`${key}T00:00:00Z`);
  d.setUTCDate(d.getUTCDate() + days);
  return dateKey(d);
}
function mondayOf(key: string): string {
  const d = new Date(`${key}T00:00:00Z`);
  const dow = (d.getUTCDay() + 6) % 7;
  d.setUTCDate(d.getUTCDate() - dow);
  return dateKey(d);
}
/** Status jadwal terbuka: tanpa teknisi ATAU tanpa hari rencana = Belum dibagi (bukan Terjadwal). */
function openStatus(technicianId: number | null, plannedDate: string, weekEnd: string): string {
  if (!technicianId || !plannedDate) return "Belum dibagi";
  return weekEnd < todayWib() ? "Terlambat" : "Terjadwal";
}
function isOpenStatus(status: string): boolean {
  return status === "Terjadwal" || status === "Terlambat" || status === "Belum dibagi";
}
type ActorUser = { id: number; name: string; role: string; hospitalCode: string; active: number };
/** Pengguna aktif di balik nama actor (login per orang, KNF-02). */
async function actorUser(db: Db, actorName: string): Promise<ActorUser | undefined> {
  return (await db.select().from(schema.users))
    .find((u) => u.name === actorName && u.active === 1);
}
/**
 * Penegakan peran di server (v2026.12.17-2): teknisi terkunci RS & tugasnya,
 * tidak bisa menetapkan penugasan, memverifikasi, mengubah master, atau pengaturan.
 * Mengembalikan pesan penolakan, atau null bila diizinkan.
 */
async function denyUnless(
  db: Db, actorName: string, roles: string[], hospitalCode?: string,
): Promise<string | null> {
  const user = await actorUser(db, actorName);
  if (!user) return `Pengguna "${actorName}" tidak dikenal / tidak aktif. Masuk sebagai pengguna terdaftar dulu.`;
  if (!roles.includes(user.role)) {
    return `Peran ${user.role} tidak berhak melakukan tindakan ini (khusus ${roles.join("/")}).`;
  }
  if (hospitalCode && user.hospitalCode !== "MHG" && user.hospitalCode !== hospitalCode) {
    return `Peran ${user.role} dibatasi RS ${user.hospitalCode}, tidak bisa mengubah data ${hospitalCode}.`;
  }
  return null;
}
const denied = (message: string) => ({ ok: false, message, id: 0 });
async function audit(db: Db, who: string, action: string, entity: string, entityId: string, oldValue = "", newValue = "") {
  await db.insert(schema.auditLogs).values({
    actor: who, action, entity, entityId, oldValue, newValue, createdAt: nowIso(),
  });
}
async function notify(db: Db, userName: string, email: string, kind: string, title: string, body: string, linkLabel = "") {
  await db.insert(schema.notifications).values({
    userName, email, kind, title, body, linkLabel, createdAt: nowIso(),
  });
}
async function nextPortalNumber(db: Db): Promise<string> {
  const rows = await db.select().from(schema.portals);
  const ym = todayWib().slice(0, 7).replace("-", "");
  const prefix = `PRT-${ym}-`;
  const maxSeq = rows.filter((r) => r.number.startsWith(prefix))
    .reduce((m, r) => Math.max(m, Number(r.number.slice(prefix.length)) || 0), 0);
  return `${prefix}${String(maxSeq + 1).padStart(4, "0")}`;
}

const HOSPITALS: [string, string][] = [
  ["MHJS", "Mayapada Hospital Jakarta Selatan"],
  ["MHTG", "Mayapada Hospital Tangerang"],
  ["MHKN", "Mayapada Hospital Kuningan"],
  ["MHBG", "Mayapada Hospital Bogor"],
  ["MHBD", "Mayapada Hospital Bandung"],
  ["MHSB", "Mayapada Hospital Surabaya"],
  ["MHJT", "Mayapada Hospital Jakarta Timur"],
  ["MHNS", "Mayapada Hospital Nusantara"],
];

type ItemSeed = [string, string, string, string, number | null, number | null, number];
type FreqSeed = { frequency: string; intervalMonths: number; noForm: string; duration: number; items: ItemSeed[] };
type SopSeed = { noSop: string; title: string; category: string; skill: string; freqs: FreqSeed[] };

const yesno = (code: string, desc: string, photo = 0): ItemSeed => [code, desc, "yesno", "", null, null, photo];
const num = (code: string, desc: string, unit: string, min: number, max: number): ItemSeed => [code, desc, "number", unit, min, max, 0];
const tail = (prefix: string): ItemSeed[] => [
  [ `${prefix}-FOTO`, "Foto bukti pelaksanaan PM", "photo", "", null, null, 1],
  [`${prefix}-TTD`, "Tanda tangan teknisi pelaksana", "signature", "", null, null, 0],
  [`${prefix}-CAT`, "Catatan / keterangan tindak lanjut", "text", "", null, null, 0],
];

const SOP_SEEDS: SopSeed[] = [
  {
    noSop: "SPO/MHG/FGA/101", title: "Preventive Maintenance Air Handling Unit (AHU)", category: "HVAC", skill: "HVAC",
    freqs: [
      { frequency: "Bulanan", intervalMonths: 1, noForm: "FRM/MHG/FGA/101-M", duration: 90, items: [
        yesno("AHU-M-01", "Filter udara bersih / diganti bila kotor"),
        num("AHU-M-02", "Suhu udara supply", "°C", 12, 17),
        num("AHU-M-03", "Arus motor blower", "A", 0, 25),
        yesno("AHU-M-04", "Tidak ada kebocoran air kondensat dan drain lancar"),
        yesno("AHU-M-05", "Belt dan bearing tidak berisik / tidak getar berlebih"),
        ...tail("AHU-M"),
      ]},
      { frequency: "3 Bulanan", intervalMonths: 3, noForm: "FRM/MHG/FGA/101-Q", duration: 180, items: [
        yesno("AHU-Q-01", "Coil evaporator dibersihkan"),
        num("AHU-Q-02", "Tekanan diferensial filter", "Pa", 0, 250),
        yesno("AHU-Q-03", "Damper dan aktuator berfungsi normal"),
        yesno("AHU-Q-04", "Panel kontrol dan sensor suhu terkalibrasi visual"),
        ...tail("AHU-Q"),
      ]},
    ],
  },
  {
    noSop: "SPO/MHG/FGA/102", title: "Preventive Maintenance Genset", category: "Electrical", skill: "Electrical",
    freqs: [
      { frequency: "Mingguan", intervalMonths: 0.25, noForm: "FRM/MHG/FGA/102-W", duration: 45, items: [
        yesno("GEN-W-01", "Level bahan bakar mencukupi (≥ 75%)"),
        num("GEN-W-02", "Tegangan baterai starter", "V", 24, 28.5),
        yesno("GEN-W-03", "Tidak ada kebocoran oli / solar / air radiator"),
        yesno("GEN-W-04", "Panel genset posisi AUTO dan tidak ada alarm"),
        ...tail("GEN-W"),
      ]},
      { frequency: "Bulanan", intervalMonths: 1, noForm: "FRM/MHG/FGA/102-M", duration: 150, items: [
        yesno("GEN-M-01", "Uji start dan running tanpa beban ±10 menit normal"),
        num("GEN-M-02", "Tegangan output antar fasa", "V", 380, 420),
        num("GEN-M-03", "Frekuensi output", "Hz", 49, 51),
        num("GEN-M-04", "Suhu air pendingin saat running", "°C", 70, 95),
        yesno("GEN-M-05", "ATS / AMF berfungsi dan berpindah normal"),
        ...tail("GEN-M"),
      ]},
      { frequency: "Tahunan", intervalMonths: 12, noForm: "FRM/MHG/FGA/102-Y", duration: 480, items: [
        yesno("GEN-Y-01", "Penggantian oli mesin dan filter oli"),
        yesno("GEN-Y-02", "Load bank test sesuai kapasitas tercapai"),
        yesno("GEN-Y-03", "Sistem grounding terukur dan tercatat"),
        ...tail("GEN-Y"),
      ]},
    ],
  },
  {
    noSop: "SPO/MHG/FGA/103", title: "Preventive Maintenance Chiller", category: "HVAC", skill: "HVAC",
    freqs: [
      { frequency: "Bulanan", intervalMonths: 1, noForm: "FRM/MHG/FGA/103-M", duration: 120, items: [
        num("CHL-M-01", "Suhu air chilled water supply", "°C", 6, 9),
        num("CHL-M-02", "Tekanan suction kompresor", "bar", 3, 6),
        yesno("CHL-M-03", "Tidak ada kebocoran refrigeran / oli"),
        yesno("CHL-M-04", "Pompa sirkulasi dan flow switch normal"),
        ...tail("CHL-M"),
      ]},
      { frequency: "6 Bulanan", intervalMonths: 6, noForm: "FRM/MHG/FGA/103-S", duration: 300, items: [
        yesno("CHL-S-01", "Tube kondensor dibersihkan / brushing"),
        yesno("CHL-S-02", "Analisis oli kompresor dilakukan"),
        yesno("CHL-S-03", "Safety device (HP/LP cut out) teruji"),
        ...tail("CHL-S"),
      ]},
    ],
  },
  {
    noSop: "SPO/MHG/FGA/104", title: "Preventive Maintenance Pompa Air Bersih & Booster", category: "MEP", skill: "MEP",
    freqs: [
      { frequency: "Bulanan", intervalMonths: 1, noForm: "FRM/MHG/FGA/104-M", duration: 60, items: [
        num("PMP-M-01", "Tekanan discharge pompa", "bar", 3, 6),
        yesno("PMP-M-02", "Mechanical seal tidak bocor"),
        yesno("PMP-M-03", "Auto alternasi duty/standby berfungsi"),
        yesno("PMP-M-04", "Panel kontrol tidak ada alarm / trip"),
        ...tail("PMP-M"),
      ]},
    ],
  },
  {
    noSop: "SPO/MHG/FGA/105", title: "Preventive Maintenance Panel Listrik MDP / SDP", category: "Electrical", skill: "Electrical",
    freqs: [
      { frequency: "Bulanan", intervalMonths: 1, noForm: "FRM/MHG/FGA/105-M", duration: 75, items: [
        num("PNL-M-01", "Tegangan fasa-netral tertinggi", "V", 210, 240),
        num("PNL-M-02", "Suhu titik sambungan terpanas (thermo visual)", "°C", 0, 70),
        yesno("PNL-M-03", "Tidak ada bau terbakar / bunyi dengung abnormal"),
        yesno("PNL-M-04", "Labeling sirkuit lengkap dan sesuai"),
        ...tail("PNL-M"),
      ]},
      { frequency: "Tahunan", intervalMonths: 12, noForm: "FRM/MHG/FGA/105-Y", duration: 360, items: [
        yesno("PNL-Y-01", "Pengencangan baut terminal dan cleaning panel"),
        yesno("PNL-Y-02", "Uji fungsi ACB / MCCB dan proteksi"),
        num("PNL-Y-03", "Tahanan isolasi kabel utama", "MΩ", 1, 1000),
        ...tail("PNL-Y"),
      ]},
    ],
  },
  {
    noSop: "SPO/MHG/FGA/106", title: "Preventive Maintenance Lift Penumpang & Bed Lift", category: "MEP", skill: "MEP",
    freqs: [
      { frequency: "Bulanan", intervalMonths: 1, noForm: "FRM/MHG/FGA/106-M", duration: 120, items: [
        yesno("LFT-M-01", "Pintu kabin dan pintu lantai membuka/menutup normal"),
        yesno("LFT-M-02", "Tombol darurat, interkom, dan lampu emergensi berfungsi"),
        yesno("LFT-M-03", "Tidak ada bunyi / getaran abnormal saat berjalan"),
        yesno("LFT-M-04", "Ruang mesin bersih dan ventilasi baik"),
        ...tail("LFT-M"),
      ]},
    ],
  },
  {
    noSop: "SPO/MHG/FGA/107", title: "Preventive Maintenance Fire Alarm & Hydrant", category: "Sipil", skill: "Sipil",
    freqs: [
      { frequency: "Bulanan", intervalMonths: 1, noForm: "FRM/MHG/FGA/107-M", duration: 90, items: [
        yesno("FIR-M-01", "Panel fire alarm normal, tidak ada trouble"),
        num("FIR-M-02", "Tekanan jaringan hydrant", "bar", 5, 10),
        yesno("FIR-M-03", "Box hydrant lengkap (selang, nozzle, kunci)"),
        yesno("FIR-M-04", "Detektor sampel diuji dan merespons"),
        ...tail("FIR-M"),
      ]},
    ],
  },
  {
    noSop: "SPO/MHG/FGA/108", title: "Preventive Maintenance Sipil & Fasilitas Bangunan", category: "Sipil", skill: "Sipil",
    freqs: [
      { frequency: "3 Bulanan", intervalMonths: 3, noForm: "FRM/MHG/FGA/108-Q", duration: 180, items: [
        yesno("SIP-Q-01", "Dinding, plafon, dan lantai area kritis tidak rusak / tidak bocor"),
        yesno("SIP-Q-02", "Pintu fire door menutup rapat dan engsel normal"),
        yesno("SIP-Q-03", "Saluran air hujan dan floor drain lancar"),
        yesno("SIP-Q-04", "Rambu evakuasi dan jalur evakuasi bebas hambatan"),
        ...tail("SIP-Q"),
      ]},
    ],
  },
];

async function seedExample(ctx: Ctx): Promise<{ ok: boolean; message: string; id: number }> {
  const db = ctx.db<typeof schema>();
  const existing = await db.select().from(schema.settings).where(eq(schema.settings.key, "seeded_example"));
  if (existing.length > 0) return { ok: true, message: "Data CONTOH sudah terpasang.", id: 0 };

  for (const [code, name] of HOSPITALS) {
    await db.insert(schema.hospitals).values({ code, name }).onConflictDoNothing();
  }
  const defaults: [string, string][] = [
    ["target_kepatuhan", "95"], ["eskalasi_kanit_hari", "1"], ["eskalasi_kadep_hari", "3"],
    ["batas_penetapan_kanit", "Senin 10.00"], ["retensi_tahun", "5"],
  ];
  for (const [key, value] of defaults) await db.insert(schema.settings).values({ key, value }).onConflictDoNothing();

  const userSeeds: [string, string, string, string, string][] = [
    ["FMS Corporate (CONTOH)", "FMS Corporate", "MHG", "", "fms.corporate@mayapadahospital.com"],
    ["Kadep FMS MHKN (CONTOH)", "Kadep FMS", "MHKN", "", "kadep.fms.mhkn@mayapadahospital.com"],
    ["Selamet Efendi", "Kanit FMS", "MHKN", "", "slamet.efendi@mayapadahospital.com"],
    ["Andi Pratama (CONTOH)", "Teknisi FMS", "MHKN", "HVAC", "andi.pratama@mayapadahospital.com"],
    ["Budi Santoso (CONTOH)", "Teknisi FMS", "MHKN", "Electrical", "budi.santoso@mayapadahospital.com"],
    ["Citra Lestari (CONTOH)", "Teknisi FMS", "MHKN", "MEP", "citra.lestari@mayapadahospital.com"],
    ["Dedi Kurniawan (CONTOH)", "Teknisi FMS", "MHKN", "Sipil", "dedi.kurniawan@mayapadahospital.com"],
    ["Eko Wijaya (CONTOH)", "Teknisi FMS", "MHKN", "HVAC", "eko.wijaya@mayapadahospital.com"],
    ["Fajar Ramadhan (CONTOH)", "Teknisi FMS", "MHKN", "Electrical", "fajar.ramadhan@mayapadahospital.com"],
    ["Teknisi MHJS (CONTOH)", "Teknisi FMS", "MHJS", "HVAC", "teknisi.mhjs@mayapadahospital.com"],
    ["Kanit FMS MHJS (CONTOH)", "Kanit FMS", "MHJS", "", "kanit.mhjs@mayapadahospital.com"],
    ["Teknisi MHTG (CONTOH)", "Teknisi FMS", "MHTG", "Electrical", "teknisi.mhtg@mayapadahospital.com"],
    ["Teknisi MHBG (CONTOH)", "Teknisi FMS", "MHBG", "MEP", "teknisi.mhbg@mayapadahospital.com"],
    ["GM FMS GA MHG (CONTOH)", "Pemantau", "MHG", "", "gm.fmsga@mayapadahospital.com"],
    ["Perawat ICU (CONTOH)", "Pelapor", "MHKN", "", "icu.mhkn@mayapadahospital.com"],
  ];
  userSeeds.push(["IT MHG (CONTOH)", "IT", "MHG", "", "it.mhg@mayapadahospital.com"]);
  for (const rs of RS_CODES) {
    userSeeds.push(
      [`Kadep FMS ${rs} (CONTOH)`, "Kadep FMS", rs, "", `kadep.fms.${rs.toLowerCase()}@mayapadahospital.com`],
      [`Kanit FMS ${rs} (CONTOH)`, "Kanit FMS", rs, "", `kanit.fms.${rs.toLowerCase()}@mayapadahospital.com`],
      [`Teknisi HVAC ${rs} (CONTOH)`, "Teknisi FMS", rs, "HVAC", `teknisi.hvac.${rs.toLowerCase()}@mayapadahospital.com`],
      [`Teknisi Electrical ${rs} (CONTOH)`, "Teknisi FMS", rs, "Electrical", `teknisi.electrical.${rs.toLowerCase()}@mayapadahospital.com`],
      [`Teknisi MEP ${rs} (CONTOH)`, "Teknisi FMS", rs, "MEP", `teknisi.mep.${rs.toLowerCase()}@mayapadahospital.com`],
      [`Teknisi Sipil ${rs} (CONTOH)`, "Teknisi FMS", rs, "Sipil", `teknisi.sipil.${rs.toLowerCase()}@mayapadahospital.com`],
    );
  }
  const userIds: Record<string, number> = {};
  const seededEmails = new Set<string>();
  for (const [name, role, hospitalCode, skillGroup, email] of userSeeds) {
    if (seededEmails.has(email.toLowerCase()) || seededEmails.has(name.toLowerCase())) continue;
    seededEmails.add(email.toLowerCase());
    seededEmails.add(name.toLowerCase());
    const [row] = await db.insert(schema.users).values({
      name, role, hospitalCode, skillGroup, email, shift: name.startsWith("Eko") ? "Siang" : "Pagi",
    }).returning();
    if (row) userIds[name] = row.id;
  }
  const techBySkill: Record<string, number> = {
    HVAC: userIds["Andi Pratama (CONTOH)"] ?? 0,
    Electrical: userIds["Budi Santoso (CONTOH)"] ?? 0,
    MEP: userIds["Citra Lestari (CONTOH)"] ?? 0,
    Sipil: userIds["Dedi Kurniawan (CONTOH)"] ?? 0,
  };

  const sopIds: number[] = [];
  const freqBySop: { id: number; frequency: string; duration: number; noForm: string; items: ItemSeed[] }[][] = [];
  for (const s of SOP_SEEDS) {
    const [sop] = await db.insert(schema.sops).values({
      noSop: s.noSop, title: s.title, category: s.category, skillGroup: s.skill,
      revision: "02", effectiveDate: "2026-01-05", status: "Aktif",
    }).returning();
    if (!sop) continue;
    sopIds.push(sop.id);
    const freqs: (typeof freqBySop)[number] = [];
    for (const f of s.freqs) {
      const [fr] = await db.insert(schema.sopFrequencies).values({
        sopId: sop.id, frequency: f.frequency, intervalMonths: f.intervalMonths,
        noForm: f.noForm, revision: "02", durationMinutes: f.duration, coversSmaller: 1,
      }).returning();
      if (!fr) continue;
      let order = 0;
      for (const [code, description, type, unit, minValue, maxValue, photoRequired] of f.items) {
        await db.insert(schema.formItems).values({
          frequencyId: fr.id, code, description, type, unit, minValue, maxValue, photoRequired, sortOrder: order++,
        });
      }
      freqs.push({ id: fr.id, frequency: f.frequency, duration: f.duration, noForm: f.noForm, items: f.items });
    }
    freqBySop.push(freqs);
  }

  type EqSeed = [string, string, string, number, string, string, string, string, string];
  // assetId, rs, name, sopIndex, category, location room, status, risk, redundantGroup
  const eqSeeds: EqSeed[] = [
    ["CONTOH-MHKN-AHU-001", "MHKN", "AHU ICU Lantai 5", 0, "HVAC", "Gedung Utama Lt 5 · Ruang AHU ICU", "Aktif", "Tinggi", ""],
    ["CONTOH-MHKN-AHU-002", "MHKN", "AHU Kamar Operasi (OK 1-4)", 0, "HVAC", "Gedung Utama Lt 4 · Ruang AHU OK", "Aktif", "Tinggi", ""],
    ["CONTOH-MHKN-AHU-003", "MHKN", "AHU Rawat Inap Lantai 7", 0, "HVAC", "Gedung Utama Lt 7 · Shaft AHU", "Aktif", "Sedang", ""],
    ["CONTOH-MHKN-GEN-001", "MHKN", "Genset 1 — 1000 kVA", 1, "Electrical", "Gedung Utilitas · Ruang Genset", "Aktif", "Tinggi", "GENSET-MHKN"],
    ["CONTOH-MHKN-GEN-002", "MHKN", "Genset 2 — 1000 kVA", 1, "Electrical", "Gedung Utilitas · Ruang Genset", "Standby", "Tinggi", "GENSET-MHKN"],
    ["CONTOH-MHKN-CHL-001", "MHKN", "Chiller 1 — 350 TR", 2, "HVAC", "Gedung Utilitas · Ruang Chiller", "Aktif", "Tinggi", "CHILLER-MHKN"],
    ["CONTOH-MHKN-CHL-002", "MHKN", "Chiller 2 — 350 TR", 2, "HVAC", "Gedung Utilitas · Ruang Chiller", "Aktif", "Tinggi", "CHILLER-MHKN"],
    ["CONTOH-MHKN-PMP-001", "MHKN", "Pompa Booster Air Bersih 1 (Duty)", 3, "MEP", "Basement 1 · Ruang Pompa", "Aktif", "Sedang", "POMPA-MHKN"],
    ["CONTOH-MHKN-PMP-002", "MHKN", "Pompa Booster Air Bersih 2 (Standby)", 3, "MEP", "Basement 1 · Ruang Pompa", "Standby", "Sedang", "POMPA-MHKN"],
    ["CONTOH-MHKN-PNL-001", "MHKN", "Panel MDP Utama", 4, "Electrical", "Basement 1 · Ruang Panel MDP", "Aktif", "Tinggi", ""],
    ["CONTOH-MHKN-PNL-002", "MHKN", "Panel SDP ICU & OK", 4, "Electrical", "Gedung Utama Lt 5 · Ruang Panel", "Aktif", "Tinggi", ""],
    ["CONTOH-MHKN-LFT-001", "MHKN", "Bed Lift 1", 5, "MEP", "Gedung Utama · Core Lift", "Aktif", "Sedang", ""],
    ["CONTOH-MHKN-FIR-001", "MHKN", "Panel Fire Alarm & Hydrant Pump", 6, "Sipil", "Basement 1 · Ruang Pompa Hydrant", "Aktif", "Tinggi", ""],
    ["CONTOH-MHKN-SIP-001", "MHKN", "Fasilitas Sipil Area Kritis (OK/ICU)", 7, "Sipil", "Gedung Utama Lt 4-5", "Aktif", "Sedang", ""],
    ["CONTOH-MHKN-AHU-004", "MHKN", "AHU Laboratorium (dalam perbaikan)", 0, "HVAC", "Gedung Utama Lt 3 · Ruang AHU Lab", "Rusak", "Sedang", ""],
    ["CONTOH-MHJS-AHU-001", "MHJS", "AHU ICU MHJS", 0, "HVAC", "Lt 6 · Ruang AHU", "Aktif", "Tinggi", ""],
    ["CONTOH-MHJS-GEN-001", "MHJS", "Genset MHJS 1500 kVA", 1, "Electrical", "Ruang Genset", "Aktif", "Tinggi", ""],
    ["CONTOH-MHTG-CHL-001", "MHTG", "Chiller MHTG", 2, "HVAC", "Ruang Chiller", "Aktif", "Tinggi", ""],
    ["CONTOH-MHTG-PNL-001", "MHTG", "Panel MDP MHTG", 4, "Electrical", "Ruang Panel", "Aktif", "Tinggi", ""],
    ["CONTOH-MHBG-PMP-001", "MHBG", "Pompa Air Bersih MHBG", 3, "MEP", "Ruang Pompa", "Aktif", "Sedang", ""],
    ["CONTOH-MHBG-AHU-001", "MHBG", "AHU OK MHBG", 0, "HVAC", "Ruang AHU OK", "Aktif", "Tinggi", ""],
    ["CONTOH-MHBD-GEN-001", "MHBD", "Genset MHBD", 1, "Electrical", "Ruang Genset", "Aktif", "Tinggi", ""],
    ["CONTOH-MHBD-LFT-001", "MHBD", "Lift Penumpang MHBD", 5, "MEP", "Core Lift", "Aktif", "Sedang", ""],
    ["CONTOH-MHSB-AHU-001", "MHSB", "AHU ICU MHSB", 0, "HVAC", "Ruang AHU ICU", "Aktif", "Tinggi", ""],
    ["CONTOH-MHSB-FIR-001", "MHSB", "Fire Alarm MHSB", 6, "Sipil", "Ruang Kontrol", "Aktif", "Tinggi", ""],
    ["CONTOH-MHJT-CHL-001", "MHJT", "Chiller MHJT", 2, "HVAC", "Ruang Chiller", "Aktif", "Tinggi", ""],
    ["CONTOH-MHJT-PNL-001", "MHJT", "Panel MDP MHJT", 4, "Electrical", "Ruang Panel", "Aktif", "Tinggi", ""],
    ["CONTOH-MHNS-GEN-001", "MHNS", "Genset MHNS", 1, "Electrical", "Ruang Genset", "Aktif", "Tinggi", ""],
    ["CONTOH-MHNS-SIP-001", "MHNS", "Fasilitas Sipil MHNS", 7, "Sipil", "Seluruh gedung", "Aktif", "Sedang", ""],
  ];
  const eqIds: number[] = [];
  for (const [assetId, hospitalCode, name, sopIndex, category, room, status, risk, redundantGroup] of eqSeeds) {
    const [building = "", rest = ""] = room.split(" · ");
    const [row] = await db.insert(schema.equipment).values({
      assetId, hospitalCode, name, category, room: rest || room, building,
      floor: room.includes("Lt") ? room.slice(room.indexOf("Lt"), room.indexOf("Lt") + 5) : "",
      brand: "CONTOH", model: "Tipe CONTOH", serialNo: `SN-${assetId.slice(-3)}-CONTOH`,
      installYear: 2021, capacity: "Sesuai nameplate (CONTOH)", status, risk,
      sopId: sopIds[sopIndex] ?? null, redundantGroup, isExample: 1,
      suspendReason: status === "Rusak" ? "Menunggu perbaikan — portal korektif terbuka (CONTOH)" : "",
    }).returning();
    eqIds.push(row?.id ?? 0);
  }

  const today = todayWib();
  const thisMonday = mondayOf(today);
  await db.insert(schema.blackouts).values([
    { hospitalCode: "MHKN", date: addDays(thisMonday, 16), kind: "Blackout ruang kritis", note: "Jadwal operasi besar OK — hindari PM AHU OK (CONTOH)" },
    { hospitalCode: "MHKN", date: "2027-01-01", kind: "Hari libur nasional", note: "Tahun Baru 2027" },
    { hospitalCode: "MHKN", date: "2027-03-20", kind: "Shutdown terencana", note: "Shutdown listrik tahunan (CONTOH)" },
  ]);

  const year = Number(today.slice(0, 4));
  await db.insert(schema.annualPlans).values([
    { hospitalCode: "MHKN", year, status: "Disetujui", approvedBy: "Kadep FMS MHKN (CONTOH)", approvedAt: `${year}-01-06T08:00:00+07:00` },
    { hospitalCode: "MHKN", year: year + 1, status: "Draf" },
  ]);

  // Jadwal historis + minggu berjalan + minggu depan (CONTOH, relatif terhadap hari ini)
  let portalSeq = 0;
  const makeResult = async (
    scheduleId: number, equipmentId: number, sopIndex: number, freqIndex: number,
    techId: number, techName: string, finishKey: string, opts: { abnormalCode?: string; verify?: string } = {},
  ) => {
    const freq = freqBySop[sopIndex]?.[freqIndex];
    if (!freq) return 0;
    const [res] = await db.insert(schema.pmResults).values({
      scheduleId, equipmentId, technicianId: techId, technicianName: techName,
      noForm: freq.noForm, formRevision: "02",
      startedAt: `${finishKey}T08:30:00+07:00`, finishedAt: `${finishKey}T10:15:00+07:00`,
      verificationStatus: opts.verify ?? "Terverifikasi",
      verifier: opts.verify === "Menunggu Verifikasi" ? "" : "Selamet Efendi",
      verifiedAt: opts.verify === "Menunggu Verifikasi" ? "" : `${finishKey}T13:00:00+07:00`,
      signature: techName, qrConfirmed: 1,
    }).returning();
    if (!res) return 0;
    for (const [code, description, type, unit, minValue, maxValue] of freq.items) {
      let value = "";
      let abnormal = 0;
      if (type === "yesno") value = code === opts.abnormalCode ? "No" : "Yes";
      else if (type === "number") {
        const lo = minValue ?? 0; const hi = maxValue ?? lo + 10;
        const v = code === opts.abnormalCode ? hi + (hi - lo) * 0.2 + 1 : lo + (hi - lo) * 0.55;
        value = `${v.toFixed(1)} ${unit}`.trim();
      } else if (type === "text") value = code === opts.abnormalCode ? "" : "Kondisi normal, tidak ada temuan tambahan (CONTOH).";
      else if (type === "signature") value = techName;
      else if (type === "photo") value = "Foto terlampir (CONTOH)";
      if (code === opts.abnormalCode) abnormal = 1;
      const [ans] = await db.insert(schema.pmAnswers).values({
        resultId: res.id, itemCode: code, description, value, abnormal,
        note: abnormal ? "Temuan tidak memenuhi standar — tindak lanjut via Portal (CONTOH)." : "",
        photoName: type === "photo" ? `PM-${res.id}-${code}.jpg (CONTOH)` : "",
      }).returning();
      if (abnormal && ans) {
        portalSeq += 1;
        const closed = finishKey < addDays(todayWib(), -30) || portalSeq % 2 === 0;
        const [portal] = await db.insert(schema.portals).values({
          number: `PRT-${finishKey.slice(0, 4)}${finishKey.slice(5, 7)}-${String(portalSeq).padStart(4, "0")}`,
          equipmentId, resultId: res.id, itemCode: code, source: "Temuan PM",
          title: `Korektif: ${description}`,
          description: `Item ${code} dijawab No / di luar batas normal pada PM (CONTOH).`,
          status: closed ? "Closed" : "Dibuka",
          openedAt: `${finishKey}T10:20:00+07:00`,
          closedAt: closed ? `${addDays(finishKey, 2)}T15:00:00+07:00` : "",
          downtimeHours: closed ? 6 : 0, reporter: techName,
        }).returning();
        if (portal) await db.update(schema.pmAnswers).set({ portalId: portal.id }).where(eq(schema.pmAnswers.id, ans.id));
      }
    }
    return res.id;
  };

  const techNameBySkill: Record<string, string> = {
    HVAC: "Andi Pratama (CONTOH)", Electrical: "Budi Santoso (CONTOH)",
    MEP: "Citra Lestari (CONTOH)", Sipil: "Dedi Kurniawan (CONTOH)",
  };

  // 11 bulan riwayat untuk tren kepatuhan: tiap bulan beberapa PM MHKN + RS lain
  for (let m = 11; m >= 1; m--) {
    const monthMonday = mondayOf(addDays(thisMonday, -m * 30));
    for (let i = 0; i < eqSeeds.length; i++) {
      const seed = eqSeeds[i];
      if (!seed || seed[6] === "Rusak") continue;
      if ((i + m) % 2 === 1 && seed[1] !== "MHKN") continue;
      const sopIndex = seed[3];
      const freq = freqBySop[sopIndex]?.[0];
      if (!freq) continue;
      const weekStart = addDays(monthMonday, ((i * 7) % 28));
      const late = (i * 3 + m) % 11 === 0;
      const [sch] = await db.insert(schema.schedules).values({
        equipmentId: eqIds[i] ?? 0, frequencyId: freq.id, frequency: freq.frequency,
        year: Number(weekStart.slice(0, 4)), weekStart, weekEnd: addDays(weekStart, 6),
        originalWeekStart: weekStart, plannedDate: addDays(weekStart, i % 5),
        technicianId: techBySkill[SOP_SEEDS[sopIndex]?.skill ?? "HVAC"] ?? null,
        status: late ? "Terlambat" : "Selesai", durationMinutes: freq.duration, isExample: 1,
        assignedBy: "Selamet Efendi",
      }).returning();
      if (sch && !late) {
        const skill = SOP_SEEDS[sopIndex]?.skill ?? "HVAC";
        await makeResult(sch.id, eqIds[i] ?? 0, sopIndex, 0, techBySkill[skill] ?? 0, techNameBySkill[skill] ?? "", addDays(weekStart, i % 5), {
          abnormalCode: (i + m) % 13 === 0 ? freq.items[0]?.[0] : undefined,
        });
      }
    }
  }

  // Minggu lalu: sebagian selesai, 2 terlambat, 1 menunggu verifikasi
  const lastMonday = addDays(thisMonday, -7);
  const recentPlan: { eq: number; status: string; abnormal?: boolean; verify?: string }[] = [
    { eq: 0, status: "Selesai" }, { eq: 3, status: "Selesai" }, { eq: 5, status: "Selesai", abnormal: true },
    { eq: 7, status: "Selesai", verify: "Menunggu Verifikasi" }, { eq: 9, status: "Terlambat" },
    { eq: 12, status: "Terlambat" }, { eq: 15, status: "Selesai" }, { eq: 17, status: "Selesai" },
  ];
  for (const p of recentPlan) {
    const seed = eqSeeds[p.eq];
    if (!seed) continue;
    const freq = freqBySop[seed[3]]?.[0];
    if (!freq) continue;
    const [sch] = await db.insert(schema.schedules).values({
      equipmentId: eqIds[p.eq] ?? 0, frequencyId: freq.id, frequency: freq.frequency,
      year: Number(lastMonday.slice(0, 4)), weekStart: lastMonday, weekEnd: addDays(lastMonday, 6),
      originalWeekStart: lastMonday, plannedDate: addDays(lastMonday, p.eq % 5),
      technicianId: techBySkill[SOP_SEEDS[seed[3]]?.skill ?? "HVAC"] ?? null,
      status: p.status, durationMinutes: freq.duration, isExample: 1, assignedBy: "Selamet Efendi",
    }).returning();
    if (sch && p.status === "Selesai") {
      const skill = SOP_SEEDS[seed[3]]?.skill ?? "HVAC";
      await makeResult(sch.id, eqIds[p.eq] ?? 0, seed[3], 0, techBySkill[skill] ?? 0, techNameBySkill[skill] ?? "", addDays(lastMonday, p.eq % 5), {
        abnormalCode: p.abnormal ? freq.items[1]?.[0] : undefined, verify: p.verify,
      });
    }
  }

  // Minggu berjalan: daftar untuk dibagi Kanit (sebagian sudah terisi usulan)
  const thisWeekEq = [0, 1, 3, 4, 5, 6, 7, 9, 10, 11, 12, 15, 16, 17, 19, 21];
  for (let k = 0; k < thisWeekEq.length; k++) {
    const idx = thisWeekEq[k] ?? 0;
    const seed = eqSeeds[idx];
    if (!seed) continue;
    const freq = freqBySop[seed[3]]?.[seed[3] === 1 ? 1 : 0] ?? freqBySop[seed[3]]?.[0];
    if (!freq) continue;
    const assigned = k % 3 !== 2;
    await db.insert(schema.schedules).values({
      equipmentId: eqIds[idx] ?? 0, frequencyId: freq.id, frequency: freq.frequency,
      year: Number(thisMonday.slice(0, 4)), weekStart: thisMonday, weekEnd: addDays(thisMonday, 6),
      originalWeekStart: thisMonday,
      plannedDate: assigned ? addDays(thisMonday, k % 6) : "",
      technicianId: assigned ? (techBySkill[SOP_SEEDS[seed[3]]?.skill ?? "HVAC"] ?? null) : null,
      status: assigned ? "Terjadwal" : "Belum dibagi", durationMinutes: freq.duration, isExample: 1,
      assignedBy: assigned ? "Usulan sistem" : "",
    });
  }
  // Minggu depan
  const nextMonday = addDays(thisMonday, 7);
  for (const idx of [2, 8, 13, 18, 20, 22]) {
    const seed = eqSeeds[idx];
    if (!seed) continue;
    const freq = freqBySop[seed[3]]?.[0];
    if (!freq) continue;
    await db.insert(schema.schedules).values({
      equipmentId: eqIds[idx] ?? 0, frequencyId: freq.id, frequency: freq.frequency,
      year: Number(nextMonday.slice(0, 4)), weekStart: nextMonday, weekEnd: addDays(nextMonday, 6),
      originalWeekStart: nextMonday, plannedDate: "", technicianId: null,
      status: "Belum dibagi", durationMinutes: freq.duration, isExample: 1,
    });
  }
  // Peralatan rusak: jadwal ditangguhkan + portal manual terbuka
  const rusakFreq = freqBySop[0]?.[0];
  if (rusakFreq) {
    await db.insert(schema.schedules).values({
      equipmentId: eqIds[14] ?? 0, frequencyId: rusakFreq.id, frequency: rusakFreq.frequency,
      year: Number(thisMonday.slice(0, 4)), weekStart: thisMonday, weekEnd: addDays(thisMonday, 6),
      originalWeekStart: thisMonday, status: "Ditangguhkan", durationMinutes: rusakFreq.duration,
      rescheduleReason: "Peralatan rusak — PM ditangguhkan sampai portal closed (CONTOH)", isExample: 1,
    });
  }
  portalSeq += 1;
  await db.insert(schema.portals).values({
    number: `PRT-${today.slice(0, 4)}${today.slice(5, 7)}-${String(portalSeq).padStart(4, "0")}`,
    equipmentId: eqIds[14] ?? 0, source: "Tombol Buat Portal (scan QR)",
    title: "AHU Laboratorium tidak beroperasi — motor blower trip",
    description: "Dilaporkan via scan QR peralatan. Peralatan berstatus rusak, jadwal PM ditangguhkan (CONTOH).",
    status: "Dikerjakan", openedAt: `${addDays(today, -3)}T09:10:00+07:00`,
    downtimeHours: 52, notOperating: 1, reporter: "Perawat ICU (CONTOH)",
  });

  await notify(db, "Selamet Efendi", "slamet.efendi@mayapadahospital.com", "Penugasan Mingguan",
    `Daftar PM minggu ini siap dibagi (${thisMonday} s.d. ${addDays(thisMonday, 6)})`,
    "Sistem menyusun usulan pembagian teknisi dan hari berdasarkan grup keahlian, shift, dan beban kerja. Tetapkan sebelum Senin 10.00 (CONTOH).", "Buka Penugasan Mingguan");
  await notify(db, "Andi Pratama (CONTOH)", "andi.pratama@mayapadahospital.com", "Penugasan PM",
    "Penugasan PM minggu ini: AHU ICU Lantai 5",
    "Hari pengerjaan sesuai penetapan Kanit, batas akhir Minggu. Link form PM terlampir (CONTOH).", "Buka Form PM");
  await notify(db, "Selamet Efendi", "slamet.efendi@mayapadahospital.com", "Eskalasi Terlambat",
    "Eskalasi: PM terlambat melewati minggu jadwal",
    "PM Panel MDP Utama dan Fire Alarm belum selesai melewati minggu jadwalnya (CONTOH).", "Lihat PM Terlambat");

  await audit(db, "Sistem", "Seed data CONTOH", "Sistem", "", "", "Data contoh realistis berlabel CONTOH untuk uji end-to-end");
  await db.insert(schema.settings).values({ key: "seeded_example", value: nowIso() }).onConflictDoNothing();
  ctx.invalidateQueries();
  return { ok: true, message: "Data CONTOH terpasang: 8 RS, 8 SOP, 29 peralatan, jadwal, hasil PM, dan portal korektif.", id: 0 };
}

async function generateAnnual(ctx: Ctx, hospitalCode: string, year: number, who: string) {
  const db = ctx.db<typeof schema>();
  if (!RS_CODES.includes(hospitalCode)) return { ok: false, message: `Kode RS ${hospitalCode} tidak dikenal (MHJS/MHTG/MHKN/MHBG/MHBD/MHSB/MHJT/MHNS).`, id: 0 };
  const currentYear = Number(todayWib().slice(0, 4));
  if (year < currentYear) return { ok: false, message: `Jadwal tahun ${year} sudah lewat. Buat jadwal tahun ${currentYear} atau berikutnya.`, id: 0 };
  const plan = (await db.select().from(schema.annualPlans))
    .find((p) => p.hospitalCode === hospitalCode && p.year === year);
  if (plan?.status === "Disetujui") {
    return { ok: false, message: `Jadwal ${hospitalCode} ${year} sudah disetujui dan terkunci. Penjadwalan ulang hanya per pekerjaan dengan alasan.`, id: 0 };
  }
  const eqs = (await db.select().from(schema.equipment))
    .filter((e) => e.hospitalCode === hospitalCode && (e.status === "Aktif" || e.status === "Standby") && e.sopId);
  const freqs = await db.select().from(schema.sopFrequencies);
  const blackoutDates = new Set((await db.select().from(schema.blackouts))
    .filter((b) => b.hospitalCode === hospitalCode).map((b) => b.date));
  const existing = await db.select().from(schema.schedules);
  const results = await db.select().from(schema.pmResults);
  const resultScheduleIds = new Set(results.map((r) => r.scheduleId));
  const rsEqIds = new Set((await db.select().from(schema.equipment))
    .filter((e) => e.hospitalCode === hospitalCode).map((e) => e.id));
  const keptKeys = new Set<string>();
  for (const s of existing) {
    if (!rsEqIds.has(s.equipmentId)) continue;
    const keep = resultScheduleIds.has(s.id) || s.status === "Selesai";
    if (keep) keptKeys.add(`${s.equipmentId}|${s.frequencyId}|${s.weekStart}|${s.plannedDate}`);
    else if (s.year === year) await db.delete(schema.schedules).where(eq(schema.schedules.id, s.id));
  }
  const firstMonday = mondayOf(`${year}-01-04`);
  const weekStarts: string[] = [];
  for (let w = 0; w < 52; w++) weekStarts.push(addDays(firstMonday, w * 7));
  const load = new Map<string, number>(weekStarts.map((w) => [w, 0]));
  const redundantWeeks = new Map<string, Set<string>>();
  type Cand = { equipmentId: number; frequencyId: number; frequency: string; duration: number; weekStart: string; plannedDate: string; intervalMonths: number; redundantGroup: string; coversSmaller: number };
  const cands: Cand[] = [];
  // Sebar mulai frekuensi paling jarang
  const jobs: { eq: (typeof eqs)[number]; f: (typeof freqs)[number] }[] = [];
  const activeSopIds = new Set((await db.select().from(schema.sops)).filter((x) => x.status === "Aktif").map((x) => x.id));
  for (const eqRow of eqs) {
    if (!eqRow.sopId || !activeSopIds.has(eqRow.sopId)) continue;
    for (const f of freqs.filter((x) => x.sopId === eqRow.sopId)) jobs.push({ eq: eqRow, f });
  }
  jobs.sort((a, b) => b.f.intervalMonths - a.f.intervalMonths);
  for (const { eq: eqRow, f } of jobs) {
    if (f.intervalMonths < 0.2) {
      // Harian / beberapa hari sekali: satu jadwal per hari rencana dalam tahun itu.
      const stepDays = Math.max(1, Math.round(f.intervalMonths * 30.44));
      for (let day = `${year}-01-01`; day <= `${year}-12-31`; day = addDays(day, stepDays)) {
        if (blackoutDates.has(day)) continue;
        const ws = mondayOf(day);
        load.set(ws, (load.get(ws) ?? 0) + f.durationMinutes);
        cands.push({
          equipmentId: eqRow.id, frequencyId: f.id, frequency: f.frequency,
          duration: f.durationMinutes, weekStart: ws, plannedDate: day, intervalMonths: f.intervalMonths,
          redundantGroup: eqRow.redundantGroup, coversSmaller: f.coversSmaller,
        });
      }
      continue;
    }
    const occurrences = f.intervalMonths <= 0.26 ? 52 : Math.max(1, Math.round(12 / f.intervalMonths));
    const stepWeeks = Math.max(1, Math.floor(52 / occurrences));
    let anchor = -1;
    for (let o = 0; o < occurrences; o++) {
      const windowStart = o * stepWeeks;
      const windowEnd = Math.min(51, windowStart + stepWeeks - 1);
      let best = windowStart;
      if (anchor >= 0 && f.intervalMonths >= 1) {
        best = Math.min(51, anchor + o * stepWeeks);
        // Peralatan redundan tidak boleh satu minggu: geser ke minggu
        // terdekat dalam jendela interval yang bebas grup redundan sama.
        if (eqRow.redundantGroup && redundantWeeks.get(eqRow.redundantGroup)?.has(weekStarts[best] ?? "")) {
          let bestScore = Infinity;
          for (let w = windowStart; w <= windowEnd; w++) {
            const ws2 = weekStarts[w] ?? firstMonday;
            if (redundantWeeks.get(eqRow.redundantGroup)?.has(ws2)) continue;
            const score = Math.abs(w - best) * 100000 + (load.get(ws2) ?? 0);
            if (score < bestScore) { bestScore = score; best = w; }
          }
        }
      } else {
        let bestLoad = Infinity;
        for (let w = windowStart; w <= windowEnd; w++) {
          const ws = weekStarts[w] ?? firstMonday;
          let score = load.get(ws) ?? 0;
          if (eqRow.redundantGroup && redundantWeeks.get(eqRow.redundantGroup)?.has(ws)) score += 100000;
          if (score < bestLoad) { bestLoad = score; best = w; }
        }
        if (o === 0) anchor = best;
      }
      const ws = weekStarts[best] ?? firstMonday;
      load.set(ws, (load.get(ws) ?? 0) + f.durationMinutes);
      if (eqRow.redundantGroup) {
        if (!redundantWeeks.has(eqRow.redundantGroup)) redundantWeeks.set(eqRow.redundantGroup, new Set());
        redundantWeeks.get(eqRow.redundantGroup)?.add(ws);
      }
      cands.push({
        equipmentId: eqRow.id, frequencyId: f.id, frequency: f.frequency,
        duration: f.durationMinutes, weekStart: ws, plannedDate: "", intervalMonths: f.intervalMonths,
        redundantGroup: eqRow.redundantGroup, coversSmaller: f.coversSmaller,
      });
    }
  }
  // PM lebih besar menggantikan yang lebih kecil di minggu yang sama (peralatan sama)
  const byEqWeek = new Map<string, Cand[]>();
  for (const c of cands) {
    const key = c.intervalMonths < 0.2 ? `${c.equipmentId}|harian|${c.plannedDate}` : `${c.equipmentId}|${c.weekStart}`;
    byEqWeek.set(key, [...(byEqWeek.get(key) ?? []), c]);
  }
  const final: Cand[] = [];
  for (const group of byEqWeek.values()) {
    if (group.length === 1) { const g = group[0]; if (g) final.push(g); continue; }
    const maxInterval = Math.max(...group.map((g) => g.intervalMonths));
    const largest = group.find((g) => g.intervalMonths === maxInterval);
    for (const g of group) {
      if (g.intervalMonths === maxInterval || g.intervalMonths < 1 || largest?.coversSmaller === 0) final.push(g);
    }
  }
  let created = 0;
  let blackoutWeeks = 0;
  let skippedKept = 0;
  for (const c of final) {
    let planned = c.plannedDate;
    if (!planned) {
      const startOff = (c.equipmentId + c.frequencyId) % 5;
      for (let off = 0; off < 7; off++) {
        const cand = addDays(c.weekStart, (startOff + off) % 7);
        if (!blackoutDates.has(cand)) { planned = cand; break; }
      }
      if (!planned) blackoutWeeks++;
    }
    if (keptKeys.has(`${c.equipmentId}|${c.frequencyId}|${c.weekStart}|${planned}`)
      || [...keptKeys].some((k) => k.startsWith(`${c.equipmentId}|${c.frequencyId}|${c.weekStart}|`) && c.intervalMonths >= 0.2)) {
      skippedKept++;
      continue;
    }
    await db.insert(schema.schedules).values({
      equipmentId: c.equipmentId, frequencyId: c.frequencyId, frequency: c.frequency,
      year, weekStart: c.weekStart, weekEnd: addDays(c.weekStart, 6), originalWeekStart: c.weekStart,
      plannedDate: planned, status: "Belum dibagi", durationMinutes: c.duration,
    });
    created++;
  }
  if (plan) {
    await db.update(schema.annualPlans).set({ status: "Draf", approvedBy: "", approvedAt: "" }).where(eq(schema.annualPlans.id, plan.id));
  } else {
    await db.insert(schema.annualPlans).values({ hospitalCode, year, status: "Draf" });
  }
  await audit(db, who, "Buat jadwal tahunan", "Jadwal", `${hospitalCode}-${year}`, "", `${created} jadwal PM tersebar merata (beban menit per minggu diseimbangkan, redundan dipisah, blackout dihindari)`);
  ctx.invalidateQueries();
  return { ok: true, message: `Jadwal ${hospitalCode} tahun ${year} dibuat sebagai DRAF: ${created} pekerjaan PM tersebar merata${skippedKept ? `, ${skippedKept} dilewati karena sudah selesai/berhasil PM` : ""}${blackoutWeeks ? `, ${blackoutWeeks} minggu seluruhnya blackout sehingga hari rencana dikosongkan untuk ditetapkan Kanit` : ""}. Tinjau grafik beban lalu minta persetujuan Kadep.`, id: created };
}

export const Actions = {
  bootstrap: defineAction({
    description: "Memuat data sistem PM sesuai hak akses pengguna aktif: peran non-corporate hanya menerima data rumah sakitnya (KNF-02).",
    request: z.object({ actor: z.string().max(120).default("") }),
    response: z.object({
      hospitals: z.array(z.any()), users: z.array(z.any()), sops: z.array(z.any()),
      frequencies: z.array(z.any()), items: z.array(z.any()), equipment: z.array(z.any()),
      plans: z.array(z.any()), blackouts: z.array(z.any()), schedules: z.array(z.any()),
      results: z.array(z.any()), answers: z.array(z.any()), portals: z.array(z.any()),
      notifications: z.array(z.any()), auditLogs: z.array(z.any()), settings: z.array(z.any()),
      seeded: z.boolean(),
    }),
    async handler(ctx, args) {
      const db = ctx.db<typeof schema>();
      const [hospitals, users, sops, frequencies, items, equipment, plans, blackouts, schedules, results, answers, portals, notifications, auditLogs, settingsRows] = await Promise.all([
        db.select().from(schema.hospitals),
        db.select().from(schema.users).orderBy(asc(schema.users.id)),
        db.select().from(schema.sops).orderBy(asc(schema.sops.noSop)),
        db.select().from(schema.sopFrequencies),
        db.select().from(schema.formItems).orderBy(asc(schema.formItems.sortOrder)),
        db.select().from(schema.equipment).orderBy(asc(schema.equipment.assetId)),
        db.select().from(schema.annualPlans),
        db.select().from(schema.blackouts).orderBy(asc(schema.blackouts.date)),
        db.select().from(schema.schedules).orderBy(asc(schema.schedules.weekStart)),
        db.select().from(schema.pmResults).orderBy(desc(schema.pmResults.id)),
        db.select().from(schema.pmAnswers),
        db.select().from(schema.portals).orderBy(desc(schema.portals.id)),
        db.select().from(schema.notifications).orderBy(desc(schema.notifications.id)),
        db.select().from(schema.auditLogs).orderBy(desc(schema.auditLogs.id)).limit(1000),
        db.select().from(schema.settings),
      ]);
      // KNF-02 ditegakkan di server: peran terikat RS hanya menerima data
      // RS-nya; teknisi hanya tugas/hasilnya; pelapor hanya portal laporannya.
      const me = users.find((u) => u.name === args.actor && u.active === 1);
      const corporate = !me || CORPORATE_ROLES.includes(me.role) || me.hospitalCode === "MHG";
      const myRs = me?.hospitalCode ?? "";
      const eqScope = corporate ? equipment : equipment.filter((e) => e.hospitalCode === myRs);
      const eqIds = new Set(eqScope.map((e) => e.id));
      const isTech = me?.role === "Teknisi FMS";
      const isReporter = me?.role === "Pelapor";
      const schedScope = corporate ? schedules
        : schedules.filter((x) => eqIds.has(x.equipmentId) && (!isTech || x.technicianId === me?.id));
      const resultScope = corporate ? results
        : results.filter((r) => eqIds.has(r.equipmentId) && (!isTech || r.technicianId === me?.id));
      const resultIds = new Set(resultScope.map((r) => r.id));
      const portalScope = corporate ? portals
        : portals.filter((x) => eqIds.has(x.equipmentId) && (!isReporter || x.reporter === me?.name));
      const notifScope = corporate ? notifications
        : notifications.filter((n) => n.userName === me?.name
          || users.find((u) => u.name === n.userName)?.hospitalCode === myRs);
      const auditScope = corporate ? auditLogs
        : auditLogs.filter((a) => a.actor === me?.name
          || users.find((u) => u.name === a.actor)?.hospitalCode === myRs);
      const answersWithUrl = await Promise.all(
        answers.filter((a) => corporate || resultIds.has(a.resultId)).map(async (a) => ({
          ...a,
          photoUrl: a.photoKey ? await ctx.blobs.getUrl(a.photoKey).catch(() => "") : "",
        })));
      return {
        hospitals, users, sops, frequencies, items, equipment: eqScope,
        plans: corporate ? plans : plans.filter((x) => x.hospitalCode === myRs),
        blackouts: corporate ? blackouts : blackouts.filter((b) => b.hospitalCode === myRs),
        schedules: schedScope, results: resultScope, answers: answersWithUrl,
        portals: portalScope, notifications: notifScope, auditLogs: auditScope,
        settings: settingsRows, seeded: settingsRows.some((s) => s.key === "seeded_example"),
      };
    },
  }),

  seedContoh: defineAction({
    description: "Memasang data CONTOH realistis (8 RS MHG) sekali saja agar seluruh alur PM bisa diuji end-to-end.",
    request: z.object({}),
    response: okRes,
    async handler(ctx) { return seedExample(ctx); },
  }),

  saveUser: defineAction({
    description: "Menambah atau mengubah pengguna beserta peran, rumah sakit, grup keahlian, shift, dan email kantor.",
    request: z.object({
      id: z.number().int().optional(), name: z.string().trim().min(1).max(120), role: z.string().min(1).max(60),
      hospitalCode: z.string().min(1).max(10), skillGroup: z.string().max(40).default(""),
      shift: z.string().max(20).default("Pagi"), email: z.string().max(160).default(""),
      active: z.boolean().default(true), actor,
    }),
    response: okRes,
    async handler(ctx, args) {
      const db = ctx.db<typeof schema>();
      const denySaveUser = await denyUnless(db, args.actor, ["FMS Corporate", "Kadep FMS", "IT"],
        args.hospitalCode === "MHG" ? undefined : args.hospitalCode);
      if (denySaveUser) return denied(denySaveUser);
      if (!ROLES.includes(args.role)) return { ok: false, message: `Peran ${args.role} tidak dikenal.`, id: 0 };
      if (![...RS_CODES, "MHG"].includes(args.hospitalCode)) return { ok: false, message: `Kode RS ${args.hospitalCode} tidak dikenal.`, id: 0 };
      if (args.skillGroup && !CATEGORIES.includes(args.skillGroup)) return { ok: false, message: `Grup keahlian ${args.skillGroup} tidak dikenal (HVAC/Electrical/MEP/Sipil).`, id: 0 };
      if (!["Pagi", "Siang", "Malam"].includes(args.shift)) return { ok: false, message: `Shift ${args.shift} tidak dikenal (Pagi/Siang/Malam).`, id: 0 };
      const corporateRole = CORPORATE_ROLES.includes(args.role);
      const saveActor = await actorUser(db, args.actor);
      if (corporateRole && saveActor && !["FMS Corporate", "IT"].includes(saveActor.role)) {
        return { ok: false, message: `Peran ${saveActor.role} tidak bisa membuat/mengubah akun corporate (${args.role}). Hanya FMS Corporate/IT.`, id: 0 };
      }
      if (corporateRole && args.hospitalCode !== "MHG") return { ok: false, message: `Peran ${args.role} mencakup semua RS, kode RS harus MHG.`, id: 0 };
      if (!corporateRole && args.hospitalCode === "MHG") return { ok: false, message: `Peran ${args.role} harus terikat satu rumah sakit, bukan MHG.`, id: 0 };
      if (args.id) {
        const [exists] = await db.select().from(schema.users).where(eq(schema.users.id, args.id));
        if (!exists) return { ok: false, message: "Pengguna yang diubah tidak ditemukan. Muat ulang halaman.", id: 0 };
      }
      if (args.email && !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(args.email)) return { ok: false, message: "Format email kantor tidak valid.", id: 0 };
      if (args.email) {
        const dupEmail = (await db.select().from(schema.users))
          .find((u) => u.email.toLowerCase() === args.email.toLowerCase() && u.id !== args.id);
        if (dupEmail) return { ok: false, message: `Email ${args.email} sudah dipakai ${dupEmail.name}. Akun harus per orang (KNF-02).`, id: 0 };
      }
      const values = { name: args.name, role: args.role, hospitalCode: args.hospitalCode, skillGroup: args.skillGroup, shift: args.shift, email: args.email.trim(), active: args.active ? 1 : 0 };
      if (args.id) {
        await db.update(schema.users).set(values).where(eq(schema.users.id, args.id));
        // Pindah RS / ganti peran / non-aktif: penugasan terbuka yang jadi lintas RS
        // atau bukan lagi tugas teknisi aktif dibersihkan menjadi Belum dibagi.
        if (args.role !== "Teknisi FMS" || !args.active) {
          const open = (await db.select().from(schema.schedules))
            .filter((x) => x.technicianId === args.id && isOpenStatus(x.status));
          for (const x of open) {
            await db.update(schema.schedules)
              .set({ technicianId: null, plannedDate: "", assignedBy: "", status: "Belum dibagi" })
              .where(eq(schema.schedules.id, x.id));
          }
        } else {
          const eqsAll = await db.select().from(schema.equipment);
          const open = (await db.select().from(schema.schedules))
            .filter((x) => x.technicianId === args.id && isOpenStatus(x.status)
              && eqsAll.find((e) => e.id === x.equipmentId)?.hospitalCode !== args.hospitalCode);
          for (const x of open) {
            await db.update(schema.schedules)
              .set({ technicianId: null, plannedDate: "", assignedBy: "", status: "Belum dibagi" })
              .where(eq(schema.schedules.id, x.id));
          }
        }
        await audit(db, args.actor, "Ubah pengguna", "Pengguna", String(args.id), "", `${args.name} · ${args.role} · ${args.hospitalCode}`);
        ctx.invalidateQueries();
        return { ok: true, message: `Pengguna ${args.name} diperbarui.`, id: args.id };
      }
      const [row] = await db.insert(schema.users).values(values).returning();
      await audit(db, args.actor, "Tambah pengguna", "Pengguna", String(row?.id ?? ""), "", `${args.name} · ${args.role}`);
      ctx.invalidateQueries();
      return { ok: true, message: `Pengguna ${args.name} ditambahkan.`, id: row?.id ?? 0 };
    },
  }),

  deleteUser: defineAction({
    description: "Menghapus pengguna dari master pengguna.",
    request: z.object({ id: z.number().int(), actor }),
    response: okRes,
    async handler(ctx, args) {
      const db = ctx.db<typeof schema>();
      const [target] = await db.select().from(schema.users).where(eq(schema.users.id, args.id));
      if (!target) return { ok: false, message: "Pengguna tidak ditemukan.", id: 0 };
      const denyDeleteUser = await denyUnless(db, args.actor, ["FMS Corporate", "Kadep FMS", "IT"],
        target.hospitalCode === "MHG" ? undefined : target.hospitalCode);
      if (denyDeleteUser) return denied(denyDeleteUser);
      if (target.name === args.actor) return { ok: false, message: "Tidak bisa menghapus akun yang sedang dipakai. Masuk sebagai pengguna lain dulu.", id: 0 };
      const deleteActor = await actorUser(db, args.actor);
      if (CORPORATE_ROLES.includes(target.role) && deleteActor && !["FMS Corporate", "IT"].includes(deleteActor.role)) {
        return { ok: false, message: `Peran ${deleteActor.role} tidak bisa menghapus akun corporate (${target.role}).`, id: 0 };
      }
      const hasHistory = (await db.select().from(schema.schedules)).some((x) => x.technicianId === args.id)
        || (await db.select().from(schema.pmResults)).some((x) => x.technicianId === args.id);
      if (hasHistory) return { ok: false, message: `${target.name} sudah punya penugasan/riwayat PM — tidak bisa dihapus demi audit trail. Non-aktifkan akunnya saja.`, id: 0 };
      await db.delete(schema.users).where(eq(schema.users.id, args.id));
      await audit(db, args.actor, "Hapus pengguna", "Pengguna", String(args.id));
      ctx.invalidateQueries();
      return { ok: true, message: "Pengguna dihapus.", id: args.id };
    },
  }),

  saveSop: defineAction({
    description: "Membuat atau merevisi master SOP beserta frekuensi PM dan template form item Yes/No/N/A, angka berbatas normal, teks, foto, dan tanda tangan.",
    request: z.object({
      id: z.number().int().optional(), noSop: z.string().trim().min(1).max(60), title: z.string().trim().min(1).max(200),
      category: z.string().min(1).max(60), skillGroup: z.string().max(40).default(""),
      revision: z.string().max(10).default("00"), effectiveDate: z.string().max(20).default(""),
      status: z.string().max(20).default("Aktif"), actor,
      frequencies: z.array(z.object({
        frequency: z.string().trim().min(1).max(40), intervalMonths: z.number().min(0.03).max(60), coversSmaller: z.boolean().default(true),
        noForm: z.string().max(60).default(""), revision: z.string().max(10).default("00"),
        durationMinutes: z.number().int().min(5).max(2000),
        items: z.array(z.object({
          code: z.string().trim().min(1).max(40), description: z.string().trim().min(1).max(300),
          type: z.string().max(20), unit: z.string().max(20).default(""),
          minValue: z.number().nullable().default(null), maxValue: z.number().nullable().default(null),
          photoRequired: z.boolean().default(false),
        })).max(60),
      })).max(10),
    }),
    response: okRes,
    async handler(ctx, args) {
      const db = ctx.db<typeof schema>();
      const denySop = await denyUnless(db, args.actor, ["FMS Corporate"]);
      if (denySop) return denied(denySop);
      if (!CATEGORIES.includes(args.category)) return { ok: false, message: `Kategori ${args.category} tidak dikenal.`, id: 0 };
      if (args.skillGroup && !CATEGORIES.includes(args.skillGroup)) return { ok: false, message: `Grup keahlian ${args.skillGroup} tidak dikenal.`, id: 0 };
      if (!["Aktif", "Non-aktif"].includes(args.status)) return { ok: false, message: `Status SOP ${args.status} tidak dikenal.`, id: 0 };
      if (args.effectiveDate && !isValidDateKey(args.effectiveDate)) return { ok: false, message: "Tanggal berlaku SOP tidak valid.", id: 0 };
      if (args.id) {
        const [exists] = await db.select().from(schema.sops).where(eq(schema.sops.id, args.id));
        if (!exists) return { ok: false, message: "SOP yang direvisi tidak ditemukan. Muat ulang halaman.", id: 0 };
      }
      const dupSop = (await db.select().from(schema.sops)).find((x) => x.noSop === args.noSop && x.id !== args.id);
      if (dupSop) return { ok: false, message: `Nomor SOP ${args.noSop} sudah dipakai "${dupSop.title}".`, id: 0 };
      if (args.frequencies.length === 0) return { ok: false, message: "SOP wajib punya minimal satu frekuensi PM.", id: 0 };
      const freqNames = new Set<string>();
      const formNos = new Set<string>();
      for (const f of args.frequencies) {
        if (freqNames.has(f.frequency.toLowerCase())) return { ok: false, message: `Frekuensi "${f.frequency}" dobel dalam satu SOP.`, id: 0 };
        freqNames.add(f.frequency.toLowerCase());
        if (!f.noForm.trim()) return { ok: false, message: `Nomor form frekuensi ${f.frequency} wajib diisi.`, id: 0 };
        if (formNos.has(f.noForm.trim().toLowerCase())) return { ok: false, message: `Nomor form ${f.noForm} dobel dalam satu SOP.`, id: 0 };
        formNos.add(f.noForm.trim().toLowerCase());
        if (f.items.length === 0) return { ok: false, message: `Template form ${f.frequency} belum punya item pemeriksaan.`, id: 0 };
        const codes = new Set<string>();
        for (const item of f.items) {
          if (codes.has(item.code.toLowerCase())) return { ok: false, message: `Kode item ${item.code} dobel pada form ${f.frequency}. Kode item harus unik.`, id: 0 };
          codes.add(item.code.toLowerCase());
          if (!["yesno", "number", "text", "photo", "signature"].includes(item.type)) {
            return { ok: false, message: `Tipe item ${item.code} tidak dikenal.`, id: 0 };
          }
          if (item.type === "number" && !item.unit.trim()) {
            return { ok: false, message: `Item angka ${item.code} wajib punya satuan (mis. °C, bar, A).`, id: 0 };
          }
          if (item.type === "number" && (item.minValue === null || item.maxValue === null)) {
            return { ok: false, message: `Item angka ${item.code} wajib punya batas normal min dan maks.`, id: 0 };
          }
          if (item.minValue !== null && item.maxValue !== null && item.minValue > item.maxValue) {
            return { ok: false, message: `Batas normal ${item.code} terbalik: min ${item.minValue} lebih besar dari maks ${item.maxValue}.`, id: 0 };
          }
        }
      }
      if (args.id) {
        const oldFreqs = (await db.select().from(schema.sopFrequencies)).filter((f) => f.sopId === args.id);
        const removed = oldFreqs.filter((f) => !freqNames.has(f.frequency.toLowerCase()));
        const allSchedules = await db.select().from(schema.schedules);
        const blocked = removed.find((f) => allSchedules.some((x) => x.frequencyId === f.id));
        if (blocked) return { ok: false, message: `Frekuensi ${blocked.frequency} sudah punya jadwal PM, tidak bisa dihapus dari SOP. Non-aktifkan SOP atau buat revisi dengan frekuensi baru.`, id: 0 };
      }
      let sopId = args.id ?? 0;
      const values = { noSop: args.noSop, title: args.title, category: args.category, skillGroup: args.skillGroup, revision: args.revision, effectiveDate: args.effectiveDate, status: args.status };
      if (sopId) {
        const [old] = await db.select().from(schema.sops).where(eq(schema.sops.id, sopId));
        await db.update(schema.sops).set(values).where(eq(schema.sops.id, sopId));
        await audit(db, args.actor, "Revisi SOP", "SOP", args.noSop, `Revisi ${old?.revision ?? "-"}`, `Revisi ${args.revision} — berlaku untuk jadwal berikutnya`);
      } else {
        const [row] = await db.insert(schema.sops).values(values).returning();
        sopId = row?.id ?? 0;
        await audit(db, args.actor, "Buat SOP", "SOP", args.noSop, "", args.title);
      }
      const existingFreqs = (await db.select().from(schema.sopFrequencies)).filter((f) => f.sopId === sopId);
      for (const old of existingFreqs.filter((f) => !freqNames.has(f.frequency.toLowerCase()))) {
        await db.delete(schema.formItems).where(eq(schema.formItems.frequencyId, old.id));
        await db.delete(schema.sopFrequencies).where(eq(schema.sopFrequencies.id, old.id));
      }
      for (const f of args.frequencies) {
        const match = existingFreqs.find((x) => x.frequency === f.frequency);
        let freqId = match?.id ?? 0;
        const fValues = { sopId, frequency: f.frequency, intervalMonths: f.intervalMonths, noForm: f.noForm.trim(), revision: f.revision, durationMinutes: f.durationMinutes, coversSmaller: f.coversSmaller ? 1 : 0 };
        if (freqId) await db.update(schema.sopFrequencies).set(fValues).where(eq(schema.sopFrequencies.id, freqId));
        else { const [row] = await db.insert(schema.sopFrequencies).values(fValues).returning(); freqId = row?.id ?? 0; }
        await db.delete(schema.formItems).where(eq(schema.formItems.frequencyId, freqId));
        let order = 0;
        for (const item of f.items) {
          await db.insert(schema.formItems).values({
            frequencyId: freqId, code: item.code, description: item.description, type: item.type,
            unit: item.unit, minValue: item.minValue, maxValue: item.maxValue,
            photoRequired: item.photoRequired ? 1 : 0, sortOrder: order++,
          });
        }
      }
      ctx.invalidateQueries();
      return { ok: true, message: `SOP ${args.noSop} revisi ${args.revision} tersimpan dengan ${args.frequencies.length} frekuensi/template form.`, id: sopId };
    },
  }),

  deleteSop: defineAction({
    description: "Menghapus SOP yang belum dipakai peralatan mana pun.",
    request: z.object({ id: z.number().int(), actor }),
    response: okRes,
    async handler(ctx, args) {
      const db = ctx.db<typeof schema>();
      const denyDeleteSop = await denyUnless(db, args.actor, ["FMS Corporate"]);
      if (denyDeleteSop) return denied(denyDeleteSop);
      const [sopRow] = await db.select().from(schema.sops).where(eq(schema.sops.id, args.id));
      if (!sopRow) return { ok: false, message: "SOP tidak ditemukan.", id: 0 };
      const used = (await db.select().from(schema.equipment)).filter((e) => e.sopId === args.id);
      if (used.length > 0) return { ok: false, message: `SOP masih dipakai ${used.length} peralatan. Pindahkan pemetaan peralatan dulu.`, id: 0 };
      const freqs = (await db.select().from(schema.sopFrequencies)).filter((f) => f.sopId === args.id);
      for (const f of freqs) await db.delete(schema.formItems).where(eq(schema.formItems.frequencyId, f.id));
      await db.delete(schema.sopFrequencies).where(eq(schema.sopFrequencies.sopId, args.id));
      await db.delete(schema.sops).where(eq(schema.sops.id, args.id));
      await audit(db, args.actor, "Hapus SOP", "SOP", String(args.id));
      ctx.invalidateQueries();
      return { ok: true, message: "SOP dihapus.", id: args.id };
    },
  }),

  saveEquipment: defineAction({
    description: "Menambah atau mengubah master peralatan dan pemetaannya ke SOP; status rusak/non-aktif menangguhkan jadwal PM.",
    request: z.object({
      id: z.number().int().optional(), assetId: z.string().trim().min(1).max(60), hospitalCode: z.string().min(1).max(10),
      name: z.string().trim().min(1).max(200), category: z.string().min(1).max(60),
      brand: z.string().max(80).default(""), model: z.string().max(80).default(""), serialNo: z.string().max(80).default(""),
      building: z.string().max(80).default(""), floor: z.string().max(40).default(""), room: z.string().max(120).default(""),
      installYear: z.number().int().min(1950).max(2100).nullable().default(null), capacity: z.string().max(80).default(""),
      status: z.string().max(20).default("Aktif"), risk: z.string().max(20).default("Sedang"),
      sopId: z.number().int().nullable().default(null), redundantGroup: z.string().max(60).default(""),
      suspendReason: z.string().max(300).default(""), actor,
    }),
    response: okRes,
    async handler(ctx, args) {
      const db = ctx.db<typeof schema>();
      const denyEq = await denyUnless(db, args.actor, ["Kadep FMS", "Kanit FMS", "FMS Corporate"], args.hospitalCode);
      if (denyEq) return denied(denyEq);
      if (!RS_CODES.includes(args.hospitalCode)) return { ok: false, message: `Kode RS ${args.hospitalCode} tidak dikenal (MHJS/MHTG/MHKN/MHBG/MHBD/MHSB/MHJT/MHNS).`, id: 0 };
      if (!CATEGORIES.includes(args.category)) return { ok: false, message: `Kategori ${args.category} tidak dikenal.`, id: 0 };
      if (!["Aktif", "Standby", "Rusak", "Non-aktif"].includes(args.status)) return { ok: false, message: `Status ${args.status} tidak dikenal.`, id: 0 };
      if (!["Tinggi", "Sedang", "Rendah"].includes(args.risk)) return { ok: false, message: `Tingkat risiko ${args.risk} tidak dikenal.`, id: 0 };
      if (args.sopId) {
        const [sopRow] = await db.select().from(schema.sops).where(eq(schema.sops.id, args.sopId));
        if (!sopRow) return { ok: false, message: "SOP yang dipilih tidak ditemukan. Pilih SOP dari master SOP.", id: 0 };
        if (sopRow.status !== "Aktif") return { ok: false, message: `SOP ${sopRow.noSop} berstatus ${sopRow.status}, tidak bisa dipetakan ke peralatan.`, id: 0 };
        if (sopRow.category !== args.category) return { ok: false, message: `Kategori peralatan ${args.category} tidak sama dengan kategori SOP ${sopRow.noSop} (${sopRow.category}). Samakan kategori atau pilih SOP lain.`, id: 0 };
      }
      if (args.id) {
        const [exists] = await db.select().from(schema.equipment).where(eq(schema.equipment.id, args.id));
        if (!exists) return { ok: false, message: "Peralatan yang diubah tidak ditemukan. Muat ulang halaman.", id: 0 };
        const hasHistory = (await db.select().from(schema.pmResults)).some((r) => r.equipmentId === args.id)
          || (await db.select().from(schema.portals)).some((x) => x.equipmentId === args.id);
        if (hasHistory && (exists.hospitalCode !== args.hospitalCode || exists.assetId !== args.assetId)) {
          return { ok: false, message: "Peralatan sudah punya riwayat PM/portal: ID aset dan rumah sakit tidak bisa diubah agar telusur akreditasi tidak berpindah.", id: 0 };
        }
      }
      const dup = (await db.select().from(schema.equipment)).find((e) => e.assetId.toLowerCase() === args.assetId.toLowerCase() && e.id !== args.id);
      if (dup) return { ok: false, message: `ID aset ${args.assetId} sudah dipakai ${dup.name} (${dup.hospitalCode}). ID aset harus unik lintas grup.`, id: 0 };
      const { actor: who, id, ...rest } = args;
      const values = { ...rest, isExample: 0 };
      let eqId = id ?? 0;
      if (eqId) {
        const [old] = await db.select().from(schema.equipment).where(eq(schema.equipment.id, eqId));
        await db.update(schema.equipment).set({ ...values, isExample: old?.isExample ?? 0 }).where(eq(schema.equipment.id, eqId));
        await audit(db, who, "Ubah peralatan", "Peralatan", args.assetId, old ? `${old.status} · ${old.name}` : "", `${args.status} · ${args.name}`);
      } else {
        const [row] = await db.insert(schema.equipment).values(values).returning();
        eqId = row?.id ?? 0;
        await audit(db, who, "Tambah peralatan", "Peralatan", args.assetId, "", `${args.name} · ${args.hospitalCode}`);
      }
      {
        // Alat pindah RS: penugasan terbuka ke teknisi RS lama dibersihkan (Belum dibagi).
        const usersAll = await db.select().from(schema.users);
        const cross = (await db.select().from(schema.schedules))
          .filter((x) => x.equipmentId === eqId && isOpenStatus(x.status) && x.technicianId
            && usersAll.find((u) => u.id === x.technicianId)?.hospitalCode !== args.hospitalCode);
        for (const x of cross) {
          await db.update(schema.schedules)
            .set({ technicianId: null, plannedDate: "", assignedBy: "", status: "Belum dibagi" })
            .where(eq(schema.schedules.id, x.id));
        }
      }
      if (args.status === "Rusak" || args.status === "Non-aktif") {
        const future = (await db.select().from(schema.schedules)).filter((s) => s.equipmentId === eqId && isOpenStatus(s.status));
        for (const s of future) {
          await db.update(schema.schedules).set({ status: "Ditangguhkan", rescheduleReason: args.suspendReason || `Peralatan ${args.status.toLowerCase()}` }).where(eq(schema.schedules.id, s.id));
        }
      } else {
        const openNotOperating = (await db.select().from(schema.portals))
          .some((p) => p.equipmentId === eqId && p.status !== "Closed" && p.notOperating === 1);
        if (!openNotOperating) {
          const suspended = (await db.select().from(schema.schedules)).filter((s) => s.equipmentId === eqId && s.status === "Ditangguhkan");
          for (const s of suspended) {
            await db.update(schema.schedules).set({ status: openStatus(s.technicianId, s.plannedDate, s.weekEnd), rescheduleReason: "" }).where(eq(schema.schedules.id, s.id));
          }
        }
      }
      ctx.invalidateQueries();
      return { ok: true, message: `Peralatan ${args.assetId} tersimpan${args.sopId ? " dan terpetakan ke SOP" : " (belum dipetakan ke SOP)"}.`, id: eqId };
    },
  }),

  deleteEquipment: defineAction({
    description: "Menghapus peralatan yang belum memiliki riwayat PM atau portal.",
    request: z.object({ id: z.number().int(), actor }),
    response: okRes,
    async handler(ctx, args) {
      const db = ctx.db<typeof schema>();
      const [eqRow] = await db.select().from(schema.equipment).where(eq(schema.equipment.id, args.id));
      if (!eqRow) return { ok: false, message: "Peralatan tidak ditemukan.", id: 0 };
      const denyDeleteEq = await denyUnless(db, args.actor, ["Kadep FMS", "Kanit FMS", "FMS Corporate"], eqRow.hospitalCode);
      if (denyDeleteEq) return denied(denyDeleteEq);
      const hasHistory = (await db.select().from(schema.pmResults)).some((r) => r.equipmentId === args.id)
        || (await db.select().from(schema.portals)).some((p) => p.equipmentId === args.id);
      if (hasHistory) return { ok: false, message: "Peralatan sudah punya riwayat PM/portal — tidak bisa dihapus demi telusur akreditasi. Ubah status menjadi Non-aktif.", id: 0 };
      await db.delete(schema.schedules).where(eq(schema.schedules.equipmentId, args.id));
      await db.delete(schema.equipment).where(eq(schema.equipment.id, args.id));
      await audit(db, args.actor, "Hapus peralatan", "Peralatan", String(args.id));
      ctx.invalidateQueries();
      return { ok: true, message: "Peralatan dihapus.", id: args.id };
    },
  }),

  importEquipment: defineAction({
    description: "Import massal peralatan dari Excel/CSV dengan validasi duplikat ID aset dan laporan baris gagal.",
    request: z.object({
      rows: z.array(z.object({
        assetId: z.string().max(60), hospitalCode: z.string().max(10), name: z.string().max(200),
        category: z.string().max(60), brand: z.string().max(80).default(""), model: z.string().max(80).default(""),
        serialNo: z.string().max(80).default(""), building: z.string().max(80).default(""), floor: z.string().max(40).default(""),
        room: z.string().max(120).default(""), status: z.string().max(20).default("Aktif"), risk: z.string().max(20).default("Sedang"),
        noSop: z.string().max(60).default(""), installYear: z.number().int().min(1950).max(2100).nullable().default(null),
        capacity: z.string().max(80).default(""), redundantGroup: z.string().max(60).default(""),
      })).max(1000),
      actor,
    }),
    response: okRes,
    async handler(ctx, args) {
      const db = ctx.db<typeof schema>();
      const denyImport = await denyUnless(db, args.actor, ["Kadep FMS", "Kanit FMS", "FMS Corporate"]);
      if (denyImport) return denied(denyImport);
      const importActor = await actorUser(db, args.actor);
      const existing = new Set((await db.select().from(schema.equipment)).map((e) => e.assetId.toLowerCase()));
      const sopRows = await db.select().from(schema.sops);
      const sopByNo = new Map(sopRows.map((s) => [s.noSop.toLowerCase(), s]));
      const seen = new Set<string>();
      let inserted = 0;
      const errors: string[] = [];
      for (const [i, r] of args.rows.entries()) {
        const line = i + 2;
        const assetId = r.assetId.trim();
        const hospitalCode = r.hospitalCode.trim().toUpperCase();
        if (!assetId || !r.name.trim() || !hospitalCode) { errors.push(`Baris ${line}: ID aset/nama/RS kosong`); continue; }
        if (!RS_CODES.includes(hospitalCode)) { errors.push(`Baris ${line}: kode RS ${hospitalCode} tidak dikenal`); continue; }
        if (importActor && importActor.hospitalCode !== "MHG" && importActor.hospitalCode !== hospitalCode) {
          errors.push(`Baris ${line}: peran ${importActor.role} dibatasi RS ${importActor.hospitalCode}, tidak bisa import alat ${hospitalCode}`); continue;
        }
        const category = CATEGORIES.find((c) => c.toLowerCase() === r.category.trim().toLowerCase());
        if (!category) { errors.push(`Baris ${line}: kategori ${r.category || "(kosong)"} tidak dikenal (HVAC/Electrical/MEP/Sipil)`); continue; }
        if (!["Aktif", "Standby", "Rusak", "Non-aktif"].includes(r.status.trim())) { errors.push(`Baris ${line}: status ${r.status} tidak dikenal`); continue; }
        if (!["Tinggi", "Sedang", "Rendah"].includes(r.risk.trim())) { errors.push(`Baris ${line}: risiko ${r.risk} tidak dikenal`); continue; }
        const sopRow = r.noSop.trim() ? sopByNo.get(r.noSop.trim().toLowerCase()) : undefined;
        if (r.noSop.trim() && !sopRow) { errors.push(`Baris ${line}: No SOP ${r.noSop.trim()} tidak ditemukan di master SOP`); continue; }
        if (sopRow && sopRow.status !== "Aktif") { errors.push(`Baris ${line}: SOP ${sopRow.noSop} tidak aktif`); continue; }
        if (sopRow && sopRow.category !== category) { errors.push(`Baris ${line}: kategori ${category} tidak sama dengan kategori SOP ${sopRow.noSop} (${sopRow.category})`); continue; }
        if (existing.has(assetId.toLowerCase()) || seen.has(assetId.toLowerCase())) { errors.push(`Baris ${line}: duplikat ID aset ${assetId}`); continue; }
        seen.add(assetId.toLowerCase());
        await db.insert(schema.equipment).values({
          assetId, hospitalCode, name: r.name.trim(),
          category, brand: r.brand, model: r.model, serialNo: r.serialNo,
          building: r.building, floor: r.floor, room: r.room,
          status: r.status.trim(), risk: r.risk.trim(),
          installYear: r.installYear, capacity: r.capacity, redundantGroup: r.redundantGroup,
          sopId: sopRow?.id ?? null, isExample: 0,
        });
        inserted++;
      }
      await audit(db, args.actor, "Import peralatan", "Peralatan", "", "", `${inserted} masuk, ${errors.length} gagal`);
      ctx.invalidateQueries();
      return {
        ok: inserted > 0,
        message: `Import selesai: ${inserted} peralatan masuk, ${errors.length} baris gagal.${errors.length ? " " + errors.slice(0, 8).join("; ") : ""}`,
        id: inserted,
      };
    },
  }),

  generateSchedule: defineAction({
    description: "Membuat jadwal PM 12 bulan tersebar merata per rumah sakit sebagai draf untuk persetujuan Kadep.",
    request: z.object({ hospitalCode: z.string().min(1).max(10), year: z.number().int().min(2020).max(2100), actor }),
    response: okRes,
    async handler(ctx, args) {
      const db = ctx.db<typeof schema>();
      const denyGen = await denyUnless(db, args.actor, ["Kadep FMS", "Kanit FMS", "FMS Corporate"], args.hospitalCode);
      if (denyGen) return denied(denyGen);
      return generateAnnual(ctx, args.hospitalCode, args.year, args.actor);
    },
  }),

  approveSchedule: defineAction({
    description: "Menyetujui jadwal tahunan sehingga terkunci; perubahan sesudahnya hanya reschedule beralasan.",
    request: z.object({ hospitalCode: z.string().min(1).max(10), year: z.number().int().min(2020).max(2100), actor }),
    response: okRes,
    async handler(ctx, args) {
      const db = ctx.db<typeof schema>();
      const denyApprove = await denyUnless(db, args.actor, ["Kadep FMS", "FMS Corporate"], args.hospitalCode);
      if (denyApprove) return denied(denyApprove);
      if (!RS_CODES.includes(args.hospitalCode)) return { ok: false, message: `Kode RS ${args.hospitalCode} tidak dikenal.`, id: 0 };
      const plan = (await db.select().from(schema.annualPlans)).find((p) => p.hospitalCode === args.hospitalCode && p.year === args.year);
      if (!plan) return { ok: false, message: "Belum ada draf jadwal untuk RS dan tahun itu. Buat jadwal dulu.", id: 0 };
      if (plan.status === "Disetujui") return { ok: false, message: `Jadwal ${args.hospitalCode} ${args.year} sudah disetujui oleh ${plan.approvedBy} dan terkunci.`, id: 0 };
      await db.update(schema.annualPlans).set({ status: "Disetujui", approvedBy: args.actor, approvedAt: nowIso() }).where(eq(schema.annualPlans.id, plan.id));
      await audit(db, args.actor, "Setujui jadwal tahunan", "Jadwal", `${args.hospitalCode}-${args.year}`, "Draf", "Disetujui & terkunci");
      ctx.invalidateQueries();
      return { ok: true, message: `Jadwal ${args.hospitalCode} ${args.year} disetujui dan terkunci.`, id: plan.id };
    },
  }),

  assignSchedules: defineAction({
    description: "Kanit menetapkan teknisi dan hari pengerjaan PM mingguan, lalu sistem mengirim notifikasi email ke teknisi.",
    request: z.object({
      assignments: z.array(z.object({
        scheduleId: z.number().int(), technicianId: z.number().int().nullable(),
        plannedDate: z.string().max(20).default(""),
      })).max(200),
      actor, sendNotification: z.boolean().default(true),
    }),
    response: okRes,
    async handler(ctx, args) {
      const db = ctx.db<typeof schema>();
      const denyAssign = await denyUnless(db, args.actor, ["Kanit FMS", "Kadep FMS", "FMS Corporate"]);
      if (denyAssign) return denied(denyAssign);
      const assignActor = await actorUser(db, args.actor);
      const users = await db.select().from(schema.users);
      const eqs = await db.select().from(schema.equipment);
      const sops = await db.select().from(schema.sops);
      let count = 0;
      let incomplete = 0;
      const notifByTech = new Map<number, string[]>();
      const skipped: string[] = [];
      const warnings: string[] = [];
      const blackouts = await db.select().from(schema.blackouts);
      const seenAssign = new Set<number>();
      for (const a of args.assignments) {
        if (seenAssign.has(a.scheduleId)) { skipped.push(`jadwal ${a.scheduleId} dobel dalam satu penetapan`); continue; }
        seenAssign.add(a.scheduleId);
        const [sch] = await db.select().from(schema.schedules).where(eq(schema.schedules.id, a.scheduleId));
        if (!sch) { skipped.push(`jadwal ${a.scheduleId} tidak ditemukan`); continue; }
        const eqRow0 = eqs.find((e) => e.id === sch.equipmentId);
        if (assignActor && assignActor.hospitalCode !== "MHG" && eqRow0
          && assignActor.hospitalCode !== eqRow0.hospitalCode) {
          skipped.push(`${eqRow0.name}: peran ${assignActor.role} dibatasi RS ${assignActor.hospitalCode}, peralatan di ${eqRow0.hospitalCode}`); continue;
        }
        if (sch.status === "Selesai" || sch.status === "Ditangguhkan") {
          skipped.push(`${eqRow0?.name ?? sch.id} berstatus ${sch.status}`); continue;
        }
        if (a.plannedDate && (!isValidDateKey(a.plannedDate) || a.plannedDate < sch.weekStart || a.plannedDate > sch.weekEnd)) {
          skipped.push(`${eqRow0?.name ?? sch.id}: hari ${a.plannedDate} di luar minggu jadwal ${sch.weekStart} s.d. ${sch.weekEnd}`); continue;
        }
        if (a.plannedDate && eqRow0) {
          const blackout = blackouts.find((b) => b.date === a.plannedDate && b.hospitalCode === eqRow0.hospitalCode);
          if (blackout) { skipped.push(`${eqRow0.name}: ${a.plannedDate} adalah ${blackout.kind}, pilih hari lain`); continue; }
        }
        if (a.technicianId) {
          const tech0 = users.find((u) => u.id === a.technicianId);
          if (!tech0 || tech0.role !== "Teknisi FMS" || tech0.active !== 1) {
            skipped.push(`${eqRow0?.name ?? sch.id}: teknisi tidak aktif/bukan Teknisi FMS`); continue;
          }
          if (eqRow0 && tech0.hospitalCode !== eqRow0.hospitalCode) {
            skipped.push(`${eqRow0.name}: teknisi ${tech0.name} dari ${tech0.hospitalCode}, peralatan di ${eqRow0.hospitalCode}`); continue;
          }
          const sop0 = sops.find((x) => x.id === eqRow0?.sopId);
          if (sop0?.skillGroup && tech0.skillGroup && tech0.skillGroup !== sop0.skillGroup) {
            warnings.push(`${eqRow0?.name}: teknisi grup ${tech0.skillGroup}, SOP grup ${sop0.skillGroup} (tetap ditetapkan atas keputusan Kanit)`);
          }
        }
        await db.update(schema.schedules).set({
          technicianId: a.technicianId, plannedDate: a.plannedDate, assignedBy: args.actor,
          status: openStatus(a.technicianId, a.plannedDate, sch.weekEnd),
        }).where(eq(schema.schedules.id, a.scheduleId));
        count++;
        if (!a.technicianId || !a.plannedDate) incomplete++;
        // Tanpa teknisi/hari statusnya Belum dibagi: notifikasi penugasan
        // baru dikirim setelah teknisi DAN hari ditetapkan.
        if (args.sendNotification && a.technicianId && a.plannedDate) {
          const eqRow = eqs.find((e) => e.id === sch.equipmentId);
          const sop = sops.find((s) => s.id === eqRow?.sopId);
          if (eqRow) {
            const lines = notifByTech.get(a.technicianId) ?? [];
            lines.push(`${eqRow.name} (${sch.frequency}) hari ${a.plannedDate}, lokasi ${eqRow.building} ${eqRow.floor} ${eqRow.room}, SOP ${sop?.noSop ?? "-"}, batas akhir ${sch.weekEnd}`);
            notifByTech.set(a.technicianId, lines);
          }
        }
      }
      // Satu email per teknisi berisi seluruh pekerjaannya (KF-18), bukan
      // satu email per pekerjaan.
      for (const [techId, lines] of notifByTech) {
        const tech = users.find((u) => u.id === techId);
        if (tech) await notify(db, tech.name, tech.email, "Penugasan PM",
          `Penugasan PM minggu ini: ${lines.length} pekerjaan`,
          `${lines.join("; ")}. Selesai dalam minggu jadwal tidak dihitung terlambat. Link form PM per pekerjaan terlampir.`,
          "Buka Form PM");
      }
      await audit(db, args.actor, "Penetapan penugasan mingguan", "Jadwal", "", "", `${count} pekerjaan ditetapkan teknisi/hari${skipped.length ? `; dilewati: ${skipped.join("; ")}` : ""}`);
      ctx.invalidateQueries();
      return {
        ok: count > 0,
        message: `${count} penugasan ditetapkan${args.sendNotification && count > incomplete ? " dan notifikasi email terkirim ke teknisi yang sudah lengkap teknisi+hari (simulasi kanal email)" : ""}.${incomplete ? ` ${incomplete} masih Belum dibagi karena teknisi/hari belum lengkap.` : ""}${skipped.length ? ` Dilewati ${skipped.length}: ${skipped.slice(0, 4).join("; ")}.` : ""}${warnings.length ? ` Peringatan: ${warnings.slice(0, 3).join("; ")}.` : ""}`,
        id: count,
      };
    },
  }),

  autoAssignWeek: defineAction({
    description: "Sistem mengusulkan pembagian PM minggu berjalan berdasarkan grup keahlian, shift, dan beban kerja teknisi.",
    request: z.object({ hospitalCode: z.string().min(1).max(10), weekStart: z.string().min(10).max(10), actor }),
    response: okRes,
    async handler(ctx, args) {
      const db = ctx.db<typeof schema>();
      const denyAuto = await denyUnless(db, args.actor, ["Kanit FMS", "Kadep FMS", "FMS Corporate"], args.hospitalCode);
      if (denyAuto) return denied(denyAuto);
      if (!RS_CODES.includes(args.hospitalCode)) return { ok: false, message: `Kode RS ${args.hospitalCode} tidak dikenal.`, id: 0 };
      if (!isValidDateKey(args.weekStart)) return { ok: false, message: "Tanggal minggu tidak valid.", id: 0 };
      const users = (await db.select().from(schema.users)).filter((u) => u.role === "Teknisi FMS" && u.active === 1 && u.hospitalCode === args.hospitalCode);
      const eqs = await db.select().from(schema.equipment);
      const sops = await db.select().from(schema.sops);
      const blackoutDates = new Set((await db.select().from(schema.blackouts))
        .filter((b) => b.hospitalCode === args.hospitalCode).map((b) => b.date));
      const week = (await db.select().from(schema.schedules))
        .filter((s) => s.weekStart === args.weekStart && isOpenStatus(s.status)
          && eqs.find((e) => e.id === s.equipmentId)?.hospitalCode === args.hospitalCode);
      if (users.length === 0) return { ok: false, message: `Belum ada teknisi aktif di ${args.hospitalCode}. Tambah pengguna Teknisi FMS dulu.`, id: 0 };
      const load = new Map<number, number>(users.map((u) => [u.id, 0]));
      const dayLoad = new Map<string, number>();
      for (const s of week) if (s.technicianId) {
        load.set(s.technicianId, (load.get(s.technicianId) ?? 0) + s.durationMinutes);
        if (s.plannedDate) dayLoad.set(`${s.technicianId}|${s.plannedDate}`, (dayLoad.get(`${s.technicianId}|${s.plannedDate}`) ?? 0) + s.durationMinutes);
      }
      const pickDay = (techId: number): string => {
        let bestDay = ""; let bestLoad = Infinity;
        for (let off = 0; off < 6; off++) {
          const cand = addDays(args.weekStart, off);
          if (blackoutDates.has(cand)) continue;
          const l = dayLoad.get(`${techId}|${cand}`) ?? 0;
          if (l < bestLoad) { bestLoad = l; bestDay = cand; }
        }
        return bestDay;
      };
      let count = 0;
      for (const s of week) {
        if (s.technicianId && s.plannedDate) continue;
        if (s.technicianId && !s.plannedDate) {
          const plannedDate = pickDay(s.technicianId);
          if (plannedDate) {
            await db.update(schema.schedules).set({
              plannedDate, assignedBy: s.assignedBy || "Usulan sistem",
              status: openStatus(s.technicianId, plannedDate, s.weekEnd),
            }).where(eq(schema.schedules.id, s.id));
            dayLoad.set(`${s.technicianId}|${plannedDate}`, (dayLoad.get(`${s.technicianId}|${plannedDate}`) ?? 0) + s.durationMinutes);
            count++;
          }
          continue;
        }
        const eqRow = eqs.find((e) => e.id === s.equipmentId);
        const sop = sops.find((x) => x.id === eqRow?.sopId);
        const candidates = users.filter((u) => !sop?.skillGroup || u.skillGroup === sop.skillGroup);
        const pool = candidates.length ? candidates : users;
        const sorted = [...pool].sort((a, b) => {
          const shiftScore = (u: (typeof users)[number]) => (u.shift === "Pagi" ? 0 : 60);
          return ((load.get(a.id) ?? 0) + shiftScore(a)) - ((load.get(b.id) ?? 0) + shiftScore(b));
        });
        const tech = sorted[0];
        if (!tech) continue;
        const plannedDate = pickDay(tech.id);
        if (plannedDate) dayLoad.set(`${tech.id}|${plannedDate}`, (dayLoad.get(`${tech.id}|${plannedDate}`) ?? 0) + s.durationMinutes);
        await db.update(schema.schedules).set({
          technicianId: tech.id, plannedDate, assignedBy: "Usulan sistem",
          status: openStatus(tech.id, plannedDate, s.weekEnd),
        }).where(eq(schema.schedules.id, s.id));
        load.set(tech.id, (load.get(tech.id) ?? 0) + s.durationMinutes);
        count++;
      }
      await audit(db, args.actor, "Usulan pembagian otomatis", "Jadwal", args.weekStart, "", `${count} pekerjaan diusulkan teknisi/hari`);
      ctx.invalidateQueries();
      return { ok: true, message: `Usulan sistem terisi untuk ${count} pekerjaan (grup keahlian + shift + beban terendah). Kanit dapat mengubah sebelum mengirim notifikasi.`, id: count };
    },
  }),

  reschedule: defineAction({
    description: "Menjadwal ulang PM dengan alasan wajib; minggu jadwal asli tetap tercatat untuk kepatuhan.",
    request: z.object({
      scheduleId: z.number().int(), newWeekStart: z.string().min(10).max(10),
      plannedDate: z.string().max(20).default(""), reason: z.string().trim().min(3).max(400), actor,
    }),
    response: okRes,
    async handler(ctx, args) {
      const db = ctx.db<typeof schema>();
      const [sch] = await db.select().from(schema.schedules).where(eq(schema.schedules.id, args.scheduleId));
      if (!sch) return { ok: false, message: "Jadwal tidak ditemukan.", id: 0 };
      const [schEq] = await db.select().from(schema.equipment).where(eq(schema.equipment.id, sch.equipmentId));
      const denyResched = await denyUnless(db, args.actor, ["Kanit FMS", "Kadep FMS", "FMS Corporate"], schEq?.hospitalCode);
      if (denyResched) return denied(denyResched);
      if (sch.status === "Selesai") return { ok: false, message: "PM sudah selesai, tidak bisa dijadwal ulang. Riwayatnya terkunci untuk kepatuhan.", id: 0 };
      if (sch.status === "Ditangguhkan") return { ok: false, message: "PM ditangguhkan karena peralatan rusak/non-aktif. Aktifkan peralatan dulu.", id: 0 };
      if (!isValidDateKey(args.newWeekStart)) return { ok: false, message: "Tanggal minggu baru tidak valid.", id: 0 };
      const monday = mondayOf(args.newWeekStart);
      if (monday < mondayOf(todayWib())) return { ok: false, message: `Minggu ${monday} sudah lewat. Jadwal ulang hanya ke minggu berjalan atau berikutnya agar PM tidak langsung terlambat.`, id: 0 };
      if (args.plannedDate) {
        if (!isValidDateKey(args.plannedDate) || args.plannedDate < monday || args.plannedDate > addDays(monday, 6)) {
          return { ok: false, message: `Hari pengerjaan harus dalam minggu ${monday} s.d. ${addDays(monday, 6)}.`, id: 0 };
        }
        const eqRow = (await db.select().from(schema.equipment)).find((e) => e.id === sch.equipmentId);
        const blackout = (await db.select().from(schema.blackouts))
          .find((b) => b.date === args.plannedDate && b.hospitalCode === eqRow?.hospitalCode);
        if (blackout) return { ok: false, message: `Tanggal ${args.plannedDate} adalah ${blackout.kind} (${blackout.note}). Pilih hari lain.`, id: 0 };
      }
      let plannedDate = args.plannedDate;
      if (!plannedDate) {
        const eqRow2 = (await db.select().from(schema.equipment)).find((e) => e.id === sch.equipmentId);
        const blackoutDates = new Set((await db.select().from(schema.blackouts))
          .filter((b) => b.hospitalCode === eqRow2?.hospitalCode).map((b) => b.date));
        for (let off = 0; off < 7; off++) {
          const cand = addDays(monday, off);
          if (!blackoutDates.has(cand)) { plannedDate = cand; break; }
        }
        if (!plannedDate) return { ok: false, message: `Seluruh minggu ${monday} adalah blackout/libur/shutdown. Pilih minggu lain.`, id: 0 };
      }
      await db.update(schema.schedules).set({
        year: Number(monday.slice(0, 4)),
        weekStart: monday, weekEnd: addDays(monday, 6),
        plannedDate, rescheduleReason: args.reason,
        status: openStatus(sch.technicianId, plannedDate, addDays(monday, 6)),
      }).where(eq(schema.schedules.id, args.scheduleId));
      await audit(db, args.actor, "Jadwal ulang PM", "Jadwal", String(args.scheduleId), `Minggu ${sch.weekStart}`, `Minggu ${monday} — alasan: ${args.reason} (minggu asli ${sch.originalWeekStart} tetap untuk kepatuhan)`);
      ctx.invalidateQueries();
      return { ok: true, message: `PM dijadwal ulang ke minggu ${monday}. Minggu asli ${sch.originalWeekStart} tetap tercatat untuk perhitungan kepatuhan.`, id: args.scheduleId };
    },
  }),

  submitPm: defineAction({
    description: "Mengirim hasil form PM; item No atau angka di luar batas normal otomatis membuat portal korektif di aplikasi Portal.",
    request: z.object({
      scheduleId: z.number().int(), technicianId: z.number().int().nullable().default(null),
      technicianName: z.string().trim().min(1).max(120), startedAt: z.string().min(10).max(40),
      signature: z.string().max(120).default(""), qrConfirmed: z.boolean().default(false),
      simulatePortalFail: z.boolean().default(false), actor,
      answers: z.array(z.object({
        itemCode: z.string().max(40), description: z.string().max(300).default(""),
        value: z.string().max(2000).default(""), note: z.string().max(1000).default(""),
        photoBase64: z.string().max(4000000).default(""), photoName: z.string().max(200).default(""),
      })).max(80),
    }),
    response: okRes,
    async handler(ctx, args) {
      const db = ctx.db<typeof schema>();
      const submitActor = await actorUser(db, args.actor);
      if (!submitActor) return denied(`Pengguna "${args.actor}" tidak dikenal / tidak aktif. Masuk sebagai pengguna terdaftar dulu.`);
      if (!["Teknisi FMS", "Kanit FMS", "Kadep FMS", "FMS Corporate"].includes(submitActor.role)) {
        return denied(`Peran ${submitActor.role} tidak mengisi form PM.`);
      }
      if (submitActor.role === "Teknisi FMS" && submitActor.id !== args.technicianId) {
        return denied("Teknisi hanya dapat mengisi form PM tugasnya sendiri.");
      }
      const [sch] = await db.select().from(schema.schedules).where(eq(schema.schedules.id, args.scheduleId));
      if (!sch) return { ok: false, message: "Jadwal PM tidak ditemukan.", id: 0 };
      if (sch.status === "Ditangguhkan") return { ok: false, message: "PM ditangguhkan karena peralatan rusak/non-aktif, form tidak bisa dikirim.", id: 0 };
      const existingResults = (await db.select().from(schema.pmResults)).filter((r) => r.scheduleId === sch.id);
      const activeResult = existingResults.find((r) => ["Menunggu Verifikasi", "Terverifikasi"].includes(r.verificationStatus));
      if (sch.status === "Selesai" || activeResult) {
        return { ok: false, message: `Form PM ini sudah terkirim (${activeResult?.verificationStatus ?? "Selesai"}). Satu jadwal hanya satu hasil; bila dikembalikan verifikator, form bisa dikirim ulang.`, id: 0 };
      }
      const [eqRow] = await db.select().from(schema.equipment).where(eq(schema.equipment.id, sch.equipmentId));
      if (submitActor.hospitalCode !== "MHG" && eqRow && submitActor.hospitalCode !== eqRow.hospitalCode) {
        return denied(`Peran ${submitActor.role} dibatasi RS ${submitActor.hospitalCode}, peralatan di ${eqRow.hospitalCode}.`);
      }
      if (!args.technicianId || !sch.technicianId || !sch.plannedDate) return { ok: false, message: "PM ini berstatus Belum dibagi. Kanit menetapkan teknisi dan hari di Penugasan Mingguan sebelum form dikirim.", id: 0 };
      if (!args.qrConfirmed) return { ok: false, message: "Konfirmasi scan QR peralatan wajib sebelum form dikirim, agar PM terbukti dikerjakan di alat yang benar.", id: 0 };
      if (sch.technicianId !== args.technicianId) return { ok: false, message: "PM ini tugas teknisi lain. Teknisi hanya dapat mengisi form PM yang ditugaskan kepadanya.", id: 0 };
      const [techRow] = await db.select().from(schema.users).where(eq(schema.users.id, args.technicianId));
      if (!techRow || techRow.role !== "Teknisi FMS" || techRow.active !== 1) {
        return { ok: false, message: "Teknisi pelaksana tidak ditemukan / bukan Teknisi FMS aktif.", id: 0 };
      }
      if (eqRow && techRow.hospitalCode !== eqRow.hospitalCode) {
        return { ok: false, message: `Teknisi ${techRow.name} dari ${techRow.hospitalCode}, peralatan di ${eqRow.hospitalCode}.`, id: 0 };
      }
      const startedMs = new Date(args.startedAt).getTime();
      if (Number.isNaN(startedMs) || startedMs > Date.now() + 5 * 60000) {
        return { ok: false, message: "Waktu mulai PM tidak valid / di masa depan. Muat ulang form.", id: 0 };
      }
      const [freq] = await db.select().from(schema.sopFrequencies).where(eq(schema.sopFrequencies.id, sch.frequencyId));
      const items = (await db.select().from(schema.formItems)).filter((i) => i.frequencyId === sch.frequencyId);
      // Validasi kelengkapan SEBELUM menulis apa pun (tidak ada hasil yatim bila foto rusak)
      const seenCodes = new Set<string>();
      for (const a of args.answers) {
        if (seenCodes.has(a.itemCode)) return { ok: false, message: `Jawaban item ${a.itemCode} dobel.`, id: 0 };
        seenCodes.add(a.itemCode);
        if (!items.some((i) => i.code === a.itemCode)) return { ok: false, message: `Item ${a.itemCode} tidak ada di template form ini. Muat ulang form.`, id: 0 };
        if (a.photoBase64) {
          let bytes: Uint8Array;
          try { bytes = Uint8Array.from(atob(a.photoBase64), (c) => c.charCodeAt(0)); }
          catch { return { ok: false, message: `Foto item ${a.itemCode} rusak/tidak terbaca. Ambil ulang foto dari kamera.`, id: 0 }; }
          const isJpeg = bytes[0] === 0xff && bytes[1] === 0xd8;
          const isPng = bytes[0] === 0x89 && bytes[1] === 0x50;
          if (!isJpeg && !isPng) return { ok: false, message: `Foto item ${a.itemCode} bukan gambar JPEG/PNG. Ambil ulang foto dari kamera.`, id: 0 };
        }
      }
      const missing: string[] = [];
      const noNote: string[] = [];
      for (const item of items) {
        const a = args.answers.find((x) => x.itemCode === item.code);
        if (!a) { if (item.type !== "text") missing.push(item.code); continue; }
        if (item.type === "yesno" && !["Yes", "No", "N/A"].includes(a.value)) missing.push(item.code);
        if (item.type === "number") {
          const v = /^-?\d+([.,]\d+)?$/.test(a.value.trim()) ? Number(a.value.trim().replace(",", ".")) : NaN;
          if (a.value.trim() === "" || Number.isNaN(v)) missing.push(item.code);
          else if (((item.minValue !== null && v < item.minValue) || (item.maxValue !== null && v > item.maxValue)) && !a.note.trim()) noNote.push(item.code);
        }
        if (item.type === "yesno" && a.value === "No" && !a.note.trim()) noNote.push(item.code);
        if (item.type === "yesno" && a.value === "N/A" && !a.note.trim()) noNote.push(`${item.code} (alasan N/A)`);
        if (item.type === "photo" && !a.photoBase64) missing.push(item.code);
        if (item.type !== "photo" && item.photoRequired === 1 && !a.photoBase64) missing.push(`${item.code} (foto wajib)`);
        if (item.type === "signature" && !a.value.trim()) missing.push(item.code);
      }
      if (missing.length) return { ok: false, message: `Item wajib belum lengkap: ${missing.join(", ")}.`, id: 0 };
      if (noNote.length) return { ok: false, message: `Item abnormal wajib diberi keterangan tindak lanjut: ${noNote.join(", ")}.`, id: 0 };
      const [res] = await db.insert(schema.pmResults).values({
        scheduleId: sch.id, equipmentId: sch.equipmentId, technicianId: args.technicianId,
        technicianName: techRow.name, noForm: freq?.noForm ?? "", formRevision: freq?.revision ?? "00",
        startedAt: args.startedAt, finishedAt: nowIso(), verificationStatus: "Menunggu Verifikasi",
        signature: args.signature || techRow.name, qrConfirmed: args.qrConfirmed ? 1 : 0,
      }).returning();
      if (!res) return { ok: false, message: "Gagal menyimpan hasil PM.", id: 0 };
      const portalNumbers: string[] = [];
      const answerByCode = new Map(args.answers.map((a) => [a.itemCode, a]));
      for (const item of items) {
        const a = answerByCode.get(item.code) ?? { itemCode: item.code, description: item.description, value: "", note: "", photoBase64: "", photoName: "" };
        let abnormal = 0;
        if (item?.type === "yesno" && a.value === "No") abnormal = 1;
        if (item?.type === "number") {
          const v = /^-?\d+([.,]\d+)?$/.test(a.value.trim()) ? Number(a.value.trim().replace(",", ".")) : NaN;
          if (!Number.isNaN(v) && ((item.minValue !== null && v < item.minValue) || (item.maxValue !== null && v > item.maxValue))) abnormal = 1;
        }
        let photoKey = "";
        let photoName = a.photoName;
        if (a.photoBase64) {
          const bytes = Uint8Array.from(atob(a.photoBase64), (c) => c.charCodeAt(0));
          const isPng = bytes[0] === 0x89 && bytes[1] === 0x50;
          const ext = isPng ? "png" : "jpg";
          const safeCode = a.itemCode.replace(/[^A-Za-z0-9_-]/g, "_");
          photoKey = `pm/${res.id}/${safeCode}.${ext}`;
          photoName = photoName || `PM-${res.id}-${safeCode}.${ext}`;
          await ctx.blobs.put(photoKey, bytes, { contentType: isPng ? "image/png" : "image/jpeg" });
        }
        const [ans] = await db.insert(schema.pmAnswers).values({
          resultId: res.id, itemCode: a.itemCode, description: item?.description || a.description || "",
          value: a.value, abnormal, note: a.note, photoKey, photoName,
        }).returning();
        if (abnormal && ans) {
          const number = await nextPortalNumber(db);
          const [portal] = await db.insert(schema.portals).values({
            number, equipmentId: sch.equipmentId, resultId: res.id, itemCode: a.itemCode,
            source: "Temuan PM", title: `Korektif: ${item?.description || a.itemCode}`,
            description: `Item ${a.itemCode} = ${a.value}${item?.unit ? " " + item.unit : ""}. ${a.note}`.trim(),
            status: "Dibuka", openedAt: nowIso(), reporter: techRow.name,
            syncStatus: args.simulatePortalFail ? "Gagal kirim — antre coba ulang" : "Terkirim ke Portal",
            retryCount: args.simulatePortalFail ? 1 : 0,
          }).returning();
          if (portal) {
            await db.update(schema.pmAnswers).set({ portalId: portal.id }).where(eq(schema.pmAnswers.id, ans.id));
            portalNumbers.push(number);
          }
        }
      }
      await db.update(schema.schedules).set({ status: "Selesai", technicianId: args.technicianId ?? sch.technicianId }).where(eq(schema.schedules.id, sch.id));
      if (args.simulatePortalFail && portalNumbers.length) {
        const kanit = (await db.select().from(schema.users)).find((u) => u.role === "Kanit FMS" && u.hospitalCode === eqRow?.hospitalCode);
        if (kanit) await notify(db, kanit.name, kanit.email, "Kegagalan Integrasi Portal",
          `Pengiriman portal ${portalNumbers.join(", ")} gagal — sistem mencoba ulang otomatis`,
          "Aplikasi Portal tidak merespons. Portal korektif tetap tercatat dan akan dikirim ulang; gunakan tombol Coba Ulang di modul Portal.", "Buka Portal Korektif");
      }
      await audit(db, args.actor, "Kirim form PM", "Hasil PM", String(res.id), "", `Form ${freq?.noForm ?? ""} rev ${freq?.revision ?? ""}; ${portalNumbers.length} portal korektif: ${portalNumbers.join(", ") || "-"}`);
      ctx.invalidateQueries();
      return {
        ok: true,
        message: portalNumbers.length
          ? `Form PM terkirim dan menunggu verifikasi Kanit. ${portalNumbers.length} temuan No/abnormal otomatis menjadi portal korektif: ${portalNumbers.join(", ")}.`
          : "Form PM terkirim, semua item memenuhi standar, menunggu verifikasi Kanit FMS.",
        id: res.id,
      };
    },
  }),

  verifyPm: defineAction({
    description: "Kanit atau Kadep memverifikasi form PM: setujui (terkunci) atau kembalikan ke teknisi untuk perbaikan.",
    request: z.object({
      resultId: z.number().int(), decision: z.string().min(1).max(30),
      note: z.string().max(600).default(""), actor,
    }),
    response: okRes,
    async handler(ctx, args) {
      const db = ctx.db<typeof schema>();
      const [res] = await db.select().from(schema.pmResults).where(eq(schema.pmResults.id, args.resultId));
      if (!res) return { ok: false, message: "Hasil PM tidak ditemukan.", id: 0 };
      const [resEq] = await db.select().from(schema.equipment).where(eq(schema.equipment.id, res.equipmentId));
      const denyVerify = await denyUnless(db, args.actor, ["Kanit FMS", "Kadep FMS", "FMS Corporate"], resEq?.hospitalCode);
      if (denyVerify) return denied(denyVerify);
      if (!["Terverifikasi", "Dikembalikan"].includes(args.decision)) return { ok: false, message: "Keputusan verifikasi harus Setujui atau Kembalikan.", id: 0 };
      if (args.decision === "Dikembalikan" && args.note.trim().length < 3) {
        return { ok: false, message: "Catatan verifikator wajib diisi bila form dikembalikan, agar teknisi tahu yang harus diperbaiki.", id: 0 };
      }
      if (args.actor === res.technicianName) {
        return { ok: false, message: "Form tidak bisa diverifikasi oleh pelaksananya sendiri. Minta Kanit/Kadep lain memverifikasi.", id: 0 };
      }
      if (res.verificationStatus !== "Menunggu Verifikasi") {
        return { ok: false, message: `Form berstatus ${res.verificationStatus}, tidak bisa diverifikasi lagi.${res.verificationStatus === "Terverifikasi" ? " Form terkunci." : ""}`, id: 0 };
      }
      const approved = args.decision === "Terverifikasi";
      await db.update(schema.pmResults).set({
        verificationStatus: approved ? "Terverifikasi" : "Dikembalikan",
        verifier: args.actor, verifiedAt: nowIso(), verifyNote: args.note,
      }).where(eq(schema.pmResults.id, args.resultId));
      if (!approved) {
        const [sch] = await db.select().from(schema.schedules).where(eq(schema.schedules.id, res.scheduleId));
        await db.update(schema.schedules).set({ status: sch ? openStatus(sch.technicianId, sch.plannedDate, sch.weekEnd) : "Belum dibagi" }).where(eq(schema.schedules.id, res.scheduleId));
        const tech = (await db.select().from(schema.users)).find((u) => u.id === res.technicianId);
        if (tech) await notify(db, tech.name, tech.email, "Form Dikembalikan",
          "Form PM dikembalikan untuk perbaikan",
          `Catatan verifikator: ${args.note || "Lengkapi bukti/catatan lalu kirim ulang."}`, "Buka Form PM");
      }
      await audit(db, args.actor, approved ? "Verifikasi PM disetujui" : "Form PM dikembalikan", "Hasil PM", String(args.resultId), res.verificationStatus, args.decision + (args.note ? ` — ${args.note}` : ""));
      ctx.invalidateQueries();
      return { ok: true, message: approved ? "Form PM terverifikasi dan terkunci. Masuk hitungan dashboard." : "Form dikembalikan ke teknisi untuk diperbaiki.", id: args.resultId };
    },
  }),

  cancelPmResult: defineAction({
    description: "Membatalkan hasil PM dengan alasan; data tidak dihapus demi audit trail.",
    request: z.object({ resultId: z.number().int(), reason: z.string().trim().min(3).max(400), actor }),
    response: okRes,
    async handler(ctx, args) {
      const db = ctx.db<typeof schema>();
      const [res] = await db.select().from(schema.pmResults).where(eq(schema.pmResults.id, args.resultId));
      if (!res) return { ok: false, message: "Hasil PM tidak ditemukan.", id: 0 };
      const [cancelEq] = await db.select().from(schema.equipment).where(eq(schema.equipment.id, res.equipmentId));
      const denyCancel = await denyUnless(db, args.actor, ["Kanit FMS", "Kadep FMS", "FMS Corporate"], cancelEq?.hospitalCode);
      if (denyCancel) return denied(denyCancel);
      if (res.verificationStatus === "Terverifikasi") return { ok: false, message: "Form sudah terverifikasi dan terkunci, tidak bisa dibatalkan. Buat portal korektif bila ada temuan susulan.", id: 0 };
      if (res.verificationStatus === "Dibatalkan") return { ok: false, message: "Hasil PM ini sudah dibatalkan sebelumnya.", id: 0 };
      await db.update(schema.pmResults).set({ verificationStatus: "Dibatalkan", cancelledReason: args.reason }).where(eq(schema.pmResults.id, args.resultId));
      const otherActive = (await db.select().from(schema.pmResults))
        .some((r) => r.scheduleId === res.scheduleId && r.id !== res.id && ["Menunggu Verifikasi", "Terverifikasi"].includes(r.verificationStatus));
      if (!otherActive) {
        const [sch] = await db.select().from(schema.schedules).where(eq(schema.schedules.id, res.scheduleId));
        await db.update(schema.schedules).set({ status: sch ? openStatus(sch.technicianId, sch.plannedDate, sch.weekEnd) : "Belum dibagi" }).where(eq(schema.schedules.id, res.scheduleId));
      }
      await audit(db, args.actor, "Batalkan hasil PM", "Hasil PM", String(args.resultId), res.verificationStatus, `Dibatalkan — ${args.reason}`);
      ctx.invalidateQueries();
      return { ok: true, message: "Hasil PM dibatalkan dengan alasan tercatat (data tetap tersimpan untuk audit).", id: args.resultId };
    },
  }),

  createPortal: defineAction({
    description: "Membuat portal korektif manual dari halaman peralatan/scan QR dengan data peralatan terisi otomatis (simulasi integrasi Portal).",
    request: z.object({
      equipmentId: z.number().int(), title: z.string().trim().min(3).max(200),
      description: z.string().max(1000).default(""), notOperating: z.boolean().default(false),
      reporter: z.string().max(120).default(""), actor,
    }),
    response: okRes,
    async handler(ctx, args) {
      const db = ctx.db<typeof schema>();
      const [eqRow] = await db.select().from(schema.equipment).where(eq(schema.equipment.id, args.equipmentId));
      if (!eqRow) return { ok: false, message: "Peralatan tidak ditemukan.", id: 0 };
      const denyCreatePortal = await denyUnless(db, args.actor,
        ["Teknisi FMS", "Kanit FMS", "Kadep FMS", "FMS Corporate", "Pelapor"], eqRow.hospitalCode);
      if (denyCreatePortal) return denied(denyCreatePortal);
      const dupOpen = (await db.select().from(schema.portals))
        .find((x) => x.equipmentId === args.equipmentId && x.status !== "Closed"
          && x.title.trim().toLowerCase() === args.title.trim().toLowerCase());
      if (dupOpen) return { ok: false, message: `Portal terbuka ${dupOpen.number} dengan judul yang sama sudah ada untuk peralatan ini.`, id: 0 };
      const number = await nextPortalNumber(db);
      const [portal] = await db.insert(schema.portals).values({
        number, equipmentId: args.equipmentId, source: "Tombol Buat Portal (scan QR)",
        title: args.title, description: args.description, status: "Dibuka", openedAt: nowIso(),
        notOperating: args.notOperating ? 1 : 0, reporter: args.actor,
      }).returning();
      if (args.notOperating) {
        if (eqRow.status !== "Non-aktif") {
          await db.update(schema.equipment).set({ status: "Rusak", suspendReason: `Tidak beroperasi — portal ${number}` }).where(eq(schema.equipment.id, args.equipmentId));
        }
        const future = (await db.select().from(schema.schedules)).filter((s) => s.equipmentId === args.equipmentId && isOpenStatus(s.status));
        for (const s of future) await db.update(schema.schedules).set({ status: "Ditangguhkan", rescheduleReason: `Peralatan tidak beroperasi (portal ${number})` }).where(eq(schema.schedules.id, s.id));
      }
      await audit(db, args.actor, "Buat portal korektif", "Portal", number, "", `${eqRow.assetId} · ${args.title}`);
      ctx.invalidateQueries();
      return { ok: true, message: `Portal ${number} masuk ke aplikasi Portal untuk ${eqRow.assetId}${args.notOperating ? "; peralatan berstatus Rusak dan jadwal PM ditangguhkan" : ""}.`, id: portal?.id ?? 0 };
    },
  }),

  updatePortal: defineAction({
    description: "Memperbarui status portal dari aplikasi Portal; closed mengaktifkan kembali peralatan dan jadwalnya.",
    request: z.object({
      portalId: z.number().int(), status: z.string().min(1).max(30),
      downtimeHours: z.number().min(0).max(100000).default(0),
      notOperating: z.boolean().default(false), actor,
    }),
    response: okRes,
    async handler(ctx, args) {
      const db = ctx.db<typeof schema>();
      const [portal] = await db.select().from(schema.portals).where(eq(schema.portals.id, args.portalId));
      if (!portal) return { ok: false, message: "Portal tidak ditemukan.", id: 0 };
      const [portalEq] = await db.select().from(schema.equipment).where(eq(schema.equipment.id, portal.equipmentId));
      const denyPortal = await denyUnless(db, args.actor, ["Kanit FMS", "Kadep FMS", "FMS Corporate"], portalEq?.hospitalCode);
      if (denyPortal) return denied(denyPortal);
      if (!["Dibuka", "Dikerjakan", "Closed"].includes(args.status)) return { ok: false, message: `Status portal ${args.status} tidak dikenal.`, id: 0 };
      if (portal.status === "Closed" && args.status !== "Closed") {
        return { ok: false, message: `Portal ${portal.number} sudah Closed dan tidak bisa dibuka lagi. Buat portal baru bila masalah muncul kembali.`, id: 0 };
      }
      if (args.downtimeHours < portal.downtimeHours) {
        return { ok: false, message: `Downtime tercatat ${portal.downtimeHours} jam, tidak bisa diturunkan menjadi ${args.downtimeHours} jam. Koreksi downtime melalui audit trail Portal.`, id: 0 };
      }
      const closed = args.status === "Closed";
      await db.update(schema.portals).set({
        status: args.status, downtimeHours: args.downtimeHours,
        notOperating: args.notOperating ? 1 : 0,
        closedAt: closed ? (portal.closedAt || nowIso()) : "",
        syncStatus: portal.syncStatus,
      }).where(eq(schema.portals.id, args.portalId));
      const otherOpenNotOperating = (await db.select().from(schema.portals))
        .some((x) => x.id !== portal.id && x.equipmentId === portal.equipmentId && x.status !== "Closed" && x.notOperating === 1);
      let reactivated = false;
      if (args.notOperating && !closed) {
        const [eqNow] = await db.select().from(schema.equipment).where(eq(schema.equipment.id, portal.equipmentId));
        if (eqNow && eqNow.status !== "Non-aktif") {
          await db.update(schema.equipment).set({ status: "Rusak", suspendReason: `Tidak beroperasi — portal ${portal.number}` }).where(eq(schema.equipment.id, portal.equipmentId));
        }
        const future = (await db.select().from(schema.schedules)).filter((s) => s.equipmentId === portal.equipmentId && isOpenStatus(s.status));
        for (const s of future) await db.update(schema.schedules).set({ status: "Ditangguhkan", rescheduleReason: `Peralatan tidak beroperasi (portal ${portal.number})` }).where(eq(schema.schedules.id, s.id));
      } else if (!otherOpenNotOperating) {
        const [eqRow] = await db.select().from(schema.equipment).where(eq(schema.equipment.id, portal.equipmentId));
        if (eqRow?.status === "Rusak") {
          await db.update(schema.equipment).set({ status: "Aktif", suspendReason: "" }).where(eq(schema.equipment.id, portal.equipmentId));
          const suspended = (await db.select().from(schema.schedules)).filter((s) => s.equipmentId === portal.equipmentId && s.status === "Ditangguhkan");
          for (const s of suspended) await db.update(schema.schedules).set({ status: openStatus(s.technicianId, s.plannedDate, s.weekEnd), rescheduleReason: "" }).where(eq(schema.schedules.id, s.id));
          reactivated = true;
        }
      }
      await audit(db, args.actor, "Perbarui status portal", "Portal", portal.number, portal.status, args.status);
      ctx.invalidateQueries();
      return { ok: true, message: `Portal ${portal.number} berstatus ${args.status}${reactivated ? "; peralatan aktif kembali dan jadwal PM dilanjutkan" : otherOpenNotOperating && closed ? "; peralatan tetap ditangguhkan karena portal tidak-beroperasi lain masih terbuka" : ""}.`, id: args.portalId };
    },
  }),

  retryPortal: defineAction({
    description: "Mencoba ulang pengiriman portal yang gagal ke aplikasi Portal.",
    request: z.object({ portalId: z.number().int(), actor }),
    response: okRes,
    async handler(ctx, args) {
      const db = ctx.db<typeof schema>();
      const [portal] = await db.select().from(schema.portals).where(eq(schema.portals.id, args.portalId));
      if (!portal) return { ok: false, message: "Portal tidak ditemukan.", id: 0 };
      const [retryEq] = await db.select().from(schema.equipment).where(eq(schema.equipment.id, portal.equipmentId));
      const denyRetry = await denyUnless(db, args.actor, ["Kanit FMS", "Kadep FMS", "FMS Corporate", "IT"], retryEq?.hospitalCode);
      if (denyRetry) return denied(denyRetry);
      if (!portal.syncStatus.includes("Gagal")) return { ok: false, message: `Portal ${portal.number} sudah terkirim ke aplikasi Portal, tidak perlu dicoba ulang.`, id: 0 };
      await db.update(schema.portals).set({ syncStatus: "Terkirim ke Portal", retryCount: portal.retryCount + 1 }).where(eq(schema.portals.id, args.portalId));
      await audit(db, args.actor, "Coba ulang kirim portal", "Portal", portal.number, portal.syncStatus, "Terkirim ke Portal");
      ctx.invalidateQueries();
      return { ok: true, message: `Portal ${portal.number} berhasil terkirim ulang ke aplikasi Portal (percobaan ke-${portal.retryCount + 1}).`, id: args.portalId };
    },
  }),

  saveBlackout: defineAction({
    description: "Menambah tanggal blackout, hari libur, atau shutdown yang dihindari penjadwalan otomatis.",
    request: z.object({
      id: z.number().int().optional(), hospitalCode: z.string().min(1).max(10),
      date: z.string().min(10).max(10), kind: z.string().max(60), note: z.string().max(300).default(""), actor,
    }),
    response: okRes,
    async handler(ctx, args) {
      const db = ctx.db<typeof schema>();
      const denyBlackout = await denyUnless(db, args.actor, ["Kadep FMS", "Kanit FMS", "FMS Corporate"], args.hospitalCode);
      if (denyBlackout) return denied(denyBlackout);
      if (!RS_CODES.includes(args.hospitalCode)) return { ok: false, message: `Kode RS ${args.hospitalCode} tidak dikenal.`, id: 0 };
      if (!isValidDateKey(args.date)) return { ok: false, message: "Tanggal blackout tidak valid.", id: 0 };
      if (!["Blackout ruang kritis", "Hari libur nasional", "Shutdown terencana"].includes(args.kind)) {
        return { ok: false, message: `Jenis blackout ${args.kind} tidak dikenal.`, id: 0 };
      }
      if (!args.id && args.date < todayWib()) return { ok: false, message: "Tanggal blackout sudah lewat. Pilih tanggal hari ini atau berikutnya.", id: 0 };
      if (args.id) {
        const [exists] = await db.select().from(schema.blackouts).where(eq(schema.blackouts.id, args.id));
        if (!exists) return { ok: false, message: "Blackout yang diubah tidak ditemukan.", id: 0 };
      }
      const dup = (await db.select().from(schema.blackouts))
        .find((b) => b.hospitalCode === args.hospitalCode && b.date === args.date && b.kind === args.kind && b.id !== args.id);
      if (dup) return { ok: false, message: `${args.kind} ${args.hospitalCode} tanggal ${args.date} sudah tercatat.`, id: 0 };
      let id = args.id ?? 0;
      if (args.id) {
        await db.update(schema.blackouts).set({ hospitalCode: args.hospitalCode, date: args.date, kind: args.kind, note: args.note }).where(eq(schema.blackouts.id, args.id));
      } else {
        const [row] = await db.insert(schema.blackouts).values({ hospitalCode: args.hospitalCode, date: args.date, kind: args.kind, note: args.note }).returning();
        id = row?.id ?? 0;
      }
      const eqIdsRs = new Set((await db.select().from(schema.equipment)).filter((e) => e.hospitalCode === args.hospitalCode).map((e) => e.id));
      const plannedThatDay = (await db.select().from(schema.schedules))
        .filter((x) => x.plannedDate === args.date && eqIdsRs.has(x.equipmentId) && x.status !== "Selesai").length;
      await audit(db, args.actor, "Simpan blackout", "Blackout", args.date, "", `${args.hospitalCode} · ${args.kind} · ${args.note}`);
      ctx.invalidateQueries();
      return { ok: true, message: `Tanggal ${args.date} (${args.kind}) tersimpan dan akan dihindari penjadwalan.${plannedThatDay ? ` Perhatian: ${plannedThatDay} PM sudah direncanakan pada tanggal itu, jadwal ulang dari Kalender PM.` : ""}`, id };
    },
  }),

  deleteBlackout: defineAction({
    description: "Menghapus tanggal blackout.",
    request: z.object({ id: z.number().int(), actor }),
    response: okRes,
    async handler(ctx, args) {
      const db = ctx.db<typeof schema>();
      const [exists] = await db.select().from(schema.blackouts).where(eq(schema.blackouts.id, args.id));
      if (!exists) return { ok: false, message: "Blackout tidak ditemukan.", id: 0 };
      const denyDeleteBlackout = await denyUnless(db, args.actor, ["Kadep FMS", "Kanit FMS", "FMS Corporate"], exists.hospitalCode);
      if (denyDeleteBlackout) return denied(denyDeleteBlackout);
      await db.delete(schema.blackouts).where(eq(schema.blackouts.id, args.id));
      await audit(db, args.actor, "Hapus blackout", "Blackout", String(args.id));
      ctx.invalidateQueries();
      return { ok: true, message: "Blackout dihapus.", id: args.id };
    },
  }),

  runReminders: defineAction({
    description: "Menjalankan pengingat pertengahan/akhir minggu dan eskalasi keterlambatan bertingkat via email.",
    request: z.object({ actor }),
    response: okRes,
    async handler(ctx, args) {
      const db = ctx.db<typeof schema>();
      const denyRemind = await denyUnless(db, args.actor, ["Kanit FMS", "Kadep FMS", "FMS Corporate"]);
      if (denyRemind) return denied(denyRemind);
      const settingsRows = await db.select().from(schema.settings);
      const get = (k: string, d: number) => Number(settingsRows.find((s) => s.key === k)?.value ?? d);
      const escKanit = get("eskalasi_kanit_hari", 1);
      const escKadep = get("eskalasi_kadep_hari", 3);
      const today = todayWib();
      const thisMonday = mondayOf(today);
      const wibNow = new Intl.DateTimeFormat("en-GB", { timeZone: "Asia/Jakarta", hour: "2-digit", minute: "2-digit", hour12: false }).format(new Date());
      const batasRaw = settingsRows.find((x) => x.key === "batas_penetapan_kanit")?.value ?? "Senin 10.00";
      const batasMatch = batasRaw.match(/(\d{1,2})[.:](\d{2})/);
      const batasTime = batasMatch ? `${(batasMatch[1] ?? "10").padStart(2, "0")}:${batasMatch[2]}` : "10:00";
      const pastDeadline = today > thisMonday || (today === thisMonday && wibNow >= batasTime);
      const eqs = await db.select().from(schema.equipment);
      const users = await db.select().from(schema.users);
      const schedules = await db.select().from(schema.schedules);
      const existingNotifs = await db.select().from(schema.notifications);
      const existingTitles = new Set(existingNotifs.map((n) => `${n.title}|${new Intl.DateTimeFormat("en-CA", { timeZone: "Asia/Jakarta" }).format(new Date(n.createdAt))}`));
      let sent = 0;
      const send = async (userName: string, email: string, kind: string, title: string, body: string) => {
        if (!email) return;
        if (existingTitles.has(`${title}|${today}`)) return;
        existingTitles.add(`${title}|${today}`);
        await notify(db, userName, email, kind, title, body, "Buka Sistem PM");
        sent++;
      };
      // KF-17: lewat batas penetapan Kanit, usulan sistem minggu ini
      // terkirim apa adanya ke teknisi dan Kadep RS diberi tahu.
      if (pastDeadline) {
        const usul = schedules.filter((x) => x.weekStart === thisMonday && isOpenStatus(x.status)
          && x.assignedBy === "Usulan sistem" && x.technicianId && x.plannedDate);
        const byTech = new Map<number, string[]>();
        const rsTouched = new Set<string>();
        for (const x of usul) {
          const eqX = eqs.find((e) => e.id === x.equipmentId);
          if (!eqX || !x.technicianId) continue;
          rsTouched.add(eqX.hospitalCode);
          const lines = byTech.get(x.technicianId) ?? [];
          lines.push(`${eqX.name} (${x.frequency}) hari ${x.plannedDate}, batas akhir ${x.weekEnd}`);
          byTech.set(x.technicianId, lines);
          await db.update(schema.schedules).set({ assignedBy: "Usulan sistem (terkirim otomatis)" }).where(eq(schema.schedules.id, x.id));
        }
        for (const [techId, lines] of byTech) {
          const tech = users.find((u) => u.id === techId && u.active === 1);
          if (tech) await send(tech.name, tech.email, "Penugasan PM",
            `Penugasan PM minggu ini: ${lines.length} pekerjaan (usulan sistem)`,
            `${lines.join("; ")}. Penetapan Kanit belum masuk sampai batas ${batasRaw}, usulan sistem terkirim apa adanya.`);
        }
        for (const rs of rsTouched) {
          const kadepRs = users.find((u) => u.role === "Kadep FMS" && u.hospitalCode === rs && u.active === 1);
          if (kadepRs) await send(kadepRs.name, kadepRs.email, "Penetapan Kanit Terlambat",
            `Usulan sistem PM ${rs} terkirim otomatis`,
            `Penetapan Kanit ${rs} belum masuk sampai batas ${batasRaw}; usulan sistem minggu ${thisMonday} terkirim apa adanya ke teknisi.`);
        }
      }
      for (const s of schedules) {
        const eqRow = eqs.find((e) => e.id === s.equipmentId);
        if (!eqRow) continue;
        const tech = users.find((u) => u.id === s.technicianId && u.active === 1);
        if (s.weekStart === thisMonday && isOpenStatus(s.status) && tech) {
          const dow = (new Date(`${today}T00:00:00Z`).getUTCDay() + 6) % 7;
          if (dow >= 2 && dow < 6) await send(tech.name, tech.email, "Pengingat PM", `Pengingat pertengahan minggu: ${eqRow.name}`, `PM ${s.frequency} belum dikerjakan, batas akhir ${s.weekEnd}.`);
          if (dow === 6) await send(tech.name, tech.email, "Pengingat PM", `Hari terakhir minggu jadwal: ${eqRow.name}`, `PM ${s.frequency} harus selesai hari ini agar tidak terlambat.`);
        }
        if (isOpenStatus(s.status) && s.weekEnd < today) {
          const lateDays = Math.floor((new Date(`${today}T00:00:00Z`).getTime() - new Date(`${s.weekEnd}T00:00:00Z`).getTime()) / 86400000);
          if (s.status === "Terjadwal") await db.update(schema.schedules).set({ status: "Terlambat" }).where(eq(schema.schedules.id, s.id)); // Belum dibagi tetap Belum dibagi agar Kanit tahu belum ada teknisi/hari
          const kanit = users.find((u) => u.role === "Kanit FMS" && u.hospitalCode === eqRow.hospitalCode && u.active === 1);
          const kadep = users.find((u) => u.role === "Kadep FMS" && u.hospitalCode === eqRow.hospitalCode && u.active === 1)
            ?? users.find((u) => u.role === "FMS Corporate" && u.active === 1);
          if (lateDays >= escKanit && kanit) await send(kanit.name, kanit.email, "Eskalasi Terlambat", `Eskalasi Kanit: ${eqRow.name} terlambat ${lateDays} hari`, `PM ${s.frequency} minggu ${s.originalWeekStart} belum selesai.`);
          if (lateDays >= escKadep && kadep) await send(kadep.name, kadep.email, "Eskalasi Terlambat", `Eskalasi Kadep: ${eqRow.name} terlambat ${lateDays} hari`, `PM ${s.frequency} minggu ${s.originalWeekStart} belum selesai melewati ambang ${escKadep} hari.`);
        }
      }
      await audit(db, args.actor, "Jalankan pengingat & eskalasi", "Notifikasi", today, "", `${sent} email terkirim (simulasi)`);
      ctx.invalidateQueries();
      return { ok: true, message: sent ? `${sent} notifikasi email pengingat/eskalasi terkirim (simulasi kanal email, tercatat di log notifikasi).` : "Tidak ada pengingat/eskalasi baru hari ini (sudah terkirim atau tidak ada yang memenuhi syarat).", id: sent };
    },
  }),

  saveSettings: defineAction({
    description: "Mengatur target KPI kepatuhan, ambang eskalasi, batas penetapan Kanit, dan retensi data.",
    request: z.object({
      targetKepatuhan: z.number().min(0).max(100), eskalasiKanit: z.number().int().min(0).max(30),
      eskalasiKadep: z.number().int().min(0).max(60), batasPenetapan: z.string().max(40),
      retensiTahun: z.number().int().min(1).max(30), actor,
    }),
    response: okRes,
    async handler(ctx, args) {
      const db = ctx.db<typeof schema>();
      const denySettings = await denyUnless(db, args.actor, ["FMS Corporate", "IT"]);
      if (denySettings) return denied(denySettings);
      if (args.targetKepatuhan < 50) return { ok: false, message: "Target kepatuhan minimal 50%. Target lazim FMS adalah 95%.", id: 0 };
      if (args.eskalasiKadep < args.eskalasiKanit) {
        return { ok: false, message: `Ambang eskalasi Kadep (${args.eskalasiKadep} hari) tidak boleh lebih kecil dari Kanit (${args.eskalasiKanit} hari). Eskalasi bertingkat: Kanit dulu, lalu Kadep.`, id: 0 };
      }
      if (!args.batasPenetapan.trim()) return { ok: false, message: "Batas penetapan Kanit wajib diisi.", id: 0 };
      const pairs: [string, string][] = [
        ["target_kepatuhan", String(args.targetKepatuhan)],
        ["eskalasi_kanit_hari", String(args.eskalasiKanit)],
        ["eskalasi_kadep_hari", String(args.eskalasiKadep)],
        ["batas_penetapan_kanit", args.batasPenetapan],
        ["retensi_tahun", String(args.retensiTahun)],
      ];
      for (const [key, value] of pairs) {
        await db.insert(schema.settings).values({ key, value }).onConflictDoUpdate({ target: schema.settings.key, set: { value } });
      }
      await audit(db, args.actor, "Ubah pengaturan", "Pengaturan", "", "", `Target ${args.targetKepatuhan}%, eskalasi ${args.eskalasiKanit}/${args.eskalasiKadep} hari`);
      ctx.invalidateQueries();
      return { ok: true, message: "Pengaturan tersimpan.", id: 0 };
    },
  }),
} satisfies ActionsModule;
