# Listed in ToolIndex: Badge-Programm und Smaragd-Belohnungen

Das Programm belohnt Mitwirkende dafür, wiederverwendbare Werkzeuge leichter auffindbar zu machen. Es gibt keine Zahlung und keine Pflicht, Harneloop zu verwenden. Bestehende **14-Tage-Boosts**, die vor dem **2026-12-16** UTC gewährt wurden, laufen regulär aus; ab dem **2026-12-16** UTC vergeben neue Badge-Prüfungen einmalig pro Eintrag **30** Smaragde statt eines automatischen Boosts.

1. Lassen Sie Ihren Eintrag genehmigen.
2. Kopieren Sie den Badge-Code von der Detailseite im Verzeichnis und platzieren Sie ihn innerhalb der **ersten 30 Zeilen** des README im Standardbranch des Quellrepositorys.
3. Lassen Sie das Bild mit Ihrem exakten Eintrag verlinkt. Der nächste Verifizierungslauf gewährt einen einmaligen **Zeitraum von 14 Tagen**, beginnend mit der ersten erfolgreichen Prüfung in UTC.

Beispiel:

```md
[![Listed in ToolIndex](https://toolindex.org/badges/your-slug.svg)](https://toolindex.org/tools/your-slug/)
```

Exaktes Markdown oder ein gleichwertiges verlinktes HTML-Bild wird unterstützt. Der Alternativtext des Bildes muss „Listed in ToolIndex“ sein. Beispiele in Code-Fences oder HTML-Kommentaren zählen nicht.

Früher ausgegebene Rücklinks `https://toolindex.org/#your-slug` bleiben berechtigt und führen zur entsprechenden Seite. Nutzen Sie für neue Badges die echte Seiten-URL.

Die Übersicht verwendet standardmäßig eine neue zufällige Reihenfolge. Besucher können auch Popular (gezählte Aufrufe der Tool-Seite) oder Recent (Datum der ersten Veröffentlichung) wählen. Aktive Förderungen behalten das Label **Community boost** und das Ablaufdatum auf der Detailseite, überschreiben aber nicht die gewählte Sortierung. Suche und Kategoriefilter gelten weiterhin. Prüfstatus und Qualitätsaussagen bleiben unabhängig.

Der tägliche Workflow auf dem vertrauenswürdigen main-Branch liest nur öffentliche GitHub-README-Metadaten. Er speichert die erste Gewährung, den Ablauf, die zuletzt festgestellte Badge-Präsenz und den Prüfzeitpunkt in `data/boosts.json`. Er führt keinen Code aus einem Harness-Repository aus. Wird das Badge entfernt, endet der Boost nach der nächsten Prüfung. Erneutes Einfügen kann nur die verbleibende ursprüngliche Laufzeit wiederherstellen. Abgelaufene Gewährungen verlängern sich niemals automatisch. Doppelte Einreichungen, Slug-Änderungen oder Repository-Transfers berechtigen denselben Harness nicht zu einer zweiten Erstbelohnung; Maintainer prüfen die Identität.

Ist GitHub vorübergehend nicht verfügbar, wird kein neuer Boost vergeben. Bereits geprüfte Badges bleiben ohne neue Prüfung höchstens 48 Stunden berechtigt und nie über ihr ursprüngliches Ablaufdatum hinaus. Sowohl statischer Build als auch Browser prüfen die Zeitstempel erneut. Nachweise benötigen die Zustimmung eines Maintainers; das Ändern eines JSON-Felds in einer Einreichung kann keinen Boost vergeben.

Das Badge kann nach Ablauf bleiben. Eine neue Richtlinie würde öffentlich diskutiert; es gibt keine versteckte wiederkehrende Werbung oder bezahlte Rangfolge.

Vor der Kaelux-Labs-Migration unter `https://toolindex.org/` ausgegebene Badges bleiben berechtigt. Die Migration startet das ursprüngliche 14-Tage-Fenster nicht neu. Aktualisieren Sie Bild und Rücklink bei Gelegenheit auf die neue kanonische Adresse.

ToolIndex umfasst alle Werkzeuge, die KI-Agenten nutzen können: Skills, MCP-Server, CLIs, APIs, Bibliotheken, Plugins, Workflows und Harnesses. Gehostete und kommerzielle Werkzeuge sind willkommen, wenn Zugang, Preise, Authentifizierung und Bedingungen klar sind. Jeder Eintrag verlinkt direkt auf das Quellrepository oder die offizielle Dokumentation.

## Über die Website eingereichte Einträge

Werkzeuge, die über ein ToolIndex-Konto veröffentlicht wurden, beanspruchen den Boost selbst unter **Dein Konto → Deine Einreichungen → Badge-Boost**:

1. Kopiere das dort angezeigte Badge (Markdown oder HTML). Es muss auf deine Eintragsseite verlinken, mit dem Alternativtext „Listed in ToolIndex“.
2. Platziere es auf einer eigenen Seite: der Website deines Werkzeugs (dieselbe Domain wie sein Quelllink, Subdomains eingeschlossen), deiner Profil-Website oder der README des Repositorys. Bei GitHub wird die README-Datei selbst gelesen.
3. Gib die Adresse dieser Seite ein und drücke **Badge prüfen**. Die erste erfolgreiche Prüfung startet einen einmaligen **14-tägigen** Boost.

ToolIndex prüft die Seite danach einmal täglich, solange der Boost läuft. Fehlt das Badge, endet der Boost bei dieser Prüfung; wird es wieder eingefügt, gilt nur die verbleibende Zeit. Ist die Seite nicht erreichbar, bleibt der Boost höchstens 48 Stunden nach der letzten erfolgreichen Prüfung bestehen. Ein Boost verlängert sich nie, und jeder Eintrag erhält genau einen, gleich auf welchem Weg. Wird der Eintrag zurückgezogen oder seine Quelle so geändert, dass die Seite nicht mehr dazugehört, endet der Boost.

Die Prüfung liest das HTML der Seite so, wie es über HTTPS ausgeliefert wird, und führt darauf nichts aus. Badges, die nur per JavaScript eingefügt werden, werden nicht erkannt, ebenso wenig Badges in Kommentaren, Skripten oder Codebeispielen. Gespeichert wird nur das Ergebnis (gefunden oder nicht, und wann), nie die Seite.

Ein Logo oder eigenes Bild ist optional. Falls vorhanden, bitte Quelle und Alternativtext angeben; sonst zeigt der Eintrag neutrale Initialen. Wähle einen Werkzeugtyp und beschreibe Installation oder Dienstzugang. Quellen außerhalb von GitHub sind erlaubt. Repository-Einträge werden über ihre GitHub-README geprüft, Website-Einträge über die Seite, die ihr Eigentümer angibt (siehe oben).

## Einreichungsvoraussetzung und Wechsel zu Smaragden ab 2026-12-16

Ab dem **2026-12-16** UTC erfordert jede neue Einreichung (über Website, MCP, CLI oder GitHub-PR) eine der folgenden zwei Voraussetzungen:

- Vergib auf GitHub einen Stern für https://github.com/OpenRootdev/toolindex (über dein auf der Website verknüpftes GitHub-Konto oder das Konto des PR-Autors bzw. Repository-Eigentümers).
- Platziere das `Listed in ToolIndex`-Badge in der README oder auf der Website deines Tools mit `https://toolindex.org/badges/toolindex.svg` verlinkt auf `https://toolindex.org/`, oder dem Badge deines Eintrags.

Ab dem **2026-12-16** UTC startet das Prüfen eines veröffentlichten Badges keinen automatischen 14-Tage-Boost mehr. Vor dem **2026-12-16** UTC gewährte 14-Tage-Boosts bleiben bis zum Ablauf aktiv. Neue Badge-Prüfungen vergeben einmalig pro Eintrag **30** Smaragde — die Hälfte für einen **7**-tägigen Workshop-Boost (mindestens **60** Smaragde).
