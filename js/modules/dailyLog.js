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

    const studyDecisions = {};
    pendingStudy.forEach((t) => { studyDecisions[t.id] = 'none'; });

    container.innerHTML = `
      <div class="page-header">
        <div class="page-title-wrap">
          <h1><span>🌙</span> Gün Sonu Hızlı Girişi</h1>
          <p class="page-subtitle">Bugünün (${C.formatDateTR(C.todayISO())}) tüm verilerini sadece <strong>dakika</strong> olarak gir. Oyun ve eğlence süreleri Market envanterinden düşülür.</p>
        </div>
        <div class="page-actions">
          <button class="btn btn-amber" id="dl-go-market">🛒 Marketten Hak Al</button>
        </div>
      </div>

      <!-- 1. Mobil Oyun -->
      <div class="daily-section">
        <div class="daily-section-head">
          <h3 class="card-title"><span>📱</span> Mobil Oyun Süresi (1x: ${C.formatMinutes(inv.mobile1x)} • 4x: ${C.formatMinutes(inv.mobile4x)})</h3>
          <span class="badge badge-cyan" id="dl-mob-badge">0 dk</span>
        </div>
        <div class="form-row">
          <div class="form-group">
            <label>Oyun / Liste Tipi</label>
            <select id="dl-mob-target">
              <option value="__offlist__">🔥 Liste Harici Oyun (4x Envanter: ${C.formatMinutes(inv.mobile4x)})</option>
              ${activeMobile.map((g, i) => `<option value="${g.id}" ${i === 0 ? 'selected' : ''}>📱 [1x] ${C.escapeHtml(g.name)}</option>`).join('')}
            </select>
          </div>
          <div class="form-group" id="dl-mob-offname-wrap" style="${activeMobile.length ? 'display:none;' : ''}">
            <label>Liste Harici Oyun Adı</label>
            <input type="text" id="dl-mob-offname" placeholder="Oyun adı...">
          </div>
          <div class="form-group">
            <label>Dakika</label>
            <input type="number" id="dl-mob-m" value="0" min="0" step="1" placeholder="Örn: 30">
          </div>
        </div>
      </div>

      <!-- 2. PC Oyun -->
      <div class="daily-section">
        <div class="daily-section-head">
          <h3 class="card-title"><span>🖥️</span> PC Oyun Süresi (PC Keyfi Envanter: ${C.formatMinutes(inv.pcCasual)})</h3>
          <span class="badge badge-cyan" id="dl-pc-badge">0 dk</span>
        </div>
        <div class="form-row">
          <div class="form-group">
            <label>PC Oyunu Seç</label>
            <select id="dl-pc-game">
              ${pcGames.length ? pcGames.map((g) => `
                <option value="${g.id}">${g.category === 'video' ? '🎬 [Video 0 P]' : '🎮 [Keyfi Envanter]'} ${C.escapeHtml(g.name)}</option>
              `).join('') : '<option value="">(PC oyunu yok)</option>'}
            </select>
          </div>
          <div class="form-group">
            <label>Dakika</label>
            <input type="number" id="dl-pc-m" value="0" min="0" step="1" placeholder="Örn: 45">
          </div>
        </div>
      </div>

      <!-- 3. YouTube İzleme -->
      <div class="daily-section">
        <div class="daily-section-head">
          <h3 class="card-title"><span>▶️</span> YouTube İzleme Süresi (Eğlence Hakkı: ${C.formatMinutes(inv.entertainmentWatch)})</h3>
          <span class="badge badge-cyan" id="dl-yt-badge">0 dk</span>
        </div>
        <div class="form-row">
          <div class="form-group">
            <label>Dakika</label>
            <input type="number" id="dl-yt-m" value="0" min="0" step="1" placeholder="Örn: 20">
          </div>
        </div>
      </div>

      <!-- 4. Dizi / Film / Mini Dizi İzleme -->
      <div class="daily-section">
        <div class="daily-section-head">
          <h3 class="card-title"><span>📺</span> Dizi / Mini Dizi İzleme Süresi (Ortak Eğlence Hakkı: ${C.formatMinutes(inv.entertainmentWatch)})</h3>
          <span class="badge badge-cyan" id="dl-st-badge">0 dk</span>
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
            <label>Dakika</label>
            <input type="number" id="dl-st-m" value="0" min="0" step="1" placeholder="Örn: 40">
          </div>
        </div>
      </div>

      <!-- 5. Video Üretimi -->
      <div class="daily-section">
        <div class="daily-section-head">
          <h3 class="card-title"><span>🎬</span> Video Çekim / Edit / Kurgu Süresi (-${C.round2(set.videoWorkHourlyPoints / 60)} P/dk)</h3>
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
            <label>Dakika</label>
            <input type="number" id="dl-vc-m" value="0" min="0" step="1" placeholder="Örn: 30">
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
          <div class="help-text">GÜN SONU TAHMİNİ NET PUAN DEĞİŞİMİ</div>
          <div id="dl-total-net" style="font-size:22px;font-weight:800;color:var(--cyan);">0 P</div>
        </div>
        <button class="btn btn-primary" id="dl-submit-all" style="padding:12px 22px;font-size:14px;">
          🌙 Günü Kapat & Tümünü İşle
        </button>
      </div>
    `;

    container.querySelector('#dl-go-market').onclick = () => window.TrackerApp.App.navigate('market');

    const mobTarget = container.querySelector('#dl-mob-target');
    const mobOffWrap = container.querySelector('#dl-mob-offname-wrap');
    const mobM = container.querySelector('#dl-mob-m');
    const pcGameEl = container.querySelector('#dl-pc-game');
    const pcM = container.querySelector('#dl-pc-m');
    const ytM = container.querySelector('#dl-yt-m');
    const stM = container.querySelector('#dl-st-m');
    const vcM = container.querySelector('#dl-vc-m');
    const duoStreak = container.querySelector('#dl-duo-streak');
    const duoLes = container.querySelector('#dl-duo-les');
    const duoQuest = container.querySelector('#dl-duo-quest');

    function toMins(el) {
      return Math.max(0, Math.round(parseFloat(el ? el.value : 0) || 0));
    }

    function recalc() {
      // 1. Mobile
      const isOff = mobTarget.value === '__offlist__';
      mobOffWrap.style.display = isOff ? '' : 'none';
      const mMins = toMins(mobM);
      const mAvail = Math.round(isOff ? (inv.mobile4x || 0) : (inv.mobile1x || 0));
      const mobBadge = container.querySelector('#dl-mob-badge');
      if (mMins > 0 && mMins > mAvail) {
        mobBadge.className = 'badge badge-red';
        mobBadge.textContent = `Yetersiz Envanter (${mAvail} dk)`;
      } else {
        mobBadge.className = 'badge badge-cyan';
        mobBadge.textContent = mMins > 0 ? `Envanterden -${mMins} dk` : '0 dk';
      }

      // 2. PC
      const pcMins = toMins(pcM);
      const selectedPc = pcGames.find((g) => g.id === pcGameEl.value);
      const pcBadge = container.querySelector('#dl-pc-badge');
      if (selectedPc && selectedPc.category === 'video') {
        pcBadge.className = 'badge badge-cyan';
        pcBadge.textContent = pcMins > 0 ? `Video (${pcMins} dk • 0 P)` : '0 dk';
      } else {
        const pcAvail = Math.round(inv.pcCasual || 0);
        if (pcMins > 0 && pcMins > pcAvail) {
          pcBadge.className = 'badge badge-red';
          pcBadge.textContent = `Yetersiz Envanter (${pcAvail} dk)`;
        } else {
          pcBadge.className = 'badge badge-cyan';
          pcBadge.textContent = pcMins > 0 ? `Envanterden -${pcMins} dk` : '0 dk';
        }
      }

      // 3 & 4. Entertainment (YouTube + Streaming/Mini shared)
      const ytMins = toMins(ytM);
      const stMins = toMins(stM);
      const entAvail = Math.round(inv.entertainmentWatch || 0);
      const ytBadge = container.querySelector('#dl-yt-badge');
      const stBadge = container.querySelector('#dl-st-badge');
      if (ytMins + stMins > entAvail) {
        ytBadge.className = ytMins > 0 ? 'badge badge-red' : 'badge badge-cyan';
        ytBadge.textContent = ytMins > 0 ? `Yetersiz Eğlence (${entAvail} dk)` : '0 dk';
        stBadge.className = stMins > 0 ? 'badge badge-red' : 'badge badge-cyan';
        stBadge.textContent = stMins > 0 ? `Yetersiz Eğlence (${entAvail} dk)` : '0 dk';
      } else {
        ytBadge.className = 'badge badge-cyan';
        ytBadge.textContent = ytMins > 0 ? `Eğlence -${ytMins} dk` : '0 dk';
        stBadge.className = 'badge badge-cyan';
        stBadge.textContent = stMins > 0 ? `Eğlence -${stMins} dk` : '0 dk';
      }

      // 5. Video Creator
      const vcMins = toMins(vcM);
      const vcDelta = -C.round2((vcMins / 60) * set.videoWorkHourlyPoints);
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

      const net = C.round2(vcDelta + duoDelta + studyDelta);
      const netEl = container.querySelector('#dl-total-net');
      netEl.textContent = C.formatPoints(net, true);
      netEl.style.color = net > 0 ? 'var(--green)' : net < 0 ? 'var(--red)' : 'var(--cyan)';
    }

    [mobTarget, mobM, pcGameEl, pcM, ytM, stM, vcM, duoStreak, duoLes, duoQuest].forEach((el) => {
      if (el) {
        el.addEventListener('input', recalc);
        el.addEventListener('change', recalc);
      }
    });

    container.querySelectorAll('[data-st-dec]').forEach((btn) => {
      btn.onclick = () => {
        const tid = btn.dataset.tid;
        const dec = btn.dataset.stDec;
        studyDecisions[tid] = studyDecisions[tid] === dec ? 'none' : dec;
        const row = container.querySelector(`[data-study-row="${tid}"]`);
        row.querySelector('[data-st-dec="done"]').className = 'btn btn-xs' + (studyDecisions[tid] === 'done' ? ' btn-success' : '');
        row.querySelector('[data-st-dec="miss"]').className = 'btn btn-xs' + (studyDecisions[tid] === 'miss' ? ' btn-danger' : '');
        recalc();
      };
    });

    recalc();

    container.querySelector('#dl-submit-all').onclick = () => {
      const mMins = toMins(mobM);
      const pcMins = toMins(pcM);
      const ytMins = toMins(ytM);
      const stMins = toMins(stM);
      const vcMins = toMins(vcM);

      // Validate inventories BEFORE committing any row
      const isOff = mobTarget.value === '__offlist__';
      if (mMins > 0 && mMins > Math.round(isOff ? (inv.mobile4x || 0) : (inv.mobile1x || 0))) {
        UI.toast('Mobil oyun için envanter hakkın yetersiz! Önce Marketten hak al.', 'danger', 4000);
        return;
      }
      const selectedPc = pcGames.find((g) => g.id === pcGameEl.value);
      if (pcMins > 0 && selectedPc && selectedPc.category !== 'video' && pcMins > Math.round(inv.pcCasual || 0)) {
        UI.toast('PC keyfi oyun için envanter hakkın yetersiz! Önce Marketten hak al.', 'danger', 4000);
        return;
      }
      if (ytMins + stMins > Math.round(inv.entertainmentWatch || 0)) {
        UI.toast('YouTube + Dizi toplamı Eğlence Hakkından fazla! Önce Marketten hak al.', 'danger', 4000);
        return;
      }

      let actionsCount = 0;

      if (mMins > 0) {
        const offName = container.querySelector('#dl-mob-offname').value.trim() || 'Liste Harici Oyun';
        window.TrackerApp.Modules.mobileGames.logPlaySession({
          gameId: isOff ? null : mobTarget.value,
          offListName: offName,
          isOffList: isOff,
          minutes: mMins,
          silent: true
        });
        actionsCount++;
      }

      if (pcMins > 0 && pcGameEl.value) {
        window.TrackerApp.Modules.pcGames.logPlaySession({
          gameId: pcGameEl.value,
          minutes: pcMins,
          silent: true
        });
        actionsCount++;
      }

      if (ytMins > 0) {
        window.TrackerApp.Modules.youtubeWatch.logWatchSession({
          minutes: ytMins,
          note: 'Gün sonu girişi',
          silent: true
        });
        actionsCount++;
      }

      if (stMins > 0) {
        const platId = container.querySelector('#dl-st-plat').value;
        if (platId === 'miniSeries') {
          window.TrackerApp.Modules.miniSeries.logWatchSession({ minutes: stMins, silent: true });
        } else {
          window.TrackerApp.Modules.streaming.logWatchHours(platId, { minutes: stMins, silent: true });
        }
        actionsCount++;
      }

      if (vcMins > 0) {
        window.TrackerApp.Modules.videoCreator.logWork({
          videoId: container.querySelector('#dl-vc-vid').value || null,
          workType: container.querySelector('#dl-vc-type').value,
          hours: C.round2(vcMins / 60),
          silent: true
        });
        actionsCount++;
      }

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
