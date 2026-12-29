// Einstiegspunkt: verbindet OpenDeck (oder die Stream-Deck-Software) mit der Telemetrie des Spiels.
import { WebSocket } from "ws";
import { CONTROLS, doorNumber, type ControlKind } from "./controls.ts";
import { actionName, switchName } from "./names.ts";
import { DEFAULT_ADDRESS, parseAddress, type GlobalSettings } from "./address.ts";
import { SettingsPage } from "./settings-page.ts";
import { openWindow } from "./settings-window.ts";
import { Telemetry, type Connection, type Press } from "./telemetry.ts";
import { blockedDoorTile, confirmTile, noResetTile, renderTile, TILES, type TileKind, type TileSettings } from "./tiles.ts";

const ACTION_PREFIX = "de.jonaebert.thebus.";

interface Key {
	kind: TileKind;
	settings: TileSettings;
	/** Zuletzt gesendetes Bild, damit unveränderte Tasten keinen Verkehr erzeugen. */
	shown?: string;
	/** Meldung, die kurz anstelle der Kachel steht. */
	notice?: string;
	noticeTimer?: NodeJS.Timeout;
	/** Der laufende Tastendruck, solange die Taste gehalten wird. */
	held?: Promise<Press>;
	/** Offene Rückfrage während der Fahrt: wofür sie gilt und bis wann. */
	confirm?: { token: string; until: number };
}

interface DeckEvent {
	event: string;
	action?: string;
	context?: string;
	payload?: { settings?: TileSettings & GlobalSettings; id?: number; request?: string; address?: unknown; delayAt?: unknown; reduceMotion?: unknown };
}

function argument(name: string): string {
	const value = process.argv[process.argv.indexOf(name) + 1];
	if (!process.argv.includes(name) || value === undefined) {
		console.error(`Argument ${name} fehlt. Das Plugin wird von OpenDeck oder der Stream-Deck-Software gestartet.`);
		process.exit(1);
	}
	return value;
}

/** So lange steht eine Meldung auf der Taste. */
const NOTICE_TIME = 3000;
/** So lange zählt ein zweiter Druck als Bestätigung. */
const CONFIRM_TIME = 4000;
/** So lange ist ein Blinker hell und dann gleich lang dunkel, etwa wie im Bus. */
const BLINK_TIME = 360;
const BLINKERS: readonly TileKind[] = ["left", "right", "warning"];
let blinkTimer: NodeJS.Timeout | undefined;
/** Gerade Dunkelphase. Nur der Blinktakt schaltet um, alle Blinker gemeinsam. */
let dark = false;
const keys = new Map<string, Key>();
let globalSettings: GlobalSettings = {};
const socket = new WebSocket(`ws://127.0.0.1:${argument("-port")}`);
const telemetry = new Telemetry(DEFAULT_ADDRESS, () => keys.forEach((key, context) => draw(context, key)));

const updateActivity = () => {
	const shown = new Set([...keys.values()].map((key) => key.kind));
	telemetry.setNavi(shown.has("navi"));
	// Für die Diagnose gehören die Fahrzeugdaten auch dazu, wenn gerade keine Bus-Taste zu sehen ist.
	const bus: readonly TileKind[] = ["speed", "request", "fuel", "passengers", ...CONTROLS];
	telemetry.setBus(settingsPage.isOpen || bus.some((kind) => shown.has(kind)));
	telemetry.setActive(keys.size > 0 || settingsPage.isOpen);
};
const settingsPage = new SettingsPage(telemetry, {
	settings: () => globalSettings,
	save(changes) {
		// OpenDeck meldet eigene Änderungen nicht zurück, daher hier gleich übernehmen.
		applySettings({ ...globalSettings, ...changes });
		socket.send(JSON.stringify({ event: "setGlobalSettings", context: argument("-pluginUUID"), payload: globalSettings }));
	},
	onOpenChange: updateActivity,
});

function applySettings(settings: GlobalSettings): void {
	globalSettings = settings;
	telemetry.setAddress(parseAddress(settings.address) ?? DEFAULT_ADDRESS);
	keys.forEach((key, context) => draw(context, key));
}

async function showWindow(): Promise<{ url: string; opened: boolean }> {
	const url = await settingsPage.open();
	return { url, opened: await openWindow(url) };
}

async function showSettings(): Promise<void> {
	const { url, opened } = await showWindow();
	if (!opened) socket.send(JSON.stringify({ event: "openUrl", payload: { url } }));
}

type Blinker = "left" | "right" | "warning";

/** Die Bedienzustände, falls diese Taste gerade blinken soll. */
const blinking = (kind: TileKind, connection: Connection) => {
	if (globalSettings.reduceMotion || !connection.online || !BLINKERS.includes(kind)) return undefined;
	return connection.controls?.[kind as Blinker]?.on === true ? connection.controls : undefined;
};

/** In der Dunkelphase erlischt das Zeichen. Der Strich unten bleibt, damit man sieht, dass er an ist. */
function blink(kind: TileKind, connection: Connection): Connection {
	const controls = blinking(kind, connection);
	if (!controls) return connection;
	// Die Uhr abzulesen taugt hier nicht: Feuert der Takt knapp daneben, fiele eine Phase aus.
	blinkTimer ??= setInterval(redrawBlinkers, BLINK_TIME);
	if (!dark) return connection;
	return { ...connection, controls: { ...controls, [kind]: { ...controls[kind as Blinker]!, dim: true } } } as Connection;
}

function redrawBlinkers(): void {
	const lit = [...keys].filter(([, key]) => BLINKERS.includes(key.kind));
	if (!lit.some(([, key]) => blinking(key.kind, telemetry.current))) {
		clearInterval(blinkTimer);
		blinkTimer = undefined;
		dark = false;
	} else dark = !dark;
	lit.forEach(([context, key]) => draw(context, key));
}

function draw(context: string, key: Key): void {
	const doorTiles = [...keys.values()].filter(({ kind }) => kind === "door").map(({ settings }) => doorNumber(settings));
	const shown = blink(key.kind, telemetry.current);
	const svg = key.notice ?? renderTile(key.kind, shown, key.settings, globalSettings.delayAt, doorTiles);
	if (svg === key.shown || socket.readyState !== WebSocket.OPEN) return;
	key.shown = svg;
	const image = `data:image/svg+xml,${encodeURIComponent(svg)}`;
	socket.send(JSON.stringify({ event: "setImage", context, payload: { image, target: 0 } }));
}

const isControl = (kind: TileKind): kind is ControlKind => (CONTROLS as readonly string[]).includes(kind);

function notify(context: string, key: Key, tile: string, time = NOTICE_TIME): void {
	clearTimeout(key.noticeTimer);
	key.notice = tile;
	draw(context, key);
	key.noticeTimer = setTimeout(() => {
		delete key.notice;
		// Die Taste kann inzwischen verschwunden sein.
		if (keys.get(context) === key) draw(context, key);
	}, time);
}

async function press(context: string, key: Key): Promise<void> {
	// Die Taste „Haltewunsch“ setzt den Wunsch zurück.
	const kind = key.kind === "request" ? "reset" : isControl(key.kind) ? key.kind : undefined;
	if (!kind) return;
	const { current } = telemetry;
	if (kind === "reset" && current.online && current.controls && !current.controls.reset) return notify(context, key, noResetTile());
	const door = doorNumber(key.settings);
	const confirmed = Date.now() < (key.confirm?.until ?? 0) ? key.confirm!.token : undefined;
	delete key.confirm;
	if (confirmed) {
		clearTimeout(key.noticeTimer);
		delete key.notice;
		draw(context, key);
	}
	const held = telemetry.act(kind, key.settings, confirmed);
	key.held = held;
	const { outcome, token } = await held;
	if (outcome === "confirm") {
		key.confirm = { token: token!, until: Date.now() + CONFIRM_TIME };
		notify(context, key, confirmTile(), CONFIRM_TIME);
	}
	if (outcome === "failed") socket.send(JSON.stringify({ event: "showAlert", context }));
	if (outcome === "blocked") notify(context, key, blockedDoorTile(door));
}

/** Lässt los, sobald der Druck gesendet ist, auch wenn die Taste schon vorher oben war. */
function release(key: Key | undefined): void {
	void key?.held?.then((press) => press.release?.());
	delete key?.held;
}

function handle(message: DeckEvent): void {
	const { event, context, action = "" } = message;
	if (event === "didReceiveGlobalSettings") {
		return applySettings((message.payload?.settings ?? {}) as GlobalSettings);
	}
	if (event === "showSettingsInterface") {
		// Kommt vom Zahnrad in der Plugin-Verwaltung von OpenDeck.
		return void showSettings().catch((error) => console.error("Einstellungen lassen sich nicht öffnen:", error));
	}
	if (!context) return;
	if (event === "sendToPlugin") {
		const reply = (answer: object) => {
			const payload = { id: message.payload?.id, answer };
			socket.send(JSON.stringify({ event: "sendToPropertyInspector", action, context, payload }));
		};
		if (message.payload?.request === "switches") {
			// Für die Auswahl an der freien Taste: die Schalter des gefahrenen Busses.
			const { current } = telemetry;
			const switches = current.online ? (current.controls?.switches ?? []) : [];
			const list = switches.map(({ name, actions }) => ({
				name,
				title: switchName(name),
				actions: actions.map((value) => ({ value, title: actionName(value) })),
			}));
			return reply(list.sort((a, b) => a.title.localeCompare(b.title, "de")));
		}
		if (message.payload?.request !== "openWindow") return reply(settingsPage.ask(message.payload ?? {}));
		return void showWindow().then(({ opened }) => reply({ opened }), () => reply({ opened: false }));
	}
	if (event === "keyDown") {
		const key = keys.get(context);
		return void (key && press(context, key));
	}
	if (event === "keyUp") return release(keys.get(context));
	if (event === "willAppear") {
		const kind = action.slice(ACTION_PREFIX.length);
		if (!action.startsWith(ACTION_PREFIX) || !Object.hasOwn(TILES, kind)) return;
		const key: Key = { kind: kind as TileKind, settings: message.payload?.settings ?? {} };
		keys.set(context, key);
		draw(context, key);
	} else if (event === "didReceiveSettings") {
		const key = keys.get(context);
		if (!key) return;
		key.settings = message.payload?.settings ?? {};
		draw(context, key);
	} else if (event === "willDisappear") {
		// Beim Seitenwechsel kommt kein Loslassen mehr.
		release(keys.get(context));
		keys.delete(context);
	} else return;
	updateActivity();
}

socket.on("open", () => {
	const uuid = argument("-pluginUUID");
	socket.send(JSON.stringify({ event: argument("-registerEvent"), uuid }));
	socket.send(JSON.stringify({ event: "getGlobalSettings", context: uuid }));
});
socket.on("message", (data) => {
	try {
		handle(JSON.parse(String(data)) as DeckEvent);
	} catch (error) {
		console.error("Nachricht konnte nicht verarbeitet werden:", error);
	}
});
socket.on("error", (error) => console.error("Verbindung zu OpenDeck:", error.message));
socket.on("close", () => process.exit(0));
