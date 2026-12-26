import { randomBytes } from "node:crypto"
import { existsSync, readFileSync, writeFileSync } from "node:fs"

const USERNAME = /^[a-z0-9][a-z0-9_-]{0,63}(\/[a-z0-9][a-z0-9_-]{0,63}){2}$/
const USERS = "/api/v5/authentication/password_based%3Abuilt_in_database/users"

/**
 * Credenciais MQTT dos equipamentos. O broker guarda só o hash; o arquivo local
 * guarda as senhas para o simulador, e `null` marca um equipamento revogado.
 */
export class DeviceRegistry {
    #file
    #api
    #adminPassword
    /** @type {Promise<string> | undefined} */
    #token

    /** @param {{ file: string, api: string, adminPassword: string }} options */
    constructor({ file, api, adminPassword }) {
        this.#file = file
        this.#api = api
        this.#adminPassword = adminPassword
    }

    /** @returns {Record<string, string | null>} */
    read() {
        return existsSync(this.#file)
            ? JSON.parse(readFileSync(this.#file, "utf8"))
            : {}
    }

    /**
     * Garante que os equipamentos existam no broker e devolve as senhas.
     * @param {string[]} usernames
     * @returns {Promise<Record<string, string>>}
     */
    async provision(usernames) {
        const known = this.read()
        /** @type {Record<string, string>} */
        const credentials = {}
        for (const username of usernames) {
            if (!USERNAME.test(username))
                throw new Error(
                    `${username}: use o formato organization/site/asset`,
                )
            if (known[username] === null)
                throw new Error(
                    `${username} foi revogado; reative com: npm run devices rotate ${username}`,
                )
            credentials[username] = known[username] ?? newPassword()
        }
        // Grava antes de enviar: uma falha no meio não cria usuário sem senha.
        this.#save(credentials)
        const pending = Object.entries(credentials)
        const worker = async () => {
            for (let next = pending.pop(); next; next = pending.pop())
                await this.#upsert(...next)
        }
        await Promise.all(Array.from({ length: 10 }, worker))
        return credentials
    }

    /**
     * Troca a senha e derruba a conexão aberta com a anterior.
     * @param {string} username
     */
    async rotate(username) {
        if (!(username in this.read()))
            throw new Error(`${username} não está cadastrado`)
        const password = newPassword()
        await this.#upsert(username, password)
        this.#save({ [username]: password })
        await this.#disconnect(username)
        return password
    }

    /**
     * Remove a credencial do broker e derruba a conexão.
     * @param {string} username
     */
    async revoke(username) {
        if (!(username in this.read()))
            throw new Error(`${username} não está cadastrado`)
        await this.#request(
            "DELETE",
            `${USERS}/${encodeURIComponent(username)}`,
            undefined,
            [404],
        )
        this.#save({ [username]: null })
        await this.#disconnect(username)
    }

    /** @param {Record<string, string | null>} changes */
    #save(changes) {
        const content = { ...this.read(), ...changes }
        writeFileSync(this.#file, JSON.stringify(content, null, 2) + "\n", {
            mode: 0o600,
        })
    }

    /** @param {string} username @param {string} password */
    async #upsert(username, password) {
        const created = await this.#request(
            "POST",
            USERS,
            { user_id: username, password },
            [409],
        )
        if (created === 409)
            await this.#request(
                "PUT",
                `${USERS}/${encodeURIComponent(username)}`,
                { password },
            )
    }

    /** @param {string} username */
    async #disconnect(username) {
        // O broker usa o usuário como client ID.
        await this.#request(
            "DELETE",
            `/api/v5/clients/${encodeURIComponent(username)}`,
            undefined,
            [404],
        )
    }

    async #login() {
        const response = await fetch(`${this.#api}/api/v5/login`, {
            method: "POST",
            headers: { "content-type": "application/json" },
            body: JSON.stringify({
                username: "admin",
                password: this.#adminPassword,
            }),
        })
        if (!response.ok)
            throw new Error(`EMQX recusou o login: HTTP ${response.status}`)
        return (await response.json()).token
    }

    /**
     * @param {string} method
     * @param {string} path
     * @param {unknown} [body]
     * @param {number[]} [tolerated]
     */
    async #request(method, path, body, tolerated = []) {
        const token = await (this.#token ??= this.#login())
        const response = await fetch(this.#api + path, {
            method,
            headers: {
                authorization: `Bearer ${token}`,
                "content-type": "application/json",
            },
            body: body === undefined ? undefined : JSON.stringify(body),
        })
        const text = await response.text()
        if (!response.ok && !tolerated.includes(response.status))
            throw new Error(
                `EMQX: ${method} ${path}: HTTP ${response.status} ${text}`,
            )
        return response.status
    }
}

const newPassword = () => randomBytes(24).toString("base64url")
