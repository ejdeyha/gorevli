window.TrackerApp = window.TrackerApp || {};
window.TrackerApp.Modules = window.TrackerApp.Modules || {};

window.TrackerApp.Modules.study = (function () {
  const C = window.TrackerApp.Config;
  const S = window.TrackerApp.Storage;
  const UI = window.TrackerApp.UI;

  let filterStatus = 'pending'; // 'pending' | 'done' | 'missed' | 'all'

  function updateStreak() {
    const st = S.getState().study.stats;
    const today = C.todayISO();
    if (st.lastStudyDate === today) return;
    if (st.lastStudyDate) {
      const prev = new Date(st.lastStudyDate + 'T00:00:00');
      const now = new Date(today + 'T00:00:00');
      const diffDays = Math.round((now - prev) / 86400000);
      if (diffDays === 1) st.streak = (st.streak || 0) + 1;
      else if (diffDays > 1) st.streak = 1;
    } else {
      st.streak = 1;
    }
    st.lastStudyDate = today;
  }

  function completeTask(taskId, silent) {
    const state = S.getState();
    const task = state.study.tasks.find((t) => t.id === taskId);
    if (!task || task.status !== 'pending') return { ok: false };

    const course = state.study.courses.find((c) => c.id === task.courseId);
    const courseName = course ? course.name : 'Genel Ders';

    task.status = 'done';
    task.resolvedAt = Date.now();
    state.study.stats.completedTasks += 1;
    state.study.stats.totalHours = C.round2(state.study.stats.totalHours + (task.targetHours || 0));
    state.study.stats.earnedPoints = C.round2(state.study.stats.earnedPoints + task.rewardPoints);
    updateStreak();

    S.addTransaction({
      module: 'study',
      description: `Ders Görevi Tamamlandı [${courseName}]: ${task.title}`,
      points: task.rewardPoints,
      type: 'gain',
      sound: 'complete',
      silent
    });

    return { ok: true, pointsDelta: task.rewardPoints };
  }

  function penalizeTask(taskId, silent) {
    const state = S.getState();
    const task = state.study.tasks.find((t) => t.id === taskId);
    if (!task || task.status !== 'pending') return { ok: false };

    const course = state.study.courses.find((c) => c.id === task.courseId);
    const courseName = course ? course.name : 'Genel Ders';

    task.status = 'missed';
    task.resolvedAt = Date.now();
    state.study.stats.missedTasks += 1;
    state.study.stats.penaltyPoints = C.round2(state.study.stats.penaltyPoints + task.penaltyPoints);

    S.addTransaction({
      module: 'study',
      description: `Ders Cezası (Yapılmadı) [${courseName}]: ${task.title}`,
      points: -Math.abs(task.penaltyPoints),
      type: 'penalty',
      sound: 'penalty',
      silent
    });

    return { ok: true, pointsDelta: -Math.abs(task.penaltyPoints) };
  }

  function logFreeStudy(courseId, hours, note, silent) {
    const state = S.getState();
    const h = C.round2(hours);
    if (h <= 0) return { ok: false };

    const rate = Number(state.settings.studyHourlyRate) || 20;
    const pts = C.round2(h * rate);
    const course = state.study.courses.find((c) => c.id === courseId);
    const courseName = course ? course.name : 'Serbest Çalışma';

    state.study.sessions.unshift({
      id: C.uid('stses'),
      courseId: courseId || null,
      courseName,
      hours: h,
      points: pts,
      note: note || '',
      dateStr: C.todayISO(),
      createdAt: Date.now()
    });
    state.study.stats.totalHours = C.round2(state.study.stats.totalHours + h);
    state.study.stats.earnedPoints = C.round2(state.study.stats.earnedPoints + pts);
    updateStreak();

    S.addTransaction({
      module: 'study',
      description: `Serbest Ders Çalışması [${courseName}]: ${C.formatHours(h)}${note ? ' — ' + note : ''}`,
      points: pts,
      type: 'gain',
      silent
    });

    return { ok: true, pointsDelta: pts };
  }

  function openCoursesModal() {
    const state = S.getState();
    function renderBody(bodyEl) {
      const courses = state.study.courses;
      bodyEl.innerHTML = `
        <div class="form-row mb-3">
          <div class="form-group">
            <label>Yeni Ders Adı</label>
            <input type="text" id="sc-name" placeholder="Örn: Matematik, Fizik, İngilizce...">
          </div>
          <div class="form-group" style="max-width:90px;">
            <label>Renk</label>
            <input type="color" id="sc-color" value="#00f3ff">
          </div>
        </div>
        <button class="btn btn-primary btn-sm mb-4" id="sc-add-btn">+ Dersi Ekle</button>

        <div class="checklist">
          ${courses.length ? courses.map((c) => `
            <div class="check-item">
              <div class="flex items-center gap-2">
                <span style="width:12px;height:12px;border-radius:50%;background:${c.color};display:inline-block;"></span>
                <strong>${C.escapeHtml(c.name)}</strong>
              </div>
              <button class="btn btn-danger btn-xs" data-del-c="${c.id}">Sil</button>
            </div>
          `).join('') : '<div class="help-text">Henüz ders eklenmedi.</div>'}
        </div>
      `;

      bodyEl.querySelector('#sc-add-btn').onclick = () => {
        const name = bodyEl.querySelector('#sc-name').value.trim();
        const color = bodyEl.querySelector('#sc-color').value || '#00f3ff';
        if (!name) { UI.toast('Ders adı girin.', 'danger'); return; }
        state.study.courses.push({ id: C.uid('crs'), name, color });
        S.save();
        renderBody(bodyEl);
        window.TrackerApp.App.refresh();
      };

      bodyEl.querySelectorAll('[data-del-c]').forEach((b) => {
        b.onclick = () => {
          state.study.courses = state.study.courses.filter((x) => x.id !== b.dataset.delC);
          S.save();
          renderBody(bodyEl);
          window.TrackerApp.App.refresh();
        };
      });
    }

    UI.openModal({
      title: 'Ders Yönetimi',
      bodyHtml: '',
      onOpen: ({ bodyEl }) => renderBody(bodyEl),
      buttons: [{ label: 'Kapat', cls: 'btn btn-primary' }]
    });
  }

  function openAddTaskModal() {
    const state = S.getState();
    const courses = state.study.courses;

    UI.openModal({
      title: 'Yeni Ders Görevi Ekle',
      bodyHtml: `
        <div class="form-row">
          <div class="form-group">
            <label>Ders</label>
            <select id="st-t-course">
              <option value="">Genel Ders</option>
              ${courses.map((c) => `<option value="${c.id}">${C.escapeHtml(c.name)}</option>`).join('')}
            </select>
          </div>
          <div class="form-group">
            <label>Son Tarih</label>
            <input type="date" id="st-t-due" value="${C.todayISO()}">
          </div>
        </div>
        <div class="form-group">
          <label>Konu / Görev Açıklaması *</label>
          <input type="text" id="st-t-title" placeholder="Örn: Türev 50 soru çöz, 3. Ünite tekrarı...">
        </div>
        <div class="form-row">
          <div class="form-group">
            <label>Hedef Süre (Saat)</label>
            <input type="number" id="st-t-hrs" value="1" min="0" step="0.25">
          </div>
          <div class="form-group">
            <label>Ödül Puanı (+)</label>
            <input type="number" id="st-t-rew" value="40" min="0" step="1">
          </div>
          <div class="form-group">
            <label>Ceza Puanı (-)</label>
            <input type="number" id="st-t-pen" value="30" min="0" step="1">
          </div>
        </div>
      `,
      buttons: [
        { label: 'İptal', cls: 'btn' },
        {
          label: 'Görevi Ekle',
          cls: 'btn btn-success',
          onClick: ({ bodyEl }) => {
            const title = bodyEl.querySelector('#st-t-title').value.trim();
            if (!title) { UI.toast('Görev açıklaması girin.', 'danger'); return false; }
            state.study.tasks.unshift({
              id: C.uid('stask'),
              courseId: bodyEl.querySelector('#st-t-course').value || null,
              title,
              dueDate: bodyEl.querySelector('#st-t-due').value || C.todayISO(),
              targetHours: Math.max(0, parseFloat(bodyEl.querySelector('#st-t-hrs').value) || 0),
              rewardPoints: Math.max(0, parseFloat(bodyEl.querySelector('#st-t-rew').value) || 0),
              penaltyPoints: Math.max(0, parseFloat(bodyEl.querySelector('#st-t-pen').value) || 0),
              status: 'pending',
              createdAt: Date.now()
            });
            S.save();
            UI.toast('Ders görevi eklendi.', 'success');
            window.TrackerApp.App.refresh();
          }
        }
      ]
    });
  }

  function openFreeStudyModal() {
    const state = S.getState();
    const rate = Number(state.settings.studyHourlyRate) || 20;

    UI.openModal({
      title: 'Serbest Ders Çalışması Gir (Dakika)',
      bodyHtml: `
        <div class="form-group">
          <label>Ders</label>
          <select id="sf-course">
            <option value="">Genel / Serbest Çalışma</option>
            ${state.study.courses.map((c) => `<option value="${c.id}">${C.escapeHtml(c.name)}</option>`).join('')}
          </select>
        </div>
        <div class="form-group">
          <label>Çalışma Süresi (Dakika) *</label>
          <input type="number" id="sf-mins" value="45" min="1" step="1" placeholder="Örn: 45">
        </div>
        <div class="form-group">
          <label>Not (Opsiyonel)</label>
          <input type="text" id="sf-note" placeholder="Ne çalıştın?">
        </div>
        <div id="sf-preview" class="preview-box success"></div>
      `,
      onOpen: ({ bodyEl }) => {
        const mEl = bodyEl.querySelector('#sf-mins');
        const prev = bodyEl.querySelector('#sf-preview');
        function upd() {
          const mins = Math.max(0, Math.round(parseFloat(mEl.value) || 0));
          const gain = C.round2((mins / 60) * rate);
          prev.innerHTML = `<span>${C.formatMinutes(mins)} (${rate} P / 60 dk)</span><strong class="text-green">+${C.formatPoints(gain)}</strong>`;
        }
        mEl.oninput = upd;
        upd();
        UI.focusMinuteInput(mEl);
      },
      buttons: [
        { label: 'İptal', cls: 'btn' },
        {
          label: 'Çalışmayı Kaydet',
          cls: 'btn btn-success',
          onClick: ({ bodyEl }) => {
            const mins = Math.max(0, Math.round(parseFloat(bodyEl.querySelector('#sf-mins').value) || 0));
            if (mins <= 0) { UI.toast('Geçerli bir dakika girin.', 'danger'); return false; }
            const res = logFreeStudy(
              bodyEl.querySelector('#sf-course').value || null,
              C.round2(mins / 60),
              bodyEl.querySelector('#sf-note').value.trim()
            );
            if (res.ok) {
              UI.toast(`Serbest çalışma işlendi! +${C.formatPoints(res.pointsDelta)}`, 'success');
              window.TrackerApp.App.refresh();
            }
          }
        }
      ]
    });
  }

  function render(container) {
    const state = S.getState();
    const st = state.study;
    const netPts = C.round2(st.stats.earnedPoints - st.stats.penaltyPoints);

    const filtered = filterStatus === 'all' ? st.tasks : st.tasks.filter((t) => t.status === filterStatus);
    const pendingCount = st.tasks.filter((t) => t.status === 'pending').length;

    container.innerHTML = `
      <div class="page-header">
        <div class="page-title-wrap">
          <h1><span>📚</span> Ders Görevlisi</h1>
          <p class="page-subtitle">Tamamlanan görevlerden ödül puanı kazan, kaçırılan görevlerde ceza uygula, çalışma serini koru.</p>
        </div>
        <div class="page-actions">
          <button class="btn" id="st-btn-fin">📊 Gelir/Gider</button>
          <button class="btn btn-primary" id="st-btn-free">⏱️ Serbest Çalışma (Dk)</button>
          <button class="btn btn-success" id="st-btn-task">+ Ders Görevi Ekle</button>
          <button class="btn" id="st-btn-courses">🏷️ Dersleri Yönet (${st.courses.length})</button>
        </div>
      </div>

      <div class="stats-grid">
        ${UI.statCard('Tamamlanan Görev', st.stats.completedTasks, `Bekleyen: ${pendingCount}`, 'var(--green)', 'text-green')}
        ${UI.statCard('Ceza Yenen Görev', st.stats.missedTasks, `Toplam Ceza: -${C.formatPoints(st.stats.penaltyPoints)}`, 'var(--red)', 'text-red')}
        ${UI.statCard('Toplam Çalışma', C.formatHours(st.stats.totalHours), 'Görev + Serbest çalışma', 'var(--cyan)', 'text-cyan')}
        ${UI.statCard('Günlük Seri (Streak)', `${st.stats.streak} Gün`, st.stats.lastStudyDate ? 'Son: ' + C.formatDateTR(st.stats.lastStudyDate) : 'Henüz başlamadı', 'var(--amber)', 'text-amber')}
        ${UI.statCard('Net Ders Puanı', C.formatPoints(netPts, true), `Kazanç: +${C.formatPoints(st.stats.earnedPoints)}`, netPts >= 0 ? 'var(--green)' : 'var(--red)', netPts >= 0 ? 'text-green' : 'text-red')}
      </div>

      <div class="tabs">
        <button class="tab-btn ${filterStatus === 'pending' ? 'active' : ''}" data-f="pending">Bekleyenler (${pendingCount})</button>
        <button class="tab-btn ${filterStatus === 'done' ? 'active' : ''}" data-f="done">Tamamlananlar (${st.stats.completedTasks})</button>
        <button class="tab-btn ${filterStatus === 'missed' ? 'active' : ''}" data-f="missed">Ceza Yenenler (${st.stats.missedTasks})</button>
        <button class="tab-btn ${filterStatus === 'all' ? 'active' : ''}" data-f="all">Tümü (${st.tasks.length})</button>
      </div>

      <div id="st-task-list"></div>
    `;

    container.querySelector('#st-btn-fin').onclick = () => UI.showModuleFinanceModal('study', 'Ders Görevlisi');
    container.querySelector('#st-btn-free').onclick = openFreeStudyModal;
    container.querySelector('#st-btn-task').onclick = openAddTaskModal;
    container.querySelector('#st-btn-courses').onclick = openCoursesModal;
    container.querySelectorAll('.tab-btn').forEach((b) => {
      b.onclick = () => { filterStatus = b.dataset.f; render(container); };
    });

    const listEl = container.querySelector('#st-task-list');
    if (!filtered.length) {
      listEl.innerHTML = `<div class="empty-state"><div class="empty-state-icon">📚</div><p>Bu sekmede ders görevi bulunmuyor.</p></div>`;
      return;
    }

    listEl.innerHTML = `<div class="cards-grid">${filtered.map((t) => {
      const course = st.courses.find((c) => c.id === t.courseId);
      const badgeColor = course ? course.color : '#64748b';
      const courseName = course ? course.name : 'Genel Ders';
      return `
        <div class="card">
          <div class="card-header">
            <span class="badge" style="background:${badgeColor}22;color:${badgeColor};border:1px solid ${badgeColor}66;">${C.escapeHtml(courseName)}</span>
            <span class="help-text">Son: ${C.formatDateTR(t.dueDate)}</span>
          </div>
          <h3 class="card-title mb-2">${C.escapeHtml(t.title)}</h3>
          <div class="flex flex-wrap gap-2 mb-3">
            <span class="badge badge-cyan">⏱️ ${C.formatHours(t.targetHours)}</span>
            <span class="badge badge-green">Ödül: +${C.formatPoints(t.rewardPoints)}</span>
            <span class="badge badge-red">Ceza: -${C.formatPoints(t.penaltyPoints)}</span>
          </div>
          <div class="flex flex-wrap gap-2">
            ${t.status === 'pending' ? `
              <button class="btn btn-success btn-xs" data-act="done" data-id="${t.id}">✅ Tamamlandı (+${C.formatPoints(t.rewardPoints)})</button>
              <button class="btn btn-danger btn-xs" data-act="miss" data-id="${t.id}">❌ Yapılmadı (-${C.formatPoints(t.penaltyPoints)})</button>
            ` : t.status === 'done' ? `<span class="badge badge-green">✅ Tamamlandı</span>` : `<span class="badge badge-red">❌ Ceza Uygulandı</span>`}
            <button class="btn btn-xs" data-act="del" data-id="${t.id}" title="Görevi Sil">🗑️</button>
          </div>
        </div>
      `;
    }).join('')}</div>`;

    listEl.querySelectorAll('[data-act="done"]').forEach((b) => {
      b.onclick = () => {
        const res = completeTask(b.dataset.id);
        if (res.ok) {
          UI.toast(`Görev tamamlandı! +${C.formatPoints(res.pointsDelta)}`, 'success');
          window.TrackerApp.App.refresh();
        }
      };
    });
    listEl.querySelectorAll('[data-act="miss"]').forEach((b) => {
      b.onclick = () => {
        const task = st.tasks.find((x) => x.id === b.dataset.id);
        if (!task) return;
        UI.confirm({
          title: 'Ceza Uygula',
          message: `<strong>${C.escapeHtml(task.title)}</strong> görevi yapılmadı olarak işaretlensin ve bakiyenden <strong class="text-red">-${C.formatPoints(task.penaltyPoints)}</strong> düşülsün mü?`,
          danger: true,
          confirmLabel: 'Ceza Uygula',
          onConfirm: () => {
            const res = penalizeTask(task.id);
            if (res.ok) {
              UI.toast(`Ceza uygulandı: ${C.formatPoints(res.pointsDelta)}`, 'danger');
              window.TrackerApp.App.refresh();
            }
          }
        });
      };
    });
    listEl.querySelectorAll('[data-act="del"]').forEach((b) => {
      b.onclick = () => {
        st.tasks = st.tasks.filter((x) => x.id !== b.dataset.id);
        S.save();
        window.TrackerApp.App.refresh();
      };
    });
  }

  return {
    render,
    completeTask,
    penalizeTask,
    logFreeStudy
  };
})();
