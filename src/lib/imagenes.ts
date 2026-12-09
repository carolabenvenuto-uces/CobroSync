/**
 * Antes de subir: solo se aceptan PDF, porque las plataformas de las compañías no reciben fotos
 * ni otros formatos. Máximo 5 MB por archivo: más pesado no entra en el mail a la compañía (Gmail
 * acepta hasta 25 MB por mail, con la factura y la orden juntas). Un PDF así casi siempre es un
 * escaneo en color y en alta resolución, o una foto del celular.
 * (Desde el celular: escanear con la cámara del teléfono o con Google Drive, que guardan en PDF.)
 */
export const MAXIMO_MB = 5

/** Por qué no se acepta un PDF tan pesado y cómo arreglarlo (para la sucursal). */
export function textoMuyPesado(archivo: File): string {
  const mb = (archivo.size / 1024 / 1024).toFixed(1).replace('.', ',')
  return `"${archivo.name}" pesa ${mb} MB (el máximo es ${MAXIMO_MB} MB): así no entra en el mail a la compañía. Escanealo de nuevo en blanco y negro (o escala de grises) y a 200 ppp, o comprimilo antes de subirlo.`
}

export const muyPesado = (archivo: File) => archivo.size > MAXIMO_MB * 1024 * 1024

export function esPdf(archivo: File): boolean {
  return archivo.type === 'application/pdf' || /\.pdf$/i.test(archivo.name)
}

export async function prepararArchivo(archivo: File): Promise<File> {
  if (!esPdf(archivo)) {
    throw new Error(`"${archivo.name}" no es un PDF. Solo se aceptan PDF: las compañías no reciben fotos ni otros formatos. Hay que escanearlo como PDF.`)
  }
  if (muyPesado(archivo)) throw new Error(textoMuyPesado(archivo))
  return archivo
}
