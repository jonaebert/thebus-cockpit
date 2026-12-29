// Was die Bedientasten über den Bus wissen: Ist die Funktion an, und welche Aktion schaltet sie?
// Jeder Bus benennt seine Schalter anders. Deshalb zählt nur, was der gefahrene Bus selbst meldet.
import { entries, field, isOn, number, type RawVehicle } from "./bus.ts";
import { customControl, readDrive, type Switch } from "./drive.ts";
import { buttonsOf, flag, lit, switched, type Button } from "./raw.ts";

export const CONTROLS = ["door", "clearance", "parkbrake", "stopbrake", "left", "right", "warning", "kneel", "ramp", "light", "driverlight",
	"headlight", "highbeam", "fog", "wiper", "engine", "gear", "aircon", "temperature", "custom"] as const;
export type ControlKind = (typeof CONTROLS)[number];

/** Tasten mit wählbarer Funktion. Die erste gilt, solange nichts gewählt ist. */
export const VARIANTS = {
	kneel: ["toggle", "down", "up", "auto"],
	ramp: ["toggle", "out", "in"],
	light: ["toggle", "dim", "bright"],
	headlight: ["cycle", "up", "down"],
	highbeam: ["toggle", "flash"],
	fog: ["front", "rear"],
	wiper: ["cycle", "up", "down"],
	gear: ["dn", "d", "n", "r"],
	temperature: ["warmer", "colder"],
} as const;
type Variants = { -readonly [K in keyof typeof VARIANTS]?: Partial<Record<(typeof VARIANTS)[K][number], Control>> };

/** Was an einer Taste gewählt ist: die Tür oder die Funktion. */
export interface Choice {
	door?: number | string;
	kneel?: string;
	ramp?: string;
	light?: string;
	headlight?: string;
	highbeam?: string;
	fog?: string;
	wiper?: string;
	gear?: string;
	temperature?: string;
	/** Drehregler statt Taste: Raste nach rechts, nach links oder Druck. */
	dial?: DialMove;
	/** Freie Taste: Name des Schalters und seine Aktion. */
	button?: string;
	action?: string;
}

export function doorNumber(choice: Choice): number {
	const door = Number(choice.door ?? 1);
	return [1, 2, 3, 4].includes(door) ? door : 1;
}

export function variant<K extends keyof typeof VARIANTS>(kind: K, choice: Choice): (typeof VARIANTS)[K][number] {
	const known: readonly string[] = VARIANTS[kind];
	return (known.includes(choice[kind] ?? "") ? choice[kind] : known[0]) as (typeof VARIANTS)[K][number];
}

/** Funktionen, die sich auch auf einen Drehregler legen lassen. */
export const DIAL_KINDS = ["headlight", "wiper", "temperature"] as const;
export type DialKind = (typeof DIAL_KINDS)[number];
export type DialMove = "cw" | "ccw" | "press";

/** Was ein Drehregler sendet und wo die Funktion gerade steht. */
export interface Dial extends Partial<Record<DialMove, Control>> {
	/** Stufe ab 0 und höchste Stufe, sofern der Bus sie meldet. */
	level?: number;
	top?: number;
	word?: string;
}

export interface Control {
	/** Wie ein Taster im Bus: gedrückt, solange die Taste gedrückt ist. */
	hold?: boolean;
	/** Jede Aktion einmal kurz drücken und loslassen. */
	tap?: boolean;
	/** Beim Loslassen dieselbe Aktion noch einmal (Lichthupe ohne eigenen Taster). */
	again?: boolean;
	/** Der Druck sendet nichts, weil der gewünschte Zustand schon besteht. */
	idle?: boolean;
	/** Während der Fahrt erst beim zweiten Druck senden. */
	guard?: boolean;
	/** Stufe oder Stellung in Worten. */
	word?: string;
	/** Gang, den die Wechseltaste als Nächstes einlegt. */
	next?: string;
	/** Dieselbe Taste in der Gegenrichtung, solange sie zwischen den Enden steht. */
	back?: Control;
	/** Was der nächste Druck auf eine Wechseltaste bewirkt. */
	direction?: "out" | "in" | "down" | "up";
	/** Beschriftung, wenn die Funktion in diesem Bus anders wirkt als üblich. */
	title?: string;
	/** Fehlt, wenn der Bus den Zustand nicht meldet. */
	on?: boolean;
	/** Dunkelphase beim Blinken: Das Zeichen ist aus, die Funktion bleibt an. */
	dim?: boolean;
	/** Aktionen für einen Tastendruck, nacheinander. Leer: Die Taste kann nur anzeigen. */
	events: string[];
	/** Gesperrte Flügel der vorderen Tür. Fehlt, wenn keiner gesperrt ist oder der Bus es nicht meldet. */
	locked?: Wing[];
	/** Flügel, die offen stehen. Nur bei offener Tür in Bussen, die Sperren je Flügel melden. */
	wings?: Wing[];
	/** Der Weg der Tür belegt, dass wirklich beide Flügel offen sind. */
	bothOpen?: boolean;
	/** Weg der vorderen Tür von 0 bis 1, sofern für die Flügel gebraucht. */
	travel?: number;
	/** Die Tür ist zu, und der Bus lässt sie gerade nicht öffnen. */
	blocked?: boolean;
}

export type Wing = "left" | "right";
const WINGS: readonly Wing[] = ["left", "right"];

/** `undefined` heißt: Dieser Bus hat die Funktion nicht. */
export interface Controls extends Partial<Record<Exclude<ControlKind, "door" | "custom" | keyof typeof VARIANTS>, Control>>, Variants {
	/** Haltewunsch zurücksetzen, ausgelöst von der Taste „Haltewunsch“. */
	reset?: Control;
	/** Alle Schalter des Busses, für die freie Taste. */
	switches?: Switch[];
	dials?: Partial<Record<DialKind, Dial>>;
	/** Schalter der freien Taste, deren nächster Druck die zweite Richtung sendet. */
	flipped?: ReadonlySet<string>;
	driving?: boolean;
	/** Tür 1 bis 4. */
	doors: (Control | undefined)[];
}

/** Türnamen aus den Fahrzeugdaten und die Aktionen dazu, je Tür von vorn nach hinten. */
const DOORS = [
	{ name: /front|first/i, events: ["DoorFrontOpenClose", "DoorFrontOpenCloseButton"] },
	{ name: /middle|second/i, events: ["DoorMiddleOpenClose", "MiddleDoorOpenClose"] },
	{ name: /rear|third/i, events: ["DoorRearOpenClose", "RearDoorOpenClose"] },
	{ name: /fourth/i, events: ["DoorFourthOpenClose", "FourthDoorOpenClose"] },
];

/** Lampen, deren Name ohne Leer- und Sonderzeichen das Wort enthält. */
function lamp(raw: RawVehicle, word: string): boolean | undefined {
	const found = entries(raw.AllLamps).filter(([name]) => {
		const plain = name.toLowerCase().replace(/[^a-z]/g, "");
		return plain.includes(word) && !plain.includes("emergency");
	});
	// Schwaches Leuchten (0,3) ist nur die Beleuchtung des Tasters.
	return found.length ? found.some(([, value]) => (number(value) ?? Number(isOn(value))) > 0.5) : undefined;
}

/** Die Funktion, die eine Taste bedient und anzeigt. */
export function select(controls: Controls | undefined, kind: ControlKind | "reset", choice: Choice = {}): Control | undefined {
	if (!controls) return undefined;
	if (choice.dial) return controls.dials?.[kind as DialKind]?.[choice.dial];
	if (kind === "door") return controls.doors[doorNumber(choice) - 1];
	if (kind === "custom") return customControl(controls, choice);
	if (Object.hasOwn(VARIANTS, kind)) {
		const group = controls[kind as keyof typeof VARIANTS] as Record<string, Control | undefined> | undefined;
		return group?.[variant(kind as keyof typeof VARIANTS, choice)];
	}
	return controls[kind as "reset"];
}

/** Die zwei Schritte einer Wechseltaste, zuerst der aus der Ruhelage. */
const STEPS = {
	ramp: [
		{ event: "ElectricRampOut", direction: "out", title: "Rampe aus" },
		{ event: "ElectricRampIn", direction: "in", title: "Rampe ein" },
	],
	kneel: [
		{ event: "KneelDown", direction: "down", title: "Absenken" },
		{ event: "KneelUp", direction: "up", title: "Anheben" },
	],
} as const;
type Toggled = keyof typeof STEPS;

/** `active`: Die Rampe ist draußen oder der Bus unten, der nächste Druck nimmt das zurück. */
function step(kind: Toggled, active: boolean, on?: boolean): Control {
	const { event, direction, title } = STEPS[kind][active ? 1 : 0];
	return { ...(on !== undefined && { on }), events: [event], hold: true, direction, title };
}

/**
 * Meldet der Bus die Stellung nicht, merkt sich das Plugin, was es zuletzt geschickt hat. So kann
 * eine Taste trotzdem beide Richtungen.
 */
export class ToggleMemory {
	#kind: Toggled;
	#vehicle: string | undefined;
	#active = false;

	constructor(kind: Toggled) {
		this.#kind = kind;
	}

	apply(controls: Controls | undefined, vehicle: string): void {
		if (vehicle !== this.#vehicle) this.#active = false;
		this.#vehicle = vehicle;
		const group = controls?.[this.#kind];
		if (group?.toggle && group.toggle.on === undefined) group.toggle = step(this.#kind, this.#active);
	}

	/** Eine Taste für diese Funktion wurde betätigt. */
	moved(event: string): void {
		const [start, back] = STEPS[this.#kind];
		if (event === start.event || event === back.event) this.#active = event === start.event;
	}
}

/** So viel tiefer federt die Türseite im Mittel ein, wenn der Bus abgesenkt ist. */
const KNEEL_TILT = 0.8;

/**
 * Der Kneeling-Schalter des eCitaro steht abgesenkt und angehoben gleich. Ablesen lässt es sich am
 * Federweg: Abgesenkt ist er rechts (Y positiv) rund 1,5 größer als links, sonst fast gleich.
 * Beim Fahren neigt sich der Bus auch in Kurven, deshalb zählt dann nichts als abgesenkt.
 */
function kneeled(raw: RawVehicle): boolean | undefined {
	if (raw.VehicleModel !== "eCitybus") return undefined;
	const sides: [number[], number[]] = [[], []];
	for (const [, wheel] of entries(raw.Wheels)) {
		const y = number(field(field(wheel, "location"), "y"));
		const travel = number(field(wheel, "currentsuspension"));
		if (y !== undefined && travel !== undefined) sides[y > 0 ? 1 : 0].push(travel);
	}
	if (!sides[0].length || !sides[1].length) return undefined;
	const mean = (values: number[]) => values.reduce((sum, value) => sum + value, 0) / values.length;
	return Math.abs(number(raw.Speed) ?? 0) < 1 && mean(sides[1]) - mean(sides[0]) > KNEEL_TILT;
}

/** Kneeling, Rampe und Licht. Die Aktionsnamen stammen aus Aufzeichnungen von fünf Bussen. */
function readComfort(raw: RawVehicle, buttons: Button[], actions: Set<string>, controls: Controls): void {
	const held = (events: string[], on?: boolean, title?: string): Control => ({
		events,
		hold: true,
		...(on !== undefined && { on }),
		...(title && { title }),
	});
	const known = (names: string[]) => names.filter((name) => actions.has(name));
	const group = <T extends object>(parts: T) => (Object.values(parts).some(Boolean) ? parts : undefined);
	const single = (name: string, on?: boolean) => (actions.has(name) ? held([name], on) : undefined);

	// Der Kneeling-Schalter sagt nichts über die Höhe des Busses.
	const low = kneeled(raw);
	const auto = buttons.find(({ name }) => /auto(matic)? ?kneeling/i.test(name));
	// Im eCitaro heißt die Aktion dazu „Pedestrians“, deshalb zählt der Name des Schalters.
	const autoEvent = auto?.actions.find((name) => name !== "None");
	const lowered = lit(raw, /^ledkneeling$/, 0.5) ?? low;
	const down = single("KneelDown", lowered);
	const up = single("KneelUp", lowered);
	const kneel = group({
		toggle: down && up ? step("kneel", lowered === true, lowered) : undefined,
		down,
		up,
		// Im eCitaro meldet der Schalter genau das Gegenteil, die Lampe stimmt.
		auto: autoEvent ? held([autoEvent], lit(raw, /^buttonlightautomatickneeling$/, 0.5) ?? switched(auto)) : undefined,
	});
	if (kneel) controls.kneel = kneel;

	const out = single("ElectricRampOut");
	const back = single("ElectricRampIn");
	// Im eCitaro leuchtet diese Lampe bei ausgefahrener Rampe.
	const extended = lit(raw, /^buttonlightwheelchairrampstate$/) === undefined ? undefined : entries(raw.AllLamps).some(
		([name, value]) => /wheelchairramp state ?1$/i.test(name) && (number(value) ?? 0) > 0.5,
	);
	const ramp = group({ toggle: out && back ? step("ramp", extended === true, extended) : undefined, out, in: back });
	if (ramp) controls.ramp = ramp;

	const lamps = lit(raw, /^(interiorlights(dimmed|bright)?|passengerlights(left|right)?|lightinterior(lower|upper)deck|interior(front|rear))$/);
	/** Manche Busse schalten eine Stufe direkt, MAN und Scania nur heller oder dunkler. */
	const level = (direct: string[], steps: string[], word: string, on: boolean | undefined) => {
		const found = known(direct).slice(0, 1);
		if (found.length) return held(found, on);
		const stepped = known(steps);
		return stepped.length ? held(stepped, lamps, word) : undefined;
	};
	const light = group({
		toggle: single("TogglePassengersLight", lamps),
		dim: level(
			["InteriorLightDim", "INTLightDim", "InteriorLightDimmed"],
			["LDPassengersLightDown", "UDPassengersLightDown", "LightingFrontInteriorDown", "LightingBackInteriorDown"],
			"Dunkler",
			lit(raw, /^interiorlightdimmstateled$/, 0.5) ?? lit(raw, /^interiorlightsdimmed$/),
		),
		bright: level(
			["InteriorLightBright", "INTLightFull"],
			["LDPassengersLightUp", "UDPassengersLightUp", "LightingFrontInteriorUp", "LightingBackInteriorUp"],
			"Heller",
			lit(raw, /^interiorlightbrightstateled$/, 0.5) ?? lit(raw, /^interiorlightsbright$/),
		),
	});
	if (light) controls.light = light;

	const driver = single("ToggleDriversLight", lit(raw, /^(lightdriver|driverlight)$/));
	if (driver) controls.driverlight = driver;
	const reset = single("ResetStopRequest");
	if (reset) controls.reset = reset;
}

export function readControls(raw: RawVehicle | undefined): Controls | undefined {
	if (!raw) return undefined;
	const buttons = buttonsOf(raw);
	const actions = new Set(buttons.flatMap((button) => button.actions));
	const first = (candidates: string[]) => candidates.filter((name) => actions.has(name)).slice(0, 1);
	const buttonWith = (action: string) => buttons.find((button) => button.actions.includes(action));
	const controls: Controls = { doors: [] };

	const doors = entries(raw.Doors).map(([, door]) => ({
		name: String(field(door, "name") ?? ""),
		open: flag(field(door, "open")),
		progress: number(field(door, "progress")),
	}));
	controls.doors = DOORS.map(({ name, events }) => {
		const door = doors.find((candidate) => name.test(candidate.name));
		const found = first(events);
		// Manche Busse haben Schalter für Türen, die es in dieser Ausführung nicht gibt.
		if (doors.length ? !door : !found.length) return undefined;
		return { ...(door?.open !== undefined && { on: door.open }), events: found };
	});

	// Solaris hat einen Schalter je Flügel. MAN und Mercedes haben einen mit drei Stellungen, und dort
	// steht die Seite jeweils andersherum. Beides ist im Spiel bestätigt (beim eCitaro „Tertiary“ = links,
	// „Secondary“ = rechts daraus abgeleitet). Andere Busse bleiben außen vor, weil nicht belegt ist,
	// welcher Wert welche Seite meint.
	const lockAction = (wing: Wing) => (wing === "left" ? "LockLeftDoor" : "LockRightDoor");
	const combined = [
		{ button: buttonWith("ToggleDoorLockingLeft"), left: "secondary", right: "tertiary" }, // MAN
		{ button: buttonWith("DoorWingLockLeft"), left: "tertiary", right: "secondary" }, // Mercedes
	].find(({ button }) => button);
	const locked = WINGS.filter((wing) => switched(buttonWith(lockAction(wing))) || (combined && combined.button?.state === combined[wing]));
	const front = controls.doors[0];
	if (front && locked.length) front.locked = locked;
	if (front?.on && (combined || WINGS.some((wing) => buttonWith(lockAction(wing))))) {
		// Der Weg der Tür steht bei 0,5, wenn nur ein Flügel offen ist, und bei 1, wenn beide offen sind.
		const progress = doors.find(({ name }) => DOORS[0]!.name.test(name))?.progress ?? 0;
		front.travel = progress;
		if (progress > 0.6) front.bothOpen = true;
		front.wings = front.bothOpen ? [...WINGS] : WINGS.filter((wing) => !locked.includes(wing));
	}

	const add = (kind: "parkbrake" | "warning" | "clearance" | "stopbrake", on: boolean | undefined, events: string[]) => {
		if (events.length || on !== undefined) controls[kind] = { ...(on !== undefined && { on }), events };
	};

	add("parkbrake", flag(raw.FixingBrake), first(["FixingBrake"]));
	add("warning", flag(raw.WarningLights), first(["ToggleWarningLights"]));
	add("clearance", lamp(raw, "doorclearance") ?? switched(buttonWith("ToggleDoorClearance")), first(["ToggleDoorClearance"]));

	// Die Lampe zeigt auch die Bremse, die sich bei offener Tür selbst anzieht. Der Schalter nicht.
	const stopButton = buttonWith("StopBrakeOnOff") ?? buttonWith("BusStopBrakeOn");
	const stopping = lamp(raw, "stopbrake") ?? switched(stopButton);
	const separate = stopping ? "BusStopBrakeOff" : "BusStopBrakeOn";
	// Manche Busse haben die Lampe, aber keinen Schalter dazu. Dort wirkt die Aktion laut Berichten trotzdem.
	if (stopButton) add("stopbrake", stopping, first(["StopBrakeOnOff", separate]));
	else if (stopping !== undefined) add("stopbrake", stopping, ["StopBrakeOnOff"]);

	// Im Spiel bestätigt: Der MAN öffnet Tür 1 nur mit Türfreigabe oder Haltestellenbremse. Erkannt wird
	// er an seinem Türtaster. Bei anderen Bussen ist keine solche Bedingung bekannt.
	const released = controls.clearance?.on !== false || controls.stopbrake?.on !== false;
	if (front && front.on === false && !released && front.events.includes("DoorFrontOpenCloseButton")) front.blocked = true;

	readComfort(raw, buttons, actions, controls);
	readDrive(raw, buttons, actions, controls);

	const indicator = number(raw.IndicatorState);
	const listed = ["IndicatorUp", "IndicatorDown", "SetIndicatorUp", "SetIndicatorDown", "SetIndicatorOff"].some((name) => actions.has(name));
	if (indicator !== undefined && listed) {
		// -1 ist links, 1 ist rechts. Derselbe Blinker noch einmal gedrückt schaltet ihn aus.
		for (const [kind, side] of [["left", -1], ["right", 1]] as const) {
			const on = Math.sign(indicator) === side;
			const want = on ? 0 : side;
			const direct = want === 0 ? "SetIndicatorOff" : want > 0 ? "SetIndicatorUp" : "SetIndicatorDown";
			// Ohne direkte Aktion wird der Blinkerhebel Raste für Raste bewegt.
			const notch = want > indicator ? "IndicatorUp" : "IndicatorDown";
			const events = actions.has(direct) ? [direct] : Array<string>(Math.abs(want - Math.sign(indicator))).fill(notch);
			controls[kind] = { on, events: events.every((name) => actions.has(name)) ? events : [] };
		}
	}
	return controls;
}

/**
 * Eine Sperre bewegt eine offene Tür nicht. Welcher Flügel offen ist, entscheidet sich beim Öffnen,
 * und das Spiel nennt ihn nicht. Deshalb merkt sich das Plugin den Stand von diesem Moment.
 */
export class WingMemory {
	#vehicle: string | undefined;
	#wings: Wing[] | undefined;
	#travel = 0;
	/** Die Tür geht gerade zu, oder das wurde ihr befohlen. */
	#closing = false;

	apply(controls: Controls | undefined, vehicle: string): void {
		const front = controls?.doors[0];
		if (vehicle !== this.#vehicle || !front?.wings) this.#forget();
		this.#vehicle = vehicle;
		if (!front?.wings) return;
		// Wer schnell schließt und wieder öffnet, den sieht keine Abfrage mit geschlossener Tür. Läuft
		// die Tür erst zurück und dann wieder auf, gilt deshalb der neue Stand der Sperre.
		const travel = front.travel ?? 0;
		if (this.#wings && travel < this.#travel) this.#closing = true;
		else if (this.#closing && travel > this.#travel) this.#forget();
		this.#travel = travel;
		// Sonst darf nur der Weg der Tür den Stand ändern, Entsperren allein öffnet keinen Flügel.
		if (!this.#wings || front.bothOpen) this.#wings = front.wings;
		front.wings = this.#wings;
	}

	/** Die vordere Tür wurde über eine Taste betätigt. `open`: ihr Zustand davor. */
	pressed(open: boolean): void {
		// Zu einer geschlossenen Tür oder ein zweiter Druck nach dem Schließen: Sie öffnet neu.
		if (!open || this.#closing) this.#forget();
		else this.#closing = true;
	}

	#forget(): void {
		this.#wings = undefined;
		this.#closing = false;
		this.#travel = 0;
	}
}
