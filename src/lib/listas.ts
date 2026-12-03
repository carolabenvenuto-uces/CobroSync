/** Varios mails o enlaces guardados en un solo campo, separados por coma. */
export function separarLista(texto: string | undefined | null): string[] {
  return (texto ?? '')
    .split(/[,;\n]+/)
    .map((x) => x.trim())
    .filter(Boolean)
}

export function unirLista(valores: string[]): string {
  return [...new Set(valores.map((x) => x.trim()).filter(Boolean))].join(', ')
}

/** Un enlace escrito sin "https://" se completa, para que se abra bien */
export function completarEnlace(url: string): string {
  const u = url.trim()
  return !u || /^https?:\/\//i.test(u) ? u : `https://${u}`
}

/**
 * Un enlace a la plataforma con su nombre, guardado como "Taller|https://…" (el nombre es opcional:
 * los enlaces de antes no lo tienen).
 */
export function partesEnlace(entrada: string): { nombre: string; url: string } {
  const i = entrada.indexOf('|')
  return i < 0 ? { nombre: '', url: entrada.trim() } : { nombre: entrada.slice(0, i).trim(), url: entrada.slice(i + 1).trim() }
}

export function unirEnlace(nombre: string, url: string): string {
  const n = nombre.replace(/[|,;\n]/g, ' ').trim()
  return n ? `${n}|${url.trim()}` : url.trim()
}

/** Los enlaces de una compañía, cada uno con el nombre a mostrar ("Taller", o "Plataforma 2" si no tiene). */
export function enlacesDe(texto: string | undefined | null): { nombre: string; url: string }[] {
  const lista = separarLista(texto).map(partesEnlace)
  return lista.map((e, i) => ({ url: completarEnlace(e.url), nombre: e.nombre || (lista.length > 1 ? `Plataforma ${i + 1}` : 'Plataforma') }))
}
