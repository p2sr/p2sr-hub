import { HonoRequest } from "@hono/hono";

export class Logger {
	private static includeTimestamps = true;

	static setIncludeTimestamps(enable: boolean): void {
		Logger.includeTimestamps = enable;
	}

	private static getTimestamp(color: string): string[] {
		if (!Logger.includeTimestamps) {
			return [""];
		}
		return [`[%c${new Date().toISOString()}%c]`, `color: ${color}`, ""];
	}

	static log(text: string): void {
		console.log(...Logger.getTimestamp(""), `I: ${text}`);
	}

	static info(text: string): void {
		Logger.log(text);
	}

	static warn(text: string): void {
		console.warn(...Logger.getTimestamp("yellow"), `W: ${text}`);
	}

	static error(text: string): void {
		console.error(...Logger.getTimestamp("red"), `E: ${text}`);
		console.error(
			`%c${new Error().stack?.split("\n").slice(2).join("\n")}`,
			"color: red"
		);
	}

	static errorHonoContext(text: string, req: HonoRequest): void {
		console.error(
			...Logger.getTimestamp("red"),
			`E(HTTP): ${text}\n${Deno.inspect(req)}\n`
		);
		console.error(
			`%c${new Error().stack?.split("\n").slice(2).join("\n")}`,
			"color: red"
		);
	}
}
