import type { WeeklySummary } from '../../utils/weeklySummary';
import type { User } from 'firebase/auth';
import type { PrintDraft } from '../../pages/documents/legacyPrintDocument';
import type { ArchivedBudget, ArchivedDocument, ArchivedReport } from './archiveTypes';

interface DriveResponse {
    error?: string;
    connected?: boolean;
    accountEmail?: string;
    url?: string;
    document?: { record: ArchivedBudget; draft: PrintDraft } | null;
    budget?: ArchivedBudget | null;
    technical?: ArchivedDocument[];
    available?: ArchivedDocument[];
    budgets?: ArchivedBudget[];
    report?: ArchivedReport;
    history?: ArchivedReport[];
    summary?: WeeklySummary;
    digest?: string;
    documents?: ArchivedDocument[];
    technicalReport?: ArchivedDocument;
}

export const driveAction = async (user: User, action: string, data: Record<string, unknown> = {}, signal?: AbortSignal) => {
    const response = await fetch('/api/documents/google', {
        method: 'POST',
        headers: { 'content-type': 'application/json', authorization: 'Bearer ' + await user.getIdToken() },
        body: JSON.stringify({ ...data, action }),
        signal,
    });
    const result = await response.json().catch(() => null) as DriveResponse | null;
    if (!response.ok || !result) throw new Error(result?.error || 'No se pudo acceder a la integración con Google Drive.');
    return result;
};
