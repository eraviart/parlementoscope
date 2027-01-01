import test from 'node:test';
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
