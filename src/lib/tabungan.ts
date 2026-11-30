import { supabase } from '@/lib/supabase';

export interface MutasiRingkas {
  tipe: 'setor' | 'tarik';
  nominal: number | string;
}

/**
 * Saldo tabungan = total setor − total tarik.
 * Tidak bergantung pada kolom saldo_berjalan (yang bisa keliru bila ada
 * mutasi bertanggal mundur, beberapa mutasi di tanggal sama, atau mutasi dihapus).
 */
export function hitungSaldo(rows: MutasiRingkas[]): number {
  return rows.reduce((s, r) => s + (r.tipe === 'setor' ? 1 : -1) * Number(r.nominal), 0);
}

/** Urutan kronologis mutasi: tanggal transaksi, lalu waktu input. */
export function urutKronologis<T extends { tanggal_transaksi: string; created_at?: string | null }>(rows: T[]): T[] {
  return [...rows].sort(
    (a, b) => a.tanggal_transaksi.localeCompare(b.tanggal_transaksi) || String(a.created_at || '').localeCompare(String(b.created_at || ''))
  );
}

/** Saldo tabungan terkini seorang santri, langsung dari database. */
export async function ambilSaldoTabungan(santriId: string): Promise<number> {
  const { data, error } = await supabase.from('tabungan_mutasi').select('tipe, nominal').eq('santri_id', santriId);
  if (error) throw error;
  return hitungSaldo((data as MutasiRingkas[]) || []);
}

/**
 * Rapikan kolom saldo_berjalan semua mutasi santri sesuai urutan kronologis.
 * Hanya baris yang nilainya berubah yang di-update. Butuh hak admin (RLS);
 * bila gagal (mis. login bendahara) cukup dicatat di console karena saldo
 * yang ditampilkan aplikasi tetap dihitung dari total setor − tarik.
 */
export async function hitungUlangSaldoBerjalan(santriId: string): Promise<void> {
  const { data, error } = await supabase
    .from('tabungan_mutasi')
    .select('id, tipe, nominal, saldo_berjalan, tanggal_transaksi, created_at')
    .eq('santri_id', santriId);
  if (error) {
    console.warn('Gagal membaca mutasi untuk hitung ulang saldo:', error.message);
    return;
  }
  let saldo = 0;
  for (const r of urutKronologis((data as any[]) || [])) {
    saldo += (r.tipe === 'setor' ? 1 : -1) * Number(r.nominal);
    if (Number(r.saldo_berjalan) !== saldo) {
      const { error: uErr } = await supabase.from('tabungan_mutasi').update({ saldo_berjalan: saldo }).eq('id', r.id);
      if (uErr) {
        console.warn('Gagal memperbarui saldo_berjalan:', uErr.message);
        return;
      }
    }
  }
}

/** Hapus satu mutasi tabungan (khusus admin) lalu rapikan saldo berjalan santri tsb. */
export async function hapusMutasiTabungan(id: string, santriId: string): Promise<void> {
  const { data, error } = await supabase.from('tabungan_mutasi').delete().eq('id', id).select('id');
  if (error) throw error;
  if (!data || data.length === 0) {
    throw new Error('Mutasi tidak terhapus. Hanya admin yang dapat menghapus mutasi tabungan.');
  }
  await hitungUlangSaldoBerjalan(santriId);
}
