-- ==========================================
-- Vendor tetap per santri per kategori pembayaran
-- ==========================================
-- Contoh: santri A -> kategori "Uang Makan" -> vendor "Katering X".
-- Dipakai untuk laporan per vendor (daftar santri, lunas / tunggakan).

CREATE TABLE IF NOT EXISTS public.santri_vendor (
    id UUID DEFAULT uuid_generate_v4() PRIMARY KEY,
    santri_id UUID NOT NULL REFERENCES public.santri(id) ON DELETE CASCADE,
    kategori_id UUID NOT NULL REFERENCES public.kategori_pembayaran(id) ON DELETE CASCADE,
    vendor VARCHAR(100) NOT NULL,
    created_at TIMESTAMP WITH TIME ZONE DEFAULT timezone('utc'::text, now()) NOT NULL,
    UNIQUE (santri_id, kategori_id)
);

CREATE INDEX IF NOT EXISTS idx_santri_vendor_kategori_vendor
    ON public.santri_vendor (kategori_id, vendor);

ALTER TABLE public.santri_vendor ENABLE ROW LEVEL SECURITY;

-- Staff (admin & bendahara) boleh melihat dan mengatur vendor santri.
CREATE POLICY "Staff can view santri_vendor" ON public.santri_vendor
    FOR SELECT USING (public.is_staff());
CREATE POLICY "Staff can insert santri_vendor" ON public.santri_vendor
    FOR INSERT WITH CHECK (public.is_staff());
CREATE POLICY "Staff can update santri_vendor" ON public.santri_vendor
    FOR UPDATE USING (public.is_staff()) WITH CHECK (public.is_staff());
CREATE POLICY "Staff can delete santri_vendor" ON public.santri_vendor
    FOR DELETE USING (public.is_staff());

CREATE TRIGGER audit_santri_vendor
AFTER INSERT OR UPDATE OR DELETE ON public.santri_vendor
FOR EACH ROW EXECUTE FUNCTION public.record_audit_log();

-- Isi awal: ambil vendor dari transaksi TERAKHIR (yang memilih vendor) tiap
-- santri per kategori. Santri tanpa riwayat pembayaran dibiarkan kosong.
INSERT INTO public.santri_vendor (santri_id, kategori_id, vendor)
SELECT DISTINCT ON (t.santri_id, t.kategori_id)
       t.santri_id, t.kategori_id, btrim(t.vendor_terpilih)
FROM public.transaksi_masuk t
WHERE t.vendor_terpilih IS NOT NULL
  AND btrim(t.vendor_terpilih) <> ''
ORDER BY t.santri_id, t.kategori_id, t.tanggal_transaksi DESC, t.created_at DESC
ON CONFLICT (santri_id, kategori_id) DO NOTHING;
