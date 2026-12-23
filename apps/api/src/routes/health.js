import { Router } from 'express';

export function createHealthRouter({ checkReady }) {
  const router = Router();

  router.get('/live', (_req, res) => {
    res.status(200).json({ status: 'ok' });
  });

  router.get('/ready', async (_req, res) => {
    try {
      const ready = typeof checkReady === 'function' ? await checkReady() : false;
      if (ready) {
        res.status(200).json({ status: 'ready' });
      } else {
        res.status(503).json({ status: 'unavailable' });
      }
    } catch {
      res.status(503).json({ status: 'unavailable' });
    }
  });

  return router;
}
