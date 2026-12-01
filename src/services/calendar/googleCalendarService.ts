import type { User } from 'firebase/auth';

export const calendarAction = async (user: User, action: 'state' | 'connect' | 'disconnect' | 'sync', signal?: AbortSignal) => {
    const response = await fetch('/api/calendar/google', {
        method: 'POST',
        headers: { 'content-type': 'application/json', authorization: 'Bearer ' + await user.getIdToken() },
        body: JSON.stringify({ action }),
        signal,
    });
    const result = await response.json().catch(() => null) as { error?: string; url?: string; state?: string } | null;
    if (!response.ok || !result) throw new Error(result?.error || 'La función de Google Calendar devolvió una respuesta inesperada (' + response.status + '). Volvé a verificar la conexión.');
    return result;
};
