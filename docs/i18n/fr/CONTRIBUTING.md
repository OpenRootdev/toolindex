# Informations à fournir

Un répertoire ouvert de compétences, serveurs MCP, CLI, API, bibliothèques, extensions, workflows et harnesses pour les agents IA. Chaque fiche renvoie à sa source et décrit la configuration, la licence ou les conditions et la portée de la revue.

## Façons d'ajouter un outil

1. **Envoyer une pull request** (recommandé)
2. **Soumettre sur le site**
3. **Soumettre par votre agent** (MCP ou CLI)
4. **Ouvrir une issue** (solution de secours)

## 1. Envoyer une pull request

Une pull request ajoute un seul fichier, `data/listings/<id>.json`. Tout se fait sur le site de GitHub, et cela fait de vous un contributeur.

1. **Ouvrez [la page de nouveau fichier](https://github.com/OpenRootdev/toolindex/new/main/data/listings).** GitHub crée une copie (un fork) pour vous.
2. **Nommez le fichier `<id>.json`.** L'id utilise des minuscules, des chiffres et des tirets, comme `my-tool`, et ne doit pas déjà exister.
3. **Collez [le fichier d'exemple](https://github.com/OpenRootdev/toolindex/blob/main/docs/listing.example.json)** et remplissez-le. [AGENTS.md](../../../AGENTS.md) explique chaque champ.
4. **Proposez la modification**, puis **Create pull request**, et cochez la liste de vérification.
5. **Attendez la relecture.** Des vérifications automatiques passent d'abord, puis un mainteneur relit et fusionne. La fiche est en ligne au déploiement suivant.

### Images et GIF

Les logos, captures d'écran et GIF de démonstration sont facultatifs, mais **vivement recommandés** : ils permettent de voir en un coup d'œil ce que fait votre outil. Pour ajouter des captures d'écran ou un GIF de démonstration, glissez les fichiers dans la description de la pull request. GitHub envoie chaque fichier et insère un lien qui commence par `https://github.com/user-attachments/assets/`. Copiez ces liens dans `media` dans votre fichier, chacun avec un court texte `alt`, puis validez la modification dans la même pull request. Les liens vers des images de votre propre dépôt ou release fonctionnent aussi. Jusqu'à 6 éléments.

```json
"media": [
  {"url": "https://github.com/user-attachments/assets/…", "alt": "The tool answering a question in the terminal"}
]
```

## 2. Soumettre sur le site

Créez un compte, vérifiez votre e-mail et choisissez un nom de créateur. Personnalisez votre nom, votre bio, votre site et un avatar facultatif. Vous décidez si votre profil est public et indexable.

Enregistrez un brouillon privé, puis demandez une relecture. Les logos, captures et GIF de démonstration sont facultatifs, mais vivement recommandés. Suivez le statut et les retours dans votre compte. Seules les versions approuvées deviennent publiques ; les modifications demandent une nouvelle relecture pendant que la version approuvée précédente reste visible.

[Compte](https://toolindex.org/account/) · [Guide](https://toolindex.org/submit/)

## 3. Soumettre par votre agent

Connectez un agent au point d'accès MCP, ou utilisez la CLI (`npx toolindex`). À la première utilisation, le navigateur ouvre la connexion ou la création de compte et un écran d'autorisation explicite. L'agent peut gérer votre profil, vos brouillons et vos demandes de relecture. Il ne peut ni approuver ni publier une soumission.

[MCP et CLI](https://toolindex.org/developers/)

## 4. Ouvrir une issue

Seulement si rien de ce qui précède ne fonctionne : ouvrez une issue avec le formulaire de soumission.

## Informations à fournir

Décrivez tâche, source ou documentation officielle, type, catégorie, version, licence ou conditions, installation ou connexion, authentification et coûts. Ne transmettez jamais de secrets.

[JSON example](../../listing.example.json)

## Revue et propriété

Seul le propriétaire peut modifier ou retirer une proposition. Seul un réviseur vérifié et explicitement configuré peut publier. Les preuves publiques ont une portée limitée et ne garantissent pas tous les modèles ou plateformes. Les refus et propositions en attente restent privés.

## Contributions au code

Les contributions au code restent bienvenues. Fiches initiales, revues et badges restent versionnés ; ne modifiez pas les registres des mainteneurs lors d’une proposition.

```sh
python scripts/catalog.py validate
python -m unittest discover -s tests -v
python scripts/validate_i18n.py
npm ci --prefix backend
python scripts/catalog.py build
npm test --prefix backend
```

[README.md](README.md) · [Backend](../../../backend/README.md) · [Badge program](docs/badge-program.md)
