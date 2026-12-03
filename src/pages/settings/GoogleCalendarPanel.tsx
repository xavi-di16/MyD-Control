import { useSearchParams } from 'react-router-dom';
import type { useGoogleCalendar } from '../../hooks/useGoogleCalendar';

const button = 'min-h-11 rounded-lg border border-[#E5E7EB] px-3 text-sm font-bold disabled:opacity-50';

export const GoogleCalendarPanel = ({ connection, message, busy, changeConnection, retry, syncNow }: ReturnType<typeof useGoogleCalendar>) => {
    const [params] = useSearchParams();
    const feedback = message || (params.get('calendar') === 'error' ? 'No se pudo conectar Google Calendar.'
        : connection === 'connected' ? 'Conectado.' : '');

    return (
        <section className="flex flex-wrap items-center justify-between gap-3 rounded-xl border border-[#E5E7EB] bg-white p-4"
            aria-label="Google Calendar">
            <div>
                <h3 className="font-bold">Avisos en Google Calendar</h3>
                <p className="text-sm text-[#525866]">Tus tareas pendientes con fecha generan un evento a las 09:00 y un aviso 30 minutos antes, hora argentina.</p>
                {feedback && <p role="status" className="mt-1 text-sm">{feedback}</p>}
            </div>
            <div className="flex flex-wrap gap-2">
                {connection === 'unavailable' && <button type="button" className={button} onClick={retry}>Reintentar conexión</button>}
                {connection === 'checking' && <span className="text-sm">Verificando conexión…</span>}
                {connection === 'connected' && <button type="button" disabled={busy} onClick={syncNow}
                    className="min-h-11 rounded-lg bg-[#171717] px-3 text-sm font-bold text-[#F5C518] disabled:opacity-50">
                    {busy ? 'Sincronizando…' : 'Sincronizar ahora'}
                </button>}
                {(connection === 'connected' || connection === 'disconnected') &&
                    <button type="button" disabled={busy} onClick={() => void changeConnection()} className={button}>
                        {connection === 'connected' ? 'Desconectar' : 'Conectar mi Google Calendar'}
                    </button>}
            </div>
        </section>
    );
};
