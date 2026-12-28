// Verbindet die Auswahlfelder mit den Einstellungen der Taste.
// OpenDeck und die Stream-Deck-Software rufen diese Funktion nach dem Laden auf.
function connectElgatoStreamDeckSocket(port, uuid, registerEvent, _info, actionInfo) {
	const parsed = typeof actionInfo === "string" ? JSON.parse(actionInfo) : actionInfo;
	let settings = parsed?.payload?.settings ?? {};
	const fields = [...document.querySelectorAll("select[name]")];
	const show = () => {
		for (const field of fields) if (settings[field.name] !== undefined) field.value = String(settings[field.name]);
	};

	const socket = new WebSocket(`ws://127.0.0.1:${port}`);
	socket.addEventListener("open", () => socket.send(JSON.stringify({ event: registerEvent, uuid })));
	socket.addEventListener("message", ({ data }) => {
		const message = JSON.parse(data);
		if (message.event !== "didReceiveSettings") return;
		settings = message.payload.settings ?? {};
		show();
	});
	for (const field of fields) {
		field.addEventListener("change", () => {
			settings = { ...settings, [field.name]: field.value };
			socket.send(JSON.stringify({ event: "setSettings", context: uuid, payload: settings }));
		});
	}
	show();
}
