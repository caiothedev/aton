// Roda o dashboard fora do Docker, com recarga automática. O resto do ambiente
// precisa estar no ar, e o container do dashboard, parado: a porta é a mesma.
import { spawnSync } from "node:child_process"
import { join } from "node:path"
import { cli, loadLocalEnv, root } from "./lib/local.mjs"

await cli(async () => {
    loadLocalEnv()
    const port = process.env.WEB_PORT ?? "3000"
    process.exitCode =
        spawnSync(
            process.execPath,
            [
                join(root, "node_modules", "next", "dist", "bin", "next"),
                ...["dev", "--hostname", "127.0.0.1", "--port", port],
            ],
            {
                cwd: join(root, "apps", "web"),
                env: {
                    ...process.env,
                    WEB_URL: `http://127.0.0.1:${port}`,
                    API_URL: `http://127.0.0.1:${process.env.API_PORT ?? 8000}`,
                    OIDC_ISSUER: `http://127.0.0.1:${process.env.KEYCLOAK_PORT ?? 8081}/realms/aton`,
                },
                stdio: "inherit",
            },
        ).status ?? 1
})
