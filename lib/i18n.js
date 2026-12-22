"use strict";

const fs = require("node:fs");
const path = require("node:path");

const DIRECTORY = path.join(__dirname, "..", "translations");

/** Every translations/<code>.json is a language; adding a file is all it takes. */
const languages = new Map(fs.readdirSync(DIRECTORY)
	.filter((file) => file.endsWith(".json"))
	.map((file) => [path.basename(file, ".json"), JSON.parse(fs.readFileSync(path.join(DIRECTORY, file), "utf8"))]));

/** Closest available language: "de-AT" -> "de", unknown -> "en". */
function resolveLanguage (code) {
	const wanted = String(code ?? "").toLowerCase();
	return [wanted, wanted.split("-")[0]].find((candidate) => languages.has(candidate)) ?? "en";
}

/** All strings of a language, with English filling any gap. */
function strings (code) {
	return { ...languages.get("en"), ...languages.get(resolveLanguage(code)) };
}

const available = () => [...languages].map(([code, texts]) => ({ code, name: texts.LANGUAGE_NAME }));

module.exports = { resolveLanguage, strings, available };
