// Fahrtlogik: macht aus den Rohdaten des Spiels die Werte, die auf den Tasten stehen.
// Das Spiel liefert keine fertige Verspätung, nur Fahrplanzeiten, Spieluhr und Position.

export type GeoPoint = [lat: number, lon: number];

/** Je nach Spielversion [Breite, Länge] oder { X: Länge, Y: Breite }. */
export type RawPosition = number[] | { X?: number; Y?: number };

export interface RawStop {
	StopName?: string;
	ArrivalTime?: string;
	DepartureTime?: string;
	GeoLocation?: RawPosition;
}

export interface RawMission {
	Stops?: RawStop[];
	NextStop?: RawStop;
	LastStopReached?: RawStop;
	NextStopIndex?: number | string;
	LastStopReachedIndex?: number | string;
}

export interface RawWorld {
	/** Name der Karte, zum Beispiel „Hamburg“. */
	Levelname?: string;
	DateTime?: string;
	IsInMainMenu?: boolean | string;
}

export interface RawPlayer {
	GeoLocation?: RawPosition;
}

export interface Snapshot {
	world?: RawWorld;
	player?: RawPlayer;
	mission?: RawMission;
}

export interface Trip {
	/** Sekunden gegenüber dem Fahrplan: positiv = zu spät, negativ = zu früh. */
	delay?: number;
	/** Unterwegs die voraussichtliche Verspätung bei Ankunft am nächsten Halt, sonst wie `delay`. */
	delayAtArrival?: number;
	/** Haltestelle, an der der Bus steht, sonst die nächste. */
	stop: string;
	atStop: boolean;
	/** Lage von `stop`. */
	stopPosition?: GeoPoint;
	/** Planmäßige Abfahrt an `stop` in Sekunden seit Mitternacht. */
	departure?: number;
	/** Sekunden bis zur Abfahrt, negativ = überfällig. */
	untilDeparture?: number;
	/** Zurückgelegter Anteil zwischen letzter und nächster Haltestelle, 0 bis 1. */
	legProgress: number;
	destination: string;
	/** Noch anzufahrende Haltestellen, die Endstation zählt mit. */
	stopsLeft: number;
	stopsTotal: number;
}

export interface GameState {
	/** Spieluhr in Sekunden seit Mitternacht. */
	clock?: number;
	trip?: Trip;
}

interface Stop {
	name: string;
	arrival?: number;
	departure?: number;
	position?: GeoPoint;
}

const DAY = 24 * 60 * 60;
/** So nah an der Haltestelle gilt der Bus als angekommen (Meter). */
const ARRIVED_WITHIN = 35;
/** So weit weg gilt eine angefahrene Haltestelle als verlassen (Meter). */
const DEPARTED_BEYOND = 60;

/** Liest die Uhrzeit aus „2026-07-03T18:22:30“, „2026.07.03-18.22.30“ oder „18:22“. */
export function parseTime(text: unknown): number | undefined {
	if (typeof text !== "string") return undefined;
	const match =
		/^(?:\d{4}\.\d{2}\.\d{2}-)(\d{1,2})\.(\d{2})(?:\.(\d{2}))?/.exec(text.trim()) ??
		/^(?:\d{4}-\d{2}-\d{2}[T ])?(\d{1,2}):(\d{2})(?::(\d{2}))?/.exec(text.trim());
	if (!match) return undefined;
	return Number(match[1]) * 3600 + Number(match[2]) * 60 + Number(match[3] ?? 0);
}

/** Zeitspanne von `from` bis `to`, auch über Mitternacht (kürzester Weg). */
export function timeBetween(from: number, to: number): number {
	const span = (((to - from) % DAY) + DAY) % DAY;
	return span > DAY / 2 ? span - DAY : span;
}

export function parsePosition(value: unknown): GeoPoint | undefined {
	if (!value || typeof value !== "object") return undefined;
	const [lat, lon] = Array.isArray(value) ? value : [(value as { Y?: unknown }).Y, (value as { X?: unknown }).X];
	return typeof lat === "number" && typeof lon === "number" && Number.isFinite(lat + lon) ? [lat, lon] : undefined;
}

/** Luftlinie in Metern. */
export function distance(a: GeoPoint, b: GeoPoint): number {
	const rad = Math.PI / 180;
	const north = (b[0] - a[0]) * rad;
	const east = (b[1] - a[1]) * rad * Math.cos(((a[0] + b[0]) / 2) * rad);
	return 6_371_000 * Math.hypot(north, east);
}

function parseIndex(value: unknown): number | undefined {
	if (value === undefined || value === null || value === "") return undefined;
	const index = Number(value);
	return Number.isInteger(index) && index >= 0 ? index : undefined;
}

/**
 * Sucht die nächste Haltestelle in der Liste. Neuere Spielversionen zählen die Indexwerte teils
 * anders als die Liste, das mitgelieferte Haltestellen-Objekt stimmt aber. Kommt ein Halt
 * mehrfach vor, entscheidet die Nähe zum gemeldeten Index.
 */
function findNext(mission: RawMission, stops: RawStop[]): number {
	const find = (wanted: RawStop | undefined, reported: number | undefined): number | undefined => {
		if (!wanted?.StopName) return undefined;
		const matches = [...stops.keys()].filter((i) => {
			const stop = stops[i]!;
			return (
				stop.StopName === wanted.StopName &&
				(wanted.ArrivalTime === undefined || stop.ArrivalTime === wanted.ArrivalTime) &&
				(wanted.DepartureTime === undefined || stop.DepartureTime === wanted.DepartureTime)
			);
		});
		return matches.sort((a, b) => Math.abs(a - (reported ?? 0)) - Math.abs(b - (reported ?? 0)))[0];
	};
	// Der erreichte Halt kann doppelt in der Liste stehen, dann zählt erst der Eintrag dahinter.
	const after = (index: number): number => {
		const same = (a?: RawStop, b?: RawStop) =>
			a && b && a.StopName === b.StopName && a.ArrivalTime === b.ArrivalTime && a.DepartureTime === b.DepartureTime;
		let following = index + 1;
		while (same(stops[index], stops[following])) following++;
		return following;
	};
	const next = parseIndex(mission.NextStopIndex);
	const reached = parseIndex(mission.LastStopReachedIndex);
	const found = find(mission.NextStop, next);
	if (found !== undefined) return found;
	const passed = find(mission.LastStopReached, reached);
	if (passed !== undefined) return after(passed);
	return next ?? after(reached ?? -1);
}

const sameStop = (a: Stop, b: Stop) => a.name === b.name && a.arrival === b.arrival && a.departure === b.departure;

function parseStop(raw: RawStop): Stop {
	const arrival = parseTime(raw.ArrivalTime);
	const departure = parseTime(raw.DepartureTime);
	return {
		name: raw.StopName?.trim() || "Unbekannt",
		arrival: arrival ?? departure,
		departure: departure ?? arrival,
		position: parsePosition(raw.GeoLocation),
	};
}

/**
 * Lernt, wie schnell der Bus der nächsten Haltestelle näher kommt. Gemessen wird Luftlinie gegen
 * Spieluhr, Umwege, Ampeln und Verkehr stecken also schon im Ergebnis.
 */
class Pace {
	/** Bisherige Abschnitte. Der Anfangswert entspricht 400 Metern mit rund 22 km/h. */
	#metres = 400;
	#seconds = 67;
	#leg: { next: number; metres: number; clock: number } | undefined;
	#gained = 0;
	#elapsed = 0;

	/** `next` ist `undefined`, solange der Bus an einer Haltestelle steht. */
	update(next: number | undefined, metres: number, clock: number): void {
		const leg = this.#leg;
		const elapsed = leg ? timeBetween(leg.clock, clock) : 0;
		if (leg && leg.next === next && Number.isFinite(metres) && elapsed >= this.#elapsed && elapsed < 1800) {
			this.#elapsed = elapsed;
			this.#gained = Math.max(0, leg.metres - metres);
			return;
		}
		// Neuere Abschnitte zählen mehr. Kurze Reste, etwa nach einem Neustart, bleiben außen vor.
		if (this.#gained > 100) {
			this.#metres = this.#metres * 0.6 + this.#gained;
			this.#seconds = this.#seconds * 0.6 + this.#elapsed;
		}
		this.#gained = this.#elapsed = 0;
		this.#leg = next === undefined || !Number.isFinite(metres) ? undefined : { next, metres, clock };
	}

	secondsFor(metres: number): number {
		return (Math.max(0, metres) * (this.#seconds + this.#elapsed)) / (this.#metres + this.#gained);
	}
}

/**
 * Verfolgt eine Fahrt über mehrere Abfragen hinweg. Der Verlauf wird gebraucht, weil das Spiel
 * eine Haltestelle ohne Halt möglicherweise nicht sofort weiterschaltet, und um die Verspätung
 * an der Endstation bei der Ankunft festzuhalten.
 */
export class TripTracker {
	#key = "";
	/** Kleinster Index, der noch vor dem Bus liegen kann. */
	#ahead = 0;
	/** Haltestelle, in deren Nähe der Bus zuletzt war. */
	#touched = -1;
	#finalDelay: number | undefined;
	#pace = new Pace();

	update(snapshot: Snapshot): GameState {
		if (String(snapshot.world?.IsInMainMenu).toLowerCase() === "true") {
			this.#reset("");
			return {};
		}
		const clock = parseTime(snapshot.world?.DateTime);
		const rawStops = snapshot.mission?.Stops;
		if (!Array.isArray(rawStops) || rawStops.length === 0) {
			this.#reset("");
			return { clock };
		}

		const key = rawStops.map((s) => `${s.StopName}@${s.DepartureTime}`).join("|");
		if (key !== this.#key) this.#reset(key);

		// Start und Endstation stehen im Spiel oft doppelt hintereinander, das zählt als ein Halt.
		const stops: Stop[] = [];
		const position = rawStops.map((raw) => {
			const stop = parseStop(raw);
			const previous = stops.at(-1);
			if (!previous || !sameStop(previous, stop)) stops.push(stop);
			else previous.position ??= stop.position;
			return stops.length - 1;
		});
		const next = position[findNext(snapshot.mission!, rawStops)] ?? stops.length - 1;
		const bus = parsePosition(snapshot.player?.GeoLocation);
		return { clock, trip: this.#locate(stops, next, bus, clock) };
	}

	#reset(key: string): void {
		this.#key = key;
		this.#ahead = 0;
		this.#touched = -1;
		this.#finalDelay = undefined;
		// Das gelernte Tempo bleibt, der angefangene Abschnitt gehört aber zur alten Fahrt.
		this.#pace.update(undefined, Infinity, 0);
	}

	#locate(stops: Stop[], reported: number, bus: GeoPoint | undefined, clock: number | undefined): Trip {
		const last = stops.length - 1;
		const metresTo = (index: number): number => {
			const position = stops[index]?.position;
			return bus && position ? distance(bus, position) : Infinity;
		};

		let next = Math.min(Math.max(reported, this.#ahead), last);
		if (metresTo(next) <= ARRIVED_WITHIN) {
			this.#touched = next;
		} else if (this.#touched === next && next < last && bus && metresTo(next) > DEPARTED_BEYOND) {
			next++;
		}
		this.#ahead = next;

		// Beim Halten meldet das Spiel oft schon die folgende Haltestelle als nächste.
		const candidates = [next - 1, next].filter((i) => metresTo(i) <= ARRIVED_WITHIN);
		const here = candidates.sort((a, b) => metresTo(a) - metresTo(b))[0];
		const shown = here ?? next;
		const stop = stops[shown]!;

		const behind = metresTo(next - 1);
		const before = metresTo(next);
		const legProgress = Number.isFinite(behind + before) && behind + before > 0 ? behind / (behind + before) : 0;

		const delay = clock === undefined ? undefined : this.#delay(stops, here, next, legProgress, clock);
		if (clock !== undefined) this.#pace.update(here === undefined ? next : undefined, before, clock);

		return {
			delay,
			delayAtArrival: here === undefined ? this.#delayAtArrival(stops[next]!, before, delay, clock) : delay,
			stop: stop.name,
			atStop: here !== undefined,
			stopPosition: stop.position,
			departure: stop.departure,
			untilDeparture:
				clock === undefined || stop.departure === undefined ? undefined : timeBetween(clock, stop.departure),
			legProgress: here === undefined ? legProgress : 1,
			destination: stops[last]!.name,
			stopsLeft: here === undefined ? last - next + 1 : last - here,
			stopsTotal: stops.length,
		};
	}

	/** Verspätung, mit der der Bus beim bisherigen Tempo die nächste Haltestelle erreicht. */
	#delayAtArrival(stop: Stop, metres: number, delay: number | undefined, clock: number | undefined): number | undefined {
		if (stop.arrival === undefined || clock === undefined || !Number.isFinite(metres)) return delay;
		return Math.round(timeBetween(stop.arrival, clock) + this.#pace.secondsFor(metres - ARRIVED_WITHIN)) + 0;
	}

	#delay(stops: Stop[], here: number | undefined, next: number, progress: number, clock: number): number | undefined {
		if (here !== undefined) {
			const { arrival, departure } = stops[here]!;
			if (arrival === undefined || departure === undefined) return undefined;
			if (here === stops.length - 1 && here > 0) {
				// Nach der Ankunft an der Endstation soll die Verspätung nicht weiterlaufen.
				return (this.#finalDelay ??= timeBetween(arrival, clock));
			}
			const sinceDeparture = timeBetween(departure, clock);
			if (sinceDeparture > 0) return sinceDeparture;
			// Warten auf die erste Abfahrt ist nicht „zu früh“, ebenso die planmäßige Standzeit.
			return here === 0 ? 0 : Math.min(0, timeBetween(arrival, clock));
		}

		const target = stops[next]!.arrival;
		if (target === undefined) return undefined;
		const start = stops[next - 1]?.departure;
		if (start === undefined || progress === 0) {
			// Ohne Position zwischen zwei Halten ist nur sicher, was schon überfällig ist.
			const overdue = timeBetween(target, clock);
			return overdue > 0 ? overdue : undefined;
		}
		const planned = start + timeBetween(start, target) * progress;
		// „+ 0“ macht aus −0 eine gewöhnliche Null.
		return Math.round(timeBetween(planned, clock)) + 0;
	}
}
