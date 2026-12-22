import Link from 'next/link'
import { DENEME_GUN } from '@/lib/deneme'

/** Rehber ve hesaplama sayfalarındaki demo / kayıt çağrısı */
export default function DemoCagrisi({ baslik, children }: { baslik: string; children: React.ReactNode }) {
  return (
    <aside style={{ margin: '32px 0', padding: '22px 24px', borderRadius: 14, background: 'var(--soluk)', border: '1px solid var(--cizgi)' }}>
      <p style={{ margin: '0 0 6px', fontSize: 19, fontWeight: 700, color: 'var(--tx)' }}>{baslik}</p>
      <p style={{ margin: '0 0 16px', color: 'var(--tx2)', lineHeight: 1.7 }}>{children}</p>
      <div style={{ display: 'flex', flexWrap: 'wrap', gap: 10 }}>
        {/* /demo bir sayfa değil yönlendirme: Link ön yüklemesi demo oturumu açmasın */}
        <a href="/demo" className="pub-btn pub-btn-primary" style={{ color: '#fff', textDecoration: 'none' }}>Demoyu deneyin</a>
        <Link href="/signup" className="pub-btn pub-btn-ghost" style={{ color: 'var(--tx)', textDecoration: 'none' }}>{DENEME_GUN} gün ücretsiz başlayın</Link>
      </div>
    </aside>
  )
}
