"use client"

import type { Me, Organization, Site } from "@aton/api/schemas"
import {
    BatteryMedium,
    Bell,
    Building2,
    CalendarClock,
    ChartColumn,
    ChevronsUpDown,
    Cpu,
    Ellipsis,
    HeartPulse,
    LayoutDashboard,
    LogOut,
    MapPin,
    Plug,
    Sun,
    UtilityPole,
    type LucideIcon,
} from "lucide-react"
import Link from "next/link"
import { useParams, usePathname, useSearchParams } from "next/navigation"
import { useRef, useState, type ReactNode } from "react"
import styles from "./Shell.module.css"

interface Item {
    href: string
    label: string
    icon: LucideIcon
    /** Fica na barra inferior; nas telas compactas, o resto vai para "Mais". */
    primary?: boolean
    /** Mostra um período, mantido ao passar de uma página de energia à outra. */
    period?: boolean
}

interface Group {
    name: string
    items: Item[]
}

const icon = { size: 20, strokeWidth: 1.5, "aria-hidden": true } as const

/** Navegação, seleção de instalação e conta em volta de todas as páginas. */
export function Shell(props: {
    me: Me
    organization: Organization
    organizations: Organization[]
    sites: Site[]
    children: ReactNode
}) {
    const { me, organization, organizations, sites } = props
    const base = `/organizations/${organization.id}`
    const { site_id } = useParams<{ site_id?: string }>()
    // As páginas da organização não têm instalação no endereço; a navegação volta
    // para a última que estava aberta.
    const [last, setLast] = useState(site_id)
    if (site_id && site_id !== last) setLast(site_id)
    const site = sites.find(({ id }) => id === last) ?? sites[0]
    const sitePath = site && `${base}/sites/${site.id}`

    const groups: Group[] = [
        {
            name: "Operação",
            items: sitePath
                ? [
                      {
                          href: sitePath,
                          label: "Visão geral",
                          icon: LayoutDashboard,
                          primary: true,
                      },
                      {
                          href: `${sitePath}/alerts`,
                          label: "Alertas",
                          icon: Bell,
                          primary: true,
                      },
                      {
                          href: `${sitePath}/plans`,
                          label: "Planos",
                          icon: CalendarClock,
                          primary: true,
                      },
                  ]
                : [],
        },
        {
            name: "Energia",
            items: sitePath
                ? [
                      {
                          href: `${sitePath}/solar`,
                          label: "Geração solar",
                          icon: Sun,
                          period: true,
                      },
                      {
                          href: `${sitePath}/battery`,
                          label: "Bateria",
                          icon: BatteryMedium,
                          primary: true,
                          period: true,
                      },
                      {
                          href: `${sitePath}/consumption`,
                          label: "Consumo",
                          icon: Plug,
                          period: true,
                      },
                      {
                          href: `${sitePath}/grid`,
                          label: "Rede elétrica",
                          icon: UtilityPole,
                          period: true,
                      },
                      {
                          href: `${sitePath}/history`,
                          label: "Histórico",
                          icon: ChartColumn,
                          period: true,
                      },
                  ]
                : [],
        },
        {
            name: "Sistema",
            items: [
                ...(sitePath
                    ? [
                          {
                              href: `${sitePath}/assets`,
                              label: "Equipamentos",
                              icon: Cpu,
                          },
                      ]
                    : []),
                {
                    href: `${base}/health`,
                    label: "Saúde do sistema",
                    icon: HeartPulse,
                },
                {
                    href: `${base}/settings`,
                    label: "Organização",
                    icon: Building2,
                },
            ],
        },
    ]

    return (
        <div className={styles.shell}>
            <a href="#content" className={styles.skip}>
                Ir para o conteúdo
            </a>
            <div className={styles.sidebar}>
                <SitePicker
                    organization={organization}
                    organizations={organizations}
                    sites={sites}
                    site={site}
                />
                <Navigation groups={groups} />
                <CompactNavigation groups={groups} />
                <form
                    className={styles.account}
                    action="/auth/logout"
                    method="post"
                >
                    <span className={styles.person}>
                        {me.name ?? me.email ?? "Conta"}
                    </span>
                    <button className={styles.leave}>
                        <LogOut {...icon} />
                        <span>Sair</span>
                    </button>
                </form>
            </div>
            <main id="content" className={styles.main} tabIndex={-1}>
                {props.children}
            </main>
        </div>
    )
}

/** "page" na própria página e "true" nas que ficam abaixo dela, como um equipamento. */
function isInside(pathname: string, href: string) {
    if (pathname === href) return "page"
    // Toda página da instalação está abaixo da Visão geral.
    const nested = /\/(assets|settings)$/.test(href)
    return nested && pathname.startsWith(`${href}/`) ? "true" : undefined
}

function NavLink(props: { item: Item; onClick?: () => void }) {
    const { href, label, icon: Icon, period } = props.item
    const pathname = usePathname()
    const search = useSearchParams()
    const kept = new URLSearchParams()
    if (period)
        for (const name of ["period", "date"]) {
            const value = search.get(name)
            if (value) kept.set(name, value)
        }
    return (
        <Link
            href={kept.size > 0 ? `${href}?${kept}` : href}
            className={styles.link}
            aria-current={isInside(pathname, href)}
            onClick={props.onClick}
        >
            <Icon {...icon} />
            <span>{label}</span>
        </Link>
    )
}

function Navigation({ groups }: { groups: Group[] }) {
    return (
        <nav className={styles.nav} aria-label="Principal">
            <ul>
                {groups.map(({ name, items }) =>
                    items.length === 0 ? null : (
                        <li key={name}>
                            <h2 className={styles.heading}>{name}</h2>
                            <ul>
                                {items.map((item) => (
                                    <li key={item.href}>
                                        <NavLink item={item} />
                                    </li>
                                ))}
                            </ul>
                        </li>
                    ),
                )}
            </ul>
        </nav>
    )
}

/** Barra inferior: os destinos principais e, em "Mais", os outros. */
function CompactNavigation({ groups }: { groups: Group[] }) {
    const pathname = usePathname()
    const menu = useRef<HTMLDivElement>(null)
    const items = groups.flatMap(({ items }) => items)
    const others = items.filter(({ primary }) => !primary)
    const inside = others.some(({ href }) => isInside(pathname, href))
    return (
        <nav className={styles.bar} aria-label="Principal">
            <ul>
                {items
                    .filter(({ primary }) => primary)
                    .map((item) => (
                        <li key={item.href}>
                            <NavLink item={item} />
                        </li>
                    ))}
                <li>
                    <button
                        type="button"
                        className={styles.link}
                        popoverTarget="more-pages"
                        // A página aberta está nesta lista.
                        aria-current={inside ? "true" : undefined}
                    >
                        <Ellipsis {...icon} />
                        <span>Mais</span>
                    </button>
                </li>
            </ul>
            <div
                ref={menu}
                id="more-pages"
                popover="auto"
                className={`${styles.more} fade`}
            >
                <ul>
                    {others.map((item) => (
                        <li key={item.href}>
                            <NavLink
                                item={item}
                                onClick={() => menu.current?.hidePopover()}
                            />
                        </li>
                    ))}
                </ul>
            </div>
        </nav>
    )
}

function SitePicker(props: {
    organization: Organization
    organizations: Organization[]
    sites: Site[]
    site: Site | undefined
}) {
    const { organization, organizations, sites, site } = props
    const menu = useRef<HTMLDivElement>(null)
    const close = () => menu.current?.hidePopover()
    const others = organizations.filter(({ id }) => id !== organization.id)
    const name = site?.name ?? "Nenhuma instalação"
    return (
        <div className={styles.picker}>
            <button
                type="button"
                className={styles.trigger}
                popoverTarget="site-picker"
                aria-label={`Trocar de instalação. Atual: ${name}, ${organization.name}`}
            >
                <MapPin {...icon} />
                <span className={styles.current}>
                    <span className={styles.organization}>
                        {organization.name}
                    </span>
                    <span className={styles.site}>{name}</span>
                </span>
                <ChevronsUpDown
                    size={16}
                    strokeWidth={1.5}
                    aria-hidden
                    className={styles.chevron}
                />
            </button>
            <div
                ref={menu}
                id="site-picker"
                popover="auto"
                className={`${styles.menu} fade`}
            >
                <h2>Instalações de {organization.name}</h2>
                <ul>
                    {sites.map(({ id, name }) => (
                        <li key={id}>
                            <Link
                                href={`/organizations/${organization.id}/sites/${id}`}
                                className={styles.option}
                                aria-current={
                                    id === site?.id ? "true" : undefined
                                }
                                onClick={close}
                            >
                                {name}
                            </Link>
                        </li>
                    ))}
                    {sites.length === 0 && (
                        <li className={styles.option}>Nenhuma instalação</li>
                    )}
                </ul>
                {others.length > 0 && (
                    <>
                        <h2>Outras organizações</h2>
                        <ul>
                            {others.map(({ id, name }) => (
                                <li key={id}>
                                    <Link
                                        href={`/organizations/${id}`}
                                        className={styles.option}
                                        onClick={close}
                                    >
                                        {name}
                                    </Link>
                                </li>
                            ))}
                        </ul>
                    </>
                )}
            </div>
        </div>
    )
}
