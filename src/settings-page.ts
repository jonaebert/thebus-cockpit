// Zentrale Einstellungsseite. Fragen der Seite beantwortet ask(). Für das eigene Fenster unter Linux
// liefert das Plugin sie selbst aus: nur auf diesem Rechner, nur auf Anforderung und mit geheimem Pfad.
import { randomBytes } from "node:crypto";
import { readFileSync } from "node:fs";
import { createServer, type IncomingMessage, type Server, type ServerResponse } from "node:http";
import type { AddressInfo } from "node:net";
import { dirname, join } from "node:path";
import { DEFAULT_ADDRESS, parseAddress, type GlobalSettings } from "./address.ts";
import type { Connection, Telemetry } from "./telemetry.ts";

/** Ohne Anfrage der Seite wird sie nach dieser Zeit geschlossen. Tabs im Hintergrund melden sich nur jede Minute. */
const CLOSE_AFTER = 5 * 60_000;
const MAX_BODY = 1000;
const FILE = join(dirname(process.argv[1] ?? "."), "../settings/settings.html");

interface Hooks {
	settings(): GlobalSettings;
	save(changes: GlobalSettings): void;
	onOpenChange(): void;
}

/** Die gezeichnete Karte würde die Diagnose unlesbar lang machen. */
function withoutMap(connection: Connection): object {
	if (!connection.online || connection.navi?.state !== "live") return connection;
	const { state, turn, stop } = connection.navi;
	return { ...connection, navi: { state, turn, stop } };
}

export class SettingsPage {
	#telemetry: Telemetry;
	#hooks: Hooks;
	#server: Server | undefined;
	/** Läuft der Start noch, warten alle Aufrufe auf denselben. */
	#started: Promise<void> | undefined;
	#path = "";
	#timer: NodeJS.Timeout | undefined;

	constructor(telemetry: Telemetry, hooks: Hooks) {
		this.#telemetry = telemetry;
		this.#hooks = hooks;
	}

	get isOpen(): boolean {
		return this.#server !== undefined;
	}

	/** Beantwortet Fragen der Seite. Ungültige Eingaben ergeben `{}`. */
	ask(question: { request?: string; address?: unknown; delayAt?: unknown; reduceMotion?: unknown }): object {
		if (question.request === "status") {
			return {
				address: this.#telemetry.address,
				defaultAddress: DEFAULT_ADDRESS,
				delayAt: this.#hooks.settings().delayAt ?? "now",
				reduceMotion: this.#hooks.settings().reduceMotion === true,
				connection: withoutMap(this.#telemetry.current),
				raw: {
					...this.#telemetry.raw,
					...(this.#telemetry.lastAction && { lastAction: this.#telemetry.lastAction }),
				},
			};
		}
		if (question.request === "saveDelayAt") {
			const { delayAt } = question;
			if (delayAt !== "now" && delayAt !== "arrival") return {};
			this.#hooks.save({ delayAt });
			return { delayAt };
		}
		if (question.request === "saveReduceMotion") {
			const { reduceMotion } = question;
			if (typeof reduceMotion !== "boolean") return {};
			this.#hooks.save({ reduceMotion });
			return { reduceMotion };
		}
		const address = question.request === "saveAddress" ? parseAddress(question.address) : undefined;
		if (address === undefined) return {};
		this.#hooks.save({ address: address === DEFAULT_ADDRESS ? "" : address });
		return { address };
	}

	/** Startet die Seite, falls nötig, und gibt ihre Adresse zurück. */
	async open(): Promise<string> {
		this.#started ??= this.#start();
		await this.#started;
		this.#keepOpen();
		return `http://${this.#host()}${this.#path}`;
	}

	async #start(): Promise<void> {
		const server = createServer((request, response) => {
			this.#answer(request, response).catch(() => response.writeHead(400).end());
		});
		this.#path = `/${randomBytes(16).toString("hex")}/`;
		try {
			await new Promise<void>((resolve, reject) => {
				server.once("error", reject);
				server.listen(0, "127.0.0.1", resolve);
			});
		} catch (error) {
			this.#started = undefined;
			throw error;
		}
		this.#server = server;
		this.#hooks.onOpenChange();
	}

	#host(): string {
		return `127.0.0.1:${(this.#server?.address() as AddressInfo | null)?.port}`;
	}

	#keepOpen(): void {
		clearTimeout(this.#timer);
		this.#timer = setTimeout(() => {
			this.#server?.close();
			this.#server?.closeAllConnections();
			this.#server = undefined;
			this.#started = undefined;
			this.#hooks.onOpenChange();
		}, CLOSE_AFTER);
	}

	async #answer(request: IncomingMessage, response: ServerResponse): Promise<void> {
		const { method, url = "", headers } = request;
		// Host-Prüfung gegen fremde Webseiten, die auf diesen Rechner umleiten.
		if (headers.host !== this.#host() || !url.startsWith(this.#path)) return void response.writeHead(404).end();
		this.#keepOpen();
		const route = `${method} ${url.slice(this.#path.length)}`;
		if (route === "GET ") {
			response.writeHead(200, {
				"Content-Type": "text/html; charset=utf-8",
				"Cache-Control": "no-store",
				"Referrer-Policy": "no-referrer",
				"Content-Security-Policy": "default-src 'none'; style-src 'unsafe-inline'; script-src 'unsafe-inline'; connect-src 'self'; frame-ancestors 'none'",
			});
			response.end(readFileSync(FILE));
		} else if (route === "GET status") {
			this.#json(response, 200, this.ask({ request: "status" }));
		} else if (route === "POST save") {
			let body = "";
			for await (const chunk of request) {
				body += chunk;
				if (body.length > MAX_BODY) return this.#json(response, 413, {});
			}
			this.#json(response, 200, this.ask(JSON.parse(body) as object));
		} else response.writeHead(404).end();
	}

	#json(response: ServerResponse, status: number, data: unknown): void {
		response.writeHead(status, { "Content-Type": "application/json", "Cache-Control": "no-store" });
		response.end(JSON.stringify(data));
	}
}
