/**
 * Prueba de google/Codigo.gs sin Google: simula la planilla, Drive, el correo y las cuentas,
 * y recorre un día de trabajo completo con los tres roles. Corre en GitHub Actions
 * (npm run test:apps-script) y también en cualquier compu con Node.
 */
import { readFileSync } from 'node:fs'
import { dirname, join } from 'node:path'
import { fileURLToPath } from 'node:url'
import zlib from 'node:zlib'
import vm from 'node:vm'

const raiz = join(dirname(fileURLToPath(import.meta.url)), '..')
const codigo = readFileSync(join(raiz, 'google', 'Codigo.gs'), 'utf8')
const demo = JSON.parse(readFileSync(join(raiz, 'public', 'datos-demo', 'comprobantes.json'), 'utf8'))

// ── Google simulado ──────────────────────────────────────────────────────────
const esFecha = (v) => Object.prototype.toString.call(v) === '[object Date]' // sirve para fechas de Node y del script
// celdas con formato texto; como en Sheets, un apóstrofo adelante fuerza texto y no queda en el dato
const comoTexto = (v) => (v === true ? 'TRUE' : v === false ? 'FALSE' : esFecha(v) ? v : String(v).replace(/^'/, ''))
function crearHoja(nombre) {
  const filas = []
  const formulas = {} // "fila,columna" → fórmula
  const notas = {} // "fila,columna" → nota
  const hoja = {
    nombre,
    filas,
    getLastRow: () => filas.length,
    getMaxRows: () => Math.max(1000, filas.length),
    setFrozenRows: () => {},
    appendRow: (v) => filas.push(v.map(comoTexto)),
    getRange: (r, c, nr = 1, nc = 1) => ({
      getValues: () => Array.from({ length: nr }, (_, i) => Array.from({ length: nc }, (_, j) => filas[r - 1 + i]?.[c - 1 + j] ?? '')),
      getDisplayValues: () => Array.from({ length: nr }, (_, i) => Array.from({ length: nc }, (_, j) => String(filas[r - 1 + i]?.[c - 1 + j] ?? ''))),
      setValues: (vals) => {
        vals.forEach((fila, i) => {
          filas[r - 1 + i] ??= []
          fila.forEach((v, j) => (filas[r - 1 + i][c - 1 + j] = comoTexto(v)))
        })
        return { setFontWeight: () => {} }
      },
      setNumberFormat: () => {},
      setFontWeight: () => {},
      clearContent: () => {
        for (let i = 0; i < nr; i++) for (let j = 0; j < nc; j++) if (filas[r - 1 + i]) filas[r - 1 + i][c - 1 + j] = ''
      },
      setNotes: (ns) => ns.forEach((f, i) => f.forEach((n, j) => (notas[`${r + i},${c + j}`] = n))),
      getFormulas: () => Array.from({ length: nr }, (_, i) => Array.from({ length: nc }, (_, j) => formulas[`${r + i},${c + j}`] ?? '')),
      setValue: (v) => {
        if (formulas[`${r},${c}`]) throw new Error('se pisó una fórmula')
        filas[r - 1] ??= []
        filas[r - 1][c - 1] = comoTexto(v)
      },
    }),
    formulas,
    notas,
    getLastColumn: () => Math.max(0, ...filas.map((f) => f.length)),
    clearContents: () => (filas.length = 0),
    deleteRow: (f) => filas.splice(f - 1, 1),
  }
  return hoja
}
const cacheMemoria = new Map()
const cacheScript = {
  get: (k) => cacheMemoria.get(k) ?? null,
  getAll: (ks) => Object.fromEntries(ks.filter((k) => cacheMemoria.has(k)).map((k) => [k, cacheMemoria.get(k)])),
  putAll: (o) => Object.entries(o).forEach(([k, v]) => {
    if (String(v).length > 100000) throw new Error('valor de más de 100 KB')
    cacheMemoria.set(k, v)
  }),
  put: (k, v) => cacheMemoria.set(k, String(v)),
  remove: (k) => cacheMemoria.delete(k),
}
const hojas = {}
const hojasControl = { Diario: crearHoja('Diario'), Quiter: crearHoja('Quiter') } // la planilla de control de Cobranzas
const planillaControl = { getSheetByName: (n) => hojasControl[n] ?? null, insertSheet: (n) => (hojasControl[n] = crearHoja(n)) }
const libro = {
  getSheetByName: (n) => hojas[n] ?? null,
  insertSheet: (n) => (hojas[n] = crearHoja(n)),
}
let emailActual = ''
const mails = []
const archivos = []
let siguienteId = 1
function carpeta(ruta) {
  const hijas = {}
  const propios = []
  const yo = {
    ruta,
    archivos: propios,
    getFoldersByName: (n) => {
      let dado = false
      return { hasNext: () => !!hijas[n] && !dado, next: () => ((dado = true), hijas[n]) }
    },
    createFolder: (n) => (hijas[n] = carpeta(`${ruta}/${n}`)),
    getFiles: () => {
      const copia = [...propios]
      let i = 0
      return { hasNext: () => i < copia.length, next: () => copia[i++] }
    },
    createFile: (blob) => {
      archivos.push(`${ruta}/${blob.name}`)
      const f = {
        id: `archivo-${siguienteId++}`,
        nombre: blob.name,
        padre: yo,
        getId: () => f.id,
        getName: () => f.nombre,
        getUrl: () => `https://drive.google.com/${f.padre.ruta}/${f.nombre}`,
        setDescription: () => {},
        setTrashed: (v) => { if (v) { f.padre.archivos.splice(f.padre.archivos.indexOf(f), 1); f.enPapelera = true } },
        setSharing: (acceso, permiso) => { f.compartido = `${acceso}/${permiso}` },
        moveTo: (destino) => {
          f.padre.archivos.splice(f.padre.archivos.indexOf(f), 1)
          destino.archivos.push(f)
          f.padre = destino
          archivos.push(`${destino.ruta}/${f.nombre}`)
        },
      }
      propios.push(f)
      return f
    },
  }
  return yo
}
const raizDrive = carpeta('CobroSync')
const propiedades = {}
const contexto = {
  SpreadsheetApp: { getActive: () => ({ ...libro, getId: () => 'datos-123' }), openById: (id) => { if (id !== 'planilla-control') throw new Error('planilla inexistente'); return planillaControl } },
  Session: { getActiveUser: () => ({ getEmail: () => emailActual }) },
  PropertiesService: {
    getScriptProperties: () => ({
      getProperty: (k) => propiedades[k] ?? null,
      setProperty: (k, v) => (propiedades[k] = v),
      getProperties: () => ({ ...propiedades }),
      setProperties: (o) => Object.assign(propiedades, o),
      deleteProperty: (k) => delete propiedades[k],
    }),
  },
  LockService: { getScriptLock: () => ({ waitLock: () => {}, tryLock: () => true, releaseLock: () => {} }), getDocumentLock: () => ({ tryLock: () => true, releaseLock: () => {} }) },
  DriveApp: {
    Access: { DOMAIN_WITH_LINK: 'DOMAIN_WITH_LINK' },
    Permission: { VIEW: 'VIEW' },
    getFolderById: (id) => { if (id !== 'carpeta-123') throw new Error('carpeta inexistente'); return raizDrive },
    getFileById: (id) => ({
      getName: () => `archivo ${id.slice(0, 6)}.pdf`,
      getBlob: () => { const b = { name: '', id, setName: (n) => { b.name = n; return b }, getName: () => b.name, getBytes: () => Buffer.from('pdf') }; return b },
      makeCopy: (nombre, destino) => destino.createFile({ name: nombre }),
    }),
  },
  Utilities: {
    formatDate: (d) => d.toISOString().slice(0, 10),
    newBlob: (datos, _mime, name) => ({ name, datos, getName: () => name, getBytes: () => [...Buffer.from(datos)], getDataAsString: () => Buffer.from(datos).toString('utf8') }),
    ungzip: (blob) => { const t = zlib.gunzipSync(Buffer.from(blob.datos)).toString('utf8'); return { getDataAsString: () => t } },
    gzip: (blob) => ({ getBytes: () => zlib.gzipSync(Buffer.from(blob.datos)) }),
    base64Decode: (b) => Buffer.from(b, 'base64'),
    base64Encode: (bytes) => Buffer.from(bytes).toString('base64'),
    getUuid: () => crypto.randomUUID(),
    zip: (blobs, nombre) => ({ nombre, getBytes: () => Buffer.from(JSON.stringify(blobs.map((b) => b.name))) }),
  },
  CacheService: { getScriptCache: () => cacheScript },
  MailApp: { sendEmail: (m) => mails.push(m) },
  ScriptApp: { getProjectTriggers: () => [], deleteTrigger: () => {}, newTrigger: () => ({ timeBased: () => ({ everyHours: () => ({ create: () => {} }), everyDays: () => ({ atHour: () => ({ create: () => {} }) }), onWeekDay: () => ({ atHour: () => ({ create: () => {} }) }) }) }), WeekDay: { MONDAY: 1 } },
  HtmlService: { createHtmlOutputFromFile: () => ({ setTitle: () => ({ addMetaTag: () => ({}) }) }) },
  console,
}
vm.createContext(contexto)
vm.runInContext(codigo, contexto)
// Cada llamada es una ejecución nueva de Apps Script: lo leído en la anterior no queda
const gs = (fn, ...args) => {
  vm.runInContext('CACHE_HOJAS_ = {}', contexto)
  return contexto[fn](...JSON.parse(JSON.stringify(args)))
}
const HOJAS_COLUMNAS = vm.runInContext('HOJAS.comprobantes.columnas', contexto)
const como = (email) => (emailActual = email)

// ── Pruebas ──────────────────────────────────────────────────────────────────
let fallas = 0
function prueba(nombre, fn) {
  try {
    fn()
    console.log(`ok   ${nombre}`)
  } catch (e) {
    fallas++
    console.log(`FAIL ${nombre}\n      ${e.message}`)
  }
}
const esperar = (cond, msg) => { if (!cond) throw new Error(msg) }
const falla = (fn, texto) => {
  try { fn() } catch (e) { esperar(e.message.includes(texto), `mensaje inesperado: ${e.message}`); return }
  throw new Error(`debía fallar con "${texto}"`)
}
const fila = (nombre, valores) => hojas[nombre].appendRow(valores)

prueba('configurarPlanilla crea todas las pestañas', () => {
  gs('configurarPlanilla')
  for (const n of ['Config', 'Usuarios', 'Sucursales', 'Aseguradoras', 'Comprobantes', 'CobrosPrevistos', 'Lecturas']) esperar(hojas[n], `falta ${n}`)
  esperar(hojas.Config.getLastRow() > 1, 'Config sin valores iniciales')
})

// Completar la configuración como lo haría Cobranzas
const cfg = hojas.Config.filas
const setCfg = (clave, valor) => (cfg.find((f) => f[0] === clave)[1] = valor)
setCfg('carpetaDriveId', 'carpeta-123')
setCfg('correosGerencia', 'gerencia.general@svaauto.com.ar')
setCfg('avisosPorMail', 'SI')
fila('Usuarios', ['auditoria@svaauto.com.ar', 'Cobranzas', 'Cobranzas', ''])
fila('Usuarios', ['Rocamora@SVAAUTO.com.ar', 'Facturación Rocamora', 'Sucursal', 'rocamora '])
fila('Usuarios', ['gerencia.general@svaauto.com.ar', 'Gerencia General', 'Gerencia', ''])
// Cobranzas que además escanea lo de su propia sucursal
fila('Usuarios', ['escaneo@svaauto.com.ar', 'Cobranzas de Rocamora', 'Cobranzas', 'Rocamora'])
// Sucursal que además ve los totales de las compañías del grupo
fila('Usuarios', ['warnes@svaauto.com.ar', 'Facturación Warnes', 'Sucursal + compañías', 'Warnes'])
fila('Sucursales', ['Rocamora', '35, 37', 'Gerente de Rocamora', 'gerente.rocamora@svaauto.com.ar'])
fila('Sucursales', ['Warnes', '16, 14', 'Gerente de Warnes', 'gerente.warnes@svaauto.com.ar'])

const deLaPrueba = demo.filter((c) => c.sucursal === 'Rocamora' || c.sucursal === 'Warnes')
const lote = [...deLaPrueba.slice(0, 300), ...deLaPrueba.slice(300).filter((c) => c.estado === 'pendiente_drive' || c.estado === 'en_gestion' || c.estado === 'presentada')].map((c) => ({ ...c, id: `ref-${c.ref}`, eventos: [] })) // como llegan de la planilla: sin historial

prueba('una cuenta de afuera de la empresa no entra', () => {
  como('alguien@gmail.com')
  falla(() => gs('obtenerDatos'), '"motivo":"dominio"')
})
prueba('una cuenta de la empresa que no está en Usuarios no entra', () => {
  como('otro@svaauto.com.ar')
  falla(() => gs('obtenerDatos'), '"motivo":"usuario"')
})
prueba('Cobranzas pasa la planilla y se guardan las facturas', () => {
  como('auditoria@svaauto.com.ar')
  const r = gs('sincronizarDesdePlanilla', lote)
  esperar(r.nuevas === lote.length && r.actualizadas === 0, JSON.stringify(r))
})
prueba('pasar la planilla deja afuera las sucursales que no están en la prueba', () => {
  const otra = demo.find((c) => c.sucursal !== 'Rocamora' && c.sucursal !== 'Warnes')
  const r = gs('sincronizarDesdePlanilla', [{ ...otra, id: `ref-${otra.ref}` }])
  esperar(r.nuevas === 0 && r.omitidas === 1, JSON.stringify(r))
})
prueba('pasar la planilla otra vez no duplica y actualiza cobros', () => {
  const sinCobrar = lote.find((c) => c.tipo === 'FC' && c.estado === 'presentada')
  const otraVez = lote.map((c) => (c.id === sinCobrar.id ? { ...c, estado: 'cobrada', fechaCobro: '2026-11-03' } : c))
  const r = gs('sincronizarDesdePlanilla', otraVez)
  esperar(r.nuevas === 0 && r.actualizadas === 1, JSON.stringify(r))
  const leida = gs('obtenerDatos').datos.comprobantes.find((c) => c.id === sinCobrar.id)
  esperar(leida.estado === 'cobrada' && leida.fechaCobro === '2026-11-03', 'el cobro no se guardó')
})
prueba('si la documentación se anotó en la planilla, al pasarla otra vez queda aprobada en CobroSync', () => {
  como('auditoria@svaauto.com.ar')
  const c = gs('obtenerDatos').datos.comprobantes.find((x) => x.tipo === 'FC' && x.sucursal !== 'Rocamora' && x.documentos.length && x.documentos.every((d) => d.estado === 'faltante') && !x.fechaPresentacion)
  const original = lote.find((x) => x.id === c.id)
  const r = gs('sincronizarDesdePlanilla', [{ ...original, fechaDrive: '2026-11-10', fechaAprobacion: '2026-11-10', documentos: original.documentos.map((d) => ({ tipo: d.tipo, estado: 'ok' })) }])
  esperar(r.actualizadas === 1, JSON.stringify(r))
  const leida = gs('obtenerDatos').datos.comprobantes.find((x) => x.id === c.id)
  esperar(leida.documentos.every((d) => d.estado === 'ok') && leida.fechaAprobacion === '2026-11-10', 'no quedó aprobada')
})
prueba('el siniestro de la planilla completa el que CobroSync no tiene (y no pisa el que tiene)', () => {
  como('auditoria@svaauto.com.ar')
  const datos = gs('obtenerDatos').datos.comprobantes.filter((x) => x.tipo === 'FC' && lote.some((o) => o.id === x.id))
  const sin = datos[0]
  gs('aplicarCambios', [{ id: sin.id, campos: { siniestro: '' } }])
  const con = { ...datos[1], siniestro: '555555' }
  gs('aplicarCambios', [{ id: con.id, campos: { siniestro: '555555' } }])
  gs('sincronizarDesdePlanilla', [{ ...lote.find((o) => o.id === sin.id), siniestro: '029-9-506622' }, { ...lote.find((o) => o.id === con.id), siniestro: '111111' }])
  const leidas = gs('obtenerDatos').datos.comprobantes
  esperar(leidas.find((x) => x.id === sin.id).siniestro === '029-9-506622', 'no completó el siniestro')
  esperar(leidas.find((x) => x.id === con.id).siniestro === con.siniestro, 'pisó el siniestro que ya tenía')
})
prueba('una factura sin referencia no se duplica al pasar la planilla otra vez', () => {
  const base = lote.find((c) => c.tipo === 'FC')
  const sinRef = { ...base, ref: '', numero: 99999, id: `pl-FC-${base.puntoVenta}-99999` }
  esperar(gs('sincronizarDesdePlanilla', [sinRef]).nuevas === 1, 'no se agregó')
  esperar(gs('sincronizarDesdePlanilla', [sinRef]).nuevas === 0, 'se duplicó')
})
prueba('los datos vuelven con el mismo formato que usa la aplicación', () => {
  const c = gs('obtenerDatos').datos.comprobantes.find((x) => x.tipo === 'FC')
  const original = lote.find((x) => x.id === c.id)
  esperar(typeof c.total === 'number' && c.total === original.total, `total ${c.total}`)
  esperar(typeof c.numero === 'number', 'numero no es número')
  esperar(typeof c.ref === 'string', 'ref no es texto')
  esperar(Array.isArray(c.documentos) && Array.isArray(c.eventos) && Array.isArray(c.reclamos), 'listas mal leídas')
  esperar(c.fecha === original.fecha, `fecha ${c.fecha}`)
})
prueba('la sucursal solo recibe sus facturas (aunque el nombre esté escrito distinto)', () => {
  como('rocamora@svaauto.com.ar')
  const d = gs('obtenerDatos')
  esperar(d.usuario.rol === 'sucursal', `rol ${d.usuario.rol}`)
  esperar(d.datos.comprobantes.length > 0, 'no recibió ninguna')
  esperar(d.datos.comprobantes.every((c) => c.sucursal === 'Rocamora'), 'recibió facturas de otra sucursal')
})
prueba('la sucursal carga documentos pero no puede cambiar el importe', () => {
  const c = gs('obtenerDatos').datos.comprobantes.find((x) => x.tipo === 'FC')
  gs('aplicarCambios', [{ id: c.id, campos: { total: 1 }, documentos: c.documentos.map((d) => ({ ...d, estado: 'en_revision', archivo: 'x.pdf' })) }])
  como('auditoria@svaauto.com.ar')
  const leido = gs('obtenerDatos').datos.comprobantes.find((x) => x.id === c.id)
  esperar(leido.total === c.total, 'la sucursal pudo cambiar el importe')
  esperar(leido.documentos.every((d) => d.estado === 'en_revision'), 'no se guardaron los documentos')
})
prueba('Cobranzas da de alta una compañía, le carga varios mails, la pausa y la reactiva', () => {
  como('auditoria@svaauto.com.ar')
  gs('guardarAseguradoras', [{ id: 'seguros-del-sur', nombre: 'Seguros del Sur', email: '', canal: 'portal', plazoPagoDias: 30 }])
  gs('guardarAseguradoras', [{ id: 'seguros-del-sur', email: 'a@sur.example, b@sur.example', portalUrl: 'https://portal.sur.example' }], true, true)
  gs('guardarAseguradoras', [{ id: 'seguros-del-sur', pausada: true }], true, true)
  let a = gs('obtenerDatos').datos.aseguradoras.find((x) => x.id === 'seguros-del-sur')
  esperar(a && a.pausada === true && a.email === 'a@sur.example, b@sur.example' && a.plazoPagoDias === 30, 'no quedó pausada con sus datos')
  gs('guardarAseguradoras', [{ id: 'seguros-del-sur', pausada: false, email: '' }], true, true)
  a = gs('obtenerDatos').datos.aseguradoras.find((x) => x.id === 'seguros-del-sur')
  esperar(a.pausada === false && !a.email && a.portalUrl === 'https://portal.sur.example', 'no se reactivó o no se pudo vaciar el mail')
  como('rocamora@svaauto.com.ar')
  let error = ''
  try { gs('guardarAseguradoras', [{ id: 'otra', nombre: 'Otra' }]) } catch (e) { error = String(e) }
  esperar(error, 'una sucursal pudo dar de alta una compañía')
})
prueba('la sucursal no puede aprobar sus propios documentos', () => {
  como('rocamora@svaauto.com.ar')
  const c = gs('obtenerDatos').datos.comprobantes.find((x) => x.tipo === 'FC' && x.documentos.some((d) => d.estado === 'faltante'))
  gs('aplicarCambios', [{ id: c.id, documentos: c.documentos.map((d) => ({ ...d, estado: 'ok', archivo: 'x.pdf' })) }])
  como('auditoria@svaauto.com.ar')
  const leido = gs('obtenerDatos').datos.comprobantes.find((x) => x.id === c.id)
  esperar(!leido.documentos.some((d) => d.estado === 'ok' && c.documentos.find((o) => o.tipo === d.tipo).estado !== 'ok'), 'la sucursal aprobó documentos')
  esperar(!leido.fechaAprobacion, 'quedó con fecha de aprobación')
})
prueba('Cobranzas con sucursal propia sube lo suyo, pero lo aprueba otra persona de Cobranzas', () => {
  setCfg('correoSoporte', 'auditoria@svaauto.com.ar') // la administradora es otra cuenta
  como('escaneo@svaauto.com.ar')
  const d = gs('obtenerDatos')
  esperar(d.usuario.rol === 'auditoria' && d.usuario.sucursalPropia === 'Rocamora', 'no quedó como Cobranzas con sucursal propia')
  const c = d.datos.comprobantes.find((x) => x.tipo === 'FC' && x.sucursal === 'Rocamora' && x.documentos.some((y) => y.estado === 'faltante'))
  const tipo = c.documentos.find((y) => y.estado === 'faltante').tipo
  gs('aplicarCambios', [{ id: c.id, documentos: [{ tipo, estado: 'en_revision', archivo: 'escaneo.pdf', url: 'u1' }] }])
  let doc = gs('obtenerDatos').datos.comprobantes.find((x) => x.id === c.id).documentos.find((y) => y.tipo === tipo)
  esperar(doc.estado === 'en_revision' && doc.subidoPor === 'Cobranzas de Rocamora', 'no quedó firmado por quien lo subió')
  gs('aplicarCambios', [{ id: c.id, documentos: [{ ...doc, estado: 'ok' }] }])
  doc = gs('obtenerDatos').datos.comprobantes.find((x) => x.id === c.id).documentos.find((y) => y.tipo === tipo)
  esperar(doc.estado === 'en_revision', 'se aprobó su propio escaneo')
  como('auditoria@svaauto.com.ar')
  gs('aplicarCambios', [{ id: c.id, documentos: [{ ...doc, estado: 'ok' }] }])
  doc = gs('obtenerDatos').datos.comprobantes.find((x) => x.id === c.id).documentos.find((y) => y.tipo === tipo)
  esperar(doc.estado === 'ok', 'la otra persona de Cobranzas no pudo aprobarlo')
  // La administradora sí aprueba lo que escaneó ella
  const otra = gs('obtenerDatos').datos.comprobantes.find((x) => x.tipo === 'FC' && x.sucursal !== 'Rocamora' && x.fecha >= '2026-10-01' && x.documentos.some((y) => y.estado === 'faltante'))
  const t2 = otra.documentos.find((y) => y.estado === 'faltante').tipo
  gs('aplicarCambios', [{ id: otra.id, documentos: [{ tipo: t2, estado: 'en_revision', archivo: 'mio.pdf', url: 'u2' }] }])
  let mio = gs('obtenerDatos').datos.comprobantes.find((x) => x.id === otra.id).documentos.find((y) => y.tipo === t2)
  gs('aplicarCambios', [{ id: otra.id, documentos: [{ ...mio, estado: 'ok' }] }])
  mio = gs('obtenerDatos').datos.comprobantes.find((x) => x.id === otra.id).documentos.find((y) => y.tipo === t2)
  esperar(mio.estado === 'ok', 'la administradora no pudo aprobar su propio escaneo')
  setCfg('correoSoporte', '')
})
prueba('la sucursal puede quitar un documento subido por error, pero no uno aprobado', () => {
  como('rocamora@svaauto.com.ar')
  const c = gs('obtenerDatos').datos.comprobantes.find((x) => x.tipo === 'FC' && x.documentos.some((d) => d.estado === 'en_revision'))
  const enRevision = c.documentos.find((d) => d.estado === 'en_revision')
  gs('aplicarCambios', [{ id: c.id, documentos: [{ tipo: enRevision.tipo, estado: 'faltante' }] }])
  let leido = gs('obtenerDatos').datos.comprobantes.find((x) => x.id === c.id)
  esperar(leido.documentos.find((d) => d.tipo === enRevision.tipo).estado === 'faltante', 'no se pudo quitar')
  const aprobado = gs('obtenerDatos').datos.comprobantes.find((x) => x.tipo === 'FC' && x.documentos.some((d) => d.estado === 'ok'))
  const ok = aprobado.documentos.find((d) => d.estado === 'ok')
  gs('aplicarCambios', [{ id: aprobado.id, documentos: [{ tipo: ok.tipo, estado: 'faltante' }] }])
  leido = gs('obtenerDatos').datos.comprobantes.find((x) => x.id === aprobado.id)
  esperar(leido.documentos.find((d) => d.tipo === ok.tipo).estado === 'ok', 'la sucursal pudo quitar un documento aprobado')
  // Se vuelve a dejar para la revisión de la prueba siguiente
  gs('aplicarCambios', [{ id: c.id, documentos: [{ ...enRevision }] }])
})
prueba('la fecha de aprobación se pone al aprobar todo y se vacía si se observa algo', () => {
  como('auditoria@svaauto.com.ar')
  const c = gs('obtenerDatos').datos.comprobantes.find((x) => x.tipo === 'FC' && x.documentos.some((d) => d.estado === 'en_revision'))
  gs('aplicarCambios', [{ id: c.id, documentos: c.documentos.slice(0, 1).map((d) => ({ ...d, estado: 'ok' })) }])
  let leido = gs('obtenerDatos').datos.comprobantes.find((x) => x.id === c.id)
  esperar(!leido.fechaAprobacion, 'se puso la fecha con documentos sin aprobar')
  gs('aplicarCambios', [{ id: c.id, documentos: c.documentos.map((d) => ({ ...d, estado: 'ok' })) }])
  leido = gs('obtenerDatos').datos.comprobantes.find((x) => x.id === c.id)
  esperar(/^\d{4}-\d{2}-\d{2}$/.test(leido.fechaAprobacion ?? ''), `fecha: ${leido.fechaAprobacion}`)
  gs('aplicarCambios', [{ id: c.id, documentos: [{ ...c.documentos[1], estado: 'observado', motivo: 'Ilegible' }] }])
  leido = gs('obtenerDatos').datos.comprobantes.find((x) => x.id === c.id)
  esperar(leido.fechaAprobacion === null, 'no se vació al observar')
})
prueba('la sucursal no puede tocar facturas de otra sucursal', () => {
  como('auditoria@svaauto.com.ar')
  const ajena = gs('obtenerDatos').datos.comprobantes.find((x) => x.sucursal === 'Warnes')
  como('rocamora@svaauto.com.ar')
  const r = gs('aplicarCambios', [{ id: ajena.id, campos: { observaciones: 'x' } }])
  esperar(r.errores?.[0]?.mensaje.includes('otra sucursal'), JSON.stringify(r.errores))
  falla(() => gs('subirArchivo', ajena.id, 'factura', 'f.pdf', 'application/pdf', 'AAAA'), 'otra sucursal')
})
prueba('Gerencia solo consulta', () => {
  como('gerencia.general@svaauto.com.ar')
  const d = gs('obtenerDatos')
  esperar(d.usuario.rol === 'gerencia' && d.datos.comprobantes.length === lote.length + 1, 'Gerencia no ve todo') // + la factura sin referencia de la prueba anterior
  falla(() => gs('aplicarCambios', [{ id: d.datos.comprobantes[0].id, campos: { observaciones: 'x' } }]), 'solo puede consultar')
})
prueba('Cobranzas aprueba y registra el cobro', () => {
  como('auditoria@svaauto.com.ar')
  const c = gs('obtenerDatos').datos.comprobantes.find((x) => x.estado === 'presentada')
  gs('aplicarCambios', [{ id: c.id, campos: { estado: 'cobrada', fechaCobro: '2026-11-04' } }, { id: c.id, evento: { tipo: 'mensaje', texto: 'Cobro registrado' } }])
  const leido = gs('obtenerDatos').datos.comprobantes.find((x) => x.id === c.id)
  esperar(leido.estado === 'cobrada' && leido.eventos.at(-1).texto === 'Cobro registrado', 'no se guardó el cobro')
})
prueba('dos personas en la misma factura a la vez: no se pisan', () => {
  como('auditoria@svaauto.com.ar')
  const c = gs('obtenerDatos').datos.comprobantes.find((x) => x.sucursal === 'Rocamora' && x.tipo === 'FC' && x.estado !== 'cobrada')
  // Las dos abrieron la factura igual; cada una guarda su cambio sin ver el de la otra
  como('rocamora@svaauto.com.ar')
  gs('aplicarCambios', [{ id: c.id, documentos: [{ tipo: 'orden', estado: 'en_revision', archivo: 'orden firmada.jpg' }] }, { id: c.id, evento: { tipo: 'subida', texto: 'Subió la orden firmada' } }])
  como('auditoria@svaauto.com.ar')
  gs('aplicarCambios', [{ id: c.id, campos: { observaciones: 'Revisar la orden' } }, { id: c.id, evento: { tipo: 'mensaje', texto: 'Ojo con la orden' } }])
  const final = gs('obtenerDatos').datos.comprobantes.find((x) => x.id === c.id)
  esperar(final.documentos.find((d) => d.tipo === 'orden').archivo === 'orden firmada.jpg', 'se perdió la orden de la sucursal')
  esperar(final.observaciones === 'Revisar la orden', 'se perdió la observación de Cobranzas')
  const textos = final.eventos.map((e) => e.texto)
  esperar(textos.includes('Subió la orden firmada') && textos.includes('Ojo con la orden'), `conversación: ${textos.join(' | ')}`)
  const deSucursal = final.eventos.find((e) => e.texto === 'Subió la orden firmada')
  esperar(deSucursal.autor === 'Facturación Rocamora' && deSucursal.area === 'sucursal', 'el servidor no firmó el mensaje')
})
prueba('notas de crédito parciales y cobro por otro importe se guardan bien', () => {
  como('rocamora@svaauto.com.ar')
  const c = gs('obtenerDatos').datos.comprobantes.find((x) => x.tipo === 'FC' && x.estado !== 'cobrada' && x.estado !== 'anulada')
  // La sucursal avisa una NC parcial, pero no puede tocar el saldo
  gs('aplicarCambios', [{ id: c.id, campos: { anulacionInformada: { fecha: '2026-11-04', motivo: 'Repuesto', parcial: true, importe: 1000 }, acreditado: 999999 } }])
  como('auditoria@svaauto.com.ar')
  let leido = gs('obtenerDatos').datos.comprobantes.find((x) => x.id === c.id)
  esperar(leido.anulacionInformada?.parcial === true && leido.anulacionInformada.importe === 1000, 'no se guardó el aviso de la sucursal')
  esperar(leido.acreditado === null, `la sucursal pudo cambiar el saldo: ${leido.acreditado}`)
  // Cobranzas vincula la NC parcial y registra el cobro por otro importe
  gs('aplicarCambios', [{ id: c.id, campos: { acreditado: 1000, anulacionInformada: null, estado: 'cobrada', fechaCobro: '2026-11-04', importeCobrado: 5000.5, percepciones: 120.25 } }])
  leido = gs('obtenerDatos').datos.comprobantes.find((x) => x.id === c.id)
  esperar(leido.acreditado === 1000 && leido.importeCobrado === 5000.5 && leido.percepciones === 120.25, JSON.stringify([leido.acreditado, leido.importeCobrado, leido.percepciones]))
  esperar(leido.anulacionInformada === null, 'no se limpió el aviso')
})
prueba('un cambio rechazado no traba a los demás', () => {
  como('rocamora@svaauto.com.ar')
  const propias = gs('obtenerDatos').datos.comprobantes.filter((x) => x.tipo === 'FC')
  const r = gs('aplicarCambios', [{ id: 'no-existe', campos: { observaciones: 'x' } }, { id: propias[0].id, evento: { tipo: 'mensaje', texto: 'Sigue funcionando' } }])
  esperar(r.errores.length === 1 && r.errores[0].id === 'no-existe', JSON.stringify(r.errores))
  esperar(r.comprobantes.some((x) => x.id === propias[0].id && x.eventos.at(-1).texto === 'Sigue funcionando'), 'el segundo cambio no se guardó')
})
prueba('cada minuto llegan solo los cambios nuevos', () => {
  como('auditoria@svaauto.com.ar')
  const desde = gs('obtenerDatos').ahora
  const c = gs('obtenerDatos').datos.comprobantes[5]
  esperar(gs('obtenerCambios', desde).comprobantes.length === 0, 'trajo cambios viejos')
  const espera = Date.now() + 5
  while (Date.now() < espera);
  como('rocamora@svaauto.com.ar')
  const propia = gs('obtenerDatos').datos.comprobantes.find((x) => x.tipo === 'FC')
  gs('aplicarCambios', [{ id: propia.id, evento: { tipo: 'mensaje', texto: 'Hola Cobranzas' } }])
  como('auditoria@svaauto.com.ar')
  const cambios = gs('obtenerCambios', desde).comprobantes
  esperar(cambios.length === 1 && cambios[0].id === propia.id, `trajo ${cambios.length}`)
  como('rocamora@svaauto.com.ar')
  esperar(gs('obtenerCambios', desde).comprobantes.every((x) => x.sucursal === 'Rocamora'), 'la sucursal recibió cambios ajenos')
  void c
})
prueba('las notificaciones leídas se guardan en la cuenta', () => {
  como('auditoria@svaauto.com.ar')
  gs('marcarLeidas', ['a', 'b'])
  gs('marcarLeidas', ['b', 'c'])
  const leidas = gs('obtenerDatos').leidas
  esperar(leidas.join(',') === 'a,b,c', leidas.join(','))
  como('rocamora@svaauto.com.ar')
  esperar(gs('obtenerDatos').leidas.length === 0, 'se mezclaron las leídas de otra cuenta')
})
prueba('la sucursal sube un archivo y queda en Drive en la carpeta de la factura', () => {
  como('rocamora@svaauto.com.ar')
  const c = gs('obtenerDatos').datos.comprobantes.find((x) => x.tipo === 'FC')
  const datos = Buffer.from('hola').toString('base64')
  const numero = `${c.puntoVenta}-${c.numero}`
  falla(() => gs('subirArchivo', c.id, 'orden', `${numero} orden.jpg`, 'image/jpeg', datos), 'Solo se aceptan PDF')
  falla(() => gs('subirArchivo', c.id, 'orden', 'scan0001.pdf', 'application/pdf', datos), 'número de la factura')
  const r = gs('subirArchivo', c.id, 'orden', `${numero} orden.pdf`, 'application/pdf', datos)
  esperar(r.url.startsWith('https://drive.google.com/'), 'sin link')
  const subido = raizDrive.getFoldersByName('Rocamora').next().getFoldersByName(c.fecha.slice(0, 7)).next().getFoldersByName(`FC ${c.puntoVenta}-${c.numero}`).next().getFiles()
  let ultimo = null
  while (subido.hasNext()) ultimo = subido.next()
  esperar(ultimo && ultimo.compartido === 'DOMAIN_WITH_LINK/VIEW', 'el archivo no quedó visible para la empresa con el link')
  esperar(r.archivo === `${numero} orden.pdf` && ultimo.nombre === `${numero} orden.pdf`, `cambió el nombre del archivo: ${r.archivo}`)
  esperar(archivos.at(-1).startsWith(`CobroSync/Rocamora/${c.fecha.slice(0, 7)}/FC ${c.puntoVenta}-`), archivos.at(-1))
})
prueba('Cobranzas carga facturas nuevas del ERP y no se duplican', () => {
  como('auditoria@svaauto.com.ar')
  const nueva = { ...lote[0], id: 'erp-999', ref: '9999999' }
  esperar(gs('agregarComprobantes', [nueva, nueva]) === 1, 'duplicó o no agregó')
  const otra = { ...lote[1], id: 'erp-1000', ref: '9999998' }
  gs('aplicarCambios', [{ id: otra.id, nuevo: otra }, { id: otra.id, nuevo: otra }])
  esperar(gs('obtenerDatos').datos.comprobantes.filter((x) => x.id === 'erp-1000').length === 1, 'se duplicó al cargar desde la app')
  como('rocamora@svaauto.com.ar')
  const r = gs('aplicarCambios', [{ id: 'erp-x', nuevo: { ...otra, id: 'erp-x' } }])
  esperar(r.errores.length === 1 && r.errores[0].mensaje.includes('Solo Cobranzas'), JSON.stringify(r.errores))
  como('auditoria@svaauto.com.ar')
})
prueba('todos los días no sale ningún mail: solo se marca en CobroSync lo atrasado y lo crítico', () => {
  hojas.Comprobantes.filas.forEach((f, i) => { if (i > 0) f[HOJAS_COLUMNAS.indexOf('eventos')] = '' })
  mails.length = 0
  gs('avisosDiarios')
  esperar(mails.length === 0, `salieron ${mails.length} mails en el día`)
  const eventos = hojas.Comprobantes.filas.slice(1).map((f) => f[HOJAS_COLUMNAS.indexOf('eventos')]).join(' ')
  esperar(eventos.includes('resumen del viernes') && eventos.includes('gerencia general'), 'no quedaron los avisos para las notificaciones')
  const antes = eventos.length
  gs('avisosDiarios')
  esperar(hojas.Comprobantes.filas.slice(1).map((f) => f[HOJAS_COLUMNAS.indexOf('eventos')]).join(' ').length === antes, 'se repitieron los avisos')
})
prueba('el viernes no se reclama una factura con fecha comprometida que todavía no pasó', () => {
  como('rocamora@svaauto.com.ar')
  const pendiente = gs('obtenerDatos').datos.comprobantes.find((x) => x.tipo === 'FC' && !x.fechaPresentacion && x.estado !== 'cobrada' && x.estado !== 'anulada' && !x.anulacionInformada && x.documentos.some((d) => d.estado === 'faltante') && x.fecha < '2026-10-01')
  gs('aplicarCambios', [{ id: pendiente.id, campos: { compromiso: { fecha: '2099-01-01', motivo: 'El vehículo sigue en el taller' } } }])
  como('auditoria@svaauto.com.ar')
  mails.length = 0
  gs('enviarResumenSemanal_')
  const numero = `${pendiente.tipo} E ${pendiente.puntoVenta}-${pendiente.numero}`
  esperar(mails.length > 0, 'no salió ningún resumen')
  esperar(!mails.some((m) => m.body.includes(numero)), 'se reclamó una factura con fecha comprometida vigente')
})
prueba('el viernes: un resumen por sucursal con pendientes y un solo mail a Gerencia', () => {
  // Una factura vencida con 3 reclamos sin respuesta
  const iRec = hojas.Comprobantes.filas.findIndex((f, i) => i > 0 && f[HOJAS_COLUMNAS.indexOf('tipo')] === 'FC')
  const f = hojas.Comprobantes.filas[iRec]
  f[HOJAS_COLUMNAS.indexOf('estado')] = 'presentada'
  f[HOJAS_COLUMNAS.indexOf('vencimiento')] = '2026-01-01'
  f[HOJAS_COLUMNAS.indexOf('reclamos')] = JSON.stringify([1, 2, 3].map(() => ({ fecha: '2026-02-01', medio: 'mail', autor: 'Cobranzas', nota: '' })))
  mails.length = 0
  gs('enviarResumenSemanal_')
  const deSucursal = mails.filter((m) => m.subject.includes('Resumen semanal'))
  const aGerencia = mails.filter((m) => m.to === 'gerencia.general@svaauto.com.ar')
  // Un mail por sucursal con atrasadas (las que no tienen nada pendiente no reciben)
  esperar(deSucursal.some((m) => m.to === 'gerente.rocamora@svaauto.com.ar'), `resúmenes a: ${deSucursal.map((m) => m.to)}`)
  esperar(new Set(deSucursal.map((m) => m.to)).size === deSucursal.length, 'más de un resumen por sucursal')
  esperar(deSucursal[0].body.includes(' días'), 'el resumen de la sucursal no lista las facturas')
  esperar(aGerencia.length === 1 && mails.length === deSucursal.length + 1, `${aGerencia.length} mails a Gerencia, ${mails.length} en total`)
  const cuerpo = aGerencia[0].body
  esperar(cuerpo.includes('Cobranzas solicita su apoyo') && cuerpo.includes('Se solicita su intervención'), cuerpo.slice(0, 300))
  esperar(!cuerpo.includes(' E 3'), 'el mail a Gerencia lista facturas una por una')
})
prueba('si una sucursal no tiene nada pendiente, no le llega ningún mail', () => {
  const col = (n) => HOJAS_COLUMNAS.indexOf(n)
  hojas.Comprobantes.filas.forEach((f, i) => {
    if (i > 0 && f[col('sucursal')] === 'Warnes' && f[col('tipo')] === 'FC') {
      f[col('documentos')] = JSON.stringify(['factura', 'orden'].map((t) => ({ tipo: t, estado: 'ok' })))
    }
  })
  mails.length = 0
  gs('enviarResumenSemanal_')
  esperar(!mails.some((m) => m.to === 'gerente.warnes@svaauto.com.ar'), 'le llegó un mail a una sucursal sin pendientes')
  esperar(mails.some((m) => m.to === 'gerente.rocamora@svaauto.com.ar'), 'no le llegó a la que sí tiene')
})
prueba('pedidos: Cobranzas pide; la sucursal responde pero no puede borrar ni inventar pedidos', () => {
  como('auditoria@svaauto.com.ar')
  const c = gs('obtenerDatos').datos.comprobantes.find((x) => x.sucursal === 'Rocamora' && x.tipo === 'FC')
  gs('aplicarCambios', [{ id: c.id, campos: { pedidos: [{ id: 'p1', fecha: '2026-11-04', tipo: 'error_factura', detalle: 'El importe no coincide', autor: 'cualquiera' }] } }])
  como('rocamora@svaauto.com.ar')
  gs('aplicarCambios', [{ id: c.id, campos: { pedidos: [] } }])
  let leido = gs('obtenerDatos').datos.comprobantes.find((x) => x.id === c.id)
  esperar(leido.pedidos.length === 1, 'la sucursal pudo borrar el pedido')
  esperar(leido.pedidos[0].autor !== 'cualquiera', 'el pedido no quedó firmado por quien lo hizo')
  gs('aplicarCambios', [{ id: c.id, campos: { pedidos: [{ ...leido.pedidos[0], respuesta: { texto: 'Se refacturó con la FC 35-12000', autor: 'otro' } }, { id: 'falso', tipo: 'otro', detalle: 'x' }] } }])
  leido = gs('obtenerDatos').datos.comprobantes.find((x) => x.id === c.id)
  esperar(leido.pedidos.length === 1 && leido.pedidos[0].respuesta.texto.includes('35-12000'), JSON.stringify(leido.pedidos))
  esperar(leido.pedidos[0].respuesta.autor === 'Facturación Rocamora', 'la respuesta no la firma el servidor')
})
prueba('descargar: un PDF solo si es uno (FC OR no se repite); varios, en un .zip; la sucursal no puede', () => {
  como('auditoria@svaauto.com.ar')
  const [c, otra] = gs('obtenerDatos').datos.comprobantes.filter((x) => x.tipo === 'FC')
  const uno = 'https://drive.google.com/file/d/1AbCdEfGhIjKlMnOpQrStUvWxYz012345/view'
  const dos = 'https://drive.google.com/file/d/2ZyXwVuTsRqPoNmLkJiHgFeDcBa98765/view'
  gs('aplicarCambios', [{ id: c.id, documentos: [{ tipo: 'factura', estado: 'ok', url: uno }, { tipo: 'orden', estado: 'ok', url: uno }] }])
  gs('aplicarCambios', [{ id: otra.id, documentos: [{ tipo: 'factura', estado: 'ok', url: dos }] }])
  const r = gs('descargarDocumentos', [c.id], 'Sancor 2026-11-04')
  esperar(r.cantidad === 1 && r.archivos.length === 1 && /\.pdf$/.test(r.archivos[0].nombre), JSON.stringify(r.archivos.map((a) => a.nombre)))
  // La pantalla baja primero la lista y después cada PDF
  const l = gs('listarDocumentosParaBajar', [c.id, otra.id])
  esperar(l.archivos.length === 2 && l.archivos.every((x) => x.id && /\.pdf$/.test(x.nombre)) && new Set(l.archivos.map((x) => x.nombre)).size === 2, JSON.stringify(l.archivos))
  esperar(typeof gs('bajarDocumento', l.archivos[0].id).base64 === 'string', 'no bajó el PDF')
  const z = gs('descargarDocumentos', [c.id, otra.id], 'Sancor 2026-11-04')
  const nombres = z.archivos.map((a) => a.nombre)
  esperar(z.cantidad === 2 && nombres.length === 2 && nombres.every((n) => /\.pdf$/.test(n)) && new Set(nombres).size === 2, JSON.stringify(nombres))
  como('rocamora@svaauto.com.ar')
  falla(() => gs('descargarDocumentos', [c.id], 'x'), 'Solo Cobranzas')
})
prueba('presentar por mail: un mail por factura con sus PDF (sin repetir) y queda presentada', () => {
  como('auditoria@svaauto.com.ar')
  const d = gs('obtenerDatos').datos
  const c = d.comprobantes.find((x) => x.tipo === 'FC' && x.estado !== 'cobrada' && x.estado !== 'anulada')
  if (!d.aseguradoras.some((a) => a.id === c.aseguradoraId)) gs('guardarAseguradoras', [{ id: c.aseguradoraId, nombre: 'Compañía de prueba' }], true, true)
  gs('guardarContactosCompania', c.aseguradoraId, { email: 'facturas@cia.com' })
  const uno = 'https://drive.google.com/file/d/3AbCdEfGhIjKlMnOpQrStUvWxYz012345/view'
  gs('aplicarCambios', [{ id: c.id, documentos: [{ tipo: 'factura', estado: 'ok', url: uno }, { tipo: 'orden', estado: 'ok', url: uno }] }])
  const antes = mails.length
  const r = gs('presentarPorMail', [c.id], '2026-12-03')
  esperar(r.resultados[0].ok, JSON.stringify(r.resultados))
  const m = mails[mails.length - 1]
  esperar(mails.length === antes + 1 && m.to === 'facturas@cia.com' && m.attachments.length === 1 && /^Factura FC E/.test(m.subject), JSON.stringify({ to: m.to, s: m.subject, n: m.attachments.length }))
  const ahora = gs('obtenerDatos').datos.comprobantes.find((x) => x.id === c.id)
  esperar(ahora.estado === 'presentada' && ahora.fechaPresentacion === '2026-12-03' && !!ahora.vencimiento, `${ahora.estado} ${ahora.fechaPresentacion}`)
  esperar(ahora.eventos.at(-1).texto.includes('por mail, desde CobroSync'), ahora.eventos.at(-1).texto)
})
prueba('corregir el siniestro (cambia el nombre del PDF) no cambia quién lo subió', () => {
  como('auditoria@svaauto.com.ar')
  const c = gs('obtenerDatos').datos.comprobantes.find((x) => x.tipo === 'FC' && x.estado !== 'cobrada' && x.estado !== 'anulada')
  const url = 'https://drive.google.com/file/d/9ZyXwVuTsRqPoNmLkJiHgFeDcBa98765/view'
  gs('aplicarCambios', [{ id: c.id, documentos: [{ tipo: 'orden', estado: 'en_revision', url, archivo: '21-1 OR.pdf', subidoPor: 'Pablo Russo', fecha: '2026-12-15' }] }])
  // forzar que quede de la sucursal (lo subió ella)
  const hoja = hojas.Comprobantes
  const fila = hoja.filas.findIndex((f) => f[0] === c.id)
  const col = hoja.filas[0].indexOf('documentos')
  const docs = JSON.parse(hoja.filas[fila][col])
  docs.find((d) => d.tipo === 'orden').subidoPor = 'Pablo Russo'
  hoja.filas[fila][col] = JSON.stringify(docs)
  // Cobranzas corrige el siniestro: el PDF cambia de nombre
  const otros = JSON.parse(hoja.filas[fila][col]).map((d) => (d.tipo === 'orden' ? { ...d, archivo: '21-1 siniestro 999 OR.pdf' } : d))
  gs('aplicarCambios', [{ id: c.id, documentos: otros, campos: { siniestro: '999' } }])
  const orden = gs('obtenerDatos').datos.comprobantes.find((x) => x.id === c.id).documentos.find((d) => d.tipo === 'orden')
  esperar(orden.subidoPor === 'Pablo Russo' && orden.archivo === '21-1 siniestro 999 OR.pdf', JSON.stringify(orden))
})

prueba('presentar: tildar reserva en el servidor; si ya la tiene otra, no se la da', () => {
  como('auditoria@svaauto.com.ar')
  const c = gs('obtenerDatos').datos.comprobantes.find((x) => x.tipo === 'FC' && x.estado !== 'cobrada')
  const r = gs('tomarFacturas', [c.id], 20, [])
  esperar(!!r.tomadas[c.id], JSON.stringify(r))
  esperar(gs('obtenerCambios', '2000-01-01').reservas[c.id].por === 'Cobranzas', 'no la informa a los demás')
  como('escaneo@svaauto.com.ar')
  const r2 = gs('tomarFacturas', [c.id], 20, [])
  esperar(!r2.tomadas[c.id] && r2.deOtra[c.id].por === 'Cobranzas', JSON.stringify(r2))
  como('auditoria@svaauto.com.ar')
  gs('tomarFacturas', [], 20, [c.id])
  como('escaneo@svaauto.com.ar')
  const r3 = gs('tomarFacturas', [c.id], 20, [])
  esperar(!!r3.tomadas[c.id], 'no la soltó: ' + JSON.stringify(r3))
  gs('tomarFacturas', [], 20, [c.id])
  como('auditoria@svaauto.com.ar')
})

prueba('varios accesos por compañía (facturas y retenciones): solo los ve Cobranzas', () => {
  como('auditoria@svaauto.com.ar')
  const a = gs('obtenerDatos').datos.aseguradoras[0]
  const r = gs('guardarAccesos', a.id, [{ nombre: 'Facturas', usuario: 'u1', clave: 'c1' }, { nombre: 'Retenciones', usuario: 'u2', clave: 'c2' }, { nombre: 'vacío', usuario: '', clave: '' }])
  esperar(r.usuarioPlataforma === 'u1' && r.nombreAcceso === 'Facturas' && JSON.parse(r.otrosAccesos).length === 1, JSON.stringify(r))
  const visto = gs('obtenerDatos').datos.aseguradoras.find((x) => x.id === a.id)
  esperar(JSON.parse(visto.otrosAccesos)[0].usuario === 'u2', 'no lo guardó')
})

prueba('eliminar cargados por error: vacía la fila, guarda la copia y no toca los que tienen movimiento', () => {
  como('auditoria@svaauto.com.ar')
  const nuevo = { id: 'ref-999001', ref: '999001', tipo: 'FC', fecha: '2026-12-14', sucursal: 'Rocamora', puntoVenta: 16, numero: 1, aseguradoraId: 'x', siniestro: '', patente: '', total: 100, fechaDrive: null, subidoPor: null, fechaPresentacion: null, vencimiento: null, fechaCobro: null, estado: 'pendiente_drive', ncReferencia: null, ncInformada: null, compromiso: null, reclamos: [], observaciones: '', documentos: [], eventos: [{ fecha: '2026-12-14', autor: 'Sistema', area: 'sistema', tipo: 'aviso', texto: 'Factura cargada desde Quiter' }] }
  gs('agregarComprobantes', [nuevo])
  const antes = gs('obtenerCambios', '2000-01-01').ahora
  const r = gs('eliminarCargadosPorError', [nuevo.id], 'No es de SVA')
  esperar(r.eliminados.length === 1, JSON.stringify(r))
  esperar(!gs('obtenerDatos').datos.comprobantes.some((c) => c.id === nuevo.id), 'sigue apareciendo')
  esperar(gs('obtenerCambios', '2000-01-01').eliminados.includes(nuevo.id), 'no avisa a las demás pantallas')
  // una con movimiento no se elimina
  const otra = gs('obtenerDatos').datos.comprobantes.find((c) => c.fechaPresentacion)
  let error = ''
  try { gs('eliminarCargadosPorError', [otra.id], 'x') } catch (e) { error = e.message }
  esperar(/no se puede eliminar/.test(error), error)
  esperar(gs('obtenerDatos').datos.comprobantes.some((c) => c.id === otra.id), 'borró una con movimiento')
  void antes
})

prueba('cobro de la planilla: si se borra la fecha en la planilla, vuelve a figurar sin cobrar (solo si el cobro salió de ahí)', () => {
  como('auditoria@svaauto.com.ar')
  const todos = gs('obtenerDatos').datos.comprobantes.filter((x) => x.tipo === 'FC' && x.estado !== 'cobrada' && x.estado !== 'anulada' && !x.ingresoId)
  const [a, b] = todos
  const sync = (lista) => vm.runInContext(`sincronizarLista_(${JSON.stringify(lista)}, 'Prueba')`, contexto)
  const comoPlanilla = (c, estado, fechaCobro) => ({ ...c, estado, fechaCobro, documentos: [], eventos: [] })
  // a: la cobra la planilla; b: se cobra en CobroSync (legajo)
  sync([comoPlanilla(a, 'cobrada', '2026-12-20'), comoPlanilla(b, b.estado, null)])
  gs('aplicarCambios', [{ id: b.id, campos: { estado: 'cobrada', fechaCobro: '2026-12-21' } }])
  vm.runInContext(`(function(){var h=hoja_(HOJAS.comprobantes);var f=buscarFila_(h,${JSON.stringify(b.id)});var x=leerFila_(h,f);x.eventos=(x.eventos||[]).concat([{fecha:'2026-12-21',autor:'A',area:'auditoria',tipo:'mensaje',texto:'Cobro registrado el 21/12/2026'}]);escribirFila_(h,HOJAS.comprobantes,f,x)})()`, contexto)
  let d = gs('obtenerDatos').datos.comprobantes
  esperar(d.find((x) => x.id === a.id).estado === 'cobrada', 'no tomó el cobro de la planilla')
  // Se borra la fecha en la planilla (para las dos)
  sync([comoPlanilla(a, 'presentada', null), comoPlanilla(b, 'presentada', null)])
  d = gs('obtenerDatos').datos.comprobantes
  const da = d.find((x) => x.id === a.id), db = d.find((x) => x.id === b.id)
  esperar(da.estado !== 'cobrada' && !da.fechaCobro, 'sigue cobrada: ' + da.estado)
  esperar(db.estado === 'cobrada', 'se borró un cobro hecho en CobroSync')
})

prueba('deshacer una presentación marcada por error: vuelve a Presentar (solo Cobranzas)', () => {
  como('auditoria@svaauto.com.ar')
  const c = gs('obtenerDatos').datos.comprobantes.find((x) => x.tipo === 'FC' && x.fechaPresentacion && x.estado === 'presentada')
  const r = gs('deshacerPresentacion', c.id, 'Era de otra compañía')
  const d = gs('obtenerDatos').datos.comprobantes.find((x) => x.id === c.id)
  esperar(!d.fechaPresentacion && !d.vencimiento && d.estado === 'en_gestion', JSON.stringify(d))
  esperar(r.comprobantes[0].id === c.id && /Se deshizo la presentación/.test(d.eventos.at(-1).texto), 'no quedó en la conversación')
  let error = ''
  try { gs('deshacerPresentacion', c.id) } catch (e) { error = e.message }
  esperar(/no está presentada/.test(error), error)
  como('rocamora@svaauto.com.ar')
  error = ''
  try { gs('deshacerPresentacion', c.id) } catch (e) { error = e.message }
  esperar(/Solo Cobranzas/.test(error), error)
  como('auditoria@svaauto.com.ar')
})

prueba('reclamo por mail: un mail con la tabla y el reclamo queda en cada factura', () => {
  como('auditoria@svaauto.com.ar')
  const d = gs('obtenerDatos').datos
  const dos = d.comprobantes.filter((x) => x.tipo === 'FC' && x.estado !== 'anulada').slice(0, 2)
  const antes = dos.map((c) => (c.reclamos || []).length)
  const n = mails.length
  const r = gs('enviarReclamo', dos.map((c) => c.id), { para: 'reclamos@cia.com; otro@cia.com', cc: 'yo@svaauto.com.ar', asunto: 'DEUDA PENDIENTE CUENTA X', texto: 't', html: '<table></table>' })
  esperar(mails.length === n + 1 && mails.at(-1).to === 'reclamos@cia.com,otro@cia.com' && mails.at(-1).cc === 'yo@svaauto.com.ar' && mails.at(-1).htmlBody, JSON.stringify(mails.at(-1)).slice(0, 300))
  const ahora = gs('obtenerDatos').datos.comprobantes
  dos.forEach((c, i) => {
    const x = ahora.find((y) => y.id === c.id)
    esperar(x.reclamos.length === antes[i] + 1 && x.reclamos.at(-1).medio === 'mail' && x.eventos.at(-1).tipo === 'reclamo', JSON.stringify(x.reclamos))
  })
  esperar(r.comprobantes.length === 2, 'devuelve las facturas')
  let error = ''
  try { gs('enviarReclamo', [dos[0].id], { para: 'sin-arroba', asunto: 'a', html: 'b' }) } catch (e) { error = e.message }
  esperar(/a quién/.test(error), error)
  // con el Excel y un PDF; el segundo mail (solo PDF) no vuelve a registrar
  const m2 = mails.length
  gs('enviarReclamo', [dos[0].id], { para: 'r@cia.com', asunto: 'A', html: 'b' }, { excel: { nombre: 'Reclamo Allianz', filas: [['Fecha', 'Total'], ['01/01/2026', 10.5]] }, adjuntos: [{ nombre: '21-1 FC OR.pdf', base64: Buffer.from('%PDF').toString('base64') }] })
  esperar(mails.length === m2 + 1 && mails.at(-1).attachments.length === 2 && !mails.at(-1).cc, JSON.stringify(mails.at(-1).attachments.map((x) => x.name)))
  const n3 = gs('obtenerDatos').datos.comprobantes.find((y) => y.id === dos[0].id).reclamos.length
  gs('enviarReclamo', [dos[0].id], { para: 'r@cia.com', asunto: 'A', html: 'b' }, { registrar: false })
  esperar(gs('obtenerDatos').datos.comprobantes.find((y) => y.id === dos[0].id).reclamos.length === n3, 'no registra dos veces')
})

prueba('presentar por mail con los PDF achicados en el navegador', () => {
  como('auditoria@svaauto.com.ar')
  const d = gs('obtenerDatos').datos
  const c = d.comprobantes.find((x) => x.tipo === 'FC' && x.estado !== 'cobrada' && x.estado !== 'anulada' && x.estado !== 'presentada')
  if (!d.aseguradoras.some((a) => a.id === c.aseguradoraId)) gs('guardarAseguradoras', [{ id: c.aseguradoraId, nombre: 'Compañía de prueba' }], true, true)
  gs('guardarContactosCompania', c.aseguradoraId, { email: 'facturas@cia.com' })
  const antes = mails.length
  const r = gs('presentarPorMail', [c.id], '2026-12-09', false, { [c.id]: [{ nombre: 'chico FC.pdf', base64: Buffer.from('%PDF-1.4 chico').toString('base64') }] })
  esperar(r.resultados[0].ok, JSON.stringify(r.resultados))
  const m = mails[mails.length - 1]
  esperar(mails.length === antes + 1 && m.attachments.length === 1 && m.attachments[0].getName() === 'chico FC.pdf', JSON.stringify(m.attachments.map((x) => x.name)))
})
prueba('mail y plataforma: el mail es el primer paso y queda presentada con los dos', () => {
  como('auditoria@svaauto.com.ar')
  const d = gs('obtenerDatos').datos
  const c = d.comprobantes.find((x) => x.tipo === 'FC' && x.estado !== 'cobrada' && x.estado !== 'anulada' && x.estado !== 'presentada')
  if (!d.aseguradoras.some((a) => a.id === c.aseguradoraId)) gs('guardarAseguradoras', [{ id: c.aseguradoraId, nombre: 'Compañía de prueba' }], true, true)
  gs('guardarContactosCompania', c.aseguradoraId, { email: 'facturas@cia.com' })
  const uno = 'https://drive.google.com/file/d/3AbCdEfGhIjKlMnOpQrStUvWxYz012345/view'
  gs('aplicarCambios', [{ id: c.id, documentos: [{ tipo: 'factura', estado: 'ok', url: uno }], campos: { pasos: null } }])
  const r = gs('presentarPorMail', [c.id], '2026-12-09', true)
  esperar(r.resultados[0].ok, JSON.stringify(r.resultados))
  let ahora = gs('obtenerDatos').datos.comprobantes.find((x) => x.id === c.id)
  esperar(ahora.estado !== 'presentada' && !ahora.fechaPresentacion && ahora.pasos && ahora.pasos.mail === '2026-12-09', JSON.stringify({ e: ahora.estado, p: ahora.pasos }))
  esperar(ahora.eventos.at(-1).interno && /Falta subirla/.test(ahora.eventos.at(-1).texto), ahora.eventos.at(-1).texto)
  // ya estaba subida: con el mail queda presentada
  gs('aplicarCambios', [{ id: c.id, campos: { pasos: { plataforma: '2026-12-09' } } }])
  gs('presentarPorMail', [c.id], '2026-12-09', true)
  ahora = gs('obtenerDatos').datos.comprobantes.find((x) => x.id === c.id)
  esperar(ahora.estado === 'presentada' && ahora.fechaPresentacion === '2026-12-09' && !ahora.pasos, JSON.stringify({ e: ahora.estado, p: ahora.pasos }))
})
prueba('ingresos: un extracto subido dos veces no se repite; al asignar la compañía aprende cómo figura en el banco', () => {
  como('auditoria@svaauto.com.ar')
  const d = gs('obtenerDatos').datos
  const a = d.aseguradoras[0]
  const movs = [
    { clave: 'BBVA|2026-12-01|1000.00|DNET 1|0', banco: 'BBVA', fecha: '2026-12-01', importe: 1000, texto: 'COMPANIA PRUEB', aseguradoraId: '' },
    { clave: 'BBVA|2026-12-02|2500.50|DNET 2|0', banco: 'BBVA', fecha: '2026-12-02', importe: 2500.5, texto: '', aseguradoraId: a.id },
  ]
  const r = gs('guardarIngresos', movs)
  esperar(r.nuevos === 2 && r.repetidos === 0, JSON.stringify({ n: r.nuevos, r: r.repetidos }))
  const otra = gs('guardarIngresos', movs)
  esperar(otra.nuevos === 0 && otra.repetidos === 2 && otra.ingresos.length === 2, `${otra.nuevos} ${otra.repetidos}`)
  const sinId = otra.ingresos.find((i) => !i.aseguradoraId)
  const cambiado = gs('cambiarIngreso', sinId.id, { aseguradoraId: a.id, aprender: true })
  esperar(cambiado.aseguradoraId === a.id, cambiado.aseguradoraId)
  const ficha = gs('obtenerDatos').datos.aseguradoras.find((x) => x.id === a.id)
  esperar(ficha.nombresBanco === 'COMPANIA PRUEB', String(ficha.nombresBanco))
  const c = d.comprobantes.find((x) => x.tipo === 'FC' && x.aseguradoraId === a.id) ?? d.comprobantes[0]
  const conFacturas = gs('cambiarIngreso', sinId.id, { facturas: [c.id], retenciones: 12.5 })
  esperar(conFacturas.facturas[0] === c.id && conFacturas.retenciones === 12.5, JSON.stringify(conFacturas.facturas))
  esperar(gs('obtenerIngresos').find((i) => i.id === sinId.id).facturas.length === 1, 'no quedaron las facturas')
  gs('cambiarIngreso', sinId.id, { retencionesDetalle: { ganancias: 10, iibb: 2.5 }, retenciones: 12.5 })
  const conDetalle = gs('obtenerIngresos').find((i) => i.id === sinId.id)
  esperar(conDetalle.retencionesDetalle && conDetalle.retencionesDetalle.ganancias === 10 && conDetalle.retenciones === 12.5, JSON.stringify(conDetalle.retencionesDetalle))
  gs('cambiarIngreso', sinId.id, { conciliadoEl: '2026-12-30' })
  esperar(gs('obtenerIngresos').find((i) => i.id === sinId.id).conciliadoEl === '2026-12-30', 'no quedó conciliado')
  gs('cambiarIngreso', sinId.id, { conciliadoEl: null })
  // Desde una fecha: lo anterior no se carga ni se muestra
  const conInicio = gs('fijarInicioIngresos', '2026-12-02')
  esperar(conInicio.desde === '2026-12-02' && conInicio.ingresos.every((i) => i.fecha >= '2026-12-02'), JSON.stringify(conInicio.ingresos.map((i) => i.fecha)))
  const viejo = gs('guardarIngresos', [{ clave: 'BBVA|2026-11-30|10.00|X|0', banco: 'BBVA', fecha: '2026-11-30', importe: 10, texto: '', aseguradoraId: a.id }])
  esperar(viejo.nuevos === 0 && viejo.anteriores === 1, JSON.stringify({ n: viejo.nuevos, a: viejo.anteriores }))
  // eCheqs de la versión anterior (sin fecha de recepción) y sin usar: se borran al abrir Ingresos
  vm.runInContext(`(function(){var h=hojaIngresos_();var cols=HOJAS.ingresos.columnas;var f=cols.map(function(k){return {id:'ing-viejo',clave:'eCheq|VIEJO',banco:'eCheq',fecha:'2027-01-10',importe:5,facturas:'[]'}[k]||'';});h.appendRow(f);})()`, contexto)
  esperar(!gs('obtenerIngresosConInicio').ingresos.some((i) => i.clave === 'eCheq|VIEJO') && !gs('obtenerIngresos').some((i) => i.clave === 'eCheq|VIEJO'), 'el eCheq viejo sigue')
  // Un eCheq cargado con la fecha de pago: al volver a subirlo se corrige con la de recepción y queda afuera si es anterior
  gs('guardarIngresos', [{ clave: 'eCheq|PRUEBA1', banco: 'eCheq', fecha: '2026-12-05', fechaAcreditacion: '2026-12-05', importe: 50, texto: '', aseguradoraId: a.id }])
  const otraVez = gs('guardarIngresos', [{ clave: 'eCheq|PRUEBA1', banco: 'eCheq', fecha: '2026-11-20', fechaAcreditacion: '2026-12-05', importe: 50, texto: '', aseguradoraId: a.id }])
  esperar(otraVez.nuevos === 0 && !otraVez.ingresos.some((i) => i.clave === 'eCheq|PRUEBA1'), 'el eCheq recibido antes del inicio sigue a la vista')
  esperar(gs('obtenerIngresos').find((i) => i.clave === 'eCheq|PRUEBA1').fechaAcreditacion === '2026-12-05', 'sin fecha de acreditación')
  // Pago esperado: facturas y retenciones antes de que entre al banco; al subir el extracto se une
  const esp = gs('crearPagoEsperado', a.id)
  gs('cambiarIngreso', esp.id, { facturas: [c.id], retenciones: 5 })
  const conUnion = gs('guardarIngresos', [{ clave: 'BBVA|2026-12-20|77.00|983', banco: 'BBVA', fecha: '2026-12-20', importe: 77, texto: '', aseguradoraId: a.id, unirA: esp.id }])
  const unido = conUnion.ingresos.find((i) => i.id === esp.id)
  esperar(conUnion.unidos === 1 && conUnion.nuevos === 0 && unido.banco === 'BBVA' && unido.importe === 77 && unido.facturas[0] === c.id && unido.retenciones === 5, JSON.stringify(unido))
  // Sin que la pantalla lo sepa (la de quien sube el extracto no tenía el esperado): lo une el servidor por compañía e importe
  const esp3 = gs('crearPagoEsperado', a.id)
  gs('cambiarIngreso', esp3.id, { importe: 1000, retenciones: 50 })
  const solo = gs('guardarIngresos', [{ clave: 'GAL|2026-12-22|1000.04|Z', banco: 'Galicia', fecha: '2026-12-22', importe: 1000.04, texto: '', aseguradoraId: a.id }])
  esperar(solo.unidos === 1 && solo.nuevos === 0 && solo.ingresos.find((i) => i.id === esp3.id).banco === 'Galicia', JSON.stringify({ u: solo.unidos, n: solo.nuevos }))
  // Con "Unir": el del banco ya cargado pasa al esperado y se borra
  const esp2 = gs('crearPagoEsperado', a.id)
  gs('cambiarIngreso', esp2.id, { retenciones: 3 })
  const suelto = gs('guardarIngresos', [{ clave: 'BBVA|2026-12-21|88.00|983', banco: 'BBVA', fecha: '2026-12-21', importe: 88, texto: '', aseguradoraId: a.id }]).ingresos.find((i) => i.clave === 'BBVA|2026-12-21|88.00|983')
  const u2 = gs('unirConEsperado', suelto.id, esp2.id)
  esperar(u2.unido.importe === 88 && u2.unido.retenciones === 3 && !u2.ingresos.some((i) => i.id === suelto.id), JSON.stringify(u2.unido))
  gs('fijarInicioIngresos', '')
  esperar(gs('obtenerIngresosConInicio').desde === '', 'no se borró el inicio')
  como('rocamora@svaauto.com.ar')
  falla(() => gs('obtenerIngresos'), 'solo Cobranzas')
  falla(() => gs('fijarInicioIngresos', '2026-12-01'), 'solo Cobranzas')
})
prueba('en pausa: se guarda con su motivo, la nota interna queda marcada y no cuenta como atrasada', () => {
  como('auditoria@svaauto.com.ar')
  const d = gs('obtenerDatos').datos
  const c = d.comprobantes.find((x) => x.tipo === 'FC' && x.estado !== 'cobrada' && x.estado !== 'anulada' && !x.fechaPresentacion)
  const pausa = { motivo: 'Siniestro inhabilitado', comentario: 'Reclamado por el portal', fecha: '2026-12-04', autor: 'Auditoría' }
  gs('aplicarCambios', [{ id: c.id, campos: { pausa }, evento: { tipo: 'mensaje', texto: 'En pausa: Siniestro inhabilitado', interno: true } }])
  const ahora = gs('obtenerDatos').datos.comprobantes.find((x) => x.id === c.id)
  esperar(ahora.pausa && ahora.pausa.motivo === 'Siniestro inhabilitado', JSON.stringify(ahora.pausa))
  esperar(ahora.eventos.at(-1).interno === true, JSON.stringify(ahora.eventos.at(-1)))
  esperar(vm.runInContext(`esperaALaSucursal_(${JSON.stringify(ahora)})`, contexto) === false, 'cuenta como atrasada')
  gs('aplicarCambios', [{ id: c.id, campos: { pausa: null } }])
  esperar(gs('obtenerDatos').datos.comprobantes.find((x) => x.id === c.id).pausa === null, 'no se reanudó')
})
prueba('siniestro no habilitado: sale el mail a quien lo habilita y la factura queda en pausa', () => {
  como('auditoria@svaauto.com.ar')
  const d = gs('obtenerDatos').datos
  const c = d.comprobantes.find((x) => x.tipo === 'FC' && x.siniestro && x.estado !== 'cobrada' && x.estado !== 'anulada' && !x.pausa)
  falla(() => gs('avisarSiniestroNoHabilitado', [c.id]), 'nombre de la plataforma')
  falla(() => gs('avisarSiniestroNoHabilitado', [c.id], 'Grant').resultados[0].ok || (() => { throw new Error('a quién avisar') })(), 'a quién avisar')
  gs('guardarContactosCompania', c.aseguradoraId, { mailSiniestros: 'habilita@plataforma.example' })
  // Sin el PDF de la factura no sale
  const docsAntes = c.documentos
  const ponerDocs = (docs) => vm.runInContext(`(function(){var h=hoja_(HOJAS.comprobantes);var f=buscarFila_(h,${JSON.stringify(c.id)});var x=leerFila_(h,f);x.documentos=${JSON.stringify(docs)};escribirFila_(h,HOJAS.comprobantes,f,x)})()`, contexto)
  ponerDocs([{ tipo: 'orden', estado: 'aprobado', url: 'https://drive.google.com/file/d/ordenordenordenordenorden1/view', archivo: 'or.pdf' }])
  mails.length = 0
  const sin = gs('avisarSiniestroNoHabilitado', [c.id], 'Grant').resultados[0]
  esperar(/PDF de la factura/.test(sin.error) && mails.length === 0, 'salió sin la factura: ' + JSON.stringify(sin))
  ponerDocs([{ tipo: 'factura', estado: 'aprobado', url: 'https://drive.google.com/file/d/facturafacturafacturafactu1/view', archivo: 'fc.pdf' }, { tipo: 'orden', estado: 'aprobado', url: 'https://drive.google.com/file/d/ordenordenordenordenorden1/view', archivo: 'or.pdf' }])
  const r = gs('avisarSiniestroNoHabilitado', [c.id], 'Grant', { [c.id]: [{ nombre: 'error.png', tipo: 'image/png', base64: 'iVBORw0KGgo=' }] })
  esperar(r.resultados[0].ok && mails.length === 1 && mails[0].to === 'habilita@plataforma.example', JSON.stringify(r.resultados))
  esperar(mails[0].subject.includes(String(c.siniestro).trim()) && mails[0].subject.includes('Grant') && mails[0].body.includes('plataforma Grant'), mails[0].subject)
  esperar((mails[0].attachments || []).length === 2, 'adjuntos: ' + (mails[0].attachments || []).length)
  const ahora = gs('obtenerDatos').datos.comprobantes.find((x) => x.id === c.id)
  esperar(ahora.pausa && ahora.pausa.motivo === 'Siniestro inhabilitado' && ahora.eventos.at(-1).interno === true, JSON.stringify(ahora.pausa))
  // Una vez habilitado, se reanuda y vuelve a Presentar
  gs('aplicarCambios', [{ id: c.id, campos: { pausa: null } }])
  ponerDocs(docsAntes)
})
prueba('un reporte técnico le llega solo a la desarrolladora', () => {
  como('rocamora@svaauto.com.ar')
  falla(() => gs('reportarProblema', 'No carga', {}), 'correo de soporte')
  setCfg('correoSoporte', 'desarrolladora@svaauto.com.ar')
  mails.length = 0
  esperar(gs('reportarProblema', 'No me deja subir un PDF', { pantalla: '#/app', navegador: 'Chrome' }) === true, 'no devolvió true')
  esperar(mails.length === 1 && mails[0].to === 'desarrolladora@svaauto.com.ar', `mails: ${mails.map((m) => m.to)}`)
  esperar(mails[0].body.includes('No me deja subir un PDF') && mails[0].body.includes('rocamora@svaauto.com.ar'), mails[0].body.slice(0, 200))
  esperar(mails[0].replyTo === 'rocamora@svaauto.com.ar', 'sin responder a')
})
prueba('con el correo de soporte cargado, los ajustes los cambia solo esa cuenta', () => {
  setCfg('correoSoporte', 'desarrolladora@svaauto.com.ar')
  como('auditoria@svaauto.com.ar')
  falla(() => gs('guardarAjustes', { plazos: {}, companiasSinFce: [], avisos: {} }), 'solo la administradora')
  setCfg('correoSoporte', '')
})
prueba('Ajustes: Cobranzas cambia los plazos y las compañías con FCE; la sucursal no puede', () => {
  como('rocamora@svaauto.com.ar')
  falla(() => gs('guardarAjustes', { plazos: {}, companiasSinFce: [], avisos: {} }), 'solo la administradora')
  como('auditoria@svaauto.com.ar')
  const antes = gs('obtenerDatos')
  esperar(antes.datos.meta.plazos.comun === 10 && antes.datos.meta.plazos.mipyme === 5, JSON.stringify(antes.datos.meta.plazos))
  esperar(antes.datos.meta.avisos && antes.datos.meta.avisos.porMail === true, 'Cobranzas no recibe la configuración de avisos')
  gs('guardarAjustes', {
    plazos: { comun: 12, mipyme: 6, criticaComun: 25, criticaMipyme: 14, montoMinimoMipyme: 6000000, puntosVentaMipyme: [50] },
    companiasSinFce: ['allianz'],
    avisos: { porMail: true, correosGerencia: 'gerencia.general@svaauto.com.ar' },
  })
  gs('guardarAjustes', {
    plazos: { comun: 12, mipyme: 6, criticaComun: 25, criticaMipyme: 14, montoMinimoMipyme: 6000000, puntosVentaMipyme: [50] },
    companiasSinFce: ['allianz'],
    avisos: { porMail: true, correosGerencia: 'gerencia.general@svaauto.com.ar' },
    textos: { apoyo: 'Necesitamos ayuda con {compania}', critica: '' },
  })
  const d = gs('obtenerDatos').datos
  esperar(d.meta.textos.apoyo === 'Necesitamos ayuda con {compania}' && d.meta.textos.critica === '', JSON.stringify(d.meta.textos))
  esperar(d.meta.plazos.comun === 12 && d.meta.plazos.puntosVentaMipyme[0] === 50, JSON.stringify(d.meta.plazos))
  const allianz = d.aseguradoras.find((x) => x.id === 'allianz')
  if (allianz) esperar(allianz.recibeFce === false, 'no se guardó que Allianz no recibe FCE')
  como('rocamora@svaauto.com.ar')
  esperar(gs('obtenerDatos').datos.meta.avisos === undefined, 'la sucursal ve los correos de Gerencia')
  como('auditoria@svaauto.com.ar')
  // Se vuelve a los plazos de siempre para las pruebas siguientes
  gs('guardarAjustes', { plazos: { comun: 10, mipyme: 5, criticaComun: 21, criticaMipyme: 12, montoMinimoMipyme: 5549862, puntosVentaMipyme: [] }, companiasSinFce: [], avisos: { porMail: true, correosGerencia: 'gerencia.general@svaauto.com.ar' } })
})
prueba('una factura MiPyME entra en el resumen del viernes a los 6 días; una común, no', () => {
  const col = (n) => HOJAS_COLUMNAS.indexOf(n)
  const hoyReal = new Date().toISOString().slice(0, 10) // el simulador usa la fecha real
  const menos = (dias) => new Date(Date.parse(hoyReal) - dias * 86400000).toISOString().slice(0, 10)
  const base = hojas.Comprobantes.filas.find((f, i) => i > 0 && f[col('sucursal')] === 'Rocamora' && f[col('tipo')] === 'FC')
  const nueva = (id, total) => {
    const f = [...base]
    f[col('id')] = id; f[col('ref')] = id; f[col('numero')] = String(90000 + hojas.Comprobantes.filas.length)
    f[col('fecha')] = menos(6); f[col('total')] = String(total); f[col('estado')] = 'pendiente_drive'
    f[col('fechaPresentacion')] = ''; f[col('vencimiento')] = ''; f[col('fechaCobro')] = ''; f[col('compromiso')] = ''; f[col('anulacionInformada')] = ''
    f[col('documentos')] = JSON.stringify(['factura', 'orden'].map((t) => ({ tipo: t, estado: 'faltante' })))
    hojas.Comprobantes.filas.push(f)
    return f
  }
  const fMipyme = nueva('mipyme-1', 18853739.6)
  const fComun = nueva('comun-1', 1000000)
  mails.length = 0
  gs('enviarResumenSemanal_')
  const cuerpo = mails.find((m) => m.to === 'gerente.rocamora@svaauto.com.ar')?.body ?? ''
  const nro = (f) => `FC E ${f[col('puntoVenta')]}-${f[col('numero')]}`
  esperar(cuerpo.includes(nro(fMipyme)) && cuerpo.includes('MiPyME'), 'la MiPyME de 6 días no está en el resumen')
  esperar(!cuerpo.includes(nro(fComun)), 'la común de 6 días está en el resumen (todavía está en plazo)')
})
prueba('con los avisos desactivados no sale ningún mail', () => {
  setCfg('avisosPorMail', 'NO')
  mails.length = 0
  gs('avisosDiarios')
  gs('enviarResumenSemanal_')
  esperar(mails.length === 0, 'salieron mails')
})
prueba('sin id de planilla de control no se toca nada', () => {
  esperar(gs('actualizarPlanillaDeControl') === 0, 'completó sin id')
  como('auditoria@svaauto.com.ar')
  esperar(gs('agregarAQuiter', [['123']]).configurada === false, 'agregó sin id')
  falla(() => gs('actualizarMiPlanilla'), 'planillaControlId')
})
// Planilla de control como la del sector: Quiter con el ERP pegado y Diario que lo toma por referencia
const comprobantesGuardados = () => (como('auditoria@svaauto.com.ar'), gs('obtenerDatos').datos.comprobantes)
const diario = hojasControl.Diario
diario.appendRow(['', '', 'Sucursal', 'CTE.', 'Número', 'Compañia', 'Siniestro/Patente', 'Total', 'Drive', '', 'Presentación', '', 'Vto.', 'Cobro', 'Estado', 'Anula'])
const facturasGuardadas = comprobantesGuardados().filter((c) => c.tipo === 'FC')
const anuladaGuardada = facturasGuardadas.find((c) => c.estado === 'anulada')
const enDiario = [...facturasGuardadas.filter((c) => c.estado !== 'anulada').slice(0, 119), anuladaGuardada]
esperar(anuladaGuardada, 'los datos de prueba no tienen una factura anulada')
enDiario.forEach((c, i) => {
  diario.appendRow([c.fecha, Number(c.ref), c.sucursal, 'FC E', '', '', '', c.total, '', '', '', '', '', '', '', ''])
  diario.formulas[`${i + 2},15`] = `=SI(P${i + 2}="X";"Anulada";SI(N${i + 2}<>"";"Cobrado";""))` // Estado lo calcula la planilla
})
diario.appendRow(['01/11/2026', 8888888, 'Triunvirato', 'FC E', '', '', '', 1, '', '', '', '', '', '', '', '']) // otra sucursal
hojasControl.Quiter.appendRow(['Refer.', 'Fecha', 'TC', 'Clase', 'BOCA', 'Número', 'Nombre', 'TIVA', 'CUIT'])
hojasControl.Quiter.appendRow([7990001, vm.runInContext('new Date(2026, 9, 30, 12)', contexto), 'FC E'])

prueba('al cargar el ERP, las filas nuevas se agregan al final de Quiter tal cual', () => {
  setCfg('planillaControlId', 'planilla-control')
  como('auditoria@svaauto.com.ar')
  const r = gs('agregarAQuiter', [
    ['7990001', '30/10/2026', 'FC E'], // ya estaba
    ['7990002', '31/10/2026', 'FC E', 'A', '21', 'De 00004571 a 00004571', 'ALLIANZ', 'RI', '30500037217', '0', '1000000', '210000', '0', '0', '12345,67', '0', '1222345,67'],
    ['7990003', '31/10/2026', 'NC E', 'A', '21', 'De 00000101 a 00000101', 'ALLIANZ', 'RI', '30500037217', '0', '-1000000', '-210000', '0', '0', '0', '0', '-1210000,00'],
    ['7990002', '31/10/2026', 'FC E'], // repetida en el mismo archivo
  ])
  const q = hojasControl.Quiter.filas
  esperar(r.completadas > 0, 'después de cargar el ERP no completó Diario')
  esperar(r.agregadas === 2 && q.length === 4, `${r.agregadas} agregadas, ${q.length} filas`)
  esperar(q[2][0] === '7990002' && q[3][0] === '7990003', 'no respetó el orden')
  esperar(esFecha(q[2][1]) && q[2][1].getDate() === 31, 'la fecha no quedó como fecha')
  esperar(q[2][5] === 'De 00004571 a 00004571' && q[2][14] === '12345.67' && q[3][16] === '-1210000', `valores: ${q[2][14]} ${q[3][16]}`)
  esperar(gs('agregarAQuiter', [['7990002', '31/10/2026']]).agregadas === 0, 'duplicó al cargar otra vez')
})
prueba('cada hora se completan Drive, Presentación, Cobro y la X de Anula en Diario, sin tocar Estado', () => {
  const guardados = Object.fromEntries(comprobantesGuardados().map((c) => [c.ref, c]))
  gs('actualizarPlanillaDeControl')
  const f = diario.filas
  let revisadas = 0
  enDiario.forEach((c0, i) => {
    const c = guardados[c0.ref]
    const fila = f[i + 1]
    const dia = (v) => (esFecha(v) ? `${v.getFullYear()}-${String(v.getMonth() + 1).padStart(2, '0')}-${String(v.getDate()).padStart(2, '0')}` : v)
    if (c.fechaAprobacion) esperar(dia(fila[8]) === c.fechaAprobacion, `Drive de ${c.ref}: ${fila[8]} / ${c.fechaAprobacion}`)
    else esperar(fila[8] === '', `Drive puesto sin aprobación en ${c.ref}`)
    if (c.fechaPresentacion) esperar(dia(fila[10]) === c.fechaPresentacion, `Presentación de ${c.ref}`)
    if (c.fechaCobro) esperar(dia(fila[13]) === c.fechaCobro, `Cobro de ${c.ref}`)
    esperar(fila[14] === '', 'escribió en Estado')
    esperar(fila[15] === (c.estado === 'anulada' ? 'X' : ''), `Anula de ${c.ref}: "${fila[15]}"`)
    revisadas++
  })
  esperar(revisadas === enDiario.length, 'faltaron filas')
  esperar(f.at(-1).slice(8).every((v) => v === ''), 'tocó una fila de otra sucursal')
  esperar(gs('actualizarPlanillaDeControl') === 0, 'la segunda vez volvió a escribir')
})
prueba('el siniestro que corrige Cobranzas también se corrige en Diario', () => {
  const c = enDiario[0]
  const i = 1
  diario.filas[i][6] = 'MAL ESCRITO'
  como('auditoria@svaauto.com.ar')
  gs('aplicarCambios', [{ id: c.id, campos: { siniestro: '104-4-999999' } }, { id: c.id, evento: { tipo: 'mensaje', texto: 'Siniestro: 104-4-999999' } }])
  gs('actualizarPlanillaDeControl')
  esperar(String(diario.filas[i][6]).replace(/^'/, '') === '104-4-999999', `quedó ${diario.filas[i][6]}`)
  esperar(/^Completado por CobroSync el \d{2}\/\d{2}\/\d{4}$/.test(diario.notas[`${i + 1},7`] || ''), `nota: ${diario.notas[`${i + 1},7`]}`)
  // Sin corrección de Cobranzas, lo escrito a mano no se pisa
  const otra = enDiario[1]
  diario.filas[2][6] = 'A MANO'
  gs('actualizarPlanillaDeControl')
  esperar(diario.filas[2][6] === 'A MANO' || !guardadoSiniestro(otra), 'pisó un siniestro escrito a mano')
})
const guardadoSiniestro = (c) => comprobantesGuardados().find((x) => x.id === c.id)?.siniestro
prueba('CobroSync trae solo las facturas nuevas que se anotaron en la planilla (y no las duplica)', () => {
  como('auditoria@svaauto.com.ar')
  diario.appendRow(['10-11-26', '7777777', 'Rocamora', 'FC E', '35 - 00099999', 'Compañía Nueva', '029-9-1', '1.234,50', '11-11-26', '', '', '', '', '', 'P. Pend.', ''])
  const r = gs('traerDeMiPlanilla')
  esperar(r.nuevas === 1, JSON.stringify(r))
  const d = gs('obtenerDatos')
  const c = d.datos.comprobantes.find((x) => x.ref === '7777777')
  esperar(c && c.fecha === '2026-11-10' && c.numero === 99999 && c.total === 1234.5 && c.documentos.every((x) => x.estado === 'ok'), JSON.stringify(c))
  esperar(d.datos.aseguradoras.some((a) => a.id === 'compania-nueva'), 'no dio de alta la compañía nueva')
  esperar(d.datos.meta.planilla && d.datos.meta.planilla.ultimaLectura, 'no quedó la hora de la última lectura')
  esperar(gs('traerDeMiPlanilla').nuevas === 0, 'la duplicó al leer otra vez')
  como('rocamora@svaauto.com.ar')
  falla(() => gs('traerDeMiPlanilla'), 'solo la administradora')
})
prueba('una NC con la referencia de la factura en la columna Q queda vinculada; el siniestro vuelve a la columna G', () => {
  como('auditoria@svaauto.com.ar')
  diario.appendRow(['12-11-26', '7777770', 'Rocamora', 'FC E', '35 - 00000556', 'Compañía Nueva', '', '2.000,00', '', '', '', '', '', '', 'Anulada', 'X', '', ''])
  diario.appendRow(['12-11-26', '7777771', 'Rocamora', 'NC E', '35 - 00000557', 'Compañía Nueva', '', '-2.000,00', '', '', '', '', '', '', '', '', '7777770', ''])
  gs('traerDeMiPlanilla')
  let d = gs('obtenerDatos').datos.comprobantes
  const nc = d.find((x) => x.ref === '7777771')
  const fc = d.find((x) => x.ref === '7777770')
  esperar(nc && fc && nc.ncReferencia === fc.id && nc.ncInformada === true, 'no vinculó la NC')
  gs('aplicarCambios', [{ id: fc.id, campos: { siniestro: '029-9-556' } }])
  gs('actualizarPlanillaDeControl')
  const filaFc = diario.filas.find((f) => String(f[1]) === '7777770')
  esperar(String(filaFc[6]).replace(/^'/, '') === '029-9-556', `siniestro en G: ${filaFc[6]}`)
})
prueba('comparar con la planilla: campo por campo, sin cambiar nada', () => {
  como('auditoria@svaauto.com.ar')
  const antes = JSON.stringify(hojas['Comprobantes'].filas)
  let r = gs('compararConPlanilla')
  esperar(JSON.stringify(hojas['Comprobantes'].filas) === antes, 'la comparación cambió datos')
  esperar(r.comparadas >= 1 && r.omitidas === 1, `comparadas ${r.comparadas}, omitidas ${r.omitidas}`)
  esperar(!r.diferencias.some((d) => d.ref === '7777777'), 'la factura que vino de la planilla tiene diferencias: ' + JSON.stringify(r.diferencias.find((d) => d.ref === '7777777')))
  // Un importe distinto en CobroSync aparece como diferencia de Importe
  const h = hojas['Comprobantes']
  const fila = h.filas.findIndex((f) => f[1] === '7777777')
  h.filas[fila][h.filas[0].indexOf('total')] = '1300'
  r = gs('compararConPlanilla')
  const d = r.diferencias.find((x) => x.ref === '7777777')
  esperar(d && d.campos.length === 1 && d.campos[0].campo === 'Importe' && d.campos[0].planilla === 1234.5 && d.campos[0].cobrosync === 1300, JSON.stringify(d))
  esperar(r.comparadas === r.iguales + r.conDiferencias, 'no cierran las cuentas')
  // Una fila de la planilla que no está en CobroSync
  diario.appendRow(['12-11-26', '7777778', 'Rocamora', 'FC E', '35 - 00099998', 'Compañía Nueva', '1', '10,00', '', '', '', '', '', '', '', ''])
  r = gs('compararConPlanilla')
  esperar(r.soloPlanilla.some((x) => x.ref === '7777778'), 'no avisó la que falta en CobroSync')
  diario.filas.pop()
  h.filas[fila][h.filas[0].indexOf('total')] = '1234.5'
  como('rocamora@svaauto.com.ar')
  falla(() => gs('compararConPlanilla'), 'solo la administradora')
})
prueba('un siniestro que Sheets convirtió en fecha se repara con la planilla, y no se vuelve a convertir', () => {
  como('auditoria@svaauto.com.ar')
  const h = hojas['Comprobantes']
  const fila = h.filas.findIndex((f) => f[1] === '7777777')
  const col = h.filas[0].indexOf('siniestro')
  h.filas[fila][col] = vm.runInContext('new Date(Date.UTC(2026, 1, 20, 3))', contexto) // así quedaba "20 02 ..." en la planilla de datos
  esperar(gs('compararConPlanilla').diferencias.some((d) => d.ref === '7777777' && d.campos.some((x) => x.campo === 'Siniestro')), 'no mostró el siniestro dañado')
  gs('traerDeMiPlanilla')
  esperar(h.filas[fila][col] === '029-9-1', `quedó "${h.filas[fila][col]}"`)
  esperar(!gs('compararConPlanilla').diferencias.some((d) => d.ref === '7777777'), 'sigue con diferencias')
})
prueba('el siniestro se compara sin guiones, espacios ni ceros de adelante, pero nunca en otro orden', () => {
  const h = hojas['Comprobantes']
  const fila = h.filas.findIndex((f) => f[1] === '7777777')
  const col = h.filas[0].indexOf('siniestro')
  h.filas[fila][col] = '00029 9 1'
  esperar(!gs('compararConPlanilla').diferencias.some((d) => d.ref === '7777777'), 'tomó como distinto el mismo siniestro')
  h.filas[fila][col] = '1-9-029'
  esperar(gs('compararConPlanilla').diferencias.some((d) => d.ref === '7777777'), 'tomó como igual un siniestro en otro orden')
  h.filas[fila][col] = '029-9-1'
})
prueba('nunca se borra un dato de la planilla', () => {
  const i = enDiario.findIndex((c) => !c.fechaCobro)
  diario.filas[i + 1][13] = vm.runInContext('new Date(2026, 10, 1, 12)', contexto) // alguien lo cargó a mano
  gs('actualizarPlanillaDeControl')
  esperar(esFecha(diario.filas[i + 1][13]), 'se borró un dato cargado a mano')
})
prueba('solo Cobranzas actualiza la planilla desde la aplicación', () => {
  como('rocamora@svaauto.com.ar')
  falla(() => gs('actualizarMiPlanilla'), 'solo la administradora')
  falla(() => gs('agregarAQuiter', [['1']]), 'Solo Cobranzas')
  como('auditoria@svaauto.com.ar')
  esperar(typeof gs('actualizarMiPlanilla').completadas === 'number', 'no respondió')
})
prueba('PDF de una factura de hoy: queda en espera y se marca al unirse', () => {
  como('rocamora@svaauto.com.ar')
  const e = gs('subirEnEspera', 37, 999001, 'documentacion', '22365', '37-999001 siniestro 22365.pdf', 'application/pdf', 'AAAA')
  esperar(e.id && e.url !== undefined, 'no devolvió el registro')
  falla(() => gs('subirEnEspera', 16, 999002, 'factura', '', '16-999002.pdf', 'application/pdf', 'AAAA'), 'no es de la sucursal')
  const existente = gs('obtenerDatos').datos.comprobantes.find((x) => x.tipo === 'FC')
  falla(() => gs('subirEnEspera', existente.puntoVenta, existente.numero, 'factura', '', 'x.pdf', 'application/pdf', 'AAAA'), 'ya está cargada')
  esperar(gs('obtenerDatos').datos.enEspera.some((x) => x.id === e.id), 'la sucursal no lo ve en espera')
  como('gerencia.general@svaauto.com.ar')
  esperar(!gs('obtenerDatos').datos.enEspera.some((x) => x.id === e.id), 'Gerencia ve los PDF en espera')
  como('rocamora@svaauto.com.ar')
  falla(() => gs('marcarEsperaAsociada', [{ id: e.id, comprobanteId: 'x' }]), 'Solo Cobranzas')
  como('auditoria@svaauto.com.ar')
  esperar(gs('marcarEsperaAsociada', [{ id: e.id, comprobanteId: 'x' }]) === 1, 'no lo marcó')
  esperar(!gs('obtenerDatos').datos.enEspera.some((x) => x.id === e.id), 'sigue en espera después de unirse')
})
prueba('Cobranzas corrige el número de un PDF en espera mal tipeado', () => {
  como('rocamora@svaauto.com.ar')
  const e = gs('subirEnEspera', 37, 999101, 'orden', '22365', '37-999101 22365 OR.pdf', 'application/pdf', 'AAAA')
  falla(() => gs('corregirEspera', e.id, 37, 999102), 'Solo Cobranzas')
  como('auditoria@svaauto.com.ar')
  falla(() => gs('corregirEspera', e.id, 16, 999102), 'no es de Rocamora')
  const r = gs('corregirEspera', e.id, 37, 999102)
  esperar(r.antes === '37-999101' && r.numero === 999102, JSON.stringify(r))
  const ahora = gs('obtenerDatos').datos.enEspera.find((x) => x.id === e.id)
  esperar(Number(ahora.numero) === 999102 && Number(ahora.puntoVenta) === 37 && ahora.sucursal === 'Rocamora', 'no guardó el número nuevo')
})
prueba('solo Cobranzas pasa los archivos de un documento a otra factura', () => {
  como('auditoria@svaauto.com.ar')
  const [o, d] = gs('obtenerDatos').datos.comprobantes.filter((x) => x.tipo === 'FC')
  como('rocamora@svaauto.com.ar')
  falla(() => gs('moverArchivosDeDocumento', o.id, d.id, []), 'Solo Cobranzas')
  como('auditoria@svaauto.com.ar')
  esperar(Array.isArray(gs('moverArchivosDeDocumento', o.id, d.id, ['https://drive.google.com/file/d/1AbCdEfGhIjKlMnOpQrStUvWx/view'])), 'no respondió')
  esperar(vm.runInContext("conOtroNumero_('21-20293 104-4-153261 OR.pdf', 21, 20293, 21, 20893)", contexto) === '21-20893 104-4-153261 OR.pdf', 'no cambió el número del nombre')
})
prueba('otra plataforma de la compañía (Utrace) y la factura que se presenta ahí', () => {
  como('auditoria@svaauto.com.ar')
  const d = gs('obtenerDatos').datos
  const c = d.comprobantes.find((x) => x.tipo === 'FC' && d.aseguradoras.some((a) => a.id === x.aseguradoraId))
  gs('guardarAseguradoras', [{ id: c.aseguradoraId, otrasPlataformas: 'iutrace' }], true, true)
  gs('aplicarCambios', [{ id: c.id, campos: { presentarEn: 'iutrace' } }])
  const despues = gs('obtenerDatos').datos
  esperar(despues.aseguradoras.find((a) => a.id === c.aseguradoraId).otrasPlataformas === 'iutrace', 'no guardó la plataforma de la compañía')
  esperar(despues.comprobantes.find((x) => x.id === c.id).presentarEn === 'iutrace', 'no guardó dónde se presenta')
})
prueba('al corregir el siniestro, el nombre de los PDF también cambia', () => {
  const nombre = (n, v, x) => vm.runInContext(`conOtroSiniestro_(${JSON.stringify(n)}, ${JSON.stringify(v)}, ${JSON.stringify(x)})`, contexto)
  esperar(nombre('21-20834 104-4-13705 OR.pdf', '104-4-13705', '104-4-137055') === '21-20834 104-4-137055 OR.pdf', 'no reemplazó el siniestro')
  esperar(nombre('21-20834 FC siniestro 4500546.pdf', '', '4500547') === '21-20834 FC siniestro 4500547.pdf', 'no cambió el agregado')
  esperar(nombre('21-20834 FC.pdf', '', '4500547') === '21-20834 FC siniestro 4500547.pdf', 'no lo agregó')
  como('rocamora@svaauto.com.ar')
  const c = gs('obtenerDatos').datos.comprobantes[0]
  falla(() => gs('renombrarPorSiniestro', c.id, '', '1'), 'Solo Cobranzas')
  como('auditoria@svaauto.com.ar')
  esperar(Array.isArray(gs('renombrarPorSiniestro', c.id, '', '1')), 'no respondió')
})
prueba('Revisar: si dos personas de Cobranzas toman la misma factura, solo una la tiene', () => {
  fila('Usuarios', ['melina@svaauto.com.ar', 'Melina', 'Cobranzas', ''])
  como('auditoria@svaauto.com.ar')
  const c = gs('obtenerDatos').datos.comprobantes.find((x) => x.tipo === 'FC')
  esperar(gs('tomarFactura', c.id, 15).tomada === true, 'la primera no la tomó')
  esperar(gs('tomarFactura', c.id, 15).tomada === true, 'la misma persona no la pudo volver a tomar')
  como('melina@svaauto.com.ar')
  const r = gs('tomarFactura', c.id, 15)
  esperar(r.tomada === false && !!r.por, 'la segunda también la tomó')
  como('rocamora@svaauto.com.ar')
  falla(() => gs('tomarFactura', c.id, 15), 'Solo Cobranzas')
  como('auditoria@svaauto.com.ar')
  gs('aplicarCambios', [{ id: c.id, campos: { atendiendo: null } }])
})
prueba('los PDF viejos toman el número y el siniestro del legajo', () => {
  const n = (nombre, c, conNumero = true) => vm.runInContext(`nombreSegunLegajo_(${JSON.stringify(nombre)}, ${JSON.stringify(c)}, ${conNumero})`, contexto)
  const c = { puntoVenta: 21, numero: 20834, siniestro: '104-4-137055' }
  esperar(n('21-20834 104-4-13705 OR.pdf', c) === '21-20834 104-4-137055 OR.pdf', n('21-20834 104-4-13705 OR.pdf', c))
  esperar(n('21-20834 104-4-137055 OR.pdf', c) === '21-20834 104-4-137055 OR.pdf', 'cambió uno que estaba bien')
  esperar(n('21-29834 104-4-137055 OR.pdf', c) === '21-20834 104-4-137055 OR.pdf', 'no corrigió el número')
  esperar(n('21-20834 4500546 FC OR.pdf', { ...c, siniestro: '4500547' }) === '21-20834 4500547 FC OR.pdf', 'no corrigió con FC OR')
  esperar(n('21-29834 OR.pdf', c, false) === '21-29834 OR siniestro 104-4-137055.pdf', 'tocó el número de un archivo compartido')
  como('auditoria@svaauto.com.ar')
  const r = gs('nombresDePdfSegunLegajo', 0, false)
  esperar(typeof r.total === 'number' && r.siguiente >= 0, JSON.stringify(r))
})
prueba('el mensaje escrito en la conversación queda marcado (a la sucursal le avisa)', () => {
  como('auditoria@svaauto.com.ar')
  const c = gs('obtenerDatos').datos.comprobantes[0]
  gs('aplicarCambios', [{ id: c.id, evento: { tipo: 'mensaje', texto: 'Falta la firma', escrito: true } }, { id: c.id, evento: { tipo: 'mensaje', texto: 'Patente: AB123CD' } }])
  const ev = gs('obtenerDatos').datos.comprobantes.find((x) => x.id === c.id).eventos.slice(-2)
  esperar(ev[0].escrito === true && !ev[1].escrito, JSON.stringify(ev))
})
prueba('RDA: la sucursal marca la presentación solo en las compañías que presenta ella', () => {
  como('auditoria@svaauto.com.ar')
  const d = gs('obtenerDatos').datos
  const facturas = d.comprobantes.filter((x) => x.tipo === 'FC' && x.sucursal === 'Rocamora' && !x.fechaPresentacion && x.estado !== 'anulada' && x.estado !== 'cobrada')
  const rda = facturas[0]
  const otra = facturas.find((x) => x.aseguradoraId !== rda.aseguradoraId)
  esperar(rda && otra, 'faltan facturas de prueba')
  const existe = d.aseguradoras.some((a) => a.id === rda.aseguradoraId)
  gs('guardarAseguradoras', [{ id: rda.aseguradoraId, ...(existe ? {} : { nombre: 'Compañía de prueba' }), presentaSucursal: true }], true, true)
  esperar(gs('obtenerDatos').datos.aseguradoras.find((a) => a.id === rda.aseguradoraId).presentaSucursal === true, 'no guardó "La presenta la sucursal"')
  como('rocamora@svaauto.com.ar')
  const campos = { fechaPresentacion: '2026-12-02', vencimiento: '2027-01-01', estado: 'presentada', siniestro: 'OT 123456' }
  gs('aplicarCambios', [{ id: rda.id, campos }, { id: otra.id, campos }])
  const despues = gs('obtenerDatos').datos.comprobantes
  const r = despues.find((x) => x.id === rda.id)
  const o = despues.find((x) => x.id === otra.id)
  esperar(r.fechaPresentacion === '2026-12-02' && r.estado === 'presentada' && r.vencimiento === '2027-01-01', `RDA: ${r.fechaPresentacion} ${r.estado}`)
  esperar(!o.fechaPresentacion && o.estado !== 'presentada', 'la sucursal presentó una factura de otra compañía')
  como('auditoria@svaauto.com.ar')
  gs('guardarAseguradoras', [{ id: rda.aseguradoraId, presentaSucursal: false }], true, true)
})
prueba('cualquiera de Cobranzas cambia mails y enlaces de una compañía (y nada más)', () => {
  fila('Usuarios', ['meli2@svaauto.com.ar', 'Meli', 'Cobranzas', ''])
  como('meli2@svaauto.com.ar')
  const a = gs('obtenerDatos').datos.aseguradoras[0]
  const r = gs('guardarContactosCompania', a.id, { email: 'a@cia.com, b@cia.com', portalUrl: 'https://portal.cia.com', nombre: 'OTRO', plazoPagoDias: 1 })
  esperar(r.email === 'a@cia.com, b@cia.com' && r.portalUrl === 'https://portal.cia.com', JSON.stringify(r))
  const ahora = gs('obtenerDatos').datos.aseguradoras.find((x) => x.id === a.id)
  esperar(ahora.nombre === a.nombre && ahora.plazoPagoDias === a.plazoPagoDias, 'cambió otros datos de la ficha')
  como('rocamora@svaauto.com.ar')
  falla(() => gs('guardarContactosCompania', a.id, { email: 'x@y.com' }), 'Solo Cobranzas')
})
prueba('informe semanal: totales del año, pendiente presentado aparte de lo sin presentar, semanas del mes', () => {
  const d = vm.runInContext("datosInformeSemanal_('2026-11-20')", contexto)
  esperar(d.anio === 2026 && d.mes === 11 && d.porVencimiento.length === 4 && d.informado.length === 4, JSON.stringify(d).slice(0, 200))
  esperar(d.facturado > 0, 'no sumó lo facturado')
  const html = vm.runInContext('htmlInformeSemanal_(datosInformeSemanal_("2026-11-20"))', contexto)
  esperar(html.includes('Pendiente de cobro (presentado)') && html.includes('22 al 30') && html.includes('Vence en noviembre') && html.includes('Vencido de meses anteriores'), 'el informe no tiene las partes')
  esperar(Math.abs(d.faltaDocumentacion + d.enCobranzas + d.enPausa - d.sinPresentar) < 0.01, 'lo sin presentar no suma sus partes')
  esperar(vm.runInContext('pesosInforme_(-1234567.5)', contexto) === '-$ 1.234.567,50', vm.runInContext('pesosInforme_(-1234567.5)', contexto))
  como('rocamora@svaauto.com.ar')
  falla(() => gs('bajarInformeSemanal'), 'Cobranzas y Gerencia')
})
prueba('pendiente de las sucursales: documentación y rechazos o pedidos sin responder, por sucursal', () => {
  const lista = vm.runInContext("datosPendientesSucursales_('2026-12-03')", contexto)
  esperar(Array.isArray(lista) && lista.length > 0, 'no armó la lista')
  esperar(lista.every((s) => s.sucursal && Array.isArray(s.documentacion) && Array.isArray(s.rechazo)), 'faltan partes')
  esperar(lista.some((s) => s.documentacion.length > 0), 'no encontró facturas sin documentación')
  esperar(lista.every((s) => s.documentacion.concat(s.rechazo).every((f) => 'ref' in f)), 'falta la referencia en el detalle')
  const html = vm.runInContext("htmlPendientesSucursales_(datosPendientesSucursales_('2026-12-03'), '2026-12-03')", contexto)
  esperar(html.includes('Pendiente de las sucursales') && html.includes('Facturas pendientes') && html.includes('Importe'), 'el PDF no tiene las partes')
  // El detalle va en un Excel aparte, una solapa por sucursal
  const excel = vm.runInContext('excelPendientesSucursales_()', contexto)
  const partes = JSON.parse(excel.getBytes().toString())
  esperar(partes.includes('xl/workbook.xml') && partes.includes('xl/worksheets/sheet1.xml') && /\.xlsx$/.test(excel.nombre), JSON.stringify(partes))
})
prueba('el PDF en espera que une Cobranzas queda de quien lo subió (y Cobranzas lo puede aprobar)', () => {
  fila('Usuarios', ['meli3@svaauto.com.ar', 'Meli Tres', 'Cobranzas', ''])
  como('rocamora@svaauto.com.ar')
  const e = gs('subirEnEspera', 37, 999301, 'orden', '22365', '37-999301 22365 OR.pdf', 'application/pdf', 'AAAA')
  const quien = gs('obtenerDatos').datos.enEspera.find((x) => x.id === e.id)
  como('meli3@svaauto.com.ar')
  const c = gs('obtenerDatos').datos.comprobantes.find((x) => x.tipo === 'FC' && x.sucursal === 'Rocamora')
  const doc = { tipo: 'orden', estado: 'en_revision', url: quien.url, archivo: quien.archivo, subidoPor: quien.subidoPor, fecha: '2026-12-01', origen: 'varios-automatico', antes: (c.documentos.find((d) => d.tipo === 'orden') || {}).estado || 'faltante' }
  gs('aplicarCambios', [{ id: c.id, documentos: [doc] }])
  const despues = gs('obtenerDatos').datos.comprobantes.find((x) => x.id === c.id).documentos.find((d) => d.tipo === 'orden')
  esperar(despues.subidoPor === quien.subidoPor, `quedó a nombre de ${despues.subidoPor}`)
  gs('aplicarCambios', [{ id: c.id, documentos: [{ ...despues, estado: 'ok', antes: 'en_revision' }] }])
  esperar(gs('obtenerDatos').datos.comprobantes.find((x) => x.id === c.id).documentos.find((d) => d.tipo === 'orden').estado === 'ok', 'Cobranzas no la pudo aprobar')
})
prueba('con una Administradora en Usuarios, Ajustes, compañías y planilla son solo suyos', () => {
  fila('Usuarios', ['desarrolladora@svaauto.com.ar', 'Carola', 'Administradora', 'Rocamora'])
  como('desarrolladora@svaauto.com.ar')
  const { usuario: u, datos: d } = gs('obtenerDatos')
  const cia = d.aseguradoras[0].id
  esperar(u.rol === 'auditoria' && u.administradora === true && u.sucursalPropia === 'Rocamora', JSON.stringify(u))
  esperar(typeof gs('actualizarMiPlanilla').completadas === 'number', 'la administradora no pudo actualizar la planilla')
  gs('guardarAseguradoras', [{ id: cia, canal: 'ambas' }], false, true)
  como('auditoria@svaauto.com.ar')
  esperar(gs('obtenerDatos').usuario.administradora === false, 'Cobranzas quedó como administradora')
  falla(() => gs('guardarAjustes', { plazos: {}, companiasSinFce: [], avisos: {} }), 'solo la administradora')
  falla(() => gs('guardarAseguradoras', [{ id: cia, canal: 'mail' }], false, true), 'solo la administradora')
  falla(() => gs('traerDeMiPlanilla'), 'solo la administradora')
})
prueba('la sucursal dice si lo anulado se refactura y el servidor lo firma', () => {
  como('rocamora@svaauto.com.ar')
  const f = gs('obtenerDatos').datos.comprobantes.find((x) => x.tipo === 'FC')
  const r = gs('aplicarCambios', [{ id: f.id, campos: { refacturacion: { decision: 'no', motivo: 'Se anuló la orden', autor: 'otra persona', fecha: '2020-01-01' } } }])
  const g = r.comprobantes[0].refacturacion
  esperar(g && g.decision === 'no' && g.motivo === 'Se anuló la orden' && g.autor === 'Facturación Rocamora' && g.fecha !== '2020-01-01', JSON.stringify(g))
  const otra = gs('aplicarCambios', [{ id: f.id, campos: { refacturacion: { decision: 'si', importe: '1500,5' } } }]).comprobantes[0].refacturacion
  esperar(otra.decision === 'si' && otra.importe === null, JSON.stringify(otra)) // un importe que no es número no se guarda
})
prueba('un error de fórmula (#N/A) en una columna no traba la plataforma', () => {
  const h = hojas['Comprobantes']
  const col = h.filas[0].indexOf('refacturacion')
  esperar(col >= 0, 'falta la columna refacturacion')
  h.filas[1][col] = '#N/A'
  h.filas[2][h.filas[0].indexOf('eventos')] = '{roto'
  como('auditoria@svaauto.com.ar')
  const d = gs('obtenerDatos').datos
  esperar(d.comprobantes.length > 0, 'no trajo comprobantes')
  h.filas[1][col] = ''
})
prueba('los datos comprimidos son los mismos que sin comprimir', () => {
  como('auditoria@svaauto.com.ar')
  const b64 = gs('obtenerDatosComprimidos')
  const r = JSON.parse(zlib.gunzipSync(Buffer.from(b64, 'base64')).toString('utf8'))
  const d = gs('obtenerDatos')
  esperar(r.datos.comprobantes.length === d.datos.comprobantes.length && r.usuario.email === d.usuario.email, 'no coinciden')
})
prueba('ingreso rápido: la foto más lo que cambió es igual a leer todo', () => {
  const abrir = (b64) => JSON.parse(zlib.gunzipSync(Buffer.from(b64, 'base64')).toString('utf8'))
  const juntar = (r) => {
    const resto = abrir(r.resto)
    const m = new Map(abrir(r.facturas).map((c) => [c.id, c]))
    resto.cambios.forEach((c) => m.set(c.id, c))
    return { resto, comprobantes: [...m.values()] }
  }
  cacheMemoria.clear()
  como('auditoria@svaauto.com.ar')
  let r = juntar(gs('obtenerDatosRapidos'))
  const completo = gs('obtenerDatos')
  esperar(r.comprobantes.length === completo.datos.comprobantes.length && r.resto.usuario.email === completo.usuario.email, 'la primera vez no trajo todo')
  esperar(cacheMemoria.size > 1, 'no guardó la foto')
  // Cambia una factura: la segunda vez sale de la foto + el cambio
  const f = completo.datos.comprobantes.find((c) => c.tipo === 'FC')
  gs('aplicarCambios', [{ id: f.id, campos: { observaciones: 'cambio después de la foto' } }])
  r = juntar(gs('obtenerDatosRapidos'))
  esperar(r.resto.cambios.some((c) => c.id === f.id), 'no trajo la fila cambiada')
  esperar(r.comprobantes.find((c) => c.id === f.id).observaciones === 'cambio después de la foto', 'quedó el dato viejo')
  esperar(r.comprobantes.length === completo.datos.comprobantes.length, 'cambió la cantidad')
  // La sucursal solo ve lo suyo, y su foto sale de la de todas (sin leer la planilla)
  como('rocamora@svaauto.com.ar')
  const s = juntar(gs('obtenerDatosRapidos'))
  esperar(s.comprobantes.length > 0 && s.comprobantes.every((c) => c.sucursal === 'Rocamora'), 'la sucursal vio de otra')
  esperar([...cacheMemoria.keys()].some((k) => k.includes('suc-rocamora')), 'no guardó la foto de la sucursal')
  esperar(s.comprobantes.some((c) => c.id === f.id) === (f.sucursal === 'Rocamora'), 'la foto de la sucursal no tiene el cambio')
  // Sin acceso: el mismo aviso de siempre
  como('otro@svaauto.com.ar')
  falla(() => gs('obtenerDatosRapidos'), '"motivo":"usuario"')
})
prueba('backups: copias diarias, semanales y mensuales, y quedan solo las más nuevas', () => {
  const carpetaB = () => raizDrive.getFoldersByName('CobroSync · Backups').next()
  const nombres = () => carpetaB().archivos.map((f) => f.nombre)
  // 9 días seguidos, del 1 (domingo) al 9 de noviembre de 2026
  for (let d = 1; d <= 9; d++) {
    const dia = `2026-11-${String(d).padStart(2, '0')}`
    vm.runInContext(`hoy_ = function () { return '${dia}'; }`, contexto)
    gs('hacerBackups')
  }
  const n = nombres()
  esperar(n.filter((x) => x.includes('diario')).length === 7, 'diarios: ' + n.join(' | '))
  esperar(!n.some((x) => x.includes('diario 2026-11-01')) && n.some((x) => x.includes('diario 2026-11-09')), 'no borró los diarios más viejos')
  esperar(n.filter((x) => x.includes('semanal')).length === 2, 'semanales (1 y 8 de noviembre): ' + n.join(' | '))
  esperar(n.filter((x) => x.includes('mensual')).length === 1 && n.some((x) => x === 'CobroSync · Datos · mensual 2026-11-01'), 'mensual del día 1')
  esperar(!archivos.some((a) => a.includes('Backups') && !a.includes('CobroSync · Datos · ')), 'copió algo que no es la planilla')
  vm.runInContext("hoy_ = function () { return new Date().toISOString().slice(0, 10); }", contexto)
  como('desarrolladora@svaauto.com.ar')
  const hecho = gs('hacerBackupAhora')
  const l = gs('listarBackups')
  esperar(l.backups.length === n.length + 1 && l.backups.some((b) => b.nombre === hecho.nombre && b.tipo === 'manual') && l.ultimo, JSON.stringify(l).slice(0, 300))
  como('rocamora@svaauto.com.ar')
  falla(() => gs('hacerBackupAhora'), 'solo la administradora')
})
prueba('los reclamos anotados en Observaciones de la planilla: la última fecha, sin contar los pedidos a la sucursal', () => {
  vm.runInContext("hoy_ = function () { return '2026-11-16'; }", contexto)
  const r1 = contexto.reclamoDePlanilla_('ORION. RECLAMADO 03/07. RECLAMADO 05/08. RECLAMADO 09/09')
  esperar(r1 && r1.fecha === '2026-09-09' && r1.nota.includes('03/07/26') && r1.nota.includes('09/09/26'), JSON.stringify(r1))
  esperar(contexto.reclamoDePlanilla_('Presentada vía ofdigitalizacion 27/02. Reclamado 06/07. Reclamado 09/09.').fecha === '2026-09-09', 'con texto antes')
  esperar(contexto.reclamoDePlanilla_('Pendiente de autorización. Ref. TranquilloF@sancristobal.com.ar. Reclamado 14/09').fecha === '2026-09-14', 'con un mail en el medio')
  esperar(contexto.reclamoDePlanilla_('Mal liquidado. Detalle en mail con CIA 30/07. Reclamado a Triunvirato 02/09.') === null, 'tomó un pedido a la sucursal como reclamo')
  esperar(contexto.reclamoDePlanilla_('UTRACE Validado a pagar. Pago pausado debido a deuda de SVA.') === null, 'inventó un reclamo')
  esperar(contexto.reclamoDePlanilla_('Reclamado 20/12').fecha === '2025-12-20', 'una fecha del futuro tiene que ser del año anterior')
  esperar(contexto.reclamoDePlanilla_('recl. 9/9/25').fecha === '2025-09-09', 'con año')
  vm.runInContext("hoy_ = function () { return new Date().toISOString().slice(0, 10); }", contexto)
})
prueba('usuario y contraseña de la plataforma: los carga Cobranzas y no les llegan a las sucursales ni a gerencia', () => {
  como('auditoria@svaauto.com.ar')
  const cia = gs('obtenerDatos').datos.aseguradoras[0]
  const r = gs('guardarAccesoPlataforma', cia.id, ' cobranzas.sva ', 'Clave#2026')
  esperar(r.usuarioPlataforma === 'cobranzas.sva' && r.clavePlataforma === 'Clave#2026', JSON.stringify(r))
  const leida = gs('obtenerDatos').datos.aseguradoras.find((a) => a.id === cia.id)
  esperar(leida.usuarioPlataforma === 'cobranzas.sva' && leida.clavePlataforma === 'Clave#2026', 'Cobranzas no la ve')
  esperar(leida.nombre === cia.nombre && leida.email === cia.email, 'se perdieron otros datos de la compañía')
  como('rocamora@svaauto.com.ar')
  const suc = gs('obtenerDatos').datos.aseguradoras.find((a) => a.id === cia.id)
  esperar(!('clavePlataforma' in suc) && !('usuarioPlataforma' in suc), 'la sucursal recibió el acceso')
  falla(() => gs('guardarAccesoPlataforma', cia.id, 'x', 'y'), 'Solo Cobranzas')
})
prueba('siniestro de Allianz con dos números: se guarda el segundo', () => {
  como('rocamora@svaauto.com.ar')
  const c = gs('obtenerDatos').datos.comprobantes.find((x) => x.tipo === 'FC')
  const r = gs('aplicarCambios', [{ id: c.id, campos: { siniestro: 'C0042601693117-0042601893777' } }])
  esperar(r.comprobantes[0].siniestro === '0042601893777', r.comprobantes[0].siniestro)
  gs('aplicarCambios', [{ id: c.id, campos: { siniestro: '029-9-506622' } }])
  esperar(gs('obtenerDatos').datos.comprobantes.find((x) => x.id === c.id).siniestro === '029-9-506622', 'cambió un siniestro con guiones cortos')
  gs('aplicarCambios', [{ id: c.id, campos: { siniestro: c.siniestro } }])
})
prueba('una sucursal escrita de otra forma en Usuarios ("Alvarez Thomas" por "A. Thomas") ve sus facturas', () => {
  esperar(contexto.mismaSucursal_('A. Thomas', 'Alvarez Thomas') && contexto.mismaSucursal_('alvarez  thomas', 'A Thomas'), 'no reconoció la abreviatura')
  esperar(!contexto.mismaSucursal_('A. Thomas', 'Rocamora') && !contexto.mismaSucursal_('B. Thomas', 'Alvarez Thomas'), 'confundió sucursales')
  fila('Usuarios', ['otra.rocamora@svaauto.com.ar', 'Otra', 'Sucursal', 'rocamorá'])
  como('otra.rocamora@svaauto.com.ar')
  const r = gs('obtenerDatos')
  esperar(r.usuario.sucursal === 'Rocamora' && r.datos.comprobantes.length > 0, `${r.usuario.sucursal}: ${r.datos.comprobantes.length}`)
})
prueba('instalarDisparadores no falla', () => gs('instalarDisparadores'))

prueba('un envío reintentado no se repite y no pisa lo que aprobó otra persona', () => {
  como('rocamora@svaauto.com.ar')
  const c = gs('obtenerDatos').datos.comprobantes.find((x) => x.tipo === 'FC' && x.sucursal === 'Rocamora' && x.documentos.some((d) => d.estado === 'faltante'))
  const tipo = c.documentos.find((d) => d.estado === 'faltante').tipo
  const subida = [
    { id: c.id, opId: 'prueba-1', documentos: [{ tipo, estado: 'en_revision', archivo: 'doc.pdf', url: 'u9', antes: 'faltante' }] },
    { id: c.id, opId: 'prueba-2', evento: { tipo: 'subida', texto: 'Subió la documentación (doc.pdf)' } },
  ]
  gs('aplicarCambios', subida)
  como('auditoria@svaauto.com.ar')
  let leido = gs('obtenerDatos').datos.comprobantes.find((x) => x.id === c.id)
  const doc = leido.documentos.find((d) => d.tipo === tipo)
  gs('aplicarCambios', [{ id: c.id, documentos: [{ ...doc, estado: 'ok', antes: 'en_revision' }] }])
  // La página de la sucursal reintenta el mismo envío (le había llegado un error de conexión)
  como('rocamora@svaauto.com.ar')
  gs('aplicarCambios', subida)
  // Y otra pantalla vieja (sin el reintento) intenta volver a subir sobre lo aprobado
  const r = gs('aplicarCambios', [{ id: c.id, opId: 'prueba-3', documentos: [{ tipo, estado: 'en_revision', archivo: 'otro.pdf', antes: 'faltante' }] }])
  como('auditoria@svaauto.com.ar')
  leido = gs('obtenerDatos').datos.comprobantes.find((x) => x.id === c.id)
  esperar(leido.documentos.find((d) => d.tipo === tipo).estado === 'ok', 'se pisó la aprobación')
  esperar(leido.eventos.filter((e) => e.texto === 'Subió la documentación (doc.pdf)').length === 1, 'el mensaje se repitió')
  esperar(r.errores.length === 1 && r.errores[0].mensaje.includes('ya había cambiado'), 'no avisó que el documento había cambiado')
  esperar(!leido.documentos.some((d) => 'antes' in d), 'se guardó el estado anterior en el documento')
})

prueba('"Sucursal + compañías" ve las facturas de todo el grupo pero cambia solo las suyas', () => {
  como('warnes@svaauto.com.ar')
  const u = gs('obtenerDatos')
  esperar(u.usuario.rol === 'sucursal' && u.usuario.veCompanias === true, 'no quedó como sucursal que ve compañías')
  const otra = u.datos.comprobantes.find((c) => c.sucursal !== 'Warnes')
  esperar(!!otra, 'no le llegaron las facturas de las otras sucursales')
  esperar(u.datos.enEspera.every((e) => e.sucursal === 'Warnes'), 'le llegaron PDF en espera de otra sucursal')
  const antes = otra.siniestro
  try { gs('aplicarCambios', [{ id: otra.id, campos: { siniestro: '999999' } }]) } catch { /* lo rechaza */ }
  const guardado = gs('obtenerDatos').datos.comprobantes.find((c) => c.id === otra.id)
  esperar(guardado.siniestro === antes, 'pudo cambiar una factura de otra sucursal')
  como('rocamora@svaauto.com.ar')
  esperar(gs('obtenerDatos').datos.comprobantes.every((c) => c.sucursal === 'Rocamora'), 'una sucursal común ve otras sucursales')
  como('auditoria@svaauto.com.ar')
  esperar((gs('obtenerDatos').datos.meta.conCompanias || []).includes('Warnes'), 'Ver como no sabe qué sucursal ve compañías')
})

if (fallas) process.exit(1)
