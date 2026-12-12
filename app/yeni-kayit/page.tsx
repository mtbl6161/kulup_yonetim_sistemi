'use client'
// Yeni Kayıt: kulüp ve okul öğrencileri tek yerden kaydedilir; tür kayıt sırasında seçilir.
import { useState } from 'react'
import Link from 'next/link'
import Topbar from '@/components/Topbar'
import OgrenciKayitFormu from '@/components/OgrenciKayitFormu'

export default function YeniKayitPage() {
  const [msg, setMsg] = useState('')
  return (
    <div>
      <Topbar title="Yeni Kayıt" sub="Kulüp ya da okul öğrencisi kaydı" />
      <div style={{ padding: 28 }}>
        {msg && (
          <div className={`alert ${msg.startsWith('✅') ? 'alert-success' : 'alert-danger'}`} style={{ marginBottom: 16, maxWidth: 760 }}>
            <span>{msg}{' '}
              <Link href="/ogrenciler" style={{ fontWeight: 600 }}>Kulüp öğrencileri</Link>{' · '}
              <Link href="/okul-ogrenciler" style={{ fontWeight: 600 }}>Okul öğrencileri</Link>
            </span>
          </div>
        )}
        <OgrenciKayitFormu onKaydedildi={m => { setMsg(m); window.scrollTo({ top: 0, behavior: 'smooth' }) }} />
      </div>
    </div>
  )
}
