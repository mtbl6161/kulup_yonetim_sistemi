-- ============================================================
-- ÖĞRENCİ VELİ BİLGİLERİ + KAYIT TARİHİ, PERSONEL İŞE GİRİŞ TARİHİ
-- Yeni Kayıt formu anne/baba bilgilerini ve kayıt tarihini saklar.
-- Personelin işe giriş / işten çıkış tarihleri SGK gün hesabında (MUHSGK) kullanılır:
-- ay içinde işe giren personelin günleri giriş gününden, ayrılanın günleri çıkış gününe kadar sayılır.
-- Supabase SQL Editor'da çalıştırın. Tekrar çalıştırmak zararsızdır.
-- ============================================================

-- Öğrenci: baba bilgileri, anne-baba T.C. ve meslek, kayıt tarihi
ALTER TABLE public.ogrenciler ADD COLUMN IF NOT EXISTS baba_adi     TEXT;
ALTER TABLE public.ogrenciler ADD COLUMN IF NOT EXISTS baba_tel     TEXT;
ALTER TABLE public.ogrenciler ADD COLUMN IF NOT EXISTS anne_tc      TEXT;
ALTER TABLE public.ogrenciler ADD COLUMN IF NOT EXISTS baba_tc      TEXT;
ALTER TABLE public.ogrenciler ADD COLUMN IF NOT EXISTS anne_meslek  TEXT;
ALTER TABLE public.ogrenciler ADD COLUMN IF NOT EXISTS baba_meslek  TEXT;
ALTER TABLE public.ogrenciler ADD COLUMN IF NOT EXISTS kayit_tarihi DATE;

-- Mevcut öğrencilerin kayıt tarihi, sisteme eklendikleri gün olsun
UPDATE public.ogrenciler SET kayit_tarihi = created_at::date
 WHERE kayit_tarihi IS NULL AND created_at IS NOT NULL;

-- Personel: işe giriş ve işten çıkış tarihleri (emekli olarak yeniden girişte giriş tarihi güncellenir;
-- çıkış tarihi önceki dönemde kalır, yalnızca o ayın gün hesabını etkiler)
ALTER TABLE public.personel ADD COLUMN IF NOT EXISTS ise_giris_tarihi DATE;
ALTER TABLE public.personel ADD COLUMN IF NOT EXISTS isten_cikis_tarihi DATE;

NOTIFY pgrst, 'reload schema';

SELECT 'Öğrenci veli bilgileri, kayıt tarihi, personel işe giriş ve işten çıkış tarihleri eklendi' AS mesaj;
