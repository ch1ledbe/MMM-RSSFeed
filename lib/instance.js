"use strict";

const { fetchFeed } = require("./feed");
const { normalize } = require("./settings");
const { selectItems } = require("./select");
const i18n = require("./i18n");

/** One ticker on the mirror: its settings, its loaded feeds and its refresh timer. */
class Instance {
	/**
	 * @param {string} id Value of instanceId in config.js
	 * @param {object} helper Provides store, publish(id, payload) and logError(message)
	 */
	constructor (id, helper) {
		this.id = id;
		this.helper = helper;
		this.config = {};
		this.mirrorLanguage = "en";
		this.feeds = new Map(); // url -> { title, items }
		this.status = new Map(); // url -> { ok, error, count, checked }
		this.run = 0;
		this.revision = 0; // changes when somebody edits the settings
		this.loading = true;
		this.applySettings();
	}

	configure (config, language) {
		this.config = config ?? {};
		this.mirrorLanguage = language || "en";
		this.applySettings();
	}

	applySettings () {
		const { settings, invalidFeeds } = normalize(this.helper.store.get(this.id) ?? this.config);
		for (const url of invalidFeeds) this.helper.logError(`Ignoring invalid feed address "${url}" (${this.id})`);
		this.settings = settings;
	}

	enabledUrls () {
		return [...new Set(this.settings.feeds.filter((feed) => feed.enabled).map((feed) => feed.url))];
	}

	/** Apply changed settings right away; only go online if a feed is not loaded yet. */
	async reload () {
		this.applySettings();
		this.revision++;
		if (this.enabledUrls().some((url) => !this.feeds.has(url))) {
			this.loading = true;
			this.publish();
			await this.refresh(true);
		} else {
			this.publish();
			this.schedule();
		}
	}

	schedule () {
		clearTimeout(this.timer);
		this.timer = setTimeout(() => this.refresh(), this.settings.updateInterval * 60000);
	}

	/** @param {boolean} [edited] The settings changed: show the result at once instead of after the current pass */
	async refresh (edited = false) {
		clearTimeout(this.timer);
		const run = ++this.run;
		const urls = this.enabledUrls();
		const results = await Promise.all(urls.map(async (url) => {
			try {
				return { url, feed: await fetchFeed(url) };
			} catch (error) {
				return { url, error: error.message };
			}
		}));
		// A newer refresh (settings saved meanwhile) replaces this one.
		if (run !== this.run) return;

		const wanted = this.enabledUrls();
		for (const url of this.feeds.keys()) if (!wanted.includes(url)) this.feeds.delete(url);
		this.status.clear();
		for (const { url, feed, error } of results) {
			if (feed) this.feeds.set(url, feed); // on failure the previous news stay
			else this.helper.logError(`${url}: ${error}`);
			this.status.set(url, { ok: !error, error, count: feed?.items.length ?? 0, checked: Date.now() });
		}
		this.loading = false;
		if (edited) this.revision++;
		this.publish();
		this.schedule();
	}

	stop () {
		clearTimeout(this.timer);
		this.run++;
	}

	/** Everything the ticker needs to draw itself. */
	payload () {
		const { feeds, ...display } = this.settings;
		const items = selectItems(this.settings, this.feeds);
		const language = this.settings.language === "auto" ? this.mirrorLanguage : this.settings.language;
		const texts = i18n.strings(language);
		const enabled = feeds.filter((feed) => feed.enabled);

		let message = null;
		if (!enabled.length) message = texts.NO_FEEDS;
		else if (!items.length && this.loading) message = texts.LOADING_NEWS;
		else if (!items.length) message = this.feeds.size ? texts.NO_NEWS : texts.FEEDS_FAILED;

		return { instanceId: this.id, revision: this.revision, settings: display, items, message, locale: language };
	}

	publish () {
		this.helper.publish(this.payload());
	}

	describe () {
		return {
			settings: this.settings,
			saved: this.helper.store.get(this.id) !== undefined,
			status: Object.fromEntries(this.status),
			ticker: this.payload()
		};
	}
}

module.exports = { Instance };
