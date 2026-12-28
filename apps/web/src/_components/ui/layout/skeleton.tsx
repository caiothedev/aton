import type { ReactNode } from "react"
import page from "./page.module.css"

/** Bloco no lugar de um conteúdo; as dimensões vêm nas classes. */
const Bone = ({ className }: { className: string }) => (
    <div
        className={`max-w-full animate-skeleton rounded-control bg-surface-strong ${className}`}
    />
)

const times = (count: number, item: (index: number) => ReactNode) =>
    Array.from({ length: count }, (_, index) => item(index))

/** Só leitores de tela recebem texto; na tela, o carregamento nunca é escrito. */
const Loading = ({ children }: { children: ReactNode }) => (
    <div role="status" aria-label="Carregando">
        {children}
    </div>
)

const Header = () => (
    <div className={page.header}>
        <Bone className="h-8 w-48" />
        <Bone className="h-5 w-80" />
    </div>
)

const Section = ({ children }: { children: ReactNode }) => (
    <div className={page.section}>
        <Bone className="h-6 w-36" />
        {children}
    </div>
)

/** Linhas com nome à esquerda e valor à direita. */
const Rows = ({ count }: { count: number }) => (
    <div className={page.list}>
        {times(count, (index) => (
            <div key={index} className={page.row}>
                <Bone className="h-5 w-40" />
                <Bone className="h-5 w-24" />
            </div>
        ))}
    </div>
)

const Pairs = ({ count }: { count: number }) => (
    <div className={page.details}>
        {times(count, (index) => (
            <div key={index} className="grid gap-1">
                <Bone className="h-4 w-24" />
                <Bone className="h-5 w-32" />
            </div>
        ))}
    </div>
)

const AlertBones = () => (
    <div className="grid gap-2">
        {times(2, (index) => (
            <div
                key={index}
                className="grid gap-2 rounded-panel border border-border p-3"
            >
                <Bone className="h-5 w-20" />
                <Bone className="h-10 w-64" />
            </div>
        ))}
    </div>
)

/** Os alertas chegam depois do resto da página. */
export const AlertsSkeleton = () => (
    <Loading>
        <AlertBones />
    </Loading>
)

export const OverviewSkeleton = () => (
    <Loading>
        <Header />
        <div className="grid grid-cols-[minmax(0,1fr)] gap-x-8 lg:grid-cols-[minmax(0,7fr)_minmax(0,5fr)]">
            <Section>
                <Bone className="h-80" />
            </Section>
            <Section>
                <AlertBones />
            </Section>
        </div>
        <Section>
            <Pairs count={3} />
            <Bone className="h-4" />
        </Section>
        <Section>
            <Rows count={4} />
        </Section>
    </Loading>
)

/** Período, indicadores e gráficos. */
export const EnergySkeleton = () => (
    <Loading>
        <Header />
        <Bone className="mb-6 h-9 w-120" />
        <div className="mb-8 flex flex-wrap gap-x-12 gap-y-4">
            {times(3, (index) => (
                <div key={index} className="grid gap-1">
                    <Bone className="h-5 w-28" />
                    <Bone className="h-8 w-36" />
                </div>
            ))}
        </div>
        {times(2, (index) => (
            <Section key={index}>
                <Bone className="h-60" />
            </Section>
        ))}
    </Loading>
)

export const AlertsPageSkeleton = () => (
    <Loading>
        <Header />
        <Bone className="mb-6 h-9 w-48" />
        <Section>
            <AlertBones />
        </Section>
    </Loading>
)

export const ListSkeleton = () => (
    <Loading>
        <Header />
        <Rows count={5} />
    </Loading>
)

export const DetailsSkeleton = () => (
    <Loading>
        <Header />
        {times(2, (index) => (
            <Section key={index}>
                <Pairs count={4} />
            </Section>
        ))}
    </Loading>
)
