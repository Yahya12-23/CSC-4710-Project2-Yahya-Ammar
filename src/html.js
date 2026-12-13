class Markup {
  constructor(value) {
    this.value = value;
  }
}

const entities = { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' };

function render(value) {
  if (value == null || typeof value === 'boolean') return '';
  if (value instanceof Markup) return value.value;
  if (Array.isArray(value)) return value.map(render).join('');
  return String(value ?? '').replace(/[&<>"']/g, character => entities[character]);
}

export function html(parts, ...values) {
  let value = parts[0];
  for (const [index, item] of values.entries()) value += render(item) + parts[index + 1];
  return new Markup(value);
}

export function table(headers, rows, empty = 'No matching results.') {
  if (!rows.length) return html`<p class="empty">${empty}</p>`;
  return html`
    <div class="table-scroll">
      <table>
        <thead><tr>${headers.map(heading => html`<th scope="col">${heading}</th>`)}</tr></thead>
        <tbody>${rows.map(row => html`<tr>${row.map(value => html`<td>${value}</td>`)}</tr>`)}</tbody>
      </table>
    </div>`;
}
