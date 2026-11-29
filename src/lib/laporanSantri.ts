import jsPDF from 'jspdf';
import autoTable from 'jspdf-autotable';
import * as XLSX from 'xlsx';
import { gambarKop, muatLogoKop, garisBawah, KOP, PENANDATANGAN } from '@/lib/suratTunggakan';
import { gambarCentang } from '@/lib/laporanVendor';
import { perKomponen, formatDaftarBulan, formatRentang, type RingkasanTagihan } from '@/lib/tunggakan';

const NAMA_BULAN = [
  'Januari', 'Februari', 'Maret', 'April', 'Mei', 'Juni',
  'Juli', 'Agustus', 'September', 'Oktober', 'November', 'Desember',
];
const rp = (n: number) => `Rp ${Math.round(n).toLocaleString('id-ID')}`;

export interface PembayaranSantri {
  tanggal_transaksi: string;
  jenis: string;
  periode_bulan: number | null;
  periode_tahun: number | null;
  nominal: number;
  catatan: string | null;
  petugas: string | null;
}

export interface DataLaporanSantri {
  nama: string;
  kelas?: string | null;
  kamar?: string | null;
  status: string;
  tanggal_masuk?: string | null;
  ringkasan: RingkasanTagihan;
  pembayaran: PembayaranSantri[];
  saldoTabungan: number;
}

const periodeTeks = (b: number | null, t: number | null) => (b ? `${NAMA_BULAN[b - 1]} ${t ?? ''}`.trim() : '-');
const urutPembayaran = (list: PembayaranSantri[]) =>
  [...list].sort((a, b) => a.tanggal_transaksi.localeCompare(b.tanggal_transaksi));
const namaFile = (d: DataLaporanSantri, ext: string) =>
  `Laporan_Santri_${d.nama}_${new Date().toISOString().split('T')[0]}`.replace(/[\\/:*?"<>|]/g, '').replace(/\s+/g, '_') + ext;

function judulBagian(doc: jsPDF, teks: string, x: number, y: number) {
  doc.setFont('times', 'bold');
  doc.setFontSize(11.5);
  doc.setTextColor(0, 0, 0);
  doc.text(teks, x, y);
}

/** Pastikan masih ada ruang `butuh` pt di halaman; jika tidak, pindah halaman. */
function ruang(doc: jsPDF, y: number, butuh: number) {
  if (y + butuh > doc.internal.pageSize.getHeight() - 50) {
    doc.addPage();
    return 60;
  }
  return y;
}

export async function buatPdfLaporanSantri(d: DataLaporanSantri, opts: { tanggal?: Date } = {}): Promise<jsPDF> {
  const tanggal = opts.tanggal ?? new Date();
  const doc = new jsPDF({ unit: 'pt', format: 'a4' });
  const pageW = doc.internal.pageSize.getWidth();
  const pageH = doc.internal.pageSize.getHeight();
  const L = 62;
  const R = pageW - 62;
  const W = R - L;
  const margin = { left: L, right: pageW - R, top: 50, bottom: 50 };
  const gaya = { font: 'times' as const, fontSize: 10, textColor: [0, 0, 0] as [number, number, number], lineColor: [120, 120, 120] as [number, number, number], lineWidth: 0.5, cellPadding: 4, valign: 'middle' as const };
  const kepala = { fillColor: [46, 99, 62] as [number, number, number], textColor: [255, 255, 255] as [number, number, number], fontStyle: 'bold' as const, halign: 'center' as const };
  const kaki = { fillColor: [232, 242, 234] as [number, number, number], textColor: [0, 0, 0] as [number, number, number], fontStyle: 'bold' as const };
  const merah: [number, number, number] = [170, 20, 20];
  const hijau: [number, number, number] = [22, 130, 60];

  gambarKop(doc, await muatLogoKop());

  // ===== Judul & identitas =====
  let y = 138;
  doc.setFont('times', 'bold');
  doc.setFontSize(13);
  doc.text('LAPORAN PEMBAYARAN & TUNGGAKAN SANTRI', pageW / 2, y, { align: 'center' });
  y += 24;

  const rentang = formatRentang(d.ringkasan.baris);
  const identitas: [string, string, boolean][] = [
    ['Nama Santri', d.nama, true],
    ['Kelas', d.kelas || '-', false],
    ['Kamar', d.kamar || '-', false],
    ['Status', d.status === 'aktif' ? 'Aktif' : 'Keluar', false],
    ['Periode Tagihan', rentang.jumlahBulan ? `${rentang.teks} (${rentang.jumlahBulan} bulan)` : '-', false],
  ];
  doc.setFontSize(11);
  for (const [k, v, bold] of identitas) {
    doc.setFont('times', 'normal');
    doc.text(k, L, y);
    doc.text(':', 150, y);
    doc.setFont('times', bold ? 'bold' : 'normal');
    doc.text(v, 160, y);
    y += 14;
  }

  // ===== Ringkasan =====
  const tunggak = d.ringkasan.totalTunggakan;
  autoTable(doc, {
    startY: y + 4,
    margin,
    theme: 'grid',
    body: [
      ['Total Tagihan', rp(d.ringkasan.totalTagihan), 'Total Tunggakan', rp(tunggak)],
      ['Sudah Dibayar', rp(d.ringkasan.totalDibayar), 'Saldo Tabungan*', rp(Math.max(0, d.saldoTabungan))],
    ],
    styles: { ...gaya, fontSize: 10.5 },
    columnStyles: {
      0: { fillColor: [240, 245, 241], fontStyle: 'bold', cellWidth: 105 },
      1: { halign: 'right', cellWidth: W / 2 - 105 },
      2: { fillColor: [240, 245, 241], fontStyle: 'bold', cellWidth: 115 },
      3: { halign: 'right' },
    },
    didParseCell: h => {
      if (h.row.index === 0 && h.column.index === 3) {
        h.cell.styles.fontStyle = 'bold';
        h.cell.styles.textColor = tunggak > 0 ? merah : hijau;
      }
    },
  });
  y = (doc as any).lastAutoTable.finalY + 11;
  doc.setFont('times', 'italic');
  doc.setFontSize(8.5);
  doc.setTextColor(90, 90, 90);
  doc.text('* Saldo tabungan hanya sebagai informasi dan tidak dialokasikan untuk pembayaran tunggakan.', L, y);
  doc.setTextColor(0, 0, 0);

  // ===== Rincian per komponen =====
  const komponen = perKomponen(d.ringkasan.baris);
  y = ruang(doc, y + 22, 80);
  judulBagian(doc, 'A. Rincian per Jenis Tagihan', L, y);
  autoTable(doc, {
    startY: y + 7,
    margin,
    theme: 'grid',
    head: [['Jenis Tagihan', 'Tagihan', 'Dibayar', 'Tunggakan', 'Bulan Belum Lunas']],
    body: komponen.map(k => [
      `${k.nama}\n(${rp(k.nominal)} × ${k.jumlahBulan} bln)`,
      rp(k.tagihan),
      rp(k.dibayar),
      k.kurang > 0 ? rp(k.kurang) : '-',
      k.kurang > 0 ? formatDaftarBulan(k.bulanKurang) : 'Lunas',
    ]),
    foot: [['Total', rp(d.ringkasan.totalTagihan), rp(d.ringkasan.totalDibayar), rp(tunggak), '']],
    showFoot: 'lastPage',
    styles: gaya,
    headStyles: kepala,
    footStyles: kaki,
    columnStyles: {
      0: { cellWidth: 120 },
      1: { halign: 'right', cellWidth: 72 },
      2: { halign: 'right', cellWidth: 72 },
      3: { halign: 'right', cellWidth: 72 },
    },
    didParseCell: h => {
      if (h.section === 'head') { h.cell.styles.halign = 'center'; return; }
      if (h.section === 'foot') { if (h.column.index >= 1 && h.column.index <= 3) h.cell.styles.halign = 'right'; return; }
      const k = komponen[h.row.index];
      if (h.column.index === 3 && k.kurang > 0) { h.cell.styles.textColor = merah; h.cell.styles.fontStyle = 'bold'; }
      if (h.column.index === 4) h.cell.styles.textColor = k.kurang > 0 ? merah : hijau;
    },
  });

  // ===== Status per bulan =====
  const urutBulan = [...d.ringkasan.baris].sort((a, b) => a.tahun - b.tahun || a.bulan - b.bulan || a.kategori_nama.localeCompare(b.kategori_nama));
  y = ruang(doc, (doc as any).lastAutoTable.finalY + 24, 80);
  judulBagian(doc, 'B. Status Pembayaran per Bulan', L, y);
  autoTable(doc, {
    startY: y + 7,
    margin,
    theme: 'grid',
    head: [['Bulan', 'Jenis Tagihan', 'Tagihan', 'Dibayar', 'Kurang', 'Status']],
    body: urutBulan.map(b => [
      `${NAMA_BULAN[b.bulan - 1]} ${b.tahun}`,
      b.kategori_nama,
      rp(b.tagihan),
      rp(Math.min(b.dibayar, b.tagihan)),
      b.kurang > 0 ? rp(b.kurang) : '-',
      b.status === 'lunas' ? '' : b.status === 'kurang' ? 'Kurang' : 'Belum',
    ]),
    showHead: 'everyPage',
    styles: gaya,
    headStyles: kepala,
    columnStyles: {
      0: { cellWidth: 82 },
      2: { halign: 'right', cellWidth: 68 },
      3: { halign: 'right', cellWidth: 68 },
      4: { halign: 'right', cellWidth: 68 },
      5: { halign: 'center', cellWidth: 50 },
    },
    didParseCell: h => {
      if (h.section === 'head') { h.cell.styles.halign = 'center'; return; }
      if (h.section !== 'body') return;
      const b = urutBulan[h.row.index];
      if (b.kurang > 0 && (h.column.index === 4 || h.column.index === 5)) {
        h.cell.styles.textColor = b.status === 'kurang' ? [180, 100, 0] : merah;
        h.cell.styles.fontStyle = 'bold';
      }
    },
    didDrawCell: h => {
      if (h.section === 'body' && h.column.index === 5 && urutBulan[h.row.index].status === 'lunas') {
        gambarCentang(doc, h.cell.x + h.cell.width / 2, h.cell.y + h.cell.height / 2);
      }
    },
  });

  // ===== Riwayat pembayaran =====
  const riwayat = urutPembayaran(d.pembayaran);
  const totalBayar = riwayat.reduce((s, p) => s + p.nominal, 0);
  y = ruang(doc, (doc as any).lastAutoTable.finalY + 24, 80);
  judulBagian(doc, 'C. Riwayat Pembayaran', L, y);
  autoTable(doc, {
    startY: y + 7,
    margin,
    theme: 'grid',
    head: [['No', 'Tanggal', 'Jenis Pembayaran', 'Periode', 'Nominal', 'Petugas']],
    body: riwayat.length
      ? riwayat.map((p, i) => [`${i + 1}`, p.tanggal_transaksi, p.catatan ? `${p.jenis}\n${p.catatan}` : p.jenis, periodeTeks(p.periode_bulan, p.periode_tahun), rp(p.nominal), p.petugas || '-'])
      : [['', '', 'Belum ada pembayaran', '', '', '']],
    foot: riwayat.length ? [['', '', 'Total', '', rp(totalBayar), '']] : undefined,
    showFoot: 'lastPage',
    showHead: 'everyPage',
    styles: gaya,
    headStyles: kepala,
    footStyles: kaki,
    columnStyles: {
      0: { halign: 'center', cellWidth: 26 },
      1: { cellWidth: 66 },
      3: { cellWidth: 82 },
      4: { halign: 'right', cellWidth: 72 },
      5: { cellWidth: 80 },
    },
    didParseCell: h => {
      if (h.section === 'head') h.cell.styles.halign = 'center';
      if (h.section === 'foot' && h.column.index === 4) h.cell.styles.halign = 'right';
    },
  });

  let akhirRiwayat = (doc as any).lastAutoTable.finalY;
  if (riwayat.length && totalBayar !== d.ringkasan.totalDibayar) {
    akhirRiwayat += 11;
    doc.setFont('times', 'italic');
    doc.setFontSize(8.5);
    doc.setTextColor(90, 90, 90);
    doc.splitTextToSize(
      'Catatan: total riwayat memuat semua pembayaran tercatat, termasuk untuk periode di luar perhitungan tagihan atau kelebihan bayar, sehingga dapat berbeda dari "Sudah Dibayar" pada ringkasan.',
      W
    ).forEach((line: string) => {
      doc.text(line, L, akhirRiwayat);
      akhirRiwayat += 10;
    });
    doc.setTextColor(0, 0, 0);
  }

  // ===== Tanda tangan =====
  let t = ruang(doc, akhirRiwayat + 34, 105);
  const cxKiri = 180;
  const cxKanan = 415;
  const tglStr = new Intl.DateTimeFormat('id-ID', { dateStyle: 'long' }).format(tanggal);
  doc.setFont('times', 'normal');
  doc.setFontSize(11);
  doc.text(`${KOP.tempat}, ${tglStr}`, cxKanan, t, { align: 'center' });
  doc.text('Mengetahui,', cxKiri, t + 17, { align: 'center' });
  doc.text('Dibuat oleh,', cxKanan, t + 17, { align: 'center' });
  doc.setFont('times', 'bold');
  doc.text(PENANDATANGAN.kiri.jabatan, cxKiri, t + 31, { align: 'center' });
  doc.text(PENANDATANGAN.kanan.jabatan, cxKanan, t + 31, { align: 'center' });
  doc.text(PENANDATANGAN.kiri.nama, cxKiri, t + 95, { align: 'center' });
  garisBawah(doc, PENANDATANGAN.kiri.nama, cxKiri, t + 95);
  doc.text(PENANDATANGAN.kanan.nama, cxKanan, t + 95, { align: 'center' });
  garisBawah(doc, PENANDATANGAN.kanan.nama, cxKanan, t + 95);

  // ===== Nomor halaman =====
  const total = doc.getNumberOfPages();
  for (let i = 1; i <= total; i++) {
    doc.setPage(i);
    doc.setFont('times', 'italic');
    doc.setFontSize(9);
    doc.setTextColor(110, 110, 110);
    doc.text(`Laporan Santri ${d.nama} • Halaman ${i} dari ${total}`, pageW / 2, pageH - 24, { align: 'center' });
    doc.setTextColor(0, 0, 0);
  }
  return doc;
}

export async function downloadPdfLaporanSantri(d: DataLaporanSantri) {
  const doc = await buatPdfLaporanSantri(d);
  doc.save(namaFile(d, '.pdf'));
}

function formatAngka(ws: XLSX.WorkSheet, cols: number[], fromRow: number) {
  const range = XLSX.utils.decode_range(ws['!ref'] || 'A1');
  for (let r = fromRow; r <= range.e.r; r++) {
    for (const c of cols) {
      const cell = ws[XLSX.utils.encode_cell({ r, c })];
      if (cell && cell.t === 'n') cell.z = '#,##0';
    }
  }
}

export function downloadExcelLaporanSantri(d: DataLaporanSantri) {
  const rentang = formatRentang(d.ringkasan.baris);
  const komponen = perKomponen(d.ringkasan.baris);

  // Sheet 1: Ringkasan + per jenis tagihan
  const ringkas: (string | number)[][] = [
    ['LAPORAN PEMBAYARAN & TUNGGAKAN SANTRI - PESANTREN KHZM'],
    [],
    ['Nama Santri', d.nama],
    ['Kelas', d.kelas || '-'],
    ['Kamar', d.kamar || '-'],
    ['Status', d.status === 'aktif' ? 'Aktif' : 'Keluar'],
    ['Periode Tagihan', rentang.jumlahBulan ? `${rentang.teks} (${rentang.jumlahBulan} bulan)` : '-'],
    ['Tanggal Cetak', new Date().toISOString().split('T')[0]],
    [],
    ['Total Tagihan', d.ringkasan.totalTagihan],
    ['Sudah Dibayar', d.ringkasan.totalDibayar],
    ['Total Tunggakan', d.ringkasan.totalTunggakan],
    ['Saldo Tabungan (info)', Math.max(0, d.saldoTabungan)],
    [],
    ['Jenis Tagihan', 'Nominal/Bulan', 'Jumlah Bulan', 'Tagihan', 'Dibayar', 'Tunggakan', 'Bulan Belum Lunas'],
    ...komponen.map(k => [k.nama, k.nominal, k.jumlahBulan, k.tagihan, k.dibayar, k.kurang, k.kurang > 0 ? formatDaftarBulan(k.bulanKurang) : 'Lunas']),
    ['TOTAL', '', '', d.ringkasan.totalTagihan, d.ringkasan.totalDibayar, d.ringkasan.totalTunggakan, ''],
  ];
  const ws1 = XLSX.utils.aoa_to_sheet(ringkas);
  ws1['!cols'] = [24, 18, 14, 16, 16, 16, 44].map(wch => ({ wch }));
  formatAngka(ws1, [1, 3, 4, 5], 9);

  // Sheet 2: Status per bulan
  const urutBulan = [...d.ringkasan.baris].sort((a, b) => a.tahun - b.tahun || a.bulan - b.bulan || a.kategori_nama.localeCompare(b.kategori_nama));
  const ws2 = XLSX.utils.aoa_to_sheet([
    ['Bulan', 'Jenis Tagihan', 'Tagihan', 'Dibayar', 'Kurang', 'Status'],
    ...urutBulan.map(b => [
      `${NAMA_BULAN[b.bulan - 1]} ${b.tahun}`,
      b.kategori_nama,
      b.tagihan,
      Math.min(b.dibayar, b.tagihan),
      b.kurang,
      b.status === 'lunas' ? '✓ Lunas' : b.status === 'kurang' ? 'Kurang' : 'Belum Bayar',
    ]),
  ]);
  ws2['!cols'] = [18, 28, 14, 14, 14, 14].map(wch => ({ wch }));
  formatAngka(ws2, [2, 3, 4], 1);

  // Sheet 3: Riwayat pembayaran
  const riwayat = urutPembayaran(d.pembayaran);
  const ws3 = XLSX.utils.aoa_to_sheet([
    ['No', 'Tanggal', 'Jenis Pembayaran', 'Periode', 'Nominal', 'Catatan', 'Petugas'],
    ...riwayat.map((p, i) => [i + 1, p.tanggal_transaksi, p.jenis, periodeTeks(p.periode_bulan, p.periode_tahun), p.nominal, p.catatan || '-', p.petugas || '-']),
    [],
    ['', '', 'TOTAL', '', riwayat.reduce((s, p) => s + p.nominal, 0), '', ''],
  ]);
  ws3['!cols'] = [6, 14, 28, 18, 16, 30, 22].map(wch => ({ wch }));
  formatAngka(ws3, [4], 1);

  const wb = XLSX.utils.book_new();
  XLSX.utils.book_append_sheet(wb, ws1, 'Ringkasan');
  XLSX.utils.book_append_sheet(wb, ws2, 'Status per Bulan');
  XLSX.utils.book_append_sheet(wb, ws3, 'Riwayat Pembayaran');
  XLSX.writeFile(wb, namaFile(d, '.xlsx'));
}
