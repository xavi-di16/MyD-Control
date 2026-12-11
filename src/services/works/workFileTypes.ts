export const workFilePhases = { arrival: 'Llegada', progress: 'En proceso', done: 'Trabajo realizado' } as const;
export type FileCategory = keyof typeof workFilePhases | 'document';
export const fileCategoryLabel = (category: FileCategory) => category === 'document' ? 'Documentos' : workFilePhases[category];
export type WorkFileStatus = 'pending' | 'approved' | 'rejected' | 'archived';
export const fileStatuses: Record<WorkFileStatus, string> = {
    pending: 'Pendiente', approved: 'Aprobado · pendiente de Drive', rejected: 'Rechazado', archived: 'Archivado',
};
export const maxWorkFileBytes = 3 * 1024 * 1024;
export interface WorkFile {
    id: string; workId: string; workName: string; name: string; sender: string; uploadedAt: string;
    taskId: string; category: FileCategory; mime: string; status: WorkFileStatus; reason?: string; url?: string;
}
