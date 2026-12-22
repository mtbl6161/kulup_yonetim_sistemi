const HERKESE_ACIK = /^\/(tanitim|rehber|fiyatlandirma|signup|login|ek-ders-hesaplama|cocuk-kulubu-[a-z-]+|gelir-vergisi-dilimleri-\d+)(\/|$)/

/** Ziyaret sayımına gidecek adres; null: sayılmaz. Okul paneli hiç gönderilmez, sorgu parametreleri atılır. */
export function olcumAdresi(adres: string, demo: boolean): string | null {
  const u = new URL(adres)
  if (HERKESE_ACIK.test(u.pathname)) return u.origin + u.pathname
  return demo && u.pathname === '/' ? `${u.origin}/demo` : null
}
