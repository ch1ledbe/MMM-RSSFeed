/* global Module, RSSFeedTicker */

/*
 * MagicMirror² module MMM-RSSFeed
 * All options, their defaults and limits are defined in lib/settings.js.
 */
Module.register("MMM-RSSFeed", {
	defaults: {
		instanceId: "default"
	},

	requiresVersion: "2.22.0",

	getScripts () {
		return [this.file("public/ticker.js")];
	},

	getStyles () {
		return [this.file("public/ticker.css")];
	},

	start () {
		this.root = document.createElement("div");
		if (/^(top|bottom)_(left|center|right)$/.test(this.data.position)) this.root.classList.add("rssfeed-compact");
		this.root.append(this.translate("LOADING"));
		this.ticker = new RSSFeedTicker(this.root);
		this.sendSocketNotification("RSSFEED_START", {
			instanceId: this.config.instanceId,
			config: this.config,
			language: config.language
		});
	},

	getDom () {
		return this.root;
	},

	socketNotificationReceived (notification, payload) {
		if (notification === "RSSFEED_DATA" && payload.instanceId === this.config.instanceId) this.ticker.update(payload);
	},

	suspend () {
		this.ticker.pause();
	},

	resume () {
		this.ticker.resume();
	}
});
