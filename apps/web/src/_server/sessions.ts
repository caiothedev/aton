import {
    createCipheriv,
    createDecipheriv,
    hkdfSync,
    randomBytes,
} from "node:crypto"

export interface Tokens {
    access: string
    /** Sessão na API: renova o access token e é encerrada ao sair. */
    session: string
    /** Em milissegundos. */
    expiresAt: number
}

interface Entry {
    tokens: Tokens | undefined
    renewing?: Promise<Tokens>
}

/** A API não aceita mais renovar: a pessoa precisa entrar de novo. */
export class SessionEnded extends Error {}

export const MAX_AGE_MS = 12 * 3_600_000
/** Renova um pouco antes, para o token não vencer no caminho até a API. */
const RENEW_BEFORE_MS = 30_000
const IV_BYTES = 12
const TAG_BYTES = 16

/**
 * Sessões do dashboard. Quem as guarda e controla os prazos é a API, no banco: o navegador
 * leva o token dela cifrado em um cookie, que só este servidor abre. A memória é só um
 * cache dos access tokens, então reiniciar ou ter várias instâncias não tira ninguém.
 */
export class SessionStore {
    #cache = new Map<string, Entry>()
    #renew: (session: string) => Promise<Tokens>
    #secret: () => string
    #key: Buffer | undefined
    #now: () => number

    constructor(
        renew: (session: string) => Promise<Tokens>,
        secret: () => string,
        now: () => number = Date.now,
    ) {
        this.#renew = renew
        this.#secret = secret
        this.#now = now
    }

    /** Valor do cookie. */
    create(tokens: Tokens): string {
        this.#store(tokens.session, { tokens })
        const iv = randomBytes(IV_BYTES)
        const cipher = createCipheriv("aes-256-gcm", this.#cipherKey(), iv)
        const text = Buffer.concat([
            cipher.update(tokens.session, "utf8"),
            cipher.final(),
        ])
        return Buffer.concat([iv, cipher.getAuthTag(), text]).toString(
            "base64url",
        )
    }

    /**
     * Access token válido, ou undefined quando não há mais sessão. Falhas da
     * API são lançadas, e a sessão continua para a próxima tentativa.
     */
    async accessToken(cookie: string | undefined): Promise<string | undefined> {
        const session = this.#open(cookie)
        if (!session) return undefined
        let entry = this.#cache.get(session)
        const { tokens } = entry ?? {}
        if (tokens && tokens.expiresAt - this.#now() >= RENEW_BEFORE_MS)
            return tokens.access
        if (!entry) {
            entry = { tokens: undefined }
            this.#store(session, entry)
        }
        const current = entry
        // Requisições simultâneas esperam a mesma renovação.
        current.renewing ??= this.#renew(session)
        const renewing = current.renewing
        try {
            current.tokens = await renewing
        } catch (error) {
            if (!(error instanceof SessionEnded)) throw error
            this.#drop(session, current)
            return undefined
        } finally {
            if (current.renewing === renewing) delete current.renewing
        }
        // Pode ter saído enquanto o token era renovado.
        return this.#cache.get(session) === current
            ? current.tokens.access
            : undefined
    }

    /**
     * Se o navegador tem uma sessão, sem consultar a API. Uma que acabou por lá ainda
     * parece aberta até a próxima página que precise dela.
     */
    has(cookie: string | undefined): boolean {
        return this.#open(cookie) !== undefined
    }

    /** O token da sessão na API. Não deve sair do servidor. */
    peek(cookie: string | undefined): string | undefined {
        return this.#open(cookie)
    }

    /** O próximo access token vem da API: os dados da pessoa podem ter mudado. */
    refresh(cookie: string | undefined) {
        const session = this.#open(cookie)
        if (session) this.#cache.delete(session)
    }

    /** Esquece a sessão e devolve o token dela, para encerrá-la na API. */
    end(cookie: string | undefined): string | undefined {
        const session = this.#open(cookie)
        if (session) this.#cache.delete(session)
        return session
    }

    #store(session: string, entry: Entry) {
        const now = this.#now()
        for (const [other, { tokens, renewing }] of this.#cache)
            if (!renewing && (tokens?.expiresAt ?? 0) <= now)
                this.#cache.delete(other)
        this.#cache.set(session, entry)
    }

    #drop(session: string, entry: Entry) {
        if (this.#cache.get(session) === entry) this.#cache.delete(session)
    }

    #cipherKey() {
        return (this.#key ??= Buffer.from(
            hkdfSync("sha256", this.#secret(), "", "aton-web-session", 32),
        ))
    }

    /** undefined para um cookie ausente, alterado ou cifrado com outro segredo. */
    #open(cookie: string | undefined): string | undefined {
        const sealed = Buffer.from(cookie ?? "", "base64url")
        if (sealed.length <= IV_BYTES + TAG_BYTES) return undefined
        try {
            const decipher = createDecipheriv(
                "aes-256-gcm",
                this.#cipherKey(),
                sealed.subarray(0, IV_BYTES),
            )
            decipher.setAuthTag(sealed.subarray(IV_BYTES, IV_BYTES + TAG_BYTES))
            return Buffer.concat([
                decipher.update(sealed.subarray(IV_BYTES + TAG_BYTES)),
                decipher.final(),
            ]).toString("utf8")
        } catch {
            return undefined
        }
    }
}
