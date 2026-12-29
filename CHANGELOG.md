# Änderungen

Bis 1.0.0 gilt das Plugin als Beta. Neue Funktionen erhöhen die mittlere Stelle, Korrekturen die letzte.

## 0.17.1

- Wartest du an der Haltestelle auf die Abfahrt, etwa in der Pause, zeigen die Taste „Verspätung“ und die Fahrtanzeige die Zeit bis zur Abfahrt statt „0:00 Pünktlich“.
- Stream Deck +: Fahrlicht, Wischer und Temperatur lassen sich auf einen Drehregler legen, mit Anzeige auf dem Touchstreifen. Drücken oder Antippen schaltet Fernlicht, stellt den Wischer aus oder schaltet die Klimaanlage.
- Neu für Drehregler: „Fahrtanzeige“ mit nächstem Halt und Verspätung, Navi oder Tempo mit Tempolimit. Drehen oder Antippen wechselt.
- Liegt die Temperatur auf einem Drehregler, zeigt die Taste „Temperatur“ nur an (gestrichelter Strich).
- Unter OpenDeck braucht der Touchstreifen Version 2.13.0 oder neuer. Am echten Gerät noch ungetestet.

## 0.16.9

- Neue Tasten für den Fahrerplatz: Fahrlicht, Fernlicht mit Lichthupe, Nebellicht und Wischer, jeweils mit der aktuellen Stufe. Fahrlicht und Wischer schalten stufenweise hoch und auf demselben Weg zurück.
- Motor und Gang (D, N, R, auch alle drei auf einer Taste). D ist gelb, N weiß, R rot. Das vordere Nebellicht leuchtet grün, die Schlussleuchte gelb. Während der Fahrt gehen Motor abstellen und Gangwechsel erst beim zweiten Druck, außer von N zurück nach D.
- Klima an und aus, Temperatur wärmer und kälter.
- „Freier Schalter“: jeden Schalter des gefahrenen Busses auf eine Taste legen, mit deutschen Namen.
- Anzeigen für Tank oder Akku und belegte Sitzplätze.
- Haltewunsch und Rollstuhlwunsch werden auch erkannt, wenn die Spielversion die Feldnamen anders schreibt.
- Die Taste „Abfahrt“ zeigt an der Endstation nach zu früher Ankunft keine rote Überziehung mehr.
- Die Navi-Karte braucht weniger Rechenzeit.

## 0.14.2

- Wählst du die Taste „Haltewunsch“ aus, erklärt OpenDeck, warum das Zurücksetzen nicht in jedem Bus geht.

## 0.14.1

- Kürzere Meldung beim Haltewunsch ohne Zurücksetzen: „Nicht verfügbar“.

## 0.14.0

- Die Taste „Haltewunsch“ zeigt mit gestricheltem Strich, wenn der Bus kein Zurücksetzen anbietet, und sagt es beim Drücken.

## 0.13.0

- Eine Taste senkt den Bus ab und hebt ihn wieder an. „Nur absenken“ und „Nur anheben“ lassen sich an der Taste wählen.

## 0.12.0

- Im Mercedes eCitaro zeigen die Tasten „Absenken“ und „Anheben“, ob der Bus unten oder oben ist. Das Plugin liest das am Federweg ab.
- Das automatische Kneeling wird im eCitaro nicht mehr verkehrt herum angezeigt.

## 0.11.1

- Im Mercedes eCitaro liest die Rampentaste aus dem Spiel, ob die Rampe draußen ist.

## 0.11.0

- Eine Rampentaste fährt abwechselnd aus und ein. „Nur ausfahren“ und „Nur einfahren“ lassen sich an der Taste wählen.

## 0.10.0

- Neue Tasten: Kneeling (absenken, anheben, Automatik), Rampe, Innenlicht (ein/aus, gedimmt, hell) und Fahrerlicht.
- Die Taste „Haltewunsch“ setzt den Wunsch beim Drücken zurück, wenn der Bus das anbietet.
- Die Türfreigabe zeigt keinen Haken mehr, solange sie eine offene Tür anzeigt.
- Die Diagnose enthält auch die Schalter für Kneeling und Licht.
- Die neuen Funktionen sind im Spiel noch ungetestet.

## 0.9.1

- Bei den Blinker-Tasten weist OpenDeck auf „Animationen reduzieren“ hin.
- Beim Blinken bleibt der Strich unten farbig.
- Neue Einstellung „Animationen reduzieren“: Blinker leuchten dauerhaft.
- Blinker und Warnblinker blinken auf der Taste.
- Nach schnellem Schließen und Öffnen zeigt Tür 1 die Türflügel richtig.
- Tür 1 zeigt gesperrte Türflügel auch im Mercedes eCitaro.

## 0.7.0

- Neue Tasten, die den Bus bedienen: Tür 1 bis 4, Türfreigabe, Feststellbremse, Haltestellenbremse, Blinker links und rechts, Warnblinker.
- Jede Taste zeigt den Zustand, den das Spiel meldet. Hat der Bus die Funktion nicht, sagt die Taste das.
- Tür 1 zeigt gesperrte Türflügel im Solaris und im MAN.
- Im MAN meldet die Taste für Tür 1, wenn Türfreigabe oder Haltestellenbremse fehlen.
- Die Türfreigabe zeigt eine offene Tür, für die keine eigene Taste zu sehen ist.
- Die Diagnose enthält den letzten Tastendruck und immer die Fahrzeugdaten.
- Im Spiel getestet vor allem mit Solaris Urbino 18 und MAN Lion's City DD.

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
