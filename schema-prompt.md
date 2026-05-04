# Database Schema — Formula Tracker App

Create a SQLite database using `better-sqlite3`. Create a file called `db.js` that initializes the database and runs the schema below on startup if the tables do not already exist.

Use `CREATE TABLE IF NOT EXISTS` for all tables.

---

## Schema

```sql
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
```

---

## Notes for implementation

- **Age calculation**: Never store current age directly. Current age in weeks is derived at runtime using `age_weeks_initial` and `age_created_at`:
  ```js
  const weeksElapsed = Math.floor(
    (Date.now() - new Date(infant.age_created_at).getTime()) / (1000 * 60 * 60 * 24 * 7)
  );
  const currentAgeWeeks = infant.age_weeks_initial + weeksElapsed;
  ```

- **Invite code expiry**: When generating an invite code, set `invite_expires_at` to one hour from now. On join, reject the request if `invite_used = 1` OR `invite_expires_at < CURRENT_TIMESTAMP`.

- **Weight fallback**: `weight_grams` on predictions is optional. If not provided at prediction time, look up the most recent non-null `weight_grams` from previous predictions for the same infant:
  ```js
  SELECT weight_grams FROM predictions
  WHERE infant_id = ? AND weight_grams IS NOT NULL
  ORDER BY created_at DESC
  LIMIT 1;
  ```
  If no prior value exists, omit weight from model inputs entirely.

- **Prediction threshold**: Predictions should only be generated once both conditions are met for a given infant:
  ```js
  SELECT COUNT(*) as feeding_count, MIN(started_at) as first_feeding
  FROM feedings WHERE infant_id = ?;
  // Ready when: feeding_count >= 40 AND days since first_feeding >= 14
  ```

- **`infant_users` unique constraint**: Prevents the same user being added to the same infant profile twice.

- **`sessions` token**: Generate a cryptographically random token (e.g. `crypto.randomBytes(32).toString('hex')`). Expire sessions after 24 hours.
