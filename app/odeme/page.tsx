'use client'
import { useState, useCallback, useRef } from 'react'
import Topbar from '@/components/Topbar'
import Badge from '@/components/Badge'
import { useAy } from '@/lib/AyContext'
import { supabase } from '@/lib/supabase'
import { fmtTL, ayLabel, isGunuSayisi, tarihFmt } from '@/lib/hesaplama'
import { Ogrenci, Tahsilat, Ayarlar, kulupOgrencisi, Sinif, Tatil } from '@/lib/types'
import { logIslem } from '@/lib/audit'
import { excelIndir } from '@/lib/excel'
import { pdfHazirla, pdfBaslik, pdfTablo, pdfImza, pdfSonY, pdfAc, PDF_RENK } from '@/lib/pdf'
import { useAuth } from '@/lib/AuthContext'
import ConfirmModal from '@/components/ConfirmModal'
import { FileDown, FileSpreadsheet, Wallet, History, Save, Loader2, Trash2, CheckCircle2, X } from 'lucide-react'
import { EmptyPayments } from '@/components/brand/Illustrations'
import { hataMesaji } from '@/lib/hata'
import { useYukleme } from '@/lib/useYukleme'
import { useDegisince } from '@/lib/useDegisince'

export default function OdemePage() {
  const { ay, yil } = useAy()
  const { okul, profil } = useAuth()
  const [ogrenciler, setOgrenciler] = useState<Ogrenci[]>([])
  const [tahsilatlar, setTahsilatlar] = useState<Tahsilat[]>([])
  const [siniflar, setSiniflar] = useState<Sinif[]>([])
  const [ayarlar, setAyarlar] = useState<Ayarlar | null>(null)
  const [tatiller, setTatiller] = useState<Tatil[]>([])
  const [secilenler, setSecilenler] = useState<number[]>([])
  const [showHistory, setShowHistory] = useState(false)
  const [loading, setLoading] = useState(true)
  const [filtre, setFiltre] = useState('hepsi')
  const [sinifFiltre, setSinifFiltre] = useState('')

  // Form
  const [ogrenciId, setOgrenciId] = useState('')
  const [tutar, setTutar] = useState('')
  // Seçili ay bu ay ise bugün, değilse o ayın 1'i
  const [tarih, setTarih] = useState(() => {
    const t = new Date()
    return t.getMonth() + 1 === ay && t.getFullYear() === yil ? t.toISOString().split('T')[0] : `${yil}-${String(ay).padStart(2, '0')}-01`
  })
  const [aciklama, setAciklama] = useState('')
  const [dekont, setDekont] = useState('')
  const [saving, setSaving] = useState(false)
  const [msg, setMsg] = useState('')
  const [progress, setProgress] = useState<{ current: number; total: number; name: string } | null>(null)
  const cancelRef = useRef(false)
  const [conf, setConf] = useState<{ open: boolean, type: 'sil' | 'toplu', id?: number, title: string, message: string } | null>(null)

  const load = useCallback(async () => {
    setLoading(true)
    const [{ data: ogr }, { data: tah }, { data: ayr }, { data: sin }, { data: tat }] = await Promise.all([
      supabase.from('ogrenciler').select('*').order('soyad'),
      supabase.from('tahsilat').select('*').eq('ay', ay).eq('yil', yil).order('tarih', { ascending: false }),
      supabase.from('ayarlar').select('*').single(),
      supabase.from('siniflar').select('*'),
      supabase.from('tatiller').select('*').or(`okul_id.eq.${okul?.id ?? 0},okul_id.is.null`)
    ])
    const filteredOgr = (ogr || []).filter(kulupOgrencisi).filter(o => {
      if (o.aktif !== false) return true;
      const hasTahsilat = (tah || []).some(t => t.ogrenci_id === o.id);
      return hasTahsilat;
    })
    setOgrenciler(filteredOgr)
    setTahsilatlar(tah || [])
    setAyarlar(ayr)
    setSiniflar(sin || [])
    setTatiller(tat || [])
    setLoading(false)
  }, [ay, yil, okul?.id])

  useYukleme(load)
  
  // Seçili ay değiştiğinde tarih alanını o aya göre güncelle
  useDegisince(`${ay}-${yil}`, () => {
    const today = new Date()
    const isCurrentMonth = today.getMonth() + 1 === ay && today.getFullYear() === yil
    if (isCurrentMonth) {
      setTarih(today.toISOString().split('T')[0])
    } else {
      // Değilse seçili ayın 1. gününe ayarla
      setTarih(`${yil}-${String(ay).padStart(2, '0')}-01`)
    }
  })

  const isGunu = isGunuSayisi(yil, ay, tatiller)
  // Ayın ilk 10 günü aidat henüz "beklenen"dir; kırmızı ve "borçlu" ifadesi gecikmeye bırakılır
  const bugun = new Date()
  const aidatErken = ay === bugun.getMonth() + 1 && yil === bugun.getFullYear() && bugun.getDate() <= 10

  async function tahakkukGuncelle() {
    try {
      // Bu ayın tüm tahsilatlarını topla ve tahakkuk tablosunu güncelle
      const { data: tahs } = await supabase.from('tahsilat').select('tutar').eq('ay', ay).eq('yil', yil)
      const toplam = (tahs || []).reduce((s, t) => s + Number(t.tutar), 0)

      const okulId = okul?.id || profil?.okul_id
      
      await supabase.from('tahakkuk').upsert({
        ay, yil, toplam_gelir: toplam, hesaplandi_mi: true,
        okul_id: okulId
      }, { onConflict: 'ay,yil,okul_id' })
    } catch (e) {
      console.error('Tahakkuk guncelleme hatasi:', e)
    }
  }

  function gereken(o: Ogrenci): number {
    if (o.ucretsiz_mi) return 0
    if (!ayarlar) return 0

    if (o.gunluk_saat != null && o.gunluk_saat > 0) {
      // Eğer öğrenciye özel TOPLAM ders saati girilmişse (örn. 60 saat)
      let u = o.gunluk_saat * (ayarlar.saat_ucreti || 0)
      if (o.kardes_indirimi) u *= 0.75
      return u
    }

    const isGunu = isGunuSayisi(yil, ay, tatiller)
    let u = isGunu * (ayarlar.gunluk_saat || 6) * (ayarlar.saat_ucreti || 0)
    
    if (o.kardes_indirimi) u *= 0.75
    return u // Hassas hesaplama için yuvarlamayı kaldırıyoruz
  }

  function odened(oId: number): number {
    return tahsilatlar.filter(t => t.ogrenci_id === oId).reduce((s, t) => s + Number(t.tutar), 0)
  }

  async function odemeKaydet() {
    if (!ogrenciId || !tutar || !tarih) { setMsg('❌ Öğrenci, tutar ve tarih zorunlu!'); return }
    setSaving(true)
    setMsg('')
    const ayX = ay
    const yilX = yil
    // okul_id'yi güvenli al
    const okulId = okul?.id ?? profil?.okul_id
    if (!okulId) { setMsg('❌ Oturum bilgisi eksik, sayfayı yenileyin.'); setSaving(false); return }

    // Mükerrer Ödeme Kontrolü
    const { data: mevcut } = await supabase.from('tahsilat')
      .select('id')
      .eq('ogrenci_id', parseInt(ogrenciId))
      .eq('ay', ayX)
      .eq('yil', yilX)
      .maybeSingle()

    if (mevcut) {
      setMsg(`⚠️ Hata: Bu öğrencinin ${ayLabel(ayX, yilX)} ayı için zaten bir ödeme kaydı bulunmaktadır.`);
      setSaving(false); return
    }

    const tahsData = {
      ogrenci_id: parseInt(ogrenciId),
      tutar: parseFloat(tutar),
      tarih, aciklama, dekont_no: dekont,
      ay: ayX, yil: yilX,
      okul_id: okulId
    }
    const { data: tahNew, error: e1 } = await supabase.from('tahsilat').insert(tahsData).select().single()
    if (e1) { setMsg('❌ Tahsilat hatası: ' + e1.message); setSaving(false); return }

    // Hesap hareketlerine ekle (GELİR)
    const ogr = ogrenciler.find(o => o.id === parseInt(ogrenciId))
    const aciklamaMetni = `Öğrenci ödemesi: ${ogr ? ogr.ad + ' ' + ogr.soyad : ''} ${aciklama || ''}`.trim()
    
    const { error: hErr1 } = await supabase.from('hesap_hareketleri').insert({
      tarih, tutar: parseFloat(tutar), tur: 'gelir',
      aciklama: aciklamaMetni,
      dekont_no: dekont, kaynak: 'tahsilat', kaynak_id: tahNew?.id,
      ay: ay, yil: yil,
      okul_id: okulId
    })
    if (hErr1) console.error('Hesap hareketi (gelir) eklenemedi:', hErr1.message)

    // OTOMATİK DENGELEME: Giderler tablosuna ve hareketlerine Ekle
    const dagitimAciklama = `Kurum Havuzu Dağıtımı (${ogr ? ogr.ad + ' ' + ogr.soyad : ''})`
    const { data: gidNew, error: gErr } = await supabase.from('giderler').insert({
      tarih, tutar: parseFloat(tutar), kategori: 'Kurum Havuzu Dağıtımı',
      aciklama: dagitimAciklama, dekont_no: dekont,
      ay: ay, yil: yil,
      okul_id: okulId
    }).select().single()
    if (gErr) console.error('Gider eklenemedi:', gErr.message)

    const { error: hErr2 } = await supabase.from('hesap_hareketleri').insert({
      tarih, tutar: parseFloat(tutar), tur: 'gider',
      aciklama: dagitimAciklama,
      dekont_no: dekont, kaynak: 'giderler', kaynak_id: gidNew?.id,
      ay: ay, yil: yil,
      okul_id: okulId
    })
    if (hErr2) console.error('Hesap hareketi (gider) eklenemedi:', hErr2.message)

    setSaving(false)
    if (ogr) logIslem({ islem: 'ekle', tablo: 'tahsilat', kayit_id: tahNew?.id, aciklama: `Öğrenci #${ogr.id} için ödeme kaydedildi (${parseFloat(tutar).toLocaleString('tr-TR')} ₺)` })
    setMsg('✅ Ödeme kaydedildi!')
    setTimeout(() => setMsg(''), 2500)
    setTutar(''); setAciklama(''); setDekont('')
    setSecilenler([])
    load()
    tahakkukGuncelle()
  }

  const formRef = useRef<HTMLDivElement>(null)

  function hizliOdemeDoldur(o: Ogrenci) {
    const k = gereken(o) - odened(o.id)
    if (k <= 0) { setMsg('ℹ️ Bu öğrencinin borcu bulunmamaktadır.'); return }
    setOgrenciId(String(o.id))
    setTutar(String(k))
    formRef.current?.scrollIntoView({ behavior: 'smooth', block: 'center' })
    setMsg(`💡 ${o.ad} için ödeme formu dolduruldu.`)
  }

  async function topluOdemeKaydet() {
    if (secilenler.length === 0) return
    setConf({
      open: true,
      type: 'toplu',
      title: 'Toplu Ödeme Onayı',
      message: `${secilenler.length} öğrenci için borç kapama ödemesi oluşturulacak. Emin misiniz?`
    })
  }

  async function topluOdemeGercek() {
    setConf(null)
    const okulId = okul?.id ?? profil?.okul_id
    if (!okulId) { setMsg('❌ Oturum bilgisi eksik, sayfayı yenileyin.'); return }

    setSaving(true)
    cancelRef.current = false
    
    const seciliOgrenciler = ogrenciler.filter(o => secilenler.includes(o.id))
    setProgress({ current: 0, total: seciliOgrenciler.length, name: '' })
    
    try {
      const ayX = ay
      const yilX = yil
      
      let count = 0
      let processedCount = 0
      for (const o of seciliOgrenciler) {
        if (cancelRef.current) {
          break
        }
        count++
        setProgress({ current: count, total: seciliOgrenciler.length, name: `${o.ad} ${o.soyad}` })
        const { data: v } = await supabase.from('tahsilat').select('id').eq('ogrenci_id', o.id).eq('ay', ayX).eq('yil', yilX).maybeSingle()
        if (v) continue

        const k = gereken(o) - odened(o.id)
        if (k <= 0) continue

        const { data: tahNew, error } = await supabase.from('tahsilat').insert({
          ogrenci_id: o.id,
          tutar: k,
          tarih,
          aciklama: `${ayLabel(ayX, yilX)} Toplu Ödeme`,
          ay: ayX,
          yil: yilX,
          okul_id: okulId
        }).select().single()

        if (!error && tahNew) {
          processedCount++
          const aciklamaMetni = `Toplu Ödeme: ${o.ad} ${o.soyad}`
          // Gelir Hareketi
          await supabase.from('hesap_hareketleri').insert({
            tarih, tutar: k, tur: 'gelir',
            aciklama: aciklamaMetni,
            kaynak: 'tahsilat', kaynak_id: tahNew.id,
            ay: ay, yil: yil,
            okul_id: okulId
          })

          // Gider ve Dağıtım Hareketi
          const dagitimAciklama = `Kurum Havuzu Dağıtımı (Toplu: ${o.ad} ${o.soyad})`
          const { data: gidNew } = await supabase.from('giderler').insert({
            tarih, tutar: k, kategori: 'Kurum Havuzu Dağıtımı',
            aciklama: dagitimAciklama,
            ay: ay, yil: yil,
            okul_id: okulId
          }).select().single()

          await supabase.from('hesap_hareketleri').insert({
            tarih, tutar: k, tur: 'gider',
            aciklama: dagitimAciklama,
            kaynak: 'giderler', kaynak_id: gidNew?.id,
            ay: ay, yil: yil,
            okul_id: okulId
          })
        }
      }

      if (cancelRef.current) {
        setMsg(`⚠️ İşlem kullanıcı tarafından durduruldu. ${processedCount} adet ödeme kaydedildi.`)
      } else {
        setMsg(`✅ ${processedCount} adet ödeme başarıyla kaydedildi!`)
      }
      setSecilenler([])
      load()
      tahakkukGuncelle()
    } catch (err) {
      setMsg('❌ Hata: ' + hataMesaji(err))
    } finally {
      setSaving(false)
      setProgress(null)
    }
  }

  async function tahsilatSil(id: number) {
    setConf({
      open: true,
      type: 'sil',
      id,
      title: 'Ödeme İptal Onayı',
      message: 'Bu ödeme kaydını ve bağlı kasa hareketini silmek istediğinizden emin misiniz?'
    })
  }

  async function tahsilatSilGercek(id: number) {
    setConf(null)
    setMsg('🔄 Siliniyor...')
    
    try {
      // 1. Tahsilat kaydını al (silmeden önce bilgilerine ihtiyacımız var)
      const { data: tahs, error: fErr } = await supabase.from('tahsilat').select('*, ogrenciler(ad, soyad)').eq('id', id).single()
      if (fErr || !tahs) throw new Error('Tahsilat kaydı bulunamadı')

      const ads = `${tahs.ogrenciler.ad} ${tahs.ogrenciler.soyad}`
      const tag = `Kurum Havuzu Dağıtımı (${ads})`
      const tagToplu = `Kurum Havuzu Dağıtımı (Toplu: ${ads})`

      // 2. Tahsilat kaydını sil
      const { error: e1 } = await supabase.from('tahsilat').delete().eq('id', id)
      if (e1) throw e1

      // 3. Gelir hareketini sil (tahsilat_id bazlı)
      await supabase.from('hesap_hareketleri').delete().eq('kaynak', 'tahsilat').eq('kaynak_id', id)

      // 4. Gider hareketini ve Giderler tablosundaki karşılığını sil (Dağıtım dengesi için)
      // Önce giderler tablosundan bul ve sil (aciklama ve tutar eşleşmesiyle)
      // Açıklama veritabanında şifreli: adaylar tutar ve tarihle çekilip açıklama tarayıcıda karşılaştırılır
      const { data: gidAday } = await supabase.from('giderler')
        .select('id, aciklama')
        .eq('tutar', tahs.tutar)
        .eq('tarih', tahs.tarih)
      const gid = (gidAday || []).find((g: { aciklama: string | null }) => g.aciklama === tag || g.aciklama === tagToplu)

      if (gid) {
        await supabase.from('giderler').delete().eq('id', gid.id)
        await supabase.from('hesap_hareketleri').delete().eq('kaynak', 'giderler').eq('kaynak_id', gid.id)
      } else {
        // Giderler tablosunda yoksa bile hesap_hareketleri'nden açıklamaya göre temizle (fallback)
        const { data: hh } = await supabase.from('hesap_hareketleri').select('id, aciklama').eq('tur', 'gider').eq('tutar', tahs.tutar)
        const silinecek = (hh || []).filter((h: { aciklama: string | null }) => h.aciklama === tag || h.aciklama === tagToplu).map((h: { id: number }) => h.id)
        if (silinecek.length) await supabase.from('hesap_hareketleri').delete().in('id', silinecek)
      }
      
      setMsg('✅ Ödeme ve tüm dağıtım kayıtları başarıyla silindi.')
      load()
      tahakkukGuncelle()
    } catch (err) {
      setMsg('❌ Hata: ' + (hataMesaji(err, 'Silme işlemi tamamlanamadı')))
    }
    
    setTimeout(() => setMsg(''), 4000)
  }

  const ozet = ogrenciler.map(o => {
    const g = gereken(o)
    const od = odened(o.id)
    const kalan = g - od
    const durum = kalan <= 0 ? 'tam' : od > 0 ? 'kismi' : 'odenmedi'
    // Bu ayki tahsilatı bul (iptal butonu için)
    const sonTahsilat = tahsilatlar.find(t => t.ogrenci_id === o.id)
    return { ogrenci: o, gereken: g, odenen: od, kalan, durum, tahsilatId: sonTahsilat?.id }
  })

  const filtrelenmis = ozet.filter(r => {
    const matchFiltre = filtre === 'borclu'
      ? r.kalan > 0
      : filtre === 'odendi'
      ? r.kalan <= 0 && r.gereken > 0
      : true
    const matchSinif = !sinifFiltre || r.ogrenci.sinif === sinifFiltre
    return matchFiltre && matchSinif
  }).sort((a, b) => {
    const nameA = (a.ogrenci.ad + ' ' + a.ogrenci.soyad).toLocaleLowerCase('tr')
    const nameB = (b.ogrenci.ad + ' ' + b.ogrenci.soyad).toLocaleLowerCase('tr')
    return nameA.localeCompare(nameB, 'tr')
  })

  const toplamGereken = ozet.reduce((s, r) => s + r.gereken, 0)
  const toplamOdenen = ozet.reduce((s, r) => s + r.odenen, 0)
  const toplamKalan = ozet.reduce((s, r) => s + Math.max(r.kalan, 0), 0)

  // Ekrandaki (filtrelenmiş) ödeme durumu listesi, ortak PDF stilinde
  const handlePdf = async () => {
    const { pdf, autoTable } = await pdfHazirla('portrait')
    const filtreAdi = filtre === 'borclu' ? 'Borcu olanlar' : filtre === 'odendi' ? 'Tam ödeyenler' : 'Tüm öğrenciler'
    const y = pdfBaslik(pdf, {
      kurum: ayarlar?.kurum_adi || okul?.ad,
      baslik: 'Ödeme durumu listesi',
      alt: `${ayLabel(ay, yil)} · ${isGunu} iş günü · ${filtreAdi}${sinifFiltre ? ` · Sınıf: ${sinifFiltre}` : ''}`,
    })
    const durumYazi = (r: typeof ozet[number]) => r.ogrenci.ucretsiz_mi ? 'Ücretsiz' : r.durum === 'tam' ? 'Ödendi' : r.durum === 'kismi' ? 'Kısmi' : 'Ödenmedi'
    const top = (fn: (r: typeof ozet[number]) => number) => fmtTL(filtrelenmis.reduce((t, r) => t + fn(r), 0))
    autoTable(pdf, pdfTablo({
      head: [['Sıra', 'Öğrenci', 'Sınıf', 'Gereken (TL)', 'Ödenen (TL)', 'Kalan (TL)', 'Durum']],
      body: filtrelenmis.map((r, i) => [
        i + 1,
        `${r.ogrenci.ad} ${r.ogrenci.soyad}${r.ogrenci.aktif === false ? ' (Ayrıldı)' : ''}`,
        r.ogrenci.sinif || '-',
        fmtTL(r.gereken), fmtTL(r.odenen), fmtTL(Math.max(r.kalan, 0)), durumYazi(r),
      ]),
      foot: [[{ content: 'Toplam', colSpan: 3 }, top(r => r.gereken), top(r => r.odenen), top(r => Math.max(r.kalan, 0)), '']],
      startY: y,
      columnStyles: { 0: { cellWidth: 10, halign: 'center' }, 2: { cellWidth: 18 }, 3: { cellWidth: 27, halign: 'right' }, 4: { cellWidth: 27, halign: 'right' }, 5: { cellWidth: 27, halign: 'right' }, 6: { cellWidth: 20, halign: 'center' } },
      didParseCell: (d) => {
        if (d.section !== 'body' && d.column.index >= 3 && d.column.index <= 5) d.cell.styles.halign = 'right'
        const r = filtrelenmis[d.row.index]
        if (d.section === 'body' && r && d.column.index === 6) {
          d.cell.styles.fontStyle = 'bold'
          if (!r.ogrenci.ucretsiz_mi && r.durum !== 'tam') d.cell.styles.textColor = r.durum === 'kismi' ? [138, 82, 0] : PDF_RENK.hata
        }
      },
    }))
    pdfImza(pdf, { ...ayarlar, mudur_unvani: ayarlar?.mudur_unvani || 'Okul Müdürü / Kulüp Başkanı' }, pdfSonY(pdf))
    pdfAc(pdf, 'Ödeme durumu')
  }

  const excelAktar = () => excelIndir(`Odeme_Durumu_${ayLabel(ay, yil).replace(/\s+/g, '_')}`, 'Ödeme durumu',
    ['Sıra', 'Ad', 'Soyad', 'Sınıf', 'Gereken (TL)', 'Ödenen (TL)', 'Kalan (TL)', 'Durum'],
    filtrelenmis.map((r, i) => [i + 1, r.ogrenci.ad, r.ogrenci.soyad, r.ogrenci.sinif, Math.round(r.gereken * 100) / 100, Math.round(r.odenen * 100) / 100, Math.round(Math.max(r.kalan, 0) * 100) / 100,
      r.ogrenci.ucretsiz_mi ? 'Ücretsiz' : r.durum === 'tam' ? 'Ödendi' : r.durum === 'kismi' ? 'Kısmi' : 'Ödenmedi']))

  return (
    <div>
      <Topbar
        title="Aidat Takibi"
        sub={`${ayLabel(ay, yil)} — Aylık tahsilat`}
        actions={
          <>
          <button 
            className="btn btn-secondary btn-sm no-print" 
            onClick={handlePdf}
            disabled={loading}
            style={{ display: 'inline-flex', alignItems: 'center', gap: 6 }}
          >
            <FileDown size={16} />
            <span>PDF</span>
          </button>
          <button className="btn btn-secondary btn-sm no-print" onClick={excelAktar} disabled={loading} style={{ display: 'inline-flex', alignItems: 'center', gap: 6 }}>
            <FileSpreadsheet size={16} />
            <span>Excel</span>
          </button>
          </>
        }
      />
      <div style={{ padding: 28 }}>
        {/* Özet istatistikler */}
        <div style={{ display: 'grid', gridTemplateColumns: 'repeat(3,1fr)', gap: 14, marginBottom: 20 }}>
          <div className="stat-card">
            <div className="stat-label">Toplam gereken</div>
            <div className="stat-value">{fmtTL(toplamGereken)}</div>
            <div className="stat-sub">{ayLabel(ay, yil)}, {isGunu} iş günü</div>
          </div>
          <div className={`stat-card${toplamOdenen > 0 ? ' teal' : ''}`}>
            <div className="stat-label">Toplam ödenen</div>
            <div className="stat-value">{fmtTL(toplamOdenen)}</div>
            <div className="stat-sub">{tahsilatlar.length} adet tahsilat</div>
          </div>
          {/* Ayın ilk 10 günü kalan tutar "borç" sayılmaz; kırmızı yalnızca gecikmede */}
          <div className={`stat-card${toplamKalan > 0 && !aidatErken ? ' red' : ''}`}>
            <div className="stat-label">{aidatErken ? 'Beklenen' : 'Kalan borç'}</div>
            <div className="stat-value">{fmtTL(toplamKalan)}</div>
            <div className="stat-sub">{ozet.filter(r => r.kalan > 0).length} öğrenci {aidatErken ? 'henüz ödemedi' : 'borçlu'}</div>
          </div>
        </div>

        {/* Ödeme kayıt formu */}
        <div ref={formRef} className="card">
          <div className="card-title" style={{ display: 'flex', alignItems: 'center', gap: 8 }}>
            <Wallet size={20} style={{ color: 'var(--accent)' }} />
            <span>Ödeme Kaydet</span>
          </div>
          {msg && !progress && <div className={`alert ${msg.startsWith('✅') ? 'alert-success' : 'alert-danger'}`}>{msg}</div>}
          {progress && (
            <div className="alert alert-info" style={{ display: 'flex', flexDirection: 'column', gap: 12, padding: '16px 20px', alignItems: 'stretch' }}>
              <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center' }}>
                <span style={{ fontSize: 14 }}>🔄 <strong>{progress.name}</strong> işleniyor...</span>
                <span className="fw-600" style={{ fontSize: 15, color: 'var(--info)' }}>{progress.current} / {progress.total}</span>
              </div>
              <div style={{ display: 'flex', alignItems: 'center', gap: 15, width: '100%' }}>
                <div className="prog-bar" style={{ flex: 1, height: 10, marginTop: 0, background: 'rgba(0,0,0,0.08)' }}>
                  <div className="prog-fill" style={{ width: `${(progress.current / progress.total) * 100}%`, boxShadow: '0 0 10px rgba(35,71,217,0.3)' }}></div>
                </div>
                <button 
                  className="btn" 
                  onClick={() => (cancelRef.current = true)}
                  style={{ 
                    height: 28, padding: '0 14px', fontSize: 12,
                    background: 'white', color: 'var(--danger)',
                    border: '1px solid var(--danger-border)',
                    borderRadius: 6, transition: 'all 0.2s',
                    boxShadow: '0 1px 2px rgba(0,0,0,0.05)'
                  }}
                  onMouseOver={(e) => { e.currentTarget.style.background = 'var(--danger-light)'; e.currentTarget.style.transform = 'translateY(-1px)'; }}
                  onMouseOut={(e) => { e.currentTarget.style.background = 'white'; e.currentTarget.style.transform = 'translateY(0)'; }}
                >
                  🛑 İşlemi Durdur
                </button>
              </div>
            </div>
          )}
          <div style={{ display: 'flex', gap: 10, flexWrap: 'wrap', marginBottom: 10 }}>
            <div style={{ flex: 2, minWidth: 200 }}>
              <label htmlFor="odeme-ogrenci" className="form-label">Öğrenci</label>
              <select id="odeme-ogrenci" className="form-select" required value={ogrenciId} onChange={e => {
                setOgrenciId(e.target.value)
                if (e.target.value) {
                  const o = ogrenciler.find(o => o.id === parseInt(e.target.value))
                  if (o) setTutar(String(gereken(o)))
                }
              }}>
                <option value="">-- Seçin --</option>
                {ogrenciler.filter(o => o.aktif !== false).map(o => (
                  <option key={o.id} value={o.id}>
                    {o.ad} {o.soyad} {o.aktif === false ? '(Ayrıldı) ' : ''}({o.sinif || '?'}) — Gereken: {fmtTL(gereken(o))}
                  </option>
                ))}
              </select>
            </div>
            <div style={{ width: 130 }}>
              <label htmlFor="odeme-tutar" className="form-label">Tutar (₺)</label>
              <input id="odeme-tutar" className="form-input" required type="number" step="0.01" min="0" value={tutar} onChange={e => setTutar(e.target.value)} />
            </div>
            <div style={{ width: 150 }}>
              <label htmlFor="odeme-tarih" className="form-label">Tarih</label>
              <input id="odeme-tarih" className="form-input" required type="date" value={tarih} onChange={e => setTarih(e.target.value)} />
            </div>
            <div style={{ width: 120 }}>
              <label htmlFor="odeme-dekont" className="form-label">Dekont No</label>
              <input id="odeme-dekont" className="form-input" value={dekont} onChange={e => setDekont(e.target.value)} />
            </div>
            <div style={{ flex: 2, minWidth: 160 }}>
              <label htmlFor="odeme-aciklama" className="form-label">Açıklama</label>
              <input id="odeme-aciklama" className="form-input" placeholder="Ödeme açıklaması" value={aciklama} onChange={e => setAciklama(e.target.value)} />
            </div>
          </div>
          <div style={{ textAlign: 'right' }}>
            <button 
              className="btn btn-primary" 
              onClick={odemeKaydet} 
              disabled={saving}
              style={{ display: 'inline-flex', alignItems: 'center', gap: 6 }}
            >
              {saving ? (
                <>
                  <Loader2 size={16} className="animate-spin" />
                  <span>İşlem Yapılıyor...</span>
                </>
              ) : (
                <>
                  <Save size={16} />
                  <span>Ödemeyi Kaydet</span>
                </>
              )}
            </button>
          </div>
        </div>

        {/* Ödeme durumu tablosu */}
        <div className="card">
          <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: 12, flexWrap: 'wrap', gap: 12 }}>
            <div className="card-title" style={{ marginBottom: 0 }}>Ödeme Durumu</div>
            <div style={{ display: 'flex', gap: 8, flexWrap: 'wrap', alignItems: 'center' }}>
              <button 
                className="btn btn-secondary btn-sm no-print" 
                onClick={() => setShowHistory(true)}
                style={{ backgroundColor: 'var(--bg2)', border: '1px solid var(--border)' }}
              >
                <div style={{ display: 'inline-flex', alignItems: 'center', gap: 6 }}>
                  <History size={14} />
                  <span>Ödeme Geçmişi</span>
                </div>
              </button>
              <select className="form-select" style={{ width: 140 }} value={sinifFiltre} onChange={e => setSinifFiltre(e.target.value)}>
                <option value="">Tüm Sınıflar</option>
                {siniflar.map((s, i) => (
                  <option key={i} value={s.ad}>{s.ad}</option>
                ))}
              </select>
              <select className="form-select" style={{ width: 160 }} value={filtre} onChange={e => setFiltre(e.target.value)}>
                <option value="hepsi">Tüm Ödemeler</option>
                <option value="borclu">Borcu Olanlar</option>
                <option value="odendi">Tam Ödeyenler</option>
              </select>
              {secilenler.length > 0 && (
                <button 
                  className="btn btn-primary" 
                  style={{ background: 'var(--success)', borderColor: 'var(--success)' }}
                  onClick={topluOdemeKaydet}
                  disabled={saving}
                >
                  <CheckCircle2 size={14} />
                  <span>Seçilenleri Öde ({secilenler.length})</span>
                </button>
              )}
            </div>
          </div>
          <div style={{ overflowX: 'auto' }}>
            <table className="data-table">
              <thead>
                <tr>
                  <th style={{ width: 40 }}>
                    <input 
                      type="checkbox" 
                      checked={secilenler.length > 0 && secilenler.length === filtrelenmis.length}
                      onChange={e => {
                        if (e.target.checked) setSecilenler(filtrelenmis.map(r => r.ogrenci.id))
                        else setSecilenler([])
                      }}
                    />
                  </th>
                  <th>Öğrenci</th><th style={{ width: 100 }}>Sınıf</th>
                  <th className="td-num" style={{ width: 110 }}>Gereken (₺)</th>
                  <th className="td-num" style={{ width: 110 }}>Ödenen (₺)</th>
                  <th className="td-num" style={{ width: 110 }}>Kalan (₺)</th>
                  <th style={{ textAlign: 'center', width: 125 }}>Durum</th>
                  <th style={{ textAlign: 'center', width: 90 }}>Aksiyon</th>
                </tr>
              </thead>
              <tbody>
                {filtrelenmis.map(r => (
                  <tr key={r.ogrenci.id}>
                    <td>
                      <input 
                        type="checkbox" 
                        checked={secilenler.includes(r.ogrenci.id)} 
                        onChange={e => {
                          if (e.target.checked) setSecilenler(s => [...s, r.ogrenci.id])
                          else setSecilenler(s => s.filter(id => id !== r.ogrenci.id))
                        }}
                      />
                    </td>
                    <td>
                      <strong>{r.ogrenci.ad} {r.ogrenci.soyad}</strong>
                      {r.ogrenci.aktif === false && <span style={{ color: 'var(--danger)', fontSize: 11.5, marginLeft: 6 }}> (Ayrıldı)</span>}
                      {r.ogrenci.gunluk_saat && (
                        <span style={{ fontSize: 11, marginLeft: 8, padding: '1px 4px', background: '#e9ecef', borderRadius: 4, color: '#495057', border: '1px solid #dee2e6' }}>
                          {r.ogrenci.gunluk_saat} Saat
                        </span>
                      )}
                    </td>
                    <td>{r.ogrenci.sinif || '-'}</td>
                    <td className="td-num">{fmtTL(r.gereken)}</td>
                    <td className="td-num">{fmtTL(r.odenen)}</td>
                    <td className="td-num fw-600" style={{ color: r.kalan > 0 ? (aidatErken ? 'var(--text)' : 'var(--danger)') : r.gereken > 0 ? 'var(--success)' : 'var(--text3)' }}>
                      {r.kalan > 0 ? fmtTL(r.kalan) : fmtTL(0)}
                    </td>
                    <td>
                      <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'center', gap: 6 }}>
                        {r.ogrenci.ucretsiz_mi ? (
                          <Badge variant="blue">Ücretsiz</Badge>
                        ) : r.durum === 'tam' ? (
                          <Badge variant="green">Ödendi</Badge>
                        ) : r.durum === 'kismi' ? (
                          <Badge variant="orange">Kısmi</Badge>
                        ) : (
                          <Badge variant={aidatErken ? 'gray' : 'red'}>{aidatErken ? 'Bekleniyor' : 'Ödenmedi'}</Badge>
                        )}
                      </div>
                    </td>
                    <td style={{ textAlign: 'center' }}>
                      {r.tahsilatId ? (
                        <button 
                          className="btn btn-outline-danger btn-sm" 
                          title="Ödemeyi İptal Et"
                          onClick={() => tahsilatSil(r.tahsilatId!)}
                          style={{ minWidth: 80, display: 'inline-flex', alignItems: 'center', justifyContent: 'center', gap: 4 }}
                        >
                          <Trash2 size={12} />
                          <span>İptal Et</span>
                        </button>
                      ) : (
                        <button 
                          className="btn btn-secondary btn-sm" 
                          title="Ödeme Formunu Doldur"
                          onClick={() => hizliOdemeDoldur(r.ogrenci)}
                          disabled={r.kalan <= 0}
                          style={{ minWidth: 80, display: 'inline-flex', alignItems: 'center', justifyContent: 'center', gap: 4 }}
                        >
                          <Wallet size={12} />
                          <span>Öde</span>
                        </button>
                      )}
                    </td>
                  </tr>
                ))}
                <tr className="sum-row">
                  <td colSpan={3}>TOPLAM</td>
                  <td className="td-num">{fmtTL(filtrelenmis.reduce((s, r) => s + r.gereken, 0))}</td>
                  <td className="td-num">{fmtTL(filtrelenmis.reduce((s, r) => s + r.odenen, 0))}</td>
                  <td className="td-num">{fmtTL(filtrelenmis.reduce((s, r) => s + Math.max(r.kalan, 0), 0))}</td>
                  <td />
                </tr>
              </tbody>
            </table>
          </div>
        </div>

      </div>

      {/* ÖDEME GEÇMİŞİ MODAL */}
      {showHistory && (
        <div style={{
          position: 'fixed', top: 0, left: 0, width: '100%', height: '100%',
          backgroundColor: 'rgba(0,0,0,0.5)', zIndex: 1000,
          display: 'flex', alignItems: 'center', justifyContent: 'center',
          backdropFilter: 'blur(4px)'
        }}>
          <div className="card" style={{
            width: '90%', maxWidth: '1000px', maxHeight: '90vh', overflowY: 'auto',
            position: 'relative', boxShadow: '0 20px 40px rgba(0,0,0,0.3)'
          }}>
            <button 
              onClick={() => setShowHistory(false)}
              style={{ position: 'absolute', top: 15, right: 15, border: 'none', background: 'none', cursor: 'pointer', color: 'var(--text3)', display: 'inline-flex', padding: 0 }}
              aria-label="Kapat"
            >
              <X size={22} />
            </button>
            <div className="card-title" style={{ display: 'flex', alignItems: 'center', gap: 8 }}>
              <History size={20} style={{ color: 'var(--accent)' }} />
              <span>{ayLabel(ay, yil)} Ödeme Geçmişi</span>
            </div>
            {loading ? <div className="alert alert-info">⏳ Yükleniyor...</div> : tahsilatlar.length === 0 ? (
              <div className="empty-state">
                <EmptyPayments width={200} />
                <p>Bu ay henüz ödeme kaydı yok</p>
              </div>
            ) : (
              <div style={{ overflowX: 'auto' }}>
                <table className="data-table">
                  <thead>
                    <tr><th>Tarih</th><th>Öğrenci</th><th>Açıklama</th><th>Dekont</th><th className="td-num">Tutar (₺)</th><th>İşlem</th></tr>
                  </thead>
                  <tbody>
                    {tahsilatlar.map(t => {
                      const o = ogrenciler.find(x => x.id === t.ogrenci_id)
                      return (
                        <tr key={t.id}>
                          <td>{tarihFmt(t.tarih)}</td>
                          <td>
                            {o ? o.ad + ' ' + o.soyad : '?'}
                            {o?.aktif === false && <span style={{ color: 'var(--danger)', fontSize: 11.5, marginLeft: 6 }}> (Ayrıldı)</span>}
                          </td>
                          <td>{t.aciklama || '-'}</td>
                          <td style={{ fontSize: 12 }}>{t.dekont_no || '-'}</td>
                          <td className="td-num fw-600" style={{ color: 'var(--success)' }}>{fmtTL(Number(t.tutar))}</td>
                          <td>
                            <button 
                              className="btn btn-danger btn-sm" 
                              onClick={() => tahsilatSil(t.id)}
                              style={{ display: 'inline-flex', alignItems: 'center', gap: 6 }}
                            >
                              <Trash2 size={14} />
                              <span>Sil</span>
                            </button>
                          </td>
                        </tr>
                      )
                    })}
                  </tbody>
                </table>
              </div>
            )}
            <div style={{ textAlign: 'right', marginTop: 20 }}>
              <button className="btn btn-secondary" onClick={() => setShowHistory(false)}>Kapat</button>
            </div>
          </div>
        </div>
      )}
      {conf?.open && (
        <ConfirmModal
          baslik={conf.title}
          mesaj={conf.message}
          onayMetni={conf.type === 'sil' ? 'Evet, İptal Et' : 'Evet, Öde'}
          tehlikeli={conf.type === 'sil'}
          onOnayla={() => {
            if (conf.type === 'sil') tahsilatSilGercek(conf.id!)
            else if (conf.type === 'toplu') topluOdemeGercek()
          }}
          onIptal={() => setConf(null)}
        />
      )}
    </div>
  )
}
