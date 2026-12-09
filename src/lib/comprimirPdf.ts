/**
 * Achica un PDF bajando la resolución de sus imágenes (los escaneos y las fotos son una imagen grande
 * por página). El texto y los dibujos no se tocan: la factura de Quiter queda igual. Se hace en la
 * pantalla, con el navegador: las imágenes JPEG y las comunes sin comprimir de 8 bits (RGB o grises)
 * se vuelven a guardar como JPEG más chico. Otros formatos de escáner quedan como están.
 */
import { PDFArray, PDFDict, PDFDocument, PDFName, PDFNumber, PDFRawStream, type PDFObject, type PDFRef } from 'pdf-lib'

const nombreDe = (o: PDFObject | undefined) => (o instanceof PDFName ? o.decodeText() : '')
const numeroDe = (o: PDFObject | undefined) => (o instanceof PDFNumber ? o.asNumber() : 0)

/** Los filtros del flujo (uno o varios). */
function filtros(dict: PDFDict): string[] {
  const f = dict.get(PDFName.of('Filter'))
  if (f instanceof PDFName) return [f.decodeText()]
  if (f instanceof PDFArray) return f.asArray().map((x) => nombreDe(x))
  return []
}

/** Cuántos colores tiene la imagen: 3 (RGB), 1 (grises) o 0 si no se sabe/no conviene tocarla (CMYK, indexada…). */
function componentes(doc: PDFDocument, dict: PDFDict): number {
  let cs: PDFObject | undefined = dict.get(PDFName.of('ColorSpace'))
  if (cs && !(cs instanceof PDFName) && !(cs instanceof PDFArray)) cs = doc.context.lookup(cs as PDFRef)
  if (cs instanceof PDFName) return cs.decodeText() === 'DeviceRGB' ? 3 : cs.decodeText() === 'DeviceGray' ? 1 : 0
  if (cs instanceof PDFArray && nombreDe(cs.get(0)) === 'ICCBased') {
    const perfil = doc.context.lookup(cs.get(1) as PDFRef)
    const n = perfil instanceof PDFRawStream ? numeroDe(perfil.dict.get(PDFName.of('N'))) : 0
    return n === 3 || n === 1 ? n : 0
  }
  return 0
}

async function inflar(bytes: Uint8Array): Promise<Uint8Array> {
  const flujo = new Blob([bytes as BlobPart]).stream().pipeThrough(new DecompressionStream('deflate'))
  return new Uint8Array(await new Response(flujo).arrayBuffer())
}

/** La imagen achicada como JPEG (o null si no conviene). */
async function achicar(
  datos: Uint8Array,
  tipo: 'jpeg' | 'crudo',
  ancho: number,
  alto: number,
  comps: number,
  ladoMaximo: number,
  calidad: number,
): Promise<{ jpeg: Uint8Array; ancho: number; alto: number } | null> {
  let origen: CanvasImageSource
  if (tipo === 'jpeg') {
    origen = await createImageBitmap(new Blob([datos as BlobPart], { type: 'image/jpeg' }))
  } else {
    if (datos.length < ancho * alto * comps) return null
    const rgba = new Uint8ClampedArray(ancho * alto * 4)
    for (let i = 0, j = 0; i < ancho * alto; i++, j += comps) {
      rgba[i * 4] = datos[j]
      rgba[i * 4 + 1] = comps === 3 ? datos[j + 1] : datos[j]
      rgba[i * 4 + 2] = comps === 3 ? datos[j + 2] : datos[j]
      rgba[i * 4 + 3] = 255
    }
    origen = await createImageBitmap(new ImageData(rgba, ancho, alto))
  }
  const escala = Math.min(1, ladoMaximo / Math.max(ancho, alto))
  const w = Math.max(1, Math.round(ancho * escala))
  const h = Math.max(1, Math.round(alto * escala))
  const lienzo = document.createElement('canvas')
  lienzo.width = w
  lienzo.height = h
  const ctx = lienzo.getContext('2d')
  if (!ctx) return null
  ctx.fillStyle = '#fff'
  ctx.fillRect(0, 0, w, h)
  ctx.drawImage(origen, 0, 0, w, h)
  const blob = await new Promise<Blob | null>((listo) => lienzo.toBlob(listo, 'image/jpeg', calidad))
  if (!blob) return null
  return { jpeg: new Uint8Array(await blob.arrayBuffer()), ancho: w, alto: h }
}

async function pasada(bytes: Uint8Array, ladoMaximo: number, calidad: number): Promise<Uint8Array> {
  const doc = await PDFDocument.load(bytes, { ignoreEncryption: true })
  for (const [ref, obj] of doc.context.enumerateIndirectObjects()) {
    if (!(obj instanceof PDFRawStream)) continue
    const dict = obj.dict
    if (nombreDe(dict.get(PDFName.of('Subtype'))) !== 'Image') continue
    if (dict.get(PDFName.of('ImageMask'))) continue
    // las chicas no vale la pena
    if (obj.contents.length < 150 * 1024) continue
    const ancho = numeroDe(dict.get(PDFName.of('Width')))
    const alto = numeroDe(dict.get(PDFName.of('Height')))
    const comps = componentes(doc, dict)
    if (!ancho || !alto || !comps) continue
    const f = filtros(dict)
    let r: Awaited<ReturnType<typeof achicar>> = null
    try {
      if (f.length === 1 && f[0] === 'DCTDecode') r = await achicar(obj.contents, 'jpeg', ancho, alto, comps, ladoMaximo, calidad)
      else if (f.length === 1 && f[0] === 'FlateDecode' && !dict.get(PDFName.of('DecodeParms')) && numeroDe(dict.get(PDFName.of('BitsPerComponent'))) === 8)
        r = await achicar(await inflar(obj.contents), 'crudo', ancho, alto, comps, ladoMaximo, calidad)
    } catch {
      r = null
    }
    if (!r || r.jpeg.length >= obj.contents.length) continue
    const nuevo = doc.context.stream(r.jpeg, {
      Type: 'XObject',
      Subtype: 'Image',
      Width: r.ancho,
      Height: r.alto,
      ColorSpace: 'DeviceRGB',
      BitsPerComponent: 8,
      Filter: 'DCTDecode',
    })
    // la transparencia (si tiene) se conserva
    const mascara = dict.get(PDFName.of('SMask'))
    if (mascara) nuevo.dict.set(PDFName.of('SMask'), mascara)
    doc.context.assign(ref, nuevo)
  }
  return doc.save({ useObjectStreams: true })
}

/**
 * Achica el PDF hasta que pese menos que `maximo` (en bytes), probando de menos a más compresión.
 * Devuelve el más chico que consiguió (puede seguir pasando el máximo: quien llama decide).
 */
export async function comprimirPdf(bytes: Uint8Array, maximo: number): Promise<Uint8Array> {
  let mejor = bytes
  for (const [lado, calidad] of [
    [2000, 0.75],
    [1600, 0.65],
    [1250, 0.55],
    [1000, 0.5],
  ] as const) {
    const r = await pasada(bytes, lado, calidad)
    if (r.length < mejor.length) mejor = r
    if (mejor.length <= maximo) break
  }
  return mejor
}
