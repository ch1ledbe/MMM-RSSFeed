"use strict";

const test = require("node:test");
const assert = require("node:assert/strict");
const http = require("node:http");
const { parseFeed, decodeBody, fetchFeed } = require("../lib/feed");

const rss = (items) => `<?xml version="1.0"?><rss version="2.0"><channel><title>Test &amp; Co</title>${items}</channel></rss>`;
const first = (item) => parseFeed(rss(`<item>${item}</item>`), "https://example.org/feed/rss.xml").items[0];

test("RSS 2.0 with a single item", () => {
	const feed = parseFeed(rss("<item><title>M&#252;nchen &amp; Umland</title><link>/a</link><description><![CDATA[<p>One</p><p>Two&nbsp;<b>bold</b></p>]]></description><pubDate>Tue, 22 Dec 2026 10:00:00 +0100</pubDate></item>"), "https://example.org/rss");
	assert.equal(feed.title, "Test & Co");
	assert.deepEqual(feed.items, [{ title: "München & Umland", description: "One Two bold", url: "https://example.org/a", date: Date.UTC(2026, 11, 22, 9), image: null }]);
});

test("Atom with attributes and relative links", () => {
	const { title, items } = parseFeed(`<feed xmlns="http://www.w3.org/2005/Atom"><title type="text">Atom</title><entry><title type="html">A &amp;lt;b&amp;gt; &amp;amp; B</title><link rel="self" href="/self"/><link rel="alternate" href="/x"/><updated>2026-12-22T09:00:00Z</updated><content type="html">&lt;img src="/i.jpg"&gt;Hello</content></entry></feed>`, "https://example.org/atom");
	assert.equal(title, "Atom");
	assert.equal(items[0].url, "https://example.org/x");
	assert.equal(items[0].image, "https://example.org/i.jpg");
	assert.equal(items[0].description, "Hello");
	assert.equal(items[0].date, Date.UTC(2026, 11, 22, 9));
});

test("RSS 1.0 (RDF)", () => {
	const { title, items } = parseFeed("<rdf:RDF><channel><title>R</title></channel><item><title>One</title><link>https://e.org/1</link><dc:date>2026-12-22T09:00:00Z</dc:date></item><item><title>Two</title></item></rdf:RDF>", "https://e.org/");
	assert.equal(title, "R");
	assert.deepEqual(items.map((item) => item.title), ["One", "Two"]);
});

test("pictures from every usual place", () => {
	const image = (xml) => first(`<title>t</title>${xml}`).image;
	assert.equal(image("<media:content url=\"https://e.org/s.jpg\" width=\"100\"/><media:content url=\"https://e.org/l.jpg?a=1&amp;b=2\" width=\"900\"/>"), "https://e.org/l.jpg?a=1&b=2");
	assert.equal(image("<media:content url=\"https://e.org/v.mp4\" type=\"video/mp4\"><media:thumbnail url=\"https://e.org/t.jpg\"/></media:content>"), "https://e.org/t.jpg");
	assert.equal(image("<media:group><media:content medium=\"image\" url=\"https://e.org/g\"/></media:group>"), "https://e.org/g");
	assert.equal(image("<enclosure url=\"https://e.org/e.png\" type=\"image/png\"/>"), "https://e.org/e.png");
	assert.equal(image("<enclosure url=\"https://e.org/a.mp3\" type=\"audio/mpeg\"/>"), null);
	assert.equal(image("<image><url>https://e.org/u.png</url></image>"), "https://e.org/u.png");
	assert.equal(image("<content:encoded><![CDATA[<img width=\"1\" height=\"1\" src=\"https://e.org/pixel\"><img src='../b.jpg'>]]></content:encoded>"), "https://example.org/b.jpg");
	assert.equal(image("<media:thumbnail url=\"javascript:alert(1)\"/>"), null);
});

test("markup never reaches the ticker", () => {
	assert.equal(first("<title>&lt;script&gt;alert(1)&lt;/script&gt;5 &lt; 6 &lt;i&gt;ok&lt;/i&gt;</title>").title, "5 < 6 ok");
});

test("empty feeds, missing titles and bad dates", () => {
	assert.deepEqual(parseFeed(rss(""), "https://e.org/").items, []);
	const item = first("<description>Only text</description><pubDate>soon</pubDate>");
	assert.equal(item.title, "Only text");
	assert.equal(item.date, null);
	assert.equal(first("<title>z</title><pubDate>Tue, 22 Dec 2026 10:00:00 CET</pubDate>").date, Date.UTC(2026, 11, 22, 9));
	assert.throws(() => parseFeed("<html><body>x</body></html>", "https://e.org/"), /NOT_A_FEED/);
});

test("character sets", () => {
	const latin = Buffer.from("<?xml version=\"1.0\" encoding=\"ISO-8859-1\"?><a>\u00fc</a>", "latin1");
	assert.match(decodeBody(latin, "text/xml"), /ü/);
	assert.match(decodeBody(Buffer.from("<a>ü</a>"), "text/xml; charset=nonsense"), /ü/);
});

test("download errors become short codes", async (context) => {
	const server = http.createServer((req, res) => {
		if (req.url === "/404") res.writeHead(404).end();
		else if (req.url === "/html") res.end("<!doctype html><p>hi");
		else res.end(rss("<item><title>ok</title></item>"));
	});
	await new Promise((resolve) => server.listen(0, "127.0.0.1", resolve));
	const base = `http://127.0.0.1:${server.address().port}`;
	context.after(() => server.close());
	assert.equal((await fetchFeed(`${base}/ok`)).items.length, 1);
	await assert.rejects(fetchFeed(`${base}/404`), { message: "HTTP_404" });
	await assert.rejects(fetchFeed(`${base}/html`), { message: "NOT_A_FEED" });
	await assert.rejects(fetchFeed("http://127.0.0.1:1/"), { message: "UNREACHABLE" });
});
