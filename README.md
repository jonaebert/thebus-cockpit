# Fahrplan für The Bus

Zeigt den Fahrplan aus [The Bus](https://store.steampowered.com/app/491540/The_Bus/) live auf den Tasten deines Stream Decks. Gebaut für [OpenDeck](https://github.com/nekename/OpenDeck) unter Linux.

![Tasten in verschiedenen Situationen](docs/vorschau.png)

## Tasten

| Taste | Zeigt | Strecke am unteren Rand |
|---|---|---|
| **Verspätung** | Abweichung vom Fahrplan. **Plus heißt zu spät**, Minus zu früh. | Mitte ist pünktlich, der Rand sind fünf Minuten oder mehr |
| **Nächster Halt** | Nächste Haltestelle, beim Halten die aktuelle | Weg zwischen letzter und nächster Haltestelle |
| **Abfahrt** | Planmäßige Abfahrt mit Countdown, bei Überziehung rot die Verspätung | Füllt sich in den letzten fünf Minuten |
| **Spielzeit** | Uhrzeit im Spiel | Sekunden der laufenden Minute |
| **Ziel** | Endstation und Zahl der verbleibenden Halte | Fortschritt der ganzen Fahrt |

Bei **Verspätung** kannst du einstellen, ab welcher Abweichung der Bus nicht mehr als pünktlich gilt und ob Sekunden angezeigt werden.

**Verspätung unterwegs:** In den zentralen Einstellungen wählst du, was die Tasten Verspätung und Abfahrt zwischen zwei Halten zeigen:

- **Verspätung in diesem Moment** (Voreinstellung): Abweichung vom Fahrplan an der aktuellen Stelle. Fährst du schneller als geplant, schrumpft sie bis zum Halt.
- **Voraussichtliche Verspätung am nächsten Halt:** Das Plugin lernt dein Tempo und rechnet daraus aus, wie spät oder früh du ankommst.

**Telemetrie-Adresse:** Voreingestellt ist `127.0.0.1:37337`, also das Spiel auf demselben Rechner. Läuft The Bus auf einem anderen Rechner, öffne die zentralen Einstellungen und trag dort dessen Adresse ein, zum Beispiel `192.168.1.20`. Ohne Portangabe gilt `37337`. Die Adresse gilt für alle Tasten. Ein leeres Feld stellt den Standard wieder her.

**Zentrale Einstellungen öffnen:** Klicke eine beliebige The-Bus-Taste an und dann auf **Zentrale Einstellungen öffnen**. Die Seite erscheint innerhalb von OpenDeck. Über das Zahnrad unter **Plugins** öffnet sich dieselbe Seite in einem eigenen Fenster. Fehlen dafür Python 3 oder WebKitGTK, erscheint sie im Browser.

## Installieren

1. Installiere [Node.js](https://nodejs.org) ab Version 20. `node --version` zeigt dir, was du hast.
2. Lade die `.streamDeckPlugin`-Datei aus dem [neuesten Release](https://github.com/jonaebert/thebus-opendeck/releases/latest).
3. Wähle in OpenDeck unter **Plugins** den Punkt **Aus Datei installieren** und dann die Datei.
4. Schalte in den Einstellungen von The Bus die **Telemetrie** ein und starte das Spiel neu.
5. Zieh die Tasten aus der Kategorie **The Bus** auf dein Deck.

## Wenn etwas nicht stimmt

Die zentralen Einstellungen zeigen live, was das Spiel meldet, und kopieren die Diagnose auf Knopfdruck.

- **„Spiel nicht verbunden“:** Das Spiel läuft nicht oder die Telemetrie ist aus. `curl http://127.0.0.1:37337/world` muss Daten liefern (bei einem anderen Rechner mit dessen Adresse). Prüfe dann auch die Telemetrie-Adresse in den zentralen Einstellungen.
- **„Keine Fahrt“:** Das Spiel läuft, aber es ist keine Linie mit Fahrplan aktiv.
- **Die Verspätung wirkt falsch:** Öffne ein [Issue](https://github.com/jonaebert/thebus-opendeck/issues) und häng die Diagnose aus den zentralen Einstellungen an, am besten während der Fahrt kopiert.

## So entsteht die Verspätung

The Bus liefert keine fertige Verspätung, nur Fahrplanzeiten, Spieluhr und Position. An einer Haltestelle vergleicht das Plugin die Spieluhr mit der planmäßigen Abfahrt. Unterwegs verteilt es die Fahrzeit nach Luftlinie auf die Strecke zwischen zwei Halten. Dort ist der Wert also eine Schätzung, die bei Umwegen etwas schwanken kann. Die Vorhersage für den nächsten Halt teilt die restliche Luftlinie durch das Tempo der letzten Abschnitte.

## Wie es weitergeht

Geplant sind vor allem Tasten, die den Bus bedienen, etwa für Türen, Bremsen und Blinker. Der Stand steht in der [Roadmap](https://github.com/jonaebert/thebus-opendeck/issues/15).

## Stand der Tests

Getestet ist das Plugin automatisch gegen ein simuliertes Spiel und ein simuliertes OpenDeck unter Linux. Die originale Stream-Deck-Software unter Windows und macOS sollte funktionieren, ist aber **ungetestet**.

## Selbst bauen

Zum Bauen brauchst du Node.js ab Version 22.18.

```bash
npm ci
npm run build    # Ergebnis liegt in dist/
npm test         # The Bus muss dafür beendet sein
npm run preview  # erneuert docs/vorschau.png
```

| Datei | Inhalt |
|---|---|
| `src/trip.ts` | Fahrtlogik und Verspätung |
| `src/telemetry.ts` | Abfrage des Spiels |
| `src/tiles.ts` | Gestaltung der Tasten |
| `src/address.ts` | Prüfung der Telemetrie-Adresse |
| `plugin/inspector/` | Einstellungen der Tasten |
| `src/settings-page.ts`, `src/settings-window.ts`, `plugin/settings/` | Zentrale Einstellungen mit Diagnose |
| `src/text.ts` | Textsatz mit eingebetteter Schrift |
| `src/main.ts` | Verbindung zu OpenDeck |

## Neue Version veröffentlichen

1. Beschreibe die Änderungen in `CHANGELOG.md` unter der neuen Versionsnummer. Ohne Eintrag erstellt GitHub die Beschreibung selbst.
2. Setze einen Tag: `git tag v2.4.0 && git push origin v2.4.0`. Alternativ legst du auf GitHub unter **Releases** ein neues Release mit diesem Tag an.

GitHub testet und baut das Plugin, übernimmt die Versionsnummer aus dem Tag und hängt die `.streamDeckPlugin`-Datei an das Release. Im Quellcode muss dafür keine Version geändert werden.

## Lizenz

[MIT](LICENSE). Die eingebettete Schrift [Barlow](https://github.com/jpt/barlow) steht unter der [SIL Open Font License](assets/fonts/OFL.txt).

Dieses Projekt ist inoffiziell und steht in keiner Verbindung zu TML-Studios oder Elgato. „The Bus“ ist ein Spiel von TML-Studios. Das Plugin ist mit Unterstützung von KI (Claude) entstanden.
