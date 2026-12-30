import { useEffect, useRef, useState } from 'react'

/**
 * Para arrepentirse: al tocar un botón que guarda o envía, la acción espera unos segundos antes de
 * hacerse ("Se envía en 3…"), y mientras tanto "Cancelar" la frena. Una vez que salió, ya no se frena.
 */
export function useConMargen(segundos = 4) {
  const [faltan, setFaltan] = useState<number | null>(null)
  const reloj = useRef<ReturnType<typeof setInterval> | null>(null)
  const frenar = () => {
    if (reloj.current) clearInterval(reloj.current)
    reloj.current = null
    setFaltan(null)
  }
  useEffect(() => frenar, [])
  const pedir = (accion: () => void) => {
    if (reloj.current) return
    let n = segundos
    setFaltan(n)
    reloj.current = setInterval(() => {
      n -= 1
      if (n > 0) return setFaltan(n)
      frenar()
      accion()
    }, 1000)
  }
  return { faltan, pedir, cancelar: frenar }
}
