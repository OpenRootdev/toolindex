# Listed in ToolIndex : programme de badges et récompenses en émeraudes

Le programme récompense les contributeurs qui facilitent la découverte d'outils réutilisables. Il n'y a ni paiement ni obligation d'utiliser Harneloop. Les mises en avant de **14 jours** accordées avant le **2026-12-16** UTC restent actives jusqu'à leur expiration ; à partir du **2026-12-16** UTC, les nouvelles vérifications de badge attribuent **30** émeraudes une fois par fiche au lieu d'une mise en avant automatique.

1. Faites approuver votre fiche.
2. Copiez l'extrait du badge depuis sa page détaillée dans l'annuaire et placez-le dans les **30 premières lignes** du README de la branche par défaut du dépôt source.
3. Conservez le lien de l'image vers votre fiche exacte. La prochaine vérification accorde une seule **période de 14 jours**, à compter du premier contrôle réussi en UTC.

Exemple :

```md
[![Listed in ToolIndex](https://toolindex.org/badges/your-slug.svg)](https://toolindex.org/tools/your-slug/)
```

Le Markdown exact ou une image HTML liée équivalente sont acceptés. Le texte alternatif de l'image doit être « Listed in ToolIndex ». Les exemples dans des blocs de code ou des commentaires HTML ne sont pas admissibles.

Les anciens liens retour `https://toolindex.org/#your-slug` restent admissibles et mènent à la page correspondante. Utilisez l'URL réelle de la page pour les nouveaux badges.

La navigation utilise par défaut un nouvel ordre aléatoire. Les visiteurs peuvent aussi choisir Popular (visites comptées sur la page de l’outil) ou Recent (date de première publication). Les promotions actives conservent le label **Community boost** et leur expiration sur la page détaillée, mais ne modifient pas le tri choisi. Les filtres de recherche et de catégorie s’appliquent toujours. Le statut de l’examen et les affirmations de qualité restent indépendants.

Le workflow quotidien sur la branche main de confiance ne lit que les métadonnées publiques des README GitHub. Il enregistre l'attribution initiale, l'expiration, la dernière présence du badge et l'heure du contrôle dans `data/boosts.json`. Il n'exécute pas de code provenant d'un dépôt de harness. Retirer le badge interrompt la mise en avant après le prochain contrôle. Le remettre ne peut rétablir que le temps restant de la période initiale. Les attributions expirées ne se renouvellent jamais automatiquement. Les soumissions en double, changements de slug ou transferts de dépôt ne donnent pas droit à une deuxième récompense initiale pour le même harness ; les mainteneurs vérifient son identité.

Si GitHub est temporairement indisponible, aucune nouvelle mise en avant n'est accordée. Les badges déjà vérifiés restent admissibles pendant au plus 48 heures sans nouveau contrôle, et jamais au-delà de leur expiration initiale. La génération statique et le navigateur revérifient tous deux les horodatages. Les enregistrements nécessitent l'approbation d'un mainteneur ; modifier un champ JSON dans une soumission ne peut pas accorder de mise en avant.

Le badge peut rester après expiration. Toute nouvelle politique serait discutée publiquement ; il n'existe ni promotion récurrente cachée ni classement payant.

Les badges émis avant la migration vers Kaelux Labs à `https://toolindex.org/` restent admissibles. La migration ne relance pas la période initiale de 14 jours. Mettez à jour l'image et le lien retour vers la nouvelle adresse canonique lorsque cela vous convient.

ToolIndex accueille tous les outils utilisables par les agents IA : compétences, serveurs MCP, CLI, API, bibliothèques, extensions, workflows et harnesses. Les services hébergés et commerciaux sont acceptés si leur accès, leurs tarifs, leur authentification et leurs conditions sont clairs. Chaque fiche renvoie directement au dépôt source ou à la documentation officielle.

## Fiches soumises via le site

Les outils publiés depuis un compte ToolIndex réclament eux-mêmes le boost, depuis **Votre compte → Vos soumissions → Boost par badge** :

1. Copiez le badge (Markdown ou HTML) affiché à cet endroit. Il doit renvoyer vers la page de votre fiche, avec le texte alternatif « Listed in ToolIndex ».
2. Placez-le sur une page qui vous appartient : le site de votre outil (même domaine que son lien source, sous-domaines compris), le site web de votre profil ou le README du dépôt. Sur GitHub, c’est le fichier README lui-même qui est lu.
3. Saisissez l’adresse de cette page et cliquez sur **Vérifier le badge**. La première vérification réussie lance un boost unique de **14 jours**.

ToolIndex vérifie ensuite la page une fois par jour tant que le boost dure. Si le badge a disparu, le boost s’arrête à cette vérification ; le remettre ne rend que le temps restant. Si la page est illisible, le boost est conservé au plus 48 heures après la dernière vérification réussie. Un boost ne se renouvelle jamais et chaque fiche n’en reçoit qu’un, quelle que soit la façon de le réclamer. Retirer la fiche, ou changer sa source de sorte que la page ne lui appartienne plus, met fin au boost.

La vérification lit le HTML de la page tel qu’il est servi, en HTTPS, et n’y exécute rien. Les badges ajoutés uniquement par JavaScript ne sont pas vus, pas plus que ceux placés dans des commentaires, des scripts ou des exemples de code. Seul le résultat (trouvé ou non, et quand) est conservé, jamais la page.

Le logo ou une image personnalisée sont facultatifs. Indiquez leur source et un texte alternatif ; sinon la fiche affiche des initiales neutres. Choisissez un type d’outil et expliquez son installation ou l’accès au service. Les sources hors GitHub sont acceptées. Les fiches de dépôt sont vérifiées via leur README GitHub ; les fiches de site via la page indiquée par leur propriétaire (voir ci-dessus).

## Prérequis de soumission et passage aux émeraudes dès le 2026-12-16

À partir du **2026-12-16** UTC, toute nouvelle soumission (via le site, MCP, CLI ou PR GitHub) nécessite l'une de ces deux conditions préalables :

- Mettre une étoile à https://github.com/OpenRootdev/toolindex sur GitHub (avec votre compte GitHub lié sur le site, ou le compte de l'auteur du PR ou du propriétaire du dépôt sur GitHub).
- Placer le badge `Listed in ToolIndex` sur le README ou le site web de votre outil avec `https://toolindex.org/badges/toolindex.svg` pointant vers `https://toolindex.org/`, ou le badge propre à votre fiche.

À partir du **2026-12-16** UTC, vérifier le badge d'une fiche publiée n'active plus de mise en avant automatique de 14 jours. Les boosts de 14 jours accordés avant le **2026-12-16** UTC restent actifs jusqu'à leur expiration. Les nouvelles vérifications attribuent **30** émeraudes une fois par fiche — à mi-chemin d'un boost Workshop de **7** jours (**60** émeraudes minimum).
