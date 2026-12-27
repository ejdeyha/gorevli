window.TrackerApp = window.TrackerApp || {};
window.TrackerApp.Modules = window.TrackerApp.Modules || {};

window.TrackerApp.Modules.mobileGames = (function () {
  const C = window.TrackerApp.Config;
  const S = window.TrackerApp.Storage;
  const UI = window.TrackerApp.UI;

  let currentTab = 'active'; // 'active' | 'archive'

  function getFinishBonus(nextCompletedCount) {
    const set = S.getState().settings;
    const base = Number(set.mobileFinishBasePoints) || 100;
    return set.mobileFinishMode === 'fixed' ? base : nextCompletedCount * base;
  }

  function logPlaySession(opts) {
    // opts: { gameId (or null for offList), offListName, isOffList, hours, minutes, useInventory }
    const state = S.getState();
    const set = state.settings;
    const totalMins = opts.minutes != null ? Math.round(Number(opts.minutes) || 0) : C.hoursToMinutes(opts.hours);
    const hours = C.round2(totalMins / 60);
    if (totalMins <= 0) return { ok: false, error: 'Geçerli bir süre girin.' };

    const isOff = !!opts.isOffList;
    const rate = isOff ? set.mobileOffListHourlyCost : set.mobileActiveHourlyCost;
    const invKey = isOff ? 'mobile4x' : 'mobile1x';
    const availableInvMins = Math.round(state.inventory[invKey] || 0);

    let gameName = opts.offListName || 'Liste Harici Oyun';
    let gameObj = null;
    if (!isOff) {
      gameObj = state.mobileGames.active.find((g) => g.id === opts.gameId);
      if (gameObj) {
        gameName = gameObj.name;
        gameObj.hoursPlayed = C.round2((gameObj.hoursPlayed || 0) + hours);
      }
    }

    let pointsDelta = 0;
    let payNote = '';

    if (opts.useInventory && availableInvMins >= totalMins) {
      state.inventory[invKey] = Math.max(0, availableInvMins - totalMins);
      payNote = ` (Envanterden -${C.formatMinutes(totalMins)})`;
    } else {
      pointsDelta = -C.round2((totalMins / 60) * rate);
      state.mobileGames.stats.spentPoints = C.round2(state.mobileGames.stats.spentPoints + Math.abs(pointsDelta));
    }

    if (isOff) {
      state.mobileGames.stats.offListHours = C.round2(state.mobileGames.stats.offListHours + hours);
    } else {
      state.mobileGames.stats.activeHours = C.round2(state.mobileGames.stats.activeHours + hours);
    }

    const tag = isOff ? '[4x Liste Dışı] ' : '[1x Liste İçi] ';
    S.addTransaction({
      module: 'mobileGames',
      description: `${tag}${gameName} — ${C.formatMinutes(totalMins)}${payNote}`,
      points: pointsDelta,
      type: pointsDelta < 0 ? (isOff ? 'penalty' : 'spend') : 'info',
      silent: opts.silent
    });

    return { ok: true, pointsDelta };
  }

  function finishGame(gameId, customOffListName) {
    const state = S.getState();
    let gameName = customOffListName;
    let source = 'Liste Dışı';
    let hoursPlayed = 0;

    if (gameId) {
      const idx = state.mobileGames.active.findIndex((g) => g.id === gameId);
      if (idx === -1) return;
      const g = state.mobileGames.active[idx];
      gameName = g.name;
      source = 'Liste İçi';
      hoursPlayed = g.hoursPlayed || 0;
      state.mobileGames.active.splice(idx, 1);
    }

    const nextCount = state.mobileGames.completed.length + 1;
    const bonus = getFinishBonus(nextCount);

    state.mobileGames.completed.unshift({
      id: C.uid('mcomp'),
      name: gameName,
      source,
      hoursPlayed,
      earnedPoints: bonus,
      order: nextCount,
      finishedAt: Date.now(),
      dateStr: C.todayISO()
    });
    state.mobileGames.stats.earnedPoints = C.round2(state.mobileGames.stats.earnedPoints + bonus);

    S.addTransaction({
      module: 'mobileGames',
      description: `Oyun Bitirildi & Silindi (#${nextCount}): ${gameName} (${source})`,
      points: bonus,
      type: 'gain',
      sound: 'complete'
    });

    UI.toast(`${gameName} bitirildi ve silindi! +${C.formatPoints(bonus)}`, 'success');
    window.TrackerApp.App.refresh();
  }

  function openAddEditGameModal(game) {
    const state = S.getState();
    const maxActive = state.settings.mobileMaxActive || 15;
    if (!game && state.mobileGames.active.length >= maxActive) {
      UI.toast(`Aktif liste dolu (${maxActive}/${maxActive}). Önce bir oyunu bitirin veya çıkarın.`, 'warning');
      return;
    }

    UI.openModal({
      title: game ? 'Mobil Oyunu Düzenle' : 'Aktif Listeye Mobil Oyun Ekle',
      bodyHtml: `
        <div class="form-group">
          <label>Oyun Adı *</label>
          <input type="text" id="mg-name" value="${C.escapeHtml(game ? game.name : '')}" placeholder="Örn: Brawl Stars, Dead Cells...">
        </div>
        <div class="form-group">
          <label>Not / İlerleme Durumu</label>
          <textarea id="mg-notes" placeholder="Oyundaki hedefin veya notların...">${C.escapeHtml(game ? game.notes : '')}</textarea>
        </div>
      `,
      buttons: [
        { label: 'İptal', cls: 'btn' },
        {
          label: game ? 'Kaydet' : 'Listeye Ekle',
          cls: 'btn btn-primary',
          onClick: ({ bodyEl }) => {
            const name = bodyEl.querySelector('#mg-name').value.trim();
            const notes = bodyEl.querySelector('#mg-notes').value.trim();
            if (!name) {
              UI.toast('Oyun adı boş olamaz.', 'danger');
              return false;
            }
            if (game) {
              game.name = name;
              game.notes = notes;
            } else {
              state.mobileGames.active.push({
                id: C.uid('mgame'),
                name,
                notes,
                hoursPlayed: 0,
                tasks: [],
                createdAt: Date.now()
              });
            }
            S.save();
            UI.toast(game ? 'Oyun güncellendi.' : `${name} aktif listeye eklendi.`, 'success');
            window.TrackerApp.App.refresh();
          }
        }
      ]
    });
  }

  function openAddTaskModal(gameId) {
    const state = S.getState();
    const game = state.mobileGames.active.find((g) => g.id === gameId);
    if (!game) return;

    UI.openModal({
      title: `${game.name} — Alt Görev Ekle`,
      bodyHtml: `
        <div class="form-group">
          <label>Görev Türü</label>
          <select id="mg-task-type">
            <option value="single">Tek Seferlik Görev (İşaretlemeli)</option>
            <option value="counter">Adetli / Sayaçlı Görev (Örn: Gol, Kill, Maç)</option>
          </select>
        </div>
        <div class="form-group">
          <label>Görev Açıklaması *</label>
          <input type="text" id="mg-task-title" placeholder="Örn: 5. Bölümü geç veya Gol Atma...">
        </div>
        <div class="form-row">
          <div class="form-group">
            <label id="mg-task-pts-lbl">Görev Ödül Puanı (+)</label>
            <input type="number" id="mg-task-pts" value="20" min="0" step="1">
          </div>
          <div class="form-group" id="mg-task-unit-wrap" style="display:none;">
            <label>Birim Adı</label>
            <input type="text" id="mg-task-unit" value="adet" placeholder="Örn: gol, kill, maç, adet">
          </div>
        </div>
      `,
      onOpen: ({ bodyEl }) => {
        const typeEl = bodyEl.querySelector('#mg-task-type');
        const unitWrap = bodyEl.querySelector('#mg-task-unit-wrap');
        const ptsLbl = bodyEl.querySelector('#mg-task-pts-lbl');
        const ptsEl = bodyEl.querySelector('#mg-task-pts');
        typeEl.onchange = () => {
          const isCounter = typeEl.value === 'counter';
          unitWrap.style.display = isCounter ? '' : 'none';
          ptsLbl.textContent = isCounter ? 'Birim / Adet Başına Puan (+)' : 'Görev Ödül Puanı (+)';
          if (isCounter && ptsEl.value === '20') ptsEl.value = '5';
          else if (!isCounter && ptsEl.value === '5') ptsEl.value = '20';
        };
      },
      buttons: [
        { label: 'İptal', cls: 'btn' },
        {
          label: 'Görev Ekle',
          cls: 'btn btn-success',
          onClick: ({ bodyEl }) => {
            const type = bodyEl.querySelector('#mg-task-type').value;
            const title = bodyEl.querySelector('#mg-task-title').value.trim();
            const points = Math.max(0, parseFloat(bodyEl.querySelector('#mg-task-pts').value) || 0);
            const unit = (bodyEl.querySelector('#mg-task-unit').value || '').trim() || 'adet';
            if (!title) {
              UI.toast('Görev açıklaması girin.', 'danger');
              return false;
            }
            game.tasks.push({
              id: C.uid('mtask'),
              type,
              title,
              points,
              unit: type === 'counter' ? unit : undefined,
              count: type === 'counter' ? 0 : undefined,
              done: false
            });
            S.save();
            UI.toast(type === 'counter' ? 'Adetli alt görev eklendi.' : 'Alt görev eklendi.', 'success');
            window.TrackerApp.App.refresh();
          }
        }
      ]
    });
  }

  function adjustCounterTask(gameId, taskId, delta) {
    const state = S.getState();
    const g = state.mobileGames.active.find((x) => x.id === gameId);
    const t = g && g.tasks.find((x) => x.id === taskId);
    if (!t || t.type !== 'counter') return;

    const current = Number(t.count) || 0;
    const next = Math.max(0, current + delta);
    const actualDelta = next - current;
    if (actualDelta === 0) return;

    t.count = next;
    const ptsDelta = C.round2(actualDelta * (Number(t.points) || 0));
    const unit = t.unit || 'adet';

    if (ptsDelta !== 0) {
      state.mobileGames.stats.earnedPoints = C.round2(state.mobileGames.stats.earnedPoints + ptsDelta);
      S.addTransaction({
        module: 'mobileGames',
        description: `Mobil Adetli Görev (${g.name} — ${t.title}): ${actualDelta > 0 ? '+' : ''}${actualDelta} ${unit} (Toplam: ${next})`,
        points: ptsDelta,
        type: ptsDelta > 0 ? 'gain' : 'spend'
      });
      UI.toast(`${t.title}: ${actualDelta > 0 ? '+' : ''}${actualDelta} ${unit} (${C.formatPoints(ptsDelta, true)})`, ptsDelta > 0 ? 'success' : 'warning');
    } else {
      S.save();
    }
    window.TrackerApp.App.refresh();
  }

  function openPlaySessionModal(preselectedGameId, defaultOffList) {
    const state = S.getState();
    const set = state.settings;
    const active = state.mobileGames.active;
    const isOffDefault = !!defaultOffList || (!preselectedGameId && active.length === 0);

    const optionsHtml = active.map((g) =>
      `<option value="${g.id}" ${g.id === preselectedGameId ? 'selected' : ''}>${C.escapeHtml(g.name)}</option>`
    ).join('');

    UI.openModal({
      title: 'Mobil Oyun Süresi Gir',
      bodyHtml: `
        <div class="form-group">
          <label>Oyun Kaynağı</label>
          <select id="mg-play-mode">
            <option value="active" ${!isOffDefault ? 'selected' : ''}>Aktif 15 Oyun Listesi (${set.mobileActiveHourlyCost} P / saat — 1x)</option>
            <option value="offlist" ${isOffDefault ? 'selected' : ''}>Liste Harici Oyun Oynadım (${set.mobileOffListHourlyCost} P / saat — 4x CEZALI FİYAT)</option>
          </select>
        </div>
        <div class="form-group" id="mg-active-select-wrap" style="${isOffDefault ? 'display:none;' : ''}">
          <label>Aktif Oyun Seç</label>
          <select id="mg-play-game">
            ${optionsHtml || '<option value="">(Aktif listede oyun yok)</option>'}
          </select>
        </div>
        <div class="form-group" id="mg-offlist-name-wrap" style="${!isOffDefault ? 'display:none;' : ''}">
          <label>Oynanan Liste Harici Oyun Adı <span class="badge badge-red">4x CEZALI FİYAT</span></label>
          <input type="text" id="mg-offlist-name" placeholder="Örn: Clash Royale...">
        </div>
        <div class="form-row">
          <div class="form-group">
            <label>Saat</label>
            <input type="number" id="mg-play-hours" value="1" min="0" step="0.25">
          </div>
          <div class="form-group">
            <label>Dakika (Opsiyonel)</label>
            <input type="number" id="mg-play-mins" value="0" min="0" step="5">
          </div>
        </div>
        <div class="form-group">
          <label>Ödeme Yöntemi</label>
          <select id="mg-play-pay"></select>
        </div>
        <div id="mg-play-preview" class="preview-box danger"></div>
      `,
      onOpen: ({ bodyEl }) => {
        const modeEl = bodyEl.querySelector('#mg-play-mode');
        const activeWrap = bodyEl.querySelector('#mg-active-select-wrap');
        const offWrap = bodyEl.querySelector('#mg-offlist-name-wrap');
        const hoursEl = bodyEl.querySelector('#mg-play-hours');
        const minsEl = bodyEl.querySelector('#mg-play-mins');
        const payEl = bodyEl.querySelector('#mg-play-pay');
        const previewEl = bodyEl.querySelector('#mg-play-preview');

        function refreshPreview(autoSelectPay) {
          const isOff = modeEl.value === 'offlist';
          activeWrap.style.display = isOff ? 'none' : '';
          offWrap.style.display = isOff ? '' : 'none';

          const totalMins = C.parseTotalMinutes(hoursEl.value, minsEl.value);
          const rate = isOff ? set.mobileOffListHourlyCost : set.mobileActiveHourlyCost;
          const invKey = isOff ? 'mobile4x' : 'mobile1x';
          const availMins = Math.round(state.inventory[invKey] || 0);
          const canUseInv = totalMins > 0 && availMins >= totalMins;
          const cost = C.round2((totalMins / 60) * rate);

          const prevPay = payEl.value;
          payEl.innerHTML = `
            <option value="inventory" ${!canUseInv ? 'disabled' : ''}>Envanterdeki Haktan Düş (0 Puan) — Mevcut: ${C.formatMinutes(availMins)}</option>
            <option value="balance">Doğrudan Bakiyeden Düş (-${C.formatPoints(cost)})</option>
          `;
          if (autoSelectPay) {
            payEl.value = canUseInv ? 'inventory' : 'balance';
          } else {
            payEl.value = (prevPay === 'inventory' && canUseInv) ? 'inventory' : 'balance';
          }

          if (payEl.value === 'inventory' && canUseInv) {
            previewEl.className = 'preview-box success';
            previewEl.innerHTML = `<span>Toplam Süre: <strong>${C.formatMinutes(totalMins)}</strong> (Envanterden -${C.formatMinutes(totalMins)})</span><strong class="text-green">0 P</strong>`;
          } else {
            previewEl.className = 'preview-box danger';
            previewEl.innerHTML = `<span>Toplam Süre: <strong>${C.formatMinutes(totalMins)}</strong> (${isOff ? '4x Cezalı' : '1x Normal'})</span><strong class="text-red">-${C.formatPoints(cost)}</strong>`;
          }
        }

        modeEl.addEventListener('change', () => refreshPreview(true));
        hoursEl.addEventListener('input', () => refreshPreview(true));
        minsEl.addEventListener('input', () => refreshPreview(true));
        payEl.addEventListener('change', () => refreshPreview(false));
        refreshPreview(true);
      },
      buttons: [
        { label: 'İptal', cls: 'btn' },
        {
          label: 'Süreyi İşle',
          cls: 'btn btn-primary',
          onClick: ({ bodyEl }) => {
            const isOff = bodyEl.querySelector('#mg-play-mode').value === 'offlist';
            const gameId = bodyEl.querySelector('#mg-play-game').value;
            const offName = bodyEl.querySelector('#mg-offlist-name').value.trim();
            const totalMins = C.parseTotalMinutes(
              bodyEl.querySelector('#mg-play-hours').value,
              bodyEl.querySelector('#mg-play-mins').value
            );
            const useInv = bodyEl.querySelector('#mg-play-pay').value === 'inventory';

            if (totalMins <= 0) {
              UI.toast('Süre 0’dan büyük olmalıdır.', 'danger');
              return false;
            }
            if (!isOff && !gameId) {
              UI.toast('Önce aktif listeye bir oyun ekleyin veya Liste Harici seçin.', 'danger');
              return false;
            }
            if (isOff && !offName) {
              UI.toast('Liste harici oyun adını yazın.', 'danger');
              return false;
            }

            const res = logPlaySession({
              gameId: isOff ? null : gameId,
              offListName: offName,
              isOffList: isOff,
              minutes: totalMins,
              useInventory: useInv
            });
            if (res.ok) {
              UI.toast(`Mobil oyun süresi işlendi (${res.pointsDelta === 0 ? 'Envanterden 0 P' : C.formatPoints(res.pointsDelta, true)})`, res.pointsDelta < 0 ? 'warning' : 'success');
              window.TrackerApp.App.refresh();
            }
          }
        }
      ]
    });
  }

  function openFinishOffListModal() {
    const state = S.getState();
    const nextOrder = state.mobileGames.completed.length + 1;
    const bonus = getFinishBonus(nextOrder);

    UI.openModal({
      title: 'Liste Dışı Oyun Bitir & Sil',
      bodyHtml: `
        <div class="form-group">
          <label>Bitirilen / Silinen Oyun Adı *</label>
          <input type="text" id="mg-fin-off-name" placeholder="Telefondan sildiğin oyunun adı...">
        </div>
        <div class="preview-box success">
          <span>#${nextOrder}. Biten Oyun Bonusu</span>
          <strong class="text-green">+${C.formatPoints(bonus)}</strong>
        </div>
      `,
      buttons: [
        { label: 'İptal', cls: 'btn' },
        {
          label: `Bitir & Sil (+${C.formatPoints(bonus)})`,
          cls: 'btn btn-success',
          onClick: ({ bodyEl }) => {
            const name = bodyEl.querySelector('#mg-fin-off-name').value.trim();
            if (!name) {
              UI.toast('Oyun adı girin.', 'danger');
              return false;
            }
            finishGame(null, name);
          }
        }
      ]
    });
  }

  function render(container) {
    const state = S.getState();
    const set = state.settings;
    const mg = state.mobileGames;
    const initialTotal = set.mobileInitialGames || 152;
    const completedCount = mg.completed.length;
    const remaining = Math.max(0, initialTotal - completedCount);
    const pct = initialTotal > 0 ? Math.min(100, (completedCount / initialTotal) * 100) : 0;
    const netPoints = C.round2(mg.stats.earnedPoints - mg.stats.spentPoints);
    const nextBonus = getFinishBonus(completedCount + 1);

    container.innerHTML = `
      <div class="page-header">
        <div class="page-title-wrap">
          <h1><span>📱</span> Mobil Oyun Görevlisi</h1>
          <p class="page-subtitle">Telefondaki ${initialTotal} oyunu deneyimle, ilerleme durduğunda silip yer aç ve kümülatif bonus kazan.</p>
        </div>
        <div class="page-actions">
          <button class="btn btn-primary" id="mg-btn-play">⏱️ Oyun Süresi Gir</button>
          <button class="btn btn-danger" id="mg-btn-play-off">🔥 Liste Harici (4x)</button>
          <button class="btn btn-success" id="mg-btn-add">+ Aktif Listeye Ekle</button>
          <button class="btn btn-amber" id="mg-btn-finish-off">🏆 Liste Dışı Bitir & Sil</button>
        </div>
      </div>

      <div class="stats-grid">
        ${UI.statCard('Kalan Oyun', remaining, `Başlangıç: ${initialTotal} oyun`, 'var(--cyan)', 'text-cyan')}
        ${UI.statCard('Biten & Silinen', completedCount, `Sıradaki bonus: +${C.formatPoints(nextBonus)}`, 'var(--green)', 'text-green')}
        ${UI.statCard('Aktif Liste', `${mg.active.length} / ${set.mobileMaxActive}`, '1x Fiyat: ' + set.mobileActiveHourlyCost + ' P/sa', 'var(--amber)')}
        ${UI.statCard('Oynanan Saat', C.formatHours(mg.stats.activeHours + mg.stats.offListHours), `Liste İçi: ${C.formatHours(mg.stats.activeHours)} • Dışı: ${C.formatHours(mg.stats.offListHours)}`, 'var(--purple)')}
        ${UI.statCard('Net Modül Puanı', C.formatPoints(netPoints, true), `Kazanç: +${C.formatPoints(mg.stats.earnedPoints)} / Harcama: -${C.formatPoints(mg.stats.spentPoints)}`, netPoints >= 0 ? 'var(--green)' : 'var(--red)', netPoints >= 0 ? 'text-green' : 'text-red')}
      </div>

      <div class="card mb-4">
        <div class="flex items-center justify-between mb-2">
          <strong>Telefon Temizlik İlerlemesi</strong>
          <span class="badge badge-cyan">${completedCount} / ${initialTotal} (%${pct.toFixed(1)})</span>
        </div>
        ${UI.progressBar(pct)}
        <div class="flex flex-wrap gap-3 mt-2 help-text">
          <span>Envanterdeki Mobil 1x Hakkı: <strong class="text-cyan">${C.formatMinutes(state.inventory.mobile1x)}</strong></span>
          <span>•</span>
          <span>Envanterdeki Mobil 4x Hakkı: <strong class="text-amber">${C.formatMinutes(state.inventory.mobile4x)}</strong></span>
        </div>
      </div>

      <div class="tabs">
        <button class="tab-btn ${currentTab === 'active' ? 'active' : ''}" data-tab="active">Aktif 15 Oyun Listesi (${mg.active.length}/${set.mobileMaxActive})</button>
        <button class="tab-btn ${currentTab === 'archive' ? 'active' : ''}" data-tab="archive">Tamamlananlar / Silinenler Arşivi (${completedCount})</button>
      </div>

      <div id="mg-tab-content"></div>
    `;

    container.querySelector('#mg-btn-play').onclick = () => openPlaySessionModal(null, false);
    container.querySelector('#mg-btn-play-off').onclick = () => openPlaySessionModal(null, true);
    container.querySelector('#mg-btn-add').onclick = () => openAddEditGameModal(null);
    container.querySelector('#mg-btn-finish-off').onclick = () => openFinishOffListModal();

    container.querySelectorAll('.tab-btn').forEach((btn) => {
      btn.onclick = () => {
        currentTab = btn.dataset.tab;
        render(container);
      };
    });

    const tabEl = container.querySelector('#mg-tab-content');
    if (currentTab === 'active') {
      renderActiveList(tabEl, mg.active, nextBonus);
    } else {
      renderArchive(tabEl, mg.completed);
    }
  }

  function renderActiveList(el, active, nextBonus) {
    if (!active.length) {
      el.innerHTML = `
        <div class="empty-state">
          <div class="empty-state-icon">📱</div>
          <p>Aktif 15 oyun listende henüz oyun yok.</p>
          <p class="help-text">1x fiyatla (${S.getState().settings.mobileActiveHourlyCost} P/saat) oynamak ve alt görev eklemek için oyun ekle.</p>
        </div>
      `;
      return;
    }

    el.innerHTML = `<div class="cards-grid">${active.map((g) => {
      const doneTasks = g.tasks.filter((t) => t.done).length;
      return `
        <div class="card" data-game-id="${g.id}">
          <div class="card-header">
            <h3 class="card-title">${C.escapeHtml(g.name)}</h3>
            <span class="badge badge-cyan">${C.formatHours(g.hoursPlayed || 0)}</span>
          </div>
          ${g.notes ? `<p class="help-text mb-2">${C.escapeHtml(g.notes)}</p>` : ''}

          <div class="flex flex-wrap gap-2 mb-3">
            <button class="btn btn-primary btn-xs" data-act="play" data-id="${g.id}">⏱️ Süre Gir</button>
            <button class="btn btn-xs" data-act="add-task" data-id="${g.id}">+ Alt Görev</button>
            <button class="btn btn-success btn-xs" data-act="finish" data-id="${g.id}">🏆 Bitir & Sil (+${C.formatPoints(nextBonus)})</button>
            <button class="btn btn-xs" data-act="edit" data-id="${g.id}" title="Düzenle">✏️</button>
            <button class="btn btn-danger btn-xs" data-act="remove" data-id="${g.id}" title="Listeden Çıkar">🗑️</button>
          </div>

          <div class="flex items-center justify-between help-text">
            <span>Alt Görevler (${doneTasks}/${g.tasks.length})</span>
          </div>
          <div class="checklist">
            ${g.tasks.length ? g.tasks.map((t) => {
              if (t.type === 'counter') {
                const cnt = Number(t.count) || 0;
                const unit = t.unit || 'adet';
                return `
                  <div class="check-item" style="flex-wrap:wrap;">
                    <div style="flex:1;min-width:130px;">
                      <strong>${C.escapeHtml(t.title)}</strong>
                      <div class="help-text">Toplam: <strong class="text-cyan">${cnt} ${C.escapeHtml(unit)}</strong> • +${C.formatPoints(t.points)} / ${C.escapeHtml(unit)}</div>
                    </div>
                    <div class="flex items-center gap-2 flex-wrap">
                      <button class="btn btn-xs" data-act="cnt-adj" data-gid="${g.id}" data-tid="${t.id}" data-d="-1" ${cnt <= 0 ? 'disabled' : ''}>-1</button>
                      <button class="btn btn-success btn-xs" data-act="cnt-adj" data-gid="${g.id}" data-tid="${t.id}" data-d="1">+1</button>
                      <button class="btn btn-primary btn-xs" data-act="cnt-adj" data-gid="${g.id}" data-tid="${t.id}" data-d="5">+5</button>
                      <button class="btn btn-xs" data-act="cnt-custom" data-gid="${g.id}" data-tid="${t.id}">+N</button>
                      <button class="btn btn-xs" data-act="del-task" data-gid="${g.id}" data-tid="${t.id}">✕</button>
                    </div>
                  </div>
                `;
              }
              return `
                <div class="check-item ${t.done ? 'done' : ''}">
                  <label class="check-left">
                    <input type="checkbox" data-act="toggle-task" data-gid="${g.id}" data-tid="${t.id}" ${t.done ? 'checked' : ''}>
                    <span class="check-title">${C.escapeHtml(t.title)}</span>
                  </label>
                  <div class="flex items-center gap-2">
                    <span class="badge badge-green">+${C.formatPoints(t.points)}</span>
                    <button class="btn btn-xs" data-act="del-task" data-gid="${g.id}" data-tid="${t.id}">✕</button>
                  </div>
                </div>
              `;
            }).join('') : '<div class="help-text" style="padding:6px 0;">Henüz alt görev eklenmedi.</div>'}
          </div>
        </div>
      `;
    }).join('')}</div>`;

    const state = S.getState();
    el.querySelectorAll('[data-act="play"]').forEach((b) => {
      b.onclick = () => openPlaySessionModal(b.dataset.id, false);
    });
    el.querySelectorAll('[data-act="add-task"]').forEach((b) => {
      b.onclick = () => openAddTaskModal(b.dataset.id);
    });
    el.querySelectorAll('[data-act="edit"]').forEach((b) => {
      b.onclick = () => {
        const g = state.mobileGames.active.find((x) => x.id === b.dataset.id);
        if (g) openAddEditGameModal(g);
      };
    });
    el.querySelectorAll('[data-act="finish"]').forEach((b) => {
      b.onclick = () => {
        const g = state.mobileGames.active.find((x) => x.id === b.dataset.id);
        if (!g) return;
        UI.confirm({
          title: 'Oyunu Bitir ve Sil',
          message: `<strong>${C.escapeHtml(g.name)}</strong> oyununu bitirip sildiğini onaylıyor musun? Kalan oyun sayacı 1 azalacak ve <strong class="text-green">+${C.formatPoints(nextBonus)}</strong> kazanacaksın.`,
          confirmLabel: `Bitir & Sil (+${C.formatPoints(nextBonus)})`,
          onConfirm: () => finishGame(g.id)
        });
      };
    });
    el.querySelectorAll('[data-act="remove"]').forEach((b) => {
      b.onclick = () => {
        const g = state.mobileGames.active.find((x) => x.id === b.dataset.id);
        if (!g) return;
        UI.confirm({
          title: 'Listeden Çıkar',
          message: `<strong>${C.escapeHtml(g.name)}</strong> aktif listeden çıkarılsın mı? (Bitirme bonusu vermez, kalan oyun sayacını değiştirmez.)`,
          danger: true,
          confirmLabel: 'Çıkar',
          onConfirm: () => {
            state.mobileGames.active = state.mobileGames.active.filter((x) => x.id !== g.id);
            S.save();
            UI.toast('Oyun listeden çıkarıldı.', 'info');
            window.TrackerApp.App.refresh();
          }
        });
      };
    });
    el.querySelectorAll('[data-act="toggle-task"]').forEach((cb) => {
      cb.onchange = () => {
        const g = state.mobileGames.active.find((x) => x.id === cb.dataset.gid);
        if (!g) return;
        const t = g.tasks.find((x) => x.id === cb.dataset.tid);
        if (!t) return;
        t.done = cb.checked;
        if (t.done) {
          state.mobileGames.stats.earnedPoints = C.round2(state.mobileGames.stats.earnedPoints + t.points);
          S.addTransaction({
            module: 'mobileGames',
            description: `Mobil Alt Görev Tamamlandı: ${g.name} — ${t.title}`,
            points: t.points,
            type: 'gain'
          });
          UI.toast(`Görev tamamlandı! +${C.formatPoints(t.points)}`, 'success');
        } else {
          state.mobileGames.stats.earnedPoints = C.round2(state.mobileGames.stats.earnedPoints - t.points);
          S.addTransaction({
            module: 'mobileGames',
            description: `Mobil Alt Görev Geri Alındı: ${g.name} — ${t.title}`,
            points: -t.points,
            type: 'spend'
          });
          UI.toast(`Görev işareti kaldırıldı (-${C.formatPoints(t.points)})`, 'warning');
        }
        window.TrackerApp.App.refresh();
      };
    });
    el.querySelectorAll('[data-act="cnt-adj"]').forEach((b) => {
      b.onclick = () => adjustCounterTask(b.dataset.gid, b.dataset.tid, parseInt(b.dataset.d, 10));
    });
    el.querySelectorAll('[data-act="cnt-custom"]').forEach((b) => {
      b.onclick = () => {
        const g = state.mobileGames.active.find((x) => x.id === b.dataset.gid);
        const t = g && g.tasks.find((x) => x.id === b.dataset.tid);
        if (!t) return;
        UI.openModal({
          title: `${t.title} — Adet Ekle`,
          bodyHtml: `
            <div class="form-group">
              <label>Eklenecek ${C.escapeHtml(t.unit || 'adet')} Sayısı (+${C.formatPoints(t.points)} / ${C.escapeHtml(t.unit || 'adet')})</label>
              <input type="number" id="mg-cnt-val" value="1" min="1" step="1">
            </div>
          `,
          buttons: [
            { label: 'İptal', cls: 'btn' },
            {
              label: 'Ekle',
              cls: 'btn btn-success',
              onClick: ({ bodyEl }) => {
                const v = parseInt(bodyEl.querySelector('#mg-cnt-val').value, 10) || 0;
                if (v <= 0) { UI.toast('En az 1 girin.', 'danger'); return false; }
                adjustCounterTask(g.id, t.id, v);
              }
            }
          ]
        });
      };
    });
    el.querySelectorAll('[data-act="del-task"]').forEach((b) => {
      b.onclick = () => {
        const g = state.mobileGames.active.find((x) => x.id === b.dataset.gid);
        if (!g) return;
        g.tasks = g.tasks.filter((x) => x.id !== b.dataset.tid);
        S.save();
        window.TrackerApp.App.refresh();
      };
    });
  }

  function renderArchive(el, completed) {
    if (!completed.length) {
      el.innerHTML = `
        <div class="empty-state">
          <div class="empty-state-icon">🏆</div>
          <p>Henüz bitirilip silinen oyun yok.</p>
        </div>
      `;
      return;
    }

    el.innerHTML = `
      <div class="table-wrap">
        <table>
          <thead>
            <tr>
              <th>#</th>
              <th>Oyun Adı</th>
              <th>Kaynak</th>
              <th>Oynanan Süre</th>
              <th>Bitiş Tarihi</th>
              <th>Kazanılan Puan</th>
              <th>Aksiyon</th>
            </tr>
          </thead>
          <tbody>
            ${completed.map((c) => `
              <tr>
                <td><span class="badge badge-cyan">#${c.order}</span></td>
                <td><strong>${C.escapeHtml(c.name)}</strong></td>
                <td><span class="badge ${c.source === 'Liste İçi' ? 'badge-green' : 'badge-amber'}">${C.escapeHtml(c.source)}</span></td>
                <td>${C.formatHours(c.hoursPlayed || 0)}</td>
                <td>${C.formatDateTR(c.dateStr || c.finishedAt)}</td>
                <td class="text-green"><strong>+${C.formatPoints(c.earnedPoints)}</strong></td>
                <td>
                  <div class="flex gap-2">
                    <button class="btn btn-amber btn-xs" data-arch-undo="${c.id}" title="Arşivden Çıkar & Puanı Geri Al">↩️ Geri Al</button>
                    <button class="btn btn-danger btn-xs" data-arch-del="${c.id}" title="Sadece Arşivden Sil">🗑️</button>
                  </div>
                </td>
              </tr>
            `).join('')}
          </tbody>
        </table>
      </div>
    `;

    const state = S.getState();
    el.querySelectorAll('[data-arch-undo]').forEach((b) => {
      b.onclick = () => {
        const idx = state.mobileGames.completed.findIndex((x) => x.id === b.dataset.archUndo);
        if (idx === -1) return;
        const c = state.mobileGames.completed[idx];
        state.balance = C.round2(state.balance - (c.earnedPoints || 0));
        state.mobileGames.stats.earnedPoints = Math.max(0, C.round2((state.mobileGames.stats.earnedPoints || 0) - (c.earnedPoints || 0)));
        state.mobileGames.completed.splice(idx, 1);
        S.save();
        UI.toast(`${c.name} arşivden geri alındı (-${C.formatPoints(c.earnedPoints)}).`, 'warning');
        window.TrackerApp.App.refresh();
      };
    });
    el.querySelectorAll('[data-arch-del]').forEach((b) => {
      b.onclick = () => {
        state.mobileGames.completed = state.mobileGames.completed.filter((x) => x.id !== b.dataset.archDel);
        S.save();
        UI.toast('Arşiv kaydı silindi.', 'info');
        window.TrackerApp.App.refresh();
      };
    });
  }

  return {
    render,
    logPlaySession,
    getFinishBonus
  };
})();
