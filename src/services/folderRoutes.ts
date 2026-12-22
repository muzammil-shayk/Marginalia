/**
 * Folders that group documents on the shelf:
 *
 *   GET    /api/folders                the folders, oldest first
 *   POST   /api/folders                makes one from `{ name }`
 *   PATCH  /api/folders/:id            renames one from `{ name }`
 *   DELETE /api/folders/:id            deletes one; its documents go back to the loose shelf
 *   POST   /api/folders/:id/restore    undoes a delete, documents included
 *
 * A document is put in a folder through `PATCH /api/documents/:id` with `{ folderId }`.
 */

import { Router, type ErrorRequestHandler } from 'express';
import { catchAsyncErrors } from './asyncRoutes';
import { createFolder, deleteFolder, listFolders, renameFolder, restoreFolder } from './documentStore';
import { FolderError } from './storage/types';

const router = catchAsyncErrors(Router());

router.get('/folders', async (_req, res) => {
  res.json({ folders: await listFolders() });
});

router.post('/folders', async (req, res) => {
  res.json(await createFolder(req.body?.name));
});

router.patch('/folders/:id', async (req, res) => {
  res.json(await renameFolder(req.params.id, req.body?.name));
});

router.delete('/folders/:id', async (req, res) => {
  await deleteFolder(req.params.id);
  res.json({ deleted: true });
});

router.post('/folders/:id/restore', async (req, res) => {
  res.json(await restoreFolder(req.params.id));
});

/** Answers a `FolderError` with its own status and reason; anything else goes on to the app's handler. */
export const folderErrors: ErrorRequestHandler = (err, _req, res, next) => {
  if (!(err instanceof FolderError)) return next(err);
  res.status(err.status).json({ error: err.message });
};
router.use(folderErrors);

export default router;
