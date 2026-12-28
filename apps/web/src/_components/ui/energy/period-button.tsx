"use client"

import { useFormStatus } from "react-dom"
import { Busy } from "@/_components/ui/common/busy.tsx"

export function PeriodButton() {
    const { pending } = useFormStatus()
    return (
        <button disabled={pending} aria-busy={pending || undefined}>
            <Busy busy={pending}>Ver período</Busy>
        </button>
    )
}
