window.TrackerApp = window.TrackerApp || {};
window.TrackerApp.Modules = window.TrackerApp.Modules || {};

window.TrackerApp.Modules.duolingo = (function () {
  const C = window.TrackerApp.Config;
  const S = window.TrackerApp.Storage;
  const UI = window.TrackerApp.UI;

  function logStreakDay(streakNum, language, silent) {
    const state = S.getState();
    const num = Math.max(1, parseInt(streakNum, 10) || 0);
    if (num <= 0) return { ok: false };

    const lang = language || state.duolingo.activeLanguage || 'İngilizce';
    const pts = C.round2(num);

    state.duolingo.stats.lastStreakEntered = num;
    state.duolingo.stats.earnedPoints = C.round2((state.duolingo.stats.earnedPoints || 0) + pts);

    state.duolingo.logs.unshift({
      id: C.uid('duo'),
      kind: 'Seri Günü',
      language: lang,
      detail: `${num}. Gün Seri Girişi`,
      points: pts,
      dateStr: C.todayISO(),
      createdAt: Date.now()
    });

    S.addTransaction({
      module: 'duolingo',
      description: `Duolingo [${lang}]: ${num}. Gün Seri Puanı`,
      points: pts,
      type: 'gain',
      silent
    });

    return { ok: true, pointsDelta: pts };
  }

  function logLessons(count, language, silent) {
    const state = S.getState();
    const qty = Math.max(1, parseInt(count, 10) || 0);
    if (qty <= 0) return { ok: false };

    const lang = language || state.duolingo.activeLanguage || 'İngilizce';
    const perLesson = Number(state.settings.duolingoLessonPoints) || 10;
    const pts = C.round2(qty * perLesson);

    state.duolingo.stats.lessons = (state.duolingo.stats.lessons || 0) + qty;
    state.duolingo.stats.earnedPoints = C.round2((state.duolingo.stats.earnedPoints || 0) + pts);

    state.duolingo.logs.unshift({
      id: C.uid('duo'),
      kind: 'Ders',
      language: lang,
      detail: `${qty} ders tamamlandı`,
      points: pts,
      dateStr: C.todayISO(),
      createdAt: Date.now()
    });

    S.addTransaction({
      module: 'duolingo',
      description: `Duolingo [${lang}]: +${qty} Ders`,
      points: pts,
      type: 'gain',
      silent
    });

    return { ok: true, pointsDelta: pts };
  }

  function logDailyQuests(count, language, silent) {
    const state = S.getState();
    const qty = Math.max(1, parseInt(count, 10) || 0);
    if (qty <= 0) return { ok: false };

    const lang = language || state.duolingo.activeLanguage || 'İngilizce';
    const perQuest = Number(state.settings.duolingoDailyQuestPoints) || 5;
    const pts = C.round2(qty * perQuest);

    state.duolingo.stats.dailyQuests = (state.duolingo.stats.dailyQuests || 0) + qty;
    state.duolingo.stats.earnedPoints = C.round2((state.duolingo.stats.earnedPoints || 0) + pts);

    state.duolingo.logs.unshift({
      id: C.uid('duo'),
      kind: 'Günlük Görev',
      language: lang,
      detail: `${qty} günlük görev tamamlandı`,
      points: pts,
      dateStr: C.todayISO(),
      createdAt: Date.now()
    });

    S.addTransaction({
      module: 'duolingo',
      description: `Duolingo [${lang}]: +${qty} Günlük Görev`,
      points: pts,
      type: 'gain',
      silent
    });

    return { ok: true, pointsDelta: pts };
  }

  function logUnit(unitNumber, language, silent) {
    const state = S.getState();
    const unitNo = Math.max(1, parseInt(unitNumber, 10) || 0);
    if (unitNo <= 0) return { ok: false };

    const lang = language || state.duolingo.activeLanguage || 'İngilizce';
    const mult = Number(state.settings.duolingoUnitMultiplier) || 100;
    const pts = C.round2(unitNo * mult);

    state.duolingo.stats.units = (state.duolingo.stats.units || 0) + 1;
    state.duolingo.stats.earnedPoints = C.round2((state.duolingo.stats.earnedPoints || 0) + pts);

    state.duolingo.logs.unshift({
      id: C.uid('duo'),
      kind: 'Ünite',
      language: lang,
      detail: `Ünite ${unitNo} tamamlandı (${unitNo} × ${mult})`,
      points: pts,
      dateStr: C.todayISO(),
      createdAt: Date.now()
    });

    S.addTransaction({
      module: 'duolingo',
      description: `Duolingo [${lang}]: Ünite ${unitNo} Bitirme Bonusu`,
      points: pts,
      type: 'gain',
      sound: 'complete',
      silent
    });

    return { ok: true, pointsDelta: pts };
  }

  function logMonthlyGoal(language) {
    const state = S.getState();
    const lang = language || state.duolingo.activeLanguage || 'İngilizce';
    const pts = Number(state.settings.duolingoMonthlyBonus) || 500;

    UI.confirm({
      title: 'Aylık Görev Hedefi',
      message: `<strong>${C.escapeHtml(lang)}</strong> için Aylık Görev Hedefi tamamlandı olarak işlensin ve <strong class="text-green">+${C.formatPoints(pts)}</strong> eklensin mi?`,
      confirmLabel: `Ödülü Al (+${C.formatPoints(pts)})`,
      onConfirm: () => {
        state.duolingo.stats.monthlyGoals = (state.duolingo.stats.monthlyGoals || 0) + 1;
        state.duolingo.stats.earnedPoints = C.round2((state.duolingo.stats.earnedPoints || 0) + pts);
        state.duolingo.logs.unshift({
          id: C.uid('duo'),
          kind: 'Aylık Hedef',
          language: lang,
          detail: 'Aylık görev hedefi tamamlandı',
          points: pts,
          dateStr: C.todayISO(),
          createdAt: Date.now()
        });
        S.addTransaction({
          module: 'duolingo',
          description: `Duolingo [${lang}]: Aylık Görev Hedefi Ödülü`,
          points: pts,
          type: 'gain',
          sound: 'complete'
        });
        UI.toast(`Aylık görev hedefi tamamlandı! +${C.formatPoints(pts)}`, 'success');
        window.TrackerApp.App.refresh();
      }
    });
  }

  function openLanguagesModal() {
    const state = S.getState();
    function renderBody(bodyEl) {
      const langs = state.duolingo.languages || ['İngilizce'];
      bodyEl.innerHTML = `
        <div class="flex gap-2 mb-3">
          <input type="text" id="duo-new-lang" placeholder="Örn: Almanca, İspanyolca, Japonca...">
          <button class="btn btn-primary btn-sm" id="duo-add-lang">+ Ekle</button>
        </div>
        <div class="checklist">
          ${langs.map((l) => `
            <div class="check-item">
              <strong>${C.escapeHtml(l)}</strong>
              <button class="btn btn-danger btn-xs" data-del-lang="${C.escapeHtml(l)}" ${langs.length <= 1 ? 'disabled' : ''}>Sil</button>
            </div>
          `).join('')}
        </div>
      `;
      bodyEl.querySelector('#duo-add-lang').onclick = () => {
        const val = bodyEl.querySelector('#duo-new-lang').value.trim();
        if (!val) return;
        if (!langs.includes(val)) {
          langs.push(val);
          state.duolingo.activeLanguage = val;
          S.save();
          renderBody(bodyEl);
          window.TrackerApp.App.refresh();
        }
      };
      bodyEl.querySelectorAll('[data-del-lang]').forEach((b) => {
        b.onclick = () => {
          const target = b.dataset.delLang;
          state.duolingo.languages = langs.filter((x) => x !== target);
          if (state.duolingo.activeLanguage === target) {
            state.duolingo.activeLanguage = state.duolingo.languages[0] || 'İngilizce';
          }
          S.save();
          renderBody(bodyEl);
          window.TrackerApp.App.refresh();
        };
      });
    }

    UI.openModal({
      title: 'Duolingo Dillerini Yönet',
      bodyHtml: '',
      onOpen: ({ bodyEl }) => renderBody(bodyEl),
      buttons: [{ label: 'Kapat', cls: 'btn btn-primary' }]
    });
  }

  function render(container) {
    const state = S.getState();
    const set = state.settings;
    const duo = state.duolingo;
    const langs = duo.languages && duo.languages.length ? duo.languages : ['İngilizce'];
    const activeLang = duo.activeLanguage || langs[0];

    const lessonPts = Number(set.duolingoLessonPoints) || 10;
    const dailyQuestPts = Number(set.duolingoDailyQuestPoints) || 5;
    const unitMult = Number(set.duolingoUnitMultiplier) || 100;
    const monthlyBonus = Number(set.duolingoMonthlyBonus) || 500;

    container.innerHTML = `
      <div class="page-header">
        <div class="page-title-wrap">
          <h1><span>🦉</span> Duolingo Görevlisi</h1>
          <p class="page-subtitle">Manuel Seri Günü (+Seri No P) • Ders (+${lessonPts} P) • Günlük Görev (+${dailyQuestPts} P) • Ünite (No × ${unitMult} P) • Aylık Hedef (+${monthlyBonus} P)</p>
        </div>
        <div class="page-actions">
          <button class="btn" id="duo-btn-fin">📊 Gelir/Gider</button>
          <button class="btn" id="duo-btn-langs">🌍 Dilleri Yönet</button>
        </div>
      </div>

      <div class="stats-grid">
        ${UI.statCard('Tamamlanan Ders', duo.stats.lessons || 0, `+${lessonPts} P / ders`, 'var(--cyan)', 'text-cyan')}
        ${UI.statCard('Günlük Görev', duo.stats.dailyQuests || 0, `+${dailyQuestPts} P / görev`, 'var(--amber)', 'text-amber')}
        ${UI.statCard('Ünite / Aylık Hedef', `${duo.stats.units || 0} / ${duo.stats.monthlyGoals || 0}`, duo.stats.lastStreakEntered ? `Son girilen seri: ${duo.stats.lastStreakEntered}` : 'Manuel seri girişi aktif', 'var(--purple)')}
        ${UI.statCard('Duolingo Puanı', `+${C.formatPoints(duo.stats.earnedPoints || 0)}`, 'Toplam kazanılan puan', 'var(--green)', 'text-green')}
      </div>

      <div class="card mb-4">
        <div class="flex flex-wrap items-center justify-between gap-3 mb-3">
          <h3 class="card-title">⚡ Puan Girişi</h3>
          <div class="flex items-center gap-2">
            <span class="help-text">Aktif Dil:</span>
            <select id="duo-active-lang" style="width:auto;min-width:140px;">
              ${langs.map((l) => `<option value="${C.escapeHtml(l)}" ${l === activeLang ? 'selected' : ''}>${C.escapeHtml(l)}</option>`).join('')}
            </select>
          </div>
        </div>

        <div class="two-col mb-3">
          <!-- 1. Manuel Seri Girişi -->
          <div style="background:var(--bg-input);border:1px solid var(--border);border-radius:var(--radius-sm);padding:14px;">
            <div class="form-label mb-2">🔥 Manuel Seri Günü Girişi (Girilen Seri No = +Puan)</div>
            <div class="flex gap-2 mb-2">
              <input type="number" id="duo-streak-in" placeholder="Örn: 35 (35. gün seri)" min="1" step="1" value="${duo.stats.lastStreakEntered ? duo.stats.lastStreakEntered + 1 : ''}">
              <button class="btn btn-amber btn-sm" id="duo-streak-btn">Seri Puanı Ekle</button>
            </div>
            <div class="help-text" id="duo-streak-prev">Girilen seri numarası kadar puan anında bakiyene eklenir.</div>
          </div>

          <!-- 2. Ders Tamamla -->
          <div style="background:var(--bg-input);border:1px solid var(--border);border-radius:var(--radius-sm);padding:14px;">
            <div class="form-label mb-2">📖 Ders Tamamla (+${lessonPts} P / ders)</div>
            <div class="flex flex-wrap gap-2 mb-2">
              <button class="btn btn-success btn-sm" data-duo-les="1">+1 Ders (+${lessonPts} P)</button>
              <button class="btn btn-success btn-sm" data-duo-les="3">+3 Ders (+${lessonPts * 3} P)</button>
              <button class="btn btn-success btn-sm" data-duo-les="5">+5 Ders (+${lessonPts * 5} P)</button>
            </div>
            <div class="flex gap-2">
              <input type="number" id="duo-les-custom" placeholder="Manuel ders adedi" min="1" step="1">
              <button class="btn btn-primary btn-sm" id="duo-les-custom-btn">Ekle</button>
            </div>
          </div>
        </div>

        <div class="two-col">
          <!-- 3. Günlük Görev -->
          <div style="background:var(--bg-input);border:1px solid var(--border);border-radius:var(--radius-sm);padding:14px;">
            <div class="form-label mb-2">🎯 Günlük Görev (+${dailyQuestPts} P / görev)</div>
            <div class="flex flex-wrap gap-2 mb-2">
              <button class="btn btn-primary btn-sm" data-duo-quest="1">+1 Görev (+${dailyQuestPts} P)</button>
              <button class="btn btn-primary btn-sm" data-duo-quest="2">+2 Görev (+${dailyQuestPts * 2} P)</button>
              <button class="btn btn-primary btn-sm" data-duo-quest="3">+3 Görev (+${dailyQuestPts * 3} P)</button>
            </div>
            <div class="flex gap-2">
              <input type="number" id="duo-quest-custom" placeholder="Manuel görev adedi" min="1" step="1">
              <button class="btn btn-primary btn-sm" id="duo-quest-custom-btn">Ekle</button>
            </div>
          </div>

          <!-- 4. Ünite Bitirme & Aylık Hedef -->
          <div style="background:var(--bg-input);border:1px solid var(--border);border-radius:var(--radius-sm);padding:14px;">
            <div class="form-label mb-2">🏆 Ünite Bitir (Ünite No × ${unitMult} P) & Aylık Hedef</div>
            <div class="flex gap-2 mb-2">
              <input type="number" id="duo-unit-no" placeholder="Ünite No (örn: 4)" min="1" step="1" value="${(duo.stats.units || 0) + 1}">
              <button class="btn btn-success btn-sm" id="duo-unit-btn">Ünite Bitir</button>
            </div>
            <div class="flex items-center justify-between flex-wrap gap-2">
              <span class="help-text" id="duo-unit-prev"></span>
              <button class="btn btn-amber btn-sm" id="duo-btn-monthly">🏅 Aylık Görev Hedefi (+${C.formatPoints(monthlyBonus)})</button>
            </div>
          </div>
        </div>
      </div>

      <div class="card">
        <div class="card-header"><h3 class="card-title">📜 Son Duolingo Kayıtları</h3></div>
        ${duo.logs.length ? `
          <div class="table-wrap">
            <table>
              <thead><tr><th>Tarih</th><th>Dil</th><th>Tür</th><th>Detay</th><th>Puan</th><th>Aksiyon</th></tr></thead>
              <tbody>
                ${duo.logs.slice(0, 30).map((l) => `
                  <tr>
                    <td>${C.formatDateTR(l.dateStr)}</td>
                    <td><span class="badge badge-cyan">${C.escapeHtml(l.language)}</span></td>
                    <td><span class="badge badge-muted">${C.escapeHtml(l.kind)}</span></td>
                    <td>${C.escapeHtml(l.detail)}</td>
                    <td class="${l.points >= 0 ? 'text-green' : 'text-red'}"><strong>${C.formatPoints(l.points, true)}</strong></td>
                    <td>
                      <div class="flex gap-2">
                        <button class="btn btn-amber btn-xs" data-duo-undo="${l.id}" title="Puanı ve Kaydı Geri Al">↩️ Geri Al</button>
                        <button class="btn btn-danger btn-xs" data-duo-del="${l.id}" title="Sadece Kaydı Sil">🗑️</button>
                      </div>
                    </td>
                  </tr>
                `).join('')}
              </tbody>
            </table>
          </div>
        ` : '<div class="help-text">Henüz Duolingo kaydı girilmedi.</div>'}
      </div>
    `;

    const langSelect = container.querySelector('#duo-active-lang');
    langSelect.onchange = () => {
      duo.activeLanguage = langSelect.value;
      S.save();
    };

    container.querySelector('#duo-btn-fin').onclick = () => UI.showModuleFinanceModal('duolingo', 'Duolingo Görevlisi');
    container.querySelector('#duo-btn-langs').onclick = openLanguagesModal;

    // Streak preview & submit
    const streakIn = container.querySelector('#duo-streak-in');
    const streakPrev = container.querySelector('#duo-streak-prev');
    function updateStreakPrev() {
      const n = parseInt(streakIn.value, 10) || 0;
      streakPrev.innerHTML = n > 0
        ? `Ödül önizleme: <strong class="text-green">+${C.formatPoints(n)}</strong>`
        : 'Girilen seri numarası kadar puan anında bakiyene eklenir.';
    }
    streakIn.oninput = updateStreakPrev;
    updateStreakPrev();

    container.querySelector('#duo-streak-btn').onclick = () => {
      const n = parseInt(streakIn.value, 10) || 0;
      if (n <= 0) { UI.toast('Geçerli bir seri günü numarası girin.', 'danger'); return; }
      const res = logStreakDay(n, langSelect.value);
      if (res.ok) {
        UI.toast(`${n}. gün seri puanı eklendi! +${C.formatPoints(res.pointsDelta)}`, 'success');
        window.TrackerApp.App.refresh();
      }
    };

    // Lessons
    container.querySelectorAll('[data-duo-les]').forEach((b) => {
      b.onclick = () => {
        const res = logLessons(parseInt(b.dataset.duoLes, 10), langSelect.value);
        if (res.ok) {
          UI.toast(`Duolingo: +${b.dataset.duoLes} ders (+${C.formatPoints(res.pointsDelta)})`, 'success');
          window.TrackerApp.App.refresh();
        }
      };
    });
    container.querySelector('#duo-les-custom-btn').onclick = () => {
      const v = parseInt(container.querySelector('#duo-les-custom').value, 10) || 0;
      if (v <= 0) { UI.toast('Geçerli ders sayısı girin.', 'danger'); return; }
      const res = logLessons(v, langSelect.value);
      if (res.ok) {
        UI.toast(`Duolingo: +${v} ders (+${C.formatPoints(res.pointsDelta)})`, 'success');
        window.TrackerApp.App.refresh();
      }
    };

    // Daily Quests
    container.querySelectorAll('[data-duo-quest]').forEach((b) => {
      b.onclick = () => {
        const res = logDailyQuests(parseInt(b.dataset.duoQuest, 10), langSelect.value);
        if (res.ok) {
          UI.toast(`Duolingo: +${b.dataset.duoQuest} günlük görev (+${C.formatPoints(res.pointsDelta)})`, 'success');
          window.TrackerApp.App.refresh();
        }
      };
    });
    container.querySelector('#duo-quest-custom-btn').onclick = () => {
      const v = parseInt(container.querySelector('#duo-quest-custom').value, 10) || 0;
      if (v <= 0) { UI.toast('Geçerli görev sayısı girin.', 'danger'); return; }
      const res = logDailyQuests(v, langSelect.value);
      if (res.ok) {
        UI.toast(`Duolingo: +${v} günlük görev (+${C.formatPoints(res.pointsDelta)})`, 'success');
        window.TrackerApp.App.refresh();
      }
    };

    // Unit preview & submit
    const unitIn = container.querySelector('#duo-unit-no');
    const unitPrev = container.querySelector('#duo-unit-prev');
    function updateUnitPrev() {
      const u = parseInt(unitIn.value, 10) || 0;
      unitPrev.innerHTML = u > 0
        ? `Ünite ${u} bonusu: <strong class="text-green">+${C.formatPoints(u * unitMult)}</strong>`
        : 'Ünite numarası girin.';
    }
    unitIn.oninput = updateUnitPrev;
    updateUnitPrev();

    container.querySelector('#duo-unit-btn').onclick = () => {
      const u = parseInt(unitIn.value, 10) || 0;
      if (u <= 0) { UI.toast('Geçerli bir ünite numarası girin.', 'danger'); return; }
      const res = logUnit(u, langSelect.value);
      if (res.ok) {
        UI.toast(`Ünite ${u} tamamlandı! +${C.formatPoints(res.pointsDelta)}`, 'success');
        window.TrackerApp.App.refresh();
      }
    };

    // Monthly goal
    container.querySelector('#duo-btn-monthly').onclick = () => logMonthlyGoal(langSelect.value);

    // Undo / Delete Duolingo logs
    container.querySelectorAll('[data-duo-undo]').forEach((b) => {
      b.onclick = () => {
        const idx = duo.logs.findIndex((x) => x.id === b.dataset.duoUndo);
        if (idx === -1) return;
        const l = duo.logs[idx];
        state.balance = C.round2(state.balance - (l.points || 0));
        duo.stats.earnedPoints = Math.max(0, C.round2((duo.stats.earnedPoints || 0) - (l.points || 0)));
        duo.logs.splice(idx, 1);
        S.save();
        UI.toast(`Duolingo kaydı geri alındı (${C.formatPoints(-(l.points || 0), true)})`, 'warning');
        window.TrackerApp.App.refresh();
      };
    });
    container.querySelectorAll('[data-duo-del]').forEach((b) => {
      b.onclick = () => {
        duo.logs = duo.logs.filter((x) => x.id !== b.dataset.duoDel);
        S.save();
        UI.toast('Kayıt silindi.', 'info');
        window.TrackerApp.App.refresh();
      };
    });
  }

  return {
    render,
    logStreakDay,
    logLessons,
    logDailyQuests,
    logUnit
  };
})();
