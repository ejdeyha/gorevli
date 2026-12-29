window.TrackerApp = window.TrackerApp || {};
window.TrackerApp.Modules = window.TrackerApp.Modules || {};

window.TrackerApp.Modules.miniSeries = (function () {
  const C = window.TrackerApp.Config;
  const S = window.TrackerApp.Storage;
  const UI = window.TrackerApp.UI;

  function logWatchSession(opts) {
    // opts: { itemId, minutes, hours, useInventory, silent }
    const state = S.getState();
    const totalMins = opts.minutes != null ? Math.round(Number(opts.minutes) || 0) : C.hoursToMinutes(opts.hours);
    if (totalMins <= 0) return { ok: false };

    const h = C.round2(totalMins / 60);
    const availInvMins = Math.round(state.inventory.entertainmentWatch || 0);

    if (availInvMins < totalMins) {
      return {
        ok: false,
        error: `Yetersiz Eğlence İçeriği hakkı! Mevcut: ${C.formatMinutes(availInvMins)}. Önce Market'ten 60 dk paket satın al.`
      };
    }

    state.inventory.entertainmentWatch = Math.max(0, availInvMins - totalMins);
    state.miniSeries.stats.watchHours = C.round2((state.miniSeries.stats.watchHours || 0) + h);

    let titleNote = '';
    if (opts.itemId) {
      const it = state.miniSeries.items.find((x) => x.id === opts.itemId);
      if (it) titleNote = ` — ${it.title}`;
    }

    S.addTransaction({
      module: 'miniSeries',
      description: `Mini Dizi İzleme Süresi${titleNote} (${C.formatMinutes(totalMins)}) (Eğlence Hakkından -${C.formatMinutes(totalMins)})`,
      points: 0,
      type: 'info',
      silent: opts.silent
    });

    return { ok: true, pointsDelta: 0 };
  }

  function openWatchModal(preselectedItemId) {
    const state = S.getState();
    const availInvMins = Math.round(state.inventory.entertainmentWatch || 0);

    UI.openModal({
      title: 'Mini Dizi — İzleme Süresi Gir (Dk)',
      bodyHtml: `
        <div class="form-group">
          <label>Mini Dizi (Opsiyonel)</label>
          <select id="ms-w-item">
            <option value="">(Genel Mini Dizi İzleme)</option>
            ${state.miniSeries.items.map((x) => `<option value="${x.id}" ${x.id === preselectedItemId ? 'selected' : ''}>${C.escapeHtml(x.title)}</option>`).join('')}
          </select>
        </div>
        <div class="form-group">
          <label>Süre (Dakika) *</label>
          <input type="number" id="ms-w-mins" value="20" min="1" step="1" placeholder="Örn: 20">
          <span class="help-text">Süre sadece Market'ten alınan Eğlence İçeriği hakkından düşülür (Mevcut: ${C.formatMinutes(availInvMins)}).</span>
        </div>
        <div id="ms-w-preview" class="preview-box"></div>
      `,
      onOpen: ({ bodyEl }) => {
        const mEl = bodyEl.querySelector('#ms-w-mins');
        const prev = bodyEl.querySelector('#ms-w-preview');
        function upd() {
          const totalMins = Math.max(0, Math.round(parseFloat(mEl.value) || 0));
          const canInv = totalMins > 0 && availInvMins >= totalMins;
          if (canInv) {
            prev.className = 'preview-box success';
            prev.innerHTML = `<span>Eğlence Hakkından düşülecek: <strong>${C.formatMinutes(totalMins)}</strong> (Kalan: ${C.formatMinutes(availInvMins - totalMins)})</span><strong class="text-green">✓ Hazır</strong>`;
          } else {
            prev.className = 'preview-box danger';
            prev.innerHTML = `<span>Yetersiz Eğlence Hakkı! Mevcut: <strong>${C.formatMinutes(availInvMins)}</strong></span><strong class="text-red">Market'ten al</strong>`;
          }
        }
        mEl.oninput = upd;
        upd();
        UI.focusMinuteInput(mEl);
      },
      buttons: [
        { label: 'İptal', cls: 'btn' },
        { label: '🛒 Markete Git', cls: 'btn btn-amber', onClick: () => { window.TrackerApp.App.navigate('market'); } },
        {
          label: 'Süreyi İşle',
          cls: 'btn btn-primary',
          onClick: ({ bodyEl }) => {
            const totalMins = Math.max(0, Math.round(parseFloat(bodyEl.querySelector('#ms-w-mins').value) || 0));
            if (totalMins <= 0) { UI.toast('Geçerli bir dakika girin.', 'danger'); return false; }
            const res = logWatchSession({
              itemId: bodyEl.querySelector('#ms-w-item').value || null,
              minutes: totalMins
            });
            if (!res.ok) {
              UI.toast(res.error, 'danger', 4500);
              return false;
            }
            UI.toast(`Mini dizi süresi işlendi (-${C.formatMinutes(totalMins)} eğlence hakkından)`, 'success');
            window.TrackerApp.App.refresh();
          }
        }
      ]
    });
  }

  function addEpisodes(seriesId, count) {
    const state = S.getState();
    const item = state.miniSeries.items.find((x) => x.id === seriesId);
    const qty = Math.max(1, parseInt(count, 10) || 0);
    if (!item || qty <= 0) return;

    const perEp = Number(state.settings.miniSeriesPerEpisode) || 2;
    const pts = C.round2(qty * perEp);

    item.watchedEpisodes = (item.watchedEpisodes || 0) + qty;
    if (item.totalEpisodes && item.watchedEpisodes > item.totalEpisodes) {
      item.totalEpisodes = item.watchedEpisodes;
    }
    state.miniSeries.stats.totalEpisodes += qty;
    state.miniSeries.stats.earnedPoints = C.round2(state.miniSeries.stats.earnedPoints + pts);

    S.addTransaction({
      module: 'miniSeries',
      description: `Mini Dizi: ${item.title} (+${qty} bölüm)`,
      points: pts,
      type: 'gain'
    });

    UI.toast(`${item.title}: +${qty} bölüm eklendi (+${C.formatPoints(pts)})`, 'success');
    window.TrackerApp.App.refresh();
  }

  function finishSeries(seriesId) {
    const state = S.getState();
    const item = state.miniSeries.items.find((x) => x.id === seriesId);
    if (!item || item.completed) return;

    const bonus = Number(state.settings.miniSeriesFinishBonus) || 50;
    item.completed = true;
    item.finishedAt = Date.now();
    state.miniSeries.stats.completedCount += 1;
    state.miniSeries.stats.earnedPoints = C.round2(state.miniSeries.stats.earnedPoints + bonus);

    S.addTransaction({
      module: 'miniSeries',
      description: `Mini Dizi Tamamlandı: ${item.title}`,
      points: bonus,
      type: 'gain',
      sound: 'complete'
    });

    UI.toast(`${item.title} tamamlandı! +${C.formatPoints(bonus)}`, 'success');
    window.TrackerApp.App.refresh();
  }

  function openAddEditModal(item) {
    const state = S.getState();
    UI.openModal({
      title: item ? 'Mini Diziyi Düzenle' : 'Yeni Mini Dizi Ekle',
      bodyHtml: `
        <div class="form-group">
          <label>Mini Dizi Adı *</label>
          <input type="text" id="ms-title" value="${C.escapeHtml(item ? item.title : '')}" placeholder="Örn: Dikey Dizi Adı...">
        </div>
        <div class="form-row">
          <div class="form-group">
            <label>Toplam Bölüm (Opsiyonel)</label>
            <input type="number" id="ms-total" value="${item && item.totalEpisodes ? item.totalEpisodes : ''}" min="1" placeholder="Örn: 60">
          </div>
          <div class="form-group">
            <label>Başlangıç İzlenen Bölüm</label>
            <input type="number" id="ms-watched" value="${item ? item.watchedEpisodes : 0}" min="0">
          </div>
        </div>
      `,
      buttons: [
        { label: 'İptal', cls: 'btn' },
        {
          label: item ? 'Kaydet' : 'Ekle',
          cls: 'btn btn-primary',
          onClick: ({ bodyEl }) => {
            const title = bodyEl.querySelector('#ms-title').value.trim();
            const totalRaw = bodyEl.querySelector('#ms-total').value.trim();
            const watched = Math.max(0, parseInt(bodyEl.querySelector('#ms-watched').value, 10) || 0);
            if (!title) { UI.toast('Dizi adı girin.', 'danger'); return false; }
            const totalEpisodes = totalRaw ? Math.max(1, parseInt(totalRaw, 10) || 0) : null;

            if (item) {
              item.title = title;
              item.totalEpisodes = totalEpisodes;
              item.watchedEpisodes = watched;
            } else {
              state.miniSeries.items.unshift({
                id: C.uid('ms'),
                title,
                totalEpisodes,
                watchedEpisodes: watched,
                completed: false,
                createdAt: Date.now()
              });
            }
            S.save();
            UI.toast(item ? 'Mini dizi güncellendi.' : `${title} eklendi.`, 'success');
            window.TrackerApp.App.refresh();
          }
        }
      ]
    });
  }

  function render(container) {
    const state = S.getState();
    const set = state.settings;
    const ms = state.miniSeries;
    const ongoingCount = ms.items.filter((x) => !x.completed).length;
    const netPts = C.round2((ms.stats.earnedPoints || 0) - (ms.stats.spentPoints || 0));

    container.innerHTML = `
      <div class="page-header">
        <div class="page-title-wrap">
          <h1><span>📲</span> Mini Dizi İzleme Görevlisi</h1>
          <p class="page-subtitle">İzleme süresi -${set.streamingHourlyPoints} P / 60 dk (Eğlence Hakkı: ${C.formatMinutes(state.inventory.entertainmentWatch)}) • Her bölüm +${set.miniSeriesPerEpisode} P • Seri bitirme +${set.miniSeriesFinishBonus} P.</p>
        </div>
        <div class="page-actions">
          <button class="btn" id="ms-btn-fin">📊 Gelir/Gider</button>
          <button class="btn btn-primary" id="ms-btn-watch">⏱️ Süre Gir (Dk)</button>
          <button class="btn btn-success" id="ms-btn-add">+ Yeni Mini Dizi</button>
        </div>
      </div>

      <div class="stats-grid">
        ${UI.statCard('Toplam İzlenen Bölüm', ms.stats.totalEpisodes, `+${set.miniSeriesPerEpisode} P / bölüm`, 'var(--cyan)', 'text-cyan')}
        ${UI.statCard('İzleme Süresi', C.formatHours(ms.stats.watchHours || 0), `Harcama: -${C.formatPoints(ms.stats.spentPoints || 0)} • Eğlence: ${C.formatMinutes(state.inventory.entertainmentWatch)}`, 'var(--red)')}
        ${UI.statCard('Biten / Devam Eden', `${ms.stats.completedCount} / ${ongoingCount}`, `Seri bonusu: +${set.miniSeriesFinishBonus} P`, 'var(--amber)')}
        ${UI.statCard('Net Mini Dizi Puanı', C.formatPoints(netPts, true), `Kazanç: +${C.formatPoints(ms.stats.earnedPoints)}`, netPts >= 0 ? 'var(--green)' : 'var(--red)', netPts >= 0 ? 'text-green' : 'text-red')}
      </div>

      <div id="ms-list"></div>
    `;

    container.querySelector('#ms-btn-fin').onclick = () => UI.showModuleFinanceModal('miniSeries', 'Mini Dizi Görevlisi');
    container.querySelector('#ms-btn-watch').onclick = () => openWatchModal(null);
    container.querySelector('#ms-btn-add').onclick = () => openAddEditModal(null);

    const listEl = container.querySelector('#ms-list');
    if (!ms.items.length) {
      listEl.innerHTML = `<div class="empty-state"><div class="empty-state-icon">📲</div><p>Henüz mini dizi eklemedin.</p></div>`;
      return;
    }

    listEl.innerHTML = `<div class="cards-grid">${ms.items.map((item) => {
      const pct = item.totalEpisodes ? Math.min(100, (item.watchedEpisodes / item.totalEpisodes) * 100) : (item.completed ? 100 : 0);
      return `
        <div class="card">
          <div class="card-header">
            <h3 class="card-title">${C.escapeHtml(item.title)}</h3>
            <span class="badge ${item.completed ? 'badge-green' : 'badge-cyan'}">${item.completed ? '✅ Bitti' : '▶ Devam Ediyor'}</span>
          </div>

          <div class="flex items-center justify-between mb-2 help-text">
            <span>İzlenen Bölüm: <strong style="color:var(--text-primary)">${item.watchedEpisodes}${item.totalEpisodes ? ' / ' + item.totalEpisodes : ''}</strong></span>
            ${item.totalEpisodes ? `<span>%${pct.toFixed(0)}</span>` : ''}
          </div>
          ${item.totalEpisodes ? `<div class="mb-3">${UI.progressBar(pct)}</div>` : ''}

          <div class="flex flex-wrap gap-2 mb-3">
            <button class="btn btn-primary btn-xs" data-act="ep" data-id="${item.id}" data-qty="1">+1 (+${set.miniSeriesPerEpisode} P)</button>
            <button class="btn btn-primary btn-xs" data-act="ep" data-id="${item.id}" data-qty="5">+5 (+${set.miniSeriesPerEpisode * 5} P)</button>
            <button class="btn btn-primary btn-xs" data-act="ep" data-id="${item.id}" data-qty="10">+10 (+${set.miniSeriesPerEpisode * 10} P)</button>
            <button class="btn btn-xs" data-act="custom-ep" data-id="${item.id}">+ Manuel</button>
          </div>

          <div class="flex flex-wrap gap-2">
            ${!item.completed ? `<button class="btn btn-success btn-xs" data-act="finish" data-id="${item.id}">🏆 Seriyi Bitir (+${set.miniSeriesFinishBonus} P)</button>` : ''}
            <button class="btn btn-xs" data-act="edit" data-id="${item.id}">✏️</button>
            <button class="btn btn-danger btn-xs" data-act="del" data-id="${item.id}">🗑️</button>
          </div>
        </div>
      `;
    }).join('')}</div>`;

    listEl.querySelectorAll('[data-act="ep"]').forEach((b) => {
      b.onclick = () => addEpisodes(b.dataset.id, parseInt(b.dataset.qty, 10));
    });
    listEl.querySelectorAll('[data-act="custom-ep"]').forEach((b) => {
      b.onclick = () => {
        const item = ms.items.find((x) => x.id === b.dataset.id);
        if (!item) return;
        UI.openModal({
          title: `${item.title} — Bölüm Ekle`,
          bodyHtml: `
            <div class="form-group">
              <label>İzlenen Bölüm Sayısı</label>
              <input type="number" id="ms-cust-qty" value="3" min="1" step="1">
            </div>
          `,
          buttons: [
            { label: 'İptal', cls: 'btn' },
            {
              label: 'Ekle',
              cls: 'btn btn-primary',
              onClick: ({ bodyEl }) => {
                const q = parseInt(bodyEl.querySelector('#ms-cust-qty').value, 10) || 0;
                if (q <= 0) { UI.toast('En az 1 bölüm girin.', 'danger'); return false; }
                addEpisodes(item.id, q);
              }
            }
          ]
        });
      };
    });
    listEl.querySelectorAll('[data-act="finish"]').forEach((b) => {
      b.onclick = () => {
        const item = ms.items.find((x) => x.id === b.dataset.id);
        if (!item) return;
        UI.confirm({
          title: 'Mini Diziyi Bitir',
          message: `<strong>${C.escapeHtml(item.title)}</strong> tamamlandı olarak işaretlensin mi? <strong class="text-green">+${set.miniSeriesFinishBonus} P</strong> kazanacaksın.`,
          confirmLabel: 'Bitir',
          onConfirm: () => finishSeries(item.id)
        });
      };
    });
    listEl.querySelectorAll('[data-act="edit"]').forEach((b) => {
      b.onclick = () => {
        const item = ms.items.find((x) => x.id === b.dataset.id);
        if (item) openAddEditModal(item);
      };
    });
    listEl.querySelectorAll('[data-act="del"]').forEach((b) => {
      b.onclick = () => {
        const item = ms.items.find((x) => x.id === b.dataset.id);
        if (!item) return;
        UI.confirm({
          title: 'Mini Diziyi Sil',
          message: `<strong>${C.escapeHtml(item.title)}</strong> listeden silinsin mi?`,
          danger: true,
          confirmLabel: 'Sil',
          onConfirm: () => {
            ms.items = ms.items.filter((x) => x.id !== item.id);
            S.save();
            window.TrackerApp.App.refresh();
          }
        });
      };
    });
  }

  return { render, logWatchSession };
})();
