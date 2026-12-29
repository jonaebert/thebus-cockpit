import assert from "node:assert/strict";
import { spawn } from "node:child_process";
import { once } from "node:events";
import { createServer } from "node:http";
import type { AddressInfo } from "node:net";
import { test } from "node:test";
import { fileURLToPath } from "node:url";
import { Resvg } from "@resvg/resvg-js";
import { WebSocketServer, type WebSocket } from "ws";
import { pickVehicle } from "../src/bus.ts";
import { readControls, select, type ControlKind, type DialMove } from "../src/controls.ts";
import { renderStrip } from "../src/dials.ts";

const button = (Name: string, State: string, Actions: string[], States: string[] = []) => ({ Name, State, Actions, States });
const lights = (State: string) =>
	button("Light Switch", State, ["LightSwitchDown", "LightSwitchUp"], ["Off", "Parking Lights", "Headlights", "Rear Fog Light"]);
const wiper = (State: string) => button("Wiper", State, ["WiperDown", "WiperUp"], ["Fast", "On", "Interval", "Off"]);
const read = (raw: object) => readControls(pickVehicle({ Speed: 0, ...raw }))!;
const events = (raw: object, kind: ControlKind, dial: DialMove) => select(read(raw), kind, { dial })?.events;

test("Regler: Wischer und Licht bleiben am Anschlag stehen", () => {
	const at = (state: string, dial: DialMove) => events({ Buttons: [wiper(state)] }, "wiper", dial);
	assert.deepEqual([at("Off", "cw"), at("Off", "ccw"), at("Off", "press")], [["WiperUp"], [], []]);
	assert.deepEqual([at("Fast", "cw"), at("Fast", "ccw")], [[], ["WiperDown"]]);
	assert.deepEqual(at("On", "press"), ["WiperDown", "WiperDown"]);
	const light = (state: string, dial: DialMove) => events({ Buttons: [lights(state)] }, "headlight", dial);
	assert.deepEqual([light("Off", "ccw"), light("Off", "cw")], [[], ["LightSwitchUp"]]);
	// Hinter dem Abblendlicht liegt der Nebel, dorthin dreht der Regler nicht.
	assert.deepEqual([light("Headlights", "cw"), light("Rear Fog Light", "cw")], [[], []]);
	assert.deepEqual(light("Rear Fog Light", "ccw"), ["LightSwitchDown"]);
});

test("Touchstreifen: jedes Bild ist ein gültiges SVG von 200 × 100", () => {
	const controls = read({ Buttons: [lights("Headlights"), wiper("On")] });
	const trip = { delay: 135, stop: "Braunschweig Hauptbahnhof (ZOB)", atStop: false, departure: 1, untilDeparture: 1, legProgress: 0.5, destination: "Ende", stopsLeft: 1, stopsTotal: 2 };
	const online = { online: true, clock: 0, trip, controls, bus: { speed: 38, limit: 50 } } as const;
	const images = [
		...(["headlight", "wiper", "temperature"] as const).map((kind) => renderStrip(kind, online)),
		...["stop", "speed", "navi"].map((view) => renderStrip("dash", online, { view })),
		renderStrip("dash", { online: false }),
	];
	for (const svg of images) {
		const image = new Resvg(svg);
		assert.deepEqual([image.width, image.height], [200, 100]);
	}
});

test("Regler am Plugin: drehen, drücken, blättern und Temperatur-Taste nur Anzeige", { timeout: 30_000 }, async (t) => {
	const vehicle = {
		Speed: 0,
		Buttons: [button("Air Condition Temperature", "220", ["AirconditionPlus", "AirconditionMinus"]), button("AC", "Off", ["ToggleAirCondition"])],
	};
	const commands: string[] = [];
	const game = createServer((request, response) => {
		if (request.url!.includes("/sendevent")) commands.push(request.url!.replace("/vehicles/Bus_1/", ""));
		const answers: Record<string, unknown> = { "/world": {}, "/player": { CurrentVehicle: "Bus_1" }, "/vehicles/Current": vehicle };
		response.end(JSON.stringify(answers[request.url!] ?? {}));
	});
	game.listen(0, "127.0.0.1");
	await once(game, "listening");
	const deck = new WebSocketServer({ port: 0, host: "127.0.0.1" });
	await once(deck, "listening");
	const plugin = spawn(
		"node",
		["bin/plugin.js", "-port", String((deck.address() as AddressInfo).port), "-pluginUUID", "x", "-registerEvent", "registerPlugin", "-info", "{}"],
		{ cwd: fileURLToPath(new URL("../build/de.jonaebert.thebus.sdPlugin", import.meta.url)), stdio: "inherit" },
	);
	t.after(() => {
		plugin.kill();
		deck.close();
		game.close();
	});

	const strips = new Map<string, string>();
	const images = new Map<string, string>();
	let savedView: string | undefined;
	const [socket] = (await once(deck, "connection")) as [WebSocket];
	socket.on("message", (data) => {
		const message = JSON.parse(String(data));
		if (message.event === "setFeedback") strips.set(message.context, message.payload.canvas);
		if (message.event === "setImage") images.set(message.context, message.payload.image);
		if (message.event === "setSettings") savedView = message.payload.view;
	});
	const send = (event: string, context: string, kind: string, payload: object = {}) =>
		socket.send(JSON.stringify({ event, context, action: `de.jonaebert.thebus.${kind}`, payload }));
	const until = async (done: () => boolean, message: string) => {
		for (const end = Date.now() + 8000; !done(); await new Promise((r) => setTimeout(r, 30))) assert.ok(Date.now() < end, message);
	};
	socket.send(JSON.stringify({ event: "didReceiveGlobalSettings", payload: { settings: { address: `127.0.0.1:${(game.address() as AddressInfo).port}` } } }));

	const controls = readControls(vehicle)!;
	send("willAppear", "key", "temperature", { controller: "Keypad" });
	send("willAppear", "dial", "temperature", { controller: "Encoder" });
	await until(() => strips.get("dial") === renderStrip("temperature", { online: true, controls }), "Der Streifen zeigt die Temperatur nicht");
	assert.ok(!images.has("dial"), "ein Regler bekommt kein Tastenbild");

	// Die Taste sendet nichts, solange der Regler belegt ist.
	send("keyDown", "key", "temperature");
	send("keyUp", "key", "temperature");
	send("dialRotate", "dial", "temperature", { ticks: 2 });
	await until(() => commands.length === 4, "Zwei Rasten ergeben nicht zwei Schritte");
	await new Promise((r) => setTimeout(r, 500));
	const step = (event: string) => [`sendeventpress?event=${event}`, `sendeventrelease?event=${event}`];
	assert.deepEqual(commands, [...step("AirconditionPlus"), ...step("AirconditionPlus")]);
	send("dialRotate", "dial", "temperature", { ticks: -1 });
	await until(() => commands.length === 6, "Linksdrehen wirkt nicht");
	send("dialDown", "dial", "temperature");
	await until(() => commands.length === 8, "Drücken schaltet die Klimaanlage nicht");
	assert.deepEqual(commands.slice(4), [...step("AirconditionMinus"), ...step("ToggleAirCondition")]);

	// Ohne Regler bedient die Taste wieder.
	send("willDisappear", "dial", "temperature");
	send("keyDown", "key", "temperature");
	send("keyUp", "key", "temperature");
	await until(() => commands.length === 10, "Die Taste bedient nicht wieder");

	send("willAppear", "dash", "dash", { controller: "Encoder" });
	send("dialRotate", "dash", "dash", { ticks: -1 });
	await until(() => savedView === "speed", "Linksdrehen blättert nicht");
	send("touchTap", "dash", "dash");
	await until(() => savedView === "stop", "Antippen blättert nicht");
});
