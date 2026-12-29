// Fragt die Telemetrie-Schnittstelle von The Bus ab, solange mindestens eine Taste sichtbar ist.
import { doorNumber, readControls, select, ToggleMemory, WingMemory, type Choice, type ControlKind, type Controls } from "./controls.ts";
import { applyDirections, BOTH, direction } from "./drive.ts";
import { pickVehicle, readBus, type Bus, type RawVehicle } from "./bus.ts";
import { navigate, Roadmap, type Navi, type Point, type RawRoadmap, type RawRoute } from "./navi.ts";
import { parsePosition, TripTracker, type GameState, type RawMission, type RawPlayer, type RawWorld, type Snapshot } from "./trip.ts";

export type Connection = { online: false } | ({ online: true; navi?: Navi; bus?: Bus; controls?: Controls } & GameState);

const POLL_EVERY = 1000;
const TIMEOUT = 2500;
/** Das Straßennetz ist mehrere Megabyte groß. */
/** Zeit zwischen zwei Aktionen, damit das Spiel jede einzeln annimmt. */
const BETWEEN_EVENTS = 200;
/** Länger bleibt kein Taster im Spiel gedrückt, auch wenn das Loslassen nie ankommt. */
const LONGEST_HOLD = 10_000;
/** So kurz nach einem Tastendruck wird der neue Zustand abgefragt. */
const REFRESH_AFTER = 250;
const ROADMAP_TIMEOUT = 20_000;
const ROADMAP_RETRY = 15_000;
/** So viele Fehlversuche in Folge werden überbrückt, z. B. während eines Ladebildschirms. */
const TOLERATED_FAILURES = 2;

/**
 * „blocked“: gesendet, aber der Bus lässt die Funktion gerade nicht zu. „confirm“: während der
 * Fahrt nichts gesendet, erst ein zweiter Druck gilt.
 */
export type Outcome = "sent" | "blocked" | "failed" | "confirm";

export interface Press {
	outcome: Outcome;
	/** Lässt einen gehaltenen Taster wieder los. Mehrfaches Aufrufen schadet nicht. */
	release?: () => Promise<unknown>;
	/** Bei „confirm“: Bus und Aktion, für die ein zweiter Druck gelten würde. */
	token?: string;
}

export class Telemetry {
	#address: string;
	/** Zählt Adresswechsel, damit eine noch laufende Abfrage als veraltet erkannt wird. */
	#generation = 0;
	#onChange: (connection: Connection) => void;
	#tracker = new TripTracker();
	#wings = new WingMemory();
	#ramp = new ToggleMemory("ramp");
	#kneel = new ToggleMemory("kneel");
	/** Freie Tasten im Wechsel: Schalter, bei denen als Nächstes die zweite Richtung kommt. */
	#flipped = new Set<string>();
	#flippedOn = "";
	/** Zählt Tastendrücke, damit eine ältere Abfrage die Richtungsmerker nicht überschreibt. */
	#presses = 0;
	#timer: NodeJS.Timeout | undefined;
	#active = false;
	#polling = false;
	/** Tastendrücke laufen nacheinander, damit jeder vom neuen Zustand ausgeht. */
	#actions: Promise<unknown> = Promise.resolve();
	/** Letzter Tastendruck, für die Diagnose. */
	lastAction: { control: string; events: string[]; answers: string[] } | undefined;
	#failures = 0;
	/** Zu welchem Bus die zuletzt gelesenen Fahrzeugdaten gehören. */
	#vehicleOf = "";
	current: Connection = { online: false };
	/** Letzte Rohdaten des Spiels, für die Diagnose auf der Einstellungsseite. */
	raw: Snapshot & { vehicle?: RawVehicle; route?: RawRoute; roadmap?: object } = {};
	#wantsNavi = false;
	#wantsBus = false;
	#roadmap: Roadmap | undefined;
	/** Karte des Spiels, zu der das geladene Straßennetz gehört. */
	#roadmapLevel: string | undefined;
	/** Vorher wird das Straßennetz nicht noch einmal geladen. */
	#roadmapAfter = 0;
	#line: { key: string; roadmap: Roadmap; points: Point[] } | undefined;

	constructor(address: string, onChange: (connection: Connection) => void) {
		this.#address = address;
		this.#onChange = onChange;
	}

	/** Wechselt zu einem anderen Spiel. Bis zu dessen erster Antwort gilt es als nicht verbunden. */
	setAddress(address: string): void {
		if (address === this.#address) return;
		this.#address = address;
		this.#generation++;
		this.#tracker = new TripTracker();
		this.#wings = new WingMemory();
		this.#ramp = new ToggleMemory("ramp");
		this.#kneel = new ToggleMemory("kneel");
		this.#flipped.clear();
		this.#failures = 0;
		this.#forgetRoadmap();
		this.current = { online: false };
		this.raw = {};
		this.#onChange(this.current);
		// Läuft gerade eine Abfrage, verwirft sie ihr Ergebnis und startet selbst die nächste.
		this.setActive(this.#active);
	}

	get address(): string {
		return this.#address;
	}

	/** Route und Straßennetz werden nur abgefragt, wenn eine Navi-Taste sichtbar ist. */
	setNavi(wanted: boolean): void {
		this.#wantsNavi = wanted;
	}

	/** Die Fahrzeugdaten werden nur abgefragt, wenn eine Taste sie braucht. */
	setBus(wanted: boolean): void {
		this.#wantsBus = wanted;
		// Ohne laufende Abfrage kann die Tür unbemerkt zu und wieder auf gegangen sein.
		if (!wanted) this.#wings = new WingMemory();
	}

	setActive(active: boolean): void {
		this.#active = active;
		if (!active) clearTimeout(this.#timer);
		else if (!this.#polling) {
			clearTimeout(this.#timer);
			void this.#poll();
		}
	}

	/** Betätigt eine Funktion im gefahrenen Bus. `confirmed`: beim zweiten Druck das `token` vom ersten. */
	act(kind: ControlKind | "reset", choice: Choice = {}, confirmed?: string): Promise<Press> {
		return this.#queue(() => this.#send(kind, choice, confirmed).catch((): Press => ({ outcome: "failed" })));
	}

	#queue<T>(task: () => Promise<T>): Promise<T> {
		const run = this.#actions.then(task);
		this.#actions = run;
		return run;
	}

	/** Ein anderer Bus beginnt wieder mit der ersten Richtung. */
	#applyFlipped(controls: Controls | undefined, vehicle: string, stale = false): void {
		// Eine veraltete Abfrage zu einem anderen Bus lässt die Merker des gefahrenen Busses stehen.
		const other = vehicle !== this.#flippedOn;
		if (other && !stale) {
			this.#flipped.clear();
			this.#flippedOn = vehicle;
		}
		if (!controls) return;
		controls.flipped = other && stale ? new Set() : this.#flipped;
		applyDirections(controls, stale ? new Set(controls.flipped) : this.#flipped);
	}

	async #send(kind: ControlKind | "reset", choice: Choice, confirmed?: string): Promise<Press> {
		const address = this.#address;
		const door = doorNumber(choice);
		const control = kind === "door" ? `door ${door}` : kind;
		const events: string[] = [];
		const answers: string[] = [];
		this.#presses++;
		// Schon vor der ersten Abfrage, damit die Diagnose auch einen gescheiterten Tastendruck zeigt.
		this.lastAction = { control, events, answers };
		const current = async () => String((await this.#get<{ CurrentVehicle?: unknown }>(address, "player"))?.CurrentVehicle || "");
		const id = await current();
		// Frisch abfragen: Seit der letzten Abfrage kann sich der Zustand geändert haben.
		const controls = readControls(pickVehicle(await this.#get<RawVehicle>(address, "vehicles/Current")));
		// Ohne Kennung des Busses oder bei einem Wechsel dazwischen ist das Ziel unklar: nichts senden.
		// („Current“ taugt nicht als Ersatz, dort führt das Spiel keine Aktionen aus.)
		if (!id || (await current()) !== id) return { outcome: "failed" };
		this.#ramp.apply(controls, id);
		this.#kneel.apply(controls, id);
		this.#applyFlipped(controls, id);
		const target = select(controls, kind, choice);
		// Die Bestätigung gilt nur für denselben Bus und dieselbe Aktion.
		const token = `${id} ${target?.events.join(" ")}`;
		if (target?.guard && confirmed !== token) return { outcome: "confirm", token };
		events.push(...(target?.idle ? [] : (target?.events ?? [])));
		const vehicle = encodeURIComponent(id);
		if (kind === "door" && door === 1 && events.length && target?.on !== undefined) this.#wings.pressed(target.on);
		const pause = () => new Promise((resolve) => setTimeout(resolve, BETWEEN_EVENTS));
		const call = async (command: string, event: string) => {
			const url = `http://${address}/vehicles/${vehicle}/${command}?event=${encodeURIComponent(event)}`;
			const response = await fetch(url, { signal: AbortSignal.timeout(TIMEOUT) });
			// Der Text taugt nicht als Fehlerzeichen: „Action Failed“ kommt auch, wenn die Aktion gewirkt hat.
			answers.push(`${response.status} ${(await response.text()).slice(0, 200)}`);
			return response.ok;
		};
		const refresh = () => setTimeout(() => this.setActive(this.#active), REFRESH_AFTER);
		/** Lässt Taster in der Reihenfolge los, in der sie gedrückt wurden. */
		const letGo = async (pressed: string[]) => {
			await pause();
			let done = true;
			for (const event of pressed) done = (await call("sendeventrelease", event).catch(() => false)) && done;
			return done;
		};
		if (target?.hold) {
			const pressed: string[] = [];
			let done = true;
			try {
				for (const event of events) {
					pressed.push(event);
					done = (await call("sendeventpress", event)) && done;
				}
			} catch {
				done = false;
			}
			if (!done) {
				await letGo(pressed);
				return { outcome: "failed" };
			}
			if (kind === "ramp") this.#ramp.moved(events[0]!);
			if (kind === "kneel") this.#kneel.moved(events[0]!);
			if (kind === "custom" && choice.action === BOTH && !this.#flipped.delete(choice.button!)) this.#flipped.add(choice.button!);
			refresh();
			let released: Promise<unknown> | undefined;
			const release = () => {
				clearTimeout(limit);
				return (released ??= this.#queue(async () => {
					await letGo(pressed);
					// Die Lichthupe ohne eigenen Taster schaltet beim Loslassen zurück.
					if (target.again) {
						for (const event of pressed) {
							await pause();
							await call("sendeventpress", event).catch(() => false);
							await letGo([event]);
						}
					}
					refresh();
				}));
			};
			const limit = setTimeout(release, LONGEST_HOLD);
			return { outcome: "sent", release };
		}
		for (const [i, event] of events.entries()) {
			if (i > 0) await pause();
			if (!target!.tap && !event.endsWith("Button")) {
				if (!(await call("sendevent", event))) return { outcome: "failed" };
				continue;
			}
			// Drehschalter und Aktionen auf „…Button“ (MAN) sind Taster: drücken, kurz halten, loslassen.
			let pressed = false;
			try {
				pressed = await call("sendeventpress", event);
			} finally {
				// Auch nach einem Fehler loslassen, damit der Taster im Spiel nicht hängen bleibt.
				pressed = (await letGo([event])) && pressed;
			}
			if (!pressed) return { outcome: "failed" };
		}
		refresh();
		if (!events.length) return { outcome: "failed" };
		if ((kind === "headlight" || kind === "wiper") && choice.dial !== "press") {
			if (events[0]!.endsWith("Down")) this.#flipped.add(direction(kind));
			else this.#flipped.delete(direction(kind));
		}
		// Gesendet wird trotzdem. Meldet der Bus die Bedingung falsch, geht die Tür dennoch auf.
		return { outcome: target?.blocked ? "blocked" : "sent" };
	}

	async #poll(): Promise<void> {
		this.#polling = true;
		const started = Date.now();
		const address = this.#address;
		const generation = this.#generation;
		/** setBus(false) legt während der Abfrage ein neues Gedächtnis an; das bekommt ihren alten Stand nicht. */
		const wings = this.#wings;
		let connection: Connection | undefined;
		try {
			// Nacheinander, um den kleinen Webserver im Spiel nicht zu belasten.
			const world = await this.#get<RawWorld>(address, "world");
			const player = await this.#get<RawPlayer>(address, "player");
			const mission = await this.#get<RawMission>(address, "mission");
			// Fahrzeug und Navi sind Zugaben. Klemmen sie, laufen die übrigen Tasten weiter.
			const id = String((player as { CurrentVehicle?: unknown } | undefined)?.CurrentVehicle);
			// Einmal festhalten: Kommt während der Abfrage eine Taste dazu, gilt sie erst ab der nächsten.
			const [wantsBus, wantsNavi] = [this.#wantsBus, this.#wantsNavi];
			const presses = this.#presses;
			const vehicle = wantsBus
				? await this.#get<RawVehicle>(address, "vehicles/Current").then(
						(found) => ((this.#vehicleOf = id), pickVehicle(found)),
						// Daten eines anderen Busses nicht weiterverwenden.
						() => (this.#vehicleOf === id ? this.raw.vehicle : undefined),
					)
				: undefined;
			const route = wantsNavi ? await this.#get<RawRoute>(address, "routelaneids").catch(() => undefined) : undefined;
			if (generation === this.#generation) {
				this.#failures = 0;
				this.raw = { world, player, mission, ...(wantsBus && { vehicle }), ...(wantsNavi && { route, roadmap: this.raw.roadmap }) };
				const state = this.#tracker.update(this.raw);
				connection = { online: true, ...state };
				if (wantsBus) {
					connection.bus = readBus(vehicle);
					connection.controls = readControls(vehicle);
					if (wings === this.#wings) wings.apply(connection.controls, id);
					this.#ramp.apply(connection.controls, id);
					this.#kneel.apply(connection.controls, id);
					this.#applyFlipped(connection.controls, id, presses !== this.#presses);
				}
				if (wantsNavi) connection.navi = this.#navigate(state, route, address);
			}
		} catch {
			if (generation === this.#generation && ++this.#failures > TOLERATED_FAILURES) connection = { online: false };
		}
		this.#polling = false;
		if (connection) this.current = connection;
		if (!this.#active) return;
		if (generation !== this.#generation) return void this.#poll();
		this.#onChange(this.current);
		this.#timer = setTimeout(() => void this.#poll(), Math.max(100, POLL_EVERY - (Date.now() - started)));
	}

	#navigate({ trip }: GameState, route: RawRoute | undefined, address: string): Navi {
		const bus = parsePosition(this.raw.player?.GeoLocation);
		const key = JSON.stringify(route?.Paths ?? []);
		if (!trip || !bus || !/\d/.test(key)) return { state: "none" };
		const level = this.raw.world?.Levelname;
		if (this.#roadmap && level !== this.#roadmapLevel) this.#forgetRoadmap();
		if (!this.#roadmap) {
			void this.#loadRoadmap(address);
			return { state: "loading" };
		}
		if (this.#line?.key !== key || this.#line.roadmap !== this.#roadmap) {
			this.#line = { key, roadmap: this.#roadmap, points: this.#roadmap.line(route) };
		}
		const navi = navigate(this.#roadmap, this.#line.points, bus, trip.stopPosition);
		// Ohne Treffer ist das Straßennetz unvollständig. Abseits der Route stimmt es, außer das Spiel
		// nennt die Karte nicht und ein Wechsel der Stadt blieb deshalb unbemerkt.
		if (navi.state === "none" || (navi.state === "off" && !level)) void this.#loadRoadmap(address);
		return navi;
	}

	#forgetRoadmap(): void {
		this.#roadmap = this.#line = undefined;
		this.#roadmapAfter = 0;
	}

	async #loadRoadmap(address: string): Promise<void> {
		if (Date.now() < this.#roadmapAfter) return;
		this.#roadmapAfter = Infinity;
		const generation = this.#generation;
		const level = this.raw.world?.Levelname;
		const raw = await this.#get<RawRoadmap>(address, "GeoJsonRoadmap", ROADMAP_TIMEOUT).catch(() => undefined);
		if (generation !== this.#generation) return;
		let roadmap = new Roadmap(undefined);
		try {
			roadmap = new Roadmap(raw);
		} catch {
			// Unlesbare Daten zählen wie ein leeres Straßennetz.
		}
		// Für die Diagnose genügen Umfang und ein Beispiel.
		this.raw.roadmap = { lanes: roadmap.size, example: raw?.features?.[0] };
		if (roadmap.size > 0) [this.#roadmap, this.#roadmapLevel] = [roadmap, level];
		this.#roadmapAfter = Date.now() + (roadmap.size > 0 ? 4 : 1) * ROADMAP_RETRY;
	}

	/**
	 * Wirft nur, wenn das Spiel nicht erreichbar ist. Unbrauchbare Antworten ergeben `undefined`.
	 * Beim Straßennetz schickt das Spiel mitunter ein überzähliges Komma am Anfang.
	 */
	async #get<T extends object>(address: string, path: string, timeout = TIMEOUT): Promise<T | undefined> {
		const response = await fetch(`http://${address}/${path}`, { signal: AbortSignal.timeout(timeout) });
		const body = await response.text();
		if (!response.ok) return undefined;
		try {
			const data: unknown = JSON.parse(body.replace(/^\uFEFF/, "").replace(/^\s*\{\s*,/, "{"));
			return data && typeof data === "object" ? (data as T) : undefined;
		} catch {
			return undefined;
		}
	}
}
