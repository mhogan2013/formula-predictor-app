const { DatabaseSync } = require('node:sqlite');
const path = require('path');

const DB_PATH = process.env.DB_PATH || path.join(__dirname, 'formula.db');
const db = new DatabaseSync(DB_PATH);

db.exec("PRAGMA journal_mode = WAL");
db.exec("PRAGMA foreign_keys = ON");

db.exec(`
CREATE TABLE IF NOT EXISTS users (
  id               INTEGER PRIMARY KEY AUTOINCREMENT,
  username         TEXT NOT NULL UNIQUE,
  password_hash    TEXT NOT NULL,
  last_login       DATETIME,
  created_at       DATETIME DEFAULT CURRENT_TIMESTAMP
);

CREATE TABLE IF NOT EXISTS sessions (
  id               INTEGER PRIMARY KEY AUTOINCREMENT,
  user_id          INTEGER NOT NULL REFERENCES users(id),
  token            TEXT NOT NULL UNIQUE,
  expires_at       DATETIME NOT NULL,
  created_at       DATETIME DEFAULT CURRENT_TIMESTAMP
);

CREATE TABLE IF NOT EXISTS infants (
  id                  INTEGER PRIMARY KEY AUTOINCREMENT,
  name                TEXT NOT NULL,
  age_weeks_initial   INTEGER NOT NULL,
  age_created_at      DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
  invite_code         TEXT UNIQUE,
  invite_expires_at   DATETIME,
  invite_used         INTEGER NOT NULL DEFAULT 0,
  created_at          DATETIME DEFAULT CURRENT_TIMESTAMP
);

CREATE TABLE IF NOT EXISTS infant_users (
  id          INTEGER PRIMARY KEY AUTOINCREMENT,
  infant_id   INTEGER NOT NULL REFERENCES infants(id),
  user_id     INTEGER NOT NULL REFERENCES users(id),
  joined_at   DATETIME DEFAULT CURRENT_TIMESTAMP,
  UNIQUE(infant_id, user_id)
);

CREATE TABLE IF NOT EXISTS feedings (
  id            INTEGER PRIMARY KEY AUTOINCREMENT,
  infant_id     INTEGER NOT NULL REFERENCES infants(id),
  logged_by     INTEGER NOT NULL REFERENCES users(id),
  started_at    DATETIME NOT NULL,
  dosed_ml      REAL NOT NULL,
  consumed_ml   REAL NOT NULL,
  created_at    DATETIME DEFAULT CURRENT_TIMESTAMP
);

CREATE TABLE IF NOT EXISTS predictions (
  id                      INTEGER PRIMARY KEY AUTOINCREMENT,
  infant_id               INTEGER NOT NULL REFERENCES infants(id),
  feeding_id              INTEGER REFERENCES feedings(id),
  predicted_at            DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
  predicted_time          DATETIME NOT NULL,
  predicted_dosed_ml      REAL NOT NULL,
  predicted_consumed_ml   REAL NOT NULL,
  actual_time             DATETIME,
  weight_grams            INTEGER,
  status                  TEXT NOT NULL DEFAULT 'pending'
                            CHECK(status IN ('pending', 'confirmed', 'corrected')),
  created_at              DATETIME DEFAULT CURRENT_TIMESTAMP
);
`);

module.exports = db;
