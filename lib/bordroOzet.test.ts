import { describe, expect, it } from 'vitest'
import { bordroGorunenSatirlar, sgkGrupToplamlari } from './bordroOzet'
import type { BordroSatir } from './types'

const satir = (ad: string, gorev: string, sgk_li: boolean, brut: number, gv_matrah: number) => ({
  personel: { id: ad.length, ad, gorev, sgk_li },
  toplamSaat: 0, saatUcreti: '', hamBrut: brut, odendi: false,
  sonuc: {
    brut, gv_matrah, gv_oran: 0.15, gv_hesaplanan: 0, gv_istisna: 0, gv: 0, dv_hesaplanan: 0, dv_istisna: 0, dv: 0,
    sgk_kisi: 0, sgk_issizlik: 0, toplam_kesinti: 0, net: brut, sgk_isveren: 0,
    sgk_detay_kisa: 0, sgk_detay_malulluk: 0, sgk_detay_saglik: 0, sgk_detay_issizlik: 0, sgk_detay_toplam: 0,
  },
}) as unknown as BordroSatir

const satirlar = [
  satir('AYŞE', 'Öğretmen', true, 10000, 8500),
  satir('FATMA', 'Başkan', false, 20000, 20000),
  satir('MANİSA İL MEM', 'Denetim Yetkilisi', false, 3000, 0),
  satir('ZEYNEP', 'Usta Öğretici', true, 5000, 4250),
]

describe('bordro özeti', () => {
  it('denetim payını (Milli Eğitim) bordro tablosunda göstermez', () => {
    const gorunen = bordroGorunenSatirlar(satirlar)
    expect(gorunen.map(s => s.personel.ad)).toEqual(['FATMA', 'AYŞE', 'ZEYNEP'])
  })
  it('SGK’lı ve SGK’sız personelin GV matrahını ayrı toplar', () => {
    const { sgkli, sgksiz } = sgkGrupToplamlari(bordroGorunenSatirlar(satirlar))
    expect(sgkli.toplamGvMatrah).toBe(12750)
    expect(sgksiz.toplamGvMatrah).toBe(20000)
    expect(sgkli.toplamBrut).toBe(15000)
  })
})
