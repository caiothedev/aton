// Contas de demonstração, só do ambiente local. Roda a cada subida, depois das
// migrações: cria as que faltam e ajusta a senha delas à DEMO_PASSWORD atual.
import { hashPassword, verifyPassword } from "better-auth/crypto"
import pg from "pg"

// IDs fixos, para rodar de novo sem duplicar ninguém.
const PEOPLE = [
    ["5f0c1a52-6f0e-4d0b-9a53-0a7e5d1c0001", "Ana"],
    ["5f0c1a52-6f0e-4d0b-9a53-0a7e5d1c0002", "Bruno"],
    ["5f0c1a52-6f0e-4d0b-9a53-0a7e5d1c0003", "Carla"],
]

const password = process.env.DEMO_PASSWORD
if (!password) throw new Error("DEMO_PASSWORD não definida")

const database = new pg.Client()
await database.connect()
try {
    await database.query("BEGIN")
    for (const [id, name] of PEOPLE) {
        await database.query(
            `INSERT INTO auth.users (id, name, email, email_verified)
            VALUES ($1, $2, $3, true) ON CONFLICT (id) DO NOTHING`,
            [id, `${name} Demonstração`, `${name.toLowerCase()}@example.com`],
        )
        const { rows } = await database.query(
            `SELECT password FROM auth.accounts
            WHERE provider_id = 'credential' AND account_id = $1`,
            [id],
        )
        const hash = rows[0]?.password
        if (!hash || !(await verifyPassword({ hash, password })))
            await database.query(
                `INSERT INTO auth.accounts (account_id, provider_id, user_id, password, updated_at)
                VALUES ($1::text, 'credential', $1::text::uuid, $2, now())
                ON CONFLICT (provider_id, account_id)
                DO UPDATE SET password = excluded.password, updated_at = now()`,
                [id, await hashPassword(password)],
            )
    }
    await database.query("COMMIT")
} finally {
    await database.end()
}
console.log("contas de demonstração prontas")
