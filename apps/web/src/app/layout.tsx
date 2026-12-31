import type { Metadata, Viewport } from "next"
import { Inter } from "next/font/google"
import { connection } from "next/server"
import type { ReactNode } from "react"
import Header from "@/_components/layout/Header"
import { config } from "@/_server/config.ts"
import { sessionId, sessions } from "@/_server/session.ts"
import "./globals.css"

const inter = Inter({
    subsets: ["latin"],
    weight: ["400", "500", "600"],
    variable: "--font-inter",
})

const metadata: Metadata = {
    title: { default: "Aton", template: "%s | Aton" },
    description:
        "Plataforma distribuída de energia para ingestão, processamento e monitoramento de telemetria de sistemas solares, baterias, consumo e rede elétrica em tempo real.",
    keywords: ["aton", "energia", "energia solar", "gestão energética"],
    applicationName: "ATON",
    authors: [{ name: "Caio Oliveira", url: "https://caiothedev.com" }],
    creator: "Caio Oliveira",
    publisher: "Caio Oliveira",
    category: "Technology",
    openGraph: {
        type: "website",
        locale: "pt_BR",
        url: "/",
        siteName: "Aton",
        title: "Aton | Plataforma Distribuída de Energia",
        description:
            "Uma plataforma de engenharia para ingestão, processamento e monitoramento de telemetria energética, com arquitetura distribuída e processamento em tempo real.",
    },
    twitter: {
        card: "summary_large_image",
        title: "Aton | Plataforma Distribuída de Energia",
        description:
            "Telemetria energética, processamento distribuído e monitoramento em tempo real.",
        creator: "@caiothedev",
    },
    robots: {
        index: true,
        follow: true,
        googleBot: {
            index: true,
            follow: true,
            "max-image-preview": "large",
            "max-snippet": -1,
            "max-video-preview": -1,
        },
    },
    alternates: {
        canonical: "/",
    },
}

/** O endereço público só existe em execução, não no build. */
export async function generateMetadata(): Promise<Metadata> {
    await connection()
    return { ...metadata, metadataBase: config().webUrl }
}

export const viewport: Viewport = {
    width: "device-width",
    initialScale: 1,
    themeColor: "#ffffff",
}

export default async function RootLayout({
    children,
}: {
    children: ReactNode
}) {
    const signedIn = sessions.has(await sessionId())
    return (
        <html lang="pt-BR" className={inter.variable}>
            <body className="flex flex-col">
                <Header signedIn={signedIn} />
                {children}
            </body>
        </html>
    )
}
