"use strict";

/*
 * Every option of the module is described here once. The config.js block, the
 * saved web settings and the web API all pass through normalize().
 */

const FIELDS = {
	language: { type: "string", def: "auto", max: 20 },

	// Content
	updateInterval: { type: "int", def: 10, min: 1, max: 1440 }, // minutes
	maxItems: { type: "int", def: 30, min: 1, max: 200 },
	maxItemsPerFeed: { type: "int", def: 10, min: 1, max: 100 },
	maxAgeHours: { type: "int", def: 0, min: 0, max: 8760 }, // 0 = no limit
	order: { type: "enum", def: "date", values: ["date", "mixed", "source"] },
	includeKeywords: { type: "string", def: "", max: 1000 },
	excludeKeywords: { type: "string", def: "", max: 1000 },

	// Appearance
	displayMode: { type: "enum", def: "scroll", values: ["scroll", "rotate"] },
	scrollSpeed: { type: "int", def: 60, min: 10, max: 500 }, // px per second
	rotateInterval: { type: "int", def: 10, min: 2, max: 600 }, // seconds
	fontSize: { type: "int", def: 24, min: 8, max: 120 }, // px
	width: { type: "int", def: 0, min: 0, max: 7680 }, // px, 0 = automatic
	showSource: { type: "bool", def: true },
	showDate: { type: "bool", def: true },
	showDescription: { type: "bool", def: false },
	descriptionLength: { type: "int", def: 150, min: 20, max: 1000 },

	// Pictures
	showImages: { type: "bool", def: true },
	imagePosition: { type: "enum", def: "left", values: ["left", "right", "top", "bottom"] },
	imageWidth: { type: "int", def: 120, min: 16, max: 1920 },
	imageHeight: { type: "int", def: 80, min: 16, max: 1080 },
	imageFit: { type: "enum", def: "cover", values: ["cover", "contain"] },
	imageRadius: { type: "int", def: 4, min: 0, max: 500 },
	imageGrayscale: { type: "bool", def: false }
};

const MAX_FEEDS = 50;

function httpUrl (value) {
	try {
		const url = new URL(String(value).trim());
		return url.protocol === "http:" || url.protocol === "https:" ? url.href : null;
	} catch {
		return null;
	}
}

function clampInt (value, { min, max, def }) {
	const number = typeof value === "string" && value.trim() === "" ? NaN : Math.round(Number(value));
	return Number.isFinite(number) ? Math.min(max, Math.max(min, number)) : def;
}

function normalizeField (value, field) {
	if (value === undefined || value === null) return field.def;
	switch (field.type) {
		case "int": return clampInt(value, field);
		case "bool": return typeof value === "boolean" ? value : field.def;
		case "enum": return field.values.includes(value) ? value : field.def;
		default: return String(value).trim().slice(0, field.max);
	}
}

function normalizeFeed (feed) {
	const raw = typeof feed === "string" ? { url: feed } : feed || {};
	const url = httpUrl(raw.url);
	if (!url) return null;
	return {
		url,
		title: String(raw.title ?? "").trim().slice(0, 100),
		enabled: raw.enabled !== false,
		color: /^#[0-9a-f]{6}$/i.test(raw.color) ? raw.color.toLowerCase() : "",
		maxItems: clampInt(raw.maxItems ?? 0, { min: 0, max: 100, def: 0 }) // 0 = use maxItemsPerFeed
	};
}

/**
 * Turn any input into a complete, valid settings object.
 * @param {object} input Settings from config.js or the web page
 * @returns {{settings: object, invalidFeeds: string[]}} The settings, and the feed URLs that were dropped
 */
function normalize (input) {
	const raw = input && typeof input === "object" ? input : {};
	const settings = {};
	for (const [name, field] of Object.entries(FIELDS)) settings[name] = normalizeField(raw[name], field);

	const invalidFeeds = [];
	settings.feeds = [];
	for (const feed of (Array.isArray(raw.feeds) ? raw.feeds : []).slice(0, MAX_FEEDS)) {
		const clean = normalizeFeed(feed);
		if (clean) settings.feeds.push(clean);
		else invalidFeeds.push(String((typeof feed === "string" ? feed : feed?.url) ?? ""));
	}
	return { settings, invalidFeeds };
}

module.exports = { FIELDS, normalize, httpUrl };
