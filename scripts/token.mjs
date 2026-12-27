// Mostra um access token de um usuário de demonstração, para testar a API.
import { cli, loadLocalEnv, localUser } from "./lib/local.mjs"
import { accessToken } from "./lib/token.mjs"

await cli(async () => {
    loadLocalEnv()
    console.log(await accessToken(localUser(process.argv[2] ?? "ana")))
})
