import crypto from 'node:crypto';
import path from 'node:path';
import { Router } from 'express';
import multer from 'multer';
import { MAX_DOCUMENT_BYTES } from '../constants.js';
import { badRequest, requireId } from '../lib/errors.js';

const DOCUMENT_TYPES = {
  'application/pdf': ['.pdf'],
  'image/jpeg': ['.jpg', '.jpeg'],
  'image/png': ['.png'],
};

export function responderRoutes({ responders, files, records }) {
  const router = Router();

  const upload = multer({
    storage: multer.diskStorage({
      destination: (_req, _file, callback) => callback(null, files.documentDir),
      filename: (_req, file, callback) => {
        const extension = DOCUMENT_TYPES[file.mimetype]?.[0] ?? '';
        callback(null, `${crypto.randomUUID()}${extension}`);
      },
    }),
    limits: { fileSize: MAX_DOCUMENT_BYTES, files: 1, fields: 20 },
    fileFilter: (_req, file, callback) => {
      const extension = path.extname(file.originalname || '').toLowerCase();
      const allowed = DOCUMENT_TYPES[file.mimetype];
      if (!allowed || !allowed.includes(extension)) {
        callback(badRequest('Upload a PDF, JPG or PNG document.', { code: 'INVALID_DOCUMENT' }));
        return;
      }
      callback(null, true);
    },
  });

  const receiveDocument = (req, res, next) => {
    upload.single('document')(req, res, (error) => {
      if (!error) return next();
      if (error instanceof multer.MulterError) {
        if (error.code === 'LIMIT_FILE_SIZE') {
          return next(badRequest('The document must be 5 MB or smaller.', { code: 'DOCUMENT_TOO_LARGE' }));
        }
        return next(badRequest('The document upload could not be processed. Please try again.'));
      }
      return next(error);
    });
  };

  router.post('/responders', receiveDocument, (req, res) => {
    res.status(201).json(responders.register(req.body ?? {}, req.file));
  });

  router.get('/responders', (_req, res) => {
    res.json({ responders: responders.list() });
  });

  router.patch('/responders/:id/verification', (req, res) => {
    res.json(responders.decide(requireId(req.params.id, 'responder id'), req.body ?? {}));
  });

  router.get('/responders/:id/document', (req, res) => {
    const document = responders.getDocument(requireId(req.params.id, 'responder id'));
    res.set('Cache-Control', 'private, no-store');
    res.download(document.path, document.filename, (error) => {
      if (error && !res.headersSent) res.status(404).json({ error: 'The document is no longer available.' });
    });
  });

  router.patch('/responders/:id/availability', (req, res) => {
    res.json(responders.setAvailability(requireId(req.params.id, 'responder id'), req.body ?? {}));
  });

  router.patch('/responders/:id/location', (req, res) => {
    res.json(responders.setLocation(requireId(req.params.id, 'responder id'), req.body ?? {}));
  });

  if (records) {
    router.get('/responders/:id/record', (req, res) => {
      res.json(records.getRecord(requireId(req.params.id, 'responder id')));
    });
  }

  return router;
}
