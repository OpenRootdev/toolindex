# Barrierefreiheit

ToolIndex möchte das Entdecken, Bewerten und Einreichen von Entwickler- und KI-Agenten-Tools für alle angenehm machen – einschließlich Menschen mit Sehbehinderung, Farbsehschwäche, visueller Ermüdung oder reiner Tastaturbedienung.

## Integrierte Barrierefreiheits-Optionen auf ToolIndex

Öffne die Schaltfläche **Accessibility** in der oberen Navigationsleiste (oder drücke `Alt+A` auf einer beliebigen Seite unter `https://toolindex.org`), um optionale Anzeige- und Navigationsmodi zu aktivieren. Einstellungen werden im Browser (`localStorage`) gespeichert und funktionieren mit oder ohne Konto.

- **Kontrast-Voreinstellungen:** Wechsle zwischen Standard, Hoher Kontrast Hell und Hoher Kontrast Dunkel (ausgerichtet auf WCAG 2.1 AAA-Lesbarkeit für Text, Rahmen, Codeblöcke und Fokusmarkierungen).
- **Farbenblind-freundliche Paletten:** Wähle Rot-Grün-sichere (Protanopie / Deuteranopie) oder Blau-Gelb-sichere (Tritanopie) Paletten, kombiniert mit Text- und Symbolhinweisen, sodass Statusinformationen nie allein von Farbe abhängen.
- **Layout-sichere Textskalierung:** Skaliere die Schriftgröße auf `100%`, `115%`, `130%` oder `150%` mit flexiblen Containern, damit Kopfzeile, Suchfelder und Tool-Karten ohne Abschneiden oder Überlappung mitwachsen.
- **Vereinfachte Leseansicht:** Entfernt Punkt- und Blueprint-Kartenmuster, klappt gekürzte Beschreibungen vollständig aus, vergrößert den Zeilenabstand und zeigt Hinweise zur Sicherheitsprüfung auf Tool-Seiten direkt inline statt nur per Hover-Tooltip.
- **Tastaturnavigations-Modus:** Zeigt deutliche, kontrastreiche Fokusrahmen an allen interaktiven Elementen, schließt Dialoge, Vorschauen, Lightboxen oder Tooltips mit `Escape` und bietet optionale 2D-Navigation (`I`/`J`/`K`/`L` oder Pfeiltasten für Hoch/Links/Runter/Rechts auf allen Seiten, `Enter` zum Öffnen, `P` für Inline-Vorschau, `/` für die Suche, `?` für Tastenkürzel). Einzeltasten-Kürzel lassen sich für Screenreader-Kompatibilität separat abschalten.

## Standards und Designpraktiken

- Semantische Bereiche (`<header>`, `<nav>`, `<main>`, `<footer>`) sowie ein **Zum Inhalt springen**-Link am Anfang jeder Seite.
- Sichtbare `:focus-visible`-Rahmen und vollständige Tastaturbedienbarkeit für Menüs, Dialoge, Karussells und Bewertungsformulare.
- Klare Markdown-Ansichten (`/index.md`, `/tools/<id>/index.md`), strukturierte APIs und eine CLI (`npx toolindex`) als Alternativen für rein textbasierte oder unterstützende Workflows.
- Respektiert die Systemeinstellung `prefers-reduced-motion` und stoppt animierte Badge-Rotation in der vereinfachten Ansicht.

## Bekannte Einschränkungen

- Screenshots, Demo-GIFs und Logos externer Tool-Autorinnen und -Autoren können im Kontrast variieren oder von den hinterlegten `alt`-Texten abhängen.
- Einige optionale kosmetische Community-Rahmen verwenden dekorative Pixelgrafiken; die **Vereinfachte Leseansicht** blendet dekorative Overlays auf Einträgen und Profilen aus.

## Ein Barrierefreiheitsproblem melden

Wenn du auf `https://toolindex.org` oder in der CLI auf eine Hürde stößt, gib uns bitte Bescheid:

1. Erstelle ein Issue unter [GitHub Issues](https://github.com/OpenRootdev/toolindex/issues) mit Seiten-URL, verwendetem Browser oder Hilfsmittel und einer Beschreibung der Hürde.
2. Sende alternativ eine E-Mail an [hello@toolindex.org](mailto:hello@toolindex.org), falls du GitHub nicht nutzen möchtest.
