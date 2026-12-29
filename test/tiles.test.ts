import assert from "node:assert/strict";
import { test } from "node:test";
import { fitBlock, measure } from "../src/text.ts";
import { COLOR, formatClock, formatDelay, formatDistance, renderTile, TILES, waiting, type TileKind } from "../src/tiles.ts";

test("Plus heißt zu spät, Minus zu früh", () => {
	assert.equal(formatDelay(135), "+2:15");
	assert.equal(formatDelay(-80), "−1:20");
	assert.equal(formatDelay(0), "0:00");
	assert.equal(formatDelay(135, "minutes"), "+2");
	assert.equal(formatDelay(-30, "minutes"), "0");
});

test("Abfahrt und Verspätung nennen bei Überziehung denselben Wert", () => {
	const trip = {
		stop: "A", atStop: false, legProgress: 0.5, destination: "B", stopsLeft: 1, stopsTotal: 2,
		departure: 28920, untilDeparture: -20, delay: 80, delayAtArrival: 65,
	};
	const departure = (delay: number, delayAt: "now" | "arrival") =>
		renderTile("departure", { online: true, clock: 28940, trip: { ...trip, delay } }, {}, delayAt);
	const sameAs = (delay: number) => renderTile("departure", { online: true, clock: 28940, trip: { ...trip, untilDeparture: -delay, delay } });
	assert.equal(departure(80, "now"), sameAs(80));
	assert.equal(departure(80, "arrival"), sameAs(65));
});

test("Abfahrt: früh an der Endstation ist nach der Abfahrtszeit nichts überfällig", () => {
	const trip = { stop: "B", atStop: true, legProgress: 1, destination: "B", stopsLeft: 0, stopsTotal: 2, departure: 28920, delay: -120 };
	const tile = (untilDeparture: number) => renderTile("departure", { online: true, clock: 28920, trip: { ...trip, untilDeparture } });
	// Kein Zusatzwert und kein Rot, also dasselbe Bild, egal wie lange die Zeit vorbei ist.
	assert.equal(tile(-5), tile(-300));
	assert.ok(!tile(-5).includes(COLOR.late));
});

test("Entfernungen gerundet", () => {
	assert.deepEqual([-3, 4, 126, 996, 1240].map(formatDistance), ["0 m", "0 m", "130 m", "1,0 km", "1,2 km"]);
});

test("Uhrzeit", () => assert.equal(formatClock(65 * 60 + 59), "01:05"));

test("Haltestellennamen passen vollständig auf die Taste", () => {
	const box = { width: 116, height: 68, maxSize: 33, minSize: 17, leading: 1.02 };
	for (const name of ["Mäckeritzwiesen", "Friedrich-Olbricht-Damm/Saatwinkler Damm", "S+U Hauptbahnhof", "U Jakob-Kaiser-Platz"]) {
		const { lines, size } = fitBlock(name, "text", box);
		assert.equal(lines.join("").replaceAll(" ", ""), name.replaceAll(" ", ""), name);
		for (const line of lines) assert.ok(measure(line, "text", size) <= box.width, `${name}: ${line}`);
	}
	const endless = fitBlock("Donaudampfschifffahrtsgesellschaft ".repeat(6), "text", box);
	assert.ok(endless.lines.at(-1)!.endsWith("…"));
});

test("Jede Taste zeichnet jeden Zustand ohne ungültige Zahlen", () => {
	const trip = { stop: "A", atStop: false, legProgress: 0, destination: "B", stopsLeft: 1, stopsTotal: 1 };
	const states = [
		{ online: false },
		{ online: true },
		{ online: true, clock: 0 },
		{ online: true, clock: 0, trip },
		{ online: true, clock: 1, trip: { ...trip, atStop: true, delay: -9999, departure: 0, untilDeparture: -9999 } },
		{ online: true, bus: {} },
		{ online: true, bus: { speed: 0, stopRequest: "none" } },
		{ online: true, bus: { speed: 123, limit: 100, stopRequest: "stop" } },
		{ online: true, bus: { speed: 5, limit: 5, stopRequest: "wheelchair" } },
	] as const;
	for (const kind of Object.keys(TILES) as TileKind[])
		for (const state of states) {
			const svg = renderTile(kind, state, { tolerance: "abc" });
			assert.match(svg, /^<svg .*<\/svg>$/);
			assert.doesNotMatch(svg, /NaN|undefined|Infinity/);
		}
});

test("Türfreigabe zeigt offene Türen, auch bei ausgeschalteter Freigabe", () => {
	const tile = (on: boolean, ...doors: boolean[]) =>
		renderTile("clearance", { online: true, controls: { clearance: { on, events: ["x"] }, doors: doors.map((open) => ({ on: open, events: [] })) } });
	for (const on of [true, false]) {
		assert.notEqual(tile(on, false, true), tile(on, false, false));
		assert.notEqual(tile(on, false, true), tile(on, true, false), "nennt die Tür");
		assert.notEqual(tile(on, true, true), tile(on, true, false));
	}
	assert.notEqual(tile(true, true), tile(false, true));
});

test("Türfreigabe überlässt Türen mit eigener Taste dieser Taste", () => {
	const tile = (first: boolean, second: boolean, ownTiles: number[] = []) => {
		const doors = [first, second].map((on) => ({ on, events: [] }));
		return renderTile("clearance", { online: true, controls: { clearance: { on: true, events: ["x"] }, doors } }, {}, "now", ownTiles);
	};
	assert.equal(tile(true, false, [1]), tile(false, false));
	assert.notEqual(tile(true, false), tile(false, false));
	assert.equal(tile(true, true, [1]), tile(false, true), "Tür 2 hat keine eigene Taste");
});

test("Blinker: In der Dunkelphase bleibt der Strich unten farbig", () => {
	const tile = (control: { on: boolean; dim?: boolean }) =>
		renderTile("left", { online: true, controls: { doors: [], left: { ...control, events: ["IndicatorDown"] } } });
	const track = (svg: string) => /<path d="M[\d.]+ \d+H[\d.]+" stroke="([^"]+)"/.exec(svg)![1];
	assert.equal(track(tile({ on: true, dim: true })), track(tile({ on: true })));
	assert.notEqual(track(tile({ on: true })), track(tile({ on: false })));
	assert.notEqual(tile({ on: true, dim: true }), tile({ on: true }));
});

test("Warten auf die Abfahrt: Zeit bis dahin statt „0:00 Pünktlich“", () => {
	const trip = {
		delay: 0, delayAtArrival: 0, stop: "Alexanderplatz", atStop: true, departure: 55800, untilDeparture: 203,
		legProgress: 1, destination: "Ende", stopsLeft: 17, stopsTotal: 18,
	};
	const tile = (change: object) => renderTile("delay", { online: true, clock: 55597, trip: { ...trip, ...change } });
	assert.equal(waiting(trip), 203);
	assert.notEqual(tile({}), tile({ untilDeparture: 0 }));
	assert.notEqual(tile({}), tile({ untilDeparture: 202 }));
	// Unterwegs, verspätet oder zu früh bleibt es bei der Abweichung.
	for (const change of [{ atStop: false }, { delay: 20 }, { delay: -20 }]) assert.equal(waiting({ ...trip, ...change }), undefined);
});
