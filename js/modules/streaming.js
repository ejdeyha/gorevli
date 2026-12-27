window.TrackerApp = window.TrackerApp || {};
window.TrackerApp.Modules = window.TrackerApp.Modules || {};

window.TrackerApp.Modules.streaming = (function () {
  const C = window.TrackerApp.Config;
  const S = window.TrackerApp.Storage;
  const UI = window.TrackerApp.UI;

  function calcSeasonBonus(seasonNumber, episodeCount) {
    const mult = Number(S.getState().settings.streamingSeasonMultiplier) || 10;
    return C.round2(seasonNumber * mult * episodeCount);
  }

  function calcShowFinishBonus(item) {
    const mult = Number(S.getState().settings.streamingFinishMultiplier) || 25;
    const totalSeasons = item.seasons.length;
    const totalEpisodes = item.seasons.reduce((acc, s) => acc + (s.totalEpisodes || 0), 0);
    return C.round2(totalSeasons * mult * totalEpisodes);
  }

  function logWatchHours(platformId, optsOrHours, itemId, silent) {
    const state = S.getState();
    const plat = state.streaming[platformId];
    const meta = C.STREAMING_PLATFORMS[platformId];
    if (!plat || !meta) return { ok: false };

    let totalMins = 0;
    let useInventory = false;
    let targetItemId = itemId || null;
    let isSilent = !!silent;

    if (optsOrHours && typeof optsOrHours === 'object') {
      totalMins = optsOrHours.minutes != null
        ? Math.round(Number(optsOrHours.minutes) || 0)
        : C.hoursToMinutes(optsOrHours.hours);
      useInventory = !!optsOrHours.useInventory;
      targetItemId = optsOrHours.itemId || null;
      isSilent = !!optsOrHours.silent;
    } else {
      totalMins = C.hoursToMinutes(optsOrHours);
    }

    if (totalMins <= 0) return { ok: false };

    const h = C.round2(totalMins / 60);
    const rate = Number(state.settings.streamingHourlyPoints) || 10;
    const availInvMins = Math.round(state.inventory.entertainmentWatch || 0);

    let pointsDelta = 0;
    let payNote = '';
    if (useInventory && availInvMins >= totalMins) {
      state.inventory.entertainmentWatch = Math.max(0, availInvMins - totalMins);
      payNote = ` (Eğlence Hakkından -${C.formatMinutes(totalMins)})`;
    } else {
      pointsDelta = -C.round2((totalMins / 60) * rate);
      plat.stats.spentPoints = C.round2((plat.stats.spentPoints || 0) + Math.abs(pointsDelta));
    }

    plat.stats.hours = C.round2((plat.stats.hours || 0) + h);

    let itemTitle = '';
    if (targetItemId) {
      const it = plat.items.find((x) => x.id === targetItemId);
      if (it) {
        it.hoursWatched = C.round2((it.hoursWatched || 0) + h);
        itemTitle = ` — ${it.title}`;
      }
    }

    S.addTransaction({
      module: platformId,
      description: `${meta.name} İzleme Süresi${itemTitle} (${C.formatMinutes(totalMins)})${payNote}`,
      points: pointsDelta,
      type: pointsDelta < 0 ? 'spend' : 'info',
      silent: isSilent
    });

    return { ok: true, pointsDelta };
  }

  function addEpisodesToSeason(platformId, itemId, seasonIdx, qty) {
    const state = S.getState();
    const plat = state.streaming[platformId];
    const meta = C.STREAMING_PLATFORMS[platformId];
    const item = plat.items.find((x) => x.id === itemId);
    if (!item || !item.seasons[seasonIdx]) return;

    const season = item.seasons[seasonIdx];
    const remaining = Math.max(0, season.totalEpisodes - season.watchedEpisodes);
    const actualAdd = Math.min(remaining, Math.max(1, parseInt(qty, 10) || 1));
    if (actualAdd <= 0) {
      UI.toast('Bu sezondaki tüm bölümler zaten izlendi.', 'info');
      return;
    }

    const epPts = Number(state.settings.streamingEpisodePoints) || 5;
    const gain = C.round2(actualAdd * epPts);

    season.watchedEpisodes += actualAdd;
    plat.stats.episodes += actualAdd;
    plat.stats.earnedPoints = C.round2(plat.stats.earnedPoints + gain);

    S.addTransaction({
      module: platformId,
      description: `${meta.name}: ${item.title} S${season.seasonNumber} (+${actualAdd} bölüm)`,
      points: gain,
      type: 'gain'
    });

    UI.toast(`${item.title} S${season.seasonNumber}: +${actualAdd} bölüm (+${C.formatPoints(gain)})`, 'success');
    window.TrackerApp.App.refresh();
  }

  function completeSeason(platformId, itemId, seasonIdx) {
    const state = S.getState();
    const plat = state.streaming[platformId];
    const meta = C.STREAMING_PLATFORMS[platformId];
    const item = plat.items.find((x) => x.id === itemId);
    if (!item || !item.seasons[seasonIdx]) return;

    const season = item.seasons[seasonIdx];
    if (season.completed) return;

    // Award any remaining episodes + season bonus
    const remEps = Math.max(0, season.totalEpisodes - season.watchedEpisodes);
    const epPts = Number(state.settings.streamingEpisodePoints) || 5;
    const epGain = C.round2(remEps * epPts);
    const seasonBonus = calcSeasonBonus(season.seasonNumber, season.totalEpisodes);
    const totalGain = C.round2(epGain + seasonBonus);

    season.watchedEpisodes = season.totalEpisodes;
    season.completed = true;
    plat.stats.episodes += remEps;
    plat.stats.seasons += 1;
    plat.stats.earnedPoints = C.round2(plat.stats.earnedPoints + totalGain);

    const epNote = remEps > 0 ? ` (+${remEps} kalan bölüm: +${C.formatPoints(epGain)})` : '';
    S.addTransaction({
      module: platformId,
      description: `${meta.name}: ${item.title} — Sezon ${season.seasonNumber} Tamamlandı${epNote}`,
      points: totalGain,
      type: 'gain',
      sound: 'complete'
    });

    UI.toast(`Sezon ${season.seasonNumber} tamamlandı! +${C.formatPoints(totalGain)}`, 'success');
    window.TrackerApp.App.refresh();
  }

  function finishShow(platformId, itemId) {
    const state = S.getState();
    const plat = state.streaming[platformId];
    const meta = C.STREAMING_PLATFORMS[platformId];
    const item = plat.items.find((x) => x.id === itemId);
    if (!item || item.completed) return;

    // For a movie, ensure the single season/episode is marked watched if not already
    if (item.type === 'movie' && item.seasons.length === 1 && !item.seasons[0].completed) {
      item.seasons[0].watchedEpisodes = 1;
      item.seasons[0].completed = true;
    }

    const bonus = calcShowFinishBonus(item);
    item.completed = true;
    item.finishedAt = Date.now();
    plat.stats.finishedShows += 1;
    plat.stats.earnedPoints = C.round2(plat.stats.earnedPoints + bonus);

    S.addTransaction({
      module: platformId,
      description: `${meta.name} Yapım Bitirme Bonusu: ${item.title}`,
      points: bonus,
      type: 'gain',
      sound: 'complete'
    });

    UI.toast(`${item.title} tamamen bitirildi! +${C.formatPoints(bonus)}`, 'success');
    window.TrackerApp.App.refresh();
  }

  function openWatchHoursModal(platformId, preselectedItemId) {
    const state = S.getState();
    const plat = state.streaming[platformId];
    const meta = C.STREAMING_PLATFORMS[platformId];
    const rate = Number(state.settings.streamingHourlyPoints) || 10;
    const availInvMins = Math.round(state.inventory.entertainmentWatch || 0);

    UI.openModal({
      title: `${meta.name} — İzleme Süresi Gir (-${rate} P / 60 dk)`,
      bodyHtml: `
        <div class="form-group">
          <label>Yapım Seç (Opsiyonel)</label>
          <select id="st-w-item">
            <option value="">(Genel ${meta.name} İzleme)</option>
            ${plat.items.map((x) => `<option value="${x.id}" ${x.id === preselectedItemId ? 'selected' : ''}>${C.escapeHtml(x.title)}</option>`).join('')}
          </select>
        </div>
        <div class="form-row">
          <div class="form-group">
            <label>Saat</label>
            <input type="number" id="st-w-hours" value="1" min="0" step="0.25">
          </div>
          <div class="form-group">
            <label>Dakika</label>
            <input type="number" id="st-w-mins" value="0" min="0" step="5">
          </div>
        </div>
        <div class="form-group">
          <label>Ödeme Yöntemi</label>
          <select id="st-w-pay"></select>
        </div>
        <div id="st-w-preview" class="preview-box danger"></div>
      `,
      onOpen: ({ bodyEl }) => {
        const hEl = bodyEl.querySelector('#st-w-hours');
        const mEl = bodyEl.querySelector('#st-w-mins');
        const payEl = bodyEl.querySelector('#st-w-pay');
        const prev = bodyEl.querySelector('#st-w-preview');
        function upd(autoPay) {
          const totalMins = C.parseTotalMinutes(hEl.value, mEl.value);
          const cost = C.round2((totalMins / 60) * rate);
          const canInv = totalMins > 0 && availInvMins >= totalMins;
          const prevPay = payEl.value;
          payEl.innerHTML = `
            <option value="inventory" ${!canInv ? 'disabled' : ''}>Eğlence İçeriği Hakkından Düş (0 P) — Mevcut: ${C.formatMinutes(availInvMins)}</option>
            <option value="balance">Doğrudan Bakiyeden Düş (-${C.formatPoints(cost)})</option>
          `;
          payEl.value = autoPay ? (canInv ? 'inventory' : 'balance') : ((prevPay === 'inventory' && canInv) ? 'inventory' : 'balance');
          if (payEl.value === 'inventory' && canInv) {
            prev.className = 'preview-box success';
            prev.innerHTML = `<span>${C.formatMinutes(totalMins)} (Envanterden -${C.formatMinutes(totalMins)})</span><strong class="text-green">0 P</strong>`;
          } else {
            prev.className = 'preview-box danger';
            prev.innerHTML = `<span>${C.formatMinutes(totalMins)} (-${rate} P / 60 dk)</span><strong class="text-red">-${C.formatPoints(cost)}</strong>`;
          }
        }
        hEl.oninput = () => upd(true);
        mEl.oninput = () => upd(true);
        payEl.onchange = () => upd(false);
        upd(true);
      },
      buttons: [
        { label: 'İptal', cls: 'btn' },
        {
          label: 'Süreyi İşle',
          cls: 'btn btn-danger',
          onClick: ({ bodyEl }) => {
            const totalMins = C.parseTotalMinutes(
              bodyEl.querySelector('#st-w-hours').value,
              bodyEl.querySelector('#st-w-mins').value
            );
            const itemId = bodyEl.querySelector('#st-w-item').value || null;
            const useInv = bodyEl.querySelector('#st-w-pay').value === 'inventory';
            if (totalMins <= 0) { UI.toast('Geçerli bir süre girin.', 'danger'); return false; }
            const res = logWatchHours(platformId, { minutes: totalMins, itemId, useInventory: useInv });
            if (res.ok) {
              UI.toast(`${meta.name} izleme süresi işlendi (${res.pointsDelta === 0 ? 'Envanter 0 P' : C.formatPoints(res.pointsDelta, true)})`, res.pointsDelta < 0 ? 'warning' : 'success');
              window.TrackerApp.App.refresh();
            }
          }
        }
      ]
    });
  }

  function openAddShowModal(platformId) {
    const state = S.getState();
    const plat = state.streaming[platformId];
    const meta = C.STREAMING_PLATFORMS[platformId];

    UI.openModal({
      title: `${meta.name} — Yeni Dizi / Film Ekle`,
      bodyHtml: `
        <div class="form-row">
          <div class="form-group">
            <label>Tür</label>
            <select id="st-type">
              <option value="series">Dizi</option>
              <option value="movie">Film (1 Sezon, 1 Bölüm)</option>
            </select>
          </div>
          <div class="form-group" id="st-scount-wrap">
            <label>Sezon Sayısı</label>
            <input type="number" id="st-scount" value="1" min="1" max="30">
          </div>
        </div>
        <div class="form-group">
          <label>Dizi / Film Adı *</label>
          <input type="text" id="st-title" placeholder="Örn: Stranger Things, The Boys, The Last of Us...">
        </div>
        <div id="st-seasons-inputs"></div>
        <div id="st-add-preview" class="preview-box success"></div>
      `,
      onOpen: ({ bodyEl }) => {
        const typeEl = bodyEl.querySelector('#st-type');
        const countEl = bodyEl.querySelector('#st-scount');
        const countWrap = bodyEl.querySelector('#st-scount-wrap');
        const inputsEl = bodyEl.querySelector('#st-seasons-inputs');
        const prevEl = bodyEl.querySelector('#st-add-preview');

        function renderSeasonInputs() {
          const isMovie = typeEl.value === 'movie';
          countWrap.style.display = isMovie ? 'none' : '';
          if (isMovie) {
            inputsEl.innerHTML = `<p class="help-text">Filmler otomatik olarak <strong>1 sezon, 1 bölüm</strong> kabul edilir. Bitirince final bonusu (+${state.settings.streamingFinishMultiplier} P) ve eklediğin izleme saat puanını verir.</p>`;
            updatePreview();
            return;
          }
          const n = Math.max(1, Math.min(30, parseInt(countEl.value, 10) || 1));
          let html = '<div class="form-row">';
          for (let i = 1; i <= n; i++) {
            html += `
              <div class="form-group">
                <label>Sezon ${i} Bölüm Sayısı</label>
                <input type="number" class="st-sep-in" data-snum="${i}" value="8" min="1" max="200">
              </div>
            `;
          }
          html += '</div>';
          inputsEl.innerHTML = html;
          inputsEl.querySelectorAll('.st-sep-in').forEach((inp) => { inp.oninput = updatePreview; });
          updatePreview();
        }

        function updatePreview() {
          const isMovie = typeEl.value === 'movie';
          if (isMovie) {
            const b = state.settings.streamingFinishMultiplier;
            prevEl.innerHTML = `<span>Film Bitirme Final Bonusu</span><strong class="text-green">+${C.formatPoints(b)}</strong>`;
            return;
          }
          const epInputs = Array.from(inputsEl.querySelectorAll('.st-sep-in'));
          const totalS = epInputs.length;
          const totalE = epInputs.reduce((acc, el) => acc + (Math.max(1, parseInt(el.value, 10) || 1)), 0);
          const finalBonus = totalS * state.settings.streamingFinishMultiplier * totalE;
          prevEl.innerHTML = `<span>${totalS} Sezon, ${totalE} Bölüm — Final Bonusu</span><strong class="text-green">+${C.formatPoints(finalBonus)}</strong>`;
        }

        typeEl.onchange = renderSeasonInputs;
        countEl.oninput = renderSeasonInputs;
        renderSeasonInputs();
      },
      buttons: [
        { label: 'İptal', cls: 'btn' },
        {
          label: 'Kütüphaneye Ekle',
          cls: 'btn btn-primary',
          onClick: ({ bodyEl }) => {
            const title = bodyEl.querySelector('#st-title').value.trim();
            const type = bodyEl.querySelector('#st-type').value;
            if (!title) { UI.toast('Yapım adı girin.', 'danger'); return false; }

            let seasons = [];
            if (type === 'movie') {
              seasons = [{ seasonNumber: 1, totalEpisodes: 1, watchedEpisodes: 0, completed: false }];
            } else {
              const epInputs = Array.from(bodyEl.querySelectorAll('.st-sep-in'));
              seasons = epInputs.map((el, idx) => ({
                seasonNumber: idx + 1,
                totalEpisodes: Math.max(1, parseInt(el.value, 10) || 1),
                watchedEpisodes: 0,
                completed: false
              }));
            }

            plat.items.unshift({
              id: C.uid('st'),
              title,
              type,
              seasons,
              hoursWatched: 0,
              completed: false,
              createdAt: Date.now()
            });
            S.save();
            UI.toast(`${title} ${meta.name} listesine eklendi.`, 'success');
            window.TrackerApp.App.refresh();
          }
        }
      ]
    });
  }

  function openEditShowModal(platformId, itemId) {
    const plat = S.getState().streaming[platformId];
    const item = plat && plat.items.find((x) => x.id === itemId);
    if (!item) return;

    const isSeries = item.type === 'series';
    let draftSeasons = item.seasons.map((s) => ({
      seasonNumber: s.seasonNumber,
      totalEpisodes: s.totalEpisodes,
      watchedEpisodes: s.watchedEpisodes,
      completed: !!s.completed
    }));

    UI.openModal({
      title: `Yapımı Düzenle — ${item.title}`,
      large: isSeries,
      bodyHtml: `
        <div class="form-group">
          <label>Dizi / Film Adı *</label>
          <input type="text" id="st-ed-title" value="${C.escapeHtml(item.title)}">
        </div>
        ${isSeries ? `
          <div class="flex items-center justify-between mb-2">
            <label style="margin:0;">Sezonlar ve Bölüm Sayıları</label>
            <button type="button" class="btn btn-primary btn-xs" id="st-ed-add-s">+ Sezon Ekle</button>
          </div>
          <div id="st-ed-seasons" class="season-list"></div>
          <p class="help-text mt-2">Not: Toplam bölüm sayısını arttırdığında o sezon yeniden devam ediyor olarak açılır.</p>
        ` : ''}
      `,
      onOpen: ({ bodyEl }) => {
        if (!isSeries) return;
        const listEl = bodyEl.querySelector('#st-ed-seasons');

        function syncDraftFromDom() {
          listEl.querySelectorAll('.st-ed-row').forEach((row, idx) => {
            if (!draftSeasons[idx]) return;
            const tot = Math.max(1, parseInt(row.querySelector('.st-ed-tot').value, 10) || 1);
            const wat = Math.max(0, Math.min(tot, parseInt(row.querySelector('.st-ed-wat').value, 10) || 0));
            draftSeasons[idx].totalEpisodes = tot;
            draftSeasons[idx].watchedEpisodes = wat;
            draftSeasons[idx].completed = wat >= tot ? draftSeasons[idx].completed : false;
          });
        }

        function renderRows() {
          listEl.innerHTML = draftSeasons.map((s, idx) => `
            <div class="season-row st-ed-row">
              <strong>Sezon ${idx + 1}</strong>
              <div class="flex items-center gap-2 flex-wrap">
                <label class="help-text" style="margin:0;">İzlenen:</label>
                <input type="number" class="st-ed-wat" value="${s.watchedEpisodes}" min="0" max="999" style="width:72px;padding:6px 8px;">
                <label class="help-text" style="margin:0;">Toplam Bölüm:</label>
                <input type="number" class="st-ed-tot" value="${s.totalEpisodes}" min="1" max="999" style="width:80px;padding:6px 8px;">
                <button type="button" class="btn btn-danger btn-xs" data-del-s="${idx}" ${draftSeasons.length <= 1 ? 'disabled' : ''} title="Sezonu Sil">🗑️</button>
              </div>
            </div>
          `).join('');

          listEl.querySelectorAll('[data-del-s]').forEach((btn) => {
            btn.onclick = () => {
              syncDraftFromDom();
              const i = parseInt(btn.dataset.delS, 10);
              if (draftSeasons.length > 1) {
                draftSeasons.splice(i, 1);
                renderRows();
              }
            };
          });
        }

        bodyEl.querySelector('#st-ed-add-s').onclick = () => {
          syncDraftFromDom();
          draftSeasons.push({
            seasonNumber: draftSeasons.length + 1,
            totalEpisodes: 10,
            watchedEpisodes: 0,
            completed: false
          });
          renderRows();
        };

        renderRows();
      },
      buttons: [
        { label: 'İptal', cls: 'btn' },
        {
          label: 'Değişiklikleri Kaydet',
          cls: 'btn btn-success',
          onClick: ({ bodyEl }) => {
            const title = bodyEl.querySelector('#st-ed-title').value.trim();
            if (!title) { UI.toast('Yapım adı boş olamaz.', 'danger'); return false; }
            item.title = title;

            if (isSeries) {
              const rows = bodyEl.querySelectorAll('.st-ed-row');
              item.seasons = Array.from(rows).map((row, idx) => {
                const tot = Math.max(1, parseInt(row.querySelector('.st-ed-tot').value, 10) || 1);
                const wat = Math.max(0, Math.min(tot, parseInt(row.querySelector('.st-ed-wat').value, 10) || 0));
                const prevCompleted = draftSeasons[idx] ? !!draftSeasons[idx].completed : false;
                return {
                  seasonNumber: idx + 1,
                  totalEpisodes: tot,
                  watchedEpisodes: wat,
                  completed: prevCompleted && wat >= tot
                };
              });
              if (item.completed && !item.seasons.every((s) => s.completed)) {
                item.completed = false;
              }
            }

            S.save();
            UI.toast(`${item.title} güncellendi.`, 'success');
            window.TrackerApp.App.refresh();
          }
        }
      ]
    });
  }

  function openAddSeasonToShowModal(platformId, itemId) {
    const plat = S.getState().streaming[platformId];
    const item = plat.items.find((x) => x.id === itemId);
    if (!item) return;
    const nextNum = item.seasons.length + 1;

    UI.openModal({
      title: `${item.title} — Sezon ${nextNum} Ekle`,
      bodyHtml: `
        <div class="form-group">
          <label>Sezon ${nextNum} Bölüm Sayısı</label>
          <input type="number" id="st-ns-eps" value="8" min="1" max="200">
        </div>
      `,
      buttons: [
        { label: 'İptal', cls: 'btn' },
        {
          label: 'Sezon Ekle',
          cls: 'btn btn-primary',
          onClick: ({ bodyEl }) => {
            const eps = Math.max(1, parseInt(bodyEl.querySelector('#st-ns-eps').value, 10) || 1);
            item.seasons.push({
              seasonNumber: nextNum,
              totalEpisodes: eps,
              watchedEpisodes: 0,
              completed: false
            });
            if (item.completed) item.completed = false;
            S.save();
            UI.toast(`Sezon ${nextNum} eklendi.`, 'success');
            window.TrackerApp.App.refresh();
          }
        }
      ]
    });
  }

  function render(container, platformId) {
    const state = S.getState();
    const set = state.settings;
    const plat = state.streaming[platformId];
    const meta = C.STREAMING_PLATFORMS[platformId];
    if (!plat || !meta) return;

    const netPoints = C.round2((plat.stats.earnedPoints || 0) - (plat.stats.spentPoints || 0));

    container.innerHTML = `
      <div class="page-header">
        <div class="page-title-wrap">
          <h1><span>${meta.icon}</span> ${meta.name} Görevlisi</h1>
          <p class="page-subtitle">İzleme süresi -${set.streamingHourlyPoints} P / 60 dk (Eğlence Hakkı: ${C.formatMinutes(state.inventory.entertainmentWatch)}) • Bölüm +${set.streamingEpisodePoints} P • Sezon: No×${set.streamingSeasonMultiplier}×Bölüm • Final: Sezon×${set.streamingFinishMultiplier}×Toplam Bölüm</p>
        </div>
        <div class="page-actions">
          <button class="btn btn-primary" id="st-btn-hours">⏱️ İzleme Süresi Gir</button>
          <button class="btn btn-success" id="st-btn-add">+ Yeni Dizi / Film</button>
        </div>
      </div>

      <div class="stats-grid">
        ${UI.statCard('Toplam İzleme Saati', C.formatHours(plat.stats.hours), `-${set.streamingHourlyPoints} P / 60 dk • Eğlence: ${C.formatMinutes(state.inventory.entertainmentWatch)}`, meta.accent)}
        ${UI.statCard('Biten Bölüm', plat.stats.episodes, `+${set.streamingEpisodePoints} P / bölüm`, 'var(--cyan)', 'text-cyan')}
        ${UI.statCard('Biten Sezon', plat.stats.seasons, `SezonNo × ${set.streamingSeasonMultiplier} × Bölüm`, 'var(--amber)')}
        ${UI.statCard('Biten Dizi / Film', plat.stats.finishedShows, `Sezon × ${set.streamingFinishMultiplier} × ToplamBölüm`, 'var(--purple)')}
        ${UI.statCard(`${meta.name} Net Puanı`, C.formatPoints(netPoints, true), `Kazanç: +${C.formatPoints(plat.stats.earnedPoints)} • Süre: -${C.formatPoints(plat.stats.spentPoints || 0)}`, netPoints >= 0 ? 'var(--green)' : 'var(--red)', netPoints >= 0 ? 'text-green' : 'text-red')}
      </div>

      <div id="st-items"></div>
    `;

    container.querySelector('#st-btn-hours').onclick = () => openWatchHoursModal(platformId, null);
    container.querySelector('#st-btn-add').onclick = () => openAddShowModal(platformId);

    const itemsEl = container.querySelector('#st-items');
    if (!plat.items.length) {
      itemsEl.innerHTML = `<div class="empty-state"><div class="empty-state-icon">${meta.icon}</div><p>${meta.name} kütüphanende henüz dizi veya film yok.</p></div>`;
      return;
    }

    itemsEl.innerHTML = `<div class="cards-grid-wide">${plat.items.map((item) => {
      const allSeasonsDone = item.seasons.every((s) => s.completed);
      const finalBonus = calcShowFinishBonus(item);
      const totalEps = item.seasons.reduce((a, s) => a + s.totalEpisodes, 0);
      const watchedEps = item.seasons.reduce((a, s) => a + s.watchedEpisodes, 0);
      const pct = totalEps > 0 ? (watchedEps / totalEps) * 100 : 0;

      return `
        <div class="card">
          <div class="card-header">
            <h3 class="card-title">
              ${item.type === 'movie' ? '🎞️' : '📺'} ${C.escapeHtml(item.title)}
            </h3>
            <div class="flex items-center gap-2">
              <span class="badge ${item.completed ? 'badge-green' : 'badge-cyan'}">${item.completed ? '✅ Bitti' : (item.type === 'movie' ? 'Film' : `${watchedEps}/${totalEps} Bölüm`)}</span>
              <button class="btn btn-xs" data-act="hours" data-id="${item.id}" title="İzleme Süresi Gir">⏱️ ${C.formatHours(item.hoursWatched || 0)}</button>
              <button class="btn btn-xs" data-act="edit-show" data-id="${item.id}" title="Dizi/Film ve Bölümleri Düzenle">✏️</button>
              <button class="btn btn-danger btn-xs" data-act="del" data-id="${item.id}" title="Sil">🗑️</button>
            </div>
          </div>

          ${item.type === 'series' ? `
            <div class="mb-2">${UI.progressBar(pct)}</div>
            <div class="season-list">
              ${item.seasons.map((s, sIdx) => {
                const sBonus = calcSeasonBonus(s.seasonNumber, s.totalEpisodes);
                const rem = Math.max(0, s.totalEpisodes - s.watchedEpisodes);
                const totalCompleteGain = C.round2(sBonus + rem * set.streamingEpisodePoints);
                return `
                  <div class="season-row ${s.completed ? 'completed' : ''}">
                    <div>
                      <strong>Sezon ${s.seasonNumber}</strong>
                      <span class="help-text"> (${s.watchedEpisodes}/${s.totalEpisodes} bölüm)</span>
                    </div>
                    <div class="flex flex-wrap gap-2">
                      ${!s.completed ? `
                        <button class="btn btn-primary btn-xs" data-act="ep1" data-id="${item.id}" data-sidx="${sIdx}" ${rem <= 0 ? 'disabled' : ''}>Bölüm +1 (+${set.streamingEpisodePoints} P)</button>
                        <button class="btn btn-xs" data-act="epbulk" data-id="${item.id}" data-sidx="${sIdx}" ${rem <= 0 ? 'disabled' : ''}>Toplu Ekle</button>
                        <button class="btn btn-success btn-xs" data-act="fin-s" data-id="${item.id}" data-sidx="${sIdx}">Sezon ${s.seasonNumber} Bitir (+${C.formatPoints(totalCompleteGain)})</button>
                      ` : `<span class="badge badge-green">✓ Tamamlandı</span>`}
                    </div>
                  </div>
                `;
              }).join('')}
            </div>
            <div class="flex flex-wrap items-center justify-between gap-2 mt-3">
              <button class="btn btn-xs" data-act="add-s" data-id="${item.id}">+ Yeni Sezon Ekle</button>
              ${!item.completed ? `
                <button class="btn btn-amber btn-sm" data-act="fin-show" data-id="${item.id}" ${!allSeasonsDone ? 'disabled title="Önce tüm sezonları bitirin"' : ''}>
                  🏆 Yapımı Bitir (+${C.formatPoints(finalBonus)})
                </button>
              ` : `<span class="badge badge-green">🏆 Final Bonusu Alındı (+${C.formatPoints(finalBonus)})</span>`}
            </div>
          ` : `
            <div class="flex flex-wrap items-center justify-between gap-2 mt-3">
              <span class="help-text">Tekil Film • 1 Sezon, 1 Bölüm</span>
              ${!item.completed ? `
                <button class="btn btn-success btn-sm" data-act="fin-show" data-id="${item.id}">
                  🎬 Filmi Bitir (+${C.formatPoints(finalBonus)})
                </button>
              ` : `<span class="badge badge-green">🏆 Film Bitirildi (+${C.formatPoints(finalBonus)})</span>`}
            </div>
          `}
        </div>
      `;
    }).join('')}</div>`;

    itemsEl.querySelectorAll('[data-act="hours"]').forEach((b) => {
      b.onclick = () => openWatchHoursModal(platformId, b.dataset.id);
    });
    itemsEl.querySelectorAll('[data-act="edit-show"]').forEach((b) => {
      b.onclick = () => openEditShowModal(platformId, b.dataset.id);
    });
    itemsEl.querySelectorAll('[data-act="ep1"]').forEach((b) => {
      b.onclick = () => addEpisodesToSeason(platformId, b.dataset.id, parseInt(b.dataset.sidx, 10), 1);
    });
    itemsEl.querySelectorAll('[data-act="epbulk"]').forEach((b) => {
      b.onclick = () => {
        const sIdx = parseInt(b.dataset.sidx, 10);
        const item = plat.items.find((x) => x.id === b.dataset.id);
        if (!item) return;
        const s = item.seasons[sIdx];
        const rem = Math.max(0, s.totalEpisodes - s.watchedEpisodes);
        UI.openModal({
          title: `${item.title} S${s.seasonNumber} — Toplu Bölüm Ekle`,
          bodyHtml: `
            <div class="form-group">
              <label>Eklenecek Bölüm Sayısı (Kalan: ${rem})</label>
              <input type="number" id="st-bulk-q" value="${Math.min(3, rem)}" min="1" max="${rem}">
            </div>
          `,
          buttons: [
            { label: 'İptal', cls: 'btn' },
            {
              label: 'Ekle',
              cls: 'btn btn-primary',
              onClick: ({ bodyEl }) => {
                const q = parseInt(bodyEl.querySelector('#st-bulk-q').value, 10) || 0;
                if (q <= 0) { UI.toast('En az 1 bölüm girin.', 'danger'); return false; }
                addEpisodesToSeason(platformId, item.id, sIdx, q);
              }
            }
          ]
        });
      };
    });
    itemsEl.querySelectorAll('[data-act="fin-s"]').forEach((b) => {
      b.onclick = () => {
        const sIdx = parseInt(b.dataset.sidx, 10);
        const item = plat.items.find((x) => x.id === b.dataset.id);
        if (!item) return;
        completeSeason(platformId, item.id, sIdx);
      };
    });
    itemsEl.querySelectorAll('[data-act="add-s"]').forEach((b) => {
      b.onclick = () => openAddSeasonToShowModal(platformId, b.dataset.id);
    });
    itemsEl.querySelectorAll('[data-act="fin-show"]').forEach((b) => {
      b.onclick = () => {
        const item = plat.items.find((x) => x.id === b.dataset.id);
        if (!item) return;
        const bonus = calcShowFinishBonus(item);
        UI.confirm({
          title: 'Yapımı Bitir',
          message: `<strong>${C.escapeHtml(item.title)}</strong> tamamen bitirildi olarak işaretlensin mi? <strong class="text-green">+${C.formatPoints(bonus)}</strong> final bonusu kazanacaksın.`,
          confirmLabel: `Bitir (+${C.formatPoints(bonus)})`,
          onConfirm: () => finishShow(platformId, item.id)
        });
      };
    });
    itemsEl.querySelectorAll('[data-act="del"]').forEach((b) => {
      b.onclick = () => {
        const item = plat.items.find((x) => x.id === b.dataset.id);
        if (!item) return;
        UI.confirm({
          title: 'Yapımı Sil',
          message: `<strong>${C.escapeHtml(item.title)}</strong> ${meta.name} listesinden silinsin mi?`,
          danger: true,
          confirmLabel: 'Sil',
          onConfirm: () => {
            plat.items = plat.items.filter((x) => x.id !== item.id);
            S.save();
            window.TrackerApp.App.refresh();
          }
        });
      };
    });
  }

  return {
    render,
    logWatchHours,
    calcSeasonBonus,
    calcShowFinishBonus
  };
})();
