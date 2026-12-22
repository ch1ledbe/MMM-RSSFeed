"use strict";

const crypto = require("node:crypto");
const { fetchFeed } = require("./feed");
const { FIELDS, normalize, httpUrl } = require("./settings");
const i18n = require("./i18n");

const MAX_BODY = 256 * 1024;

const sha = (value) => crypto.createHash("sha256").update(value).digest();

function readJson (req) {
	if (req.body && typeof req.body === "object") return Promise.resolve(req.body);
	return new Promise((resolve, reject) => {
		const chunks = [];
		let size = 0;
		req.on("data", (chunk) => {
			size += chunk.length;
			if (size <= MAX_BODY) chunks.push(chunk);
		});
		req.on("error", reject);
		req.on("end", () => {
			if (size > MAX_BODY) return reject(new Error("TOO_LARGE"));
			try {
				resolve(JSON.parse(Buffer.concat(chunks).toString("utf8")));
			} catch {
				reject(new Error("BAD_JSON"));
			}
		});
	});
}

/**
 * Register the web API of the configuration page.
 * @param {object} app Express app
 * @param {string} base Path prefix, e.g. /MMM-RSSFeed/api
 * @param {object} helper The node helper
 * @param {string} [password] When set, the API asks for it with HTTP basic auth
 */
function registerApi (app, base, helper, password) {
	const guard = (handler) => async (req, res) => {
		res.set("Cache-Control", "no-store");
		if (password) {
			const [, encoded = ""] = (req.get("authorization") ?? "").match(/^Basic (.+)$/i) ?? [];
			const given = Buffer.from(encoded, "base64").toString("utf8").replace(/^[^:]*:/, "");
			if (!crypto.timingSafeEqual(sha(given), sha(password))) {
				res.set("WWW-Authenticate", "Basic realm=\"MMM-RSSFeed\", charset=\"UTF-8\"");
				return res.status(401).json({ error: "UNAUTHORIZED" });
			}
		}
		// Other websites cannot send this header, so they cannot change settings through a visitor's browser.
		if (req.method !== "GET" && !req.get("x-mmm-rssfeed")) return res.status(403).json({ error: "FORBIDDEN" });
		try {
			await handler(req, res);
		} catch (error) {
			const badRequest = ["TOO_LARGE", "BAD_JSON"].includes(error.message);
			if (!badRequest) helper.logError(`Web API: ${error.stack}`);
			res.status(badRequest ? 400 : 500).json({ error: badRequest ? error.message : "INTERNAL" });
		}
	};

	const instance = (handler) => guard((req, res) => {
		const found = helper.instances.get(req.params.id);
		return found ? handler(req, res, found) : res.status(404).json({ error: "UNKNOWN_INSTANCE" });
	});

	app.get(`${base}/info`, guard((req, res) => {
		res.json({ instances: [...helper.instances.keys()], languages: i18n.available(), fields: FIELDS });
	}));

	app.get(`${base}/strings/:language`, guard((req, res) => {
		res.json({ language: i18n.resolveLanguage(req.params.language), strings: i18n.strings(req.params.language) });
	}));

	app.get(`${base}/settings/:id`, instance((req, res, found) => res.json(found.describe())));

	app.put(`${base}/settings/:id`, instance(async (req, res, found) => {
		const { settings, invalidFeeds } = normalize(await readJson(req));
		if (invalidFeeds.length) return res.status(400).json({ error: "INVALID_URL", feeds: invalidFeeds });
		helper.store.set(found.id, settings);
		await found.reload();
		res.json(found.describe());
	}));

	app.delete(`${base}/settings/:id`, instance(async (req, res, found) => {
		helper.store.delete(found.id);
		await found.reload();
		res.json(found.describe());
	}));

	app.post(`${base}/test`, guard(async (req, res) => {
		const url = httpUrl((await readJson(req))?.url);
		if (!url) return res.json({ ok: false, error: "INVALID_URL" });
		try {
			const { title, items } = await fetchFeed(url);
			res.json({ ok: true, title, count: items.length, images: items.filter((item) => item.image).length });
		} catch (error) {
			res.json({ ok: false, error: error.message });
		}
	}));
}

module.exports = { registerApi };
