import { useState } from 'react';
import { useNavigate } from 'react-router-dom';
import { Search, Loader2, AlertTriangle, CheckCircle2, FileDown, LogIn, LayoutDashboard, Wallet, Info } from 'lucide-react';
import { supabase } from '@/lib/supabase';
import { useAuth } from '@/hooks/useAuth';
import { formatBulan } from '@/lib/format';
import {
  hitungTagihan, perBulan, perKomponen, formatDaftarBulan, TAGIHAN_MULAI,
  type KategoriRutin, type PembayaranPeriode, type RingkasanTagihan,
} from '@/lib/tunggakan';
import { downloadSuratTunggakan } from '@/lib/suratTunggakan';

interface SantriPublik {
  kode: string;
  nama: string;
  kelas: string | null;
  jenis?: 'mukim' | 'kalong' | null;
  kategori_bebas?: string[] | null;
  tanggal_masuk: string | null;
  saldo_tabungan: number;
  pembayaran: PembayaranPeriode[];
}

interface HasilSantri extends SantriPublik {
  ringkasan: RingkasanTagihan;
}

const rp = (n: number) => `Rp ${Math.round(n).toLocaleString('id-ID')}`;

const KartuSantri = ({ s }: { s: HasilSantri }) => {
  const [downloading, setDownloading] = useState(false);
  const { ringkasan } = s;
  const adaTunggakan = ringkasan.totalTunggakan > 0;
  const bulanan = perBulan(ringkasan.baris);
  const komponen = perKomponen(ringkasan.baris).filter(k => k.kurang > 0);

  const handleDownload = async () => {
    setDownloading(true);
    try {
      await downloadSuratTunggakan({
        nama: s.nama,
        kelas: s.kelas,
        kode: s.kode,
        ringkasan,
        saldoTabungan: Number(s.saldo_tabungan) || 0,
      });
    } catch (e: any) {
      console.error(e);
      alert('Gagal membuat surat: ' + (e?.message || 'terjadi kesalahan'));
    } finally {
      setDownloading(false);
    }
  };

  return (
    <div className="bg-white rounded-2xl shadow-sm border border-gray-100 overflow-hidden">
      {/* Identitas */}
      <div className="px-5 sm:px-6 py-4 border-b border-gray-100">
        <h3 className="font-bold text-lg text-gray-900">{s.nama}</h3>
        <p className="text-sm text-gray-500">
          Kelas: {s.kelas || '-'}
          {s.jenis === 'kalong' && <span className="ml-2 inline-flex px-2 py-0.5 rounded text-[10px] font-bold bg-sky-100 text-sky-700 align-middle">SANTRI KALONG</span>}
        </p>
        {s.jenis === 'kalong' && <p className="text-xs text-gray-500 mt-1">Santri kalong hanya wajib membayar tagihan listrik.</p>}
      </div>

      {/* Jumlah tunggakan */}
      <div className={`px-5 sm:px-6 py-5 ${adaTunggakan ? 'bg-red-50' : 'bg-green-50'}`}>
        <div className="flex items-start gap-3">
          {adaTunggakan
            ? <AlertTriangle className="h-6 w-6 text-red-600 shrink-0 mt-1" />
            : <CheckCircle2 className="h-6 w-6 text-green-600 shrink-0 mt-1" />}
          <div className="min-w-0">
            <p className={`text-sm font-semibold ${adaTunggakan ? 'text-red-700' : 'text-green-700'}`}>Jumlah Tunggakan</p>
            <p className={`text-3xl font-black ${adaTunggakan ? 'text-red-700' : 'text-green-700'}`}>{rp(ringkasan.totalTunggakan)}</p>
            <p className="text-xs text-gray-600 mt-1">
              Terhitung sejak {formatBulan(TAGIHAN_MULAI.bulan)} {TAGIHAN_MULAI.tahun}
              {adaTunggakan ? ` • ${ringkasan.bulanMenunggak} bulan belum lunas` : ' • Semua tagihan sudah lunas'}
            </p>
          </div>
        </div>

        {adaTunggakan && (
          <button
            onClick={handleDownload}
            disabled={downloading}
            className="mt-4 w-full sm:w-auto inline-flex items-center justify-center px-5 py-3 bg-khzm-green text-white rounded-xl font-bold text-sm shadow hover:opacity-90 transition-opacity disabled:opacity-60"
          >
            {downloading ? <Loader2 className="h-4 w-4 mr-2 animate-spin" /> : <FileDown className="h-4 w-4 mr-2" />}
            Download Surat Tagihan (PDF)
          </button>
        )}
      </div>

      {/* Rincian per komponen */}
      {komponen.length > 0 && (
        <div className="px-5 sm:px-6 py-5 border-t border-gray-100">
          <h4 className="font-bold text-gray-900 mb-3">Rincian Tunggakan</h4>
          <div className="space-y-3">
            {komponen.map(k => (
              <div key={k.kategori_id} className="rounded-xl border border-gray-100 p-4">
                <div className="flex justify-between gap-3">
                  <div className="min-w-0">
                    <p className="font-semibold text-gray-900">{k.nama}</p>
                    <p className="text-xs text-gray-500">{rp(k.nominal)} × {k.jumlahBulan} bulan • sudah dibayar {rp(k.dibayar)}</p>
                  </div>
                  <p className="font-bold text-red-600 whitespace-nowrap">{rp(k.kurang)}</p>
                </div>
                <p className="text-sm text-red-700 mt-2">
                  <span className="font-medium">Belum lunas:</span> {formatDaftarBulan(k.bulanKurang)}
                </p>
              </div>
            ))}
          </div>
        </div>
      )}

      {/* Rincian per bulan */}
      {bulanan.length > 0 && (
        <div className="px-5 sm:px-6 py-5 border-t border-gray-100">
          <h4 className="font-bold text-gray-900 mb-3">Status Pembayaran per Bulan</h4>
          <div className="divide-y divide-gray-100 rounded-xl border border-gray-100">
            {bulanan.map(b => (
              <div key={`${b.tahun}-${b.bulan}`} className="flex items-start justify-between gap-3 px-4 py-3">
                <div className="min-w-0">
                  <p className="font-medium text-gray-900">{formatBulan(b.bulan)} {b.tahun}</p>
                  {b.kurang > 0 && (
                    <p className="text-xs text-gray-500 mt-0.5">
                      Kurang: {b.komponenKurang.map(k => `${k.nama} ${rp(k.kurang)}`).join(', ')}
                    </p>
                  )}
                </div>
                <div className="text-right shrink-0">
                  <span className={`inline-flex px-2.5 py-1 rounded-full text-xs font-bold ${
                    b.kurang === 0 ? 'bg-green-100 text-green-700'
                      : b.dibayar > 0 ? 'bg-amber-100 text-amber-700'
                      : 'bg-red-100 text-red-700'
                  }`}>
                    {b.kurang === 0 ? 'LUNAS' : b.dibayar > 0 ? 'KURANG' : 'BELUM BAYAR'}
                  </span>
                  {b.kurang > 0 && <p className="text-sm font-bold text-red-600 mt-1">{rp(b.kurang)}</p>}
                </div>
              </div>
            ))}
          </div>
        </div>
      )}

      {/* Info tabungan */}
      <div className="px-5 sm:px-6 py-4 border-t border-gray-100 bg-slate-50 flex items-start gap-3">
        <Wallet className="h-5 w-5 text-gray-500 shrink-0 mt-0.5" />
        <p className="text-sm text-gray-600">
          Saldo tabungan Ananda: <span className="font-bold text-gray-900">{rp(Math.max(0, Number(s.saldo_tabungan) || 0))}</span>.
          Saldo ini hanya informasi dan tidak dipakai untuk membayar tunggakan.
        </p>
      </div>
    </div>
  );
};

const CekTagihan = () => {
  const navigate = useNavigate();
  const { user } = useAuth();
  const [nama, setNama] = useState('');
  const [loading, setLoading] = useState(false);
  const [hasil, setHasil] = useState<HasilSantri[] | null>(null);
  const [error, setError] = useState('');

  const handleCek = async (e: React.FormEvent) => {
    e.preventDefault();
    const q = nama.trim();
    if (q.length < 3) {
      setError('Masukkan nama lengkap santri (minimal 3 huruf).');
      return;
    }
    setLoading(true);
    setError('');
    setHasil(null);
    try {
      const { data, error: rpcError } = await supabase.rpc('cek_tagihan_publik', { p_nama: q });
      if (rpcError) throw rpcError;
      const kategori: KategoriRutin[] = data?.kategori || [];
      const santri: SantriPublik[] = data?.santri || [];
      setHasil(
        santri.map(s => ({
          ...s,
          ringkasan: hitungTagihan(kategori, s.pembayaran || [], { tanggalMasuk: s.tanggal_masuk, jenis: s.jenis, kategoriBebas: s.kategori_bebas }),
        }))
      );
    } catch (err: any) {
      console.error(err);
      setError('Gagal mengambil data tagihan. Coba lagi beberapa saat lagi.');
    } finally {
      setLoading(false);
    }
  };

  return (
    <div className="min-h-screen bg-slate-50 text-slate-900">
      {/* Header */}
      <header className="bg-white border-b border-gray-100">
        <div className="max-w-3xl mx-auto px-4 py-4 flex items-center justify-between gap-3">
          <div className="flex items-center gap-3 min-w-0">
            <img src="/logo.png" alt="Logo KHZM" className="w-11 h-11 object-contain shrink-0" />
            <div className="min-w-0">
              <p className="font-bold leading-tight truncate">SIP <span className="text-khzm-green">KHZM</span></p>
              <p className="text-xs text-gray-500 truncate">Pondok Pesantren KH Zumratul Muttaqin</p>
            </div>
          </div>
          <button
            onClick={() => navigate(user ? '/dashboard' : '/login')}
            className="shrink-0 inline-flex items-center text-sm font-semibold text-gray-600 hover:text-khzm-green px-3 py-2 rounded-lg border border-gray-200 bg-white"
          >
            {user ? <LayoutDashboard className="h-4 w-4 sm:mr-2" /> : <LogIn className="h-4 w-4 sm:mr-2" />}
            <span className="hidden sm:inline">{user ? 'Dashboard' : 'Masuk Admin'}</span>
          </button>
        </div>
      </header>

      <main className="max-w-3xl mx-auto px-4 py-8 sm:py-12">
        {/* Form */}
        <div className="bg-gradient-to-r from-khzm-emerald to-khzm-green rounded-2xl p-6 sm:p-8 text-white shadow-lg mb-8">
          <h1 className="text-2xl sm:text-3xl font-black mb-1">Cek Tagihan Santri</h1>
          <p className="text-green-50 text-sm mb-6">
            Untuk wali santri. Masukkan nama lengkap santri sesuai data pesantren untuk melihat jumlah tagihan.
          </p>
          <form onSubmit={handleCek} className="flex flex-col sm:flex-row gap-3">
            <div className="relative flex-1">
              <Search className="absolute left-3 top-3.5 h-5 w-5 text-gray-400" />
              <input
                type="text"
                value={nama}
                onChange={e => setNama(e.target.value)}
                placeholder="Nama lengkap santri"
                autoComplete="off"
                className="w-full pl-10 pr-4 py-3 rounded-xl text-gray-900 outline-none focus:ring-4 focus:ring-white/40"
              />
            </div>
            <button
              type="submit"
              disabled={loading}
              className="inline-flex items-center justify-center px-6 py-3 bg-white text-khzm-green font-bold rounded-xl shadow hover:bg-green-50 transition-colors disabled:opacity-70"
            >
              {loading ? <Loader2 className="h-5 w-5 animate-spin" /> : 'Cek Tagihan'}
            </button>
          </form>
          {error && <p className="mt-3 text-sm font-medium text-amber-100">{error}</p>}
        </div>

        {/* Hasil */}
        {hasil && hasil.length === 0 && (
          <div className="bg-white rounded-2xl p-8 text-center border border-gray-100 shadow-sm">
            <Info className="h-10 w-10 text-gray-300 mx-auto mb-3" />
            <h3 className="font-bold text-gray-900">Data santri tidak ditemukan</h3>
            <p className="text-sm text-gray-500 mt-1">
              Pastikan nama ditulis lengkap dan sesuai data pesantren. Jika masih tidak ditemukan, hubungi bendahara pesantren.
            </p>
          </div>
        )}

        {hasil && hasil.length > 1 && (
          <p className="text-sm text-gray-600 mb-4">Ditemukan {hasil.length} santri dengan nama yang sama. Periksa kelasnya.</p>
        )}

        <div className="space-y-6">
          {hasil?.map(s => <KartuSantri key={s.kode} s={s} />)}
        </div>

        <p className="text-xs text-gray-400 text-center mt-10">
          Jika data tagihan tidak sesuai atau pembayaran sudah dilakukan, silakan konfirmasi kepada bendahara pesantren.
        </p>
      </main>
    </div>
  );
};

export default CekTagihan;
