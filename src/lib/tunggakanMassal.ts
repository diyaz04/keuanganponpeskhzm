import jsPDF from 'jspdf';
import autoTable from 'jspdf-autotable';
import { supabase } from '@/lib/supabase';
import {
  gambarKop, muatLogoKop, garisBawah, KOP, PENANDATANGAN,
  buatSuratTunggakanMassal, type DataSurat,
} from '@/lib/suratTunggakan';
import {
  hitungTagihan, fetchKategoriRutin, perKomponen, formatDaftarBulan, TAGIHAN_MULAI,
  type KategoriRutin, type PembayaranPeriode, type RingkasanTagihan,
} from '@/lib/tunggakan';

const PAGE_SIZE = 1000;
const NAMA_BULAN = [
  'Januari', 'Februari', 'Maret', 'April', 'Mei', 'Juni',
  'Juli', 'Agustus', 'September', 'Oktober', 'November', 'Desember',
];
const rp = (n: number) => `Rp ${Math.round(n).toLocaleString('id-ID')}`;

export interface SantriTunggakan {
  id: string;
  kode: string;
  nama: string;
  kelas: string;
  jenis: string | null;
  ringkasan: RingkasanTagihan;
  saldoTabungan: number;
}

export interface InputSantriMassal {
  id: string;
  nama: string;
  kelas: string | null;
  jenis?: string | null;
  kategori_bebas?: string[] | null;
  tanggal_masuk: string | null;
  pembayaran: PembayaranPeriode[];
  saldoTabungan: number;
}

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

/**
 * Hitung tunggakan banyak santri sekaligus (fungsi murni, mudah dites).
 * Hanya mengembalikan santri yang MASIH menunggak, urut kelas lalu nama.
 */
export function susunTunggakanMassal(
  kategori: KategoriRutin[],
  santri: InputSantriMassal[],
  sekarang: Date = new Date()
): SantriTunggakan[] {
  return santri
    .map(s => ({
      id: s.id,
      kode: s.id.replace(/-/g, '').slice(0, 6).toUpperCase(),
      nama: s.nama,
      kelas: s.kelas || '-',
      jenis: s.jenis ?? null,
      saldoTabungan: s.saldoTabungan,
      ringkasan: hitungTagihan(kategori, s.pembayaran, {
        tanggalMasuk: s.tanggal_masuk,
        sekarang,
        jenis: s.jenis,
        kategoriBebas: s.kategori_bebas,
      }),
    }))
    .filter(s => s.ringkasan.totalTunggakan > 0)
    .sort((a, b) => a.kelas.localeCompare(b.kelas, 'id') || a.nama.localeCompare(b.nama, 'id'));
}

/** Ambil semua santri aktif (opsional satu kelas) beserta tunggakannya dari database. */
export async function ambilTunggakanMassal(kelasId: string | null): Promise<SantriTunggakan[]> {
  const kategori = await fetchKategoriRutin();

  const santriRows = await fetchAllPages<any>((from, to) => {
    let q = supabase
      .from('santri')
      .select('*, kelas_pengajian(nama)')
      .eq('status', 'aktif')
      .order('nama')
      .range(from, to);
    if (kelasId) q = q.eq('kelas_id', kelasId);
    return q as any;
  });
  const ids = new Set<string>(santriRows.map(s => s.id));

  const katIds = kategori.map(k => k.id);
  const trx = katIds.length
    ? await fetchAllPages<any>((from, to) =>
        supabase
          .from('transaksi_masuk')
          .select('santri_id, kategori_id, nominal, periode_bulan, periode_tahun')
          .in('kategori_id', katIds)
          .gte('periode_tahun', TAGIHAN_MULAI.tahun)
          .order('id')
          .range(from, to) as any
      )
    : [];
  const bayar = new Map<string, PembayaranPeriode[]>();
  trx.forEach(t => {
    if (!ids.has(t.santri_id)) return;
    const l = bayar.get(t.santri_id) || [];
    l.push({ kategori_id: t.kategori_id, nominal: Number(t.nominal), periode_bulan: t.periode_bulan, periode_tahun: t.periode_tahun });
    bayar.set(t.santri_id, l);
  });

  const tab = await fetchAllPages<any>((from, to) =>
    supabase.from('tabungan_mutasi').select('santri_id, tipe, nominal').order('id').range(from, to) as any
  );
  const saldo = new Map<string, number>();
  tab.forEach(m => {
    if (!ids.has(m.santri_id)) return;
    saldo.set(m.santri_id, (saldo.get(m.santri_id) || 0) + (m.tipe === 'setor' ? 1 : -1) * Number(m.nominal));
  });

  return susunTunggakanMassal(
    kategori,
    santriRows.map(s => ({
      id: s.id,
      nama: s.nama,
      kelas: s.kelas_pengajian?.nama ?? null,
      jenis: s.jenis ?? null,
      kategori_bebas: s.kategori_bebas ?? null,
      tanggal_masuk: s.tanggal_masuk,
      pembayaran: bayar.get(s.id) || [],
      saldoTabungan: saldo.get(s.id) || 0,
    }))
  );
}

const namaFile = (awal: string, label: string, ext: string) =>
  `${awal}_${label}_${new Date().toISOString().split('T')[0]}`.replace(/[\\/:*?"<>|]/g, '').replace(/\s+/g, '_') + ext;

// ==================== SURAT MASSAL ====================

export async function buatPdfSuratMassal(list: SantriTunggakan[], opts: { tanggal?: Date; onProgress?: (a: number, b: number) => void } = {}) {
  const data: DataSurat[] = list.map((s, i) => ({
    nama: s.nama,
    kelas: s.kelas,
    kode: s.kode,
    ringkasan: s.ringkasan,
    saldoTabungan: s.saldoTabungan,
    tanggal: opts.tanggal,
    nomorUrut: i + 1,
  }));
  return buatSuratTunggakanMassal(data, opts.onProgress);
}

export async function downloadSuratMassal(list: SantriTunggakan[], labelKelas: string, onProgress?: (a: number, b: number) => void) {
  const doc = await buatPdfSuratMassal(list, { onProgress });
  doc.save(namaFile('Surat_Tunggakan_Massal', labelKelas, '.pdf'));
}

// ==================== PENGUMUMAN ====================

/** Rincian ringkas per komponen untuk satu santri, mis. "Uang Makan: Rp 800.000 (Oktober, November 2026)". */
export function rincianSingkat(r: RingkasanTagihan): string[] {
  return perKomponen(r.baris)
    .filter(k => k.kurang > 0)
    .map(k => `${k.nama}: ${rp(k.kurang)} (${formatDaftarBulan(k.bulanKurang)})`);
}

export async function buatPdfPengumuman(
  list: SantriTunggakan[],
  opts: { labelKelas: string; tanggal?: Date }
): Promise<jsPDF> {
  const tanggal = opts.tanggal ?? new Date();
  const doc = new jsPDF({ unit: 'pt', format: 'a4' });
  const pageW = doc.internal.pageSize.getWidth();
  const pageH = doc.internal.pageSize.getHeight();
  const L = 62;
  const R = pageW - 62;
  const W = R - L;

  gambarKop(doc, await muatLogoKop());

  let y = 138;
  doc.setFont('times', 'bold');
  doc.setFontSize(14);
  doc.text('PENGUMUMAN', pageW / 2, y, { align: 'center' });
  garisBawah(doc, 'PENGUMUMAN', pageW / 2, y);
  y += 17;
  doc.setFontSize(12);
  doc.text('Daftar Tunggakan Pembayaran Santri', pageW / 2, y, { align: 'center' });
  y += 15;
  doc.setFont('times', 'normal');
  doc.setFontSize(11);
  const akhir = `${NAMA_BULAN[tanggal.getMonth()]} ${tanggal.getFullYear()}`;
  const awal = `${NAMA_BULAN[TAGIHAN_MULAI.bulan - 1]} ${TAGIHAN_MULAI.tahun}`;
  doc.text(`Periode ${awal} s.d. ${akhir} • ${opts.labelKelas}`, pageW / 2, y, { align: 'center' });

  y += 24;
  const tglStr = new Intl.DateTimeFormat('id-ID', { dateStyle: 'long' }).format(tanggal);
  const pembuka = doc.splitTextToSize(
    `Diberitahukan kepada seluruh santri dan wali santri bahwa berdasarkan catatan administrasi pesantren per tanggal ${tglStr}, santri-santri berikut masih memiliki tunggakan pembayaran dengan rincian sebagai berikut:`,
    W
  );
  doc.text(pembuka, L, y, { align: 'justify', maxWidth: W });
  y += pembuka.length * 14 + 4;

  const total = list.reduce((s, x) => s + x.ringkasan.totalTunggakan, 0);
  autoTable(doc, {
    startY: y,
    margin: { left: L, right: pageW - R, top: 50, bottom: 50 },
    theme: 'grid',
    head: [['No', 'Nama Santri', 'Kelas', 'Rincian Tunggakan', 'Jumlah']],
    body: list.length
      ? list.map((s, i) => [
          `${i + 1}`,
          s.jenis === 'kalong' ? `${s.nama}\n(kalong)` : s.nama,
          s.kelas,
          rincianSingkat(s.ringkasan).join('\n'),
          rp(s.ringkasan.totalTunggakan),
        ])
      : [['', 'Tidak ada santri yang menunggak.', '', '', '']],
    foot: list.length ? [['', `TOTAL (${list.length} santri)`, '', '', rp(total)]] : undefined,
    showFoot: 'lastPage',
    showHead: 'everyPage',
    styles: { font: 'times', fontSize: 9.5, textColor: [0, 0, 0], lineColor: [120, 120, 120], lineWidth: 0.5, cellPadding: 4, valign: 'middle' },
    headStyles: { fillColor: [46, 99, 62], textColor: [255, 255, 255], fontStyle: 'bold', halign: 'center', fontSize: 10 },
    footStyles: { fillColor: [232, 242, 234], textColor: [0, 0, 0], fontStyle: 'bold' },
    columnStyles: {
      0: { halign: 'center', cellWidth: 24 },
      1: { cellWidth: 112, fontStyle: 'bold' },
      2: { cellWidth: 72 },
      4: { halign: 'right', cellWidth: 72, fontStyle: 'bold', textColor: [170, 20, 20] },
    },
    didParseCell: h => {
      if (h.section === 'head') h.cell.styles.halign = 'center';
      if (h.section === 'foot' && h.column.index === 4) {
        h.cell.styles.halign = 'right';
        h.cell.styles.textColor = [170, 20, 20];
      }
    },
  });

  // Penutup
  y = (doc as any).lastAutoTable.finalY + 20;
  if (y + 150 > pageH - 40) {
    doc.addPage();
    y = 60;
  }
  doc.setFont('times', 'normal');
  doc.setFontSize(11);
  const penutup = doc.splitTextToSize(
    'Kepada santri dan wali santri yang namanya tercantum di atas dimohon untuk segera menyelesaikan tunggakan melalui bendahara pesantren. Apabila pembayaran telah dilakukan, mohon konfirmasi kepada bendahara. Wali santri juga dapat memeriksa rincian tagihan melalui halaman Cek Tagihan. Atas perhatian dan kerja samanya, kami ucapkan terima kasih.',
    W
  );
  doc.text(penutup, L, y, { align: 'justify', maxWidth: W });
  y += penutup.length * 14 + 22;

  const cxKiri = 180;
  const cxKanan = 415;
  doc.text(`${KOP.tempat}, ${tglStr}`, cxKanan, y, { align: 'center' });
  doc.text('Mengetahui,', cxKiri, y + 17, { align: 'center' });
  doc.text('Hormat kami,', cxKanan, y + 17, { align: 'center' });
  doc.setFont('times', 'bold');
  doc.text(PENANDATANGAN.kiri.jabatan, cxKiri, y + 31, { align: 'center' });
  doc.text(PENANDATANGAN.kanan.jabatan, cxKanan, y + 31, { align: 'center' });
  doc.text(PENANDATANGAN.kiri.nama, cxKiri, y + 95, { align: 'center' });
  garisBawah(doc, PENANDATANGAN.kiri.nama, cxKiri, y + 95);
  doc.text(PENANDATANGAN.kanan.nama, cxKanan, y + 95, { align: 'center' });
  garisBawah(doc, PENANDATANGAN.kanan.nama, cxKanan, y + 95);

  const n = doc.getNumberOfPages();
  for (let i = 1; i <= n; i++) {
    doc.setPage(i);
    doc.setFont('times', 'italic');
    doc.setFontSize(9);
    doc.setTextColor(110, 110, 110);
    doc.text(`Pengumuman Tunggakan Santri • ${opts.labelKelas} • Halaman ${i} dari ${n}`, pageW / 2, pageH - 24, { align: 'center' });
    doc.setTextColor(0, 0, 0);
  }
  return doc;
}

export async function downloadPengumuman(list: SantriTunggakan[], labelKelas: string) {
  const doc = await buatPdfPengumuman(list, { labelKelas });
  doc.save(namaFile('Pengumuman_Tunggakan', labelKelas, '.pdf'));
}
