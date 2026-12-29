"use client"

import { useState } from "react"
import Link from "next/link"
import { buttonClass } from "@/_components/ui/common/Button.tsx"

export default function Header() {
    const [isPlatformOpen, setIsPlatformOpen] = useState(false)

    return (
        <header className="w-full h-(--header-height) flex flex-row items-center justify-center border-b border-border bg-bg p-3 md:sticky md:top-0 md:z-1">
            <div className="w-full max-w-300 flex flex-row items-center justify-between gap-5">
                <div className="relative flex flex-row items-center gap-5">
                    <span className="font-semibold text-ink">Aton</span>
                    <nav className="flex flex-row gap-3 items-center">
                        <button type="button" aria-expanded={isPlatformOpen} className="flex flex-row items-center justify-center gap-1 border-none bg-bg hover:bg-surface rounded-control px-2 py-1 transition-[background] duration-(--duration-fast)">
                            Plataforma
                            <svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" className={`transition-transform duration-(--duration-fast) ${isPlatformOpen ? "rotate-180" : ""}`}>
                                <path d="m6 9 6 6 6-6" />
                            </svg>
                        </button>
                        <Link href="/about" className="border-border-control bg-bg hover:bg-surface cursor-pointer rounded-control px-2 py-1 transition-[background] duration-(--duration-fast)">Sobre</Link>
                    </nav>
                    <div className={`absolute p-3 bg-bg ${isPlatformOpen ? "opacity-0 pointer-events-none scale-95" : "opacity-100 pointer-events-auto scale-100"}`}>
                        <div>
                            <span></span>
                            <u>
                                <Link href="/mcp">MCP</Link>
                            </u>
                        </div>
                    </div>
                </div>
                <div className="flex flex-row gap-2">
                    <Link
                        href="/auth/sign-up"
                        className={buttonClass("primary")}
                    >
                        Criar conta
                    </Link>
                    <Link
                        href="/auth/login"
                        className={buttonClass("secondary")}
                    >
                        Entrar
                    </Link>
                </div>
            </div>
        </header>
    )
}
