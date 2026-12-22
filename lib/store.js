"use strict";

const fs = require("node:fs");
const path = require("node:path");

/** Settings saved by the web page: one JSON file, keyed by instance id. */
class Store {
	constructor (file) {
		this.file = file;
		this.data = new Map();
		if (!fs.existsSync(file)) return;
		try {
			this.data = new Map(Object.entries(JSON.parse(fs.readFileSync(file, "utf8"))));
		} catch (error) {
			// Keep the damaged file so nothing is lost when the next save replaces it.
			fs.renameSync(file, `${file}.broken`);
			this.loadError = error;
		}
	}

	get (id) {
		return this.data.get(id);
	}

	ids () {
		return [...this.data.keys()];
	}

	set (id, settings) {
		this.#commit(new Map(this.data).set(id, settings));
	}

	delete (id) {
		const next = new Map(this.data);
		next.delete(id);
		this.#commit(next);
	}

	// Memory is only updated once the file is safely written.
	#commit (next) {
		fs.mkdirSync(path.dirname(this.file), { recursive: true });
		const temporary = `${this.file}.tmp`;
		fs.writeFileSync(temporary, JSON.stringify(Object.fromEntries(next), null, "\t"));
		fs.renameSync(temporary, this.file);
		this.data = next;
	}
}

module.exports = { Store };
