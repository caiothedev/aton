import type { Alert, AssetState } from "@aton/api/schemas"

/** A parte do EventSource usada aqui. */
export interface Source {
    readyState: number
    addEventListener(
        type: string,
        listener: (event: { data?: string }) => void,
    ): void
    close(): void
}

export interface Snapshot {
    states: AssetState[]
    /** undefined até o primeiro retrato completo chegar. */
    alerts: Alert[] | undefined
    /** `lost` só depois de uma tolerância: a conexão é renovada a cada 5 minutos. */
    connection: "connecting" | "live" | "lost"
    /** Quando chegou a última notícia do servidor, no relógio dele. */
    heardAt: number
}

const CLOSED = 2
/** O servidor manda algo a cada 10 segundos, mesmo sem mudança. */
const SILENCE_MS = 25_000
const GRACE_MS = 5_000
const RETRY_MS = [1_000, 2_000, 5_000, 10_000]

const byId = <Item>(items: Item[], id: (item: Item) => string) =>
    new Map(items.map((item) => [id(item), item]))
const alertId = (alert: Alert) => alert.id

/**
 * Estado e alertas de uma instalação, mantidos pelo tempo real. Toda conexão começa
 * com um retrato completo, que substitui o anterior de uma vez: o que mudou durante uma
 * queda não fica para trás.
 */
export class SiteFeed {
    #connect: () => Source
    #refused: () => Promise<boolean>
    #now: () => number
    #listeners = new Set<() => void>()
    #snapshot: Snapshot
    #source: Source | undefined
    #failures = 0
    #silence: ReturnType<typeof setTimeout> | undefined
    #grace: ReturnType<typeof setTimeout> | undefined
    #retry: ReturnType<typeof setTimeout> | undefined

    constructor(options: {
        states: AssetState[]
        connect: () => Source
        /**
         * Chamada quando o servidor recusa a conexão. Devolve true se não adianta
         * insistir, como ao perder o acesso.
         */
        refused: () => Promise<boolean>
        /** Relógio do servidor, em milissegundos. */
        now: () => number
    }) {
        this.#connect = options.connect
        this.#refused = options.refused
        this.#now = options.now
        this.#snapshot = {
            states: options.states,
            alerts: undefined,
            connection: "connecting",
            heardAt: options.now(),
        }
    }

    // Funções de seta porque o React as recebe soltas.
    subscribe = (listener: () => void) => {
        this.#listeners.add(listener)
        return () => void this.#listeners.delete(listener)
    }
    snapshot = () => this.#snapshot

    start() {
        this.stop()
        this.#waitBeforeLost()
        this.#open()
    }

    stop() {
        clearTimeout(this.#silence)
        clearTimeout(this.#grace)
        clearTimeout(this.#retry)
        this.#grace = undefined
        this.#source?.close()
        this.#source = undefined
    }

    /** Aplica antes da confirmação do tempo real, como ao reconhecer um alerta. */
    putAlert(alert: Alert) {
        const { alerts } = this.#snapshot
        if (!alerts) return
        const known = byId(alerts, alertId)
        this.#set({ alerts: [...known.set(alert.id, alert).values()] })
    }

    #open() {
        const source = this.#connect()
        this.#source = source
        let states = new Map<string, AssetState>()
        let alerts = new Map<string, Alert>()
        let complete = false

        const on = (type: string, handle: (data: string) => void) =>
            source.addEventListener(type, ({ data = "" }) => {
                // Uma conexão já trocada por outra não fala mais.
                if (this.#source === source) handle(data)
            })
        const heard = (changes: Partial<Snapshot> = {}) => {
            this.#watchSilence()
            if (complete) this.#set({ ...changes, heardAt: this.#now() })
        }
        // O EventSource reconecta sozinho, no mesmo objeto.
        on("open", () => {
            states = new Map()
            alerts = new Map()
            complete = false
            this.#watchSilence()
        })
        on("state", (data) => {
            const state = JSON.parse(data) as AssetState
            states.set(state.asset_id, state)
            heard({ states: [...states.values()] })
        })
        on("alert", (data) => {
            const alert = JSON.parse(data) as Alert
            alerts.set(alert.id, alert)
            heard({ alerts: [...alerts.values()] })
        })
        on("ready", () => {
            complete = true
            this.#failures = 0
            clearTimeout(this.#grace)
            this.#grace = undefined
            heard({
                states: [...states.values()],
                alerts: [...alerts.values()],
                connection: "live",
            })
        })
        on("ping", () => heard())
        on("error", () => {
            clearTimeout(this.#silence)
            this.#waitBeforeLost()
            if (source.readyState === CLOSED) void this.#handleRefusal(source)
        })
    }

    async #handleRefusal(source: Source) {
        const final = await this.#refused().catch(() => false)
        if (this.#source !== source || final) return
        this.#reopenLater()
    }

    #reopenLater() {
        const delay = RETRY_MS[Math.min(this.#failures++, RETRY_MS.length - 1)]
        clearTimeout(this.#retry)
        this.#retry = setTimeout(() => this.#open(), delay)
    }

    /** Uma rede que some não avisa: sem notícia por um tempo, abre outra conexão. */
    #watchSilence() {
        clearTimeout(this.#silence)
        this.#silence = setTimeout(() => {
            this.#source?.close()
            this.#source = undefined
            this.#waitBeforeLost()
            this.#reopenLater()
        }, SILENCE_MS)
    }

    #waitBeforeLost() {
        this.#grace ??= setTimeout(
            () => this.#set({ connection: "lost" }),
            GRACE_MS,
        )
    }

    #set(changes: Partial<Snapshot>) {
        this.#snapshot = { ...this.#snapshot, ...changes }
        for (const listener of this.#listeners) listener()
    }
}
