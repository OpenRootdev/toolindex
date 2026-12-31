# Accessibilité

ToolIndex vise à rendre la découverte, l'évaluation et la soumission d'outils pour développeurs et agents IA confortables pour tous, y compris les personnes malvoyantes, daltoniennes, sujettes à la fatigue visuelle ou naviguant uniquement au clavier.

## Contrôles d'accessibilité intégrés à ToolIndex

Ouvrez le bouton **Accessibility** dans la barre de navigation supérieure (ou appuyez sur `Alt+A` depuis n'importe quelle page sur `https://toolindex.org`) pour activer des modes d'affichage et de navigation optionnels. Les réglages sont enregistrés dans votre navigateur (`localStorage`) et fonctionnent avec ou sans compte.

- **Préréglages de contraste :** Basculez entre Défaut, Contraste élevé clair et Contraste élevé sombre (visant une lisibilité WCAG 2.1 AAA pour le texte, les bordures, les blocs de code et les indicateurs de focus).
- **Palettes adaptées au daltonisme :** Choisissez une palette adaptée Rouge-Vert (Protanopie / Deutéranopie) ou Bleu-Jaune (Tritanopie), accompagnée de libellés et symboles afin que l'état ne repose jamais uniquement sur la couleur.
- **Mise à l'échelle du texte sans casser la mise en page :** Agrandissez la typographie à `100%`, `115%`, `130%` ou `150%` avec des conteneurs fluides afin que l'en-tête, la recherche et les cartes s'adaptent sans coupure ni chevauchement.
- **Vue simplifiée et lisible :** Supprime les textures en points ou en plan technique des cartes, déplie les résumés tronqués, augmente l'interligne et affiche directement les notes de vérification de sécurité en ligne au lieu d'infobulles au survol.
- **Mode navigation au clavier :** Affiche des contours de focus très contrastés sur tous les contrôles interactifs, permet de fermer modales, aperçus, visionneuses ou infobulles avec `Escape`, et d'activer en option la navigation 2D (`I`/`J`/`K`/`L` ou flèches Haut/Gauche/Bas/Droite sur toutes les pages, `Enter` pour ouvrir, `P` pour l'aperçu en ligne, `/` pour rechercher, `?` pour l'aide des raccourcis). Les raccourcis à un seul caractère peuvent être désactivés séparément pour rester compatibles avec les lecteurs d'écran.

## Normes et pratiques de conception

- Repères sémantiques (`<header>`, `<nav>`, `<main>`, `<footer>`) et lien **Aller au contenu** en haut de chaque page.
- Contours `:focus-visible` visibles et contrôles accessibles au clavier dans les menus, boîtes de dialogue, carrousels et formulaires d'avis.
- Alternatives en Markdown brut (`/index.md`, `/tools/<id>/index.md`), APIs structurées et CLI (`npx toolindex`) pour les usages texte ou technologies d'assistance.
- Respecte la préférence système `prefers-reduced-motion` et désactive la rotation animée des badges en vue simplifiée.

## Limitations connues

- Les captures d'écran, GIFs de démonstration et logos tiers fournis par les auteurs externes peuvent présenter un contraste variable ou dépendre du texte `alt` saisi par l'auteur.
- Certains cadres cosmétiques communautaires optionnels utilisent des décorations en pixel art ; l'activation de la **Vue simplifiée et lisible** retire ces éléments décoratifs sur les fiches et profils.

## Signaler un problème d'accessibilité

Si vous rencontrez un obstacle sur `https://toolindex.org` ou dans la CLI, faites-le-nous savoir :

1. Ouvrez un ticket sur [GitHub Issues](https://github.com/OpenRootdev/toolindex/issues) avec l'URL de la page, votre navigateur ou technologie d'assistance et la description du blocage.
2. Écrivez à [hello@toolindex.org](mailto:hello@toolindex.org) si vous préférez ne pas utiliser GitHub.
