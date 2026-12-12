-- ============================================================
-- KİŞİSEL VERİ ŞİFRELEME — ALTYAPI (docs/kisisel-veri-sifreleme.md)
-- 1) okul_anahtarlari: her okulun veri anahtarı, ana anahtarla (KISISEL_VERI_ANAHTARI, yalnız Vercel'de) sarılı.
--    Tarayıcı bu tabloyu hiç okuyamaz (RLS açık, politika yok); yalnız sunucu (service role) okur.
--    Okul silinince anahtarı da silinir: o okulun verisi tüm yedeklerde okunamaz hâle gelir.
-- 2) tc_bidx: T.C.'nin kör indeksi (HMAC). Şifreli T.C. ile arama ve benzersizlik bu kolondan yapılır.
-- Supabase SQL Editor'da çalıştırın. Tekrar çalıştırmak zararsızdır. Veriye dokunmaz.
-- Sıra: bu dosya → Vercel'e KISISEL_VERI_ANAHTARI → yeniden dağıtım → scripts/kisisel-veri-sifrele.mts (mevcut veriyi şifreler)
-- ============================================================

CREATE TABLE IF NOT EXISTS public.okul_anahtarlari (
  okul_id     INTEGER     NOT NULL REFERENCES public.okullar(id) ON DELETE CASCADE,
  surum       INTEGER     NOT NULL DEFAULT 1,
  sarili_dek  TEXT        NOT NULL,
  olusturma   TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  PRIMARY KEY (okul_id, surum)
);
ALTER TABLE public.okul_anahtarlari ENABLE ROW LEVEL SECURITY;
-- Bilerek hiç politika yok: anon ve authenticated roller okuyamaz, yazamaz
REVOKE ALL ON public.okul_anahtarlari FROM anon, authenticated;

-- T.C. kör indeksleri
ALTER TABLE public.ogrenciler ADD COLUMN IF NOT EXISTS tc_bidx TEXT;
ALTER TABLE public.personel   ADD COLUMN IF NOT EXISTS tc_bidx TEXT;

-- Benzersizlik artık kör indeks üzerinden (şifreli T.C. her seferinde farklı göründüğü için eski kısıt korumaz).
-- Eski (tc, okul_id) kısıtları geçiş bitene kadar kalır: henüz şifrelenmemiş satırları korumaya devam eder.
DO $$
BEGIN
  IF NOT EXISTS (SELECT 1 FROM pg_constraint WHERE conname = 'ogrenciler_tc_bidx_okul_unique') THEN
    ALTER TABLE public.ogrenciler ADD CONSTRAINT ogrenciler_tc_bidx_okul_unique UNIQUE (tc_bidx, okul_id);
  END IF;
  IF NOT EXISTS (SELECT 1 FROM pg_constraint WHERE conname = 'personel_tc_bidx_okul_gorev_unique') THEN
    ALTER TABLE public.personel ADD CONSTRAINT personel_tc_bidx_okul_gorev_unique UNIQUE (tc_bidx, okul_id, gorev);
  END IF;
END $$;

-- Denetçinin il içi "başka kulüpte de kayıtlı" kontrolü personel kör indeksiyle arar
CREATE INDEX IF NOT EXISTS idx_personel_tc_bidx ON public.personel (tc_bidx);

NOTIFY pgrst, 'reload schema';

SELECT 'Kişisel veri şifreleme altyapısı kuruldu (henüz hiçbir veri şifrelenmedi)' AS mesaj;
