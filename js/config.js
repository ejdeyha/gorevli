window.TrackerApp = window.TrackerApp || {};

window.TrackerApp.Config = (function () {
  const STORAGE_KEY = 'gorevli_tracker_state_v1';

  const MODULE_LABELS = {
    mobileGames: 'Mobil Oyun',
    pcGames: 'PC Oyun',
    miniSeries: 'Mini Dizi',
    netflix: 'Netflix',
    prime: 'Prime Video',
    hbo: 'Disney+',
    study: 'Ders',
    duolingo: 'Duolingo',
    videoCreator: 'Video Üretimi',
    youtubeWatch: 'YouTube İzleme',
    market: 'Market & Envanter',
    system: 'Sistem'
  };

  const DEFAULT_SETTINGS = {
    soundEnabled: true,
    // Mobil Oyun (1 dk = 1 P => 60 dk = 60 P; Liste dışı 4x => 60 dk = 240 P)
    mobileInitialGames: 152,
    mobileMaxActive: 15,
    mobileActiveHourlyCost: 60,
    mobileOffListHourlyCost: 240,
    mobileFinishMode: 'cumulative', // 'cumulative' (sıra × base) | 'fixed'
    mobileFinishBasePoints: 100,
    // PC Oyun (1 dk = 1 P => 60 dk = 60 P)
    pcCasualHourlyCost: 60,
    // Mini Dizi
    miniSeriesPerEpisode: 2,
    miniSeriesFinishBonus: 50,
    // Streaming (Netflix, Prime, Disney+) (1 dk = 1 P => 60 dk = 60 P)
    streamingHourlyPoints: 60,
    streamingEpisodePoints: 5,
    streamingSeasonMultiplier: 10,
    streamingFinishMultiplier: 25,
    // Ders
    studyHourlyRate: 20,
    // Video Üretimi (1 dk = 1 P => 60 dk = 60 P)
    videoWorkHourlyPoints: 60,
    videoStatsViewsStep: 100,
    videoStatsViewsPoints: 1,
    videoStatsLikesStep: 10,
    videoStatsLikesPoints: 1,
    videoStatsCommentPoints: 2,
    videoStatsSubPoints: 5,
    // YouTube & Eğlence İzleme (1 dk = 1 P => 60 dk = 60 P)
    youtubeWatchHourlyCost: 60,
    // Duolingo
    duolingoLessonPoints: 10,
    duolingoDailyQuestPoints: 5,
    duolingoUnitMultiplier: 100,
    duolingoMonthlyBonus: 500
  };

  const SYSTEM_TICKETS = [
    {
      id: 'ticket_mobile_1x',
      name: '60 Dk Mobil Oyun Hakkı (Liste İçi - 1x)',
      icon: '📱',
      inventoryKey: 'mobile1x',
      categoryModule: 'mobileGames',
      minutes: 60,
      priceSettingKey: 'mobileActiveHourlyCost',
      defaultPrice: 60,
      badge: '1x • 1 P/dk'
    },
    {
      id: 'ticket_mobile_4x',
      name: '60 Dk Mobil Oyun Hakkı (Liste Dışı - 4x)',
      icon: '🔥',
      inventoryKey: 'mobile4x',
      categoryModule: 'mobileGames',
      minutes: 60,
      priceSettingKey: 'mobileOffListHourlyCost',
      defaultPrice: 240,
      badge: '4x • 4 P/dk'
    },
    {
      id: 'ticket_pc_casual',
      name: '60 Dk PC Keyfi Oyun Hakkı',
      icon: '🖥️',
      inventoryKey: 'pcCasual',
      categoryModule: 'pcGames',
      minutes: 60,
      priceSettingKey: 'pcCasualHourlyCost',
      defaultPrice: 60,
      badge: 'PC • 1 P/dk'
    },
    {
      id: 'ticket_entertainment',
      name: '60 Dk Eğlence İçeriği Tüketme Hakkı (YouTube, Dizi & Mini)',
      icon: '🍿',
      inventoryKey: 'entertainmentWatch',
      categoryModule: 'youtubeWatch',
      minutes: 60,
      priceSettingKey: 'youtubeWatchHourlyCost',
      defaultPrice: 60,
      badge: 'Eğlence • 1 P/dk'
    }
  ];

  const STREAMING_PLATFORMS = {
    netflix: { id: 'netflix', name: 'Netflix', icon: '🔴', accent: '#ff2e63' },
    prime: { id: 'prime', name: 'Prime Video', icon: '🔵', accent: '#38bdf8' },
    hbo: { id: 'hbo', name: 'Disney+', icon: '✨', accent: '#38bdf8' }
  };

  function createInitialState() {
    return {
      version: 1,
      inventoryUnit: 'minutes',
      entertainmentUnified: true,
      pricingV2Migrated: true,
      lastWeekKey: getCurrentWeekInfo().weekKey,
      balance: 0,
      settings: Object.assign({}, DEFAULT_SETTINGS),
      inventory: {
        mobile1x: 0,
        mobile4x: 0,
        pcCasual: 0,
        entertainmentWatch: 0
      },
      transactions: [],
      mobileGames: {
        active: [],
        completed: [],
        stats: {
          activeHours: 0,
          offListHours: 0,
          earnedPoints: 0,
          spentPoints: 0
        }
      },
      pcGames: {
        games: [
          {
            id: 'pc_valorant',
            name: 'Valorant',
            category: 'casual',
            hourlyCost: null, // null => uses settings.pcCasualHourlyCost
            totalHours: 0,
            spentPoints: 0,
            notes: '',
            contentStatus: 'Beklemede',
            tasks: []
          },
          {
            id: 'pc_idle_bouncer',
            name: 'Idle Bouncer',
            category: 'casual',
            hourlyCost: null,
            totalHours: 0,
            spentPoints: 0,
            notes: '',
            contentStatus: 'Beklemede',
            tasks: []
          }
        ]
      },
      miniSeries: {
        items: [],
        stats: {
          totalEpisodes: 0,
          completedCount: 0,
          watchHours: 0,
          earnedPoints: 0,
          spentPoints: 0
        }
      },
      streaming: {
        netflix: { items: [], stats: { hours: 0, episodes: 0, seasons: 0, finishedShows: 0, earnedPoints: 0, spentPoints: 0 } },
        prime: { items: [], stats: { hours: 0, episodes: 0, seasons: 0, finishedShows: 0, earnedPoints: 0, spentPoints: 0 } },
        hbo: { items: [], stats: { hours: 0, episodes: 0, seasons: 0, finishedShows: 0, earnedPoints: 0, spentPoints: 0 } }
      },
      study: {
        courses: [],
        tasks: [],
        sessions: [],
        stats: {
          completedTasks: 0,
          missedTasks: 0,
          totalHours: 0,
          earnedPoints: 0,
          penaltyPoints: 0,
          streak: 0,
          lastStudyDate: null
        }
      },
      videoCreator: {
        channels: [],
        videos: [],
        workLogs: [],
        stats: {
          shootHours: 0,
          editHours: 0,
          montageHours: 0,
          workPoints: 0,
          statsPoints: 0
        }
      },
      youtubeWatch: {
        logs: [],
        stats: {
          totalHours: 0,
          spentPoints: 0
        }
      },
      duolingo: {
        languages: ['İngilizce'],
        activeLanguage: 'İngilizce',
        logs: [],
        stats: {
          lessons: 0,
          dailyQuests: 0,
          units: 0,
          monthlyGoals: 0,
          lastStreakEntered: 0,
          earnedPoints: 0
        }
      },
      market: {
        customRewards: [],
        purchases: [],
        totalSpent: 0
      }
    };
  }

  // Utilities
  function round2(n) {
    return Math.round((Number(n) || 0) * 100) / 100;
  }

  function formatPoints(n, withSign) {
    const val = round2(n);
    const formatted = Number.isInteger(val) ? val.toLocaleString('tr-TR') : val.toLocaleString('tr-TR', { minimumFractionDigits: 1, maximumFractionDigits: 2 });
    if (withSign) {
      if (val > 0) return '+' + formatted + ' P';
      return formatted + ' P';
    }
    return formatted + ' P';
  }

  function formatHours(h) {
    const val = round2(h);
    return (Number.isInteger(val) ? val : val.toFixed(2).replace(/\.?0+$/, '')) + ' sa';
  }

  function formatMinutes(m) {
    const val = Math.max(0, Math.round(Number(m) || 0));
    return val.toLocaleString('tr-TR') + ' dk';
  }

  function hoursToMinutes(h) {
    return Math.max(0, Math.round((Number(h) || 0) * 60));
  }

  function parseTotalMinutes(hoursVal, minsVal) {
    const h = parseFloat(hoursVal) || 0;
    const m = parseFloat(minsVal) || 0;
    return Math.max(0, Math.round(h * 60 + m));
  }

  function getCurrentWeekInfo(nowDate) {
    const d = nowDate ? new Date(nowDate) : new Date();
    const day = d.getDay(); // 0=Sun, 1=Mon, ..., 6=Sat
    const diffToMon = (day === 0 ? -6 : 1 - day);
    const monday = new Date(d.getFullYear(), d.getMonth(), d.getDate() + diffToMon, 0, 0, 0, 0);
    const sunday = new Date(monday.getFullYear(), monday.getMonth(), monday.getDate() + 6, 23, 59, 59, 999);

    const y = monday.getFullYear();
    const m = String(monday.getMonth() + 1).padStart(2, '0');
    const dd = String(monday.getDate()).padStart(2, '0');
    const weekKey = `${y}-${m}-${dd}`;

    const msLeft = Math.max(0, sunday.getTime() - d.getTime());
    const daysLeft = Math.floor(msLeft / 86400000);
    const hoursLeft = Math.floor((msLeft % 86400000) / 3600000);
    const minsLeft = Math.floor((msLeft % 3600000) / 60000);

    return {
      weekKey,
      startMs: monday.getTime(),
      endMs: sunday.getTime(),
      startStr: formatDateTR(monday),
      endStr: formatDateTR(sunday),
      remainingText: daysLeft > 0 ? `${daysLeft} gün ${hoursLeft} sa` : `${hoursLeft} sa ${minsLeft} dk`
    };
  }

  function todayISO() {
    const d = new Date();
    const y = d.getFullYear();
    const m = String(d.getMonth() + 1).padStart(2, '0');
    const day = String(d.getDate()).padStart(2, '0');
    return `${y}-${m}-${day}`;
  }

  function formatDateTR(input) {
    if (!input) return '-';
    if (typeof input === 'string' && /^\d{4}-\d{2}-\d{2}/.test(input)) {
      const parts = input.slice(0, 10).split('-');
      return `${parts[2]}.${parts[1]}.${parts[0]}`;
    }
    const d = new Date(input);
    if (isNaN(d.getTime())) return '-';
    const dd = String(d.getDate()).padStart(2, '0');
    const mm = String(d.getMonth() + 1).padStart(2, '0');
    const yyyy = d.getFullYear();
    return `${dd}.${mm}.${yyyy}`;
  }

  function formatDateTimeTR(ts) {
    if (!ts) return '-';
    const d = new Date(ts);
    if (isNaN(d.getTime())) return '-';
    const dd = String(d.getDate()).padStart(2, '0');
    const mm = String(d.getMonth() + 1).padStart(2, '0');
    const yyyy = d.getFullYear();
    const hh = String(d.getHours()).padStart(2, '0');
    const min = String(d.getMinutes()).padStart(2, '0');
    return `${dd}.${mm}.${yyyy} ${hh}:${min}`;
  }

  function parseHoursMinutes(hoursVal, minsVal) {
    const h = parseFloat(hoursVal) || 0;
    const m = parseFloat(minsVal) || 0;
    return round2(Math.max(0, h + m / 60));
  }

  function uid(prefix) {
    return (prefix || 'id') + '_' + Date.now().toString(36) + '_' + Math.random().toString(36).slice(2, 7);
  }

  function escapeHtml(str) {
    return String(str == null ? '' : str)
      .replace(/&/g, '&amp;')
      .replace(/</g, '&lt;')
      .replace(/>/g, '&gt;')
      .replace(/"/g, '&quot;')
      .replace(/'/g, '&#39;');
  }

  return {
    STORAGE_KEY,
    MODULE_LABELS,
    DEFAULT_SETTINGS,
    SYSTEM_TICKETS,
    STREAMING_PLATFORMS,
    createInitialState,
    round2,
    formatPoints,
    formatHours,
    formatMinutes,
    hoursToMinutes,
    parseTotalMinutes,
    getCurrentWeekInfo,
    todayISO,
    formatDateTR,
    formatDateTimeTR,
    parseHoursMinutes,
    uid,
    escapeHtml
  };
})();
