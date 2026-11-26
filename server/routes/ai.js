import { Router } from 'express';

export function aiRoutes({ ai }) {
  const router = Router();

  router.post('/ai/emergency-guidance', async (req, res) => {
    res.json(await ai.getEmergencyGuidance(req.body ?? {}));
  });

  router.all('/first-aid/ai', (_req, res) => {
    res.status(410).json({
      error: 'This endpoint has been retired. Use POST /api/ai/emergency-guidance instead.',
      code: 'ENDPOINT_RETIRED',
      replacement: '/api/ai/emergency-guidance',
    });
  });

  return router;
}
