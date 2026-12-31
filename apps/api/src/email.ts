import { randomUUID } from "node:crypto"
import { setTimeout as sleep } from "node:timers/promises"
import { ApiError } from "./errors.ts"

export interface Email {
    to: string
    subject: string
    text: string
    html: string
}

/** Entrega um e-mail ou falha com 503. */
export type SendEmail = (email: Email) => Promise<void>

const ATTEMPTS = 3
const TIMEOUT_MS = 5_000

const unavailable = () =>
    new ApiError(
        503,
        "email_unavailable",
        "Não foi possível enviar o e-mail; tente novamente em alguns minutos",
    )

/** Envio pela API da Resend. */
export function resend(options: {
    apiKey: string
    from: string
    url?: string
    onFailure: (error: Error) => void
    wait?: (ms: number) => Promise<unknown>
}): SendEmail {
    const { apiKey, from, onFailure, wait = sleep } = options
    const url = options.url ?? "https://api.resend.com/emails"
    return async ({ to, subject, text, html }) => {
        // A mesma chave em todas as tentativas: repetir não entrega duas vezes.
        const key = randomUUID()
        for (let attempt = 1; ; attempt++) {
            let failure: Error
            let final = false
            try {
                const response = await fetch(url, {
                    method: "POST",
                    headers: {
                        authorization: `Bearer ${apiKey}`,
                        "content-type": "application/json",
                        "idempotency-key": key,
                    },
                    body: JSON.stringify({
                        from,
                        to: [to],
                        subject,
                        text,
                        html,
                    }),
                    signal: AbortSignal.timeout(TIMEOUT_MS),
                })
                if (response.ok) return
                const { name = "", message = "" } = (await response
                    .json()
                    .catch(() => ({}))) as { name?: string; message?: string }
                failure = new Error(
                    `Resend: HTTP ${response.status} ${name} ${message}`,
                )
                // Chave errada ou domínio não verificado não se resolvem repetindo.
                final = response.status < 500 && response.status !== 429
            } catch (error) {
                failure = error as Error
            }
            if (final || attempt >= ATTEMPTS) {
                onFailure(failure)
                throw unavailable()
            }
            await wait(500 * 2 ** (attempt - 1))
        }
    }
}

/** Sem uma chave da Resend, só no ambiente local: o e-mail vai para o log. */
export const logged =
    (log: (email: Omit<Email, "html">) => void): SendEmail =>
    async ({ to, subject, text }) =>
        log({ to, subject, text })

const escape = (text: string) =>
    text.replace(/[&<>"']/g, (character) => `&#${character.codePointAt(0)};`)
/** Nomes vêm de usuários: uma quebra de linha no assunto criaria outro cabeçalho. */
const oneLine = (text: string) => text.replace(/\s+/g, " ").trim()

function compose(options: {
    to: string
    subject: string
    paragraphs: string[]
    action: string
    url: string
    note: string
}): Email {
    const { to, subject, paragraphs, action, url, note } = options
    const html = paragraphs.map((text) => `<p>${escape(text)}</p>`).join("")
    return {
        to,
        subject: oneLine(subject),
        text: [...paragraphs, `${action}: ${url}`, note].join("\n\n"),
        html: `<div style="font-family:system-ui,sans-serif;font-size:16px;line-height:1.5;color:#171717;max-width:480px">${html}<p><a href="${escape(url)}" style="display:inline-block;padding:10px 16px;border-radius:6px;background:#171717;color:#ffffff;text-decoration:none">${escape(action)}</a></p><p style="font-size:14px;color:#525252">${escape(note)}</p><p style="font-size:14px;color:#525252">Se o botão não funcionar, copie este endereço: ${escape(url)}</p></div>`,
    }
}

const link = (webUrl: string, path: string, token: string) => {
    const url = new URL(path, webUrl)
    url.searchParams.set("token", token)
    return url.href
}

/** Os e-mails que a plataforma envia. */
export const emails = (webUrl: string) => ({
    verification: (to: string, token: string) =>
        compose({
            to,
            subject: "Confirme o seu e-mail no Aton",
            paragraphs: ["Confirme que este endereço é seu para usar o Aton."],
            action: "Confirmar e-mail",
            url: link(webUrl, "/auth/verify", token),
            note: "O link vale por 24 horas. Se você não criou uma conta, ignore este e-mail.",
        }),
    passwordReset: (to: string, token: string) =>
        compose({
            to,
            subject: "Crie uma nova senha no Aton",
            paragraphs: [
                "Recebemos um pedido para trocar a senha da sua conta.",
            ],
            action: "Criar nova senha",
            url: link(webUrl, "/auth/reset", token),
            note: "O link vale por 1 hora e só funciona uma vez. Se não foi você, ignore este e-mail: a senha atual continua valendo.",
        }),
    invitation: (
        to: string,
        token: string,
        invitation: { organization: string; inviter: string; role: string },
    ) =>
        compose({
            to,
            subject: `Convite para ${invitation.organization} no Aton`,
            paragraphs: [
                `${invitation.inviter} convidou você para participar de ${invitation.organization} no Aton, como ${invitation.role}.`,
            ],
            action: "Ver convite",
            url: link(webUrl, "/invitations", token),
            note: "O convite vale por 7 dias. Entre ou crie a conta com este mesmo e-mail. Se você não conhece quem enviou, ignore.",
        }),
})
