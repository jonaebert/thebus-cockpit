// Verbindet die Felder in plugin/inspector/inspector.html mit den Einstellungen.
// OpenDeck und die Stream-Deck-Software rufen connectElgatoStreamDeckSocket nach dem Laden auf.
import { DEFAULT_ADDRESS, parseAddress } from "./address.ts";

globalThis.connectElgatoStreamDeckSocket = (port, uuid, registerEvent, _info, actionInfo) => {
	const key = (typeof actionInfo === "string" ? JSON.parse(actionInfo) : actionInfo) ?? {};
	let settings = key.payload?.settings ?? {};
	let globalSettings = {};
	let editing = false;

	const selects = [...document.querySelectorAll("select[name]")];
	const address = document.querySelector("#address");
	const error = document.querySelector("#address-error");
	address.placeholder = DEFAULT_ADDRESS;
	document.querySelector("#delay").hidden = !key.action?.endsWith(".delay");

	const show = () => {
		for (const field of selects) if (settings[field.name] !== undefined) field.value = String(settings[field.name]);
	};
	const socket = new WebSocket(`ws://127.0.0.1:${port}`);
	const send = (message) => socket.send(JSON.stringify({ context: uuid, ...message }));

	socket.addEventListener("open", () => {
		socket.send(JSON.stringify({ event: registerEvent, uuid }));
		send({ event: "getGlobalSettings" });
	});
	socket.addEventListener("message", ({ data }) => {
		const { event, payload } = JSON.parse(data);
		if (event === "didReceiveSettings") {
			settings = payload.settings ?? {};
			show();
		} else if (event === "didReceiveGlobalSettings") {
			globalSettings = payload.settings ?? {};
			// Eine Eingabe, die gerade läuft, nicht überschreiben.
			if (!editing) address.value = globalSettings.address ?? "";
		}
	});

	for (const field of selects) {
		field.addEventListener("change", () => {
			settings = { ...settings, [field.name]: field.value };
			send({ event: "setSettings", payload: settings });
		});
	}
	address.addEventListener("input", () => (editing = true));
	address.addEventListener("change", () => {
		const parsed = parseAddress(address.value);
		error.hidden = parsed !== undefined;
		address.setAttribute("aria-invalid", String(parsed === undefined));
		if (parsed === undefined) return;
		editing = false;
		// Die Standardadresse bleibt leer gespeichert, das Feld zeigt sie dann als Platzhalter.
		const value = parsed === DEFAULT_ADDRESS ? "" : parsed;
		address.value = value;
		globalSettings = { ...globalSettings, address: value };
		send({ event: "setGlobalSettings", payload: globalSettings });
	});
	show();
};
