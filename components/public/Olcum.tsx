'use client'
import { useEffect } from 'react'
import { cerezdeDemoVar } from '@/lib/demo/mod'
import { olcumAdresi } from '@/lib/olcum'

type Olay = { type: string; url: string }
type VaIslevi = (...arg: unknown[]) => void
declare global { interface Window { va?: VaIslevi; vaq?: unknown[][] } }

/**
 * Çerezsiz ziyaret sayımı (Vercel Web Analytics). Resmî paket vitest ile sürüm çakıştığından betik doğrudan
 * yüklenir; Vercel panelinde Analytics açılana kadar betik adresi 404 döner ve hiçbir şey sayılmaz.
 */
export default function Olcum() {
  useEffect(() => {
    if (process.env.NODE_ENV !== 'production' || window.va) return
    window.va = (...arg) => { (window.vaq = window.vaq || []).push(arg) }
    window.va('beforeSend', (olay: Olay) => {
      const url = olcumAdresi(olay.url, cerezdeDemoVar(document.cookie))
      return url ? { ...olay, url } : null
    })
    const betik = document.createElement('script')
    betik.src = '/_vercel/insights/script.js'
    betik.defer = true
    document.head.appendChild(betik)
  }, [])
  return null
}
