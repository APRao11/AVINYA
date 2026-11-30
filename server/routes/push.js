import { Router } from 'express';
import { requireId } from '../lib/errors.js';

export function pushRoutes({ push }) {
  const router = Router();

  router.get('/push/config', (_req, res) => {
    res.set('Cache-Control', 'no-store');
    res.json(push.publicConfig());
  });

  router.post('/responders/:id/push-subscription', (req, res) => {
    res.status(201).json(push.subscribe(requireId(req.params.id, 'responder id'), req.body?.subscription));
  });

  router.delete('/responders/:id/push-subscription', (req, res) => {
    res.json(push.unsubscribe(requireId(req.params.id, 'responder id'), req.body?.endpoint));
  });

  router.post('/responders/:id/push-test', async (req, res) => {
    res.json(await push.sendTest(requireId(req.params.id, 'responder id')));
  });

  return router;
}
