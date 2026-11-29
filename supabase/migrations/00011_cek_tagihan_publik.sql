-- ==========================================
-- Cek Tagihan Publik (untuk wali santri, tanpa login)
-- ==========================================
-- Tabel santri / transaksi dikunci RLS hanya untuk staff. Fungsi ini menjadi
-- satu-satunya pintu baca untuk publik dan HANYA mengembalikan data yang
-- dibutuhkan untuk menghitung tagihan, untuk santri AKTIF yang namanya
-- cocok PERSIS (tidak peka huruf besar/kecil & spasi berlebih).
--
-- SEMENTARA: pencocokan hanya pakai nama. Nanti ganti/tambah verifikasi
-- (mis. tanggal lahir) dengan menambah parameter di fungsi ini.

CREATE OR REPLACE FUNCTION public.cek_tagihan_publik(p_nama TEXT)
RETURNS JSONB
LANGUAGE plpgsql
STABLE
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
    v_nama TEXT := lower(regexp_replace(btrim(coalesce(p_nama, '')), '\s+', ' ', 'g'));
BEGIN
    IF length(v_nama) < 3 THEN
        RETURN jsonb_build_object('santri', '[]'::jsonb, 'kategori', '[]'::jsonb);
    END IF;

    RETURN jsonb_build_object(
        'kategori', COALESCE((
            SELECT jsonb_agg(jsonb_build_object(
                'id', kp.id,
                'nama', kp.nama,
                'nominal_default', kp.nominal_default
            ) ORDER BY kp.nama)
            FROM kategori_pembayaran kp
            WHERE kp.is_active = true AND kp.tipe = 'rutin'
        ), '[]'::jsonb),
        'santri', COALESCE((
            SELECT jsonb_agg(jsonb_build_object(
                'kode', upper(left(replace(s.id::text, '-', ''), 6)),
                'nama', s.nama,
                'kelas', k.nama,
                'tanggal_masuk', s.tanggal_masuk,
                'saldo_tabungan', COALESCE((
                    SELECT SUM(CASE WHEN tm.tipe = 'setor' THEN tm.nominal ELSE -tm.nominal END)
                    FROM tabungan_mutasi tm
                    WHERE tm.santri_id = s.id
                ), 0),
                'pembayaran', COALESCE((
                    SELECT jsonb_agg(jsonb_build_object(
                        'kategori_id', t.kategori_id,
                        'nominal', t.nominal,
                        'periode_bulan', t.periode_bulan,
                        'periode_tahun', t.periode_tahun
                    ))
                    FROM transaksi_masuk t
                    JOIN kategori_pembayaran kp2 ON kp2.id = t.kategori_id
                    WHERE t.santri_id = s.id
                      AND kp2.tipe = 'rutin'
                      AND t.periode_tahun IS NOT NULL
                      AND t.periode_tahun >= 2026
                ), '[]'::jsonb)
            ) ORDER BY s.nama)
            FROM santri s
            LEFT JOIN kelas_pengajian k ON k.id = s.kelas_id
            WHERE s.status = 'aktif'
              AND lower(regexp_replace(btrim(s.nama), '\s+', ' ', 'g')) = v_nama
        ), '[]'::jsonb)
    );
END;
$$;

REVOKE ALL ON FUNCTION public.cek_tagihan_publik(TEXT) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION public.cek_tagihan_publik(TEXT) TO anon, authenticated;
