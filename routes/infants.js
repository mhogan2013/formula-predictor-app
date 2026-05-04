const express = require('express');
const router = express.Router();
const crypto = require('crypto');
const db = require('../db');
const requireAuth = require('../middleware/auth');
const { isReadyForPrediction, getReadinessStats } = require('../lib/prediction');

function currentAgeWeeks(infant) {
  const weeksElapsed = Math.floor(
    (Date.now() - new Date(infant.age_created_at).getTime()) / (1000 * 60 * 60 * 24 * 7)
  );
  return infant.age_weeks_initial + weeksElapsed;
}

// List infants for current user
router.get('/', requireAuth, (req, res) => {
  const infants = db.prepare(
    `SELECT i.* FROM infants i
     JOIN infant_users iu ON iu.infant_id = i.id
     WHERE iu.user_id = ?
     ORDER BY i.created_at DESC`
  ).all(req.userId);

  const result = infants.map(infant => {
    const stats = getReadinessStats(infant.id);
    return {
      id: infant.id,
      name: infant.name,
      current_age_weeks: currentAgeWeeks(infant),
      ready: isReadyForPrediction(infant.id),
      ...stats,
    };
  });

  res.json(result);
});

// Create infant
router.post('/', requireAuth, (req, res, next) => {
  try {
    const { name, age_weeks } = req.body;
    if (!name || age_weeks == null) {
      return res.status(400).json({ error: 'name and age_weeks required' });
    }

    const result = db.prepare(
      "INSERT INTO infants (name, age_weeks_initial, age_created_at) VALUES (?, ?, datetime('now'))"
    ).run(name.trim(), parseInt(age_weeks));

    const infantId = result.lastInsertRowid;
    db.prepare('INSERT INTO infant_users (infant_id, user_id) VALUES (?, ?)').run(infantId, req.userId);

    res.status(201).json({ id: infantId, name: name.trim() });
  } catch (e) {
    next(e);
  }
});

// Generate invite code (valid 1 hour)
router.post('/:id/invite', requireAuth, (req, res, next) => {
  try {
    const infantId = parseInt(req.params.id);
    const access = db.prepare(
      'SELECT 1 FROM infant_users WHERE infant_id = ? AND user_id = ?'
    ).get(infantId, req.userId);
    if (!access) return res.status(403).json({ error: 'Forbidden' });

    const code = crypto.randomBytes(4).toString('hex').toUpperCase();
    const expires = new Date(Date.now() + 60 * 60 * 1000).toISOString();

    db.prepare(
      'UPDATE infants SET invite_code = ?, invite_expires_at = ?, invite_used = 0 WHERE id = ?'
    ).run(code, expires, infantId);

    res.json({ code, expires_at: expires });
  } catch (e) {
    next(e);
  }
});

// Join via invite code
router.post('/join', requireAuth, (req, res, next) => {
  try {
    const { code } = req.body;
    if (!code) return res.status(400).json({ error: 'code required' });

    const infant = db.prepare(
      `SELECT * FROM infants
       WHERE invite_code = ? AND invite_used = 0 AND invite_expires_at > datetime('now')`
    ).get(code.trim().toUpperCase());

    if (!infant) return res.status(400).json({ error: 'Invalid or expired invite code' });

    db.prepare('INSERT INTO infant_users (infant_id, user_id) VALUES (?, ?)').run(infant.id, req.userId);
    db.prepare('UPDATE infants SET invite_used = 1 WHERE id = ?').run(infant.id);

    res.json({ id: infant.id, name: infant.name });
  } catch (e) {
    if (e.message.includes('UNIQUE')) {
      return res.status(409).json({ error: 'Already linked to this infant profile' });
    }
    next(e);
  }
});

module.exports = router;
