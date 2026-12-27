import { join } from "node:path"
import type { NextConfig } from "next"

const config: NextConfig = {
    output: "standalone",
    outputFileTracingRoot: join(import.meta.dirname, "../.."),
    // O typecheck roda separado, em npm run check.
    typescript: { ignoreBuildErrors: true },
    poweredByHeader: false,
}

export default config
