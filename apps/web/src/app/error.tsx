"use client"

import { useRouter } from "next/navigation"
import { useTransition } from "react"
import { Button } from "@/_components/ui/common/Button.tsx"
import { Notice } from "@/_components/ui/layout/Notice.tsx"

export default function ErrorPage({ reset }: { reset: () => void }) {
    const router = useRouter()
    const [retrying, startTransition] = useTransition()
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
                <Button variant="primary" busy={retrying} onClick={retry}>
                    Tentar novamente
                </Button>
            }
        >
            <p>O serviço não respondeu. Nada foi alterado.</p>
        </Notice>
    )
}
