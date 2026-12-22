/**
 * Los guardados al servidor salen de a uno, en el orden en que se hicieron. Si salen juntos, uno
 * anterior puede terminar último y dejar guardado un valor viejo (por ejemplo, dos mails agregados
 * seguidos: quedaba solo el primero).
 */
let cola: Promise<unknown> = Promise.resolve()

export function enOrden<T>(guardar: () => Promise<T>): Promise<T> {
  const p = cola.then(guardar, guardar)
  cola = p.catch(() => undefined)
  return p
}

/** Espera a que terminen los guardados que ya salieron (por ejemplo, antes de cerrar una ficha). */
export function cuandoTermine(): Promise<void> {
  return cola.then(() => undefined)
}
