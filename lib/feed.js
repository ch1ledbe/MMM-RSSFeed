"use strict";

const { XMLParser } = require("fast-xml-parser");
const { decode } = require("html-entities");
const { httpUrl } = require("./settings");

const TIMEOUT = 15000;
const MAX_BYTES = 10 * 1024 * 1024;
const MAX_TEXT = 1000;

// Entities are decoded by us, so a feed cannot define its own expanding ones.
const parser = new XMLParser({
	ignoreAttributes: false,
	attributeNamePrefix: "@",
	parseTagValue: false,
	parseAttributeValue: false,
	processEntities: false
});

const ZONES = { CET: "+0100", CEST: "+0200", EET: "+0200", EEST: "+0300", BST: "+0100", WET: "+0000", WEST: "+0100", IST: "+0530", JST: "+0900", AEST: "+1000", AEDT: "+1100" };

const list = (value) => (value === undefined || value === null ? [] : Array.isArray(value) ? value : [value]);

/** Text of a node, whatever shape the XML parser gave it. */
function raw (node) {
	if (node === undefined || node === null) return "";
	if (Array.isArray(node)) return raw(node[0]);
	if (typeof node !== "object") return String(node);
	return Object.entries(node)
		.filter(([key]) => !key.startsWith("@"))
		.map(([, value]) => list(value).map(raw).join(" "))
		.join(" ");
}

function plainText (html) {
	const text = html
		.replace(/<(script|style)\b[\s\S]*?<\/\1\s*>/gi, " ")
		.replace(/<!--[\s\S]*?-->/g, " ")
		.replace(/<\/?(p|br|div|li|ul|ol|h\d|tr|td|figure|figcaption|blockquote)\b[^>]*>/gi, " ")
		.replace(/<\/?[a-z][^>]*>/gi, "");
	return decode(text).replace(/\s+/g, " ").trim().slice(0, MAX_TEXT);
}

const text = (node) => plainText(decode(raw(node)));

function parseDate (value) {
	const source = value.trim().replace(/\b([A-Z]{3,4})$/, (zone) => ZONES[zone] ?? zone);
	const time = Date.parse(source);
	return Number.isNaN(time) ? null : time;
}

function resolveUrl (value, base) {
	const candidate = decode(String(value ?? "")).trim();
	if (!candidate) return null;
	try {
		return httpUrl(new URL(candidate, base).href);
	} catch {
		return null;
	}
}

function link (item) {
	const links = list(item.link);
	const atom = links.find((entry) => entry?.["@href"] && (entry["@rel"] ?? "alternate") === "alternate");
	return atom?.["@href"] ?? raw(links.find((entry) => typeof entry !== "object" || entry["#text"]));
}

/** Best picture of an entry: media tags, enclosures, then the first real <img> in the text. */
function image (item, base) {
	const groups = list(item["media:group"]);
	const media = [item, ...groups].flatMap((node) => list(node["media:content"]));
	const isImage = (type, url) => (type ? /^image/i.test(type) : /\.(jpe?g|png|webp|gif|avif)(\?|$)/i.test(url ?? ""));

	const contents = media
		.filter((node) => isImage(node["@medium"] ?? node["@type"], node["@url"]))
		.sort((a, b) => (Number(b["@width"]) || 0) - (Number(a["@width"]) || 0));
	const thumbnails = [item, ...groups, ...media]
		.filter((node) => typeof node === "object")
		.flatMap((node) => list(node["media:thumbnail"]))
		.sort((a, b) => (Number(b["@width"]) || 0) - (Number(a["@width"]) || 0));
	const enclosures = [
		...list(item.enclosure).filter((node) => isImage(node["@type"], node["@url"])),
		...list(item.link).filter((node) => node?.["@rel"] === "enclosure" && isImage(node["@type"], node["@href"]))
	];
	const candidates = [
		...[...contents, ...thumbnails, ...enclosures].map((node) => node["@url"] ?? node["@href"]),
		list(item["itunes:image"])[0]?.["@href"],
		item.image && (raw(item.image?.url) || (typeof item.image === "string" ? item.image : ""))
	];

	for (const node of [item["content:encoded"], item.content, item.description, item.summary]) {
		for (const [tag] of decode(raw(node)).matchAll(/<img\b[^>]*>/gi)) {
			// 1x1 pictures are tracking pixels
			if (/\b(width|height)\s*=\s*["']?[01](px)?\b/i.test(tag)) continue;
			candidates.push(tag.match(/\bsrc\s*=\s*(?:"([^"]+)"|'([^']+)')/i)?.slice(1).find(Boolean));
		}
	}

	for (const candidate of candidates) {
		const url = resolveUrl(candidate, base);
		if (url) return url;
	}
	return null;
}

/**
 * Parse RSS 2.0, RSS 1.0 (RDF) or Atom.
 * @param {string} xml The document
 * @param {string} feedUrl Address of the feed, used to resolve relative links
 * @returns {{title: string, items: object[]}} The feed
 */
function parseFeed (xml, feedUrl) {
	const doc = parser.parse(xml);
	const rss = doc.rss?.channel;
	const rdf = doc["rdf:RDF"];
	const atom = doc.feed;
	if (rss === undefined && !rdf && atom === undefined) throw new Error("NOT_A_FEED");

	const channel = list(rss ?? rdf?.channel ?? atom)[0] || {};
	const entries = list(rdf ? rdf.item : atom !== undefined ? channel.entry : channel.item);

	const items = entries.filter((item) => item && typeof item === "object").map((item) => {
		const url = resolveUrl(link(item), feedUrl);
		const description = text(item.description ?? item.summary ?? item["media:group"]?.["media:description"] ?? item["content:encoded"] ?? item.content);
		return {
			title: text(item.title) || description.slice(0, 120),
			description,
			url,
			date: parseDate(raw(item.pubDate ?? item["dc:date"] ?? item.published ?? item.updated)),
			image: image(item, url ?? feedUrl)
		};
	}).filter((item) => item.title);

	return { title: text(channel.title), items };
}

function decodeBody (bytes, contentType) {
	const head = new TextDecoder("latin1").decode(bytes.subarray(0, 200));
	const hasBom = bytes[0] === 0xef && bytes[1] === 0xbb && bytes[2] === 0xbf;
	const charset = hasBom
		? "utf-8"
		: contentType?.match(/charset\s*=\s*["']?([\w-]+)/i)?.[1] ?? head.match(/<\?xml[^>]*encoding\s*=\s*["']([\w-]+)/i)?.[1] ?? "utf-8";
	try {
		return new TextDecoder(charset).decode(bytes);
	} catch {
		return new TextDecoder().decode(bytes);
	}
}

async function readLimited (response) {
	const chunks = [];
	let size = 0;
	for await (const chunk of response.body ?? []) {
		size += chunk.length;
		if (size > MAX_BYTES) throw new Error("TOO_LARGE");
		chunks.push(chunk);
	}
	return Buffer.concat(chunks);
}

/**
 * Download and parse a feed. Rejects with an Error whose message is a short
 * code (HTTP_404, TIMEOUT, UNREACHABLE, TOO_LARGE, NOT_A_FEED).
 * @param {string} url Address of the feed
 * @returns {Promise<{title: string, items: object[]}>} The feed
 */
async function fetchFeed (url) {
	let bytes, response;
	try {
		response = await fetch(url, {
			signal: AbortSignal.timeout(TIMEOUT),
			headers: {
				"User-Agent": "Mozilla/5.0 (compatible; MagicMirror MMM-RSSFeed/1.0)",
				Accept: "application/rss+xml, application/atom+xml, application/xml, text/xml;q=0.9, */*;q=0.5"
			}
		});
		if (!response.ok) {
			await response.body?.cancel();
			throw new Error(`HTTP_${response.status}`);
		}
		bytes = await readLimited(response);
	} catch (error) {
		if (/^(HTTP_\d+|TOO_LARGE)$/.test(error.message)) throw error;
		throw new Error(error.name === "TimeoutError" ? "TIMEOUT" : "UNREACHABLE", { cause: error });
	}
	try {
		return parseFeed(decodeBody(bytes, response.headers.get("content-type")), response.url || url);
	} catch (error) {
		throw new Error("NOT_A_FEED", { cause: error });
	}
}

module.exports = { fetchFeed, parseFeed, decodeBody };
