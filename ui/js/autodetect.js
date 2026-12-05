(function () {
	if (!window.jQuery) return;
	var $ = window.jQuery;
	var orig = $.ajax;
	var dataRes = null;
	var miscRes = null;
	var started = false;

	function merge(extra) {
		if (!extra || !extra.items || !dataRes || !miscRes) return 0;
		var items = dataRes.items;
		var added = 0;
		Object.keys(extra.items).forEach(function (id) {
			if (!items[id]) {
				Vue.set(items, id, extra.items[id]);
				added++;
			}
		});
		var cats = miscRes.categories || {};
		Object.keys(extra.categories || {}).forEach(function (slot) {
			var list = cats[slot];
			if (!list) return;
			extra.categories[slot].forEach(function (id) {
				var num = Number(id);
				if (list.indexOf(num) === -1 && list.indexOf(String(id)) === -1) list.push(num);
			});
		});
		return added;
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

	function pull() {
		if (started || !dataRes || !miscRes) return;
		started = true;
		orig({
			url: "auto-items.json?t=" + Date.now(),
			dataType: "json",
			cache: false,
			timeout: 120000,
			success: function (extra) {
				merge(extra);
				var server = extra && extra.server ? esc(extra.server) : "This server";
				var count = extra && extra.items ? Object.keys(extra.items).length : 0;
				toast("<b>" + server + "</b><span>" + (count > 0
					? count + " more skins found on your game client"
					: "every skin on your game client is listed") + "</span>");
			},
			error: function () {}
		});
	}

	$.ajax = function (opt) {
		if (opt && typeof opt.url === "string" && (opt.url.indexOf("data.json") !== -1 || opt.url.indexOf("misc.json") !== -1)) {
			var prev = opt.success;
			opt.success = function (res) {
				if (prev) prev.apply(this, arguments);
				if (opt.url.indexOf("data.json") !== -1 && res && res.items) dataRes = res;
				if (opt.url.indexOf("misc.json") !== -1 && res && res.categories) miscRes = res;
				pull();
			};
		}
		return orig.apply(this, arguments);
	};
})();
