// Gerencia as credenciais MQTT dos equipamentos no ambiente local, pela API.
import { cli, localRegistry } from "./lib/local.mjs"

const USAGE = `uso: npm run devices <comando>
  list                       lista os equipamentos com senha neste computador
  add <org/site/asset>       cadastra, com a organização e a instalação, e mostra a senha
  rotate <org/site/asset>    troca a senha e derruba a conexão atual
  revoke <org/site/asset>    remove o acesso e derruba a conexão atual`

await cli(async () => {
    const [command, username] = process.argv.slice(2)
    if (command !== "list" && !(command && username)) throw new Error(USAGE)
    const registry = localRegistry()
    switch (command) {
        case "list":
            for (const [name, password] of Object.entries(registry.read()))
                console.log(`${name}${password === null ? " (revogado)" : ""}`)
            break
        case "add":
            console.log((await registry.provision([username]))[username])
            break
        case "rotate":
            console.log(await registry.rotate(username))
            break
        case "revoke":
            await registry.revoke(username)
            console.log(`${username} revogado`)
            break
        default:
            throw new Error(USAGE)
    }
})
