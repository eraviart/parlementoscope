import { createHash } from 'node:crypto';
import { createReadStream } from 'node:fs';
import { createInterface } from 'node:readline';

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

// Only rebuild the tokens consumed by the existing counter. These are not source documents.
export function plenaryTokens({jour, items}) {
  let xml = `<dateSeance>${jour.replaceAll('-', '')}</dateSeance>`;
  const stack = [];
  for (const {chemin, nature, source} of pointOrder(items)) {
    while (stack.length && !chemin.startsWith(stack.at(-1) + '/')) {
      stack.pop();
      xml += '</point>';
    }
    if (nature !== 'point' && nature !== 'paragraphe') continue;
    const attrs = ['nivpoint','code_grammaire','id_acteur','code_style'].filter(k => source[k])
      .map(k => `${k}="${String(source[k]).replace(/["<>]/g, '')}"`).join(' ');
    xml += `<${nature} ${attrs}>`;
    const quality = source.orateurs?.orateur?.[0]?.qualite;
    if (quality) xml += `<qualite>${quality}</qualite>`;
    if (source.texte) xml += `<texte>${content(source)}</texte>`;
    if (nature === 'point') stack.push(chemin);
    else xml += '</paragraphe>';
  }
  return xml + '</point>'.repeat(stack.length);
}

// Only the audited, plenary-only MCP export is eligible for the candidate build.
export async function replayPlenary(file, count) {
  const input = createReadStream(file);
  const hash = createHash('sha256');
  input.on('data', chunk => hash.update(chunk));
  const seen = new Set();
  for await (const line of createInterface({input})) {
    const report = JSON.parse(line);
    if (!/^CRSANR5L17S\d{4}[A-Z]\d+N\d+$/.test(report.uid) || seen.has(report.uid) ||
        report.taille !== report.items.length || report.items.some((p,i) => p.rang !== i+1)) {
      throw new Error('Séance incohérente, dupliquée ou incomplète');
    }
    seen.add(report.uid);
    count(plenaryTokens(report));
  }
  const digest = hash.digest('hex');
  if (seen.size !== 706 || digest !== '940e74f6e82acf9ed3ed75c7dbc5330f6a75b7dc4b57b3d1f10881b4e69b3b1e') {
    throw new Error('Export différent du lot MCP vérifié : aucune publication');
  }
  return digest;
}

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
