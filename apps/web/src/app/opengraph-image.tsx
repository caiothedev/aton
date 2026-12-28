import { ImageResponse } from "next/og"

export const alt = "Aton, plataforma distribuída de energia"
export const size = { width: 1200, height: 630 }
export const contentType = "image/png"

/** Imagem dos links compartilhados. O CSS da página não vale aqui. */
export default function OpenGraphImage() {
    return new ImageResponse(
        <div
            style={{
                width: "100%",
                height: "100%",
                display: "flex",
                flexDirection: "column",
                justifyContent: "center",
                gap: 24,
                padding: 96,
                background: "#ffffff",
                color: "#1c1d1f",
            }}
        >
            <div style={{ fontSize: 144 }}>Aton</div>
            <div style={{ fontSize: 44, color: "#565a60" }}>
                Plataforma distribuída de energia
            </div>
        </div>,
        size,
    )
}
