/*
 * The ticker itself. Used by the mirror module and by the live preview of the
 * configuration page, so both always look the same.
 */
class RSSFeedTicker {
	/** @param {HTMLElement} root Element the ticker draws into */
	constructor (root) {
		this.root = root;
		this.data = null;
		this.pending = null;
		this.paused = false;
		this.index = 0;
		this.root.classList.add("rssfeed");
		this.observer = new ResizeObserver(() => this.layout());
		this.observer.observe(root);
	}

	/** @param {object} data Payload of the node helper: settings, items, message, locale, revision */
	update (data) {
		const previous = this.data;
		if (previous && JSON.stringify(previous) === JSON.stringify(data)) {
			this.pending = null;
			return;
		}
		// Fresh news wait for the end of the current pass, so the text never jumps while being read.
		const onlyNews = previous?.items.length && data.items.length
			&& previous.revision === data.revision && previous.locale === data.locale && JSON.stringify(previous.settings) === JSON.stringify(data.settings);
		if (onlyNews && (this.animation || this.timer)) {
			this.pending = data;
			return;
		}
		this.data = data;
		this.pending = null;
		this.render();
	}

	pause () {
		this.paused = true;
		this.animation?.pause();
		clearTimeout(this.timer);
		this.timer = null;
	}

	resume () {
		if (!this.paused) return;
		this.paused = false;
		if (this.animation) this.animation.play();
		else this.layout();
		if (this.data?.items.length && this.data.settings.displayMode === "rotate") this.scheduleNext();
	}

	destroy () {
		this.stop();
		this.observer.disconnect();
		this.root.replaceChildren();
	}

	stop () {
		clearTimeout(this.timer);
		this.timer = null;
		if (this.animation) {
			this.animation.onfinish = null;
			this.animation.cancel();
			this.animation = null;
		}
	}

	render () {
		this.stop();
		const { settings, items, message } = this.data;
		const root = this.root;
		root.style.setProperty("--rssfeed-font-size", `${settings.fontSize}px`);
		root.style.setProperty("--rssfeed-image-width", `${settings.imageWidth}px`);
		root.style.setProperty("--rssfeed-image-height", `${settings.imageHeight}px`);
		root.style.setProperty("--rssfeed-image-fit", settings.imageFit);
		root.style.setProperty("--rssfeed-image-radius", `${settings.imageRadius}px`);
		root.style.width = settings.width ? `${settings.width}px` : "";
		root.dataset.mode = settings.displayMode;
		root.dataset.image = settings.imagePosition;
		root.classList.toggle("rssfeed-grayscale", settings.imageGrayscale);
		this.track = null;
		this.group = null;

		if (!items.length) {
			root.replaceChildren(RSSFeedTicker.element("div", "rssfeed-message", message ?? ""));
		} else if (settings.displayMode === "rotate") {
			this.index = 0;
			this.showCurrent();
		} else {
			this.renderTrack();
		}
	}

	/* ---- one item at a time ---- */

	showCurrent () {
		const { items } = this.data;
		const item = this.createItem(items[this.index % items.length]);
		this.root.replaceChildren(item);
		item.animate([{ opacity: 0 }, { opacity: 1 }], { duration: 800, easing: "ease-out" });
		this.preload(items[(this.index + 1) % items.length]);
		if (!this.paused) this.scheduleNext();
	}

	scheduleNext () {
		clearTimeout(this.timer);
		this.timer = setTimeout(() => {
			this.index = (this.index + 1) % this.data.items.length;
			if (this.pending) {
				this.data = this.pending;
				this.pending = null;
				this.index = 0;
			}
			this.showCurrent();
		}, this.data.settings.rotateInterval * 1000);
	}

	preload (item) {
		if (!item.image) return;
		const image = new Image();
		image.referrerPolicy = "no-referrer";
		image.src = item.image;
	}

	/* ---- endless scrolling ---- */

	renderTrack () {
		this.track = RSSFeedTicker.element("div", "rssfeed-track");
		this.group = this.createGroup();
		this.track.append(this.group);
		this.root.replaceChildren(this.track);
		this.observer.observe(this.group);
		this.layout();
	}

	createGroup () {
		const group = RSSFeedTicker.element("div", "rssfeed-group");
		group.append(...this.data.items.map((item) => this.createItem(item)));
		return group;
	}

	/** (Re)start the animation for the current size, keeping the position. */
	layout () {
		if (!this.track) return;
		const visible = this.root.clientWidth;
		const width = this.group.getBoundingClientRect().width / this.scale();
		if (!visible || !width) return;

		// Enough copies to fill the view while the first one leaves it.
		const copies = Math.ceil(visible / width) + 1;
		while (this.track.children.length > copies) this.track.lastChild.remove();
		while (this.track.children.length < copies) {
			const copy = this.createGroup();
			copy.setAttribute("aria-hidden", "true");
			this.track.append(copy);
		}

		if (this.animation && Math.abs(width - this.animatedWidth) < 1) return;
		const position = this.animation ? (this.animation.currentTime ?? 0) / 1000 * this.data.settings.scrollSpeed : 0;
		this.scroll(width, position < width ? position : 0);
	}

	/** Factor of a CSS transform or zoom around the ticker. */
	scale () {
		return this.root.getBoundingClientRect().width / this.root.offsetWidth || 1;
	}

	scroll (width, position = 0) {
		this.stop();
		this.animatedWidth = width;
		const speed = this.data.settings.scrollSpeed;
		this.animation = this.track.animate(
			[{ transform: "translate3d(0, 0, 0)" }, { transform: `translate3d(${-width}px, 0, 0)` }],
			{ duration: width / speed * 1000, easing: "linear" }
		);
		this.animation.currentTime = position / speed * 1000;
		this.animation.onfinish = () => {
			if (this.pending) {
				this.data = this.pending;
				this.pending = null;
				this.render();
			} else {
				this.updateDates();
				this.scroll(width);
			}
		};
		if (this.paused) this.animation.pause();
	}

	/* ---- items ---- */

	static element (tag, className, text) {
		const element = document.createElement(tag);
		element.className = className;
		if (text !== undefined) element.textContent = text;
		return element;
	}

	createItem (item) {
		const { settings } = this.data;
		const element = RSSFeedTicker.element("div", "rssfeed-item");

		if (item.image) {
			const picture = RSSFeedTicker.element("div", "rssfeed-picture");
			const image = document.createElement("img");
			image.alt = "";
			image.referrerPolicy = "no-referrer";
			image.onerror = () => picture.remove();
			image.src = item.image;
			picture.append(image);
			element.append(picture);
		}

		const text = RSSFeedTicker.element("div", "rssfeed-text");
		const meta = RSSFeedTicker.element("div", "rssfeed-meta");
		if (settings.showSource && item.source) {
			const source = RSSFeedTicker.element("span", "rssfeed-source", item.source);
			source.dir = "auto";
			if (item.color) source.style.color = item.color;
			meta.append(source);
		}
		if (settings.showDate && item.date) {
			const time = RSSFeedTicker.element("time", "rssfeed-date", this.relativeTime(item.date));
			time.dataset.date = item.date;
			meta.append(time);
		}
		if (meta.children.length) text.append(meta);

		const title = RSSFeedTicker.element("div", "rssfeed-title", item.title);
		title.dir = "auto";
		text.append(title);
		if (item.description) {
			const description = RSSFeedTicker.element("div", "rssfeed-description", item.description);
			description.dir = "auto";
			text.append(description);
		}
		element.append(text);
		return element;
	}

	updateDates () {
		for (const time of this.root.querySelectorAll("time")) time.textContent = this.relativeTime(Number(time.dataset.date));
	}

	relativeTime (date) {
		const minutes = Math.max(0, Math.floor((Date.now() - date) / 60000));
		const [value, unit] = minutes < 60 ? [minutes, "minute"] : minutes < 1440 ? [Math.floor(minutes / 60), "hour"] : [Math.floor(minutes / 1440), "day"];
		let format;
		try {
			format = new Intl.RelativeTimeFormat(this.data.locale, { numeric: "auto" });
		} catch {
			format = new Intl.RelativeTimeFormat("en", { numeric: "auto" });
		}
		return format.format(-value, unit);
	}
}

globalThis.RSSFeedTicker = RSSFeedTicker;
