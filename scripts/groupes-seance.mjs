// Dates civiles de l’Assemblée : ne pas convertir minuit à Paris en UTC.
const query = `SELECT DISTINCT a.uid, g.uid AS groupe,
  coalesce(g.data->>'libelleAbrege', g.data->>'libelle') AS nom,
  left(m->>'dateDebut',10) AS debut, left(m->>'dateFin',10) AS fin
FROM assemblee.acteurs a
CROSS JOIN LATERAL jsonb_array_elements(a.data->'mandats') m
CROSS JOIN LATERAL jsonb_array_elements_text(m->'organesRefs') r(uid)
JOIN assemblee.organes g ON g.uid=r.uid
WHERE a.uid = ANY(string_to_array($1, ',')) AND m->>'legislature'='17'
  AND g.data->>'codeType'='GP' ORDER BY 1,4,2 LIMIT 500`;

async function mandats(ids) {
  const token = process.env.MOULINEUSE_TOKEN;
  if (!token) throw new Error("MOULINEUSE_TOKEN requis pour --groupes-historiques");
  const version = "2026-07-28";
  const response = await fetch("https://mcp.code4code.eu/mcp", {
    method: "POST", redirect: "error", signal: AbortSignal.timeout(30000),
    headers: {
      Authorization: `Bearer ${token}`, Accept: "application/json, text/event-stream",
      "Content-Type": "application/json", "MCP-Protocol-Version": version,
      "Mcp-Method": "tools/call", "Mcp-Name": "query_sql",
    },
    body: JSON.stringify({ jsonrpc: "2.0", id: 1, method: "tools/call", params: {
      name: "query_sql", arguments: { schema: "assemblee", query, params: [ids.join(",")] },
      _meta: {
        "io.modelcontextprotocol/clientCapabilities": {},
        "io.modelcontextprotocol/clientInfo": { name: "parlementoscope", version: "1" },
        "io.modelcontextprotocol/protocolVersion": version,
      },
    } }),
  });
  if (!response.ok) throw new Error(`Moulineuse : HTTP ${response.status}`);
  const { result } = await response.json();
  if (!result || result.isError) throw new Error("Échec de la lecture des mandats dans canutes");
  const rows = JSON.parse(result.content[0].text);
  if (!Array.isArray(rows) || rows.length >= 500) throw new Error("Mandats incomplets ou tronqués");
  return rows;
}

export async function chargerGroupes(deputies, lire = mandats) {
  const ids = [...deputies.keys()];
  for (let i = 0; i < ids.length; i += 40) {
    const batch = ids.slice(i, i + 40);
    const rows = await lire(batch);
    for (const id of batch) {
      const dep = deputies.get(id);
      dep.mandatsGroupe = rows.filter(row => row.uid === id);
      dep.parGroupe = {};
    }
  }
}

export function compterParGroupe(dep, date) {
  const actifs = dep.mandatsGroupe.filter(m => m.debut && m.debut <= date && (!m.fin || date <= m.fin));
  const distincts = new Set(actifs.map(m => m.groupe));
  const id = distincts.size === 1 ? actifs[0].groupe : distincts.size ? "ambigu" : "inconnu";
  const nom = distincts.size === 1 ? actifs[0].nom : distincts.size ? "Groupe ambigu" : "Groupe inconnu";
  const ligne = dep.parGroupe[id] ??= { nom: nom || id, total: 0 };
  ligne.total++;
}
