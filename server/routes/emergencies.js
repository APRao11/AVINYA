import { Router } from 'express';
import { requireId } from '../lib/errors.js';

export function emergencyRoutes({ emergencies }) {
  const router = Router();

  router.post('/emergencies', (req, res) => {
    res.status(201).json(emergencies.createEmergency(req.body ?? {}));
  });

  router.get('/emergencies', (_req, res) => {
    res.json({ emergencies: emergencies.listActiveEmergencies() });
  });

  router.get('/emergencies/:id', (req, res) => {
    res.json({ emergency: emergencies.getEmergency(requireId(req.params.id, 'alert id')) });
  });

  router.get('/emergencies/:id/photo', (req, res) => {
    const photoPath = emergencies.getScenePhotoPath(requireId(req.params.id, 'alert id'), req.query.responder_id);
    res.set('Cache-Control', 'private, no-store');
    res.sendFile(photoPath, (error) => {
      if (error && !res.headersSent) res.status(404).json({ error: 'The scene photo is no longer available.' });
    });
  });

  router.patch('/emergencies/:id/accept', (req, res) => {
    res.json(emergencies.acceptEmergency(requireId(req.params.id, 'alert id'), req.body ?? {}));
  });

  router.patch('/emergencies/:id/reject', (req, res) => {
    res.json(emergencies.rejectEmergency(requireId(req.params.id, 'alert id'), req.body ?? {}));
  });

  router.patch('/emergencies/:id/handled', (req, res) => {
    res.json(emergencies.markHandled(requireId(req.params.id, 'alert id'), req.body ?? {}));
  });

  router.patch('/emergencies/:id/ambulance-status', (req, res) => {
    res.json(emergencies.setAmbulanceStatus(requireId(req.params.id, 'alert id'), req.body ?? {}));
  });

  router.patch('/emergencies/:id/description', (req, res) => {
    res.json(emergencies.setDescription(requireId(req.params.id, 'alert id'), req.body ?? {}));
  });

  router.patch('/emergencies/:id/status', (req, res) => {
    res.json(emergencies.setStatus(requireId(req.params.id, 'alert id'), req.body ?? {}));
  });

  router.get('/responder/emergencies', (req, res) => {
    res.json(emergencies.getResponderFeed(req.query ?? {}));
  });

  return router;
}
