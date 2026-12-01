import { Link } from 'react-router-dom';

const choices = [
    { to: '/documents/budget', title: 'Crear un presupuesto', description: 'Alcance del trabajo, precio y forma de pago.' },
    { to: '/documents/report', title: 'Crear un informe', description: 'Informe técnico con los datos del cliente y el detalle del trabajo.' },
];

export const DocumentsPage = () => (
    <section className="mx-auto max-w-4xl space-y-4" aria-labelledby="documents-heading">
        <h1 id="documents-heading" className="text-2xl font-bold tracking-tight">Documentos</h1>
        <div className="grid gap-3 sm:grid-cols-2">
            {choices.map(({ to, title, description }) => (
                <Link key={to} to={to} className="flex min-h-24 items-center gap-3 rounded-xl border border-[#E5E7EB] bg-white p-4 hover:border-[#C49607] focus-visible:outline-2 focus-visible:outline-[#A47D00] sm:p-5">
                    <span className="grid size-10 shrink-0 place-items-center rounded-lg bg-[#FFF3BF]" aria-hidden="true">
                        <svg className="size-5" fill="none" viewBox="0 0 24 24" stroke="currentColor" strokeWidth="1.8">
                            <path strokeLinecap="round" strokeLinejoin="round" d="M14 2H6a2 2 0 00-2 2v16a2 2 0 002 2h12a2 2 0 002-2V8m-6-6 6 6m-6-6v6h6M8 13h8m-8 4h6" />
                        </svg>
                    </span>
                    <span className="min-w-0 flex-1">
                        <span className="block font-bold">{title}</span>
                        <span className="block text-sm text-[#525866]">{description}</span>
                    </span>
                    <span aria-hidden="true">›</span>
                </Link>
            ))}
        </div>
    </section>
);
