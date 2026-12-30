import type { MetadataRoute } from "next"
import { PUBLIC_PATHS } from "@/_lib/shared/site.ts"
import { config } from "@/_server/config.ts"

// O endereço público só existe em execução, não no build.
export const dynamic = "force-dynamic"

/** Só as páginas públicas: as demais exigem login. */
export default function sitemap(): MetadataRoute.Sitemap {
    return PUBLIC_PATHS.map((path) => ({
        url: new URL(path, config().webUrl).href,
    }))
}
