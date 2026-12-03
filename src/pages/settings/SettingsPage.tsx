import { useEffect, useState } from 'react';
import { Link, useLocation, useOutletContext } from 'react-router-dom';
import { useAuth } from '../../contexts/AuthContext';
import type { useGoogleCalendar } from '../../hooks/useGoogleCalendar';
import { DriveConnection } from '../documents/DriveConnection';
import { GoogleCalendarPanel } from './GoogleCalendarPanel';
import { WhatsAppConnection } from './WhatsAppConnection';
import { getTheme, saveTheme } from './theme';

const card = 'rounded-xl border border-[#E5E7EB] bg-white p-4 sm:p-6';

export const SettingsPage = () => {
    const { user } = useAuth();
    const { state, hash } = useLocation();
    const { calendar, synchronized } = useOutletContext<{ calendar: ReturnType<typeof useGoogleCalendar>; synchronized: boolean }>();
    const [theme, setTheme] = useState(getTheme);
    const returnTo: string | undefined = state?.returnTo;
    const separator = returnTo?.includes('?') ? '&' : '?';

    useEffect(() => {
        if (hash === '#google-drive' || hash === '#google-calendar' || hash === '#whatsapp') document.getElementById(hash.slice(1))?.scrollIntoView();
        else window.scrollTo(0, 0);
    }, [hash]);

    return (
        <div className="mx-auto max-w-4xl space-y-4">
            {returnTo && <Link to={returnTo + separator + 'drive=resume'} className="text-sm font-semibold underline">Volver al documento</Link>}
            <h1 className="text-2xl font-bold tracking-tight">Configuración</h1>
            <section className={card} aria-labelledby="appearance-heading">
                <h2 id="appearance-heading" className="mb-3 text-lg font-bold">Apariencia</h2>
                <fieldset className="flex flex-wrap gap-2">
                    <legend className="sr-only">Tema de la aplicación</legend>
                    {([['light', 'Claro'], ['dark', 'Oscuro']] as const).map(([value, label]) => (
                        <label key={value} className={'flex min-h-11 cursor-pointer items-center gap-2 rounded-lg border px-4 text-sm font-semibold '
                            + (theme === value ? 'border-[#C49607] ring-1 ring-[#C49607]' : 'border-[#E5E7EB]')}>
                            <input type="radio" name="appearance" value={value} checked={theme === value} className="accent-[#F5C518]"
                                onChange={() => { setTheme(value); saveTheme(value); }} />
                            {label}
                        </label>
                    ))}
                </fieldset>
            </section>
            <section className={card} aria-labelledby="sync-heading">
                <h2 id="sync-heading" className="text-lg font-bold">Estado de sincronización</h2>
                <p role="status" className="mt-2 flex items-center gap-2 text-sm">
                    <span aria-hidden="true" className={'size-2 rounded-full ' + (synchronized ? 'bg-emerald-500' : 'bg-amber-500')} />
                    {synchronized ? 'Sincronización activa' : 'Esperando conexión con el servidor'}
                </p>
            </section>
            {user && <WhatsAppConnection user={user} />}
            <section aria-labelledby="connections-heading" className="space-y-3">
                <h2 id="connections-heading" className="text-lg font-bold">Conexiones de Google</h2>
                <div id="google-calendar" className="scroll-mt-20"><GoogleCalendarPanel {...calendar} /></div>
                {user && <div id="google-drive" className="scroll-mt-20"><DriveConnection user={user} returnTo={returnTo ?? '/settings'} /></div>}
            </section>
        </div>
    );
};
