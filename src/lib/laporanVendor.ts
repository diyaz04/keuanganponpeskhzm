import jsPDF from 'jspdf';
import autoTable from 'jspdf-autotable';
import * as XLSX from 'xlsx';
import { supabase } from '@/lib/supabase';
import { gambarKop, muatLogoKop, garisBawah, KOP, PENANDATANGAN } from '@/lib/suratTunggakan';
import {
  hitungTagihan, formatDaftarBulan, perKomponen, TAGIHAN_MULAI,
  type KategoriRutin, type PembayaranPeriode,
} from '@/lib/tunggakan';

const PAGE_SIZE = 1000;
const NAMA_BULAN = [
  'Januari', 'Februari', 'Maret', 'April', 'Mei', 'Juni',
  'Juli', 'Agustus', 'September', 'Oktober', 'November', 'Desember',
];
const rp = (n: number) => `Rp ${Math.round(n).toLocaleString('id-ID')}`;

export interface PilihanVendor {
  kategori_id: string;
  kategori_nama: string;
  vendor: string;
}

export interface SantriVendorInput {
  nama: string;
  kelas: string | null;
  status: 'aktif' | 'keluar';
  jenis?: string | null;
  kategori_bebas?: string[] | null;
  tanggal_masuk: string | null;
  tanggal_keluar: string | null;
  pembayaran: PembayaranPeriode[];
}

export interface BarisLaporanVendor {
  nama: string;
  kelas: string;
  keluar: boolean;
  tagihan: number;
  dibayar: number;
  tunggakan: number;
  lunas: boolean;
  bulanBelumLunas: string;
}

export interface LaporanVendor {
  kategori: string;
  vendor: string;
  periode: string;
  bulan: number;
  tahun: number;
  baris: BarisLaporanVendor[];
  jumlahSantri: number;
  jumlahLunas: number;
  jumlahBelum: number;
  totalTagihan: number;
  totalDibayar: number;
  totalTunggakan: number;
}

/** Semua pasangan kategori–vendor dari master kategori (untuk dropdown). */
export async function fetchPilihanVendor(): Promise<PilihanVendor[]> {
  const { data, error } = await supabase
    .from('kategori_pembayaran')
    .select('id, nama, vendor_list')
    .eq('is_active', true)
    .not('vendor_list', 'is', null)
    .order('nama');
  if (error) throw error;
  const out: PilihanVendor[] = [];
  (data || []).forEach((k: any) => {
    if (Array.isArray(k.vendor_list)) {
      k.vendor_list
        .filter((v: unknown) => typeof v === 'string' && v.trim())
        .forEach((v: string) => out.push({ kategori_id: k.id, kategori_nama: k.nama, vendor: v }));
    }
  });
  return out;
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
 * Hitung baris laporan untuk satu kategori–vendor (fungsi murni, mudah dites).
 * Tunggakan kumulatif dari TAGIHAN_MULAI s.d. bulan/tahun yang dipilih.
 */
export function susunLaporanVendor(
  kategori: KategoriRutin,
  vendor: string,
  santri: SantriVendorInput[],
  bulan: number,
  tahun: number
): LaporanVendor {
  const sampai = new Date(tahun, bulan - 1, 15);
  const baris: BarisLaporanVendor[] = [];

  for (const s of santri) {
    const r = hitungTagihan([kategori], s.pembayaran, {
      tanggalMasuk: s.tanggal_masuk,
      tanggalKeluar: s.status === 'keluar' ? s.tanggal_keluar : null,
      sekarang: sampai,
      jenis: s.jenis,
      kategoriBebas: s.kategori_bebas,
    });
    // belum/tidak punya tagihan di periode ini (termasuk santri kalong untuk kategori non-listrik
    // dan santri yang dibebaskan dari kategori ini, mis. makan dari rumah)
    if (r.baris.length === 0) continue;
    const komp = perKomponen(r.baris)[0];
    baris.push({
      nama: s.nama,
      kelas: s.kelas || '-',
      keluar: s.status === 'keluar',
      tagihan: r.totalTagihan,
      dibayar: r.totalDibayar,
      tunggakan: r.totalTunggakan,
      lunas: r.totalTunggakan === 0,
      bulanBelumLunas: komp && komp.bulanKurang.length ? formatDaftarBulan(komp.bulanKurang) : '-',
    });
  }

  baris.sort((a, b) => a.kelas.localeCompare(b.kelas, 'id') || a.nama.localeCompare(b.nama, 'id'));

  const awal = `${NAMA_BULAN[TAGIHAN_MULAI.bulan - 1]} ${TAGIHAN_MULAI.tahun}`;
  const akhir = `${NAMA_BULAN[bulan - 1]} ${tahun}`;
  return {
    kategori: kategori.nama,
    vendor,
    periode: awal === akhir ? awal : `${awal} s.d. ${akhir}`,
    bulan,
    tahun,
    baris,
    jumlahSantri: baris.length,
    jumlahLunas: baris.filter(b => b.lunas).length,
    jumlahBelum: baris.filter(b => !b.lunas).length,
    totalTagihan: baris.reduce((s, b) => s + b.tagihan, 0),
    totalDibayar: baris.reduce((s, b) => s + b.dibayar, 0),
    totalTunggakan: baris.reduce((s, b) => s + b.tunggakan, 0),
  };
}

/** Ambil data dari database lalu susun laporan. */
export async function ambilLaporanVendor(pilihan: PilihanVendor, bulan: number, tahun: number): Promise<LaporanVendor> {
  const { data: kat, error: kErr } = await supabase
    .from('kategori_pembayaran')
    .select('*')
    .eq('id', pilihan.kategori_id)
    .single();
  if (kErr) throw kErr;

  const anggota = await fetchAllPages<any>((from, to) =>
    supabase
      .from('santri_vendor')
      .select('santri:santri_id(*, kelas_pengajian(nama))')
      .eq('kategori_id', pilihan.kategori_id)
      .eq('vendor', pilihan.vendor)
      .range(from, to) as any
  );
  const santriList = anggota.map(a => a.santri).filter(Boolean);
  const ids = new Set<string>(santriList.map((s: any) => s.id));

  const trx = await fetchAllPages<any>((from, to) =>
    supabase
      .from('transaksi_masuk')
      .select('santri_id, kategori_id, nominal, periode_bulan, periode_tahun')
      .eq('kategori_id', pilihan.kategori_id)
      .gte('periode_tahun', TAGIHAN_MULAI.tahun)
      .order('id')
      .range(from, to) as any
  );
  const bayarPerSantri = new Map<string, PembayaranPeriode[]>();
  trx.forEach(t => {
    if (!ids.has(t.santri_id)) return;
    const list = bayarPerSantri.get(t.santri_id) || [];
    list.push({ kategori_id: t.kategori_id, nominal: Number(t.nominal), periode_bulan: t.periode_bulan, periode_tahun: t.periode_tahun });
    bayarPerSantri.set(t.santri_id, list);
  });

  return susunLaporanVendor(
    { id: kat.id, nama: kat.nama, nominal_default: Number(kat.nominal_default), wajib_kalong: kat.wajib_kalong ?? null },
    pilihan.vendor,
    santriList.map((s: any) => ({
      nama: s.nama,
      kelas: s.kelas_pengajian?.nama ?? null,
      status: s.status,
      jenis: s.jenis ?? null,
      kategori_bebas: s.kategori_bebas ?? null,
      tanggal_masuk: s.tanggal_masuk,
      tanggal_keluar: s.tanggal_keluar,
      pembayaran: bayarPerSantri.get(s.id) || [],
    })),
    bulan,
    tahun
  );
}

const namaFile = (lap: LaporanVendor, ext: string) =>
  `Laporan_Vendor_${lap.vendor}_${lap.kategori}_${NAMA_BULAN[lap.bulan - 1]}_${lap.tahun}`
    .replace(/[\\/:*?"<>|]/g, '')
    .replace(/\s+/g, '_') + ext;

export function gambarCentang(doc: jsPDF, cx: number, cy: number) {
  doc.setDrawColor(22, 130, 60);
  doc.setLineWidth(1.8);
  doc.setLineCap('round' as any);
  doc.line(cx - 5, cy, cx - 1.5, cy + 3.8);
  doc.line(cx - 1.5, cy + 3.8, cx + 5.5, cy - 4.5);
  doc.setLineCap('butt' as any);
  doc.setDrawColor(0, 0, 0);
}

export async function buatPdfLaporanVendor(lap: LaporanVendor, opts: { tanggal?: Date } = {}): Promise<jsPDF> {
  const tanggal = opts.tanggal ?? new Date();
  const doc = new jsPDF({ unit: 'pt', format: 'a4' });
  const pageW = doc.internal.pageSize.getWidth();
  const pageH = doc.internal.pageSize.getHeight();
  const L = 62;
  const R = pageW - 62;
  const W = R - L;

  gambarKop(doc, await muatLogoKop());

  // Judul
  let y = 138;
  doc.setFont('times', 'bold');
  doc.setFontSize(13);
  doc.text('LAPORAN PEMBAYARAN SANTRI PER VENDOR', pageW / 2, y, { align: 'center' });
  y += 24;

  doc.setFontSize(11);
  const info: [string, string][] = [
    ['Kategori', lap.kategori],
    ['Vendor', lap.vendor],
    ['Periode', lap.periode],
  ];
  for (const [k, v] of info) {
    doc.setFont('times', 'normal');
    doc.text(k, L, y);
    doc.text(':', 125, y);
    doc.setFont('times', k === 'Vendor' ? 'bold' : 'normal');
    doc.text(v, 136, y);
    y += 14;
  }

  // Ringkasan
  autoTable(doc, {
    startY: y + 4,
    margin: { left: L, right: pageW - R },
    theme: 'grid',
    body: [
      ['Jumlah Santri', `${lap.jumlahSantri}`, 'Total Tagihan', rp(lap.totalTagihan)],
      ['Sudah Lunas', `${lap.jumlahLunas}`, 'Sudah Dibayar', rp(lap.totalDibayar)],
      ['Belum Lunas', `${lap.jumlahBelum}`, 'Total Tunggakan', rp(lap.totalTunggakan)],
    ],
    styles: { font: 'times', fontSize: 10.5, textColor: [0, 0, 0], lineColor: [150, 150, 150], lineWidth: 0.5, cellPadding: 4 },
    columnStyles: {
      0: { fillColor: [240, 245, 241], fontStyle: 'bold', cellWidth: 100 },
      1: { halign: 'center', cellWidth: 60 },
      2: { fillColor: [240, 245, 241], fontStyle: 'bold', cellWidth: 120 },
      3: { halign: 'right' },
    },
    didParseCell: h => {
      if (h.row.index === 2 && h.column.index === 3 && lap.totalTunggakan > 0) {
        h.cell.styles.textColor = [170, 20, 20];
        h.cell.styles.fontStyle = 'bold';
      }
    },
  });

  // Tabel santri
  y = (doc as any).lastAutoTable.finalY + 14;
  autoTable(doc, {
    startY: y,
    margin: { left: L, right: pageW - R, top: 50, bottom: 50 },
    theme: 'grid',
    head: [['No', 'Nama Santri', 'Kelas', 'Status', 'Tunggakan', 'Bulan Belum Lunas']],
    body: lap.baris.map((b, i) => [
      `${i + 1}`,
      b.keluar ? `${b.nama} (keluar)` : b.nama,
      b.kelas,
      b.lunas ? '' : 'Belum',
      b.lunas ? '-' : rp(b.tunggakan),
      b.lunas ? 'Lunas' : b.bulanBelumLunas,
    ]),
    foot: [['', 'TOTAL', '', `${lap.jumlahLunas} lunas`, rp(lap.totalTunggakan), '']],
    showFoot: 'lastPage',
    showHead: 'everyPage',
    styles: { font: 'times', fontSize: 10, textColor: [0, 0, 0], lineColor: [120, 120, 120], lineWidth: 0.5, cellPadding: 4, valign: 'middle' },
    headStyles: { fillColor: [46, 99, 62], textColor: [255, 255, 255], fontStyle: 'bold', halign: 'center' },
    footStyles: { fillColor: [232, 242, 234], textColor: [0, 0, 0], fontStyle: 'bold' },
    columnStyles: {
      0: { halign: 'center', cellWidth: 26 },
      1: { cellWidth: 130 },
      2: { cellWidth: 80 },
      3: { halign: 'center', cellWidth: 48 },
      4: { halign: 'right', cellWidth: 76 },
      5: { cellWidth: W - 26 - 130 - 80 - 48 - 76 },
    },
    didParseCell: h => {
      if (h.section === 'head') {
        h.cell.styles.halign = 'center';
        return;
      }
      if (h.section === 'foot') {
        if (h.column.index === 3) h.cell.styles.halign = 'center';
        if (h.column.index === 4) h.cell.styles.halign = 'right';
        return;
      }
      if (h.section !== 'body') return;
      const b = lap.baris[h.row.index];
      if (!b.lunas && (h.column.index === 3 || h.column.index === 4 || h.column.index === 5)) {
        h.cell.styles.textColor = [170, 20, 20];
        if (h.column.index !== 5) h.cell.styles.fontStyle = 'bold';
      }
      if (b.lunas && h.column.index === 5) h.cell.styles.textColor = [22, 130, 60];
    },
    didDrawCell: h => {
      if (h.section !== 'body' || h.column.index !== 3) return;
      if (lap.baris[h.row.index].lunas) gambarCentang(doc, h.cell.x + h.cell.width / 2, h.cell.y + h.cell.height / 2);
    },
  });

  if (lap.baris.length === 0) {
    y = (doc as any).lastAutoTable.finalY + 16;
    doc.setFont('times', 'italic');
    doc.setFontSize(10);
    doc.text('Belum ada santri yang terdaftar pada vendor ini.', L, y);
  }

  // Tanda tangan
  let d = (doc as any).lastAutoTable.finalY + 36;
  if (d + 100 > pageH - 40) {
    doc.addPage();
    d = 70;
  }
  const cxKiri = 180;
  const cxKanan = 415;
  const tglStr = new Intl.DateTimeFormat('id-ID', { dateStyle: 'long' }).format(tanggal);
  doc.setFont('times', 'normal');
  doc.setFontSize(11);
  doc.text(`${KOP.tempat}, ${tglStr}`, cxKanan, d, { align: 'center' });
  doc.text('Mengetahui,', cxKiri, d + 17, { align: 'center' });
  doc.text('Dibuat oleh,', cxKanan, d + 17, { align: 'center' });
  doc.setFont('times', 'bold');
  doc.text(PENANDATANGAN.kiri.jabatan, cxKiri, d + 31, { align: 'center' });
  doc.text(PENANDATANGAN.kanan.jabatan, cxKanan, d + 31, { align: 'center' });
  doc.text(PENANDATANGAN.kiri.nama, cxKiri, d + 95, { align: 'center' });
  garisBawah(doc, PENANDATANGAN.kiri.nama, cxKiri, d + 95);
  doc.text(PENANDATANGAN.kanan.nama, cxKanan, d + 95, { align: 'center' });
  garisBawah(doc, PENANDATANGAN.kanan.nama, cxKanan, d + 95);

  // Nomor halaman
  const total = doc.getNumberOfPages();
  for (let i = 1; i <= total; i++) {
    doc.setPage(i);
    doc.setFont('times', 'italic');
    doc.setFontSize(9);
    doc.setTextColor(110, 110, 110);
    doc.text(`Laporan Vendor ${lap.vendor} — ${lap.kategori} • Halaman ${i} dari ${total}`, pageW / 2, pageH - 24, { align: 'center' });
    doc.setTextColor(0, 0, 0);
  }

  return doc;
}

export async function downloadPdfLaporanVendor(lap: LaporanVendor) {
  const doc = await buatPdfLaporanVendor(lap);
  doc.save(namaFile(lap, '.pdf'));
}

export function downloadExcelLaporanVendor(lap: LaporanVendor) {
  const header: (string | number)[][] = [
    ['LAPORAN PEMBAYARAN SANTRI PER VENDOR - PESANTREN KHZM'],
    ['Kategori', lap.kategori],
    ['Vendor', lap.vendor],
    ['Periode', lap.periode],
    [],
    ['No', 'Nama Santri', 'Kelas', 'Status', 'Tagihan (Rp)', 'Sudah Dibayar (Rp)', 'Tunggakan (Rp)', 'Bulan Belum Lunas'],
  ];
  const body = lap.baris.map((b, i) => [
    i + 1,
    b.keluar ? `${b.nama} (keluar)` : b.nama,
    b.kelas,
    b.lunas ? '✓ Lunas' : 'Belum Lunas',
    b.tagihan,
    b.dibayar,
    b.tunggakan,
    b.lunas ? '-' : b.bulanBelumLunas,
  ]);
  const footer = [
    [],
    ['', 'TOTAL', '', `${lap.jumlahLunas} lunas / ${lap.jumlahBelum} belum`, lap.totalTagihan, lap.totalDibayar, lap.totalTunggakan, ''],
  ];
  const ws = XLSX.utils.aoa_to_sheet([...header, ...body, ...footer]);
  ws['!cols'] = [6, 32, 18, 14, 16, 18, 16, 44].map(wch => ({ wch }));
  const range = XLSX.utils.decode_range(ws['!ref'] || 'A1');
  for (let r = header.length; r <= range.e.r; r++) {
    for (const c of [4, 5, 6]) {
      const cell = ws[XLSX.utils.encode_cell({ r, c })];
      if (cell && cell.t === 'n') cell.z = '#,##0';
    }
  }
  const wb = XLSX.utils.book_new();
  XLSX.utils.book_append_sheet(wb, ws, 'Laporan Vendor');
  XLSX.writeFile(wb, namaFile(lap, '.xlsx'));
}
