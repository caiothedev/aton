import type { MetadataRoute } from "next"

export default function manifest(): MetadataRoute.Manifest {
    return {
        id: "/",
        name: "Aton",
        short_name: "Aton",
        description:
            "Monitoramento de geração solar, baterias, rede elétrica e consumo.",
        lang: "pt-BR",
        start_url: "/",
        scope: "/",
        display: "standalone",
        background_color: "#ffffff",
        theme_color: "#ffffff",
    }
}
