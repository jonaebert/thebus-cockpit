// Liest aus den Fahrzeugdaten Tempo, Tempolimit und Haltewunsch und wählt aus, was das Plugin braucht.

/** Ausschnitt der Antwort auf `/vehicles/Current`. Wahrheitswerte kommen mitunter als Text. */
export interface RawVehicle {
	VehicleModel?: unknown;
	Speed?: unknown;
	AllowedSpeed?: unknown;
	Doors?: unknown;
	AllLamps?: unknown;
	Buttons?: unknown;
	FixingBrake?: unknown;
	IndicatorState?: unknown;
	WarningLights?: unknown;
	/** Räder mit Lage und Federweg, für die Anzeige beim Absenken. */
	Wheels?: unknown;
	EngineStarted?: unknown;
	Gearbox?: unknown;
	GearboxType?: unknown;
	WiperLevel?: unknown;
	CurrentFuel?: unknown;
	MaxFuel?: unknown;
	DisplayFuel?: unknown;
	LowFuelWarning?: unknown;
	NumSeats?: unknown;
	NumOccupiedSeats?: unknown;
	/** Alle Feldnamen der Antwort, nur für die Diagnose. */
	Fields?: string[];
}

export interface Bus {
	/** km/h, auch rückwärts positiv. */
	speed?: number;
	/** km/h. Fehlt, solange das Spiel kein Limit meldet. */
	limit?: number;
	/** Fehlt, wenn dieser Bus keinen Haltewunsch meldet. */
	stopRequest?: "none" | "stop" | "wheelchair";
	/** Tank oder Akku, Anteil von 0 bis 1. */
	fuel?: { share: number; electric: boolean; low: boolean };
	/** Belegte Sitzplätze. Stehende Fahrgäste zählt das Spiel nicht. */
	seats?: { taken: number; total: number };
}

interface RawButton {
	Name?: unknown;
	State?: unknown;
}

/** Feld ohne Rücksicht auf Groß- und Kleinschreibung. */
export function field(object: unknown, name: string): unknown {
	return entries(object).find(([key]) => key.toLowerCase() === name)?.[1];
}

/**
 * Für die Diagnose genügt der Teil, den das Plugin auswertet. Die Schalter bleiben vollständig,
 * weil die freie Taste jeden anbieten kann. Die Groß- und Kleinschreibung
 * der Felder wechselt je nach Spielversion, zum Beispiel „Doors“ und „doors“.
 */
export function pickVehicle(raw: RawVehicle | undefined): RawVehicle | undefined {
	const fields = new Map(Object.entries(raw ?? {}).map(([name, value]) => [name.toLowerCase(), value as unknown]));
	if (!fields.has("speed") && !fields.has("alllamps")) return undefined;
	return {
		VehicleModel: fields.get("vehiclemodel"),
		Speed: fields.get("speed"),
		AllowedSpeed: fields.get("allowedspeed"),
		Doors: fields.get("doors"),
		AllLamps: fields.get("alllamps"),
		Buttons: fields.has("buttons") ? Object.values(fields.get("buttons") ?? {}).filter(Boolean) : undefined,
		FixingBrake: fields.get("fixingbrake"),
		IndicatorState: fields.get("indicatorstate"),
		WarningLights: fields.get("warninglights"),
		Wheels: fields.get("wheels"),
		EngineStarted: fields.get("enginestarted"),
		Gearbox: fields.get("gearbox"),
		GearboxType: fields.get("gearboxtype"),
		WiperLevel: fields.get("wiperlevel"),
		CurrentFuel: fields.get("currentfuel"),
		MaxFuel: fields.get("maxfuel"),
		DisplayFuel: fields.get("displayfuel"),
		LowFuelWarning: fields.get("lowfuelwarning"),
		NumSeats: fields.get("numseats"),
		NumOccupiedSeats: fields.get("numoccupiedseats"),
		Fields: Object.keys(raw!),
	};
}

export function number(value: unknown): number | undefined {
	const parsed = typeof value === "string" && value.trim() ? Number(value) : value;
	return typeof parsed === "number" && Number.isFinite(parsed) ? parsed : undefined;
}

export const isOn = (value: unknown) => value === true || String(value).toLowerCase() === "true" || (number(value) ?? 0) > 0;
export const entries = (value: unknown) => (value && typeof value === "object" ? Object.entries(value) : []);

/**
 * Jeder Bus nennt seine Lampe anders, zum Beispiel „LED StopRequest“, „DB Stop Request“ oder
 * „TachoStopRequest“. Manche melden den Wunsch auch an den Türen. „ResetStopRequestButton“ ist
 * nur die Beleuchtung des Tasters zum Zurücksetzen. Für den Rollstuhl hat MAN eine eigene
 * Lampe, Solaris einen Schalter und Ebusco einen beleuchteten Taster an der Tür. Dessen Lampe
 * „LED_RequestButtonSpecial_Door2“ leuchtet mitunter auch ohne Wunsch. Sie zählt deshalb nur
 * zusammen mit dem Haltewunsch an derselben Tür, „LED_RequestButton_Door2“.
 */
function stopRequest(raw: RawVehicle): Bus["stopRequest"] {
	const lamps = entries(raw.AllLamps)
		.map(([name, value]) => ({ name: name.toLowerCase().replace(/[^a-z]/g, ""), on: isOn(value) }))
		.filter(({ name }) => name.includes("stoprequest") && !name.includes("reset"));
	const doors = entries(raw.Doors)
		.map(([, door]) => (door as { StopRequest?: unknown } | null)?.StopRequest)
		.filter((value) => value !== undefined);
	const wheelchairButton = entries(raw.Buttons).some(([, value]) => {
		const { Name, State } = (value ?? {}) as RawButton;
		return /wheelchair ?request/i.test(String(Name)) && /^(secondary|on|true)$/i.test(String(State));
	});
	const lit = new Set(entries(raw.AllLamps).filter(([, value]) => isOn(value)).map(([name]) => name));
	const specialButton = [...lit].some((name) => name.includes("RequestButtonSpecial") && lit.has(name.replace("Special", "")));
	if (wheelchairButton || specialButton || lamps.some(({ name, on }) => on && name.includes("wheelchair"))) return "wheelchair";
	if (lamps.some(({ on }) => on) || doors.some(isOn)) return "stop";
	return lamps.length || doors.length ? "none" : undefined;
}

/** Unter diesem Anteil wird Tank oder Akku rot. */
const LOW_FUEL = 0.15;

function fuel(raw: RawVehicle): Bus["fuel"] {
	const current = number(raw.CurrentFuel);
	const full = number(raw.MaxFuel) ?? 0;
	const share = number(raw.DisplayFuel) ?? (current !== undefined && full > 0 ? current / full : undefined);
	if (share === undefined) return undefined;
	// Elektrobusse haben in den Daten kein Schaltgetriebe („None“ oder „Static“).
	const electric = /^(none|static)$/i.test(String(raw.GearboxType));
	const low = share < LOW_FUEL || (raw.LowFuelWarning !== undefined && isOn(raw.LowFuelWarning));
	return { share: Math.min(1, Math.max(0, share)), electric, low };
}

function seats(raw: RawVehicle): Bus["seats"] {
	const taken = number(raw.NumOccupiedSeats);
	const total = number(raw.NumSeats);
	return taken !== undefined && total !== undefined && total > 0 ? { taken, total } : undefined;
}

export function readBus(raw: RawVehicle | undefined): Bus | undefined {
	if (!raw) return undefined;
	const speed = number(raw.Speed);
	const limit = Math.round(number(raw.AllowedSpeed) ?? 0);
	const tank = fuel(raw);
	const taken = seats(raw);
	return {
		...(tank && { fuel: tank }),
		...(taken && { seats: taken }),
		...(speed !== undefined && { speed: Math.abs(speed) }),
		...(limit > 0 && { limit }),
		stopRequest: stopRequest(raw),
	};
}
