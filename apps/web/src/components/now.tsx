"use client"

import { createContext, use, useEffect, useState, type ReactNode } from "react"

const Now = createContext(0)

/** Instante atual, em milissegundos, segundo o relógio do servidor. */
export const useNow = () => use(Now)

/**
 * Continua o horário do servidor. O relógio deste computador pode estar errado, então
 * só a passagem do tempo dele vale. performance.now() pararia com ele suspenso.
 */
export function serverClock(serverNow: number): () => number {
    const start = Date.now()
    return () => serverNow + Date.now() - start
}

/** Um relógio só para a página inteira. */
export function Clock({
    serverNow,
    children,
}: {
    serverNow: number
    children: ReactNode
}) {
    const [now, setNow] = useState(serverNow)
    useEffect(() => {
        const clock = serverClock(serverNow)
        const timer = setInterval(() => setNow(clock()), 1_000)
        return () => clearInterval(timer)
    }, [serverNow])
    return <Now value={now}>{children}</Now>
}
