import { randomBytes } from "node:crypto"

export interface Tokens {
    access: string
    refresh: string | undefined
    /** Identifica a sessão no provedor na hora de sair. */
    id: string | undefined
    /** Em milissegundos. */
    expiresAt: number
}

interface Session {
    tokens: Tokens
    createdAt: number
    usedAt: number
    renewing?: Promise<void>
}

/** O provedor não aceita mais renovar: a pessoa precisa entrar de novo. */
export class SessionEnded extends Error {}

const HOUR_MS = 3_600_000
export const MAX_AGE_MS = 12 * HOUR_MS
const MAX_IDLE_MS = HOUR_MS
/** Renova um pouco antes, para o token não vencer no caminho até a API. */
const RENEW_BEFORE_MS = 30_000

/**
 * Sessões na memória deste processo. O navegador só recebe um identificador
 * aleatório; os tokens nunca saem do servidor.
 */
export class SessionStore {
    #sessions = new Map<string, Session>()
    #renew: (refresh: string) => Promise<Tokens>
    #now: () => number

    constructor(
        renew: (refresh: string) => Promise<Tokens>,
        now: () => number = Date.now,
    ) {
        this.#renew = renew
        this.#now = now
    }

    create(tokens: Tokens): string {
        for (const [id, session] of this.#sessions)
            if (this.#expired(session)) this.#sessions.delete(id)
        const id = randomBytes(32).toString("base64url")
        const now = this.#now()
        this.#sessions.set(id, { tokens, createdAt: now, usedAt: now })
        return id
    }

    /**
     * Access token válido, ou undefined quando não há mais sessão. Falhas do
     * provedor são lançadas, e a sessão continua para a próxima tentativa.
     */
    async accessToken(id: string | undefined): Promise<string | undefined> {
        const session = id && this.#sessions.get(id)
        if (!id || !session) return undefined
        if (this.#expired(session)) {
            this.#sessions.delete(id)
            return undefined
        }
        session.usedAt = this.#now()
        if (session.tokens.expiresAt - this.#now() < RENEW_BEFORE_MS) {
            // Requisições simultâneas esperam a mesma renovação.
            session.renewing ??= this.#replace(session).finally(
                () => (session.renewing = undefined),
            )
            try {
                await session.renewing
            } catch (error) {
                if (!(error instanceof SessionEnded)) throw error
                this.#sessions.delete(id)
                return undefined
            }
        }
        // Pode ter saído enquanto o token era renovado.
        return this.#sessions.has(id) ? session.tokens.access : undefined
    }

    /** Encerra a sessão e devolve os tokens que ela tinha. */
    end(id: string | undefined): Tokens | undefined {
        const session = id && this.#sessions.get(id)
        if (!id || !session) return undefined
        this.#sessions.delete(id)
        return session.tokens
    }

    async #replace(session: Session) {
        const { refresh, id } = session.tokens
        if (!refresh) throw new SessionEnded()
        const renewed = await this.#renew(refresh)
        session.tokens = {
            ...renewed,
            // O provedor pode não devolver os que continuam valendo.
            refresh: renewed.refresh ?? refresh,
            id: renewed.id ?? id,
        }
    }

    #expired({ createdAt, usedAt }: Session) {
        const now = this.#now()
        return now - createdAt > MAX_AGE_MS || now - usedAt > MAX_IDLE_MS
    }
}
