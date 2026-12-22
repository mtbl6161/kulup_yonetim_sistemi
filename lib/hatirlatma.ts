
export type HatirlatmaTuru = 'baslamadi' | 'bitiyor'
export interface HatirlatmaOkulu { id: number; ad: string; odeme_durumu: string | null; lisans_bitis: string | null; created_at: string | null }

/** Kayıttan kaç gün sonra, hâlâ veri yoksa */
export const BASLAMADI_GUN = 2
/** Deneme bitişine kaç gün kala */
export const BITIYOR_GUN = 3

const gun = (d: Date | string) => new Date(d).toISOString().slice(0, 10)

/**
 * Bugün hangi hatırlatma gönderilir? Görev günde bir kez çalışır ve takvim günü karşılaştırılır:
 * her okul her türden en çok bir posta alır, gönderim kaydı için ayrı tablo gerekmez.
 */
export function bugunkuHatirlatma(okul: HatirlatmaOkulu, bugun: Date): HatirlatmaTuru | null {
  if (okul.odeme_durumu !== 'deneme') return null
  const kaydir = (n: number) => gun(new Date(bugun.getTime() + n * 86400000))
  if (okul.lisans_bitis && gun(okul.lisans_bitis) === kaydir(BITIYOR_GUN)) return 'bitiyor'
  if (okul.created_at && gun(okul.created_at) === kaydir(-BASLAMADI_GUN)) return 'baslamadi'
  return null
}

const P = 'margin:0 0 14px'
/** okulAdi önceden HTML'den kaçırılmış olmalı */
export function hatirlatmaPostasi(tur: HatirlatmaTuru, okulAdi: string, girisUrl: string): { subject: string; html: string } {
  const dugme = `<p style="${P}"><a href="${girisUrl}" style="display:inline-block;background:#2347D9;color:#fff;text-decoration:none;padding:12px 24px;border-radius:8px;font-weight:700">Panele giriş yap</a></p>`
  const govde = tur === 'baslamadi'
    ? `<p style="${P}"><strong>${okulAdi}</strong> için Klüp360 hesabınız hazır, ama henüz kayıt girilmemiş görünüyor.</p>
       <p style="${P}">Başlamak için üç adım yeterli: sınıflarınızı açın, öğrenci listenizi Excel’den yükleyin, personelinizi ekleyin.</p>${dugme}
       <p style="${P}">Takıldığınız bir yer varsa bu e-postayı yanıtlayın, kurulumu birlikte yapalım.</p>`
    : `<p style="${P}"><strong>${okulAdi}</strong> için ücretsiz denemenizin bitmesine ${BITIYOR_GUN} gün kaldı.</p>
       <p style="${P}">Kayıtlarınız silinmez. Süre dolduktan sonra da giriş yapıp verilerinizi Excel olarak indirebilirsiniz.</p>${dugme}
       <p style="${P}">Denemek için ek süreye ihtiyacınız varsa ya da eksik bulduğunuz bir şey olduysa bu e-postayı yanıtlamanız yeterli.</p>`
  return {
    subject: tur === 'baslamadi' ? 'Klüp360 kurulumunda yardımcı olalım mı?' : `Klüp360 denemenizin bitmesine ${BITIYOR_GUN} gün kaldı`,
    html: `<div style="font-family:Arial,sans-serif;max-width:560px;font-size:15px;line-height:1.6;color:#1f2937"><p style="${P}">Merhaba,</p>${govde}<p style="margin:0">Klüp360 Destek</p></div>`,
  }
}

