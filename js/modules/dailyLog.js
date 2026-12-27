window.TrackerApp = window.TrackerApp || {};
window.TrackerApp.Modules = window.TrackerApp.Modules || {};

window.TrackerApp.Modules.dailyLog = (function () {
  const C = window.TrackerApp.Config;
  const S = window.TrackerApp.Storage;
  const UI = window.TrackerApp.UI;

  function render(container) {
    const state = S.getState();
    const set = state.settings;
    const inv = state.inventory;
    const activeMobile = state.mobileGames.active;
    const pcGames = state.pcGames.games;
    const videos = state.videoCreator.videos;
    const pendingStudy = state.study.tasks.filter((t) => t.status === 'pending');

    // Track study task selections in memory for this screen: taskId -> 'none' | 'done' | 'miss'
    const studyDecisions = {};
    pendingStudy.forEach((t) => { studyDecisions[t.id] = 'none'; });

    container.innerHTML = `
      <div class="page-header">
        <div class="page-title-wrap">
          <h1><span>🌙</span> Gün Sonu Hızlı Girişi</h1>
          <p class="page-subtitle">Bugünün (${C.formatDateTR(C.todayISO())}) tüm görevli verilerini tek ekrandan hızlıca doldur ve tek tıkla işle.</p>
        </div>
      </div>

      <!-- 1. Mobil Oyun -->
      <div class="daily-section">
        <div class="daily-section-head">
          <h3 class="card-title"><span>📱</span> Mobil Oyun Süresi</h3>
          <span class="badge badge-cyan" id="dl-mob-badge">0 P</span>
        </div>
        <div class="form-row">
          <div class="form-group">
            <label>Oyun / Liste Tipi</label>
            <select id="dl-mob-target">
              <option value="__offlist__">🔥 Liste Harici Oyun (${set.mobileOffListHourlyCost} P/sa — 4x Cezalı)</option>
              ${activeMobile.map((g) => `<option value="${g.id}" selected>📱 [1x] ${C.escapeHtml(g.name)} (${set.mobileActiveHourlyCost} P/sa)</option>`).join('')}
            </select>
          </div>
          <div class="form-group" id="dl-mob-offname-wrap" style="${activeMobile.length ? 'display:none;' : ''}">
            <label>Liste Harici Oyun Adı</label>
            <input type="text" id="dl-mob-offname" placeholder="Oyun adı...">
          </div>
          <div class="form-group">
            <label>Saat</label>
            <input type="number" id="dl-mob-h" value="0" min="0" step="0.25">
          </div>
          <div class="form-group">
            <label>Dakika</label>
            <input type="number" id="dl-mob-m" value="0" min="0" step="5">
          </div>
          <div class="form-group">
            <label>Ödeme</label>
            <select id="dl-mob-pay"></select>
          </div>
        </div>
      </div>

      <!-- 2. PC Oyun -->
      <div class="daily-section">
        <div class="daily-section-head">
          <h3 class="card-title"><span>🖥️</span> PC Oyun Süresi</h3>
          <span class="badge badge-cyan" id="dl-pc-badge">0 P</span>
        </div>
        <div class="form-row">
          <div class="form-group">
            <label>PC Oyunu Seç</label>
            <select id="dl-pc-game">
              ${pcGames.length ? pcGames.map((g) => {
                const rate = window.TrackerApp.Modules.pcGames.getHourlyCost(g);
                return `<option value="${g.id}">${g.category === 'video' ? '🎬 [0 P]' : `🎮 [${rate} P/sa]`} ${C.escapeHtml(g.name)}</option>`;
              }).join('') : '<option value="">(PC oyunu yok)</option>'}
            </select>
          </div>
          <div class="form-group">
            <label>Saat</label>
            <input type="number" id="dl-pc-h" value="0" min="0" step="0.25">
          </div>
          <div class="form-group">
            <label>Dakika</label>
            <input type="number" id="dl-pc-m" value="0" min="0" step="5">
          </div>
          <div class="form-group">
            <label>Ödeme</label>
            <select id="dl-pc-pay"></select>
          </div>
        </div>
      </div>

      <!-- 3. YouTube İzleme -->
      <div class="daily-section">
        <div class="daily-section-head">
          <h3 class="card-title"><span>▶️</span> YouTube İzleme Süresi</h3>
          <span class="badge badge-red" id="dl-yt-badge">0 P</span>
        </div>
        <div class="form-row">
          <div class="form-group">
            <label>Saat</label>
            <input type="number" id="dl-yt-h" value="0" min="0" step="0.25">
          </div>
          <div class="form-group">
            <label>Dakika</label>
            <input type="number" id="dl-yt-m" value="0" min="0" step="5">
          </div>
          <div class="form-group">
            <label>Ödeme (Eğlence Hakkı: ${C.formatMinutes(inv.entertainmentWatch)})</label>
            <select id="dl-yt-pay"></select>
          </div>
        </div>
      </div>

      <!-- 4. Dizi / Film / Mini Dizi İzleme -->
      <div class="daily-section">
        <div class="daily-section-head">
          <h3 class="card-title"><span>📺</span> Dizi / Mini Dizi İzleme Süresi (-${set.streamingHourlyPoints} P / 60 dk)</h3>
          <span class="badge badge-red" id="dl-st-badge">0 P</span>
        </div>
        <div class="form-row">
          <div class="form-group">
            <label>Platform</label>
            <select id="dl-st-plat">
              <option value="netflix">🔴 Netflix</option>
              <option value="prime">🔵 Prime Video</option>
              <option value="hbo">✨ Disney+</option>
              <option value="miniSeries">📲 Mini Dizi</option>
            </select>
          </div>
          <div class="form-group">
            <label>Saat</label>
            <input type="number" id="dl-st-h" value="0" min="0" step="0.25">
          </div>
          <div class="form-group">
            <label>Dakika</label>
            <input type="number" id="dl-st-m" value="0" min="0" step="5">
          </div>
          <div class="form-group">
            <label>Ödeme (Eğlence Hakkı: ${C.formatMinutes(inv.entertainmentWatch)})</label>
            <select id="dl-st-pay"></select>
          </div>
        </div>
      </div>

      <!-- 5. Video Üretimi -->
      <div class="daily-section">
        <div class="daily-section-head">
          <h3 class="card-title"><span>🎬</span> Video Çekim / Edit / Kurgu Süresi (-${set.videoWorkHourlyPoints} P/sa)</h3>
          <span class="badge badge-red" id="dl-vc-badge">0 P</span>
        </div>
        <div class="form-row">
          <div class="form-group">
            <label>Video Projesi</label>
            <select id="dl-vc-vid">
              <option value="">Genel Video Üretimi</option>
              ${videos.map((v) => `<option value="${v.id}">${C.escapeHtml(v.title)}</option>`).join('')}
            </select>
          </div>
          <div class="form-group">
            <label>İş Türü</label>
            <select id="dl-vc-type">
              <option value="Çekim">Çekim</option>
              <option value="Edit" selected>Edit</option>
              <option value="Kurgu">Kurgu</option>
            </select>
          </div>
          <div class="form-group">
            <label>Saat</label>
            <input type="number" id="dl-vc-h" value="0" min="0" step="0.25">
          </div>
          <div class="form-group">
            <label>Dakika</label>
            <input type="number" id="dl-vc-m" value="0" min="0" step="5">
          </div>
        </div>
      </div>

      <!-- 6. Duolingo -->
      <div class="daily-section">
        <div class="daily-section-head">
          <h3 class="card-title"><span>🦉</span> Duolingo (Seri No + Ders +${set.duolingoLessonPoints || 10} P + Günlük Görev +${set.duolingoDailyQuestPoints || 5} P)</h3>
          <span class="badge badge-green" id="dl-duo-badge">0 P</span>
        </div>
        <div class="form-row">
          <div class="form-group">
            <label>Manuel Seri Günü No (+Seri No P)</label>
            <input type="number" id="dl-duo-streak" value="0" min="0" step="1" placeholder="Örn: 35">
          </div>
          <div class="form-group">
            <label>Tamamlanan Ders (+${set.duolingoLessonPoints || 10} P)</label>
            <input type="number" id="dl-duo-les" value="0" min="0" step="1">
          </div>
          <div class="form-group">
            <label>Günlük Görev (+${set.duolingoDailyQuestPoints || 5} P)</label>
            <input type="number" id="dl-duo-quest" value="0" min="0" step="1">
          </div>
        </div>
      </div>

      <!-- 7. Ders Görevleri -->
      <div class="daily-section">
        <div class="daily-section-head">
          <h3 class="card-title"><span>📚</span> Bekleyen Ders Görevleri</h3>
          <span class="badge badge-cyan" id="dl-study-badge">0 P</span>
        </div>
        ${pendingStudy.length ? `
          <div class="checklist">
            ${pendingStudy.map((t) => `
              <div class="check-item" data-study-row="${t.id}">
                <div>
                  <strong>${C.escapeHtml(t.title)}</strong>
                  <span class="help-text"> • Son: ${C.formatDateTR(t.dueDate)} • Ödül +${t.rewardPoints} P / Ceza -${t.penaltyPoints} P</span>
                </div>
                <div class="flex gap-2">
                  <button type="button" class="btn btn-xs" data-st-dec="done" data-tid="${t.id}">✅ Yapıldı (+${t.rewardPoints})</button>
                  <button type="button" class="btn btn-xs" data-st-dec="miss" data-tid="${t.id}">❌ Yapılmadı (-${t.penaltyPoints})</button>
                </div>
              </div>
            `).join('')}
          </div>
        ` : '<div class="help-text">Bekleyen ders görevi yok.</div>'}
      </div>

      <!-- Sticky Footer -->
      <div class="daily-sticky-footer">
        <div>
          <div class="help-text">GÜN SONU TAHMİNİ NET DEĞİŞİM</div>
          <div id="dl-total-net" style="font-size:22px;font-weight:800;color:var(--cyan);">0 P</div>
        </div>
        <button class="btn btn-primary" id="dl-submit-all" style="padding:12px 22px;font-size:14px;">
          🌙 Günü Kapat & Tümünü İşle
        </button>
      </div>
    `;

    // Bind live calculations
    const mobTarget = container.querySelector('#dl-mob-target');
    const mobOffWrap = container.querySelector('#dl-mob-offname-wrap');
    const mobH = container.querySelector('#dl-mob-h');
    const mobM = container.querySelector('#dl-mob-m');
    const mobPay = container.querySelector('#dl-mob-pay');

    const pcGameEl = container.querySelector('#dl-pc-game');
    const pcH = container.querySelector('#dl-pc-h');
    const pcM = container.querySelector('#dl-pc-m');
    const pcPay = container.querySelector('#dl-pc-pay');

    const ytH = container.querySelector('#dl-yt-h');
    const ytM = container.querySelector('#dl-yt-m');
    const ytPay = container.querySelector('#dl-yt-pay');

    const stH = container.querySelector('#dl-st-h');
    const stM = container.querySelector('#dl-st-m');
    const stPay = container.querySelector('#dl-st-pay');

    const vcH = container.querySelector('#dl-vc-h');
    const vcM = container.querySelector('#dl-vc-m');
    const duoStreak = container.querySelector('#dl-duo-streak');
    const duoLes = container.querySelector('#dl-duo-les');
    const duoQuest = container.querySelector('#dl-duo-quest');

    function populatePay(selectEl, availMins, totalMins, cost, autoSelect) {
      const canInv = totalMins > 0 && availMins >= totalMins;
      const prev = selectEl.value;
      selectEl.innerHTML = `
        <option value="inventory" ${!canInv ? 'disabled' : ''}>Envanter (0 P) — Mevcut: ${C.formatMinutes(availMins)}</option>
        <option value="balance">Bakiye (-${C.formatPoints(cost)})</option>
      `;
      selectEl.value = autoSelect ? (canInv ? 'inventory' : 'balance') : ((prev === 'inventory' && canInv) ? 'inventory' : 'balance');
    }

    function recalc(autoSelectPay) {
      // 1. Mobile
      const isOff = mobTarget.value === '__offlist__';
      mobOffWrap.style.display = isOff ? '' : 'none';
      const mMins = C.parseTotalMinutes(mobH.value, mobM.value);
      const mRate = isOff ? set.mobileOffListHourlyCost : set.mobileActiveHourlyCost;
      const mAvail = Math.round(isOff ? (inv.mobile4x || 0) : (inv.mobile1x || 0));
      const mCost = C.round2((mMins / 60) * mRate);
      populatePay(mobPay, mAvail, mMins, mCost, autoSelectPay);
      const mobDelta = (mMins > 0 && mobPay.value !== 'inventory') ? -mCost : 0;
      container.querySelector('#dl-mob-badge').textContent = mMins > 0 && mobPay.value === 'inventory' ? `Envanter (-${C.formatMinutes(mMins)})` : C.formatPoints(mobDelta, true);

      // 2. PC
      const pcMins = C.parseTotalMinutes(pcH.value, pcM.value);
      const selectedPc = pcGames.find((g) => g.id === pcGameEl.value);
      const pcRate = selectedPc ? window.TrackerApp.Modules.pcGames.getHourlyCost(selectedPc) : 0;
      const pcCost = C.round2((pcMins / 60) * pcRate);
      if (selectedPc && selectedPc.category === 'video') {
        pcPay.innerHTML = '<option value="free">Video Amaçlı (0 P)</option>';
      } else {
        populatePay(pcPay, Math.round(inv.pcCasual || 0), pcMins, pcCost, autoSelectPay);
      }
      const pcDelta = (pcMins > 0 && pcRate > 0 && pcPay.value === 'balance') ? -pcCost : 0;
      container.querySelector('#dl-pc-badge').textContent = pcMins > 0 && pcPay.value === 'inventory' ? `Envanter (-${C.formatMinutes(pcMins)})` : C.formatPoints(pcDelta, true);

      // 3. YouTube Watch (uses shared entertainmentWatch pool)
      const ytMins = C.parseTotalMinutes(ytH.value, ytM.value);
      const ytRate = set.youtubeWatchHourlyCost;
      const ytCost = C.round2((ytMins / 60) * ytRate);
      const totalEntMins = Math.round(inv.entertainmentWatch || 0);
      populatePay(ytPay, totalEntMins, ytMins, ytCost, autoSelectPay);
      const ytUsedInv = (ytMins > 0 && ytPay.value === 'inventory') ? ytMins : 0;
      const ytDelta = (ytMins > 0 && ytPay.value !== 'inventory') ? -ytCost : 0;
      container.querySelector('#dl-yt-badge').textContent = ytUsedInv > 0 ? `Eğlence Hakkı (-${C.formatMinutes(ytMins)})` : C.formatPoints(ytDelta, true);

      // 4. Streaming & Mini Series (remaining shared entertainmentWatch pool)
      const stMins = C.parseTotalMinutes(stH.value, stM.value);
      const stCost = C.round2((stMins / 60) * set.streamingHourlyPoints);
      const remEntMins = Math.max(0, totalEntMins - ytUsedInv);
      populatePay(stPay, remEntMins, stMins, stCost, autoSelectPay);
      const stDelta = (stMins > 0 && stPay.value !== 'inventory') ? -stCost : 0;
      container.querySelector('#dl-st-badge').textContent = stMins > 0 && stPay.value === 'inventory' ? `Eğlence Hakkı (-${C.formatMinutes(stMins)})` : C.formatPoints(stDelta, true);

      // 5. Video Creator
      const vcHrs = C.parseHoursMinutes(vcH.value, vcM.value);
      const vcDelta = -C.round2(vcHrs * set.videoWorkHourlyPoints);
      container.querySelector('#dl-vc-badge').textContent = C.formatPoints(vcDelta, true);

      // 6. Duolingo
      const dStreak = Math.max(0, parseInt(duoStreak.value, 10) || 0);
      const dLes = Math.max(0, parseInt(duoLes.value, 10) || 0);
      const dQuest = Math.max(0, parseInt(duoQuest.value, 10) || 0);
      const duoDelta = C.round2(
        dStreak +
        dLes * (Number(set.duolingoLessonPoints) || 10) +
        dQuest * (Number(set.duolingoDailyQuestPoints) || 5)
      );
      container.querySelector('#dl-duo-badge').textContent = C.formatPoints(duoDelta, true);

      // 7. Study
      let studyDelta = 0;
      pendingStudy.forEach((t) => {
        if (studyDecisions[t.id] === 'done') studyDelta += t.rewardPoints;
        else if (studyDecisions[t.id] === 'miss') studyDelta -= t.penaltyPoints;
      });
      studyDelta = C.round2(studyDelta);
      container.querySelector('#dl-study-badge').textContent = C.formatPoints(studyDelta, true);

      const net = C.round2(mobDelta + pcDelta + ytDelta + stDelta + vcDelta + duoDelta + studyDelta);
      const netEl = container.querySelector('#dl-total-net');
      netEl.textContent = C.formatPoints(net, true);
      netEl.style.color = net > 0 ? 'var(--green)' : net < 0 ? 'var(--red)' : 'var(--cyan)';
    }

    [mobTarget, mobH, mobM, pcGameEl, pcH, pcM, ytH, ytM, stH, stM, vcH, vcM, duoStreak, duoLes, duoQuest].forEach((el) => {
      if (el) {
        el.addEventListener('input', () => recalc(true));
        el.addEventListener('change', () => recalc(true));
      }
    });
    [mobPay, pcPay, ytPay, stPay].forEach((el) => {
      if (el) el.addEventListener('change', () => recalc(false));
    });

    container.querySelectorAll('[data-st-dec]').forEach((btn) => {
      btn.onclick = () => {
        const tid = btn.dataset.tid;
        const dec = btn.dataset.stDec;
        studyDecisions[tid] = studyDecisions[tid] === dec ? 'none' : dec;
        const row = container.querySelector(`[data-study-row="${tid}"]`);
        row.querySelector('[data-st-dec="done"]').className = 'btn btn-xs' + (studyDecisions[tid] === 'done' ? ' btn-success' : '');
        row.querySelector('[data-st-dec="miss"]').className = 'btn btn-xs' + (studyDecisions[tid] === 'miss' ? ' btn-danger' : '');
        recalc(false);
      };
    });

    recalc(true);

    container.querySelector('#dl-submit-all').onclick = () => {
      let actionsCount = 0;

      // 1. Mobile
      const mMins = C.parseTotalMinutes(mobH.value, mobM.value);
      if (mMins > 0) {
        const isOff = mobTarget.value === '__offlist__';
        const offName = container.querySelector('#dl-mob-offname').value.trim() || 'Liste Harici Oyun';
        window.TrackerApp.Modules.mobileGames.logPlaySession({
          gameId: isOff ? null : mobTarget.value,
          offListName: offName,
          isOffList: isOff,
          minutes: mMins,
          useInventory: mobPay.value === 'inventory',
          silent: true
        });
        actionsCount++;
      }

      // 2. PC
      const pcMins = C.parseTotalMinutes(pcH.value, pcM.value);
      if (pcMins > 0 && pcGameEl.value) {
        window.TrackerApp.Modules.pcGames.logPlaySession({
          gameId: pcGameEl.value,
          minutes: pcMins,
          useInventory: pcPay.value === 'inventory',
          silent: true
        });
        actionsCount++;
      }

      // 3. YouTube Watch
      const ytMins = C.parseTotalMinutes(ytH.value, ytM.value);
      if (ytMins > 0) {
        window.TrackerApp.Modules.youtubeWatch.logWatchSession({
          minutes: ytMins,
          useInventory: ytPay.value === 'inventory',
          note: 'Gün sonu girişi',
          silent: true
        });
        actionsCount++;
      }

      // 4. Streaming & Mini Series
      const stMins = C.parseTotalMinutes(stH.value, stM.value);
      if (stMins > 0) {
        const platId = container.querySelector('#dl-st-plat').value;
        if (platId === 'miniSeries') {
          window.TrackerApp.Modules.miniSeries.logWatchSession({
            minutes: stMins,
            useInventory: stPay.value === 'inventory',
            silent: true
          });
        } else {
          window.TrackerApp.Modules.streaming.logWatchHours(platId, {
            minutes: stMins,
            useInventory: stPay.value === 'inventory',
            silent: true
          });
        }
        actionsCount++;
      }

      // 5. Video Creator
      const vcHrs = C.parseHoursMinutes(vcH.value, vcM.value);
      if (vcHrs > 0) {
        window.TrackerApp.Modules.videoCreator.logWork({
          videoId: container.querySelector('#dl-vc-vid').value || null,
          workType: container.querySelector('#dl-vc-type').value,
          hours: vcHrs,
          silent: true
        });
        actionsCount++;
      }

      // 6. Duolingo
      const dStreak = Math.max(0, parseInt(duoStreak.value, 10) || 0);
      if (dStreak > 0) {
        window.TrackerApp.Modules.duolingo.logStreakDay(dStreak, null, true);
        actionsCount++;
      }
      const dLes = Math.max(0, parseInt(duoLes.value, 10) || 0);
      if (dLes > 0) {
        window.TrackerApp.Modules.duolingo.logLessons(dLes, null, true);
        actionsCount++;
      }
      const dQuest = Math.max(0, parseInt(duoQuest.value, 10) || 0);
      if (dQuest > 0) {
        window.TrackerApp.Modules.duolingo.logDailyQuests(dQuest, null, true);
        actionsCount++;
      }

      // 7. Study tasks
      pendingStudy.forEach((t) => {
        if (studyDecisions[t.id] === 'done') {
          window.TrackerApp.Modules.study.completeTask(t.id, true);
          actionsCount++;
        } else if (studyDecisions[t.id] === 'miss') {
          window.TrackerApp.Modules.study.penalizeTask(t.id, true);
          actionsCount++;
        }
      });

      if (actionsCount === 0) {
        UI.toast('İşlenecek herhangi bir süre veya görev seçilmedi.', 'warning');
        return;
      }

      if (window.TrackerApp.AudioFX) window.TrackerApp.AudioFX.play('complete');
      UI.toast(`Gün sonu kapatıldı! ${actionsCount} kayıt başarıyla işlendi.`, 'success');
      window.TrackerApp.App.navigate('dashboard');
    };
  }

  return { render };
})();
