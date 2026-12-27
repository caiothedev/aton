"use client"

import type { Alert, AssetState, Site } from "@aton/api/schemas"
import { WifiOff } from "lucide-react"
import { useEffect, useRef, useState, useSyncExternalStore } from "react"
import { SiteFeed } from "@/_lib/monitoring/feed.ts"
import { siteTime } from "@/_lib/shared/format.ts"
import { send } from "@/_lib/shared/send.ts"
import { serverClock } from "@/_components/ui/common/now.tsx"

/** Dá tempo a uma saída em curso, mesmo pedida antes de a página ficar interativa. */
const RELOAD_DELAY_MS = 1_500

/** Sem sessão ou sem acesso, recarregar leva ao login ou à explicação. */
function reloadIfDenied({ status }: Response): boolean {
    const denied = status === 401 || status === 404
    if (denied) setTimeout(() => location.reload(), RELOAD_DELAY_MS)
    return denied
}

/** Estado e alertas de uma instalação em tempo real. */
export function useSiteFeed(
    site: Site,
    states: AssetState[],
    serverNow: number,
) {
    // Depois de "Sair", recarregar cancelaria a saída e abriria outra sessão.
    const leaving = useRef(false)
    const [feed] = useState(() => {
        const url = `/api/v1/organizations/${site.organization_id}/sites/${site.id}`
        return new SiteFeed({
            states,
            now: serverClock(serverNow),
            connect: () => new EventSource(`${url}/stream`),
            // O EventSource não informa o motivo da recusa.
            refused: async () => {
                const response = await fetch(url)
                return leaving.current || reloadIfDenied(response)
            },
        })
    })
    useEffect(() => {
        // O navegador só abre 6 conexões por endereço: abas escondidas liberam a sua.
        const follow = () =>
            document.hidden || leaving.current ? feed.stop() : feed.start()
        const leave = (event: Event) => {
            // Um formulário enviado pela própria página não sai dela.
            if (event.defaultPrevented) return
            leaving.current = true
            feed.stop()
        }
        // Voltar pelo histórico pode reaproveitar esta mesma página.
        const comeBack = ({ persisted }: PageTransitionEvent) => {
            if (!persisted) return
            leaving.current = false
            follow()
        }
        follow()
        document.addEventListener("visibilitychange", follow)
        document.addEventListener("submit", leave)
        window.addEventListener("pageshow", comeBack)
        return () => {
            document.removeEventListener("submit", leave)
            window.removeEventListener("pageshow", comeBack)
            document.removeEventListener("visibilitychange", follow)
            feed.stop()
        }
    }, [feed])
    const snapshot = useSyncExternalStore(
        feed.subscribe,
        feed.snapshot,
        feed.snapshot,
    )
    const acknowledge = async (id: string) =>
        feed.putAlert(await acknowledgeAlert(site.organization_id, id))
    return { ...snapshot, lost: snapshot.connection === "lost", acknowledge }
}

export const acknowledgeAlert = (organization: string, id: string) =>
    send<Alert>(
        "PUT",
        `/organizations/${organization}/alerts/${id}/acknowledgement`,
    )

export function ConnectionBanner(props: {
    lost: boolean
    heardAt: number
    timeZone: string
}) {
    return (
        <div role="status">
            {props.lost && (
                <p className="mb-6 flex items-center gap-2 rounded-panel bg-warning-bg p-3">
                    <WifiOff
                        size={16}
                        strokeWidth={1.5}
                        aria-hidden
                        className="flex-none text-warning"
                    />
                    Conexão perdida. Última atualização às{" "}
                    {siteTime(props.heardAt, props.timeZone)}. Tentando
                    reconectar.
                </p>
            )}
        </div>
    )
}
