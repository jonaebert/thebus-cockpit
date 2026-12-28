// Startet das gebaute Plugin so, wie OpenDeck es tut, und spielt ihm ein simuliertes The Bus vor.
import assert from "node:assert/strict";
import { spawn } from "node:child_process";
import { once } from "node:events";
import { createServer } from "node:http";
import type { AddressInfo } from "node:net";
import { chmodSync, existsSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { test } from "node:test";
import { fileURLToPath } from "node:url";
import { WebSocketServer, type WebSocket } from "ws";
import { navigate, Roadmap, type RawRoute } from "../src/navi.ts";
import { blockedDoorTile, noResetTile, renderTile, type TileKind, type TileSettings } from "../src/tiles.ts";
import type { Trip } from "../src/trip.ts";

const FOLDER = fileURLToPath(new URL("../build/de.jonaebert.thebus.sdPlugin", import.meta.url));

test("Version: vier Stellen für Elgato, drei für OpenDeck", () => {
	const version = (file: string) => (JSON.parse(readFileSync(join(FOLDER, file), "utf8")) as { Version: string }).Version;
	assert.match(version("manifest.json"), /^\d+\.\d+\.\d+\.0$/);
	assert.equal(`${version("manifest.linux.json")}.0`, version("manifest.json"));
});

test("Plugin zeigt Daten, reagiert auf Einstellungen und verbindet sich neu", { timeout: 40_000 }, async (t) => {
	let requests = 0;
	let roadmapRequests = 0;
	const time = (minute: string) => `2026-05-04T08:${minute}:00`;
	const stops = [["Anfang", "00", 52.5], ["Ende", "02", 52.51]].map(([StopName, m, lat]) => ({
		StopName, ArrivalTime: time(m as string), DepartureTime: time(m as string), GeoLocation: [lat, 13.4],
	}));
	const answers: Record<string, unknown> = {
		"/world": { DateTime: "2026-05-04T08:03:15", Levelname: "Nord" },
		"/player": { GeoLocation: [52.505, 13.4] },
		"/mission": { Stops: stops, NextStopIndex: 1 },
		"/vehicles/Current": { VehicleModel: "Citywide LF", Speed: 38.4, AllowedSpeed: 50, AllLamps: { TachoStopRequest: 1 }, Buttons: [] },
		"/routelaneids": { Paths: [{ PathLanes: [0] }] },
	};
	const lanes = { type: "FeatureCollection", features: [{ geometry: { type: "LineString", coordinates: [[13.4, 52.5], [13.4, 52.511]] } }] };
	const asked = new Set<string>();
	const commands: string[] = [];
	const game = createServer((request, response) => {
		requests++;
		if (request.url === "/GeoJsonRoadmap") roadmapRequests++;
		asked.add(request.url!);
		if (request.url!.includes("/sendevent")) commands.push(request.url!);
		// Das überzählige Komma schickt das Spiel wirklich so.
		if (request.url === "/GeoJsonRoadmap") return void response.end(JSON.stringify(lanes).replace("{", "{,"));
		response.end(`\uFEFF${JSON.stringify(answers[request.url!])}`);
	});
	const startGame = async () => {
		game.listen(37337, "127.0.0.1");
		await once(game, "listening");
	};
	const stopGame = async () => {
		game.close();
		game.closeAllConnections();
		await once(game, "close");
	};
	await startGame();

	// Stellvertreter für das Einstellungsfenster: legt die übergebene Adresse in einer Datei ab.
	const fake = mkdtempSync(join(tmpdir(), "thebus-"));
	t.after(() => rmSync(fake, { recursive: true }));
	const fakePython = (script: string) => {
		writeFileSync(join(fake, "python3"), `#!/bin/sh\n${script}\n`);
		chmodSync(join(fake, "python3"), 0o755);
	};
	const windowUrl = join(fake, "url");
	fakePython(`read url; echo "$url" >> "${windowUrl}"; echo offen; exec cat > /dev/null`);

	const deck = new WebSocketServer({ port: 0, host: "127.0.0.1" });
	await once(deck, "listening");
	const plugin = spawn(
		"node",
		["bin/plugin.js", "-port", String((deck.address() as AddressInfo).port), "-pluginUUID", "de.jonaebert.thebus.sdPlugin", "-registerEvent", "registerPlugin", "-info", "{}"],
		{ cwd: FOLDER, stdio: "inherit", env: { ...process.env, PATH: `${fake}:${process.env.PATH}` } },
	);
	t.after(() => {
		plugin.kill();
		deck.close();
		game.close();
	});

	const images = new Map<string, string>();
	let sent = 0;
	let socket!: WebSocket;
	let askedFor: string | undefined;
	const openedUrls: string[] = [];
	let saved: unknown;
	const toInspector: unknown[] = [];
	const alerts: string[] = [];
	const registered = new Promise<Record<string, unknown>>((resolve) =>
		deck.on("connection", (connection) => {
			socket = connection;
			connection.on("message", (data) => {
				const message = JSON.parse(String(data));
				if (message.event === "sendToPropertyInspector") return void toInspector.push(message);
				if (message.event === "showAlert") return void alerts.push(message.context);
				if (message.event === "openUrl") return void openedUrls.push(message.payload.url);
				if (message.event === "setGlobalSettings") return void (saved = message);
				if (message.event === "getGlobalSettings") return void (askedFor = message.context);
				if (message.event !== "setImage") return resolve(message);
				sent++;
				images.set(message.context, decodeURIComponent(message.payload.image.replace("data:image/svg+xml,", "")));
			});
		}),
	);
	const crashed = once(plugin, "exit").then(([code]) => assert.fail(`Plugin beendet sich beim Start mit Code ${code}`));
	crashed.catch(() => {});
	assert.deepEqual(await Promise.race([registered, crashed]), { event: "registerPlugin", uuid: "de.jonaebert.thebus.sdPlugin" });

	const send = (event: string, kind: TileKind, settings: TileSettings = {}) =>
		socket.send(JSON.stringify({ event, action: `de.jonaebert.thebus.${kind}`, context: kind, device: "d", payload: { settings, controller: "Keypad" } }));
	const shows = async (kind: TileKind, expected: string, limit = 8000) => {
		const end = Date.now() + limit;
		while (images.get(kind) !== expected) {
			assert.ok(Date.now() < end, `Taste „${kind}“ zeigt nicht das erwartete Bild`);
			await new Promise((r) => setTimeout(r, 50));
		}
	};

	const trip: Trip = {
		delay: 135, stop: "Ende", atStop: false, departure: 28920, untilDeparture: -75,
		legProgress: 0.5, destination: "Ende", stopsLeft: 1, stopsTotal: 2,
	};
	const driving = { online: true, clock: 28995, trip } as const;
	send("willAppear", "delay");
	await shows("delay", renderTile("delay", driving));
	for (const kind of ["stop", "departure", "clock", "destination"] as const) {
		send("willAppear", kind);
		await shows(kind, renderTile(kind, driving));
	}

	send("didReceiveSettings", "delay", { tolerance: "180", format: "minutes" });
	await shows("delay", renderTile("delay", driving, { tolerance: 180, format: "minutes" }));

	assert.ok(!asked.has("/routelaneids"), "ohne Navi-Taste keine Kartenabfrage");
	send("willAppear", "navi");
	const roadmap = new Roadmap(lanes);
	const position = answers["/player"] as { GeoLocation: [number, number] };
	const map = navigate(roadmap, roadmap.line(answers["/routelaneids"] as RawRoute), position.GeoLocation, [52.51, 13.4]);
	assert.equal(map.state, "live");
	await shows("navi", renderTile("navi", { ...driving, navi: map }));

	assert.ok(!asked.has("/vehicles/Current"), "ohne Tempo oder Haltewunsch keine Fahrzeugabfrage");
	const bus = { speed: 38.4, limit: 50, stopRequest: "stop" } as const;
	for (const kind of ["speed", "request"] as const) {
		send("willAppear", kind);
		await shows(kind, renderTile(kind, { ...driving, bus, controls: { doors: [] } }));
	}

	// Ohne Schalter zum Zurücksetzen sagt die Taste das und sendet nichts.
	send("keyDown", "request");
	await shows("request", noResetTile());
	await shows("request", renderTile("request", { ...driving, bus, controls: { doors: [] } }));
	assert.equal(commands.length, 0);
	assert.deepEqual(alerts, []);

	// Bedientaste: zeigt den Zustand, sendet genau eine Aktion an den gefahrenen Bus und folgt dem Spiel.
	const vehicle = answers["/vehicles/Current"] as Record<string, unknown>;
	Object.assign(vehicle, { FixingBrake: "true", Buttons: [{ Name: "ParkingBrake", State: "Primary", Actions: ["FixingBrake"] }] });
	(answers["/player"] as Record<string, unknown>).CurrentVehicle = "BP_Bus_C_1";
	answers["/vehicles/BP_Bus_C_1/sendevent?event=FixingBrake"] = {};
	const brake = (on: boolean) => ({ ...driving, controls: { doors: [], parkbrake: { on, events: ["FixingBrake"] } } });
	send("willAppear", "parkbrake");
	await shows("parkbrake", renderTile("parkbrake", brake(true)));
	vehicle.FixingBrake = "false";
	send("keyDown", "parkbrake");
	await shows("parkbrake", renderTile("parkbrake", brake(false)));
	const pressed = async (count: number) => {
		for (const end = Date.now() + 8000; commands.length < count; await new Promise((r) => setTimeout(r, 20))) {
			assert.ok(Date.now() < end, "Kein Befehl gesendet");
		}
		await new Promise((r) => setTimeout(r, 300));
		assert.equal(commands.length, count, "genau ein Befehl je Tastendruck");
	};
	await pressed(1);
	assert.equal(commands[0], "/vehicles/BP_Bus_C_1/sendevent?event=FixingBrake");
	assert.deepEqual(alerts, []);
	send("willAppear", "warning");
	await shows("warning", renderTile("warning", { ...driving, controls: { doors: [] } }));
	send("keyDown", "warning");
	for (const end = Date.now() + 8000; !alerts.length; await new Promise((r) => setTimeout(r, 20))) {
		assert.ok(Date.now() < end, "Ohne passende Aktion fehlt der Hinweis");
	}
	assert.deepEqual(alerts, ["warning"]);
	// Ein eingeschalteter Warnblinker wechselt zwischen hell und dunkel.
	vehicle.WarningLights = "true";
	for (const dim of [false, true, false]) await shows("warning", renderTile("warning", { ...driving, controls: { doors: [], warning: { on: true, dim, events: [] } } }));
	// Und zwar gleichmäßig: Keine Phase fällt aus oder ist doppelt so lang.
	const changes: number[] = [];
	for (let last = images.get("warning"); changes.length < 9; await new Promise((r) => setTimeout(r, 10))) {
		if (images.get("warning") === last) continue;
		last = images.get("warning");
		changes.push(Date.now());
	}
	const phases = changes.slice(1).map((time, i) => time - changes[i]!);
	assert.ok(phases.every((time) => time > 200 && time < 600), `ungleichmäßiger Takt: ${phases.join(", ")} ms`);
	vehicle.WarningLights = "false";
	await shows("warning", renderTile("warning", { ...driving, controls: { doors: [], warning: { on: false, events: [] } } }));
	// „Action Failed“ kommt auch bei Aktionen, die gewirkt haben, und löst deshalb keinen Hinweis aus.
	answers["/vehicles/BP_Bus_C_1/sendevent?event=FixingBrake"] = "Action Failed";
	vehicle.FixingBrake = "true";
	send("keyDown", "parkbrake");
	await shows("parkbrake", renderTile("parkbrake", brake(true)));
	await pressed(2);
	assert.deepEqual(alerts, ["warning"]);
	// Der Türtaster im MAN wird gedrückt und wieder losgelassen.
	vehicle.Buttons = [{ Name: "Door 1", State: "Off", Actions: ["DoorFrontOpenCloseButton"] }];
	const calls = ["sendeventpress", "sendeventrelease"].map((call) => `/vehicles/BP_Bus_C_1/${call}?event=DoorFrontOpenCloseButton`);
	for (const call of calls) answers[call] = "Success";
	send("willAppear", "door");
	send("keyDown", "door");
	await pressed(4);
	assert.deepEqual(commands.slice(2), calls);
	// Ohne Kennung des Busses wird nichts gesendet, die Taste warnt.
	delete (answers["/player"] as Record<string, unknown>).CurrentVehicle;
	const warned = alerts.length;
	send("keyDown", "door");
	for (const end = Date.now() + 8000; alerts.length === warned; await new Promise((r) => setTimeout(r, 20))) {
		assert.ok(Date.now() < end, "Ohne Buskennung fehlt der Hinweis");
	}
	assert.equal(commands.length, 4);
	(answers["/player"] as Record<string, unknown>).CurrentVehicle = "BP_Bus_C_1";
	send("keyDown", "door");
	await pressed(6);
	// Ohne Freigabe und Haltestellenbremse wird trotzdem gesendet, und die Taste sagt, was fehlt.
	vehicle.Buttons = [
		{ Name: "Door 1", State: "Off", Actions: ["DoorFrontOpenCloseButton"] },
		{ Name: "DoorClearance", State: "Primary", Actions: ["ToggleDoorClearance"] },
		{ Name: "Bus Stop Brake", State: "Primary", Actions: ["BusStopBrakeOn", "BusStopBrakeOff"] },
	];
	vehicle.Doors = [{ Name: "Door Front", Open: "false" }];
	send("keyDown", "door");
	await shows("door", blockedDoorTile(1));
	await pressed(8);
	// Ein Taster wie beim Kneeling bleibt gedrückt, solange die Taste gedrückt ist.
	vehicle.Buttons = [{ Name: "Kneeling", State: "Primary", Actions: ["KneelDown", "KneelUp", "None"] }];
	const kneel = ["sendeventpress", "sendeventrelease"].map((call) => `/vehicles/BP_Bus_C_1/${call}?event=KneelDown`);
	for (const call of kneel) answers[call] = "Success";
	send("willAppear", "kneel", { kneel: "down" });
	send("keyDown", "kneel");
	await pressed(9);
	send("keyUp", "kneel");
	await pressed(10);
	assert.deepEqual(commands.slice(8), kneel);
	// Verschwindet die Taste, während sie gedrückt ist, wird trotzdem losgelassen.
	send("keyDown", "kneel");
	send("willDisappear", "kneel");
	await pressed(12);
	assert.deepEqual(commands.slice(10), kneel);
	// Die Rampentaste fährt beim nächsten Druck in die andere Richtung.
	vehicle.Buttons = [{ Name: "WheelchairRamp", State: "Primary", Actions: ["ElectricRampIn", "ElectricRampOut", "None"] }];
	const ramp = ["ElectricRampOut", "ElectricRampIn"].flatMap((event) =>
		["sendeventpress", "sendeventrelease"].map((call) => `/vehicles/BP_Bus_C_1/${call}?event=${event}`),
	);
	for (const call of ramp) answers[call] = "Success";
	send("willAppear", "ramp");
	for (const count of [14, 16]) {
		send("keyDown", "ramp");
		send("keyUp", "ramp");
		await pressed(count);
	}
	assert.deepEqual(commands.slice(12), ramp);
	send("willDisappear", "ramp");
	send("willDisappear", "door");
	send("willDisappear", "parkbrake");
	send("willDisappear", "warning");

	// Eine andere Stadt braucht ein neues Straßennetz, eine Fahrt abseits der Route nicht.
	assert.equal(roadmapRequests, 1);
	const { GeoLocation } = position;
	position.GeoLocation = [52.505, 13.45];
	const beside = images.get("navi");
	const changed = async () => {
		const end = Date.now() + 8000;
		while (images.get("navi") === beside) {
			assert.ok(Date.now() < end, "Navi reagiert nicht auf die neue Position");
			await new Promise((r) => setTimeout(r, 50));
		}
	};
	await changed();
	await new Promise((r) => setTimeout(r, 1200));
	assert.equal(roadmapRequests, 1);
	position.GeoLocation = GeoLocation;
	(answers["/world"] as { Levelname: string }).Levelname = "Süd";
	await shows("navi", renderTile("navi", { ...driving, navi: map }));
	assert.equal(roadmapRequests, 2);
	await shows("delay", renderTile("delay", driving, { tolerance: 180, format: "minutes" }));
	await shows("stop", renderTile("stop", driving));
	await shows("departure", renderTile("departure", driving));
	await shows("destination", renderTile("destination", driving));

	const before = sent;
	await new Promise((r) => setTimeout(r, 2200));
	assert.equal(sent, before, "unveränderte Tasten werden nicht neu gesendet");

	await stopGame();
	await shows("delay", renderTile("delay", { online: false }));
	await startGame();
	await shows("clock", renderTile("clock", driving));

	assert.equal(askedFor, "de.jonaebert.thebus.sdPlugin", "fragt beim Start nach der gespeicherten Adresse");
	const otherGame = createServer((request, response) => {
		response.end(JSON.stringify(request.url === "/world" ? { DateTime: "2026-05-04T21:45:30" } : {}));
	});
	otherGame.listen(0, "127.0.0.1");
	await once(otherGame, "listening");
	t.after(() => otherGame.close());
	const setAddress = (address: string) =>
		socket.send(JSON.stringify({ event: "didReceiveGlobalSettings", payload: { settings: { address } } }));
	setAddress(`127.0.0.1:${(otherGame.address() as AddressInfo).port}`);
	await shows("clock", renderTile("clock", { online: true, clock: 78330 }));
	await shows("delay", renderTile("delay", { online: true }));
	setAddress("");
	await shows("clock", renderTile("clock", driving));

	for (const kind of ["delay", "stop", "departure", "clock", "destination", "navi", "speed", "request"] as const) send("willDisappear", kind);
	await new Promise((r) => setTimeout(r, 500));
	const quiet = requests;
	await new Promise((r) => setTimeout(r, 2200));
	assert.equal(requests, quiet, "ohne sichtbare Taste wird das Spiel nicht abgefragt");

	send("willAppear", "clock");
	await shows("clock", renderTile("clock", driving));
	// Ein doppelter Klick darf keine zweite oder unfertige Seite öffnen.
	for (let i = 0; i < 2; i++) socket.send(JSON.stringify({ event: "showSettingsInterface" }));
	const until = async (done: () => boolean, message: string) => {
		const end = Date.now() + 8000;
		while (!done()) {
			assert.ok(Date.now() < end, message);
			await new Promise((r) => setTimeout(r, 20));
		}
	};
	const windows = () => (existsSync(windowUrl) ? readFileSync(windowUrl, "utf8").trim().split("\n") : []);
	const ask = (payload: object) =>
		socket.send(JSON.stringify({ event: "sendToPlugin", action: "de.jonaebert.thebus.clock", context: "clock", payload }));
	const answered = async (id: number, answer: object) => {
		await until(() => toInspector.length > 0, "Das Plugin antwortet den Tasteneinstellungen nicht");
		assert.deepEqual(toInspector.splice(0), [
			{ event: "sendToPropertyInspector", action: "de.jonaebert.thebus.clock", context: "clock", payload: { id, answer } },
		]);
	};
	// Das eigene Fenster gibt es nur unter Linux, sonst übernimmt die Stream-Deck-Software.
	const ownWindow = process.platform === "linux";
	if (ownWindow) {
		await until(() => windows().length > 0 && windows().at(-1) !== "", "Das Einstellungsfenster wird nicht geöffnet");
		await new Promise((r) => setTimeout(r, 300));
		assert.equal(new Set(windows()).size, 1);
		assert.deepEqual(openedUrls, [], "mit eigenem Fenster kein Browser");
	}
	ask({ id: 6, request: "openWindow" });
	await answered(6, { opened: ownWindow });
	fakePython("exit 1");
	socket.send(JSON.stringify({ event: "showSettingsInterface" }));
	await until(() => openedUrls.length > 0, "Ohne Fenster öffnet sich nicht der Browser");
	const openedUrl = openedUrls[0]!;
	if (ownWindow) assert.equal(openedUrl, windows()[0]);
	const save = (request: object) => fetch(`${openedUrl}save`, { method: "POST", body: JSON.stringify(request) });
	const post = (address: string) => save({ request: "saveAddress", address });
	assert.match(await (await fetch(openedUrl)).text(), /Telemetrie-Adresse/);
	type Status = { connection: { trip: Trip }; raw: { vehicle?: unknown } };
	let status!: Status;
	// Nur die Uhr ist sichtbar. Für die Diagnose kommen die Fahrzeugdaten trotzdem dazu.
	for (const end = Date.now() + 8000; !status?.raw.vehicle; await new Promise((r) => setTimeout(r, 100))) {
		assert.ok(Date.now() < end, "Der Diagnose fehlen die Fahrzeugdaten");
		status = (await (await fetch(`${openedUrl}status`)).json()) as Status;
	}
	assert.equal(status.connection.trip.delay, 135);
	const lastAction = { control: "ramp", events: ["ElectricRampIn"], answers: Array(2).fill('200 "Success"') };
	const { vehicle: _, ...rest } = status.raw;
	assert.deepEqual(rest, { world: answers["/world"], player: answers["/player"], mission: answers["/mission"], lastAction });
	assert.equal((await fetch(new URL("/status", openedUrl))).status, 404, "ohne geheimen Pfad kein Zugriff");
	assert.deepEqual(await (await post("kaputt!")).json(), {});
	assert.equal(saved, undefined);
	assert.deepEqual(await (await save({ request: "saveDelayAt", delayAt: "irgendwann" })).json(), {});
	assert.equal(saved, undefined);
	send("willAppear", "delay");
	await shows("delay", renderTile("delay", driving));
	assert.deepEqual(await (await save({ request: "saveDelayAt", delayAt: "arrival" })).json(), { delayAt: "arrival" });
	await until(() => images.get("delay") !== renderTile("delay", driving), "Die Taste wechselt nicht zur Ankunft");
	assert.deepEqual(saved, { event: "setGlobalSettings", context: "de.jonaebert.thebus.sdPlugin", payload: { address: "", delayAt: "arrival" } });
	await save({ request: "saveDelayAt", delayAt: "now" });
	await shows("delay", renderTile("delay", driving));
	assert.deepEqual(await (await save({ request: "saveReduceMotion", reduceMotion: "ja" })).json(), {});
	assert.deepEqual(await (await save({ request: "saveReduceMotion", reduceMotion: true })).json(), { reduceMotion: true });
	const other = `127.0.0.1:${(otherGame.address() as AddressInfo).port}`;
	assert.deepEqual(await (await post(other)).json(), { address: other });
	await shows("clock", renderTile("clock", { online: true, clock: 78330 }));
	assert.deepEqual(saved, { event: "setGlobalSettings", context: "de.jonaebert.thebus.sdPlugin", payload: { address: other, delayAt: "now", reduceMotion: true } });

	ask({ id: 7, request: "saveAddress", address: "" });
	await shows("clock", renderTile("clock", driving));
	await answered(7, { address: "127.0.0.1:37337" });

	const exit = once(plugin, "exit");
	socket.close();
	const [code] = await exit;
	assert.equal(code, 0, "beendet sich zusammen mit OpenDeck");
});
