import { supabase } from '@/lib/supabase';

/** Tagihan rutin mulai dihitung dari periode ini. */
export const TAGIHAN_MULAI = { bulan: 7, tahun: 2026 };

export interface KategoriRutin {
  id: string;
  nama: string;
  nominal_default: number;
  /** Tetap wajib dibayar oleh santri kalong (mis. Listrik). */
  wajib_kalong?: boolean | null;
}

export type JenisSantri = 'mukim' | 'kalong';

/** Santri kalong hanya ditagih kategori yang wajib_kalong; santri mukim ditagih semua. */
export function kategoriUntukJenis(kategori: KategoriRutin[], jenis?: string | null): KategoriRutin[] {
  return jenis === 'kalong' ? kategori.filter(k => k.wajib_kalong === true) : kategori;
}

/**
 * Kategori yang benar-benar ditagihkan ke seorang santri:
 * aturan kalong + pengecualian per santri (mis. makan dikirim dari rumah).
 */
export function kategoriBerlaku(
  kategori: KategoriRutin[],
  santri: { jenis?: string | null; kategoriBebas?: string[] | null }
): KategoriRutin[] {
  const bebas = new Set(santri.kategoriBebas || []);
  return kategoriUntukJenis(kategori, santri.jenis).filter(k => !bebas.has(k.id));
}

export interface PembayaranPeriode {
  kategori_id: string;
  nominal: number;
  periode_bulan: number | null;
  periode_tahun: number | null;
}

export interface BarisTagihan {
  bulan: number;
  tahun: number;
  kategori_id: string;
  kategori_nama: string;
  tagihan: number;
  dibayar: number;
  kurang: number;
  status: 'lunas' | 'kurang' | 'belum';
}

export interface RingkasanTagihan {
  baris: BarisTagihan[]; // urut terbaru -> terlama
  totalTagihan: number;
  totalDibayar: number;
  totalTunggakan: number;
  bulanMenunggak: number; // jumlah bulan yang masih ada kekurangan
}

const toIndex = (bulan: number, tahun: number) => tahun * 12 + (bulan - 1);

/**
 * Hitung tagihan per bulan per kategori rutin, mulai dari TAGIHAN_MULAI
 * (atau bulan masuk santri jika lebih akhir) sampai bulan berjalan
 * (atau bulan keluar jika santri sudah keluar).
 * Tagihan = nominal_default kategori; kategori dengan nominal 0 diabaikan.
 * Santri kalong (opts.jenis = 'kalong') hanya ditagih kategori wajib_kalong.
 * Kategori di opts.kategoriBebas (pengecualian per santri) tidak ditagih.
 */
export function hitungTagihan(
  kategori: KategoriRutin[],
  pembayaran: PembayaranPeriode[],
  opts: {
    tanggalMasuk?: string | null;
    tanggalKeluar?: string | null;
    sekarang?: Date;
    jenis?: string | null;
    kategoriBebas?: string[] | null;
  } = {}
): RingkasanTagihan {
  const sekarang = opts.sekarang ?? new Date();
  let start = toIndex(TAGIHAN_MULAI.bulan, TAGIHAN_MULAI.tahun);
  if (opts.tanggalMasuk) {
    const d = new Date(opts.tanggalMasuk);
    if (!isNaN(d.getTime())) start = Math.max(start, toIndex(d.getMonth() + 1, d.getFullYear()));
  }
  let end = toIndex(sekarang.getMonth() + 1, sekarang.getFullYear());
  if (opts.tanggalKeluar) {
    const d = new Date(opts.tanggalKeluar);
    if (!isNaN(d.getTime())) end = Math.min(end, toIndex(d.getMonth() + 1, d.getFullYear()));
  }

  const dibayarMap = new Map<string, number>();
  pembayaran.forEach(p => {
    if (!p.periode_bulan || !p.periode_tahun) return;
    const key = `${p.kategori_id}|${toIndex(p.periode_bulan, p.periode_tahun)}`;
    dibayarMap.set(key, (dibayarMap.get(key) || 0) + Number(p.nominal));
  });

  const kat = kategoriBerlaku(kategori, opts).filter(k => Number(k.nominal_default) > 0);
  const baris: BarisTagihan[] = [];
  const bulanNunggak = new Set<number>();

  for (let idx = end; idx >= start; idx--) {
    const bulan = (idx % 12) + 1;
    const tahun = Math.floor(idx / 12);
    for (const k of kat) {
      const tagihan = Number(k.nominal_default);
      const dibayar = dibayarMap.get(`${k.id}|${idx}`) || 0;
      const kurang = Math.max(0, tagihan - dibayar);
      if (kurang > 0) bulanNunggak.add(idx);
      baris.push({
        bulan,
        tahun,
        kategori_id: k.id,
        kategori_nama: k.nama,
        tagihan,
        dibayar,
        kurang,
        status: kurang === 0 ? 'lunas' : dibayar > 0 ? 'kurang' : 'belum',
      });
    }
  }

  return {
    baris,
    totalTagihan: baris.reduce((s, b) => s + b.tagihan, 0),
    totalDibayar: baris.reduce((s, b) => s + Math.min(b.dibayar, b.tagihan), 0),
    totalTunggakan: baris.reduce((s, b) => s + b.kurang, 0),
    bulanMenunggak: bulanNunggak.size,
  };
}

export async function fetchKategoriRutin(): Promise<KategoriRutin[]> {
  // select('*') agar tetap jalan walau kolom wajib_kalong (migration 00014) belum ada
  const { data, error } = await supabase
    .from('kategori_pembayaran')
    .select('*')
    .eq('is_active', true)
    .eq('tipe', 'rutin')
    .order('nama');
  if (error) throw error;
  return ((data as any[]) || []).map(k => ({
    id: k.id,
    nama: k.nama,
    nominal_default: Number(k.nominal_default),
    wajib_kalong: k.wajib_kalong ?? null,
  }));
}

const NAMA_BULAN = [
  'Januari', 'Februari', 'Maret', 'April', 'Mei', 'Juni',
  'Juli', 'Agustus', 'September', 'Oktober', 'November', 'Desember',
];

export interface RingkasanBulan {
  bulan: number;
  tahun: number;
  tagihan: number;
  dibayar: number;
  kurang: number;
  komponenKurang: { nama: string; kurang: number }[];
}

/** Kelompokkan baris tagihan per bulan (urut terbaru -> terlama). */
export function perBulan(baris: BarisTagihan[]): RingkasanBulan[] {
  const map = new Map<string, RingkasanBulan>();
  for (const b of baris) {
    const key = `${b.tahun}-${b.bulan}`;
    let r = map.get(key);
    if (!r) {
      r = { bulan: b.bulan, tahun: b.tahun, tagihan: 0, dibayar: 0, kurang: 0, komponenKurang: [] };
      map.set(key, r);
    }
    r.tagihan += b.tagihan;
    r.dibayar += Math.min(b.dibayar, b.tagihan);
    r.kurang += b.kurang;
    if (b.kurang > 0) r.komponenKurang.push({ nama: b.kategori_nama, kurang: b.kurang });
  }
  return [...map.values()];
}

export interface RingkasanKomponen {
  kategori_id: string;
  nama: string;
  nominal: number;
  jumlahBulan: number;
  tagihan: number;
  dibayar: number;
  kurang: number;
  /** Bulan yang belum lunas, urut terlama -> terbaru. `sebagian` = sudah dicicil. */
  bulanKurang: { bulan: number; tahun: number; sebagian: boolean }[];
}

/** Kelompokkan baris tagihan per komponen/kategori. */
export function perKomponen(baris: BarisTagihan[]): RingkasanKomponen[] {
  const map = new Map<string, RingkasanKomponen>();
  const urutLama = [...baris].sort((a, b) => a.tahun - b.tahun || a.bulan - b.bulan);
  for (const b of urutLama) {
    let r = map.get(b.kategori_id);
    if (!r) {
      r = { kategori_id: b.kategori_id, nama: b.kategori_nama, nominal: b.tagihan, jumlahBulan: 0, tagihan: 0, dibayar: 0, kurang: 0, bulanKurang: [] };
      map.set(b.kategori_id, r);
    }
    r.jumlahBulan += 1;
    r.tagihan += b.tagihan;
    r.dibayar += Math.min(b.dibayar, b.tagihan);
    r.kurang += b.kurang;
    if (b.kurang > 0) r.bulanKurang.push({ bulan: b.bulan, tahun: b.tahun, sebagian: b.dibayar > 0 });
  }
  return [...map.values()];
}

/**
 * Format daftar bulan (urut terlama -> terbaru); tahun hanya ditulis di akhir tiap kelompok tahun.
 * 3+ bulan berturut-turut (yang belum dibayar sama sekali) diringkas jadi rentang.
 * Contoh: "Juli, Agustus, November 2026" / "Desember 2026, Januari 2027" /
 *         "Juli s.d. November 2026" / "Agustus, September (sebagian), Oktober, November 2026".
 */
export function formatDaftarBulan(list: { bulan: number; tahun: number; sebagian?: boolean }[]): string {
  const idx = (b: { bulan: number; tahun: number }) => b.tahun * 12 + b.bulan - 1;
  type Bln = { bulan: number; tahun: number; sebagian?: boolean };

  // 1. Kelompokkan bulan berturut-turut yang tidak "sebagian"
  const runs: { awal: Bln; akhir: Bln; sebagian: boolean }[] = [];
  for (const b of list) {
    const last = runs[runs.length - 1];
    if (last && !b.sebagian && !last.sebagian && idx(b) === idx(last.akhir) + 1) last.akhir = b;
    else runs.push({ awal: b, akhir: b, sebagian: !!b.sebagian });
  }

  // 2. Rentang 3+ bulan tetap jadi satu item; sisanya dipecah per bulan
  type Item = { awal: Bln; akhir: Bln; rentang: boolean; sebagian: boolean };
  const items: Item[] = [];
  for (const r of runs) {
    const n = idx(r.akhir) - idx(r.awal) + 1;
    if (n >= 3) items.push({ awal: r.awal, akhir: r.akhir, rentang: true, sebagian: false });
    else
      for (let i = 0; i < n; i++) {
        const k = idx(r.awal) + i;
        const b = { bulan: (k % 12) + 1, tahun: Math.floor(k / 12) };
        items.push({ awal: b, akhir: b, rentang: false, sebagian: r.sebagian });
      }
  }

  // 3. Tulis; tahun ditulis bila item berikutnya beda tahun / item terakhir
  return items
    .map((it, i) => {
      const next = items[i + 1];
      const tahunAkhir = !next || next.awal.tahun !== it.akhir.tahun ? ` ${it.akhir.tahun}` : '';
      if (!it.rentang) return NAMA_BULAN[it.awal.bulan - 1] + (it.sebagian ? ' (sebagian)' : '') + tahunAkhir;
      const awal = NAMA_BULAN[it.awal.bulan - 1] + (it.awal.tahun !== it.akhir.tahun ? ` ${it.awal.tahun}` : '');
      return `${awal} s.d. ${NAMA_BULAN[it.akhir.bulan - 1]}${tahunAkhir}`;
    })
    .join(', ');
}

/** Rentang periode tagihan, mis. "Juli s.d. November 2026" (urut terbaru dulu pada input). */
export function formatRentang(baris: BarisTagihan[]): { teks: string; jumlahBulan: number } {
  if (baris.length === 0) return { teks: '-', jumlahBulan: 0 };
  const idx = baris.map(b => b.tahun * 12 + b.bulan - 1);
  const min = Math.min(...idx), max = Math.max(...idx);
  const b1 = (min % 12) + 1, t1 = Math.floor(min / 12);
  const b2 = (max % 12) + 1, t2 = Math.floor(max / 12);
  const jumlahBulan = max - min + 1;
  if (min === max) return { teks: `${NAMA_BULAN[b1 - 1]} ${t1}`, jumlahBulan };
  const awal = t1 === t2 ? NAMA_BULAN[b1 - 1] : `${NAMA_BULAN[b1 - 1]} ${t1}`;
  return { teks: `${awal} s.d. ${NAMA_BULAN[b2 - 1]} ${t2}`, jumlahBulan };
}
