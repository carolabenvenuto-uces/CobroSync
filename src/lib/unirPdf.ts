/** Une varios PDF en uno, en el orden dado (la factura y después la orden). Se hace en la pantalla. */
export async function unirPdf(partes: Uint8Array[]): Promise<Uint8Array> {
  const { PDFDocument } = await import('pdf-lib')
  const unido = await PDFDocument.create()
  for (const bytes of partes) {
    const doc = await PDFDocument.load(bytes, { ignoreEncryption: true })
    const paginas = await unido.copyPages(doc, doc.getPageIndices())
    paginas.forEach((p) => unido.addPage(p))
  }
  return unido.save()
}
