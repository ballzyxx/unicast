(function () {
	if (!window.jQuery) return;
	var $ = window.jQuery;
	var orig = $.ajax;
	var dataRes = null;
	var miscRes = null;
	var mobsRes = null;
	var extraRes = null;
	var mobsMerged = false;
	var started = false;

	function addAll(target, source) {
		var added = 0;
		Object.keys(source || {}).forEach(function (id) {
			if (!target[id]) {
				Vue.set(target, id, source[id]);
				added++;
			}
		});
		return added;
	}

	function pushAll(list, ids) {
		if (!Array.isArray(list)) return;
		(ids || []).forEach(function (id) {
			var num = Number(id);
			if (list.indexOf(num) === -1 && list.indexOf(String(id)) === -1) list.push(num);
		});
	}

	function mergeMobs() {
		if (mobsMerged || !extraRes || !mobsRes || !extraRes.mobs) return;
		mobsMerged = true;
		addAll(mobsRes, extraRes.mobs);
	}

	function merge(extra) {
		if (!extra || !dataRes || !miscRes) return;
		if (extra.items && dataRes.items) addAll(dataRes.items, extra.items);
		var cats = miscRes.categories || {};
		Object.keys(extra.categories || {}).forEach(function (slot) {
			pushAll(cats[slot], extra.categories[slot]);
		});
		if (extra.mounts && dataRes.mounts) addAll(dataRes.mounts, extra.mounts);
		var slots = miscRes.mounts || {};
		Object.keys(extra.mountSlots || {}).forEach(function (slot) {
			pushAll(slots[slot], extra.mountSlots[slot]);
		});
		pushAll(miscRes.canfly, extra.canfly);
		mergeMobs();
	}

	function toast(html) {
		var el = document.createElement("div");
		el.className = "uc-toast";
		el.innerHTML = html;
		document.body.appendChild(el);
		setTimeout(function () { el.className = "uc-toast uc-toast-in"; }, 30);
		setTimeout(function () { el.className = "uc-toast"; }, 6500);
		setTimeout(function () { if (el.parentNode) el.parentNode.removeChild(el); }, 7300);
	}

	function esc(text) {
		return String(text || "").replace(/[&<>"']/g, function (c) {
			return { "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[c];
		});
	}

	function count(obj) {
		return obj ? Object.keys(obj).length : 0;
	}

	function pull() {
		if (started || !dataRes || !miscRes) return;
		started = true;
		orig({
			url: "auto-items.json?t=" + Date.now(),
			dataType: "json",
			cache: false,
			timeout: 120000,
			success: function (extra) {
				extraRes = extra;
				merge(extra);
				var server = extra && extra.server ? esc(extra.server) : "This server";
				var parts = [];
				var skins = count(extra && extra.items);
				var mounts = count(extra && extra.mounts);
				var pets = count(extra && extra.mobs);
				if (skins) parts.push(skins + " skins");
				if (mounts) parts.push(mounts + " mounts");
				if (pets) parts.push(pets + " pets");
				var list = parts.length > 1 ? parts.slice(0, -1).join(", ") + " and " + parts[parts.length - 1] : parts[0];
				toast("<b>" + server + "</b><span>" + (parts.length
					? list + " added from your game client"
					: "everything on your game client is listed") + "</span>");
			},
			error: function () {}
		});
	}

	// A few icons (mostly private-server mounts) are not on the icon server; show a placeholder instead
	// of a broken picture.
	document.addEventListener("error", function (e) {
		var el = e.target;
		if (!el || el.tagName !== "IMG") return;
		var src = el.getAttribute("src") || "";
		if (src.indexOf("icons/") === -1 || el.getAttribute("data-uc-failed") === src) return;
		el.setAttribute("data-uc-failed", src);
		el.setAttribute("src", /vehicle|mount|horse/i.test(src) ? "slots/uniMount.png" : "slots/unicast.png");
	}, true);

	$.ajax = function (opt) {
		if (opt && typeof opt.url === "string" && /(data|misc|mobs)\.json/.test(opt.url)) {
			var prev = opt.success;
			opt.success = function (res) {
				if (prev) prev.apply(this, arguments);
				if (opt.url.indexOf("data.json") !== -1 && res && res.items) dataRes = res;
				if (opt.url.indexOf("misc.json") !== -1 && res && res.categories) miscRes = res;
				if (opt.url.indexOf("mobs.json") !== -1 && res && typeof res === "object") {
					mobsRes = res;
					mergeMobs();
				}
				pull();
			};
		}
		return orig.apply(this, arguments);
	};
})();
