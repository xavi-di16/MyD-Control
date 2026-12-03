import { useEffect, useState } from 'react';
import { useSearchParams } from 'react-router-dom';
import type { User } from 'firebase/auth';
import { driveAction } from '../../services/drive/driveService';

type Connection = { connected: boolean; email?: string };

export const DriveConnection = ({ user, returnTo, beforeConnect }: { user: User; returnTo: string; beforeConnect?: () => void }) => {
    const [params] = useSearchParams();
    const [connection, setConnection] = useState<Connection>();
    const [message, setMessage] = useState(() => {
        const result = params.get('drive');
        if (result === 'permission') return 'Google no concedió el permiso para guardar archivos. Conectá Drive y aceptá ese permiso.';
        return result === 'error' ? 'Google Drive no pudo autorizar la conexión.' : '';
    });
    const [checking, setChecking] = useState(true);
    const [busy, setBusy] = useState(false);
    const [retry, setRetry] = useState(0);

    useEffect(() => {
        const check = new AbortController();
        void driveAction(user, 'state', {}, check.signal).then((status) => {
            if (!check.signal.aborted) setConnection({ connected: !!status.connected, email: status.accountEmail });
        }).catch((error: Error) => {
            if (!check.signal.aborted) setMessage(error.message);
        }).finally(() => {
            if (!check.signal.aborted) setChecking(false);
        });
        return () => check.abort();
    }, [user, retry]);

    const change = async (disconnect: boolean) => {
        setBusy(true);
        setMessage('');
        try {
            if (disconnect) {
                await driveAction(user, 'disconnect');
                setConnection({ connected: false });
            } else {
                const { url } = await driveAction(user, 'connect', { returnTo });
                if (!url) throw new Error('No pudimos iniciar la autorización de Google Drive.');
                beforeConnect?.();
                window.location.assign(url);
            }
        } catch (error) {
            setMessage(error instanceof Error ? error.message : 'No se pudo actualizar la conexión.');
        } finally {
            setBusy(false);
        }
    };

    const action = 'min-h-10 rounded-lg border border-[#DDE0E5] bg-white px-3 text-sm font-semibold disabled:opacity-50';
    return (
        <section className="flex flex-wrap items-center justify-between gap-2 rounded-lg border border-[#E5E7EB] bg-white p-3" aria-label="Google Drive">
            <div>
                <h2 className="text-sm font-bold">Google Drive</h2>
                <p role="status" className="text-sm text-[#525866]">
                    {message || (checking ? 'Verificando conexión…' : connection?.connected
                        ? 'Conectado' + (connection.email ? ' · ' + connection.email : '') : 'Conectá tu cuenta para archivar los PDF.')}
                </p>
            </div>
            {connection && <div className="flex flex-wrap gap-2">
                <button type="button" disabled={busy} className={action} onClick={() => void change(false)}>
                    {connection.connected ? 'Volver a autorizar' : 'Conectar Google Drive'}
                </button>
                {connection.connected && <button type="button" disabled={busy} className={action} onClick={() => void change(true)}>Desconectar</button>}
            </div>}
            {!checking && !connection && <button type="button" className={action} onClick={() => {
                setMessage('');
                setChecking(true);
                setRetry((value) => value + 1);
            }}>Reintentar</button>}
        </section>
    );
};
