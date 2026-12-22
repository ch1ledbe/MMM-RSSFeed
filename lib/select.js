"use strict";

const keywords = (value) => value.toLowerCase().split(",").map((word) => word.trim()).filter(Boolean);

const newestFirst = (a, b) => (b.date ?? 0) - (a.date ?? 0);

function shorten (value, length) {
	if (value.length <= length) return value;
	return `${value.slice(0, length).replace(/\s+\S*$/, "")}…`;
}

/** Take one item from each feed in turn, so no feed is crowded out. */
function roundRobin (groups) {
	const result = [];
	const longest = Math.max(0, ...groups.map((group) => group.length));
	for (let index = 0; index < longest; index++) {
		for (const group of groups) if (group[index]) result.push(group[index]);
	}
	return result;
}

/**
 * Filter, de-duplicate, order and limit the items of all feeds.
 * @param {object} settings Normalized settings
 * @param {Map<string, {title: string, items: object[]}>} feeds Loaded feeds by URL
 * @param {number} now Current time in ms
 * @returns {object[]} What the ticker shows
 */
function selectItems (settings, feeds, now = Date.now()) {
	const include = keywords(settings.includeKeywords);
	const exclude = keywords(settings.excludeKeywords);
	const oldest = settings.maxAgeHours ? now - settings.maxAgeHours * 3600000 : null;
	const seen = new Set();

	const groups = settings.feeds.filter((feed) => feed.enabled && feeds.has(feed.url)).map((feed) => {
		const loaded = feeds.get(feed.url);
		return [...loaded.items]
			.sort(newestFirst)
			.filter((item) => {
				const haystack = `${item.title} ${item.description}`.toLowerCase();
				if (include.length && !include.some((word) => haystack.includes(word))) return false;
				if (exclude.some((word) => haystack.includes(word))) return false;
				if (oldest !== null && item.date !== null && item.date < oldest) return false;
				const keys = [item.title.toLowerCase(), item.url].filter(Boolean);
				if (keys.some((key) => seen.has(key))) return false;
				keys.forEach((key) => seen.add(key));
				return true;
			})
			.slice(0, feed.maxItems || settings.maxItemsPerFeed)
			.map((item) => ({
				title: item.title,
				description: settings.showDescription && item.description !== item.title ? shorten(item.description, settings.descriptionLength) : "",
				date: item.date === null ? null : Math.min(item.date, now),
				image: settings.showImages ? item.image : null,
				source: feed.title || loaded.title,
				color: feed.color
			}));
	});

	if (settings.order === "date") return groups.flat().sort(newestFirst).slice(0, settings.maxItems);
	const mixed = roundRobin(groups).slice(0, settings.maxItems);
	if (settings.order === "mixed") return mixed;
	const kept = new Set(mixed);
	return groups.flat().filter((item) => kept.has(item));
}

module.exports = { selectItems };
