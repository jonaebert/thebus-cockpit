// Gemeinsames Lesen der Fahrzeugdaten: Schalter, Lampen und Wahrheitswerte.
import { entries, field, isOn, number, type RawVehicle } from "./bus.ts";

export interface Button {
	name: string;
	/** Stellung in Kleinbuchstaben. */
	state: string;
	/** Stellung so, wie das Spiel sie nennt. */
	label: string;
	/** Mögliche Stellungen in Kleinbuchstaben. Ältere Spielversionen nennen keine. */
	states: string[];
	actions: string[];
}

export const buttonsOf = (raw: RawVehicle): Button[] =>
	entries(raw.Buttons).map(([, value]) => {
		const actions = field(value, "actions");
		const states = field(value, "states");
		const label = String(field(value, "state") ?? "");
		return {
			name: String(field(value, "name") ?? ""),
			state: label.toLowerCase(),
			label,
			states: Array.isArray(states) ? states.map((state) => String(state).toLowerCase()) : [],
			actions: Array.isArray(actions) ? actions.map(String).filter((action) => action !== "None") : [],
		};
	});

/** Schalter melden „true“, „On“ oder „Secondary“ für an und „false“, „Off“ oder „Primary“ für aus. */
export function switched(button: Button | undefined): boolean | undefined {
	if (["true", "on", "secondary"].includes(button?.state ?? "")) return true;
	if (["false", "off", "primary"].includes(button?.state ?? "")) return false;
	return undefined;
}

export const flag = (value: unknown) => (value === undefined || value === null ? undefined : isOn(value));

/**
 * Leuchtet eine der Lampen? `names` passt auf den ganzen Namen ohne Leer- und Sonderzeichen.
 * Bei Leuchten zählt jedes Licht, bei Anzeigen an Tastern erst mehr als die Beleuchtung.
 */
export function lit(raw: RawVehicle, names: RegExp, above = 0): boolean | undefined {
	const found = entries(raw.AllLamps).filter(([name]) => names.test(name.toLowerCase().replace(/[^a-z]/g, "")));
	return found.length ? found.some(([, value]) => (number(value) ?? Number(isOn(value))) > above) : undefined;
}
