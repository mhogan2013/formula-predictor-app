// ═══════════════════════════════════════════
//  State
// ═══════════════════════════════════════════
const state = {
  token:    localStorage.getItem('token'),
  username: localStorage.getItem('username'),
  pendingPrediction: null,   // { id, predicted_consumed_ml } for current infant view
};

// ═══════════════════════════════════════════
//  API helper
// ═══════════════════════════════════════════
async function api(method, path, body) {
  const opts = {
    method,
    headers: {
      'Content-Type': 'application/json',
      ...(state.token ? { Authorization: `Bearer ${state.token}` } : {}),
    },
  };
  if (body !== undefined) opts.body = JSON.stringify(body);
  const res = await fetch('/api' + path, opts);
  const data = await res.json();
  if (!res.ok) throw new Error(data.error || 'Request failed');
  return data;
}

// ═══════════════════════════════════════════
//  Utilities
// ═══════════════════════════════════════════
function esc(str) {
  const d = document.createElement('div');
  d.textContent = String(str ?? '');
  return d.innerHTML;
}

function localDatetimeValue(date = new Date()) {
  const p = n => String(n).padStart(2, '0');
  return `${date.getFullYear()}-${p(date.getMonth()+1)}-${p(date.getDate())}T${p(date.getHours())}:${p(date.getMinutes())}`;
}

function formatTime(isoString) {
  if (!isoString) return '—';
  const d   = new Date(isoString);
  const now = new Date();
  const tom = new Date(now); tom.setDate(now.getDate() + 1);
  const t   = d.toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' });
  if (d.toDateString() === now.toDateString()) return `Today at ${t}`;
  if (d.toDateString() === tom.toDateString()) return `Tomorrow at ${t}`;
  return d.toLocaleDateString([], { month: 'short', day: 'numeric' }) + ` at ${t}`;
}

function formatDate(isoString) {
  if (!isoString) return '—';
  const d = new Date(isoString);
  return d.toLocaleDateString([], { month: 'short', day: 'numeric' }) +
    ' ' + d.toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' });
}

function wasteClass(dosed, consumed) {
  const pct = (dosed - consumed) / dosed;
  if (pct <= 0.05) return 'waste-low';
  if (pct <= 0.20) return 'waste-med';
  return 'waste-high';
}

function wasteLabel(dosed, consumed) {
  const waste = Math.round((dosed - consumed) * 10) / 10;
  if (waste <= 0) return '0 wasted';
  return `${waste} mL wasted`;
}

function clamp(val, min, max) { return Math.min(Math.max(val, min), max); }

function setView(html) {
  document.getElementById('app').innerHTML = html;
}

// ═══════════════════════════════════════════
//  Auth view
// ═══════════════════════════════════════════
function showAuth(activeTab = 'login') {
  setView(`
    <div class="auth-wrap">
      <div class="auth-logo">🍼</div>
      <div class="auth-title">Formula Tracker</div>
      <div class="auth-subtitle">Smarter feeding, less waste</div>

      <div class="auth-card">
        <div class="tabs">
          <button class="tab ${activeTab==='login'?'active':''}" data-tab="login">Sign In</button>
          <button class="tab ${activeTab==='register'?'active':''}" data-tab="register">Register</button>
        </div>

        <div class="tab-content" id="pane-login" ${activeTab!=='login'?'style="display:none"':''}>
          <div id="login-alert" class="alert alert-error hidden"></div>
          <form id="login-form">
            <div class="field">
              <label>Username</label>
              <input type="text" name="username" autocomplete="username" required>
            </div>
            <div class="field">
              <label>Password</label>
              <input type="password" name="password" autocomplete="current-password" required>
            </div>
            <button type="submit" class="btn btn-primary">Sign In</button>
          </form>
        </div>

        <div class="tab-content" id="pane-register" ${activeTab!=='register'?'style="display:none"':''}>
          <div id="register-alert" class="alert alert-error hidden"></div>
          <form id="register-form">
            <div class="field">
              <label>Username</label>
              <input type="text" name="username" autocomplete="username" required minlength="3" maxlength="32">
            </div>
            <div class="field">
              <label>Password</label>
              <input type="password" name="password" autocomplete="new-password" required minlength="8">
            </div>
            <button type="submit" class="btn btn-primary">Create Account</button>
          </form>
        </div>
      </div>
    </div>
  `);

  // Tab switching
  document.querySelectorAll('.tab').forEach(btn => {
    btn.addEventListener('click', () => showAuth(btn.dataset.tab));
  });

  document.getElementById('login-form').addEventListener('submit', async e => {
    e.preventDefault();
    const alertEl = document.getElementById('login-alert');
    alertEl.classList.add('hidden');
    const btn = e.target.querySelector('button[type=submit]');
    btn.disabled = true;
    try {
      const data = await api('POST', '/auth/login', {
        username: e.target.username.value,
        password: e.target.password.value,
      });
      state.token    = data.token;
      state.username = data.username;
      localStorage.setItem('token', data.token);
      localStorage.setItem('username', data.username);
      showHome();
    } catch (err) {
      alertEl.textContent = err.message;
      alertEl.classList.remove('hidden');
    } finally {
      btn.disabled = false;
    }
  });

  document.getElementById('register-form').addEventListener('submit', async e => {
    e.preventDefault();
    const alertEl = document.getElementById('register-alert');
    alertEl.classList.add('hidden');
    const btn = e.target.querySelector('button[type=submit]');
    btn.disabled = true;
    try {
      await api('POST', '/auth/register', {
        username: e.target.username.value,
        password: e.target.password.value,
      });
      // Auto-login after register
      const data = await api('POST', '/auth/login', {
        username: e.target.username.value,
        password: e.target.password.value,
      });
      state.token    = data.token;
      state.username = data.username;
      localStorage.setItem('token', data.token);
      localStorage.setItem('username', data.username);
      showHome();
    } catch (err) {
      alertEl.textContent = err.message;
      alertEl.classList.remove('hidden');
    } finally {
      btn.disabled = false;
    }
  });
}

// ═══════════════════════════════════════════
//  Home view  (infant list)
// ═══════════════════════════════════════════
async function showHome() {
  setView(`
    <div class="app-header">
      <span style="font-size:1.3rem">🍼</span>
      <h1>Formula Tracker</h1>
      <button class="btn-icon" id="btn-logout" title="Sign out">⎋</button>
    </div>
    <div class="container"><div class="spinner"></div></div>
  `);

  document.getElementById('btn-logout').addEventListener('click', logout);

  let infants;
  try {
    infants = await api('GET', '/infants');
  } catch {
    showAuth();
    return;
  }

  const listHtml = infants.length
    ? infants.map(inf => `
        <button class="infant-item" data-infant-id="${inf.id}">
          <div class="infant-avatar">👶</div>
          <div class="infant-info">
            <div class="infant-name">${esc(inf.name)}</div>
            <div class="infant-meta">${inf.current_age_weeks} weeks old · ${inf.feeding_count} feeding${inf.feeding_count !== 1 ? 's' : ''} logged</div>
          </div>
          <div class="status-dot ${inf.ready ? 'ready' : ''}" title="${inf.ready ? 'Predictions active' : 'Collecting data'}"></div>
        </button>
      `).join('')
    : `<div class="empty-state">
         <div class="empty-icon">👶</div>
         <div class="empty-text">No infants yet.<br>Add one or join with an invite code.</div>
       </div>`;

  setView(`
    <div class="app-header">
      <span style="font-size:1.3rem">🍼</span>
      <h1>Formula Tracker</h1>
      <button class="btn-icon" id="btn-logout" title="Sign out">⎋</button>
    </div>
    <div class="container">
      <p class="text-muted mt-12" style="margin-bottom:14px">Welcome, ${esc(state.username)}</p>

      ${listHtml}

      <div class="card" id="add-infant-section">
        <div class="section-title">Add an Infant</div>
        <div id="add-alert" class="alert alert-error hidden"></div>
        <form id="add-infant-form">
          <div class="field">
            <label>Name</label>
            <input type="text" name="name" required placeholder="e.g. Baby Emma">
          </div>
          <div class="field">
            <label>Current age (weeks)</label>
            <input type="number" name="age_weeks" required min="0" max="52" placeholder="e.g. 6">
          </div>
          <button type="submit" class="btn btn-primary">Add Infant</button>
        </form>
      </div>

      <div class="divider">or</div>

      <div class="card">
        <div class="section-title">Join with Invite Code</div>
        <div id="join-alert" class="alert alert-error hidden"></div>
        <form id="join-form">
          <div class="field">
            <label>Invite Code</label>
            <input type="text" name="code" required placeholder="e.g. A3F9B2E1"
              style="letter-spacing:0.12em; text-transform:uppercase" maxlength="8">
          </div>
          <button type="submit" class="btn btn-outline">Join</button>
        </form>
      </div>
    </div>
  `);

  document.getElementById('btn-logout').addEventListener('click', logout);

  document.querySelectorAll('.infant-item').forEach(btn => {
    btn.addEventListener('click', () => showInfant(parseInt(btn.dataset.infantId)));
  });

  document.getElementById('add-infant-form').addEventListener('submit', async e => {
    e.preventDefault();
    const alertEl = document.getElementById('add-alert');
    alertEl.classList.add('hidden');
    try {
      await api('POST', '/infants', {
        name: e.target.name.value,
        age_weeks: parseInt(e.target.age_weeks.value),
      });
      showHome();
    } catch (err) {
      alertEl.textContent = err.message;
      alertEl.classList.remove('hidden');
    }
  });

  document.getElementById('join-form').addEventListener('submit', async e => {
    e.preventDefault();
    const alertEl = document.getElementById('join-alert');
    alertEl.classList.add('hidden');
    try {
      await api('POST', '/infants/join', { code: e.target.code.value });
      showHome();
    } catch (err) {
      alertEl.textContent = err.message;
      alertEl.classList.remove('hidden');
    }
  });
}

// ═══════════════════════════════════════════
//  Infant view
// ═══════════════════════════════════════════
async function showInfant(infantId) {
  state.pendingPrediction = null;

  setView(`
    <div class="app-header">
      <button class="btn-icon" id="btn-back">←</button>
      <h1>Loading…</h1>
    </div>
    <div class="container"><div class="spinner"></div></div>
  `);

  document.getElementById('btn-back').addEventListener('click', showHome);

  let infants, predData, feedings;
  try {
    [infants, predData, feedings] = await Promise.all([
      api('GET', '/infants'),
      api('GET', `/infants/${infantId}/predictions/latest`),
      api('GET', `/infants/${infantId}/feedings`),
    ]);
  } catch {
    showHome();
    return;
  }

  const infant = infants.find(i => i.id === infantId);
  if (!infant) { showHome(); return; }

  if (predData.ready && predData.prediction) {
    state.pendingPrediction = {
      id: predData.prediction.id,
      predicted_consumed_ml: predData.prediction.predicted_consumed_ml,
    };
  }

  renderInfantView(infant, predData, feedings);
}

function renderInfantView(infant, predData, feedings) {
  const predHtml   = predData.ready ? buildPredictionCard(predData.prediction) : buildProgressCard(predData.stats);
  const feedHtml   = buildFeedingList(feedings);
  const infantId   = infant.id;

  setView(`
    <div class="app-header">
      <button class="btn-icon" id="btn-back">←</button>
      <h1>${esc(infant.name)}</h1>
      <button class="btn-icon" id="btn-invite" title="Invite a caregiver">🔗</button>
    </div>

    <div class="container">
      <p class="text-muted mt-12" style="margin-bottom:14px">
        ${infant.current_age_weeks} weeks old
      </p>

      ${predHtml}

      <!-- Log feeding toggle button -->
      <button class="btn btn-green mt-12" id="btn-show-log" style="width:100%;margin-bottom:12px">
        + Log a Feeding
      </button>

      <!-- Log feeding form (hidden by default) -->
      <div class="log-form-card hidden" id="log-form-wrap">
        <div class="section-title">Log Feeding</div>
        <div id="log-alert" class="alert alert-error hidden"></div>
        <form id="log-form">
          <div class="field">
            <label>Time started</label>
            <input type="datetime-local" name="started_at" required value="${localDatetimeValue()}">
          </div>
          <div class="form-row">
            <div class="field">
              <label>Dosed (mL)</label>
              <input type="number" name="dosed_ml" required min="0" max="500" step="0.5"
                inputmode="decimal"
                placeholder="${predData.ready ? predData.prediction.predicted_dosed_ml : '—'}"
                ${predData.ready ? `value="${predData.prediction.predicted_dosed_ml}"` : ''}>
            </div>
            <div class="field">
              <label>Consumed (mL)</label>
              <input type="number" name="consumed_ml" required min="0" max="500" step="0.5"
                inputmode="decimal" placeholder="Actual amount">
            </div>
          </div>
          <div class="form-actions">
            <button type="button" class="btn btn-outline" id="btn-cancel-log">Cancel</button>
            <button type="submit" class="btn btn-primary">Save</button>
          </div>
        </form>
      </div>

      <!-- Invite section (hidden by default) -->
      <div class="card hidden" id="invite-wrap">
        <div class="section-title">Invite a Caregiver</div>
        <div id="invite-content">
          <button class="btn btn-outline" id="btn-gen-invite" style="width:100%">Generate Invite Code</button>
        </div>
      </div>

      <!-- Recent feedings -->
      <div class="card">
        <div class="section-title">Recent Feedings</div>
        ${feedHtml}
      </div>
    </div>
  `);

  document.getElementById('btn-back').addEventListener('click', showHome);

  document.getElementById('btn-show-log').addEventListener('click', () => {
    document.getElementById('log-form-wrap').classList.remove('hidden');
    document.getElementById('btn-show-log').classList.add('hidden');
  });

  document.getElementById('btn-cancel-log').addEventListener('click', () => {
    document.getElementById('log-form-wrap').classList.add('hidden');
    document.getElementById('btn-show-log').classList.remove('hidden');
    document.getElementById('log-alert').classList.add('hidden');
  });

  document.getElementById('log-form').addEventListener('submit', e => handleLogFeeding(e, infant.id));

  document.getElementById('btn-invite').addEventListener('click', () => {
    document.getElementById('invite-wrap').classList.toggle('hidden');
  });

  document.getElementById('btn-gen-invite').addEventListener('click', () => generateInvite(infant.id));
}

function buildPredictionCard(pred) {
  const isOverdue = new Date(pred.predicted_time) < new Date();
  return `
    <div class="prediction-card">
      <div class="label">Next Feeding</div>
      <div class="value">${isOverdue ? '⚠ Likely due now' : formatTime(pred.predicted_time)}</div>
      ${isOverdue ? '' : `<div class="sub">${formatTime(pred.predicted_time)}</div>`}
      <div class="prediction-row">
        <div>
          <div class="label">Prepare</div>
          <div class="value" style="font-size:1.3rem">${pred.predicted_dosed_ml} mL</div>
        </div>
        <div>
          <div class="label">Est. consumed</div>
          <div class="value" style="font-size:1.3rem">${pred.predicted_consumed_ml} mL</div>
        </div>
      </div>
    </div>
  `;
}

function buildProgressCard(stats) {
  if (!stats) return '';
  const feedPct  = clamp(stats.feeding_count / stats.threshold_feedings * 100, 0, 100);
  const daysPct  = clamp(stats.days_elapsed  / stats.threshold_days  * 100, 0, 100);
  const feedDone = stats.feeding_count >= stats.threshold_feedings;
  const daysDone = stats.days_elapsed  >= stats.threshold_days;
  return `
    <div class="progress-card">
      <div class="progress-title">📊 Collecting data for predictions</div>
      <div class="progress-row">
        <div class="progress-label">
          <span>Feedings logged</span>
          <span>${stats.feeding_count} / ${stats.threshold_feedings}</span>
        </div>
        <div class="progress-bar-bg">
          <div class="progress-bar-fill ${feedDone?'complete':''}" style="width:${feedPct}%"></div>
        </div>
      </div>
      <div class="progress-row">
        <div class="progress-label">
          <span>Days since first feeding</span>
          <span>${stats.days_elapsed} / ${stats.threshold_days}</span>
        </div>
        <div class="progress-bar-bg">
          <div class="progress-bar-fill ${daysDone?'complete':''}" style="width:${daysPct}%"></div>
        </div>
      </div>
      <p class="text-muted" style="font-size:0.82rem; margin-top:8px">
        Predictions activate once both thresholds are met.
      </p>
    </div>
  `;
}

function buildFeedingList(feedings) {
  if (!feedings.length) {
    return `<div class="empty-state" style="padding:20px 0">
      <div class="empty-text">No feedings logged yet.</div>
    </div>`;
  }
  return feedings.slice(0, 20).map(f => `
    <div class="feeding-item">
      <div class="feeding-dot">🍼</div>
      <div class="feeding-info">
        <div class="feeding-time">${formatDate(f.started_at)}</div>
        <div class="feeding-amounts">${f.consumed_ml} / ${f.dosed_ml} mL</div>
        <div class="feeding-by">by ${esc(f.logged_by_name)}</div>
      </div>
      <div class="waste-chip ${wasteClass(f.dosed_ml, f.consumed_ml)}">${wasteLabel(f.dosed_ml, f.consumed_ml)}</div>
    </div>
  `).join('');
}

async function handleLogFeeding(e, infantId) {
  e.preventDefault();
  const alertEl = document.getElementById('log-alert');
  alertEl.classList.add('hidden');
  const btn = e.target.querySelector('button[type=submit]');
  btn.disabled = true;

  const dosed    = parseFloat(e.target.dosed_ml.value);
  const consumed = parseFloat(e.target.consumed_ml.value);
  const startedAt = e.target.started_at.value; // datetime-local value

  try {
    const result = await api('POST', `/infants/${infantId}/feedings`, {
      started_at:  startedAt,
      dosed_ml:    dosed,
      consumed_ml: consumed,
    });

    // Update pending prediction if one exists
    if (state.pendingPrediction) {
      const diff = Math.abs(consumed - state.pendingPrediction.predicted_consumed_ml);
      const pct  = diff / state.pendingPrediction.predicted_consumed_ml;
      const status = pct <= 0.10 ? 'confirmed' : 'corrected';
      await api('PATCH', `/infants/${infantId}/predictions/${state.pendingPrediction.id}`, {
        status,
        feeding_id:  result.id,
        actual_time: startedAt,
      }).catch(() => {}); // non-critical
    }

    // Refresh infant view (will generate new prediction)
    showInfant(infantId);
  } catch (err) {
    alertEl.textContent = err.message;
    alertEl.classList.remove('hidden');
    btn.disabled = false;
  }
}

async function generateInvite(infantId) {
  const contentEl = document.getElementById('invite-content');
  try {
    const data = await api('POST', `/infants/${infantId}/invite`);
    const expires = new Date(data.expires_at).toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' });
    contentEl.innerHTML = `
      <div class="alert alert-info" style="font-size:0.85rem">Share this code — valid for 1 hour, single use.</div>
      <div class="invite-code">${esc(data.code)}</div>
      <div class="invite-expires">Expires at ${expires}</div>
      <button class="btn btn-outline" style="width:100%" id="btn-gen-invite">Generate New Code</button>
    `;
    document.getElementById('btn-gen-invite').addEventListener('click', () => generateInvite(infantId));
  } catch (err) {
    contentEl.innerHTML = `
      <div class="alert alert-error">${esc(err.message)}</div>
      <button class="btn btn-outline" style="width:100%" id="btn-gen-invite">Try Again</button>
    `;
    document.getElementById('btn-gen-invite').addEventListener('click', () => generateInvite(infantId));
  }
}

// ═══════════════════════════════════════════
//  Auth helpers
// ═══════════════════════════════════════════
async function logout() {
  try { await api('POST', '/auth/logout'); } catch {}
  state.token    = null;
  state.username = null;
  localStorage.removeItem('token');
  localStorage.removeItem('username');
  showAuth();
}

// ═══════════════════════════════════════════
//  Init
// ═══════════════════════════════════════════
if (state.token) {
  showHome();
} else {
  showAuth();
}
