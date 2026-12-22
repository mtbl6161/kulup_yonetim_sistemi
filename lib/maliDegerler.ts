// Bordro ve ücret hesabında kullanılan resmî değerlerin TEK kaynağı. Yeni okul kaydı, Ayarlar varsayılanları,
// demo ve herkese açık hesaplama araçları buradan okur; değerleri başka dosyaya elle yazmayın.
//
// Her yıl başında (katsayı ayrıca Temmuz'da) Resmî Gazete'den güncellenir:
//   vergi dilimleri → Gelir Vergisi Genel Tebliği (ücret gelirleri tarifesi), 2026: 332 seri no.lu tebliğ
//   katsayı         → Hazine ve Maliye Bakanlığı mali ve sosyal haklar genelgesi
import type { Ayarlar, VergiDilimi } from './types'

export const MALI_YIL = 2026

export const GOSTERGE = 140
/** Memur aylık katsayısı: Temmuz–Aralık 2026 */
export const KATSAYI = 1.575512
export const ASGARI_UCRET = 33030

export const VERGI_DILIMLERI: VergiDilimi[] = [
  { ust: 190000, oran: 0.15 },
  { ust: 400000, oran: 0.20 },
  { ust: 1500000, oran: 0.27 },
  { ust: 5300000, oran: 0.35 },
  { ust: 99999999, oran: 0.40 },
]

export const KESINTI_ORANLARI = {
  sgk_kisi_pay: 0.14,
  sgk_issizlik_kisi: 0.01,
  sgk_kisa_vadeli: 0.0225,
  sgk_malulluk: 0.20,
  sgk_saglik: 0.125,
  sgk_issizlik_isveren: 0.03,
  damga_vergi_orani: 0.00759,
}

/** Dizi her çağrıda kopyalanır: bir ekrandaki düzenleme ortak listeyi değiştirmesin */
export const guncelDilimler = (): VergiDilimi[] => VERGI_DILIMLERI.map(d => ({ ...d }))

/** Okul ayarlarına yazılan güncel vergi ve kesinti değerleri */
export const guncelKesintiler = () => ({ ...KESINTI_ORANLARI, asgari_ucret: ASGARI_UCRET, vergi_dilimleri: guncelDilimler() })

/** Yönerge md. 14/1: ders saati ücretinin 1/6'sı ile 1/4'ü, beslenme varsa 1/3'ü */
export function saatUcretiSinirlari(gosterge = GOSTERGE, katsayi = KATSAYI) {
  const ders = gosterge * katsayi
  const k = (n: number) => Math.round(n * 100) / 100
  return { enAz: k(ders / 6), enCok: k(ders / 4), enCokYemekli: k(ders / 3) }
}

/**
 * Bordrosu hesaplanan yıla göre eskimiş görünen ayarlar (boş dizi: sorun yok).
 * Değerler okul ayarında yıl bilgisi olmadan durduğu için bilinen son yılın rakamlarıyla karşılaştırılır:
 *   aynı yıl    → bilinen değerin altındaki asgari ücret ya da farklı ilk dilim eskidir
 *   sonraki yıl → bilinen yılın rakamı hâlâ duruyorsa güncellenmemiştir
 */
export function eskimisDegerler(ayarlar: Pick<Ayarlar, 'asgari_ucret' | 'vergi_dilimleri'>, yil: number): string[] {
  if (yil < MALI_YIL) return []
  const asgari = Number(ayarlar.asgari_ucret) || 0
  const ilkDilim = Number(ayarlar.vergi_dilimleri?.[0]?.ust) || 0
  // Eski sürümün yeni okullara yazdığı hatalı ilk dilim; sonraki yıllarda da "güncellenmedi" sayılır
  const HATALI_ILK_DILIM = 220000
  const sorunlar: string[] = []
  if (yil === MALI_YIL ? asgari < ASGARI_UCRET : asgari <= ASGARI_UCRET) sorunlar.push('asgari ücret')
  if (yil === MALI_YIL ? ilkDilim !== VERGI_DILIMLERI[0].ust : ilkDilim <= VERGI_DILIMLERI[0].ust || ilkDilim === HATALI_ILK_DILIM) sorunlar.push('vergi dilimleri')
  return sorunlar
}
