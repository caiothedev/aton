import type { MetadataRoute } from "next"
import { config } from "@/_server/config.ts"

// O endereço público só existe em execução, não no build.
export const dynamic = "force-dynamic"

/** Só a entrada: as demais páginas exigem login. */
export default function sitemap(): MetadataRoute.Sitemap {
    return [{ url: new URL("/", config().webUrl).href }]
}
