-- ============================================================
-- KİŞİSEL VERİ ŞİFRELEME — TAMAMLAMA (yalnızca doldurma betiği bittikten SONRA)
-- scripts/kisisel-veri-sifrele.mts --kontrol "düz metin kalmadı" dedikten sonra çalıştırın.
-- 1) Bundan sonra bu kolonlara düz metin yazılamaz (CHECK).
-- 2) Eski düz metin T.C. kısıtları kaldırılır (benzersizlik tc_bidx ile).
-- 3) Denetim günlüğündeki eski kayıtlardan öğrenci / personel adları silinir.
-- Not: Eski satır sürümleri ve Supabase yedekleri (PITR / günlük yedek) saklama süresi dolana kadar düz metin içerir.
-- ============================================================

DO $$
DECLARE
  t TEXT; k TEXT;
  kapsam JSONB := '{
    "ogrenciler": ["ad","soyad","tc","anne_adi","anne_tel","anne_tc","anne_meslek","baba_adi","baba_tel","baba_tc","baba_meslek","veli_ad","veli_eposta","ucretsiz_nedeni","ogretmen"],
    "personel": ["ad","tc","iban","email","sgk_no"],
    "siniflar": ["ogretmen"],
    "tahsilat": ["aciklama"], "tahsilat_kayitlari": ["aciklama"], "tahsilat_taksit_planlari": ["aciklama"],
    "isletme_defteri": ["aciklama"], "hesap_hareketleri": ["aciklama"], "giderler": ["aciklama"]
  }';
BEGIN
  FOR t IN SELECT jsonb_object_keys(kapsam) LOOP
    FOR k IN SELECT jsonb_array_elements_text(kapsam -> t) LOOP
      IF EXISTS (SELECT 1 FROM information_schema.columns WHERE table_schema = 'public' AND table_name = t AND column_name = k)
         AND NOT EXISTS (SELECT 1 FROM pg_constraint WHERE conname = format('%s_%s_sifreli', t, k)) THEN
        EXECUTE format('ALTER TABLE public.%I ADD CONSTRAINT %I CHECK (%I IS NULL OR %I = '''' OR %I LIKE ''enc:v1:%%'')',
          t, format('%s_%s_sifreli', t, k), k, k, k);
      END IF;
    END LOOP;
  END LOOP;
END $$;

ALTER TABLE public.ogrenciler DROP CONSTRAINT IF EXISTS ogrenciler_tc_okul_unique;
ALTER TABLE public.personel   DROP CONSTRAINT IF EXISTS personel_tc_okul_gorev_unique;

-- Denetim günlüğü: adlar yazılan eski kayıtlarda açıklama kayıt numarasına indirgenir
UPDATE public.audit_log
   SET aciklama = format('[%s] kayıt #%s (kişisel bilgi kaldırıldı)', islem, COALESCE(kayit_id::text, '?'))
 WHERE tablo IN ('ogrenciler', 'personel', 'tahsilat')
   AND aciklama NOT LIKE '%kişisel bilgi kaldırıldı%'
   AND aciklama !~ '^(Öğrenci|Okul öğrencisi|Personel|Yeni öğrenci|Yeni personel) ?#?'
   AND aciklama !~ 'toplu içe aktarıldı';

NOTIFY pgrst, 'reload schema';
SELECT 'Şifreleme tamamlandı: düz metin yazımı engellendi, eski T.C. kısıtları ve günlükteki adlar kaldırıldı' AS mesaj;
