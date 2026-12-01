import type { User } from 'firebase/auth';
import type { ReportingPeriod } from '../../utils/companySummary';

export const sendTasksSummaryEmail = async (user: Pick<User, 'getIdToken'>, period?: ReportingPeriod) => {
    const response = await fetch('/api/reports/send-email', {
        method: 'POST',
        headers: { 'content-type': 'application/json', authorization: 'Bearer ' + await user.getIdToken() },
        body: JSON.stringify({ period }),
    });
    const data = await response.json().catch(() => ({})) as { message?: string; error?: string; messageId?: string };
    if (!response.ok || !data.message) {
        throw new Error(data.error || data.message || 'No se pudo enviar el resumen por correo.');
    }
    return { success: true, message: data.message, messageId: data.messageId };
};
