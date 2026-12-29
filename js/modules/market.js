window.TrackerApp = window.TrackerApp || {};
window.TrackerApp.Modules = window.TrackerApp.Modules || {};

window.TrackerApp.Modules.market = (function () {
  const C = window.TrackerApp.Config;
  const S = window.TrackerApp.Storage;
  const UI = window.TrackerApp.UI;

  function getTicketPrice(ticket) {
    const set = S.getState().settings;
    if (ticket.priceSettingKey && set[ticket.priceSettingKey] !== undefined) {
      return Number(set[ticket.priceSettingKey]) || ticket.defaultPrice;
    }
    return ticket.defaultPrice;
  }

  function buySystemTicket(ticket, qty) {
    const state = S.getState();
    const count = Math.max(1, Math.floor(Number(qty) || 1));
    const unitPrice = getTicketPrice(ticket);
    const totalCost = C.round2(unitPrice * count);
    const addedMinutes = (ticket.minutes || 60) * count;

    state.inventory[ticket.inventoryKey] = Math.round((state.inventory[ticket.inventoryKey] || 0) + addedMinutes);
    state.market.totalSpent = C.round2(state.market.totalSpent + totalCost);

    // Count market time ticket purchase as expense in its target category too
    if (ticket.inventoryKey === 'mobile1x' || ticket.inventoryKey === 'mobile4x') {
      state.mobileGames.stats.spentPoints = C.round2((state.mobileGames.stats.spentPoints || 0) + totalCost);
    } else if (ticket.inventoryKey === 'entertainmentWatch') {
      state.youtubeWatch.stats.spentPoints = C.round2((state.youtubeWatch.stats.spentPoints || 0) + totalCost);
    }

    state.market.purchases.unshift({
      id: C.uid('pur'),
      name: `${ticket.name} × ${count} (${C.formatMinutes(addedMinutes)})`,
      category: 'Sistem Bileti',
      cost: totalCost,
      inventoryKey: ticket.inventoryKey,
      addedMinutes,
      dateStr: C.todayISO(),
      createdAt: Date.now()
    });

    S.addTransaction({
      module: ticket.categoryModule || 'market',
      description: `Market Bilet Alımı: ${ticket.name} (×${count}) → Envantere +${C.formatMinutes(addedMinutes)}`,
      points: -totalCost,
      type: 'spend'
    });

    UI.toast(`Envantere +${C.formatMinutes(addedMinutes)} eklendi (-${C.formatPoints(totalCost)})`, 'success');
    window.TrackerApp.App.refresh();
  }

  function buyCustomReward(rewardId) {
    const state = S.getState();
    const r = state.market.customRewards.find((x) => x.id === rewardId);
    if (!r) return;

    UI.confirm({
      title: 'Ödülü Satın Al',
      message: `<strong>${C.escapeHtml(r.icon)} ${C.escapeHtml(r.name)}</strong> ödülünü <strong class="text-red">-${C.formatPoints(r.price)}</strong> karşılığında satın almak istiyor musun?`,
      confirmLabel: `Satın Al (-${C.formatPoints(r.price)})`,
      onConfirm: () => {
        state.market.totalSpent = C.round2(state.market.totalSpent + r.price);
        state.market.purchases.unshift({
          id: C.uid('pur'),
          name: `${r.icon} ${r.name}`,
          category: r.category || 'Kişisel Ödül',
          cost: r.price,
          dateStr: C.todayISO(),
          createdAt: Date.now()
        });
        S.addTransaction({
          module: 'market',
          description: `Market Ödülü Satın Alındı: ${r.name}`,
          points: -r.price,
          type: 'spend'
        });
        UI.toast(`${r.name} satın alındı! Keyfini çıkar 🎉`, 'success');
        window.TrackerApp.App.refresh();
      }
    });
  }

  function openAddRewardModal(reward) {
    const state = S.getState();
    UI.openModal({
      title: reward ? 'Özel Ödülü Düzenle' : 'Yeni Kişisel Ödül Ekle',
      bodyHtml: `
        <div class="form-row">
          <div class="form-group" style="max-width:90px;">
            <label>İkon</label>
            <input type="text" id="mr-icon" value="${C.escapeHtml(reward ? reward.icon : '🎁')}" maxlength="4">
          </div>
          <div class="form-group">
            <label>Ödül Adı *</label>
            <input type="text" id="mr-name" value="${C.escapeHtml(reward ? reward.name : '')}" placeholder="Örn: Dışarıdan Tatlı, 1 Gün Ceza Affı...">
          </div>
        </div>
        <div class="form-row">
          <div class="form-group">
            <label>Kategori</label>
            <input type="text" id="mr-cat" value="${C.escapeHtml(reward ? reward.category : 'Keyfi Ödül')}" placeholder="Örn: Yemek, İzin, Alışveriş">
          </div>
          <div class="form-group">
            <label>Fiyat (Puan) *</label>
            <input type="number" id="mr-price" value="${reward ? reward.price : 100}" min="1" step="1">
          </div>
        </div>
      `,
      buttons: [
        { label: 'İptal', cls: 'btn' },
        {
          label: reward ? 'Kaydet' : 'Markete Ekle',
          cls: 'btn btn-success',
          onClick: ({ bodyEl }) => {
            const name = bodyEl.querySelector('#mr-name').value.trim();
            const icon = bodyEl.querySelector('#mr-icon').value.trim() || '🎁';
            const category = bodyEl.querySelector('#mr-cat').value.trim() || 'Kişisel Ödül';
            const price = Math.max(1, parseFloat(bodyEl.querySelector('#mr-price').value) || 0);
            if (!name) { UI.toast('Ödül adı girin.', 'danger'); return false; }

            if (reward) {
              reward.name = name;
              reward.icon = icon;
              reward.category = category;
              reward.price = price;
            } else {
              state.market.customRewards.push({
                id: C.uid('rew'),
                name,
                icon,
                category,
                price
              });
            }
            S.save();
            UI.toast(reward ? 'Ödül güncellendi.' : 'Özel ödül markete eklendi.', 'success');
            window.TrackerApp.App.refresh();
          }
        }
      ]
    });
  }

  function render(container) {
    const state = S.getState();
    const inv = state.inventory;
    const mk = state.market;

    container.innerHTML = `
      <div class="page-header">
        <div class="page-title-wrap">
          <h1><span>🛒</span> Market & Envanter</h1>
          <p class="page-subtitle">Tüm sektörlerde minimum satın alım 1 saat (60 dk) olup haklar envanterinde dakika olarak birikir ve dakika bazlı düşülebilir.</p>
        </div>
        <div class="page-actions">
          <button class="btn" id="mk-btn-fin">📊 Gelir/Gider</button>
          <button class="btn btn-success" id="mk-btn-add">+ Özel Ödül Ekle</button>
        </div>
      </div>

      <div class="stats-grid">
        ${UI.statCard('Mobil 1x Hakkı', C.formatMinutes(inv.mobile1x), 'Liste içi oyun bileti', 'var(--cyan)', 'text-cyan')}
        ${UI.statCard('Mobil 4x Hakkı', C.formatMinutes(inv.mobile4x), 'Liste dışı oyun bileti', 'var(--amber)', 'text-amber')}
        ${UI.statCard('PC Keyfi Hakkı', C.formatMinutes(inv.pcCasual), 'PC keyfi oyun bileti', 'var(--purple)')}
        ${UI.statCard('Eğlence İçeriği Hakkı', C.formatMinutes(inv.entertainmentWatch), 'YouTube, Dizi & Mini Dizi', 'var(--green)', 'text-green')}
        ${UI.statCard('Markette Harcanan', `-${C.formatPoints(mk.totalSpent)}`, `${mk.purchases.length} satın alma`, 'var(--red)', 'text-red')}
      </div>

      <h3 class="mb-3" style="font-size:15px;">🎟️ Hazır Sistem Biletleri (Min. 1 Adet = 60 Dk)</h3>
      <div class="cards-grid mb-4">
        ${C.SYSTEM_TICKETS.map((t) => {
          const price = getTicketPrice(t);
          return `
            <div class="card">
              <div class="card-header">
                <h3 class="card-title"><span>${t.icon}</span> ${C.escapeHtml(t.name)}</h3>
                <span class="badge badge-cyan">${C.formatPoints(price)} / 60 dk</span>
              </div>
              <div class="flex items-center justify-between help-text mb-3">
                <span>Mevcut Envanter: <strong class="text-green">${C.formatMinutes(inv[t.inventoryKey] || 0)}</strong></span>
                <span class="badge badge-muted">${C.escapeHtml(t.badge)}</span>
              </div>
              <div class="flex items-center gap-2">
                <input type="number" class="mk-qty-in" data-tid="${t.id}" value="1" min="1" step="1" max="50" style="width:76px;" title="Adet (1 adet = 60 dk)">
                <button class="btn btn-primary btn-sm flex-1" data-act="buy-ticket" data-tid="${t.id}">Satın Al (Min. 60 dk)</button>
              </div>
            </div>
          `;
        }).join('')}
      </div>

      <div class="flex items-center justify-between mb-3">
        <h3 style="margin:0;font-size:15px;">🎁 Kişisel Ödüllerin</h3>
      </div>
      <div class="mb-4" id="mk-custom-list">
        ${mk.customRewards.length ? `
          <div class="cards-grid">
            ${mk.customRewards.map((r) => `
              <div class="card">
                <div class="card-header">
                  <h3 class="card-title"><span>${C.escapeHtml(r.icon)}</span> ${C.escapeHtml(r.name)}</h3>
                  <span class="badge badge-amber">${C.formatPoints(r.price)}</span>
                </div>
                <div class="help-text mb-3">Kategori: ${C.escapeHtml(r.category)}</div>
                <div class="flex gap-2">
                  <button class="btn btn-success btn-sm" data-act="buy-custom" data-id="${r.id}">Satın Al (-${C.formatPoints(r.price)})</button>
                  <button class="btn btn-xs" data-act="edit-custom" data-id="${r.id}">✏️</button>
                  <button class="btn btn-danger btn-xs" data-act="del-custom" data-id="${r.id}">🗑️</button>
                </div>
              </div>
            `).join('')}
          </div>
        ` : `<div class="empty-state"><div class="empty-state-icon">🎁</div><p>Henüz kişisel ödül eklemedin. "Dışarıdan Tatlı", "1 Gün Ceza Affı" gibi ödüller ekleyebilirsin.</p></div>`}
      </div>

      <div class="card">
        <div class="card-header"><h3 class="card-title">🧾 Satın Alma Geçmişi</h3></div>
        ${mk.purchases.length ? `
          <div class="table-wrap">
            <table>
              <thead><tr><th>Tarih</th><th>Ürün / Ödül</th><th>Kategori</th><th>Tutar</th><th>Aksiyon</th></tr></thead>
              <tbody>
                ${mk.purchases.slice(0, 30).map((p) => `
                  <tr>
                    <td>${C.formatDateTR(p.dateStr)}</td>
                    <td><strong>${C.escapeHtml(p.name)}</strong></td>
                    <td><span class="badge badge-muted">${C.escapeHtml(p.category)}</span></td>
                    <td class="text-red"><strong>-${C.formatPoints(p.cost)}</strong></td>
                    <td>
                      <div class="flex gap-2">
                        <button class="btn btn-amber btn-xs" data-pur-undo="${p.id}" title="Puanı İade Et & Geri Al">↩️ Geri Al</button>
                        <button class="btn btn-danger btn-xs" data-pur-del="${p.id}" title="Sadece Kaydı Sil">🗑️</button>
                      </div>
                    </td>
                  </tr>
                `).join('')}
              </tbody>
            </table>
          </div>
        ` : '<div class="help-text">Henüz market alışverişi yapılmadı.</div>'}
      </div>
    `;

    container.querySelector('#mk-btn-fin').onclick = () => UI.showModuleFinanceModal('market', 'Market & Kişisel Ödüller');
    container.querySelector('#mk-btn-add').onclick = () => openAddRewardModal(null);

    container.querySelectorAll('[data-act="buy-ticket"]').forEach((b) => {
      b.onclick = () => {
        const ticket = C.SYSTEM_TICKETS.find((x) => x.id === b.dataset.tid);
        const qtyEl = container.querySelector(`.mk-qty-in[data-tid="${b.dataset.tid}"]`);
        const qty = Math.max(1, parseInt(qtyEl ? qtyEl.value : '1', 10) || 1);
        if (ticket) buySystemTicket(ticket, qty);
      };
    });

    container.querySelectorAll('[data-act="buy-custom"]').forEach((b) => {
      b.onclick = () => buyCustomReward(b.dataset.id);
    });
    container.querySelectorAll('[data-act="edit-custom"]').forEach((b) => {
      b.onclick = () => {
        const r = mk.customRewards.find((x) => x.id === b.dataset.id);
        if (r) openAddRewardModal(r);
      };
    });
    container.querySelectorAll('[data-act="del-custom"]').forEach((b) => {
      b.onclick = () => {
        mk.customRewards = mk.customRewards.filter((x) => x.id !== b.dataset.id);
        S.save();
        window.TrackerApp.App.refresh();
      };
    });

    container.querySelectorAll('[data-pur-undo]').forEach((b) => {
      b.onclick = () => {
        const idx = mk.purchases.findIndex((x) => x.id === b.dataset.purUndo);
        if (idx === -1) return;
        const p = mk.purchases[idx];
        state.balance = C.round2(state.balance + (p.cost || 0));
        mk.totalSpent = Math.max(0, C.round2((mk.totalSpent || 0) - (p.cost || 0)));
        if (p.inventoryKey && p.addedMinutes) {
          state.inventory[p.inventoryKey] = Math.max(0, Math.round((state.inventory[p.inventoryKey] || 0) - p.addedMinutes));
        }
        mk.purchases.splice(idx, 1);
        S.save();
        UI.toast(`Satın alma geri alındı (+${C.formatPoints(p.cost)} iade edildi).`, 'warning');
        window.TrackerApp.App.refresh();
      };
    });
    container.querySelectorAll('[data-pur-del]').forEach((b) => {
      b.onclick = () => {
        mk.purchases = mk.purchases.filter((x) => x.id !== b.dataset.purDel);
        S.save();
        UI.toast('Satın alma kaydı silindi.', 'info');
        window.TrackerApp.App.refresh();
      };
    });
  }

  return { render };
})();
