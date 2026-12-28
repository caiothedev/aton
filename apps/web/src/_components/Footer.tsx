export default function Footer() {
    return (
        <footer className="mt-auto border-t border-border">
            <div className="mx-auto flex w-full max-w-300 flex-wrap justify-between gap-x-8 gap-y-2 px-4 py-6 text-text-secondary md:px-6 lg:px-8">
                <span className="font-semibold text-ink">Aton</span>
                <p>
                    Em desenvolvimento, com dados simulados. Não use para
                    controlar equipamentos reais.
                </p>
            </div>
        </footer>
    )
}
