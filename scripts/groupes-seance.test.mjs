import test from "node:test";
import assert from "node:assert/strict";
import { chargerGroupes, compterParGroupe } from "./groupes-seance.mjs";

// Mandats publics relevés via query_sql dans canutes ; les prises de parole sont fictives.
const uid = "PA795310";
const ni = { uid, groupe: "PO840056", nom: "NI", debut: "2024-07-01", fin: "2024-07-18" };
const lfi = { uid, groupe: "PO845413", nom: "LFI-NFP", debut: "2024-07-19", fin: null };

test("deux groupes en juillet : dates incluses, doublon ignoré, aucun repli sur le groupe actuel", async () => {
  const dep = { groupeAbrev: "LFI-NFP" };
  await chargerGroupes(new Map([[uid, dep]]), async () => [ni, ni, lfi]);
  for (const date of ["2024-06-30", "2024-07-01", "2024-07-18", "2024-07-19"]) compterParGroupe(dep, date);
  assert.deepEqual(dep.parGroupe, {
    inconnu: { nom: "Groupe inconnu", total: 1 },
    PO840056: { nom: "NI", total: 2 },
    PO845413: { nom: "LFI-NFP", total: 1 },
  });
});

test("chevauchement : une seule intervention, sans choix arbitraire", () => {
  const dep = { mandatsGroupe: [{ ...ni, fin: lfi.debut }, lfi], parGroupe: {} };
  compterParGroupe(dep, lfi.debut);
  assert.deepEqual(dep.parGroupe, { ambigu: { nom: "Groupe ambigu", total: 1 } });
});

test("une réponse tronquée ne doit pas produire de classement", async t => {
  t.mock.method(globalThis, "fetch", async () => Response.json({ result: { content: [{ text: '{"truncated":true}' }] } }));
  process.env.MOULINEUSE_TOKEN = "test";
  await assert.rejects(chargerGroupes(new Map([[uid, {}]])), /tronqués/);
});
