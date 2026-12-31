import { existsSync, readFileSync, writeFileSync } from "node:fs"
import { setTimeout as sleep } from "node:timers/promises"

const USERNAME = /^[a-z0-9][a-z0-9_-]{0,63}(\/[a-z0-9][a-z0-9_-]{0,63}){2}$/

/** O tipo sai do começo do ID, a convenção dos cenários do simulador. */
const TYPES = {
    battery: "BATTERY_SYSTEM",
    grid: "GRID_CONNECTION",
    inverter: "SOLAR_INVERTER",
    load: "ENERGY_LOAD",
    meter: "SMART_METER",
    solar: "SOLAR_ARRAY",
}

/** @param {string} username */
function parse(username) {
    if (!USERNAME.test(username))
        throw new Error(`${username}: use o formato organization/site/asset`)
    const [organization = "", site = "", asset = ""] = username.split("/")
    return {
        username,
        organization,
        site,
        asset,
        sitePath: `/organizations/${organization}/sites/${site}`,
        path: `/organizations/${organization}/sites/${site}/assets/${asset}`,
    }
}

/**
 * Cadastra equipamentos pela API, para o simulador e os testes. A plataforma guarda
 * só o hash das senhas; o arquivo local guarda as senhas, e `null` marca um
 * equipamento revogado.
 */
export class DeviceRegistry {
    #file
    #api
    #token

    /** @param {{ file: string, api: string, token: () => Promise<string> }} options */
    constructor({ file, api, token }) {
        this.#file = file
        this.#api = api
        this.#token = token
    }

    /** @returns {Record<string, string | null>} */
    read() {
        return existsSync(this.#file)
            ? JSON.parse(readFileSync(this.#file, "utf8"))
            : {}
    }

    /**
     * Garante que os equipamentos existam, com a organização e a instalação deles, e
     * devolve as senhas.
     * @param {string[]} usernames
     * @returns {Promise<Record<string, string>>}
     */
    async provision(usernames) {
        const devices = usernames.map(parse)
        const known = this.read()
        for (const { username } of devices)
            if (known[username] === null) throw revoked(username)

        for (const id of new Set(devices.map((d) => d.organization)))
            await this.#ensureOrganization(id)
        for (const path of new Set(devices.map((d) => d.sitePath))) {
            const [, , organization, , id] = path.split("/")
            await this.#ensure(path, `/organizations/${organization}/sites`, {
                id,
                name: id,
                timezone: "America/Sao_Paulo",
            })
        }

        /** @type {Record<string, string>} */
        const credentials = {}
        const pending = [...devices]
        const worker = async () => {
            for (let next = pending.pop(); next; next = pending.pop())
                credentials[next.username] = await this.#ensureDevice(
                    next,
                    known[next.username],
                )
        }
        await Promise.all(Array.from({ length: 8 }, worker))
        return credentials
    }

    /**
     * Troca a senha e derruba a conexão aberta com a anterior.
     * @param {string} username
     * @returns {Promise<string>}
     */
    async rotate(username) {
        const { path } = parse(username)
        const { body } = await this.#request("PUT", `${path}/credential`)
        this.#save({ [username]: body.password })
        requireDisconnected(username, body.disconnected)
        return body.password
    }

    /**
     * Remove o acesso e derruba a conexão.
     * @param {string} username
     */
    async revoke(username) {
        const { path } = parse(username)
        const { body } = await this.#request("DELETE", `${path}/credential`)
        this.#save({ [username]: null })
        requireDisconnected(username, body.disconnected)
    }

    /** @param {Record<string, string | null>} changes */
    #save(changes) {
        const content = { ...this.read(), ...changes }
        writeFileSync(this.#file, JSON.stringify(content, null, 2) + "\n", {
            mode: 0o600,
        })
    }

    /** @param {string} id */
    async #ensureOrganization(id) {
        const path = `/organizations/${id}`
        if ((await this.#request("GET", path, undefined, [404])).status === 200)
            return
        const created = await this.#request(
            "POST",
            "/organizations",
            { id, name: id },
            [409],
        )
        // Outra chamada pode ter acabado de criar.
        if (
            created.status === 409 &&
            (await this.#request("GET", path, undefined, [404])).status === 404
        )
            throw new Error(
                `${id} já existe, e você não é membro. Se ela veio de dados antigos, assuma com: npm run organization:adopt ${id}`,
            )
    }

    /** @param {string} path @param {string} collection @param {object} body */
    async #ensure(path, collection, body) {
        const found = await this.#request("GET", path, undefined, [404])
        if (found.status === 200) return found.body
        const created = await this.#request("POST", collection, body, [409])
        return created.status === 409
            ? (await this.#request("GET", path)).body
            : created.body
    }

    /**
     * @param {ReturnType<typeof parse>} device
     * @param {string | null | undefined} password
     */
    async #ensureDevice({ username, asset, sitePath, path }, password) {
        const prefix = /** @type {keyof typeof TYPES} */ (
            asset.split(/[_-]/)[0]
        )
        const type = TYPES[prefix]
        if (!type)
            throw new Error(
                `${username}: comece o ID do equipamento com ${Object.keys(TYPES).join(", ")}`,
            )
        const { credential } = await this.#ensure(path, `${sitePath}/assets`, {
            id: asset,
            type,
            name: asset,
        })
        if (credential.status === "revoked") throw revoked(username)
        if (credential.status === "active" && password) return password
        return this.rotate(username)
    }

    /**
     * @param {string} method
     * @param {string} path
     * @param {object} [body]
     * @param {number[]} [tolerated]
     * @returns {Promise<{ status: number, body: any }>}
     */
    async #request(method, path, body, tolerated = []) {
        const send = async () =>
            fetch(this.#api + path, {
                method,
                headers: {
                    authorization: `Bearer ${await this.#token()}`,
                    ...(body && { "content-type": "application/json" }),
                },
                body: body && JSON.stringify(body),
            })
        let response = await send()
        // Um cadastro grande passa do limite de requisições por minuto.
        while (response.status === 429) {
            await response.body?.cancel()
            await sleep(
                1_000 * Number(response.headers.get("retry-after") ?? 1),
            )
            response = await send()
        }
        const text = await response.text()
        if (!response.ok && !tolerated.includes(response.status))
            throw new Error(
                `API: ${method} ${path}: HTTP ${response.status} ${text}`,
            )
        return { status: response.status, body: text && JSON.parse(text) }
    }
}

/** @param {string} username */
const revoked = (username) =>
    new Error(
        `${username} foi revogado; reative com: npm run devices rotate ${username}`,
    )

/** @param {string} username @param {boolean} disconnected */
function requireDisconnected(username, disconnected) {
    if (!disconnected)
        throw new Error(
            `${username}: a credencial mudou, mas o EMQX não confirmou a queda da conexão aberta; repita o comando`,
        )
}
