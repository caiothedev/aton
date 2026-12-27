import type { MetadataRoute } from "next"
import { config } from "@/_server/config.ts"

// O endereço público só existe em execução, não no build.
export const dynamic = "force-dynamic"

export default function robots(): MetadataRoute.Robots {
    return {
        rules: {
            userAgent: "*",
            allow: "/",
            disallow: ["/api/", "/auth/", "/organizations/"],
        },
        sitemap: new URL("/sitemap.xml", config().webUrl).href,
    }
}
