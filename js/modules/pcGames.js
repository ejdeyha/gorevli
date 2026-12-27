window.TrackerApp = window.TrackerApp || {};
window.TrackerApp.Modules = window.TrackerApp.Modules || {};

window.TrackerApp.Modules.pcGames = (function () {
  const C = window.TrackerApp.Config;
  const S = window.TrackerApp.Storage;
  const UI = window.TrackerApp.UI;

  let activeFilter = 'all'; // 'all' | 'casual' | 'video'

  function getHourlyCost(game) {
    if (game.category === 'video') return 0;
    if (game.hourlyCost !== null && game.hourlyCost !== undefined && game.hourlyCost !== '') {
      return Number(game.hourlyCost) || 0;
    }
    return S.getState().settings.pcCasualHourlyCost;
  }

  function logPlaySession(opts) {
    // opts: { gameId, hours, minutes, useInventory, transferToVideo, silent }
    const state = S.getState();
    const game = state.pcGames.games.find((g) => g.id === opts.gameId);
    const totalMins = opts.minutes != null ? Math.round(Number(opts.minutes) || 0) : C.hoursToMinutes(opts.hours);
    const hours = C.round2(totalMins / 60);
    if (!game || totalMins <= 0) return { ok: false, error: 'Geçerli oyun ve süre seçin.' };

    game.totalHours = C.round2((game.totalHours || 0) + hours);

    if (game.category === 'video') {
      if (opts.transferToVideo && window.TrackerApp.Modules.videoCreator) {
        window.TrackerApp.Modules.videoCreator.logWork({
          videoId: opts.videoId || null,
          workType: 'Çekim',
          hours,
          note: `PC Oyun (${game.name}) aktarıldı`,
          silent: opts.silent
        });
      } else {
        S.addTransaction({
          module: 'pcGames',
          description: `[Video Amaçlı] ${game.name} — ${C.formatMinutes(totalMins)} (0 Puan)`,
          points: 0,
          type: 'info',
          silent: opts.silent
        });
      }
      return { ok: true, pointsDelta: 0 };
    }

    // Casual game
    const rate = getHourlyCost(game);
    const availInvMins = Math.round(state.inventory.pcCasual || 0);
    let pointsDelta = 0;
    let payNote = '';

    if (opts.useInventory && availInvMins >= totalMins) {
      state.inventory.pcCasual = Math.max(0, availInvMins - totalMins);
      payNote = ` (Envanterden -${C.formatMinutes(totalMins)})`;
    } else {
      pointsDelta = -C.round2((totalMins / 60) * rate);
      game.spentPoints = C.round2((game.spentPoints || 0) + Math.abs(pointsDelta));
    }

    S.addTransaction({
      module: 'pcGames',
      description: `[Keyfi PC] ${game.name} — ${C.formatMinutes(totalMins)}${payNote}`,
      points: pointsDelta,
      type: pointsDelta < 0 ? 'spend' : 'info',
      silent: opts.silent
    });

    return { ok: true, pointsDelta };
  }

  function openAddEditGameModal(game) {
    const state = S.getState();
    const defaultRate = state.settings.pcCasualHourlyCost;

    UI.openModal({
      title: game ? 'PC Oyununu Düzenle' : 'Yeni PC Oyunu Ekle',
      bodyHtml: `
        <div class="form-group">
          <label>Oyun Adı *</label>
          <input type="text" id="pc-name" value="${C.escapeHtml(game ? game.name : '')}" placeholder="Örn: CS2, Elden Ring...">
        </div>
        <div class="form-row">
          <div class="form-group">
            <label>Kategori</label>
            <select id="pc-cat">
              <option value="casual" ${!game || game.category === 'casual' ? 'selected' : ''}>Keyfi Oyun (Puan Maliyetli)</option>
              <option value="video" ${game && game.category === 'video' ? 'selected' : ''}>Video / Geleceğe Dönük (0 Puan)</option>
            </select>
          </div>
          <div class="form-group" id="pc-rate-wrap">
            <label>Saatlik Ücret (Boş = Varsayılan ${defaultRate} P)</label>
            <input type="number" id="pc-rate" value="${game && game.hourlyCost !== null ? game.hourlyCost : ''}" min="0" step="1" placeholder="${defaultRate}">
          </div>
          <div class="form-group" id="pc-status-wrap" style="display:none;">
            <label>İçerik Durumu</label>
            <select id="pc-status">
              <option value="Beklemede" ${!game || game.contentStatus === 'Beklemede' ? 'selected' : ''}>Beklemede</option>
              <option value="Çekimde" ${game && game.contentStatus === 'Çekimde' ? 'selected' : ''}>Çekimde</option>
              <option value="İçerik Çekildi" ${game && game.contentStatus === 'İçerik Çekildi' ? 'selected' : ''}>İçerik Çekildi</option>
            </select>
          </div>
        </div>
        <div class="form-group">
          <label>Notlar</label>
          <textarea id="pc-notes" placeholder="Oyun veya video fikri hakkında notlar...">${C.escapeHtml(game ? game.notes : '')}</textarea>
        </div>
      `,
      onOpen: ({ bodyEl }) => {
        const catEl = bodyEl.querySelector('#pc-cat');
        const rateWrap = bodyEl.querySelector('#pc-rate-wrap');
        const statusWrap = bodyEl.querySelector('#pc-status-wrap');
        function sync() {
          const isVideo = catEl.value === 'video';
          rateWrap.style.display = isVideo ? 'none' : '';
          statusWrap.style.display = isVideo ? '' : 'none';
        }
        catEl.onchange = sync;
        sync();
      },
      buttons: [
        { label: 'İptal', cls: 'btn' },
        {
          label: game ? 'Kaydet' : 'Oyun Ekle',
          cls: 'btn btn-primary',
          onClick: ({ bodyEl }) => {
            const name = bodyEl.querySelector('#pc-name').value.trim();
            const category = bodyEl.querySelector('#pc-cat').value;
            const rateRaw = bodyEl.querySelector('#pc-rate').value.trim();
            const contentStatus = bodyEl.querySelector('#pc-status').value;
            const notes = bodyEl.querySelector('#pc-notes').value.trim();
            if (!name) {
              UI.toast('Oyun adı boş olamaz.', 'danger');
              return false;
            }
            const hourlyCost = rateRaw === '' ? null : Math.max(0, parseFloat(rateRaw) || 0);
            if (game) {
              game.name = name;
              game.category = category;
              game.hourlyCost = hourlyCost;
              game.contentStatus = contentStatus;
              game.notes = notes;
            } else {
              state.pcGames.games.push({
                id: C.uid('pcg'),
                name,
                category,
                hourlyCost,
                totalHours: 0,
                spentPoints: 0,
                notes,
                contentStatus,
                tasks: []
              });
            }
            S.save();
            UI.toast(game ? 'PC oyunu güncellendi.' : `${name} kütüphaneye eklendi.`, 'success');
            window.TrackerApp.App.refresh();
          }
        }
      ]
    });
  }

  function openPlayModal(gameId) {
    const state = S.getState();
    const game = state.pcGames.games.find((g) => g.id === gameId);
    if (!game) return;
    const isVideo = game.category === 'video';
    const rate = getHourlyCost(game);
    const videos = state.videoCreator.videos || [];

    UI.openModal({
      title: `PC Süre Gir — ${game.name}`,
      bodyHtml: `
        <div class="form-row">
          <div class="form-group">
            <label>Saat</label>
            <input type="number" id="pc-p-hours" value="1" min="0" step="0.25">
          </div>
          <div class="form-group">
            <label>Dakika</label>
            <input type="number" id="pc-p-mins" value="0" min="0" step="5">
          </div>
        </div>
        ${!isVideo ? `
          <div class="form-group">
            <label>Ödeme Yöntemi</label>
            <select id="pc-p-pay"></select>
          </div>
        ` : `
          <div class="form-group">
            <label class="flex items-center gap-2" style="cursor:pointer;">
              <input type="checkbox" id="pc-p-transfer" style="width:auto;">
              <span>Bu süreyi Video Görevlisi'ne "Çekim" süresi olarak aktar (-${state.settings.videoWorkHourlyPoints} P/saat)</span>
            </label>
          </div>
          <div class="form-group" id="pc-p-vid-wrap" style="display:none;">
            <label>Bağlanacak Video Projesi (Opsiyonel)</label>
            <select id="pc-p-vid">
              <option value="">(Genel Çekim Emeği)</option>
              ${videos.map((v) => `<option value="${v.id}">${C.escapeHtml(v.title)}</option>`).join('')}
            </select>
          </div>
        `}
        <div id="pc-p-preview" class="preview-box"></div>
      `,
      onOpen: ({ bodyEl }) => {
        const hEl = bodyEl.querySelector('#pc-p-hours');
        const mEl = bodyEl.querySelector('#pc-p-mins');
        const payEl = bodyEl.querySelector('#pc-p-pay');
        const transferEl = bodyEl.querySelector('#pc-p-transfer');
        const vidWrap = bodyEl.querySelector('#pc-p-vid-wrap');
        const previewEl = bodyEl.querySelector('#pc-p-preview');

        function update(autoPay) {
          const totalMins = C.parseTotalMinutes(hEl.value, mEl.value);
          const hrs = totalMins / 60;
          if (isVideo) {
            const doTransfer = transferEl && transferEl.checked;
            if (vidWrap) vidWrap.style.display = doTransfer ? '' : 'none';
            if (doTransfer) {
              const cost = C.round2(hrs * state.settings.videoWorkHourlyPoints);
              previewEl.className = 'preview-box danger';
              previewEl.innerHTML = `<span>Video Çekim Süresi Aktarımı (${C.formatMinutes(totalMins)})</span><strong class="text-red">-${C.formatPoints(cost)}</strong>`;
            } else {
              previewEl.className = 'preview-box';
              previewEl.innerHTML = `<span>İçerik / Geleceğe Dönük (${C.formatMinutes(totalMins)})</span><strong class="text-cyan">0 P</strong>`;
            }
          } else {
            const availMins = Math.round(state.inventory.pcCasual || 0);
            const canInv = totalMins > 0 && availMins >= totalMins;
            const cost = C.round2(hrs * rate);
            const prev = payEl.value;
            payEl.innerHTML = `
              <option value="inventory" ${!canInv ? 'disabled' : ''}>Envanterdeki PC Hakkından Düş (0 Puan) — Mevcut: ${C.formatMinutes(availMins)}</option>
              <option value="balance">Doğrudan Bakiyeden Düş (-${C.formatPoints(cost)})</option>
            `;
            payEl.value = autoPay ? (canInv ? 'inventory' : 'balance') : ((prev === 'inventory' && canInv) ? 'inventory' : 'balance');
            if (payEl.value === 'inventory' && canInv) {
              previewEl.className = 'preview-box success';
              previewEl.innerHTML = `<span>${C.formatMinutes(totalMins)} (Envanterden -${C.formatMinutes(totalMins)})</span><strong class="text-green">0 P</strong>`;
            } else {
              previewEl.className = 'preview-box danger';
              previewEl.innerHTML = `<span>${C.formatMinutes(totalMins)} (${rate} P / 60 dk)</span><strong class="text-red">-${C.formatPoints(cost)}</strong>`;
            }
          }
        }

        hEl.oninput = () => update(true);
        mEl.oninput = () => update(true);
        if (payEl) payEl.onchange = () => update(false);
        if (transferEl) transferEl.onchange = () => update(false);
        update(true);
      },
      buttons: [
        { label: 'İptal', cls: 'btn' },
        {
          label: 'Kaydet',
          cls: 'btn btn-primary',
          onClick: ({ bodyEl }) => {
            const totalMins = C.parseTotalMinutes(
              bodyEl.querySelector('#pc-p-hours').value,
              bodyEl.querySelector('#pc-p-mins').value
            );
            if (totalMins <= 0) {
              UI.toast('Geçerli bir süre girin.', 'danger');
              return false;
            }
            const useInv = !isVideo && bodyEl.querySelector('#pc-p-pay').value === 'inventory';
            const transfer = isVideo && bodyEl.querySelector('#pc-p-transfer').checked;
            const videoId = isVideo && transfer ? bodyEl.querySelector('#pc-p-vid').value : null;

            const res = logPlaySession({
              gameId: game.id,
              minutes: totalMins,
              useInventory: useInv,
              transferToVideo: transfer,
              videoId
            });
            if (res.ok) {
              UI.toast(`${game.name} için ${C.formatMinutes(totalMins)} işlendi.`, 'success');
              window.TrackerApp.App.refresh();
            }
          }
        }
      ]
    });
  }

  function openAddGoalModal(gameId) {
    const state = S.getState();
    const game = state.pcGames.games.find((g) => g.id === gameId);
    if (!game) return;
    const isCasual = game.category === 'casual';
    UI.openModal({
      title: `${game.name} — Görev / Hedef Ekle`,
      bodyHtml: `
        <div class="form-group">
          <label>Görev Türü</label>
          <select id="pc-goal-type">
            <option value="single">Tek Seferlik Görev (İşaretlemeli)</option>
            <option value="counter">Adetli / Sayaçlı Görev (Örn: Gol, Kill, Maç)</option>
          </select>
        </div>
        <div class="form-group">
          <label>Hedef / Görev *</label>
          <input type="text" id="pc-goal-title" placeholder="Örn: Elmas ranka çık veya Gol Atma...">
        </div>
        <div class="form-row">
          <div class="form-group">
            <label id="pc-goal-pts-lbl">Görev Ödül Puanı (+)</label>
            <input type="number" id="pc-goal-pts" value="${isCasual ? 20 : 0}" min="0" step="1">
          </div>
          <div class="form-group" id="pc-goal-unit-wrap" style="display:none;">
            <label>Birim Adı</label>
            <input type="text" id="pc-goal-unit" value="adet" placeholder="Örn: gol, kill, maç, adet">
          </div>
        </div>
        <span class="help-text">${isCasual ? 'Keyfi oyun görevleri tamamlandığında / arttırıldığında bakiyene puan kazandırır.' : 'İstersen bu görev için ödül puanı belirleyebilirsin (0 = puansız).'}</span>
      `,
      onOpen: ({ bodyEl }) => {
        const typeEl = bodyEl.querySelector('#pc-goal-type');
        const unitWrap = bodyEl.querySelector('#pc-goal-unit-wrap');
        const ptsLbl = bodyEl.querySelector('#pc-goal-pts-lbl');
        const ptsEl = bodyEl.querySelector('#pc-goal-pts');
        typeEl.onchange = () => {
          const isCounter = typeEl.value === 'counter';
          unitWrap.style.display = isCounter ? '' : 'none';
          ptsLbl.textContent = isCounter ? 'Birim / Adet Başına Puan (+)' : 'Görev Ödül Puanı (+)';
          if (isCasual && isCounter && ptsEl.value === '20') ptsEl.value = '5';
          else if (isCasual && !isCounter && ptsEl.value === '5') ptsEl.value = '20';
        };
      },
      buttons: [
        { label: 'İptal', cls: 'btn' },
        {
          label: 'Görev Ekle',
          cls: 'btn btn-success',
          onClick: ({ bodyEl }) => {
            const type = bodyEl.querySelector('#pc-goal-type').value;
            const title = bodyEl.querySelector('#pc-goal-title').value.trim();
            const points = Math.max(0, parseFloat(bodyEl.querySelector('#pc-goal-pts').value) || 0);
            const unit = (bodyEl.querySelector('#pc-goal-unit').value || '').trim() || 'adet';
            if (!title) { UI.toast('Hedef boş olamaz.', 'danger'); return false; }
            game.tasks = game.tasks || [];
            game.tasks.push({
              id: C.uid('pct'),
              type,
              title,
              points,
              unit: type === 'counter' ? unit : undefined,
              count: type === 'counter' ? 0 : undefined,
              done: false
            });
            S.save();
            UI.toast(type === 'counter' ? 'Adetli oyun görevi eklendi.' : 'Oyun görevi eklendi.', 'success');
            window.TrackerApp.App.refresh();
          }
        }
      ]
    });
  }

  function adjustCounterGoal(gameId, taskId, delta) {
    const state = S.getState();
    const g = state.pcGames.games.find((x) => x.id === gameId);
    const t = g && g.tasks && g.tasks.find((x) => x.id === taskId);
    if (!t || t.type !== 'counter') return;

    const current = Number(t.count) || 0;
    const next = Math.max(0, current + delta);
    const actualDelta = next - current;
    if (actualDelta === 0) return;

    t.count = next;
    const ptsDelta = C.round2(actualDelta * (Number(t.points) || 0));
    const unit = t.unit || 'adet';

    if (ptsDelta !== 0) {
      S.addTransaction({
        module: 'pcGames',
        description: `PC Adetli Görev (${g.name} — ${t.title}): ${actualDelta > 0 ? '+' : ''}${actualDelta} ${unit} (Toplam: ${next})`,
        points: ptsDelta,
        type: ptsDelta > 0 ? 'gain' : 'spend'
      });
      UI.toast(`${t.title}: ${actualDelta > 0 ? '+' : ''}${actualDelta} ${unit} (${C.formatPoints(ptsDelta, true)})`, ptsDelta > 0 ? 'success' : 'warning');
    } else {
      S.save();
    }
    window.TrackerApp.App.refresh();
  }

  function render(container) {
    const state = S.getState();
    const games = state.pcGames.games;
    const casualGames = games.filter((g) => g.category === 'casual');
    const videoGames = games.filter((g) => g.category === 'video');

    const casualHours = C.round2(casualGames.reduce((a, g) => a + (g.totalHours || 0), 0));
    const casualSpent = C.round2(casualGames.reduce((a, g) => a + (g.spentPoints || 0), 0));
    const videoHours = C.round2(videoGames.reduce((a, g) => a + (g.totalHours || 0), 0));

    const filtered = activeFilter === 'all' ? games : games.filter((g) => g.category === activeFilter);

    container.innerHTML = `
      <div class="page-header">
        <div class="page-title-wrap">
          <h1><span>🖥️</span> PC Oyun Görevlisi</h1>
          <p class="page-subtitle">Keyfi oyunlar saat başı puan harcar; Video/Geleceğe dönük oyunlar 0 puanla içerik takibi yapar.</p>
        </div>
        <div class="page-actions">
          <button class="btn btn-success" id="pc-btn-add">+ Yeni PC Oyunu</button>
        </div>
      </div>

      <div class="stats-grid">
        ${UI.statCard('Keyfi Oyun Saati', C.formatHours(casualHours), `Harcanan: -${C.formatPoints(casualSpent)}`, 'var(--red)', 'text-red')}
        ${UI.statCard('İçerik / Video Saati', C.formatHours(videoHours), '0 Puan maliyetli', 'var(--cyan)', 'text-cyan')}
        ${UI.statCard('Kütüphane', `${games.length} Oyun`, `${casualGames.length} Keyfi • ${videoGames.length} Video`, 'var(--amber)')}
        ${UI.statCard('PC Oyun Envanteri', C.formatMinutes(state.inventory.pcCasual), 'Marketten alınan dakika hakkı', 'var(--green)', 'text-green')}
      </div>

      <div class="tabs">
        <button class="tab-btn ${activeFilter === 'all' ? 'active' : ''}" data-f="all">Tümü (${games.length})</button>
        <button class="tab-btn ${activeFilter === 'casual' ? 'active' : ''}" data-f="casual">Keyfi Oyunlar (${casualGames.length})</button>
        <button class="tab-btn ${activeFilter === 'video' ? 'active' : ''}" data-f="video">Video / Geleceğe Dönük (${videoGames.length})</button>
      </div>

      <div id="pc-grid"></div>
    `;

    container.querySelector('#pc-btn-add').onclick = () => openAddEditGameModal(null);
    container.querySelectorAll('.tab-btn').forEach((b) => {
      b.onclick = () => {
        activeFilter = b.dataset.f;
        render(container);
      };
    });

    const grid = container.querySelector('#pc-grid');
    if (!filtered.length) {
      grid.innerHTML = `<div class="empty-state"><div class="empty-state-icon">🖥️</div><p>Bu kategoride henüz PC oyunu yok.</p></div>`;
      return;
    }

    grid.innerHTML = `<div class="cards-grid">${filtered.map((g) => {
      const isVideo = g.category === 'video';
      const rate = getHourlyCost(g);
      const tasks = g.tasks || [];
      return `
        <div class="card">
          <div class="card-header">
            <h3 class="card-title">${C.escapeHtml(g.name)}</h3>
            <span class="badge ${isVideo ? 'badge-cyan' : 'badge-red'}">
              ${isVideo ? '🎬 Video (0 P)' : `🎮 Keyfi (${rate} P/sa)`}
            </span>
          </div>

          <div class="flex flex-wrap gap-2 mb-2 help-text">
            <span>Toplam Süre: <strong style="color:var(--text-primary)">${C.formatHours(g.totalHours || 0)}</strong></span>
            ${!isVideo ? `<span>• Harcanan: <strong class="text-red">-${C.formatPoints(g.spentPoints || 0)}</strong></span>` : `<span>• Durum: <span class="badge badge-amber">${C.escapeHtml(g.contentStatus || 'Beklemede')}</span></span>`}
          </div>
          ${g.notes ? `<p class="help-text mb-2">${C.escapeHtml(g.notes)}</p>` : ''}

          <div class="flex flex-wrap gap-2 mb-3">
            <button class="btn btn-primary btn-xs" data-act="play" data-id="${g.id}">⏱️ Süre Gir</button>
            <button class="btn btn-xs" data-act="goal" data-id="${g.id}">+ Hedef</button>
            <button class="btn btn-xs" data-act="edit" data-id="${g.id}">✏️ Düzenle</button>
            <button class="btn btn-danger btn-xs" data-act="del" data-id="${g.id}">🗑️</button>
          </div>

          ${tasks.length ? `
            <div class="checklist">
              ${tasks.map((t) => {
                if (t.type === 'counter') {
                  const cnt = Number(t.count) || 0;
                  const unit = t.unit || 'adet';
                  return `
                    <div class="check-item" style="flex-wrap:wrap;">
                      <div style="flex:1;min-width:130px;">
                        <strong>${C.escapeHtml(t.title)}</strong>
                        <div class="help-text">Toplam: <strong class="text-cyan">${cnt} ${C.escapeHtml(unit)}</strong>${(t.points || 0) > 0 ? ` • +${C.formatPoints(t.points)} / ${C.escapeHtml(unit)}` : ''}</div>
                      </div>
                      <div class="flex items-center gap-2 flex-wrap">
                        <button class="btn btn-xs" data-act="cnt-adj" data-gid="${g.id}" data-tid="${t.id}" data-d="-1" ${cnt <= 0 ? 'disabled' : ''}>-1</button>
                        <button class="btn btn-success btn-xs" data-act="cnt-adj" data-gid="${g.id}" data-tid="${t.id}" data-d="1">+1</button>
                        <button class="btn btn-primary btn-xs" data-act="cnt-adj" data-gid="${g.id}" data-tid="${t.id}" data-d="5">+5</button>
                        <button class="btn btn-xs" data-act="cnt-custom" data-gid="${g.id}" data-tid="${t.id}">+N</button>
                        <button class="btn btn-xs" data-act="del-goal" data-gid="${g.id}" data-tid="${t.id}">✕</button>
                      </div>
                    </div>
                  `;
                }
                return `
                  <div class="check-item ${t.done ? 'done' : ''}">
                    <label class="check-left">
                      <input type="checkbox" data-act="toggle-goal" data-gid="${g.id}" data-tid="${t.id}" ${t.done ? 'checked' : ''}>
                      <span class="check-title">${C.escapeHtml(t.title)}</span>
                    </label>
                    <div class="flex items-center gap-2">
                      ${(t.points || 0) > 0 ? `<span class="badge badge-green">+${C.formatPoints(t.points)}</span>` : ''}
                      <button class="btn btn-xs" data-act="del-goal" data-gid="${g.id}" data-tid="${t.id}">✕</button>
                    </div>
                  </div>
                `;
              }).join('')}
            </div>
          ` : ''}
        </div>
      `;
    }).join('')}</div>`;

    grid.querySelectorAll('[data-act="play"]').forEach((b) => { b.onclick = () => openPlayModal(b.dataset.id); });
    grid.querySelectorAll('[data-act="goal"]').forEach((b) => { b.onclick = () => openAddGoalModal(b.dataset.id); });
    grid.querySelectorAll('[data-act="edit"]').forEach((b) => {
      b.onclick = () => {
        const g = state.pcGames.games.find((x) => x.id === b.dataset.id);
        if (g) openAddEditGameModal(g);
      };
    });
    grid.querySelectorAll('[data-act="del"]').forEach((b) => {
      b.onclick = () => {
        const g = state.pcGames.games.find((x) => x.id === b.dataset.id);
        if (!g) return;
        UI.confirm({
          title: 'PC Oyununu Sil',
          message: `<strong>${C.escapeHtml(g.name)}</strong> kütüphaneden silinsin mi?`,
          danger: true,
          confirmLabel: 'Sil',
          onConfirm: () => {
            state.pcGames.games = state.pcGames.games.filter((x) => x.id !== g.id);
            S.save();
            UI.toast('Oyun silindi.', 'info');
            window.TrackerApp.App.refresh();
          }
        });
      };
    });
    grid.querySelectorAll('[data-act="toggle-goal"]').forEach((cb) => {
      cb.onchange = () => {
        const g = state.pcGames.games.find((x) => x.id === cb.dataset.gid);
        const t = g && g.tasks.find((x) => x.id === cb.dataset.tid);
        if (!t) return;
        t.done = cb.checked;
        const pts = Number(t.points) || 0;
        if (pts > 0) {
          if (t.done) {
            S.addTransaction({
              module: 'pcGames',
              description: `PC Oyun Görevi Tamamlandı: ${g.name} — ${t.title}`,
              points: pts,
              type: 'gain'
            });
            UI.toast(`Görev tamamlandı! +${C.formatPoints(pts)}`, 'success');
          } else {
            S.addTransaction({
              module: 'pcGames',
              description: `PC Oyun Görevi Geri Alındı: ${g.name} — ${t.title}`,
              points: -pts,
              type: 'spend'
            });
            UI.toast(`Görev işareti kaldırıldı (-${C.formatPoints(pts)})`, 'warning');
          }
        } else {
          S.save();
        }
        window.TrackerApp.App.refresh();
      };
    });
    grid.querySelectorAll('[data-act="cnt-adj"]').forEach((b) => {
      b.onclick = () => adjustCounterGoal(b.dataset.gid, b.dataset.tid, parseInt(b.dataset.d, 10));
    });
    grid.querySelectorAll('[data-act="cnt-custom"]').forEach((b) => {
      b.onclick = () => {
        const g = state.pcGames.games.find((x) => x.id === b.dataset.gid);
        const t = g && g.tasks && g.tasks.find((x) => x.id === b.dataset.tid);
        if (!t) return;
        UI.openModal({
          title: `${t.title} — Adet Ekle`,
          bodyHtml: `
            <div class="form-group">
              <label>Eklenecek ${C.escapeHtml(t.unit || 'adet')} Sayısı${(t.points || 0) > 0 ? ` (+${C.formatPoints(t.points)} / ${C.escapeHtml(t.unit || 'adet')})` : ''}</label>
              <input type="number" id="pc-cnt-val" value="1" min="1" step="1">
            </div>
          `,
          buttons: [
            { label: 'İptal', cls: 'btn' },
            {
              label: 'Ekle',
              cls: 'btn btn-success',
              onClick: ({ bodyEl }) => {
                const v = parseInt(bodyEl.querySelector('#pc-cnt-val').value, 10) || 0;
                if (v <= 0) { UI.toast('En az 1 girin.', 'danger'); return false; }
                adjustCounterGoal(g.id, t.id, v);
              }
            }
          ]
        });
      };
    });
    grid.querySelectorAll('[data-act="del-goal"]').forEach((b) => {
      b.onclick = () => {
        const g = state.pcGames.games.find((x) => x.id === b.dataset.gid);
        if (g) { g.tasks = g.tasks.filter((x) => x.id !== b.dataset.tid); S.save(); window.TrackerApp.App.refresh(); }
      };
    });
  }

  return {
    render,
    logPlaySession,
    getHourlyCost
  };
})();
