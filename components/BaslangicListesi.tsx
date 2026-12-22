import Link from 'next/link'
import { ArrowRight, Check } from 'lucide-react'
import { DESTEK_EPOSTA } from '@/lib/destek'

export interface KurulumDurumu { sinif: boolean; ogrenci: boolean; personel: boolean; tahsilat: boolean; bordro: boolean }

/** Yeni okulun ana sayfasında görünen adım listesi. Sıra önemlidir: bordro, tahsilat girilmeden hesaplanamaz. */
export default function BaslangicListesi({ durum }: { durum: KurulumDurumu }) {
  const adimlar = [
    { tamam: durum.sinif, ad: 'Sınıflarınızı açın', aciklama: 'Kulüp gruplarını ve kontenjanlarını girin. Öğrenciler bu sınıflara bağlanır.', href: '/siniflar', dugme: 'Sınıf ekle' },
    { tamam: durum.ogrenci, ad: 'Öğrencileri ekleyin', aciklama: 'Listeniz varsa Excel’den toplu yükleyebilirsiniz.', href: '/ogrenciler', dugme: 'Öğrenci ekle' },
    { tamam: durum.personel, ad: 'Personeli ekleyin', aciklama: 'Öğretmen, yönetim ve yardımcı personel.', href: '/personel', dugme: 'Personel ekle' },
    { tamam: durum.tahsilat, ad: 'İlk aidatı kaydedin', aciklama: 'Bordro, o ay toplanan aidatlardan dağıtılır.', href: '/odeme', dugme: 'Tahsilat gir' },
    { tamam: durum.bordro, ad: 'İlk bordroyu hesaplayın', aciklama: 'Öğretmen ücreti için önce sınıf defteri ve puantaj doldurulur.', href: '/bordro', dugme: 'Bordroya git' },
  ]
  const biten = adimlar.filter(a => a.tamam).length
  const siradaki = adimlar.findIndex(a => !a.tamam)

  return (
    <section aria-label="Başlangıç adımları" style={{ background: 'var(--surface)', border: '1px solid var(--border-light)', borderRadius: 'var(--radius-card)', boxShadow: 'var(--shadow-card)', overflow: 'hidden' }}>
      <div style={{ padding: '18px 20px', borderBottom: '1px solid var(--border)' }}>
        <h2 style={{ margin: 0, fontFamily: 'var(--font-display)', fontSize: 18, fontWeight: 600, letterSpacing: '-0.02em', color: 'var(--text)' }}>Kulübünüzü birlikte kuralım</h2>
        <p style={{ margin: '4px 0 0', fontSize: 13.5, color: 'var(--text2)' }}>{biten} / {adimlar.length} adım tamam. Sırayla ilerleyin; her adımı sonradan değiştirebilirsiniz.</p>
      </div>
      <ol style={{ listStyle: 'none', margin: 0, padding: 0 }}>
        {adimlar.map((a, i) => (
          <li key={a.href} style={{ display: 'flex', alignItems: 'center', gap: 14, padding: '14px 20px', borderTop: i ? '1px solid var(--border-light)' : 'none', flexWrap: 'wrap', background: i === siradaki ? 'var(--accent-lighter)' : undefined }}>
            <span aria-hidden="true" style={{ width: 28, height: 28, borderRadius: '50%', flexShrink: 0, display: 'flex', alignItems: 'center', justifyContent: 'center', fontSize: 13, fontWeight: 700, color: a.tamam || i === siradaki ? '#fff' : 'var(--text2)', background: a.tamam ? 'var(--success)' : i === siradaki ? 'var(--accent)' : '#eef0f4' }}>
              {a.tamam ? <Check size={15} strokeWidth={3} /> : i + 1}
            </span>
            <div style={{ flex: 1, minWidth: 180 }}>
              <div style={{ fontSize: 14.5, fontWeight: 600, color: 'var(--text)' }}>{a.ad}{a.tamam && <span className="sr-only"> (tamamlandı)</span>}</div>
              {!a.tamam && <div style={{ fontSize: 13, color: 'var(--text2)', marginTop: 2 }}>{a.aciklama}</div>}
            </div>
            {!a.tamam && (
              <Link href={a.href} className={`btn btn-sm ${i === siradaki ? 'btn-primary' : 'btn-secondary'}`} style={{ textDecoration: 'none' }}>{a.dugme}{i === siradaki && <ArrowRight size={14} />}</Link>
            )}
          </li>
        ))}
      </ol>
      <p style={{ margin: 0, padding: '14px 20px', borderTop: '1px solid var(--border)', fontSize: 13, color: 'var(--text2)' }}>
        Takıldığınız yer mi var? <a href={`mailto:${DESTEK_EPOSTA}`} style={{ color: 'var(--accent)', fontWeight: 600 }}>{DESTEK_EPOSTA}</a> adresine yazın, kurulumu birlikte yapalım.
      </p>
    </section>
  )
}
