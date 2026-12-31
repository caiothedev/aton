"use client"

import {
    Cable,
    ChevronDown,
    Info,
    Menu,
    X,
    type LucideIcon,
} from "lucide-react"
import Link from "next/link"
import { usePathname } from "next/navigation"
import { useRef, type PointerEvent } from "react"
import Logo from "@/_components/ui/Logo"
import { buttonClass, type Variant } from "@/_components/ui/common/Button.tsx"

interface Item {
    href: string
    label: string
    text: string
    icon: LucideIcon
}

const PLATFORM: Item[] = [
    {
        href: "/mcp",
        label: "MCP",
        text: "Model Context Protocol",
        icon: Cable,
    },
    {
        href: "/about",
        label: "Sobre",
        text: "Conheça o Aton",
        icon: Info,
    },
]

interface AccountLink {
    href: string
    label: string
    variant: Variant
}

/** Links de conta para a página aberta. */
function accountLinks(pathname: string, signedIn: boolean): AccountLink[] {
    // Quando a sessão acaba no meio do uso, o login abre sem recarregar o cabeçalho.
    const entering = pathname === "/auth/login" || pathname === "/auth/sign-up"
    if (!signedIn || entering)
        return [
            { href: "/auth/sign-up", label: "Criar conta", variant: "primary" },
            { href: "/auth/login", label: "Entrar", variant: "secondary" },
        ]
    // O painel já tem a conta e a saída.
    if (pathname === "/" || pathname.startsWith("/organizations/")) return []
    return [{ href: "/", label: "Abrir painel", variant: "primary" }]
}

export default function Header({ signedIn }: { signedIn: boolean }) {
    const pathname = usePathname()
    const account = accountLinks(pathname, signedIn)

    return (
        <header className="flex h-(--header-height) w-full items-center justify-center border-b border-border bg-bg px-4 md:sticky md:top-0 md:z-1 md:px-6 lg:px-8">
            <div className="flex w-full max-w-300 items-center justify-between gap-2">
                <div className="flex items-center gap-4">
                    <Link
                        href="/"
                        className="inline-flex min-h-9 items-center rounded-control text-[16px]/6 font-semibold text-ink no-underline pointer-coarse:min-h-11"
                    >
                        <Logo />
                    </Link>
                    <nav
                        aria-label="Aton"
                        className="flex items-center gap-1 whitespace-nowrap max-md:hidden"
                    >
                        <PlatformMenu pathname={pathname} />
                        <Link
                            href="/about"
                            aria-current={
                                pathname === "/about" ? "page" : undefined
                            }
                            className={`${buttonClass("quiet")} aria-[current]:bg-surface-strong`}
                        >
                            Sobre
                        </Link>
                    </nav>
                </div>
                <div className="flex gap-2 whitespace-nowrap max-md:hidden">
                    {account.map(({ href, label, variant }) => (
                        <Link
                            key={href}
                            href={href}
                            className={buttonClass(variant)}
                        >
                            {label}
                        </Link>
                    ))}
                </div>
                <MobileMenu pathname={pathname} account={account} />
            </div>
        </header>
    )
}

function MenuLink(props: {
    item: Item
    pathname: string
    onClick: () => void
}) {
    const { href, label, text, icon: Icon } = props.item
    return (
        <Link
            href={href}
            aria-current={props.pathname === href ? "page" : undefined}
            onClick={props.onClick}
            className="flex items-start gap-3 rounded-control p-2 no-underline transition-[background] duration-(--duration-fast) hover:bg-surface aria-[current]:bg-surface-strong"
        >
            <Icon
                size={20}
                strokeWidth={1.5}
                aria-hidden
                className="flex-none"
            />
            <span className="grid">
                <span className="text-label">{label}</span>
                <span className="text-caption text-text-secondary">{text}</span>
            </span>
        </Link>
    )
}

function MobileMenu(props: { pathname: string; account: AccountLink[] }) {
    const { pathname, account } = props
    const menu = useRef<HTMLDivElement>(null)
    const close = () => menu.current?.hidePopover()
    return (
        <div className="group md:hidden">
            <button
                type="button"
                popoverTarget="mobile-menu"
                aria-label="Menu"
                title="Menu"
                className={`${buttonClass("quiet")} -mr-3 [anchor-name:--mobile-menu]`}
            >
                <Menu
                    size={20}
                    strokeWidth={1.5}
                    aria-hidden
                    className="flex-none group-has-[:popover-open]:hidden"
                />
                <X
                    size={20}
                    strokeWidth={1.5}
                    aria-hidden
                    className="hidden flex-none group-has-[:popover-open]:block"
                />
            </button>
            <div
                ref={menu}
                id="mobile-menu"
                popover="auto"
                className="fade fixed inset-[calc(var(--header-height)+8px)_16px_auto] m-0 max-h-[calc(100dvh-var(--header-height)-24px)] w-auto overflow-auto rounded-panel border border-border bg-bg p-2 text-ink shadow-float [position-anchor:--mobile-menu] supports-[top:anchor(bottom)]:top-[calc(anchor(bottom)+13px)]"
            >
                <nav aria-label="Aton">
                    <ul className="grid gap-1">
                        {PLATFORM.map((item) => (
                            <li key={item.href}>
                                <MenuLink
                                    item={item}
                                    pathname={pathname}
                                    onClick={close}
                                />
                            </li>
                        ))}
                    </ul>
                </nav>
                {account.length > 0 && (
                    <div className="mt-2 grid gap-2 border-t border-border px-2 pt-4 pb-2">
                        {account.map(({ href, label, variant }) => (
                            <Link
                                key={href}
                                href={href}
                                onClick={close}
                                className={buttonClass(variant)}
                            >
                                {label}
                            </Link>
                        ))}
                    </div>
                )}
            </div>
        </div>
    )
}

const CLOSE_DELAY = 150

/**
 * Abre ao passar o mouse. No toque e no teclado, que não têm hover, o botão abre e
 * fecha; o popover já trata o Esc e o clique fora.
 */
function PlatformMenu({ pathname }: { pathname: string }) {
    const menu = useRef<HTMLDivElement>(null)
    const closing = useRef<number>(undefined)

    const enter = (event: PointerEvent) => {
        if (event.pointerType !== "mouse") return
        window.clearTimeout(closing.current)
        if (!menu.current?.matches(":popover-open")) menu.current?.showPopover()
    }
    const leave = (event: PointerEvent) => {
        if (event.pointerType !== "mouse") return
        window.clearTimeout(closing.current)
        closing.current = window.setTimeout(
            () => menu.current?.hidePopover(),
            CLOSE_DELAY,
        )
    }

    return (
        <div className="group" onPointerEnter={enter} onPointerLeave={leave}>
            <button
                type="button"
                popoverTarget="platform-menu"
                onClick={(event) => {
                    const { pointerType } =
                        event.nativeEvent as globalThis.PointerEvent
                    if (pointerType === "mouse") event.preventDefault()
                }}
                className={`${buttonClass("quiet")} [anchor-name:--platform] group-has-[:popover-open]:bg-surface-strong`}
            >
                Plataforma
                <ChevronDown
                    size={16}
                    strokeWidth={1.5}
                    aria-hidden
                    className="flex-none transition-transform duration-(--duration-base) ease-out group-has-[:popover-open]:rotate-180"
                />
            </button>
            <div
                ref={menu}
                id="platform-menu"
                popover="auto"
                className="fade fixed [position-anchor:--platform] inset-[calc(var(--header-height)+4px)_auto_auto_16px] m-0 w-128 max-w-160 max-w-[calc(100vw-32px)] rounded-panel border border-border bg-bg p-2 whitespace-normal text-ink shadow-float supports-[top:anchor(bottom)]:inset-[calc(anchor(bottom)+15px)_auto_auto_anchor(left)]"
            >
                <ul className="grid gap-1 pb-2">
                    {PLATFORM.map((item) => (
                        <li key={item.href}>
                            <MenuLink
                                item={item}
                                pathname={pathname}
                                onClick={() => menu.current?.hidePopover()}
                            />
                        </li>
                    ))}
                </ul>
                <div className="flex flex-row gap-2 items-center justify-between border-t border-border pt-2">
                    <p className="p-2">
                        Explore o melhor do{" "}
                        <span className="font-medium">nosso produto!</span>
                    </p>
                    <Link
                        href="/download"
                        className="flex flex-row gap-2 items-center no-underline rounded-control p-2 transition-[background] duration-(--duration-fast) hover:bg-surface aria-[current]:bg-surface-strong"
                    >
                        <svg
                            width="16"
                            height="16"
                            viewBox="0 0 24 24"
                            fill="none"
                            stroke="currentColor"
                            strokeWidth="2"
                            strokeLinecap="round"
                            strokeLinejoin="round"
                        >
                            <rect width="20" height="14" x="2" y="3" rx="2" />
                            <line x1="8" x2="16" y1="21" y2="21" />
                            <line x1="12" x2="12" y1="17" y2="21" />
                        </svg>
                        <p>
                            Baixe nossa{" "}
                            <span className="font-medium">versão de PC</span>
                        </p>
                    </Link>
                </div>
            </div>
        </div>
    )
}
