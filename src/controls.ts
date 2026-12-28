// Was die Bedientasten über den Bus wissen: Ist die Funktion an, und welche Aktion schaltet sie?
// Jeder Bus benennt seine Schalter anders. Deshalb zählt nur, was der gefahrene Bus selbst meldet.
import { entries, field, isOn, number, type RawVehicle } from "./bus.ts";

export const CONTROLS = ["door", "clearance", "parkbrake", "stopbrake", "left", "right", "warning"] as const;
export type ControlKind = (typeof CONTROLS)[number];

export interface Control {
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
export interface Controls extends Partial<Record<Exclude<ControlKind, "door">, Control>> {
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

interface Button {
	name: string;
	state: string;
	actions: string[];
}

const buttonsOf = (raw: RawVehicle): Button[] =>
	entries(raw.Buttons).map(([, value]) => {
		const actions = field(value, "actions");
		return {
			name: String(field(value, "name") ?? ""),
			state: String(field(value, "state") ?? "").toLowerCase(),
			actions: Array.isArray(actions) ? actions.map(String) : [],
		};
	});

/** Schalter melden „true“, „On“ oder „Secondary“ für an und „false“, „Off“ oder „Primary“ für aus. */
function switched(button: Button | undefined): boolean | undefined {
	if (["true", "on", "secondary"].includes(button?.state ?? "")) return true;
	if (["false", "off", "primary"].includes(button?.state ?? "")) return false;
	return undefined;
}

const flag = (value: unknown) => (value === undefined || value === null ? undefined : isOn(value));

/** Lampen, deren Name ohne Leer- und Sonderzeichen das Wort enthält. */
function lamp(raw: RawVehicle, word: string): boolean | undefined {
	const found = entries(raw.AllLamps).filter(([name]) => {
		const plain = name.toLowerCase().replace(/[^a-z]/g, "");
		return plain.includes(word) && !plain.includes("emergency");
	});
	// Schwaches Leuchten (0,3) ist nur die Beleuchtung des Tasters.
	return found.length ? found.some(([, value]) => (number(value) ?? Number(isOn(value))) > 0.5) : undefined;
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

	const add = (kind: Exclude<ControlKind, "door">, on: boolean | undefined, events: string[]) => {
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
