import type { Metadata } from "next"
import { Inter } from "next/font/google"
import type { ReactNode } from "react"
import "./globals.css"

const inter = Inter({
    subsets: ["latin"],
    weight: ["400", "500", "600"],
    variable: "--font-inter",
})

export const metadata: Metadata = {
    title: { default: "Aton", template: "%s | Aton" },
}

export default function RootLayout({ children }: { children: ReactNode }) {
    return (
        <html lang="pt-BR" className={inter.variable}>
            <body>{children}</body>
        </html>
    )
}
