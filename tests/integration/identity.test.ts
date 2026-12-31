import { randomBytes } from "node:crypto"
import { readFileSync } from "node:fs"
import pg from "pg"
import { afterAll, beforeAll, expect, test } from "vitest"
import { tokenVerifier } from "../../apps/api/src/auth.ts"
import { emails } from "../../apps/api/src/email.ts"
import {
    AUDIENCE,
    connectIdentity,
    ISSUER,
} from "../../apps/api/src/identity.ts"
import { currentStack } from "../../scripts/lib/stack.mjs"

// Um banco próprio e vazio: no da pilha, a chave já existe.
const { database } = currentStack()
const name = `identity_${randomBytes(4).toString("hex")}`
const admin = new pg.Client(database)

beforeAll(async () => {
    await admin.connect()
    await admin.query(`CREATE DATABASE ${name}`)
    const empty = new pg.Client({ ...database, database: name })
    await empty.connect()
    await empty.query(
        readFileSync(
            new URL(
                "../../infrastructure/databases/migrations/000008_accounts.up.sql",
                import.meta.url,
            ),
            "utf8",
        ),
    )
    await empty.end()
})

afterAll(async () => {
    await admin.query(`DROP DATABASE IF EXISTS ${name} WITH (FORCE)`)
    await admin.end()
})

test("os primeiros logins simultâneos usam uma chave só, entre instâncias", async () => {
    const url = new URL(`postgres://${database.host}:${database.port}/${name}`)
    url.username = database.user
    url.password = database.password
    url.searchParams.set("sslmode", "verify-full")
    const secret = randomBytes(24).toString("hex")
    const instances = [0, 1].map(() => {
        const identity = connectIdentity({
            databaseUrl: url.href,
            secret,
            sendEmail: async () => {},
            templates: emails("http://localhost:3000"),
            onIdleError: () => {},
        })
        const { keys } = identity
        return {
            identity,
            verify: tokenVerifier({
                issuer: ISSUER,
                audience: AUDIENCE,
                keys,
            }),
        }
    })
    try {
        await Promise.all(
            [0, 1, 2, 3].map(async (n) => {
                const { identity, verify } = instances[n % 2]!
                const email = `pessoa${n}@example.com`
                const session = await identity.accounts.signUp(
                    "Pessoa",
                    email,
                    randomBytes(12).toString("hex"),
                )
                const { access_token } =
                    await identity.accounts.accessToken(session)
                await expect(
                    verify(`Bearer ${access_token}`),
                ).resolves.toMatchObject({ email })
            }),
        )
    } finally {
        await Promise.all(instances.map(({ identity }) => identity.close()))
    }
    const check = new pg.Client({ ...database, database: name })
    await check.connect()
    const { rows } = await check.query("SELECT id FROM auth.jwks")
    await check.end()
    expect(rows).toHaveLength(1)
})
