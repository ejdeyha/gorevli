window.TrackerApp = window.TrackerApp || {};
window.TrackerApp.Modules = window.TrackerApp.Modules || {};

window.TrackerApp.Modules.videoCreator = (function () {
  const C = window.TrackerApp.Config;
  const S = window.TrackerApp.Storage;
  const UI = window.TrackerApp.UI;

  let selectedChannelId = 'all';

  function extractYouTubeId(url) {
    if (!url || typeof url !== 'string') return null;
    const trimmed = url.trim();
    const patterns = [
      /(?:youtube\.com\/watch\?(?:.*&)?v=)([a-zA-Z0-9_-]{11})/,
      /(?:youtu\.be\/)([a-zA-Z0-9_-]{11})/,
      /(?:youtube\.com\/shorts\/)([a-zA-Z0-9_-]{11})/,
      /(?:youtube\.com\/embed\/)([a-zA-Z0-9_-]{11})/,
      /(?:m\.youtube\.com\/watch\?(?:.*&)?v=)([a-zA-Z0-9_-]{11})/
    ];
    for (let i = 0; i < patterns.length; i++) {
      const m = trimmed.match(patterns[i]);
      if (m && m[1]) return m[1];
    }
    if (/^[a-zA-Z0-9_-]{11}$/.test(trimmed)) return trimmed;
    return null;
  }

  function renderThumbnailHtml(videoId, altText) {
    if (!videoId) {
      return `
        <div class="video-thumb-placeholder">
          <div class="ph-icon">🎬</div>
          <span>YouTube linki eklenmedi</span>
        </div>
      `;
    }
    const maxUrl = `https://img.youtube.com/vi/${videoId}/maxresdefault.jpg`;
    const hqUrl = `https://img.youtube.com/vi/${videoId}/hqdefault.jpg`;
    return `<img src="${maxUrl}" data-fallback="${hqUrl}" alt="${C.escapeHtml(altText || 'Video')}" class="yt-auto-thumb">`;
  }

  function attachThumbnailFallbacks(rootEl) {
    if (!rootEl) return;
    rootEl.querySelectorAll('img.yt-auto-thumb').forEach((img) => {
      const fallback = img.dataset.fallback;
      function switchToFallback() {
        if (img.dataset.fellBack) return;
        img.dataset.fellBack = '1';
        img.src = fallback;
      }
      img.addEventListener('error', switchToFallback);
      img.addEventListener('load', () => {
        if (img.naturalWidth > 0 && img.naturalWidth <= 120) {
          switchToFallback();
        }
      });
      if (img.complete && img.naturalWidth > 0 && img.naturalWidth <= 120) {
        switchToFallback();
      }
    });
  }

  function calcWeek1Points(metrics) {
    const set = S.getState().settings;
    const views = Math.max(0, Number(metrics.views) || 0);
    const likes = Math.max(0, Number(metrics.likes) || 0);
    const comments = Math.max(0, Number(metrics.comments) || 0);
    const subs = Math.max(0, Number(metrics.subscribers) || 0);

    const vStep = Math.max(1, Number(set.videoStatsViewsStep) || 100);
    const vPts = Number(set.videoStatsViewsPoints) || 1;
    const lStep = Math.max(1, Number(set.videoStatsLikesStep) || 10);
    const lPts = Number(set.videoStatsLikesPoints) || 1;
    const cPts = Number(set.videoStatsCommentPoints) || 2;
    const sPts = Number(set.videoStatsSubPoints) || 5;

    const total =
      Math.floor(views / vStep) * vPts +
      Math.floor(likes / lStep) * lPts +
      comments * cPts +
      subs * sPts;

    return C.round2(total);
  }

  function getDaysSincePublish(publishDate) {
    if (!publishDate) return null;
    const pub = new Date(publishDate + 'T00:00:00');
    const now = new Date(C.todayISO() + 'T00:00:00');
    if (isNaN(pub.getTime())) return null;
    return Math.floor((now - pub) / 86400000);
  }

  function logWork(opts) {
    // opts: { videoId, workType ('Çekim'|'Edit'|'Kurgu'), hours, note, silent }
    const state = S.getState();
    const h = C.round2(opts.hours);
    if (h <= 0) return { ok: false };

    const rate = Number(state.settings.videoWorkHourlyPoints) || 5;
    const pts = -C.round2(h * rate);
    const type = opts.workType || 'Edit';

    if (type === 'Çekim') state.videoCreator.stats.shootHours = C.round2(state.videoCreator.stats.shootHours + h);
    else if (type === 'Kurgu') state.videoCreator.stats.montageHours = C.round2(state.videoCreator.stats.montageHours + h);
    else state.videoCreator.stats.editHours = C.round2(state.videoCreator.stats.editHours + h);

    state.videoCreator.stats.workPoints = C.round2(state.videoCreator.stats.workPoints + pts);

    let videoTitle = 'Genel Video Üretimi';
    if (opts.videoId) {
      const v = state.videoCreator.videos.find((x) => x.id === opts.videoId);
      if (v) {
        v.workHours = C.round2((v.workHours || 0) + h);
        videoTitle = v.title;
      }
    }

    state.videoCreator.workLogs.unshift({
      id: C.uid('vw'),
      videoId: opts.videoId || null,
      videoTitle,
      workType: type,
      hours: h,
      points: pts,
      note: opts.note || '',
      dateStr: C.todayISO(),
      createdAt: Date.now()
    });

    S.addTransaction({
      module: 'videoCreator',
      description: `Video ${type} Süresi [${videoTitle}]: ${C.formatHours(h)}`,
      points: pts,
      type: 'spend',
      silent: opts.silent
    });

    return { ok: true, pointsDelta: pts };
  }

  function openChannelsModal() {
    const state = S.getState();
    function renderBody(bodyEl) {
      const channels = state.videoCreator.channels;
      bodyEl.innerHTML = `
        <div class="form-row mb-3">
          <div class="form-group">
            <label>Kanal Adı *</label>
            <input type="text" id="vc-ch-name" placeholder="Örn: Ana Oyun Kanalım">
          </div>
          <div class="form-group" style="max-width:90px;">
            <label>Renk</label>
            <input type="color" id="vc-ch-color" value="#00f3ff">
          </div>
        </div>
        <button class="btn btn-primary btn-sm mb-4" id="vc-ch-add">+ Kanal Ekle</button>
        <div class="checklist">
          ${channels.length ? channels.map((ch) => `
            <div class="check-item">
              <div class="flex items-center gap-2">
                <span style="width:12px;height:12px;border-radius:50%;background:${ch.color};display:inline-block;"></span>
                <strong>${C.escapeHtml(ch.name)}</strong>
              </div>
              <button class="btn btn-danger btn-xs" data-del-ch="${ch.id}">Sil</button>
            </div>
          `).join('') : '<div class="help-text">Henüz YouTube kanalı eklenmedi.</div>'}
        </div>
      `;

      bodyEl.querySelector('#vc-ch-add').onclick = () => {
        const name = bodyEl.querySelector('#vc-ch-name').value.trim();
        const color = bodyEl.querySelector('#vc-ch-color').value || '#00f3ff';
        if (!name) { UI.toast('Kanal adı girin.', 'danger'); return; }
        state.videoCreator.channels.push({ id: C.uid('ch'), name, color });
        S.save();
        renderBody(bodyEl);
        window.TrackerApp.App.refresh();
      };
      bodyEl.querySelectorAll('[data-del-ch]').forEach((b) => {
        b.onclick = () => {
          state.videoCreator.channels = state.videoCreator.channels.filter((x) => x.id !== b.dataset.delCh);
          if (selectedChannelId === b.dataset.delCh) selectedChannelId = 'all';
          S.save();
          renderBody(bodyEl);
          window.TrackerApp.App.refresh();
        };
      });
    }

    UI.openModal({
      title: 'YouTube Kanallarını Yönet',
      bodyHtml: '',
      onOpen: ({ bodyEl }) => renderBody(bodyEl),
      buttons: [{ label: 'Kapat', cls: 'btn btn-primary' }]
    });
  }

  function openAddEditVideoModal(video) {
    const state = S.getState();
    const channels = state.videoCreator.channels;

    UI.openModal({
      title: video ? 'Videoyu Düzenle' : 'Yeni Video Projesi Ekle',
      bodyHtml: `
        <div class="form-group">
          <label>Video Başlığı *</label>
          <input type="text" id="vc-v-title" value="${C.escapeHtml(video ? video.title : '')}" placeholder="Örn: Valorant Yeni Sezon İnceleme...">
        </div>
        <div class="form-row">
          <div class="form-group">
            <label>YouTube Kanalı</label>
            <select id="vc-v-ch">
              <option value="">Genel / Kanal Seçilmedi</option>
              ${channels.map((ch) => `<option value="${ch.id}" ${video && video.channelId === ch.id ? 'selected' : ''}>${C.escapeHtml(ch.name)}</option>`).join('')}
            </select>
          </div>
          <div class="form-group">
            <label>Durum</label>
            <select id="vc-v-status">
              <option value="Planlama" ${!video || video.status === 'Planlama' ? 'selected' : ''}>Planlama</option>
              <option value="Çekimde" ${video && video.status === 'Çekimde' ? 'selected' : ''}>Çekimde</option>
              <option value="Edit" ${video && video.status === 'Edit' ? 'selected' : ''}>Edit / Kurgu</option>
              <option value="Yayınlandı" ${video && video.status === 'Yayınlandı' ? 'selected' : ''}>Yayınlandı</option>
            </select>
          </div>
          <div class="form-group">
            <label>Yayın Tarihi</label>
            <input type="date" id="vc-v-date" value="${video && video.publishDate ? video.publishDate : C.todayISO()}">
          </div>
        </div>
        <div class="form-group">
          <label>YouTube Video Linki (Otomatik Thumbnail Çeker)</label>
          <input type="url" id="vc-v-url" value="${C.escapeHtml(video ? video.youtubeUrl : '')}" placeholder="https://www.youtube.com/watch?v=... veya https://youtu.be/...">
        </div>
        <div id="vc-v-thumb-preview" class="video-thumb-wrap" style="max-height:190px;"></div>
      `,
      onOpen: ({ bodyEl }) => {
        const urlEl = bodyEl.querySelector('#vc-v-url');
        const thumbEl = bodyEl.querySelector('#vc-v-thumb-preview');
        function refreshThumb() {
          const vid = extractYouTubeId(urlEl.value);
          thumbEl.innerHTML = renderThumbnailHtml(vid, 'Önizleme');
          attachThumbnailFallbacks(thumbEl);
        }
        urlEl.oninput = refreshThumb;
        refreshThumb();
      },
      buttons: [
        { label: 'İptal', cls: 'btn' },
        {
          label: video ? 'Kaydet' : 'Video Ekle',
          cls: 'btn btn-primary',
          onClick: ({ bodyEl }) => {
            const title = bodyEl.querySelector('#vc-v-title').value.trim();
            if (!title) { UI.toast('Video başlığı girin.', 'danger'); return false; }
            const channelId = bodyEl.querySelector('#vc-v-ch').value || null;
            const status = bodyEl.querySelector('#vc-v-status').value;
            const publishDate = bodyEl.querySelector('#vc-v-date').value || null;
            const youtubeUrl = bodyEl.querySelector('#vc-v-url').value.trim();
            const videoId = extractYouTubeId(youtubeUrl);

            if (video) {
              video.title = title;
              video.channelId = channelId;
              video.status = status;
              video.publishDate = publishDate;
              video.youtubeUrl = youtubeUrl;
              video.youtubeId = videoId;
            } else {
              state.videoCreator.videos.unshift({
                id: C.uid('vid'),
                title,
                channelId,
                status,
                publishDate,
                youtubeUrl,
                youtubeId: videoId,
                workHours: 0,
                snapshots: [],
                week1AwardedPoints: 0,
                week1Awarded: false,
                createdAt: Date.now()
              });
            }
            S.save();
            UI.toast(video ? 'Video güncellendi.' : 'Video projesi eklendi.', 'success');
            window.TrackerApp.App.refresh();
          }
        }
      ]
    });
  }

  function openWorkLogModal(preselectedVideoId) {
    const state = S.getState();
    const rate = Number(state.settings.videoWorkHourlyPoints) || 5;
    const videos = state.videoCreator.videos;

    UI.openModal({
      title: 'Video Üretim Süresi Gir (Dakika)',
      bodyHtml: `
        <div class="form-row">
          <div class="form-group">
            <label>Video Projesi</label>
            <select id="vw-vid">
              <option value="">Genel Üretim Emeği</option>
              ${videos.map((v) => `<option value="${v.id}" ${v.id === preselectedVideoId ? 'selected' : ''}>${C.escapeHtml(v.title)}</option>`).join('')}
            </select>
          </div>
          <div class="form-group">
            <label>İş Türü</label>
            <select id="vw-type">
              <option value="Çekim">Çekim</option>
              <option value="Edit" selected>Edit</option>
              <option value="Kurgu">Kurgu</option>
            </select>
          </div>
        </div>
        <div class="form-group">
          <label>Süre (Dakika) *</label>
          <input type="number" id="vw-mins" value="30" min="1" step="1" placeholder="Örn: 45">
        </div>
        <div id="vw-preview" class="preview-box danger"></div>
      `,
      onOpen: ({ bodyEl }) => {
        const mEl = bodyEl.querySelector('#vw-mins');
        const prev = bodyEl.querySelector('#vw-preview');
        function upd() {
          const mins = Math.max(0, Math.round(parseFloat(mEl.value) || 0));
          const cost = C.round2((mins / 60) * rate);
          prev.innerHTML = `<span>${C.formatMinutes(mins)} (-${C.round2(rate / 60)} P/dk)</span><strong class="text-red">-${C.formatPoints(cost)}</strong>`;
        }
        mEl.oninput = upd;
        upd();
        UI.focusMinuteInput(mEl);
      },
      buttons: [
        { label: 'İptal', cls: 'btn' },
        {
          label: 'Süreyi Kaydet',
          cls: 'btn btn-danger',
          onClick: ({ bodyEl }) => {
            const mins = Math.max(0, Math.round(parseFloat(bodyEl.querySelector('#vw-mins').value) || 0));
            if (mins <= 0) { UI.toast('Geçerli bir dakika girin.', 'danger'); return false; }
            const res = logWork({
              videoId: bodyEl.querySelector('#vw-vid').value || null,
              workType: bodyEl.querySelector('#vw-type').value,
              hours: C.round2(mins / 60)
            });
            if (res.ok) {
              UI.toast(`Video üretim süresi işlendi (${C.formatPoints(res.pointsDelta, true)})`, 'warning');
              window.TrackerApp.App.refresh();
            }
          }
        }
      ]
    });
  }

  function openSnapshotModal(videoId, defaultPeriod) {
    const state = S.getState();
    const video = state.videoCreator.videos.find((v) => v.id === videoId);
    if (!video) return;

    const existingWeek1 = video.snapshots.find((s) => s.period === '1. Hafta');
    const prefill = (defaultPeriod === '1. Hafta' && existingWeek1) ? existingWeek1 : {};

    UI.openModal({
      title: `YouTube Studio Verisi Gir — ${video.title}`,
      large: true,
      bodyHtml: `
        <div class="form-row">
          <div class="form-group">
            <label>Veri Dönemi</label>
            <select id="vs-period">
              <option value="24. Saat" ${defaultPeriod === '24. Saat' ? 'selected' : ''}>24. Saat (Analiz — 0 P)</option>
              <option value="1. Hafta" ${!defaultPeriod || defaultPeriod === '1. Hafta' ? 'selected' : ''}>1. Hafta (Puan Kazandırır ⭐)</option>
              <option value="1. Ay" ${defaultPeriod === '1. Ay' ? 'selected' : ''}>1. Ay (Analiz — 0 P)</option>
              <option value="Güncel" ${defaultPeriod === 'Güncel' ? 'selected' : ''}>Güncel (Analiz — 0 P)</option>
            </select>
          </div>
          <div class="form-group">
            <label>Kayıt Tarihi</label>
            <input type="date" id="vs-date" value="${prefill.dateStr || C.todayISO()}">
          </div>
        </div>
        <div class="form-row">
          <div class="form-group"><label>1. İzlenme (Views)</label><input type="number" id="vs-views" value="${prefill.views || 0}" min="0"></div>
          <div class="form-group"><label>2. Gösterim (Impressions)</label><input type="number" id="vs-imp" value="${prefill.impressions || 0}" min="0"></div>
          <div class="form-group"><label>3. Tıklama Oranı / TO (%)</label><input type="number" id="vs-ctr" value="${prefill.ctr || 0}" min="0" step="0.1"></div>
        </div>
        <div class="form-row">
          <div class="form-group"><label>4. Ort. Görüntüleme Süresi (dk:sn)</label><input type="text" id="vs-avgdur" value="${C.escapeHtml(prefill.avgDuration || '0:00')}" placeholder="Örn: 4:32"></div>
          <div class="form-group"><label>5. Ort. İzlenme Yüzdesi (%)</label><input type="number" id="vs-avgpct" value="${prefill.avgPct || 0}" min="0" max="100" step="0.1"></div>
          <div class="form-group"><label>6. Toplam İzlenme Süresi (Saat)</label><input type="number" id="vs-watchh" value="${prefill.watchHours || 0}" min="0" step="0.1"></div>
        </div>
        <div class="form-row">
          <div class="form-group"><label>7. Beğeni (Likes)</label><input type="number" id="vs-likes" value="${prefill.likes || 0}" min="0"></div>
          <div class="form-group"><label>8. Yorum (Comments)</label><input type="number" id="vs-comments" value="${prefill.comments || 0}" min="0"></div>
          <div class="form-group"><label>9. Yeni Abone (Subscribers)</label><input type="number" id="vs-subs" value="${prefill.subscribers || 0}" min="0"></div>
          <div class="form-group"><label>10. Tahmini Gelir (Opsiyonel)</label><input type="text" id="vs-rev" value="${C.escapeHtml(prefill.revenue || '')}" placeholder="Örn: 120 TL"></div>
        </div>
        <div id="vs-preview" class="preview-box success"></div>
      `,
      onOpen: ({ bodyEl }) => {
        const periodEl = bodyEl.querySelector('#vs-period');
        const inputs = ['#vs-views', '#vs-likes', '#vs-comments', '#vs-subs'].map((id) => bodyEl.querySelector(id));
        const prev = bodyEl.querySelector('#vs-preview');

        function upd() {
          const period = periodEl.value;
          const pts = calcWeek1Points({
            views: bodyEl.querySelector('#vs-views').value,
            likes: bodyEl.querySelector('#vs-likes').value,
            comments: bodyEl.querySelector('#vs-comments').value,
            subscribers: bodyEl.querySelector('#vs-subs').value
          });
          if (period === '1. Hafta') {
            const oldPts = video.week1Awarded ? (video.week1AwardedPoints || 0) : 0;
            const delta = C.round2(pts - oldPts);
            prev.className = 'preview-box success';
            prev.innerHTML = video.week1Awarded
              ? `<span>1. Hafta Güncellemesi — Yeni Toplam: <strong>${C.formatPoints(pts)}</strong> (Önceki: ${C.formatPoints(oldPts)})</span><strong class="${delta >= 0 ? 'text-green' : 'text-red'}">Fark: ${C.formatPoints(delta, true)}</strong>`
              : `<span>1. Hafta Performans Puanı (Tek Seferlik)</span><strong class="text-green">+${C.formatPoints(pts)}</strong>`;
          } else {
            prev.className = 'preview-box';
            prev.innerHTML = `<span>${period} kaydı yalnızca analiz ve gelişim tablosu içindir.</span><strong class="text-cyan">0 P</strong>`;
          }
        }
        periodEl.onchange = upd;
        inputs.forEach((el) => { el.oninput = upd; });
        upd();
      },
      buttons: [
        { label: 'İptal', cls: 'btn' },
        {
          label: 'Veriyi Kaydet',
          cls: 'btn btn-success',
          onClick: ({ bodyEl }) => {
            const period = bodyEl.querySelector('#vs-period').value;
            const snap = {
              id: C.uid('snap'),
              period,
              dateStr: bodyEl.querySelector('#vs-date').value || C.todayISO(),
              views: Math.max(0, parseInt(bodyEl.querySelector('#vs-views').value, 10) || 0),
              impressions: Math.max(0, parseInt(bodyEl.querySelector('#vs-imp').value, 10) || 0),
              ctr: parseFloat(bodyEl.querySelector('#vs-ctr').value) || 0,
              avgDuration: bodyEl.querySelector('#vs-avgdur').value.trim() || '0:00',
              avgPct: parseFloat(bodyEl.querySelector('#vs-avgpct').value) || 0,
              watchHours: parseFloat(bodyEl.querySelector('#vs-watchh').value) || 0,
              likes: Math.max(0, parseInt(bodyEl.querySelector('#vs-likes').value, 10) || 0),
              comments: Math.max(0, parseInt(bodyEl.querySelector('#vs-comments').value, 10) || 0),
              subscribers: Math.max(0, parseInt(bodyEl.querySelector('#vs-subs').value, 10) || 0),
              revenue: bodyEl.querySelector('#vs-rev').value.trim(),
              savedAt: Date.now()
            };

            // Replace if same period exists, else append
            const idx = video.snapshots.findIndex((s) => s.period === period);
            if (idx >= 0) video.snapshots[idx] = snap;
            else video.snapshots.push(snap);

            if (period === '1. Hafta') {
              const newPts = calcWeek1Points(snap);
              const oldPts = video.week1Awarded ? (video.week1AwardedPoints || 0) : 0;
              const delta = C.round2(newPts - oldPts);
              video.week1Awarded = true;
              video.week1AwardedPoints = newPts;
              state.videoCreator.stats.statsPoints = C.round2(state.videoCreator.stats.statsPoints + delta);

              if (delta !== 0) {
                S.addTransaction({
                  module: 'videoCreator',
                  description: `1. Hafta Video İstatistiği: ${video.title} (${snap.views} izlenme, ${snap.subscribers} abone)`,
                  points: delta,
                  type: delta > 0 ? 'gain' : 'spend',
                  sound: delta > 0 ? 'complete' : 'spend'
                });
              } else {
                S.save();
              }
              UI.toast(`1. Hafta verisi kaydedildi! (${C.formatPoints(delta, true)})`, 'success');
            } else {
              S.save();
              UI.toast(`${period} analiz verisi kaydedildi.`, 'success');
            }
            window.TrackerApp.App.refresh();
          }
        }
      ]
    });
  }

  function openVideoDetailModal(videoId) {
    const state = S.getState();
    const video = state.videoCreator.videos.find((v) => v.id === videoId);
    if (!video) return;

    const snaps = video.snapshots || [];
    UI.openModal({
      title: `Dönemler Arası Gelişim — ${video.title}`,
      large: true,
      bodyHtml: `
        ${snaps.length ? `
          <div class="table-wrap">
            <table>
              <thead>
                <tr>
                  <th>Dönem</th>
                  <th>Tarih</th>
                  <th>İzlenme</th>
                  <th>Gösterim</th>
                  <th>TO (%)</th>
                  <th>Ort. Süre</th>
                  <th>Ort. %</th>
                  <th>İzl. Saati</th>
                  <th>Beğeni</th>
                  <th>Yorum</th>
                  <th>Abone</th>
                  <th>Gelir</th>
                </tr>
              </thead>
              <tbody>
                ${snaps.map((s) => `
                  <tr>
                    <td><span class="badge ${s.period === '1. Hafta' ? 'badge-amber' : 'badge-cyan'}">${C.escapeHtml(s.period)}</span></td>
                    <td>${C.formatDateTR(s.dateStr)}</td>
                    <td><strong>${s.views.toLocaleString('tr-TR')}</strong></td>
                    <td>${s.impressions.toLocaleString('tr-TR')}</td>
                    <td>%${s.ctr}</td>
                    <td>${C.escapeHtml(s.avgDuration)}</td>
                    <td>%${s.avgPct}</td>
                    <td>${s.watchHours} sa</td>
                    <td>${s.likes}</td>
                    <td>${s.comments}</td>
                    <td class="text-green">+${s.subscribers}</td>
                    <td>${C.escapeHtml(s.revenue || '-')}</td>
                  </tr>
                `).join('')}
              </tbody>
            </table>
          </div>
        ` : `<div class="empty-state"><p>Bu video için henüz dönem verisi girilmedi.</p></div>`}
      `,
      buttons: [
        {
          label: '+ Yeni Dönem Verisi Gir',
          cls: 'btn btn-success',
          onClick: () => {
            UI.closeModal();
            openSnapshotModal(video.id, '1. Hafta');
            return false;
          }
        },
        { label: 'Kapat', cls: 'btn' }
      ]
    });
  }

  function render(container) {
    const state = S.getState();
    const vc = state.videoCreator;
    const totalWorkHours = C.round2(vc.stats.shootHours + vc.stats.editHours + vc.stats.montageHours);
    const totalPoints = C.round2(vc.stats.workPoints + vc.stats.statsPoints);

    const filteredVideos = selectedChannelId === 'all'
      ? vc.videos
      : vc.videos.filter((v) => v.channelId === selectedChannelId);

    const publishedCount = filteredVideos.filter((v) => v.status === 'Yayınlandı').length;
    const waitingWeek1 = filteredVideos.filter((v) => v.status === 'Yayınlandı' && !v.week1Awarded).length;

    // Aggregate latest views & subs across filtered videos
    let aggViews = 0;
    let aggSubs = 0;
    filteredVideos.forEach((v) => {
      if (v.snapshots && v.snapshots.length) {
        const latest = v.snapshots[v.snapshots.length - 1];
        aggViews += latest.views || 0;
        aggSubs += latest.subscribers || 0;
      }
    });

    container.innerHTML = `
      <div class="page-header">
        <div class="page-title-wrap">
          <h1><span>🎬</span> Video Görevlisi</h1>
          <p class="page-subtitle">Çekim/Edit/Kurgu süresi -${state.settings.videoWorkHourlyPoints} P/saat düşer • 1. Hafta YouTube Studio istatistikleri tek seferlik performans puanı verir.</p>
        </div>
        <div class="page-actions">
          <button class="btn" id="vc-btn-fin">📊 Gelir/Gider</button>
          <button class="btn btn-primary" id="vc-btn-work">⏱️ Üretim Süresi (Dk)</button>
          <button class="btn btn-success" id="vc-btn-add">+ Yeni Video</button>
          <button class="btn" id="vc-btn-ch">📺 Kanallar (${vc.channels.length})</button>
        </div>
      </div>

      <div class="stats-grid">
        ${UI.statCard('Toplam Üretim Saati', C.formatHours(totalWorkHours), `Çekim: ${C.formatHours(vc.stats.shootHours)} • Edit: ${C.formatHours(vc.stats.editHours)} • Kurgu: ${C.formatHours(vc.stats.montageHours)}`, 'var(--cyan)', 'text-cyan')}
        ${UI.statCard('Yayınlanan Video', publishedCount, `Toplam proje: ${filteredVideos.length}`, 'var(--purple)')}
        ${UI.statCard('1. Hafta Bekleyen', waitingWeek1, '7 günlük performans girişi', 'var(--amber)', 'text-amber')}
        ${UI.statCard('İzlenme & Abone', aggViews.toLocaleString('tr-TR'), `Yeni Abone: +${aggSubs.toLocaleString('tr-TR')}`, 'var(--blue)')}
        ${UI.statCard('Net Video Puanı', C.formatPoints(totalPoints, true), `Süre: ${C.formatPoints(vc.stats.workPoints, true)} • Stats: +${C.formatPoints(vc.stats.statsPoints)}`, totalPoints >= 0 ? 'var(--green)' : 'var(--red)', totalPoints >= 0 ? 'text-green' : 'text-red')}
      </div>

      <div class="flex items-center justify-between flex-wrap gap-2 mb-4">
        <div class="flex items-center gap-2 flex-wrap">
          <span class="help-text">Kanal Filtresi:</span>
          <button class="btn btn-xs ${selectedChannelId === 'all' ? 'btn-primary' : ''}" data-ch-filter="all">Tüm Kanallar</button>
          ${vc.channels.map((ch) => `
            <button class="btn btn-xs ${selectedChannelId === ch.id ? 'btn-primary' : ''}" data-ch-filter="${ch.id}">
              <span style="width:8px;height:8px;border-radius:50%;background:${ch.color};display:inline-block;"></span>
              ${C.escapeHtml(ch.name)}
            </button>
          `).join('')}
        </div>
      </div>

      <div id="vc-videos-grid"></div>
    `;

    container.querySelector('#vc-btn-fin').onclick = () => UI.showModuleFinanceModal('videoCreator', 'Video Görevlisi');
    container.querySelector('#vc-btn-work').onclick = () => openWorkLogModal(null);
    container.querySelector('#vc-btn-add').onclick = () => openAddEditVideoModal(null);
    container.querySelector('#vc-btn-ch').onclick = openChannelsModal;
    container.querySelectorAll('[data-ch-filter]').forEach((b) => {
      b.onclick = () => { selectedChannelId = b.dataset.chFilter; render(container); };
    });

    const grid = container.querySelector('#vc-videos-grid');
    if (!filteredVideos.length) {
      grid.innerHTML = `<div class="empty-state"><div class="empty-state-icon">🎬</div><p>Bu filtrede henüz video projesi yok.</p></div>`;
      return;
    }

    grid.innerHTML = `<div class="cards-grid">${filteredVideos.map((v) => {
      const ch = vc.channels.find((c) => c.id === v.channelId);
      const days = v.status === 'Yayınlandı' ? getDaysSincePublish(v.publishDate) : null;
      const week1Ready = v.status === 'Yayınlandı' && !v.week1Awarded && days !== null && days >= 7;
      const daysLeft = (v.status === 'Yayınlandı' && !v.week1Awarded && days !== null && days < 7) ? (7 - days) : 0;
      const latestSnap = v.snapshots && v.snapshots.length ? v.snapshots[v.snapshots.length - 1] : null;

      return `
        <div class="card">
          <div class="video-thumb-wrap">
            ${renderThumbnailHtml(v.youtubeId, v.title)}
            <div class="video-thumb-overlay">
              ${ch ? `<span class="badge" style="background:#090c12dd;color:${ch.color};border:1px solid ${ch.color}88;">${C.escapeHtml(ch.name)}</span>` : '<span></span>'}
              <span class="badge ${v.status === 'Yayınlandı' ? 'badge-green' : 'badge-amber'}" style="background:#090c12dd;">${C.escapeHtml(v.status)}</span>
            </div>
          </div>

          <h3 class="card-title mb-2">${C.escapeHtml(v.title)}</h3>
          <div class="flex flex-wrap gap-2 mb-3 help-text">
            <span>⏱️ Emek: <strong style="color:var(--text-primary)">${C.formatHours(v.workHours || 0)}</strong></span>
            ${v.publishDate ? `<span>• 📅 ${C.formatDateTR(v.publishDate)}</span>` : ''}
            ${v.week1Awarded ? `<span class="badge badge-green">1. Hafta: +${C.formatPoints(v.week1AwardedPoints)}</span>` : (daysLeft > 0 ? `<span class="badge badge-cyan">1. Haftaya ${daysLeft} gün</span>` : '')}
          </div>

          ${latestSnap ? `
            <div class="dash-metrics mb-3">
              <div class="dash-metric"><div class="dash-metric-label">İzlenme (${C.escapeHtml(latestSnap.period)})</div><div class="dash-metric-val">${latestSnap.views.toLocaleString('tr-TR')}</div></div>
              <div class="dash-metric"><div class="dash-metric-label">TO / Yeni Abone</div><div class="dash-metric-val">%${latestSnap.ctr} • +${latestSnap.subscribers}</div></div>
            </div>
          ` : ''}

          <div class="flex flex-wrap gap-2">
            <button class="btn btn-primary btn-xs" data-act="work" data-id="${v.id}">⏱️ Emek Ekle</button>
            <button class="btn ${week1Ready ? 'btn-amber' : 'btn-success'} btn-xs" data-act="stats" data-id="${v.id}">
              📊 ${v.week1Awarded ? 'Stats Ekle/Güncelle' : (week1Ready ? '1. Hafta Stats Gir!' : 'Stats Gir')}
            </button>
            <button class="btn btn-xs" data-act="detail" data-id="${v.id}">📈 Gelişim (${v.snapshots.length})</button>
            ${v.youtubeUrl ? `<a class="btn btn-xs" href="${C.escapeHtml(v.youtubeUrl)}" target="_blank" rel="noopener noreferrer">▶ YouTube</a>` : ''}
            <button class="btn btn-xs" data-act="edit" data-id="${v.id}">✏️</button>
            <button class="btn btn-danger btn-xs" data-act="del" data-id="${v.id}">🗑️</button>
          </div>
        </div>
      `;
    }).join('')}</div>`;

    attachThumbnailFallbacks(grid);

    grid.querySelectorAll('[data-act="work"]').forEach((b) => { b.onclick = () => openWorkLogModal(b.dataset.id); });
    grid.querySelectorAll('[data-act="stats"]').forEach((b) => { b.onclick = () => openSnapshotModal(b.dataset.id, '1. Hafta'); });
    grid.querySelectorAll('[data-act="detail"]').forEach((b) => { b.onclick = () => openVideoDetailModal(b.dataset.id); });
    grid.querySelectorAll('[data-act="edit"]').forEach((b) => {
      b.onclick = () => {
        const v = vc.videos.find((x) => x.id === b.dataset.id);
        if (v) openAddEditVideoModal(v);
      };
    });
    grid.querySelectorAll('[data-act="del"]').forEach((b) => {
      b.onclick = () => {
        const v = vc.videos.find((x) => x.id === b.dataset.id);
        if (!v) return;
        UI.confirm({
          title: 'Videoyu Sil',
          message: `<strong>${C.escapeHtml(v.title)}</strong> projesi silinsin mi?`,
          danger: true,
          confirmLabel: 'Sil',
          onConfirm: () => {
            vc.videos = vc.videos.filter((x) => x.id !== v.id);
            S.save();
            window.TrackerApp.App.refresh();
          }
        });
      };
    });
  }

  return {
    render,
    logWork,
    extractYouTubeId,
    calcWeek1Points
  };
})();
