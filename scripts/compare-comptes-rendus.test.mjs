import test from 'node:test';
import { pointOrder, replayPlenary } from './compte-rendu-tokens.mjs';
import { mkdtempSync, writeFileSync, rmSync } from 'node:fs';
import { join } from 'node:path';

test('la reprise de séances refuse un lot incomplet, dupliqué ou de commission', async t => {
  const dir = mkdtempSync(join(import.meta.dirname, '.replay-'));
  t.after(() => rmSync(dir, {recursive:true, force:true}));
  const path = join(dir, 'lot.ndjson');
  const line = JSON.stringify({uid:'CRSANR5L17S2026O1N220', jour:'2026-05-01', taille:0, items:[]});
  for (const data of [line, `${line}\n${line}`, line.replace('CRS','CRC')]) {
    writeFileSync(path, data);
    await assert.rejects(replayPlenary(path, () => {}), /Export différent|incohérente/);
  }
});

test('CRSANR5L17S2026O1N220 : le rang 277 reste dans le point précédent', () => {
  const items = [
    [261, 'point', '/point/13'], [276, 'point', '/point/14'],
    [277, 'paragraphe', '/point/13/paragraphe/2'],
    [279, 'paragraphe', '/point/14/paragraphe/1'],
    [290, 'paragraphe', '/point/14/paragraphe/5'],
  ].map(([rang, nature, chemin]) => ({rang, nature, chemin}));
  assert.deepEqual(pointOrder(items).map(item => item.rang), [261, 277, 276, 279, 290]);
});
import assert from 'node:assert/strict';
import { countPlenaryReport, indexPublishedDeputies, newMeta, parseCommissionReport } from './build-data.mjs';

const text = 'Un discours avec plus de cinq mots.';
test('la reprise du compteur conserve les exclusions et les limites des points', () => {
  const dep = {id:'PA1', monthly:{}, themes:{}, locations:{}, pointTitles:{}, interventions:0, interventionsPleniere:0, mots:0};
  const deputies = new Map([['PA1', dep], ['PA2', {commissionPresident:true}]]);
  const meta = newMeta();
  const p = id => `<paragraphe id_acteur="${id}"><texte>${text}</texte></paragraphe>`;
  countPlenaryReport(`<dateSeance>20241201</dateSeance><point>${p('PA1')}${p('PA1')}</point><point code_grammaire="QG_1">${p('PA1')}</point><point>${p('PA2')}${p('PA1')}</point>`, deputies, meta);
  assert.equal(meta.interventionsPleniere, 2);
  assert.equal(meta.paragraphesQuestionsGouvernementExclus, 1);
});

test('une homonymie en commission n’est pas résolue par ordre de lecture', () => {
  const deputies = new Map(['PA1','PA2'].map(id => [id, {id, civ:'Mme', nom:'Marie Martin'}]));
  indexPublishedDeputies(deputies);
  assert.deepEqual(parseCommissionReport(`<p><strong>Mme Marie Martin.</strong> ${text}</p>`, {}, deputies), []);
});
