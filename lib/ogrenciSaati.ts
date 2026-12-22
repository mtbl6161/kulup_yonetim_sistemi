// Öğrencinin kendine özel saati (ogrenciler.gunluk_saat) adına rağmen AYLIK TOPLAM saattir:
// aidat = bu saat × saat ücreti. Excel'den yanlışlıkla günlük saat (ör. 2) girilirse aidat birkaç saatlik çıkar.
export const OZEL_SAAT_KOLONU = 'Aylık Toplam Ders Saati (boş: otomatik)'
/** Eski şablondaki yanıltıcı başlık; eldeki dosyalar okunabilsin diye tanınır */
export const ESKI_SAAT_KOLONU = 'Günlük Ders Saati Limiti'
/** Bir günde yapılabilecek en çok etkinlik saati (tatil dönemi, yönerge md. 6). Bu değer ve altı günlük saat sayılır. */
const GUNLUK_SINIR = 10

export function ozelSaatOku(satir: Record<string, string>): { saat?: number; hata?: string } {
  const metin = (satir[OZEL_SAAT_KOLONU] || satir[ESKI_SAAT_KOLONU] || '').trim()
  if (!metin) return {}
  const saat = Number(metin.replace(',', '.'))
  if (!Number.isFinite(saat) || saat < 0) return { hata: `Aylık ders saati sayı olmalı ("${metin}")` }
  if (saat === 0) return {}
  if (saat <= GUNLUK_SINIR) return { hata: `Ders saati ${metin} günlük saate benziyor. Ayın toplam saatini yazın ya da boş bırakın; boşsa Ayarlar'daki günlük saatten hesaplanır.` }
  return { saat: Math.round(saat) }
}
