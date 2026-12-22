import { describe, expect, it } from 'vitest'
import { ASGARI_UCRET, eskimisDegerler, guncelDilimler, saatUcretiSinirlari, VERGI_DILIMLERI } from './maliDegerler'
import { gelirVergisiHesapla } from './hesaplama'

const guncel = { asgari_ucret: ASGARI_UCRET, vergi_dilimleri: guncelDilimler() }
const eskiKayit = { asgari_ucret: 26005.5, vergi_dilimleri: [{ ust: 220000, oran: 0.15 }] }

describe('mali değerler', () => {
  it('güncel değerler kendi yılında uyarı vermez, eski kayıt varsayılanları verir', () => {
    expect(eskimisDegerler(guncel, 2026)).toEqual([])
    expect(eskimisDegerler(eskiKayit, 2026)).toEqual(['asgari ücret', 'vergi dilimleri'])
  })
  it('sonraki yılın bordrosunda güncellenmemiş değerleri yakalar, güncellenmişi geçirir', () => {
    expect(eskimisDegerler(guncel, 2027)).toEqual(['asgari ücret', 'vergi dilimleri'])
    expect(eskimisDegerler(eskiKayit, 2027)).toEqual(['asgari ücret', 'vergi dilimleri'])
    expect(eskimisDegerler({ asgari_ucret: 40000, vergi_dilimleri: [{ ust: 240000, oran: 0.15 }] }, 2027)).toEqual([])
  })
  it('geçmiş yılın bordrosuna karışmaz', () => {
    expect(eskimisDegerler(guncel, 2025)).toEqual([])
  })
  it('2026 ücret tarifesi: üst dilime geçişteki birikmiş vergiler tebliğle aynı', () => {
    expect(gelirVergisiHesapla(5300000, VERGI_DILIMLERI).tutar).toBeCloseTo(1697500, 2)
  })
  it('saat ücreti sınırları (yönerge md. 14/1)', () => {
    expect(saatUcretiSinirlari()).toEqual({ enAz: 36.76, enCok: 55.14, enCokYemekli: 73.52 })
  })
  it('dilim listesi kopyalanır', () => {
    guncelDilimler()[0].ust = 1
    expect(VERGI_DILIMLERI[0].ust).toBe(190000)
  })
})
