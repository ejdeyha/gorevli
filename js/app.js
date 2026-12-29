window.TrackerApp = window.TrackerApp || {};

window.TrackerApp.App = (function () {
  const C = window.TrackerApp.Config;
  const S = window.TrackerApp.Storage;
  const UI = window.TrackerApp.UI;
  const AudioFX = window.TrackerApp.AudioFX;

  let currentView = 'dashboard';
  let historyFilterModule = 'all';
  let historySearch = '';

  function updateTopbar() {
    const state = S.getState();
    const balBox = document.getElementById('topbar-balance-box');
    const balEl = document.getElementById('topbar-balance');
    const todayNetEl = document.getElementById('topbar-today-net');
    const todayDetEl = document.getElementById('topbar-today-detail');
    const audioBtn = document.getElementById('btn-audio-toggle');
    const navMobBadge = document.getElementById('nav-badge-mobile');

    if (balEl) balEl.textContent = C.formatPoints(state.balance);
    if (balBox) balBox.classList.toggle('negative', state.balance < 0);

    const today = S.getTodaySummary();
    if (todayNetEl) {
      todayNetEl.textContent = C.formatPoints(today.net, true);
      todayNetEl.className = 'today-net ' + (today.net > 0 ? 'pos' : today.net < 0 ? 'neg' : '');
    }
    if (todayDetEl) {
      todayDetEl.textContent = `(+${C.round2(today.gain)} / -${C.round2(today.spend)})`;
    }
    if (audioBtn) {
      const on = AudioFX.isEnabled();
      audioBtn.textContent = on ? '🔊' : '🔇';
      audioBtn.title = on ? 'Ses Açık (Kapatmak için tıkla)' : 'Ses Kapalı (Açmak için tıkla)';
    }
    if (navMobBadge) {
      const rem = Math.max(0, (state.settings.mobileInitialGames || 152) - state.mobileGames.completed.length);
      navMobBadge.textContent = rem;
    }
  }

  function closeMobileSidebar() {
    const sb = document.getElementById('sidebar');
    const ov = document.getElementById('sidebar-overlay');
    if (sb) sb.classList.remove('open');
    if (ov) ov.classList.remove('open');
  }

  function navigate(view) {
    currentView = view;
    document.querySelectorAll('#sidebar-nav .nav-item').forEach((btn) => {
      btn.classList.toggle('active', btn.dataset.view === view);
    });
    closeMobileSidebar();
    refresh();
    window.scrollTo({ top: 0, behavior: 'instant' });
  }

  function refresh() {
    updateTopbar();
    const container = document.getElementById('main-content');
    if (!container) return;

    const M = window.TrackerApp.Modules;
    switch (currentView) {
      case 'dashboard': renderDashboard(container); break;
      case 'dailyLog': M.dailyLog.render(container); break;
      case 'market': M.market.render(container); break;
      case 'mobileGames': M.mobileGames.render(container); break;
      case 'pcGames': M.pcGames.render(container); break;
      case 'miniSeries': M.miniSeries.render(container); break;
      case 'netflix': M.streaming.render(container, 'netflix'); break;
      case 'prime': M.streaming.render(container, 'prime'); break;
      case 'hbo': M.streaming.render(container, 'hbo'); break;
      case 'study': M.study.render(container); break;
      case 'duolingo': M.duolingo.render(container); break;
      case 'videoCreator': M.videoCreator.render(container); break;
      case 'youtubeWatch': M.youtubeWatch.render(container); break;
      case 'history': renderHistory(container); break;
      case 'settings': renderSettings(container); break;
      default: renderDashboard(container);
    }
  }

  function renderDashboard(container) {
    const state = S.getState();
    const mg = state.mobileGames;
    const remMobile = Math.max(0, (state.settings.mobileInitialGames || 152) - mg.completed.length);
    const pcCasualH = C.round2(state.pcGames.games.filter((g) => g.category === 'casual').reduce((a, g) => a + (g.totalHours || 0), 0));
    const pcVideoH = C.round2(state.pcGames.games.filter((g) => g.category === 'video').reduce((a, g) => a + (g.totalHours || 0), 0));
    const vc = state.videoCreator;
    const vcTotalH = C.round2(vc.stats.shootHours + vc.stats.editHours + vc.stats.montageHours);
    const studyNet = C.round2(state.study.stats.earnedPoints - state.study.stats.penaltyPoints);

    const cards = [
      {
        view: 'mobileGames', icon: '📱', title: 'Mobil Oyun Görevlisi', badge: `${mg.active.length}/${state.settings.mobileMaxActive} Aktif`,
        m1Label: 'Kalan / Biten', m1Val: `${remMobile} / ${mg.completed.length}`,
        m2Label: 'Oynanan Saat', m2Val: C.formatHours(mg.stats.activeHours + mg.stats.offListHours)
      },
      {
        view: 'pcGames', icon: '🖥️', title: 'PC Oyun Görevlisi', badge: `${state.pcGames.games.length} Oyun`,
        m1Label: 'Keyfi Saat', m1Val: C.formatHours(pcCasualH),
        m2Label: 'Video Saat', m2Val: C.formatHours(pcVideoH)
      },
      {
        view: 'miniSeries', icon: '📲', title: 'Mini Dizi Görevlisi', badge: `${state.miniSeries.stats.completedCount} Biten`,
        m1Label: 'İzlenen Bölüm', m1Val: state.miniSeries.stats.totalEpisodes,
        m2Label: 'Net Puan', m2Val: C.formatPoints((state.miniSeries.stats.earnedPoints || 0) - (state.miniSeries.stats.spentPoints || 0), true)
      },
      {
        view: 'netflix', icon: '🔴', title: 'Netflix Görevlisi', badge: `${state.streaming.netflix.items.length} Yapım`,
        m1Label: 'Saat / Bölüm', m1Val: `${C.formatHours(state.streaming.netflix.stats.hours)} • ${state.streaming.netflix.stats.episodes} blm`,
        m2Label: 'Net Puan', m2Val: C.formatPoints((state.streaming.netflix.stats.earnedPoints || 0) - (state.streaming.netflix.stats.spentPoints || 0), true)
      },
      {
        view: 'prime', icon: '🔵', title: 'Prime Video Görevlisi', badge: `${state.streaming.prime.items.length} Yapım`,
        m1Label: 'Saat / Bölüm', m1Val: `${C.formatHours(state.streaming.prime.stats.hours)} • ${state.streaming.prime.stats.episodes} blm`,
        m2Label: 'Net Puan', m2Val: C.formatPoints((state.streaming.prime.stats.earnedPoints || 0) - (state.streaming.prime.stats.spentPoints || 0), true)
      },
      {
        view: 'hbo', icon: '✨', title: 'Disney+ Görevlisi', badge: `${state.streaming.hbo.items.length} Yapım`,
        m1Label: 'Saat / Bölüm', m1Val: `${C.formatHours(state.streaming.hbo.stats.hours)} • ${state.streaming.hbo.stats.episodes} blm`,
        m2Label: 'Net Puan', m2Val: C.formatPoints((state.streaming.hbo.stats.earnedPoints || 0) - (state.streaming.hbo.stats.spentPoints || 0), true)
      },
      {
        view: 'study', icon: '📚', title: 'Ders Görevlisi', badge: `🔥 ${state.study.stats.streak} Gün Seri`,
        m1Label: 'Tamam / Ceza', m1Val: `${state.study.stats.completedTasks} / ${state.study.stats.missedTasks}`,
        m2Label: 'Net Puan', m2Val: C.formatPoints(studyNet, true)
      },
      {
        view: 'duolingo', icon: '🦉', title: 'Duolingo Görevlisi', badge: state.duolingo.stats.lastStreakEntered ? `Son Seri: ${state.duolingo.stats.lastStreakEntered}` : (state.duolingo.activeLanguage || 'İngilizce'),
        m1Label: 'Ders / Ünite', m1Val: `${state.duolingo.stats.lessons || 0} ders • ${state.duolingo.stats.units || 0} ünite`,
        m2Label: 'Toplam Puan', m2Val: `+${C.formatPoints(state.duolingo.stats.earnedPoints || 0)}`
      },
      {
        view: 'videoCreator', icon: '🎬', title: 'Video Görevlisi', badge: `${vc.videos.length} Video`,
        m1Label: 'Üretim Süresi', m1Val: C.formatHours(vcTotalH),
        m2Label: 'Net Puan', m2Val: C.formatPoints(vc.stats.workPoints + vc.stats.statsPoints, true)
      },
      {
        view: 'youtubeWatch', icon: '▶️', title: 'YouTube İzleme', badge: `-${state.settings.youtubeWatchHourlyCost} P/sa`,
        m1Label: 'Toplam İzleme', m1Val: C.formatHours(state.youtubeWatch.stats.totalHours),
        m2Label: 'Harcanan Puan', m2Val: `-${C.formatPoints(state.youtubeWatch.stats.spentPoints)}`
      }
    ];

    const recent = state.transactions.slice(0, 10);

    container.innerHTML = `
      <div class="page-header">
        <div class="page-title-wrap">
          <h1><span>📊</span> Genel Bakış</h1>
          <p class="page-subtitle">9 görevlinin canlı özeti, envanter hakların ve son puan hareketlerin.</p>
        </div>
        <div class="page-actions">
          <button class="btn btn-primary" id="dash-go-daily">🌙 Gün Sonu Girişi</button>
          <button class="btn btn-success" id="dash-go-market">🛒 Market & Envanter</button>
        </div>
      </div>

      <div class="card mb-4">
        <div class="flex flex-wrap items-center justify-between gap-3">
          <div class="flex flex-wrap items-center gap-3">
            <span class="help-text" style="font-weight:700;">🎒 ENVANTER HAKLARIN:</span>
            <span class="badge badge-cyan">📱 Mobil 1x: ${C.formatMinutes(state.inventory.mobile1x)}</span>
            <span class="badge badge-amber">🔥 Mobil 4x: ${C.formatMinutes(state.inventory.mobile4x)}</span>
            <span class="badge badge-purple">🖥️ PC Keyfi: ${C.formatMinutes(state.inventory.pcCasual)}</span>
            <span class="badge badge-green">🍿 Eğlence: ${C.formatMinutes(state.inventory.entertainmentWatch)}</span>
          </div>
          <span class="help-text">Tarih: <strong>${C.formatDateTR(C.todayISO())}</strong></span>
        </div>
      </div>

      <div class="dash-module-grid">
        ${cards.map((c) => `
          <div class="dash-card" data-nav="${c.view}">
            <div class="dash-card-head">
              <div class="dash-card-title"><span>${c.icon}</span> ${c.title}</div>
              <span class="badge badge-muted">${c.badge}</span>
            </div>
            <div class="dash-metrics">
              <div class="dash-metric">
                <div class="dash-metric-label">${c.m1Label}</div>
                <div class="dash-metric-val">${c.m1Val}</div>
              </div>
              <div class="dash-metric">
                <div class="dash-metric-label">${c.m2Label}</div>
                <div class="dash-metric-val">${c.m2Val}</div>
              </div>
            </div>
          </div>
        `).join('')}
      </div>

      <div class="card">
        <div class="card-header">
          <h3 class="card-title">📜 Son İşlemler</h3>
          <button class="btn btn-xs" id="dash-go-hist">Tüm Geçmişi Gör →</button>
        </div>
        ${recent.length ? `
          <div class="table-wrap">
            <table>
              <thead><tr><th>Tarih</th><th>Görevli</th><th>İşlem</th><th>Puan</th><th>Aksiyon</th></tr></thead>
              <tbody>
                ${recent.map((tx) => `
                  <tr>
                    <td>${C.formatDateTimeTR(tx.timestamp)}</td>
                    <td><span class="badge badge-muted">${C.escapeHtml(tx.moduleLabel)}</span></td>
                    <td>${C.escapeHtml(tx.description)}</td>
                    <td class="${tx.points > 0 ? 'text-green' : tx.points < 0 ? 'text-red' : 'text-muted'}"><strong>${C.formatPoints(tx.points, true)}</strong></td>
                    <td>
                      <div class="flex gap-2">
                        <button class="btn btn-amber btn-xs" data-dash-undo="${tx.id}" title="Bakiyeyi Düzelt & Geri Al">↩️ Geri Al</button>
                        <button class="btn btn-danger btn-xs" data-dash-del="${tx.id}" title="Sadece Kaydı Sil">🗑️</button>
                      </div>
                    </td>
                  </tr>
                `).join('')}
              </tbody>
            </table>
          </div>
        ` : '<div class="help-text">Henüz puan işlemi yok. Görevlilerden birini kullanarak ilk kaydını oluştur!</div>'}
      </div>
    `;

    container.querySelector('#dash-go-daily').onclick = () => navigate('dailyLog');
    container.querySelector('#dash-go-market').onclick = () => navigate('market');
    container.querySelector('#dash-go-hist').onclick = () => navigate('history');
    container.querySelectorAll('.dash-card').forEach((card) => {
      card.onclick = () => navigate(card.dataset.nav);
    });
    container.querySelectorAll('[data-dash-undo]').forEach((b) => {
      b.onclick = () => {
        const tx = S.deleteTransaction(b.dataset.dashUndo, true);
        if (tx) {
          UI.toast(`Geri alındı: ${tx.description} (${C.formatPoints(-tx.points, true)})`, 'warning');
          refresh();
        }
      };
    });
    container.querySelectorAll('[data-dash-del]').forEach((b) => {
      b.onclick = () => {
        const tx = S.deleteTransaction(b.dataset.dashDel, false);
        if (tx) {
          UI.toast('Kayıt defterden silindi (bakiye değişmedi).', 'info');
          refresh();
        }
      };
    });
  }

  function renderHistory(container) {
    const state = S.getState();
    const txs = state.transactions.filter((tx) => {
      if (historyFilterModule !== 'all' && tx.module !== historyFilterModule) return false;
      if (historySearch && !tx.description.toLowerCase().includes(historySearch.toLowerCase())) return false;
      return true;
    });

    const totalGain = C.round2(txs.filter((t) => t.points > 0).reduce((a, t) => a + t.points, 0));
    const totalSpend = C.round2(txs.filter((t) => t.points < 0).reduce((a, t) => a + Math.abs(t.points), 0));

    container.innerHTML = `
      <div class="page-header">
        <div class="page-title-wrap">
          <h1><span>📜</span> İşlem Geçmişi (Puan Defteri)</h1>
          <p class="page-subtitle">Tüm kazanç, harcama ve ceza kayıtlarını filtrele veya yanlış işlemleri geri al.</p>
        </div>
      </div>

      <div class="stats-grid">
        ${UI.statCard('Filtrelenen Kayıt', txs.length, `Toplam: ${state.transactions.length}`, 'var(--cyan)')}
        ${UI.statCard('Toplam Kazanç', `+${C.formatPoints(totalGain)}`, 'Filtre içi', 'var(--green)', 'text-green')}
        ${UI.statCard('Toplam Harcama / Ceza', `-${C.formatPoints(totalSpend)}`, 'Filtre içi', 'var(--red)', 'text-red')}
      </div>

      <div class="card mb-4">
        <div class="form-row">
          <div class="form-group" style="margin:0;">
            <label>Görevli Filtresi</label>
            <select id="hist-mod">
              <option value="all">Tüm Görevliler</option>
              ${Object.keys(C.MODULE_LABELS).map((k) => `<option value="${k}" ${historyFilterModule === k ? 'selected' : ''}>${C.MODULE_LABELS[k]}</option>`).join('')}
            </select>
          </div>
          <div class="form-group" style="margin:0;">
            <label>Açıklama Ara</label>
            <input type="text" id="hist-search" value="${C.escapeHtml(historySearch)}" placeholder="Oyun, dizi, ders veya video ara...">
          </div>
        </div>
      </div>

      ${txs.length ? `
        <div class="table-wrap">
          <table>
            <thead>
              <tr><th>Tarih</th><th>Görevli</th><th>İşlem</th><th>Puan</th><th>Aksiyon</th></tr>
            </thead>
            <tbody>
              ${txs.map((tx) => `
                <tr>
                  <td>${C.formatDateTimeTR(tx.timestamp)}</td>
                  <td><span class="badge badge-muted">${C.escapeHtml(tx.moduleLabel)}</span></td>
                  <td>${C.escapeHtml(tx.description)}</td>
                  <td class="${tx.points > 0 ? 'text-green' : tx.points < 0 ? 'text-red' : 'text-muted'}"><strong>${C.formatPoints(tx.points, true)}</strong></td>
                  <td>
                    <div class="flex gap-2">
                      <button class="btn btn-amber btn-xs" data-undo-rev="${tx.id}" title="Bakiyeyi Düzelt & Geri Al">↩️ Geri Al</button>
                      <button class="btn btn-danger btn-xs" data-undo-del="${tx.id}" title="Sadece Kaydı Sil">🗑️ Sil</button>
                    </div>
                  </td>
                </tr>
              `).join('')}
            </tbody>
          </table>
        </div>
      ` : `<div class="empty-state"><div class="empty-state-icon">📜</div><p>Eşleşen işlem kaydı bulunamadı.</p></div>`}
    `;

    container.querySelector('#hist-mod').onchange = (e) => { historyFilterModule = e.target.value; renderHistory(container); };
    container.querySelector('#hist-search').oninput = (e) => { historySearch = e.target.value; renderHistory(container); };

    container.querySelectorAll('[data-undo-rev]').forEach((b) => {
      b.onclick = () => {
        const tx = S.deleteTransaction(b.dataset.undoRev, true);
        if (tx) {
          UI.toast(`Geri alındı: ${tx.description} (${C.formatPoints(-tx.points, true)})`, 'warning');
          refresh();
        }
      };
    });
    container.querySelectorAll('[data-undo-del]').forEach((b) => {
      b.onclick = () => {
        const tx = S.deleteTransaction(b.dataset.undoDel, false);
        if (tx) {
          UI.toast('Kayıt defterden silindi (bakiye değişmedi).', 'info');
          refresh();
        }
      };
    });
  }

  function renderSettings(container) {
    const state = S.getState();
    const set = state.settings;

    container.innerHTML = `
      <div class="page-header">
        <div class="page-title-wrap">
          <h1><span>⚙️</span> Ayarlar & Yedekleme</h1>
          <p class="page-subtitle">Tüm puan çarpanlarını, saatlik ücretleri, başlangıç sayaçlarını özelleştir veya verilerini yedekle.</p>
        </div>
        <div class="page-actions">
          <button class="btn btn-success" id="set-cloud">☁️ Bulut Senkron (Supabase)</button>
          <button class="btn btn-primary" id="set-export">💾 JSON Yedek İndir</button>
          <button class="btn btn-amber" id="set-import">📂 JSON İçe Aktar</button>
          <button class="btn btn-danger" id="set-reset">🧨 Tüm Verileri Sıfırla</button>
        </div>
      </div>

      <div class="two-col">
        <div class="card">
          <div class="card-header"><h3 class="card-title">🎮 Oyun & YouTube İzleme Tarifeleri</h3></div>
          <div class="form-row">
            <div class="form-group"><label>Mobil Başlangıç Oyun Sayısı</label><input type="number" id="s-mob-init" value="${set.mobileInitialGames}" min="1"></div>
            <div class="form-group"><label>Mobil Aktif Liste Limiti</label><input type="number" id="s-mob-max" value="${set.mobileMaxActive}" min="1"></div>
          </div>
          <div class="form-row">
            <div class="form-group"><label>Mobil Liste İçi (P / 60 dk — 1 P/dk)</label><input type="number" id="s-mob-1x" value="${set.mobileActiveHourlyCost}" min="0"></div>
            <div class="form-group"><label>Mobil Liste Dışı 4x (P / 60 dk — 4 P/dk)</label><input type="number" id="s-mob-4x" value="${set.mobileOffListHourlyCost}" min="0"></div>
          </div>
          <div class="form-row">
            <div class="form-group">
              <label>Mobil Bitirme Bonusu Modu</label>
              <select id="s-mob-fmode">
                <option value="cumulative" ${set.mobileFinishMode === 'cumulative' ? 'selected' : ''}>Kümülatif (Sıra × Taban Puan)</option>
                <option value="fixed" ${set.mobileFinishMode === 'fixed' ? 'selected' : ''}>Sabit (Her Oyun Taban Puan)</option>
              </select>
            </div>
            <div class="form-group"><label>Mobil Bitirme Taban Puanı</label><input type="number" id="s-mob-fbase" value="${set.mobileFinishBasePoints}" min="0"></div>
          </div>
          <div class="form-row">
            <div class="form-group"><label>PC Keyfi Oyun (P / 60 dk)</label><input type="number" id="s-pc-rate" value="${set.pcCasualHourlyCost}" min="0"></div>
            <div class="form-group"><label>Eğlence İçeriği / YouTube (P / 60 dk)</label><input type="number" id="s-yt-rate" value="${set.youtubeWatchHourlyCost}" min="0"></div>
          </div>
          <div class="form-row">
            <div class="form-group"><label>Duolingo Ders Puanı (+P)</label><input type="number" id="s-duo-les" value="${set.duolingoLessonPoints || 10}" min="0"></div>
            <div class="form-group"><label>Duolingo Günlük Görev (+P)</label><input type="number" id="s-duo-quest" value="${set.duolingoDailyQuestPoints || 5}" min="0"></div>
            <div class="form-group"><label>Duolingo Ünite Çarpanı (No × X)</label><input type="number" id="s-duo-unit" value="${set.duolingoUnitMultiplier || 100}" min="0"></div>
            <div class="form-group"><label>Duolingo Aylık Hedef (+P)</label><input type="number" id="s-duo-month" value="${set.duolingoMonthlyBonus || 500}" min="0"></div>
          </div>
        </div>

        <div class="card">
          <div class="card-header"><h3 class="card-title">📺 Dizi, Ders & Video Üretimi Çarpanları</h3></div>
          <div class="form-row">
            <div class="form-group"><label>Mini Dizi Bölüm Puanı</label><input type="number" id="s-ms-ep" value="${set.miniSeriesPerEpisode}" min="0"></div>
            <div class="form-group"><label>Mini Dizi Bitirme Bonusu</label><input type="number" id="s-ms-fin" value="${set.miniSeriesFinishBonus}" min="0"></div>
          </div>
          <div class="form-row">
            <div class="form-group"><label>Dizi & Mini Dizi İzleme Maliyeti (-P / 60 dk)</label><input type="number" id="s-st-hr" value="${set.streamingHourlyPoints}" min="0"></div>
            <div class="form-group"><label>Netflix/Prime/Disney+ Bölüm Puanı (+P)</label><input type="number" id="s-st-ep" value="${set.streamingEpisodePoints}" min="0"></div>
          </div>
          <div class="form-row">
            <div class="form-group"><label>Sezon Çarpanı (No × X × Bölüm)</label><input type="number" id="s-st-sm" value="${set.streamingSeasonMultiplier}" min="0"></div>
            <div class="form-group"><label>Final Çarpanı (Sezon × X × Bölüm)</label><input type="number" id="s-st-fm" value="${set.streamingFinishMultiplier}" min="0"></div>
          </div>
          <div class="form-row">
            <div class="form-group"><label>Serbest Ders Çalışma (P / saat)</label><input type="number" id="s-std-hr" value="${set.studyHourlyRate}" min="0"></div>
            <div class="form-group"><label>Video Üretim Süresi Maliyeti (-P / saat)</label><input type="number" id="s-vc-hr" value="${set.videoWorkHourlyPoints}" min="0"></div>
          </div>
          <div class="form-row">
            <div class="form-group"><label>1. Hafta: Her X İzlenme = +1 P</label><input type="number" id="s-vc-vs" value="${set.videoStatsViewsStep}" min="1"></div>
            <div class="form-group"><label>1. Hafta: Her X Beğeni = +1 P</label><input type="number" id="s-vc-ls" value="${set.videoStatsLikesStep}" min="1"></div>
            <div class="form-group"><label>1 Yorum Puanı</label><input type="number" id="s-vc-cp" value="${set.videoStatsCommentPoints}" min="0"></div>
            <div class="form-group"><label>1 Yeni Abone Puanı</label><input type="number" id="s-vc-sp" value="${set.videoStatsSubPoints}" min="0"></div>
          </div>
        </div>
      </div>

      <div class="mt-4 flex gap-3">
        <button class="btn btn-success" id="set-save">💾 Ayarları Kaydet</button>
        <button class="btn" id="set-defaults">Varsayılan Ayarlara Dön</button>
      </div>
    `;

    container.querySelector('#set-save').onclick = () => {
      set.mobileInitialGames = Math.max(1, parseInt(container.querySelector('#s-mob-init').value, 10) || 152);
      set.mobileMaxActive = Math.max(1, parseInt(container.querySelector('#s-mob-max').value, 10) || 15);
      set.mobileActiveHourlyCost = Math.max(0, parseFloat(container.querySelector('#s-mob-1x').value) || 0);
      set.mobileOffListHourlyCost = Math.max(0, parseFloat(container.querySelector('#s-mob-4x').value) || 0);
      set.mobileFinishMode = container.querySelector('#s-mob-fmode').value;
      set.mobileFinishBasePoints = Math.max(0, parseFloat(container.querySelector('#s-mob-fbase').value) || 0);
      set.pcCasualHourlyCost = Math.max(0, parseFloat(container.querySelector('#s-pc-rate').value) || 0);
      set.youtubeWatchHourlyCost = Math.max(0, parseFloat(container.querySelector('#s-yt-rate').value) || 0);
      set.duolingoLessonPoints = Math.max(0, parseFloat(container.querySelector('#s-duo-les').value) || 0);
      set.duolingoDailyQuestPoints = Math.max(0, parseFloat(container.querySelector('#s-duo-quest').value) || 0);
      set.duolingoUnitMultiplier = Math.max(0, parseFloat(container.querySelector('#s-duo-unit').value) || 0);
      set.duolingoMonthlyBonus = Math.max(0, parseFloat(container.querySelector('#s-duo-month').value) || 0);

      set.miniSeriesPerEpisode = Math.max(0, parseFloat(container.querySelector('#s-ms-ep').value) || 0);
      set.miniSeriesFinishBonus = Math.max(0, parseFloat(container.querySelector('#s-ms-fin').value) || 0);
      set.streamingHourlyPoints = Math.max(0, parseFloat(container.querySelector('#s-st-hr').value) || 0);
      set.streamingEpisodePoints = Math.max(0, parseFloat(container.querySelector('#s-st-ep').value) || 0);
      set.streamingSeasonMultiplier = Math.max(0, parseFloat(container.querySelector('#s-st-sm').value) || 0);
      set.streamingFinishMultiplier = Math.max(0, parseFloat(container.querySelector('#s-st-fm').value) || 0);
      set.studyHourlyRate = Math.max(0, parseFloat(container.querySelector('#s-std-hr').value) || 0);
      set.videoWorkHourlyPoints = Math.max(0, parseFloat(container.querySelector('#s-vc-hr').value) || 0);
      set.videoStatsViewsStep = Math.max(1, parseInt(container.querySelector('#s-vc-vs').value, 10) || 100);
      set.videoStatsLikesStep = Math.max(1, parseInt(container.querySelector('#s-vc-ls').value, 10) || 10);
      set.videoStatsCommentPoints = Math.max(0, parseFloat(container.querySelector('#s-vc-cp').value) || 0);
      set.videoStatsSubPoints = Math.max(0, parseFloat(container.querySelector('#s-vc-sp').value) || 0);

      S.save();
      UI.toast('Tüm ayarlar kaydedildi!', 'success');
      refresh();
    };

    container.querySelector('#set-defaults').onclick = () => {
      UI.confirm({
        title: 'Varsayılan Ayarlara Dön',
        message: 'Sadece puan çarpanları ve saatlik ücretler varsayılan değerlere dönsün mü? (Oyun, dizi ve puan verilerin silinmez.)',
        confirmLabel: 'Varsayılanları Yükle',
        onConfirm: () => {
          state.settings = Object.assign({}, C.DEFAULT_SETTINGS, { soundEnabled: set.soundEnabled });
          S.save();
          UI.toast('Varsayılan ayarlar yüklendi.', 'success');
          refresh();
        }
      });
    };

    container.querySelector('#set-cloud').onclick = () => {
      if (window.TrackerApp.Cloud) window.TrackerApp.Cloud.openCloudModal();
    };
    container.querySelector('#set-export').onclick = () => {
      S.exportJSON();
      UI.toast('JSON yedeği indirildi.', 'success');
    };
    container.querySelector('#set-import').onclick = triggerImport;
    container.querySelector('#set-reset').onclick = () => {
      UI.confirm({
        title: 'Tüm Verileri Sıfırla',
        message: 'Tüm bakiyen, görevlilerin, geçmişin ve ayarların sıfırlanıp temiz başlangıca (0 Puan, 152 Mobil Oyun, Valorant & Idle Bouncer) dönülecek. Emin misin?',
        danger: true,
        confirmLabel: 'Evet, Sıfırla',
        onConfirm: () => {
          S.resetAll();
          UI.toast('Tüm veriler sıfırlandı.', 'warning');
          navigate('dashboard');
        }
      });
    };
  }

  function openQuickBackupModal() {
    UI.openModal({
      title: 'JSON Yedekle / İçe Aktar',
      bodyHtml: `
        <p style="margin-top:0;">Tüm verilerin tarayıcıda <code>localStorage</code> içinde yerel olarak saklanır. Başka cihaza taşımak veya güvenceye almak için JSON yedeği alabilirsin.</p>
      `,
      buttons: [
        { label: 'Kapat', cls: 'btn' },
        {
          label: '📂 JSON İçe Aktar',
          cls: 'btn btn-amber',
          onClick: () => { triggerImport(); }
        },
        {
          label: '💾 JSON Yedek İndir',
          cls: 'btn btn-primary',
          onClick: () => { S.exportJSON(); UI.toast('JSON yedeği indirildi.', 'success'); }
        }
      ]
    });
  }

  function triggerImport() {
    const inp = document.getElementById('json-import-input');
    if (inp) {
      inp.value = '';
      inp.click();
    }
  }

  function init() {
    S.load();
    UI.initGlobalKeys();

    // Sidebar navigation
    document.querySelectorAll('#sidebar-nav .nav-item').forEach((btn) => {
      btn.addEventListener('click', () => navigate(btn.dataset.view));
    });

    // Topbar actions
    document.getElementById('btn-quick-daily').onclick = () => navigate('dailyLog');
    const quickUndoBtn = document.getElementById('btn-quick-undo');
    if (quickUndoBtn) {
      quickUndoBtn.onclick = () => {
        const tx = S.undoLastTransaction();
        if (!tx) {
          UI.toast('Geri alınacak işlem yok.', 'info');
          return;
        }
        UI.toast(`Son işlem geri alındı: ${tx.description} (${C.formatPoints(-tx.points, true)})`, 'warning');
        refresh();
      };
    }
    document.getElementById('btn-cloud-sync').onclick = () => {
      if (window.TrackerApp.Cloud) window.TrackerApp.Cloud.openCloudModal();
    };
    const logoutBtn = document.getElementById('btn-logout');
    if (logoutBtn) {
      logoutBtn.onclick = () => {
        if (window.TrackerApp.Cloud) window.TrackerApp.Cloud.logout();
      };
    }
    document.getElementById('btn-audio-toggle').onclick = () => {
      const enabled = AudioFX.toggle();
      updateTopbar();
      UI.toast(enabled ? 'Ses efektleri açıldı.' : 'Ses efektleri kapatıldı.', 'info', 1800);
    };
    document.getElementById('btn-quick-backup').onclick = openQuickBackupModal;

    // Mobile sidebar drawer
    const sb = document.getElementById('sidebar');
    const ov = document.getElementById('sidebar-overlay');
    document.getElementById('sidebar-toggle-btn').onclick = () => {
      sb.classList.add('open');
      ov.classList.add('open');
    };
    document.getElementById('sidebar-close-btn').onclick = closeMobileSidebar;
    ov.onclick = closeMobileSidebar;

    // JSON Import file handler
    document.getElementById('json-import-input').addEventListener('change', (e) => {
      const file = e.target.files && e.target.files[0];
      if (!file) return;
      const reader = new FileReader();
      reader.onload = () => {
        try {
          S.importJSON(reader.result);
          UI.toast('JSON yedeği başarıyla içe aktarıldı!', 'success');
          navigate('dashboard');
        } catch (err) {
          UI.toast('İçe aktarma hatası: ' + err.message, 'danger');
        }
      };
      reader.readAsText(file);
    });

    S.subscribe(updateTopbar);
    navigate('dashboard');
    if (window.TrackerApp.Cloud && window.TrackerApp.Cloud.init) {
      window.TrackerApp.Cloud.init();
    }
  }

  document.addEventListener('DOMContentLoaded', init);

  return {
    navigate,
    refresh,
    updateTopbar
  };
})();
