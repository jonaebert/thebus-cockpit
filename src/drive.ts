// Fahrerplatz: Licht, Wischer, Motor, Gänge, Klima und die freie Schaltertaste.
import { field, number, type RawVehicle } from "./bus.ts";
import type { Choice, Control, Controls } from "./controls.ts";
import { flag, lit, switched, type Button } from "./raw.ts";

/** Ab diesem Tempo gilt der Bus als fahrend. */
const DRIVING = 1;

/** Aktionen, die während der Fahrt erst nach einem zweiten Druck gesendet werden. */
const GUARDED = ["MotorStartStop", "SetGearR"];

/** Ein Schalter des Busses, wie ihn die freie Taste anbietet. */
export interface Switch {
	name: string;
	state: string;
	label: string;
	actions: string[];
}

/** Stellungen des Lichtschalters, falls das Spiel sie nicht nennt. */
const LIGHT_POSITIONS = ["off", "parking lights", "headlights"];
const LIGHT_WORDS: Record<string, string> = {
	off: "Aus",
	"parking lights": "Stand",
	headlights: "Abblend",
	"rear fog light": "Nebel",
	"front fog light": "Nebel",
};

/** Stufen des Wischers, von aus bis schnell. */
const WIPER_STATES = ["off", "interval", "on", "fast"];
const WIPER_WORDS = ["Aus", "Intervall", "Normal", "Schnell"];

const GEAR_STATES: Record<string, string> = { drive: "D", neutral: "N", reverse: "R" };

/** Schritte am Drehschalter, eine Raste nach der anderen. */
const turn = (from: number, to: number, up: string, down: string) => Array<string>(Math.abs(to - from)).fill(to > from ? up : down);

export function readDrive(raw: RawVehicle, buttons: Button[], actions: Set<string>, controls: Controls): void {
	const known = (...names: string[]) => names.find((name) => actions.has(name));
	const buttonWith = (action: string | undefined) => (action ? buttons.find((button) => button.actions.includes(action)) : undefined);
	const state = (on: boolean | undefined) => (on === undefined ? {} : { on });
	const tap = (events: string[], on?: boolean, word?: string): Control => ({ events, tap: true, ...state(on), ...(word && { word }) });
	const hold = (events: string[], on?: boolean, word?: string): Control => ({ events, hold: true, ...state(on), ...(word && { word }) });
	const group = <T extends object>(parts: T) => (Object.values(parts).some(Boolean) ? parts : undefined);
	const driving = Math.abs(number(raw.Speed) ?? 0) > DRIVING;
	controls.driving = driving;

	// Lichtschalter: Aus, Standlicht, Abblendlicht und bei manchen Bussen dahinter die Nebellichter.
	const rotary = buttonWith(known("LightSwitchUp"));
	const positions = rotary?.states.length ? rotary.states : LIGHT_POSITIONS;
	const position = rotary ? positions.indexOf(rotary.state) : -1;
	const off = positions.indexOf("off");
	const head = positions.indexOf("headlights");
	const steps = (to: number) => turn(position, to, "LightSwitchUp", "LightSwitchDown");

	const toggleLight = known("ToggleLightSwitch");
	if (rotary || toggleLight) {
		const headLamp = lit(raw, /^lightheadlight$/);
		const parkingLamp = lit(raw, /^lightparking$/);
		const word =
			(position >= 0 ? LIGHT_WORDS[rotary!.state] : undefined) ??
			(headLamp ? "Abblend" : parkingLamp ? "Stand" : headLamp === false || parkingLamp === false ? "Aus" : undefined);
		const on = word === undefined ? undefined : word !== "Aus";
		// Eine Taste für alles: aus, Standlicht, Abblendlicht und wieder aus.
		const cycle = !rotary ? [toggleLight!] : position >= 0 && head >= 0 && position >= head ? steps(off) : ["LightSwitchUp"];
		controls.headlight = {
			cycle: tap(cycle, on, word),
			up: rotary ? tap(["LightSwitchUp"], on, word) : undefined,
			down: known("LightSwitchDown") ? tap(["LightSwitchDown"], on, word) : undefined,
		};
	}

	const highToggle = known("ToggleTravellerLights");
	const high = lit(raw, /^lighttravell?ing$/) ?? switched(buttonWith(highToggle));
	const flasher = known("TempTravellerLights", "High Beam Flasher On");
	const highbeam = group({
		toggle: highToggle ? tap([highToggle], high) : undefined,
		// Ohne eigene Lichthupe: beim Drücken umschalten und beim Loslassen zurück.
		flash: flasher ? hold([flasher], high) : highToggle ? { ...hold([highToggle], high), again: true } : undefined,
	});
	if (highbeam) controls.highbeam = highbeam;

	/** Nebellicht: eigene Aktion (Scania, Solaris) oder eine Stellung des Lichtschalters. */
	const fog = (rear: boolean) => {
		const lamp = lit(raw, rear ? /^lightrearfog$/ : /^light(front)?fog$/);
		if (!rear && known("FogLightOn") && known("FogLightOff")) return tap([lamp ? "FogLightOff" : "FogLightOn"], lamp);
		const own = rear ? known("FogBackLight", "ToggleFogLightRear") : known("ToggleFogLight");
		if (own) return tap([own], lamp);
		const target = positions.indexOf(rear ? "rear fog light" : "front fog light");
		if (!rotary || target < 0 || position < 0) return undefined;
		const on = lamp ?? position === target;
		return tap(steps(on && head >= 0 ? head : target), on);
	};
	const fogs = group({ front: fog(false), rear: fog(true) });
	if (fogs) controls.fog = fogs;

	const wiperUp = known("WiperUp");
	const wiperDown = known("WiperDown");
	if (wiperUp || wiperDown) {
		const named = WIPER_STATES.indexOf(buttonWith(wiperUp ?? wiperDown)!.state);
		const level = named >= 0 ? named : number(raw.WiperLevel);
		const word = level === undefined ? undefined : (WIPER_WORDS[level] ?? `Stufe ${level}`);
		const on = level === undefined ? undefined : level > 0;
		const back = level !== undefined && level >= WIPER_STATES.length - 1 && wiperDown;
		controls.wiper = {
			cycle: wiperUp ? tap(back ? turn(level!, 0, wiperUp, wiperDown!) : [wiperUp], on, word) : undefined,
			up: wiperUp ? tap([wiperUp], on, word) : undefined,
			down: wiperDown ? tap([wiperDown], on, word) : undefined,
		};
	}

	const motor = known("MotorStartStop");
	if (motor) {
		const running = flag(raw.EngineStarted);
		controls.engine = {
			...hold([motor], running, running === undefined ? undefined : running ? "läuft" : "aus"),
			...(driving && running !== false && { guard: true }),
		};
	}

	const selector = String(field(raw.Gearbox, "currentselector") ?? "").toUpperCase();
	const current =
		(["D", "N", "R"].includes(selector) ? selector : undefined) ??
		GEAR_STATES[buttons.find(({ name }) => /^gear selector$/i.test(name))?.state ?? ""] ??
		["D", "N", "R"].find((letter) => lit(raw, new RegExp(`^gear${letter.toLowerCase()}$`), 0.5));
	const gear = (letter: string, on: boolean | undefined) => {
		const event = known(`SetGear${letter}`);
		if (!event) return undefined;
		return { ...hold([event], on, current), ...(letter === "R" && driving && current !== "R" && { guard: true }) };
	};
	const is = (letter: string) => (current === undefined ? undefined : current === letter);
	const gears = group({
		// Aus D nach N, aus allem anderen nach D.
		dn: gear(current === "D" ? "N" : "D", is("D")),
		d: gear("D", is("D")),
		n: gear("N", is("N")),
		r: gear("R", is("R")),
	});
	if (gears) controls.gear = gears;

	const ac = known("ToggleAirCondition");
	if (ac) controls.aircon = tap([ac], switched(buttonWith(ac)));

	// Die Temperatur steht in Zehntelgrad, zum Beispiel „220“. Solaris und VDL nennen keine.
	const degrees = number(buttons.find(({ name }) => /^air condition temperature$/i.test(name))?.state);
	const word = degrees !== undefined && degrees >= 100 ? `${(degrees / 10).toFixed(1).replace(".", ",")}°` : undefined;
	const warmer = known("AirconditionPlus", "AirconditionKeyUp");
	const colder = known("AirconditionMinus", "AirconditionKeyDown");
	const temperature = group({
		warmer: warmer ? hold([warmer], undefined, word) : undefined,
		colder: colder ? hold([colder], undefined, word) : undefined,
	});
	if (temperature) controls.temperature = temperature;

	controls.switches = buttons
		.filter((button) => button.name && button.actions.length)
		.map(({ name, state, label, actions }) => ({ name, state, label, actions }));
}

/** Stellung eines beliebigen Schalters in Worten. */
function switchWord(state: string, label: string): string | undefined {
	const words: Record<string, string> = { on: "An", true: "An", off: "Aus", false: "Aus", primary: "Stellung 1", secondary: "Stellung 2", tertiary: "Stellung 3" };
	if (["", "none", "default"].includes(state)) return undefined;
	return words[state] ?? label;
}

/** Die Wahl „beide im Wechsel“ für Schalter mit zwei Richtungen. */
export const BOTH = "both";

/** Die freie Taste: ein Schalter nach Wahl und eine seiner Aktionen. */
export function customControl(controls: Controls, choice: Choice): Control | undefined {
	const found = controls.switches?.find(({ name }) => name === choice.button);
	if (!found) return undefined;
	const { name, state, label, actions } = found;
	const event =
		choice.action === BOTH && actions.length === 2
			? actions[controls.flipped?.has(name) ? 1 : 0]!
			: actions.includes(choice.action ?? "")
				? choice.action!
				: actions[0]!;
	const word = switchWord(state, label);
	return {
		events: [event],
		hold: true,
		...(word !== undefined && { on: !["off", "false", "primary"].includes(state), word }),
		...(controls.driving && GUARDED.includes(event) && { guard: true }),
	};
}
