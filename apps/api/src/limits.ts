import { createHmac } from "node:crypto"
import type pg from "pg"
import { ApiError } from "./errors.ts"

export const tooMany = (retryAfterSeconds: number) =>
    new ApiError(
        429,
        "too_many_attempts",
        `Muitas tentativas; tente de novo em ${waitText(retryAfterSeconds)}`,
        retryAfterSeconds,
    )

const waitText = (seconds: number) => {
    const minutes = Math.ceil(seconds / 60)
    return minutes <= 1 ? "1 minuto" : `${minutes} minutos`
}

/** Contagens que valem para todas as instâncias da API. */
export interface Limits {
    /** Conta antes de tentar, para tentativas simultâneas não passarem do limite. */
    take(key: string, limit: number, windowSeconds: number): Promise<void>
    /** Desfaz uma contagem. */
    giveBack(key: string): Promise<void>
    forget(key: string): Promise<void>
    /** Lembra de algo por um tempo. */
    remember(key: string, seconds: number): Promise<void>
    knows(key: string): Promise<boolean>
}

/** `secret` transforma as chaves, que têm e-mails e endereços, em códigos sem volta. */
export function sharedLimits(pool: pg.Pool, secret: string): Limits {
    const hash = (key: string) =>
        createHmac("sha256", secret).update(key).digest("base64url")
    return {
        async take(key, limit, windowSeconds) {
            const { rows } = await pool.query<{ count: number; wait: number }>(
                `INSERT INTO rate_limits AS r (key, count, expires_at)
                VALUES ($1, 1, now() + make_interval(secs => $2))
                ON CONFLICT (key) DO UPDATE SET
                    count = CASE WHEN r.expires_at <= now() THEN 1 ELSE least(r.count, $3) + 1 END,
                    expires_at = CASE WHEN r.expires_at <= now() THEN excluded.expires_at ELSE r.expires_at END
                RETURNING count, ceil(extract(epoch FROM expires_at - now()))::integer AS wait`,
                [hash(key), windowSeconds, limit],
            )
            const { count, wait } = rows[0]!
            if (count > limit) throw tooMany(wait)
        },
        async giveBack(key) {
            await pool.query(
                "UPDATE rate_limits SET count = greatest(count - 1, 0) WHERE key = $1",
                [hash(key)],
            )
        },
        async forget(key) {
            await pool.query("DELETE FROM rate_limits WHERE key = $1", [
                hash(key),
            ])
        },
        async remember(key, seconds) {
            await pool.query(
                `INSERT INTO rate_limits (key, count, expires_at)
                VALUES ($1, 0, now() + make_interval(secs => $2))
                ON CONFLICT (key) DO UPDATE SET expires_at = excluded.expires_at`,
                [hash(key), seconds],
            )
        },
        async knows(key) {
            const { rowCount } = await pool.query(
                "SELECT 1 FROM rate_limits WHERE key = $1 AND expires_at > now()",
                [hash(key)],
            )
            return rowCount === 1
        },
    }
}

/**
 * Limite por janela na memória desta instância. Serve para o uso geral, em que uma ida ao
 * banco por requisição custaria mais que a precisão que daria.
 */
export class LocalLimit {
    #entries = new Map<string, { count: number; until: number }>()
    #limit: number
    #windowMs: number
    #now: () => number
    #sweepAt = 0

    constructor(limit: number, windowMs: number, now: () => number = Date.now) {
        this.#limit = limit
        this.#windowMs = windowMs
        this.#now = now
    }

    #current(key: string) {
        const now = this.#now()
        if (now >= this.#sweepAt) {
            this.#sweepAt = now + this.#windowMs
            for (const [other, { until }] of this.#entries)
                if (until <= now) this.#entries.delete(other)
        }
        const entry = this.#entries.get(key)
        return entry && entry.until > now
            ? entry
            : { count: 0, until: now + this.#windowMs }
    }

    /** Falha se o limite já foi atingido, sem contar. */
    check(key: string) {
        const { count, until } = this.#current(key)
        if (count >= this.#limit)
            throw new ApiError(
                429,
                "rate_limited",
                "Requisições demais; espere um pouco e tente de novo",
                Math.ceil((until - this.#now()) / 1000),
            )
    }

    count(key: string) {
        const entry = this.#current(key)
        entry.count++
        this.#entries.set(key, entry)
    }
}
