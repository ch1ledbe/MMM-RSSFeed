# MMM-RSSFeed

A news ticker for [MagicMirror²](https://magicmirror.builders) that combines multiple RSS and Atom feeds.

![Mirror with a scrolling ticker at the bottom and a single headline with a large picture in the corner](docs/mirror.png)

*Two tickers at once: scrolling in `bottom_bar`, and one headline at a time in `top_right` (demo news).*

- **Several sources** in one ticker, each with its own name, colour and number of headlines
- **Text and pictures**: picture on/off, position, width, height, fit, rounded corners, black and white
- **Web page for configuration** with a live preview; changes appear on the mirror without a restart
- **Languages**: English, German, French, Spanish, Italian and Dutch, for both the ticker and the web page
- Scrolling ticker or one headline at a time, keyword filters, duplicate removal

## Installation

Copy or clone this folder to `MagicMirror/modules/MMM-RSSFeed`, then:

```sh
cd ~/MagicMirror/modules/MMM-RSSFeed
npm install --omit=dev
```

Add the module to `config/config.js` and restart MagicMirror:

```js
{
	module: "MMM-RSSFeed",
	position: "bottom_bar",
	config: {
		feeds: [
			{ title: "BBC", url: "https://feeds.bbci.co.uk/news/world/rss.xml" },
			{ title: "Tagesschau", url: "https://www.tagesschau.de/index~rss2.xml", color: "#7fb2ff" }
		]
	}
}
```

You can also leave `config` out and add the feeds on the web page.

## Configuration page

Open `http://<address of the mirror>:8080/MMM-RSSFeed/`.

![Configuration page with a live preview and the list of feeds](docs/config-feeds.png)

The preview at the top follows every change before you save it:

![Settings for pictures, text and movement](docs/config-pictures.png)

To open it from another device, MagicMirror itself must accept that device. In `config.js`:

```js
address: "0.0.0.0",
ipWhitelist: ["127.0.0.1", "::ffff:127.0.0.1", "::1", "192.168.1.0/24"], // your home network
```

Everyone on the whitelist can change the ticker. To require a password, start MagicMirror with the environment variable `MMM_RSSFEED_PASSWORD`; the browser then asks for it (any user name). Without HTTPS it is sent unencrypted, so do not reuse an important password.

**Which settings count?** Once you save on the page, the saved settings replace the whole `config` block of that ticker. "Return to config.js" deletes them again. They are stored in `.data/settings.json` in the module folder.

## Options

All options can be set in `config.js` or on the web page.

| Option | Default | Description |
| --- | --- | --- |
| `instanceId` | `"default"` | Only in `config.js`. Give each ticker its own id if you use the module more than once |
| `feeds` | `[]` | List of feeds, see below |
| `language` | `"auto"` | `"auto"` (MagicMirror's language) or `en`, `de`, `fr`, `es`, `it`, `nl` |
| **Pictures** | | |
| `showImages` | `true` | Show pictures |
| `imagePosition` | `"left"` | `"left"`, `"right"`, `"top"` or `"bottom"` of the text |
| `imageWidth` | `120` | Width in px |
| `imageHeight` | `80` | Height in px |
| `imageFit` | `"cover"` | `"cover"` fills the frame and crops, `"contain"` shows the whole picture |
| `imageRadius` | `4` | Corner radius in px |
| `imageGrayscale` | `false` | Black and white |
| **Text and movement** | | |
| `displayMode` | `"scroll"` | `"scroll"` or `"rotate"` (one headline at a time) |
| `scrollSpeed` | `60` | px per second |
| `rotateInterval` | `10` | Seconds per headline |
| `fontSize` | `24` | px |
| `width` | `0` | px; `0` uses the full width in bars and 400 px in corners |
| `showSource` | `true` | Show the feed name |
| `showDate` | `true` | Show the age of the news |
| `showDescription` | `false` | Show the summary |
| `descriptionLength` | `150` | Maximum characters of the summary |
| **News selection** | | |
| `order` | `"date"` | `"date"`, `"mixed"` (alternate between feeds) or `"source"` (feed by feed) |
| `maxItems` | `30` | Headlines in total |
| `maxItemsPerFeed` | `10` | Headlines per feed |
| `updateInterval` | `10` | Minutes between updates |
| `maxAgeHours` | `0` | Hide older news; `0` for no limit |
| `includeKeywords` | `""` | Comma separated; only show news containing one of them |
| `excludeKeywords` | `""` | Comma separated; hide news containing one of them |

Each feed is a URL or an object:

| Key | Default | Description |
| --- | --- | --- |
| `url` | | Address of the feed (http or https) |
| `title` | from the feed | Name shown in the ticker |
| `enabled` | `true` | Set to `false` to pause a feed |
| `color` | | Colour of the name, e.g. `"#ff8800"` |
| `maxItems` | `0` | Headlines from this feed; `0` uses `maxItemsPerFeed` |

## Adding a language

Copy `translations/en.json` to `translations/<code>.json`, translate the values and restart MagicMirror. The language then appears everywhere. Missing texts fall back to English. Headlines are shown in the language of the feed.

## Development

`npm test` runs the tests. The options are defined in `lib/settings.js`; the ticker in `public/ticker.js` draws both the mirror and the preview.

## License

MIT
