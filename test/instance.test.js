"use strict";

const test = require("node:test");
const assert = require("node:assert/strict");
const http = require("node:http");
const { Instance } = require("../lib/instance");

test("a feed added on the page is shown at once, and old news survive an outage", async (context) => {
	let broken = false;
	const server = http.createServer((req, res) => {
		if (broken) return res.writeHead(500).end();
		res.end(`<rss><channel><title>${req.url}</title><item><title>News ${req.url}</title></item></channel></rss>`);
	});
	await new Promise((resolve) => server.listen(0, "127.0.0.1", resolve));
	const url = `http://127.0.0.1:${server.address().port}`;
	const store = new Map();
	const sent = [];
	const instance = new Instance("default", { store, publish: (payload) => sent.push(payload), logError () {} });
	context.after(() => {
		instance.stop();
		server.close();
	});

	instance.configure({ feeds: [`${url}/a`] }, "en");
	await instance.refresh();
	assert.deepEqual(sent.at(-1).items.map((item) => item.title), ["News /a"]);

	const before = sent.at(-1).revision;
	store.set("default", { feeds: [`${url}/a`, `${url}/b`] });
	await instance.reload();
	assert.equal(sent.at(-1).items.length, 2);
	assert.notEqual(sent.at(-1).revision, sent.at(-2).revision);
	assert.notEqual(sent.at(-2).revision, before);

	broken = true;
	const { revision } = sent.at(-1);
	await instance.refresh();
	assert.equal(sent.at(-1).items.length, 2);
	assert.equal(sent.at(-1).revision, revision);
	assert.equal(instance.describe().status[`${url}/a`].error, "HTTP_500");
});
