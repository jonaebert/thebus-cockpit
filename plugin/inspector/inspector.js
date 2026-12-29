// Verbindet die Auswahlfelder mit den Einstellungen der Taste und öffnet die zentralen Einstellungen.
// OpenDeck und die Stream-Deck-Software rufen connectElgatoStreamDeckSocket nach dem Laden auf.
function connectElgatoStreamDeckSocket(port, uuid, registerEvent, _info, actionInfo) {
	const key = (typeof actionInfo === "string" ? JSON.parse(actionInfo) : actionInfo) ?? {};
	let settings = key.payload?.settings ?? {};
	const fields = [...document.querySelectorAll("select[name], input[name]")];
	/** Schalter des Busses, sobald das Plugin sie genannt hat. */
	let switches = [];
	// Ein Abschnitt gilt für die Taste mit seinem Namen oder für die in „data-for“ genannten.
	for (const section of document.querySelectorAll("section[id]")) {
		// „data-dial“ gilt nur am Drehregler, alles andere nur an der Taste.
		const fits = ("dial" in section.dataset) === (key.payload?.controller === "Encoder");
		section.hidden = !fits || !(section.dataset.for ?? section.id).split(" ").some((name) => key.action?.endsWith(`.${name}`));
	}

	const option = (value, text) => new Option(text, value);
	/** Die Auswahl der freien Taste hängt vom Bus und vom gewählten Schalter ab. */
	const listSwitches = () => {
		const chosen = settings.button ?? "";
		const names = switches.map(({ name }) => name);
		// Ohne Liste (Spiel nicht verbunden, noch keine Antwort) lässt sich nicht sagen, ob er fehlt.
		const absent = switches.length ? `${chosen} (nicht in diesem Bus)` : chosen;
		const missing = chosen && !names.includes(chosen) ? [option(chosen, absent)] : [];
		document.querySelector('[name="button"]').replaceChildren(option("", "Bitte wählen"), ...missing, ...switches.map(({ name, title }) => option(name, title)));
		const actions = switches.find(({ name }) => name === chosen)?.actions ?? (settings.action ? [{ value: settings.action, title: settings.action }] : []);
		// Zwei Aktionen mit demselben deutschen Wort bleiben am englischen Namen unterscheidbar.
		const twice = (title) => actions.filter((action) => action.title === title).length > 1;
		const both = actions.length === 2 ? [option("both", "Beide im Wechsel")] : [];
		document.querySelector('[name="action"]').replaceChildren(...actions.map(({ value, title }) => option(value, twice(title) ? `${title} (${value})` : title)), ...both);
	};
	const fill = (chosen) => {
		for (const field of chosen) if (settings[field.name] !== undefined) field.value = String(settings[field.name]);
	};
	const show = () => {
		listSwitches();
		fill(fields);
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

	/** Direkt nach dem Start kennt das Plugin den Bus noch nicht, deshalb mehrmals fragen. */
	const loadSwitches = async (tries) => {
		switches = await ask({ request: "switches" }).catch(() => []);
		// Nur die Auswahl auffrischen: Eine Beschriftung, die gerade getippt wird, bleibt stehen.
		listSwitches();
		fill(fields.filter((field) => field.tagName === "SELECT"));
		if (!switches.length && tries > 1) setTimeout(() => loadSwitches(tries - 1), 1500);
	};
	socket.addEventListener("open", () => {
		socket.send(JSON.stringify({ event: registerEvent, uuid }));
		if (key.action?.endsWith(".custom")) loadSwitches(8);
	});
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
	for (const field of fields) {
		field.addEventListener("change", () => {
			settings = { ...settings, [field.name]: field.value };
			// Ein anderer Schalter hat andere Aktionen.
			if (field.name === "button") {
				settings.action = switches.find(({ name }) => name === field.value)?.actions[0]?.value ?? "";
				show();
			}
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
