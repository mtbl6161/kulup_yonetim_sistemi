'use client'
import { useState, useRef } from 'react'
import { supabase } from '@/lib/supabase'
import { OZEL_SAAT_KOLONU, ozelSaatOku } from '@/lib/ogrenciSaati'
import { logIslem } from '@/lib/audit'
import { Ogrenci, Personel, OgrenciTuru } from '@/lib/types'
import { Upload, Download, X, CheckCircle, AlertTriangle, FileSpreadsheet, Copy } from 'lucide-react'
import { uyari } from '@/lib/diyalog'

type Tip = 'ogrenci' | 'personel'
type Adim = 'yukle' | 'onizleme' | 'sonuc'
type SatirDurum = 'gecerli' | 'hatali' | 'muskerrer'

interface ParsedSatir {
  index: number
  durum: SatirDurum
  hatalar: string[]
  data: Partial<Ogrenci> | Partial<Personel>
  ham: Record<string, string>
}

interface Props {
  tip: Tip
  /** Öğrenci aktarımında kaydedilecek tür (varsayılan: kulüp) */
  ogrenciTuru?: OgrenciTuru
  mevcutOgrenciler?: Ogrenci[]
  mevcutPersonel?: Personel[]
  onKapat: () => void
  onTamamlandi: () => void
}

// ── Şablon tanımları ────────────────────────────────────────────
const OGR_KOLONLAR = [
  'Ad', 'Soyad', 'TC Kimlik No', 'Sınıf', 'Öğretmen',
  'Anne Adı', 'Anne Telefonu', 'Veli Adı', 'Kardeş İndirimi (Evet/Hayır)',
  'Ücretsiz Mi (Evet/Hayır)', 'Ücretsiz Nedeni', OZEL_SAAT_KOLONU
]
const OGR_ORNEK = [
  ['Ali', 'YILMAZ', '12345678901', '1-A', 'Ayşe Öğretmen', 'Fatma', '0532 111 2233', 'Ahmet YILMAZ', 'Hayır', 'Hayır', '', ''],
  ['Zeynep', 'KAYA', '', '2-B', '', 'Emine', '0543 222 3344', 'Hasan KAYA', 'Evet', 'Evet', 'Şehit çocuğu', ''],
]

// Okul öğrencisi şablonu: kulübe özgü alanlar (kardeş indirimi, ücretsiz, ders saati) yok
const OKUL_OGR_KOLONLAR = ['Ad', 'Soyad', 'TC Kimlik No', 'Sınıf', 'Öğretmen', 'Veli Adı', 'Anne Telefonu']
const OKUL_OGR_ORNEK = [
  ['Ali', 'YILMAZ', '12345678901', '1-A', 'Ayşe Öğretmen', 'Ahmet YILMAZ', '0532 111 2233'],
  ['Zeynep', 'KAYA', '', '2-B', '', 'Hasan KAYA', '0543 222 3344'],
]

const PER_KOLONLAR = [
  'Ad Soyad', 'TC Kimlik No', 'SGK No', 'Görevi', 'Kadro Durumu', 
  'SGK\'lı mı (Evet/Hayır)', 'Vergi İstisnası (Evet/Hayır)', 'IBAN', 
  'Yıllık Matrah (₺)', 'Meslek Kodu', 'Personel Türü', 'Emekli mi (Evet/Hayır)', 'E-posta'
]
const PER_GOREVLER = [
  'Öğretmen', 'Usta Öğretici', 'Koordinatör Öğretmen',
  'Muhasebe Personeli', 'Temizlik Personeli', 'Başkan', 'Başkan Yrd.', 'Denetim Yetkilisi',
]
const PER_ORNEK = [
  ['Ayşe ÖZTÜRK', '98765432109', '12345678901', 'Öğretmen', 'Kadrolu', 'Evet', 'Hayır', 'TR330006100519786457841326', '150000', '2311.01', 'kadrolu', 'Hayır', 'ayse@okul.k12.tr'],
  ['Mehmet DEMİR', '12345678901', '', 'Usta Öğretici', 'Dışarıdan', 'Evet', 'Evet', 'TR330006100519786457841326', '0', '2320.02', 'sgk', 'Hayır', 'mehmet@domain.com'],
]

/** Türkçe küçük harf: "HAYIR" → "hayır" (toLowerCase "hayir" üretir ve satır reddedilirdi) */
const kucuk = (s: string) => s.trim().toLocaleLowerCase('tr-TR')

function evet(s: string): boolean {
  return ['evet', '1', 'true'].includes(kucuk(s)) || s.trim().toLowerCase() === 'true'
}

function normalizeAd(s: string): string {
  return s.trim().toUpperCase().replace(/\s+/g, ' ')
}

function isKolonZorunlu(tip: Tip, k: string, okulOgrencisi = false): boolean {
  if (tip === 'ogrenci' && okulOgrencisi) return ['Ad', 'Soyad', 'Sınıf'].includes(k)
  if (tip === 'ogrenci') {
    return [
      'Ad', 'Soyad', 'Sınıf', 'Kardeş İndirimi (Evet/Hayır)'
    ].includes(k)
  }
  return [
    'Ad Soyad', 'Görevi', 'TC Kimlik No', 'Meslek Kodu', 
    'E-posta', 'IBAN', 'Personel Türü', 
    'SGK\'lı mı (Evet/Hayır)', 'Emekli mi (Evet/Hayır)', 'Vergi İstisnası (Evet/Hayır)'
  ].includes(k)
}

// ── Ana bileşen ─────────────────────────────────────────────────
export default function ImportModal({ tip, ogrenciTuru = 'kulup', mevcutOgrenciler = [], mevcutPersonel = [], onKapat, onTamamlandi }: Props) {
  const [adim, setAdim] = useState<Adim>('yukle')
  const [satirlar, setSatirlar] = useState<ParsedSatir[]>([])
  const [yukleniyor, setYukleniyor] = useState(false)
  const [sonuc, setSonuc] = useState<{ eklenen: number; atlanan: number; hatali: number } | null>(null)
  const [surukleniyor, setSurukleniyor] = useState(false)
  const inputRef = useRef<HTMLInputElement>(null)

  const okulOgr = tip === 'ogrenci' && ogrenciTuru === 'okul'
  const kolonlar = okulOgr ? OKUL_OGR_KOLONLAR : tip === 'ogrenci' ? OGR_KOLONLAR : PER_KOLONLAR

  // ── Şablon indir ──────────────────────────────────────────────
  async function sablonIndir() {
    // xlsx ağır bir paket: yalnızca kullanıcı şablon/dosya işlediğinde yüklenir
    const XLSX = await import('xlsx')
    const ornekler = okulOgr ? OKUL_OGR_ORNEK : tip === 'ogrenci' ? OGR_ORNEK : PER_ORNEK
    const ws = XLSX.utils.aoa_to_sheet([kolonlar, ...ornekler])

    // Sütun genişlikleri
    ws['!cols'] = kolonlar.map(k => ({ wch: Math.max(k.length + 4, 16) }))

    const wb = XLSX.utils.book_new()
    XLSX.utils.book_append_sheet(wb, ws, tip === 'ogrenci' ? 'Öğrenciler' : 'Personel')
    XLSX.writeFile(wb, okulOgr ? 'okul_ogrenci_sablonu.xlsx' : tip === 'ogrenci' ? 'ogrenci_sablonu.xlsx' : 'personel_sablonu.xlsx')
  }

  // ── Satır parse: öğrenci ──────────────────────────────────────
  function parseOgrenciSatir(ham: Record<string, string>, idx: number, mevcutTcler: Set<string>, mevcutAdlar: Set<string>, dosyaTcler: Set<string>): ParsedSatir {
    const hatalar: string[] = []
    const ad = normalizeAd(ham['Ad'] || '')
    const soyad = normalizeAd(ham['Soyad'] || '')
    const tc = (ham['TC Kimlik No'] || '').replace(/\s/g, '')

    if (!ad) hatalar.push('Ad boş')
    if (!soyad) hatalar.push('Soyad boş')
    if (tc && (!/^\d{11}$/.test(tc))) hatalar.push('TC 11 haneli rakam olmalı')

    const sinif = (ham['Sınıf'] || '').trim()
    if (!sinif) hatalar.push('Sınıf boş')

    const kardesStr = kucuk(ham['Kardeş İndirimi (Evet/Hayır)'] || '')
    if (okulOgr) {
      // okul öğrencisi: kardeş indirimi kullanılmaz
    } else if (!kardesStr) {
      hatalar.push('Kardeş İndirimi boş')
    } else if (kardesStr !== 'evet' && kardesStr !== 'hayır') {
      hatalar.push('Kardeş İndirimi "Evet" veya "Hayır" olmalı')
    }

    const ozelSaat = okulOgr ? {} : ozelSaatOku(ham)
    if (ozelSaat.hata) hatalar.push(ozelSaat.hata)

    if (hatalar.length > 0) {
      return { index: idx, durum: 'hatali', hatalar, data: {}, ham }
    }

    // Mükerrer kontrol: önce TC, sonra ad+soyad (sistemde ve dosyanın önceki satırlarında)
    const adKey = `${ad}|${soyad}`
    if (tc && mevcutTcler.has(tc)) {
      return { index: idx, durum: 'muskerrer', hatalar: [`TC ${tc} zaten kayıtlı`], data: {}, ham }
    }
    if (tc && dosyaTcler.has(tc)) {
      return { index: idx, durum: 'muskerrer', hatalar: [`TC ${tc} dosyada birden fazla satırda var`], data: {}, ham }
    }
    if (!tc && mevcutAdlar.has(adKey)) {
      return { index: idx, durum: 'muskerrer', hatalar: [`${ad} ${soyad} zaten kayıtlı`], data: {}, ham }
    }
    if (tc) dosyaTcler.add(tc)

    const data: Partial<Ogrenci> = {
      ad,
      soyad,
      tc: tc || undefined,
      sinif: sinif,
      ogretmen: (ham['Öğretmen'] || '').trim() || undefined,
      anne_adi: (ham['Anne Adı'] || '').trim() || undefined,
      anne_tel: (ham['Anne Telefonu'] || '').trim() || undefined,
      veli_ad: (ham['Veli Adı'] || '').trim() || undefined,
      kardes_indirimi: evet(kardesStr),
      ucretsiz_mi: evet(ham['Ücretsiz Mi (Evet/Hayır)'] || ''),
      ucretsiz_nedeni: (ham['Ücretsiz Nedeni'] || '').trim() || undefined,
      gunluk_saat: ozelSaat.saat,
      ...(okulOgr ? { ogrenci_turu: 'okul' as const } : {}),
    }

    return { index: idx, durum: 'gecerli', hatalar: [], data, ham }
  }

  // ── Satır parse: personel ─────────────────────────────────────
  function parsePersonelSatir(ham: Record<string, string>, idx: number, mevcutTcler: Set<string>, mevcutAdlar: Set<string>, dosyaTcler: Set<string>): ParsedSatir {
    const hatalar: string[] = []
    const ad = normalizeAd(ham['Ad Soyad'] || '')
    const tc = (ham['TC Kimlik No'] || '').replace(/\s/g, '')
    const gorev = (ham['Görevi'] || '').trim()
    const matrah = parseFloat((ham['Yıllık Matrah (₺)'] || '0').replace(',', '.')) || 0

    if (!ad) hatalar.push('Ad Soyad boş')
    
    if (!tc) {
      hatalar.push('TC Kimlik No boş')
    } else if (!/^\d{11}$/.test(tc)) {
      hatalar.push('TC 11 haneli rakam olmalı')
    }
    
    if (!gorev) {
      hatalar.push('Görevi boş')
    } else if (!PER_GOREVLER.includes(gorev)) {
      hatalar.push(`Geçersiz görev: "${gorev}". Geçerli: ${PER_GOREVLER.join(', ')}`)
    }

    const meslekKodu = (ham['Meslek Kodu'] || '').trim()
    if (!meslekKodu) hatalar.push('Meslek Kodu boş')

    const email = (ham['E-posta'] || '').trim()
    if (!email) hatalar.push('E-posta boş')

    const iban = (ham['IBAN'] || '').replace(/\s/g, '').toUpperCase()
    if (!iban) {
      hatalar.push('IBAN boş')
    } else if (!iban.startsWith('TR')) {
      hatalar.push('IBAN TR ile başlamalı')
    }

    const personelTuru = kucuk(ham['Personel Türü'] || '')
    if (!personelTuru) {
      hatalar.push('Personel Türü boş')
    } else if (personelTuru !== 'kadrolu' && personelTuru !== 'sgk') {
      hatalar.push('Personel Türü "kadrolu" veya "sgk" olmalı')
    }

    const sgkLiStr = kucuk(ham['SGK\'lı mı (Evet/Hayır)'] || '')
    if (!sgkLiStr) {
      hatalar.push('SGK\'lı mı boş')
    } else if (sgkLiStr !== 'evet' && sgkLiStr !== 'hayır') {
      hatalar.push('SGK\'lı mı "Evet" veya "Hayır" olmalı')
    }

    const emekliStr = kucuk(ham['Emekli mi (Evet/Hayır)'] || '')
    if (!emekliStr) {
      hatalar.push('Emekli mi boş')
    } else if (emekliStr !== 'evet' && emekliStr !== 'hayır') {
      hatalar.push('Emekli mi "Evet" veya "Hayır" olmalı')
    }

    const vergiStr = kucuk(ham['Vergi İstisnası (Evet/Hayır)'] || '')
    if (!vergiStr) {
      hatalar.push('Vergi İstisnası boş')
    } else if (vergiStr !== 'evet' && vergiStr !== 'hayır') {
      hatalar.push('Vergi İstisnası "Evet" veya "Hayır" olmalı')
    }

    if (hatalar.length > 0) {
      return { index: idx, durum: 'hatali', hatalar, data: {}, ham }
    }

    const adKey = ad
    if (tc && mevcutTcler.has(tc)) {
      return { index: idx, durum: 'muskerrer', hatalar: [`TC ${tc} zaten kayıtlı`], data: {}, ham }
    }
    if (tc && dosyaTcler.has(tc)) {
      return { index: idx, durum: 'muskerrer', hatalar: [`TC ${tc} dosyada birden fazla satırda var`], data: {}, ham }
    }
    if (!tc && mevcutAdlar.has(adKey)) {
      return { index: idx, durum: 'muskerrer', hatalar: [`${ad} zaten kayıtlı`], data: {}, ham }
    }
    if (tc) dosyaTcler.add(tc)

    const data: Partial<Personel> = {
      ad,
      tc: tc,
      sgk_no: (ham['SGK No'] || '').trim() || undefined,
      gorev: gorev,
      kadro_durumu: (ham['Kadro Durumu'] || '').trim() || undefined,
      sgk_li: evet(sgkLiStr),
      vergi_istisnasi: evet(vergiStr),
      iban: iban,
      yillik_matrah: matrah,
      meslek_kodu: meslekKodu,
      personel_turu: personelTuru,
      is_retired: evet(emekliStr),
      email: email,
    }

    return { index: idx, durum: 'gecerli', hatalar: [], data, ham }
  }

  // ── Dosya işle ────────────────────────────────────────────────
  function dosyaIsle(file: File) {
    const reader = new FileReader()
    reader.onload = async (e) => {
      try {
        const XLSX = await import('xlsx')
        const buffer = e.target?.result
        const wb = XLSX.read(buffer, { type: 'array' })
        const ws = wb.Sheets[wb.SheetNames[0]]
        // Sayı formatındaki hücreler (TC, telefon) number gelir; hepsini metne çevir
        const rows: Record<string, string>[] = XLSX.utils.sheet_to_json<Record<string, unknown>>(ws, { defval: '' })
          .map(r => Object.fromEntries(Object.entries(r).map(([k, v]) => [k.trim(), String(v ?? '').trim()])))

        if (rows.length === 0) {
          uyari('Dosya boş veya okunamadı.')
          return
        }

        // Mevcut kayıtlardan TC ve Ad setleri oluştur
        const mevcutTcler = new Set<string>()
        const mevcutAdlar = new Set<string>()

        if (tip === 'ogrenci') {
          mevcutOgrenciler.forEach(o => {
            if (o.tc) mevcutTcler.add(o.tc.replace(/\s/g, ''))
            mevcutAdlar.add(`${normalizeAd(o.ad)}|${normalizeAd(o.soyad)}`)
          })
        } else {
          mevcutPersonel.forEach(p => {
            if (p.tc) mevcutTcler.add(p.tc.replace(/\s/g, ''))
            mevcutAdlar.add(normalizeAd(p.ad))
          })
        }

        const dosyaTcler = new Set<string>()
        const parsed = rows.map((row, i) =>
          tip === 'ogrenci'
            ? parseOgrenciSatir(row, i + 2, mevcutTcler, mevcutAdlar, dosyaTcler)
            : parsePersonelSatir(row, i + 2, mevcutTcler, mevcutAdlar, dosyaTcler)
        )

        setSatirlar(parsed)
        setAdim('onizleme')
      } catch {
        uyari('Dosya okunamadı. Lütfen geçerli bir Excel (.xlsx) veya CSV dosyası yükleyin.')
      }
    }
    reader.readAsArrayBuffer(file)
  }

  // ── Sürükle bırak ─────────────────────────────────────────────
  const handleDrop = (e: React.DragEvent) => {
    e.preventDefault()
    setSurukleniyor(false)
    const file = e.dataTransfer.files[0]
    if (file) dosyaIsle(file)
  }

  // ── Import et ─────────────────────────────────────────────────
  async function importEt() {
    const gecerliler = satirlar.filter(s => s.durum === 'gecerli')
    if (gecerliler.length === 0) return

    setYukleniyor(true)
    const tablo = tip === 'ogrenci' ? 'ogrenciler' : 'personel'

    // RLS için okul_id'yi önceden al (trigger'a güvenmiyoruz)
    const { data: okulId } = await supabase.rpc('get_my_okul_id')

    // Sadece var olduğu kesin kolonları gönder, undefined / null / '' temizle
    const satirVerileri = gecerliler.map(s => {
      const raw = s.data as Record<string, unknown>
      const temiz: Record<string, unknown> = { okul_id: okulId }
      for (const [k, v] of Object.entries(raw)) {
        if (typeof v === 'boolean') { temiz[k] = v; continue }
        if (v !== undefined && v !== null && v !== '') temiz[k] = v
      }
      return temiz
    })

    const { error } = await supabase.from(tablo).insert(satirVerileri)

    setYukleniyor(false)
    if (error) {
      uyari(error.code === '23505' && /tc/i.test(error.message)
        ? 'Kayıt hatası: Dosyadaki TC\'lerden biri sistemde zaten kayıtlı (başka bir kurumda veya görünmeyen bir kayıtta olabilir). Hiçbir satır eklenmedi.'
        : 'Kayıt hatası: ' + error.message)
      return
    }

    logIslem({
      islem: 'import',
      tablo: tablo,
      aciklama: `${gecerliler.length} ${tip === 'ogrenci' ? 'öğrenci' : 'personel'} toplu içe aktarıldı`,
    })

    setSonuc({
      eklenen: gecerliler.length,
      atlanan: satirlar.filter(s => s.durum === 'muskerrer').length,
      hatali: satirlar.filter(s => s.durum === 'hatali').length,
    })
    setAdim('sonuc') // liste, sonuç ekranı kapatılınca yenilenir (kapat)
  }

  const gecerliSayisi = satirlar.filter(s => s.durum === 'gecerli').length
  const muskSayisi = satirlar.filter(s => s.durum === 'muskerrer').length
  const hatalıSayisi = satirlar.filter(s => s.durum === 'hatali').length

  // Aktarım bittiyse kapatırken üst sayfanın listesi yenilenir
  const kapat = () => (sonuc ? onTamamlandi() : onKapat())

  // ── Render ────────────────────────────────────────────────────
  return (
    <div style={{
      position: 'fixed', inset: 0, background: 'rgba(0,0,0,0.5)',
      display: 'flex', alignItems: 'center', justifyContent: 'center',
      zIndex: 1000, padding: 16
    }}>
      <div style={{
        background: 'white', borderRadius: 20, width: '100%',
        maxWidth: adim === 'onizleme' ? 860 : 520,
        maxHeight: '90vh', display: 'flex', flexDirection: 'column',
        boxShadow: '0 25px 50px rgba(0,0,0,0.3)'
      }}>
        {/* Başlık */}
        <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', padding: '20px 24px', borderBottom: '1px solid #f0f0f0' }}>
          <div style={{ display: 'flex', alignItems: 'center', gap: 10 }}>
            <FileSpreadsheet size={20} style={{ color: 'var(--accent)' }} />
            <strong style={{ fontSize: 16 }}>
              {okulOgr ? 'Okul Öğrencisi' : tip === 'ogrenci' ? 'Öğrenci' : 'Personel'} Toplu İçe Aktar
            </strong>
          </div>
          <button onClick={kapat} aria-label="Kapat" style={{ background: 'none', border: 'none', cursor: 'pointer', color: '#999' }}>
            <X size={20} />
          </button>
        </div>

        <div style={{ overflowY: 'auto', padding: 24, flex: 1 }}>

          {/* ADIM 1: Yükle */}
          {adim === 'yukle' && (
            <div>
              <p style={{ fontSize: 13, color: '#555', marginBottom: 20 }}>
                Excel (.xlsx) veya CSV formatında dosya yükleyin.
                Hangi sütunların kullanılacağını görmek için önce şablonu indirin.
              </p>

              <button
                onClick={sablonIndir}
                style={{
                  display: 'flex', alignItems: 'center', gap: 8,
                  padding: '10px 18px', borderRadius: 10, border: '1.5px solid var(--accent)',
                  background: 'var(--accent-lighter)', color: 'var(--accent)',
                  cursor: 'pointer', fontWeight: 600, fontSize: 13, marginBottom: 24,
                }}
              >
                <Download size={16} />
                Şablon İndir (.xlsx)
              </button>

              {/* Sürükle bırak alanı */}
              <div
                onDragOver={e => { e.preventDefault(); setSurukleniyor(true) }}
                onDragLeave={() => setSurukleniyor(false)}
                onDrop={handleDrop}
                onClick={() => inputRef.current?.click()}
                style={{
                  border: `2px dashed ${surukleniyor ? 'var(--accent)' : '#d1d5db'}`,
                  borderRadius: 14, padding: '40px 24px', textAlign: 'center',
                  cursor: 'pointer', background: surukleniyor ? 'var(--accent-lighter)' : '#fafafa',
                  transition: 'all 0.2s'
                }}
              >
                <Upload size={32} style={{ color: surukleniyor ? 'var(--accent)' : '#9ca3af', marginBottom: 12 }} />
                <p style={{ fontWeight: 600, color: '#374151', marginBottom: 4 }}>
                  Dosyayı buraya sürükleyin veya tıklayın
                </p>
                <p style={{ fontSize: 12, color: '#9ca3af' }}>Excel (.xlsx) veya CSV dosyası</p>
                <input
                  ref={inputRef}
                  type="file"
                  accept=".xlsx,.xls,.csv"
                  style={{ display: 'none' }}
                  onChange={e => { const f = e.target.files?.[0]; if (f) dosyaIsle(f) }}
                />
              </div>

              {/* Sütun rehberi */}
              <div style={{ marginTop: 20, background: '#f8fafc', borderRadius: 10, padding: 14, userSelect: 'text' }}>
                <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: 8 }}>
                  <p style={{ fontSize: 12, fontWeight: 600, color: '#374151', margin: 0 }}>Beklenen sütunlar:</p>
                  <button
                    type="button"
                    onClick={(e) => {
                      e.stopPropagation();
                      const text = kolonlar.join('\t');
                      navigator.clipboard.writeText(text)
                        .then(() => uyari('Sütun başlıkları Excel\'e yapıştırılmak üzere panoya kopyalandı!'))
                        .catch(() => uyari('Kopyalama başarısız oldu.'));
                    }}
                    style={{
                      background: 'none',
                      border: 'none',
                      color: 'var(--accent)',
                      fontSize: '11px',
                      fontWeight: 600,
                      cursor: 'pointer',
                      padding: '2px 6px',
                      borderRadius: '4px',
                      display: 'flex',
                      alignItems: 'center',
                      gap: '4px'
                    }}
                  >
                    <Copy size={12} />
                    Başlıkları Kopyala
                  </button>
                </div>
                 <div style={{ display: 'flex', flexWrap: 'wrap', gap: 6, userSelect: 'text' }}>
                  {kolonlar.map(k => {
                    const zorunlu = isKolonZorunlu(tip, k, okulOgr);
                    return (
                      <span key={k} style={{
                        fontSize: 12, padding: '2px 8px', borderRadius: 6,
                        background: zorunlu ? '#dbeafe' : '#f3f4f6',
                        color: zorunlu ? '#1d4ed8' : '#6b7280',
                        fontWeight: zorunlu ? 600 : 400,
                        userSelect: 'text'
                      }}>
                        {k}
                      </span>
                    );
                  })}
                </div>
                <p style={{ fontSize: 12, color: '#6b7280', marginTop: 8 }}>Mavi olanlar zorunlu alanlardır. Başlıkları kopyalayıp Excel sayfanızın ilk satırına yapıştırabilirsiniz.</p>
              </div>
            </div>
          )}

          {/* ADIM 2: Önizleme */}
          {adim === 'onizleme' && (
            <div>
              {/* Özet */}
              <div style={{ display: 'flex', gap: 12, marginBottom: 20 }}>
                <div style={{ flex: 1, background: '#f0fdf4', borderRadius: 10, padding: 12, textAlign: 'center' }}>
                  <div style={{ fontSize: 22, fontWeight: 700, color: 'var(--success)' }}>{gecerliSayisi}</div>
                  <div style={{ fontSize: 12, color: '#15803d' }}>Eklenecek</div>
                </div>
                <div style={{ flex: 1, background: '#fffbeb', borderRadius: 10, padding: 12, textAlign: 'center' }}>
                  <div style={{ fontSize: 22, fontWeight: 700, color: 'var(--warn)' }}>{muskSayisi}</div>
                  <div style={{ fontSize: 12, color: '#b45309' }}>Mükerrer (atlanacak)</div>
                </div>
                <div style={{ flex: 1, background: '#fff5f5', borderRadius: 10, padding: 12, textAlign: 'center' }}>
                  <div style={{ fontSize: 22, fontWeight: 700, color: 'var(--danger)' }}>{hatalıSayisi}</div>
                  <div style={{ fontSize: 12, color: '#b91c1c' }}>Hatalı (atlanacak)</div>
                </div>
              </div>

              {/* Tablo */}
              <div style={{ overflowX: 'auto', fontSize: 12 }}>
                <table style={{ width: '100%', borderCollapse: 'collapse' }}>
                  <thead>
                    <tr style={{ background: '#f8fafc' }}>
                      <th style={thStyle}>#</th>
                      <th style={thStyle}>Durum</th>
                      {tip === 'ogrenci'
                        ? <><th style={thStyle}>Ad</th><th style={thStyle}>Soyad</th><th style={thStyle}>TC</th><th style={thStyle}>Sınıf</th></>
                        : <><th style={thStyle}>Ad Soyad</th><th style={thStyle}>TC</th><th style={thStyle}>Görevi</th></>
                      }
                      <th style={thStyle}>Not</th>
                    </tr>
                  </thead>
                  <tbody>
                    {satirlar.map(s => (
                      <tr key={s.index} style={{
                        background: s.durum === 'gecerli' ? '#f0fdf4' : s.durum === 'muskerrer' ? '#fffbeb' : '#fff5f5',
                        borderBottom: '1px solid #f0f0f0'
                      }}>
                        <td style={tdStyle}>{s.index}</td>
                        <td style={tdStyle}>
                          <span style={{
                            fontSize: 11.5, fontWeight: 600, padding: '2px 8px', borderRadius: 6,
                            background: s.durum === 'gecerli' ? '#dcfce7' : s.durum === 'muskerrer' ? '#fef9c3' : '#fee2e2',
                            color: s.durum === 'gecerli' ? 'var(--success)' : s.durum === 'muskerrer' ? 'var(--warn-dark)' : 'var(--danger)'
                          }}>
                            {s.durum === 'gecerli' ? 'Eklenecek' : s.durum === 'muskerrer' ? 'Mükerrer' : 'Hatalı'}
                          </span>
                        </td>
                        {tip === 'ogrenci' ? (
                          <>
                            <td style={tdStyle}>{s.ham['Ad'] || '-'}</td>
                            <td style={tdStyle}>{s.ham['Soyad'] || '-'}</td>
                            <td style={tdStyle}>{s.ham['TC Kimlik No'] || '-'}</td>
                            <td style={tdStyle}>{s.ham['Sınıf'] || '-'}</td>
                          </>
                        ) : (
                          <>
                            <td style={tdStyle}>{s.ham['Ad Soyad'] || '-'}</td>
                            <td style={tdStyle}>{s.ham['TC Kimlik No'] || '-'}</td>
                            <td style={tdStyle}>{s.ham['Görevi'] || '-'}</td>
                          </>
                        )}
                        <td style={{ ...tdStyle, color: s.durum === 'gecerli' ? 'var(--success)' : 'var(--danger)', maxWidth: 180 }}>
                          {s.hatalar.join(', ') || '—'}
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            </div>
          )}

          {/* ADIM 3: Sonuç */}
          {adim === 'sonuc' && sonuc && (
            <div style={{ textAlign: 'center', padding: '20px 0' }}>
              <div style={{
                width: 64, height: 64, background: '#f0fdf4', borderRadius: 16,
                display: 'flex', alignItems: 'center', justifyContent: 'center',
                margin: '0 auto 20px', color: 'var(--success)'
              }}>
                <CheckCircle size={32} />
              </div>
              <h2 style={{ fontSize: 20, fontWeight: 700, marginBottom: 8 }}>İçe Aktarma Tamamlandı</h2>
              <div style={{ display: 'flex', gap: 12, justifyContent: 'center', marginTop: 20 }}>
                <div style={{ background: '#f0fdf4', borderRadius: 10, padding: '12px 20px', minWidth: 100 }}>
                  <div style={{ fontSize: 24, fontWeight: 700, color: 'var(--success)' }}>{sonuc.eklenen}</div>
                  <div style={{ fontSize: 12, color: '#15803d' }}>Eklendi</div>
                </div>
                {sonuc.atlanan > 0 && (
                  <div style={{ background: '#fffbeb', borderRadius: 10, padding: '12px 20px', minWidth: 100 }}>
                    <div style={{ fontSize: 24, fontWeight: 700, color: 'var(--warn)' }}>{sonuc.atlanan}</div>
                    <div style={{ fontSize: 12, color: '#b45309' }}>Atlandı</div>
                  </div>
                )}
                {sonuc.hatali > 0 && (
                  <div style={{ background: '#fff5f5', borderRadius: 10, padding: '12px 20px', minWidth: 100 }}>
                    <div style={{ fontSize: 24, fontWeight: 700, color: 'var(--danger)' }}>{sonuc.hatali}</div>
                    <div style={{ fontSize: 12, color: '#b91c1c' }}>Hatalı</div>
                  </div>
                )}
              </div>
            </div>
          )}
        </div>

        {/* Alt butonlar */}
        <div style={{ display: 'flex', justifyContent: 'flex-end', gap: 10, padding: '16px 24px', borderTop: '1px solid #f0f0f0' }}>
          {adim === 'yukle' && (
            <button onClick={onKapat} className="btn btn-secondary">İptal</button>
          )}
          {adim === 'onizleme' && (
            <>
              <button onClick={() => { setAdim('yukle'); setSatirlar([]) }} className="btn btn-secondary">
                ← Geri
              </button>
              {gecerliSayisi > 0 ? (
                <button onClick={importEt} disabled={yukleniyor} className="btn btn-primary">
                  {yukleniyor ? 'Kaydediliyor...' : `${gecerliSayisi} Kayıt Ekle`}
                </button>
              ) : (
                <div style={{ display: 'flex', alignItems: 'center', gap: 6, fontSize: 13, color: 'var(--danger)' }}>
                  <AlertTriangle size={16} />
                  Eklenecek geçerli satır yok
                </div>
              )}
            </>
          )}
          {adim === 'sonuc' && (
            <button onClick={kapat} className="btn btn-primary">Kapat</button>
          )}
        </div>
      </div>
    </div>
  )
}

const thStyle: React.CSSProperties = {
  padding: '8px 10px', textAlign: 'left', fontSize: 12,
  fontWeight: 600, color: '#6b7280', whiteSpace: 'nowrap',
}
const tdStyle: React.CSSProperties = {
  padding: '6px 10px', fontSize: 12, color: '#374151',
}
