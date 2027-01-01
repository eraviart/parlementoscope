// Diagnostic only. No network, no modification of the published data.
import { createReadStream, readFileSync } from 'node:fs';
import { createInterface } from 'node:readline';
import { strict as assert } from 'node:assert';
import { countPlenaryReport, indexPublishedDeputies, newMeta, parseCommissionReport, recordSpeech } from './build-data.mjs';

import { plenaryTokens, replayPlenary, commissionTokens, presidents } from './compte-rendu-tokens.mjs';
const horsAgenda = 'CRCANR5L17S2027PO675659N011';
const published = JSON.parse(readFileSync(new URL('../data/parlementoscope.json', import.meta.url)));
const deputies = new Map(published.deputes.map(({id, nom, civ}) => [id, {
  id, nom, civ, commissionPresident: presidents.has(id), interventions: 0, mots: 0,
  interventionsCommission: 0, interventionsPleniere: 0, monthly: {}, themes: {},
  locations: {}, pointTitles: {}, commissionsParlees: {},
}]));
indexPublishedDeputies(deputies);
const meta = newMeta();

if (process.argv[3] === '--seances') {
  const digest = await replayPlenary(process.argv[2], xml => countPlenaryReport(xml, deputies, meta));
  assert.equal(meta.seances, published.couverture.seancesAnalysees);
  assert.equal(meta.interventionsPleniere, published.couverture.interventionsPleniere);
  assert.equal(meta.paragraphesQuestionsGouvernementExclus, published.couverture.paragraphesQuestionsGouvernementExclus);
  for (const dep of published.deputes) assert.equal(deputies.get(dep.id).interventionsPleniere, dep.interventionsPleniere, dep.id);
  console.log({digest, seances:meta.seances, interventions:meta.interventionsPleniere, deputes:deputies.size, questionsExclues:meta.paragraphesQuestionsGouvernementExclus});
  process.exitCode = 0;
} else {
  await compareAll();
}

function commission({jour, items}) {
  const html = commissionTokens(items.map(item => item.source));
  const speeches = parseCommissionReport(html, {date: jour}, deputies);
  meta.reunionsCommissionAnalysees++;
  if (speeches.length) meta.comptesRendusCommissionAvecDiscours++;
  for (const speech of speeches) recordSpeech(speech.dep, speech, meta);
}

async function compareAll() {
const seen = new Set();
assert(process.argv[2], 'Expected NDJSON from verifier_comptes_rendus_xvii');
for await (const line of createInterface({input:createReadStream(process.argv[2])})) {
  const report = JSON.parse(line);
  assert(!seen.has(report.uid));
  seen.add(report.uid);
  assert.equal(report.taille, report.items.length);
  if (report.uid.startsWith('CRS')) countPlenaryReport(plenaryTokens(report), deputies, meta);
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
}
