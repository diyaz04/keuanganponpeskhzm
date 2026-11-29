import jsPDF from 'jspdf';
import autoTable from 'jspdf-autotable';
import logoUrl from '@/assets/surat/logo-surat.png';
import ttdRoisUrl from '@/assets/surat/ttd-rois.png';
import ttdBendaharaUrl from '@/assets/surat/ttd-bendahara.png';
import stempelUrl from '@/assets/surat/stempel.png';
import { perKomponen, formatDaftarBulan, formatRentang, type RingkasanTagihan } from '@/lib/tunggakan';

// ==== Identitas pesantren & penandatangan (ubah di sini bila berganti) ====
export const KOP = {
  lembaga: 'LEMBAGA PENDIDIKAN',
  nama: 'PONDOK PESANTREN KH ZUMRATUL MUTTAQIN',
  izin: 'Izin Operasional 500032061128     NSPP 510232061423',
  alamat: 'Alamat : Kp. Gunungpari No. 108 Desa Sukamenak Kec. Sukarame Kab. Tasikmalaya',
  kodeSurat: 'PP-KHZM',
  tempat: 'Gunung Pari',
};
export const PENANDATANGAN = {
  kiri: { jabatan: "Rois 'Am Pesantren", nama: 'Rido Nurependi' },
  kanan: { jabatan: 'Bendahara Pesantren', nama: 'Wildan Abdilah' },
};
/** Tampilkan gambar tanda tangan & stempel di surat. */
const TAMPILKAN_TTD = true;

export interface DataSurat {
  nama: string;
  kelas?: string | null;
  /** Kode unik pendek santri, dipakai di nomor surat. */
  kode: string;
  ringkasan: RingkasanTagihan;
  saldoTabungan: number;
  tanggal?: Date;
}

const ROMAWI = ['I', 'II', 'III', 'IV', 'V', 'VI', 'VII', 'VIII', 'IX', 'X', 'XI', 'XII'];
const rp = (n: number) => `Rp ${Math.round(n).toLocaleString('id-ID')}`;

// ---- Gambar ----
const cacheGambar = new Map<string, string>();
async function keDataUrl(url: string): Promise<string> {
  const hit = cacheGambar.get(url);
  if (hit) return hit;
  const blob = await (await fetch(url)).blob();
  const data = await new Promise<string>((resolve, reject) => {
    const r = new FileReader();
    r.onload = () => resolve(r.result as string);
    r.onerror = reject;
    r.readAsDataURL(blob);
  });
  cacheGambar.set(url, data);
  return data;
}

// ---- Teks kaya (campuran tebal/normal) rata kiri-kanan ----
type Seg = { t: string; b?: boolean };
type Piece = { t: string; b: boolean };

function tulisParagraf(
  doc: jsPDF, segs: Seg[], x: number, y: number, width: number, size: number, lineHeight: number, gambar = true
): number {
  // pecah jadi kata; satu kata bisa terdiri dari beberapa potongan gaya
  const words: Piece[][] = [];
  let cur: Piece[] = [];
  for (const s of segs) {
    for (const ch of s.t) {
      if (/\s/.test(ch)) {
        if (cur.length) words.push(cur);
        cur = [];
      } else {
        const last = cur[cur.length - 1];
        if (last && last.b === !!s.b) last.t += ch;
        else cur.push({ t: ch, b: !!s.b });
      }
    }
  }
  if (cur.length) words.push(cur);

  doc.setFontSize(size);
  const lebar = (w: Piece[]) =>
    w.reduce((sum, p) => {
      doc.setFont('times', p.b ? 'bold' : 'normal');
      return sum + doc.getTextWidth(p.t);
    }, 0);
  doc.setFont('times', 'normal');
  const spasi = doc.getTextWidth(' ');

  const lines: { words: Piece[][]; w: number }[] = [];
  let line: Piece[][] = [];
  let lw = 0;
  for (const w of words) {
    const ww = lebar(w);
    const tambah = line.length ? spasi + ww : ww;
    if (line.length && lw + tambah > width) {
      lines.push({ words: line, w: lw });
      line = [w];
      lw = ww;
    } else {
      line.push(w);
      lw += tambah;
    }
  }
  if (line.length) lines.push({ words: line, w: lw });

  if (!gambar) return y + lines.length * lineHeight;

  lines.forEach((ln, i) => {
    const terakhir = i === lines.length - 1;
    const isi = ln.words.reduce((s, w) => s + lebar(w), 0);
    const gap = !terakhir && ln.words.length > 1 ? (width - isi) / (ln.words.length - 1) : spasi;
    let cx = x;
    for (const w of ln.words) {
      for (const p of w) {
        doc.setFont('times', p.b ? 'bold' : 'normal');
        doc.text(p.t, cx, y);
        cx += doc.getTextWidth(p.t);
      }
      cx += gap;
    }
    y += lineHeight;
  });
  doc.setFont('times', 'normal');
  return y;
}

/** Kop surat resmi pesantren (logo, nama, izin, alamat, garis ganda). Tinggi kop sampai y=109pt. */
export function gambarKop(doc: jsPDF, logoDataUrl: string) {
  const pageW = doc.internal.pageSize.getWidth();
  const L = 62;
  const R = pageW - 62;
  const pusatKop = 333;
  doc.setTextColor(0, 0, 0);
  doc.setDrawColor(0, 0, 0);
  doc.addImage(logoDataUrl, 'PNG', L, 40, 59.5, 59.5, undefined, 'FAST');
  doc.setFont('times', 'normal');
  doc.setFontSize(12);
  doc.text(KOP.lembaga, pusatKop, 55, { align: 'center' });
  doc.setFont('times', 'bold');
  doc.setFontSize(15);
  doc.text(KOP.nama, pusatKop, 72, { align: 'center' });
  doc.setFont('times', 'normal');
  doc.setFontSize(10);
  doc.text(KOP.izin, pusatKop, 86, { align: 'center' });
  doc.text(KOP.alamat, pusatKop, 97, { align: 'center' });
  doc.setLineWidth(1.8);
  doc.line(L, 106, R, 106);
  doc.setLineWidth(0.6);
  doc.line(L, 109, R, 109);
}

/** Muat logo kop sebagai data URL. */
export const muatLogoKop = () => keDataUrl(logoUrl);

export function garisBawah(doc: jsPDF, text: string, cx: number, y: number) {
  const w = doc.getTextWidth(text);
  doc.setLineWidth(0.6);
  doc.line(cx - w / 2, y + 1.5, cx + w / 2, y + 1.5);
}

/** Huruf kecil untuk nama komponen di kalimat, kecuali singkatan (SPP). */
function namaKalimat(nama: string) {
  return nama
    .split(' ')
    .map(w => (w.length > 1 && w === w.toUpperCase() && /[A-Z]/.test(w) ? w : w.toLowerCase()))
    .join(' ');
}

function gabungDan(list: string[]) {
  if (list.length <= 1) return list.join('');
  return `${list.slice(0, -1).join(', ')} dan ${list[list.length - 1]}`;
}

export async function buatSuratTunggakan(data: DataSurat): Promise<jsPDF> {
  const tanggal = data.tanggal ?? new Date();
  const doc = new jsPDF({ unit: 'pt', format: 'a4' });
  const pageW = doc.internal.pageSize.getWidth();
  const pageH = doc.internal.pageSize.getHeight();
  const L = 62;
  const R = pageW - 62;
  const W = R - L;

  const [logo, ttdRois, ttdBendahara, stempel] = await Promise.all([
    keDataUrl(logoUrl),
    TAMPILKAN_TTD ? keDataUrl(ttdRoisUrl) : Promise.resolve(''),
    TAMPILKAN_TTD ? keDataUrl(ttdBendaharaUrl) : Promise.resolve(''),
    TAMPILKAN_TTD ? keDataUrl(stempelUrl) : Promise.resolve(''),
  ]);

  gambarKop(doc, logo);

  // ===== Nomor / Perihal =====
  const nomor = `${data.kode}/${KOP.kodeSurat}/${ROMAWI[tanggal.getMonth()]}/${tanggal.getFullYear()}`;
  doc.setFontSize(11);
  const meta: [string, string, boolean][] = [
    ['Nomor', nomor, false],
    ['Lampiran', '-', false],
    ['Perihal', 'Pemberitahuan Tunggakan Santri', true],
  ];
  let y = 138;
  for (const [label, val, bold] of meta) {
    doc.setFont('times', 'normal');
    doc.text(label, L, y);
    doc.text(':', 125, y);
    doc.setFont('times', bold ? 'bold' : 'normal');
    doc.text(val, 136, y);
    y += 14;
  }

  // ===== Tujuan =====
  y += 8;
  doc.setFont('times', 'normal');
  doc.text('Kepada Yth.', L, y);
  y += 15;
  doc.setFont('times', 'bold');
  doc.splitTextToSize(`Bapak/Ibu Wali Santri dari Ananda ${data.nama}`, W).forEach((t: string) => {
    doc.text(t, L, y);
    y += 14;
  });
  doc.setFont('times', 'normal');
  doc.text('di tempat', L, y);

  // ===== Salam =====
  y += 24;
  doc.setFont('times', 'bolditalic');
  const salam = "Assalamu'alaikum warahmatullahi wabarakatuh,";
  doc.text(salam, pageW / 2, y, { align: 'center' });
  garisBawah(doc, salam, pageW / 2, y);

  // ===== Pembuka =====
  const komponen = perKomponen(data.ringkasan.baris).filter(k => k.kurang > 0);
  const rentang = formatRentang(data.ringkasan.baris);
  y += 21;
  y = tulisParagraf(
    doc,
    [
      {
        t:
          'Dengan hormat, semoga Bapak/Ibu beserta keluarga senantiasa dalam lindungan Allah SWT. Melalui surat ini kami menyampaikan bahwa berdasarkan catatan administrasi pesantren, santri di bawah ini masih memiliki tunggakan pembayaran ',
      },
      { t: gabungDan(komponen.map(k => namaKalimat(k.nama))), b: true },
      { t: ` untuk periode ${rentang.teks} (${rentang.jumlahBulan} bulan).` },
    ],
    L, y, W, 11, 14.5
  );

  // ===== Identitas santri =====
  y += 6;
  const identitas: [string, string, boolean][] = [
    ['Nama Santri', data.nama, true],
    ['Kelas', data.kelas || '-', false],
  ];
  for (const [label, val, bold] of identitas) {
    doc.setFont('times', 'normal');
    doc.text(label, L, y);
    doc.text(':', 147, y);
    doc.setFont('times', bold ? 'bold' : 'normal');
    doc.text(val, 159, y);
    y += 14;
  }

  // ===== Tabel rincian =====
  y += 7;
  doc.setFont('times', 'bold');
  doc.text('Rincian Tunggakan', L, y);

  const subBaris = (k: (typeof komponen)[number]) => [
    `(${rp(k.nominal)} × ${k.jumlahBulan} bulan)`,
    `Belum lunas: ${formatDaftarBulan(k.bulanKurang)}`,
  ];
  const lebarKomponen = 160;
  const pad = 6;

  const totalTagihan = komponen.reduce((s, k) => s + k.tagihan, 0);
  const totalDibayar = komponen.reduce((s, k) => s + k.dibayar, 0);
  const totalKurang = komponen.reduce((s, k) => s + k.kurang, 0);

  autoTable(doc, {
    startY: y + 8,
    margin: { left: L, right: pageW - R },
    theme: 'grid',
    head: [['Komponen', 'Tagihan', 'Sudah Dibayar', 'Tunggakan']],
    body: komponen.map(k => [k.nama, rp(k.tagihan), k.dibayar > 0 ? rp(k.dibayar) : '-', rp(k.kurang)]),
    foot: [['Total', rp(totalTagihan), totalDibayar > 0 ? rp(totalDibayar) : '-', rp(totalKurang)]],
    showFoot: 'lastPage',
    styles: {
      font: 'times',
      fontSize: 11,
      textColor: [0, 0, 0],
      lineColor: [110, 110, 110],
      lineWidth: 0.6,
      cellPadding: pad,
      valign: 'middle',
    },
    headStyles: { fillColor: [46, 99, 62], textColor: [255, 255, 255], fontStyle: 'bold', halign: 'center' },
    footStyles: { fillColor: [232, 242, 234], textColor: [0, 0, 0], fontStyle: 'bold' },
    columnStyles: {
      0: { cellWidth: lebarKomponen },
      1: { halign: 'right' },
      2: { halign: 'right' },
      3: { halign: 'right' },
    },
    didParseCell: h => {
      if (h.column.index !== 0) {
        h.cell.styles.halign = h.section === 'head' ? 'center' : 'right';
        return;
      }
      if (h.section === 'head') h.cell.styles.halign = 'center';
      if (h.section !== 'body') return;
      const k = komponen[h.row.index];
      doc.setFont('times', 'normal');
      doc.setFontSize(9);
      const sub = subBaris(k).flatMap(s => doc.splitTextToSize(s, lebarKomponen - pad * 2) as string[]);
      h.cell.styles.minCellHeight = pad * 2 + 13 + sub.length * 10.5;
      (h.cell as any).__sub = sub;
      h.cell.text = [];
    },
    didDrawCell: h => {
      if (h.section !== 'body' || h.column.index !== 0) return;
      const k = komponen[h.row.index];
      const sub: string[] = (h.cell as any).__sub || [];
      const tx = h.cell.x + pad;
      let ty = h.cell.y + pad + 9;
      doc.setTextColor(0, 0, 0);
      doc.setFont('times', 'normal');
      doc.setFontSize(11);
      doc.text(k.nama, tx, ty);
      doc.setFontSize(9);
      ty += 12;
      sub.forEach((s, i) => {
        if (i > 0 && s.startsWith('Belum lunas')) doc.setTextColor(170, 20, 20);
        doc.text(s, tx, ty);
        ty += 10.5;
      });
      doc.setTextColor(0, 0, 0);
    },
  });

  y = (doc as any).lastAutoTable.finalY + 18;

  // ===== Info tabungan =====
  doc.setFont('times', 'bold');
  doc.setFontSize(11);
  doc.text('Informasi Saldo Tabungan / Simpanan Santri', L, y);
  y += 9;
  const boxTop = y;
  const segInfo: Seg[] = [
    { t: 'Saldo tabungan/simpanan Ananda saat ini sebesar ' },
    { t: rp(Math.max(0, data.saldoTabungan)), b: true },
    { t: '. Saldo tersebut dicantumkan ' },
    { t: 'hanya sebagai informasi', b: true },
    { t: ' bagi santri dan wali santri, ' },
    { t: 'tidak dialokasikan', b: true },
    { t: ' untuk pembayaran tunggakan.' },
  ];
  // ukur dulu tinggi teks, gambar kotak berlatar, baru tulis teksnya
  const boxH = tulisParagraf(doc, segInfo, L + 8, boxTop + 15, W - 16, 11, 14.5, false) - boxTop - 4;
  doc.setFillColor(246, 246, 246);
  doc.setDrawColor(130, 130, 130);
  doc.setLineWidth(0.6);
  doc.rect(L, boxTop, W, boxH, 'FD');
  doc.setDrawColor(0, 0, 0);
  tulisParagraf(doc, segInfo, L + 8, boxTop + 15, W - 16, 11, 14.5);
  y = boxTop + boxH + 20;

  // ===== Penutup =====
  y = tulisParagraf(
    doc,
    [
      {
        t:
          'Kami mohon kesediaan Bapak/Ibu untuk dapat segera menyelesaikan tunggakan tersebut melalui bendahara pesantren. Apabila pembayaran telah dilakukan, mohon surat ini diabaikan dan konfirmasi kepada bendahara. Demikian surat pemberitahuan ini kami sampaikan. Atas perhatian dan kerja samanya, kami ucapkan terima kasih jazakumullahu khairan katsira.',
      },
    ],
    L, y, W, 11, 14.5
  );

  y += 6;
  doc.setFont('times', 'bolditalic');
  const salamPenutup = "Wassalamu'alaikum warahmatullahi wabarakatuh.";
  doc.text(salamPenutup, pageW / 2, y, { align: 'center' });
  garisBawah(doc, salamPenutup, pageW / 2, y);

  // ===== Tanda tangan =====
  let d = y + 22; // baris tempat & tanggal
  if (d + 115 > pageH - 20) {
    doc.addPage();
    d = 60;
  }
  const cxKiri = 180;
  const cxKanan = 415;
  const tglStr = new Intl.DateTimeFormat('id-ID', { dateStyle: 'long' }).format(tanggal);

  doc.setFont('times', 'normal');
  doc.setFontSize(11);
  doc.text(`${KOP.tempat}, ${tglStr}`, cxKanan, d, { align: 'center' });
  doc.text('Mengetahui,', cxKiri, d + 17, { align: 'center' });
  doc.text('Hormat kami,', cxKanan, d + 17, { align: 'center' });
  doc.setFont('times', 'bold');
  doc.text(PENANDATANGAN.kiri.jabatan, cxKiri, d + 31, { align: 'center' });
  doc.text(PENANDATANGAN.kanan.jabatan, cxKanan, d + 31, { align: 'center' });

  if (TAMPILKAN_TTD) {
    doc.addImage(ttdRois, 'PNG', 148.9, d + 38, 62.3, 55.3, undefined, 'FAST');
    doc.addImage(ttdBendahara, 'PNG', 371.3, d + 47.5, 119.1, 44.3, undefined, 'FAST');
    doc.addImage(stempel, 'PNG', 326, d + 37.7, 65.2, 64.9, undefined, 'FAST');
  }

  doc.setFont('times', 'bold');
  doc.text(PENANDATANGAN.kiri.nama, cxKiri, d + 107, { align: 'center' });
  garisBawah(doc, PENANDATANGAN.kiri.nama, cxKiri, d + 107);
  doc.text(PENANDATANGAN.kanan.nama, cxKanan, d + 107, { align: 'center' });
  garisBawah(doc, PENANDATANGAN.kanan.nama, cxKanan, d + 107);

  return doc;
}

export async function downloadSuratTunggakan(data: DataSurat) {
  const doc = await buatSuratTunggakan(data);
  const aman = data.nama.replace(/[\\/:*?"<>|]/g, '').replace(/\s+/g, '_');
  doc.save(`Surat_Tunggakan_${aman}.pdf`);
}
