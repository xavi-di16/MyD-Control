import { useEffect, useState } from 'react';
import type { User } from 'firebase/auth';

interface WhatsAppState {
    configured?: boolean;
    connected?: boolean;
    lastFour?: string;
    command?: string;
    url?: string;
    expiresAt?: string;
    error?: string;
}

const action = async (user: User, name: 'state' | 'link' | 'disconnect', signal?: AbortSignal) => {
    const response = await fetch('/api/whatsapp/link', {
        method: 'POST',
        headers: { 'content-type': 'application/json', authorization: 'Bearer ' + await user.getIdToken() },
        body: JSON.stringify({ action: name }),
        signal,
    });
    const data = await response.json().catch(() => null) as WhatsAppState | null;
    if (!response.ok || !data) throw new Error(data?.error || 'No pudimos consultar WhatsApp. Intentá de nuevo.');
    return data;
};

const button = 'inline-flex min-h-10 items-center rounded-lg border border-[#E5E7EB] px-3 text-sm font-semibold hover:bg-[#F5F6F8] disabled:opacity-50';

export const WhatsAppConnection = ({ user }: { user: User }) => {
    const [state, setState] = useState<WhatsAppState>();
    const [link, setLink] = useState<WhatsAppState>();
    const [error, setError] = useState('');
    const [busy, setBusy] = useState(false);

    useEffect(() => {
        const refresh = () => {
            const controller = new AbortController();
            void action(user, 'state', controller.signal).then((next) => {
                if (!controller.signal.aborted) {
                    setState(next);
                    if (next.connected) setLink(undefined);
                }
            }).catch((failure: Error) => {
                if (!controller.signal.aborted) setError(failure.message);
            });
            return controller;
        };
        let request = refresh();
        const check = () => {
            if (document.visibilityState !== 'visible') return;
            request.abort();
            request = refresh();
        };
        document.addEventListener('visibilitychange', check);
        return () => {
            document.removeEventListener('visibilitychange', check);
            request.abort();
        };
    }, [user]);

    const run = async (name: 'state' | 'link' | 'disconnect') => {
        setBusy(true);
        setError('');
        try {
            const next = await action(user, name);
            if (name === 'link') setLink(next);
            else {
                setState(next);
                if (name === 'disconnect' || next.connected) setLink(undefined);
            }
        } catch (failure) {
            setError(failure instanceof Error ? failure.message : 'No pudimos actualizar WhatsApp.');
        } finally {
            setBusy(false);
        }
    };

    return (
        <section id="whatsapp" className="scroll-mt-20 space-y-3 rounded-xl border border-[#E5E7EB] bg-white p-4 sm:p-6" aria-labelledby="whatsapp-heading">
            <h2 id="whatsapp-heading" className="text-lg font-bold">WhatsApp</h2>
            <p className="text-sm text-[#525866]">Cargá obras, tareas, caja, jornales y documentos desde el chat con tu cuenta administradora.</p>
            <p className="text-sm font-semibold" role="status">{state?.connected ? 'Vinculado al número terminado en ' + state.lastFour
                : state?.configured ? 'Todavía no vinculaste tu número' : state ? 'WhatsApp requiere activar el bot en el servidor' : error ? 'Estado de WhatsApp no disponible' : 'Verificando conexión…'}</p>
            {error && <p role="alert" className="text-sm text-red-700">{error}</p>}
            <div className="flex flex-wrap gap-2">
                {state?.configured && !state.connected && <button type="button" className={button + ' bg-[#F5C518] hover:bg-[#E0AD00]'} disabled={busy}
                    onClick={() => void run('link')}>Vincular mi número</button>}
                {state?.connected && <button type="button" className={button} disabled={busy} onClick={() => void run('disconnect')}>Desvincular número</button>}
                {(link || error) && <button type="button" className={button} disabled={busy} onClick={() => void run('state')}>Actualizar estado</button>}
            </div>
            {link?.command && <div className="space-y-2 rounded-lg border border-[#E5E7EB] bg-[#F5F6F8] p-3 text-sm">
                <p>Enviá este código desde tu número dentro de los próximos 10 minutos. Cada código se puede usar una vez.</p>
                {link.url ? <a href={link.url} target="_blank" rel="noreferrer" className={button}>Abrir WhatsApp y enviar código</a>
                    : <code className="break-all">{link.command}</code>}
            </div>}
        </section>
    );
};
