// Restaura um backup no ambiente de desenvolvimento. Sem --apply, só carrega uma cópia
// ao lado do banco em uso, para conferir.
import { parseArgs } from "node:util"
import { load, swap } from "./lib/backup.mjs"
import { cli, localTarget } from "./lib/local.mjs"

await cli(async () => {
    const { values, positionals } = parseArgs({
        options: { apply: { type: "boolean", default: false } },
        allowPositionals: true,
    })
    const [file] = positionals
    if (!file) throw new Error("uso: npm run restore -- <arquivo> [--apply]")
    const target = localTarget()
    await load(target, file)
    if (!values.apply) {
        console.log(
            "backup carregado no banco aton_restored; o banco em uso não mudou. Para trocar, repita com --apply.",
        )
        return
    }
    const previous = await swap(target, file)
    console.log(
        `backup em uso. O banco anterior ficou guardado como ${previous}.`,
    )
})
