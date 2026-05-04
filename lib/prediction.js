const db = require('../db');

const THRESHOLD_FEEDINGS = 40;
const THRESHOLD_DAYS = 14;
const WINDOW = 10;
const DOSE_BUFFER = 1.10; // 10% over predicted consumption

function weightedAverage(values) {
  if (!values.length) return null;
  // Weights: 1, 2, 3, ... n (most recent = highest)
  const total = values.reduce((sum, _, i) => sum + (i + 1), 0);
  return values.reduce((sum, v, i) => sum + v * (i + 1), 0) / total;
}

function isReadyForPrediction(infantId) {
  const row = db.prepare(
    `SELECT COUNT(*) as feeding_count, MIN(started_at) as first_feeding
     FROM feedings WHERE infant_id = ?`
  ).get(infantId);

  if (!row || row.feeding_count < THRESHOLD_FEEDINGS) return false;
  const daysSince = (Date.now() - new Date(row.first_feeding).getTime()) / (1000 * 60 * 60 * 24);
  return daysSince >= THRESHOLD_DAYS;
}

function getReadinessStats(infantId) {
  const row = db.prepare(
    `SELECT COUNT(*) as feeding_count, MIN(started_at) as first_feeding
     FROM feedings WHERE infant_id = ?`
  ).get(infantId);

  const count = row?.feeding_count ?? 0;
  const daysSince = row?.first_feeding
    ? (Date.now() - new Date(row.first_feeding).getTime()) / (1000 * 60 * 60 * 24)
    : 0;

  return {
    feeding_count: count,
    days_elapsed: Math.floor(daysSince),
    threshold_feedings: THRESHOLD_FEEDINGS,
    threshold_days: THRESHOLD_DAYS,
  };
}

function generatePrediction(infantId, weightGrams) {
  const feedings = db.prepare(
    `SELECT started_at, consumed_ml FROM feedings
     WHERE infant_id = ?
     ORDER BY started_at DESC LIMIT ?`
  ).all(infantId, WINDOW);

  if (feedings.length < 2) return null;

  // Reverse to chronological order so weights favour recency correctly
  feedings.reverse();

  const consumedValues = feedings.map(f => f.consumed_ml);
  const predictedConsumed = weightedAverage(consumedValues);
  // Round dosed to nearest 0.5 mL
  const predictedDosed = Math.round(predictedConsumed * DOSE_BUFFER * 2) / 2;

  const intervals = [];
  for (let i = 1; i < feedings.length; i++) {
    intervals.push(
      new Date(feedings[i].started_at) - new Date(feedings[i - 1].started_at)
    );
  }
  const avgIntervalMs = weightedAverage(intervals);
  const lastFeedingTime = new Date(feedings[feedings.length - 1].started_at);
  const predictedTime = new Date(lastFeedingTime.getTime() + avgIntervalMs);

  // Weight fallback
  if (weightGrams == null) {
    const wRow = db.prepare(
      `SELECT weight_grams FROM predictions
       WHERE infant_id = ? AND weight_grams IS NOT NULL
       ORDER BY created_at DESC LIMIT 1`
    ).get(infantId);
    if (wRow) weightGrams = wRow.weight_grams;
  }

  const result = db.prepare(
    `INSERT INTO predictions
       (infant_id, predicted_time, predicted_dosed_ml, predicted_consumed_ml, weight_grams)
     VALUES (?, ?, ?, ?, ?)`
  ).run(
    infantId,
    predictedTime.toISOString(),
    predictedDosed,
    Math.round(predictedConsumed * 10) / 10,
    weightGrams ?? null
  );

  return result.lastInsertRowid;
}

module.exports = { isReadyForPrediction, generatePrediction, getReadinessStats };
