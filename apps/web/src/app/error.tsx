"use client"

import { useRouter } from "next/navigation"
import { startTransition } from "react"
import { Button } from "@/_components/ui/common/button.tsx"
import { Notice } from "@/_components/ui/layout/notice.tsx"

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
                <Button variant="primary" onClick={retry}>
                    Tentar novamente
                </Button>
            }
        >
            <p>O serviço não respondeu. Nada foi alterado.</p>
        </Notice>
    )
}
