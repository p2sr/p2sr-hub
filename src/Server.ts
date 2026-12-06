import { contentType } from "@std/media-types";
import { HonoWrapper } from "./HonoWrapper.ts";
import { Logger } from "./Logger.ts";
import { isDevMode } from "./Utils/Meta.ts";
import { walk } from "./Utils/Walk.ts";
import { createHash } from "node:crypto";

const PORT = isDevMode() ? 8080 : 80;
const STATIC_CACHE_SEC = isDevMode() ? 0 : 3600; // 1 hour

const app = new HonoWrapper();

const redirects = JSON.parse(Deno.readTextFileSync("./static/redirects.json"));
for (const redirect of redirects) {
	for (const path of redirect.path) {
		app.get(`/${path}`, (c) => {
			Logger.log(
				`Redirecting to: ${redirect.dest} with status: ${redirect.type}`
			);
			return c.redirect(redirect.dest, redirect.type);
		});
	}
}

function serveHTML(text: string, runtime: boolean): string {
	// replace templates
	if (!runtime) {
		// {{TEMPLATE}}
		for (
			let i = text.indexOf("{{TEMPLATE ");
			i !== -1;
			i = text.indexOf("{{TEMPLATE ", i + 1)
		) {
			const end = text.indexOf("}}", i);
			if (end === -1) break;
			const templatePath = text.slice(i + 11, end).trim();
			let templateContent = "Unknown template";
			try {
				templateContent = Deno.readTextFileSync(
					`./templates/${templatePath}`
				);
			} catch (e) {
				if (e instanceof Deno.errors.NotFound) {
					console.error(`Template not found: ${templatePath}`);
				} else {
					throw e;
				}
			}
			const indent =
				text.slice(0, i).split("\n").pop()?.match(/^\s*/)?.[0] || "";
			const indentedTemplateContent = templateContent.split("\n").map((
				line
			) => indent + line).join("\n");
			const nextLineIndex = text.indexOf("\n", end + 2);
			if (nextLineIndex !== -1) {
				text = text.slice(0, nextLineIndex) + "\n" +
					indentedTemplateContent + text.slice(nextLineIndex);
			} else {
				text += "\n" + indentedTemplateContent;
			}
		}
	}
	const subst_vars_page = new Map<string, string>();
	subst_vars_page.set("TITLE", "Portal 2 Speedrun Hub");
	subst_vars_page.set(
		"DESCRIPTION",
		"The community hub for Portal 2 Speedrunning. Find resources, leaderboards, guides, and more!"
	);
	subst_vars_page.set(
		"REDIRECT_LIST_HTML",
		// deno-lint-ignore no-explicit-any
		redirects.map((e: any) => {
			return `<li><a href="${e.dest}">${e.path.join(", ")}</a></li>`;
		}).join("\n")
	);
	const subst_vars_rt = new Map<string, string>();

	if (!runtime) {
		// {{SETSUBST}}
		for (
			let i = text.indexOf("{{SETSUBST ");
			i !== -1;
			i = text.indexOf("{{SETSUBST ", i + 1)
		) {
			const end = text.indexOf("}}", i);
			if (end === -1) break;
			const varStr = text.slice(i + 11, end).trim();
			const varName = varStr.split(" ")[0];
			const varValue = varStr.slice(varName.length + 1);
			subst_vars_page.set(varName, varValue);
		}
	}
	// {{SUBST}}
	for (
		let i = text.indexOf("{{SUBST ");
		i !== -1;
		i = text.indexOf("{{SUBST ", i + 1)
	) {
		const end = text.indexOf("}}", i);
		if (end === -1) break;
		const varName = text.slice(i + 8, end).trim();
		let varValue = `Unknown variable: ${varName}`;
		if (varName.startsWith("RT_")) {
			// runtime substitution
			if (runtime) {
				varValue = subst_vars_rt.get(varName) || varValue;
			} else {
				continue;
			}
		} else {
			varValue = subst_vars_page.get(varName) || varValue;
		}
		text = text.slice(0, i) + varValue + text.slice(end + 2);
	}
	return text;
}

{
	walk("./static", (filePath, isDir) => {
		let path = filePath;
		if (isDir) {
			path += "/index.html";
			try {
				Deno.lstatSync(filePath + "/index.html");
			} catch (e) {
				if (e instanceof Deno.errors.NotFound) {
					return;
				}
				throw e;
			}
		}
		const mime = contentType(path.slice(path.lastIndexOf(".") + 1)) ||
			"application/octet-stream";
		const data = Deno.readFileSync(path);
		const textInitial = new TextDecoder().decode(data);
		let text = textInitial;
		if (mime.startsWith("application/json")) {
			// json minify
			text = JSON.stringify(JSON.parse(text), null, 0);
		}
		if (mime.startsWith("text/html")) {
			text = serveHTML(text, false);
		}

		const requestPath = filePath.slice("./static".length) +
			(isDir ? "/" : "");
		if (text !== textInitial) {
			const etag = createHash("sha256").update(text).digest("hex");
			app.get(requestPath, (c) => {
				return c.body(text, 200, {
					"Content-Type": mime,
					"Cache-Control": `max-age=${STATIC_CACHE_SEC}`,
					"Access-Control-Allow-Origin": "*",
					"ETag": etag
				});
			});
		} else {
			const etag = createHash("sha256").update(data).digest("hex");
			app.get(requestPath, (c) => {
				return c.body(data, 200, {
					"Content-Type": mime,
					"Cache-Control": `max-age=${STATIC_CACHE_SEC}`,
					"Access-Control-Allow-Origin": "*",
					"ETag": etag
				});
			});
		}
		if (isDir) {
			app.get(requestPath.slice(0, -1), (c) => {
				return c.redirect(requestPath, 301);
			});
		}

		return;
	});
}

try {
	const html = Deno.readTextFileSync("./static/404.html");
	const htmlProcessed = serveHTML(html, false);
	app.get("*", (c) => {
		return c.body(htmlProcessed, 404, {
			"Content-Type": "text/html",
			"Cache-Control": `max-age=${STATIC_CACHE_SEC}`,
			"Access-Control-Allow-Origin": "*"
		});
	});
} catch (e) {
	if (e instanceof Deno.errors.NotFound) {
		app.get("*", (c) => {
			return c.text("404 Not Found", 404, {
				"Cache-Control": `max-age=${STATIC_CACHE_SEC}`,
				"Access-Control-Allow-Origin": "*"
			});
		});
	} else {
		throw e;
	}
}

Deno.serve({ port: PORT }, app.getApp().fetch);
