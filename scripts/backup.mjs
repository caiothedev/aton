// Faz um backup do ambiente de desenvolvimento, em backups/.
import { backup } from "./lib/backup.mjs"
import { cli, localTarget } from "./lib/local.mjs"

await cli(async () => {
    console.log(`backup gravado: ${await backup(localTarget())}`)
})
