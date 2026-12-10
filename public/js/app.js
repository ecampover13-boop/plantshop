(() => {
  const $ = (s, r = document) => r.querySelector(s), $$ = (s, r = document) => [...r.querySelectorAll(s)];
  const money = (n) => '$' + Number(n).toFixed(2);
  const csrf = () => document.querySelector('meta[name="csrf-token"]')?.content || '';
  const post = (url, body) => fetch(url, { method: 'POST', headers: { 'Content-Type': 'application/json', Accept: 'application/json', 'CSRF-Token': csrf() }, body: JSON.stringify(body) }).then(async (r) => ({ status: r.status, ...(await r.json().catch(() => ({ ok: false, error: 'Respuesta no válida del servidor' }))) }));

  // ===== Ventanas emergentes (Bootstrap Modal) =====
  const ICONS = { success: ['fa-circle-check', 'ok', '¡Listo!'], error: ['fa-circle-xmark', 'err', 'Ocurrió un error'], warning: ['fa-triangle-exclamation', 'warn', 'Atención'], info: ['fa-circle-info', 'info', 'Información'] };
  const norm = (t) => (t === 'danger' ? 'error' : ICONS[t] ? t : 'info');
  function psModal({ type = 'info', title, text = '', confirm = false, okText = 'Aceptar', cancelText = 'Cancelar' }) {
    return new Promise((resolve) => {
      const el = $('#psModal'); if (!el || !window.bootstrap) { if (confirm) return resolve(window.confirm(text)); window.alert(text); return resolve(true); }
      const t = norm(type); const [ic, cls, def] = ICONS[t];
      $('#psIcon').className = `ps-icon ${cls}`; $('#psIcon').innerHTML = `<i class="fa-solid ${ic}"></i>`;
      $('#psTitle').textContent = title || def; $('#psText').textContent = text;
      $('#psOk').textContent = okText; $('#psCancel').textContent = cancelText; $('#psCancel').hidden = !confirm;
      const modal = window.bootstrap.Modal.getOrCreateInstance(el); let answer = false;
      const ok = () => { answer = true; modal.hide(); }, cancel = () => modal.hide();
      const done = () => { $('#psOk').removeEventListener('click', ok); $('#psCancel').removeEventListener('click', cancel); resolve(answer); };
      $('#psOk').addEventListener('click', ok); $('#psCancel').addEventListener('click', cancel);
      el.addEventListener('hidden.bs.modal', done, { once: true }); modal.show();
      setTimeout(() => $('#psOk').focus(), 300);
    });
  }
  window.psModal = psModal;
  // Mensajes enviados por el servidor (registro exitoso, ingreso, errores, etc.)
  document.addEventListener('DOMContentLoaded', () => {
    const d = $('#flash-data'); if (!d) return;
    try { const f = JSON.parse(d.dataset.flash); psModal({ type: f.type, title: f.title, text: f.text }); } catch (e) { /* sin mensaje */ }
  });
  // Confirmación antes de acciones destructivas: <form data-confirm="¿Eliminar?">
  document.addEventListener('submit', async (e) => {
    const f = e.target; if (!f.matches || !f.matches('form[data-confirm]') || f.dataset.ok) return;
    e.preventDefault();
    if (await psModal({ type: 'warning', title: 'Confirmar acción', text: f.dataset.confirm, confirm: true, okText: 'Sí, continuar' })) { f.dataset.ok = '1'; f.submit(); }
  });

  function toast(msg, ok = true) {
    let box = $('.toast-ps'); if (!box) { box = document.createElement('div'); box.className = 'toast-ps'; document.body.appendChild(box); }
    const t = document.createElement('div'); t.className = `alert alert-${ok ? 'success' : 'danger'} shadow mb-2`; t.textContent = msg; box.appendChild(t);
    setTimeout(() => t.remove(), 3200);
  }
  const setBadge = (n) => { const b = $('#cart-count'); if (b) { b.textContent = n; b.hidden = !n; } };

  // Añadir al carrito (tarjetas y detalle)
  document.addEventListener('click', async (e) => {
    const btn = e.target.closest('[data-add]'); if (!btn) return;
    const qtyInput = $('#qty'); const quantity = btn.dataset.single ? parseInt(qtyInput?.value) || 1 : 1;
    const r = await post('/cart/add', { product_id: btn.dataset.add, quantity });
    if (r.login) return (location.href = '/login');
    r.ok ? (setBadge(r.count), toast('Añadido al carrito')) : psModal({ type: 'error', title: 'No se pudo añadir', text: r.error });
  });

  // Selector de cantidad (detalle)
  $$('.qty').forEach((q) => {
    const i = $('input', q), max = parseInt(i.max) || 99;
    q.addEventListener('click', (e) => {
      const d = e.target.closest('[data-d]'); if (!d) return;
      i.value = Math.min(max, Math.max(1, (parseInt(i.value) || 1) + parseInt(d.dataset.d)));
      if (q.dataset.cart) i.dispatchEvent(new Event('change'));
    });
  });

  // Carrito: actualizar / eliminar con Fetch
  function paint(cart) {
    $('#c-sub').textContent = money(cart.subtotal); $('#c-tax').textContent = money(cart.tax); $('#c-total').textContent = money(cart.total);
    cart.items.forEach((i) => { const l = $(`[data-line="${i.product_id}"]`); if (l) $('.line-total', l).textContent = money(i.price * i.quantity); });
    setBadge(cart.count); if (!cart.items.length) location.reload();
  }
  $$('.qty[data-cart] input').forEach((i) => i.addEventListener('change', async () => {
    const pid = i.closest('[data-line]').dataset.line;
    const r = await post('/cart/update', { product_id: pid, quantity: i.value });
    if (r.ok) paint(r.cart); else { await psModal({ type: 'error', title: 'No se pudo actualizar', text: r.error }); location.reload(); }
  }));
  $$('[data-remove]').forEach((b) => b.addEventListener('click', async () => {
    const r = await post('/cart/remove', { product_id: b.dataset.remove });
    if (r.ok) { $(`[data-line="${b.dataset.remove}"]`).remove(); paint(r.cart); }
  }));

  // Galería
  $$('.thumb').forEach((t) => t.addEventListener('click', () => { $('#main-img').src = t.src; $$('.thumb').forEach((x) => x.classList.remove('on')); t.classList.add('on'); }));

  // Filtro de precio
  const lo = $('#min'), hi = $('#max');
  if (lo && hi) {
    const out = $('#price-out'), sync = (src) => {
      if (+lo.value > +hi.value) (src === lo ? (hi.value = lo.value) : (lo.value = hi.value));
      out.textContent = `${money(lo.value)} – ${money(hi.value)}`;
    };
    [lo, hi].forEach((r) => r.addEventListener('input', () => sync(r))); sync();
  }
  $$('.autosubmit').forEach((s) => s.addEventListener('change', () => s.form.submit()));

  // Newsletter
  $$('.newsletter-form').forEach((f) => f.addEventListener('submit', async (e) => {
    e.preventDefault(); const r = await post('/newsletter', { email: f.email.value }); psModal({ type: r.ok ? 'success' : 'error', title: r.ok ? '¡Suscripción exitosa!' : 'No se pudo suscribir', text: r.ok ? r.message : r.error }); if (r.ok) f.reset();
  }));

  // Validación del cliente (Bootstrap)
  $$('.needs-validation').forEach((f) => f.addEventListener('submit', (e) => {
    const pw = $('[name=password]', f), cf = $('[name=confirm]', f);
    if (pw && cf) cf.setCustomValidity(pw.value === cf.value ? '' : 'No coinciden');
    if (!f.checkValidity()) { e.preventDefault(); e.stopPropagation(); const names = [...f.querySelectorAll(':invalid')].map((i) => (i.labels && i.labels[0] ? i.labels[0].textContent : i.name)).filter(Boolean); psModal({ type: 'warning', title: 'Revisa el formulario', text: 'Corrige los campos marcados: ' + [...new Set(names)].join(', ') + '.' }); }
    f.classList.add('was-validated');
  }));

  // Carrusel de la página de inicio
  const slider = $('#slider');
  if (slider) { $('#prev')?.addEventListener('click', () => slider.scrollBy({ left: -280, behavior: 'smooth' })); $('#next')?.addEventListener('click', () => slider.scrollBy({ left: 280, behavior: 'smooth' })); }
  // Miniaturas que no existen se ocultan
  $$('.thumb').forEach((img) => { const hide = () => img.remove(); img.addEventListener('error', hide); if (img.complete && img.naturalWidth === 0) hide(); });

  // Selector de imagen en admin
  const sel = $('#img-select'), url = $('#image_url'), prev = $('#img-prev');
  if (sel && url) { sel.addEventListener('change', () => { if (sel.value) { url.value = sel.value; prev.src = sel.value; } }); url.addEventListener('input', () => (prev.src = url.value)); }
})();
