"use client"

import { Check, Copy } from "lucide-react"
import { useState } from "react"
import button from "./button.module.css"

/** Um identificador com botão de copiar. */
export function CopyId({ value, label }: { value: string; label: string }) {
    const [copied, setCopied] = useState(false)
    const Icon = copied ? Check : Copy
    const copy = async () => {
        await navigator.clipboard.writeText(value)
        setCopied(true)
        setTimeout(() => setCopied(false), 2_000)
    }
    return (
        <span
            style={{
                display: "inline-flex",
                flexWrap: "wrap",
                alignItems: "center",
                gap: "var(--space-2)",
                fontVariantNumeric: "tabular-nums",
            }}
        >
            <span style={{ overflowWrap: "anywhere" }}>{value}</span>
            <button
                type="button"
                className={`${button.button} ${button.secondary}`}
                onClick={copy}
            >
                <Icon size={16} strokeWidth={1.5} aria-hidden />
                <span aria-live="polite">{copied ? "Copiado" : label}</span>
            </button>
        </span>
    )
}
