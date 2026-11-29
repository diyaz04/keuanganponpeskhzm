import { supabase } from '@/lib/supabase';

const PAGE_SIZE = 1000;

export interface KategoriVendor {
  id: string;
  nama: string;
  vendor_list: string[];
}

/** santri_id -> kategori_id -> vendor */
export type PetaVendor = Record<string, Record<string, string>>;

async function fetchAllPages<T>(build: (from: number, to: number) => PromiseLike<{ data: T[] | null; error: any }>): Promise<T[]> {
  const all: T[] = [];
  for (let from = 0; ; from += PAGE_SIZE) {
    const { data, error } = await build(from, from + PAGE_SIZE - 1);
    if (error) throw error;
    if (!data || data.length === 0) break;
    all.push(...data);
    if (data.length < PAGE_SIZE) break;
  }
  return all;
}

/** Kategori pembayaran aktif yang memakai vendor (mis. Uang Makan). */
export async function fetchKategoriVendor(): Promise<KategoriVendor[]> {
  const { data, error } = await supabase
    .from('kategori_pembayaran')
    .select('id, nama, vendor_list')
    .eq('is_active', true)
    .not('vendor_list', 'is', null)
    .order('nama');
  if (error) throw error;
  return ((data as any[]) || [])
    .filter(k => Array.isArray(k.vendor_list) && k.vendor_list.length > 0)
    .map(k => ({ id: k.id, nama: k.nama, vendor_list: k.vendor_list.filter((v: unknown) => typeof v === 'string' && v.trim()) }));
}

/** Semua vendor tetap santri. Melempar error jika tabel santri_vendor belum ada. */
export async function fetchPetaVendor(): Promise<PetaVendor> {
  const rows = await fetchAllPages<any>((from, to) =>
    supabase.from('santri_vendor').select('santri_id, kategori_id, vendor').order('id').range(from, to) as any
  );
  const peta: PetaVendor = {};
  rows.forEach(r => {
    (peta[r.santri_id] ||= {})[r.kategori_id] = r.vendor;
  });
  return peta;
}

/** Simpan / hapus vendor tetap satu santri untuk satu kategori. */
export async function simpanVendorSantri(santriId: string, kategoriId: string, vendor: string) {
  if (vendor) {
    const { error } = await supabase
      .from('santri_vendor')
      .upsert({ santri_id: santriId, kategori_id: kategoriId, vendor }, { onConflict: 'santri_id,kategori_id' });
    if (error) throw error;
  } else {
    const { error } = await supabase.from('santri_vendor').delete().eq('santri_id', santriId).eq('kategori_id', kategoriId);
    if (error) throw error;
  }
}

/**
 * Isi vendor yang MASIH KOSONG dari transaksi pembayaran terakhir tiap santri
 * (per kategori). Vendor yang sudah diatur tidak ditimpa; santri tanpa riwayat
 * pembayaran ber-vendor dibiarkan kosong. Mengembalikan jumlah yang diisi.
 */
export async function isiVendorDariRiwayat(kategoriIds: string[]): Promise<number> {
  if (kategoriIds.length === 0) return 0;
  const sudahAda = await fetchPetaVendor();

  const trx = await fetchAllPages<any>((from, to) =>
    supabase
      .from('transaksi_masuk')
      .select('santri_id, kategori_id, vendor_terpilih, tanggal_transaksi, created_at')
      .in('kategori_id', kategoriIds)
      .not('vendor_terpilih', 'is', null)
      .order('tanggal_transaksi', { ascending: false })
      .order('created_at', { ascending: false })
      .range(from, to) as any
  );

  // transaksi sudah urut terbaru dulu -> ambil yang pertama per santri+kategori
  const terakhir = new Map<string, { santri_id: string; kategori_id: string; vendor: string }>();
  for (const t of trx) {
    const vendor = String(t.vendor_terpilih || '').trim();
    if (!vendor) continue;
    const key = `${t.santri_id}|${t.kategori_id}`;
    if (!terakhir.has(key)) terakhir.set(key, { santri_id: t.santri_id, kategori_id: t.kategori_id, vendor });
  }

  const baru = [...terakhir.values()].filter(r => !sudahAda[r.santri_id]?.[r.kategori_id]);
  for (let i = 0; i < baru.length; i += 500) {
    const { error } = await supabase
      .from('santri_vendor')
      .upsert(baru.slice(i, i + 500), { onConflict: 'santri_id,kategori_id', ignoreDuplicates: true });
    if (error) throw error;
  }
  return baru.length;
}

/** Pesan ramah untuk error umum (mis. tabel belum dibuat). */
export function pesanErrorVendor(err: any): string {
  const msg = String(err?.message || err || '');
  if (/santri_vendor/.test(msg) && /(does not exist|not find|schema cache)/i.test(msg)) {
    return 'Tabel vendor santri belum ada di database. Jalankan migration 00013_santri_vendor.sql di Supabase (SQL Editor), lalu muat ulang halaman ini.';
  }
  return msg || 'Terjadi kesalahan';
}
