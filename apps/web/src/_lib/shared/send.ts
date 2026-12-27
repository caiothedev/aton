/** Falha com uma mensagem que pode ir para a tela. */
export class SendError extends Error {
    readonly status: number

    constructor(status: number, message: string) {
        super(message)
        this.status = status
    }
}

const UNREACHABLE = "Não foi possível falar com o servidor. Tente novamente."

/** Escreve na API em nome da pessoa. As mensagens de erro dela já são em português. */
export async function send<Result = void>(
    method: "POST" | "PUT" | "PATCH" | "DELETE",
    path: string,
    body?: object,
): Promise<Result> {
    let response: Response
    try {
        response = await fetch(`/api/v1${path}`, {
            method,
            ...(body && {
                headers: { "content-type": "application/json" },
                body: JSON.stringify(body),
            }),
        })
    } catch {
        throw new SendError(0, UNREACHABLE)
    }
    if (response.ok)
        return (
            response.status === 204 ? undefined : await response.json()
        ) as Result
    // Sem sessão, recarregar leva ao login e volta a esta página.
    if (response.status === 401) location.reload()
    const failure = (await response.json().catch(() => null)) as {
        error?: { code?: string; message?: string }
    } | null
    const { code, message } = failure?.error ?? {}
    // Esta mensagem descreve o esquema, em inglês; o formulário já evita quase todas.
    throw new SendError(
        response.status,
        code === "invalid_request" || !message
            ? "O servidor não aceitou os dados. Confira os campos e tente novamente."
            : message,
    )
}
