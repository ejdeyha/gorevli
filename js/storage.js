window.TrackerApp = window.TrackerApp || {};

window.TrackerApp.Storage = (function () {
  const C = window.TrackerApp.Config;
  let state = null;
  const listeners = [];

  function deepMergeDefaults(target, defaults) {
    if (!target || typeof target !== 'object') return JSON.parse(JSON.stringify(defaults));
    const out = Array.isArray(defaults) ? (Array.isArray(target) ? target : []) : Object.assign({}, defaults, target);
    if (!Array.isArray(defaults)) {
      Object.keys(defaults).forEach((k) => {
        if (defaults[k] && typeof defaults[k] === 'object' && !Array.isArray(defaults[k])) {
          out[k] = deepMergeDefaults(target[k], defaults[k]);
        }
      });
    }
    return out;
  }

  function migrateState(s, rawParsed) {
    let changed = false;
    const inv = s.inventory || {};

    // 1. Safely migrate legacy hour-based inventory to minute-based inventory once
    if (!rawParsed || rawParsed.inventoryUnit !== 'minutes') {
      ['mobile1x', 'mobile4x', 'pcCasual', 'youtubeWatch', 'seriesWatch', 'entertainmentWatch'].forEach((k) => {
        if (typeof inv[k] === 'number' && inv[k] > 0) {
          inv[k] = Math.round(inv[k] * 60);
        } else {
          inv[k] = inv[k] || 0;
        }
      });
      s.inventoryUnit = 'minutes';
      changed = true;
    }

    // 2. Unify youtubeWatch + seriesWatch into entertainmentWatch without losing any minutes
    if (!rawParsed || !rawParsed.entertainmentUnified) {
      const legacyYt = Math.round(inv.youtubeWatch || 0);
      const legacySeries = Math.round(inv.seriesWatch || 0);
      inv.entertainmentWatch = Math.round((inv.entertainmentWatch || 0) + legacyYt + legacySeries);
      delete inv.youtubeWatch;
      delete inv.seriesWatch;
      s.entertainmentUnified = true;
      changed = true;
    }

    if (inv.entertainmentWatch === undefined) {
      inv.entertainmentWatch = 0;
      changed = true;
    }

    // 3. Pricing v2 migration (1 dk = -1 P => 60 P/60dk, 4x => 240 P/60dk) + "Düzenlenme" diff entry
    if (!rawParsed || !rawParsed.pricingV2Migrated) {
      const set = s.settings || {};
      if (set.mobileActiveHourlyCost === 10) set.mobileActiveHourlyCost = 60;
      if (set.mobileOffListHourlyCost === 40) set.mobileOffListHourlyCost = 240;
      if (set.pcCasualHourlyCost === 10) set.pcCasualHourlyCost = 60;
      if (set.streamingHourlyPoints === 10) set.streamingHourlyPoints = 60;
      if (set.youtubeWatchHourlyCost === 10) set.youtubeWatchHourlyCost = 60;
      if (set.videoWorkHourlyPoints === 5) set.videoWorkHourlyPoints = 60;

      // Scan historical time/ticket expenses and compute exact diff for "Düzenlenme"
      const txs = Array.isArray(s.transactions) ? s.transactions : [];
      let totalDiff = 0;
      let affectedCount = 0;

      txs.forEach((tx) => {
        if (!tx || typeof tx.points !== 'number' || tx.points >= 0) return;
        const desc = String(tx.description || '');
        const absPts = Math.abs(tx.points);

        // Skip penalties, custom market rewards, task reverts, or prior Düzenlenme
        if (desc.includes('Düzenlenme') || desc.includes('Geri Alındı') || desc.includes('Market Ödülü')) return;
        if (tx.type === 'penalty' && !desc.includes('[4x Liste Dışı]')) return;

        // 1. Market system tickets (10 -> 60 or 40 -> 240 => 6x old, diff = 5x old)
        if (desc.includes('Market Bilet Alımı')) {
          totalDiff += absPts * 5;
          affectedCount++;
          return;
        }
        // 2. Mobile / PC / YouTube / Streaming / MiniSeries direct time logs (10 -> 60 or 40 -> 240 => diff = 5x old)
        if (
          desc.includes('[1x Liste İçi]') ||
          desc.includes('[4x Liste Dışı]') ||
          desc.includes('[Keyfi PC]') ||
          desc.includes('YouTube İzleme:') ||
          desc.includes('İzleme Süresi')
        ) {
          totalDiff += absPts * 5;
          affectedCount++;
          return;
        }
        // 3. Video production work duration (5 -> 60 => 12x old, diff = 11x old)
        if (tx.module === 'videoCreator' && (desc.includes('Süresi [') || desc.includes('Emeği ['))) {
          totalDiff += absPts * 11;
          affectedCount++;
        }
      });

      totalDiff = C.round2(totalDiff);
      if (totalDiff > 0) {
        s.balance = C.round2((s.balance || 0) - totalDiff);
        s.transactions.unshift({
          id: C.uid('tx_duz'),
          timestamp: Date.now(),
          dateStr: C.todayISO(),
          module: 'system',
          moduleLabel: 'Düzenlenme',
          description: `Düzenlenme: Eski saat/bilet kayıtları yeni tarife (1 dk = -1 P) farkı (${affectedCount} kayıt)`,
          points: -totalDiff,
          type: 'spend'
        });
      }

      s.pricingV2Migrated = true;
      changed = true;
    }

    // 4. Weekly task cycle check (Monday 00:00 - Sunday 23:59)
    // Counter tasks stay permanent; single tasks reset automatically on new week!
    const curWeek = C.getCurrentWeekInfo().weekKey;
    if (s.lastWeekKey && s.lastWeekKey !== curWeek) {
      if (s.mobileGames && Array.isArray(s.mobileGames.active)) {
        s.mobileGames.active.forEach((g) => {
          (g.tasks || []).forEach((t) => {
            if (t.type !== 'counter' && t.done) {
              t.done = false;
            }
          });
        });
      }
      if (s.pcGames && Array.isArray(s.pcGames.games)) {
        s.pcGames.games.forEach((g) => {
          (g.tasks || []).forEach((t) => {
            if (t.type !== 'counter' && t.done) {
              t.done = false;
            }
          });
        });
      }
      s.lastWeekKey = curWeek;
      changed = true;
    } else if (!s.lastWeekKey) {
      s.lastWeekKey = curWeek;
      changed = true;
    }

    return changed;
  }

  function load() {
    const defaults = C.createInitialState();
    try {
      const raw = localStorage.getItem(C.STORAGE_KEY);
      if (!raw) {
        state = defaults;
        save();
        return state;
      }
      const parsed = JSON.parse(raw);
      state = deepMergeDefaults(parsed, defaults);
      // Preserve empty pcGames if user intentionally deleted them
      if (parsed && parsed.pcGames && Array.isArray(parsed.pcGames.games)) {
        state.pcGames.games = parsed.pcGames.games;
      }
      if (migrateState(state, parsed)) {
        save();
      }
      return state;
    } catch (e) {
      console.error('LocalStorage okuma hatası:', e);
      state = defaults;
      return state;
    }
  }

  function save() {
    try {
      if (state) state.lastModified = Date.now();
      localStorage.setItem(C.STORAGE_KEY, JSON.stringify(state));
    } catch (e) {
      console.error('LocalStorage yazma hatası:', e);
    }
    notify();
    if (window.TrackerApp.Cloud && window.TrackerApp.Cloud.scheduleAutoPush) {
      window.TrackerApp.Cloud.scheduleAutoPush();
    }
  }

  function getState() {
    if (!state) load();
    return state;
  }

  function subscribe(fn) {
    listeners.push(fn);
  }

  function notify() {
    listeners.forEach((fn) => {
      try { fn(state); } catch (e) { console.error(e); }
    });
  }

  function addTransaction(opts) {
    const s = getState();
    const pts = C.round2(opts.points || 0);
    s.balance = C.round2(s.balance + pts);

    const tx = {
      id: C.uid('tx'),
      timestamp: Date.now(),
      dateStr: opts.dateStr || C.todayISO(),
      module: opts.module || 'system',
      moduleLabel: C.MODULE_LABELS[opts.module] || opts.module || 'Sistem',
      description: opts.description || '',
      points: pts,
      type: opts.type || (pts > 0 ? 'gain' : pts < 0 ? 'spend' : 'info')
    };

    s.transactions.unshift(tx);
    save();

    if (window.TrackerApp.AudioFX && !opts.silent) {
      if (opts.sound) {
        window.TrackerApp.AudioFX.play(opts.sound);
      } else if (tx.type === 'penalty') {
        window.TrackerApp.AudioFX.play('penalty');
      } else if (pts > 0) {
        window.TrackerApp.AudioFX.play('gain');
      } else if (pts < 0) {
        window.TrackerApp.AudioFX.play('spend');
      }
    }
    return tx;
  }

  function deleteTransaction(txId, revertBalance) {
    const s = getState();
    const idx = s.transactions.findIndex((t) => t.id === txId);
    if (idx === -1) return null;
    const tx = s.transactions[idx];
    if (revertBalance) {
      s.balance = C.round2(s.balance - tx.points);
    }
    s.transactions.splice(idx, 1);
    save();
    return tx;
  }

  function undoLastTransaction() {
    const s = getState();
    if (!s.transactions || !s.transactions.length) return null;
    const tx = s.transactions[0];
    s.balance = C.round2(s.balance - tx.points);
    s.transactions.shift();
    save();
    return tx;
  }

  function getTodaySummary() {
    const s = getState();
    const today = C.todayISO();
    let gain = 0;
    let spend = 0;
    s.transactions.forEach((t) => {
      if (t.dateStr === today) {
        if (t.points > 0) gain += t.points;
        else if (t.points < 0) spend += Math.abs(t.points);
      }
    });
    return {
      gain: C.round2(gain),
      spend: C.round2(spend),
      net: C.round2(gain - spend)
    };
  }

  function exportJSON() {
    const s = getState();
    const blob = new Blob([JSON.stringify(s, null, 2)], { type: 'application/json' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = `gorevli-yedek-${C.todayISO()}.json`;
    document.body.appendChild(a);
    a.click();
    document.body.removeChild(a);
    setTimeout(() => URL.revokeObjectURL(url), 1000);
  }

  function importJSON(jsonText) {
    const parsed = JSON.parse(jsonText);
    if (!parsed || typeof parsed !== 'object' || typeof parsed.balance !== 'number') {
      throw new Error('Geçersiz yedek dosyası formatı.');
    }
    const defaults = C.createInitialState();
    state = deepMergeDefaults(parsed, defaults);
    if (parsed.pcGames && Array.isArray(parsed.pcGames.games)) {
      state.pcGames.games = parsed.pcGames.games;
    }
    migrateState(state, parsed);
    save();
    return state;
  }

  function resetAll() {
    state = C.createInitialState();
    save();
    return state;
  }

  return {
    load,
    save,
    getState,
    subscribe,
    addTransaction,
    deleteTransaction,
    undoLastTransaction,
    getTodaySummary,
    exportJSON,
    importJSON,
    resetAll
  };
})();
