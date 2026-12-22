"use strict";

const test = require("node:test");
const assert = require("node:assert/strict");
const fs = require("node:fs");
const os = require("node:os");
const path = require("node:path");
const { FIELDS, normalize } = require("../lib/settings");
const { selectItems } = require("../lib/select");
const { Store } = require("../lib/store");
const { Instance } = require("../lib/instance");
const i18n = require("../lib/i18n");

const HOUR = 3600000;
const now = Date.UTC(2026, 11, 22);
const item = (title, age, extra = {}) => ({ title, description: "", url: null, image: "https://e.org/i.jpg", date: now - age * HOUR, ...extra });
const A = "https://a.org/";
const B = "https://b.org/";
const feeds = new Map([
	[A, { title: "A", items: [item("a3", 3), item("a1", 1), item("a5", 5)] }],
	[B, { title: "B", items: [item("b2", 2), item("b4", 4), item("A1", 9)] }]
]);
const select = (options) => selectItems(normalize({ feeds: [A, B], ...options }).settings, feeds, now);
const titles = (options) => select(options).map((entry) => entry.title);

test("settings are completed, clamped and cleaned", () => {
	const { settings, invalidFeeds } = normalize({ imageWidth: 99999, imageHeight: "50", imagePosition: "middle", showImages: "no", fontSize: "", feeds: [A, { url: "file:///etc/passwd" }, { url: B, color: "red" }] });
	assert.equal(settings.imageWidth, 1920);
	assert.equal(settings.imageHeight, 50);
	assert.equal(settings.imagePosition, "left");
	assert.equal(settings.showImages, true);
	assert.equal(settings.fontSize, 24);
	assert.deepEqual(settings.feeds.map((feed) => [feed.url, feed.color]), [[A, ""], [B, ""]]);
	assert.deepEqual(invalidFeeds, ["file:///etc/passwd"]);
	assert.deepEqual(normalize(settings).settings, settings);
});

test("order, limits and duplicates", () => {
	assert.deepEqual(titles(), ["a1", "b2", "a3", "b4", "a5"]);
	assert.deepEqual(titles({ order: "mixed" }), ["a1", "b2", "a3", "b4", "a5"]);
	assert.deepEqual(titles({ order: "source", maxItems: 3 }), ["a1", "a3", "b2"]);
	assert.deepEqual(titles({ maxItemsPerFeed: 1 }), ["a1", "b2"]);
	assert.deepEqual(titles({ feeds: [{ url: A, maxItems: 2 }, { url: B, enabled: false }] }), ["a1", "a3"]);
});

test("filters", () => {
	assert.deepEqual(titles({ includeKeywords: "A, zzz" }), ["a1", "a3", "a5"]);
	assert.deepEqual(titles({ excludeKeywords: "a" }), ["b2", "b4"]);
	assert.deepEqual(titles({ maxAgeHours: 2 }), ["a1", "b2"]);
	assert.equal(select({ showImages: false })[0].image, null);
});

test("saved settings survive a restart, damaged files are kept", (context) => {
	const directory = fs.mkdtempSync(path.join(os.tmpdir(), "rssfeed-"));
	context.after(() => fs.rmSync(directory, { recursive: true }));
	const file = path.join(directory, ".data", "settings.json");
	new Store(file).set("default", { fontSize: 30 });
	const store = new Store(file);
	assert.deepEqual(store.get("default"), { fontSize: 30 });
	store.delete("default");
	assert.equal(new Store(file).get("default"), undefined);
	fs.writeFileSync(file, "{oops");
	assert.ok(new Store(file).loadError);
	assert.ok(fs.existsSync(`${file}.broken`));
});

test("saved settings win over config.js, language follows the mirror", () => {
	const saved = new Map();
	const instance = new Instance("default", { store: saved, publish () {}, logError () {} });
	instance.configure({ fontSize: 40 }, "de-AT");
	assert.equal(instance.payload().settings.fontSize, 40);
	assert.equal(instance.payload().message, "Noch keine Feeds eingerichtet");
	saved.set("default", { fontSize: 20, language: "fr" });
	instance.applySettings();
	assert.equal(instance.payload().settings.fontSize, 20);
	assert.equal(instance.payload().message, "Aucun flux configuré");
});

test("every language is complete", () => {
	const reference = i18n.strings("en");
	const directory = path.join(__dirname, "..", "translations");
	for (const file of fs.readdirSync(directory)) {
		const texts = JSON.parse(fs.readFileSync(path.join(directory, file), "utf8"));
		assert.deepEqual(Object.keys(texts).sort(), Object.keys(reference).sort(), file);
		for (const [key, value] of Object.entries(texts)) {
			assert.deepEqual((value.match(/\{\w+\}/g) ?? []).sort(), (reference[key].match(/\{\w+\}/g) ?? []).sort(), `${file} ${key}`);
		}
	}
});

test("every option and choice has a text", () => {
	const texts = i18n.strings("en");
	const html = fs.readFileSync(path.join(__dirname, "..", "public", "index.html"), "utf8");
	const script = fs.readFileSync(path.join(__dirname, "..", "public", "admin.js"), "utf8");
	const used = [
		...Object.entries(FIELDS).flatMap(([name, field]) => [name, ...(field.values ?? []).map((value) => `${name}_${value}`)]),
		...[...html.matchAll(/data-i18n[\w-]*="(\w+)"/g)].map((match) => match[1]),
		...[...script.matchAll(/\bt\("([A-Z_]+)"/g)].map((match) => match[1])
	];
	for (const key of used) assert.ok(key in texts, key);
	for (const name of Object.keys(FIELDS)) assert.match(script, new RegExp(`name: "${name}"`), `${name} is missing on the page`);
});
