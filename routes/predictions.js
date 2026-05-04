const express = require('express');
const router = express.Router({ mergeParams: true });
const db = require('../db');
const requireAuth = require('../middleware/auth');
const { isReadyForPrediction, generatePrediction, getReadinessStats } = require('../lib/prediction');

function hasAccess(infantId, userId) {
  return db.prepare(
    'SELECT 1 FROM infant_users WHERE infant_id = ? AND user_id = ?'
  ).get(infantId, userId);
}

// Get latest prediction (or generate one if none pending)
router.get('/latest', requireAuth, (req, res, next) => {
  try {
    const infantId = parseInt(req.params.infantId);
    if (!hasAccess(infantId, req.userId)) return res.status(403).json({ error: 'Forbidden' });

    const stats = getReadinessStats(infantId);
    if (!isReadyForPrediction(infantId)) {
      return res.json({ ready: false, stats });
    }

    let pred = db.prepare(
      `SELECT * FROM predictions
       WHERE infant_id = ? AND status = 'pending'
       ORDER BY created_at DESC LIMIT 1`
    ).get(infantId);

    if (!pred) {
      const weightGrams = req.query.weight_grams ? parseInt(req.query.weight_grams) : null;
      const newId = generatePrediction(infantId, weightGrams);
      if (!newId) return res.json({ ready: false, stats });
      pred = db.prepare('SELECT * FROM predictions WHERE id = ?').get(newId);
    }

    res.json({ ready: true, prediction: pred });
  } catch (e) {
    next(e);
  }
});

// Confirm or correct a prediction (called after logging a feeding)
router.patch('/:predId', requireAuth, (req, res, next) => {
  try {
    const infantId = parseInt(req.params.infantId);
    if (!hasAccess(infantId, req.userId)) return res.status(403).json({ error: 'Forbidden' });

    const { status, feeding_id, actual_time } = req.body;
    if (!['confirmed', 'corrected'].includes(status)) {
      return res.status(400).json({ error: 'status must be "confirmed" or "corrected"' });
    }

    db.prepare(
      `UPDATE predictions
       SET status = ?, feeding_id = ?, actual_time = ?
       WHERE id = ? AND infant_id = ? AND status = 'pending'`
    ).run(
      status,
      feeding_id ?? null,
      actual_time ?? null,
      parseInt(req.params.predId),
      infantId
    );

    res.json({ ok: true });
  } catch (e) {
    next(e);
  }
});

module.exports = router;
