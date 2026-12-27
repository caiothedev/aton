"use client"

import { useRouter } from "next/navigation"
import { startTransition } from "react"
import button from "../components/button.module.css"
import { Notice } from "../components/notice.tsx"

export default function ErrorPage({ reset }: { reset: () => void }) {
    const router = useRouter()
    const retry = () =>
        startTransition(() => {
            router.refresh()
            reset()
        })
    return (
        <Notice
            standalone
            title="Não foi possível carregar os dados"
            action={
                <button
                    type="button"
                    className={`${button.button} ${button.primary}`}
                    onClick={retry}
                >
                    Tentar novamente
                </button>
            }
        >
            <p>O serviço não respondeu. Nada foi alterado.</p>
        </Notice>
    )
}
