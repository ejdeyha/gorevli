window.TrackerApp = window.TrackerApp || {};

window.TrackerApp.Cloud = (function () {
  const CLOUD_CFG_KEY = 'gorevli_cloud_config_v1';
  const TABLE_NAME = 'gorevli_sync';
  const DEFAULT_URL = 'https://vyotengmwcioudxdbono.supabase.co';
  const DEFAULT_KEY = 'sb_publishable_YjIO6DdyidozHnYsDcwGPQ_DIvqeWqa';

  let pushTimer = null;
  let isSyncing = false;
  let lastStatus = 'idle'; // 'idle' | 'syncing' | 'synced' | 'error'
  let lastSyncAt = null;
  let suppressAutoPush = false;

  function getConfig() {
    try {
      const raw = localStorage.getItem(CLOUD_CFG_KEY);
      if (!raw) return { url: DEFAULT_URL, anonKey: DEFAULT_KEY, syncKey: '', autoSync: true };
      const parsed = JSON.parse(raw);
      return {
        url: (parsed.url || DEFAULT_URL).trim().replace(/\/+$/, ''),
        anonKey: (parsed.anonKey || DEFAULT_KEY).trim(),
        syncKey: (parsed.syncKey || '').trim(),
        autoSync: parsed.autoSync !== false
      };
    } catch (e) {
      return { url: DEFAULT_URL, anonKey: DEFAULT_KEY, syncKey: '', autoSync: true };
    }
  }

  function saveConfig(cfg) {
    const clean = {
      url: (cfg.url || '').trim().replace(/\/+$/, ''),
      anonKey: (cfg.anonKey || '').trim(),
      syncKey: (cfg.syncKey || '').trim(),
      autoSync: cfg.autoSync !== false
    };
    localStorage.setItem(CLOUD_CFG_KEY, JSON.stringify(clean));
    updateIndicator();
    return clean;
  }

  function isConfigured() {
    const c = getConfig();
    return !!(c.url && c.anonKey && c.syncKey);
  }

  function updateIndicator() {
    const btn = document.getElementById('btn-cloud-sync');
    if (!btn) return;
    if (!isConfigured()) {
      btn.textContent = '☁️';
      btn.style.borderColor = '';
      btn.style.color = '';
      btn.title = 'Bulut Senkronizasyonu (Kurulmadı — Tıkla)';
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
      btn.title = 'Bulut senkronizasyon hatası — Ayarları kontrol et';
    } else {
      btn.textContent = '☁️✓';
      btn.style.borderColor = 'var(--green)';
      btn.style.color = 'var(--green)';
      const timeStr = lastSyncAt ? window.TrackerApp.Config.formatDateTimeTR(lastSyncAt) : 'Hazır';
      btn.title = `Bulut Senkron Aktif (Son: ${timeStr})`;
    }
  }

  function headers(cfg, extra) {
    const h = {
      apikey: cfg.anonKey,
      'Content-Type': 'application/json'
    };
    if (cfg.anonKey && cfg.anonKey.startsWith('eyJ')) {
      h.Authorization = 'Bearer ' + cfg.anonKey;
    }
    return Object.assign(h, extra || {});
  }

  async function pushToCloud(opts) {
    if (!isConfigured()) return { ok: false, error: 'Bulut ayarları eksik.' };
    if (isSyncing && !(opts && opts.force)) return { ok: false, error: 'Senkronizasyon zaten sürüyor.' };

    const cfg = getConfig();
    const S = window.TrackerApp.Storage;
    const state = S.getState();
    const nowIso = new Date().toISOString();
    state.lastModified = Date.now();

    isSyncing = true;
    lastStatus = 'syncing';
    updateIndicator();

    try {
      const endpoint = `${cfg.url}/rest/v1/${TABLE_NAME}`;
      const res = await fetch(endpoint, {
        method: 'POST',
        headers: headers(cfg, { Prefer: 'resolution=merge-duplicates,return=minimal' }),
        body: JSON.stringify({
          sync_key: cfg.syncKey,
          data: state,
          updated_at: nowIso
        })
      });

      if (!res.ok) {
        const errText = await res.text().catch(() => '');
        throw new Error(`HTTP ${res.status}: ${errText.slice(0, 140)}`);
      }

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
      return { ok: false, error: err.message || 'Bağlantı hatası' };
    }
  }

  async function pullFromCloud(opts) {
    if (!isConfigured()) return { ok: false, error: 'Bulut ayarları eksik.' };
    const cfg = getConfig();
    const S = window.TrackerApp.Storage;

    isSyncing = true;
    lastStatus = 'syncing';
    updateIndicator();

    try {
      const encodedKey = encodeURIComponent(cfg.syncKey);
      const endpoint = `${cfg.url}/rest/v1/${TABLE_NAME}?sync_key=eq.${encodedKey}&select=data,updated_at`;
      const res = await fetch(endpoint, {
        method: 'GET',
        headers: headers(cfg)
      });

      if (!res.ok) {
        const errText = await res.text().catch(() => '');
        throw new Error(`HTTP ${res.status}: ${errText.slice(0, 140)}`);
      }

      const rows = await res.json();
      if (!Array.isArray(rows) || rows.length === 0) {
        // Cloud has no record yet -> if autoInit, push current local data up!
        lastStatus = 'synced';
        lastSyncAt = Date.now();
        isSyncing = false;
        updateIndicator();
        if (opts && opts.pushIfEmpty) {
          return await pushToCloud({ force: true });
        }
        return { ok: true, empty: true };
      }

      const row = rows[0];
      const remoteData = row.data;
      const remoteTs = (remoteData && remoteData.lastModified) || (row.updated_at ? new Date(row.updated_at).getTime() : 0);
      const localState = S.getState();
      const localTs = localState.lastModified || 0;

      const forceApply = !!(opts && opts.force);
      if (forceApply || remoteTs > localTs || (localState.transactions.length === 0 && remoteData && remoteData.transactions && remoteData.transactions.length > 0)) {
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

      // Local is newer -> push local up if auto
      lastStatus = 'synced';
      lastSyncAt = Date.now();
      isSyncing = false;
      updateIndicator();
      if (localTs > remoteTs && !(opts && opts.noPushBack)) {
        await pushToCloud({ force: true });
      }
      return { ok: true, applied: false };
    } catch (err) {
      lastStatus = 'error';
      isSyncing = false;
      updateIndicator();
      console.error('Cloud pull error:', err);
      return { ok: false, error: err.message || 'Bağlantı hatası' };
    }
  }

  function scheduleAutoPush() {
    if (suppressAutoPush) return;
    const cfg = getConfig();
    if (!isConfigured() || !cfg.autoSync) return;
    if (pushTimer) clearTimeout(pushTimer);
    pushTimer = setTimeout(() => {
      pushToCloud();
    }, 1500);
  }

  function buildMagicLink() {
    const cfg = getConfig();
    if (!isConfigured()) return '';
    const payload = JSON.stringify({ u: cfg.url, k: cfg.anonKey, s: cfg.syncKey });
    const b64 = btoa(unescape(encodeURIComponent(payload)));
    const base = window.location.href.split('#')[0];
    return `${base}#sync=${b64}`;
  }

  function checkMagicLinkHash() {
    const hash = window.location.hash || '';
    if (!hash.startsWith('#sync=')) return false;
    try {
      const b64 = hash.slice(6);
      const json = decodeURIComponent(escape(atob(b64)));
      const parsed = JSON.parse(json);
      if (parsed && parsed.u && parsed.k && parsed.s) {
        saveConfig({ url: parsed.u, anonKey: parsed.k, syncKey: parsed.s, autoSync: true });
        // Clear sensitive hash from URL bar immediately
        if (window.history && window.history.replaceState) {
          window.history.replaceState(null, '', window.location.pathname + window.location.search);
        } else {
          window.location.hash = '';
        }
        return true;
      }
    } catch (e) {
      console.error('Magic link parse error:', e);
    }
    return false;
  }

  function openCloudModal() {
    const C = window.TrackerApp.Config;
    const UI = window.TrackerApp.UI;
    const cfg = getConfig();

    const sqlSnippet = `create table if not exists public.gorevli_sync (
  sync_key text primary key,
  data jsonb not null,
  updated_at timestamptz default now()
);
alter table public.gorevli_sync enable row level security;
create policy "gorevli_rw" on public.gorevli_sync
  for all using (true) with check (true);`;

    UI.openModal({
      title: '☁️ Bulut Senkronizasyonu (Supabase)',
      large: true,
      bodyHtml: `
        <p class="help-text" style="margin-top:0;">
          Telefon ve bilgisayar arasında otomatik veri eşitleme için ücretsiz <strong>Supabase</strong> projeni bağla.
          ${lastSyncAt ? `<br>Son senkron: <strong class="text-green">${C.formatDateTimeTR(lastSyncAt)}</strong>` : ''}
        </p>

        <div class="form-group">
          <label>Supabase Project URL</label>
          <input type="url" id="cl-url" value="${C.escapeHtml(cfg.url)}" placeholder="https://xxxxxxxxxxxx.supabase.co">
        </div>
        <div class="form-group">
          <label>Supabase Anon (Public) Key</label>
          <input type="text" id="cl-key" value="${C.escapeHtml(cfg.anonKey)}" placeholder="eyJhbGciOiJIUzI1NiIs...">
        </div>
        <div class="form-row">
          <div class="form-group">
            <label>Kişisel Senkron Anahtarı (Gizli PIN / Kelime)</label>
            <input type="text" id="cl-sync" value="${C.escapeHtml(cfg.syncKey)}" placeholder="Örn: mert-gorevli-2026-gizli">
            <span class="help-text">Telefon ve PC'de aynı anahtarı girerek verilerini eşlersin.</span>
          </div>
          <div class="form-group" style="justify-content:center;">
            <label class="flex items-center gap-2" style="cursor:pointer;margin-top:14px;">
              <input type="checkbox" id="cl-auto" ${cfg.autoSync ? 'checked' : ''} style="width:auto;">
              <span>Her değişiklikte otomatik kaydet</span>
            </label>
          </div>
        </div>

        <div class="flex flex-wrap gap-2 mb-3">
          <button type="button" class="btn btn-success btn-sm" id="cl-btn-save-sync">💾 Kaydet & Senkronize Et</button>
          <button type="button" class="btn btn-primary btn-sm" id="cl-btn-pull">⬇️ Buluttan Çek (Üzerine Yaz)</button>
          <button type="button" class="btn btn-amber btn-sm" id="cl-btn-push">⬆️ Buluta Gönder (Üzerine Yaz)</button>
          <button type="button" class="btn btn-sm" id="cl-btn-magic">🔗 Telefon Kurulum Linki Kopyala</button>
        </div>

        <details style="background:var(--bg-input);border:1px solid var(--border);border-radius:var(--radius-sm);padding:10px 12px;">
          <summary style="cursor:pointer;font-weight:600;color:var(--cyan);font-size:12.5px;">📋 Supabase Tablo Kurulum SQL Kodu (İlk kurulumda 1 kez çalıştır)</summary>
          <pre id="cl-sql-code" style="margin:10px 0 8px;padding:10px;background:#070a0f;border-radius:6px;overflow-x:auto;font-size:11.5px;color:#a5f3fc;">${C.escapeHtml(sqlSnippet)}</pre>
          <button type="button" class="btn btn-xs" id="cl-btn-copy-sql">SQL Kodunu Kopyala</button>
        </details>
      `,
      onOpen: ({ bodyEl }) => {
        function readForm() {
          return saveConfig({
            url: bodyEl.querySelector('#cl-url').value,
            anonKey: bodyEl.querySelector('#cl-key').value,
            syncKey: bodyEl.querySelector('#cl-sync').value,
            autoSync: bodyEl.querySelector('#cl-auto').checked
          });
        }

        bodyEl.querySelector('#cl-btn-save-sync').onclick = async () => {
          const c = readForm();
          if (!c.url || !c.anonKey || !c.syncKey) {
            UI.toast('URL, Anon Key ve Senkron Anahtarı alanlarının tümünü doldur.', 'danger');
            return;
          }
          UI.toast('Bulut bağlantısı test ediliyor...', 'info', 2000);
          const res = await pullFromCloud({ pushIfEmpty: true });
          if (res.ok) {
            UI.toast(res.applied ? 'Buluttaki güncel veriler çekildi!' : 'Bağlantı başarılı ve bulutla eşitlendi!', 'success');
            UI.closeModal();
          } else {
            UI.toast('Bağlantı hatası: ' + res.error, 'danger', 5000);
          }
        };

        bodyEl.querySelector('#cl-btn-pull').onclick = async () => {
          readForm();
          if (!isConfigured()) { UI.toast('Önce bağlantı bilgilerini gir.', 'danger'); return; }
          const res = await pullFromCloud({ force: true, noPushBack: true });
          if (res.ok) {
            UI.toast(res.empty ? 'Bulutta bu anahtar için henüz kayıt yok.' : 'Buluttaki veriler cihaza yüklendi!', res.empty ? 'warning' : 'success');
            if (!res.empty) UI.closeModal();
          } else {
            UI.toast('Çekme hatası: ' + res.error, 'danger', 5000);
          }
        };

        bodyEl.querySelector('#cl-btn-push').onclick = async () => {
          readForm();
          if (!isConfigured()) { UI.toast('Önce bağlantı bilgilerini gir.', 'danger'); return; }
          const res = await pushToCloud({ force: true });
          if (res.ok) {
            UI.toast('Bu cihazdaki veriler buluta kaydedildi!', 'success');
          } else {
            UI.toast('Gönderme hatası: ' + res.error, 'danger', 5000);
          }
        };

        bodyEl.querySelector('#cl-btn-magic').onclick = () => {
          readForm();
          if (!isConfigured()) { UI.toast('Önce URL, Anon Key ve Senkron Anahtarını gir.', 'danger'); return; }
          const link = buildMagicLink();
          if (navigator.clipboard && navigator.clipboard.writeText) {
            navigator.clipboard.writeText(link).then(() => {
              UI.toast('Telefon kurulum linki kopyalandı! (Web adresindeyken kopyalayıp telefonda aç.)', 'success', 4500);
            }).catch(() => {
              UI.toast('Kopyalanamadı, tarayıcı izin vermedi.', 'warning');
            });
          } else {
            UI.toast('Pano erişimi yok; web sitesi üzerinden kopyala.', 'warning');
          }
        };

        bodyEl.querySelector('#cl-btn-copy-sql').onclick = () => {
          if (navigator.clipboard && navigator.clipboard.writeText) {
            navigator.clipboard.writeText(sqlSnippet).then(() => {
              UI.toast('SQL kodu kopyalandı!', 'success');
            });
          }
        };
      },
      buttons: [{ label: 'Kapat', cls: 'btn' }]
    });
  }

  async function init() {
    const fromMagic = checkMagicLinkHash();
    updateIndicator();
    if (isConfigured()) {
      const res = await pullFromCloud({ pushIfEmpty: true });
      if (fromMagic && res.ok) {
        window.TrackerApp.UI.toast('Telefon bulut bağlantısı otomatik kuruldu ve veriler eşitlendi!', 'success', 4000);
      }
    }
  }

  return {
    getConfig,
    saveConfig,
    isConfigured,
    pushToCloud,
    pullFromCloud,
    scheduleAutoPush,
    openCloudModal,
    init
  };
})();
