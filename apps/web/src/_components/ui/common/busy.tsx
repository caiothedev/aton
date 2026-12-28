"use client"

import { LoaderCircle } from "lucide-react"
import { useLinkStatus } from "next/link"
import type { ReactNode } from "react"

/** Troca o conteúdo por um spin sem mudar a largura nem o nome acessível. */
export const Busy = (props: {
    busy: boolean
    className?: string
    children: ReactNode
}) => (
    <span className="relative">
        <span
            className={`${props.className ?? ""} ${props.busy ? "opacity-0" : ""}`.trim()}
        >
            {props.children}
        </span>
        {props.busy && (
            <span className="absolute inset-0 grid place-items-center">
                <LoaderCircle
                    size={16}
                    strokeWidth={1.5}
                    aria-hidden
                    className="animate-spin"
                />
            </span>
        )}
    </span>
)

/** Conteúdo de um link que troca os dados da própria página, sem skeleton. */
export function LinkContent(props: {
    className?: string
    children: ReactNode
}) {
    const { pending } = useLinkStatus()
    return <Busy busy={pending} {...props} />
}
