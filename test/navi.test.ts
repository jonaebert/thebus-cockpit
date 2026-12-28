import assert from "node:assert/strict";
import { test } from "node:test";
import { findTurn, navigate, Roadmap, type NaviView, type Point } from "../src/navi.ts";
import type { GeoPoint } from "../src/trip.ts";

// Kleine Stadt in Metern um einen Punkt in Berlin.
const geo = ([x, y]: Point): GeoPoint => [52.5 + y / 111_195, 13.4 + x / 111_195 / Math.cos((52.5 * Math.PI) / 180)];
const lane = (...points: Point[]) => ({
	geometry: { type: "LineString", coordinates: points.map((p) => geo(p).toReversed()) },
});
const map = new Roadmap({
	features: [
		lane([0, 0], [0, 120]),
		// Spur 1 liegt neben Spur 0 und biegt nach Osten ab.
		lane([3.5, 0], [3.5, 140], [6, 150], [14, 157], [25, 160]),
		lane([25, 160], [300, 160]),
		lane([5000, 5000], [5000, 5100]),
	],
});
const line = map.line({ Paths: [{ PathLanes: [0, 1] }, { PathLanes: [2] }] });
const live = (bus: Point, stop?: Point) => {
	const navi = navigate(map, line, geo(bus), stop && geo(stop));
	assert.equal(navi.state, "live");
	return navi as NaviView;
};
const near = (actual: number, expected: number, tolerance: number) =>
	assert.ok(Math.abs(actual - expected) <= tolerance, `${actual} statt ${expected}`);

test("Spurwechsel springt nicht zurück", () => {
	assert.equal(line.length, 7);
	const ys = line.map((p) => p[1]);
	assert.deepEqual(ys, ys.toSorted((a, b) => a - b));
});

test("Abbiegung und Halt mit Entfernung", () => {
	const { turn, stop } = live([0, 20], [100, 163]);
	assert.equal(turn?.direction, "right");
	near(turn!.metres, 130, 15);
	near(stop!.metres, 222, 10);
	assert.equal(live([100, 160]).turn, undefined);
	// Der Halt liegt schon hinter dem Bus, die Entfernung wird nicht negativ.
	assert.ok((live([200, 160], [170, 163]).stop?.metres ?? 0) >= 0);
});

test("die Karte zeigt in Fahrtrichtung", () => {
	const { route, roads } = live([100, 160]);
	const end = route.at(-1)!;
	near(end[0], 0, 1);
	near(end[1], 200, 2);
	assert.equal(roads.length, 3);
});

test("links, S-Kurve und Bogen", () => {
	assert.equal(findTurn([[0, 0], [0, 100], [-100, 100]])?.direction, "left");
	near(findTurn([[0, 0], [0, 100], [-100, 100]])!.metres, 100, 5);
	assert.equal(findTurn([[0, 0], [0, 100], [-60, 80], [-60, 0]])?.direction, "left");
	assert.equal(findTurn([[0, 0], [0, 100], [20, 200], [60, 300], [120, 400]]), undefined);
});

test("ohne Route, abseits und mit unbrauchbaren Daten", () => {
	assert.equal(navigate(map, map.line({}), geo([0, 0]), undefined).state, "none");
	assert.equal(navigate(map, line, geo([900, 900]), undefined).state, "off");
	for (const broken of [{ features: {} }, { features: 5 }, { features: "x" }, { features: [null] }]) assert.equal(new Roadmap(broken as never).size, 0);
	for (const broken of [{ Paths: 5 }, { Paths: {} }, { Paths: [{ PathLanes: 7 }] }, { Paths: [null] }]) assert.deepEqual(map.line(broken as never), []);
	assert.equal(map.line({ Paths: [{ PathLanes: [0, 3] }] }).length, 2, "eine weit entfernte Spur gehört nicht zur Linie");
	assert.equal(new Roadmap(undefined).size, 0);
	assert.equal(new Roadmap({ features: [{}, { geometry: { type: "Point", coordinates: [1, 2] } }] }).size, 0);
});
