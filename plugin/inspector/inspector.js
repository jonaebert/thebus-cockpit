// Verbindet die Auswahlfelder mit den Einstellungen der Taste und öffnet die zentralen Einstellungen.
// OpenDeck und die Stream-Deck-Software rufen connectElgatoStreamDeckSocket nach dem Laden auf.
function connectElgatoStreamDeckSocket(port, uuid, registerEvent, _info, actionInfo) {
	const key = (typeof actionInfo === "string" ? JSON.parse(actionInfo) : actionInfo) ?? {};
	let settings = key.payload?.settings ?? {};
	const selects = [...document.querySelectorAll("select[name]")];
	// Ein Abschnitt gilt für die Taste mit seinem Namen oder für die in „data-for“ genannten.
	for (const section of document.querySelectorAll("section[id]")) {
		section.hidden = !(section.dataset.for ?? section.id).split(" ").some((name) => key.action?.endsWith(`.${name}`));
	}

	const show = () => {
		for (const field of selects) if (settings[field.name] !== undefined) field.value = String(settings[field.name]);
	};
	const socket = new WebSocket(`ws://127.0.0.1:${port}`);
	const send = (message) => socket.send(JSON.stringify({ action: key.action, context: uuid, ...message }));

	// Fragen an das Plugin, geordnet nach laufender Nummer.
	const waiting = new Map();
	let lastId = 0;
	const ask = (request) =>
		new Promise((resolve, reject) => {
			const id = ++lastId;
			waiting.set(id, resolve);
			setTimeout(() => waiting.delete(id) && reject(new Error("Keine Antwort vom Plugin")), 8000);
			send({ event: "sendToPlugin", payload: { ...request, id } });
		});

	socket.addEventListener("open", () => socket.send(JSON.stringify({ event: registerEvent, uuid })));
	socket.addEventListener("message", ({ data }) => {
		const { event, payload } = JSON.parse(data);
		if (event === "didReceiveSettings") {
			settings = payload.settings ?? {};
			show();
		} else if (event === "sendToPropertyInspector" && waiting.has(payload?.id)) {
			waiting.get(payload.id)(payload.answer);
			waiting.delete(payload.id);
		}
	});
	for (const field of selects) {
		field.addEventListener("change", () => {
			settings = { ...settings, [field.name]: field.value };
			send({ event: "setSettings", payload: settings });
		});
	}

	// Die Einstellungsseite greift über window.opener auf diese Funktionen zu.
	window.theBusSettings = {
		status: () => ask({ request: "status" }),
		save: ask,
	};
	document.querySelector("#open-settings").addEventListener("click", async () => {
		// Unter Linux öffnet das Plugin ein eigenes Fenster. Die Stream-Deck-Software macht das bei
		// window.open selbst, OpenDeck zeigt die Seite damit ersatzweise in der eigenen Oberfläche.
		const { opened } = await ask({ request: "openWindow" }).catch(() => ({}));
		if (!opened) window.open("../settings/settings.html");
	});
	show();
}
