# Parlementoscope

Observatoire citoyen de l’activité parlementaire des députés de l’Assemblée nationale française.

## Fonctionnalités

- Classement mensuel des députés selon leurs prises de parole en séance publique et en commission de la 17e législature.
- Colonne « Lieu principal » indiquant la séance publique ou la commission où le député a le plus pris la parole, avec le sujet associé.
- Classement des députés selon le nombre de dossiers de lois et projets de loi pour lesquels ils ont été nommés rapporteur officiel.
- Recherche par nom, groupe ou département.
- Filtres par thématique et par commission permanente.
- Méthodologie documentée et scripts de génération réexécutables.

Yaël Braun-Pivet, présidente de l’Assemblée nationale, est exclue des classements des prises de parole et des rapporteurs, en raison de sa fonction institutionnelle.

## Mise à jour des données

```bash
node scripts/build-data.mjs
node scripts/build-rapporteurs.mjs
```

Le premier script télécharge les comptes rendus de séance, l'agenda des réunions et les données AMO10, puis réécrit `data/parlementoscope.json`. Les comptes rendus de commission sont mis en cache dans `/tmp/parlementoscope-cache/commissions` pour éviter de les retélécharger. Le second script télécharge les dossiers législatifs et les données AMO10, puis réécrit `data/rapporteurs.json`.

### Groupes politiques à la date du débat (facultatif)

Avec un jeton d’accès OAuth de Moulineuse autorisé pour `moulineuse:sql` dans la variable serveur `MOULINEUSE_TOKEN`, lancer `node scripts/build-data.mjs --groupes-historiques`. Ne pas publier le jeton. Le générateur lit les mandats GP de la XVIIe législature dans `canutes` via `query_sql`, par lots de 40 députés. Une erreur ou une réponse tronquée interrompt la génération avant publication.

Le classement principal conserve le groupe actuel et propose, sous celui-ci, le détail des prises de parole par groupe à la date de chaque séance ou réunion (bornes incluses). Les mandats simultanés du même groupe ne doublent pas le compte. Deux groupes distincts donnent « Groupe ambigu » ; sans mandat daté, « Groupe inconnu ». Les non-inscrits (NI) restent distincts. La recherche porte toujours sur le groupe actuel.

Sans cette option, aucun appel à Moulineuse : la ventilation reste absente, notamment sur les anciens JSON dont les agrégats mensuels ne permettent pas de reconstituer les journées. Tests hors ligne : `node --test scripts/groupes-seance.test.mjs`.

### Rejouer uniquement les séances Tricoteuses (expérimental)

Produire un NDJSON avec `verifier_comptes_rendus_xvii.ts` et l’option finale `--seances` selon la [procédure Canutes](https://git.tricoteuses.fr/logiciels/tricoteuses-assemblee-canutes/pulls/78). Les deux modes ci-dessous exigent l’empreinte du lot vérifié de 706 séances (1er janvier 2027). Un nouveau lot exige une nouvelle comparaison avant de changer l’empreinte.

- `node scripts/compare-comptes-rendus.mjs chemin/vers/seances.ndjson --seances` : contrôle hors ligne des totaux de séance, y compris par député, et des exclusions de questions, sans lire les commissions.
- `node scripts/build-data.mjs --seances-tricoteuses chemin/vers/seances.ndjson` : remplace seulement la lecture du ZIP des débats, vérifie les totaux de séance et écrit `data/parlementoscope.candidat.json`, **jamais** le classement publié. Les acteurs, l’agenda et les commissions utilisent toujours les sources habituelles et doivent être disponibles. L’option `--groupes-historiques` reste indépendante. Vérifier la couverture des commissions et les autres indicateurs avant toute publication.

### Contrôle hors ligne des comptes rendus Tricoteuses (expérimental)

`node scripts/compare-comptes-rendus.mjs chemin/vers/cr.ndjson` compare le [lot XVIIe relu via Moulineuse](https://git.tricoteuses.fr/logiciels/tricoteuses-assemblee-canutes/issues/77) à `data/parlementoscope.json`. Le script n’écrit rien et sort en erreur si les nombres d’interventions divergent par député. Ce n’est pas un remplacement de la collecte. Les identifiants et noms sont ceux des 573 fiches publiées ; les huit présidences exclues correspondent au résultat du 1er janvier 2027 de :

```sql
SELECT DISTINCT uid FROM assemblee.acteurs a
CROSS JOIN LATERAL jsonb_array_elements(a.data->'mandats') m
WHERE m->>'typeOrgane' IN ('COMPER','COM') AND m->>'dateFin' IS NULL
  AND m->>'legislature'='17' AND m#>>'{infosQualite,codeQualite}' ~* '^présidente?$'
LIMIT 30;
```

Sur ce lot uniquement, `CRCANR5L17S2027PO675659N011` n’est pas référencé par l’agenda. Le contrôle réutilise les compteurs existants en reconstruisant les balises utiles à partir des points et paragraphes, pas les documents originaux. Les noms d’acteurs hors classement, les styles et les séparations du HTML ne sont pas tous récupérables. Le contrôle ne valide ni les thèmes ni les lieux ni les mandats historiques. Au 1er janvier 2027, **séances : 185 227 interventions et 573/573 totaux individuels identiques**. La première projection omettait l’ouverture et la fin des séances (+565 au rétablissement). Il faut aussi conserver chaque sous-arbre de point contigu (−3) : dans `CRSANR5L17S2026O1N220`, l’interruption 277 appartient au point précédent malgré le début du suivant au rang 276. La recomposition retrouve les 17 049 paragraphes de questions exclus. Cette égalité de comptes ne garantit pas l’identité de chaque discours.

**Commissions : 66 349 contre 68 841**, seulement 243/573 totaux individuels égaux. Le comparatif reste rouge. Ne pas remplacer les chiffres publiés. Pour tester les pertes de structure avec le véritable parseur Tricoteuses, depuis le fork avec `ASSEMBLEE` pointant sur un clone local de `tricoteuses-assemblee` avec ses dépendances :

```sh
"$ASSEMBLEE/node_modules/.bin/tsx" scripts/diagnostic-commissions.mjs "$ASSEMBLEE"
# Ajouter les deux dossiers pour comparer les pièces disponibles de même UID :
"$ASSEMBLEE/node_modules/.bin/tsx" scripts/diagnostic-commissions.mjs "$ASSEMBLEE" "$HTML" "$JSON"
```

Les trois témoins synthétiques donnent des points nettoyés identiques pour deux HTML dont les comptages diffèrent : nom sans gras confondu avec une indication en italique ; balise coupant un mot au seuil de cinq mots ; paragraphe « Oui » supprimé entre deux tours. Ce ne sont pas des estimations de fréquence. La comparaison par UID refuse la maintenance, distingue les pièces dont les points ne sont pas reproductibles et signale le premier écart de député ou de nombre de mots. L’égalité des points ne prouve pas l’identité des HTML ; conserver aussi leur empreinte lors de la collecte.

### Méthode du classement des prises de parole

- La comparaison mensuelle utilise le dernier mois calendaire couvert et le mois calendaire immédiatement précédent ; le mois en cours peut être incomplet.
- Les interventions en séance publique et en commission sont comptées, puis distinguées dans les données.
- Le lieu principal est le lieu et le sujet avec le plus d'interventions comptées pour le député ; il ne repose pas sur la seule appartenance à une commission.
- Les séquences de questions au gouvernement (codes QG, QOSD et QPM), réponses comprises, sont exclues de tous les totaux, thèmes, mois et localisations.
- Les orateurs non députés, les interventions étiquetées rapporteur ou président de commission, les députés titulaires d’un mandat actif de président de commission et Yaël Braun-Pivet sont exclus.
- Les réunions de commission sans compte rendu écrit de débat ne peuvent pas être converties en prises de parole ; elles ne sont pas assimilées à des interventions.

Les exclusions manuelles, notamment celle de la présidente de l’Assemblée nationale, sont définies dans `data/roles.json`.

### Méthode du classement des rapporteurs

- L’unité de comptage est le dossier législatif distinct par député.
- Seules les nominations avec le type exact « rapporteur » sont retenues.
- Les nominations « rapporteur pour avis », « rapporteur spécial » et « rapporteur général » sont exclues.
- Les nominations de l’Assemblée nationale et de la commission mixte paritaire sont incluses ; celles du Sénat sont exclues.
- Sont inclus les projets et propositions de loi, ainsi que les projets de ratification des traités et conventions.
- Seuls les députés en exercice de la 17e législature sont classés.
- La présidente de l’Assemblée nationale est exclue via `data/roles.json`.

Sources officielles :

- [Dossiers législatifs de l’Assemblée nationale](https://data.assemblee-nationale.fr/static/openData/repository/17/loi/dossiers_legislatifs/Dossiers_Legislatifs.json.zip)
- [Députés actifs, mandats et organes](https://data.assemblee-nationale.fr/static/openData/repository/17/amo/deputes_actifs_mandats_actifs_organes/AMO10_deputes_actifs_mandats_actifs_organes.json.zip)
- [Comptes rendus de séance](https://data.assemblee-nationale.fr/static/openData/repository/17/vp/syceronbrut/syseron.xml.zip)
- [Agenda des réunions](https://data.assemblee-nationale.fr/static/openData/repository/17/vp/reunions/Agenda.json.zip)
- [Comptes rendus de commission](https://www.assemblee-nationale.fr/dyn/opendata/)

## Démarrer en local

Prérequis : Node.js 18.17+ et npm.

```bash
npm install
npm run dev
```

Ouvrir [http://localhost:3000](http://localhost:3000).

Pour vérifier la compilation :

```bash
npm run build
```

## Déploiement sur Vercel

1. Importer le dépôt GitHub dans Vercel.
2. Choisir Next.js et la commande de compilation `npm run build`.
3. Aucune variable d’environnement ni secret n’est nécessaire pour le fonctionnement actuel.

## Schéma de données

Voir `sql/schema.sql`. Les tables `thematiques` contiennent le référentiel des sujets ; `intervention_thematiques` relie chaque intervention à un ou plusieurs sujets.

## Limites de la méthode

Ne pas assimiler automatiquement nombre d’interventions, temps de parole, présence, amendements et activité en commission. Les interventions en séance et en commission doivent rester distinguables. Les classements doivent être lus avec leur périmètre et leurs règles de comptage.
