import { randomUUID } from "node:crypto"
import { expect } from "vitest"
import { currentStack } from "../../scripts/lib/stack.mjs"
import { accessToken } from "../../scripts/lib/token.mjs"

const { read: env } = currentStack()
const base = `http://127.0.0.1:${env("API_PORT")}/api/v1`

export interface Person {
    id: string
    call: (
        method: string,
        path: string,
        body?: object,
    ) => Promise<{ status: number; body: any }>
    /** Resposta que ainda está chegando, para as conexões em tempo real. */
    open: (path: string, signal: AbortSignal) => Promise<Response>
}

export async function signIn(username: string): Promise<Person> {
    const token = await accessToken({
        port: env("KEYCLOAK_PORT"),
        username,
        password: env("KEYCLOAK_DEMO_PASSWORD"),
    })
    const call: Person["call"] = async (method, path, body) => {
        const response = await fetch(base + path, {
            method,
            headers: {
                authorization: `Bearer ${token}`,
                ...(body && { "content-type": "application/json" }),
            },
            body: body && JSON.stringify(body),
        })
        const text = await response.text()
        return { status: response.status, body: text && JSON.parse(text) }
    }
    const me = await call("GET", "/me")
    expect(me).toMatchObject({
        status: 200,
        body: { email: `${username}@example.com` },
    })
    const open: Person["open"] = (path, signal) =>
        fetch(base + path, {
            headers: { authorization: `Bearer ${token}` },
            signal,
        })
    return { id: me.body.id, call, open }
}

export const newId = () => `org_${randomUUID().slice(0, 8)}`

export async function organizationOf(owner: Person): Promise<string> {
    const id = newId()
    const created = await owner.call("POST", "/organizations", {
        id,
        name: "Fazenda Solar",
    })
    expect(created).toMatchObject({ status: 201, body: { id, role: "owner" } })
    return id
}
