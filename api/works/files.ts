import { ApiError, apiBody, apiFailure, firebaseAdmin, verifiedSession, type ApiRequest, type ApiResponse } from '../../server/firebaseAdmin.js';
import { connectedDrive, storedDriveId } from '../../server/workDrive.js';
import { budgetCollection, technicalReportCollection, validDocumentId } from '../../server/documentArchive.js';
import { fileActor, listWorkFiles, reviewWorkFile, submitWorkFile, viewWorkFile } from '../../server/workFiles.js';

export default async function handler(req: ApiRequest, res: ApiResponse) {
    res.setHeader('Cache-Control', 'private, no-store');
    if (req.method !== 'POST') return res.status(405).json({ error: 'Método no permitido.' });
    try {
        const admin = firebaseAdmin();
        const user = await verifiedSession(req, admin);
        const actor = await fileActor(admin.db, user.uid, user.name || user.email || 'Administrador');
        const body = apiBody(req);
        switch (body.action) {
            case 'list':
                return res.status(200).json({ files: await listWorkFiles(admin.db, actor, body) });
            case 'submit':
                return res.status(200).json({ file: await submitWorkFile(admin.db, actor, body) });
            case 'approve':
            case 'reject':
                await reviewWorkFile(admin.db, actor, body);
                return res.status(200).json({});
            case 'view': {
                const result = body.kind === 'budget' || body.kind === 'technical' ? await (async () => {
                    if (actor.employeeId) throw new ApiError('No tenés permiso para abrir este PDF.', 403);
                    const location = body.kind === 'budget' ? budgetCollection(admin.db, actor.owner) : technicalReportCollection(admin.db, actor.owner);
                    const saved = (await location.doc(validDocumentId(body.id)).get()).data();
                    const url = body.kind === 'budget' ? saved?.record?.url : saved?.url;
                    if (!url) throw new ApiError('El PDF ya no está disponible.', 404);
                    const drive = await connectedDrive(admin.db, actor.owner);
                    return { bytes: await drive.content(storedDriveId(url)), mime: 'application/pdf' };
                })() : await viewWorkFile(admin.db, actor, body.id);
                const { bytes, mime } = result;
                res.setHeader('Content-Type', mime);
                res.setHeader('X-Content-Type-Options', 'nosniff');
                return res.status(200).end(bytes);
            }
            default:
                throw new ApiError('La acción del archivo no es válida.', 400);
        }
    } catch (error) {
        return apiFailure(res, error, 'No se pudo completar la operación del archivo.');
    }
}
