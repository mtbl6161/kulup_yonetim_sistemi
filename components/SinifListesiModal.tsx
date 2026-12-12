'use client'
// Sınıf listesi: sınıf sınıf öğrenci listesi; hangi bilgilerin (veli, T.C., telefon, meslek…) yer alacağı işaretlenir.
// PDF'te her sınıf ayrı sayfadır, Excel'de her sınıf ayrı sayfa (sekme). Seçilen sütunlar tarayıcıda hatırlanır.
import { useMemo, useState } from 'react'
import { X, FileDown, FileSpreadsheet, ListChecks } from 'lucide-react'
import { supabase } from '@/lib/supabase'
import { perdeKapat } from '@/lib/perdeKapat'
import { useYukleme } from '@/lib/useYukleme'
import { kulupOgrencisi, type Ogrenci, type OgrenciTuru } from '@/lib/types'
import { pdfHazirla, pdfBaslik, pdfTablo, pdfAc } from '@/lib/pdf'
import { demoDosyaAdi } from '@/lib/demo/mod'
import { bugunEtiketi } from '@/lib/excel'

type Sutun = { id: string; baslik: string; grup: string; deger: (o: Ogrenci) => string; genislik: number; yalnizKulup?: boolean }

const tarihTr = (t?: string | null) => (t ? t.slice(0, 10).split('-').reverse().join('.') : '')
const evetHayir = (b?: boolean) => (b ? 'Evet' : 'Hayır')

export const SUTUNLAR: Sutun[] = [
  { id: 'tc', baslik: 'T.C. Kimlik No', grup: 'Öğrenci', deger: o => o.tc || '', genislik: 22 },
  { id: 'kayit_tarihi', baslik: 'Kayıt Tarihi', grup: 'Öğrenci', deger: o => tarihTr(o.kayit_tarihi || o.created_at), genislik: 18 },
  { id: 'ogretmen', baslik: 'Öğretmen', grup: 'Öğrenci', deger: o => o.ogretmen || '', genislik: 30 },
  { id: 'tur', baslik: 'Kayıt Türü', grup: 'Öğrenci', deger: o => (kulupOgrencisi(o) ? 'Kulüp' : 'Okul'), genislik: 14 },
  { id: 'kardes', baslik: 'Kardeş İnd.', grup: 'Öğrenci', deger: o => evetHayir(o.kardes_indirimi), genislik: 14, yalnizKulup: true },
  { id: 'ucretsiz', baslik: 'Ücretsiz', grup: 'Öğrenci', deger: o => (o.ucretsiz_mi ? `Evet${o.ucretsiz_nedeni ? ` (${o.ucretsiz_nedeni})` : ''}` : 'Hayır'), genislik: 18, yalnizKulup: true },
  { id: 'anne_adi', baslik: 'Anne Adı Soyadı', grup: 'Anne', deger: o => o.anne_adi || '', genislik: 30 },
  { id: 'anne_tc', baslik: 'Anne T.C.', grup: 'Anne', deger: o => o.anne_tc || '', genislik: 22 },
  { id: 'anne_tel', baslik: 'Anne Telefon', grup: 'Anne', deger: o => o.anne_tel || '', genislik: 24 },
  { id: 'anne_meslek', baslik: 'Anne Meslek', grup: 'Anne', deger: o => o.anne_meslek || '', genislik: 24 },
  { id: 'baba_adi', baslik: 'Baba Adı Soyadı', grup: 'Baba', deger: o => o.baba_adi || '', genislik: 30 },
  { id: 'baba_tc', baslik: 'Baba T.C.', grup: 'Baba', deger: o => o.baba_tc || '', genislik: 22 },
  { id: 'baba_tel', baslik: 'Baba Telefon', grup: 'Baba', deger: o => o.baba_tel || '', genislik: 24 },
  { id: 'baba_meslek', baslik: 'Baba Meslek', grup: 'Baba', deger: o => o.baba_meslek || '', genislik: 24 },
  { id: 'veli_ad', baslik: 'Veli', grup: 'Diğer', deger: o => o.veli_ad || o.anne_adi || o.baba_adi || '', genislik: 30 },
  { id: 'veli_eposta', baslik: 'Veli E-posta', grup: 'Diğer', deger: o => o.veli_eposta || '', genislik: 38 },
  { id: 'imza', baslik: 'İmza', grup: 'Diğer', deger: () => '', genislik: 24 },
  { id: 'bos', baslik: 'Not', grup: 'Diğer', deger: () => '', genislik: 30 },
]
const GRUPLAR = ['Öğrenci', 'Anne', 'Baba', 'Diğer']
const VARSAYILAN = ['tc', 'anne_adi', 'anne_tel', 'baba_adi', 'baba_tel']
const SECIM_ANAHTARI = 'sinif_listesi_sutunlar'

type TurSecimi = OgrenciTuru | 'hepsi'

interface Props {
  /** Okulun tüm öğrencileri (arşivdekiler süzülür) */
  ogrenciler: Ogrenci[]
  varsayilanTur: OgrenciTuru
  kapat: () => void
}

export default function SinifListesiModal({ ogrenciler, varsayilanTur, kapat }: Props) {
  const [tur, setTur] = useState<TurSecimi>(varsayilanTur)
  const [sinif, setSinif] = useState('')
  const [secili, setSecili] = useState<string[]>(VARSAYILAN)
  const [kurum, setKurum] = useState<string | null>(null)
  const [hazirlaniyor, setHazirlaniyor] = useState(false)

  useYukleme(async () => {
    try {
      const k = JSON.parse(localStorage.getItem(SECIM_ANAHTARI) || 'null')
      if (Array.isArray(k)) setSecili(k.filter((id: string) => SUTUNLAR.some(s => s.id === id)))
    } catch { /* özel pencere */ }
    const { data } = await supabase.from('ayarlar').select('kurum_adi').maybeSingle()
    setKurum(data?.kurum_adi ?? null)
  }, [])

  const aktifler = useMemo(() => ogrenciler.filter(o => o.aktif !== false && (tur === 'hepsi' || (tur === 'kulup') === kulupOgrencisi(o))), [ogrenciler, tur])
  const siniflar = useMemo(() => Array.from(new Set(aktifler.map(o => o.sinif || 'Sınıfı belirtilmemiş'))).sort((a, b) => a.localeCompare(b, 'tr', { numeric: true })), [aktifler])
  const gruplar = useMemo(() => {
    const secilen = sinif && siniflar.includes(sinif) ? [sinif] : siniflar
    return secilen.map(ad => ({
      ad,
      ogrenciler: aktifler.filter(o => (o.sinif || 'Sınıfı belirtilmemiş') === ad)
        .sort((a, b) => `${a.ad} ${a.soyad}`.localeCompare(`${b.ad} ${b.soyad}`, 'tr')),
    }))
  }, [aktifler, siniflar, sinif])

  const kullanilabilir = SUTUNLAR.filter(s => tur !== 'okul' || !s.yalnizKulup)
  const sutunlar = kullanilabilir.filter(s => secili.includes(s.id))
  const toplam = gruplar.reduce((t, g) => t + g.ogrenciler.length, 0)

  function degistir(id: string) {
    setSecili(l => {
      const yeni = l.includes(id) ? l.filter(x => x !== id) : SUTUNLAR.map(s => s.id).filter(x => x === id || l.includes(x))
      try { localStorage.setItem(SECIM_ANAHTARI, JSON.stringify(yeni)) } catch { /* özel pencere */ }
      return yeni
    })
  }

  const ogretmenAdi = (liste: Ogrenci[]) => Array.from(new Set(liste.map(o => o.ogretmen).filter(Boolean))).join(', ')
  const turEtiketi = tur === 'kulup' ? 'Kulüp öğrencileri' : tur === 'okul' ? 'Okul öğrencileri' : 'Tüm öğrenciler'
  const satir = (o: Ogrenci, i: number) => [String(i + 1), `${o.ad} ${o.soyad}`, ...sutunlar.map(s => s.deger(o))]

  async function pdfIndir() {
    if (!toplam) return
    setHazirlaniyor(true)
    try {
      const genislik = 8 + 45 + sutunlar.reduce((t, s) => t + s.genislik, 0)
      const yatay = genislik > 190
      const { pdf, autoTable } = await pdfHazirla(yatay ? 'landscape' : 'portrait')
      gruplar.forEach((g, gi) => {
        if (gi > 0) pdf.addPage()
        const ogretmen = ogretmenAdi(g.ogrenciler)
        const y = pdfBaslik(pdf, {
          kurum, baslik: `${g.ad} sınıf listesi`,
          alt: `${turEtiketi} · ${g.ogrenciler.length} öğrenci${ogretmen ? ` · Öğretmen: ${ogretmen}` : ''}`,
          sag: new Date().toLocaleDateString('tr-TR'),
        })
        autoTable(pdf, pdfTablo({
          startY: y,
          head: [['Sıra', 'Adı Soyadı', ...sutunlar.map(s => s.baslik)]],
          body: g.ogrenciler.map(satir),
          styles: { fontSize: sutunlar.length > 8 ? 7 : 8.5, cellPadding: 1.6, minCellHeight: sutunlar.some(s => s.id === 'imza' || s.id === 'bos') ? 7 : 0 },
          columnStyles: { 0: { halign: 'center', cellWidth: 10 }, 1: { fontStyle: 'bold' } },
        }))
      })
      pdfAc(pdf, 'Sınıf listesi')
    } finally {
      setHazirlaniyor(false)
    }
  }

  async function excelIndir() {
    if (!toplam) return
    setHazirlaniyor(true)
    try {
      const XLSX = await import('xlsx')
      const kitap = XLSX.utils.book_new()
      const basliklar = ['Sıra', 'Adı Soyadı', ...sutunlar.map(s => s.baslik)]
      const kullanilan = new Set<string>()
      for (const g of gruplar) {
        const satirlar = g.ogrenciler.map(satir)
        const sayfa = XLSX.utils.aoa_to_sheet([[`${g.ad} sınıf listesi — ${turEtiketi}`], basliklar, ...satirlar])
        sayfa['!cols'] = basliklar.map((b, i) => ({ wch: Math.min(40, Math.max(b.length, ...satirlar.map(r => String(r[i] ?? '').length)) + 2) }))
        // Excel sekme adı en çok 31 karakter, / \ ? * [ ] : içeremez ve tekil olmalı
        let ad = g.ad.replace(/[\\/?*[\]:]/g, '-').slice(0, 28) || 'Sınıf'
        while (kullanilan.has(ad)) ad = `${ad.slice(0, 26)}_${kullanilan.size}`
        kullanilan.add(ad)
        XLSX.utils.book_append_sheet(kitap, sayfa, ad)
      }
      XLSX.writeFile(kitap, demoDosyaAdi(`Sinif_Listesi_${sinif ? sinif.replace(/[^\p{L}\p{N}-]+/gu, '_') + '_' : ''}${bugunEtiketi()}.xlsx`))
    } finally {
      setHazirlaniyor(false)
    }
  }

  return (
    <div style={perde} {...perdeKapat(kapat)}>
      <div onClick={e => e.stopPropagation()} role="dialog" aria-modal="true" aria-label="Sınıf listesi"
        style={{ background: 'var(--surface, #fff)', borderRadius: 18, width: '100%', maxWidth: 720, maxHeight: '92vh', display: 'flex', flexDirection: 'column', boxShadow: '0 25px 50px rgba(0,0,0,0.3)', overflow: 'hidden' }}>
        <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', padding: '18px 24px', borderBottom: '1px solid var(--border)' }}>
          <div style={{ display: 'flex', alignItems: 'center', gap: 12 }}>
            <div style={{ width: 40, height: 40, borderRadius: 10, background: 'var(--accent-lighter)', color: 'var(--accent)', display: 'flex', alignItems: 'center', justifyContent: 'center' }}><ListChecks size={22} /></div>
            <div>
              <h3 style={{ margin: 0, fontSize: 18, fontWeight: 700 }}>Sınıf Listesi</h3>
              <p style={{ margin: 0, fontSize: 12, color: 'var(--text3)' }}>Her sınıf ayrı sayfada; listede yer alacak bilgileri işaretleyin</p>
            </div>
          </div>
          <button onClick={kapat} aria-label="Kapat" style={{ background: 'none', border: 'none', cursor: 'pointer', color: 'var(--text3)' }}><X size={20} /></button>
        </div>

        <div style={{ padding: 24, overflowY: 'auto', flex: 1 }}>
          <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: 14, marginBottom: 18 }}>
            <div>
              <label className="form-label" htmlFor="sl-tur">Öğrenciler</label>
              <select id="sl-tur" className="form-select" style={{ width: '100%' }} value={tur} onChange={e => { setTur(e.target.value as TurSecimi); setSinif('') }}>
                <option value="kulup">Kulüp öğrencileri</option>
                <option value="okul">Okul öğrencileri</option>
                <option value="hepsi">Hepsi (kulüp + okul)</option>
              </select>
            </div>
            <div>
              <label className="form-label" htmlFor="sl-sinif">Sınıf</label>
              <select id="sl-sinif" className="form-select" style={{ width: '100%' }} value={sinif} onChange={e => setSinif(e.target.value)}>
                <option value="">Tüm sınıflar ({siniflar.length} sınıf, her biri ayrı sayfa)</option>
                {siniflar.map(s => <option key={s} value={s}>{s} ({aktifler.filter(o => (o.sinif || 'Sınıfı belirtilmemiş') === s).length})</option>)}
              </select>
            </div>
          </div>

          <div style={{ fontSize: 13, fontWeight: 700, marginBottom: 8 }}>Listede yer alacak bilgiler</div>
          <div style={{ fontSize: 12, color: 'var(--text3)', marginBottom: 12 }}>Sıra ve ad soyad her zaman yer alır.</div>
          <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(150px, 1fr))', gap: 14 }}>
            {GRUPLAR.map(grup => {
              const liste = kullanilabilir.filter(s => s.grup === grup)
              if (!liste.length) return null
              return (
                <fieldset key={grup} style={{ border: '1px solid var(--border)', borderRadius: 10, padding: '10px 12px', margin: 0 }}>
                  <legend style={{ fontSize: 12, fontWeight: 700, color: 'var(--text2)', padding: '0 4px' }}>{grup}</legend>
                  {liste.map(s => (
                    <label key={s.id} style={{ display: 'flex', alignItems: 'center', gap: 8, fontSize: 13, padding: '3px 0', cursor: 'pointer' }}>
                      <input type="checkbox" checked={secili.includes(s.id)} onChange={() => degistir(s.id)} />
                      {s.id === 'imza' ? 'İmza (boş sütun)' : s.id === 'bos' ? 'Not (boş sütun)' : s.baslik}
                    </label>
                  ))}
                </fieldset>
              )
            })}
          </div>
          <div style={{ display: 'flex', gap: 8, marginTop: 12, flexWrap: 'wrap' }}>
            <button type="button" className="btn btn-secondary btn-sm" onClick={() => { setSecili([]); try { localStorage.setItem(SECIM_ANAHTARI, '[]') } catch {} }}>Yalnız ad soyad</button>
            <button type="button" className="btn btn-secondary btn-sm" onClick={() => { const v = ['tc', 'anne_adi', 'anne_tel', 'anne_meslek', 'baba_adi', 'baba_tel', 'baba_meslek']; setSecili(v); try { localStorage.setItem(SECIM_ANAHTARI, JSON.stringify(v)) } catch {} }}>Veli bilgileriyle</button>
          </div>
        </div>

        <div style={{ padding: '14px 24px', background: 'var(--bg2, #f9fafb)', borderTop: '1px solid var(--border)', display: 'flex', alignItems: 'center', justifyContent: 'space-between', gap: 12, flexWrap: 'wrap' }}>
          <span style={{ fontSize: 13, color: 'var(--text2)' }}>{gruplar.length} sınıf · {toplam} öğrenci · {sutunlar.length + 2} sütun</span>
          <div style={{ display: 'flex', gap: 10 }}>
            <button className="btn btn-secondary" onClick={excelIndir} disabled={!toplam || hazirlaniyor} style={{ display: 'inline-flex', alignItems: 'center', gap: 6 }}><FileSpreadsheet size={16} /> Excel</button>
            <button className="btn btn-primary" onClick={pdfIndir} disabled={!toplam || hazirlaniyor} style={{ display: 'inline-flex', alignItems: 'center', gap: 6 }}><FileDown size={16} /> {hazirlaniyor ? 'Hazırlanıyor…' : 'PDF'}</button>
          </div>
        </div>
      </div>
    </div>
  )
}

const perde: React.CSSProperties = { position: 'fixed', inset: 0, background: 'rgba(0,0,0,0.55)', display: 'flex', alignItems: 'center', justifyContent: 'center', zIndex: 2000, padding: 20 }
