# Checkliste für Einreichungen

Ein offenes Verzeichnis mit Skills, MCP-Servern, CLIs, APIs, Bibliotheken, Plugins, Workflows und Harnesses für KI-Agenten. Jeder Eintrag verlinkt direkt auf die Quelle und beschreibt Einrichtung, Lizenz oder Bedingungen und Prüfumfang.

## Wege, ein Werkzeug hinzuzufügen

1. **Pull Request einreichen** (empfohlen)
2. **Auf der Website einreichen**
3. **Über deinen Agenten einreichen** (MCP oder CLI)
4. **Issue öffnen** (nur als Notweg)

## 1. Pull Request einreichen

Ein Pull Request fügt genau eine Datei hinzu: `data/listings/<id>.json`. Alles geht auf der GitHub-Website, und du wirst damit Mitwirkender.

1. **Öffne [die Seite für neue Dateien](https://github.com/OpenRootdev/toolindex/new/main/data/listings).** GitHub legt automatisch eine Kopie (einen Fork) für dich an.
2. **Nenne die Datei `<id>.json`.** Die id besteht aus Kleinbuchstaben, Zahlen und Bindestrichen, etwa `my-tool`, und darf noch nicht existieren.
3. **Füge [die Beispieldatei](https://github.com/OpenRootdev/toolindex/blob/main/docs/listing.example.json) ein** und fülle sie aus. [AGENTS.md](../../../AGENTS.md) erklärt jedes Feld.
4. **Schlage die Änderung vor**, dann **Create pull request**, und hake die Checkliste ab.
5. **Warte auf die Prüfung.** Zuerst laufen automatische Checks, dann prüft ein Maintainer und führt zusammen. Der Eintrag geht mit dem nächsten Deploy live.

### Bilder und GIFs

Logos, Screenshots und Demo-GIFs sind optional, aber **sehr empfohlen** — visuelle Vorschauen zeigen auf einen Blick, was dein Tool kann. Für Screenshots oder ein Demo-GIF ziehst du die Dateien in die Beschreibung des Pull Requests. GitHub lädt jede hoch und fügt einen Link ein, der mit `https://github.com/user-attachments/assets/` beginnt. Kopiere diese Links in `media` in deiner Datei, jeweils mit einem kurzen `alt`-Text, und committe die Änderung in denselben Pull Request. Links auf Bilder in deinem eigenen Repository oder Release gehen auch. Bis zu 6 Einträge.

```json
"media": [
  {"url": "https://github.com/user-attachments/assets/…", "alt": "The tool answering a question in the terminal"}
]
```

## 2. Auf der Website einreichen

Konto erstellen, E-Mail bestätigen und einen Creator-Namen wählen. Anzeigename, Biografie, Website und optionaler Avatar sind anpassbar. Du entscheidest, ob dein Profil öffentlich und indexierbar ist.

Speichere einen privaten Entwurf und beantrage eine Prüfung. Logos, Screenshots und Demo-GIFs sind optional, aber sehr empfohlen. Status und Rückmeldungen stehen im Konto. Nur genehmigte Versionen werden öffentlich; Änderungen werden erneut geprüft, während die letzte genehmigte Version sichtbar bleibt.

[Konto](https://toolindex.org/account/) · [Anleitung](https://toolindex.org/submit/)

## 3. Über deinen Agenten einreichen

Verbinde einen Agenten mit dem MCP-Endpunkt oder nutze die CLI (`npx toolindex`). Beim ersten Zugriff öffnet sich die Anmeldung oder Registrierung im Browser mit ausdrücklicher Freigabe. Der Agent verwaltet Profil, Entwürfe und Prüfanfragen, kann aber nichts genehmigen oder veröffentlichen.

[MCP und CLI](https://toolindex.org/developers/)

## 4. Issue öffnen

Nur wenn nichts davon funktioniert: Öffne ein Issue mit dem Einreichungsformular.

## Checkliste für Einreichungen

Beschreibe Aufgabe, Quelle oder offizielle Dokumentation, Typ, Kategorie, Version, Lizenz oder Bedingungen, Installation oder Verbindung, Anmeldung und Kosten. Niemals Geheimnisse einreichen.

[JSON example](../../listing.example.json)

## Prüfung und Eigentum

Nur Eigentümer bearbeiten oder entfernen ihre Einreichungen. Nur ausdrücklich konfigurierte und bestätigte Prüfer dürfen veröffentlichen. Öffentliche Prüfnachweise gelten für ihren beschriebenen Umfang und garantieren nicht jedes Modell oder jede Plattform. Ablehnungen und ausstehende Inhalte bleiben privat.

## Beiträge zum Quellcode

Codebeiträge bleiben willkommen. Bestehende Einträge sowie Prüf- und Badge-Belege bleiben versioniert; Maintainer-Belege bei einer Einreichung nicht verändern.

```sh
python scripts/catalog.py validate
python -m unittest discover -s tests -v
python scripts/validate_i18n.py
npm ci --prefix backend
python scripts/catalog.py build
npm test --prefix backend
```

[README.md](README.md) · [Backend](../../../backend/README.md) · [Badge program](docs/badge-program.md)
