// Local differential harness. Run with tsx and a trusted Tricoteuses Assemblée checkout.
import assert from 'node:assert/strict';
import { readFileSync, readdirSync } from 'node:fs';
import { join, resolve, basename } from 'node:path';
import { pathToFileURL } from 'node:url';
import { isDeepStrictEqual } from 'node:util';
import { indexPublishedDeputies, parseCommissionReport } from './build-data.mjs';
import { commissionTokens, presidents } from './compte-rendu-tokens.mjs';

const [, , checkout, htmlDir, jsonDir] = process.argv;
assert(checkout && !!htmlDir === !!jsonDir, 'checkout [répertoire HTML répertoire JSON nettoyé]');
const { parseCompteRenduCommission } = await import(pathToFileURL(resolve(checkout, 'src/parsers/compte_rendu_commission.ts')));
const published = JSON.parse(readFileSync(new URL('../data/parlementoscope.json', import.meta.url)));
const deputies = new Map(published.deputes.map(d => [d.id, {...d, commissionPresident: presidents.has(d.id)}]));
const fictif = {id:'TEST',nom:'Dominique Exemple',civ:'Mme'};
const witnesses = new Map([[fictif.id, fictif]]);
indexPublishedDeputies(witnesses);
let roster = witnesses;
const turns = html => parseCommissionReport(html, {}, roster).map(s => [s.dep.id, s.words]);
const project = (uid, html) => parseCompteRenduCommission(uid, html, 'RU_TEST', '2025-01-15T10:00:00+01:00').contenu.point;

// Two inputs collapse to identical points. Do not infer the original presentation from them.
function witness(label, first, second, counts = [1, 0]) {
  const page = body => `<html><body><div class="assnatSection1"></div><div class="assnatSection2"><p>${body}</p></div></body></html>`;
  const [a,b] = [first,second].map(page);
  const points = project('CRCANR5L17S2025PO_TEST', a);
  assert.deepEqual(points, project('CRCANR5L17S2025PO_TEST', b));
  assert.deepEqual([turns(a).length, turns(b).length], counts);
  console.log(label, {original: turns(a), variante: turns(b), projectionCommune: turns(commissionTokens(points))});
}
const speech = 'Mme Dominique Exemple. Je défends ici cet amendement.';
witness('Orateur sans gras ou didascalie', speech, `<span style="font-style:italic">${speech}</span>`);
const name = '<span style="font-weight:bold">Mme Dominique Exemple.</span> ';
witness('Seuil de cinq mots', name+'Je défends cet amend<span>ement</span>.', name+'Je défends cet amendement.');

const start = name + 'Je défends ici cet amendement.</p>';
const end = '<p>Je demande ensuite un scrutin public.';
witness('Rupture par un paragraphe court', start + '<p>Oui</p>' + end, start + end, [2, 1]);

if (htmlDir) {
  roster = deputies;
  indexPublishedDeputies(deputies);
  const files = (dir, ext) => new Map(readdirSync(dir,{recursive:true}).filter(f => /^CRCANR5L17\w+$/.test(basename(f,ext)) && f.endsWith(ext)).map(f => [basename(f,ext),join(dir,f)]));
  const raw = files(htmlDir,'.html');
  const clean = files(jsonDir,'.json');
  const stats = {html:raw.size, json:clean.size, matched:0, absent:0, differentPoints:0, differentTurns:0, before:0, after:0};
  for (const [uid,file] of raw) {
    if (!clean.has(uid)) { stats.absent++; continue; }
    const html = readFileSync(file,'utf8');
    assert(!/Site en cours de maintenance/i.test(html) && /assnatSection2/.test(html), `HTML non exploitable : ${uid}`);
    const report = JSON.parse(readFileSync(clean.get(uid),'utf8'));
    assert.equal(report.uid,uid);
    const points = project(uid,html);
    if (!isDeepStrictEqual(points, report.contenu.point)) { stats.differentPoints++; continue; }
    stats.matched++;
    const before = turns(html), after = turns(commissionTokens(points));
    stats.before += before.length;
    stats.after += after.length;
    if (JSON.stringify(before) !== JSON.stringify(after)) {
      stats.differentTurns++;
      const i = Array.from({length:Math.max(before.length,after.length)},(_,k)=>k).find(k=>JSON.stringify(before[k])!==JSON.stringify(after[k]));
      console.log(uid, i, before[i], after[i]);
    }
  }
  console.log(stats);
  if (!stats.matched || stats.absent || stats.differentPoints || stats.differentTurns) process.exitCode = 1;
}
