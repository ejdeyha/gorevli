window.TrackerApp = window.TrackerApp || {};
window.TrackerApp.Modules = window.TrackerApp.Modules || {};

window.TrackerApp.Modules.youtubeWatch = (function () {
  const C = window.TrackerApp.Config;
  const S = window.TrackerApp.Storage;
  const UI = window.TrackerApp.UI;

  function logWatchSession(opts) {
    // opts: { hours, minutes, note, silent }
    const state = S.getState();
    const totalMins = opts.minutes != null ? Math.round(Number(opts.minutes) || 0) : C.hoursToMinutes(opts.hours);
    const hours = C.round2(totalMins / 60);
    if (totalMins <= 0) return { ok: false, error: 'Geçerli bir dakika girin.' };

    const availInvMins = Math.round(state.inventory.entertainmentWatch || 0);
    if (availInvMins < totalMins) {
      return {
        ok: false,
        error: `Yetersiz Eğlence İçeriği hakkı! Mevcut: ${C.formatMinutes(availInvMins)}. Önce Market'ten 60 dk paket satın al.`
      };
    }

    state.inventory.entertainmentWatch = Math.max(0, availInvMins - totalMins);
    state.youtubeWatch.stats.totalHours = C.round2(state.youtubeWatch.stats.totalHours + hours);
    state.youtubeWatch.logs.unshift({
      id: C.uid('ytw'),
      hours,
      minutes: totalMins,
      pointsDelta: 0,
      usedInventory: true,
      note: opts.note || '',
      dateStr: C.todayISO(),
      createdAt: Date.now()
    });

    S.addTransaction({
      module: 'youtubeWatch',
      description: `YouTube İzleme: ${C.formatMinutes(totalMins)}${opts.note ? ' — ' + opts.note : ''} (Eğlence Hakkından -${C.formatMinutes(totalMins)})`,
      points: 0,
      type: 'info',
      silent: opts.silent
    });

    return { ok: true, pointsDelta: 0 };
  }

  function getPeriodHours() {
    const logs = S.getState().youtubeWatch.logs;
    const today = C.todayISO();
    const nowDate = new Date(today + 'T00:00:00');
    let todayH = 0;
    let weekH = 0;
    logs.forEach((l) => {
      if (l.dateStr === today) todayH += l.hours;
      const d = new Date(l.dateStr + 'T00:00:00');
      const diff = (nowDate - d) / 86400000;
      if (diff >= 0 && diff < 7) weekH += l.hours;
    });
    return { todayH: C.round2(todayH), weekH: C.round2(weekH) };
  }

  function render(container) {
    const state = S.getState();
    const rate = Number(state.settings.youtubeWatchHourlyCost) || 10;
    const yt = state.youtubeWatch;
    const periods = getPeriodHours();
    const availInvMins = Math.round(state.inventory.entertainmentWatch || 0);

    container.innerHTML = `
      <div class="page-header">
        <div class="page-title-wrap">
          <h1><span>▶️</span> YouTube İzleme Görevlisi</h1>
          <p class="page-subtitle">YouTube tüketim süresi sadece Market'ten alınan Eğlence İçeriği hakkından dakika bazlı düşülür (1 dk = 1 P).</p>
        </div>
        <div class="page-actions">
          <button class="btn" id="ytw-btn-fin">📊 Gelir/Gider</button>
          <button class="btn btn-amber" id="ytw-btn-market">🛒 Marketten Hak Al</button>
        </div>
      </div>

      <div class="stats-grid">
        ${UI.statCard('Bugün İzlenen', C.formatHours(periods.todayH), 'Günlük tüketim', 'var(--amber)')}
        ${UI.statCard('Bu Hafta / Toplam', C.formatHours(periods.weekH), `Genel Toplam: ${C.formatHours(yt.stats.totalHours)}`, 'var(--cyan)', 'text-cyan')}
        ${UI.statCard('Eğlence Gideri', `-${C.formatPoints(yt.stats.spentPoints)}`, `Tarife: -${rate} P / 60 dk (1 P/dk)`, 'var(--red)', 'text-red')}
        ${UI.statCard('Eğlence İçeriği Hakkı', C.formatMinutes(availInvMins), 'YouTube, Dizi & Mini ortak hak', 'var(--green)', 'text-green')}
      </div>

      <div class="card mb-4">
        <div class="card-header"><h3 class="card-title">⏱️ YouTube İzleme Süresi Gir (Dakika)</h3></div>
        <div class="form-row">
          <div class="form-group">
            <label>Süre (Dakika) *</label>
            <input type="number" id="ytw-mins" value="30" min="1" step="1" placeholder="Örn: 25">
          </div>
          <div class="form-group">
            <label>Not (Opsiyonel)</label>
            <input type="text" id="ytw-note" placeholder="Örn: Akşam videoları...">
          </div>
        </div>
        <div id="ytw-preview" class="preview-box mb-3"></div>
        <button class="btn btn-primary" id="ytw-submit">Süreyi İşle</button>
      </div>

      <div class="card">
        <div class="card-header"><h3 class="card-title">Son İzleme Kayıtları</h3></div>
        ${yt.logs.length ? `
          <div class="table-wrap">
            <table>
              <thead>
                <tr><th>Tarih</th><th>Süre</th><th>Not</th><th>Maliyet</th><th>Aksiyon</th></tr>
              </thead>
              <tbody>
                ${yt.logs.slice(0, 30).map((l) => `
                  <tr>
                    <td>${C.formatDateTR(l.dateStr)}</td>
                    <td><strong>${l.minutes ? C.formatMinutes(l.minutes) : C.formatHours(l.hours)}</strong></td>
                    <td>${C.escapeHtml(l.note || '-')}</td>
                    <td>${l.usedInventory ? '<span class="badge badge-green">Envanter (0 P)</span>' : `<span class="text-red"><strong>${C.formatPoints(l.pointsDelta)}</strong></span>`}</td>
                    <td>
                      <div class="flex gap-2">
                        <button class="btn btn-amber btn-xs" data-yt-undo="${l.id}" title="Süreyi ve Puanı/Hakkı Geri Al">↩️ Geri Al</button>
                        <button class="btn btn-danger btn-xs" data-yt-del="${l.id}" title="Sadece Kaydı Sil">🗑️</button>
                      </div>
                    </td>
                  </tr>
                `).join('')}
              </tbody>
            </table>
          </div>
        ` : '<div class="help-text">Henüz YouTube izleme kaydı yok.</div>'}
      </div>
    `;

    container.querySelector('#ytw-btn-fin').onclick = () => UI.showModuleFinanceModal('youtubeWatch', 'YouTube & Eğlence');
    container.querySelector('#ytw-btn-market').onclick = () => window.TrackerApp.App.navigate('market');

    const mEl = container.querySelector('#ytw-mins');
    const prevEl = container.querySelector('#ytw-preview');

    function updatePreview() {
      const totalMins = Math.max(0, Math.round(parseFloat(mEl.value) || 0));
      const canInv = totalMins > 0 && availInvMins >= totalMins;
      if (canInv) {
        prevEl.className = 'preview-box success mb-3';
        prevEl.innerHTML = `<span>Eğlence Hakkından düşülecek: <strong>${C.formatMinutes(totalMins)}</strong> (Kalan: ${C.formatMinutes(availInvMins - totalMins)})</span><strong class="text-green">✓ Hazır</strong>`;
      } else {
        prevEl.className = 'preview-box danger mb-3';
        prevEl.innerHTML = `<span>Yetersiz Eğlence Hakkı! Mevcut: <strong>${C.formatMinutes(availInvMins)}</strong></span><strong class="text-red">Market'ten al</strong>`;
      }
    }

    mEl.oninput = updatePreview;
    updatePreview();

    container.querySelector('#ytw-submit').onclick = () => {
      const totalMins = Math.max(0, Math.round(parseFloat(mEl.value) || 0));
      if (totalMins <= 0) { UI.toast('Geçerli bir dakika girin.', 'danger'); return; }
      const note = container.querySelector('#ytw-note').value.trim();
      const res = logWatchSession({ minutes: totalMins, note });
      if (!res.ok) {
        UI.toast(res.error, 'danger', 4500);
        return;
      }
      UI.toast(`YouTube süresi işlendi (-${C.formatMinutes(totalMins)} eğlence hakkından)`, 'success');
      window.TrackerApp.App.refresh();
    };

    container.querySelectorAll('[data-yt-undo]').forEach((b) => {
      b.onclick = () => {
        const idx = yt.logs.findIndex((x) => x.id === b.dataset.ytUndo);
        if (idx === -1) return;
        const l = yt.logs[idx];
        yt.stats.totalHours = Math.max(0, C.round2((yt.stats.totalHours || 0) - (l.hours || 0)));
        if (l.usedInventory) {
          const mins = l.minutes || C.hoursToMinutes(l.hours);
          state.inventory.entertainmentWatch = Math.round((state.inventory.entertainmentWatch || 0) + mins);
        } else if (l.pointsDelta < 0) {
          yt.stats.spentPoints = Math.max(0, C.round2((yt.stats.spentPoints || 0) - Math.abs(l.pointsDelta)));
          state.balance = C.round2(state.balance - l.pointsDelta);
        }
        yt.logs.splice(idx, 1);
        S.save();
        UI.toast('YouTube kaydı geri alındı!', 'warning');
        window.TrackerApp.App.refresh();
      };
    });
    container.querySelectorAll('[data-yt-del]').forEach((b) => {
      b.onclick = () => {
        yt.logs = yt.logs.filter((x) => x.id !== b.dataset.ytDel);
        S.save();
        UI.toast('Kayıt silindi.', 'info');
        window.TrackerApp.App.refresh();
      };
    });
  }

  return { render, logWatchSession };
})();
