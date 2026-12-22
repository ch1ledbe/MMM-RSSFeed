"use strict";

const path = require("node:path");
const NodeHelper = require("node_helper");
const Log = require("logger");
const { Store } = require("./lib/store");
const { Instance } = require("./lib/instance");
const { registerApi } = require("./lib/api");

const VALID_ID = /^[a-z0-9][\w-]{0,39}$/i;

module.exports = NodeHelper.create({
	start () {
		// The folder starts with a dot so that MagicMirror's web server does not hand it out.
		this.store = new Store(path.join(__dirname, ".data", "settings.json"));
		if (this.store.loadError) this.logError(`Saved settings are unreadable and were moved aside: ${this.store.loadError.message}`);
		this.instances = new Map();

		const { language, modules = [] } = global.config ?? {};
		for (const entry of modules) {
			if (entry.module === this.name && !entry.disabled) this.addInstance(entry.config?.instanceId, entry.config, language);
		}

		registerApi(this.expressApp, `/${this.name}/api`, this, process.env.MMM_RSSFEED_PASSWORD);
		Log.info(`${this.name}: configuration page at /${this.name}/`);
	},

	stop () {
		for (const instance of this.instances.values()) instance.stop();
	},

	addInstance (id = "default", config, language) {
		if (!VALID_ID.test(id)) {
			this.logError(`Invalid instanceId "${id}": use letters, digits, - and _`);
			return null;
		}
		if (this.instances.has(id)) {
			this.logError(`instanceId "${id}" is used more than once; these tickers will look the same`);
			return this.instances.get(id);
		}
		const instance = new Instance(id, this);
		instance.configure(config, language);
		this.instances.set(id, instance);
		instance.refresh();
		return instance;
	},

	socketNotificationReceived (notification, payload) {
		if (notification !== "RSSFEED_START") return;
		// Normally known from config.js already; older MagicMirror versions do not expose it here.
		const instance = this.instances.get(payload.instanceId) ?? this.addInstance(payload.instanceId, payload.config, payload.language);
		instance?.publish();
	},

	publish (payload) {
		this.sendSocketNotification("RSSFEED_DATA", payload);
	},

	logError (message) {
		Log.error(`${this.name}: ${message}`);
	}
});
