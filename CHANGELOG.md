# Änderungen

Bis 1.0.0 gilt das Plugin als Beta. Neue Funktionen erhöhen die mittlere Stelle, Korrekturen die letzte.

## 0.6.1

- MAN: Links und rechts gesperrt waren vertauscht.
- Entsperren bei offener Tür öffnet in der Anzeige keinen Flügel mehr.

## 0.6.0

- Tür 1 zeigt gesperrte Flügel auch im MAN.

## 0.5.4

- Tür 1 im MAN: Die Taste drückt den Türtaster und lässt ihn wieder los. Im Spiel noch ungetestet.

## 0.5.3

- Kein falsches Warnzeichen mehr, wenn das Spiel eine gelungene Aktion mit „Action Failed“ beantwortet.
- Die Haltestellenbremse gilt nicht mehr als an, wenn nur ihr Taster schwach beleuchtet ist.

## 0.5.2

- Wird bei offener Tür ein Flügel gesperrt, bleibt er in der Anzeige offen, mit Schloss.

## 0.5.1

- Die Türfreigabe zeigt eine offene Tür nur noch, wenn für diese Tür keine eigene Taste zu sehen ist.
- Tür 1 zeigt einen gesperrten Flügel als offen, wenn beide Flügel offen stehen.

## 0.5.0

- Tür 1 zeigt gesperrte Türflügel rot mit Schloss. Bisher geht das in Bussen mit je einem Schalter pro Flügel, etwa im Solaris.

## 0.4.0

- Die Taste Türfreigabe zeigt zusätzlich, wenn noch eine Tür offen ist, und welche.

## 0.3.1

- Die Diagnose enthält die Fahrzeugdaten auch dann, wenn beim Kopieren keine Bus-Taste sichtbar ist.

## 0.3.0

- Neue Tasten, die den Bus bedienen: Tür 1 bis 4, Türfreigabe, Feststellbremse, Haltestellenbremse, Blinker links und rechts, Warnblinker.
- Jede Taste zeigt den Zustand, den das Spiel meldet. Hat der Bus die Funktion nicht, sagt die Taste das.
- Die Diagnose enthält den letzten Tastendruck mit der Antwort des Spiels.
- Die Bedienung ist noch nicht im Spiel getestet.

## 0.2.6

- OpenDeck zeigt die Version mit drei Stellen
- Unlesbare Kartendaten werden vollständig abgefangen

## 0.2.5

- Navi lädt nach einem Wechsel der Stadt sofort das neue Straßennetz und belastet das Spiel abseits der Route nicht mehr mit wiederholten Abfragen
- Unbrauchbare Kartendaten können das Plugin nicht mehr beenden

## 0.2.4

- Rollstuhlwunsch leuchtet blau mit Rollstuhlzeichen statt rot

## 0.2.3

- Rollstuhlwunsch im Ebusco wird erkannt
- Türen und Schalter werden unabhängig von der Schreibweise der Spielversion gelesen
- Die Diagnose ist kürzer, weil sie die gezeichnete Karte weglässt

## 0.2.2

- Rollstuhlwunsch wird auch bei Bussen erkannt, die ihn über einen Schalter statt über eine Lampe melden
- Die Diagnose enthält die Schalter für Rollstuhl, Rampe und Haltewunsch

## 0.2.1

- Die Taste Ziel nennt die verbleibenden Haltestellen jetzt als „2 Halte“ statt „noch 2“

## 0.2.0

- Neue Taste Tempo mit Tempolimit, wird bei Überschreitung rot
- Neue Taste Haltewunsch, leuchtet rot, sobald ein Fahrgast aussteigen möchte
- Neues Symbol: Bus im Lenkrad

## 0.1.0

Erste Testversion, von Grund auf neu gebaut.

- Sechs Tasten: Verspätung, Nächster Halt, Abfahrt, Spielzeit, Ziel und Navi
- Eigenes Design mit einer Strecke am unteren Rand jeder Taste
- Einstellbare Pünktlichkeitsgrenze, Anzeige wahlweise ohne Sekunden
- Zentrale Einstellungen mit Telemetrie-Adresse, Verbindungsstatus und Diagnose in einem eigenen Fenster
- Verspätung unterwegs wahlweise in diesem Moment oder voraussichtlich bei Ankunft am nächsten Halt
- Unterstützt die Datenformate älterer und neuerer Spielversionen
- Verspätung bleibt nach der Ankunft an der Endstation stehen
