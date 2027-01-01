// Snapshot 2027-01-01. See README for the query and scope of this comparison.
export const presidents = new Set(['PA607395','PA719412','PA720354','PA721202','PA722284','PA794994','PA795350','PA842311']);

// Diagnostic only. Restore point boundaries, not the original XML. A late
// interruption can have a rank after the start of the next point (S2026O1N220).
export function pointOrder(items) {
  const children = new Map([['', []]]);
  for (const item of items) if (item.nature === 'point') children.set(item.chemin, []);
  for (const item of items) {
    let parent = item.chemin;
    do { parent = parent.slice(0, parent.lastIndexOf('/')); } while (!children.has(parent));
    children.get(parent).push(item);
  }
  const ordered = [];
  function visit(path) {
    for (const item of children.get(path)) {
      ordered.push(item);
      if (item.nature === 'point') visit(item.chemin);
    }
  }
  visit('');
  return ordered;
}

export const content = source => source.texte?._ ?? source.texte ?? '';

// The normalized text does not retain every original paragraph and style.
export function commissionTokens(sources) {
  return sources.map(source => {
    const name = source.orateurs?.orateur?.[0]?.nom;
    const label = name ? `<strong>${name.replace(/\.$/, '')}.</strong> ` : '';
    const body = content(source).replace(/<br\s*\/>\s*<br\s*\/>/gi, '</p><p>')
      .replace(/<i>/g, '<em style="font-style:italic">').replace(/<\/i>/g, '</em>');
    return `<p>${label}${body}</p>`;
  }).join('');
}
