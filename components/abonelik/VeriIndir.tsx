'use client'
import { useState } from 'react'
import { Download, Loader2 } from 'lucide-react'
import { supabase } from '@/lib/supabase'
import { hepsiniCek } from '@/lib/hepsiniCek'
import { bugunEtiketi } from '@/lib/excel'
import { hataMesaji } from '@/lib/hata'

type Satir = Record<string, unknown>

const SAYFALAR: { tablo: string; ad: string; kisi?: { alan: string; tablo: string } }[] = [
  { tablo: 'siniflar', ad: 'Sınıflar' },
  { tablo: 'ogrenciler', ad: 'Öğrenciler' },
  { tablo: 'personel', ad: 'Personel' },
  { tablo: 'tahsilat', ad: 'Tahsilatlar', kisi: { alan: 'ogrenci_id', tablo: 'ogrenciler' } },
  { tablo: 'bordro', ad: 'Bordrolar', kisi: { alan: 'personel_id', tablo: 'personel' } },
  { tablo: 'isletme_defteri', ad: 'İşletme Defteri' },
]
const GIZLI = new Set(['okul_id', 'tc_bidx'])

/** Süresi dolan okul da kendi kayıtlarını alabilsin: bütün temel listeler tek Excel dosyasında */
export default function VeriIndir({ okulId }: { okulId: number }) {
  const [suruyor, setSuruyor] = useState(false)
  const [mesaj, setMesaj] = useState<string | null>(null)

  async function indir() {
    setSuruyor(true)
    setMesaj(null)
    try {
      const sonuclar = await Promise.all(SAYFALAR.map(s =>
        hepsiniCek<Satir>((bas, son) => supabase.from(s.tablo).select('*').eq('okul_id', okulId).order('id').range(bas, son))))
      const veri = Object.fromEntries(SAYFALAR.map((s, i) => [s.tablo, sonuclar[i]]))
      if (sonuclar.every(r => r.length === 0)) { setMesaj('İndirilecek kayıt bulunamadı.'); return }

      const XLSX = await import('xlsx')
      const kitap = XLSX.utils.book_new()
      SAYFALAR.forEach((s, i) => {
        const adlar = s.kisi && new Map(veri[s.kisi.tablo].map(k => [k.id, [k.ad, k.soyad].filter(Boolean).join(' ')]))
        const satirlar = sonuclar[i].map(r => {
          const cikti: Satir = {}
          if (s.kisi && adlar) cikti['Ad Soyad'] = adlar.get(r[s.kisi.alan]) || ''
          for (const [k, v] of Object.entries(r)) {
            if (GIZLI.has(k)) continue
            cikti[k.replace(/_/g, ' ')] = v !== null && typeof v === 'object' ? JSON.stringify(v) : v
          }
          return cikti
        })
        XLSX.utils.book_append_sheet(kitap, XLSX.utils.json_to_sheet(satirlar), s.ad)
      })
      XLSX.writeFile(kitap, `Klup360_Verilerim_${bugunEtiketi()}.xlsx`)
      setMesaj('Dosya indirildi. Kişisel veri içerdiği için güvenli bir yerde saklayın.')
    } catch (e) {
      setMesaj(hataMesaji(e, 'Veriler indirilemedi. Lütfen tekrar deneyin.'))
    } finally {
      setSuruyor(false)
    }
  }

  return (
    <div>
      <button type="button" className="btn btn-secondary" onClick={indir} disabled={suruyor} aria-busy={suruyor}>
        {suruyor ? <Loader2 size={15} className="animate-spin" /> : <Download size={15} />} {suruyor ? 'Hazırlanıyor…' : 'Verilerimi Excel olarak indir'}
      </button>
      {mesaj && <p role="status" style={{ margin: '8px 0 0', fontSize: 13, color: 'var(--text2)' }}>{mesaj}</p>}
    </div>
  )
}
