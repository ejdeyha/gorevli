window.TrackerApp = window.TrackerApp || {};

window.TrackerApp.UI = (function () {
  const C = window.TrackerApp.Config;

  function toast(message, type, duration) {
    const container = document.getElementById('toast-container');
    if (!container) return;
    const el = document.createElement('div');
    el.className = 'toast ' + (type || 'info');
    const icon = type === 'success' ? '✅' : type === 'danger' ? '⚠️' : type === 'warning' ? '⚡' : 'ℹ️';
    el.innerHTML = `<span>${icon}</span><span>${C.escapeHtml(message)}</span>`;
    container.appendChild(el);
    setTimeout(() => {
      el.style.opacity = '0';
      el.style.transform = 'translateX(20px)';
      el.style.transition = '0.2s ease';
      setTimeout(() => el.remove(), 220);
    }, duration || 3200);
  }

  function closeModal() {
    const backdrop = document.getElementById('modal-root');
    if (backdrop) backdrop.classList.add('hidden');
  }

  function openModal(opts) {
    const backdrop = document.getElementById('modal-root');
    const box = document.getElementById('modal-box');
    const titleEl = document.getElementById('modal-title');
    const bodyEl = document.getElementById('modal-body');
    const footerEl = document.getElementById('modal-footer');
    const closeBtn = document.getElementById('modal-close-btn');

    box.className = 'modal-box' + (opts.large ? ' modal-lg' : '');
    titleEl.textContent = opts.title || '';
    bodyEl.innerHTML = opts.bodyHtml || '';
    footerEl.innerHTML = '';

    const buttons = opts.buttons || [{ label: 'Kapat', cls: 'btn', onClick: closeModal }];
    buttons.forEach((b) => {
      const btn = document.createElement('button');
      btn.type = 'button';
      btn.className = b.cls || 'btn';
      btn.textContent = b.label;
      btn.addEventListener('click', () => {
        if (b.onClick) {
          const res = b.onClick({ bodyEl, close: closeModal });
          if (res !== false && b.autoClose !== false) closeModal();
        } else {
          closeModal();
        }
      });
      footerEl.appendChild(btn);
    });

    closeBtn.onclick = closeModal;
    backdrop.onclick = (e) => {
      if (e.target === backdrop) closeModal();
    };
    backdrop.classList.remove('hidden');

    if (typeof opts.onOpen === 'function') {
      opts.onOpen({ bodyEl, close: closeModal });
    }
  }

  function confirm(opts) {
    openModal({
      title: opts.title || 'Onay',
      bodyHtml: `<p style="margin:0;color:var(--text-primary);">${opts.message || ''}</p>`,
      buttons: [
        { label: opts.cancelLabel || 'Vazgeç', cls: 'btn', onClick: closeModal },
        {
          label: opts.confirmLabel || 'Onayla',
          cls: opts.danger ? 'btn btn-danger' : 'btn btn-primary',
          onClick: () => {
            if (opts.onConfirm) opts.onConfirm();
          }
        }
      ]
    });
  }

  function statCard(label, value, sub, accentColor, valueClass) {
    return `
      <div class="stat-card" style="--accent-color:${accentColor || 'var(--cyan)'}">
        <div class="stat-label">${C.escapeHtml(label)}</div>
        <div class="stat-value ${valueClass || ''}">${value}</div>
        ${sub ? `<div class="stat-sub">${sub}</div>` : ''}
      </div>
    `;
  }

  function progressBar(percent, colorClass) {
    const pct = Math.max(0, Math.min(100, Number(percent) || 0));
    return `<div class="progress-wrap"><div class="progress-fill ${colorClass || ''}" style="width:${pct}%"></div></div>`;
  }

  function initGlobalKeys() {
    document.addEventListener('keydown', (e) => {
      if (e.key === 'Escape') closeModal();
    });
  }

  return {
    toast,
    openModal,
    closeModal,
    confirm,
    statCard,
    progressBar,
    initGlobalKeys
  };
})();
