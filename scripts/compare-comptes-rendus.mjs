// Diagnostic only. No network, no modification of the published data.
import { createReadStream, readFileSync } from 'node:fs';
import { createInterface } from 'node:readline';
import { strict as assert } from 'node:assert';
import { countPlenaryReport, indexPublishedDeputies, newMeta, parseCommissionReport, recordSpeech } from './build-data.mjs';

// Snapshot 2027-01-01. See README for the query and scope of this comparison.
const presidents = new Set(['PA607395','PA719412','PA720354','PA721202','PA722284','PA794994','PA795350','PA842311']);
const horsAgenda = 'CRCANR5L17S2027PO675659N011';
const published = JSON.parse(readFileSync(new URL('../data/parlementoscope.json', import.meta.url)));
const deputies = new Map(published.deputes.map(({id, nom, civ}) => [id, {
  id, nom, civ, commissionPresident: presidents.has(id), interventions: 0, mots: 0,
  interventionsCommission: 0, interventionsPleniere: 0, monthly: {}, themes: {},
  locations: {}, pointTitles: {}, commissionsParlees: {},
}]));
indexPublishedDeputies(deputies);
const meta = newMeta();
const content = source => source.texte?._ ?? source.texte ?? '';

// Only rebuild the tokens consumed by the existing counter. These are not source documents.
function plenary({jour, items}) {
  let xml = `<dateSeance>${jour.replaceAll('-', '')}</dateSeance>`;
  const stack = [];
  for (const {chemin, nature, source} of items) {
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
  countPlenaryReport(xml + '</point>'.repeat(stack.length), deputies, meta);
}

function commission({jour, items}) {
  const html = items.map(({source}) => {
    const name = source.orateurs?.orateur?.[0]?.nom;
    const label = name ? `<strong>${name.replace(/\.$/, '')}.</strong> ` : '';
    const body = content(source).replace(/<br\s*\/>\s*<br\s*\/>/gi, '</p><p>')
      .replace(/<i>/g, '<em style="font-style:italic">').replace(/<\/i>/g, '</em>');
    return `<p>${label}${body}</p>`;
  }).join('');
  const speeches = parseCommissionReport(html, {date: jour}, deputies);
  meta.reunionsCommissionAnalysees++;
  if (speeches.length) meta.comptesRendusCommissionAvecDiscours++;
  for (const speech of speeches) recordSpeech(speech.dep, speech, meta);
}

const seen = new Set();
assert(process.argv[2], 'Expected NDJSON from verifier_comptes_rendus_xvii');
for await (const line of createInterface({input:createReadStream(process.argv[2])})) {
  const report = JSON.parse(line);
  assert(!seen.has(report.uid));
  seen.add(report.uid);
  assert.equal(report.taille, report.items.length);
  if (report.uid.startsWith('CRS')) plenary(report);
  else if (report.uid !== horsAgenda) commission(report);
}
for (const key of ['seances','reunionsCommissionAnalysees','comptesRendusCommissionAvecDiscours','paragraphesQuestionsGouvernementExclus','interventionsPleniere','interventionsCommission']) {
  console.log(key, meta[key], '/', published.couverture[key === 'seances' ? 'seancesAnalysees' : key]);
}
for (const key of ['interventionsPleniere','interventionsCommission','mots']) {
  const deltas = published.deputes.map(dep => deputies.get(dep.id)[key] - dep[key]);
  console.log(key, 'principaux écarts', published.deputes.map(({id}, i) => [id, deltas[i]]).filter(([,n]) => n).sort((a,b) => Math.abs(b[1]) - Math.abs(a[1])).slice(0, 5));
  console.log(key, 'identiques', deltas.filter(n => n === 0).length, '/', deputies.size, 'écart absolu cumulé', deltas.reduce((s,n) => s + Math.abs(n), 0));
}
assert.equal(meta.seances, published.couverture.seancesAnalysees);
assert.equal(meta.reunionsCommissionAnalysees, published.couverture.reunionsCommissionAnalysees);
if (published.deputes.some(dep => dep.interventionsPleniere !== deputies.get(dep.id).interventionsPleniere || dep.interventionsCommission !== deputies.get(dep.id).interventionsCommission)) process.exitCode = 1;
