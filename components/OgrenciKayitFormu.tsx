'use client'
// Tek öğrenci kayıt formu: kulüp ve okul öğrencisi aynı yerden kaydedilir.
// "Yeni Kayıt" sayfasında gömülü, Öğrenciler / Okul Öğrencileri listelerinde pencere olarak açılır.
// Aynı T.C. ile arşivde (silinmiş) ya da diğer türde kayıt varsa yeni satır açılmaz (veritabanı T.C.'yi okul
// içinde tekil tutar); o kayıt formdaki bilgilerle güncellenip seçilen türe geri getirilir, geçmiş ödemeler korunur.
import { useMemo, useState } from 'react'
import { X, Save, UserPlus, GraduationCap, School, Users, RotateCcw } from 'lucide-react'
import { supabase } from '@/lib/supabase'
import { perdeKapat } from '@/lib/perdeKapat'
import { logIslem } from '@/lib/audit'
import { useAuth } from '@/lib/AuthContext'
import { useYukleme } from '@/lib/useYukleme'
import { useDegisince } from '@/lib/useDegisince'
import type { Ogrenci, OgrenciTuru, Personel } from '@/lib/types'

type Form = Partial<Ogrenci>
type Cakisan = Pick<Ogrenci, 'id' | 'ad' | 'soyad' | 'aktif' | 'ogrenci_turu'> & { neden: 'tc' | 'ad' }

const YENI_KOLONLAR = ['baba_adi', 'baba_tel', 'anne_tc', 'baba_tc', 'anne_meslek', 'baba_meslek', 'kayit_tarihi'] as const
const bugun = () => {
  const d = new Date()
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`
}
const bosForm = (tur?: OgrenciTuru, onceki?: Form): Form => ({
  ogrenci_turu: tur, kayit_tarihi: onceki?.kayit_tarihi || bugun(), sinif: onceki?.sinif || '',
  ad: '', soyad: '', tc: '', ogretmen: onceki?.ogretmen || '', kardes_indirimi: undefined, ucretsiz_mi: false, ucretsiz_nedeni: '',
  anne_adi: '', anne_tc: '', anne_tel: '', anne_meslek: '', baba_adi: '', baba_tc: '', baba_tel: '', baba_meslek: '', veli_eposta: '',
})
const turAdi = (t?: OgrenciTuru | null) => (t === 'okul' ? 'okul' : 'kulüp')
const metin = (v: unknown) => (typeof v === 'string' ? v.trim() : '')
const yaziyaCevir = (v: unknown) => metin(v) || null

interface Props {
  /** Düzenlenecek kayıt; yoksa yeni kayıt */
  editItem?: Ogrenci | null
  /** Listeden açılınca tür önceden seçili gelir. Yeni Kayıt sayfasında boş: kullanıcı seçer. */
  varsayilanTur?: OgrenciTuru
  /** Verilirse form pencere olarak açılır */
  onKapat?: () => void
  onKaydedildi: (mesaj: string) => void
}

export default function OgrenciKayitFormu({ editItem = null, varsayilanTur, onKapat, onKaydedildi }: Props) {
  const { okul, profil } = useAuth()
  const okulId = okul?.id ?? profil?.okul_id ?? null
  const pencere = !!onKapat

  const [form, setForm] = useState<Form>(() => editItem ? { ...editItem, ogrenci_turu: editItem.ogrenci_turu || 'kulup' } : bosForm(varsayilanTur))
  const [saving, setSaving] = useState(false)
  const [msg, setMsg] = useState('')
  const [cakisan, setCakisan] = useState<Cakisan | null>(null)
  const [kulupSiniflari, setKulupSiniflari] = useState<string[]>([])
  const [okulSiniflari, setOkulSiniflari] = useState<string[]>([])
  const [okulOgretmenleri, setOkulOgretmenleri] = useState<string[]>([])
  const [personel, setPersonel] = useState<Pick<Personel, 'ad' | 'gorev' | 'aktif'>[]>([])

  useDegisince(editItem?.id ?? null, () => { setForm(editItem ? { ...editItem, ogrenci_turu: editItem.ogrenci_turu || 'kulup' } : bosForm(varsayilanTur)); setCakisan(null); setMsg('') })

  useYukleme(async () => {
    const [{ data: sin }, { data: per }, { data: ogr }] = await Promise.all([
      supabase.from('siniflar').select('ad').eq('aktif', true).order('ad'),
      supabase.from('personel').select('ad, gorev, aktif').order('ad'),
      supabase.from('ogrenciler').select('sinif, ogretmen, ogrenci_turu'),
    ])
    setKulupSiniflari((sin || []).map((s: { ad: string }) => s.ad))
    setPersonel((per || []).filter((p: { aktif?: boolean }) => p.aktif !== false))
    const okullar = (ogr || []).filter((o: { ogrenci_turu?: string }) => o.ogrenci_turu === 'okul') as { sinif?: string; ogretmen?: string }[]
    const tekil = (l: (string | undefined)[]) => Array.from(new Set(l.filter(Boolean) as string[])).sort((a, b) => a.localeCompare(b, 'tr'))
    setOkulSiniflari(tekil(okullar.map(o => o.sinif)))
    setOkulOgretmenleri(tekil(okullar.map(o => o.ogretmen)))
  }, [])

  // Kulüp öğretmenleri: başkan, koordinatör, öğretmen, usta öğretici (görev sırasıyla)
  const ogretmenListesi = useMemo(() => {
    const oncelik = (g = '') => {
      const k = g.toLocaleLowerCase('tr')
      if (k.includes('başkan') && !k.includes('yardımcısı') && !k.includes('yrd')) return 1
      if (k.includes('yardımcısı') || k.includes('yrd') || k.includes('müdür')) return 2
      if (k.includes('koordinatör')) return 3
      if (k.includes('öğretmen')) return 4
      if (k.includes('usta')) return 5
      return 6
    }
    return personel
      .filter(p => /başkan|öğretmen|usta|koordinatör/.test((p.gorev || '').toLocaleLowerCase('tr')))
      .sort((a, b) => oncelik(a.gorev) - oncelik(b.gorev) || a.ad.localeCompare(b.ad, 'tr'))
  }, [personel])

  const tur = form.ogrenci_turu
  const kulup = tur === 'kulup'
  const setF = (key: keyof Ogrenci, val: unknown) => { setForm(f => ({ ...f, [key]: val })); setCakisan(null) }

  function dogrula(): string | null {
    if (!tur) return 'Kayıt türünü seçin: kulüp öğrencisi mi, okul öğrencisi mi?'
    if (!metin(form.ad) || !metin(form.soyad)) return 'Öğrencinin adı ve soyadı zorunlu.'
    if (!metin(form.sinif)) return 'Sınıf zorunlu.'
    if (!form.kayit_tarihi) return 'Kayıt tarihi zorunlu.'
    if (kulup && (form.kardes_indirimi === undefined || form.kardes_indirimi === null)) return 'Kardeş indirimi seçimi zorunlu.'
    for (const [alan, ad] of [['tc', 'Öğrencinin'], ['anne_tc', 'Annenin'], ['baba_tc', 'Babanın']] as const) {
      const v = metin(form[alan]).replace(/\s/g, '')
      if (v && !/^\d{11}$/.test(v)) return `${ad} T.C. kimlik numarası 11 haneli rakam olmalı.`
    }
    const eposta = metin(form.veli_eposta)
    if (eposta && !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(eposta)) return 'Veli e-posta adresi geçersiz.'
    if (!okulId) return 'Oturum bilgisi eksik, sayfayı yenileyin.'
    return null
  }

  function veri() {
    const sinif = metin(form.sinif)
    return {
      ad: metin(form.ad).toLocaleUpperCase('tr'),
      soyad: metin(form.soyad).toLocaleUpperCase('tr'),
      tc: metin(form.tc).replace(/\s/g, '') || null,
      sinif: kulup ? sinif : sinif.toLocaleUpperCase('tr'),
      ogretmen: yaziyaCevir(form.ogretmen),
      kayit_tarihi: form.kayit_tarihi || null,
      anne_adi: yaziyaCevir(form.anne_adi), anne_tc: metin(form.anne_tc).replace(/\s/g, '') || null,
      anne_tel: yaziyaCevir(form.anne_tel), anne_meslek: yaziyaCevir(form.anne_meslek),
      baba_adi: yaziyaCevir(form.baba_adi), baba_tc: metin(form.baba_tc).replace(/\s/g, '') || null,
      baba_tel: yaziyaCevir(form.baba_tel), baba_meslek: yaziyaCevir(form.baba_meslek),
      veli_eposta: metin(form.veli_eposta).toLocaleLowerCase('en') || null,
      ogrenci_turu: tur as OgrenciTuru,
      kardes_indirimi: kulup ? !!form.kardes_indirimi : false,
      ucretsiz_mi: kulup ? !!form.ucretsiz_mi : false,
      ucretsiz_nedeni: kulup && form.ucretsiz_mi ? yaziyaCevir(form.ucretsiz_nedeni) : null,
      gunluk_saat: kulup ? (form.gunluk_saat ?? null) : null,
      ...(editItem && 'veli_ad' in form ? { veli_ad: yaziyaCevir(form.veli_ad) } : {}),
    }
  }

  /** Aynı çocuğun başka bir kaydı: önce T.C. ile (arşiv dahil), T.C. yoksa ad-soyad ile */
  async function cakisanBul(d: ReturnType<typeof veri>): Promise<Cakisan | null> {
    const alanlar = 'id, ad, soyad, aktif, ogrenci_turu'
    if (d.tc) {
      // T.C. şifreliyse sorgu kör indekse (tc_bidx) çevrilir: lib/kisiselVeriIstemci.ts
      const { data } = await supabase.from('ogrenciler').select(alanlar).eq('tc', d.tc)
      const k = (data || []).find((o: { id: number }) => o.id !== editItem?.id)
      return k ? { ...k, neden: 'tc' } : null
    }
    // Ad ve soyad veritabanında şifreli: karşılaştırma çözülmüş liste üzerinden tarayıcıda yapılır
    const { data } = await supabase.from('ogrenciler').select(alanlar)
    const adaylar = ((data || []) as Cakisan[]).filter(o => o.id !== editItem?.id
      && (o.ad || '').toLocaleUpperCase('tr') === d.ad && (o.soyad || '').toLocaleUpperCase('tr') === d.soyad)
    const k = adaylar.find(o => o.aktif !== false) || adaylar[0]
    return k ? { ...k, neden: 'ad' } : null
  }

  async function yaz(d: ReturnType<typeof veri>, hedefId: number | null) {
    const kayit = hedefId ? { ...d, aktif: true } : { ...d, aktif: true, okul_id: okulId }
    const gonder = (k: Record<string, unknown>) => hedefId
      ? supabase.from('ogrenciler').update(k).eq('id', hedefId)
      : supabase.from('ogrenciler').insert(k)
    let { error } = await gonder(kayit)
    let eksikKolon = false
    // Veritabanı güncellemesi (migration_ogrenci_veli_bilgileri_ise_giris.sql) yapılmadıysa yeni alanlar olmadan kaydet
    if (error && YENI_KOLONLAR.some(k => error!.message.includes(k))) {
      const sade: Record<string, unknown> = { ...kayit }
      YENI_KOLONLAR.forEach(k => delete sade[k])
      ;({ error } = await gonder(sade))
      eksikKolon = !error
    }
    return { error, eksikKolon }
  }

  async function kaydet(birlestir: Cakisan | null = null, ayriKayit = false) {
    const hata = dogrula()
    if (hata) { setMsg('❌ ' + hata); return }
    const d = veri()
    setSaving(true); setMsg('')

    if (!birlestir && !ayriKayit) {
      const k = await cakisanBul(d)
      if (k) {
        const ayniTurAktif = k.aktif !== false && (k.ogrenci_turu || 'kulup') === d.ogrenci_turu
        setSaving(false)
        if (editItem && k.neden === 'tc') { setMsg(`❌ Bu T.C. başka bir öğrencide kayıtlı: ${k.ad} ${k.soyad}${k.aktif === false ? ' (arşivde)' : ''}.`); return }
        if (ayniTurAktif && (k.neden === 'tc' || !editItem)) {
          setMsg(`❌ ${k.ad} ${k.soyad} zaten ${turAdi(k.ogrenci_turu)} öğrencisi olarak kayıtlı.`)
          return
        }
        if (!editItem) { setCakisan(k); return }
      }
    }

    const hedefId = birlestir ? birlestir.id : editItem?.id ?? null
    // Arşivdeki / diğer türdeki kaydı geri getirirken formda boş bırakılan alanlar eski kayıttan korunur
    const gidecek = birlestir
      ? Object.fromEntries(Object.entries(d).filter(([, v]) => v !== null && v !== '')) as ReturnType<typeof veri>
      : d
    const { error, eksikKolon } = await yaz(gidecek, hedefId)
    setSaving(false)
    if (error) {
      if (error.code === '23505' && /tc/i.test(error.message)) {
        setMsg('❌ Bu T.C. ile kayıtlı bir öğrenci zaten var (silinenler dahil). Öğrenciler › Silinenler / Arşiv listesine bakın.')
        return
      }
      setMsg('❌ Kayıt hatası: ' + error.message)
      return
    }

    const adSoyad = `${d.ad} ${d.soyad}`
    const ne = birlestir
      ? (birlestir.aktif === false ? 'arşivden geri getirildi' : `${turAdi(birlestir.ogrenci_turu)} öğrenciliğinden ${turAdi(d.ogrenci_turu)} öğrenciliğine alındı`)
      : editItem ? 'güncellendi' : 'kaydedildi'
    logIslem({ islem: editItem ? 'guncelle' : birlestir ? 'guncelle' : 'ekle', tablo: 'ogrenciler', kayit_id: hedefId ?? undefined, aciklama: `${hedefId ? `Öğrenci #${hedefId}` : 'Yeni öğrenci'} (${turAdi(d.ogrenci_turu)} öğrencisi) ${ne}` })
    const mesaj = `✅ ${adSoyad} ${turAdi(d.ogrenci_turu)} öğrencisi olarak ${ne}.` +
      (eksikKolon ? ' ⚠️ Anne-baba T.C./meslek, baba bilgileri ve kayıt tarihi kaydedilemedi: veritabanında supabase/migration_ogrenci_veli_bilgileri_ise_giris.sql çalıştırılmalı.' : '')
    setCakisan(null)
    if (!editItem && !pencere) {
      // Arka arkaya kayıt için tür, sınıf, öğretmen ve tarih korunur
      setForm(f => bosForm(f.ogrenci_turu, f))
    }
    onKaydedildi(mesaj)
  }

  const alan = (etiket: string, zorunlu = false) => (
    <label className="form-label" style={{ fontWeight: 600, display: 'block', marginBottom: 6 }}>
      {etiket}{zorunlu && <span style={{ color: 'var(--danger)' }}> *</span>}
    </label>
  )
  const girdi = (key: keyof Ogrenci, ozellik: React.InputHTMLAttributes<HTMLInputElement> = {}) => (
    <input className="form-input" style={{ width: '100%' }} value={(form[key] as string | number | undefined) ?? ''} onChange={e => setF(key, e.target.value)} {...ozellik} />
  )

  const govde = (
    <>
      {msg && <div className={`alert ${msg.startsWith('✅') ? 'alert-success' : 'alert-danger'}`} style={{ marginBottom: 18 }}>{msg}</div>}

      <Bolum baslik="Kayıt türü" zorunlu>
        <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: 12 }} role="radiogroup" aria-label="Kayıt türü">
          {([
            ['kulup', 'Kulüp öğrencisi', 'Aidat, yoklama, ders programı ve kulüp tahsilatları', <Users key="k" size={20} />],
            ['okul', 'Okul öğrencisi', 'Kulübe kayıtlı değil; yalnız okul tahsilatları (kırtasiye, etkinlik…)', <School key="o" size={20} />],
          ] as const).map(([deger, baslik, aciklama, simge]) => {
            const secili = tur === deger
            return (
              <button key={deger} type="button" role="radio" aria-checked={secili} onClick={() => setF('ogrenci_turu', deger)}
                style={{ textAlign: 'left', display: 'flex', gap: 10, alignItems: 'flex-start', padding: '12px 14px', borderRadius: 12, cursor: 'pointer', background: secili ? 'var(--accent-lighter)' : 'var(--surface, #fff)', border: `2px solid ${secili ? 'var(--accent)' : 'var(--border)'}`, color: 'var(--text)' }}>
                <span style={{ color: secili ? 'var(--accent)' : 'var(--text3)', marginTop: 1 }}>{simge}</span>
                <span>
                  <span style={{ display: 'block', fontWeight: 700, fontSize: 14 }}>{baslik}</span>
                  <span style={{ display: 'block', fontSize: 12, color: 'var(--text3)', marginTop: 2, lineHeight: 1.4 }}>{aciklama}</span>
                </span>
              </button>
            )
          })}
        </div>
      </Bolum>

      <fieldset disabled={!tur} style={{ border: 'none', padding: 0, margin: 0, opacity: tur ? 1 : 0.45 }}>
        <Bolum baslik="Öğrenci bilgileri">
          <div style={iki}>
            <div>{alan('Ad', true)}{girdi('ad', { placeholder: 'Öğrencinin adı' })}</div>
            <div>{alan('Soyad', true)}{girdi('soyad', { placeholder: 'Öğrencinin soyadı' })}</div>
          </div>
          <div style={iki}>
            <div>{alan('T.C. kimlik no')}{girdi('tc', { maxLength: 11, inputMode: 'numeric', placeholder: '11 hane' })}</div>
            <div>{alan('Kayıt tarihi', true)}{girdi('kayit_tarihi', { type: 'date' })}</div>
          </div>
          <div style={iki}>
            <div>
              {alan('Sınıf', true)}
              {kulup ? (
                <select className="form-select" style={{ width: '100%' }} value={form.sinif || ''} onChange={e => setF('sinif', e.target.value)}>
                  <option value="">— Seçin —</option>
                  {form.sinif && !kulupSiniflari.includes(form.sinif) && <option value={form.sinif}>{form.sinif}</option>}
                  {kulupSiniflari.map(s => <option key={s} value={s}>{s}</option>)}
                </select>
              ) : (
                <>
                  {girdi('sinif', { list: 'kayit-okul-siniflar', placeholder: 'Örn. 2-A' })}
                  <datalist id="kayit-okul-siniflar">{okulSiniflari.map(s => <option key={s} value={s} />)}</datalist>
                </>
              )}
            </div>
            <div>
              {alan('Öğretmen')}
              {kulup ? (
                <select className="form-select" style={{ width: '100%' }} value={form.ogretmen || ''} onChange={e => setF('ogretmen', e.target.value)}>
                  <option value="">— Seçilmedi —</option>
                  {form.ogretmen && !ogretmenListesi.some(p => p.ad === form.ogretmen) && <option value={form.ogretmen}>{form.ogretmen}</option>}
                  {ogretmenListesi.map(p => <option key={`${p.ad}-${p.gorev}`} value={p.ad}>{p.ad} ({p.gorev})</option>)}
                </select>
              ) : (
                <>
                  {girdi('ogretmen', { list: 'kayit-okul-ogretmenler' })}
                  <datalist id="kayit-okul-ogretmenler">{okulOgretmenleri.map(s => <option key={s} value={s} />)}</datalist>
                </>
              )}
            </div>
          </div>
        </Bolum>

        {kulup && (
          <Bolum baslik="Kulüp bilgileri">
            <div style={iki}>
              <div>
                {alan('Kardeş indirimi', true)}
                <select className="form-select" style={{ width: '100%' }}
                  value={form.kardes_indirimi === undefined || form.kardes_indirimi === null ? '' : (form.kardes_indirimi ? 'evet' : 'hayir')}
                  onChange={e => setF('kardes_indirimi', e.target.value === '' ? undefined : e.target.value === 'evet')}>
                  <option value="">— Seçin —</option>
                  <option value="hayir">Hayır</option>
                  <option value="evet">Evet (%25)</option>
                </select>
              </div>
              <div>{alan('Aylık toplam ders saati')}
                <input className="form-input" style={{ width: '100%' }} type="number" step="0.5" min="0" value={form.gunluk_saat ?? ''}
                  onChange={e => setF('gunluk_saat', e.target.value ? parseFloat(e.target.value) : null)} />
              </div>
            </div>
            <div style={iki}>
              <div>{alan('Ücretsiz mi?')}
                <select className="form-select" style={{ width: '100%' }} value={form.ucretsiz_mi ? 'evet' : 'hayir'} onChange={e => setF('ucretsiz_mi', e.target.value === 'evet')}>
                  <option value="hayir">Hayır</option>
                  <option value="evet">Evet</option>
                </select>
              </div>
              {form.ucretsiz_mi && <div>{alan('Ücretsiz nedeni')}{girdi('ucretsiz_nedeni')}</div>}
            </div>
          </Bolum>
        )}

        <Bolum baslik="Anne bilgileri">
          <div style={iki}>
            <div>{alan('Adı soyadı')}{girdi('anne_adi')}</div>
            <div>{alan('T.C. kimlik no')}{girdi('anne_tc', { maxLength: 11, inputMode: 'numeric', placeholder: '11 hane' })}</div>
          </div>
          <div style={iki}>
            <div>{alan('Telefon')}{girdi('anne_tel', { inputMode: 'tel' })}</div>
            <div>{alan('Meslek')}{girdi('anne_meslek')}</div>
          </div>
        </Bolum>

        <Bolum baslik="Baba bilgileri">
          <div style={iki}>
            <div>{alan('Adı soyadı')}{girdi('baba_adi')}</div>
            <div>{alan('T.C. kimlik no')}{girdi('baba_tc', { maxLength: 11, inputMode: 'numeric', placeholder: '11 hane' })}</div>
          </div>
          <div style={iki}>
            <div>{alan('Telefon')}{girdi('baba_tel', { inputMode: 'tel' })}</div>
            <div>{alan('Meslek')}{girdi('baba_meslek')}</div>
          </div>
        </Bolum>

        <Bolum baslik="İletişim" son>
          <div style={iki}>
            <div>
              <label htmlFor="kayit-veli-eposta" className="form-label" style={{ fontWeight: 600, display: 'block', marginBottom: 6 }}>Veli e-posta</label>
              <input id="kayit-veli-eposta" type="email" className="form-input" style={{ width: '100%' }} placeholder="ornek@gmail.com" autoComplete="off"
                value={form.veli_eposta || ''} onChange={e => setF('veli_eposta', e.target.value)} />
              <div style={{ fontSize: 12, color: 'var(--text3)', marginTop: 4 }}>Ödeme dökümü bu adrese gönderilir.</div>
            </div>
            {editItem && form.veli_ad != null && <div>{alan('Veli adı (eski kayıt)')}{girdi('veli_ad')}</div>}
          </div>
        </Bolum>
      </fieldset>

      {cakisan && (
        <div className="alert alert-warn" style={{ marginTop: 16, display: 'block' }}>
          <strong>
            {cakisan.ad} {cakisan.soyad}{' '}
            {cakisan.aktif === false
              ? `daha önce ${turAdi(cakisan.ogrenci_turu)} öğrencisi olarak kaydedilmiş ve silinmiş (arşivde).`
              : `şu an ${turAdi(cakisan.ogrenci_turu)} öğrencisi olarak kayıtlı.`}
          </strong>
          <div style={{ fontSize: 13, marginTop: 6, lineHeight: 1.5 }}>
            {cakisan.neden === 'tc' ? 'Aynı T.C. ile ikinci bir kayıt açılamaz. ' : 'Aynı ad ve soyadla bir kayıt bulundu. '}
            O kaydı bu formdaki bilgilerle güncelleyip <strong>{turAdi(tur)} öğrencisi</strong> olarak {cakisan.aktif === false ? 'geri getirelim' : 'taşıyalım'} mı? Geçmiş ödeme ve yoklama kayıtları korunur.
          </div>
          <div style={{ display: 'flex', gap: 8, marginTop: 10, flexWrap: 'wrap' }}>
            <button type="button" className="btn btn-primary btn-sm" disabled={saving} onClick={() => kaydet(cakisan)} style={{ display: 'inline-flex', alignItems: 'center', gap: 6 }}>
              <RotateCcw size={14} /> Evet, {cakisan.aktif === false ? 'geri getir' : 'taşı'} ve kaydet
            </button>
            {cakisan.neden === 'ad' && (
              <button type="button" className="btn btn-secondary btn-sm" disabled={saving} onClick={() => kaydet(null, true)}>Hayır, başka bir çocuk — yeni kayıt aç</button>
            )}
            <button type="button" className="btn btn-secondary btn-sm" disabled={saving} onClick={() => setCakisan(null)}>Vazgeç</button>
          </div>
        </div>
      )}
    </>
  )

  const dugmeler = (
    <>
      {pencere && <button className="btn btn-secondary" onClick={onKapat} disabled={saving} style={{ padding: '10px 20px', minWidth: 100 }}>Vazgeç</button>}
      <button className="btn btn-primary" onClick={() => kaydet()} disabled={saving || !tur || !!cakisan} style={{ padding: '10px 20px', minWidth: 170, display: 'inline-flex', alignItems: 'center', justifyContent: 'center', gap: 8 }}>
        <Save size={18} /> {saving ? 'Kaydediliyor…' : editItem ? 'Güncelle' : 'Kaydı tamamla'}
      </button>
    </>
  )

  if (!pencere) {
    return (
      <div className="card" style={{ maxWidth: 760, padding: '24px 26px' }}>
        {govde}
        <div style={{ display: 'flex', justifyContent: 'flex-end', gap: 12, marginTop: 20, paddingTop: 16, borderTop: '1px solid var(--border)' }}>{dugmeler}</div>
      </div>
    )
  }

  return (
    <div style={perde} {...perdeKapat(() => !saving && onKapat!())}>
      <div onClick={e => e.stopPropagation()} role="dialog" aria-modal="true" aria-label={editItem ? 'Öğrenci düzenle' : 'Yeni kayıt'}
        style={{ background: 'var(--surface, #fff)', borderRadius: 20, width: '100%', maxWidth: 700, maxHeight: '92vh', display: 'flex', flexDirection: 'column', boxShadow: '0 25px 50px rgba(0,0,0,0.3)', overflow: 'hidden' }}>
        <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', padding: '18px 24px', borderBottom: '1px solid var(--border)', flexShrink: 0 }}>
          <div style={{ display: 'flex', alignItems: 'center', gap: 12 }}>
            <div style={{ width: 40, height: 40, borderRadius: 10, background: 'var(--accent-lighter)', color: 'var(--accent)', display: 'flex', alignItems: 'center', justifyContent: 'center' }}>
              {editItem ? <GraduationCap size={22} /> : <UserPlus size={22} />}
            </div>
            <div>
              <h3 style={{ margin: 0, fontSize: 18, fontWeight: 700 }}>{editItem ? 'Öğrenci Düzenle' : 'Yeni Kayıt'}</h3>
              <p style={{ margin: 0, fontSize: 12, color: 'var(--text3)' }}>{editItem ? 'Kayıt bilgilerini güncelleyin' : 'Kulüp ya da okul öğrencisi kaydı'}</p>
            </div>
          </div>
          <button onClick={onKapat} aria-label="Kapat" style={{ background: 'none', border: 'none', cursor: 'pointer', color: 'var(--text3)' }}><X size={20} /></button>
        </div>
        <div style={{ padding: 24, overflowY: 'auto', flex: 1 }}>{govde}</div>
        <div style={{ padding: '14px 24px', background: 'var(--bg2, #f9fafb)', borderTop: '1px solid var(--border)', display: 'flex', justifyContent: 'flex-end', gap: 12, flexShrink: 0 }}>{dugmeler}</div>
      </div>
    </div>
  )
}

function Bolum({ baslik, zorunlu, son, children }: { baslik: string; zorunlu?: boolean; son?: boolean; children: React.ReactNode }) {
  return (
    <section style={{ marginBottom: son ? 0 : 20 }}>
      <h4 style={{ margin: '0 0 12px', fontSize: 12, fontWeight: 700, letterSpacing: 0.4, textTransform: 'uppercase', color: 'var(--text2)' }}>
        {baslik}{zorunlu && <span style={{ color: 'var(--danger)' }}> *</span>}
      </h4>
      {children}
    </section>
  )
}

const iki: React.CSSProperties = { display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(220px, 1fr))', gap: 14, marginBottom: 14 }
const perde: React.CSSProperties = { position: 'fixed', inset: 0, background: 'rgba(0,0,0,0.55)', display: 'flex', alignItems: 'center', justifyContent: 'center', zIndex: 2000, padding: 20 }
