import { html, table } from './html.js';

const currencies = new Intl.NumberFormat('en-US', { style: 'currency', currency: 'USD' });
const measurements = new Intl.NumberFormat('en-US', { maximumFractionDigits: 4 });
const money = value => currencies.format(value);
const number = value => measurements.format(value);
const units = { sqft: 'sq ft', box: 'box', piece: 'piece' };
const dateWindow = (start, end) => start === end ? start : start + ' to ' + end;
const labels = {
  submitted: 'Submitted', quoted: 'Quote ready', negotiating: 'Negotiating', declined: 'Declined',
  rejected: 'Quote rejected', canceled: 'Canceled', accepted: 'Accepted', scheduled: 'Scheduled',
  in_progress: 'In progress', completed: 'Completed', quote_sent: 'Quote sent', counter: 'Counterproposal'
};

const status = key => html`<span class="status status-${key}">${labels[key]}</span>`;
export const token = req => html`<input type="hidden" name="csrf" value="${req.session.csrf}">`;

const action = (href, label) => html`<a class="button" href="${href}">${label}</a>`;
const quietLink = (href, label) => html`<a class="secondary button" href="${href}">${label}</a>`;

function heading(title, subtitle, control) {
  return html`<header class="page-title"><div><h1>${title}</h1>${subtitle && html`<p>${subtitle}</p>`}</div>${control}</header>`;
}

export function show(req, res, title, content, statusCode = 200) {
  const viewer = req.session?.viewer;
  const links = [
    ['/', 'Projects'], ['/catalog', 'Catalog'], ['/orders', 'Orders'],
    ...(viewer?.role === 'anna' ? [['/reports', 'Reports']] : [])
  ];
  return res.status(statusCode).type('html').send(html`<!doctype html>
    <html lang="en">
    <head>
      <meta charset="utf-8">
      <meta name="viewport" content="width=device-width, initial-scale=1">
      <title>${title} | Flooring Projects</title>
      <link rel="stylesheet" href="/app.css">
      <script src="/app.js" defer></script>
    </head>
    <body>
      <header class="topbar">
        <div class="topbar-inner">
          <a class="brand" href="/">Flooring Projects</a>
          ${viewer && html`<nav aria-label="Main navigation">${links.map(([href, label]) => {
            const active = href === '/' ? req.path === '/' || req.path.startsWith('/requests/') : req.path.startsWith(href);
            return html`<a href="${href}" aria-current="${active ? 'page' : 'false'}">${label}</a>`;
          })}</nav>
          <form class="account" method="post" action="/logout">
            ${token(req)}<span>${viewer.name}</span><button class="text-button">Sign out</button>
          </form>`}
        </div>
      </header>
      <main class="container ${viewer ? '' : 'signed-out'}">${content}</main>
    </body>
    </html>`.value);
}

export function messagePage(title, message, signedIn) {
  return html`${heading(title)}<div class="panel"><p>${message}</p>
    ${quietLink(signedIn ? '/' : '/login', signedIn ? 'Back to projects' : 'Back to sign in')}
  </div>`;
}

function field(label, name, options = {}) {
  const { type = 'text', value = '', required = false, maxLength, min, max, step, auto } = options;
  return html`<label>${label}
    <input name="${name}" type="${type}" value="${value}"
      ${required ? html`required` : ''}
      ${maxLength ? html`maxlength="${maxLength}"` : ''}
      ${min !== undefined ? html`min="${min}"` : ''}
      ${max !== undefined ? html`max="${max}"` : ''}
      ${step ? html`step="${step}"` : ''}
      ${auto ? html`autocomplete="${auto}"` : ''}>
  </label>`;
}

const numeric = (label, name, options = {}) => field(label, name, { type: 'number', min: 0, step: '0.01', ...options });
const dateField = (label, name, value, required = false) => field(label, name, { type: 'date', value, required });
const noteField = (label, name, value = '', required = false) => html`
  <label>${label}<textarea name="${name}" rows="3" maxlength="1000" ${required ? html`required` : ''}>${value}</textarea></label>`;

function select(label, name, options, selected, blankLabel) {
  return html`<label>${label}<select name="${name}" required>
    ${blankLabel && html`<option value="">${blankLabel}</option>`}
    ${options.map(([value, text]) => html`<option value="${value}" ${String(value) === String(selected) ? html`selected` : ''}>${text}</option>`)}
  </select></label>`;
}

export function authPage(req, register, message) {
  return html`<section class="panel auth-panel">
    ${heading(register ? 'Create an account' : 'Sign in')}
    ${message && html`<p class="error" role="alert">${message}</p>`}
    <form method="post" action="${register ? '/register' : '/login'}" class="stack">
      ${token(req)}
      ${register && html`<div class="form-grid">
        ${field('First name', 'firstName', { required: true, maxLength: 80, auto: 'given-name' })}
        ${field('Last name', 'lastName', { required: true, maxLength: 80, auto: 'family-name' })}
      </div>`}
      ${field('Email', 'email', { required: true, type: 'email', maxLength: 254, auto: 'username' })}
      <label>Password<input name="password" type="password" required maxlength="128"
        ${register ? html`minlength="8" autocomplete="new-password"` : html`autocomplete="current-password"`}></label>
      ${register && html`
        ${field('Address', 'address', { required: true, maxLength: 255, auto: 'street-address' })}
        ${field('Phone number', 'phone', { required: true, type: 'tel', maxLength: 32, auto: 'tel' })}
        ${select('Test card', 'card', [['4242', 'Visa ending in 4242'], ['4444', 'Mastercard ending in 4444']], '', 'Choose a test card')}
      `}
      <button class="button">${register ? 'Create account' : 'Sign in'}</button>
    </form>
    <p class="auth-switch">${register ? 'Already have an account?' : 'New client?'}
      <a href="${register ? '/login' : '/register'}">${register ? 'Sign in' : 'Create an account'}</a>
    </p>
  </section>`;
}

export function catalogPage(req, products) {
  const isAnna = req.session.viewer.role === 'anna';
  return html`${heading('Flooring catalog', null, isAnna && action('/catalog/new', 'Add product'))}
    ${products.length ? html`<div class="product-grid">${products.map(product => html`
      <article class="panel product">
        <div class="product-top"><span>${product.category}</span>${!product.active ? html`<span class="status">Archived</span>` : ''}</div>
        <h2>${product.name}</h2>
        <p>${product.brand} · ${product.material} · ${product.color}</p>
        ${product.length_in && html`<p>${number(product.length_in)} × ${number(product.width_in)} in.</p>`}
        ${product.coverage_sqft && product.pricing_unit !== 'sqft' && html`<p>${number(product.coverage_sqft)} sq ft per ${units[product.pricing_unit]}</p>`}
        ${product.description && html`<p class="product-description">${product.description}</p>`}
        <footer><strong>${money(product.unit_price)} / ${units[product.pricing_unit]}</strong>
          ${isAnna && quietLink('/catalog/' + product.id + '/edit', 'Edit')}
        </footer>
      </article>`)}</div>` : html`<p class="empty">The catalog has no products yet.</p>`}`;
}

export function productForm(req, product = {}) {
  return html`${heading(product.id ? 'Edit product' : 'Add product')}
    <form class="panel stack" method="post">
      ${token(req)}
      <div class="form-grid">
        ${field('Product name', 'name', { value: product.name, required: true, maxLength: 120 })}
        ${field('Category', 'category', { value: product.category, required: true, maxLength: 80 })}
        ${field('Brand', 'brand', { value: product.brand, required: true, maxLength: 100 })}
        ${field('Material or style', 'material', { value: product.material, required: true, maxLength: 100 })}
        ${field('Color', 'color', { value: product.color, required: true, maxLength: 80 })}
        ${numeric('Unit price ($)', 'price', { value: product.unit_price, min: 0.01, required: true })}
        ${select('Pricing unit', 'pricingUnit', [['sqft', 'Square foot'], ['box', 'Box'], ['piece', 'Piece']], product.pricing_unit || 'sqft')}
        ${numeric('Coverage in sq ft per box or piece', 'coverage', { value: product.coverage_sqft, min: 0.0001, step: '0.0001' })}
        ${numeric('Length (in.)', 'length', { value: product.length_in, min: 0.01 })}
        ${numeric('Width (in.)', 'width', { value: product.width_in, min: 0.01 })}
      </div>
      ${noteField('Description', 'description', product.description)}
      <label class="inline"><input type="checkbox" name="active" value="yes" ${product.active === 0 ? '' : html`checked`}> Available for new requests</label>
      <div class="actions"><button class="button">Save product</button><a href="/catalog">Back to catalog</a></div>
    </form>`;
}

export function projectsPage(req, projects) {
  const isAnna = req.session.viewer.role === 'anna';
  const headers = ['Project', ...(isAnna ? ['Client'] : []), 'Requested area', 'Budget', 'Status', 'Order'];
  const rows = projects.map(project => [
    html`<a href="/requests/${project.id}">${project.title}</a>`,
    ...(isAnna ? [project.client] : []), number(project.area_sqft) + ' sq ft', money(project.budget),
    status(project.status), project.order_id ? html`<a href="/orders/${project.order_id}">#${project.order_id}</a>` : '—'
  ]);
  return html`${heading(isAnna ? 'Project requests' : 'My projects', null, !isAnna && action('/requests/new', 'New request'))}
    ${table(headers, rows, 'There are no flooring requests yet.')}`;
}

function optionsForProducts(products) {
  return products.map(product => [
    product.id, product.name + ' · ' + money(product.unit_price) + '/' + units[product.pricing_unit]
  ]);
}

function roomFields(products) {
  return html`<fieldset data-room class="panel room">
    <legend>Room</legend>
    <div class="form-grid">
      ${field('Room or area name', 'roomName[]', { required: true, maxLength: 100 })}
      ${select('Flooring product', 'product[]', optionsForProducts(products), null, 'Select a product')}
      ${numeric('Length (ft)', 'length[]', { min: 0.01 })}
      ${numeric('Width (ft)', 'width[]', { min: 0.01 })}
      ${numeric('Or enter total square feet', 'area[]', { min: 0.01 })}
      ${field('Current flooring', 'currentFloor[]', { maxLength: 100 })}
      ${select('Remove existing floor?', 'removal[]', [['no', 'No'], ['yes', 'Yes']], 'no')}
      ${field('Installation pattern', 'pattern[]', { maxLength: 100 })}
    </div>
    <button class="text-button" type="button" data-remove-room>Remove room</button>
  </fieldset>`;
}

export function requestForm(req, products) {
  if (!products.length) return html`${heading('New flooring request')}<p class="empty">There are no available flooring products.</p>`;
  return html`${heading('New flooring request')}
    <form method="post" action="/requests" enctype="multipart/form-data" class="stack">
      ${token(req)}
      <section class="panel stack">
        <div class="form-grid">
          ${field('Project name', 'title', { required: true, maxLength: 120 })}
          ${field('Service address', 'address', { required: true, maxLength: 255, auto: 'street-address' })}
          ${dateField('Preferred start date', 'preferredStart', '', true)}
          ${dateField('Preferred end date', 'preferredEnd')}
          ${numeric('Budget ($)', 'budget', { required: true })}
        </div>
        ${noteField('Project notes', 'notes')}
        <label>Photos <small>Up to five JPEG, PNG or WebP files, 3 MB each.</small>
          <input name="photos" type="file" multiple accept="image/jpeg,image/png,image/webp">
        </label>
      </section>
      <section class="stack">
        <div class="section-title"><h2>Rooms</h2><button type="button" class="secondary button" data-add-room>Add room</button></div>
        <div class="stack" data-rooms>${roomFields(products)}</div>
        <template id="room-template">${roomFields(products)}</template>
      </section>
      <div class="actions"><button class="button">Submit request</button><a href="/">Back to projects</a></div>
    </form>`;
}

const facts = entries => html`<dl class="facts">${entries.map(([label, value]) => html`
  <div><dt>${label}</dt><dd>${value}</dd></div>`)}</dl>`;

function quoteDetails(quote, rooms, current) {
  return html`<details class="panel quote" ${current ? html`open` : ''}>
    <summary><strong>Quote ${quote.version}</strong><span>${quote.created_at}</span><strong>${money(quote.total_price)}</strong></summary>
    <p>Installation ${dateWindow(quote.installation_start, quote.installation_end)}</p>
    ${quote.note && html`<p class="preserve-lines">${quote.note}</p>`}
    ${table(['Room', 'Product', 'Waste', 'Quantity', 'Unit price', 'Material cost'], quote.materials.map(item => [
      rooms.find(room => room.id === item.room_id)?.name, item.product_name, number(item.waste_percent) + '%',
      number(item.estimated_quantity) + ' ' + units[item.pricing_unit], money(item.unit_price), money(item.material_cost)
    ]))}
    ${facts([
      ['Materials', money(quote.material_cost)], ['Labor', money(quote.labor_cost)],
      ...quote.charges.map(charge => [charge.label, money(charge.amount)]), ['Total', money(quote.total_price)]
    ])}
  </details>`;
}

function requesterActions(req, project, latest) {
  if (!['submitted', 'quoted', 'negotiating'].includes(project.status)) return '';
  const endpoint = '/requests/' + project.id + '/respond';
  if (req.session.viewer.role === 'anna') {
    return html`<section class="panel stack">
      <h2>Respond to request</h2>
      <div>${action('/requests/' + project.id + '/quote', latest ? 'Revise quote' : 'Create quote')}</div>
      <details><summary>Decline request</summary>
        <form method="post" action="${endpoint}" class="stack">
          ${token(req)}${noteField('Reason', 'note', '', true)}
          <div><button class="secondary button" name="action" value="decline">Decline request</button></div>
        </form>
      </details>
    </section>`;
  }
  return html`<section class="panel stack">
    <h2>Respond to request</h2>
    ${project.status === 'quoted' && latest && html`
      <form method="post" action="${endpoint}" class="actions">
        ${token(req)}<input type="hidden" name="quoteId" value="${latest.id}">
        <button class="button" name="action" value="accept">Accept quote ${latest.version}</button>
        <button class="secondary button" name="action" value="reject">Reject quote</button>
      </form>
      <form method="post" action="${endpoint}" class="stack">
        ${token(req)}<input type="hidden" name="quoteId" value="${latest.id}">
        ${noteField('Counterproposal', 'note', '', true)}
        <div><button class="secondary button" name="action" value="counter">Send counterproposal</button></div>
      </form>`}
    <form method="post" action="${endpoint}">
      ${token(req)}<button class="text-button" name="action" value="cancel">Cancel request</button>
    </form>
  </section>`;
}

export function requestPage(req, { project, rooms, photos, quotes, events, order }) {
  return html`${heading(project.title, 'Request #' + project.id, status(project.status))}
    <div class="stack">
      <section class="panel">
        <h2>Request details</h2>
        ${facts([
          ['Client', project.client], ['Service address', project.service_address],
          ['Preferred installation', dateWindow(project.preferred_start, project.preferred_end)],
          ['Budget', money(project.budget)],
          ['Requested area', number(rooms.reduce((sum, room) => sum + Number(room.area_sqft), 0)) + ' sq ft']
        ])}
        ${project.notes && html`<p class="preserve-lines">${project.notes}</p>`}
        ${order && quietLink('/orders/' + order.id, 'View order #' + order.id)}
      </section>
      <section><h2>Rooms</h2>${table(['Room', 'Area', 'Requested floor', 'Current floor', 'Removal', 'Pattern'], rooms.map(room => [
        room.name, number(room.area_sqft) + ' sq ft', room.product_name, room.current_floor || '—',
        room.remove_existing ? 'Yes' : 'No', room.pattern || '—'
      ]))}</section>
      ${photos.length ? html`<section><h2>Project photos</h2><div class="photo-grid">${photos.map(photo => {
        const url = '/requests/' + project.id + '/photos/' + photo.id;
        return html`<a href="${url}"><img src="${url}" alt="Project photo ${photo.position}" loading="lazy"></a>`;
      })}</div></section>` : ''}
      ${requesterActions(req, project, quotes[0])}
      <section class="stack"><h2>Quote history</h2>
        ${quotes.length ? quotes.map((quote, index) => quoteDetails(quote, rooms, index === 0)) : html`<p class="empty">No quotes have been sent.</p>`}
      </section>
      ${events.length ? html`<section><h2>Activity</h2>${table(['Date', 'From', 'Activity', 'Response'], events.map(event => [
        event.created_at, event.actor, labels[event.type] + (event.version ? ' · Quote ' + event.version : ''),
        event.note ? html`<span class="preserve-lines">${event.note}</span>` : '—'
      ]))}</section>` : ''}
    </div>`;
}

export function quoteForm(req, { project, rooms, products, prior, chargeLabels }) {
  const priorCharges = new Map(prior?.charges.map(charge => [charge.label, Math.abs(charge.amount)]));
  return html`${heading(prior ? 'Revise quote' : 'Create quote', project.title)}
    <form method="post" class="stack">
      ${token(req)}
      <section class="panel stack">
        <h2>Installation and labor</h2>
        <div class="form-grid">
          ${dateField('Start date', 'installStart', prior?.installation_start ?? project.preferred_start, true)}
          ${dateField('End date', 'installEnd', prior?.installation_end ?? project.preferred_end)}
          ${numeric('Labor cost ($)', 'labor', { value: prior?.labor_cost, required: true })}
        </div>
        ${noteField('Quote note', 'note')}
      </section>
      ${rooms.map(room => {
        const earlier = prior?.materials.find(item => item.room_id === room.id);
        const available = products.filter(product => product.active || product.id === room.product_id);
        const selected = available.some(product => product.id === earlier?.product_id) ? earlier.product_id : room.product_id;
        return html`<fieldset class="panel room"><legend>${room.name} · ${number(room.area_sqft)} sq ft</legend>
          <div class="form-grid">
            ${select('Flooring product', 'product_' + room.id, optionsForProducts(available), selected)}
            ${numeric('Waste (%)', 'waste_' + room.id, { value: earlier?.waste_percent ?? 10, max: 100, required: true })}
          </div>
        </fieldset>`;
      })}
      <section class="panel stack">
        <h2>Other charges</h2>
        <div class="form-grid">${chargeLabels.map(([key, label]) => numeric(label + ' ($)', key, { value: priorCharges.get(label) }))}</div>
      </section>
      <div class="actions"><button class="button">Send quote</button><a href="/requests/${project.id}">Back to request</a></div>
    </form>`;
}

export function ordersPage(req, orders) {
  const anna = req.session.viewer.role === 'anna';
  const headers = ['Order', 'Project', ...(anna ? ['Client'] : []), 'Scheduled installation', 'Agreed price', 'Status'];
  return html`${heading(anna ? 'Installation orders' : 'My orders')}
    ${table(headers, orders.map(order => [
      html`<a href="/orders/${order.id}">#${order.id}</a>`, order.title, ...(anna ? [order.client] : []),
      dateWindow(order.installation_start, order.installation_end), money(order.total_price), status(order.status)
    ]), 'There are no installation orders yet.')}`;
}

function installationControls(req, order, materials) {
  if (req.session.viewer.role !== 'anna' || !['scheduled', 'in_progress'].includes(order.status)) return '';
  const endpoint = '/orders/' + order.id + '/installation';
  const today = new Date().toLocaleDateString('sv-SE');
  return html`<section class="panel stack">
    <h2>Installation</h2>
    <form method="post" action="${endpoint}" class="actions">
      ${token(req)}
      ${order.status === 'scheduled' && html`<button class="button" name="action" value="start">Start installation</button>`}
      <button class="secondary button" name="action" value="cancel">Cancel order</button>
    </form>
    <details>
      <summary>Record completion</summary>
      <form method="post" action="${endpoint}" class="stack">
        ${token(req)}
        ${dateField('Actual installation date', 'installDate', today, true)}
        ${materials.map(item => html`<fieldset class="panel">
          <legend>${item.room_name} · ${item.product_name}</legend>
          <div class="form-grid">
            ${numeric('Installed square feet', 'area_' + item.id, { required: true })}
            ${numeric('Material used (' + units[item.pricing_unit] + ')', 'quantity_' + item.id, { required: true })}
          </div>
        </fieldset>`)}
        ${noteField('Completion notes', 'notes')}
        <div><button class="button" name="action" value="complete">Complete installation</button></div>
      </form>
    </details>
  </section>`;
}

function billForm(req, endpoint, kind, label, { current, amount, note, required = false } = {}) {
  return html`<form method="post" action="${endpoint}" class="stack">
    ${token(req)}
    ${current && html`<input type="hidden" name="versionId" value="${current.id}">`}
    ${amount !== undefined && numeric('Bill amount ($)', 'totalDue', { value: amount, required: true })}
    ${note && noteField(note, 'note', '', required)}
    <div><button class="button" name="action" value="${kind}">${label}</button></div>
  </form>`;
}

function billSection(req, order, { bill, versions, events, payment, last4 }) {
  if (order.status !== 'completed') return '';
  const anna = req.session.viewer.role === 'anna';
  const endpoint = '/orders/' + order.id + '/billing';
  if (!bill) return anna ? html`<section class="panel stack"><h2>Billing</h2>
    ${billForm(req, endpoint, 'issue', 'Issue bill', { amount: order.total_price, note: 'Bill note' })}
  </section>` : html`<section class="panel"><h2>Billing</h2><p>A bill has yet to be issued.</p></section>`;

  const current = versions[0];
  const labels = { issued: 'Issued', disputed: 'Disputed', reply: 'Reply', revised: 'Revised', paid: 'Payment' };
  return html`<section class="panel stack" id="billing">
    <h2>Bill #${bill.id}</h2>
    ${facts([
      ['Status', { open: 'Open', disputed: 'Disputed', paid: 'Paid' }[bill.status]],
      ['Latest amount', money(current.total_due)],
      ...(payment ? [['Amount paid', money(payment.amount)], ['Paid at', payment.paid_at]] : [])
    ])}
    ${bill.status !== 'paid' && (anna
      ? html`<details><summary>Revise bill</summary>
          ${billForm(req, endpoint, 'revise', 'Send revised bill', { current, amount: current.total_due, note: 'Reason for revision' })}
        </details>
        ${bill.status === 'disputed' && billForm(req, endpoint, 'reply', 'Reply to dispute', { current, note: 'Reply', required: true })}`
      : html`${last4 && billForm(req, endpoint, 'pay', 'Pay with test card ending in ' + last4, { current })}
        ${bill.status === 'open' && html`<details><summary>Dispute bill</summary>
          ${billForm(req, endpoint, 'dispute', 'Send dispute', { current, note: 'Dispute reason', required: true })}
        </details>`}`)}
    <h2>Bill versions</h2>
    ${table(['Version', 'Date', 'Amount', 'Note'], versions.map(version => [
      version.version, version.created_at, money(version.total_due),
      version.note ? html`<span class="preserve-lines">${version.note}</span>` : '—'
    ]))}
    <h2>Billing activity</h2>
    ${table(['Date', 'From', 'Action', 'Version', 'Note'], events.map(event => [
      event.created_at, event.actor, labels[event.type], event.version,
      event.note ? html`<span class="preserve-lines">${event.note}</span>` : '—'
    ]))}
  </section>`;
}

export function orderPage(req, order, materials, billing) {
  return html`${heading('Order #' + order.id, order.title, status(order.status))}
    <div class="stack">
      <section class="panel">
        ${facts([
          ['Client', order.client], ['Service address', order.service_address], ['Accepted quote', 'Version ' + order.version],
          ['Agreed price', money(order.total_price)], ['Accepted', order.accepted_at],
          ['Scheduled installation', dateWindow(order.installation_start, order.installation_end)],
          ...(order.actual_installation_date ? [['Actual installation', order.actual_installation_date]] : []),
          ...(order.completed_at ? [['Completed', order.completed_at]] : [])
        ])}
        ${order.completion_notes && html`<p class="preserve-lines">${order.completion_notes}</p>`}
        ${quietLink('/requests/' + order.request_id, 'View request and quotes')}
      </section>
      <section><h2>Materials by room</h2>
        ${table(['Room', 'Product', 'Estimated quantity', 'Actual quantity', 'Installed area'], materials.map(item => [
          item.room_name, item.product_name, number(item.estimated_quantity) + ' ' + units[item.pricing_unit],
          item.actual_quantity === null ? '—' : number(item.actual_quantity) + ' ' + units[item.pricing_unit],
          item.installed_sqft === null ? '—' : number(item.installed_sqft) + ' sq ft'
        ]))}
      </section>
      ${installationControls(req, order, materials)}
      ${billSection(req, order, billing)}
    </div>`;
}

export function reportsPage(req, reports, selected, month, rows, fields) {
  const headings = fields.map(column => column.name);
  const monetary = new Set(['Total paid', 'Quoted amount', 'Agreed price', 'Additional material cost', 'Amount due']);
  const values = rows.map(row => headings.map(name => monetary.has(name) ? money(row[name]) : row[name]));
  return html`${heading('Reports')}
    <div class="reports-layout">
      <nav class="report-nav" aria-label="Reports">${reports.map(report => html`
        <a aria-current="${report.number === selected.number ? 'page' : 'false'}" href="/reports/${report.number}">${report.title}</a>`)}</nav>
      <section class="stack">
        <h2>${selected.title}</h2>
        ${selected.number === 3 ? html`<form class="panel actions" method="get">
          ${field('Month', 'month', { type: 'month', value: month, required: true })}
          <button class="button">Run report</button>
        </form>` : ''}
        ${table(headings, values)}
        <details class="panel"><summary>SQL statement</summary><pre>${selected.sql}</pre></details>
      </section>
    </div>`;
}
