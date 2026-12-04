/**
 * Lector mínimo de Excel viejo (.xls, formato BIFF8), sin librerías: el BBVA baja los movimientos así.
 * Devuelve las filas de una hoja como texto (los números con punto decimal, las fechas dd/mm/aaaa).
 *
 * Un .xls es un archivo "compuesto" (como un disco chiquito con sectores) que adentro tiene el flujo
 * "Workbook" con registros: nombres de hojas, textos compartidos y celdas.
 */

function leerCompuesto(bytes: Uint8Array): Uint8Array {
  const v = new DataView(bytes.buffer, bytes.byteOffset, bytes.byteLength)
  if (v.getUint32(0, true) !== 0xe011cfd0) throw new Error('El archivo no parece un Excel (.xls).')
  const tam = 1 << v.getUint16(30, true)
  const tamChico = 1 << v.getUint16(32, true)
  const sectoresFat = v.getUint32(44, true)
  const primerDir = v.getUint32(48, true)
  const corte = v.getUint32(56, true)
  const primerMiniFat = v.getInt32(60, true)
  let primerDifat = v.getInt32(68, true)
  const sector = (n: number) => 512 + n * tam

  // Tabla de sectores (FAT), con la lista del encabezado y la que sigue (DIFAT)
  const listaFat: number[] = []
  for (let i = 0; i < 109 && listaFat.length < sectoresFat; i++) listaFat.push(v.getInt32(76 + i * 4, true))
  while (primerDifat >= 0 && listaFat.length < sectoresFat) {
    const p = sector(primerDifat)
    for (let i = 0; i < tam / 4 - 1 && listaFat.length < sectoresFat; i++) listaFat.push(v.getInt32(p + i * 4, true))
    primerDifat = v.getInt32(p + tam - 4, true)
  }
  const fat: number[] = []
  for (const s of listaFat) for (let i = 0; i < tam / 4; i++) fat.push(v.getInt32(sector(s) + i * 4, true))

  const cadena = (inicio: number, tabla: number[]) => {
    const l: number[] = []
    for (let s = inicio; s >= 0 && l.length < tabla.length; s = tabla[s]) l.push(s)
    return l
  }
  const leer = (inicio: number) => {
    const ss = cadena(inicio, fat)
    const out = new Uint8Array(ss.length * tam)
    ss.forEach((s, i) => out.set(bytes.subarray(sector(s), sector(s) + tam), i * tam))
    return out
  }

  const dir = leer(primerDir)
  const vd = new DataView(dir.buffer)
  const entradas: { nombre: string; tipo: number; inicio: number; tam: number }[] = []
  for (let p = 0; p + 128 <= dir.length; p += 128) {
    const largo = vd.getUint16(p + 64, true)
    let nombre = ''
    for (let i = 0; i < Math.max(0, largo / 2 - 1); i++) nombre += String.fromCharCode(vd.getUint16(p + i * 2, true))
    entradas.push({ nombre, tipo: dir[p + 66], inicio: vd.getInt32(p + 116, true), tam: vd.getUint32(p + 120, true) })
  }
  const libro = entradas.find((e) => /^(Workbook|Book)$/i.test(e.nombre))
  if (!libro) throw new Error('El .xls no tiene datos de planilla.')
  if (libro.tam >= corte) return leer(libro.inicio).subarray(0, libro.tam)

  // Flujo chico: va en el "mini" contenedor (sectores de 64 bytes dentro de la entrada raíz)
  const raiz = leer(entradas[0].inicio)
  const miniFat: number[] = []
  if (primerMiniFat >= 0) {
    const m = leer(primerMiniFat)
    const vm = new DataView(m.buffer)
    for (let i = 0; i < m.length / 4; i++) miniFat.push(vm.getInt32(i * 4, true))
  }
  const ss = cadena(libro.inicio, miniFat)
  const out = new Uint8Array(ss.length * tamChico)
  ss.forEach((s, i) => out.set(raiz.subarray(s * tamChico, (s + 1) * tamChico), i * tamChico))
  return out.subarray(0, libro.tam)
}

function rk(valor: number): number {
  let n: number
  if (valor & 2) n = valor >> 2
  else {
    const b = new DataView(new ArrayBuffer(8))
    b.setUint32(4, valor & 0xfffffffc, true)
    n = b.getFloat64(0, true)
  }
  return valor & 1 ? n / 100 : n
}

const numero = (n: number) => String(Math.round(n * 100) / 100)

/** Las filas de la hoja cuyo nombre coincide (o la primera), como texto. */
export function xlsAFilas(datos: ArrayBuffer | Uint8Array, hoja?: RegExp): string[][] {
  const bytes = leerCompuesto(datos instanceof Uint8Array ? datos : new Uint8Array(datos))
  const v = new DataView(bytes.buffer, bytes.byteOffset, bytes.byteLength)

  // Registros: [tipo 2 bytes][largo 2 bytes][datos]; los CONTINUE (0x3c) siguen al anterior
  const registros: { tipo: number; datos: Uint8Array; partes: Uint8Array[] }[] = []
  for (let p = 0; p + 4 <= bytes.length; ) {
    const tipo = v.getUint16(p, true)
    const largo = v.getUint16(p + 2, true)
    const d = bytes.subarray(p + 4, p + 4 + largo)
    if (tipo === 0x3c && registros.length) registros[registros.length - 1].partes.push(d)
    else registros.push({ tipo, datos: d, partes: [d] })
    p += 4 + largo
  }

  const hojas: { nombre: string; pos: number }[] = []
  let compartidos: string[] = []
  for (const r of registros) {
    if (r.tipo === 0x85) {
      const dv = new DataView(r.datos.buffer, r.datos.byteOffset, r.datos.byteLength)
      const largo = r.datos[6]
      const ancho = r.datos[7] & 1
      let nombre = ''
      for (let i = 0; i < largo; i++) nombre += String.fromCharCode(ancho ? dv.getUint16(8 + i * 2, true) : r.datos[8 + i])
      hojas.push({ nombre, pos: dv.getUint32(0, true) })
    }
    if (r.tipo === 0xfc) compartidos = leerSst(r.partes)
  }
  const elegida = (hoja && hojas.find((h) => hoja.test(h.nombre))) || hojas[0]
  if (!elegida) throw new Error('El .xls no tiene hojas.')

  // Formatos de fecha (para mostrar las celdas numéricas que son fechas)
  const formatosFecha = new Set([14, 15, 16, 17, 22])
  const xf: number[] = []
  for (const r of registros) {
    if (r.tipo === 0x41e) {
      const dv = new DataView(r.datos.buffer, r.datos.byteOffset, r.datos.byteLength)
      const id = dv.getUint16(0, true)
      const largo = dv.getUint16(2, true)
      const ancho = r.datos[4] & 1
      let codigo = ''
      for (let i = 0; i < largo; i++) codigo += String.fromCharCode(ancho ? dv.getUint16(5 + i * 2, true) : r.datos[5 + i])
      const c = codigo.toLowerCase().replace(/"[^"]*"|\[[^\]]*\]/g, '')
      if (/[dmy]/.test(c) && !/^[#0.,% ]+$/.test(c)) formatosFecha.add(id)
    }
    if (r.tipo === 0xe0) xf.push(new DataView(r.datos.buffer, r.datos.byteOffset, r.datos.byteLength).getUint16(2, true))
  }
  const valorNumero = (n: number, estilo: number) => {
    if (formatosFecha.has(xf[estilo] ?? -1)) {
      const d = new Date(Math.round((n - 25569) * 86400000))
      return `${String(d.getUTCDate()).padStart(2, '0')}/${String(d.getUTCMonth() + 1).padStart(2, '0')}/${d.getUTCFullYear()}`
    }
    return numero(n)
  }

  const filas: string[][] = []
  const poner = (f: number, c: number, t: string) => {
    while (filas.length <= f) filas.push([])
    filas[f][c] = t
  }
  // Las celdas de la hoja: desde su BOF hasta el EOF
  let p = elegida.pos
  let dentro = false
  while (p + 4 <= bytes.length) {
    const tipo = v.getUint16(p, true)
    const largo = v.getUint16(p + 2, true)
    const d = p + 4
    if (tipo === 0x809) dentro = true
    else if (tipo === 0x0a && dentro) break
    else if (tipo === 0xfd) poner(v.getUint16(d, true), v.getUint16(d + 2, true), compartidos[v.getUint32(d + 6, true)] ?? '')
    else if (tipo === 0x203) poner(v.getUint16(d, true), v.getUint16(d + 2, true), valorNumero(v.getFloat64(d + 6, true), v.getUint16(d + 4, true)))
    else if (tipo === 0x27e) poner(v.getUint16(d, true), v.getUint16(d + 2, true), valorNumero(rk(v.getInt32(d + 6, true)), v.getUint16(d + 4, true)))
    else if (tipo === 0xbd) {
      const f = v.getUint16(d, true)
      const c0 = v.getUint16(d + 2, true)
      const n = (largo - 6) / 6
      for (let i = 0; i < n; i++) poner(f, c0 + i, valorNumero(rk(v.getInt32(d + 4 + i * 6 + 2, true)), v.getUint16(d + 4 + i * 6, true)))
    } else if (tipo === 0x204) {
      // LABEL (texto directo, versiones viejas)
      const n = v.getUint16(d + 6, true)
      const ancho = bytes[d + 8] & 1
      let t = ''
      for (let i = 0; i < n; i++) t += String.fromCharCode(ancho ? v.getUint16(d + 9 + i * 2, true) : bytes[d + 9 + i])
      poner(v.getUint16(d, true), v.getUint16(d + 2, true), t)
    } else if (tipo === 0x06) {
      // FORMULA: si el resultado es un número, se usa
      const sufijo = v.getUint16(d + 12, true)
      if (sufijo !== 0xffff) poner(v.getUint16(d, true), v.getUint16(d + 2, true), valorNumero(v.getFloat64(d + 6, true), v.getUint16(d + 4, true)))
    }
    p += 4 + largo
  }
  return filas.map((f) => Array.from(f, (x) => x ?? ''))
}

/** La tabla de textos compartidos (puede seguir en varios registros CONTINUE). */
function leerSst(partes: Uint8Array[]): string[] {
  let parte = 0
  let pos = 8
  const actual = () => partes[parte]
  const byte = () => {
    if (pos >= actual().length) {
      parte++
      pos = 0
    }
    return actual()[pos++]
  }
  const u16 = () => byte() | (byte() << 8)
  const u32 = () => (u16() | (u16() << 16)) >>> 0
  const total = new DataView(partes[0].buffer, partes[0].byteOffset).getUint32(4, true)
  const textos: string[] = []
  for (let n = 0; n < total && parte < partes.length; n++) {
    if (pos >= actual().length) {
      parte++
      pos = 0
      if (parte >= partes.length) break
    }
    const largo = u16()
    let opciones = byte()
    const corridas = opciones & 8 ? u16() : 0
    const extra = opciones & 4 ? u32() : 0
    let t = ''
    for (let i = 0; i < largo; i++) {
      // Al cortar en un CONTINUE, el texto sigue con un byte nuevo de opciones
      if (pos >= actual().length) {
        parte++
        pos = 0
        opciones = byte()
      }
      t += String.fromCharCode(opciones & 1 ? u16() : byte())
    }
    for (let i = 0; i < corridas * 4 + extra; i++) byte()
    textos.push(t)
  }
  return textos
}
