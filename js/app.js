import { api, formatPrice, escapeHTML as esc } from './api.js';

// Application State
let ordersData = [];
let totalOrders = 0;
let currentPage = 1;
let pageSize = 25;
let statusCounts = { all: 0, pending: 0, confirmed: 0, shipped: 0, delivered: 0, cancelled: 0 };
let currentFilter = '';
let currentSearch = '';
let searchTimer = null;

// Helpers
const formatDate = value => {
  if (!value) return '--';
  return new Date(value).toLocaleString('en-PK', {
    timeZone: 'Asia/Karachi',
    month: 'short',
    day: 'numeric',
    hour: '2-digit',
    minute: '2-digit',
  });
};

function showStatusAlert(message, type = 'info') {
  const el = document.getElementById('statusAlert');
  if (!el) return;
  if (!message) {
    el.style.display = 'none';
    el.textContent = '';
    return;
  }
  const palette = type === 'error'
    ? { bg: '#fef2f2', border: '#fecaca', color: '#b91c1c' }
    : type === 'success'
      ? { bg: '#ecfdf5', border: '#a7f3d0', color: '#065f46' }
      : { bg: '#eff6ff', border: '#bfdbfe', color: '#1e40af' };
  el.style.background = palette.bg;
  el.style.border = `1px solid ${palette.border}`;
  el.style.color = palette.color;
  el.textContent = message;
  el.style.display = 'block';
}

function setConnectionStatus(connected, label) {
  const textEl = document.getElementById('backendStatusText');
  const pillEl = document.getElementById('backendStatusPill');
  if (textEl) textEl.textContent = label;
  if (pillEl) {
    pillEl.style.background = connected ? '' : '#fef2f2';
    pillEl.style.color = connected ? '' : '#b91c1c';
    pillEl.style.borderColor = connected ? '' : '#fecaca';
  }
}

// ==========================================================================
// RENDERERS
// ==========================================================================

function updateTabCounts() {
  const counts = statusCounts || {};
  document.getElementById('countAll').textContent = counts.all ?? totalOrders;
  document.getElementById('countPending').textContent = counts.pending ?? 0;
  document.getElementById('countConfirmed').textContent = counts.confirmed ?? 0;
  document.getElementById('countShipped').textContent = counts.shipped ?? 0;
  document.getElementById('countDelivered').textContent = counts.delivered ?? 0;
  document.getElementById('countCancelled').textContent = counts.cancelled ?? 0;
  const badge = document.getElementById('sidebarOrderBadge');
  if (badge) badge.textContent = counts.all ?? totalOrders;
}

function updatePagination() {
  const totalPages = Math.max(1, Math.ceil(totalOrders / pageSize));
  const start = totalOrders === 0 ? 0 : (currentPage - 1) * pageSize + 1;
  const end = Math.min(totalOrders, (currentPage - 1) * pageSize + ordersData.length);

  const summaryEl = document.getElementById('paginationSummary');
  const indicatorEl = document.getElementById('pageIndicator');
  const prevBtn = document.getElementById('btnPrevPage');
  const nextBtn = document.getElementById('btnNextPage');

  if (summaryEl) {
    summaryEl.textContent = totalOrders === 0
      ? 'Showing 0 orders'
      : `Showing ${start}–${end} of ${totalOrders} orders`;
  }
  if (indicatorEl) indicatorEl.textContent = `Page ${currentPage} of ${totalPages}`;
  if (prevBtn) prevBtn.disabled = currentPage <= 1;
  if (nextBtn) nextBtn.disabled = currentPage >= totalPages;
}

function renderOrdersTable(emptyMessage = 'No customer orders found matching this filter.') {
  const tbody = document.getElementById('ordersTableBody');
  updateTabCounts();
  updatePagination();

  if (!ordersData.length) {
    tbody.innerHTML = `
      <tr>
        <td colspan="9" style="text-align:center;padding:36px;color:#94a3b8;">
          ${esc(emptyMessage)}
        </td>
      </tr>
    `;
    return;
  }

  tbody.innerHTML = ordersData.map(o => {
    const itemCount = Array.isArray(o.order_items)
      ? o.order_items.reduce((s, i) => s + (i.quantity || 1), 0)
      : 1;

    const firstProduct = Array.isArray(o.order_items) && o.order_items[0]
      ? o.order_items[0].product_name
      : 'Artisanal Garment';

    const itemsSummary = itemCount > 1 ? `${firstProduct} +${itemCount - 1} more` : firstProduct;
    const cleanPhone = (o.customer_phone || '').replace(/[^0-9]/g, '');
    const waLink = cleanPhone ? `https://wa.me/${cleanPhone}` : '#';

    return `
      <tr>
        <td><strong>#${esc(o.order_number)}</strong></td>
        <td style="color:#64748b;font-size:0.8rem;">${formatDate(o.created_at)}</td>
        <td>
          <div style="font-weight:600;color:#0f172a;">${esc(o.customer_name)}</div>
          <div style="font-size:0.75rem;color:#94a3b8;">${esc(o.customer_email || '')}</div>
        </td>
        <td>
          <a href="${waLink}" target="_blank" rel="noopener" style="color:#059669;font-weight:600;text-decoration:none;display:inline-flex;align-items:center;gap:4px;">
            <svg width="12" height="12" viewBox="0 0 24 24" fill="currentColor"><path d="M12.031 6.172c-3.181 0-5.767 2.586-5.768 5.766-.001 1.298.38 2.27 1.019 3.287l-.711 2.598 2.669-.699c.969.53 1.771.815 2.791.815 3.179 0 5.767-2.587 5.768-5.766 0-3.18-2.588-5.766-5.768-5.766zm9.969 5.766c0 5.503-4.477 9.98-9.97 9.98-1.745 0-3.38-.453-4.81-1.246l-5.22 1.368 1.393-5.093c-.911-1.498-1.393-3.218-1.393-5.009 0-5.503 4.478-9.98 9.97-9.98 5.493 0 9.97 4.477 9.97 9.98z"/></svg>
            ${esc(o.customer_phone)}
          </a>
        </td>
        <td style="max-width:200px;overflow:hidden;text-overflow:ellipsis;white-space:nowrap;" title="${esc(itemsSummary)}">
          ${esc(itemsSummary)}
        </td>
        <td style="font-weight:700;color:#0f172a;">${formatPrice(o.total)}</td>
        <td>
          <span class="badge-payment ${o.payment_method === 'bank' ? 'bank' : ''}">
            ${o.payment_method === 'bank' ? 'Bank / Raast' : 'COD'}
          </span>
        </td>
        <td>
          <span class="badge-status ${esc(o.status)}">${esc(o.status)}</span>
        </td>
        <td>
          <button class="btn-view" data-id="${esc(o.id)}">Details →</button>
        </td>
      </tr>
    `;
  }).join('');

  tbody.querySelectorAll('.btn-view').forEach(btn => {
    btn.addEventListener('click', () => {
      const orderId = btn.getAttribute('data-id');
      const order = ordersData.find(o => o.id === orderId);
      if (order) openOrderModal(order);
    });
  });
}

// ==========================================================================
// ORDER DETAIL MODAL
// ==========================================================================

function setModalError(message) {
  const el = document.getElementById('modalErrorAlert');
  if (!el) return;
  if (!message) {
    el.style.display = 'none';
    el.textContent = '';
  } else {
    el.textContent = message;
    el.style.display = 'block';
  }
}

function openOrderModal(order) {
  setModalError('');
  const deliveryFee = order.delivery_fee ?? 0;

  document.getElementById('modalOrderNumber').textContent = `Order #${order.order_number}`;
  document.getElementById('modalOrderDate').textContent = `${formatDate(order.created_at)} (PKT)`;
  document.getElementById('modalCustName').textContent = order.customer_name;
  document.getElementById('modalCustPhone').textContent = order.customer_phone;
  document.getElementById('modalCustEmail').textContent = order.customer_email || 'No email provided';
  document.getElementById('modalCustAddress').textContent = order.customer_address;
  document.getElementById('modalNotes').textContent = order.notes || 'None';

  const cleanPhone = (order.customer_phone || '').replace(/[^0-9]/g, '');
  const waBtn = document.getElementById('modalWhatsAppBtn');
  if (cleanPhone) {
    waBtn.href = `https://wa.me/${cleanPhone}?text=${encodeURIComponent(`Salam ${order.customer_name}, regarding your ANRAAF order #${order.order_number}...`)}`;
    waBtn.style.display = 'inline-flex';
  } else {
    waBtn.style.display = 'none';
  }

  const badge = document.getElementById('modalBadgeStatus');
  badge.className = `badge-status ${order.status}`;
  badge.textContent = order.status.toUpperCase();

  document.getElementById('modalPaymentMethod').textContent =
    order.payment_method === 'bank' ? 'Direct Bank Transfer / Raast (WhatsApp)' : 'Cash on Delivery (COD)';
  document.getElementById('modalDeliverySummary').textContent = formatPrice(deliveryFee);

  const tbody = document.getElementById('modalItemsTableBody');
  const items = Array.isArray(order.order_items) ? order.order_items : [];

  tbody.innerHTML = items.map(item => `
    <tr>
      <td><strong>${esc(item.product_name)}</strong></td>
      <td style="text-align:center;">${esc(item.size || 'M')}</td>
      <td style="text-align:center;">${item.quantity || 1}</td>
      <td style="text-align:right;">${formatPrice(item.price_at_purchase)}</td>
      <td style="text-align:right;font-weight:600;">${formatPrice((item.price_at_purchase || 0) * (item.quantity || 1))}</td>
    </tr>
  `).join('');

  document.getElementById('modalDeliveryFee').textContent = formatPrice(deliveryFee);
  document.getElementById('modalOrderTotal').textContent = formatPrice(order.total);

  const transitions = {
    pending: ['confirmed', 'cancelled'],
    confirmed: ['shipped', 'cancelled'],
    shipped: ['delivered', 'cancelled'],
    delivered: [],
    cancelled: []
  };

  const actionsContainer = document.getElementById('modalStatusActions');
  const nextStatuses = transitions[order.status] || [];

  if (!nextStatuses.length) {
    actionsContainer.innerHTML = `<span style="font-size:0.8rem;color:#94a3b8;">Lifecycle complete (${esc(order.status)}).</span>`;
  } else {
    actionsContainer.innerHTML = nextStatuses.map(st => {
      const isCancel = st === 'cancelled';
      const btnClass = isCancel ? 'btn-white' : 'btn-primary';
      const label = `Mark as ${st.charAt(0).toUpperCase() + st.slice(1)}`;
      return `<button class="btn ${btnClass}" data-next-status="${st}" style="${isCancel ? 'color:#ef4444;border-color:#fca5a5;' : ''}">${label}</button>`;
    }).join('');

    actionsContainer.querySelectorAll('button').forEach(btn => {
      btn.addEventListener('click', async () => {
        const nextStatus = btn.getAttribute('data-next-status');
        if (nextStatus === 'cancelled' && !confirm('Are you sure you want to cancel this order?')) return;

        setModalError('');
        const allBtns = actionsContainer.querySelectorAll('button');
        allBtns.forEach(b => { b.disabled = true; });
        const origText = btn.textContent;
        btn.textContent = 'Saving…';

        try {
          await api(`/orders/${encodeURIComponent(order.id)}`, {
            method: 'PATCH',
            body: { from: order.status, status: nextStatus }
          });
          order.status = nextStatus;
          openOrderModal(order);
          await loadOrders();
        } catch (err) {
          setModalError(err.message || 'Unable to update order status.');
          allBtns.forEach(b => { b.disabled = false; });
          btn.textContent = origText;
        }
      });
    });
  }

  document.getElementById('orderModal').classList.add('open');
}

// ==========================================================================
// DATA LOADING
// ==========================================================================

async function loadOrders({ clearAlert = true } = {}) {
  try {
    const params = new URLSearchParams({ page: String(currentPage) });
    if (currentFilter) params.set('status', currentFilter);
    if (currentSearch) params.set('q', currentSearch);

    const ordersRes = await api(`/orders?${params.toString()}`);
    ordersData = Array.isArray(ordersRes.orders) ? ordersRes.orders : [];
    totalOrders = Number(ordersRes.total ?? ordersData.length);
    pageSize = Number(ordersRes.pageSize || 25);
    if (ordersRes.counts) {
      statusCounts = ordersRes.counts;
    } else {
      statusCounts = {
        all: totalOrders,
        pending: ordersData.filter(o => o.status === 'pending').length,
        confirmed: ordersData.filter(o => o.status === 'confirmed').length,
        shipped: ordersData.filter(o => o.status === 'shipped').length,
        delivered: ordersData.filter(o => o.status === 'delivered').length,
        cancelled: ordersData.filter(o => o.status === 'cancelled').length,
      };
    }

    setConnectionStatus(true, 'Connected');
    if (clearAlert) showStatusAlert('');
    renderOrdersTable();
    refreshCaptureStatus();
  } catch (err) {
    ordersData = [];
    totalOrders = 0;
    statusCounts = { all: 0, pending: 0, confirmed: 0, shipped: 0, delivered: 0, cancelled: 0 };
    setConnectionStatus(false, 'Unavailable');
    showStatusAlert(err.message || 'Unable to connect to the orders service.', 'error');
    renderOrdersTable('Orders could not be loaded.');
  }
}

async function refreshCaptureStatus() {
  const setupBtn = document.getElementById('btnSetupWebhook');
  if (!setupBtn) return;
  try {
    const status = await api('/status');
    setupBtn.style.display = status.orderCaptureConfigured ? 'none' : 'inline-flex';
  } catch {
    setupBtn.style.display = 'none';
  }
}

// ==========================================================================
// EVENT LISTENERS
// ==========================================================================

document.querySelectorAll('#orderStatusTabs .tab-btn').forEach(btn => {
  btn.addEventListener('click', () => {
    document.querySelectorAll('#orderStatusTabs .tab-btn').forEach(b => b.classList.remove('active'));
    btn.classList.add('active');
    currentFilter = btn.getAttribute('data-status') || '';
    currentPage = 1;
    loadOrders();
  });
});

function handleSearchInput(value) {
  const next = value.trim();
  const orderSearch = document.getElementById('orderSearch');
  const globalSearch = document.getElementById('globalSearch');
  if (orderSearch && orderSearch.value !== value) orderSearch.value = value;
  if (globalSearch && globalSearch.value !== value) globalSearch.value = value;

  clearTimeout(searchTimer);
  searchTimer = setTimeout(() => {
    currentSearch = next;
    currentPage = 1;
    loadOrders();
  }, 200);
}

document.getElementById('orderSearch')?.addEventListener('input', e => handleSearchInput(e.target.value));
document.getElementById('globalSearch')?.addEventListener('input', e => handleSearchInput(e.target.value));

document.addEventListener('keydown', e => {
  if ((e.metaKey || e.ctrlKey) && e.key.toLowerCase() === 'k') {
    e.preventDefault();
    document.getElementById('globalSearch')?.focus();
  }
});

document.getElementById('btnPrevPage')?.addEventListener('click', () => {
  if (currentPage > 1) {
    currentPage -= 1;
    loadOrders();
  }
});

document.getElementById('btnNextPage')?.addEventListener('click', () => {
  const totalPages = Math.max(1, Math.ceil(totalOrders / pageSize));
  if (currentPage < totalPages) {
    currentPage += 1;
    loadOrders();
  }
});

document.getElementById('btnRefresh')?.addEventListener('click', () => {
  loadOrders();
});

document.getElementById('btnSetupWebhook')?.addEventListener('click', async e => {
  const btn = e.currentTarget;
  const origHtml = btn.innerHTML;
  btn.disabled = true;
  btn.textContent = 'Configuring Webhook…';

  try {
    const res = await api('/setup-resend', { method: 'POST', body: {} });
    btn.style.display = 'none';
    showStatusAlert(
      res.alreadyConfigured
        ? 'Auto-capture webhook is already active. New orders from Resend will arrive automatically.'
        : 'Auto-capture enabled! Resend webhook registered—new orders will now appear automatically.',
      'success'
    );
  } catch (err) {
    showStatusAlert(err.message || 'Unable to enable auto-capture webhook.', 'error');
  } finally {
    btn.disabled = false;
    btn.innerHTML = origHtml;
  }
});

document.getElementById('btnImportEmails')?.addEventListener('click', async e => {
  const btn = e.currentTarget;
  const origHtml = btn.innerHTML;
  btn.disabled = true;
  btn.textContent = 'Importing from Resend…';

  try {
    let totalScanned = 0;
    let totalImported = 0;
    let after = null;
    for (let batch = 0; batch < 10; batch++) {
      const res = await api('/import', { method: 'POST', body: after ? { after } : {} });
      totalScanned += Number(res.scanned || 0);
      totalImported += Number(res.imported || 0);
      if (!res.next) break;
      after = res.next;
    }
    showStatusAlert(`Import complete: scanned ${totalScanned} emails, imported ${totalImported} new orders.`, 'success');
    await loadOrders({ clearAlert: false });
  } catch (err) {
    showStatusAlert(err.message || 'Unable to scan Resend emails right now.', 'error');
  } finally {
    btn.disabled = false;
    btn.innerHTML = origHtml;
  }
});

document.getElementById('btnExportCSV')?.addEventListener('click', () => {
  if (!ordersData.length) {
    showStatusAlert('No orders on this page to export.', 'info');
    return;
  }

  const headers = ['Order Number', 'Date', 'Customer Name', 'Phone', 'Email', 'Address', 'Total (PKR)', 'Payment', 'Status'];
  const csvEscape = val => `"${String(val ?? '').replace(/"/g, '""')}"`;
  const rows = ordersData.map(o => [
    csvEscape(o.order_number),
    csvEscape(o.created_at),
    csvEscape(o.customer_name),
    csvEscape(o.customer_phone),
    csvEscape(o.customer_email),
    csvEscape(o.customer_address),
    Number(o.total || 0),
    csvEscape(o.payment_method),
    csvEscape(o.status)
  ]);

  const csvContent = [headers.join(','), ...rows.map(r => r.join(','))].join('\n');
  const blob = new Blob([csvContent], { type: 'text/csv;charset=utf-8;' });
  const url = URL.createObjectURL(blob);
  const link = document.createElement('a');
  link.href = url;
  link.download = `anraaf_orders_${new Date().toISOString().slice(0, 10)}.csv`;
  document.body.appendChild(link);
  link.click();
  document.body.removeChild(link);
  URL.revokeObjectURL(url);
});

document.getElementById('modalCloseBtn')?.addEventListener('click', () => {
  document.getElementById('orderModal').classList.remove('open');
});

document.getElementById('orderModal')?.addEventListener('click', e => {
  if (e.target.id === 'orderModal') {
    document.getElementById('orderModal').classList.remove('open');
  }
});

document.getElementById('menuToggle')?.addEventListener('click', () => {
  document.getElementById('sidebar').classList.toggle('open');
});

loadOrders();
