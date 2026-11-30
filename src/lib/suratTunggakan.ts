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
  /** Nomor urut surat (untuk generate massal): 001, 002, ... Jika kosong pakai kode santri. */
  nomorUrut?: number;
}

export interface AsetSurat {
  logo: string;
  ttdRois: string;
  ttdBendahara: string;
  stempel: string;
}

/** Muat logo, tanda tangan Rois 'Am & Bendahara, dan stempel (data URL). */
export async function muatAsetSurat(): Promise<AsetSurat> {
  const [logo, ttdRois, ttdBendahara, stempel] = await Promise.all([
    keDataUrl(logoUrl),
    TAMPILKAN_TTD ? keDataUrl(ttdRoisUrl) : Promise.resolve(''),
    TAMPILKAN_TTD ? keDataUrl(ttdBendaharaUrl) : Promise.resolve(''),
    TAMPILKAN_TTD ? keDataUrl(stempelUrl) : Promise.resolve(''),
  ]);
  return { logo, ttdRois, ttdBendahara, stempel };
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
export function gambarKop(doc: jsPDF, logoDataUrl: string | null) {
  const pageW = doc.internal.pageSize.getWidth();
  const L = 62;
  const R = pageW - 62;
  const pusatKop = 333;
  doc.setTextColor(0, 0, 0);
  doc.setDrawColor(0, 0, 0);
  // alias tetap -> gambar hanya disisipkan sekali walau dipakai di banyak halaman
  if (logoDataUrl) doc.addImage(logoDataUrl, 'PNG', L, 40, 59.5, 59.5, 'kop-logo', 'FAST');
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

/** Jarak-jarak tata letak; mode padat dipakai bila surat tidak muat satu halaman. */
const JARAK = {
  normal: { meta: 14, setelahMeta: 8, kepada: 15, baris: 14, salam: 24, setelahSalam: 21, paragraf: 14.5, sebelumId: 6, sebelumTabel: 7, tabelAtas: 8, pad: 6, fontNama: 11, barisSub: 10.5, setelahTabel: 18, judulInfo: 9, setelahInfo: 20, sebelumSalam2: 6, ttd: 22 },
  padat: { meta: 12.5, setelahMeta: 4, kepada: 13, baris: 12.5, salam: 16, setelahSalam: 16, paragraf: 13.2, sebelumId: 3, sebelumTabel: 4, tabelAtas: 6, pad: 4, fontNama: 10.5, barisSub: 9.5, setelahTabel: 12, judulInfo: 7, setelahInfo: 12, sebelumSalam2: 4, ttd: 16 },
};
const TINGGI_TTD = 115;

/**
 * Gambar satu surat tunggakan pada halaman aktif dokumen.
 * Mengembalikan posisi y akhir yang dibutuhkan (untuk mengukur muat/tidaknya).
 * Jika opts.ukur = true, gambar tidak disisipkan dan tanda tangan tidak digambar.
 */
function gambarSurat(doc: jsPDF, data: DataSurat, aset: AsetSurat | null, opts: { padat?: boolean; ukur?: boolean } = {}): number {
  const J = opts.padat ? JARAK.padat : JARAK.normal;
  const tanggal = data.tanggal ?? new Date();
  const pageW = doc.internal.pageSize.getWidth();
  const pageH = doc.internal.pageSize.getHeight();
  const L = 62;
  const R = pageW - 62;
  const W = R - L;

  gambarKop(doc, aset ? aset.logo : null);

  // ===== Nomor / Perihal =====
  const noDepan = data.nomorUrut ? String(data.nomorUrut).padStart(3, '0') : data.kode;
  const nomor = `${noDepan}/${KOP.kodeSurat}/${ROMAWI[tanggal.getMonth()]}/${tanggal.getFullYear()}`;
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
    y += J.meta;
  }

  // ===== Tujuan =====
  y += J.setelahMeta;
  doc.setFont('times', 'normal');
  doc.text('Kepada Yth.', L, y);
  y += J.kepada;
  doc.setFont('times', 'bold');
  doc.splitTextToSize(`Bapak/Ibu Wali Santri dari Ananda ${data.nama}`, W).forEach((t: string) => {
    doc.text(t, L, y);
    y += J.baris;
  });
  doc.setFont('times', 'normal');
  doc.text('di tempat', L, y);

  // ===== Salam =====
  y += J.salam;
  doc.setFont('times', 'bolditalic');
  const salam = "Assalamu'alaikum warahmatullahi wabarakatuh,";
  doc.text(salam, pageW / 2, y, { align: 'center' });
  garisBawah(doc, salam, pageW / 2, y);

  // ===== Pembuka =====
  const komponen = perKomponen(data.ringkasan.baris).filter(k => k.kurang > 0);
  const rentang = formatRentang(data.ringkasan.baris);
  y += J.setelahSalam;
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
    L, y, W, 11, J.paragraf
  );

  // ===== Identitas santri =====
  y += J.sebelumId;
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
    y += J.baris;
  }

  // ===== Tabel rincian =====
  y += J.sebelumTabel;
  doc.setFont('times', 'bold');
  doc.text('Rincian Tunggakan', L, y);

  const subBaris = (k: (typeof komponen)[number]) => [
    `(${rp(k.nominal)} × ${k.jumlahBulan} bulan)`,
    `Belum lunas: ${formatDaftarBulan(k.bulanKurang)}`,
  ];
  const lebarKomponen = 160;
  const pad = J.pad;

  const totalTagihan = komponen.reduce((s, k) => s + k.tagihan, 0);
  const totalDibayar = komponen.reduce((s, k) => s + k.dibayar, 0);
  const totalKurang = komponen.reduce((s, k) => s + k.kurang, 0);

  autoTable(doc, {
    startY: y + J.tabelAtas,
    margin: { left: L, right: pageW - R },
    theme: 'grid',
    head: [['Komponen', 'Tagihan', 'Sudah Dibayar', 'Tunggakan']],
    body: komponen.map(k => [k.nama, rp(k.tagihan), k.dibayar > 0 ? rp(k.dibayar) : '-', rp(k.kurang)]),
    foot: [['Total', rp(totalTagihan), totalDibayar > 0 ? rp(totalDibayar) : '-', rp(totalKurang)]],
    showFoot: 'lastPage',
    styles: {
      font: 'times',
      fontSize: J.fontNama,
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
      h.cell.styles.minCellHeight = pad * 2 + J.fontNama + 2 + sub.length * J.barisSub;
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
      doc.setFontSize(J.fontNama);
      doc.text(k.nama, tx, ty);
      doc.setFontSize(9);
      ty += J.fontNama + 1;
      sub.forEach((s, i) => {
        if (i > 0 && s.startsWith('Belum lunas')) doc.setTextColor(170, 20, 20);
        doc.text(s, tx, ty);
        ty += J.barisSub;
      });
      doc.setTextColor(0, 0, 0);
    },
  });

  y = (doc as any).lastAutoTable.finalY + J.setelahTabel;

  // ===== Info tabungan =====
  doc.setFont('times', 'bold');
  doc.setFontSize(11);
  doc.text('Informasi Saldo Tabungan / Simpanan Santri', L, y);
  y += J.judulInfo;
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
  const boxH = tulisParagraf(doc, segInfo, L + 8, boxTop + 15, W - 16, 11, J.paragraf, false) - boxTop - 4;
  doc.setFillColor(246, 246, 246);
  doc.setDrawColor(130, 130, 130);
  doc.setLineWidth(0.6);
  doc.rect(L, boxTop, W, boxH, 'FD');
  doc.setDrawColor(0, 0, 0);
  tulisParagraf(doc, segInfo, L + 8, boxTop + 15, W - 16, 11, J.paragraf);
  y = boxTop + boxH + J.setelahInfo;

  // ===== Penutup =====
  y = tulisParagraf(
    doc,
    [
      {
        t:
          'Kami mohon kesediaan Bapak/Ibu untuk dapat segera menyelesaikan tunggakan tersebut melalui bendahara pesantren. Apabila pembayaran telah dilakukan, mohon surat ini diabaikan dan konfirmasi kepada bendahara. Demikian surat pemberitahuan ini kami sampaikan. Atas perhatian dan kerja samanya, kami ucapkan terima kasih jazakumullahu khairan katsira.',
      },
    ],
    L, y, W, 11, J.paragraf
  );

  y += J.sebelumSalam2;
  doc.setFont('times', 'bolditalic');
  const salamPenutup = "Wassalamu'alaikum warahmatullahi wabarakatuh.";
  doc.text(salamPenutup, pageW / 2, y, { align: 'center' });
  garisBawah(doc, salamPenutup, pageW / 2, y);

  // ===== Tanda tangan =====
  let d = y + J.ttd; // baris tempat & tanggal
  if (opts.ukur) return d + TINGGI_TTD;
  if (d + TINGGI_TTD > pageH - 20) {
    doc.addPage();
    d = 60;
  }
  return gambarTandaTangan(doc, d, tanggal, aset);
}

/**
 * Blok tanda tangan resmi (halaman A4, satuan pt): tempat & tanggal,
 * "Mengetahui," Rois 'Am (kiri) dan Bendahara (kanan) beserta gambar
 * tanda tangan & stempel. d = baris tempat/tanggal. Mengembalikan y akhir.
 */
export function gambarTandaTangan(
  doc: jsPDF,
  d: number,
  tanggal: Date,
  aset: AsetSurat | null,
  opts: { labelKanan?: string } = {}
): number {
  const cxKiri = 180;
  const cxKanan = 415;
  const tglStr = new Intl.DateTimeFormat('id-ID', { dateStyle: 'long' }).format(tanggal);

  doc.setTextColor(0, 0, 0);
  doc.setFont('times', 'normal');
  doc.setFontSize(11);
  doc.text(`${KOP.tempat}, ${tglStr}`, cxKanan, d, { align: 'center' });
  doc.text('Mengetahui,', cxKiri, d + 17, { align: 'center' });
  doc.text(opts.labelKanan ?? 'Hormat kami,', cxKanan, d + 17, { align: 'center' });
  doc.setFont('times', 'bold');
  doc.text(PENANDATANGAN.kiri.jabatan, cxKiri, d + 31, { align: 'center' });
  doc.text(PENANDATANGAN.kanan.jabatan, cxKanan, d + 31, { align: 'center' });

  if (TAMPILKAN_TTD && aset) {
    const { ttdRois, ttdBendahara, stempel } = aset;
    doc.addImage(ttdRois, 'PNG', 148.9, d + 38, 62.3, 55.3, 'ttd-rois', 'FAST');
    doc.addImage(ttdBendahara, 'PNG', 371.3, d + 47.5, 119.1, 44.3, 'ttd-bendahara', 'FAST');
    doc.addImage(stempel, 'PNG', 326, d + 37.7, 65.2, 64.9, 'stempel', 'FAST');
  }

  doc.setFont('times', 'bold');
  doc.text(PENANDATANGAN.kiri.nama, cxKiri, d + 107, { align: 'center' });
  garisBawah(doc, PENANDATANGAN.kiri.nama, cxKiri, d + 107);
  doc.text(PENANDATANGAN.kanan.nama, cxKanan, d + 107, { align: 'center' });
  garisBawah(doc, PENANDATANGAN.kanan.nama, cxKanan, d + 107);
  return d + TINGGI_TTD;
}

/**
 * Tanda tangan Bendahara + stempel untuk dokumen kecil (satuan mm), mis. kwitansi.
 * cx = titik tengah kolom penerima; yLabel = baris "Bendahara Pesantren".
 */
export function gambarTtdBendaharaMm(doc: jsPDF, cx: number, yLabel: number, aset: AsetSurat | null, font = 'times') {
  // skala dari tata letak surat (pt) ke mm
  const mm = 25.4 / 72;
  if (TAMPILKAN_TTD && aset) {
    doc.addImage(aset.stempel, 'PNG', cx - 89 * mm, yLabel + 6.7 * mm, 65.2 * mm, 64.9 * mm, 'stempel', 'FAST');
    doc.addImage(aset.ttdBendahara, 'PNG', cx - 43.7 * mm, yLabel + 16.5 * mm, 119.1 * mm, 44.3 * mm, 'ttd-bendahara', 'FAST');
  }
  const yNama = yLabel + 76 * mm;
  doc.setFont(font, 'bold');
  doc.setFontSize(11);
  doc.setTextColor(0, 0, 0);
  doc.text(PENANDATANGAN.kanan.nama, cx, yNama, { align: 'center' });
  const w = doc.getTextWidth(PENANDATANGAN.kanan.nama);
  doc.setDrawColor(0, 0, 0);
  doc.setLineWidth(0.25);
  doc.line(cx - w / 2, yNama + 0.6, cx + w / 2, yNama + 0.6);
  return yNama;
}

/** Gambar surat; pakai mode padat bila mode normal tidak muat satu halaman. */
function gambarSuratMuat(doc: jsPDF, data: DataSurat, aset: AsetSurat) {
  const ukur = new jsPDF({ unit: 'pt', format: 'a4' });
  const batas = doc.internal.pageSize.getHeight() - 20;
  const padat = gambarSurat(ukur, data, null, { ukur: true }) > batas;
  gambarSurat(doc, data, aset, { padat });
}

export async function buatSuratTunggakan(data: DataSurat): Promise<jsPDF> {
  const doc = new jsPDF({ unit: 'pt', format: 'a4' });
  gambarSuratMuat(doc, data, await muatAsetSurat());
  return doc;
}

/**
 * Satu PDF berisi banyak surat (satu surat per halaman baru), nomor urut 001, 002, ...
 * onProgress dipanggil berkala agar UI bisa menampilkan kemajuan.
 */
export async function buatSuratTunggakanMassal(
  list: DataSurat[],
  onProgress?: (selesai: number, total: number) => void
): Promise<jsPDF> {
  const doc = new jsPDF({ unit: 'pt', format: 'a4' });
  const aset = await muatAsetSurat();
  for (let i = 0; i < list.length; i++) {
    if (i > 0) doc.addPage();
    gambarSuratMuat(doc, { ...list[i], nomorUrut: list[i].nomorUrut ?? i + 1 }, aset);
    if (i % 10 === 9) {
      onProgress?.(i + 1, list.length);
      await new Promise(r => setTimeout(r, 0)); // beri jeda agar browser tidak membeku
    }
  }
  onProgress?.(list.length, list.length);
  return doc;
}

export async function downloadSuratTunggakan(data: DataSurat) {
  const doc = await buatSuratTunggakan(data);
  const aman = data.nama.replace(/[\\/:*?"<>|]/g, '').replace(/\s+/g, '_');
  doc.save(`Surat_Tunggakan_${aman}.pdf`);
}
