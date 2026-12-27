// Torna um usuário proprietário de uma organização que não tem nenhum membro, como as
// criadas na migração para guardar a telemetria anterior ao cadastro.
import { spawnSync } from "node:child_process"
import { cli, loadLocalEnv, localApi, localUser, root } from "./lib/local.mjs"
import { accessToken } from "./lib/token.mjs"

const SQL = `
INSERT INTO memberships (organization_id, user_id, role)
SELECT id, :'user_id', 'owner' FROM organizations
WHERE id = :'organization'
    AND NOT EXISTS (SELECT 1 FROM memberships WHERE organization_id = organizations.id)
RETURNING organization_id;
`

await cli(async () => {
    const [organization, username = "ana"] = process.argv.slice(2)
    if (!organization)
        throw new Error(
            "uso: npm run organization:adopt <organização> [usuário]",
        )
    loadLocalEnv()
    // O primeiro acesso cadastra o usuário.
    const token = await accessToken(localUser(username))
    const response = await fetch(`${localApi()}/me`, {
        headers: { authorization: `Bearer ${token}` },
    })
    if (!response.ok) throw new Error(`API: HTTP ${response.status}`)
    const { id } = await response.json()

    const { status, stdout, stderr } = spawnSync(
        "docker",
        [
            ...["compose", "exec", "-T", "timescaledb"],
            ...["psql", "-U", "aton", "-d", "aton", "-qtA"],
            ...["-v", "ON_ERROR_STOP=1", "-v", `user_id=${id}`],
            ...["-v", `organization=${organization}`],
        ],
        { cwd: root, input: SQL, encoding: "utf8" },
    )
    if (status !== 0) throw new Error(stderr)
    if (stdout.trim() !== organization)
        throw new Error(`${organization} não existe ou já tem membros`)
    console.log(`${username} agora é proprietário de ${organization}`)
})
