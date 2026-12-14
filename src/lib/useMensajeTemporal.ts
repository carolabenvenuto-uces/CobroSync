import { useEffect, useState } from 'react'

/**
 * Un aviso que se borra solo (los de "listo" a los 8 segundos; los de error a los 20): así no queda
 * en pantalla después de haberlo leído.
 */
export function useMensajeTemporal<T extends string | { texto: string; error?: boolean }>() {
  const [mensaje, setMensaje] = useState<T | null>(null)
  useEffect(() => {
    if (!mensaje) return
    const error = typeof mensaje === 'object' && mensaje.error
    const t = setTimeout(() => setMensaje(null), error ? 20_000 : 8_000)
    return () => clearTimeout(t)
  }, [mensaje])
  return [mensaje, setMensaje] as const
}
