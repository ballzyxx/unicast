// Resizable Unicast window: drag the bottom-right corner, or use Settings > Window Width / Window Height.
// The size is saved in Unicast's config (browserWidth / browserHeight) and used again the next time the
// window opens. The game's browser may not report the mouse once it is outside the window, so while
// dragging the window is kept a little larger than the mouse position (a dashed outline shows the size
// you will get), and it settles on that size when you let go.
(function () {
	if (!window.Vue) return;
	var MIN_W = 380, MIN_H = 360, MAX_W = 1920, MAX_H = 1440, DEFAULT_W = 440;
	var LEAD = 48;
	var drag = null;
	var saveTimer = null;
	var outline = null;
	var label = null;

	function clamp(v, lo, hi) {
		v = Math.round(Number(v));
		if (!isFinite(v)) v = lo;
		return Math.max(lo, Math.min(hi, v));
	}

	function resize(w, h) {
		var p = window._tera_client_proxy_;
		if (p && typeof p.resize_to === "function") p.resize_to(w, h);
	}

	function app() {
		return window.endme;
	}

	function current() {
		var c = app() && app().config;
		return {
			w: clamp((c && c.browserWidth) || DEFAULT_W, MIN_W, MAX_W),
			h: clamp((c && c.browserHeight) || window.uBrowserHeight || 720, MIN_H, MAX_H)
		};
	}

	function save(w, h) {
		var vm = app();
		if (!vm || !vm.config) return;
		if (Number(vm.config.browserWidth) !== w) {
			Vue.prototype.$remote.$emit("config", "browserWidth", w);
			Vue.set(vm.config, "browserWidth", w);
		}
		// main.js watches config.browserHeight and saves it.
		if (Number(vm.config.browserHeight) !== h) vm.config.browserHeight = h;
	}

	function saveSoon(w, h) {
		clearTimeout(saveTimer);
		saveTimer = setTimeout(function () { save(w, h); }, 400);
	}

	// Used by the Settings sliders.
	Vue.prototype.$ucWin = {
		minWidth: MIN_W,
		maxWidth: MAX_W,
		setWidth: function (value) {
			var size = current();
			var w = clamp(value, MIN_W, MAX_W);
			resize(w, size.h);
			saveSoon(w, size.h);
		},
		setHeight: function (value) {
			resize(current().w, clamp(value, MIN_H, MAX_H));
		}
	};

	function showOutline(w, h) {
		outline.style.width = w + "px";
		outline.style.height = h + "px";
		label.textContent = w + " x " + h;
	}

	function start(e) {
		if (e.button !== 0) return;
		e.preventDefault();
		e.stopPropagation();
		var w = window.innerWidth, h = window.innerHeight;
		drag = { dx: w - e.clientX, dy: h - e.clientY, w: w, h: h };
		document.body.className += " uc-resizing";
		showOutline(w, h);
		resize(clamp(w + LEAD, MIN_W, MAX_W + LEAD), clamp(h + LEAD, MIN_H, MAX_H + LEAD));
	}

	function move(e) {
		if (!drag) return;
		if (typeof e.buttons === "number" && e.buttons === 0) return end();
		var w = clamp(e.clientX + drag.dx, MIN_W, MAX_W);
		var h = clamp(e.clientY + drag.dy, MIN_H, MAX_H);
		drag.w = w;
		drag.h = h;
		showOutline(w, h);
		resize(w + LEAD, h + LEAD);
	}

	function end() {
		if (!drag) return;
		var d = drag;
		drag = null;
		document.body.className = document.body.className.replace(/\s*uc-resizing/g, "");
		resize(d.w, d.h);
		save(d.w, d.h);
	}

	function setup() {
		var grip = document.createElement("div");
		grip.className = "uc-resize-grip";
		grip.title = "Drag to resize";
		outline = document.createElement("div");
		outline.className = "uc-resize-outline";
		label = document.createElement("span");
		outline.appendChild(label);
		document.body.appendChild(outline);
		document.body.appendChild(grip);
		grip.addEventListener("mousedown", start);
		document.addEventListener("mousemove", move);
		document.addEventListener("mouseup", end);
		document.documentElement.addEventListener("mouseleave", end);
		window.addEventListener("blur", end);

		// Use the saved size once Unicast sends its settings.
		var tries = 0;
		var wait = setInterval(function () {
			var vm = app();
			if (!vm && ++tries < 300) return;
			clearInterval(wait);
			if (!vm) return;
			vm.$watch(function () { return this.config && this.config.browserWidth; }, function (w) {
				if (w) applySaved();
			}, { immediate: true });
		}, 100);

		// Unicast's own start-up code (window.onload in index.html) sets the width to 440 when the page has
		// finished loading, which in game is often after the settings arrived. Apply the saved size again then.
		if (document.readyState === "complete") setTimeout(applySaved, 0);
		else window.addEventListener("load", function () { setTimeout(applySaved, 0); });
	}

	function applySaved() {
		var vm = app();
		if (drag || !vm || !vm.config || !vm.config.browserWidth) return;
		var size = current();
		resize(size.w, size.h);
	}

	if (document.readyState === "loading") document.addEventListener("DOMContentLoaded", setup);
	else setup();
})();
