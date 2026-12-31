import { createHash, timingSafeEqual } from "node:crypto"
import type { FastifyRequest } from "fastify"

const digest = (value: string) => createHash("sha256").update(value).digest()

/**
 * Endereço de quem fez a requisição. O dashboard fala com a API por todos os usuários
 * dele: com o segredo compartilhado, informa o de cada um. De qualquer outro, o
 * cabeçalho é ignorado, porque bastaria inventá-lo para escapar dos limites.
 */
export function clientAddress(proxySecret: string) {
    const expected = digest(proxySecret)
    return ({ headers, ip }: FastifyRequest): string => {
        const secret = headers["x-aton-proxy-secret"]
        const address = headers["x-aton-client-ip"]
        return typeof secret === "string" &&
            typeof address === "string" &&
            address !== "" &&
            timingSafeEqual(digest(secret), expected)
            ? address
            : ip
    }
}
