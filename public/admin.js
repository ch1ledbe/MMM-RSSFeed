/* global RSSFeedTicker */
"use strict";

const $ = (id) => document.getElementById(id);

/** Which option appears where, and what it depends on. Types and limits come from the server. */
const LAYOUT = {
	images: [
		{ name: "showImages", wide: true },
		{ name: "imagePosition", when: (s) => s.showImages },
		{ name: "imageWidth", unit: "px", when: (s) => s.showImages },
		{ name: "imageHeight", unit: "px", when: (s) => s.showImages },
		{ name: "imageFit", when: (s) => s.showImages },
		{ name: "imageRadius", unit: "px", when: (s) => s.showImages },
		{ name: "imageGrayscale", when: (s) => s.showImages }
	],
	appearance: [
		{ name: "displayMode" },
		{ name: "scrollSpeed", unit: "px/s", when: (s) => s.displayMode === "scroll" },
		{ name: "rotateInterval", unit: "UNIT_SECONDS", when: (s) => s.displayMode === "rotate" },
		{ name: "fontSize", unit: "px" },
		{ name: "width", unit: "px", hint: "width_hint" },
		{ name: "language" },
		{ name: "showSource" },
		{ name: "showDate" },
		{ name: "showDescription" },
		{ name: "descriptionLength", unit: "UNIT_CHARACTERS", when: (s) => s.showDescription }
	],
	content: [
		{ name: "order" },
		{ name: "maxItems" },
		{ name: "maxItemsPerFeed" },
		{ name: "updateInterval", unit: "UNIT_MINUTES" },
		{ name: "maxAgeHours", unit: "UNIT_HOURS", hint: "maxAgeHours_hint" },
		{ name: "includeKeywords", hint: "KEYWORDS_HINT", wide: true },
		{ name: "excludeKeywords", hint: "KEYWORDS_HINT", wide: true }
	]
};

const SAMPLE_IMAGE = `data:image/svg+xml,${encodeURIComponent("<svg xmlns='http://www.w3.org/2000/svg' viewBox='0 0 480 320'><rect width='480' height='320' fill='#31525b'/><circle cx='350' cy='95' r='42' fill='#ffa101'/><path d='M0 320 150 130l90 110 70-70 170 150z' fill='#b3dee2'/></svg>")}`;

let info; // { instances, languages, fields }
let texts = {};
let pageLanguage = "en";
let id; // selected instance
let server; // last answer for this instance: { settings, saved, status, ticker }
let draft; // the settings being edited
let ticker;

const t = (key, values = {}) => (texts[key] ?? key).replace(/\{(\w+)\}/g, (_, name) => values[name]);

const errorText = (code) => (/^HTTP_/.test(code) ? t("ERROR_HTTP", { code: code.slice(5) }) : t(`ERROR_${code}`));

async function api (path, method = "GET", body) {
	const response = await fetch(`api/${path}`, {
		method,
		headers: { "X-MMM-RSSFeed": "1", ...(body && { "Content-Type": "application/json" }) },
		body: body && JSON.stringify(body)
	});
	const data = await response.json();
	if (!response.ok) throw Object.assign(new Error(data.error), { data });
	return data;
}

const isDirty = () => JSON.stringify(draft) !== JSON.stringify(server.settings);

function say (text, bad = false) {
	$("message").textContent = text;
	$("message").classList.toggle("bad", bad);
}

/* ---- translation of the page ---- */

function translate (root) {
	for (const element of root.querySelectorAll("[data-i18n]")) element.textContent = t(element.dataset.i18n);
	for (const element of root.querySelectorAll("[data-i18n-placeholder]")) element.placeholder = t(element.dataset.i18nPlaceholder);
	for (const element of root.querySelectorAll("[data-i18n-label]")) {
		element.title = t(element.dataset.i18nLabel);
		element.setAttribute("aria-label", element.title);
	}
}

async function setPageLanguage (code) {
	const answer = await api(`strings/${encodeURIComponent(code)}`);
	texts = answer.strings;
	pageLanguage = answer.language;
	document.documentElement.lang = pageLanguage;
	document.title = `${t("PAGE_TITLE")} – MMM-RSSFeed`;
	$("page-language").value = pageLanguage;
	translate(document);
}

/* ---- option fields ---- */

function options (name) {
	if (name === "language") return [["auto", t("language_auto")], ...info.languages.map(({ code, name: label }) => [code, label])];
	return info.fields[name].values.map((value) => [value, t(`${name}_${value}`)]);
}

function select (entries, value) {
	const element = document.createElement("select");
	element.append(...entries.map(([key, label]) => new Option(label, key)));
	element.value = value;
	return element;
}

function createField ({ name, unit, hint, wide }) {
	const { type, min, max } = info.fields[name];
	const label = document.createElement("label");
	const caption = document.createElement("span");
	caption.textContent = t(name);
	label.dataset.field = name;
	label.classList.toggle("wide", Boolean(wide));

	if (type === "bool") {
		label.classList.add("toggle");
		const input = Object.assign(document.createElement("input"), { type: "checkbox", checked: draft[name] });
		input.addEventListener("change", () => change(name, input.checked));
		label.append(input, caption);
		return label;
	}

	label.classList.add("field");
	label.append(caption);
	if (type === "enum" || name === "language") {
		const input = select(options(name), draft[name]);
		input.addEventListener("change", () => change(name, input.value));
		label.append(input);
	} else if (type === "int") {
		const input = Object.assign(document.createElement("input"), { type: "number", min, max, step: 1, value: draft[name] });
		const read = () => Math.min(max, Math.max(min, Math.round(input.valueAsNumber)));
		// Half-typed numbers are ignored; leaving the field shows the value that counts.
		input.addEventListener("input", () => {
			if (input.validity.valid && input.value !== "") change(name, input.valueAsNumber);
		});
		input.addEventListener("change", () => {
			if (input.value !== "") change(name, read());
			input.value = draft[name];
		});
		const row = document.createElement("span");
		row.className = "with-unit";
		row.append(input);
		if (unit) row.append(Object.assign(document.createElement("span"), { className: "unit", textContent: t(unit) }));
		label.append(row);
	} else {
		const input = Object.assign(document.createElement("input"), { type: "text", maxLength: max, value: draft[name] });
		input.addEventListener("input", () => change(name, input.value.trim()));
		label.append(input);
	}
	if (hint) label.append(Object.assign(document.createElement("span"), { className: "hint", textContent: t(hint) }));
	return label;
}

function change (name, value) {
	draft[name] = value;
	refresh();
}

/* ---- feeds ---- */

function showStatus (row, text, kind = "") {
	const status = row.querySelector(".feed-status");
	status.textContent = text;
	status.className = `feed-status ${kind}`;
}

function createFeed (feed) {
	const row = $("feed-template").content.firstElementChild.cloneNode(true);
	translate(row);
	const input = (name) => row.querySelector(`[name="${name}"]`);

	input("enabled").checked = feed.enabled;
	input("url").value = feed.url;
	input("title").value = feed.title;
	input("maxItems").value = feed.maxItems || "";
	input("customColor").checked = Boolean(feed.color);
	input("color").value = feed.color || "#ffcc66";
	input("color").disabled = !feed.color;
	row.classList.toggle("off", !feed.enabled);

	const status = server.status[feed.url];
	if (status && feed.enabled) showStatus(row, status.ok ? t("STATUS_OK", { count: status.count }) : errorText(status.error), status.ok ? "" : "bad");

	row.addEventListener("input", (event) => {
		if (event.target.name === "url") {
			event.target.removeAttribute("aria-invalid");
			showStatus(row, "");
		}
		const max = input("maxItems");
		feed.enabled = input("enabled").checked;
		feed.url = input("url").value.trim();
		feed.title = input("title").value.trim();
		feed.maxItems = max.value !== "" && max.validity.valid ? max.valueAsNumber : 0;
		feed.color = input("customColor").checked ? input("color").value : "";
		input("color").disabled = !feed.color;
		row.classList.toggle("off", !feed.enabled);
		refresh();
	});
	input("maxItems").addEventListener("change", (event) => { event.target.value = feed.maxItems || ""; });

	row.addEventListener("click", (event) => {
		const action = event.target.closest("[data-action]")?.dataset.action;
		if (action === "test") return testFeed(row, feed);
		if (!action) return;
		const index = draft.feeds.indexOf(feed);
		draft.feeds.splice(index, 1);
		if (action !== "remove") draft.feeds.splice(index + (action === "up" ? -1 : 1), 0, feed);
		renderFeeds();
		refresh();
		if (action === "remove") $("add-feed").focus();
		else {
			const moved = $("feeds").children[draft.feeds.indexOf(feed)];
			(moved.querySelector(`[data-action="${action}"]:enabled`) ?? moved.querySelector("[data-action=test]")).focus();
		}
	});
	return row;
}

async function testFeed (row, feed) {
	const { url } = feed;
	const button = row.querySelector("[data-action=test]");
	button.disabled = true;
	showStatus(row, t("TESTING"));
	try {
		const result = await api("test", "POST", { url });
		if (feed.url !== url) return showStatus(row, "");
		if (result.ok) showStatus(row, t("TEST_OK", { ...result, title: result.title || url }), "good");
		else showStatus(row, errorText(result.error), "bad");
	} catch {
		showStatus(row, t("CONNECTION_FAILED"), "bad");
	} finally {
		button.disabled = false;
	}
}

function renderFeeds () {
	const rows = draft.feeds.map(createFeed);
	$("feeds").replaceChildren(...rows);
	if (rows.length) {
		rows[0].querySelector("[data-action=up]").disabled = true;
		rows.at(-1).querySelector("[data-action=down]").disabled = true;
	}
	$("feeds-empty").hidden = rows.length > 0;
}

/* ---- whole page ---- */

/** Update everything that depends on the draft, without rebuilding inputs. */
function refresh () {
	for (const field of Object.values(LAYOUT).flat()) {
		if (field.when) document.querySelector(`[data-field="${field.name}"]`).hidden = !field.when(draft);
	}
	const dirty = isDirty();
	$("save").disabled = !dirty;
	$("discard").disabled = !dirty;
	say(dirty ? t("UNSAVED") : "");
	renderPreview();
}

/** The preview uses loaded headlines, topped up with samples so every option has something to act on. */
function renderPreview () {
	const { feeds, ...settings } = draft;
	const real = server.ticker.items.slice(0, 5);
	const sample = { title: t("PREVIEW_SAMPLE"), date: Date.now() - 300000, source: feeds[0]?.title || "RSS", color: feeds[0]?.color };
	const items = (real.length ? real : [sample, sample]).map((item) => ({
		...item,
		image: settings.showImages ? item.image || SAMPLE_IMAGE : null,
		description: settings.showDescription ? (item.description || t("PREVIEW_SAMPLE_TEXT")).slice(0, settings.descriptionLength) : ""
	}));
	const locale = draft.language === "auto" ? (server.settings.language === "auto" ? server.ticker.locale : pageLanguage) : draft.language;
	ticker.update({ settings, items, locale, message: null });
}

function render () {
	for (const [section, fields] of Object.entries(LAYOUT)) $(`fields-${section}`).replaceChildren(...fields.map(createField));
	renderFeeds();
	$("origin").textContent = t(server.saved ? "FROM_PAGE" : "FROM_CONFIG");
	$("reset").hidden = !server.saved;
	refresh();
}

function accept (answer) {
	server = answer;
	draft = structuredClone(answer.settings);
	render();
}

async function save (event) {
	event.preventDefault();
	$("save").disabled = true;
	say(t("SAVING"));
	const sent = JSON.stringify(draft);
	try {
		const answer = await api(`settings/${id}`, "PUT", draft);
		if (JSON.stringify(draft) === sent) {
			accept(answer);
			say(t("SAVED"));
		} else { // edited while saving: keep the edits
			server = answer;
			refresh();
		}
	} catch (error) {
		$("save").disabled = false;
		if (error.message === "INVALID_URL") {
			const rows = [...$("feeds").children].filter((_, index) => error.data.feeds.includes(draft.feeds[index].url));
			for (const row of rows) {
				row.querySelector("[name=url]").setAttribute("aria-invalid", "true");
				showStatus(row, t("ERROR_INVALID_URL"), "bad");
			}
			rows[0]?.querySelector("[name=url]").focus();
			say(t("ERROR_INVALID_URL"), true);
		} else {
			say(t(error.data ? "SAVE_FAILED" : "CONNECTION_FAILED"), true);
		}
	}
}

async function load (instanceId) {
	const answer = await api(`settings/${instanceId}`);
	id = instanceId;
	$("instance").value = id;
	accept(answer);
}

async function start () {
	info = await api("info");
	$("page-language").append(...info.languages.map(({ code, name }) => new Option(name, code)));
	await setPageLanguage(localStorage.getItem("rssfeed-page-language") ?? navigator.language);

	if (!info.instances.length) {
		$("notice").textContent = t("NO_INSTANCE");
		$("notice").hidden = false;
		return;
	}
	$("instance").append(...info.instances.map((name) => new Option(name)));
	$("instance-picker").hidden = info.instances.length < 2;
	$("main").hidden = false;
	$("savebar").hidden = false;
	ticker = new RSSFeedTicker($("preview"));
	await load(info.instances[0]);

	$("form").addEventListener("submit", save);
	$("discard").addEventListener("click", () => accept(server));
	$("add-feed").addEventListener("click", () => {
		draft.feeds.push({ url: "", title: "", enabled: true, color: "", maxItems: 0 });
		renderFeeds();
		refresh();
		$("feeds").lastElementChild.querySelector("[name=url]").focus();
	});
	$("reset").addEventListener("click", async () => {
		if (!confirm(t("RESET_CONFIRM"))) return;
		try {
			accept(await api(`settings/${id}`, "DELETE"));
		} catch (error) {
			say(t(error.data ? "SAVE_FAILED" : "CONNECTION_FAILED"), true);
		}
	});
	$("page-language").addEventListener("change", async (event) => {
		localStorage.setItem("rssfeed-page-language", event.target.value);
		await setPageLanguage(event.target.value);
		render();
	});
	$("instance").addEventListener("change", async (event) => {
		if (isDirty() && !confirm(`${t("DISCARD")}?`)) {
			event.target.value = id;
			return;
		}
		await load(event.target.value);
	});
	addEventListener("beforeunload", (event) => {
		if (isDirty()) event.preventDefault();
	});
}

start().catch((error) => {
	console.error(error);
	$("notice").textContent = texts.CONNECTION_FAILED ?? "MagicMirror is not reachable. Check that it is running, then reload this page.";
	$("notice").hidden = false;
});
