const express = require('express');
const router = express.Router({ mergeParams: true });
const db = require('../db');
const requireAuth = require('../middleware/auth');

function hasAccess(infantId, userId) {
  return db.prepare(
    'SELECT 1 FROM infant_users WHERE infant_id = ? AND user_id = ?'
  ).get(infantId, userId);
}

// Get recent feedings (last 50)
router.get('/', requireAuth, (req, res) => {
  const infantId = parseInt(req.params.infantId);
  if (!hasAccess(infantId, req.userId)) return res.status(403).json({ error: 'Forbidden' });

  const feedings = db.prepare(
    `SELECT f.*, u.username as logged_by_name
     FROM feedings f JOIN users u ON u.id = f.logged_by
     WHERE f.infant_id = ?
     ORDER BY f.started_at DESC LIMIT 50`
  ).all(infantId);

  res.json(feedings);
});

// Log a feeding
router.post('/', requireAuth, (req, res, next) => {
  try {
    const infantId = parseInt(req.params.infantId);
    if (!hasAccess(infantId, req.userId)) return res.status(403).json({ error: 'Forbidden' });

    const { started_at, dosed_ml, consumed_ml } = req.body;
    if (!started_at || dosed_ml == null || consumed_ml == null) {
      return res.status(400).json({ error: 'started_at, dosed_ml, and consumed_ml are required' });
    }
    if (consumed_ml > dosed_ml) {
      return res.status(400).json({ error: 'consumed_ml cannot exceed dosed_ml' });
    }

    const result = db.prepare(
      `INSERT INTO feedings (infant_id, logged_by, started_at, dosed_ml, consumed_ml)
       VALUES (?, ?, ?, ?, ?)`
    ).run(infantId, req.userId, started_at, parseFloat(dosed_ml), parseFloat(consumed_ml));

    res.status(201).json({ id: result.lastInsertRowid });
  } catch (e) {
    next(e);
  }
});

module.exports = router;
