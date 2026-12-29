# Cockpit für The Bus

Bringt [The Bus](https://store.steampowered.com/app/491540/The_Bus/) auf dein Stream Deck. Das Plugin ist noch eine **Beta** (Version 0.x). Die Tasten zeigen live Fahrplan, Navi, Tempo und Haltewunsch, Tank oder Akku und Sitzplätze und bedienen Türen, Bremsen, Blinker, Kneeling, Rampe, Licht, Wischer, Motor, Gänge und Klima.

> [!NOTE]
> **Mit KI erstellt:** Code, Gestaltung und Texte dieses Plugins hat Claude (Anthropic) nach Vorgaben von Jona Ebert geschrieben. Jona testet die Versionen im Spiel. Das Plugin ist inoffiziell und stammt nicht von TML-Studios oder Elgato.

| Software | Stand |
|---|---|
| [OpenDeck](https://github.com/nekename/OpenDeck) unter Linux | im Spiel getestet |
| Stream-Deck-Software ab 6.6 unter Windows | Plugin automatisch unter Windows geprüft, in der Software selbst noch ungetestet |
| Stream-Deck-Software ab 6.6 unter macOS | ungetestet |

![Tasten in verschiedenen Situationen](docs/vorschau.png)

## Tasten

| Taste | Zeigt | Strecke am unteren Rand |
|---|---|---|
| **Verspätung** | Abweichung vom Fahrplan. **Plus heißt zu spät**, Minus zu früh. | Mitte ist pünktlich, der Rand sind fünf Minuten oder mehr |
| **Nächster Halt** | Nächste Haltestelle, beim Halten die aktuelle | Weg zwischen letzter und nächster Haltestelle |
| **Abfahrt** | Planmäßige Abfahrt mit Countdown, bei Überziehung rot die Verspätung | Füllt sich in den letzten fünf Minuten |
| **Spielzeit** | Uhrzeit im Spiel | Sekunden der laufenden Minute |
| **Ziel** | Endstation und Zahl der verbleibenden Halte | Fortschritt der ganzen Fahrt |
| **Navi** | Karte in Fahrtrichtung mit Route, nächster Abbiegung oder nächstem Halt und der Entfernung dorthin | entfällt |
| **Tempo** | Geschwindigkeit in km/h und das aktuelle Tempolimit als Schild. Ab 3 km/h zu viel wird die Anzeige rot. | Tempo im Verhältnis zum Limit |
| **Haltewunsch** | Leuchtet rot, sobald jemand aussteigen möchte, und blau mit Rollstuhlzeichen, wenn der Bus einen Rollstuhlwunsch meldet | leuchtet mit |
| **Tank oder Akku** | Füllstand in Prozent, unter 15 % rot. Elektrobusse zeigen „Akku“ | Füllstand |
| **Fahrgäste** | Belegte und vorhandene Sitzplätze. Stehende Fahrgäste zählt das Spiel nicht | Anteil der belegten Plätze |

### Bedienen

| Taste | Beim Drücken | Leuchtet, wenn |
|---|---|---|
| **Tür** (1 bis 4, an der Taste wählbar) | öffnet oder schließt die Tür | die Tür offen ist. Gesperrte Flügel von Tür 1 sind rot mit Schloss (Solaris, MAN und Mercedes eCitaro) |
| **Türfreigabe** | schaltet die Freigabe um | die Freigabe an ist. Steht eine Tür ohne eigene Taste noch offen, zeigt die Taste das gelb an |
| **Feststellbremse** | zieht an oder löst | die Bremse angezogen ist |
| **Haltestellenbremse** | schaltet die Bremse um | die Bremse hält |
| **Blinker links / rechts** | schaltet den Blinker, erneut gedrückt wieder aus | der Blinker an ist (die Taste blinkt, abschaltbar unter „Animationen reduzieren“) |
| **Warnblinker** | schaltet um | der Warnblinker an ist (die Taste blinkt) |
| **Kneeling** | senkt ab und hebt an im Wechsel, solange du die Taste hältst. Auch nur eine Richtung oder die Automatik ist wählbar | der Bus abgesenkt ist (Mercedes eCitaro, gelesen am Federweg). Meldet der Bus nichts, bleibt das Zeichen weiß |
| **Rampe** | fährt abwechselnd aus und ein, solange du die Taste hältst. Die Beschriftung zeigt den nächsten Schritt. Auch nur eine Richtung ist wählbar | die Rampe draußen ist (Mercedes eCitaro). In anderen Bussen merkt sich das Plugin seinen letzten Befehl |
| **Innenlicht** (ein/aus, gedimmt, hell) | schaltet das Licht. MAN und Scania kennen statt gedimmt und hell nur dunkler und heller | das Licht an ist |
| **Fahrerlicht** | schaltet um | das Licht an ist |
| **Haltewunsch** | setzt den Wunsch zurück, wenn der Bus das anbietet. Sonst ist der Strich gestrichelt, und die Taste sagt es beim Drücken | jemand aussteigen möchte |
| **Fahrlicht** | schaltet Stufe für Stufe Aus, Standlicht, Abblendlicht und auf demselben Weg zurück. Auch nur eine Richtung ist wählbar. Die Taste zeigt das Zeichen zur Stufe | Licht an ist |
| **Fernlicht** (oder Lichthupe) | schaltet das Fernlicht. Die Lichthupe gilt nur, solange du die Taste hältst | das Fernlicht an ist |
| **Nebellicht** (vorn oder Schlussleuchte) | schaltet das Licht, bei vielen Bussen über den Lichtschalter | das Licht an ist |
| **Wischer** | schaltet Stufe für Stufe Aus, Intervall, Normal, Schnell und auf demselben Weg zurück. Auch nur schneller oder langsamer ist wählbar | der Wischer läuft |
| **Motor** | startet oder stellt ab. Während der Fahrt erst beim zweiten Druck | der Motor läuft |
| **Gang** | wechselt D, N, R, N, D, oder legt fest D, N oder R ein. Während der Fahrt braucht ein Wechsel einen zweiten Druck, außer von N zurück nach D | D eingelegt ist, bei festen Tasten ihr Gang |
| **Klima** | schaltet die Klimaanlage um | die Klimaanlage an ist |
| **Temperatur** (wärmer oder kälter) | stellt eine Stufe weiter und zeigt die eingestellte Temperatur, wenn der Bus sie nennt | entfällt |
| **Freier Schalter** | betätigt einen beliebigen Schalter des Busses. An der Taste wählst du Schalter, Aktion und Beschriftung. Die Namen sind deutsch | der Schalter nicht in seiner Ausgangsstellung ist |

Kneeling, Rampe, Innenlicht, Fahrerlicht und das Zurücksetzen sind im Mercedes eCitaro nur zum Teil getestet. Alles ab **Fahrlicht** sowie Tank und Fahrgäste ist aus aufgezeichneten Fahrzeugdaten abgeleitet und **im Spiel noch ungetestet**.

Jeder Bus benennt seine Schalter anders, deshalb richtet sich das Plugin nach dem Bus, den du gerade fährst. **„Nicht in diesem Bus“** heißt, er hat die Funktion nicht. Ein **gestrichelter Strich** unten heißt, die Taste kann in diesem Bus nur anzeigen. Getestet ist die Bedienung vor allem mit Solaris Urbino 18 und MAN Lion's City DD, und noch nicht jede Taste in jedem Bus. Manche Busse verriegeln selbst: Im MAN öffnet Tür 1 nur bei laufendem Motor und mit Türfreigabe oder Haltestellenbremse. Fehlt beides, meldet die Taste beim Drücken „Erst Freigabe oder Haltebremse“.

### Drehregler (Stream Deck +)

Zieh die Aktion auf einen Regler. Das Feld darüber auf dem Touchstreifen zeigt den Zustand.

| Regler | Drehen | Drücken oder Antippen |
|---|---|---|
| **Fahrlicht** | Aus, Standlicht, Abblendlicht | Fernlicht ein und aus |
| **Wischer** | Stufe wählen | Wischer aus |
| **Temperatur** | wärmer oder kälter. Die Taste „Temperatur“ zeigt dann nur an | Klimaanlage ein und aus |
| **Fahrtanzeige** | wechselt zwischen nächstem Halt mit Verspätung, Navi und Tempo mit Limit | nächste Anzeige |

Unter OpenDeck braucht der Touchstreifen Version 2.13.0 oder neuer. Die Regler sind bisher nur simuliert getestet, **noch nicht am echten Gerät**.

Wartest du an der Haltestelle auf die Abfahrt, zeigt **Verspätung** stattdessen „Abfahrt in“ mit der verbleibenden Zeit.

Bei **Verspätung** kannst du einstellen, ab welcher Abweichung der Bus nicht mehr als pünktlich gilt und ob Sekunden angezeigt werden.

**Verspätung unterwegs:** In den zentralen Einstellungen wählst du, was die Tasten Verspätung und Abfahrt zwischen zwei Halten zeigen:

- **Verspätung in diesem Moment** (Voreinstellung): Abweichung vom Fahrplan an der aktuellen Stelle. Fährst du schneller als geplant, schrumpft sie bis zum Halt.
- **Voraussichtliche Verspätung am nächsten Halt:** Das Plugin lernt dein Tempo und rechnet daraus aus, wie spät oder früh du ankommst.

**Telemetrie-Adresse:** Voreingestellt ist `127.0.0.1:37337`, also das Spiel auf demselben Rechner. Läuft The Bus auf einem anderen Rechner, öffne die zentralen Einstellungen und trag dort dessen Adresse ein, zum Beispiel `192.168.1.20`. Ohne Portangabe gilt `37337`. Die Adresse gilt für alle Tasten. Ein leeres Feld stellt den Standard wieder her.

**Zentrale Einstellungen öffnen:** Klicke eine beliebige The-Bus-Taste an und dann auf **Zentrale Einstellungen öffnen**. In OpenDeck geht das auch über das Zahnrad unter **Plugins**. Beides öffnet ein eigenes Fenster. Fehlen dafür unter Linux Python 3 oder WebKitGTK, erscheint die Seite innerhalb von OpenDeck oder im Browser.

## Installieren

Lade zuerst die `.streamDeckPlugin`-Datei aus dem [neuesten Release](https://github.com/jonaebert/thebus-cockpit/releases/latest).

**OpenDeck unter Linux**

1. Installiere [Node.js](https://nodejs.org) ab Version 20. `node --version` zeigt dir, was du hast.
2. Wähle in OpenDeck unter **Plugins** den Punkt **Aus Datei installieren** und dann die Datei.

**Stream-Deck-Software unter Windows**

1. Öffne die Datei mit einem Doppelklick und bestätige die Installation. Node.js bringt die Software selbst mit.

**Danach**

1. Schalte in den Einstellungen von The Bus die **Telemetrie** ein und starte das Spiel neu.
2. Zieh die Tasten aus der Kategorie **The Bus** auf dein Deck.

## Wenn etwas nicht stimmt

Die zentralen Einstellungen zeigen live, was das Spiel meldet, und kopieren die Diagnose auf Knopfdruck.

- **„Spiel nicht verbunden“:** Das Spiel läuft nicht oder die Telemetrie ist aus. `curl http://127.0.0.1:37337/world` muss Daten liefern (bei einem anderen Rechner mit dessen Adresse). Prüfe dann auch die Telemetrie-Adresse in den zentralen Einstellungen.
- **„Keine Fahrt“:** Das Spiel läuft, aber es ist keine Linie mit Fahrplan aktiv.
- **Die Verspätung wirkt falsch:** Öffne ein [Issue](https://github.com/jonaebert/thebus-cockpit/issues) und häng die Diagnose aus den zentralen Einstellungen an, am besten während der Fahrt kopiert.

## So entsteht die Verspätung

The Bus liefert keine fertige Verspätung, nur Fahrplanzeiten, Spieluhr und Position. An einer Haltestelle vergleicht das Plugin die Spieluhr mit der planmäßigen Abfahrt. Unterwegs verteilt es die Fahrzeit nach Luftlinie auf die Strecke zwischen zwei Halten. Dort ist der Wert also eine Schätzung, die bei Umwegen etwas schwanken kann. Die Vorhersage für den nächsten Halt teilt die restliche Luftlinie durch das Tempo der letzten Abschnitte.

## So entsteht das Navi

The Bus meldet das Straßennetz und die Fahrspuren deiner Route, aber keine Abbiegehinweise. Das Plugin zeichnet daraus die Karte und erkennt Abbiegungen am Verlauf der Route. Eine enge Kurve kann deshalb auch als Abbiegung erscheinen, und Hinweise zu Fahrspuren oder Kreisverkehren gibt es nicht. Ist die Navi-Taste nicht sichtbar, fragt das Plugin die Karte nicht ab.

## Wie es weitergeht

Der Stand der nächsten Schritte steht bei den [Meilensteinen](https://github.com/jonaebert/thebus-cockpit/milestones).

## Stand der Tests

Bei jeder Änderung laufen Tests unter Linux und Windows gegen ein simuliertes Spiel und eine simulierte Stream-Deck-Software. In der echten Stream-Deck-Software ist das Plugin noch **ungetestet**. Rückmeldungen dazu sind willkommen.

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
| `src/navi.ts` | Karte und Abbiegungen |
| `src/bus.ts` | Tempo, Tempolimit, Haltewunsch, Tank und Sitzplätze |
| `src/controls.ts`, `src/drive.ts`, `src/raw.ts` | Zustände und Aktionen der Bedientasten |
| `src/tiles.ts` | Gestaltung der Tasten |
| `src/dials.ts`, `plugin/layouts/` | Gestaltung des Touchstreifens |
| `src/address.ts` | Prüfung der Telemetrie-Adresse |
| `plugin/inspector/` | Einstellungen der Tasten |
| `src/settings-page.ts`, `src/settings-window.ts`, `plugin/settings/` | Zentrale Einstellungen mit Diagnose |
| `src/text.ts` | Textsatz mit eingebetteter Schrift |
| `src/main.ts` | Verbindung zu OpenDeck oder zur Stream-Deck-Software |

## Neue Version veröffentlichen

1. Setze die Nummer mit `npm version 1.2.3 --no-git-tag-version`. Das ändert `package.json`, `package-lock.json` und `plugin/manifest.json`.
2. Beschreibe die Änderungen in `CHANGELOG.md` unter derselben Nummer. Ein Test prüft, dass alle Stellen übereinstimmen.
3. Ist alles auf `main`, leg auf GitHub unter **Releases** ein neues Release mit dieser Nummer als Tag an. Der Tag hat die Form `x.x.x` ohne `v`.

GitHub testet und baut das Plugin und hängt die `.streamDeckPlugin`-Datei an das Release. Passt der Tag nicht zur Version im Quellcode, bricht der Build ab. Ist die Beschreibung leer, kommt sie aus der `CHANGELOG.md`.

## Lizenz

[MIT](LICENSE). Die eingebettete Schrift [Barlow](https://github.com/jpt/barlow) steht unter der [SIL Open Font License](assets/fonts/OFL.txt).

Dieses Projekt ist inoffiziell und steht in keiner Verbindung zu TML-Studios oder Elgato. „The Bus“ ist ein Spiel von TML-Studios.
