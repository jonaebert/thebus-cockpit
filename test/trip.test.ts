import assert from "node:assert/strict";
import { describe, test } from "node:test";
import { parseTime, timeBetween, TripTracker, type RawMission } from "../src/trip.ts";

// Vier Haltestellen im Abstand von rund 1.100 Metern auf einer geraden Strecke.
const stop = (StopName: string, lat: number, arrival: string, departure = arrival) => ({
	StopName,
	ArrivalTime: `2026-05-04T${arrival}`,
	DepartureTime: `2026-05-04T${departure}`,
	GeoLocation: [lat, 13.4],
});
const Stops = [
	stop("Anfang", 52.5, "08:00:00"),
	stop("Markt", 52.51, "08:02:00", "08:03:00"),
	stop("Brücke", 52.52, "08:05:00"),
	stop("Ende", 52.53, "08:07:00"),
];
const at = (tracker: TripTracker, time: string, lat: number | undefined, mission: Partial<RawMission> = {}) =>
	tracker.update({
		world: { DateTime: `2026-05-04T${time}`, IsInMainMenu: "false" },
		player: lat === undefined ? {} : { GeoLocation: [lat, 13.4] },
		mission: { Stops, NextStopIndex: 1, LastStopReachedIndex: 0, ...mission },
	});

test("Uhrzeiten lesen", () => {
	assert.equal(parseTime("2026-05-04T08:02:30"), 28950);
	assert.equal(parseTime("2026-05-04T08:02:30.500Z"), 28950);
	assert.equal(parseTime("2026.05.04-08.02.30"), 28950);
	assert.equal(parseTime("08:02"), 28920);
	assert.equal(parseTime("2026.05.04"), undefined);
	assert.equal(parseTime("2026-05-04"), undefined);
	assert.equal(parseTime(undefined), undefined);
});

test("Zeitspannen über Mitternacht", () => {
	assert.equal(timeBetween(86390, 20), 30);
	assert.equal(timeBetween(20, 86390), -30);
});

describe("Verspätung", () => {
	const delay = (time: string, lat: number | undefined, mission?: Partial<RawMission>) =>
		at(new TripTracker(), time, lat, mission).trip?.delay;

	test("vor der ersten Abfahrt pünktlich, danach zu spät", () => {
		assert.equal(delay("07:55:00", 52.5), 0);
		assert.equal(delay("08:01:10", 52.5), 70);
	});
	test("am Zwischenhalt: zu früh, Standzeit, zu spät", () => {
		assert.equal(delay("08:01:00", 52.51), -60);
		assert.equal(delay("08:02:30", 52.51), 0);
		assert.equal(delay("08:04:15", 52.51), 75);
	});
	test("unterwegs nach Streckenanteil", () => {
		assert.equal(delay("08:01:00", 52.505), 0);
		assert.equal(delay("08:03:15", 52.505), 135);
		assert.equal(delay("08:00:30", 52.505), -30);
	});
	test("ohne Position nur, was sicher überfällig ist", () => {
		assert.equal(delay("08:01:00", undefined), undefined);
		assert.equal(delay("08:02:40", undefined), 40);
	});
	test("bleibt nach Ankunft an der Endstation stehen", () => {
		const tracker = new TripTracker();
		const mission = { NextStopIndex: 3, LastStopReachedIndex: 2 };
		assert.equal(at(tracker, "08:08:00", 52.53, mission).trip?.delay, 60);
		const later = at(tracker, "08:20:00", 52.53, mission).trip!;
		assert.equal(later.delay, 60);
		assert.equal(later.stopsLeft, 0);
	});
});

test("Haltestelle: am Halt, unterwegs und ohne Halt durchgefahren", () => {
	const tracker = new TripTracker();
	const show = (time: string, lat: number) => {
		const trip = at(tracker, time, lat).trip!;
		return [trip.stop, trip.atStop, trip.stopsLeft];
	};
	assert.deepEqual(show("08:00:00", 52.5), ["Anfang", true, 3]);
	assert.deepEqual(show("08:01:00", 52.505), ["Markt", false, 3]);
	assert.deepEqual(show("08:02:00", 52.51), ["Markt", true, 2]);
	// Das Spiel meldet weiter Halt 1 als nächsten, der Bus ist aber schon vorbei.
	assert.deepEqual(show("08:03:30", 52.515), ["Brücke", false, 2]);
});

test("Eine neue Fahrt beginnt wieder von vorn", () => {
	const tracker = new TripTracker();
	at(tracker, "08:06:00", 52.525, { NextStopIndex: 3 });
	const again = Stops.map((s) => ({ ...s, DepartureTime: s.DepartureTime.replace("T08", "T09") }));
	assert.equal(at(tracker, "09:00:00", 52.5, { Stops: again }).trip?.stop, "Anfang");
});

test("Indexwerte als Text, Hauptmenü und fehlende Daten", () => {
	assert.equal(at(new TripTracker(), "08:03:30", 52.515, { NextStopIndex: "2" }).trip?.stop, "Brücke");
	const tracker = new TripTracker();
	assert.deepEqual(tracker.update({ world: { IsInMainMenu: "true", DateTime: "2026-05-04T08:00:00" } }), {});
	assert.deepEqual(tracker.update({ world: { DateTime: "2026-05-04T08:00:00" } }), { clock: 28800 });
	assert.deepEqual(tracker.update({}), { clock: undefined });
	assert.equal(at(tracker, "08:00:00", 52.5, { Stops: [{}, {}] }).trip?.stop, "Unbekannt");
});

describe("Datenformat neuerer Spielversionen", () => {
	const convert = (s: (typeof Stops)[number]) => ({
		StopName: s.StopName,
		ArrivalTime: s.ArrivalTime.replaceAll("-", ".").replaceAll(":", ".").replace("T", "-"),
		DepartureTime: s.DepartureTime.replaceAll("-", ".").replaceAll(":", ".").replace("T", "-"),
		GeoLocation: { X: s.GeoLocation[1]!, Y: s.GeoLocation[0]! },
	});
	// Start und Endstation stehen doppelt in der Liste.
	const list = [Stops[0]!, ...Stops, Stops.at(-1)!].map(convert);

	test("Punktformat, Position als Objekt und verschobener Index", () => {
		const trip = at(new TripTracker(), "08:03:15", 52.505, { Stops: list, NextStop: list[2], NextStopIndex: 3 }).trip!;
		assert.deepEqual([trip.stop, trip.delay, trip.departure, trip.stopsLeft], ["Markt", 135, 28980, 3]);
	});
	test("nur die zuletzt erreichte Haltestelle ist bekannt", () => {
		const mission = { Stops: list, NextStop: {}, LastStopReached: list[2], NextStopIndex: 9 };
		assert.equal(at(new TripTracker(), "08:03:30", 52.515, mission).trip?.stop, "Brücke");
	});
	test("vom doppelten Start geht es zum nächsten echten Halt", () => {
		const mission = { Stops: list, NextStop: {}, LastStopReached: list[0], LastStopReachedIndex: 0, NextStopIndex: 2 };
		assert.equal(at(new TripTracker(), "08:01:00", 52.505, mission).trip?.stop, "Markt");
	});
	test("doppelter Halt behält die Position, die nur einer der Einträge hat", () => {
		const Stops = [{ ...list[0]!, GeoLocation: undefined }, ...list.slice(1)];
		assert.equal(at(new TripTracker(), "07:55:00", 52.5, { Stops, NextStop: list[1], NextStopIndex: 1 }).trip?.atStop, true);
	});
	test("doppelter Start und doppelte Endstation", () => {
		const start = at(new TripTracker(), "07:55:00", 52.5, { Stops: list, NextStop: list[1], NextStopIndex: 1 }).trip!;
		assert.equal(start.delay, 0);
		const end = at(new TripTracker(), "08:08:00", 52.53, { Stops: list, NextStop: list[4], NextStopIndex: 4 }).trip!;
		assert.deepEqual([end.delay, end.stopsLeft], [60, 0]);
	});
});

describe("Voraussichtliche Verspätung am nächsten Halt", () => {
	/** Fährt mit gleichmäßigem Tempo vom Markt zur Brücke, rund 1.112 Meter. Ankunft laut Fahrplan 08:05. */
	const drive = (start: string, seconds: number, pause = 0) => {
		const tracker = new TripTracker();
		const from = parseTime(start)!;
		const values: { now: number; arrival: number; atStop: boolean }[] = [];
		for (let t = 0; t <= seconds + pause; t += 1) {
			const driven = t < seconds / 2 ? t : Math.max(seconds / 2, t - pause);
			const time = new Date((from + t) * 1000).toISOString().slice(11, 19);
			const trip = at(tracker, time, 52.51 + (0.01 * driven) / seconds, { NextStopIndex: 2, LastStopReachedIndex: 1 }).trip!;
			values.push({ now: trip.delay!, arrival: trip.delayAtArrival!, atStop: trip.atStop });
		}
		return values;
	};

	test("bleibt stabil, während die momentane Verspätung schrumpft", () => {
		// Abfahrt 60 Sekunden zu spät, Fahrzeit 75 statt 120 Sekunden: Ankunft 15 Sekunden zu spät.
		const way = drive("08:04:00", 75).filter((v) => !v.atStop);
		assert.ok(way[2]!.now - way.at(-1)!.now > 25);
		const second = way.slice(way.length / 2).map((v) => v.arrival);
		assert.ok(Math.max(...second) - Math.min(...second) <= 35, `${second}`);
		assert.ok(Math.abs(second.at(-1)! - 15) <= 5, `${second}`);
	});
	test("wächst beim Warten vor einer Ampel", () => {
		const way = drive("08:04:00", 75, 60);
		assert.ok(way[95]!.arrival - way[40]!.arrival >= 50);
	});
	test("eine neue Fahrt zählt nicht als gefahrene Strecke", () => {
		const other = Stops.map((s) => ({ ...s, StopName: `${s.StopName} 2` }));
		const fresh = at(new TripTracker(), "08:01:00", 52.508, { Stops: other }).trip!.delayAtArrival;
		const tracker = new TripTracker();
		at(tracker, "08:00:50", 52.501);
		assert.equal(at(tracker, "08:01:00", 52.508, { Stops: other }).trip!.delayAtArrival, fresh);
	});
	test("am Halt gilt die Verspätung bei der Abfahrt", () => {
		const trip = at(new TripTracker(), "08:04:10", 52.51).trip!;
		assert.deepEqual([trip.delay, trip.delayAtArrival], [70, 70]);
	});
	test("ohne Position gibt es keine Vorhersage", () => {
		assert.equal(at(new TripTracker(), "08:01:00", undefined).trip!.delayAtArrival, undefined);
	});
});

test("Aufzeichnung aus dem Spiel: Hamburg, am Halt Hellbrookstraße", () => {
	const stop = (StopName: string, minute: number, X: number, Y: number) => {
		const time = `2026.12.28-14.${minute}.00`;
		return { StopName, ArrivalTime: time, DepartureTime: time, GeoLocation: { X, Y } };
	};
	const list = [
		stop("U S Barmbek", 40, 10.045722961425781, 53.587444305419922),
		stop("Hellbrookstraße", 42, 10.04598331451416, 53.591243743896484),
		stop("Harzensweg", 43, 10.05054759979248, 53.591835021972656),
		stop("U Habichtstraße (Steilshooper Straße)", 45, 10.050680160522461, 53.594696044921875),
	];
	const state = new TripTracker().update({
		world: { DateTime: "2026-12-28T14:42:57", IsInMainMenu: false },
		player: { GeoLocation: [53.591239929199219, 10.046036720275879] },
		// LastStopReachedIndex passt im Spiel nicht zu LastStopReached.
		mission: { Stops: list, NextStop: list[2], NextStopIndex: 2, LastStopReached: list[1], LastStopReachedIndex: 2 },
	});
	const { delay, stop: name, atStop, departure, untilDeparture, stopsLeft } = state.trip!;
	assert.deepEqual(
		{ delay, name, atStop, departure, untilDeparture, stopsLeft },
		{ delay: 57, name: "Hellbrookstraße", atStop: true, departure: 52920, untilDeparture: -57, stopsLeft: 2 },
	);
});
