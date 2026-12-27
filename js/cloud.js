window.TrackerApp = window.TrackerApp || {};

window.TrackerApp.Cloud = (function () {
  const SUPABASE_URL = 'https://vyotengmwcioudxdbono.supabase.co';
  const SUPABASE_KEY = 'sb_publishable_YjIO6DdyidozHnYsDcwGPQ_DIvqeWqa';
  const AUTH_STORAGE_KEY = 'gorevli_auth_session_v1';

  let pushTimer = null;
  let isSyncing = false;
  let lastStatus = 'idle'; // 'idle' | 'syncing' | 'synced' | 'error'
  let lastSyncAt = null;
  let suppressAutoPush = false;
  let activePassHash = null;
  let activeUsername = '';

  // Pure-JS SHA-256 so hashing works identically on both file:// and https://
  function sha256Hex(ascii) {
    function rightRotate(value, amount) {
      return (value >>> amount) | (value << (32 - amount));
    }
    const maxWord = Math.pow(2, 32);
    const words = [];
    const utf8 = unescape(encodeURIComponent(ascii));
    const asciiBitLength = utf8.length * 8;
    const hash = [
      0x6a09e667, 0xbb67ae85, 0x3c6ef372, 0xa54ff53a,
      0x510e527f, 0x9b05688c, 0x1f83d9ab, 0x5be0cd19
    ];
    const k = [
      0x428a2f98, 0x71374491, 0xb5c0fbcf, 0xe9b5dba5, 0x3956c25b, 0x59f111f1, 0x923f82a4, 0xab1c5ed5,
      0xd807aa98, 0x12835b01, 0x243185be, 0x550c7dc3, 0x72be5d74, 0x80deb1fe, 0x9bdc06a7, 0xc19bf174,
      0xe49b69c1, 0xefbe4786, 0x0fc19dc6, 0x240ca1cc, 0x2de92c6f, 0x4a7484aa, 0x5cb0a9dc, 0x76f988da,
      0x983e5152, 0xa831c66d, 0xb00327c8, 0xbf597fc7, 0xc6e00bf3, 0xd5a79147, 0x06ca6351, 0x14292967,
      0x27b70a85, 0x2e1b2138, 0x4d2c6dfc, 0x53380d13, 0x650a7354, 0x766a0abb, 0x81c2c92e, 0x92722c85,
      0xa2bfe8a1, 0xa81a664b, 0xc24b8b70, 0xc76c51a3, 0xd192e819, 0xd6990624, 0xf40e3585, 0x106aa070,
      0x19a4c116, 0x1e376c08, 0x2748774c, 0x34b0bcb5, 0x391c0cb3, 0x4ed8aa4a, 0x5b9cca4f, 0x682e6ff3,
      0x748f82ee, 0x78a5636f, 0x84c87814, 0x8cc70208, 0x90befffa, 0xa4506ceb, 0xbef9a3f7, 0xc67178f2
    ];

    let msg = utf8 + '\x80';
    while ((msg.length % 64) - 56) msg += '\x00';
    for (let i = 0; i < msg.length; i++) {
      const j = msg.charCodeAt(i);
      words[i >> 2] |= j << (((3 - i) % 4) * 8);
    }
    words[words.length] = (asciiBitLength / maxWord) | 0;
    words[words.length] = asciiBitLength;

    for (let j = 0; j < words.length;) {
      const w = words.slice(j, (j += 16));
      const oldHash = hash.slice(0);
      for (let i = 0; i < 64; i++) {
        const w15 = w[i - 15], w2 = w[i - 2];
        const a = hash[0], e = hash[4];
        const temp1 = hash[7] +
          (rightRotate(e, 6) ^ rightRotate(e, 11) ^ rightRotate(e, 25)) +
          ((e & hash[5]) ^ (~e & hash[6])) +
          k[i] +
          (w[i] = i < 16 ? w[i] : (
            w[i - 16] +
            (rightRotate(w15, 7) ^ rightRotate(w15, 18) ^ (w15 >>> 3)) +
            w[i - 7] +
            (rightRotate(w2, 17) ^ rightRotate(w2, 19) ^ (w2 >>> 10))
          ) | 0);
        const temp2 = (rightRotate(a, 2) ^ rightRotate(a, 13) ^ rightRotate(a, 22)) +
          ((a & hash[1]) ^ (a & hash[2]) ^ (hash[1] & hash[2]));
        hash.unshift((temp1 + temp2) | 0);
        hash[4] = (hash[4] + temp1) | 0;
        hash.pop();
      }
      for (let i = 0; i < 8; i++) hash[i] = (hash[i] + oldHash[i]) | 0;
    }

    let result = '';
    for (let i = 0; i < 8; i++) {
      for (let j = 3; j >= 0; j--) {
        const b = (hash[i] >> (j * 8)) & 255;
        result += (b < 16 ? '0' : '') + b.toString(16);
      }
    }
    return result;
  }

  function computeAuthHash(username, password) {
    return sha256Hex(`${String(username || '').trim().toLowerCase()}:${String(password || '')}:gorevli-auth-v1`);
  }

  function loadStoredSession() {
    try {
      const raw = localStorage.getItem(AUTH_STORAGE_KEY) || sessionStorage.getItem(AUTH_STORAGE_KEY);
      if (!raw) return null;
      const parsed = JSON.parse(raw);
      if (parsed && parsed.hash && parsed.hash.length === 64) {
        return parsed;
      }
    } catch (e) {}
    return null;
  }

  function saveStoredSession(username, hash, remember) {
    const payload = JSON.stringify({ username, hash });
    if (remember) {
      localStorage.setItem(AUTH_STORAGE_KEY, payload);
      sessionStorage.removeItem(AUTH_STORAGE_KEY);
    } else {
      sessionStorage.setItem(AUTH_STORAGE_KEY, payload);
      localStorage.removeItem(AUTH_STORAGE_KEY);
    }
  }

  function clearStoredSession() {
    localStorage.removeItem(AUTH_STORAGE_KEY);
    sessionStorage.removeItem(AUTH_STORAGE_KEY);
  }

  function isAuthenticated() {
    return !!activePassHash;
  }

  function rpcHeaders() {
    return {
      apikey: SUPABASE_KEY,
      'Content-Type': 'application/json'
    };
  }

  async function callRpc(fnName, body) {
    const res = await fetch(`${SUPABASE_URL}/rest/v1/rpc/${fnName}`, {
      method: 'POST',
      headers: rpcHeaders(),
      body: JSON.stringify(body)
    });
    const text = await res.text();
    let json = null;
    try { json = text ? JSON.parse(text) : null; } catch (e) {}
    if (!res.ok) {
      const msg = (json && (json.message || json.error)) || `HTTP ${res.status}`;
      const err = new Error(msg);
      err.status = res.status;
      err.code = json && json.code;
      throw err;
    }
    return json;
  }

  function updateIndicator() {
    const btn = document.getElementById('btn-cloud-sync');
    if (!btn) return;
    if (!activePassHash) {
      btn.textContent = '☁️';
      btn.style.borderColor = '';
      btn.style.color = '';
      btn.title = 'Bulut Senkronizasyonu';
      return;
    }
    if (lastStatus === 'syncing') {
      btn.textContent = '🔄';
      btn.style.borderColor = 'var(--amber)';
      btn.style.color = 'var(--amber)';
      btn.title = 'Bulutla senkronize ediliyor...';
    } else if (lastStatus === 'error') {
      btn.textContent = '☁️!';
      btn.style.borderColor = 'var(--red)';
      btn.style.color = 'var(--red)';
      btn.title = 'Bulut senkron hatası (çevrimdışı olabilirsin)';
    } else {
      btn.textContent = '☁️✓';
      btn.style.borderColor = 'var(--green)';
      btn.style.color = 'var(--green)';
      const timeStr = lastSyncAt ? window.TrackerApp.Config.formatDateTimeTR(lastSyncAt) : 'Hazır';
      btn.title = `Bulut Senkron Aktif (${activeUsername}) — Son: ${timeStr}`;
    }
  }

  async function pushToCloud(opts) {
    if (!activePassHash) return { ok: false, error: 'Oturum açık değil.' };
    if (isSyncing && !(opts && opts.force)) return { ok: false, error: 'Senkron sürüyor.' };

    const S = window.TrackerApp.Storage;
    const state = S.getState();
    state.lastModified = Date.now();

    isSyncing = true;
    lastStatus = 'syncing';
    updateIndicator();

    try {
      await callRpc('gorevli_push', {
        p_pass_hash: activePassHash,
        p_data: state
      });
      lastStatus = 'synced';
      lastSyncAt = Date.now();
      isSyncing = false;
      updateIndicator();
      return { ok: true };
    } catch (err) {
      lastStatus = 'error';
      isSyncing = false;
      updateIndicator();
      console.error('Cloud push error:', err);
      return { ok: false, error: err.message, unauthorized: err.code === '42501' || (err.message || '').includes('UNAUTHORIZED') };
    }
  }

  function hasUserData(st) {
    if (!st || typeof st !== 'object') return false;
    if (st.balance && st.balance !== 0) return true;
    if (Array.isArray(st.transactions) && st.transactions.length > 0) return true;
    if (st.mobileGames && ((st.mobileGames.active && st.mobileGames.active.length > 0) || (st.mobileGames.completed && st.mobileGames.completed.length > 0))) return true;
    if (st.pcGames && Array.isArray(st.pcGames.games) && (st.pcGames.games.length > 2 || st.pcGames.games.some((g) => (g.totalHours || 0) > 0 || (g.tasks && g.tasks.length > 0)))) return true;
    if (st.miniSeries && Array.isArray(st.miniSeries.items) && st.miniSeries.items.length > 0) return true;
    if (st.streaming && ['netflix', 'prime', 'hbo'].some((p) => st.streaming[p] && st.streaming[p].items && st.streaming[p].items.length > 0)) return true;
    if (st.study && ((st.study.tasks && st.study.tasks.length > 0) || (st.study.courses && st.study.courses.length > 0))) return true;
    if (st.videoCreator && ((st.videoCreator.videos && st.videoCreator.videos.length > 0) || (st.videoCreator.channels && st.videoCreator.channels.length > 0))) return true;
    if (st.youtubeWatch && Array.isArray(st.youtubeWatch.logs) && st.youtubeWatch.logs.length > 0) return true;
    if (st.duolingo && Array.isArray(st.duolingo.logs) && st.duolingo.logs.length > 0) return true;
    if (st.market && ((st.market.purchases && st.market.purchases.length > 0) || (st.market.customRewards && st.market.customRewards.length > 0))) return true;
    return false;
  }

  async function pullFromCloud(opts) {
    const passHash = (opts && opts.passHash) || activePassHash;
    if (!passHash) return { ok: false, error: 'Oturum açık değil.' };

    const S = window.TrackerApp.Storage;
    const C = window.TrackerApp.Config;
    isSyncing = true;
    lastStatus = 'syncing';
    updateIndicator();

    try {
      const result = await callRpc('gorevli_pull', { p_pass_hash: passHash });
      const localState = S.getState();
      const localHasData = hasUserData(localState);

      if (!result || result.empty || !result.data) {
        lastStatus = 'synced';
        lastSyncAt = Date.now();
        isSyncing = false;
        updateIndicator();
        // NEVER push an empty state to cloud automatically!
        if (opts && opts.pushIfEmpty && localHasData) {
          activePassHash = passHash;
          await pushToCloud({ force: true });
        }
        return { ok: true, empty: true };
      }

      const remoteData = result.data;
      const remoteHasData = hasUserData(remoteData);
      const remoteTs = (remoteData && remoteData.lastModified) || (result.updated_at ? new Date(result.updated_at).getTime() : 0);
      const localTs = localState.lastModified || 0;
      const forceApply = !!(opts && opts.force);

      // CRITICAL PROTECTION: Never overwrite non-empty local data with empty remote data!
      if (!forceApply && localHasData && !remoteHasData) {
        lastStatus = 'synced';
        lastSyncAt = Date.now();
        isSyncing = false;
        updateIndicator();
        activePassHash = passHash;
        await pushToCloud({ force: true });
        return { ok: true, applied: false, pushedLocal: true };
      }

      if (forceApply || (remoteHasData && !localHasData) || (remoteHasData && remoteTs > localTs)) {
        // Save emergency pre-sync backup in localStorage before overwriting
        try {
          const prevRaw = localStorage.getItem(C.STORAGE_KEY);
          if (prevRaw && localHasData) {
            localStorage.setItem('gorevli_pre_sync_backup_v1', prevRaw);
          }
        } catch (e) {}

        suppressAutoPush = true;
        try {
          S.importJSON(JSON.stringify(remoteData));
        } finally {
          suppressAutoPush = false;
        }
        if (window.TrackerApp.App) window.TrackerApp.App.refresh();
        lastStatus = 'synced';
        lastSyncAt = Date.now();
        isSyncing = false;
        updateIndicator();
        return { ok: true, applied: true };
      }

      lastStatus = 'synced';
      lastSyncAt = Date.now();
      isSyncing = false;
      updateIndicator();
      if (localHasData && localTs > remoteTs && !(opts && opts.noPushBack)) {
        activePassHash = passHash;
        await pushToCloud({ force: true });
      }
      return { ok: true, applied: false };
    } catch (err) {
      lastStatus = 'error';
      isSyncing = false;
      updateIndicator();
      const unauth = err.code === '42501' || (err.message || '').includes('UNAUTHORIZED');
      return { ok: false, error: err.message, unauthorized: unauth };
    }
  }

  function scheduleAutoPush() {
    if (suppressAutoPush || !activePassHash) return;
    if (pushTimer) clearTimeout(pushTimer);
    pushTimer = setTimeout(() => {
      pushToCloud();
    }, 1500);
  }

  function showGate(errorMsg) {
    const gate = document.getElementById('auth-gate');
    const shell = document.getElementById('app-shell');
    const errEl = document.getElementById('auth-error');
    if (shell) shell.style.display = 'none';
    if (gate) gate.classList.remove('hidden');
    if (errEl) {
      if (errorMsg) {
        errEl.textContent = errorMsg;
        errEl.classList.remove('hidden');
      } else {
        errEl.classList.add('hidden');
      }
    }
  }

  function unlockApp() {
    const gate = document.getElementById('auth-gate');
    const shell = document.getElementById('app-shell');
    if (gate) gate.classList.add('hidden');
    if (shell) shell.style.display = '';
    updateIndicator();
    if (window.TrackerApp.App) window.TrackerApp.App.refresh();
  }

  function logout() {
    activePassHash = null;
    activeUsername = '';
    clearStoredSession();
    showGate('');
    const passIn = document.getElementById('auth-pass');
    if (passIn) passIn.value = '';
  }

  function openCloudModal() {
    const C = window.TrackerApp.Config;
    const UI = window.TrackerApp.UI;

    UI.openModal({
      title: '☁️ Bulut Senkronizasyonu & Güvenlik',
      bodyHtml: `
        <div class="preview-box success mb-3">
          <span>Aktif Hesap: <strong>${C.escapeHtml(activeUsername || 'ejdeyha')}</strong></span>
          <span class="badge badge-green">${lastSyncAt ? 'Son: ' + C.formatDateTimeTR(lastSyncAt) : 'Bağlı'}</span>
        </div>

        <div class="flex flex-wrap gap-2 mb-4">
          <button type="button" class="btn btn-primary btn-sm" id="cl-sync-now">🔄 Şimdi Eşitle</button>
          <button type="button" class="btn btn-success btn-sm" id="cl-pull-force">⬇️ Buluttan Çek</button>
          <button type="button" class="btn btn-amber btn-sm" id="cl-push-force">⬆️ Buluta Gönder</button>
          <button type="button" class="btn btn-danger btn-sm" id="cl-logout-btn">🔒 Kilitle / Çıkış</button>
        </div>

        <div style="border-top:1px solid var(--border);padding-top:14px;">
          <h4 style="margin:0 0 10px;font-size:14px;color:var(--cyan);">🔑 Giriş Bilgilerini Değiştir</h4>
          <div class="form-row">
            <div class="form-group">
              <label>Kullanıcı Adı</label>
              <input type="text" id="cl-new-user" value="${C.escapeHtml(activeUsername || 'ejdeyha')}">
            </div>
            <div class="form-group">
              <label>Mevcut Şifre</label>
              <input type="password" id="cl-old-pass" placeholder="Mevcut şifren">
            </div>
          </div>
          <div class="form-group">
            <label>Yeni Şifre (En az 6 karakter)</label>
            <input type="password" id="cl-new-pass" placeholder="Yeni şifren">
          </div>
          <button type="button" class="btn btn-primary btn-sm" id="cl-change-pass-btn">Şifreyi Güncelle</button>
        </div>
      `,
      onOpen: ({ bodyEl }) => {
        bodyEl.querySelector('#cl-sync-now').onclick = async () => {
          const res = await pullFromCloud({ pushIfEmpty: true });
          if (res.ok) UI.toast(res.applied ? 'Buluttaki güncel veriler çekildi!' : 'Veriler bulutla eşitlendi!', 'success');
          else UI.toast('Eşitleme hatası: ' + res.error, 'danger');
        };
        bodyEl.querySelector('#cl-pull-force').onclick = async () => {
          const res = await pullFromCloud({ force: true, noPushBack: true });
          if (res.ok) {
            UI.toast(res.empty ? 'Bulutta henüz kayıt yok.' : 'Buluttaki veriler yüklendi!', res.empty ? 'warning' : 'success');
            if (!res.empty) UI.closeModal();
          } else UI.toast('Çekme hatası: ' + res.error, 'danger');
        };
        bodyEl.querySelector('#cl-push-force').onclick = async () => {
          const res = await pushToCloud({ force: true });
          if (res.ok) UI.toast('Bu cihazdaki veriler buluta kaydedildi!', 'success');
          else UI.toast('Gönderme hatası: ' + res.error, 'danger');
        };
        bodyEl.querySelector('#cl-logout-btn').onclick = () => {
          UI.closeModal();
          logout();
        };
        bodyEl.querySelector('#cl-change-pass-btn').onclick = async () => {
          const newUser = bodyEl.querySelector('#cl-new-user').value.trim();
          const oldPass = bodyEl.querySelector('#cl-old-pass').value;
          const newPass = bodyEl.querySelector('#cl-new-pass').value;
          if (!newUser || !oldPass || newPass.length < 6) {
            UI.toast('Kullanıcı adı, mevcut şifre ve en az 6 karakterli yeni şifre gir.', 'danger');
            return;
          }
          const oldHash = computeAuthHash(activeUsername || newUser, oldPass);
          const newHash = computeAuthHash(newUser, newPass);
          if (oldHash !== activePassHash) {
            UI.toast('Mevcut şifre hatalı!', 'danger');
            return;
          }
          try {
            await callRpc('gorevli_change_password', { p_old_hash: oldHash, p_new_hash: newHash });
            activePassHash = newHash;
            activeUsername = newUser;
            const remembered = !!localStorage.getItem(AUTH_STORAGE_KEY);
            saveStoredSession(newUser, newHash, remembered);
            UI.toast('Giriş bilgilerin güvenle güncellendi!', 'success');
            UI.closeModal();
          } catch (err) {
            UI.toast('Şifre güncellenemedi: ' + err.message, 'danger');
          }
        };
      },
      buttons: [{ label: 'Kapat', cls: 'btn' }]
    });
  }

  async function initAuthGate() {
    const form = document.getElementById('auth-form');
    const userIn = document.getElementById('auth-user');
    const passIn = document.getElementById('auth-pass');
    const remIn = document.getElementById('auth-remember');
    const submitBtn = document.getElementById('auth-submit-btn');

    if (form) {
      form.addEventListener('submit', async (e) => {
        e.preventDefault();
        const u = (userIn.value || '').trim();
        const p = passIn.value || '';
        if (!u || !p) {
          showGate('Kullanıcı adı ve şifre girin.');
          return;
        }
        submitBtn.disabled = true;
        submitBtn.textContent = '🔄 Doğrulanıyor...';
        const hash = computeAuthHash(u, p);
        const res = await pullFromCloud({ passHash: hash, pushIfEmpty: true });
        submitBtn.disabled = false;
        submitBtn.textContent = '🔓 Giriş Yap & Eşitle';

        if (!res.ok) {
          if (res.unauthorized) {
            showGate('Hatalı kullanıcı adı veya şifre!');
          } else {
            showGate('Bağlantı hatası: ' + res.error);
          }
          return;
        }

        activePassHash = hash;
        activeUsername = u;
        saveStoredSession(u, hash, !!(remIn && remIn.checked));
        unlockApp();
        if (window.TrackerApp.UI) {
          window.TrackerApp.UI.toast(
            res.applied ? 'Giriş yapıldı ve buluttaki veriler eşitlendi!' : 'Giriş yapıldı ve bulutla senkronize edildi!',
            'success'
          );
        }
      });
    }

    // Auto-unlock if a valid saved session exists
    const stored = loadStoredSession();
    if (stored) {
      if (userIn) userIn.value = stored.username || '';
      const res = await pullFromCloud({ passHash: stored.hash, pushIfEmpty: true });
      if (res.ok) {
        activePassHash = stored.hash;
        activeUsername = stored.username || 'ejdeyha';
        unlockApp();
        return;
      }
      if (res.unauthorized) {
        clearStoredSession();
        showGate('Şifre değişmiş veya oturum geçersiz. Tekrar giriş yap.');
        return;
      }
      // Network offline fallback: allow unlocking if stored hash exists locally
      activePassHash = stored.hash;
      activeUsername = stored.username || 'ejdeyha';
      unlockApp();
      return;
    }

    showGate('');
  }

  return {
    isAuthenticated,
    pushToCloud,
    pullFromCloud,
    scheduleAutoPush,
    openCloudModal,
    logout,
    init: initAuthGate
  };
})();
