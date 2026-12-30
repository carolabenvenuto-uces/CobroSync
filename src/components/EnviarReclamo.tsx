import { useConMargen } from '../lib/useConMargen'
import { useState } from 'react'
import { Download, FileSpreadsheet, FileText, Paperclip, Send, Upload, X } from 'lucide-react'
import { useApp } from '../context/AppContext'
import { armarMailReclamo, excelReclamo, ordenarPorFecha, htmlDeTexto } from '../domain/mailReclamo'
import type { Aseguradora, Comprobante, Documento, TipoDocumento } from '../domain/tipos'
import { DOCUMENTOS_REQUERIDOS } from '../domain/semaforo'
import { comprimirPdf } from '../lib/comprimirPdf'
import { separarLista, unirLista } from '../lib/listas'
import { formatoComprobante, formatoPesos } from '../lib/formato'
import { unirPdf } from '../lib/unirPdf'
import { bajarDocumentoDeGoogle, enviarReclamoEnGoogle, listarDocumentosDeGoogle, verExcelReclamoEnGoogle } from '../services/google'
import { ListaEditable } from './ListaEditable'
import { claseSelect } from './ui/Estados'

// La plataforma que se escribió la última vez para cada compañía (ORION, UTRACE): se propone la próxima
const clavePlataforma = (clave: string) => `cobrosync-reclamo-plataforma-${clave}`
function plataformaGuardada(clave: string): string {
  try {
    return localStorage.getItem(clavePlataforma(clave)) ?? ''
  } catch {
    return ''
  }
}

const MB = 1024 * 1024
// Cada factura con su orden, como mucho 4 MB (si pesa más se achica); cada mail, hasta 12 MB de PDF
const MAXIMO_POR_FACTURA = 4 * MB
const MAXIMO_POR_MAIL = 12 * MB

const aBytes = (b64: string) => {
  const bin = atob(b64)
  const bytes = new Uint8Array(bin.length)
  for (let i = 0; i < bin.length; i++) bytes[i] = bin.charCodeAt(i)
  return bytes
}
const aBase64 = (bytes: Uint8Array) => {
  let bin = ''
  for (let i = 0; i < bytes.length; i += 0x8000) bin += String.fromCharCode(...bytes.subarray(i, i + 0x8000))
  return btoa(bin)
}

/**
 * Reconoce a qué factura es un PDF por el nombre del archivo: el punto de venta y el número
 * ("21-16166", "21 - 00016166 FC.pdf", "0021-00016166") o el siniestro.
 */
export function facturaDelArchivo(nombre: string, facturas: Comprobante[]): Comprobante | undefined {
  const grupos = (nombre.match(/\d+/g) ?? []).map(Number)
  const digitos = nombre.replace(/\D/g, '')
  return facturas.find((c) => {
    for (let i = 0; i < grupos.length - 1; i++) if (grupos[i] === c.puntoVenta && grupos[i + 1] === c.numero) return true
    const s = (c.siniestro ?? '').replace(/\D/g, '')
    return s.length >= 6 && digitos.includes(s)
  })
}

/**
 * Reclamo de pago por mail a una compañía (o a su otra plataforma): el texto de Correos, un Excel con
 * las facturas para que la compañía comente cada una y el PDF de cada factura con su orden. Si los PDF
 * no entran en un mail, siguen en otros (solo con los PDF). Al mandarlo, queda el reclamo en cada factura.
 */
export function EnviarReclamo({
  facturas: elegidas,
  clave,
  compania,
  contacto,
  plataformaOtra,
  onListo,
  onCerrar,
}: {
  facturas: Comprobante[]
  clave: string
  compania: Aseguradora | undefined
  contacto: Aseguradora | undefined
  plataformaOtra: Aseguradora | undefined
  onListo: (texto: string) => void
  onCerrar: () => void
}) {
  const { datos, fuente, hoy, usuario, refrescarComprobantes, subirDocumento, actualizarComprobante, registrarEvento } = useApp()
  const plantilla = datos?.meta.plantillaReclamo
  const [para, setPara] = useState(() => unirLista(separarLista(contacto?.emailReclamos || contacto?.email)))
  const [cc, setCc] = useState(() => unirLista(separarLista(plantilla?.cc)))
  const [plataforma, setPlataforma] = useState(() => plataformaGuardada(clave) || plataformaOtra?.nombre.toUpperCase() || '')
  const [conPdf, setConPdf] = useState(true)
  const [enviando, setEnviando] = useState<string | null>(null)
  const [error, setError] = useState('')
  const [bajandoExcel, setBajandoExcel] = useState(false)
  // Las que no tienen PDF en CobroSync (gestión anterior: aprobadas en la planilla, sin archivo): se ve en
  // la factura misma, sin consultar Drive
  const tienePdf = (c: Comprobante) => c.documentos.some((d) => d.url || d.adjuntos?.some((a) => a.url))
  const [sueltos, setSueltos] = useState<Map<string, File[]>>(new Map())
  const [sinReconocer, setSinReconocer] = useState<File[]>([])
  const [arrastrando, setArrastrando] = useState(false)
  // Se puede sacar una factura sin cerrar el reclamo (por ejemplo, si justo entró su pago)
  const [quitadas, setQuitadas] = useState<Set<string>>(new Set())
  const facturas = elegidas.filter((c) => !quitadas.has(c.id))
  const sacar = (id: string) => setQuitadas((q) => new Set(q).add(id))
  const faltan = ordenarPorFecha(facturas.filter((c) => !tienePdf(c)))
  function agregar(archivos: File[], a?: string) {
    const pdf = archivos.filter((f) => /\.pdf$/i.test(f.name) || f.type === 'application/pdf')
    const nuevos = new Map(sueltos)
    const otros: File[] = []
    for (const f of pdf) {
      const id = a ?? facturaDelArchivo(f.name, faltan)?.id
      if (id) nuevos.set(id, [...(nuevos.get(id) ?? []).filter((x) => x.name !== f.name), f])
      else otros.push(f)
    }
    setSueltos(nuevos)
    setSinReconocer((x) => [...x.filter((f) => !pdf.includes(f)), ...otros])
  }
  function quitar(id: string, f: File) {
    const nuevos = new Map(sueltos)
    nuevos.set(id, (nuevos.get(id) ?? []).filter((x) => x !== f))
    setSueltos(nuevos)
  }
  const predeterminado = armarMailReclamo(plantilla, facturas, compania, contacto, plataforma, conPdf)
  // El mail se puede editar antes de enviarlo (solo este reclamo)
  const [editado, setEditado] = useState<{ asunto: string; texto: string } | null>(null)
  // Unos segundos para arrepentirse antes de que salga el mail
  const margen = useConMargen()
  const mail = editado ? { asunto: editado.asunto.trim() || predeterminado.asunto, texto: editado.texto, html: htmlDeTexto(editado.texto) } : predeterminado
  const conGoogle = fuente.tipo === 'google'
  const nombreExcel = `Reclamo ${compania?.nombre ?? ''}${plataformaOtra ? ` ${plataformaOtra.nombre}` : ''} ${hoy.split('-').reverse().join('-')}`

  // El PDF de cada factura: la factura y la orden en uno (las viejas pueden no tener documentos)
  async function prepararPdf(): Promise<{ id: string; nombre: string; bytes: Uint8Array }[]> {
    const conArchivo = facturas.filter(tienePdf).map((c) => c.id)
    const { archivos } = conArchivo.length ? await listarDocumentosDeGoogle(conArchivo) : { archivos: [] }
    const porFactura = new Map<string, typeof archivos>()
    for (const a of archivos) porFactura.set(a.comprobante, [...(porFactura.get(a.comprobante) ?? []), a])
    const ids = [...porFactura.keys()]
    const listos: { id: string; nombre: string; bytes: Uint8Array }[] = []
    let n = 0
    const una = async (id: string) => {
      const lista = porFactura.get(id) ?? []
      try {
        const partes = await Promise.all(lista.map(async (a) => aBytes((await bajarDocumentoDeGoogle(a.id)).base64)))
        let bytes = partes.length > 1 ? await unirPdf(partes) : partes[0]
        if (bytes.length > MAXIMO_POR_FACTURA) bytes = await comprimirPdf(bytes, MAXIMO_POR_FACTURA).catch(() => bytes)
        if (bytes.length <= MAXIMO_POR_MAIL) listos.push({ id, nombre: lista[0].juntos, bytes })
      } catch {
        /* esa factura va sin PDF; en el Excel dice "No" */
      }
      setEnviando(`Preparando los PDF: ${++n} de ${ids.length}…`)
    }
    // de a 3 a la vez
    const cola = [...ids]
    await Promise.all(
      [0, 1, 2].map(async () => {
        for (let id = cola.shift(); id; id = cola.shift()) await una(id)
      }),
    )
    // Los que se soltaron acá, para las que no tienen documentos en CobroSync
    for (const [id, archivos] of sueltos) {
      if (!archivos.length || porFactura.has(id)) continue
      const c = facturas.find((x) => x.id === id)
      if (!c) continue
      try {
        const partes = await Promise.all(archivos.map(async (f) => new Uint8Array(await f.arrayBuffer())))
        let bytes = partes.length > 1 ? await unirPdf(partes) : partes[0]
        if (bytes.length > MAXIMO_POR_FACTURA) bytes = await comprimirPdf(bytes, MAXIMO_POR_FACTURA).catch(() => bytes)
        if (bytes.length <= MAXIMO_POR_MAIL) listos.push({ id, nombre: `${c.puntoVenta}-${c.numero} FC OR.pdf`, bytes })
      } catch {
        /* ese archivo no se pudo leer: va sin PDF */
      }
    }
    // en el orden de la tabla (de la más vieja a la más nueva)
    const orden = ordenarPorFecha(facturas).map((c) => c.id)
    return listos.sort((a, b) => orden.indexOf(a.id) - orden.indexOf(b.id))
  }

  /**
   * Los PDF que se soltaron quedan guardados en el legajo de cada factura, como documentos de la
   * gestión anterior (aprobados): el próximo reclamo, o una nueva presentación, ya los tiene.
   * Por el nombre: "OR"/"orden" es la orden, "FC"/"factura" la factura; si no dice, es la documentación completa.
   */
  async function guardarEnLegajo(): Promise<number> {
    let fallaron = 0
    const lista = [...sueltos].filter(([id, archivos]) => archivos.length && facturas.some((c) => c.id === id))
    let hechas = 0
    const aviso = () => setEnviando(`El mail ya salió. Guardando los PDF en cada factura: ${hechas} de ${lista.length}…`)
    aviso()
    const una = async (id: string, archivos: File[]) => {
      const c = facturas.find((x) => x.id === id)
      if (!c) return
      const porTipo = new Map<TipoDocumento, { archivo: string; url?: string }[]>()
      const nombres: string[] = []
      for (const f of archivos) {
        try {
          const tipo: TipoDocumento | 'documentacion' = /(^|[^a-z])(or|orden)([^a-z]|$)/i.test(f.name) ? 'orden' : /(^|[^a-z])(fc|factura)([^a-z]|$)/i.test(f.name) ? 'factura' : 'documentacion'
          let bytes = new Uint8Array(await f.arrayBuffer())
          if (bytes.length > 5 * MB) bytes = await comprimirPdf(bytes, 5 * MB).catch(() => bytes)
          // El servidor pide el número de la factura en el nombre (los que se reconocieron por el siniestro no lo tienen)
          const grupos = (f.name.match(/\d+/g) ?? []).map(Number)
          const tieneNumero = grupos.some((g, i) => g === c.puntoVenta && grupos[i + 1] === c.numero)
          const nombre = tieneNumero ? f.name : `${c.puntoVenta}-${c.numero} ${f.name}`
          const adj = await subirDocumento(c.id, tipo, new File([bytes], nombre, { type: 'application/pdf' }), c.siniestro)
          for (const t of tipo === 'documentacion' ? DOCUMENTOS_REQUERIDOS : [tipo]) porTipo.set(t, [...(porTipo.get(t) ?? []), adj])
          nombres.push(f.name)
        } catch {
          fallaron++
        }
      }
      if (!porTipo.size) return
      const actuales: Documento[] = c.documentos.length ? c.documentos : DOCUMENTOS_REQUERIDOS.map((t) => ({ tipo: t, estado: 'faltante' as const }))
      // Solo donde no había PDF: lo que ya estaba cargado no se toca
      const documentos = actuales.map((d): Documento => {
        const adjuntos = porTipo.get(d.tipo)
        if (!adjuntos || d.url || d.archivo) return d
        return {
          ...d,
          estado: 'ok',
          archivo: adjuntos.length > 1 ? `${adjuntos[0].archivo} (+${adjuntos.length - 1})` : adjuntos[0].archivo,
          url: adjuntos[0].url,
          adjuntos: adjuntos.length > 1 ? adjuntos : undefined,
          subidoPor: usuario,
          fecha: hoy,
        }
      })
      actualizarComprobante(c.id, { documentos })
      registrarEvento(c.id, 'subida', `Subió los PDF de la gestión anterior al reclamar (${nombres.join(', ')})`)
    }
    // de a 3 a la vez
    const cola = [...lista]
    await Promise.all(
      [0, 1, 2].map(async () => {
        for (let x = cola.shift(); x; x = cola.shift()) {
          await una(x[0], x[1])
          hechas++
          aviso()
        }
      }),
    )
    return fallaron
  }

  async function enviar() {
    setError('')
    try {
      setEnviando(conPdf ? 'Buscando los PDF…' : 'Enviando…')
      const pdf = conPdf ? await prepararPdf() : []
      // Los PDF en tandas que entren en un mail: el primero lleva el texto y el Excel
      const tandas: (typeof pdf)[] = [[]]
      for (const p of pdf) {
        const ultima = tandas[tandas.length - 1]
        if (ultima.length && ultima.reduce((t, x) => t + x.bytes.length, 0) + p.bytes.length > MAXIMO_POR_MAIL) tandas.push([])
        tandas[tandas.length - 1].push(p)
      }
      const conPdfIds = new Set(pdf.map((p) => p.id))
      const base = armarMailReclamo(plantilla, facturas, compania, contacto, plataforma, conPdfIds.size > 0)
      const mailFinal = editado ? { asunto: editado.asunto.trim() || base.asunto, texto: editado.texto, html: htmlDeTexto(editado.texto) } : base
      const ids = facturas.map((c) => c.id)
      const adjuntos = (t: typeof pdf) => t.map((p) => ({ nombre: p.nombre, base64: aBase64(p.bytes) }))
      const total = tandas.length
      setEnviando(total > 1 ? `Enviando 1 de ${total}…` : 'Enviando…')
      const r = await enviarReclamoEnGoogle(
        ids,
        { para, cc, ...mailFinal, asunto: total > 1 ? `${mailFinal.asunto} (1 de ${total})` : mailFinal.asunto },
        { excel: { nombre: nombreExcel, filas: excelReclamo(facturas, hoy, conPdfIds) }, adjuntos: adjuntos(tandas[0]) },
      )
      refrescarComprobantes(r.comprobantes)
      for (let i = 1; i < total; i++) {
        setEnviando(`Enviando ${i + 1} de ${total}…`)
        const texto = `Continúan los PDF del reclamo de ${mailFinal.asunto} (${i + 1} de ${total}).`
        await enviarReclamoEnGoogle(
          tandas[i].map((p) => p.id),
          { para, cc, asunto: `${mailFinal.asunto} (${i + 1} de ${total})`, texto, html: `<p style="font-family:Arial,Helvetica,sans-serif;font-size:13px">${texto}</p>` },
          { adjuntos: adjuntos(tandas[i]), registrar: false },
        )
      }
      let noGuardados = 0
      if (conPdf && [...sueltos.values()].some((l) => l.length)) {
        noGuardados = await guardarEnLegajo()
      }
      try {
        localStorage.setItem(clavePlataforma(clave), plataforma.trim())
      } catch {
        /* sin almacenamiento: no pasa nada */
      }
      const sinPdf = conPdf ? facturas.length - conPdfIds.size : 0
      onListo(
        `Reclamo enviado a ${r.para}${total > 1 ? ` en ${total} mails` : ''}, con ${facturas.length} ${facturas.length === 1 ? 'factura' : 'facturas'}` +
          `${sinPdf ? ` (${sinPdf} sin PDF)` : ''}. Quedó registrado en cada una` +
          (noGuardados ? `. ${noGuardados} PDF no se pudieron guardar en su factura: subilos desde el legajo.` : '.'),
      )
    } catch (e) {
      setError(e instanceof Error ? e.message : String(e))
      setEnviando(null)
    }
  }

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-noche/40 p-4" onClick={() => !enviando && onCerrar()}>
      <div className="flex max-h-[92vh] w-full max-w-4xl flex-col overflow-hidden rounded-2xl bg-white shadow-2xl" onClick={(e) => e.stopPropagation()}>
        <div className="flex items-start justify-between gap-3 border-b border-slate-200 px-5 py-4">
          <div>
            <h2 className="text-lg font-bold">Enviar reclamo · {plataformaOtra ? `${compania?.nombre} por ${plataformaOtra.nombre}` : compania?.nombre}</h2>
            <p className="text-sm text-slate-600">
              {facturas.length} {facturas.length === 1 ? 'factura' : 'facturas'}. Al enviarlo, queda el reclamo registrado en cada una.
            </p>
          </div>
          <button type="button" disabled={!!enviando} onClick={onCerrar} className="rounded-lg p-1.5 text-slate-400 hover:bg-fondo hover:text-noche" aria-label="Cerrar">
            <X className="h-5 w-5" />
          </button>
        </div>
        <div className="grid flex-1 gap-5 overflow-y-auto p-5 lg:grid-cols-[18rem_1fr]">
          <div className="space-y-4">
            <ListaEditable titulo="Para" valor={para} tipo="mail" ejemplo="cobranzas@compania.com" ayuda="Los de reclamos de la ficha. Lo que cambies acá es solo para este mail." onCambiar={setPara} />
            <ListaEditable titulo="Con copia a" valor={cc} tipo="mail" ejemplo="nombre@svaauto.com.ar" ayuda="Los de siempre se cargan en Correos." onCambiar={setCc} />
            <label className="block text-xs font-semibold text-slate-600">
              Plataforma
              <input value={plataforma} onChange={(e) => setPlataforma(e.target.value)} placeholder="ORION" className={`${claseSelect} mt-1 block w-full`} />
              <span className="mt-1 block font-normal text-slate-500">Va en el asunto. Queda para la próxima.</span>
            </label>
            <details className="rounded-lg border border-slate-200 px-3 py-2 text-sm" open={quitadas.size > 0}>
              <summary className="cursor-pointer font-semibold">
                Facturas del reclamo ({facturas.length})
                {quitadas.size > 0 && <span className="ml-1 font-normal text-slate-500">· sacaste {quitadas.size}</span>}
              </summary>
              <ul className="mt-2 max-h-56 divide-y divide-slate-100 overflow-y-auto text-xs">
                {ordenarPorFecha(facturas).map((c) => (
                  <li key={c.id} className="flex items-center gap-2 py-1">
                    <span className="min-w-0 flex-1">
                      <span className="font-semibold">{formatoComprobante(c)}</span>
                      <span className="block text-slate-500">{formatoPesos(c.total)}</span>
                    </span>
                    <button
                      type="button"
                      disabled={!!enviando || facturas.length === 1}
                      onClick={() => sacar(c.id)}
                      title="Sacarla de este reclamo"
                      className="rounded p-1 text-slate-400 hover:bg-red-50 hover:text-red-700 disabled:opacity-40"
                      aria-label={`Sacar ${formatoComprobante(c)} del reclamo`}
                    >
                      <X className="h-3.5 w-3.5" />
                    </button>
                  </li>
                ))}
              </ul>
              {quitadas.size > 0 && (
                <button type="button" disabled={!!enviando} onClick={() => setQuitadas(new Set())} className="mt-1 text-xs font-semibold text-marca hover:underline">
                  Volver a poner las que saqué
                </button>
              )}
            </details>
            <label className="flex items-start gap-2 text-sm">
              <input type="checkbox" checked={conPdf} onChange={(e) => setConPdf(e.target.checked)} className="mt-1" />
              <span>
                Adjuntar el PDF de cada factura
                <span className="block text-xs text-slate-500">Factura y orden en uno. Las que no tienen documentos en CobroSync van sin PDF.</span>
              </span>
            </label>
          </div>
          <div className="min-w-0 rounded-xl border border-slate-200 p-4">
            <div className="flex items-center justify-between gap-2">
              <span className="text-xs text-slate-500">Asunto</span>
              {editado ? (
                <button type="button" onClick={() => setEditado(null)} className="text-xs font-semibold text-slate-600 hover:underline">
                  Volver al texto predeterminado
                </button>
              ) : (
                <button type="button" onClick={() => setEditado({ asunto: predeterminado.asunto, texto: predeterminado.texto })} className="text-xs font-semibold text-marca hover:underline">
                  Editar el mail
                </button>
              )}
            </div>
            {editado ? (
              <>
                <input value={editado.asunto} onChange={(e) => setEditado({ ...editado, asunto: e.target.value })} aria-label="Asunto del reclamo" className="mb-3 mt-1 w-full rounded-lg border border-slate-300 px-2 py-1.5 font-semibold" />
                <textarea
                  value={editado.texto}
                  onChange={(e) => setEditado({ ...editado, texto: e.target.value })}
                  rows={Math.max(8, editado.texto.split('\n').length + 1)}
                  aria-label="Texto del reclamo"
                  className="w-full rounded-lg border border-slate-300 px-2 py-1.5 text-sm"
                />
                <p className="mt-1 text-xs text-slate-500">Va como lo dejes acá. El texto guardado en Correos no cambia.</p>
              </>
            ) : (
              <>
                <div className="mb-3 font-semibold">{mail.asunto}</div>
                {/* Todo lo que va en el mail ya viene escapado (armarMailReclamo) */}
                <div className="text-sm" dangerouslySetInnerHTML={{ __html: mail.html }} />
              </>
            )}
            <div className="mt-3 flex flex-wrap items-center gap-2 border-t border-slate-100 pt-3 text-xs text-slate-600">
              {/* Se baja el mismo Excel que va adjunto (la columna "PDF adjunto" se completa al mandarlo) */}
              <button
                type="button"
                disabled={bajandoExcel || !conGoogle}
                onClick={() => {
                  setBajandoExcel(true)
                  setError('')
                  verExcelReclamoEnGoogle({ nombre: nombreExcel, filas: excelReclamo(facturas, hoy, new Set()).map((f, n) => f.map((v, i) => (n > 0 && i === 11 ? (conPdf ? 'Se completa al enviar' : 'No') : v))) })
                    .catch((e: Error) => setError(e.message))
                    .finally(() => setBajandoExcel(false))
                }}
                title="Bajar el Excel para revisarlo"
                className="inline-flex items-center gap-1 rounded bg-fondo px-2 py-1 font-semibold text-marca hover:bg-marca/10 disabled:opacity-60"
              >
                <FileSpreadsheet className="h-3.5 w-3.5 text-teal-700" /> {bajandoExcel ? 'Bajando…' : `${nombreExcel}.xlsx`} <Download className="h-3.5 w-3.5" />
              </button>
              {conPdf && (
                <span className="inline-flex items-center gap-1 rounded bg-fondo px-2 py-1">
                  <FileText className="h-3.5 w-3.5 text-red-700" /> un PDF por factura
                </span>
              )}
            </div>
          </div>
        </div>
        {conPdf && faltan.length > 0 && (
          <div
            onDragOver={(e) => {
              e.preventDefault()
              setArrastrando(true)
            }}
            onDragLeave={() => setArrastrando(false)}
            onDrop={(e) => {
              e.preventDefault()
              setArrastrando(false)
              agregar([...e.dataTransfer.files])
            }}
            className={`max-h-64 overflow-y-auto border-2 border-dashed mx-5 mb-3 rounded-xl px-4 py-3 ${arrastrando ? 'border-marca bg-marca/5' : 'border-slate-300 bg-fondo/60'}`}
          >
            <div className="mb-2 flex flex-wrap items-center gap-2 text-sm">
              <Upload className="h-4 w-4 text-marca" />
              <span className="font-semibold">
                Soltá acá los PDF que faltan · {faltan.filter((c) => sueltos.get(c.id)?.length).length} de {faltan.length}
              </span>
              <span className="text-xs text-slate-500">Se reconocen por el número de factura o el siniestro en el nombre. Van en el mail y quedan guardados en cada factura.</span>
              <label className="ml-auto inline-flex cursor-pointer items-center gap-1.5 rounded-lg border border-slate-300 bg-white px-3 py-1.5 text-xs font-semibold hover:bg-fondo">
                <Upload className="h-3.5 w-3.5 text-marca" /> Elegir varios
                <input type="file" accept="application/pdf,.pdf" multiple className="hidden" onChange={(e) => (agregar([...(e.target.files ?? [])]), (e.target.value = ''))} />
              </label>
            </div>
            {sinReconocer.length > 0 && (
              <div className="mb-2 rounded-lg border border-orange-300 bg-orange-50 px-3 py-2 text-xs text-orange-950">
                No se reconoció de qué factura {sinReconocer.length === 1 ? 'es' : 'son'}:{' '}
                {sinReconocer.map((f) => (
                  <span key={f.name} className="mr-2 inline-flex items-center gap-1">
                    <strong>{f.name}</strong>
                    <select
                      defaultValue=""
                      onChange={(e) => e.target.value && agregar([f], e.target.value)}
                      className="rounded border border-orange-300 bg-white px-1 py-0.5"
                      aria-label={`Factura de ${f.name}`}
                    >
                      <option value="">¿Cuál?</option>
                      {faltan.map((c) => (
                        <option key={c.id} value={c.id}>
                          {formatoComprobante(c)}
                        </option>
                      ))}
                    </select>
                  </span>
                ))}
              </div>
            )}
            <details>
            <summary className="cursor-pointer text-xs font-semibold text-marca">Ver cuáles faltan</summary>
            <ul className="mt-1 divide-y divide-slate-200 text-xs">
              {faltan.map((c) => (
                <li key={c.id} className="flex flex-wrap items-center gap-x-3 gap-y-1 py-1.5">
                  <span className="w-28 font-semibold">{formatoComprobante(c)}</span>
                  <span className="w-28 text-slate-500">{c.siniestro || c.patente}</span>
                  <span className="w-28 text-right tabular-nums">{formatoPesos(c.total)}</span>
                  <span className="flex flex-1 flex-wrap gap-1">
                    {(sueltos.get(c.id) ?? []).map((f) => (
                      <span key={f.name} className="inline-flex items-center gap-1 rounded bg-white px-1.5 py-0.5 ring-1 ring-slate-200">
                        <Paperclip className="h-3 w-3 text-slate-400" /> {f.name}
                        <button type="button" onClick={() => quitar(c.id, f)} className="text-slate-400 hover:text-red-700" aria-label={`Sacar ${f.name}`}>
                          <X className="h-3 w-3" />
                        </button>
                      </span>
                    ))}
                  </span>
                  <label className="cursor-pointer font-semibold text-marca hover:underline">
                    + PDF
                    <input type="file" accept="application/pdf,.pdf" multiple className="hidden" onChange={(e) => (agregar([...(e.target.files ?? [])], c.id), (e.target.value = ''))} />
                  </label>
                </li>
              ))}
            </ul>
            </details>
          </div>
        )}
        <div className="flex flex-wrap items-center justify-end gap-3 border-t border-slate-200 px-5 py-3">
          {error && <span className="mr-auto text-sm text-red-800">{error}</span>}
          {enviando && !error && (
            <span className="mr-auto text-sm text-slate-600">
              {enviando}
              <span className="block text-xs text-slate-500">No cierres esta ventana hasta que termine.</span>
            </span>
          )}
          {!conGoogle && <span className="mr-auto text-sm text-slate-500">En la versión de prueba no se mandan mails.</span>}
          <button
            type="button"
            disabled={!!enviando}
            onClick={() => (margen.faltan !== null ? margen.cancelar() : onCerrar())}
            title={enviando ? 'Ya se está enviando: no se puede cancelar' : undefined}
            className={`rounded-lg px-3 py-2 text-sm font-semibold disabled:opacity-50 ${margen.faltan !== null ? 'border border-orange-300 bg-orange-50 text-orange-800 hover:bg-orange-100' : 'text-slate-600 hover:bg-fondo'}`}
          >
            Cancelar
          </button>
          <button
            type="button"
            disabled={!!enviando || margen.faltan !== null || !conGoogle || !separarLista(para).length || !facturas.length}
            onClick={() => margen.pedir(() => void enviar())}
            className="inline-flex items-center gap-2 rounded-lg bg-marca px-4 py-2 text-sm font-semibold text-white hover:bg-marca-oscuro disabled:opacity-60"
          >
            <Send className="h-4 w-4" /> {enviando ? 'Enviando…' : margen.faltan !== null ? `Se envía en ${margen.faltan}…` : `Enviar reclamo (${facturas.length})`}
          </button>
        </div>
      </div>
    </div>
  )
}
