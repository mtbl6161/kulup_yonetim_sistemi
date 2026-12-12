'use client'
import { useMemo, useState, useCallback } from 'react'
import Topbar from '@/components/Topbar'
import ImportModal from '@/components/ImportModal'
import ConfirmModal from '@/components/ConfirmModal'
import { supabase } from '@/lib/supabase'
import { logIslem } from '@/lib/audit'
import { Ogrenci, kulupOgrencisi } from '@/lib/types'
import { Plus, Search, Pencil, Trash2, RotateCcw, FileSpreadsheet, FileText, Files, ListChecks } from 'lucide-react'
import OgrenciKayitFormu from '@/components/OgrenciKayitFormu'
import SinifListesiModal from '@/components/SinifListesiModal'
import OgrenciDokumuModal from '@/app/tahsilat-takip/OgrenciDokumuModal'
import TopluDokumModal from '@/app/tahsilat-takip/TopluDokumModal'
import { excelIndir, bugunEtiketi } from '@/lib/excel'
import { EmptyStudents } from '@/components/brand/Illustrations'
import { useYukleme } from '@/lib/useYukleme'

// Okul öğrencisi = kulübe kayıtlı olmayan, sadece okul tahsilatlarında (Kırtasiye, Etkinlik vb.) yer alan öğrenci.
// Aynı `ogrenciler` tablosunda ogrenci_turu = 'okul' olarak tutulur; kulüp ekranlarında görünmez.

export default function OkulOgrencileriPage() {
  const [tum, setTum] = useState<Ogrenci[]>([])
  const [loading, setLoading] = useState(true)
  const [msg, setMsg] = useState('')
  const [filtre, setFiltre] = useState('')
  const [sinifFiltre, setSinifFiltre] = useState('')
  const [listeTuru, setListeTuru] = useState<'aktif' | 'arsiv'>('aktif')
  const [importAcik, setImportAcik] = useState(false)
  const [dokumOgrenci, setDokumOgrenci] = useState<Ogrenci | null>(null)
  const [topluDokum, setTopluDokum] = useState(false)
  const [silOnay, setSilOnay] = useState<Ogrenci | null>(null)

  const [modalAcik, setModalAcik] = useState(false)
  const [editItem, setEditItem] = useState<Ogrenci | null>(null)
  const [sinifListesi, setSinifListesi] = useState(false)

  const load = useCallback(async () => {
    setLoading(true)
    const { data } = await supabase.from('ogrenciler').select('*').order('soyad')
    setTum(data || [])
    setLoading(false)
  }, [])

  useYukleme(load)

  function bilgi(text: string, sure = 3000) { setMsg(text); if (sure) setTimeout(() => setMsg(''), sure) }

  const okulOgrencileri = useMemo(() => tum.filter(o => !kulupOgrencisi(o)), [tum])
  const siniflar = useMemo(() => Array.from(new Set(okulOgrencileri.map(o => o.sinif).filter(Boolean))).sort((a, b) => a!.localeCompare(b!, 'tr')) as string[], [okulOgrencileri])

  const liste = useMemo(() => {
    const q = filtre.toLocaleLowerCase('tr').trim()
    return okulOgrencileri
      .filter(o => listeTuru === 'aktif' ? o.aktif !== false : o.aktif === false)
      .filter(o => !sinifFiltre || o.sinif === sinifFiltre)
      .filter(o => !q || `${o.ad} ${o.soyad} ${o.sinif || ''} ${o.tc || ''}`.toLocaleLowerCase('tr').includes(q))
      .sort((a, b) => (a.sinif || '').localeCompare(b.sinif || '', 'tr') || `${a.ad} ${a.soyad}`.localeCompare(`${b.ad} ${b.soyad}`, 'tr'))
  }, [okulOgrencileri, listeTuru, sinifFiltre, filtre])

  function yeniAc() { setEditItem(null); setModalAcik(true) }
  function duzenleAc(o: Ogrenci) { setEditItem(o); setModalAcik(true) }

  async function aktiflik(o: Ogrenci, aktif: boolean) {
    setSilOnay(null)
    const { error } = await supabase.from('ogrenciler').update({ aktif }).eq('id', o.id)
    if (error) { bilgi('❌ İşlem başarısız: ' + error.message, 6000); return }
    logIslem({ islem: aktif ? 'guncelle' : 'sil', tablo: 'ogrenciler', kayit_id: o.id, aciklama: `Okul öğrencisi #${o.id} ${aktif ? 'arşivden geri yüklendi' : 'arşive kaldırıldı'}` })
    bilgi(aktif ? '✅ Öğrenci geri yüklendi.' : '✅ Öğrenci arşive kaldırıldı.')
    load()
  }

  const excelAktar = () => excelIndir(`Okul_Ogrencileri_${bugunEtiketi()}`, 'Okul öğrencileri',
    ['Sıra', 'Ad', 'Soyad', 'T.C. Kimlik No', 'Sınıf', 'Öğretmen', 'Veli', 'Telefon'],
    liste.map((o, i) => [i + 1, o.ad, o.soyad, o.tc, o.sinif, o.ogretmen, o.veli_ad || o.anne_adi || o.baba_adi, o.anne_tel || o.baba_tel]))

  return (
    <div>
      <Topbar title="Okul Öğrencileri" sub="Kulübe kayıtlı olmayan okul öğrencileri" actions={<div style={{ display: 'flex', gap: 8 }}><button className="btn btn-secondary btn-sm" onClick={() => setTopluDokum(true)} title="Öğrencilerin ne ödediği, ne zaman ve nereye ödediği; ödenmemiş kalemleri — tüm öğrenciler ya da sınıf sınıf" style={{ display: 'inline-flex', alignItems: 'center', gap: 6 }}><Files size={15} /> Ödeme Dökümleri</button><button className="btn btn-secondary btn-sm" onClick={() => setSinifListesi(true)} title="Sınıf sınıf öğrenci listesi; hangi bilgilerin (veli, T.C., telefon…) yer alacağını seçin" style={{ display: 'inline-flex', alignItems: 'center', gap: 6 }}><ListChecks size={15} /> Sınıf Listesi</button><button className="btn btn-secondary btn-sm" onClick={excelAktar} style={{ display: 'inline-flex', alignItems: 'center', gap: 6 }}><FileSpreadsheet size={15} /> Excel</button></div>} />
      <div style={{ padding: 28 }}>
        {msg && <div className={`alert ${msg.startsWith('✅') ? 'alert-success' : 'alert-danger'}`} style={{ marginBottom: 16 }}>{msg}</div>}

        <div className="card">
          <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: 12, gap: 10, flexWrap: 'wrap' }}>
            <div className="card-title" style={{ marginBottom: 0 }}>Okul Öğrencileri ({loading ? '...' : liste.length})</div>
            <div style={{ display: 'flex', gap: 10, flexWrap: 'wrap' }}>
              <select className="form-select" style={{ width: 170 }} value={listeTuru} onChange={e => setListeTuru(e.target.value as 'aktif' | 'arsiv')}>
                <option value="aktif">Aktif Öğrenciler</option>
                <option value="arsiv">Silinenler / Arşiv</option>
              </select>
              <select className="form-select" style={{ width: 140 }} value={sinifFiltre} onChange={e => setSinifFiltre(e.target.value)}>
                <option value="">Tüm Sınıflar</option>
                {siniflar.map(s => <option key={s} value={s}>{s}</option>)}
              </select>
              <div style={{ position: 'relative' }}>
                <input className="form-input" style={{ width: 200, paddingLeft: 34 }} placeholder="Ara..." value={filtre} onChange={e => setFiltre(e.target.value)} />
                <Search size={16} style={{ position: 'absolute', left: 10, top: 10, color: '#aaa' }} />
              </div>
              <button className="btn btn-secondary btn-sm" onClick={() => setImportAcik(true)}>📥 Toplu İçe Aktar</button>
              <button className="btn btn-primary btn-sm" onClick={yeniAc}><Plus size={16} /> Yeni Kayıt</button>
            </div>
          </div>
          <div style={{ overflowX: 'auto' }}>
            <table className="data-table">
              <thead>
                <tr><th>#</th><th>Ad Soyad</th><th>T.C.</th><th>Sınıf</th><th>Öğretmen</th><th>Veli</th><th>Telefon</th><th>İşlem</th></tr>
              </thead>
              <tbody>
                {liste.length === 0 ? (
                  <tr><td colSpan={8}>
                    <div className="empty-state">
                      <EmptyStudents width={200} />
                      <p>{loading ? 'Yükleniyor...' : listeTuru === 'aktif' ? 'Henüz okul öğrencisi yok. Tek tek ekleyebilir veya Excel\'den toplu aktarabilirsiniz.' : 'Arşivde öğrenci yok.'}</p>
                    </div>
                  </td></tr>
                ) : liste.map((o, i) => (
                  <tr key={o.id}>
                    <td style={{ color: 'var(--text3)', fontSize: 12 }}>{i + 1}</td>
                    <td><button type="button" onClick={() => setDokumOgrenci(o)} title="Ödeme dökümünü aç" style={{ border: 'none', background: 'none', padding: 0, cursor: 'pointer', fontWeight: 700, fontSize: 'inherit', color: 'var(--accent)', textAlign: 'left' }}>{o.ad} {o.soyad}</button></td>
                    <td style={{ fontSize: 12, color: 'var(--text3)' }}>{o.tc || '-'}</td>
                    <td>{o.sinif || '-'}</td>
                    <td>{o.ogretmen || '-'}</td>
                    <td>{o.veli_ad || o.anne_adi || o.baba_adi || '-'}</td>
                    <td>{o.anne_tel || o.baba_tel || '-'}</td>
                    <td>
                      {listeTuru === 'aktif' ? (
                        <div style={{ display: 'flex', gap: 4 }}>
                          <button className="btn btn-secondary btn-sm" onClick={() => setDokumOgrenci(o)} title="Ödeme dökümü" style={{ display: 'inline-flex', alignItems: 'center', gap: 5, padding: '4px 8px' }}><FileText size={13} /> Döküm</button>
                            <button className="btn btn-secondary btn-icon" onClick={() => duzenleAc(o)} title="Düzenle"><Pencil size={14} /></button>
                          <button className="btn btn-outline-danger btn-icon" onClick={() => setSilOnay(o)} title="Sil ve Arşivle"><Trash2 size={14} /></button>
                        </div>
                      ) : (
                        <button className="btn btn-success btn-sm" onClick={() => aktiflik(o, true)} style={{ display: 'inline-flex', alignItems: 'center', gap: 6, padding: '4px 8px' }}>
                          <RotateCcw size={13} /> Geri Yükle
                        </button>
                      )}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </div>
      </div>

      {topluDokum && <TopluDokumModal ogrenciler={okulOgrencileri.filter(o => listeTuru === 'aktif' ? o.aktif !== false : o.aktif === false)} baslik={listeTuru === 'arsiv' ? 'Arşivdeki öğrenciler' : 'Tüm öğrenciler'} kapat={() => setTopluDokum(false)} />}
      {dokumOgrenci && <OgrenciDokumuModal ogrenci={dokumOgrenci} kapat={() => setDokumOgrenci(null)} />}
      {importAcik && (
        <ImportModal
          tip="ogrenci"
          ogrenciTuru="okul"
          mevcutOgrenciler={tum}
          onKapat={() => setImportAcik(false)}
          onTamamlandi={() => { setImportAcik(false); load() }}
        />
      )}

      {silOnay && (
        <ConfirmModal
          baslik="Öğrenciyi Arşive Kaldır"
          mesaj={`"${silOnay.ad} ${silOnay.soyad}" listeden kaldırılacak. Geçmiş tahsilat kayıtları korunur; "Silinenler / Arşiv" seçeneğinden geri yükleyebilirsiniz.`}
          onayMetni="Evet, Arşivle"
          iptalMetni="İptal"
          tehlikeli
          onOnayla={() => aktiflik(silOnay, false)}
          onIptal={() => setSilOnay(null)}
        />
      )}

      {sinifListesi && <SinifListesiModal ogrenciler={tum} varsayilanTur="okul" kapat={() => setSinifListesi(false)} />}

      {modalAcik && (
        <OgrenciKayitFormu
          editItem={editItem}
          varsayilanTur="okul"
          onKapat={() => setModalAcik(false)}
          onKaydedildi={mesaj => { setModalAcik(false); bilgi(mesaj, mesaj.includes('⚠️') ? 12000 : 4000); load() }}
        />
      )}
    </div>
  )
}
