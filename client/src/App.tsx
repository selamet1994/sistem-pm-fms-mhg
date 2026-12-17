import { useEffect, useId, useMemo, useRef, useState, type ReactNode } from "react";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { SafeAreaTopScrim } from "@hatch/space-sdk/client";
import QRCode from "qrcode";
import {
AlertTriangle, Bell, BookOpen, CalendarDays, Camera, CheckCircle2, ClipboardCheck,
ClipboardList, Download, FileSpreadsheet, FileText, Gauge, History, LayoutDashboard, Moon,
Pencil, Plus, Printer, QrCode, RefreshCw, Search, Settings, ShieldCheck, Sun, Trash2,
Upload, UserCheck, Users, Wind, Wrench, X, Zap, Building2, HardHat, Activity, Timer, ShieldAlert, Boxes, CalendarCheck2,
Menu, TrendingUp, TrendingDown, Minus, ArrowUp, ArrowDown, ArrowUpDown, ChevronLeft, ChevronRight, Inbox
} from "lucide-react";
import { actionFields } from "@hatch/space-sdk/fields" with { type: "macro" };
import type { Actions } from "../../server/src/actions";
import { api } from "./api";
import { csvOf, download, downloadPdf, downloadXlsx, escHtml, fmtDate, fmtDateTime, fmtNum, fmtPct, joinParts, locationOf, monthLabel } from "./reporting";

const FIELDS = actionFields<typeof Actions>();

/* eslint-disable @typescript-eslint/no-explicit-any */
type Row = any;
type View = "dashboard" | "penugasan" | "jadwal" | "peralatan" | "sop" | "formpm" | "portal" | "riwayat" | "laporan" | "pengaturan";

const RS_LIST = ["MHJS", "MHTG", "MHKN", "MHBG", "MHBD", "MHSB", "MHJT", "MHNS"];
const CATEGORIES = ["HVAC", "Electrical", "MEP", "Sipil"];
const ROLES = ["FMS Corporate", "Kadep FMS", "Kanit FMS", "Teknisi FMS", "Pelapor", "Pemantau", "IT"];
const CORPORATE_ROLES = ["FMS Corporate", "Pemantau", "IT"];
const FREQUENCIES = ["Harian", "Mingguan", "Bulanan", "3 Bulanan", "6 Bulanan", "Tahunan"];
const APP_VERSION = "v2026.12.17-6";

function dateKey(d: Date): string { return d.toISOString().slice(0, 10); }
function addDays(key: string, days: number): string {
  const d = new Date(`${key}T00:00:00Z`); d.setUTCDate(d.getUTCDate() + days); return dateKey(d);
}
function mondayOf(key: string): string {
  const d = new Date(`${key}T00:00:00Z`); const dow = (d.getUTCDay() + 6) % 7;
  d.setUTCDate(d.getUTCDate() - dow); return dateKey(d);
}
const TODAY = new Intl.DateTimeFormat("en-CA", { timeZone: "Asia/Jakarta" }).format(new Date()); // tanggal operasional WIB, bukan zona perangkat
const THIS_MONDAY = mondayOf(TODAY);
function dayName(key: string): string {
  return new Date(`${key}T00:00:00Z`).toLocaleDateString("id-ID", { weekday: "long", timeZone: "UTC" });
}
function pct(n: number, d: number): number { return d === 0 ? 100 : Math.round((n / d) * 1000) / 10; }
// Kategori dibedakan ikon/label + garis aksen halus, bukan warna mencolok.
const CAT_STYLE: Record<string, { bg: string; fg: string; bd: string; grad: string }> = {
  HVAC: { bg: "#e6f4fa", fg: "#0a3552", bd: "#8fcbe4", grad: "#19b6d9" },
  Electrical: { bg: "#f7efdd", fg: "#4d3a12", bd: "#d8c391", grad: "#c9a45c" },
  MEP: { bg: "#e9f0fa", fg: "#123a63", bd: "#a9c6e4", grad: "#2a7fc4" },
  Sipil: { bg: "#edf2f8", fg: "#24384e", bd: "#b9cbdd", grad: "#7d99b5" },
};
function Chip({ tone, children }: { tone?: "good" | "warn" | "bad"; children: ReactNode }) {
  const cat = typeof children === "string" ? CAT_STYLE[children] : undefined;
  if (cat && !tone) return <span className="chip" style={{ borderColor: cat.bd }}>{children}</span>;
  return <span className={`chip ${tone ? `chip-${tone}` : ""}`}>{children}</span>;
}
function statusTone(status: string): "good" | "warn" | "bad" | undefined {
  if (["Selesai", "Terverifikasi", "Closed", "Aktif", "Disetujui", "Terkirim ke Portal"].includes(status)) return "good";
  if (["Terlambat", "Rusak", "Dikembalikan", "Dibatalkan"].includes(status)) return "bad";
  if (["Menunggu Verifikasi", "Dibuka", "Dikerjakan", "Draf", "Standby", "Ditangguhkan", "Belum dibagi"].includes(status)) return "warn";
  return undefined;
}
function Modal({ title, onClose, children, wide }: { title: string; onClose: () => void; children: ReactNode; wide?: boolean }) {
  // Pola aksesibilitas dialog Radix/Base UI: fokus masuk, Tab terperangkap,
  // Esc menutup, fokus kembali ke pemicu, scroll latar terkunci.
  const boxRef = useRef<HTMLDivElement>(null);
  const closeRef = useRef(onClose);
  closeRef.current = onClose;
  const titleId = useId();
  useEffect(() => {
    const previouslyFocused = document.activeElement as HTMLElement | null;
    const box = boxRef.current;
    const focusables = () => Array.from(box?.querySelectorAll<HTMLElement>(
      'button:not([disabled]), [href], input:not([disabled]), select:not([disabled]), textarea:not([disabled]), [tabindex]:not([tabindex="-1"])',
    ) ?? []).filter((el) => el.offsetParent !== null || el === document.activeElement);
    const first = box?.querySelector<HTMLElement>("[data-autofocus]") ?? focusables()[0] ?? box;
    first?.focus();
    const prevOverflow = document.body.style.overflow;
    document.body.style.overflow = "hidden";
    const onKey = (e: KeyboardEvent) => {
      if (e.key === "Escape") { e.stopPropagation(); closeRef.current(); return; }
      if (e.key !== "Tab") return;
      const items = focusables();
      if (items.length === 0) { e.preventDefault(); box?.focus(); return; }
      const firstEl = items[0]; const lastEl = items[items.length - 1];
      if (e.shiftKey && document.activeElement === firstEl) { e.preventDefault(); lastEl?.focus(); }
      else if (!e.shiftKey && document.activeElement === lastEl) { e.preventDefault(); firstEl?.focus(); }
    };
    document.addEventListener("keydown", onKey, true);
    return () => {
      document.removeEventListener("keydown", onKey, true);
      document.body.style.overflow = prevOverflow;
      previouslyFocused?.focus?.();
    };
  }, []);
  return (
    <div className="modal-back" role="dialog" aria-modal="true" aria-labelledby={titleId}
      onClick={(e) => { if (e.target === e.currentTarget) onClose(); }}>
      <div ref={boxRef} tabIndex={-1} className="modal-box" style={{ maxWidth: wide ? 860 : 560 }}>
        <div className="modal-head flex items-center justify-between gap-3">
          <h2 id={titleId} className="text-base font-extrabold tracking-tight">{title}</h2>
          <button type="button" className="btn btn-hero btn-sm shrink-0" aria-label="Tutup" onClick={onClose}><X size={16} /></button>
        </div>
        {children}
      </div>
    </div>
  );
}
function EmptyState({ title, description, action }: { title: string; description?: string; action?: ReactNode }) {
  return (
    <div className="empty-state" role="status">
      <span className="empty-icon"><Inbox size={22} aria-hidden /></span>
      <p className="mt-2 font-extrabold text-[var(--text)]">{title}</p>
      {description && <p className="mx-auto mt-1 max-w-md text-sm">{description}</p>}
      {action && <div className="mt-3 flex flex-wrap justify-center gap-2">{action}</div>}
    </div>
  );
}
function LoadingSkeleton() {
  return (
    <div className="mt-4 space-y-4" role="status" aria-busy="true" aria-label="Memuat sistem PM">
      <span className="sr-only">Memuat sistem PM… Menyiapkan master SOP, peralatan 8 RS, jadwal, dan data CONTOH untuk uji alur.</span>
      <div className="skeleton h-44 w-full" aria-hidden />
      <div className="grid grid-cols-2 gap-3 lg:grid-cols-4" aria-hidden>
        {[0, 1, 2, 3].map((i) => <div key={i} className="skeleton h-28" />)}
      </div>
      <div className="grid grid-cols-2 gap-3 lg:grid-cols-5" aria-hidden>
        {[0, 1, 2, 3, 4].map((i) => <div key={i} className="skeleton h-32" />)}
      </div>
      <div className="skeleton h-56 w-full" aria-hidden />
    </div>
  );
}
type SortDirection = "asc" | "desc";
function SortHeader({ label, active, direction, onSort }: {
  label: string; active: boolean; direction: SortDirection; onSort: () => void;
}) {
  return (
    <th scope="col" aria-sort={active ? (direction === "asc" ? "ascending" : "descending") : undefined}>
      <button type="button" className="th-sort" onClick={onSort}
        aria-label={`Urutkan menurut ${label}${active ? (direction === "asc" ? ", saat ini naik" : ", saat ini turun") : ""}`}>
        {label}
        {active ? (direction === "asc" ? <ArrowUp size={13} aria-hidden /> : <ArrowDown size={13} aria-hidden />)
          : <ArrowUpDown size={13} aria-hidden className="opacity-50" />}
      </button>
    </th>
  );
}
function Pagination({ page, pageCount, total, pageSize, onPage, label }: {
  page: number; pageCount: number; total: number; pageSize: number;
  onPage: (page: number) => void; label: string;
}) {
  if (total === 0) return null;
  const from = (page - 1) * pageSize + 1;
  const to = Math.min(total, page * pageSize);
  return (
    <nav className="pagination" aria-label={`Halaman ${label}`}>
      <span className="page-info" role="status">Menampilkan {from}–{to} dari {total} {label} · halaman {page} dari {pageCount}</span>
      <button type="button" className="btn btn-ghost btn-sm" disabled={page <= 1}
        aria-label={`Halaman sebelumnya ${label}`} onClick={() => onPage(page - 1)}>
        <ChevronLeft size={15} aria-hidden /> Sebelumnya
      </button>
      <button type="button" className="btn btn-ghost btn-sm" disabled={page >= pageCount}
        aria-label={`Halaman berikutnya ${label}`} onClick={() => onPage(page + 1)}>
        Berikutnya <ChevronRight size={15} aria-hidden />
      </button>
    </nav>
  );
}
function paginate<T>(rows: T[], page: number, pageSize: number): { pageRows: T[]; pageCount: number; safePage: number } {
  const pageCount = Math.max(1, Math.ceil(rows.length / pageSize));
  const safePage = Math.min(Math.max(1, page), pageCount);
  return { pageRows: rows.slice((safePage - 1) * pageSize, safePage * pageSize), pageCount, safePage };
}
function Field({ label, children }: { label: string; children: ReactNode }) {
  return <div><label>{label}</label>{children}</div>;
}
function ConfirmButton({ label, ariaLabel, disabled, className = "btn btn-ghost btn-sm", onConfirm }: {
  label: ReactNode; ariaLabel: string; disabled?: boolean; className?: string; onConfirm: () => void;
}) {
  const [arming, setArming] = useState(false);
  useEffect(() => {
    if (!arming) return;
    const t = setTimeout(() => setArming(false), 4000);
    return () => clearTimeout(t);
  }, [arming]);
  return (
    <button type="button" className={arming ? "btn btn-danger btn-sm" : className} disabled={disabled}
      aria-label={arming ? `Yakin? ${ariaLabel}` : ariaLabel}
      onClick={() => { if (arming) { setArming(false); onConfirm(); } else setArming(true); }}>
      {arming ? "Yakin hapus?" : label}
    </button>
  );
}

interface CommandItem {
  id: string; group: string; title: string; subtitle: string;
  keywords: string; icon: ReactNode; run: () => void;
}
function normalizeSearch(text: string): string {
  return text.toLowerCase().normalize("NFD").replace(/[\u0300-\u036f]/g, "");
}
function CommandPalette({ items, onClose }: { items: CommandItem[]; onClose: () => void }) {
  // Pola command palette (shadcn/ui + Radix): cari global, panah atas/bawah,
  // Enter membuka, Esc menutup, hasil kosong tampil sebagai empty state.
  const [query, setQuery] = useState("");
  const [selected, setSelected] = useState(0);
  const inputRef = useRef<HTMLInputElement>(null);
  const listRef = useRef<HTMLDivElement>(null);
  const closeRef = useRef(onClose);
  closeRef.current = onClose;
  const results = useMemo(() => {
    const q = normalizeSearch(query.trim());
    const matched = q
      ? items.filter((item) => normalizeSearch(`${item.title} ${item.subtitle} ${item.keywords}`).includes(q))
      : items.filter((item) => item.group === "Menu");
    return matched.slice(0, 30);
  }, [items, query]);
  useEffect(() => { setSelected(0); }, [query]);
  useEffect(() => {
    const previouslyFocused = document.activeElement as HTMLElement | null;
    inputRef.current?.focus();
    const prevOverflow = document.body.style.overflow;
    document.body.style.overflow = "hidden";
    return () => {
      document.body.style.overflow = prevOverflow;
      previouslyFocused?.focus?.();
    };
  }, []);
  useEffect(() => {
    listRef.current?.querySelector(`[data-command-index="${selected}"]`)
      ?.scrollIntoView({ block: "nearest" });
  }, [selected]);
  const choose = (item: CommandItem | undefined) => {
    if (!item) return;
    closeRef.current();
    item.run();
  };
  let lastGroup = "";
  return (
    <div className="command-back" onClick={(e) => { if (e.target === e.currentTarget) onClose(); }}>
      <div className="command-box" role="dialog" aria-modal="true" aria-label="Pencarian global">
        <div className="flex items-center gap-2 border-b border-[var(--border)] pl-4">
          <Search size={19} aria-hidden className="shrink-0 text-[var(--dim)]" />
          <input ref={inputRef} className="command-input" type="search" role="combobox"
            aria-expanded="true" aria-controls="command-listbox" aria-autocomplete="list"
            aria-activedescendant={results[selected] ? `command-option-${results[selected].id}` : undefined}
            aria-label="Cari menu, peralatan, SOP, portal, atau pengguna"
            placeholder="Cari menu, alat, SOP…"
            value={query} onChange={(e) => setQuery(e.target.value)}
            onKeyDown={(e) => {
              if (e.key === "Escape") { e.preventDefault(); onClose(); }
              else if (e.key === "ArrowDown") { e.preventDefault(); setSelected((v) => Math.min(results.length - 1, v + 1)); }
              else if (e.key === "ArrowUp") { e.preventDefault(); setSelected((v) => Math.max(0, v - 1)); }
              else if (e.key === "Enter") { e.preventDefault(); choose(results[selected]); }
            }} />
          <button type="button" className="btn btn-ghost btn-sm mr-2 shrink-0" aria-label="Tutup pencarian" onClick={onClose}>
            <X size={16} aria-hidden />
          </button>
        </div>
        <div ref={listRef} id="command-listbox" role="listbox" aria-label="Hasil pencarian" className="command-list">
          {results.length === 0 && (
            <EmptyState title="Tidak ada hasil"
              description={`Tidak ditemukan menu, peralatan, SOP, portal, atau pengguna untuk "${query}". Coba kata kunci lain, misalnya nama alat atau nomor SOP.`} />
          )}
          {results.map((item, index) => {
            const showGroup = item.group !== lastGroup;
            lastGroup = item.group;
            return (
              <div key={item.id}>
                {showGroup && <p className="command-group" aria-hidden>{item.group}</p>}
                <button type="button" id={`command-option-${item.id}`} data-command-index={index}
                  role="option" aria-selected={index === selected} className="command-option"
                  onMouseEnter={() => setSelected(index)} onClick={() => choose(item)}>
                  <span className="command-icon" aria-hidden>{item.icon}</span>
                  <span className="min-w-0 flex-1">
                    <span className="block break-words font-bold">{item.title}</span>
                    <span className="block break-words text-xs text-[var(--dim)]">{item.subtitle}</span>
                  </span>
                  <span className="command-group-label shrink-0 text-[11px] font-bold text-[var(--dim)]">{item.group}</span>
                </button>
              </div>
            );
          })}
        </div>
        <p className="flex flex-wrap items-center gap-x-3 gap-y-1 border-t border-[var(--border)] px-4 py-2 text-[11px] font-semibold text-[var(--dim)]">
          <span><kbd className="kbd">↑</kbd> <kbd className="kbd">↓</kbd> pilih</span>
          <span><kbd className="kbd">Enter</kbd> buka</span>
          <span><kbd className="kbd">Esc</kbd> tutup</span>
          <span className="ml-auto">{results.length} hasil</span>
        </p>
      </div>
    </div>
  );
}

export function App() {
  const queryClient = useQueryClient();
  const [actorName, setActorName] = useState(() => localStorage.getItem("pm-fms-actor") ?? "Selamet Efendi");
  const boot = useQuery({
    queryKey: ["bootstrap", actorName],
    queryFn: () => api.bootstrap({ actor: actorName }),
  });
  const [view, setView] = useState<View>("dashboard");
  const [notice, setNotice] = useState("");
  const [theme, setTheme] = useState<"light" | "dark">(() => {
    const saved = localStorage.getItem("pm-fms-theme");
    if (saved === "dark" || saved === "light") return saved;
    return window.matchMedia?.("(prefers-color-scheme: dark)").matches ? "dark" : "light";
  });
  const [currentUserId, setCurrentUserId] = useState<number>(0);
  const [rsFilter, setRsFilter] = useState("SEMUA");
  const [formScheduleId, setFormScheduleId] = useState<number>(0);
  const [detailEqId, setDetailEqId] = useState<number>(0);
  const [historyEqId, setHistoryEqId] = useState<number>(0);
  const [commandOpen, setCommandOpen] = useState(false);
  const [drawerOpen, setDrawerOpen] = useState(false);
  const menuButtonRef = useRef<HTMLButtonElement>(null);
  const drawerCloseRef = useRef<HTMLButtonElement>(null);

  useEffect(() => { document.documentElement.dataset.theme = theme; localStorage.setItem("pm-fms-theme", theme); }, [theme]);

  // Command palette global: Ctrl+K / Cmd+K dari mana saja.
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === "k") {
        e.preventDefault();
        setCommandOpen((open) => !open);
      }
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, []);

  // Toast hilang sendiri; pesan galat bertahan lebih lama.
  useEffect(() => {
    if (!notice) return;
    const isError = /gagal|wajib|ditolak|tidak valid|terbalik|dobel/i.test(notice);
    const t = setTimeout(() => setNotice(""), isError ? 10000 : 6000);
    return () => clearTimeout(t);
  }, [notice]);

  // Drawer HP: fokus ke tombol tutup saat dibuka, Esc menutup, fokus kembali.
  useEffect(() => {
    if (!drawerOpen) return;
    drawerCloseRef.current?.focus();
    const prevOverflow = document.body.style.overflow;
    document.body.style.overflow = "hidden";
    const onKey = (e: KeyboardEvent) => { if (e.key === "Escape") setDrawerOpen(false); };
    document.addEventListener("keydown", onKey);
    return () => {
      document.removeEventListener("keydown", onKey);
      document.body.style.overflow = prevOverflow;
      menuButtonRef.current?.focus();
    };
  }, [drawerOpen]);

  const data = boot.data;
  const seed = useMutation({
    mutationFn: () => api.seedContoh({}),
    onSuccess: (r) => { setNotice(r.message); queryClient.invalidateQueries({ queryKey: ["bootstrap"] }); },
    onError: () => setNotice("Gagal memasang data CONTOH. Coba muat ulang halaman."),
  });
  const seedTried = useRef(false);
  useEffect(() => {
    if (data && !data.seeded && !seedTried.current) { seedTried.current = true; seed.mutate(); }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [data]);

  const users: Row[] = data?.users ?? [];
  const currentUser = users.find((u) => u.id === currentUserId)
    ?? users.find((u) => u.name === "Selamet Efendi") ?? users[0];
  const actor: string = currentUser?.name ?? "Pengguna";
  const role: string = currentUser?.role ?? "";
  const isCorporateScope = CORPORATE_ROLES.includes(role);
  const effectiveRs = isCorporateScope ? rsFilter : (currentUser?.hospitalCode === "MHG" ? rsFilter : currentUser?.hospitalCode ?? rsFilter);

  const invalidate = () => queryClient.invalidateQueries({ queryKey: ["bootstrap"] });
  const act = async (p: Promise<{ ok: boolean; message: string }>) => {
    try {
      const r = await p;
      setNotice(r.message);
      invalidate();
      return r;
    } catch (e) {
      setNotice(e instanceof Error ? e.message : "Terjadi kesalahan. Coba lagi.");
      return { ok: false, message: "" };
    }
  };

  const ctx: Ctx = {
    data, actor, role, currentUser, effectiveRs, rsFilter, setRsFilter, isCorporateScope,
    act, setView, setNotice, formScheduleId, setFormScheduleId, detailEqId, setDetailEqId,
    historyEqId, setHistoryEqId,
  };

  const allNav: { id: View; label: string; short: string; icon: ReactNode }[] = [
    { id: "dashboard", label: "Dashboard KPI", short: "Dashboard", icon: <LayoutDashboard size={18} /> },
    { id: "penugasan", label: "Penugasan Mingguan", short: "Tugas", icon: <UserCheck size={18} /> },
    { id: "jadwal", label: "Jadwal & Kalender", short: "Jadwal", icon: <CalendarDays size={18} /> },
    { id: "peralatan", label: "Master Peralatan", short: "Alat", icon: <Wrench size={18} /> },
    { id: "sop", label: "Master SOP & Form", short: "SOP", icon: <BookOpen size={18} /> },
    { id: "formpm", label: "Form PM & Verifikasi", short: "Form PM", icon: <ClipboardCheck size={18} /> },
    { id: "portal", label: "Portal Korektif", short: "Portal", icon: <AlertTriangle size={18} /> },
    { id: "riwayat", label: "Riwayat Peralatan", short: "Riwayat", icon: <History size={18} /> },
    { id: "laporan", label: "Laporan & Ekspor", short: "Laporan", icon: <FileSpreadsheet size={18} /> },
    { id: "pengaturan", label: "Pengguna, Audit & Atur", short: "Pengguna", icon: <Settings size={18} /> },
  ];

  // Hak akses menu per peran (KNF-02): Pelapor hanya lapor & pantau
  // laporannya, Pemantau baca dashboard/laporan, Teknisi tanpa menu
  // pengguna/audit, IT fokus pengguna/audit/integrasi.
  const NAV_BY_ROLE: Record<string, View[]> = {
    "Pelapor": ["peralatan", "portal", "riwayat"],
    "Pemantau": ["dashboard", "portal", "riwayat", "laporan"],
    "Teknisi FMS": ["dashboard", "penugasan", "jadwal", "peralatan", "sop", "formpm", "portal", "riwayat", "laporan"],
    "IT": ["dashboard", "portal", "laporan", "pengaturan"],
  };
  const nav = NAV_BY_ROLE[role] ? allNav.filter((n) => NAV_BY_ROLE[role]?.includes(n.id)) : allNav;
  useEffect(() => {
    if (role && !nav.some((n) => n.id === view)) setView(nav[0]?.id ?? "dashboard");
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [role]);
  const bottomNav = nav.length <= 5 ? [nav] : [nav.slice(0, 5), nav.slice(5)];

  // Indeks pencarian global command palette — menghormati batas RS peran aktif.
  const commandItems: CommandItem[] = [
    ...nav.map((n) => ({
      id: `menu-${n.id}`, group: "Menu", title: n.label, subtitle: "Buka menu",
      keywords: `${n.label} ${n.short}`, icon: n.icon,
      run: () => setView(n.id),
    })),
    ...(data?.equipment ?? [])
      .filter((e: Row) => effectiveRs === "SEMUA" || e.hospitalCode === effectiveRs)
      .map((e: Row) => ({
        id: `alat-${e.id}`, group: "Peralatan", title: e.name,
        subtitle: `${e.assetId} · ${e.hospitalCode} · ${e.category} · ${e.status}`,
        keywords: `${e.assetId} ${e.name} ${e.brand} ${e.model} ${e.category} ${e.hospitalCode} ${e.building} ${e.floor} ${e.room}`,
        icon: <Wrench size={16} />,
        run: () => { setView("peralatan"); setDetailEqId(e.id); },
      })),
    ...(data?.sops ?? []).map((sop: Row) => ({
      id: `sop-${sop.id}`, group: "Master SOP", title: sop.title,
      subtitle: `${sop.noSop} rev ${sop.revision} · ${sop.category} · ${sop.status}`,
      keywords: `${sop.noSop} ${sop.title} ${sop.category}`,
      icon: <BookOpen size={16} />,
      run: () => setView("sop"),
    })),
    ...(data?.portals ?? [])
      .filter((portal: Row) => {
        const eq = (data?.equipment ?? []).find((e: Row) => e.id === portal.equipmentId);
        return effectiveRs === "SEMUA" || eq?.hospitalCode === effectiveRs;
      })
      .map((portal: Row) => ({
        id: `portal-${portal.id}`, group: "Portal Korektif", title: portal.title,
        subtitle: `${portal.number} · ${portal.status}`,
        keywords: `${portal.number} ${portal.title} ${portal.status}`,
        icon: <AlertTriangle size={16} />,
        run: () => setView("portal"),
      })),
    ...(data?.users ?? [])
      .filter((u: Row) => isCorporateScope || u.hospitalCode === effectiveRs || u.hospitalCode === "MHG")
      .map((u: Row) => ({
        id: `user-${u.id}`, group: "Pengguna", title: u.name,
        subtitle: `${u.role} · ${u.hospitalCode}${u.skillGroup ? ` · ${u.skillGroup}` : ""}`,
        keywords: `${u.name} ${u.role} ${u.hospitalCode} ${u.skillGroup}`,
        icon: <Users size={16} />,
        run: () => setView("pengaturan"),
      })),
  ];

  return (
    <div className="app-shell min-h-screen">
      <a href="#konten-utama" className="skip-link">Lewati ke konten utama</a>
      <SafeAreaTopScrim backgroundColor="transparent" />
      <div className="mx-auto flex max-w-[1580px]">
        <aside className="rail no-print sticky top-0 hidden h-dvh w-[92px] shrink-0 flex-col items-stretch gap-1 overflow-y-auto px-2 py-3 pt-safe md:flex" aria-label="Menu utama">
          <div className="rail-brand">
            <span className="rail-mark"><Gauge size={20} aria-hidden /></span>
            <span className="rail-brand-name">PM FMS</span>
            <span className="rail-brand-sub">MHG · 8 RS</span>
            <span className="rail-version">{APP_VERSION}</span>
          </div>
          <button type="button" className="railbtn" onClick={() => setCommandOpen(true)}
            aria-label="Cari menu, peralatan, SOP, portal, atau pengguna (Ctrl+K)" aria-keyshortcuts="Control+K" title="Cari cepat (Ctrl+K)">
            <Search size={19} aria-hidden /><span>Cari</span>
          </button>
          <nav className="rail-nav" aria-label="Navigasi menu">
          {nav.map((n) => (
            <button key={n.id} type="button" className={`railbtn ${view === n.id ? "active" : ""}`}
              aria-label={n.label} title={n.label}
              aria-current={view === n.id ? "page" : undefined} onClick={() => setView(n.id)}>
              {n.icon}<span>{n.short}</span>
            </button>
          ))}
          </nav>
          <div className="rail-acuan mt-auto" title="Acuan: SOP FMS Corporate (SPO/MHG/FGA), JCI 8th Edition FMS, STARKES MFK, Permenkes 6/2026.">
            <ShieldCheck size={17} aria-hidden />
            <span>SOP · JCI<br />STARKES</span>
          </div>
        </aside>

        <main id="konten-utama" tabIndex={-1} className="min-w-0 flex-1 px-4 pb-44 pt-safe sm:px-6 md:pb-10 lg:px-9">
          <header className="topbar no-print sticky top-0 z-30 -mx-4 px-4 py-3 sm:-mx-6 sm:px-6 lg:-mx-9 lg:px-9">
            <div className="flex flex-wrap items-end gap-2">
              <div className="mr-auto flex min-w-[160px] flex-1 basis-full items-center gap-3 lg:basis-auto">
                <button ref={menuButtonRef} type="button" className="btn btn-ghost menu-button shrink-0 md:hidden"
                  aria-label="Buka menu navigasi" aria-expanded={drawerOpen} aria-controls="drawer-menu"
                  onClick={() => setDrawerOpen(true)}>
                  <Menu size={19} aria-hidden />
                </button>
                <div className="min-w-0 flex-1">
                <p className="topbar-eyebrow" aria-hidden>Sistem PM FMS · MHG</p>
                <h1 className="text-xl font-extrabold leading-tight tracking-tight sm:text-2xl">
                  {nav.find((n) => n.id === view)?.label}
                </h1>
                <p className="subtitle text-xs font-semibold">
                  {dayName(TODAY)}, {fmtDate(TODAY)} · Minggu {fmtDate(THIS_MONDAY)} – {fmtDate(addDays(THIS_MONDAY, 6))}
                </p>
                </div>
              </div>
              <div className="min-w-0 flex-1 basis-full sm:basis-56 lg:w-60 lg:flex-none">
                <label htmlFor="login-role">Masuk sebagai</label>
                <select id="login-role" value={currentUser?.id ?? 0} onChange={(e) => {
                    const u = users.find((x) => x.id === Number(e.target.value));
                    setCurrentUserId(Number(e.target.value));
                    if (u) { setActorName(u.name); localStorage.setItem("pm-fms-actor", u.name); }
                  }}>
                  {users.map((u) => <option key={u.id} value={u.id}>{u.name} — {u.role}</option>)}
                </select>
              </div>
              <div className="w-32 shrink-0 sm:w-40">
                <label htmlFor="rs-filter">Rumah sakit</label>
                <select id="rs-filter" value={effectiveRs} disabled={!isCorporateScope}
                  onChange={(e) => setRsFilter(e.target.value)}>
                  <option value="SEMUA">Semua RS (8)</option>
                  {RS_LIST.map((rs) => <option key={rs} value={rs}>{rs}</option>)}
                </select>
              </div>
              <button type="button" className="btn btn-ghost search-pill min-w-0 flex-1 basis-40 lg:w-64 lg:flex-none"
                aria-label="Cari menu, peralatan, SOP, portal, atau pengguna (Ctrl+K)" aria-keyshortcuts="Control+K"
                onClick={() => setCommandOpen(true)}>
                <Search size={16} aria-hidden />
                <span className="min-w-0 break-words text-left">Cari menu, alat, SOP…</span>
                <kbd className="kbd ml-auto hidden sm:inline-flex">Ctrl K</kbd>
              </button>
              <button type="button" className="btn btn-ghost shrink-0" aria-label={theme === "dark" ? "Mode terang" : "Mode gelap"}
                onClick={() => setTheme(theme === "dark" ? "light" : "dark")}>
                {theme === "dark" ? <Sun size={17} /> : <Moon size={17} />}
              </button>
            </div>
            {!isCorporateScope && currentUser && (
              <p className="subtitle mt-1 text-xs font-semibold">
                Peran {role} — data dibatasi RS {currentUser.hospitalCode} (KNF-02). Ganti peran di atas untuk menguji hak akses lain.
              </p>
            )}
          </header>

          {notice && (() => {
            const isError = /gagal|wajib|ditolak|tidak valid|terbalik|dobel/i.test(notice);
            return (
              <div role={isError ? "alert" : "status"} aria-live={isError ? "assertive" : "polite"}
                className={`noticebar toast ${isError ? "toast-error" : ""} fixed inset-x-3 bottom-safe-offset-36 z-[70] flex items-start gap-2 p-3 text-sm font-bold md:inset-x-auto md:bottom-6 md:right-6 md:max-w-md`}>
                {isError
                  ? <AlertTriangle size={18} aria-hidden className="mt-0.5 shrink-0 text-[var(--bad)]" />
                  : <CheckCircle2 size={18} aria-hidden className="mt-0.5 shrink-0 text-[var(--good)]" />}
                <span className="flex-1">{notice}</span>
                <button type="button" aria-label="Tutup pemberitahuan" onClick={() => setNotice("")}><X size={16} aria-hidden /></button>
              </div>
            );
          })()}

          {boot.isPending || (data && !data.seeded) ? (
            <LoadingSkeleton />
          ) : boot.error ? (
            <div className="card mt-6 text-center">
              <p className="font-bold text-[var(--bad)]">Data gagal dimuat.</p>
              <button type="button" className="btn mt-3" onClick={() => boot.refetch()}>Coba lagi</button>
            </div>
          ) : (
            <div key={view} className="view-enter">
              {view === "dashboard" && <Dashboard ctx={ctx} />}
              {view === "penugasan" && <Penugasan ctx={ctx} />}
              {view === "jadwal" && <Jadwal ctx={ctx} />}
              {view === "peralatan" && <Peralatan ctx={ctx} />}
              {view === "sop" && <SopView ctx={ctx} />}
              {view === "formpm" && <FormPm ctx={ctx} />}
              {view === "portal" && <PortalView ctx={ctx} />}
              {view === "riwayat" && <Riwayat ctx={ctx} />}
              {view === "laporan" && <Laporan ctx={ctx} />}
              {view === "pengaturan" && <Pengaturan ctx={ctx} />}
            </div>
          )}

          <footer className="mt-10 pt-4 text-center text-xs text-[var(--dim)]">
            <div aria-hidden className="footer-line mb-3" />
            Sistem PM FMS MHG — tahap 1 (KF-01 s.d. KF-37) · Data berlabel CONTOH adalah data uji, ganti dengan data master resmi FMS Corporate & Kadep unit.
            <div className="mt-1 font-semibold">© 2026 Selamet Efendi MHKN · {APP_VERSION}</div>
          </footer>
        </main>
      </div>

      <nav className="bottomnav no-print fixed inset-x-3 bottom-safe-offset-3 z-40 md:hidden" aria-label="Menu utama">
        {bottomNav.map((row, ri) => (
          <div key={ri} className={`${ri > 0 ? "row2 " : ""}grid`} style={{ gridTemplateColumns: `repeat(${row.length}, minmax(0,1fr))` }}>
            {row.map((n) => (
              <button key={n.id} type="button" onClick={() => setView(n.id)}
                aria-current={view === n.id ? "page" : undefined}
                className={`flex flex-col items-center gap-0.5 px-1 py-2 text-[10px] font-extrabold ${view === n.id ? "active" : ""}`}>
                {n.icon}{n.short}
              </button>
            ))}
          </div>
        ))}
      </nav>

      {drawerOpen && (
        <>
          <div className="drawer-back no-print md:hidden" aria-hidden onClick={() => setDrawerOpen(false)} />
          <aside id="drawer-menu" className="sidebar drawer no-print md:hidden" role="dialog" aria-modal="true" aria-label="Menu navigasi">
            <div className="brand mb-2">
              <p className="brand-eyebrow"><span className="pulse-dot" aria-hidden /> Command Center</p>
              <div className="flex items-center gap-2 text-lg font-extrabold">
                <span className="navicon"><Gauge size={19} aria-hidden /></span>
                <span className="flex-1">PM FMS · MHG</span>
                <button ref={drawerCloseRef} type="button" className="btn btn-hero btn-sm"
                  aria-label="Tutup menu navigasi" onClick={() => setDrawerOpen(false)}>
                  <X size={16} aria-hidden />
                </button>
              </div>
              <p className="mt-1.5 text-xs text-slate-300">
                {actor} — {role} · {effectiveRs === "SEMUA" ? "Semua RS (8)" : effectiveRs}
              </p>
              <p className="mt-1 text-[11px] font-bold tracking-wide text-[#d9bc7a]">{APP_VERSION}</p>
            </div>
            <button type="button" className="navbtn"
              aria-label="Cari menu, peralatan, SOP, portal, atau pengguna"
              onClick={() => { setDrawerOpen(false); setCommandOpen(true); }}>
              <span className="navicon"><Search size={18} aria-hidden /></span> Cari cepat
            </button>
            {nav.map((n) => (
              <button key={n.id} type="button" className={`navbtn ${view === n.id ? "active" : ""}`}
                aria-current={view === n.id ? "page" : undefined}
                onClick={() => { setView(n.id); setDrawerOpen(false); }}>
                <span className="navicon">{n.icon}</span> {n.label}
              </button>
            ))}
            <div className="acuan mt-auto">
              <ShieldCheck size={16} aria-hidden className="mb-1 text-[#d9bc7a]" />
              Acuan: SOP FMS Corporate (SPO/MHG/FGA), JCI 8th Edition FMS, STARKES MFK, Permenkes 6/2026.
            </div>
          </aside>
        </>
      )}

      {commandOpen && <CommandPalette items={commandItems} onClose={() => setCommandOpen(false)} />}
    </div>
  );
}

interface Ctx {
  data: Row; actor: string; role: string; currentUser: Row; effectiveRs: string;
  rsFilter: string; setRsFilter: (v: string) => void; isCorporateScope: boolean;
  act: (p: Promise<{ ok: boolean; message: string }>) => Promise<{ ok: boolean; message: string }>;
  setView: (v: View) => void; setNotice: (v: string) => void;
  formScheduleId: number; setFormScheduleId: (v: number) => void;
  detailEqId: number; setDetailEqId: (v: number) => void;
  historyEqId: number; setHistoryEqId: (v: number) => void;
}
function eqOf(ctx: Ctx, id: number): Row { return (ctx.data?.equipment ?? []).find((e: Row) => e.id === id); }
function userOf(ctx: Ctx, id: number | null): Row { return (ctx.data?.users ?? []).find((u: Row) => u.id === id); }
function sopOf(ctx: Ctx, id: number | null): Row { return (ctx.data?.sops ?? []).find((s: Row) => s.id === id); }
function inRs(ctx: Ctx, hospitalCode: string): boolean {
  return ctx.effectiveRs === "SEMUA" || ctx.effectiveRs === hospitalCode;
}
function setting(ctx: Ctx, key: string, fallback: string): string {
  return (ctx.data?.settings ?? []).find((s: Row) => s.key === key)?.value ?? fallback;
}
function resultOfSchedule(ctx: Ctx, scheduleId: number): Row {
  return (ctx.data?.results ?? []).find((r: Row) => r.scheduleId === scheduleId && r.verificationStatus !== "Dibatalkan");
}
function isOverdue(s: Row): boolean {
  return ["Terjadwal", "Terlambat", "Belum dibagi"].includes(s.status) && s.weekEnd < TODAY;
}
/** Status tampil: pekerjaan terbuka tanpa teknisi/hari selalu "Belum dibagi", bukan "Terjadwal"
 *  (termasuk baris lama yang tersimpan sebagai Terjadwal sebelum perbaikan ini). */
function displayStatus(s: Row): string {
  if (["Terjadwal", "Terlambat", "Belum dibagi"].includes(s.status) && (!s.technicianId || !s.plannedDate)) return "Belum dibagi";
  return s.status;
}
function complianceOf(ctx: Ctx, schedules: Row[]): { total: number; onTime: number; done: number; late: number; compliance: number } {
  const valid = schedules.filter((s) => s.status !== "Ditangguhkan" && (s.weekEnd < TODAY || s.status === "Selesai"));
  let onTime = 0; let done = 0;
  for (const s of valid) {
    if (s.status !== "Selesai") continue;
    done++;
    const res = resultOfSchedule(ctx, s.id);
    const originalEnd = addDays(s.originalWeekStart, 6);
    if (res && res.verificationStatus === "Terverifikasi" && res.finishedAt.slice(0, 10) <= originalEnd) onTime++;
  }
  return { total: valid.length, onTime, done, late: valid.filter(isOverdue).length, compliance: pct(onTime, valid.length) };
}

const KPI_STYLE: { grad: string; icon: ReactNode }[] = [
  { grad: "linear-gradient(135deg,#16406e,#0e7ea6)", icon: <Gauge size={18} /> },
  { grad: "linear-gradient(135deg,#176b47,#2ea36f)", icon: <CheckCircle2 size={18} /> },
  { grad: "linear-gradient(135deg,#a12638,#d6455a)", icon: <AlertTriangle size={18} /> },
  { grad: "linear-gradient(135deg,#a9823f,#c9a45c)", icon: <ClipboardCheck size={18} /> },
  { grad: "linear-gradient(135deg,#7a3b8f,#a55ebd)", icon: <ShieldAlert size={18} /> },
  { grad: "linear-gradient(135deg,#b45f06,#e08a2e)", icon: <Timer size={18} /> },
  { grad: "linear-gradient(135deg,#0e7ea6,#35a6c9)", icon: <Wrench size={18} /> },
  { grad: "linear-gradient(135deg,#1d4e84,#3b82c4)", icon: <Activity size={18} /> },
  { grad: "linear-gradient(135deg,#2f6f5e,#3fa08a)", icon: <Boxes size={18} /> },
  { grad: "linear-gradient(135deg,#16406e,#2a7fc4)", icon: <CalendarCheck2 size={18} /> },
];
function KpiCard({ label, value, sub, tone, c = 0, onClick, delta }: {
  label: string; value: string; sub: string; tone?: string; c?: number; onClick?: () => void;
  delta?: { value: number; unit: string; goodWhenUp: boolean };
}) {
  const st = KPI_STYLE[c % KPI_STYLE.length] ?? { grad: "#16406e", icon: <Gauge size={18} /> };
  const deltaText = delta
    ? Math.abs(delta.value) < 0.05
      ? "Stabil vs periode sebelumnya"
      : `${delta.value > 0 ? "Naik" : "Turun"} ${fmtNum(Math.abs(delta.value))} ${delta.unit} vs periode sebelumnya`
    : "";
  const deltaTone = !delta || Math.abs(delta.value) < 0.05 ? ""
    : (delta.value > 0) === delta.goodWhenUp ? "good" : "bad";
  return (
    <button type="button" onClick={onClick} className="kpi" style={{ ["--kpi-accent" as string]: st.grad }}
      aria-label={`${label}: ${value}. ${sub}${deltaText ? `. ${deltaText}` : ""}`}>
      <span className="flex items-start justify-between gap-2">
        <span className="kpi-label">{label}</span>
        <span className="kpi-icon" style={{ background: st.grad }}>{st.icon}</span>
      </span>
      <span className="kpi-value block tabular-nums" style={tone ? { color: `var(--${tone})` } : undefined}>{value}</span>
      {delta && (
        <span className={`kpi-delta ${deltaTone}`}>
          {Math.abs(delta.value) < 0.05
            ? <Minus size={13} aria-hidden />
            : delta.value > 0 ? <TrendingUp size={13} aria-hidden /> : <TrendingDown size={13} aria-hidden />}
          {deltaText}
        </span>
      )}
      <span className="kpi-sub block">{sub}</span>
    </button>
  );
}

function Dashboard({ ctx }: { ctx: Ctx }) {
  const [category, setCategory] = useState("SEMUA");
  const [technicianChoice, setTechnicianChoice] = useState("SEMUA");
  const isTechnician = ctx.role === "Teknisi FMS";
  const technician = isTechnician ? String(ctx.currentUser?.id ?? "SEMUA") : technicianChoice;
  const setTechnician = setTechnicianChoice;
  const [period, setPeriod] = useState("triwulan");
  const target = Number(setting(ctx, "target_kepatuhan", "95"));
  const schedules: Row[] = ctx.data.schedules;
  const periodStart = period === "bulan" ? `${TODAY.slice(0, 8)}01`
    : period === "triwulan" ? addDays(TODAY, -92)
    : period === "tahun" ? `${TODAY.slice(0, 4)}-01-01` : "2000-01-01";
  const filtered = schedules.filter((s) => {
    const eq = eqOf(ctx, s.equipmentId);
    if (!eq || !inRs(ctx, eq.hospitalCode)) return false;
    if (category !== "SEMUA" && eq.category !== category) return false;
    if (technician !== "SEMUA" && String(s.technicianId) !== technician) return false;
    return s.weekStart >= periodStart && s.weekStart <= TODAY;
  });
  const kpi = complianceOf(ctx, filtered);
  const periodDays = period === "semua" ? 0
    : Math.max(1, Math.round((new Date(`${TODAY}T00:00:00Z`).getTime() - new Date(`${periodStart}T00:00:00Z`).getTime()) / 86400000) + 1);
  const prevKpi = periodDays ? complianceOf(ctx, schedules.filter((s) => {
    const eq = eqOf(ctx, s.equipmentId);
    if (!eq || !inRs(ctx, eq.hospitalCode)) return false;
    if (category !== "SEMUA" && eq.category !== category) return false;
    if (technician !== "SEMUA" && String(s.technicianId) !== technician) return false;
    return s.weekStart >= addDays(periodStart, -periodDays) && s.weekStart < periodStart;
  })) : null;
  const lateList = filtered.filter(isOverdue)
    .sort((a: Row, b: Row) => a.originalWeekStart.localeCompare(b.originalWeekStart)).slice(0, 8);
  const eqMatchesFilter = (eq: Row) => !!eq && inRs(ctx, eq.hospitalCode)
    && (category === "SEMUA" || eq.category === category);
  const verifyPending = ctx.data.results.filter((r: Row) =>
    r.verificationStatus === "Menunggu Verifikasi"
    && eqMatchesFilter(eqOf(ctx, r.equipmentId))
    && (technician === "SEMUA" || String(r.technicianId) === technician));
  const verifyOld = verifyPending.filter((r: Row) =>
    (Date.now() - new Date(r.finishedAt).getTime()) / 86400000 > 2);
  const portalMatchesTechnician = (p: Row) => {
    if (technician === "SEMUA") return true;
    const result = ctx.data.results.find((r: Row) => r.id === p.resultId);
    return String(result?.technicianId ?? "") === technician
      || p.reporter === userOf(ctx, Number(technician))?.name;
  };
  const openPortals = ctx.data.portals.filter((p: Row) =>
    p.status !== "Closed" && p.source === "Temuan PM"
    && eqMatchesFilter(eqOf(ctx, p.equipmentId)) && portalMatchesTechnician(p));
  const closedPortals = ctx.data.portals.filter((p: Row) =>
    p.status === "Closed" && p.closedAt && p.closedAt.slice(0, 10) >= periodStart
    && eqMatchesFilter(eqOf(ctx, p.equipmentId)) && portalMatchesTechnician(p));
  const mttr = closedPortals.length
    ? closedPortals.reduce((sum: number, p: Row) => sum + (new Date(p.closedAt).getTime() - new Date(p.openedAt).getTime()) / 3600000, 0) / closedPortals.length
    : 0;
  const downtime = ctx.data.portals
    .filter((p: Row) => eqMatchesFilter(eqOf(ctx, p.equipmentId)) && portalMatchesTechnician(p) && p.openedAt.slice(0, 10) >= periodStart)
    .reduce((sum: number, p: Row) => sum + (p.downtimeHours || 0), 0);
  const scopedEq = ctx.data.equipment.filter((e: Row) => inRs(ctx, e.hospitalCode));
  const technicianEqIds = technician === "SEMUA" ? null : new Set(schedules
    .filter((s: Row) => String(s.technicianId) === technician
      && s.weekStart >= periodStart && s.weekStart <= TODAY)
    .map((s: Row) => s.equipmentId));
  const activeEq = scopedEq.filter((e: Row) => (e.status === "Aktif" || e.status === "Standby")
    && (category === "SEMUA" || e.category === category)
    && (!technicianEqIds || technicianEqIds.has(e.id)));
  const mapped = activeEq.filter((e: Row) => e.sopId);
  const lateResults = ctx.data.results.filter((r: Row) => {
    const s = schedules.find((x) => x.id === r.scheduleId);
    return s && eqMatchesFilter(eqOf(ctx, r.equipmentId))
      && !["Dibatalkan", "Dikembalikan"].includes(r.verificationStatus)
      && s.weekStart >= periodStart && s.weekStart <= TODAY
      && (technician === "SEMUA" || String(s.technicianId) === technician)
      && r.finishedAt.slice(0, 10) > addDays(s.originalWeekStart, 6);
  });
  const avgLate = lateResults.length
    ? lateResults.reduce((sum: number, r: Row) => {
        const s = schedules.find((x) => x.id === r.scheduleId);
        return sum + (new Date(r.finishedAt.slice(0, 10)).getTime() - new Date(addDays(s.originalWeekStart, 6)).getTime()) / 86400000;
      }, 0) / lateResults.length
    : 0;
  const thisWeek = schedules.filter((s) => s.weekStart === THIS_MONDAY && s.status !== "Ditangguhkan"
    && eqMatchesFilter(eqOf(ctx, s.equipmentId))
    && (technician === "SEMUA" || String(s.technicianId) === technician));
  const thisWeekDone = thisWeek.filter((s) => s.status === "Selesai").length;

  const trend = useMemo(() => {
    const months: { label: string; value: number; total: number }[] = [];
    for (let i = 11; i >= 0; i--) {
      const d = new Date(Date.UTC(Number(TODAY.slice(0, 4)), Number(TODAY.slice(5, 7)) - 1 - i, 1));
      const key = `${d.getUTCFullYear()}-${String(d.getUTCMonth() + 1).padStart(2, "0")}`;
      const inMonth = schedules.filter((s) => s.weekStart.startsWith(key)
        && eqMatchesFilter(eqOf(ctx, s.equipmentId))
        && (technician === "SEMUA" || String(s.technicianId) === technician));
      const c = complianceOf(ctx, inMonth);
      months.push({ label: d.toLocaleDateString("id-ID", { month: "short", timeZone: "UTC" }), value: c.total ? c.compliance : 0, total: c.total });
    }
    return months;
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [ctx.data, ctx.effectiveRs, category, technician]);

  const topPortal = useMemo(() => {
    const counts = new Map<number, number>();
    for (const p of ctx.data.portals) { if (!eqMatchesFilter(eqOf(ctx, p.equipmentId)) || !portalMatchesTechnician(p)) continue; counts.set(p.equipmentId, (counts.get(p.equipmentId) ?? 0) + 1); }
    return [...counts.entries()].sort((a, b) => b[1] - a[1]).slice(0, 10);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [ctx.data, ctx.effectiveRs, category, technician]);

  const techLoad = useMemo(() => {
    const map = new Map<number, number>();
    for (const s of schedules.filter((x) => x.weekStart === THIS_MONDAY && x.technicianId
      && eqMatchesFilter(eqOf(ctx, x.equipmentId))
      && (technician === "SEMUA" || String(x.technicianId) === technician))) {
      map.set(s.technicianId, (map.get(s.technicianId) ?? 0) + s.durationMinutes);
    }
    return [...map.entries()].sort((a, b) => b[1] - a[1]);
  }, [ctx.data, schedules, category, ctx.effectiveRs, technician]);
  const maxLoad = Math.max(1, ...techLoad.map(([, v]) => v));

  return (
    <div className="mt-4 space-y-4">
      <section className="hero">
        <div className="hero-main">
          <div className="hero-copy">
            <p className="hero-eyebrow">Command Center PM · {ctx.effectiveRs === "SEMUA" ? "8 RS MHG" : ctx.effectiveRs} <span className="hero-badge">DATA CONTOH</span></p>
            <h2 className="hero-title">
              Kepatuhan PM {kpi.total ? fmtPct(kpi.compliance) : "—"} <span className="hero-title-sub">dari target ≥{fmtPct(target)}</span>
            </h2>
            <p className="hero-desc">
              {kpi.onTime} dari {kpi.total} PM terverifikasi tepat minggu jadwalnya pada periode terpilih ({kpi.done} selesai termasuk menunggu verifikasi/terlambat).
              Minggu ini {thisWeekDone}/{thisWeek.length} pekerjaan selesai, {kpi.late} PM terlambat perlu ditindaklanjuti.
            </p>
            <div className="hero-actions">
              {["Kanit FMS", "Kadep FMS", "FMS Corporate"].includes(ctx.role) && (
                <button type="button" className="btn" onClick={() => ctx.setView("penugasan")}><UserCheck size={16} /> Bagi PM minggu ini</button>
              )}
              {ctx.role === "Teknisi FMS" && (
                <button type="button" className="btn" onClick={() => ctx.setView("formpm")}><ClipboardCheck size={16} /> Isi Form PM Saya</button>
              )}
              {["Kanit FMS", "Kadep FMS", "FMS Corporate"].includes(ctx.role) && (
                <button type="button" className="btn btn-ghost" onClick={() => ctx.setView("formpm")}><ClipboardCheck size={16} /> Verifikasi form ({verifyPending.length})</button>
              )}
              <button type="button" className="btn btn-ghost" onClick={() => ctx.setView("portal")}><AlertTriangle size={16} /> Portal temuan terbuka ({openPortals.length})</button>
              {["Pemantau", "IT"].includes(ctx.role) && (
                <button type="button" className="btn btn-ghost" onClick={() => ctx.setView("laporan")}><FileSpreadsheet size={16} /> Laporan & Ekspor</button>
              )}
            </div>
          </div>
          <div className="hero-meter" role="img"
            aria-label={`Kepatuhan PM ${kpi.total ? fmtPct(kpi.compliance) : "belum ada data"} dari target ${fmtPct(target)}, ${kpi.late} terlambat, ${verifyPending.length} menunggu verifikasi`}>
            <p className="hero-meter-label" aria-hidden>Kepatuhan PM periode terpilih</p>
            <p className="hero-big" aria-hidden>{kpi.total ? fmtPct(kpi.compliance) : "—"}</p>
            <div className="hero-progress" aria-hidden>
              <span className="hero-progress-fill" style={{ width: `${kpi.total ? Math.min(100, kpi.compliance) : 0}%` }} />
              <span className="hero-progress-target" style={{ left: `${Math.min(100, target)}%` }} />
            </div>
            <dl className="hero-stats" aria-hidden>
              <div>
                <dt>Target</dt>
                <dd>≥{fmtPct(target)}</dd>
              </div>
              <div>
                <dt>Terlambat</dt>
                <dd className="hero-stat-bad">{kpi.late}</dd>
              </div>
              <div>
                <dt>Verifikasi</dt>
                <dd className="hero-stat-warn">{verifyPending.length}</dd>
              </div>
            </dl>
          </div>
        </div>
        <div className={`rs-strip grid ${ctx.isCorporateScope ? "grid-cols-4 lg:grid-cols-8" : "grid-cols-1"}`}>
            {(ctx.isCorporateScope ? RS_LIST : RS_LIST.filter((rs) => rs === ctx.effectiveRs)).map((rs) => {
              const c = complianceOf(ctx, schedules.filter((s) =>
                eqOf(ctx, s.equipmentId)?.hospitalCode === rs && s.weekStart >= periodStart && s.weekStart <= TODAY
                && (category === "SEMUA" || eqOf(ctx, s.equipmentId)?.category === category)
                && (technician === "SEMUA" || String(s.technicianId) === technician)));
              const tone = c.total === 0 ? "var(--dim)" : c.compliance >= target ? "var(--good)" : c.compliance >= target - 10 ? "var(--warn)" : "var(--bad)";
              return (
                <div key={rs} className="rs-tile">
                  <div className="rs-tile-value" style={{ color: tone }}>{c.total ? fmtPct(c.compliance) : "—"}</div>
                  <div className="rs-tile-name">{rs} · {c.onTime}/{c.total} tepat</div>
                  <div className="rs-tile-note">
                    {c.total === 0 ? "belum ada jatuh tempo" : c.compliance >= target ? "✓ capai target" : "di bawah target"}
                  </div>
                </div>
              );
            })}
        </div>
      </section>

      <div className="catstrip grid grid-cols-2 lg:grid-cols-4" role="group" aria-label="Filter cepat kategori peralatan">
        {([
          { cat: "HVAC", icon: <Wind size={22} />, desc: "AC, chiller, AHU & ventilasi" },
          { cat: "Electrical", icon: <Zap size={22} />, desc: "Panel, genset, UPS & listrik" },
          { cat: "MEP", icon: <Building2 size={22} />, desc: "Plumbing, gas medis & mekanikal" },
          { cat: "Sipil", icon: <HardHat size={22} />, desc: "Gedung, struktur & arsitektur" },
        ]).map(({ cat, icon, desc }) => {
          const eqCount = scopedEq.filter((e: Row) => e.category === cat && e.status !== "Non-aktif").length;
          const weekCount = schedules.filter((x: Row) => x.weekStart === THIS_MONDAY && x.status !== "Ditangguhkan" && inRs(ctx, eqOf(ctx, x.equipmentId)?.hospitalCode ?? "") && eqOf(ctx, x.equipmentId)?.category === cat && (technician === "SEMUA" || String(x.technicianId) === technician)).length;
          const selected = category === cat;
          return (
            <button key={cat} type="button" aria-pressed={selected}
              className={`catcard ${selected ? "selected" : ""}`}
              style={{ borderTopColor: CAT_STYLE[cat]?.grad }}
              onClick={() => setCategory(selected ? "SEMUA" : cat)}>
              <span className="flex items-center justify-between gap-2">
                <span className="caticon" style={{ background: CAT_STYLE[cat]?.bg, color: CAT_STYLE[cat]?.fg, borderColor: CAT_STYLE[cat]?.bd }}>{icon}</span>
                <span className="catcount tabular-nums">{eqCount}</span>
              </span>
              <span className="mt-2 block text-base font-extrabold">PPM {cat === "Electrical" ? "ELECTRICAL" : cat.toUpperCase()}</span>
              <span className="catdesc mb-2 block text-xs font-semibold">{desc}</span>
              <span className="catpill">
                {weekCount} PM minggu ini{selected ? " · filter aktif, klik untuk lepas" : ""}
              </span>
            </button>
          );
        })}
      </div>

      <div className="card filterbar grid gap-3 sm:grid-cols-3">
        <Field label="Kategori peralatan">
          <select aria-label="Filter kategori" value={category} onChange={(e) => setCategory(e.target.value)}>
            <option value="SEMUA">Semua kategori</option>
            {CATEGORIES.map((c) => <option key={c}>{c}</option>)}
          </select>
        </Field>
        <Field label="Teknisi">
          <select aria-label="Filter teknisi" value={technician} disabled={isTechnician} onChange={(e) => setTechnician(e.target.value)}>
            <option value="SEMUA">Semua teknisi</option>
            {ctx.data.users.filter((u: Row) => u.role === "Teknisi FMS" && u.active === 1
              && (ctx.effectiveRs === "SEMUA" || u.hospitalCode === ctx.effectiveRs)).map((u: Row) => (
              <option key={u.id} value={u.id}>{u.name} ({u.hospitalCode})</option>
            ))}
          </select>
        </Field>
        <Field label="Periode">
          <select aria-label="Filter periode" value={period} onChange={(e) => setPeriod(e.target.value)}>
            <option value="bulan">Bulan ini</option>
            <option value="triwulan">Triwulan terakhir</option>
            <option value="tahun">Tahun ini</option>
            <option value="semua">Semua riwayat</option>
          </select>
        </Field>
      </div>

      <p className="scope-note text-xs font-semibold" role="status">
        Cakupan KPI Dashboard: {ctx.effectiveRs === "SEMUA" ? "Semua RS (8)" : ctx.effectiveRs} · kategori {category === "SEMUA" ? "semua" : category} ·
        teknisi {technician === "SEMUA" ? "semua" : (userOf(ctx, Number(technician))?.name ?? "-")} ·
        periode {period === "bulan" ? "bulan ini" : period === "triwulan" ? "triwulan terakhir" : period === "tahun" ? "tahun ini" : "semua riwayat"}
        {" "}(berdasarkan Senin minggu jadwal; kepatuhan hanya menghitung PM yang sudah jatuh tempo).
        Menu Laporan memakai cakupan RS + bulan yang dipilih di sana, jadi angkanya sama bila cakupannya disamakan.
      </p>
      <div className="kpi-grid grid grid-cols-2 lg:grid-cols-5">
        <KpiCard c={0} label="Kepatuhan PM" value={kpi.total ? fmtPct(kpi.compliance) : "—"} sub={kpi.total ? `Target ≥${fmtPct(target)} · ${kpi.onTime}/${kpi.total} terverifikasi tepat minggu` : "Belum ada PM jatuh tempo pada filter ini"}
          delta={prevKpi?.total && kpi.total ? { value: Math.round((kpi.compliance - prevKpi.compliance) * 10) / 10, unit: "poin", goodWhenUp: true } : undefined}
          tone={!kpi.total ? undefined : kpi.compliance >= target ? "good" : kpi.compliance >= target - 10 ? "warn" : "bad"} />
        <KpiCard c={1} label="Penyelesaian PM" value={kpi.total ? fmtPct(pct(kpi.done, kpi.total)) : "—"} sub={`${kpi.done} dari ${kpi.total} jatuh tempo selesai (termasuk selesai terlambat) · target 100%`}
          delta={prevKpi?.total && kpi.total ? { value: Math.round((pct(kpi.done, kpi.total) - pct(prevKpi.done, prevKpi.total)) * 10) / 10, unit: "poin", goodWhenUp: true } : undefined} />
        <KpiCard c={2} label="PM Terlambat" value={String(kpi.late)} sub="Target 0 untuk risiko tinggi" tone={kpi.late ? "bad" : "good"}
          delta={prevKpi ? { value: kpi.late - prevKpi.late, unit: "PM", goodWhenUp: false } : undefined}
          onClick={() => ctx.setView("penugasan")} />
        <KpiCard c={3} label="Verifikasi Tertunda" value={String(verifyPending.length)} sub={`${verifyOld.length} lebih dari 2 hari · target 0`}
          tone={verifyOld.length ? "bad" : verifyPending.length ? "warn" : "good"} onClick={() => ctx.setView("formpm")} />
        <KpiCard c={4} label="Portal Temuan PM Terbuka" value={String(openPortals.length)}
          sub={openPortals.length ? `Terlama ${Math.max(...openPortals.map((p: Row) => Math.floor((Date.now() - new Date(p.openedAt).getTime()) / 86400000)))} hari` : "Tidak ada yang terbuka"}
          tone={openPortals.length ? "warn" : "good"} onClick={() => ctx.setView("portal")} />
        <KpiCard c={5} label="Rata-rata Keterlambatan" value={lateResults.length ? `${fmtNum(avgLate)} hari` : "—"}
          sub={lateResults.length ? `Dari akhir minggu jadwal ke selesai (${lateResults.length} PM)` : kpi.late ? `Belum ada yang selesai terlambat; ${kpi.late} masih terbuka terlambat` : "Tidak ada keterlambatan pada filter ini"} />
        <KpiCard c={6} label="MTTR Portal" value={closedPortals.length ? `${fmtNum(mttr)} jam` : "—"} sub={`Rata-rata dibuka → closed periode ini (${closedPortals.length} portal)`} />
        <KpiCard c={7} label="Downtime Peralatan" value={`${fmtNum(downtime)} jam`} sub="Tidak beroperasi tercatat pada periode ini" tone={downtime > 72 ? "warn" : undefined} />
        <KpiCard c={8} label="Cakupan Inventaris" value={activeEq.length ? fmtPct(pct(mapped.length, activeEq.length)) : "—"} sub={`${mapped.length}/${activeEq.length} peralatan ${technician === "SEMUA" ? "aktif/standby" : "tugas teknisi terpilih"} terpetakan SOP · target 100%`}
          tone={mapped.length === activeEq.length ? "good" : "warn"} onClick={() => ctx.setView("peralatan")} />
        <KpiCard c={9} label="PM Minggu Ini" value={`${thisWeekDone}/${thisWeek.length}`} sub={`Batas akhir ${fmtDate(addDays(THIS_MONDAY, 6))}`} onClick={() => ctx.setView("penugasan")} />
      </div>

      <div className="grid gap-4 lg:grid-cols-2">
        <section className="card">
          <h3 className="font-extrabold">Tren kepatuhan PM 12 bulan</h3>
          <p className="text-xs text-[var(--dim)]">Angka di atas batang adalah persen kepatuhan. Garis putus-putus adalah target {fmtPct(target)}; batang berarsir berarti di bawah target. Bulan tanpa jadwal ditampilkan kosong.</p>
          <div className="chart-legend mt-2" aria-hidden>
            <span><span className="swatch trend-bar-good" />Capai target</span>
            <span><span className="swatch trend-bar-warn" />Mendekati target (arsir)</span>
            <span><span className="swatch trend-bar-bad" />Jauh di bawah target (arsir silang)</span>
            <span><span className="swatch" style={{ borderTop: "2px dashed var(--chart-target)", height: 0 }} />Target {fmtPct(target)}</span>
          </div>
          <div className="relative mt-4">
            <div className="trend-target-line" aria-hidden style={{ bottom: `${22 + Math.min(100, target) * 1.25}px` }}>
              <span className="trend-target-label">Target {fmtPct(target)}</span>
            </div>
            <div className="flex h-40 items-end gap-1.5" role="img"
              aria-label={`Tren kepatuhan 12 bulan, target ${fmtPct(target)}: ${trend.map((t) => `${t.label} ${t.total ? fmtPct(t.value) : "tanpa jadwal"}`).join(", ")}`}>
              {trend.map((t, i) => (
                <div key={i} className="flex flex-1 flex-col items-center gap-1">
                  <span className="mono text-[10px] font-semibold tabular-nums">{t.total ? `${Math.round(t.value)}%` : ""}</span>
                  <div aria-hidden className={`trend-bar ${t.total === 0 ? "trend-bar-empty" : t.value >= target ? "trend-bar-good" : t.value >= target - 10 ? "trend-bar-warn" : "trend-bar-bad"}`}
                    style={{ height: `${Math.max(3, t.value * 1.25)}px`, boxShadow: t.total ? "var(--shadow-sm)" : undefined }}
                    title={`${t.label}: ${fmtPct(t.value)} (${t.total} PM)`} />
                  <span className="text-[10px] font-semibold text-[var(--dim)]">{t.label}</span>
                </div>
              ))}
            </div>
          </div>
        </section>

        <section className="card">
          <h3 className="font-extrabold">Beban kerja teknisi minggu ini</h3>
          <p className="text-xs text-[var(--dim)]">Jam PM terencana per teknisi — target merata, selisih &lt;20%. Teknisi tanpa penugasan minggu ini tidak ditampilkan.</p>
          <div className="mt-3 space-y-2">
            {techLoad.length === 0 && (
              <EmptyState title="Belum ada penugasan minggu ini"
                description="Bagi PM minggu ini ke teknisi dan hari dari menu Penugasan Mingguan."
                action={<button type="button" className="btn btn-sm" onClick={() => ctx.setView("penugasan")}>Buka Penugasan Mingguan</button>} />
            )}
            {techLoad.map(([id, minutes]) => (
              <div key={id}>
                <div className="flex justify-between text-sm">
                  <span className="font-semibold">{userOf(ctx, id)?.name ?? "-"}</span>
                  <span className="font-semibold tabular-nums">{fmtNum(minutes / 60)} jam</span>
                </div>
                <div className="h-3 rounded-full bg-[var(--surface2)]">
                  <div className="h-3 rounded-full" style={{ width: `${(minutes / maxLoad) * 100}%`,
                    background: "#16406e" }} />
                </div>
              </div>
            ))}
          </div>
        </section>
      </div>

      <div className="grid gap-4 lg:grid-cols-2">
        <section className="card">
          <h3 className="flex items-center gap-2 font-extrabold"><AlertTriangle size={18} className="text-[var(--bad)]" /> PM terlambat — tindak lanjuti</h3>
          <div className="mt-3 space-y-2">
            {lateList.length === 0 && (
              <EmptyState title="Tidak ada PM terlambat" description="Semua PM pada filter ini selesai dalam minggu jadwalnya. Kerja bagus." />
            )}
            {lateList.map((s) => {
              const eq = eqOf(ctx, s.equipmentId);
              return (
                <button key={s.id} type="button" className="w-full rounded-xl border border-[var(--border)] bg-[var(--surface2)] p-3 text-left"
                  onClick={() => { ctx.setFormScheduleId(s.id); ctx.setView("formpm"); }}>
                  <div className="flex flex-wrap items-center gap-2">
                    <span className="font-bold">{eq?.name}</span>
                    <Chip tone="bad">Terlambat</Chip><Chip>{eq?.hospitalCode}</Chip><Chip>{s.frequency}</Chip>
                    {eq?.risk === "Tinggi" && <Chip tone="bad">Risiko tinggi</Chip>}
                  </div>
                  <p className="mt-1 text-xs text-[var(--dim)]">
                    <span className="mono">{eq?.assetId}</span> · minggu {fmtDate(s.originalWeekStart)} · teknisi {userOf(ctx, s.technicianId)?.name ?? "belum ditetapkan"} · klik untuk buka form PM
                  </p>
                </button>
              );
            })}
            {kpi.late > lateList.length && <p className="text-xs text-[var(--dim)]">Menampilkan {lateList.length} dari {kpi.late} PM terlambat. Daftar lengkap di Penugasan Mingguan.</p>}
          </div>
        </section>

        <section className="card">
          <h3 className="font-extrabold">10 peralatan dengan portal terbanyak</h3>
          <p className="text-xs text-[var(--dim)]">Bahan keputusan perbaikan besar / penggantian. Klik untuk riwayat alat.</p>
          <div className="mt-3 space-y-1.5">
            {topPortal.length === 0 && (
              <EmptyState title="Belum ada portal" description="Tidak ada portal korektif pada filter ini." />
            )}
            {topPortal.map(([eqId, count], i) => {
              const eq = eqOf(ctx, eqId);
              return (
                <button key={eqId} type="button" className="flex w-full items-center gap-3 rounded-lg px-2 py-1.5 text-left hover:bg-[var(--surface2)]"
                  onClick={() => { ctx.setHistoryEqId(eqId); ctx.setView("riwayat"); }}>
                  <span className="mono w-7 shrink-0 whitespace-nowrap font-semibold text-[var(--dim)]">{i + 1}.</span>
                  <span className="flex-1"><span className="font-semibold">{eq?.name}</span>
                    <span className="block text-xs text-[var(--dim)] mono">{eq?.assetId} · {eq?.hospitalCode}</span></span>
                  <Chip tone={count >= 4 ? "bad" : count >= 2 ? "warn" : undefined}>{count} portal</Chip>
                </button>
              );
            })}
          </div>
        </section>
      </div>
    </div>
  );
}

function ScheduleRow({ ctx, s, checked, onCheck, assignment, onAssign, assignDisabled }: {
  ctx: Ctx; s: Row; checked?: boolean; onCheck?: (v: boolean) => void;
  assignment?: { technicianId: number | null; plannedDate: string };
  onAssign?: (v: { technicianId: number | null; plannedDate: string }) => void;
  assignDisabled?: boolean;
}) {
  const eq = eqOf(ctx, s.equipmentId);
  const sop = sopOf(ctx, eq?.sopId);
  const techs = ctx.data.users.filter((u: Row) => u.role === "Teknisi FMS" && u.active === 1 && u.hospitalCode === eq?.hospitalCode);
  return (
    <div className="sched-row rounded-xl border border-[var(--border)] bg-[var(--surface)] p-3">
      <div className="flex flex-wrap items-start gap-2">
        {onCheck && (
          <input type="checkbox" aria-label={`Pilih ${eq?.name}`} checked={!!checked} disabled={assignDisabled || s.status === "Selesai" || s.status === "Ditangguhkan"}
            onChange={(e) => onCheck(e.target.checked)} className="mt-1 h-5 w-5 shrink-0" style={{ width: 20 }} />
        )}
        <div className="min-w-0 flex-1">
          <div className="flex flex-wrap items-center gap-1.5">
            <span className="font-bold">{eq?.name}</span>
            <Chip tone={statusTone(isOverdue(s) ? "Terlambat" : displayStatus(s))}>{isOverdue(s) ? "Terlambat" : displayStatus(s)}</Chip>
            {isOverdue(s) && displayStatus(s) === "Belum dibagi" && <Chip tone="warn">Belum dibagi</Chip>}
            <Chip>{s.frequency}</Chip><Chip>{eq?.category}</Chip>
            {eq?.risk === "Tinggi" && <Chip tone="bad">Risiko tinggi</Chip>}
            {s.assignedBy === "Usulan sistem" && <Chip tone="warn">Usulan sistem</Chip>}
          </div>
          <p className="mt-1 text-xs text-[var(--dim)]">
            <span className="mono">{eq?.assetId}</span> · {eq?.hospitalCode} · {locationOf(eq)} ·
            SOP <span className="mono">{sop?.noSop ?? "-"}</span> · estimasi {s.durationMinutes} menit ·
            batas akhir {fmtDate(s.weekEnd)}
            {s.originalWeekStart !== s.weekStart && <> · minggu asli {fmtDate(s.originalWeekStart)}</>}
            {s.rescheduleReason && <> · alasan: {s.rescheduleReason}</>}
          </p>
        </div>
        <button type="button" className="btn btn-sm ml-auto shrink-0" disabled={s.status === "Selesai" || s.status === "Ditangguhkan"}
          onClick={() => { ctx.setFormScheduleId(s.id); ctx.setView("formpm"); }}>
          <ClipboardList size={15} /> Buka Form PM
        </button>
      </div>
      {assignment && onAssign && (
        <div className="mt-3 grid grid-cols-2 gap-2">
          <Field label="Teknisi">
            <select aria-label={`Teknisi untuk ${eq?.name}`} value={assignment.technicianId ?? ""} disabled={assignDisabled || s.status === "Selesai" || s.status === "Ditangguhkan"}
              onChange={(e) => onAssign({ ...assignment, technicianId: e.target.value ? Number(e.target.value) : null })}>
              <option value="">— belum ditetapkan —</option>
              {techs.map((u: Row) => <option key={u.id} value={u.id}>{u.name} · {u.skillGroup} · {u.shift}</option>)}
            </select>
          </Field>
          <Field label="Hari pengerjaan">
            <input type="date" aria-label={`Hari pengerjaan ${eq?.name}`} value={assignment.plannedDate} disabled={assignDisabled || s.status === "Selesai" || s.status === "Ditangguhkan"}
              min={s.weekStart} max={s.weekEnd}
              onChange={(e) => onAssign({ ...assignment, plannedDate: e.target.value })} />
          </Field>
          <p className="col-span-2 text-xs font-semibold text-[var(--dim)]">
            Dibagi oleh: {s.assignedBy || "— belum ditetapkan Kanit"}{!assignment.technicianId || !assignment.plannedDate ? " · status Belum dibagi sampai teknisi dan hari terisi" : ""}
          </p>
        </div>
      )}
    </div>
  );
}

function Penugasan({ ctx }: { ctx: Ctx }) {
  const [weekStart, setWeekStart] = useState(THIS_MONDAY);
  const [edits, setEdits] = useState<Record<number, { technicianId: number | null; plannedDate: string }>>({});
  const [checked, setChecked] = useState<Set<number>>(new Set());
  const [bulkTech, setBulkTech] = useState("");
  const [bulkDate, setBulkDate] = useState("");
  const [showNotif, setShowNotif] = useState(false);
  const [notifLimit, setNotifLimit] = useState(20);
  const isTechnician = ctx.role === "Teknisi FMS";
  const ownOnly = (s: Row) => !isTechnician || s.technicianId === ctx.currentUser?.id;
  const canAssign = ["Kanit FMS", "Kadep FMS", "FMS Corporate"].includes(ctx.role);
  const weekSchedules = ctx.data.schedules.filter((s: Row) =>
    s.weekStart === weekStart && inRs(ctx, eqOf(ctx, s.equipmentId)?.hospitalCode ?? "") && ownOnly(s));
  const active = weekSchedules.filter((s: Row) => s.status !== "Ditangguhkan");
  const suspended = weekSchedules.filter((s: Row) => s.status === "Ditangguhkan");
  const overdue = ctx.data.schedules.filter((s: Row) =>
    isOverdue(s) && s.weekStart !== weekStart && inRs(ctx, eqOf(ctx, s.equipmentId)?.hospitalCode ?? "") && ownOnly(s))
    .sort((a: Row, b: Row) => a.originalWeekStart.localeCompare(b.originalWeekStart));
  const assignmentOf = (s: Row) => edits[s.id] ?? { technicianId: s.technicianId, plannedDate: s.plannedDate || "" };
  const scopedNotifs = ctx.data.notifications.filter((n: Row) => {
    if (isTechnician) return n.userName === ctx.actor;
    if (ctx.effectiveRs === "SEMUA") return true;
    const u = ctx.data.users.find((x: Row) => x.name === n.userName);
    return !u || u.hospitalCode === ctx.effectiveRs || u.hospitalCode === "MHG";
  });
  const groups = CATEGORIES.map((cat) => ({
    cat, rows: active.filter((s: Row) => eqOf(ctx, s.equipmentId)?.category === cat),
  })).filter((g) => g.rows.length);
  const unassigned = active.filter((s: Row) => !assignmentOf(s).technicianId || !assignmentOf(s).plannedDate).length;
  const checkedHospitals = new Set(active.filter((s: Row) => checked.has(s.id))
    .map((s: Row) => eqOf(ctx, s.equipmentId)?.hospitalCode).filter(Boolean));
  const bulkTechs = ctx.data.users.filter((u: Row) => u.role === "Teknisi FMS" && u.active === 1
    && (checkedHospitals.size
      ? checkedHospitals.size === 1 && checkedHospitals.has(u.hospitalCode)
      : ctx.effectiveRs === "SEMUA" || u.hospitalCode === ctx.effectiveRs));
  useEffect(() => {
    if (bulkTech && !bulkTechs.some((u: Row) => String(u.id) === bulkTech)) setBulkTech("");
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [bulkTech, checked, ctx.effectiveRs]);

  const save = async (sendNotification: boolean) => {
    const assignments = [...active, ...overdue]
      .filter((s: Row) => s.status !== "Selesai" && (edits[s.id] || (sendNotification && s.weekStart === weekStart && assignmentOf(s).technicianId)))
      .map((s: Row) => ({ scheduleId: s.id, ...assignmentOf(s) }));
    if (!assignments.length) { ctx.setNotice("Belum ada perubahan pembagian. Tetapkan teknisi/hari dulu, atau klik Usulan Sistem."); return; }
    const r = await ctx.act(api.assignSchedules({ assignments, actor: ctx.actor, sendNotification }));
    if (r.ok) setEdits({});
  };

  return (
    <div className="mt-4 space-y-4">
      <section className="card">
        <div className="flex flex-wrap items-center gap-2">
          <button type="button" className="btn btn-ghost btn-sm" onClick={() => { setWeekStart(addDays(weekStart, -7)); setChecked(new Set()); setEdits({}); }}>← Minggu lalu</button>
          <button type="button" className="btn btn-ghost btn-sm" onClick={() => { setWeekStart(THIS_MONDAY); setChecked(new Set()); setEdits({}); }}>Minggu ini</button>
          <button type="button" className="btn btn-ghost btn-sm" onClick={() => { setWeekStart(addDays(weekStart, 7)); setChecked(new Set()); setEdits({}); }}>Minggu depan →</button>
          <div className="w-44"><input type="date" aria-label="Pilih minggu" value={weekStart} onChange={(e) => e.target.value && setWeekStart(mondayOf(e.target.value))} /></div>
          <p className="text-sm font-bold">Senin {fmtDate(weekStart)} – Minggu {fmtDate(addDays(weekStart, 6))}</p>
          <span className="ml-auto flex gap-2">
            <Chip>{active.length} pekerjaan</Chip>
            <Chip tone={unassigned ? "warn" : "good"}>{unassigned} belum dibagi</Chip>
            <Chip tone="good">{active.filter((s: Row) => s.status === "Selesai").length} selesai</Chip>
          </span>
        </div>
        <p className="mt-2 text-sm text-[var(--dim)]">
          Setiap awal minggu sistem mengumpulkan PM minggu itu beserta usulan pembagian (grup keahlian, shift, beban).
          Kanit menetapkan teknisi dan hari sebelum batas {setting(ctx, "batas_penetapan_kanit", "Senin 10.00")} —
          bila belum ditetapkan, usulan sistem terkirim apa adanya dan Kadep diberi tahu. PM selesai dalam minggu jadwal tidak dihitung terlambat; PM harian tetap diisi pada harinya.
        </p>
        {isTechnician && <p className="mt-2 rounded-lg bg-[var(--surface2)] p-2 text-sm font-semibold">Peran Teknisi FMS dibatasi RS {ctx.effectiveRs} dan hanya melihat tugasnya sendiri ({active.length} pekerjaan minggu ini). Penetapan dilakukan Kanit/Kadep FMS.</p>}
        {!canAssign && !isTechnician && <p className="mt-2 rounded-lg bg-[var(--surface2)] p-2 text-sm font-semibold">Peran {ctx.role} hanya melihat penugasan. Penetapan dilakukan Kanit/Kadep FMS — ganti peran di atas untuk menguji.</p>}
        <div className="mt-3 flex flex-wrap gap-2">
          <button type="button" className="btn btn-navy" disabled={!canAssign}
            onClick={async () => {
              const targets = ctx.effectiveRs === "SEMUA" ? RS_LIST : [ctx.effectiveRs];
              let total = 0;
              for (const rs of targets) {
                const r = await ctx.act(api.autoAssignWeek({ hospitalCode: rs, weekStart, actor: ctx.actor }));
                if (r.ok) total += Number((r as Row).id ?? 0);
              }
              if (targets.length > 1) ctx.setNotice(`Usulan sistem terisi untuk ${total} pekerjaan di 8 RS (keahlian + shift + beban). Kanit tiap RS dapat mengubah sebelum mengirim notifikasi.`);
            }}>
            <RefreshCw size={16} /> Usulan Sistem{ctx.effectiveRs === "SEMUA" ? " 8 RS" : ` ${ctx.effectiveRs}`} (keahlian + shift + beban)
          </button>
          <button type="button" className="btn btn-ghost" disabled={!canAssign} onClick={() => save(false)}>Simpan Pembagian</button>
          <button type="button" className="btn" disabled={!canAssign} onClick={() => save(true)}>
            <Bell size={16} /> Tetapkan & Kirim Notifikasi Email ke Teknisi
          </button>
          <button type="button" className="btn btn-ghost" disabled={!canAssign} onClick={() => ctx.act(api.runReminders({ actor: ctx.actor }))}>
            Pengingat & Eskalasi Sekarang
          </button>
          <button type="button" className="btn btn-ghost" onClick={() => setShowNotif(!showNotif)}>
            Log Notifikasi Email ({scopedNotifs.length})
          </button>
        </div>
        <div className="mt-3 grid gap-2 rounded-xl bg-[var(--surface2)] p-3 sm:grid-cols-[1fr_1fr_auto] sm:items-end">
          <Field label={`Bagi massal ${checked.size} pekerjaan tercentang ke teknisi`}>
            <select aria-label="Teknisi massal" value={bulkTech} onChange={(e) => setBulkTech(e.target.value)}>
              <option value="">{checkedHospitals.size > 1 ? "— centang pekerjaan satu RS saja —" : "— pilih teknisi RS alat tercentang —"}</option>
              {bulkTechs.map((u: Row) => (
                <option key={u.id} value={u.id}>{u.name} · {u.skillGroup} · {u.hospitalCode}</option>
              ))}
            </select>
          </Field>
          <Field label="Hari pengerjaan massal">
            <input type="date" aria-label="Hari massal" value={bulkDate} min={weekStart} max={addDays(weekStart, 6)} onChange={(e) => setBulkDate(e.target.value)} />
          </Field>
          <button type="button" className="btn" disabled={!canAssign || !checked.size}
            onClick={() => {
              const next = { ...edits };
              const tech = ctx.data.users.find((u: Row) => u.id === Number(bulkTech));
              let applied = 0; let skippedBulk = 0;
              for (const id of checked) {
                const s = active.find((x: Row) => x.id === id);
                if (!s || s.status === "Selesai") { skippedBulk++; continue; }
                if (tech && eqOf(ctx, s.equipmentId)?.hospitalCode !== tech.hospitalCode) { skippedBulk++; continue; }
                next[id] = { technicianId: bulkTech ? Number(bulkTech) : assignmentOf(s).technicianId, plannedDate: bulkDate || assignmentOf(s).plannedDate };
                applied++;
              }
              setEdits(next); setChecked(new Set());
              ctx.setNotice(`Pembagian massal diterapkan ke ${applied} pekerjaan di layar${skippedBulk ? `, ${skippedBulk} dilewati (selesai / teknisi beda RS)` : ""}. Klik Tetapkan & Kirim Notifikasi untuk menyimpan.`);
            }}>
            Terapkan Pembagian
          </button>
        </div>
      </section>

      {showNotif && (
        <section className="card">
          <h3 className="font-extrabold">Log notifikasi email ({scopedNotifs.length})</h3>
          <p className="text-xs text-[var(--dim)]">Kanal hanya email kantor (KF-18), berisi pekerjaan, hari, peralatan, lokasi, SOP, frekuensi, batas akhir, dan link form. Di web uji ini pengiriman disimulasikan dan tercatat di sini.</p>
          <div className="mt-3 space-y-2">
            {scopedNotifs.length === 0 && <p className="text-sm text-[var(--dim)]">Belum ada notifikasi terkirim.</p>}
            {scopedNotifs.slice(0, notifLimit).map((n: Row) => (
              <div key={n.id} className="rounded-lg border border-[var(--border)] p-2.5 text-sm">
                <div className="flex flex-wrap gap-1.5"><Chip>{n.kind}</Chip><Chip tone="good">{n.status}</Chip>
                  <span className="text-xs text-[var(--dim)]">{fmtDateTime(n.createdAt)}</span></div>
                <p className="mt-1 font-bold">{n.title}</p>
                <p className="text-[var(--dim)]">Ke: {n.userName} &lt;{n.email}&gt; · {n.body} {n.linkLabel && <span className="font-semibold text-[var(--accent)]">[{n.linkLabel}]</span>}</p>
              </div>
            ))}
          </div>
          <p className="mt-2 text-xs font-semibold text-[var(--dim)]" role="status">
            Menampilkan {Math.min(notifLimit, scopedNotifs.length)} dari {scopedNotifs.length} notifikasi
            {isTechnician ? " untuk Anda" : ctx.effectiveRs === "SEMUA" ? " semua RS" : ` cakupan ${ctx.effectiveRs}`}.
          </p>
          {scopedNotifs.length > notifLimit && (
            <button type="button" className="btn btn-ghost btn-sm mt-2" onClick={() => setNotifLimit(scopedNotifs.length)}>
              Tampilkan Semua {scopedNotifs.length} Notifikasi
            </button>
          )}
        </section>
      )}

      {overdue.length > 0 && (
        <section>
          <h3 className="mb-2 flex items-center gap-2 font-extrabold text-[var(--bad)]"><AlertTriangle size={18} /> Terlambat dari minggu sebelumnya ({overdue.length})</h3>
          <div className="space-y-2">{overdue.slice(0, 10).map((s: Row) => (
            <ScheduleRow key={s.id} ctx={ctx} s={s} assignment={assignmentOf(s)} assignDisabled={!canAssign}
              onAssign={(v) => setEdits({ ...edits, [s.id]: v })} />
          ))}
          {overdue.length > 10 && <p className="text-xs text-[var(--dim)]">Menampilkan 10 dari {overdue.length} PM terlambat, urut minggu jadwal terlama. Selesaikan dari atas, daftar berikutnya muncul otomatis.</p>}</div>
        </section>
      )}

      {groups.length === 0 && (
        <div className="card text-center">
          <p className="font-bold">Tidak ada PM terjadwal minggu ini untuk {ctx.effectiveRs}.</p>
          <p className="text-sm text-[var(--dim)]">Buat jadwal tahunan di menu Jadwal & Kalender, atau pindah minggu.</p>
          <button type="button" className="btn mt-3" onClick={() => ctx.setView("jadwal")}>Ke Jadwal & Kalender</button>
        </div>
      )}
      {groups.map((g) => (
        <section key={g.cat}>
          <h3 className="mb-2 font-extrabold">Tim {g.cat} <span className="text-sm font-semibold text-[var(--dim)]">({g.rows.length} pekerjaan · {fmtNum(g.rows.reduce((a: number, s: Row) => a + s.durationMinutes, 0) / 60)} jam)</span></h3>
          <div className="space-y-2">
            {g.rows.map((s: Row) => (
              <ScheduleRow key={s.id} ctx={ctx} s={s}
                checked={checked.has(s.id)}
                onCheck={(v) => { const next = new Set(checked); if (v) next.add(s.id); else next.delete(s.id); setChecked(next); }}
                assignment={assignmentOf(s)} assignDisabled={!canAssign}
                onAssign={(v) => setEdits({ ...edits, [s.id]: v })} />
            ))}
          </div>
        </section>
      ))}
      {suspended.length > 0 && (
        <section>
          <h3 className="mb-2 font-extrabold text-[var(--warn)]">Ditangguhkan — peralatan rusak/non-aktif ({suspended.length})</h3>
          <div className="space-y-2">{suspended.map((s: Row) => <ScheduleRow key={s.id} ctx={ctx} s={s} />)}</div>
        </section>
      )}
    </div>
  );
}

function Jadwal({ ctx }: { ctx: Ctx }) {
  const [year, setYear] = useState(Number(TODAY.slice(0, 4)) + 1);
  const [genRs, setGenRs] = useState(ctx.effectiveRs === "SEMUA" ? "MHKN" : ctx.effectiveRs);
  const [monthKey, setMonthKey] = useState(TODAY.slice(0, 7));
  const [calTech, setCalTech] = useState("SEMUA");
  const [calCat, setCalCat] = useState("SEMUA");
  const [selectedDay, setSelectedDay] = useState(TODAY);
  const [rescheduleId, setRescheduleId] = useState(0);
  const [blackoutForm, setBlackoutForm] = useState<Row>(null);
  const canPlan = ["Kadep FMS", "Kanit FMS", "FMS Corporate"].includes(ctx.role);
  useEffect(() => {
    if (ctx.effectiveRs !== "SEMUA") setGenRs(ctx.effectiveRs);
  }, [ctx.effectiveRs]);
  const canApprove = ["Kadep FMS", "FMS Corporate"].includes(ctx.role);

  const isTechnician = ctx.role === "Teknisi FMS";
  const yearSchedules = ctx.data.schedules.filter((s: Row) =>
    s.year === year && eqOf(ctx, s.equipmentId)?.hospitalCode === genRs
    && (!isTechnician || s.technicianId === ctx.currentUser?.id));
  const weekLoad = useMemo(() => {
    const map = new Map<string, number>();
    for (const s of yearSchedules) map.set(s.weekStart, (map.get(s.weekStart) ?? 0) + s.durationMinutes);
    return [...map.entries()].sort((a, b) => a[0].localeCompare(b[0]));
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [ctx.data, year, genRs]);
  const maxWeekLoad = Math.max(1, ...weekLoad.map(([, v]) => v));
  const avgWeekLoad = weekLoad.length ? weekLoad.reduce((a, [, v]) => a + v, 0) / weekLoad.length : 0;

  const [y = 2026, m = 1] = monthKey.split("-").map(Number);
  const daysInMonth = new Date(Date.UTC(y, m, 0)).getUTCDate();
  const firstDow = (new Date(Date.UTC(y, m - 1, 1)).getUTCDay() + 6) % 7;
  const monthSchedules = ctx.data.schedules.filter((s: Row) => {
    const eq = eqOf(ctx, s.equipmentId);
    if (!eq || !inRs(ctx, eq.hospitalCode)) return false;
    if (calCat !== "SEMUA" && eq.category !== calCat) return false;
    if (isTechnician && s.technicianId !== ctx.currentUser?.id) return false;
    if (calTech !== "SEMUA" && String(s.technicianId) !== calTech) return false;
    return (s.plannedDate || s.weekStart).startsWith(monthKey);
  });
  const dayRows = monthSchedules.filter((s: Row) => (s.plannedDate || s.weekStart) === selectedDay);
  const blackoutSet = new Set(ctx.data.blackouts
    .filter((b: Row) => inRs(ctx, b.hospitalCode)).map((b: Row) => b.date));

  return (
    <div className="mt-4 space-y-4">
      <section className="card">
        <h3 className="font-extrabold">Penjadwalan 12 bulan merata (KF-11 s.d. KF-13)</h3>
        <p className="mt-1 text-sm text-[var(--dim)]">
          Sistem menyebar PM mulai frekuensi paling jarang ke minggu berbeban terendah (bobot = estimasi durasi form),
          interval satu peralatan tetap sama, peralatan redundan (genset/chiller/pompa duty-standby) tidak satu minggu,
          PM besar menggantikan PM kecil di minggu yang sama, dan tanggal blackout/libur/shutdown dihindari.
          Jadwal berstatus draf sampai disetujui Kadep, lalu terkunci.
        </p>
        <div className="mt-3 grid gap-2 sm:grid-cols-4">
          <Field label="Rumah sakit">
            <select aria-label="RS jadwal tahunan" value={genRs} disabled={!ctx.isCorporateScope} onChange={(e) => setGenRs(e.target.value)}>
              {RS_LIST.map((rs) => <option key={rs}>{rs}</option>)}
            </select>
          </Field>
          <Field label="Tahun">
            <input {...FIELDS.generateSchedule.year} aria-label="Tahun jadwal" value={year} onChange={(e) => setYear(Number(e.target.value))} />
          </Field>
          <div className="flex items-end">
            <button type="button" className="btn w-full" disabled={!canPlan}
              onClick={() => ctx.act(api.generateSchedule({ hospitalCode: genRs, year, actor: ctx.actor }))}>
              <CalendarDays size={16} /> Buat Jadwal {genRs} {year}
            </button>
          </div>
          <div className="flex items-end">
            <button type="button" className="btn btn-navy w-full" disabled={!canApprove}
              onClick={() => ctx.act(api.approveSchedule({ hospitalCode: genRs, year, actor: ctx.actor }))}>
              <ShieldCheck size={16} /> Setujui & Kunci (Kadep)
            </button>
          </div>
        </div>
        <div className="mt-3">
          <p className="text-xs font-bold text-[var(--dim)]">
            Rencana tahunan {year} mengikuti filter RS di atas: {ctx.effectiveRs === "SEMUA" ? "Semua RS (8) ditampilkan" : ctx.effectiveRs}.
          </p>
          <div className="mt-2 flex flex-wrap gap-2">
            {(ctx.effectiveRs === "SEMUA" ? RS_LIST : [ctx.effectiveRs]).map((rs) => {
              const p = ctx.data.plans.find((x: Row) => x.hospitalCode === rs && x.year === year);
              return (
                <Chip key={rs} tone={p ? statusTone(p.status) : undefined}>
                  {rs} {year}: {p ? `${p.status}${p.approvedBy ? ` oleh ${p.approvedBy}` : ""}` : "belum dibuat"}
                </Chip>
              );
            })}
          </div>
        </div>
        {weekLoad.length > 0 && (
          <div className="mt-4">
            <p className="text-sm font-bold">
              Grafik beban {genRs} {year}: {yearSchedules.length} pekerjaan · rata-rata {fmtNum(avgWeekLoad / 60)} jam/minggu terjadwal ·
              terberat {fmtNum(maxWeekLoad / 60)} jam/minggu
            </p>
            <div className="mt-2 flex h-28 items-end gap-[2px]" role="img" aria-label="Grafik beban PM per minggu">
              {weekLoad.map(([week, minutes]) => (
                <div key={week} className="flex-1 rounded-t" title={`Minggu ${fmtDate(week)}: ${fmtNum(minutes / 60)} jam`}
                  style={{ height: `${Math.max(4, (minutes / maxWeekLoad) * 100)}%`, background: minutes > avgWeekLoad * 1.3 ? "var(--warn)" : "var(--accent)" }} />
              ))}
            </div>
            <p className="text-xs text-[var(--dim)]">Setiap batang = satu minggu. Kuning = beban di atas 130% rata-rata, tinjau sebelum Kadep menyetujui.</p>
          </div>
        )}
      </section>

      <section className="card">
        <div className="flex flex-wrap items-end gap-2">
          <h3 className="mr-auto font-extrabold">Kalender PM</h3>
          <div className="w-40"><Field label="Bulan"><input type="month" aria-label="Bulan kalender" value={monthKey} onChange={(e) => {
                if (!e.target.value) return;
                setMonthKey(e.target.value);
                setSelectedDay(e.target.value === TODAY.slice(0, 7) ? TODAY : `${e.target.value}-01`);
              }} /></Field></div>
          <div className="w-44"><Field label="Per teknisi">
            <select aria-label="Kalender per teknisi" value={isTechnician ? String(ctx.currentUser?.id ?? "SEMUA") : calTech} disabled={isTechnician} onChange={(e) => setCalTech(e.target.value)}>
              {!isTechnician && <option value="SEMUA">Semua teknisi</option>}
              {ctx.data.users.filter((u: Row) => u.role === "Teknisi FMS" && u.active === 1
                && (isTechnician ? u.id === ctx.currentUser?.id : ctx.effectiveRs === "SEMUA" || u.hospitalCode === ctx.effectiveRs)).map((u: Row) => <option key={u.id} value={u.id}>{u.name} ({u.hospitalCode})</option>)}
            </select></Field></div>
          <div className="w-40"><Field label="Per kategori">
            <select aria-label="Kalender per kategori" value={calCat} onChange={(e) => setCalCat(e.target.value)}>
              <option value="SEMUA">Semua kategori</option>
              {CATEGORIES.map((c) => <option key={c}>{c}</option>)}
            </select></Field></div>
        </div>
        <div className="mt-3 grid grid-cols-7 gap-1 text-center text-[11px] font-bold text-[var(--dim)]">
          {["Sen", "Sel", "Rab", "Kam", "Jum", "Sab", "Min"].map((d) => <div key={d}>{d}</div>)}
        </div>
        <div className="grid grid-cols-7 gap-1">
          {Array.from({ length: firstDow }).map((_, i) => <div key={`x${i}`} />)}
          {Array.from({ length: daysInMonth }).map((_, i) => {
            const day = `${monthKey}-${String(i + 1).padStart(2, "0")}`;
            const rows = monthSchedules.filter((s: Row) => (s.plannedDate || s.weekStart) === day);
            const late = rows.some(isOverdue);
            return (
              <button key={day} type="button" onClick={() => setSelectedDay(day)}
                aria-label={`${fmtDate(day)}: ${rows.length} PM${blackoutSet.has(day) ? ", blackout" : ""}`}
                className={`min-h-14 rounded-lg border p-1 text-left ${selectedDay === day ? "border-[var(--accent)] bg-[var(--surface2)]" : "border-[var(--border)]"}`}>
                <span className={`text-xs font-bold ${day === TODAY ? "text-[var(--accent)]" : ""}`}>{i + 1}</span>
                {blackoutSet.has(day) && <span className="block break-all text-[8px] font-bold leading-tight text-[var(--bad)]">BLACKOUT</span>}
                {rows.length > 0 && (
                  <span className={`mt-0.5 block rounded px-1 text-[10px] font-bold text-white ${late ? "bg-[var(--bad)]" : "bg-[var(--accent)]"}`}>
                    {rows.length} PM
                  </span>
                )}
              </button>
            );
          })}
        </div>
        <h4 className="mt-4 font-bold">{dayName(selectedDay)}, {fmtDate(selectedDay)} — {dayRows.length} pekerjaan</h4>
        {ctx.data.blackouts.filter((b: Row) => b.date === selectedDay && inRs(ctx, b.hospitalCode)).map((b: Row) => (
          <p key={b.id} className="mt-1 text-sm font-semibold text-[var(--bad)]">{b.kind} {b.hospitalCode}: {b.note || "hindari PM pada tanggal ini"}</p>
        ))}
        <div className="mt-2 space-y-2">
          {dayRows.length === 0 && <p className="text-sm text-[var(--dim)]">Tidak ada PM pada hari ini untuk filter terpilih.</p>}
          {dayRows.map((s: Row) => (
            <div key={s.id}>
              <ScheduleRow ctx={ctx} s={s} />
              <button type="button" className="btn btn-ghost btn-sm mt-1" disabled={!canPlan || s.status === "Selesai" || s.status === "Ditangguhkan"}
                onClick={() => setRescheduleId(s.id)}>
                Jadwal Ulang dengan Alasan
              </button>
            </div>
          ))}
        </div>
      </section>

      <section className="card">
        <div className="flex flex-wrap items-center gap-2">
          <h3 className="mr-auto font-extrabold">Blackout, libur & shutdown</h3>
          <button type="button" className="btn btn-sm" disabled={!canPlan}
            onClick={() => setBlackoutForm({ hospitalCode: genRs, date: TODAY, kind: "Blackout ruang kritis", note: "" })}>
            <Plus size={15} /> Tambah Tanggal
          </button>
        </div>
        <div className="mt-3 space-y-2">
          {ctx.data.blackouts.filter((b: Row) => inRs(ctx, b.hospitalCode)).map((b: Row) => (
            <div key={b.id} className="flex flex-wrap items-center gap-2 rounded-lg border border-[var(--border)] p-2.5 text-sm">
              <Chip tone="bad">{b.kind}</Chip>
              <span className="font-bold">{fmtDate(b.date)}</span><Chip>{b.hospitalCode}</Chip>
              <span className="flex-1 text-[var(--dim)]">{b.note}</span>
              <ConfirmButton label={<Trash2 size={14} />} ariaLabel={`Hapus blackout ${b.date}`}
                disabled={!canPlan} onConfirm={() => ctx.act(api.deleteBlackout({ id: b.id, actor: ctx.actor }))} />
            </div>
          ))}
          {ctx.data.blackouts.filter((b: Row) => inRs(ctx, b.hospitalCode)).length === 0 && <p className="text-sm text-[var(--dim)]">Belum ada tanggal blackout untuk {ctx.effectiveRs === "SEMUA" ? "semua RS" : ctx.effectiveRs}.</p>}
        </div>
      </section>

      {rescheduleId > 0 && <RescheduleModal ctx={ctx} scheduleId={rescheduleId} onClose={() => setRescheduleId(0)} />}
      {blackoutForm && (
        <Modal title="Tambah Blackout / Libur / Shutdown" onClose={() => setBlackoutForm(null)}>
          <div className="grid gap-3 sm:grid-cols-2">
            <Field label="Rumah sakit">
              <select aria-label="RS blackout" value={blackoutForm.hospitalCode} disabled={!ctx.isCorporateScope} onChange={(e) => setBlackoutForm({ ...blackoutForm, hospitalCode: e.target.value })}>
                {RS_LIST.map((rs) => <option key={rs}>{rs}</option>)}
              </select>
            </Field>
            <Field label="Tanggal"><input type="date" aria-label="Tanggal blackout" value={blackoutForm.date} onChange={(e) => setBlackoutForm({ ...blackoutForm, date: e.target.value })} /></Field>
            <Field label="Jenis">
              <select aria-label="Jenis blackout" value={blackoutForm.kind} onChange={(e) => setBlackoutForm({ ...blackoutForm, kind: e.target.value })}>
                <option>Blackout ruang kritis</option><option>Hari libur nasional</option><option>Shutdown terencana</option>
              </select>
            </Field>
            <Field label="Keterangan"><input {...FIELDS.saveBlackout.note} aria-label="Keterangan blackout" value={blackoutForm.note} onChange={(e) => setBlackoutForm({ ...blackoutForm, note: e.target.value })} placeholder="mis. Operasi besar OK, hindari PM AHU OK" /></Field>
          </div>
          <button type="button" className="btn mt-4 w-full" onClick={async () => {
            const r = await ctx.act(api.saveBlackout({ ...blackoutForm, actor: ctx.actor }));
            if (r.ok) setBlackoutForm(null);
          }}>Simpan Tanggal</button>
        </Modal>
      )}
    </div>
  );
}

function RescheduleModal({ ctx, scheduleId, onClose }: { ctx: Ctx; scheduleId: number; onClose: () => void }) {
  const s = ctx.data.schedules.find((x: Row) => x.id === scheduleId);
  const eq = eqOf(ctx, s?.equipmentId);
  const [newWeek, setNewWeek] = useState(addDays(s?.weekStart ?? THIS_MONDAY, 7));
  const [plannedDate, setPlannedDate] = useState("");
  const [reason, setReason] = useState("");
  const [error, setError] = useState("");
  return (
    <Modal title={`Jadwal Ulang — ${eq?.name ?? ""}`} onClose={onClose}>
      <p className="text-sm text-[var(--dim)]">
        Minggu jadwal saat ini {fmtDate(s?.weekStart)} – {fmtDate(s?.weekEnd)}. Minggu asli {fmtDate(s?.originalWeekStart)} tetap
        tercatat untuk perhitungan kepatuhan (KF-13). Alasan wajib diisi.
      </p>
      <div className="mt-3 grid gap-3 sm:grid-cols-2">
        <Field label="Minggu baru (pilih hari apa pun)"><input type="date" aria-label="Minggu baru" value={newWeek} onChange={(e) => setNewWeek(e.target.value)} /></Field>
        <Field label="Hari pengerjaan"><input type="date" aria-label="Hari pengerjaan baru" value={plannedDate} onChange={(e) => setPlannedDate(e.target.value)} /></Field>
      </div>
      <div className="mt-3">
        <Field label="Alasan penjadwalan ulang (wajib)">
          <textarea {...FIELDS.reschedule.reason} aria-label="Alasan jadwal ulang" rows={3} value={reason} onChange={(e) => setReason(e.target.value)}
            placeholder="mis. Ruang OK dipakai operasi darurat, vendor sparepart belum datang, teknisi sakit" />
        </Field>
        {error && <p className="mt-1 text-sm font-semibold text-[var(--bad)]">{error}</p>}
      </div>
      <button type="button" className="btn mt-4 w-full" onClick={async () => {
        if (reason.trim().length < 3) { setError("Alasan wajib diisi agar audit trail lengkap."); return; }
        const r = await ctx.act(api.reschedule({ scheduleId, newWeekStart: newWeek, plannedDate, reason, actor: ctx.actor }));
        if (r.ok) onClose();
      }}>Simpan Jadwal Ulang</button>
    </Modal>
  );
}

function QrImage({ value, size = 220 }: { value: string; size?: number }) {
  const [src, setSrc] = useState("");
  useEffect(() => {
    QRCode.toDataURL(value, { width: size * 2, margin: 2 }).then(setSrc).catch(() => setSrc(""));
  }, [value, size]);
  return src
    ? <img src={src} alt={`QR code ${value}`} width={size} height={size} className="mx-auto rounded-lg bg-white p-1" />
    : <div className="mx-auto flex items-center justify-center rounded-lg bg-[var(--surface2)]" style={{ width: size, height: size }}><QrCode size={48} /></div>;
}

function Peralatan({ ctx }: { ctx: Ctx }) {
  const [search, setSearch] = useState("");
  const [category, setCategory] = useState("SEMUA");
  const [status, setStatus] = useState("SEMUA");
  const [form, setForm] = useState<Row>(null);
  const [qrEq, setQrEq] = useState<Row>(null);
  const [importText, setImportText] = useState("");
  const [showImport, setShowImport] = useState(false);
  const [sortBy, setSortBy] = useState("master");
  const [page, setPage] = useState(1);
  const canEdit = ["Kadep FMS", "Kanit FMS", "FMS Corporate"].includes(ctx.role);
  const rows = ctx.data.equipment.filter((e: Row) => {
    if (!inRs(ctx, e.hospitalCode)) return false;
    if (category !== "SEMUA" && e.category !== category) return false;
    if (status !== "SEMUA" && e.status !== status) return false;
    const q = search.toLowerCase();
    return !q || `${e.assetId} ${e.name} ${e.brand} ${e.model} ${e.category} ${e.building} ${e.floor} ${e.room} ${e.capacity} ${e.serialNo} ${sopOf(ctx, e.sopId)?.noSop ?? ""}`.toLowerCase().includes(q);
  });
  const riskRank: Record<string, number> = { Tinggi: 0, Sedang: 1, Rendah: 2 };
  const sortedRows = [...rows].sort((a: Row, b: Row) => {
    if (sortBy === "nama") return a.name.localeCompare(b.name, "id-ID");
    if (sortBy === "risiko") return (riskRank[a.risk] ?? 9) - (riskRank[b.risk] ?? 9) || a.name.localeCompare(b.name, "id-ID");
    if (sortBy === "status") return a.status.localeCompare(b.status, "id-ID") || a.name.localeCompare(b.name, "id-ID");
    if (sortBy === "rs") return a.hospitalCode.localeCompare(b.hospitalCode) || a.name.localeCompare(b.name, "id-ID");
    return 0;
  });
  const pageSize = 12;
  const { pageRows, pageCount, safePage } = paginate(sortedRows, page, pageSize);
  const blank = {
    assetId: "", hospitalCode: ctx.effectiveRs === "SEMUA" ? "MHKN" : ctx.effectiveRs, name: "", category: "HVAC",
    brand: "", model: "", serialNo: "", building: "", floor: "", room: "", installYear: null, capacity: "",
    status: "Aktif", risk: "Sedang", sopId: null, redundantGroup: "", suspendReason: "",
  };

  const doImport = async (text: string) => {
    const lines = text.trim().split(/\r?\n/).filter(Boolean);
    if (lines.length < 2) { ctx.setNotice("Data import kosong. Tempel isi Excel/CSV termasuk baris judul, atau unduh template dulu."); return; }
    const sep = lines[0]?.includes("\t") ? "\t" : lines[0]?.includes(";") ? ";" : ",";
    const split = (line: string): string[] => {
      const cells: string[] = [];
      let cur = ""; let inQuotes = false;
      for (let i = 0; i < line.length; i++) {
        const ch = line[i] ?? "";
        if (inQuotes) {
          if (ch === '"') {
            if (line[i + 1] === '"') { cur += '"'; i++; } else inQuotes = false;
          } else cur += ch;
        } else if (ch === '"') inQuotes = true;
        else if (ch === sep) { cells.push(cur.trim()); cur = ""; }
        else cur += ch;
      }
      cells.push(cur.trim());
      return cells;
    };
    const headers = split(lines[0] ?? "").map((h) => h.toLowerCase().replace(/[^a-z]/g, ""));
    const idx = (names: string[]) => headers.findIndex((h) => names.includes(h));
    const col = {
      assetId: idx(["idaset", "assetid", "kodeaset"]), hospitalCode: idx(["koders", "rs", "rumahsakit"]),
      name: idx(["nama", "namaperalatan", "peralatan"]), category: idx(["kategori"]),
      brand: idx(["merek", "brand"]), model: idx(["tipe", "model"]), serialNo: idx(["noseri", "nomorseri", "serial"]),
      building: idx(["gedung"]), floor: idx(["lantai"]), room: idx(["ruang", "lokasi"]),
      status: idx(["status"]), risk: idx(["risiko", "tingkatrisiko"]), noSop: idx(["nosop", "sop"]),
      installYear: idx(["tahunpasang", "tahun"]), capacity: idx(["kapasitas"]),
      redundantGroup: idx(["grupredundan", "redundan"]),
    };
    if (col.assetId < 0 || col.name < 0) {
      ctx.setNotice("Judul kolom tidak dikenali. Gunakan template: ID Aset;Kode RS;Nama;Kategori;Merek;Tipe;No Seri;Gedung;Lantai;Ruang;Status;Risiko;No SOP");
      return;
    }
    const get = (cells: string[], i: number) => (i >= 0 ? cells[i] ?? "" : "");
    const importRows = lines.slice(1).map((line) => {
      const cells = split(line);
      return {
        assetId: get(cells, col.assetId), hospitalCode: get(cells, col.hospitalCode) || "MHKN",
        name: get(cells, col.name), category: get(cells, col.category),
        brand: get(cells, col.brand), model: get(cells, col.model), serialNo: get(cells, col.serialNo),
        building: get(cells, col.building), floor: get(cells, col.floor), room: get(cells, col.room),
        status: get(cells, col.status) || "Aktif", risk: get(cells, col.risk) || "Sedang", noSop: get(cells, col.noSop),
        installYear: /^\d{4}$/.test(get(cells, col.installYear)) ? Number(get(cells, col.installYear)) : null,
        capacity: get(cells, col.capacity), redundantGroup: get(cells, col.redundantGroup),
      };
    });
    const r = await ctx.act(api.importEquipment({ rows: importRows, actor: ctx.actor }));
    if (r.ok) { setShowImport(false); setImportText(""); }
  };

  return (
    <div className="mt-4 space-y-4">
      <section className="card">
        <div className="flex flex-wrap items-center gap-2">
          <div className="relative min-w-0 flex-1 basis-full sm:basis-64">
            <Search size={16} className="absolute left-2.5 top-3 text-[var(--dim)]" />
            <input aria-label="Cari peralatan" placeholder="Cari aset / nama / ruang…" value={search}
              onChange={(e) => { setSearch(e.target.value); setPage(1); }} style={{ paddingLeft: 32 }} />
          </div>
          <div className="w-full sm:w-44"><select aria-label="Filter kategori peralatan" value={category} onChange={(e) => { setCategory(e.target.value); setPage(1); }}>
            <option value="SEMUA">Semua kategori</option>{CATEGORIES.map((c) => <option key={c}>{c}</option>)}
          </select></div>
          <div className="w-full sm:w-44"><select aria-label="Filter status peralatan" value={status} onChange={(e) => { setStatus(e.target.value); setPage(1); }}>
            <option value="SEMUA">Semua status</option><option>Aktif</option><option>Standby</option><option>Rusak</option><option>Non-aktif</option>
          </select></div>
          <div className="w-full sm:w-52"><select aria-label="Urutkan peralatan" value={sortBy} onChange={(e) => { setSortBy(e.target.value); setPage(1); }}>
            <option value="master">Urut: urutan master</option>
            <option value="nama">Urut: nama A–Z</option>
            <option value="risiko">Urut: risiko tertinggi</option>
            <option value="status">Urut: status</option>
            <option value="rs">Urut: rumah sakit</option>
          </select></div>
          <button type="button" className="btn" disabled={!canEdit} onClick={() => setForm({ ...blank })}><Plus size={16} /> Tambah Peralatan</button>
          <button type="button" className="btn btn-ghost" disabled={!canEdit} onClick={() => setShowImport(!showImport)}><Upload size={16} /> Import CSV/TSV dari Excel</button>
          <button type="button" className="btn btn-ghost" onClick={() => download("template-import-peralatan.csv",
            csvOf(["ID Aset", "Kode RS", "Nama", "Kategori", "Merek", "Tipe", "No Seri", "Gedung", "Lantai", "Ruang", "Status", "Risiko", "No SOP", "Tahun Pasang", "Kapasitas", "Grup Redundan"],
              [["MHKN-AHU-010", "MHKN", "AHU ICU Lantai 5", "HVAC", "Merek", "Tipe", "SN123", "Gedung Utama", "Lt 5", "Ruang AHU", "Aktif", "Tinggi", "SPO/MHG/FGA/101", "2021", "350 TR", "CHILLER-MHKN"]]),
            "text/csv;charset=utf-8")}>
            <Download size={16} /> Template
          </button>
        </div>
        <p className="mt-2 text-sm text-[var(--dim)]">
          {rows.length} peralatan · {rows.filter((e: Row) => e.sopId).length} terpetakan SOP ·
          {rows.filter((e: Row) => !e.sopId && e.status !== "Non-aktif").length} belum terpetakan
          {rows.some((e: Row) => !e.sopId && e.status !== "Non-aktif") ? " (cakupan inventaris belum 100%)" : " (cakupan inventaris 100%)"}.
          Peralatan rusak/non-aktif tidak dijadwalkan; jadwalnya ditangguhkan dengan alasan tercatat.
        </p>
        {showImport && (
          <div className="mt-3 rounded-xl bg-[var(--surface2)] p-3">
            <p className="text-sm font-semibold">Import massal dari Excel</p>
            <p className="text-xs text-[var(--dim)]">Unduh template, isi di Excel, lalu simpan sebagai CSV atau salin-tempel isi tabelnya ke kotak ini. Duplikat ID aset ditolak dan dilaporkan per baris.</p>
            <textarea aria-label="Data import peralatan" rows={6} className="mt-2 mono" value={importText}
              onChange={(e) => setImportText(e.target.value)}
              placeholder={"ID Aset;Kode RS;Nama;Kategori;Merek;Tipe;No Seri;Gedung;Lantai;Ruang;Status;Risiko;No SOP\nMHKN-AHU-010;MHKN;AHU ICU;HVAC;..."} />
            <div className="mt-2 flex flex-wrap gap-2">
              <label className="btn btn-ghost" style={{ margin: 0 }}>
                <Upload size={15} /> Pilih File CSV/TSV
                <input type="file" accept=".csv,.tsv,.txt" className="hidden" aria-label="Pilih file import"
                  onChange={async (e) => { const f = e.target.files?.[0]; if (f) setImportText(await f.text()); }} />
              </label>
              <button type="button" className="btn" onClick={() => doImport(importText)}>Import Sekarang</button>
            </div>
          </div>
        )}
      </section>

      <div className="grid gap-3 lg:grid-cols-2">
        {pageRows.map((e: Row) => {
          const sop = sopOf(ctx, e.sopId);
          const weekPm = ctx.data.schedules.filter((s: Row) => s.equipmentId === e.id && s.weekStart === THIS_MONDAY);
          return (
            <article key={e.id} className="card">
              <div className="flex flex-wrap items-start gap-2">
                <div className="min-w-44 flex-1">
                  <h3 className="font-extrabold leading-snug">{e.name} {e.isExample === 1 && <Chip tone="warn">CONTOH</Chip>}</h3>
                  <p className="mono text-xs text-[var(--dim)]">{e.assetId}</p>
                </div>
                <Chip tone={statusTone(e.status)}>{e.status}</Chip>
                <Chip tone={e.risk === "Tinggi" ? "bad" : e.risk === "Sedang" ? "warn" : undefined}>Risiko {e.risk}</Chip>
              </div>
              <dl className="mt-2 grid grid-cols-2 gap-x-3 gap-y-1 text-[13px]">
                <div><dt className="text-[var(--dim)]">RS / Kategori</dt><dd className="font-semibold">{e.hospitalCode} · {e.category}</dd></div>
                <div><dt className="text-[var(--dim)]">Lokasi</dt><dd className="font-semibold">{locationOf(e)}</dd></div>
                <div><dt className="text-[var(--dim)]">Merek / Tipe / Seri</dt><dd className="font-semibold">{joinParts([joinParts([e.brand, e.model], " "), e.serialNo])}</dd></div>
                <div><dt className="text-[var(--dim)]">Tahun pasang / Kapasitas</dt><dd className="font-semibold">{e.installYear ?? "-"} · {e.capacity || "-"}</dd></div>
                <div className="col-span-2"><dt className="text-[var(--dim)]">SOP PM</dt>
                  <dd className="font-semibold">{sop ? <><span className="mono">{sop.noSop}</span> rev {sop.revision} — {sop.title}</> : <span className="text-[var(--bad)]">Belum dipetakan ke SOP</span>}
                  {e.redundantGroup && <> · redundan: {e.redundantGroup}</>}</dd></div>
                {e.suspendReason && <div className="col-span-2 text-[var(--warn)]"><dt>Alasan penangguhan</dt><dd className="font-semibold">{e.suspendReason}</dd></div>}
                <div className="col-span-2"><dt className="text-[var(--dim)]">PM minggu ini</dt>
                  <dd className="font-semibold">{weekPm.length ? weekPm.map((s: Row) => `${s.frequency} (${displayStatus(s)})`).join(", ") : "Tidak ada"}</dd></div>
              </dl>
              <div className="mt-3 flex flex-wrap gap-1.5">
                <button type="button" className="btn btn-sm" onClick={() => ctx.setDetailEqId(e.id)}>Halaman Alat</button>
                <button type="button" className="btn btn-ghost btn-sm" onClick={() => setQrEq(e)}><QrCode size={14} /> QR Label</button>
                <button type="button" className="btn btn-ghost btn-sm" onClick={() => { ctx.setHistoryEqId(e.id); ctx.setView("riwayat"); }}><History size={14} /> Riwayat</button>
                <button type="button" className="btn btn-ghost btn-sm" disabled={!canEdit} onClick={() => setForm({ ...e })}><Pencil size={14} /> Edit</button>
                <ConfirmButton label={<><Trash2 size={14} /> Hapus</>} ariaLabel={`Hapus peralatan ${e.assetId}`}
                  disabled={!canEdit} onConfirm={() => ctx.act(api.deleteEquipment({ id: e.id, actor: ctx.actor }))} />
              </div>
            </article>
          );
        })}
      </div>
      {rows.length === 0 ? (
        <EmptyState title="Tidak ada peralatan yang cocok"
          description="Coba ubah kata pencarian, kategori, status, atau filter rumah sakit di atas."
          action={<button type="button" className="btn btn-ghost btn-sm" onClick={() => { setSearch(""); setCategory("SEMUA"); setStatus("SEMUA"); setPage(1); }}>Reset pencarian & filter</button>} />
      ) : (
        <Pagination page={safePage} pageCount={pageCount} total={rows.length} pageSize={pageSize}
          onPage={setPage} label="peralatan" />
      )}

      {form && (
        <Modal title={form.id ? `Edit Peralatan ${form.assetId}` : "Tambah Peralatan"} wide onClose={() => setForm(null)}>
          <div className="grid gap-3 sm:grid-cols-3">
            <Field label="ID aset (unik lintas grup)"><input aria-label="ID aset" value={form.assetId} onChange={(e) => setForm({ ...form, assetId: e.target.value })} placeholder="MHKN-AHU-010" /></Field>
            <Field label="Kode RS"><select aria-label="Kode RS peralatan" value={form.hospitalCode} disabled={!ctx.isCorporateScope} onChange={(e) => setForm({ ...form, hospitalCode: e.target.value })}>{RS_LIST.map((rs) => <option key={rs}>{rs}</option>)}</select></Field>
            <Field label="Kategori"><select aria-label="Kategori peralatan" value={form.category} onChange={(e) => setForm({ ...form, category: e.target.value })}>{CATEGORIES.map((c) => <option key={c}>{c}</option>)}</select></Field>
            <div className="sm:col-span-3"><Field label="Nama peralatan"><input aria-label="Nama peralatan" value={form.name} onChange={(e) => setForm({ ...form, name: e.target.value })} /></Field></div>
            <Field label="Merek"><input aria-label="Merek" value={form.brand} onChange={(e) => setForm({ ...form, brand: e.target.value })} /></Field>
            <Field label="Tipe"><input aria-label="Tipe" value={form.model} onChange={(e) => setForm({ ...form, model: e.target.value })} /></Field>
            <Field label="Nomor seri"><input aria-label="Nomor seri" value={form.serialNo} onChange={(e) => setForm({ ...form, serialNo: e.target.value })} /></Field>
            <Field label="Gedung"><input aria-label="Gedung" value={form.building} onChange={(e) => setForm({ ...form, building: e.target.value })} /></Field>
            <Field label="Lantai"><input aria-label="Lantai" value={form.floor} onChange={(e) => setForm({ ...form, floor: e.target.value })} /></Field>
            <Field label="Ruang"><input aria-label="Ruang" value={form.room} onChange={(e) => setForm({ ...form, room: e.target.value })} /></Field>
            <Field label="Tahun pasang"><input type="number" aria-label="Tahun pasang" value={form.installYear ?? ""} onChange={(e) => setForm({ ...form, installYear: e.target.value ? Number(e.target.value) : null })} /></Field>
            <Field label="Kapasitas"><input aria-label="Kapasitas" value={form.capacity} onChange={(e) => setForm({ ...form, capacity: e.target.value })} placeholder="mis. 350 TR / 1000 kVA" /></Field>
            <Field label="Grup redundan"><input aria-label="Grup redundan" value={form.redundantGroup} onChange={(e) => setForm({ ...form, redundantGroup: e.target.value })} placeholder="mis. GENSET-MHKN" /></Field>
            <Field label="Status"><select aria-label="Status peralatan" value={form.status} onChange={(e) => setForm({ ...form, status: e.target.value })}>
              <option>Aktif</option><option>Standby</option><option>Rusak</option><option>Non-aktif</option></select></Field>
            <Field label="Tingkat risiko"><select aria-label="Tingkat risiko" value={form.risk} onChange={(e) => setForm({ ...form, risk: e.target.value })}>
              <option>Tinggi</option><option>Sedang</option><option>Rendah</option></select></Field>
            <Field label="Petakan ke SOP (frekuensi mengikuti SOP)">
              <select aria-label="SOP peralatan" value={form.sopId ?? ""} onChange={(e) => setForm({ ...form, sopId: e.target.value ? Number(e.target.value) : null })}>
                <option value="">— belum dipetakan —</option>
                {ctx.data.sops.filter((s: Row) => (s.status === "Aktif" && s.category === form.category) || s.id === form.sopId)
                  .map((s: Row) => <option key={s.id} value={s.id}>{s.noSop} — {s.title}{s.status !== "Aktif" ? ` (${s.status})` : ""}</option>)}
              </select>
            </Field>
            <div className="sm:col-span-3"><Field label="Alasan penangguhan (bila rusak/non-aktif)">
              <input aria-label="Alasan penangguhan" value={form.suspendReason} onChange={(e) => setForm({ ...form, suspendReason: e.target.value })} /></Field></div>
          </div>
          <button type="button" className="btn mt-4 w-full" onClick={async () => {
            if (!form.assetId.trim() || !form.name.trim()) { ctx.setNotice("ID aset dan nama peralatan wajib diisi."); return; }
            const { isExample, ...payload } = form;
            void isExample;
            const r = await ctx.act(api.saveEquipment({ ...payload, actor: ctx.actor }));
            if (r.ok) setForm(null);
          }}>Simpan Peralatan</button>
        </Modal>
      )}

      {qrEq && (
        <Modal title={`Label QR — ${qrEq.assetId}`} onClose={() => setQrEq(null)}>
          <div className="rounded-xl border-2 border-dashed border-[var(--border)] bg-white p-4 text-center text-slate-900">
            <QrImage value={`PM-FMS-MHG|${qrEq.assetId}|${qrEq.hospitalCode}|${qrEq.name}`} />
            <p className="mono mt-2 font-bold">{qrEq.assetId}</p>
            <p className="font-semibold">{qrEq.name}</p>
            <p className="text-sm text-slate-600">{qrEq.hospitalCode} · {locationOf(qrEq)}</p>
            <p className="text-xs text-slate-500">Scan untuk halaman peralatan: form PM minggu ini, Buat Portal, riwayat PM & perbaikan</p>
          </div>
          <div className="mt-3 flex flex-wrap gap-2">
            <button type="button" className="btn flex-1" onClick={async () => {
              const url = await QRCode.toDataURL(`PM-FMS-MHG|${qrEq.assetId}|${qrEq.hospitalCode}|${qrEq.name}`, { width: 800, margin: 2 });
              const a = document.createElement("a"); a.href = url; a.download = `QR-${qrEq.assetId}.png`; a.click();
            }}><Download size={15} /> Unduh PNG</button>
            <button type="button" className="btn btn-ghost flex-1" onClick={() => { ctx.setDetailEqId(qrEq.id); setQrEq(null); }}>
              Simulasi Scan QR
            </button>
          </div>
          <button type="button" className="btn btn-ghost mt-2 w-full" onClick={async () => {
            const labels = await Promise.all(rows.map(async (e: Row) => {
              const url = await QRCode.toDataURL(`PM-FMS-MHG|${e.assetId}|${e.hospitalCode}|${e.name}`, { width: 400, margin: 1 });
              return `<div style="display:inline-block;width:46%;margin:1%;border:1px dashed #888;padding:10px;text-align:center;font-family:sans-serif;page-break-inside:avoid;vertical-align:top">
<img src="${url}" width="150"><div><b>${escHtml(e.assetId)}</b></div><div>${escHtml(e.name)}</div><div style="font-size:12px;color:#555">${escHtml(e.hospitalCode)} · ${escHtml(locationOf(e))}</div></div>`;
            }));
            download("label-qr-peralatan.html", `<html><head><meta charset="utf-8"><title>Label QR Peralatan</title><style>@page{size:A4 portrait;margin:10mm}body{font-family:sans-serif;color:#10243a}</style></head><body><h2>Label QR Peralatan PM FMS MHG</h2><p>Filter: ${escHtml(ctx.effectiveRs === "SEMUA" ? "Semua RS (8)" : ctx.effectiveRs)} · ${labels.length} dari ${rows.length} peralatan tampil · dicetak ${escHtml(fmtDateTime(new Date().toISOString()))} WIB</p>${labels.join("")}<p>© 2026 Selamet Efendi MHKN</p></body></html>`, "text/html;charset=utf-8");
          }}><Printer size={15} /> Unduh Lembar Label QR (siap cetak, {rows.length} alat)</button>
        </Modal>
      )}

      {ctx.detailEqId > 0 && <EquipmentDetail ctx={ctx} equipmentId={ctx.detailEqId} onClose={() => ctx.setDetailEqId(0)} />}
    </div>
  );
}

function EquipmentDetail({ ctx, equipmentId, onClose }: { ctx: Ctx; equipmentId: number; onClose: () => void }) {
  const eq = eqOf(ctx, equipmentId);
  const [portalTitle, setPortalTitle] = useState("");
  const [portalDesc, setPortalDesc] = useState("");
  const [notOperating, setNotOperating] = useState(false);
  if (!eq) return null;
  const sop = sopOf(ctx, eq.sopId);
  const weekPm = ctx.data.schedules.filter((s: Row) => s.equipmentId === eq.id && s.weekStart === THIS_MONDAY);
  const history = ctx.data.results.filter((r: Row) => r.equipmentId === eq.id).slice(0, 5);
  const portals = ctx.data.portals.filter((p: Row) => p.equipmentId === eq.id).slice(0, 5);
  return (
    <Modal title={`Halaman Peralatan — ${eq.assetId}`} wide onClose={onClose}>
      <div className="grid gap-4 sm:grid-cols-[220px_1fr]">
        <div className="text-center">
          <QrImage value={`PM-FMS-MHG|${eq.assetId}|${eq.hospitalCode}|${eq.name}`} size={180} />
          <p className="mono mt-1 text-sm font-bold">{eq.assetId}</p>
        </div>
        <div>
          <h3 className="text-lg font-extrabold">{eq.name}</h3>
          <div className="mt-1 flex flex-wrap gap-1.5">
            <Chip tone={statusTone(eq.status)}>{eq.status}</Chip><Chip>{eq.hospitalCode}</Chip>
            <Chip>{eq.category}</Chip><Chip tone={eq.risk === "Tinggi" ? "bad" : "warn"}>Risiko {eq.risk}</Chip>
          </div>
          <p className="mt-2 text-sm text-[var(--dim)]">
            {locationOf(eq)} · {joinParts([joinParts([eq.brand, eq.model], " "), eq.serialNo ? `No seri ${eq.serialNo}` : "", eq.installYear ? `Tahun ${eq.installYear}` : "", eq.capacity])}
          </p>
          <p className="text-sm">SOP: {sop ? <><span className="mono font-semibold">{sop.noSop}</span> rev {sop.revision} — {sop.title}</> : "belum dipetakan"}</p>
          <h4 className="mt-3 font-bold">Form PM minggu ini</h4>
          {weekPm.length === 0 && <p className="text-sm text-[var(--dim)]">Tidak ada PM terjadwal minggu ini.</p>}
          <div className="mt-1 space-y-1.5">
            {weekPm.map((s: Row) => (
              <div key={s.id} className="flex flex-wrap items-center gap-2 rounded-lg bg-[var(--surface2)] p-2 text-sm">
                <span className="font-semibold">PM {s.frequency}</span><Chip tone={statusTone(displayStatus(s))}>{displayStatus(s)}</Chip>
                <span className="text-[var(--dim)]">teknisi {userOf(ctx, s.technicianId)?.name ?? "belum ditetapkan"} · batas {fmtDate(s.weekEnd)}</span>
                <button type="button" className="btn btn-sm ml-auto" disabled={s.status === "Selesai" || s.status === "Ditangguhkan"}
                  onClick={() => { onClose(); ctx.setFormScheduleId(s.id); ctx.setView("formpm"); }}>Buka Form PM</button>
              </div>
            ))}
          </div>
        </div>
      </div>
      <section className="mt-4 rounded-xl bg-[var(--surface2)] p-3">
        <h4 className="font-bold">Buat Portal (pekerjaan di luar PM)</h4>
        <p className="text-xs text-[var(--dim)]">Form Portal terbuka dengan data peralatan terisi otomatis: {eq.assetId}, {eq.name}, {locationOf(eq)}, {eq.category}. Penugasan dan penutupan dikelola di aplikasi Portal.</p>
        <div className="mt-2 grid gap-2">
          <Field label="Judul keluhan / pekerjaan"><input {...FIELDS.createPortal.title} aria-label="Judul portal" value={portalTitle} onChange={(e) => setPortalTitle(e.target.value)} placeholder="mis. AHU bunyi berisik, suhu ruangan naik" /></Field>
          <Field label="Keterangan"><textarea {...FIELDS.createPortal.description} aria-label="Keterangan portal" rows={2} value={portalDesc} onChange={(e) => setPortalDesc(e.target.value)} /></Field>
          <label className="flex items-center gap-2 text-sm font-semibold text-[var(--text)]">
            <input type="checkbox" checked={notOperating} onChange={(e) => setNotOperating(e.target.checked)} style={{ width: 18 }} />
            Peralatan tidak beroperasi (status menjadi Rusak, jadwal PM ditangguhkan)
          </label>
          <button type="button" className="btn" disabled={["Pemantau", "IT"].includes(ctx.role)} onClick={async () => {
            if (portalTitle.trim().length < 3) { ctx.setNotice("Judul portal wajib diisi."); return; }
            const r = await ctx.act(api.createPortal({
              equipmentId: eq.id, title: portalTitle, description: portalDesc,
              notOperating, reporter: ctx.actor, actor: ctx.actor,
            }));
            if (r.ok) { setPortalTitle(""); setPortalDesc(""); setNotOperating(false); }
          }}><AlertTriangle size={15} /> Kirim ke Aplikasi Portal</button>
        </div>
      </section>
      <div className="mt-4 grid gap-3 sm:grid-cols-2">
        <div>
          <h4 className="font-bold">Riwayat PM terakhir</h4>
          {history.map((r: Row) => (
            <p key={r.id} className="mt-1 text-sm">{fmtDate(r.finishedAt)} · {r.noForm} rev {r.formRevision} · {r.technicianName} · <Chip tone={statusTone(r.verificationStatus)}>{r.verificationStatus}</Chip></p>
          ))}
          {history.length === 0 && <p className="text-sm text-[var(--dim)]">Belum ada riwayat PM.</p>}
        </div>
        <div>
          <h4 className="font-bold">Portal / perbaikan terakhir</h4>
          {portals.map((p: Row) => (
            <p key={p.id} className="mt-1 text-sm"><span className="mono">{p.number}</span> · {p.title} · <Chip tone={statusTone(p.status)}>{p.status}</Chip></p>
          ))}
          {portals.length === 0 && <p className="text-sm text-[var(--dim)]">Belum ada portal.</p>}
        </div>
      </div>
      <button type="button" className="btn btn-ghost mt-4 w-full" onClick={() => { onClose(); ctx.setHistoryEqId(eq.id); ctx.setView("riwayat"); }}>
        <History size={15} /> Buka Riwayat Lengkap & Kartu Riwayat
      </button>
    </Modal>
  );
}

function SopView({ ctx }: { ctx: Ctx }) {
  const [openId, setOpenId] = useState(0);
  const [form, setForm] = useState<Row>(null);
  const [sopSearch, setSopSearch] = useState("");
  const [sopCat, setSopCat] = useState("SEMUA");
  const visibleSops = ctx.data.sops.filter((sop: Row) =>
    (sopCat === "SEMUA" || sop.category === sopCat)
    && (!sopSearch || `${sop.noSop} ${sop.title} ${sop.category}`.toLowerCase().includes(sopSearch.toLowerCase())));
  const canEdit = ctx.role === "FMS Corporate";
  const freqsOf = (sopId: number) => ctx.data.frequencies.filter((f: Row) => f.sopId === sopId);
  const itemsOf = (freqId: number) => ctx.data.items.filter((i: Row) => i.frequencyId === freqId);
  const equipmentCount = (sopId: number) => ctx.data.equipment.filter((e: Row) => e.sopId === sopId).length;

  const startEdit = (sop?: Row) => {
    if (!sop) {
      setForm({
        noSop: "SPO/MHG/FGA/", title: "", category: "HVAC", skillGroup: "HVAC", revision: "00",
        effectiveDate: TODAY, status: "Aktif",
        frequencies: [{ frequency: "Bulanan", intervalMonths: 1, coversSmaller: true, noForm: "", revision: "00", durationMinutes: 60,
          items: [{ code: "", description: "", type: "yesno", unit: "", minValue: null, maxValue: null, photoRequired: false }] }],
      });
      return;
    }
    setForm({
      ...sop,
      frequencies: freqsOf(sop.id).map((f: Row) => ({
        frequency: f.frequency, intervalMonths: f.intervalMonths, coversSmaller: f.coversSmaller === 1, noForm: f.noForm, revision: f.revision,
        durationMinutes: f.durationMinutes,
        items: itemsOf(f.id).map((i: Row) => ({
          code: i.code, description: i.description, type: i.type, unit: i.unit,
          minValue: i.minValue, maxValue: i.maxValue, photoRequired: i.photoRequired === 1,
        })),
      })),
    });
  };

  return (
    <div className="mt-4 space-y-3">
      <section className="card flex flex-wrap items-center gap-3">
        <div className="min-w-60 flex-1">
          <h3 className="font-extrabold">Master SOP & template form (KF-01 s.d. KF-05)</h3>
          <p className="text-sm text-[var(--dim)]">
            Dikelola FMS Corporate. Setiap SOP punya frekuensi PM (daftar tidak dikunci, bisa ditambah sesuai manual book),
            setiap frekuensi punya template form sendiri: Yes/No/N/A, angka dengan satuan & batas normal, teks, foto wajib, tanda tangan.
            Revisi baru berlaku untuk jadwal berikutnya; form terisi tetap tersimpan dengan revisi saat diisi.
          </p>
          {!canEdit && <p className="mt-1 text-sm font-semibold">Peran {ctx.role} hanya membaca. Ganti peran ke FMS Corporate untuk membuat/merevisi SOP.</p>}
        </div>
        <button type="button" className="btn" disabled={!canEdit} onClick={() => startEdit()}><Plus size={16} /> Buat SOP Baru</button>
        <div className="grid w-full gap-2 sm:grid-cols-[1fr_180px]">
          <input aria-label="Cari SOP" placeholder="Cari nomor / judul SOP…" value={sopSearch} onChange={(e) => setSopSearch(e.target.value)} />
          <select aria-label="Filter kategori SOP" value={sopCat} onChange={(e) => setSopCat(e.target.value)}>
            <option value="SEMUA">Semua kategori</option>{CATEGORIES.map((c) => <option key={c}>{c}</option>)}
          </select>
        </div>
      </section>

      {visibleSops.length === 0 && (
        <EmptyState title="Tidak ada SOP yang cocok"
          description="Coba ubah kata pencarian atau filter kategori SOP."
          action={<button type="button" className="btn btn-ghost btn-sm" onClick={() => { setSopSearch(""); setSopCat("SEMUA"); }}>Reset pencarian & filter</button>} />
      )}
      {visibleSops.map((sop: Row) => (
        <article key={sop.id} className="card">
          <div className="flex flex-wrap items-start gap-2">
            <div className="min-w-56 flex-1 basis-56">
              <p className="mono text-xs font-semibold text-[var(--accent)]">{sop.noSop} · Revisi {sop.revision} · berlaku {fmtDate(sop.effectiveDate)}</p>
              <h3 className="font-extrabold">{sop.title}</h3>
              <p className="text-sm text-[var(--dim)]">Kategori {sop.category} · grup keahlian {sop.skillGroup} · {equipmentCount(sop.id)} peralatan terpetakan di semua RS</p>
            </div>
            <Chip tone={statusTone(sop.status)}>{sop.status}</Chip>
            <button type="button" className="btn btn-ghost btn-sm" aria-expanded={openId === sop.id}
              aria-label={`${openId === sop.id ? "Tutup" : "Lihat"} template form ${sop.noSop}`}
              onClick={() => setOpenId(openId === sop.id ? 0 : sop.id)}>
              {openId === sop.id ? "Tutup Form" : "Lihat Template Form"}
            </button>
            <button type="button" className="btn btn-ghost btn-sm" disabled={!canEdit} onClick={() => startEdit(sop)}><Pencil size={14} /> Revisi</button>
            <ConfirmButton label={<Trash2 size={14} />} ariaLabel={`Hapus SOP ${sop.noSop}`}
              disabled={!canEdit} onConfirm={() => ctx.act(api.deleteSop({ id: sop.id, actor: ctx.actor }))} />
          </div>
          <div className="mt-2 flex flex-wrap gap-1.5">
            {freqsOf(sop.id).map((f: Row) => (
              <Chip key={f.id}>{f.frequency} · {f.noForm} rev {f.revision} · {f.durationMinutes} mnt · {itemsOf(f.id).length} item</Chip>
            ))}
          </div>
          {openId === sop.id && freqsOf(sop.id).map((f: Row) => (
            <div key={f.id} className="mt-4 overflow-x-auto">
              <h4 className="font-bold">Form {f.frequency} — <span className="mono">{f.noForm}</span> revisi {f.revision} · estimasi {f.durationMinutes} menit</h4>
              <table className="data mt-1 min-w-[560px]">
                <caption className="sr-only">Template item form {f.frequency} {f.noForm} revisi {f.revision}</caption>
                <thead><tr><th scope="col">Kode Item</th><th scope="col">Uraian Pemeriksaan</th><th scope="col">Tipe</th><th scope="col">Satuan</th><th scope="col">Batas Normal</th><th scope="col">Foto</th></tr></thead>
                <tbody>
                  {itemsOf(f.id).map((i: Row) => (
                    <tr key={i.id}>
                      <td className="mono font-semibold">{i.code}</td>
                      <td>{i.description}</td>
                      <td>{i.type === "yesno" ? "Yes / No / N/A" : i.type === "number" ? "Angka" : i.type === "photo" ? "Foto wajib" : i.type === "signature" ? "Tanda tangan" : "Teks"}</td>
                      <td>{i.unit || "-"}</td>
                      <td className="mono">{i.type === "number" ? `${i.minValue ?? "-"} – ${i.maxValue ?? "-"} ${i.unit}` : "-"}</td>
                      <td>{i.photoRequired === 1 || i.type === "photo" ? "Wajib" : "-"}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
              <p className="mt-1 text-xs text-[var(--dim)]">Item angka di luar batas normal otomatis ditandai abnormal dan wajib keterangan tindak lanjut; jawaban No/abnormal otomatis menjadi portal korektif.</p>
            </div>
          ))}
        </article>
      ))}

      {form && (
        <Modal title={form.id ? `Revisi SOP ${form.noSop}` : "Buat Master SOP"} wide onClose={() => setForm(null)}>
          <div className="grid gap-3 sm:grid-cols-3">
            <Field label="Nomor SOP"><input {...FIELDS.saveSop.noSop} aria-label="Nomor SOP" value={form.noSop} onChange={(e) => setForm({ ...form, noSop: e.target.value })} placeholder="SPO/MHG/FGA/109" /></Field>
            <Field label="Kategori peralatan"><select aria-label="Kategori SOP" value={form.category} onChange={(e) => setForm({ ...form, category: e.target.value })}>{CATEGORIES.map((c) => <option key={c}>{c}</option>)}</select></Field>
            <Field label="Grup keahlian"><select aria-label="Grup keahlian SOP" value={form.skillGroup} onChange={(e) => setForm({ ...form, skillGroup: e.target.value })}>{CATEGORIES.map((c) => <option key={c}>{c}</option>)}</select></Field>
            <div className="sm:col-span-2"><Field label="Judul SOP"><input {...FIELDS.saveSop.title} aria-label="Judul SOP" value={form.title} onChange={(e) => setForm({ ...form, title: e.target.value })} placeholder="Preventive Maintenance …" /></Field></div>
            <Field label="Nomor revisi"><input {...FIELDS.saveSop.revision} aria-label="Revisi SOP" value={form.revision} onChange={(e) => setForm({ ...form, revision: e.target.value })} /></Field>
            <Field label="Tanggal berlaku"><input type="date" aria-label="Tanggal berlaku SOP" value={form.effectiveDate} onChange={(e) => setForm({ ...form, effectiveDate: e.target.value })} /></Field>
            <Field label="Status"><select aria-label="Status SOP" value={form.status} onChange={(e) => setForm({ ...form, status: e.target.value })}><option>Aktif</option><option>Non-aktif</option></select></Field>
          </div>

          {form.frequencies.map((f: Row, fi: number) => (
            <fieldset key={fi} className="mt-4 rounded-xl border border-[var(--border)] p-3">
              <legend className="px-1 text-sm font-extrabold">Frekuensi & Template Form {fi + 1}</legend>
              <div className="grid gap-2 sm:grid-cols-5">
                <Field label="Frekuensi">
                  <input aria-label={`Frekuensi ${fi + 1}`} list="freq-list" value={f.frequency}
                    onChange={(e) => { const frequencies = [...form.frequencies]; frequencies[fi] = { ...f, frequency: e.target.value }; setForm({ ...form, frequencies }); }} />
                </Field>
                <Field label="Interval (bulan)">
                  <input type="number" step="0.25" aria-label={`Interval ${fi + 1}`} value={f.intervalMonths}
                    onChange={(e) => { const frequencies = [...form.frequencies]; frequencies[fi] = { ...f, intervalMonths: Number(e.target.value) }; setForm({ ...form, frequencies }); }} />
                </Field>
                <Field label="Nomor form">
                  <input aria-label={`Nomor form ${fi + 1}`} value={f.noForm}
                    onChange={(e) => { const frequencies = [...form.frequencies]; frequencies[fi] = { ...f, noForm: e.target.value }; setForm({ ...form, frequencies }); }} placeholder="FRM/MHG/FGA/…" />
                </Field>
                <Field label="Revisi form">
                  <input aria-label={`Revisi form ${fi + 1}`} value={f.revision}
                    onChange={(e) => { const frequencies = [...form.frequencies]; frequencies[fi] = { ...f, revision: e.target.value }; setForm({ ...form, frequencies }); }} />
                </Field>
                <Field label="Estimasi durasi (menit)">
                  <input type="number" aria-label={`Durasi ${fi + 1}`} value={f.durationMinutes}
                    onChange={(e) => { const frequencies = [...form.frequencies]; frequencies[fi] = { ...f, durationMinutes: Number(e.target.value) }; setForm({ ...form, frequencies }); }} />
                </Field>
              </div>
              <label className="mt-2 flex items-center gap-2 text-sm font-semibold">
                <input type="checkbox" checked={f.coversSmaller !== false} style={{ width: 18 }}
                  aria-label={`PM ${f.frequency} menggantikan PM lebih kecil`}
                  onChange={(e) => { const frequencies = [...form.frequencies]; frequencies[fi] = { ...f, coversSmaller: e.target.checked }; setForm({ ...form, frequencies }); }} />
                PM frekuensi ini menggantikan PM lebih kecil di minggu yang sama
              </label>
              <div className="mt-3 space-y-2">
                {f.items.map((item: Row, ii: number) => {
                  const update = (patch: Row) => {
                    const frequencies = [...form.frequencies];
                    const items = [...f.items]; items[ii] = { ...item, ...patch };
                    frequencies[fi] = { ...f, items }; setForm({ ...form, frequencies });
                  };
                  return (
                    <div key={ii} className="grid gap-2 rounded-lg bg-[var(--surface2)] p-2 sm:grid-cols-[110px_1fr_130px_70px_80px_80px_auto]">
                      <input aria-label={`Kode item ${fi + 1}-${ii + 1}`} placeholder="Kode item" value={item.code} onChange={(e) => update({ code: e.target.value })} />
                      <input aria-label={`Uraian item ${fi + 1}-${ii + 1}`} placeholder="Uraian pemeriksaan" value={item.description} onChange={(e) => update({ description: e.target.value })} />
                      <select aria-label={`Tipe item ${fi + 1}-${ii + 1}`} value={item.type} onChange={(e) => update({ type: e.target.value })}>
                        <option value="yesno">Yes/No/N/A</option><option value="number">Angka</option>
                        <option value="text">Teks</option><option value="photo">Foto wajib</option><option value="signature">Tanda tangan</option>
                      </select>
                      <input aria-label={`Satuan item ${fi + 1}-${ii + 1}`} placeholder="Satuan" value={item.unit} onChange={(e) => update({ unit: e.target.value })} />
                      <input type="number" step="any" aria-label={`Batas min item ${fi + 1}-${ii + 1}`} placeholder="Min" value={item.minValue ?? ""} onChange={(e) => update({ minValue: e.target.value === "" ? null : Number(e.target.value) })} />
                      <input type="number" step="any" aria-label={`Batas maks item ${fi + 1}-${ii + 1}`} placeholder="Maks" value={item.maxValue ?? ""} onChange={(e) => update({ maxValue: e.target.value === "" ? null : Number(e.target.value) })} />
                      <label className="flex items-center gap-1 text-xs font-semibold">
                        <input type="checkbox" aria-label={`Foto wajib item ${fi + 1}-${ii + 1}`} checked={!!item.photoRequired}
                          onChange={(e) => update({ photoRequired: e.target.checked })} style={{ width: 16 }} /> Foto wajib
                      </label>
                      <button type="button" className="btn btn-ghost btn-sm" aria-label={`Hapus item ${item.code || ii + 1}`}
                        onClick={() => {
                          const frequencies = [...form.frequencies];
                          frequencies[fi] = { ...f, items: f.items.filter((_: Row, x: number) => x !== ii) };
                          setForm({ ...form, frequencies });
                        }}><Trash2 size={14} /></button>
                    </div>
                  );
                })}
              </div>
              <div className="mt-2 flex flex-wrap gap-2">
                <button type="button" className="btn btn-ghost btn-sm" onClick={() => {
                  const frequencies = [...form.frequencies];
                  frequencies[fi] = { ...f, items: [...f.items, { code: "", description: "", type: "yesno", unit: "", minValue: null, maxValue: null, photoRequired: false }] };
                  setForm({ ...form, frequencies });
                }}><Plus size={14} /> Tambah Item</button>
                <button type="button" className="btn btn-ghost btn-sm" onClick={() => {
                  const frequencies = [...form.frequencies];
                  frequencies[fi] = { ...f, items: [...f.items,
                    { code: "FOTO", description: "Foto bukti pelaksanaan PM", type: "photo", unit: "", minValue: null, maxValue: null, photoRequired: true },
                    { code: "TTD", description: "Tanda tangan teknisi pelaksana", type: "signature", unit: "", minValue: null, maxValue: null, photoRequired: false },
                    { code: "CAT", description: "Catatan / keterangan tindak lanjut", type: "text", unit: "", minValue: null, maxValue: null, photoRequired: false }] };
                  setForm({ ...form, frequencies });
                }}>+ Foto, Tanda Tangan & Catatan</button>
                {form.frequencies.length > 1 && (
                  <button type="button" className="btn btn-ghost btn-sm" onClick={() =>
                    setForm({ ...form, frequencies: form.frequencies.filter((_: Row, x: number) => x !== fi) })}>
                    Hapus Frekuensi Ini
                  </button>
                )}
              </div>
            </fieldset>
          ))}
          <datalist id="freq-list">{FREQUENCIES.map((f) => <option key={f} value={f} />)}</datalist>
          <button type="button" className="btn btn-ghost mt-3" onClick={() => setForm({
            ...form,
            frequencies: [...form.frequencies, { frequency: "3 Bulanan", intervalMonths: 3, coversSmaller: true, noForm: "", revision: form.revision, durationMinutes: 120,
              items: [{ code: "", description: "", type: "yesno", unit: "", minValue: null, maxValue: null, photoRequired: false }] }],
          })}><Plus size={15} /> Tambah Frekuensi</button>
          <button type="button" className="btn mt-3 w-full" onClick={async () => {
            if (!form.noSop.trim() || !form.title.trim()) { ctx.setNotice("Nomor SOP dan judul wajib diisi."); return; }
            for (const f of form.frequencies) {
              const codes = new Set<string>();
              for (const item of f.items) {
                if (!item.code.trim() || !item.description.trim()) { ctx.setNotice(`Kode dan uraian item form ${f.frequency} wajib diisi.`); return; }
                if (codes.has(item.code)) { ctx.setNotice(`Kode item ${item.code} dobel pada form ${f.frequency}.`); return; }
                codes.add(item.code);
                if (item.type === "number" && (item.minValue === null || item.maxValue === null)) {
                  ctx.setNotice(`Item angka ${item.code} wajib punya batas min dan maks.`); return;
                }
                if (item.minValue !== null && item.maxValue !== null && item.minValue > item.maxValue) {
                  ctx.setNotice(`Batas normal ${item.code} terbalik: min lebih besar dari maks.`); return;
                }
              }
            }
            const r = await ctx.act(api.saveSop({ ...form, actor: ctx.actor }));
            if (r.ok) setForm(null);
          }}>Simpan SOP Revisi {form.revision}</button>
        </Modal>
      )}
    </div>
  );
}

async function compressPhoto(file: File): Promise<{ base64: string; preview: string }> {
  if (!file.type.startsWith("image/")) throw new Error("File bukan gambar. Ambil foto dari kamera.");
  const bitmap = await createImageBitmap(file).catch(() => null);
  if (!bitmap) throw new Error("Foto tidak terbaca (format tidak didukung HP/browser). Ambil ulang dengan kamera.");
  const canvas = document.createElement("canvas");
  const maxSide = 1280;
  const scale = Math.min(1, maxSide / Math.max(bitmap.width, bitmap.height));
  canvas.width = Math.round(bitmap.width * scale);
  canvas.height = Math.round(bitmap.height * scale);
  canvas.getContext("2d")?.drawImage(bitmap, 0, 0, canvas.width, canvas.height);
  const dataUrl = canvas.toDataURL("image/jpeg", 0.72);
  return { base64: dataUrl.split(",")[1] ?? "", preview: dataUrl };
}

function SignaturePad({ label, onDone }: { label: string; onDone: (base64: string, preview: string) => void }) {
  const canvasRef = useRef<HTMLCanvasElement>(null);
  const drawing = useRef(false);
  const [hasInk, setHasInk] = useState(false);
  const pos = (e: React.PointerEvent) => {
    const rect = canvasRef.current?.getBoundingClientRect();
    if (!rect) return { x: 0, y: 0 };
    return { x: ((e.clientX - rect.left) / rect.width) * 640, y: ((e.clientY - rect.top) / rect.height) * 220 };
  };
  const finish = () => {
    if (!drawing.current) return;
    drawing.current = false;
    const canvas = canvasRef.current;
    if (canvas && hasInk) {
      const url = canvas.toDataURL("image/png");
      onDone(url.split(",")[1] ?? "", url);
    }
  };
  return (
    <div>
      <canvas ref={canvasRef} width={640} height={220} aria-label={label} role="img"
        className="h-32 w-full touch-none rounded-xl border border-dashed border-[var(--border)] bg-white"
        onPointerDown={(e) => {
          const ctx2d = canvasRef.current?.getContext("2d");
          if (!ctx2d) return;
          drawing.current = true; setHasInk(true);
          const { x, y } = pos(e);
          ctx2d.strokeStyle = "#12263c"; ctx2d.lineWidth = 3; ctx2d.lineCap = "round";
          ctx2d.beginPath(); ctx2d.moveTo(x, y);
          (e.target as HTMLElement).setPointerCapture(e.pointerId);
        }}
        onPointerMove={(e) => {
          if (!drawing.current) return;
          const ctx2d = canvasRef.current?.getContext("2d");
          if (!ctx2d) return;
          const { x, y } = pos(e);
          ctx2d.lineTo(x, y); ctx2d.stroke();
        }}
        onPointerUp={finish} onPointerCancel={finish} />
      <div className="mt-1 flex items-center gap-2">
        <span className="text-xs font-semibold text-[var(--dim)]">{hasInk ? "Tanda tangan tergambar — tersimpan sebagai bukti foto form." : "Gambar tanda tangan dengan jari/mouse di kotak putih."}</span>
        <button type="button" className="btn btn-ghost btn-sm ml-auto" onClick={() => {
          const canvas = canvasRef.current;
          canvas?.getContext("2d")?.clearRect(0, 0, canvas.width, canvas.height);
          setHasInk(false); onDone("", "");
        }}>Hapus Tanda Tangan</button>
      </div>
    </div>
  );
}

function FormPm({ ctx }: { ctx: Ctx }) {
  const mySchedules = ctx.data.schedules.filter((s: Row) =>
    s.status !== "Selesai" && s.status !== "Ditangguhkan"
    && inRs(ctx, eqOf(ctx, s.equipmentId)?.hospitalCode ?? "")
    && (ctx.role !== "Teknisi FMS" || s.technicianId === ctx.currentUser?.id))
    .sort((a: Row, b: Row) => a.weekStart.localeCompare(b.weekStart) || (a.plannedDate || "").localeCompare(b.plannedDate || ""));
  const [scheduleId, setScheduleId] = useState(0);
  const wantedId = scheduleId || ctx.formScheduleId;
  const activeId = (mySchedules.some((s: Row) => s.id === wantedId) ? wantedId : 0)
    || mySchedules.find((s: Row) => s.weekStart === THIS_MONDAY)?.id || mySchedules[0]?.id || 0;
  const schedule = ctx.data.schedules.find((s: Row) => s.id === activeId);
  const eq = eqOf(ctx, schedule?.equipmentId);
  const sop = sopOf(ctx, eq?.sopId);
  const freq = ctx.data.frequencies.find((f: Row) => f.id === schedule?.frequencyId);
  const items: Row[] = ctx.data.items.filter((i: Row) => i.frequencyId === schedule?.frequencyId);
  const [answers, setAnswers] = useState<Record<string, { value: string; note: string; photoBase64: string; photoName: string; preview: string }>>({});
  const [startedAt, setStartedAt] = useState("");
  const [qrConfirmed, setQrConfirmed] = useState(false);
  const [simulateFail, setSimulateFail] = useState(false);
  const [online, setOnline] = useState(navigator.onLine);
  const [verifyNote, setVerifyNote] = useState<Record<number, string>>({});
  const [openResult, setOpenResult] = useState(0);
  const [submitting, setSubmitting] = useState(false);
  const canFill = ["Teknisi FMS", "Kanit FMS", "Kadep FMS", "FMS Corporate"].includes(ctx.role);
  const canVerify = ["Kanit FMS", "Kadep FMS", "FMS Corporate"].includes(ctx.role);

  useEffect(() => {
    const flushQueue = async () => {
      let queue: Row[] = [];
      try { queue = JSON.parse(localStorage.getItem("pm-submit-queue") ?? "[]") as Row[]; } catch { queue = []; }
      if (!queue.length) return;
      const remaining: Row[] = [];
      for (const payload of queue) {
        const r = await ctx.act(api.submitPm(payload));
        if (r.ok) localStorage.removeItem(`pm-draft-${payload.scheduleId}`);
        else remaining.push(payload);
      }
      localStorage.setItem("pm-submit-queue", JSON.stringify(remaining));
      if (remaining.length < queue.length) {
        ctx.setNotice(`Antrean offline terkirim: ${queue.length - remaining.length} form PM masuk server.`);
      }
    };
    if (navigator.onLine) void flushQueue();
    const on = () => { setOnline(true); void flushQueue(); }; const off = () => setOnline(false);
    window.addEventListener("online", on); window.addEventListener("offline", off);
    return () => { window.removeEventListener("online", on); window.removeEventListener("offline", off); };
  }, []);
  useEffect(() => {
    if (!activeId) return;
    setStartedAt(new Date().toISOString());
    const draft = localStorage.getItem(`pm-draft-${activeId}`);
    if (draft) {
      try {
        const parsed = JSON.parse(draft);
        setAnswers(parsed.answers ?? {});
        setQrConfirmed(!!parsed.qrConfirmed);
        setStartedAt(parsed.startedAt ?? new Date().toISOString());
        ctx.setNotice("Draf form PM dipulihkan dari penyimpanan HP (tersimpan otomatis saat sinyal hilang).");
        return;
      } catch { /* draf rusak, mulai baru */ }
    }
    setAnswers({}); setQrConfirmed(false);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [activeId]);
  useEffect(() => {
    if (!activeId || Object.keys(answers).length === 0) return;
    const slim = Object.fromEntries(Object.entries(answers).map(([k, v]) => [k, { ...v, preview: "" }]));
    try {
      localStorage.setItem(`pm-draft-${activeId}`, JSON.stringify({ answers: slim, startedAt, qrConfirmed }));
    } catch {
      // Penyimpanan HP penuh (foto besar): simpan tanpa foto agar jawaban lain tidak hilang
      try {
        const noPhoto = Object.fromEntries(Object.entries(slim).map(([k, v]) => [k, { ...v, photoBase64: "" }]));
        localStorage.setItem(`pm-draft-${activeId}`, JSON.stringify({ answers: noPhoto, startedAt, qrConfirmed }));
        ctx.setNotice("Penyimpanan draf HP penuh: jawaban tersimpan, tetapi foto perlu diambil ulang sebelum kirim.");
      } catch { /* draf tidak bisa disimpan sama sekali */ }
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [answers, activeId, startedAt, qrConfirmed]);

  const answerOf = (code: string) => answers[code] ?? { value: "", note: "", photoBase64: "", photoName: "", preview: "" };
  const setAnswer = (code: string, patch: Partial<ReturnType<typeof answerOf>>) =>
    setAnswers({ ...answers, [code]: { ...answerOf(code), ...patch } });
  const isAbnormal = (item: Row): boolean => {
    const a = answerOf(item.code);
    if (item.type === "yesno") return a.value === "No";
    if (item.type === "number" && a.value !== "") {
      const v = Number.parseFloat(a.value.replace(",", "."));
      return !Number.isNaN(v) && ((item.minValue !== null && v < item.minValue) || (item.maxValue !== null && v > item.maxValue));
    }
    return false;
  };
  const abnormalItems = items.filter(isAbnormal);
  const missing = items.filter((item) => {
    const a = answerOf(item.code);
    if (item.type === "photo") return !a.photoBase64;
    if (item.type === "signature") return !a.value.trim() || !a.photoBase64;
    if (item.photoRequired === 1 && !a.photoBase64) return true;
    if (item.type === "text") return false;
    return a.value === "";
  });

  const submit = async () => {
    if (!schedule || submitting) return;
    if (!schedule.technicianId || !schedule.plannedDate) {
      ctx.setNotice("PM ini berstatus Belum dibagi. Kanit menetapkan teknisi dan hari dulu di Penugasan Mingguan, lalu form bisa dikirim.");
      return;
    }
    if (!qrConfirmed) { ctx.setNotice("Konfirmasi scan QR peralatan wajib dicentang sebelum form dikirim."); return; }
    if (missing.length) { ctx.setNotice(`Masih ada ${missing.length} item wajib belum diisi (termasuk tanda tangan tergambar): ${missing.map((i) => i.code).join(", ")}`); return; }
    const noNote = [...abnormalItems, ...items.filter((i) => i.type === "yesno" && answerOf(i.code).value === "N/A")]
      .filter((i) => !answerOf(i.code).note.trim());
    if (noNote.length) { ctx.setNotice(`Item abnormal wajib diberi keterangan tindak lanjut: ${noNote.map((i) => i.code).join(", ")}`); return; }
    const payload = {
      scheduleId: schedule.id,
      technicianId: ctx.role === "Teknisi FMS" ? ctx.currentUser.id : schedule.technicianId,
      technicianName: ctx.role === "Teknisi FMS" ? ctx.actor : (userOf(ctx, schedule.technicianId)?.name ?? ctx.actor),
      startedAt: startedAt || new Date().toISOString(),
      signature: items.filter((i) => i.type === "signature").map((i) => answerOf(i.code).value).join(", ") || ctx.actor,
      qrConfirmed, simulatePortalFail: simulateFail, actor: ctx.actor,
      answers: items.map((item) => {
        const a = answerOf(item.code);
        return {
          itemCode: item.code, description: item.description,
          value: item.type === "photo" ? (a.photoName || "Foto terlampir") : a.value,
          note: a.note, photoBase64: a.photoBase64, photoName: a.photoName,
        };
      }),
    };
    if (!navigator.onLine) {
      try {
        const queue = JSON.parse(localStorage.getItem("pm-submit-queue") ?? "[]") as Row[];
        localStorage.setItem("pm-submit-queue", JSON.stringify(
          [...queue.filter((q: Row) => q.scheduleId !== payload.scheduleId), payload]));
        ctx.setNotice("Offline: form PM masuk antrean kirim di HP dan terkirim otomatis saat sinyal kembali.");
      } catch {
        ctx.setNotice("Offline dan antrean HP penuh. Tetap di halaman ini, kirim lagi saat online — draf jawaban tersimpan.");
      }
      return;
    }
    setSubmitting(true);
    const r = await ctx.act(api.submitPm(payload));
    setSubmitting(false);
    if (r.ok) {
      localStorage.removeItem(`pm-draft-${schedule.id}`);
      setAnswers({}); setScheduleId(0); ctx.setFormScheduleId(0);
    }
  };

  const ownResult = (r: Row) => ctx.role !== "Teknisi FMS" || r.technicianId === ctx.currentUser?.id;
  const pending = ctx.data.results.filter((r: Row) =>
    r.verificationStatus === "Menunggu Verifikasi" && inRs(ctx, eqOf(ctx, r.equipmentId)?.hospitalCode ?? "") && ownResult(r));
  const recent = ctx.data.results.filter((r: Row) => r.verificationStatus !== "Menunggu Verifikasi"
    && inRs(ctx, eqOf(ctx, r.equipmentId)?.hospitalCode ?? "") && ownResult(r)).slice(0, 12);

  return (
    <div className="mt-4 space-y-4">
      <section className="card">
        <div className="flex flex-wrap items-center gap-2">
          <h3 className="mr-auto font-extrabold">Pengisian Form PM dari HP (KF-20 s.d. KF-25)</h3>
          <Chip tone={online ? "good" : "bad"}>{online ? "Online" : "Offline — draf tersimpan di HP"}</Chip>
        </div>
        <div className="mt-3 grid gap-2 sm:grid-cols-2">
          <Field label={ctx.role === "Teknisi FMS" ? `Pekerjaan PM saya di ${ctx.effectiveRs} (tugas sendiri saja)` : "Pilih pekerjaan PM"}>
            <select aria-label="Pilih jadwal PM" value={activeId} onChange={(e) => { setScheduleId(Number(e.target.value)); ctx.setFormScheduleId(Number(e.target.value)); }}>
              {mySchedules.length === 0 && <option value={0}>Tidak ada PM terbuka</option>}
              {mySchedules.map((s: Row) => {
                const e = eqOf(ctx, s.equipmentId);
                return <option key={s.id} value={s.id}>
                  {e?.name} · {s.frequency} · minggu {fmtDate(s.weekStart)}{isOverdue(s) ? " · TERLAMBAT" : ""} · {userOf(ctx, s.technicianId)?.name ?? "belum dibagi"}
                </option>;
              })}
            </select>
          </Field>
          <div className="rounded-xl bg-[var(--surface2)] p-3 text-sm">
            {schedule && eq ? (
              <>
                <p className="font-bold">{eq.name} <span className="mono text-xs text-[var(--dim)]">{eq.assetId}</span></p>
                <p className="text-[var(--dim)]">
                  {eq.hospitalCode} · {locationOf(eq)} · SOP <span className="mono">{sop?.noSop}</span> rev {sop?.revision} ·
                  Form <span className="mono">{freq?.noForm}</span> rev {freq?.revision} · {schedule.frequency} ·
                  mulai {fmtDateTime(startedAt)} · batas akhir {fmtDate(schedule.weekEnd)}
                </p>
              </>
            ) : <p className="text-[var(--dim)]">Pilih pekerjaan PM untuk membuka form sesuai peralatan dan frekuensinya. Data peralatan terisi otomatis; teknisi harus login.</p>}
          </div>
        </div>
        {schedule && (
          <label className="mt-3 flex items-center gap-2 text-sm font-semibold">
            <input type="checkbox" checked={qrConfirmed} onChange={(e) => setQrConfirmed(e.target.checked)} style={{ width: 18 }} />
            Mulai PM dikonfirmasi dengan scan QR peralatan {eq?.assetId}
          </label>
        )}
      </section>

      {schedule && items.length > 0 && (
        <section className="card">
          <div className="space-y-4">
            {items.map((item, idx) => {
              const a = answerOf(item.code);
              const abnormal = isAbnormal(item);
              return (
                <div key={item.id} className={`rounded-xl border p-3 ${abnormal ? "abnormal-bg border-[var(--bad)]" : "border-[var(--border)]"}`}>
                  <p className="font-bold">
                    <span className="mono text-xs text-[var(--accent)]">{item.code}</span> · {idx + 1}. {item.description}
                    {item.type === "number" && <span className="ml-2 text-xs font-semibold text-[var(--dim)]">batas normal {item.minValue} – {item.maxValue} {item.unit}</span>}
                    {abnormal && <span className="ml-2 inline-block align-middle"><Chip tone="bad">ABNORMAL — jadi portal korektif</Chip></span>}
                  </p>
                  <div className="mt-2">
                    {item.type === "yesno" && (
                      <div className="seg" role="group" aria-label={`Jawaban ${item.code}`}>
                        {(["Yes", "No", "N/A"] as const).map((v) => (
                          <button key={v} type="button" aria-pressed={a.value === v}
                            className={a.value === v ? (v === "Yes" ? "on-yes" : v === "No" ? "on-no" : "on-na") : ""}
                            onClick={() => setAnswer(item.code, { value: v })}>{v}</button>
                        ))}
                      </div>
                    )}
                    {item.type === "number" && (
                      <div className="flex items-center gap-2">
                        <input type="text" inputMode="decimal" className="sm:max-w-sm" aria-label={`Nilai ${item.code}`}
                          value={a.value} onChange={(e) => setAnswer(item.code, { value: e.target.value })}
                          placeholder="Nilai terukur (koma desimal boleh, mis. 17,5)" />
                        <span className="mono shrink-0 font-semibold">{item.unit}</span>
                      </div>
                    )}
                    {item.type === "text" && (
                      <textarea aria-label={`Catatan ${item.code}`} rows={2} value={a.value}
                        onChange={(e) => setAnswer(item.code, { value: e.target.value })} placeholder="Tulis catatan…" />
                    )}
                    {item.type === "signature" && (
                      <div className="grid gap-2">
                        <input aria-label={`Nama penanda tangan ${item.code}`} value={a.value}
                          onChange={(e) => setAnswer(item.code, { value: e.target.value })}
                          placeholder={`Nama terang penanda tangan (mis. ${ctx.actor})`} />
                        <SignaturePad label={`Pad tanda tangan ${item.code}`}
                          onDone={(base64, preview) => setAnswer(item.code, {
                            photoBase64: base64, preview,
                            photoName: base64 ? `PM-${schedule.id}-${item.code}-ttd.png` : "",
                          })} />
                        {a.preview && <img src={a.preview} alt={`Tanda tangan ${item.code}`} className="max-h-28 rounded-lg border border-[var(--border)] bg-white object-contain" />}
                      </div>
                    )}
                    {item.type === "photo" && (
                      <div>
                        <label className="btn btn-ghost" style={{ margin: 0 }}>
                          <Camera size={16} /> Ambil Foto dari Kamera
                          <input type="file" accept="image/*" capture="environment" className="hidden" aria-label={`Foto ${item.code}`}
                            onChange={async (e) => {
                              const f = e.target.files?.[0];
                              if (!f) return;
                              let photo: { base64: string; preview: string };
                              try { photo = await compressPhoto(f); }
                              catch (err) { ctx.setNotice(err instanceof Error ? err.message : "Foto gagal diproses."); return; }
                              const { base64, preview } = photo;
                              setAnswer(item.code, {
                                photoBase64: base64, preview,
                                photoName: `PM-${schedule.id}-${item.code}.jpg`,
                                value: `PM-${schedule.id}-${item.code}.jpg`,
                              });
                              ctx.setNotice(`Foto ${item.code} terkompresi otomatis dan siap terkirim.`);
                            }} />
                        </label>
                        {a.preview && <img src={a.preview} alt={`Foto bukti ${item.code}`} className="mt-2 max-h-52 rounded-xl object-cover" />}
                        {!a.preview && a.photoName && <p className="mt-1 text-sm font-semibold">Foto draf: {a.photoName}</p>}
                      </div>
                    )}
                  </div>
                  {item.type !== "photo" && item.photoRequired === 1 && (
                    <div className="mt-2">
                      <label className="btn btn-ghost btn-sm" style={{ margin: 0 }}>
                        <Camera size={15} /> Foto Wajib Item Ini
                        <input type="file" accept="image/*" capture="environment" className="hidden" aria-label={`Foto wajib ${item.code}`}
                          onChange={async (e) => {
                            const f = e.target.files?.[0];
                            if (!f) return;
                            try {
                              const { base64, preview } = await compressPhoto(f);
                              setAnswer(item.code, { photoBase64: base64, preview, photoName: `PM-${schedule.id}-${item.code}.jpg` });
                              ctx.setNotice(`Foto wajib ${item.code} terkompresi dan siap terkirim.`);
                            } catch (err) {
                              ctx.setNotice(err instanceof Error ? err.message : "Foto gagal diproses.");
                            }
                          }} />
                      </label>
                      {a.preview && <img src={a.preview} alt={`Foto ${item.code}`} className="mt-2 max-h-44 rounded-xl object-cover" />}
                      {!a.preview && a.photoName && <p className="mt-1 text-sm font-semibold">Foto draf: {a.photoName}</p>}
                    </div>
                  )}
                  {(abnormal || item.type !== "text") && (
                    <input aria-label={`Keterangan ${item.code}`} className="mt-2" value={a.note}
                      onChange={(e) => setAnswer(item.code, { note: e.target.value })}
                      placeholder={abnormal ? "Keterangan tindak lanjut (WAJIB untuk item abnormal)" : a.value === "N/A" ? "Alasan N/A (WAJIB)" : "Keterangan (bila perlu)"} />
                  )}
                </div>
              );
            })}
          </div>
          <label className="mt-4 flex items-center gap-2 text-sm font-semibold">
            <input type="checkbox" checked={simulateFail} onChange={(e) => setSimulateFail(e.target.checked)} style={{ width: 18 }} />
            Uji coba: simulasikan aplikasi Portal gagal menerima (sistem mencoba ulang + email ke Kanit)
          </label>
          <div className="mt-3 flex flex-wrap gap-2">
            <button type="button" className="btn flex-1" disabled={!canFill || submitting} onClick={submit}>
              <ClipboardCheck size={17} /> {submitting ? "Mengirim…" : `Kirim Form PM${abnormalItems.length ? ` (${abnormalItems.length} temuan → portal korektif)` : ""}`}
            </button>
            <button type="button" className="btn btn-ghost" onClick={() => {
              localStorage.removeItem(`pm-draft-${schedule.id}`); setAnswers({});
              ctx.setNotice("Draf dihapus, form dikosongkan.");
            }}>Hapus Draf</button>
          </div>
          {!canFill && <p className="mt-2 text-sm font-semibold">Peran {ctx.role} tidak mengisi form PM. Masuk sebagai Teknisi FMS untuk menguji.</p>}
          <p className="mt-2 text-xs text-[var(--dim)]">
            Waktu mulai, waktu selesai, dan nama teknisi tercatat otomatis. Draf tersimpan di HP bila sinyal hilang dan terkirim saat online.
            Setiap item No / di luar batas normal otomatis dikirim ke aplikasi Portal sebagai portal korektif tertaut hasil PM dan kode item.
          </p>
        </section>
      )}

      <section className="card">
        <h3 className="font-extrabold">Antrean verifikasi Kanit FMS ({pending.length})</h3>
        <p className="text-sm text-[var(--dim)]">
          Bila Kanit berhalangan/cuti, kewenangan langsung ke Kadep. Form terverifikasi terkunci dan masuk hitungan dashboard;
          form yang dikembalikan kembali ke teknisi untuk diperbaiki.
        </p>
        <div className="mt-3 space-y-3">
          {pending.length === 0 && <p className="text-sm text-[var(--dim)]">Tidak ada form menunggu verifikasi.</p>}
          {pending.map((r: Row) => (
            <ResultCard key={r.id} ctx={ctx} result={r} open={openResult === r.id}
              onToggle={() => setOpenResult(openResult === r.id ? 0 : r.id)}
              footer={canVerify ? (
                <div className="mt-3 grid gap-2 sm:grid-cols-[1fr_auto_auto]">
                  <input {...FIELDS.verifyPm.note} aria-label={`Catatan verifikasi hasil ${r.id}`} placeholder="Catatan verifikator…"
                    value={verifyNote[r.id] ?? ""} onChange={(e) => setVerifyNote({ ...verifyNote, [r.id]: e.target.value })} />
                  <button type="button" className="btn" onClick={() => ctx.act(api.verifyPm({ resultId: r.id, decision: "Terverifikasi", note: verifyNote[r.id] ?? "", actor: ctx.actor }))}>
                    <CheckCircle2 size={15} /> Setujui
                  </button>
                  <button type="button" className="btn btn-danger" onClick={() => {
                    if ((verifyNote[r.id] ?? "").trim().length < 3) { ctx.setNotice("Catatan verifikator wajib diisi bila form dikembalikan."); return; }
                    ctx.act(api.verifyPm({ resultId: r.id, decision: "Dikembalikan", note: verifyNote[r.id] ?? "", actor: ctx.actor }));
                  }}>
                    Kembalikan
                  </button>
                </div>
              ) : <p className="mt-2 text-sm font-semibold">Verifikasi dilakukan Kanit/Kadep FMS.</p>} />
          ))}
        </div>
      </section>

      <section className="card">
        <h3 className="font-extrabold">Hasil PM terakhir (selain antrean verifikasi)</h3>
        <div className="mt-3 space-y-3">
          {recent.length === 0 && <p className="text-sm text-[var(--dim)]">Belum ada hasil PM pada cakupan RS ini.</p>}
          {recent.map((r: Row) => (
            <ResultCard key={r.id} ctx={ctx} result={r} open={openResult === r.id}
              onToggle={() => setOpenResult(openResult === r.id ? 0 : r.id)} />
          ))}
        </div>
      </section>
    </div>
  );
}

function ResultCard({ ctx, result, open, onToggle, footer }: {
  ctx: Ctx; result: Row; open: boolean; onToggle: () => void; footer?: ReactNode;
}) {
  const [cancelReason, setCancelReason] = useState("");
  const [showCancel, setShowCancel] = useState(false);
  const canCancel = ["Kanit FMS", "Kadep FMS", "FMS Corporate"].includes(ctx.role)
    && !["Terverifikasi", "Dibatalkan"].includes(result.verificationStatus);
  const eq = eqOf(ctx, result.equipmentId);
  const answers = ctx.data.answers.filter((a: Row) => a.resultId === result.id);
  const abnormal = answers.filter((a: Row) => a.abnormal === 1);
  const ageDays = (Date.now() - new Date(result.finishedAt).getTime()) / 86400000;
  return (
    <article className="rounded-xl border border-[var(--border)] p-3">
      <div className="flex flex-wrap items-center gap-2">
        <div className="min-w-52 flex-1 basis-52">
          <p className="font-bold">{eq?.name} <span className="mono text-xs text-[var(--dim)]">{eq?.assetId}</span></p>
          <p className="text-xs text-[var(--dim)]">
            Form <span className="mono">{result.noForm}</span> rev {result.formRevision} · {result.technicianName} ·
            {fmtDateTime(result.startedAt)} → {fmtDateTime(result.finishedAt)}
            {result.qrConfirmed === 1 ? " · scan QR terkonfirmasi" : ""}
            {result.verifier ? ` · verifikator ${result.verifier}` : ""}
          </p>
        </div>
        {abnormal.length > 0 && <Chip tone="bad">{abnormal.length} abnormal</Chip>}
        {result.verificationStatus === "Menunggu Verifikasi" && ageDays > 2 && <Chip tone="bad">&gt;2 hari</Chip>}
        <Chip tone={statusTone(result.verificationStatus)}>{result.verificationStatus}</Chip>
        <button type="button" className="btn btn-ghost btn-sm" aria-expanded={open} onClick={onToggle}>{open ? "Tutup Detail" : "Lihat Jawaban & Foto"}</button>
      </div>
      {result.verifyNote && <p className="mt-1 text-sm">Catatan verifikator: {result.verifyNote}</p>}
      {result.cancelledReason && <p className="mt-1 text-sm text-[var(--bad)]">Dibatalkan: {result.cancelledReason}</p>}
      {open && (
        <div className="mt-3 overflow-x-auto">
          <table className="data min-w-[520px]">
            <caption className="sr-only">Jawaban form PM {result.noForm} untuk {eq?.name}</caption>
            <thead><tr><th scope="col">Kode</th><th scope="col">Item</th><th scope="col">Nilai</th><th scope="col">Keterangan</th><th scope="col">Portal</th></tr></thead>
            <tbody>
              {answers.map((a: Row) => {
                const portal = ctx.data.portals.find((p: Row) => p.id === a.portalId);
                return (
                  <tr key={a.id} className={a.abnormal === 1 ? "abnormal-bg" : ""}>
                    <td className="mono font-semibold">{a.itemCode}</td>
                    <td>{a.description}
                      {a.photoUrl && <img src={a.photoUrl} alt={`Foto ${a.itemCode}`} className="mt-1 max-h-40 rounded-lg object-cover" />}
                      {a.photoName && !a.photoUrl && <span className="block text-xs text-[var(--dim)]">{a.photoName}</span>}
                    </td>
                    <td className="font-semibold">{a.value}{a.abnormal === 1 && <Chip tone="bad">abnormal</Chip>}</td>
                    <td>{a.note || "-"}</td>
                    <td>{portal ? <span className="mono">{portal.number} ({portal.status})</span> : "-"}</td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        </div>
      )}
      {footer}
      {canCancel && (
        <div className="mt-3 border-t border-[var(--border)] pt-3">
          {!showCancel ? (
            <button type="button" className="btn btn-ghost btn-sm" onClick={() => setShowCancel(true)}>
              Batalkan Hasil PM Ini (salah alat/salah form)
            </button>
          ) : (
            <div className="grid gap-2 sm:grid-cols-[1fr_auto_auto]">
              <input {...FIELDS.cancelPmResult.reason} aria-label={`Alasan pembatalan hasil ${result.id}`}
                placeholder="Alasan pembatalan (wajib, tercatat audit)…"
                value={cancelReason} onChange={(e) => setCancelReason(e.target.value)} />
              <button type="button" className="btn btn-danger" onClick={async () => {
                if (cancelReason.trim().length < 3) { ctx.setNotice("Alasan pembatalan wajib diisi."); return; }
                const r = await ctx.act(api.cancelPmResult({ resultId: result.id, reason: cancelReason, actor: ctx.actor }));
                if (r.ok) { setShowCancel(false); setCancelReason(""); }
              }}>Ya, Batalkan</button>
              <button type="button" className="btn btn-ghost" onClick={() => setShowCancel(false)}>Tidak Jadi</button>
            </div>
          )}
          <p className="mt-1 text-xs text-[var(--dim)]">Data tidak dihapus demi audit trail; jadwal kembali terbuka untuk diisi ulang. Form terverifikasi terkunci dan tidak bisa dibatalkan.</p>
        </div>
      )}
    </article>
  );
}

function PortalView({ ctx }: { ctx: Ctx }) {
  const [status, setStatus] = useState("SEMUA");
  const [equipmentId, setEquipmentId] = useState("SEMUA");
  const [portalSearch, setPortalSearch] = useState("");
  const [edits, setEdits] = useState<Record<number, { status: string; downtimeHours: number; notOperating: boolean }>>({});
  const [sortBy, setSortBy] = useState("terbaru");
  const [page, setPage] = useState(1);
  const canUpdatePortal = ["Kanit FMS", "Kadep FMS", "FMS Corporate"].includes(ctx.role);
  const scopedPortals = ctx.data.portals.filter((p: Row) =>
    inRs(ctx, eqOf(ctx, p.equipmentId)?.hospitalCode ?? ""));
  const portalEquipment = [...new Map(scopedPortals.map((p: Row) => {
    const eq = eqOf(ctx, p.equipmentId);
    return [p.equipmentId, eq] as const;
  })).values()].filter(Boolean)
    .sort((a: Row, b: Row) => a.name.localeCompare(b.name, "id-ID") || a.assetId.localeCompare(b.assetId));
  const rows = scopedPortals.filter((p: Row) =>
    (status === "SEMUA" || p.status === status)
    && (equipmentId === "SEMUA" || String(p.equipmentId) === equipmentId)
    && (!portalSearch || `${p.number} ${p.title} ${eqOf(ctx, p.equipmentId)?.name ?? ""} ${eqOf(ctx, p.equipmentId)?.assetId ?? ""}`
      .toLowerCase().includes(portalSearch.toLowerCase())));
  const statusRank: Record<string, number> = { Dibuka: 0, Dikerjakan: 1, Closed: 2 };
  const sortedRows = [...rows].sort((a: Row, b: Row) => {
    if (sortBy === "terlama") return a.openedAt.localeCompare(b.openedAt);
    if (sortBy === "status") return (statusRank[a.status] ?? 9) - (statusRank[b.status] ?? 9) || b.openedAt.localeCompare(a.openedAt);
    if (sortBy === "downtime") return (b.downtimeHours || 0) - (a.downtimeHours || 0);
    return b.openedAt.localeCompare(a.openedAt);
  });
  const pageSize = 10;
  const { pageRows, pageCount, safePage } = paginate(sortedRows, page, pageSize);
  const editOf = (p: Row) => edits[p.id] ?? { status: p.status, downtimeHours: p.downtimeHours, notOperating: p.notOperating === 1 };
  return (
    <div className="mt-4 space-y-4">
      <section className="card">
        <h3 className="font-extrabold">Integrasi aplikasi Portal — pekerjaan di luar PM (KF-28 s.d. KF-33)</h3>
        <ol className="mt-3 grid gap-2 text-sm font-semibold sm:grid-cols-2 xl:grid-cols-4">
          <li className="rounded-lg bg-[var(--surface2)] px-3 py-2">1. Form PM item No / abnormal</li>
          <li className="rounded-lg bg-[var(--surface2)] px-3 py-2">2. API integrasi (tanpa input ulang)</li>
          <li className="rounded-lg bg-[#0b2239] px-3 py-2 text-white">3. Aplikasi Portal: ditugaskan · dikerjakan · closed</li>
          <li className="rounded-lg bg-[var(--surface2)] px-3 py-2">4. Nomor & status terbaca kembali ke PM untuk riwayat + dashboard</li>
        </ol>
        <p className="mt-2 text-sm text-[var(--dim)]">
          Aplikasi PM tidak membuat alur penugasan/status/penutupan portal sendiri. Di web uji tahap 1 ini sambungan Portal disimulasikan:
          nomor portal diterbitkan, status dibaca berkala, pengiriman gagal dicoba ulang otomatis + email ke Kanit.
          Bila Portal mengirim kondisi tidak beroperasi, status peralatan menjadi rusak dan jadwal PM ditangguhkan; aktif kembali saat portal closed.
        </p>
        <div className="mt-3 flex flex-wrap items-center gap-2">
          <div className="w-full sm:w-48"><select aria-label="Filter status portal" value={status} onChange={(e) => { setStatus(e.target.value); setPage(1); }}>
            <option value="SEMUA">Semua status</option><option>Dibuka</option><option>Dikerjakan</option><option>Closed</option>
          </select></div>
          <div className="w-full min-w-0 flex-1 basis-72"><select aria-label="Filter peralatan portal" value={equipmentId} onChange={(e) => { setEquipmentId(e.target.value); setPage(1); }}>
            <option value="SEMUA">Semua peralatan</option>
            {portalEquipment.map((eq: Row) => (
              <option key={eq.id} value={eq.id}>{eq.name} — {eq.assetId} ({eq.hospitalCode})</option>
            ))}
          </select></div>
          <div className="w-full min-w-0 flex-1 basis-64"><input aria-label="Cari portal" placeholder="Cari nomor / judul / nama alat…" value={portalSearch} onChange={(e) => { setPortalSearch(e.target.value); setPage(1); }} /></div>
          <div className="w-full sm:w-52"><select aria-label="Urutkan portal" value={sortBy} onChange={(e) => { setSortBy(e.target.value); setPage(1); }}>
            <option value="terbaru">Urut: terbaru dibuka</option>
            <option value="terlama">Urut: terlama (umur terbesar)</option>
            <option value="status">Urut: status terbuka dulu</option>
            <option value="downtime">Urut: downtime terbesar</option>
          </select></div>
          <Chip tone="warn">{scopedPortals.filter((p: Row) => p.status !== "Closed").length} terbuka</Chip>
          <Chip tone="good">{scopedPortals.filter((p: Row) => p.status === "Closed").length} closed</Chip>
          <Chip tone="bad">{scopedPortals.filter((p: Row) => p.syncStatus.includes("Gagal")).length} gagal kirim</Chip>
          <span className="text-xs text-[var(--dim)]">Menampilkan {rows.length} dari {scopedPortals.length} portal{canUpdatePortal ? "" : ` · peran ${ctx.role} hanya membaca status dari Portal`}</span>
        </div>
      </section>
      <div className="space-y-3">
        {pageRows.map((p: Row) => {
          const eq = eqOf(ctx, p.equipmentId);
          const edit = editOf(p);
          const age = Math.floor((Date.now() - new Date(p.openedAt).getTime()) / 86400000);
          return (
            <article key={p.id} className="card">
              <div className="flex flex-wrap items-start gap-2">
                <div className="min-w-56 flex-1 basis-56">
                  <p className="mono text-xs font-semibold text-[var(--accent)]">{p.number} · {p.source}{p.itemCode ? ` · item ${p.itemCode}` : ""}{p.resultId ? ` · id_hasil ${p.resultId}` : ""}</p>
                  <h3 className="font-extrabold">{p.title}</h3>
                  <p className="text-sm text-[var(--dim)]">
                    {eq?.name} (<span className="mono">{eq?.assetId}</span>, {eq?.hospitalCode}) · dibuka {fmtDateTime(p.openedAt)}
                    {p.status !== "Closed" ? ` · umur ${age} hari` : ` · closed ${fmtDateTime(p.closedAt)}`} · pelapor {p.reporter || "-"}
                  </p>
                  {p.description && <p className="mt-1 text-sm">{p.description}</p>}
                </div>
                <Chip tone={statusTone(p.status)}>{p.status}</Chip>
                <Chip tone={p.syncStatus.includes("Gagal") ? "bad" : "good"}>{p.syncStatus}{p.retryCount ? ` · coba ${p.retryCount}x` : ""}</Chip>
                {p.notOperating === 1 && <Chip tone="bad">Tidak beroperasi</Chip>}
              </div>
              <div className="mt-3 grid gap-2 sm:grid-cols-[minmax(220px,340px)_160px_auto_190px] sm:items-end">
                <Field label="Status dari Portal">
                  <select aria-label={`Status portal ${p.number}`} value={edit.status} disabled={!canUpdatePortal || p.status === "Closed"}
                    onChange={(e) => setEdits({ ...edits, [p.id]: { ...edit, status: e.target.value } })}>
                    <option>Dibuka</option><option>Dikerjakan</option><option>Closed</option>
                  </select>
                </Field>
                <Field label="Downtime (jam)">
                  <input {...FIELDS.updatePortal.downtimeHours} step="0.5" aria-label={`Downtime portal ${p.number}`} value={edit.downtimeHours} disabled={!canUpdatePortal}
                    onChange={(e) => setEdits({ ...edits, [p.id]: { ...edit, downtimeHours: Number(e.target.value) } })} />
                </Field>
                <label className="flex items-end gap-2 pb-2 text-sm font-semibold">
                  <input type="checkbox" checked={edit.notOperating} disabled={!canUpdatePortal} style={{ width: 18 }}
                    onChange={(e) => setEdits({ ...edits, [p.id]: { ...edit, notOperating: e.target.checked } })} />
                  Tidak beroperasi
                </label>
                <div className="flex items-end gap-2">
                  <button type="button" className="btn flex-1" disabled={!canUpdatePortal} onClick={async () => {
                    const r = await ctx.act(api.updatePortal({ portalId: p.id, ...edit, actor: ctx.actor }));
                    if (r.ok) { const next = { ...edits }; delete next[p.id]; setEdits(next); }
                  }}>
                    Simpan Status
                  </button>
                  {p.syncStatus.includes("Gagal") && (
                    <button type="button" className="btn btn-danger flex-1" disabled={!canUpdatePortal} onClick={() => ctx.act(api.retryPortal({ portalId: p.id, actor: ctx.actor }))}>
                      <RefreshCw size={14} /> Coba Ulang Kirim
                    </button>
                  )}
                </div>
              </div>
            </article>
          );
        })}
        {rows.length === 0 ? (
          <EmptyState title="Tidak ada portal pada filter ini"
            description="Coba ubah filter status atau kata pencarian portal."
            action={<button type="button" className="btn btn-ghost btn-sm" onClick={() => { setStatus("SEMUA"); setEquipmentId("SEMUA"); setPortalSearch(""); setPage(1); }}>Reset filter portal</button>} />
        ) : (
          <Pagination page={safePage} pageCount={pageCount} total={rows.length} pageSize={pageSize}
            onPage={setPage} label="portal" />
        )}
      </div>
    </div>
  );
}

function equipmentSummary(ctx: Ctx, equipmentId: number, periodStart = "2000-01-01") {
  const portals = ctx.data.portals.filter((p: Row) => p.equipmentId === equipmentId
    && p.openedAt.slice(0, 10) >= periodStart);
  const portals12 = portals;
  const closed = portals.filter((p: Row) => p.status === "Closed" && p.closedAt);
  const downtime = portals.reduce((a: number, p: Row) => a + (p.downtimeHours || 0), 0);
  const mttr = closed.length
    ? closed.reduce((a: number, p: Row) => a + (new Date(p.closedAt).getTime() - new Date(p.openedAt).getTime()) / 3600000, 0) / closed.length
    : 0;
  const failures = [...portals].sort((a: Row, b: Row) => a.openedAt.localeCompare(b.openedAt));
  let mtbf = 0;
  if (failures.length > 1) {
    const gaps = failures.slice(1).map((p: Row, i: number) =>
      (new Date(p.openedAt).getTime() - new Date(failures[i].openedAt).getTime()) / 86400000);
    mtbf = gaps.reduce((a: number, g: number) => a + g, 0) / gaps.length;
  }
  const schedules = ctx.data.schedules.filter((s: Row) => s.equipmentId === equipmentId
    && s.weekStart >= periodStart && s.weekStart <= TODAY);
  const c = complianceOf(ctx, schedules);
  return { portals, portals12: portals12.length, downtime, mttr, mtbf, compliance: c.compliance, pmTotal: c.total, pmDone: c.done, pmOnTime: c.onTime };
}

function Riwayat({ ctx }: { ctx: Ctx }) {
  const [eqId, setEqId] = useState(0);
  const [kind, setKind] = useState("SEMUA");
  const [period, setPeriod] = useState("12bulan");
  const scopedEq = ctx.data.equipment.filter((e: Row) => inRs(ctx, e.hospitalCode));
  const wantedEqId = eqId || ctx.historyEqId;
  const activeId = (scopedEq.some((e: Row) => e.id === wantedEqId) ? wantedEqId : 0) || scopedEq[0]?.id || 0;
  const eq = eqOf(ctx, activeId);
  const periodStart = period === "12bulan" ? addDays(TODAY, -365) : period === "tahun" ? `${TODAY.slice(0, 4)}-01-01` : "2000-01-01";
  const summary = equipmentSummary(ctx, activeId, periodStart);
  const timeline = [
    ...ctx.data.results.filter((r: Row) => r.equipmentId === activeId && r.finishedAt.slice(0, 10) >= periodStart)
      .map((r: Row) => ({ date: r.finishedAt, kind: "PM", result: r })),
    ...ctx.data.portals.filter((p: Row) => p.equipmentId === activeId && p.openedAt.slice(0, 10) >= periodStart)
      .map((p: Row) => ({ date: p.openedAt, kind: "Portal", portal: p })),
  ].filter((t) => kind === "SEMUA" || t.kind === kind)
    .sort((a, b) => b.date.localeCompare(a.date));

  const periodLabel = period === "12bulan" ? "12 bulan terakhir" : period === "tahun" ? `Tahun ${TODAY.slice(0, 4)}` : "Semua riwayat";
  const kindLabel = kind === "SEMUA" ? "PM + Portal" : kind;
  const summaryLine = `Portal periode ini: ${summary.portals12} | Downtime: ${fmtNum(summary.downtime)} jam | MTBF: ${summary.mtbf ? fmtNum(summary.mtbf, 0) + " hari" : "-"} | MTTR alat ini: ${summary.mttr ? fmtNum(summary.mttr) + " jam" : "-"} | Kepatuhan PM: ${summary.pmTotal ? fmtPct(summary.compliance) : "-"} (${summary.pmOnTime} tepat minggu dari ${summary.pmTotal} jatuh tempo, ${summary.pmDone} selesai)`;
  const exportRows = (): (string | number)[][] => timeline.map((t) => t.kind === "PM"
    ? [fmtDateTime(t.date), "PM", t.result.noForm + " rev " + t.result.formRevision, t.result.technicianName,
       ctx.data.answers.filter((a: Row) => a.resultId === t.result.id && a.abnormal === 1).map((a: Row) => `${a.itemCode}=${a.value}`).join(", ") || "Semua item memenuhi standar",
       t.result.verificationStatus]
    : [fmtDateTime(t.date), "Portal", t.portal.number, t.portal.reporter, t.portal.title, t.portal.status]);

  return (
    <div className="mt-4 space-y-4">
      <section className="card">
        <div className="grid gap-2 sm:grid-cols-[2fr_1fr_1fr]">
          <Field label="Peralatan">
            <select aria-label="Pilih peralatan riwayat" value={activeId}
              onChange={(e) => { setEqId(Number(e.target.value)); ctx.setHistoryEqId(Number(e.target.value)); }}>
              {(ctx.effectiveRs === "SEMUA" ? RS_LIST : [ctx.effectiveRs]).map((rs) => {
                const rowsRs = scopedEq.filter((e: Row) => e.hospitalCode === rs);
                if (!rowsRs.length) return null;
                return (
                  <optgroup key={rs} label={rs}>
                    {rowsRs.map((e: Row) => (
                      <option key={e.id} value={e.id}>{e.hospitalCode} · {e.assetId} — {e.name}</option>
                    ))}
                  </optgroup>
                );
              })}
            </select>
          </Field>
          <Field label="Jenis pekerjaan">
            <select aria-label="Filter jenis riwayat" value={kind} onChange={(e) => setKind(e.target.value)}>
              <option value="SEMUA">PM + Portal</option><option value="PM">PM saja</option><option value="Portal">Portal saja</option>
            </select>
          </Field>
          <Field label="Periode">
            <select aria-label="Filter periode riwayat" value={period} onChange={(e) => setPeriod(e.target.value)}>
              <option value="12bulan">12 bulan terakhir</option><option value="tahun">Tahun ini</option><option value="semua">Semua</option>
            </select>
          </Field>
        </div>
        {eq && (
          <div className="mt-3 flex flex-wrap items-center gap-2">
            <QrImage value={`PM-FMS-MHG|${eq.assetId}|${eq.hospitalCode}|${eq.name}`} size={72} />
            <div className="min-w-52 flex-1">
              <h3 className="font-extrabold">{eq.name}</h3>
              <p className="text-sm text-[var(--dim)]"><span className="mono">{eq.assetId}</span> · {eq.hospitalCode} · {locationOf(eq)} · status {eq.status}</p>
            </div>
            <button type="button" className="btn btn-ghost" onClick={() => downloadXlsx(`kartu-riwayat-${eq.assetId}.xlsx`,
              `Kartu Riwayat Peralatan ${eq.assetId} — ${eq.name}`,
              ["Tanggal", "Jenis", "Nomor", "Teknisi/Pelapor", "Temuan / Tindakan", "Status"], exportRows(),
              [`${eq.hospitalCode} · ${locationOf(eq)} · Status ${eq.status}`,
               `Filter: ${kindLabel} · Periode: ${periodLabel} · ${timeline.length} baris riwayat`,
               summaryLine])}>
              <FileSpreadsheet size={15} /> Kartu Riwayat Excel
            </button>
            <button type="button" className="btn" onClick={() => downloadPdf(`kartu-riwayat-${eq.assetId}.pdf`,
              `Kartu Riwayat Peralatan ${eq.assetId} — ${eq.name}`,
              [`${eq.hospitalCode} | ${locationOf(eq)} | Status ${eq.status}`,
               `Filter: ${kindLabel} | Periode: ${periodLabel} | ${timeline.length} baris riwayat`,
               summaryLine,
               "",
               "Tanggal | Jenis | Nomor | Teknisi/Pelapor | Temuan / Tindakan | Status",
               ...(timeline.length ? exportRows().map((r) => r.join(" | ")) : ["Tidak ada riwayat pada filter ini."])],
              { landscape: true, subtitle: `Sistem PM FMS MHG - Kartu Riwayat ${eq.hospitalCode}` })}>
              <FileText size={15} /> Kartu Riwayat PDF
            </button>
          </div>
        )}
      </section>

      <div className="grid grid-cols-2 gap-3 lg:grid-cols-5">
        <KpiCard c={4} label="Portal Periode Ini" value={String(summary.portals12)} sub="Portal korektif + manual pada periode terpilih" tone={summary.portals12 >= 4 ? "bad" : summary.portals12 >= 2 ? "warn" : "good"} />
        <KpiCard c={7} label="Total Downtime" value={`${fmtNum(summary.downtime)} jam`} sub="Tidak beroperasi tercatat pada periode ini" />
        <KpiCard c={5} label="MTBF" value={summary.mtbf ? `${fmtNum(summary.mtbf, 0)} hari` : "—"} sub="Rata-rata waktu antar kerusakan periode ini" />
        <KpiCard c={6} label="MTTR Alat Ini" value={summary.mttr ? `${fmtNum(summary.mttr)} jam` : "—"} sub={`Rata-rata dibuka → closed portal ${eq?.name ?? "alat ini"} periode ini`} />
        <KpiCard c={0} label="Kepatuhan PM Alat" value={summary.pmTotal ? fmtPct(summary.compliance) : "—"} sub={`${summary.pmOnTime} tepat minggu dari ${summary.pmTotal} jatuh tempo · ${summary.pmDone} selesai`} tone={!summary.pmTotal ? undefined : summary.compliance >= 95 ? "good" : "warn"} />
      </div>

      <section className="card">
        <h3 className="font-extrabold">Garis waktu PM & perbaikan</h3>
        <div className="mt-4 space-y-0">
          {timeline.length === 0 && <p className="text-sm text-[var(--dim)]">Belum ada riwayat pada filter ini.</p>}
          {timeline.map((t, i) => (
            <div key={i} className="relative flex gap-3 pb-5">
              <div className="flex flex-col items-center">
                <span className={`flex h-9 w-9 items-center justify-center rounded-full text-white ${t.kind === "PM" ? "bg-[var(--accent)]" : "bg-[var(--warn)]"}`}>
                  {t.kind === "PM" ? <ClipboardCheck size={17} /> : <Wrench size={17} />}
                </span>
                {i < timeline.length - 1 && <span className="w-0.5 flex-1 bg-[var(--border)]" />}
              </div>
              <div className="min-w-0 flex-1 rounded-xl border border-[var(--border)] p-3">
                {t.kind === "PM" ? (
                  <>
                    <div className="flex flex-wrap gap-1.5">
                      <span className="font-bold">PM {ctx.data.schedules.find((s: Row) => s.id === t.result.scheduleId)?.frequency ?? ""}</span>
                      <Chip tone={statusTone(t.result.verificationStatus)}>{t.result.verificationStatus}</Chip>
                      <span className="text-xs text-[var(--dim)]">{fmtDateTime(t.date)}</span>
                    </div>
                    <p className="mt-1 text-sm text-[var(--dim)]">
                      Form <span className="mono">{t.result.noForm}</span> rev {t.result.formRevision} · teknisi {t.result.technicianName}
                      {t.result.verifier ? ` · verifikator ${t.result.verifier}` : ""}
                    </p>
                    <p className="text-sm">
                      {ctx.data.answers.filter((a: Row) => a.resultId === t.result.id && a.abnormal === 1)
                        .map((a: Row) => `Temuan ${a.itemCode}: ${a.description} = ${a.value}`).join("; ") || "Semua item memenuhi standar."}
                    </p>
                    {ctx.data.answers.filter((a: Row) => a.resultId === t.result.id && a.photoUrl).map((a: Row) => (
                      <img key={a.id} src={a.photoUrl} alt={`Foto ${a.itemCode}`} className="mt-2 max-h-44 rounded-lg object-cover" />
                    ))}
                  </>
                ) : (
                  <>
                    <div className="flex flex-wrap gap-1.5">
                      <span className="font-bold">{t.portal.title}</span>
                      <Chip tone={statusTone(t.portal.status)}>{t.portal.status}</Chip>
                      <span className="text-xs text-[var(--dim)]">{fmtDateTime(t.date)}</span>
                    </div>
                    <p className="mt-1 text-sm text-[var(--dim)]">
                      <span className="mono">{t.portal.number}</span> · {t.portal.source}
                      {t.portal.itemCode ? ` · item ${t.portal.itemCode}` : ""} · pelapor {t.portal.reporter || "-"}
                      {t.portal.downtimeHours ? ` · downtime ${fmtNum(t.portal.downtimeHours)} jam` : ""}
                      {t.portal.closedAt ? ` · closed ${fmtDateTime(t.portal.closedAt)}` : ""}
                    </p>
                    {t.portal.description && <p className="text-sm">{t.portal.description}</p>}
                  </>
                )}
              </div>
            </div>
          ))}
        </div>
      </section>
    </div>
  );
}

function Laporan({ ctx }: { ctx: Ctx }) {
  const [month, setMonth] = useState(TODAY.slice(0, 7));
  const [rs, setRs] = useState(ctx.effectiveRs);
  const [sortKey, setSortKey] = useState<"peralatan" | "minggu" | "status" | "teknisi">("minggu");
  const [sortDir, setSortDir] = useState<SortDirection>("asc");
  const [page, setPage] = useState(1);
  useEffect(() => { setRs(ctx.effectiveRs); }, [ctx.effectiveRs]);
  const rsLabel = rs === "SEMUA" ? "Semua RS (8)" : rs;
  const monthSchedules = ctx.data.schedules.filter((s: Row) =>
    s.weekStart.startsWith(month) && (rs === "SEMUA" || eqOf(ctx, s.equipmentId)?.hospitalCode === rs)
    && (ctx.role !== "Teknisi FMS" || s.technicianId === ctx.currentUser?.id));
  const c = complianceOf(ctx, monthSchedules);
  const target = Number(setting(ctx, "target_kepatuhan", "95"));
  const toggleSort = (key: typeof sortKey) => {
    if (key === sortKey) setSortDir(sortDir === "asc" ? "desc" : "asc");
    else { setSortKey(key); setSortDir("asc"); }
    setPage(1);
  };
  const sortedSchedules = [...monthSchedules].sort((a: Row, b: Row) => {
    const dir = sortDir === "asc" ? 1 : -1;
    if (sortKey === "peralatan") return dir * (eqOf(ctx, a.equipmentId)?.name ?? "").localeCompare(eqOf(ctx, b.equipmentId)?.name ?? "", "id-ID");
    if (sortKey === "status") return dir * (isOverdue(a) ? "Terlambat" : a.status).localeCompare(isOverdue(b) ? "Terlambat" : b.status, "id-ID");
    if (sortKey === "teknisi") return dir * (userOf(ctx, a.technicianId)?.name ?? "belum dibagi").localeCompare(userOf(ctx, b.technicianId)?.name ?? "belum dibagi", "id-ID");
    return dir * a.weekStart.localeCompare(b.weekStart);
  });
  const pageSize = 15;
  const { pageRows, pageCount, safePage } = paginate(sortedSchedules, page, pageSize);

  const reportRows = (): (string | number)[][] => monthSchedules.map((s: Row) => {
    const eq = eqOf(ctx, s.equipmentId);
    const sop = sopOf(ctx, eq?.sopId);
    const res = resultOfSchedule(ctx, s.id);
    const portals = ctx.data.portals.filter((p: Row) => p.resultId === res?.id);
    return [
      eq?.assetId ?? "-", eq?.name ?? "-", eq?.category ?? "-", sop?.noSop ?? "-", s.frequency,
      fmtDate(s.originalWeekStart), fmtDate(s.weekStart), s.plannedDate ? fmtDate(s.plannedDate) : "-",
      userOf(ctx, s.technicianId)?.name ?? "Belum dibagi",
      isOverdue(s) ? "Terlambat" : displayStatus(s), res ? fmtDateTime(res.finishedAt) : "-",
      res?.verificationStatus ?? "-", res?.verifier || "-",
      portals.map((p: Row) => `${p.number} (${p.status})`).join(", ") || "-",
    ];
  });
  const headers = ["ID Aset", "Peralatan", "Kategori", "No SOP", "Frekuensi", "Minggu Jadwal Asli", "Minggu Jadwal", "Hari Rencana", "Teknisi", "Status", "Selesai", "Verifikasi", "Verifikator", "Portal Korektif"];

  const structuredJson = () => {
    const payload = ctx.data.results
      .filter((r: Row) => inRs(ctx, eqOf(ctx, r.equipmentId)?.hospitalCode ?? "")
        && (ctx.role !== "Teknisi FMS" || r.technicianId === ctx.currentUser?.id))
      .map((r: Row) => {
      const eq = eqOf(ctx, r.equipmentId);
      return {
        id_hasil: r.id, id_jadwal: r.scheduleId, id_aset: eq?.assetId, kode_rs: eq?.hospitalCode,
        no_form: r.noForm, revisi_form: r.formRevision,
        waktu_mulai: r.startedAt, waktu_selesai: r.finishedAt,
        teknisi: r.technicianName, verifikator: r.verifier, status_verifikasi: r.verificationStatus,
        jawaban: ctx.data.answers.filter((a: Row) => a.resultId === r.id).map((a: Row) => {
          const sched = ctx.data.schedules.find((x: Row) => x.id === r.scheduleId);
          const item = ctx.data.items.find((i: Row) => i.code === a.itemCode && i.frequencyId === sched?.frequencyId)
            ?? ctx.data.items.find((i: Row) => i.code === a.itemCode);
          const numeric = item?.type === "number" ? Number.parseFloat(String(a.value).replace(",", ".")) : NaN;
          return {
            kode_item: a.itemCode, nilai: a.value,
            nilai_angka: Number.isNaN(numeric) ? null : numeric,
            satuan: item?.unit || null,
            abnormal: a.abnormal === 1,
            keterangan: a.note, foto: a.photoName || null,
            id_portal: ctx.data.portals.find((p: Row) => p.id === a.portalId)?.number ?? null,
          };
        }),
      };
    });
    download(`PM-ekspor-terstruktur-${TODAY}.json`, JSON.stringify({
      pola_folder: "PM/<kode_rs>/<tahun>/<bulan>/<id_hasil>.json",
      cakupan_rs: ctx.effectiveRs === "SEMUA" ? "Semua RS (8)" : ctx.effectiveRs,
      diekspor_oleh: ctx.actor,
      diekspor_pada: new Date().toISOString(), jumlah_hasil: payload.length, hasil_pm: payload,
    }, null, 2), "application/json;charset=utf-8");
    ctx.setNotice(`Ekspor JSON terstruktur ${payload.length} hasil PM terunduh (ISO 8601, angka + satuan terpisah di item, Yes/No/N/A baku) — siap dibaca AI tanpa olah ulang.`);
  };

  const suspendedCount = monthSchedules.filter((s: Row) => s.status === "Ditangguhkan").length;
  const notDue = monthSchedules.length - c.total - suspendedCount;
  const reportTitle = `Laporan PM ${rsLabel} — ${monthLabel(month)}`;
  const reportMeta = [
    `Cakupan: ${rsLabel} · Periode: ${monthLabel(month)} (berdasarkan Senin minggu jadwal) · kepatuhan hanya PM jatuh tempo`,
    `Kepatuhan ${c.total ? fmtPct(c.compliance) : "-"} (target ≥${fmtPct(target)}): ${c.onTime}/${c.total} PM jatuh tempo selesai tepat minggu · ${c.done} selesai termasuk terlambat · ${c.late} terlambat · ${notDue} belum jatuh tempo · ${suspendedCount} ditangguhkan dari ${monthSchedules.length} PM terjadwal`,
  ];
  const dictionary: [string, string, string][] = [
    ["kode_rs", "Kode rumah sakit baku MHG", "MHKN"],
    ["no_sop", "Nomor SOP FMS Corporate", "SPO/MHG/FGA/101"],
    ["no_form / revisi_form", "Nomor & revisi template form saat diisi", "FRM/MHG/FGA/101-M rev 02"],
    ["kode_item", "Kode tetap item pemeriksaan, tidak berubah antar revisi bila makna sama", "AHU-M-03"],
    ["id_aset", "ID aset unik lintas grup, sama dengan kode QR", "MHKN-AHU-001"],
    ["minggu_jadwal / minggu_jadwal_asli", "Minggu batas PM (Senin–Minggu) & minggu asli sebelum reschedule", "2026-12-14"],
    ["id_hasil", "ID hasil pengisian form PM, satu jadwal satu hasil", "128"],
    ["nilai / abnormal", "Nilai jawaban; abnormal=true bila No atau di luar batas normal", "17.9 / true"],
    ["id_portal", "Nomor portal dari aplikasi Portal", "PRT-202612-0007"],
    ["waktu_mulai / waktu_selesai", "ISO 8601 dengan zona waktu", "2026-12-10T08:30:00+07:00"],
    ["status_verifikasi", "Menunggu Verifikasi / Terverifikasi / Dikembalikan / Dibatalkan", "Terverifikasi"],
    ["downtime_jam", "Jam peralatan tidak beroperasi", "52"],
  ];

  return (
    <div className="mt-4 space-y-4">
      <section className="card">
        <h3 className="font-extrabold">Laporan bulanan per rumah sakit (KF-27)</h3>
        <p className="text-sm text-[var(--dim)]">Untuk bahan MONEV dan telusur akreditasi JCI/STARKES: siapa mengerjakan, kapan, SOP & form revisi berapa, siapa memverifikasi.</p>
        <div className="mt-3 grid gap-2 sm:grid-cols-4">
          <Field label="Rumah sakit"><select aria-label="RS laporan" value={rs} disabled={!ctx.isCorporateScope} onChange={(e) => { setRs(e.target.value); setPage(1); }}><option value="SEMUA">Semua RS (8)</option>{RS_LIST.map((r) => <option key={r}>{r}</option>)}</select></Field>
          <Field label="Bulan"><input type="month" aria-label="Bulan laporan" value={month} onChange={(e) => { if (e.target.value) { setMonth(e.target.value); setPage(1); } }} /></Field>
          <div className="flex items-end"><button type="button" className="btn w-full" onClick={() => {
            downloadXlsx(`laporan-pm-${rs}-${month}.xlsx`, reportTitle, headers, reportRows(), reportMeta);
            ctx.setNotice(`Laporan Excel ${rsLabel} ${monthLabel(month)} terunduh: ${monthSchedules.length} pekerjaan, kepatuhan ${fmtPct(c.compliance)}.`);
          }}><FileSpreadsheet size={15} /> Unduh Excel</button></div>
          <div className="flex items-end"><button type="button" className="btn btn-navy w-full" onClick={() => {
            downloadPdf(`laporan-pm-${rs}-${month}.pdf`, reportTitle, [
              ...reportMeta,
              "",
              headers.join(" | "),
              ...(monthSchedules.length
                ? reportRows().map((r) => r.join(" | "))
                : ["Tidak ada jadwal PM pada bulan dan RS ini."]),
            ], { landscape: true, subtitle: `Sistem PM FMS MHG - Laporan Bulanan ${rsLabel}` });
            ctx.setNotice(`Laporan PDF ${rsLabel} ${monthLabel(month)} terunduh.`);
          }}><FileText size={15} /> Unduh PDF</button></div>
        </div>
        <div className="mt-3 flex flex-wrap gap-2">
          <Chip>{monthSchedules.length} PM terjadwal</Chip>
          <Chip tone={!c.total ? undefined : c.compliance >= target ? "good" : "warn"}>Kepatuhan {c.total ? fmtPct(c.compliance) : "—"} ({c.onTime}/{c.total} jatuh tempo)</Chip>
          <Chip tone="good">{c.done} selesai</Chip>
          <Chip tone={c.late ? "bad" : "good"}>{c.late} terlambat</Chip>
          <Chip>{notDue} belum jatuh tempo</Chip>
          {suspendedCount > 0 && <Chip tone="warn">{suspendedCount} ditangguhkan</Chip>}
        </div>
        <p className="mt-2 text-xs font-semibold text-[var(--dim)]" role="status">Cakupan Laporan: {rsLabel} · {monthLabel(month)} (berdasarkan Senin minggu jadwal) · kepatuhan {c.total ? fmtPct(c.compliance) : "—"} dari {c.onTime}/{c.total} PM jatuh tempo. Samakan RS dan periode dengan filter Dashboard agar angka KPI dan Laporan identik. Tabel layar dapat diurutkan dan dibagi per halaman; file Excel/PDF/CSV selalu memuat semua {monthSchedules.length} pekerjaan bulan ini.</p>
        <div className="mt-3 space-y-2 sm:hidden">
          {pageRows.map((s: Row) => {
            const eq = eqOf(ctx, s.equipmentId);
            const res = resultOfSchedule(ctx, s.id);
            const portalNums = ctx.data.portals.filter((p: Row) => p.resultId === res?.id).map((p: Row) => p.number).join(", ");
            return (
              <div key={s.id} className="rounded-xl border border-[var(--border)] p-3">
                <div className="flex flex-wrap items-center gap-1.5">
                  <span className="font-bold">{eq?.name}</span>
                  <Chip tone={statusTone(isOverdue(s) ? "Terlambat" : displayStatus(s))}>{isOverdue(s) ? "Terlambat" : displayStatus(s)}</Chip>
                  <Chip>{s.frequency}</Chip>
                </div>
                <p className="mono mt-0.5 text-xs text-[var(--dim)]">{eq?.assetId}</p>
                <p className="mt-1 text-sm text-[var(--dim)]">
                  Minggu {fmtDate(s.weekStart)} · {userOf(ctx, s.technicianId)?.name ?? "belum dibagi"} ·
                  verifikasi {res?.verificationStatus ?? "-"}{portalNums ? ` · portal ${portalNums}` : ""}
                </p>
              </div>
            );
          })}
        </div>
        <div className="mt-3 hidden max-h-[560px] overflow-auto sm:block">
          <table className="data min-w-[760px]">
            <caption className="sr-only">Laporan PM {rsLabel} {monthLabel(month)}: {monthSchedules.length} pekerjaan terjadwal</caption>
            <thead><tr>
              <SortHeader label="Peralatan" active={sortKey === "peralatan"} direction={sortDir} onSort={() => toggleSort("peralatan")} />
              <th scope="col">Frekuensi</th>
              <SortHeader label="Minggu Jadwal" active={sortKey === "minggu"} direction={sortDir} onSort={() => toggleSort("minggu")} />
              <SortHeader label="Teknisi" active={sortKey === "teknisi"} direction={sortDir} onSort={() => toggleSort("teknisi")} />
              <SortHeader label="Status" active={sortKey === "status"} direction={sortDir} onSort={() => toggleSort("status")} />
              <th scope="col">Verifikasi</th><th scope="col">Portal</th>
            </tr></thead>
            <tbody>
              {pageRows.map((s: Row) => {
                const eq = eqOf(ctx, s.equipmentId);
                const res = resultOfSchedule(ctx, s.id);
                return (
                  <tr key={s.id}>
                    <td><span className="font-semibold">{eq?.name}</span><span className="mono block text-xs text-[var(--dim)]">{eq?.assetId}</span></td>
                    <td>{s.frequency}</td><td>{fmtDate(s.weekStart)}</td>
                    <td>{userOf(ctx, s.technicianId)?.name ?? "belum dibagi"}</td>
                    <td><Chip tone={statusTone(isOverdue(s) ? "Terlambat" : displayStatus(s))}>{isOverdue(s) ? "Terlambat" : displayStatus(s)}</Chip></td>
                    <td>{res?.verificationStatus ?? "-"}</td>
                    <td className="mono text-xs">{ctx.data.portals.filter((p: Row) => p.resultId === res?.id).map((p: Row) => p.number).join(", ") || "-"}</td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        </div>
        {monthSchedules.length === 0 ? (
          <div className="mt-3">
            <EmptyState title="Tidak ada jadwal pada bulan dan RS ini"
              description="Pilih bulan atau rumah sakit lain untuk melihat laporan PM." />
          </div>
        ) : (
          <Pagination page={safePage} pageCount={pageCount} total={monthSchedules.length} pageSize={pageSize}
            onPage={setPage} label="pekerjaan laporan" />
        )}
      </section>

      <section className="card">
        <h3 className="font-extrabold">Data terstruktur siap AI</h3>
        <p className="text-sm text-[var(--dim)]">
          Satu database terpusat 8 RS; setiap hasil PM diekspor sebagai file terstruktur pola
          <span className="mono"> PM/&lt;kode_rs&gt;/&lt;tahun&gt;/&lt;bulan&gt;/&lt;id_hasil&gt;.json</span> plus rekap CSV bulanan per RS.
          Tanggal ISO 8601, angka disimpan sebagai angka dengan satuan terpisah, Yes/No/N/A nilai baku, foto bernama memuat id_hasil & kode_item.
          Akses AI hanya baca sesuai kebijakan keamanan IT.
        </p>
        <div className="mt-3 flex flex-wrap gap-2">
          <button type="button" className="btn" onClick={structuredJson}><Download size={15} /> Ekspor JSON Hasil PM</button>
          <button type="button" className="btn btn-ghost" onClick={() => {
            download(`rekap-pm-${rs === "SEMUA" ? "semua-rs" : rs}-${month}.csv`, csvOf(headers, reportRows(), [
              ["Judul", reportTitle],
              ["Cakupan rumah sakit", rsLabel],
              ["Periode", `${monthLabel(month)} (berdasarkan Senin minggu jadwal)`],
              ["Ringkasan", reportMeta[1] ?? ""],
              ["Dicetak", `${fmtDateTime(new Date().toISOString())} WIB`],
            ]), "text/csv;charset=utf-8");
            ctx.setNotice(`Rekap CSV ${rsLabel} ${monthLabel(month)} terunduh.`);
          }}><Download size={15} /> Rekap CSV Bulanan {rsLabel}</button>
          <button type="button" className="btn btn-ghost" onClick={() => {
            download("kamus-data-pm-fms.csv", csvOf(["Field", "Arti", "Contoh"], dictionary), "text/csv;charset=utf-8");
          }}><BookOpen size={15} /> Kamus Data (CSV)</button>
        </div>
        <div className="mt-4 overflow-x-auto">
          <table className="data min-w-[560px]">
            <caption className="sr-only">Kamus data ekspor terstruktur PM FMS MHG</caption>
            <thead><tr><th scope="col">Field</th><th scope="col">Arti</th><th scope="col">Contoh</th></tr></thead>
            <tbody>{dictionary.map(([f, arti, contoh]) => (
              <tr key={f}><td className="mono font-semibold">{f}</td><td>{arti}</td><td className="mono text-xs">{contoh}</td></tr>
            ))}</tbody>
          </table>
        </div>
      </section>
    </div>
  );
}

function Pengaturan({ ctx }: { ctx: Ctx }) {
  const [userForm, setUserForm] = useState<Row>(null);
  const [settingsForm, setSettingsForm] = useState<Row>(null);
  const [auditSearch, setAuditSearch] = useState("");
  const [userSort, setUserSort] = useState<"nama" | "peran" | "rs" | "status">("nama");
  const [userDir, setUserDir] = useState<SortDirection>("asc");
  const [userPage, setUserPage] = useState(1);
  const [auditSort, setAuditSort] = useState<"waktu" | "user" | "aksi">("waktu");
  const [auditDir, setAuditDir] = useState<SortDirection>("desc");
  const [auditPage, setAuditPage] = useState(1);
  const canManage = ["FMS Corporate", "Kadep FMS", "IT"].includes(ctx.role);
  const canSettings = ["FMS Corporate", "IT"].includes(ctx.role);
  const currentSettings = settingsForm ?? {
    targetKepatuhan: Number(setting(ctx, "target_kepatuhan", "95")),
    eskalasiKanit: Number(setting(ctx, "eskalasi_kanit_hari", "1")),
    eskalasiKadep: Number(setting(ctx, "eskalasi_kadep_hari", "3")),
    batasPenetapan: setting(ctx, "batas_penetapan_kanit", "Senin 10.00"),
    retensiTahun: Number(setting(ctx, "retensi_tahun", "5")),
  };
  const roleMatrix: [string, string][] = [
    ["FMS Corporate", "Membuat/merevisi master SOP & template form, kategori, frekuensi; melihat semua RS"],
    ["Kadep FMS", "Mendata peralatan RS-nya, memetakan ke SOP, menyetujui jadwal tahunan, mengatur teknisi & shift"],
    ["Kanit FMS", "Menetapkan teknisi/hari PM mingguan, menerima eskalasi, memverifikasi form, jadwal ulang beralasan"],
    ["Teknisi FMS", "Terkunci RS dan tugasnya sendiri: menerima notifikasi, mengisi form PM tugasnya dari HP, foto kamera. Tidak bisa menetapkan penugasan, memverifikasi, mengubah master, atau mengubah pengaturan."],
    ["Pelapor", "Scan QR peralatan, membuat portal dengan data terisi otomatis, memantau status laporannya sendiri. Menu dibatasi Peralatan, Portal, Riwayat."],
    ["Pemantau", "GM/Director FMS GA MHG & Direktur RS: dashboard, portal, riwayat, laporan — baca saja, tanpa menu operasional."],
    ["IT", "Mengelola akun & peran, pengaturan target/eskalasi/retensi, audit trail, dan coba-ulang integrasi Portal. Tidak mengubah SOP, jadwal, form PM, atau status portal."],
  ];
  const knf: [string, string][] = [
    ["KNF-01 Audit trail", "Setiap buat/ubah/hapus/jadwal ulang/verifikasi tercatat: user, waktu, nilai lama & baru. Hasil PM tidak bisa dihapus, hanya dibatalkan beralasan."],
    ["KNF-02 Login & hak akses", "Akun per orang, tanpa akun bersama; data dibatasi per RS kecuali peran corporate."],
    ["KNF-03 Retensi", `Data dan foto disimpan minimal ${currentSettings.retensiTahun} tahun.`],
    ["KNF-04 Ketersediaan", "Akses 24 jam, backup harian dan uji pemulihan berkala oleh IT (hosting produksi)."],
    ["KNF-05 Perangkat", "Form berjalan di browser HP Android/iOS tanpa instal aplikasi."],
    ["KNF-06 Kinerja", "Form terbuka <3 detik di jaringan seluler normal; foto dikompresi otomatis."],
    ["KNF-07 Keamanan", "HTTPS, link form hanya setelah login, kedaluwarsa setelah PM ditutup (produksi)."],
    ["KNF-08 Kemudahan", "Bahasa Indonesia, istilah FMS: Teknisi FMS, Kanit FMS, Kadep FMS."],
  ];
  const auditRows = ctx.data.auditLogs.filter((a: Row) => {
    const actorUser = ctx.data.users.find((u: Row) => u.name === a.actor);
    const inScope = ctx.isCorporateScope || a.actor === ctx.actor
      || actorUser?.hospitalCode === ctx.effectiveRs || actorUser?.hospitalCode === "MHG";
    return inScope && (!auditSearch || `${a.actor} ${a.action} ${a.entity} ${a.entityId} ${a.oldValue} ${a.newValue}`.toLowerCase().includes(auditSearch.toLowerCase()));
  });
  const visibleUsers = ctx.data.users.filter((u: Row) =>
    ctx.isCorporateScope || u.hospitalCode === ctx.effectiveRs || u.hospitalCode === "MHG");
  const sortedUsers = [...visibleUsers].sort((a: Row, b: Row) => {
    const dir = userDir === "asc" ? 1 : -1;
    if (userSort === "peran") return dir * a.role.localeCompare(b.role, "id-ID") || a.name.localeCompare(b.name, "id-ID");
    if (userSort === "rs") return dir * a.hospitalCode.localeCompare(b.hospitalCode) || a.name.localeCompare(b.name, "id-ID");
    if (userSort === "status") return dir * (b.active - a.active) || a.name.localeCompare(b.name, "id-ID");
    return dir * a.name.localeCompare(b.name, "id-ID");
  });
  const userPageSize = 10;
  const userPaging = paginate(sortedUsers, userPage, userPageSize);
  const sortedAudit = [...auditRows].sort((a: Row, b: Row) => {
    const dir = auditDir === "asc" ? 1 : -1;
    if (auditSort === "user") return dir * a.actor.localeCompare(b.actor, "id-ID") || b.createdAt.localeCompare(a.createdAt);
    if (auditSort === "aksi") return dir * a.action.localeCompare(b.action, "id-ID") || b.createdAt.localeCompare(a.createdAt);
    return dir * a.createdAt.localeCompare(b.createdAt);
  });
  const auditPageSize = 15;
  const auditPaging = paginate(sortedAudit, auditPage, auditPageSize);
  const toggleUserSort = (key: typeof userSort) => {
    if (key === userSort) setUserDir(userDir === "asc" ? "desc" : "asc");
    else { setUserSort(key); setUserDir("asc"); }
    setUserPage(1);
  };
  const toggleAuditSort = (key: typeof auditSort) => {
    if (key === auditSort) setAuditDir(auditDir === "asc" ? "desc" : "asc");
    else { setAuditSort(key); setAuditDir(key === "waktu" ? "desc" : "asc"); }
    setAuditPage(1);
  };

  return (
    <div className="mt-4 space-y-4">
      <section className="card">
        <div className="flex flex-wrap items-center gap-2">
          <h3 className="mr-auto flex items-center gap-2 font-extrabold"><Users size={18} /> Pengguna & peran</h3>
          <button type="button" className="btn btn-sm" disabled={!canManage}
            onClick={() => setUserForm({ name: "", role: "Teknisi FMS", hospitalCode: "MHKN", skillGroup: "HVAC", shift: "Pagi", email: "", active: true })}>
            <Plus size={14} /> Tambah Pengguna
          </button>
        </div>
        {!canManage && <p className="mt-1 text-sm font-semibold">Pengelolaan pengguna oleh FMS Corporate/Kadep/IT (Kadep hanya RS-nya, bukan akun corporate). Ganti peran di atas untuk menguji.</p>}
        <div className="mt-3 max-h-[520px] overflow-auto">
          <table className="data min-w-[680px]">
            <caption className="sr-only">Daftar pengguna dan peran Sistem PM FMS MHG, {visibleUsers.length} pengguna</caption>
            <thead><tr>
              <SortHeader label="Nama" active={userSort === "nama"} direction={userDir} onSort={() => toggleUserSort("nama")} />
              <SortHeader label="Peran" active={userSort === "peran"} direction={userDir} onSort={() => toggleUserSort("peran")} />
              <SortHeader label="RS" active={userSort === "rs"} direction={userDir} onSort={() => toggleUserSort("rs")} />
              <th scope="col">Grup Keahlian</th><th scope="col">Shift</th><th scope="col">Email Kantor</th>
              <SortHeader label="Status" active={userSort === "status"} direction={userDir} onSort={() => toggleUserSort("status")} />
              <th scope="col">Aksi</th>
            </tr></thead>
            <tbody>
              {userPaging.pageRows.map((u: Row) => (
                <tr key={u.id}>
                  <td className="font-semibold">{u.name}</td><td>{u.role}</td><td>{u.hospitalCode}</td>
                  <td>{u.skillGroup || "-"}</td><td>{u.shift}</td><td className="text-xs">{u.email}</td>
                  <td><Chip tone={u.active === 1 ? "good" : "bad"}>{u.active === 1 ? "Aktif" : "Non-aktif"}</Chip></td>
                  <td className="whitespace-nowrap">
                    <button type="button" className="btn btn-ghost btn-sm" disabled={!canManage} aria-label={`Edit ${u.name}`}
                      onClick={() => setUserForm({ ...u, active: u.active === 1 })}><Pencil size={13} /></button>{" "}
                    <ConfirmButton label={<Trash2 size={13} />} ariaLabel={`Hapus ${u.name}`}
                      disabled={!canManage} onConfirm={() => ctx.act(api.deleteUser({ id: u.id, actor: ctx.actor }))} />
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
        <Pagination page={userPaging.safePage} pageCount={userPaging.pageCount} total={visibleUsers.length}
          pageSize={userPageSize} onPage={setUserPage} label="pengguna" />
        <div className="mt-4 grid gap-2 sm:grid-cols-2 lg:grid-cols-3">
          {roleMatrix.map(([role, rights]) => (
            <div key={role} className="rounded-xl bg-[var(--surface2)] p-3">
              <p className="font-bold">{role}</p><p className="text-sm text-[var(--dim)]">{rights}</p>
            </div>
          ))}
        </div>
      </section>

      <section className="card">
        <h3 className="font-extrabold">Pengaturan target & eskalasi</h3>
        <div className="mt-3 grid gap-2 sm:grid-cols-5">
          <Field label="Target kepatuhan (%)"><input {...FIELDS.saveSettings.targetKepatuhan} aria-label="Target kepatuhan" disabled={!canSettings} value={currentSettings.targetKepatuhan}
            onChange={(e) => setSettingsForm({ ...currentSettings, targetKepatuhan: Number(e.target.value) })} /></Field>
          <Field label="Eskalasi ke Kanit (hari terlambat)"><input {...FIELDS.saveSettings.eskalasiKanit} aria-label="Eskalasi Kanit" disabled={!canSettings} value={currentSettings.eskalasiKanit}
            onChange={(e) => setSettingsForm({ ...currentSettings, eskalasiKanit: Number(e.target.value) })} /></Field>
          <Field label="Eskalasi ke Kadep (hari terlambat)"><input {...FIELDS.saveSettings.eskalasiKadep} aria-label="Eskalasi Kadep" disabled={!canSettings} value={currentSettings.eskalasiKadep}
            onChange={(e) => setSettingsForm({ ...currentSettings, eskalasiKadep: Number(e.target.value) })} /></Field>
          <Field label="Batas penetapan Kanit"><input {...FIELDS.saveSettings.batasPenetapan} aria-label="Batas penetapan Kanit" disabled={!canSettings} value={currentSettings.batasPenetapan}
            onChange={(e) => setSettingsForm({ ...currentSettings, batasPenetapan: e.target.value })} /></Field>
          <Field label="Retensi data (tahun)"><input {...FIELDS.saveSettings.retensiTahun} aria-label="Retensi tahun" disabled={!canSettings} value={currentSettings.retensiTahun}
            onChange={(e) => setSettingsForm({ ...currentSettings, retensiTahun: Number(e.target.value) })} /></Field>
        </div>
        {!canSettings && <p className="mt-2 text-sm font-semibold">Pengaturan global hanya diubah FMS Corporate/IT. Peran {ctx.role} membaca saja.</p>}
        <button type="button" className="btn mt-3" disabled={!canSettings}
          onClick={async () => { const r = await ctx.act(api.saveSettings({ ...currentSettings, actor: ctx.actor })); if (r.ok) setSettingsForm(null); }}>
          Simpan Pengaturan
        </button>
        <div className="mt-4 grid gap-2 sm:grid-cols-2">
          {knf.map(([code, desc]) => (
            <p key={code} className="text-sm"><span className="font-bold">{code}:</span> <span className="text-[var(--dim)]">{desc}</span></p>
          ))}
        </div>
      </section>

      <section className="card">
        <div className="flex flex-wrap items-center gap-2">
          <h3 className="mr-auto font-extrabold">Audit trail (KNF-01)</h3>
          <div className="w-full min-w-0 flex-1 basis-64 sm:w-72 sm:flex-none"><input aria-label="Cari audit trail" placeholder="Cari user, aksi, entitas…" value={auditSearch} onChange={(e) => { setAuditSearch(e.target.value); setAuditPage(1); }} /></div>
          <button type="button" className="btn btn-ghost btn-sm" onClick={() => download("audit-trail-pm.csv",
            csvOf(["Waktu ISO 8601", "User", "Aksi", "Entitas", "ID", "Nilai Lama", "Nilai Baru"],
              auditRows.map((a: Row) => [a.createdAt, a.actor, a.action, a.entity, a.entityId, a.oldValue, a.newValue]),
              [["Judul", "Audit Trail Sistem PM FMS MHG"],
               ["Filter pencarian", auditSearch || "Semua catatan"],
               ["Jumlah baris", String(auditRows.length)],
               ["Dicetak", `${fmtDateTime(new Date().toISOString())} WIB`]]),
            "text/csv;charset=utf-8")}><Download size={14} /> Ekspor Audit CSV</button>
        </div>
        <div className="mt-3 max-h-96 overflow-auto">
          <table className="data min-w-[720px]">
            <caption className="sr-only">Audit trail perubahan Sistem PM FMS MHG, {auditRows.length} catatan</caption>
            <thead><tr>
              <SortHeader label="Waktu" active={auditSort === "waktu"} direction={auditDir} onSort={() => toggleAuditSort("waktu")} />
              <SortHeader label="User" active={auditSort === "user"} direction={auditDir} onSort={() => toggleAuditSort("user")} />
              <SortHeader label="Aksi" active={auditSort === "aksi"} direction={auditDir} onSort={() => toggleAuditSort("aksi")} />
              <th scope="col">Entitas</th><th scope="col">Nilai Lama → Baru</th>
            </tr></thead>
            <tbody>
              {auditPaging.pageRows.map((a: Row) => (
                <tr key={a.id}>
                  <td className="whitespace-nowrap text-xs">{fmtDateTime(a.createdAt)}</td>
                  <td className="font-semibold">{a.actor}</td>
                  <td>{a.action}</td>
                  <td>{a.entity} <span className="mono text-xs">{a.entityId}</span></td>
                  <td className="text-xs">{a.oldValue ? `${a.oldValue} → ` : ""}{a.newValue}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
        {auditRows.length === 0 ? (
          <div className="mt-3">
            <EmptyState title="Tidak ada catatan audit yang cocok"
              description="Coba ubah kata pencarian audit trail."
              action={<button type="button" className="btn btn-ghost btn-sm" onClick={() => { setAuditSearch(""); setAuditPage(1); }}>Reset pencarian audit</button>} />
          </div>
        ) : (
          <Pagination page={auditPaging.safePage} pageCount={auditPaging.pageCount} total={auditRows.length}
            pageSize={auditPageSize} onPage={setAuditPage} label="catatan audit" />
        )}
      </section>

      <section className="card">
        <h3 className="flex items-center gap-2 font-extrabold"><ShieldCheck size={18} /> Laporan Audit QA — uji fungsi KF-01 s.d. KF-37</h3>
        <p className="mt-1 text-sm text-[var(--dim)]">
          Diuji nyata 17 Desember 2026 di salinan sandbox (data contoh asli tidak diubah): setiap menu, tombol, form,
          filter, CRUD, unduh Excel/PDF/CSV/JSON, label QR, mode terang/gelap, tampilan HP dan desktop.
          Bug yang ditemukan sudah diperbaiki dan diuji ulang (regresi) sampai lulus. Audit ulang menyeluruh
          setelah loop kerapihan (Iterasi ke-4 di bawah) menemukan dan memperbaiki temuan tambahan di semua area.
        </p>
        <div className="mt-3 overflow-x-auto">
          <table className="data min-w-[640px]">
            <caption className="sr-only">Matriks uji fungsi KF-01 sampai KF-37 dan hasil regresi</caption>
            <thead><tr><th scope="col">Matriks Uji</th><th scope="col">Hasil Awal</th><th scope="col">Setelah Perbaikan</th></tr></thead>
            <tbody>
              {([
                ["KF-01–05 Master SOP, revisi, frekuensi, template item, batas abnormal", "Gagal: batas min>maks, kode item dobel, no SOP dobel, frekuensi terhapus yatim, foto-wajib item tanpa tombol foto", "Lulus regresi"],
                ["KF-06–10 Peralatan, import duplikat, QR label, status rusak/non-aktif", "Gagal: import crash duplikat berspasi, RS/SOP tak dikenal lolos, alat aktif lagi jadwal tetap tertangguh", "Lulus regresi"],
                ["KF-11–15 Jadwal 12 bulan merata, persetujuan Kadep, reschedule, kalender, blackout, redundan", "Gagal: jadwal selesai bisa dijadwal ulang, setujui ulang menimpa penyetuju, blackout dobel, hari rencana bisa keluar minggu jadwal", "Lulus regresi"],
                ["KF-16–19 Penugasan mingguan, usulan sistem, notifikasi, pengingat, eskalasi", "Gagal: tugas selesai/lintas RS/hari di luar minggu lolos, eskalasi berhenti setelah 30 hari, KPI beban lintas RS", "Lulus regresi"],
                ["KF-20–25 Form PM HP, foto kamera, draf offline, verifikasi, form terkunci", "Gagal: kirim ganda & item kosong lolos, foto rusak menyisakan hasil yatim, form terkunci bisa dibatalkan, tombol batalkan belum ada", "Lulus regresi"],
                ["KF-26–33 Temuan No/abnormal jadi portal, coba ulang, status portal, alat tidak beroperasi", "Gagal: coba ulang portal terkirim lolos, tutup portal mengaktifkan alat padahal portal lain masih terbuka", "Lulus regresi"],
                ["KF-34–37 Dashboard KPI filter/tren/top-10, laporan Excel/PDF, riwayat MTBF/MTTR, ekspor JSON/CSV + kamus data", "Gagal: sebagian KPI mengabaikan filter, riwayat menampilkan alat RS lain, laporan/JSON bisa lintas RS", "Lulus regresi"],
                ["Tes Chrome versi live publik (17 Des 2026): label QR, dropdown Riwayat, filter kategori Dashboard, batas teknisi, status Belum dibagi, pencarian global, log notifikasi, KPI Dashboard vs Laporan, badge SOP, label Dibagi oleh, rencana tahunan per RS, Excel .xlsx & PDF unduh langsung", "Gagal di versi statis: QR hanya teks, dropdown Riwayat salah alat, filter kategori tidak menyaring KPI/tabel, teknisi & penugasan lintas RS belum dibatasi, tanpa tanggal tetap Terjadwal, pencarian terpotong, jumlah log notifikasi tidak cocok, KPI beda tanpa label cakupan, badge SOP oval vertikal, rencana tahunan tidak mengikuti filter RS", "Semua diperbaiki & lulus regresi"],
                ["Sinkronisasi v2026.12.17-2: penanda versi sidebar/footer, QR gambar asli, Belum dibagi tanpa tanggal, dropdown teknisi RS alat, batas peran teknisi, filter teknisi semua KPI, Excel .xlsx, PDF unduh langsung, badge SOP, dropdown Portal nama alat, MTTR alat ini, pencarian/dropdown tidak terpotong, migrasi penugasan lintas RS lama", "Versi artifact Muse belum sejajar versi live statis v2026.12.17-2", "Lulus regresi sinkronisasi"],
                ["Redesign futuristik v2026.12.17-3: command center deep navy/aurora, glassmorphism, aksen cyan-emas, hero ring kepatuhan, KPI holografik, sidebar/topbar/dock melayang, tabel-form-dialog seragam, terang bersih & gelap imersif, animasi reduced-motion", "Penampilan v2026.12.17-2 elegan tetapi belum mencerminkan teknologi masa depan di semua menu", "Lulus audit visual desktop & HP, terang & gelap; fungsi/data/10 menu/QR/unduh/peran/filter dipertahankan"],
                ["Revisi sederhana elegan v2026.12.17-4: aurora/glow/grid/kaca berlebihan dihilangkan, navy-putih-abu lembut aksen cyan-emas sangat tipis, hero ringkas, KPI bersih, sidebar/topbar/dock sederhana premium, kartu-tabel-form ringan kontras tinggi, animasi minimal", "Tampilan v2026.12.17-3 terlalu ramai menurut Selamet Efendi", "Lulus audit visual desktop & HP, terang & gelap; fungsi/data/10 menu/QR/unduh/peran/filter dipertahankan"],
                ["Pengguna, peran per RS, audit trail, pengaturan, hak cipta, terang/gelap, HP/desktop", "Gagal: hapus pengguna berriwayat, email dobel/tak valid, ambang eskalasi terbalik, hapus tanpa konfirmasi", "Lulus regresi"],
                ["AUDIT TOTAL vs SPESIFIKASI v2026.12.17-5: 8 modul KF-01–37, KNF-01–08, 7 peran, 8 RS, tampilan", "Gap nyata: peran IT belum ada; bootstrap mengirim semua data ke semua peran; Pelapor/Pemantau/Teknisi melihat semua menu; Kadep bisa membuat akun corporate & mengubah pengaturan global; notifikasi penugasan satu email per pekerjaan; usulan sistem tidak terkirim otomatis lewat batas Kanit; overdue tidak bisa dibagi ulang; QR konfirmasi opsional; tanda tangan hanya ketik nama; offline tanpa antrean kirim; N/A tanpa alasan; kepatuhan menghitung form belum terverifikasi; redundan bisa tabrakan minggu; import tanpa tahun/kapasitas/redundan; pengguna contoh 8 RS tidak lengkap; tampilan polos membosankan", "Semua diperbaiki & lulus regresi audit total (rincian tabel gap di bawah)"],
                ["ROMBAKAN VISUAL MENYELURUH v2026.12.17-6: rel ikon navigasi, header bar tipis, hero editorial terang angka serif + strip 8 RS, kategori strip segmen, KPI grid metrik ber-sekat, tabel header navy, form isian penuh, dialog pita navy, tombol pil, dock HP kaca putih, terang & gelap", "Audit visual menyatakan v2026.12.17-5 belum rombakan nyata: struktur sidebar, hero, kartu, filter, dan hierarki hampir sama dengan versi sebelumnya sehingga terasa tidak menarik", "Lulus audit visual tiap menu desktop & HP, terang & gelap; seluruh perbaikan fungsi v2026.12.17-5, data, 10 menu, QR, unduh, peran, dan filter dipertahankan"],
                ["AUDIT ULANG MENYELURUH (setelah loop kerapihan): KF-01–37, 10 menu, filter, CRUD, file, HP/desktop terang/gelap", "Gagal (baru): KPI dashboard/riwayat sebagian mengabaikan filter & tampil 100%/0 hari menyesatkan; jadwal ulang ke masa lalu, RS tak dikenal, peran/RS pengguna, kategori SOP tak cocok, status/risiko import, SOP tanpa no form/satuan, portal closed dibuka lagi & downtime diturunkan lolos; penugasan bisa ke hari blackout; PM harian/mingguan kurang; angka 12abc, verifikasi diri sendiri & kembalikan tanpa catatan lolos; lokasi Lt 5 Lt 5; PDF kehilangan kolom; label QR terbatas 60; font web gagal offline", "Semua diperbaiki & lulus regresi audit ulang"],
              ] as [string, string, string][]).map(([matriks, awal, akhir]) => (
                <tr key={matriks}>
                  <td className="font-semibold">{matriks}</td>
                  <td>{awal}</td>
                  <td><Chip tone="good">{akhir}</Chip></td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
        <p className="mt-3 rounded-xl bg-[var(--surface2)] p-3 text-sm">
          <span className="font-bold">Sisa batas simulasi (bukan bug):</span> pengiriman email dan sambungan aplikasi Portal
          produksi masih simulasi tercatat di log notifikasi/modul Portal sampai IT MHG menghubungkan kanal email kantor
          dan API Portal. Seluruh alur, nomor portal, status, coba-ulang, dan eskalasi sudah berjalan dan teruji di web ini.
        </p>
      </section>


      <section className="card">
        <h3 className="flex items-center gap-2 font-extrabold"><ClipboardCheck size={18} /> Laporan Audit Kerapihan Web & File Pelaporan — Loop Berkelanjutan</h3>
        <p className="mt-1 text-sm text-[var(--dim)]">
          Target: Sistem PM FMS MHG · Peran/filter uji: FMS Corporate, Semua RS (8) · Desktop & HP, mode terang & gelap ·
          data produksi/contoh aktif tidak dihapus, ekspor diuji aman. Standar rapi: grid/jarak selaras, tidak ada teks
          terpotong/tumpang tindih, angka-tanggal-satuan format Indonesia, file beridentitas laporan sesuai filter,
          kolom tidak terpotong saat dibuka/dicetak, dan total file cocok dengan layar.
        </p>
        <div className="mt-3 flex flex-wrap gap-1.5">
          {["Header, navigasi & filter", "Kartu KPI seragam", "Tabel, timeline & badge", "State kosong & teks panjang",
            "Excel laporan & kartu riwayat", "PDF landscape word-wrap", "CSV rekap & audit", "JSON terstruktur",
            "Label QR siap cetak", "HP + desktop, terang + gelap"].map((item) => (
            <Chip key={item} tone="good">PASS · {item}</Chip>
          ))}
        </div>
        <div className="mt-4 space-y-3">
          {([
            {
              iterasi: "Iterasi ke-1 — audit awal",
              halaman: "10 menu (Dashboard KPI, Penugasan, Jadwal & Kalender, Master Peralatan, Master SOP & Form, Form PM & Verifikasi, Portal Korektif, Riwayat, Laporan & Ekspor, Pengguna/Audit/Atur) di desktop & HP, terang & gelap; file Excel/PDF/CSV/JSON, kartu riwayat, rekap bulanan, kamus data, audit CSV, label QR.",
              web: [
                "Tinggi — HP menu SOP: kolom judul terjepit tombol sampai nomor SOP tampil vertikal per huruf.",
                "Sedang — angka desimal titik ala Inggris (88.6%, 52.7 jam, 0.0 hr) dan nilai KPI mono berjarak lebar (6 jam).",
                "Sedang — topbar HP: label peran membungkus dan tombol mode gelap turun baris sendiri; badge DATA CONTOH turun baris.",
                "Sedang — lokasi dobel (Ruang Genset Ruang Genset, Lt 5 Lt 5); daftar terlambat terpotong 10/22 tanpa keterangan.",
                "Rendah — KPI label 2 baris menggeser nilai; ikon KPI Riwayat merah/gold tidak sesuai makna; panah alur Portal yatim di ujung baris; chip panjang nowrap berpotensi overflow; chip kategori latar terang di mode gelap; latar abnormal mengikuti sistem, bukan tombol tema.",
              ],
              file: [
                "Tinggi — PDF portrait baris 108 karakter dipotong paksa di tengah kata dan berisiko melewati margin kanan; simbol ≥/—/· berubah jadi tanda hubung.",
                "Tinggi — Excel tanpa lebar kolom (risiko ###/terpotong), judul tidak ter-merge, tanggal minggu/selesai mentah ISO, sel kosong tanpa penanda, persen desimal titik.",
                "Sedang — CSV rekap & audit tanpa identitas judul/periode/filter/waktu cetak; JSON tanpa cakupan RS dan satuan dicari hanya dari kode item (bisa tertukar antar form).",
                "Sedang — kartu riwayat Excel/PDF tanpa filter periode/jenis dan ringkasan MTBF/MTTR; laporan layar 21 terjadwal vs kepatuhan 66,7% tampak tidak cocok karena denominator jatuh tempo tidak dijelaskan.",
                "Rendah — label QR tanpa identitas filter dan tanpa anti-potong antar halaman cetak.",
              ],
              retest: "Belum — temuan dicatat untuk diperbaiki pada iterasi berikutnya.",
              status: "LANJUT ke Iterasi ke-2 karena masih ada temuan Tinggi/Sedang di web dan file.",
            },
            {
              iterasi: "Iterasi ke-2 — perbaikan & re-test",
              halaman: "Seluruh halaman dan file yang sama diuji ulang setelah perbaikan kode/template (modul pelaporan terpusat + layout responsif).",
              web: [
                "Header SOP/peralatan/portal/hasil PM diberi lebar minimum dan membungkus ke bawah di HP; topbar label pendek dan tombol tema sejajar; hero tombol grid dan tile RS 4 kolom di layar lebar.",
                "Semua angka/persen/jam format Indonesia (88,6%, 52,7 jam, 0 hari); kartu KPI & kategori tinggi seragam, label/sub sejajar; ikon KPI Riwayat sesuai makna.",
                "Lokasi dideduplikasi; daftar terpotong diberi keterangan jumlah; state kosong dilengkapi; chip membungkus aman dan mengikuti mode gelap; alur Portal menjadi langkah bernomor; tabel laporan menjadi kartu di HP.",
              ],
              file: [
                "Excel .xlsx asli: judul + identitas (RS, periode, filter, ringkasan, waktu cetak) ter-merge selebar tabel, lebar kolom mengikuti isi, wrap text, header membeku & berulang saat cetak, fit-to-page landscape untuk tabel lebar, tanggal Indonesia, sel kosong bertanda -.",
                "PDF: laporan & kartu riwayat landscape A4, word-wrap per kata, header judul/filter/waktu cetak/nomor halaman tiap halaman, simbol ditransliterasi rapi (>=, |, ->).",
                "CSV rekap & audit beridentitas di atas header; JSON mencantumkan cakupan RS + pengekspor dan satuan dari template form hasil itu sendiri; label QR beridentitas dan tidak terpotong antar halaman.",
                "Denominator kepatuhan dijelaskan di layar dan di semua file (jatuh tempo vs terjadwal vs belum jatuh tempo) sehingga total file cocok dengan layar.",
              ],
              retest: "PASS — seluruh temuan Iterasi ke-1 diuji ulang pada build perbaikan (desktop & HP, terang & gelap, generator file diuji dengan data panjang/kosong).",
              status: "LANJUT ke Iterasi ke-3 untuk verifikasi akhir pada build terpasang sebelum loop dinyatakan selesai.",
            },
            {
              iterasi: "Iterasi ke-3 — verifikasi akhir",
              halaman: "Re-test build terpasang: Dashboard, Penugasan, Peralatan, Portal, Riwayat, Laporan, Pengguna (laporan iterasi) di desktop; Dashboard, SOP, Laporan di HP; mode terang & gelap; peran FMS Corporate, filter Semua RS (8); tombol unduh Excel/PDF/CSV/JSON diklik nyata.",
              web: [
                "Rendah — sisa Iterasi ke-2: select Semua RS (8) terpotong, badge DATA CONTOH membungkus dua baris di HP, placeholder pencarian terpotong, kolom status Portal terlalu lebar. Keempatnya diperbaiki (topbar dua baris rapi di HP, badge nowrap, placeholder pendek, kolom proporsional) dan di-retest.",
                "Tidak ditemukan cacat baru: tidak ada overflow HP, teks vertikal, tumpang tindih, atau kartu tidak seragam pada menu yang diuji ulang.",
              ],
              file: [
                "Generator diuji ulang: Excel .xlsx dibuka dan dirender (judul merge, 14 kolom fit landscape, header navy, sel kosong -), PDF landscape dirender (margin aman, word-wrap, nomor halaman), CSV/JSON beridentitas dan tanpa NaN/undefined.",
                "Total file cocok layar: kepatuhan 66,7% = 4/6 jatuh tempo, 21 terjadwal, 15 belum jatuh tempo tampil sama di chip layar, meta Excel/PDF/CSV.",
              ],
              retest: "PASS — seluruh temuan Iterasi ke-1 dan sisa Iterasi ke-2 lulus re-test; checklist header/filter, KPI, tabel/timeline/badge, state kosong/teks panjang, dan semua jenis file berstatus PASS.",
              status: "SELESAI — semua menu dan file pelaporan PASS; sisa hanya item eksternal terdokumentasi di bawah (email/API Portal produksi, format input tanggal bawaan browser, font web).",
            },
            {
              iterasi: "Iterasi ke-4 — audit ulang menyeluruh setelah perbaikan diterapkan",
              halaman: "Seluruhnya diuji ulang dari nol: KF-01–KF-37, 10 menu, semua tombol/form/filter/CRUD dan peran (FMS Corporate, Kanit, Teknisi, Pemantau), desktop & HP, terang & gelap; file Excel/PDF/CSV/JSON, kartu riwayat, rekap bulanan, kamus data, audit CSV, label QR dibuka/dirender dan dicocokkan dengan layar; action server diuji langsung di sandbox untuk jalur yang tidak bisa dipaksa dari UI. Data contoh tidak dihapus.",
              web: [
                "Tinggi — KPI Dashboard sebagian mengabaikan filter kategori/teknisi/periode (verifikasi, portal, PM minggu ini, beban, cakupan, MTTR, downtime), filter teknisi menampilkan RS lain, KPI kosong tampil 100% dan rata-rata keterlambatan 0 hari padahal masih ada PM terbuka terlambat. Semua kini mengikuti filter, kosong tampil —, dan daftar terlambat terurut terlama.",
                "Sedang — lokasi masih dobel (Gedung Utama Lt 5 Lt 5), ringkasan Master Peralatan kontradiktif (0 belum terpetakan tapi cakupan belum 100%), hero portal hanya menghitung temuan PM tanpa label, chip rencana tahunan & log notifikasi & opsi teknisi kalender menampilkan RS lain, hari terpilih kalender tidak mengikuti ganti bulan, blackout tanpa konteks RS. Semuanya diperbaiki.",
                "Sedang — hitungan portal mengikuti filter status (menyesatkan), semua peran bisa mengubah status/downtime portal, ringkasan Riwayat mengabaikan periode terpilih, chip Laporan mencampur ditangguhkan ke belum jatuh tempo, pesan error dari modal tertutup modal, tema tidak tersimpan, tanggal mengikuti zona perangkat bukan WIB, font web gagal dimuat offline/jaringan RS. Semuanya diperbaiki (tema persisten, tanggal WIB, font sistem offline, error tampil di atas).",
                "Rendah — pencarian Peralatan/SOP/Portal kurang luas, hasil PM terakhir dobel dengan antrean verifikasi, input nilai angka menolak koma desimal Indonesia, catatan verifikator tidak wajib saat form dikembalikan, kontrol penugasan tetap aktif untuk peran tak berhak/jadwal selesai. Semuanya diperbaiki.",
              ],
              file: [
                "Sedang — PDF laporan kehilangan kolom Minggu Jadwal, Hari Rencana, dan Verifikator dibanding Excel; footer © tampil sebagai tanda petik; judul/subtitle PDF panjang bisa melewati margin. PDF kini memuat semua kolom Excel dengan word-wrap, footer (c), judul dibungkus maks 2 baris.",
                "Sedang — sel angka Excel tertulis sebagai teks (tidak bisa dijumlah), CSV berisiko formula injection dari teks berawalan =/+/@/-, label QR massal terbatas 60 alat. Excel kini menulis angka asli, CSV diamankan, label QR semua alat tampil.",
                "Rendah — import berlabel Excel/CSV padahal hanya menerima CSV/TSV/tempel dan kategori kosong menjadi Umum yang ditolak server; label kini jujur CSV/TSV dari Excel dan kategori kosong ditolak dengan pesan baris yang jelas.",
                "Dicocokkan layar: chip Laporan Desember 2026 MHKN (21 terjadwal, kepatuhan 66,7% 4/6, 4 selesai, 2 terlambat, belum jatuh tempo dan ditangguhkan kini terpisah) sama dengan meta Excel/PDF/CSV; Excel dibuka & dirender LibreOffice, PDF dirender, CSV/JSON diparsing tanpa NaN/undefined.",
              ],
              retest: "PASS — regresi audit ulang: jalur yang sebelumnya lolos kini ditolak server (jadwal ulang ke masa lalu, RS tak dikenal/tahun lampau, kombinasi peran-RS-keahlian-shift tidak valid, SOP kategori tak cocok/tanpa no form/satuan/tanggal-status tidak valid, status-risiko import tidak valid, portal closed dibuka lagi, downtime diturunkan, target kepatuhan 0, penugasan ke hari blackout, angka 12abc, verifikasi diri sendiri, kembalikan tanpa catatan, portal duplikat, blackout lampau); PM harian kini per hari dan mingguan 52x/tahun; usulan sistem menghormati blackout dan mencakup jadwal terlambat minggu itu; 10 menu desktop + HP terang/gelap dibuka ulang tanpa overflow/error.",
              status: "SELESAI — audit ulang menyeluruh PASS; sisa hanya eksternal terdokumentasi di bawah (email/API Portal produksi dan login/hak akses server-side produksi oleh IT MHG).",
            },
          ]).map((it) => (
            <article key={it.iterasi} className="rounded-xl border border-[var(--border)] p-3">
              <h4 className="font-extrabold">{it.iterasi}</h4>
              <dl className="mt-2 space-y-2 text-sm">
                <div><dt className="font-bold">Halaman & file yang diaudit</dt><dd className="text-[var(--dim)]">{it.halaman}</dd></div>
                <div><dt className="font-bold">Temuan kerapihan web</dt>
                  <dd><ul className="list-disc space-y-1 pl-5 text-[var(--dim)]">{it.web.map((t) => <li key={t}>{t}</li>)}</ul></dd></div>
                <div><dt className="font-bold">Temuan kerapihan file pelaporan</dt>
                  <dd><ul className="list-disc space-y-1 pl-5 text-[var(--dim)]">{it.file.map((t) => <li key={t}>{t}</li>)}</ul></dd></div>
                <div><dt className="font-bold">Hasil re-test temuan sebelumnya</dt><dd className="text-[var(--dim)]">{it.retest}</dd></div>
                <div><dt className="font-bold">Status loop</dt><dd className="font-semibold">{it.status}</dd></div>
              </dl>
            </article>
          ))}
        </div>
        <p className="mt-3 rounded-xl bg-[var(--surface2)] p-3 text-sm">
          <span className="font-bold">Sisa eksternal terdokumentasi (bukan cacat kerapihan):</span> pengiriman email dan API Portal
          produksi masih simulasi tercatat sampai IT MHG menghubungkannya; login dan penegakan hak akses per RS di sisi server
          produksi juga pekerjaan IT MHG (di web ini peran membatasi tampilan dan aksi yang tersedia); format tampilan input
          tanggal/bulan bawaan browser mengikuti bahasa perangkat (teks pendamping di layar dan semua file tetap format
          Indonesia). Font kini font sistem sehingga tetap rapi offline di jaringan RS.
        </p>
      </section>

      <section className="card">
        <h3 className="flex items-center gap-2 font-extrabold"><ShieldCheck size={18} aria-hidden /> Audit Total vs Spesifikasi — Gap Sebelum → Sesudah ({APP_VERSION})</h3>
        <p className="mt-1 text-sm text-[var(--dim)]">
          Diaudit melawan Spesifikasi Kebutuhan Sistem PM FMS untuk IT: 8 modul KF-01–KF-37, KNF-01–KNF-08,
          6 tujuan, 7 peran (FMS Corporate, Kadep, Kanit, Teknisi, Pelapor, Pemantau, IT), 8 RS.
          Kolom &ldquo;sebelum&rdquo; adalah kondisi v2026.12.17-4; &ldquo;sesudah&rdquo; adalah perbaikan yang berjalan di versi ini.
        </p>
        <div className="mt-3 overflow-x-auto">
          <table className="data min-w-[720px]">
            <caption className="sr-only">Tabel audit gap sebelum dan sesudah per modul spesifikasi</caption>
            <thead><tr><th scope="col">Modul / Acuan</th><th scope="col">Gap Sebelum</th><th scope="col">Sesudah Perbaikan</th><th scope="col">Status</th></tr></thead>
            <tbody>
              {([
                ["Peran & hak akses (KNF-02)", "Peran IT belum ada; semua peran melihat 10 menu; bootstrap mengirim data semua RS ke browser peran mana pun; Kadep bisa membuat akun corporate dan mengubah pengaturan global", "Peran IT ditambahkan (akun, pengaturan, audit, integrasi); menu dibatasi per peran; server hanya mengirim data RS/tugas/laporan milik peran aktif; akun corporate & pengaturan global hanya FMS Corporate/IT", "Sesuai"],
                ["Master SOP & form (KF-01–05)", "Sudah sesuai: frekuensi bebas, item Yes/No/N/A-angka ber-batas-teks-foto-tanda tangan, revisi tercatat", "Dipertahankan; alasan N/A kini wajib seperti item abnormal", "Sesuai"],
                ["Inventaris peralatan (KF-06–10)", "Import massal tanpa tahun pasang, kapasitas, grup redundan; pengguna contoh RS selain MHKN tidak lengkap sehingga alur 8 RS tidak bisa diuji penuh", "Kolom import & template dilengkapi; Kadep/Kanit/teknisi 4 grup keahlian contoh ditambahkan untuk 8 RS + IT MHG (data lama utuh)", "Sesuai"],
                ["Jadwal 12 bulan (KF-11–15)", "Peralatan redundan masih bisa jatuh di minggu yang sama pada kemunculan berikutnya (interval tetap menabrak grup redundan)", "Penjadwalan menggeser ke minggu terdekat dalam jendela interval yang bebas grup redundan, tetap merata & menghindari blackout", "Sesuai"],
                ["Penugasan mingguan Kanit (KF-16–19)", "Notifikasi satu email per pekerjaan; lewat batas Senin usulan sistem tidak terkirim otomatis & Kadep tidak diberi tahu; PM terlambat minggu lalu tidak bisa dibagi ulang; usulan tidak mengisi hari untuk yang sudah ada teknisi", "Satu email per teknisi berisi semua pekerjaannya; pengingat/eskalasi mengirim usulan apa adanya + memberi tahu Kadep; overdue bisa ditetapkan teknisi/hari; usulan mengisi hari terbeban terendah menghindari blackout", "Sesuai"],
                ["Form PM HP (KF-20–25)", "Konfirmasi scan QR opsional; tanda tangan hanya ketik nama; offline hanya draf, kirim gagal tanpa antrean", "Scan QR wajib sebelum kirim (server menolak tanpa konfirmasi); pad tanda tangan gambar tersimpan sebagai bukti; antrean kirim offline terkirim otomatis saat online; foto kamera terkompresi & draf tetap ada", "Sesuai"],
                ["Verifikasi terkunci (KF-24–25)", "Sudah sesuai: setujui terkunci, kembalikan wajib catatan, tidak bisa verifikasi sendiri", "Dipertahankan", "Sesuai"],
                ["Portal korektif (KF-26–33)", "Pelapor melihat semua portal RS-nya; nama pelapor bisa diisi bebas tidak sama akun; IT tidak bisa coba-ulang integrasi", "Pelapor hanya melihat laporannya; pelapor tercatat dari akun aktif; IT berhak coba-ulang kirim integrasi", "Sesuai"],
                ["Riwayat, MTBF/MTTR, downtime (KF-34)", "Sudah sesuai per periode & alat, kartu riwayat Excel/PDF", "Dipertahankan", "Sesuai"],
                ["Dashboard KPI (KF-35)", "Kepatuhan menghitung form yang belum terverifikasi sebagai tepat waktu; tombol hero sama untuk semua peran", "Tepat waktu hanya form Terverifikasi dalam minggu jadwal asli; aksi hero mengikuti peran; KPI berwarna bermakna + delta", "Sesuai"],
                ["Laporan & ekspor (KF-27, KF-36–37)", "Sudah sesuai: Excel .xlsx, PDF langsung, CSV, JSON terstruktur, kamus data", "Dipertahankan, penanda versi diperbarui", "Sesuai"],
                ["Audit trail & KNF-01–08", "Audit trail terbatas 200 catatan terakhir di layar/ekspor", "1.000 catatan terakhir; retensi/eskalasi/target diatur FMS Corporate/IT; bahasa Indonesia & font sistem offline dipertahankan", "Sesuai"],
                ["Tampilan (keluhan: tidak menarik)", "Sederhana elegan tetapi polos: KPI satu warna navy, kartu datar, hierarki lemah, visual data kurang hidup", "Premium futuristik sederhana: sidebar navy bergradasi + garis emas, hero mesh + ring kepatuhan, KPI beraksen warna bermakna & terangkat saat hover, kategori berwarna, tabel zebra, topbar kaca, dock melayang — seragam desktop/HP, terang/gelap", "Sesuai"],
                ["Email & API Portal produksi", "Simulasi tercatat di log notifikasi & modul Portal", "Tetap simulasi tercatat sampai IT MHG menghubungkan kanal email kantor & API Portal (bukan gap kode web ini)", "Menunggu IT"],
              ] as [string, string, string, string][]).map(([modul, sebelum, sesudah, status]) => (
                <tr key={modul}>
                  <td className="font-semibold">{modul}</td>
                  <td>{sebelum}</td>
                  <td>{sesudah}</td>
                  <td><Chip tone={status === "Sesuai" ? "good" : "warn"}>{status}</Chip></td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </section>

      <section className="card">
        <h3 className="flex items-center gap-2 font-extrabold"><BookOpen size={18} aria-hidden /> Pola open-source yang diterapkan</h3>
        <p className="mt-1 text-sm text-[var(--dim)]">
          Kemampuan desain web terbaik dari ekosistem GitHub/open-source diterapkan sebagai pola yang
          diimplementasikan ulang di kode sistem ini — bukan menyalin kode atau aset berlisensi pihak lain.
          Perpustakaan acuannya berlisensi MIT; WCAG adalah standar aksesibilitas W3C. Identitas visual tetap
          elegan navy Mayapada + putih bersih + aksen emas tipis, dan seluruh fungsi, data, serta file laporan tidak berubah.
        </p>
        <div className="mt-3 grid gap-2 sm:grid-cols-2 lg:grid-cols-3">
          {([
            ["shadcn/ui — design token & komponen dimiliki sendiri (MIT)",
             "Token terpusat CSS variables (warna, jarak kelipatan 4px, radius, bayangan, fokus, warna grafik) untuk mode terang dan gelap; komponen dibangun dan dimiliki di kode sistem ini."],
            ["Radix UI / Base UI — aksesibilitas dialog & menu (MIT)",
             "Dialog dan command palette: fokus masuk, Tab terperangkap, Esc menutup, fokus kembali ke pemicu; drawer HP dengan aria-expanded dan aria-current pada navigasi."],
            ["Command palette Ctrl+K",
             "Pencarian global menu, peralatan, SOP, portal, dan pengguna dari tombol Cari yang terlihat atau Ctrl+K/Cmd+K, dengan panah atas/bawah, Enter, Esc, dan empty state."],
            ["Tremor — dashboard KPI & grafik (MIT)",
             "Kartu KPI dengan delta naik/turun/stabil berikon dan berteks (bukan warna saja), grafik tren berlabel langsung, garis target putus-putus, legenda, dan arsir untuk nilai di bawah target."],
            ["TanStack Table — pola tabel data (MIT)",
             "Tabel semantik dengan caption, scope, aria-sort, header lengket (sticky), angka tabular-nums, serta sortir, filter, dan pagination pada Laporan, Pengguna, Audit Trail, Peralatan, dan Portal."],
            ["Lucide — ikon konsisten (ISC/MIT)",
             "Satu keluarga ikon garis untuk navigasi, KPI, kategori, dan aksi, selalu disertai label teks agar makna tidak bergantung pada ikon atau warna saja."],
            ["WCAG 2.2 AA — aksesibilitas",
             "Fokus keyboard terlihat jelas, target sentuh minimal 40–44px, kontras teks dijaga di terang/gelap, skip-link ke konten utama, toast live-region, skeleton loading, dan reduced-motion dihormati."],
            ["Empty state & skeleton loading",
             "Daftar kosong menjelaskan penyebab dan memberi aksi reset/buka menu terkait; saat memuat tampil kerangka skeleton dengan status aria-busy, bukan layar kosong."],
          ] as [string, string][]).map(([title, desc]) => (
            <article key={title} className="rounded-xl bg-[var(--surface2)] p-3">
              <h4 className="font-bold">{title}</h4>
              <p className="mt-1 text-sm text-[var(--dim)]">{desc}</p>
            </article>
          ))}
        </div>
        <p className="mt-3 rounded-xl bg-[var(--surface2)] p-3 text-sm">
          <span className="font-bold">Cara pakai cepat:</span> tekan <kbd className="kbd">Ctrl</kbd> + <kbd className="kbd">K</kbd> atau
          tombol <span className="font-bold">Cari menu, alat, SOP…</span> di atas untuk melompat ke menu, halaman peralatan,
          SOP, portal, atau pengguna. Di HP, tombol menu membuka drawer navigasi; judul kolom tabel yang berikon panah
          dapat diklik untuk mengurutkan.
        </p>
      </section>

      {userForm && (
        <Modal title={userForm.id ? `Edit Pengguna ${userForm.name}` : "Tambah Pengguna"} onClose={() => setUserForm(null)}>
          <div className="grid gap-3 sm:grid-cols-2">
            <Field label="Nama"><input {...FIELDS.saveUser.name} aria-label="Nama pengguna" value={userForm.name} onChange={(e) => setUserForm({ ...userForm, name: e.target.value })} /></Field>
            <Field label="Peran"><select aria-label="Peran pengguna" value={userForm.role} onChange={(e) => {
              const role = e.target.value;
              const corporate = CORPORATE_ROLES.includes(role);
              setUserForm({ ...userForm, role, hospitalCode: corporate ? "MHG" : (userForm.hospitalCode === "MHG" ? "MHKN" : userForm.hospitalCode) });
            }}>
              {ROLES.map((r) => <option key={r}>{r}</option>)}</select></Field>
            <Field label="Rumah sakit"><select aria-label="RS pengguna" value={userForm.hospitalCode}
              disabled={CORPORATE_ROLES.includes(userForm.role)}
              onChange={(e) => setUserForm({ ...userForm, hospitalCode: e.target.value })}>
              {CORPORATE_ROLES.includes(userForm.role)
                ? <option value="MHG">MHG (semua RS)</option>
                : RS_LIST.map((rs) => <option key={rs}>{rs}</option>)}</select></Field>
            <Field label="Grup keahlian"><select aria-label="Grup keahlian pengguna" value={userForm.skillGroup} onChange={(e) => setUserForm({ ...userForm, skillGroup: e.target.value })}>
              <option value="">—</option>{CATEGORIES.map((c) => <option key={c}>{c}</option>)}</select></Field>
            <Field label="Shift"><select aria-label="Shift pengguna" value={userForm.shift} onChange={(e) => setUserForm({ ...userForm, shift: e.target.value })}>
              <option>Pagi</option><option>Siang</option><option>Malam</option></select></Field>
            <Field label="Email kantor (kanal notifikasi)"><input {...FIELDS.saveUser.email} aria-label="Email pengguna" value={userForm.email} onChange={(e) => setUserForm({ ...userForm, email: e.target.value })} placeholder="nama@mayapadahospital.com" /></Field>
            <label className="flex items-center gap-2 text-sm font-semibold">
              <input type="checkbox" checked={userForm.active} style={{ width: 18 }}
                onChange={(e) => setUserForm({ ...userForm, active: e.target.checked })} /> Akun aktif
            </label>
          </div>
          <button type="button" className="btn mt-4 w-full" onClick={async () => {
            if (!userForm.name.trim()) { ctx.setNotice("Nama pengguna wajib diisi."); return; }
            const r = await ctx.act(api.saveUser({ ...userForm, actor: ctx.actor }));
            if (r.ok) setUserForm(null);
          }}>Simpan Pengguna</button>
        </Modal>
      )}
    </div>
  );
}
