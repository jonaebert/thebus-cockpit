// Eigenes Fenster für die zentralen Einstellungen unter Linux, siehe
// plugin/settings/window.py. Die Stream-Deck-Software öffnet Fenster aus den Tasteneinstellungen selbst.
import { spawn, type ChildProcess } from "node:child_process";
import { dirname, join } from "node:path";

const SCRIPT = join(dirname(process.argv[1] ?? "."), "../settings/window.py");
let current: ChildProcess | undefined;

/** Öffnet das Fenster. Ergibt `false`, wenn das auf diesem Rechner nicht geht. */
export function openWindow(url: string): Promise<boolean> {
	if (process.platform !== "linux") return Promise.resolve(false);
	// Ein schon offenes Fenster könnte verdeckt sein, ein neues erscheint sicher im Vordergrund.
	current?.kill();
	const child = spawn("python3", [SCRIPT], { stdio: ["pipe", "pipe", "inherit"] });
	current = child;
	child.stdin.on("error", () => {});
	// Der Kanal bleibt offen: Reißt er ab, weil das Plugin endet, schließt sich das Fenster.
	child.stdin.write(`${url}\n`);
	return new Promise((resolve) => {
		child.stdout.once("data", () => resolve(true));
		child.once("error", () => resolve(false));
		child.once("exit", () => {
			// Von einem neueren Fenster abgelöst: Dann ist kein Browser nötig.
			resolve(current !== child);
			if (current === child) current = undefined;
		});
	});
}
