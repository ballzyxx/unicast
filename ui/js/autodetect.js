(function () {
	if (!window.jQuery) return;
	var $ = window.jQuery;
	var orig = $.ajax;
	var dataRes = null;
	var miscRes = null;
	var mobsRes = null;
	var extraRes = null;
	var extraDone = false;
	var mobsMerged = false;
	var started = false;

	// Pets list switch: creature models (monsters, NPCs, objects) are hidden unless "Show creature models"
	// is on. A small Vue instance keeps it reactive for main.js (arrayMobs) and the template ($ucPets).
	var MODELS_KEY = "unicast.showCreatureModels";
	var showModels = false;
	try { showModels = window.localStorage.getItem(MODELS_KEY) === "1"; } catch (e) {}
	var ucPets = window.Vue ? new Vue({ data: { showModels: showModels, hasPets: false, models: 0 } }) : null;
	if (ucPets) {
		Vue.prototype.$ucPets = ucPets;
		ucPets.$watch("showModels", function (on) {
			try { window.localStorage.setItem(MODELS_KEY, on ? "1" : "0"); } catch (e) {}
		});
	}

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

	// A usable pet name has a letter and no unfilled game placeholder ("{@Creature:...}").
	function goodName(name) {
		return typeof name === "string" && /[A-Za-z\u00C0-\u024F\u0370-\u04FF\u3040-\u30FF\u4E00-\u9FFF\uAC00-\uD7AF]/.test(name) &&
			name.indexOf("{@") === -1;
	}

	function byKey(a, b) {
		var x = a.split("-"), y = b.split("-");
		return (Number(x[0]) - Number(y[0])) || (Number(x[1]) - Number(y[1])) || (a < b ? -1 : a > b ? 1 : 0);
	}

	// Pets list: pictures and "(Pet)"/"(Partner)" for real pets and partners (they are listed first),
	// a real name for entries named "1", "???" or "!!!", and a number for different models that share a name.
	function tidyPets(list, servants) {
		var keys = Object.keys(list).sort(byKey);
		keys.forEach(function (key) {
			var pet = list[key];
			if (!pet || typeof pet !== "object") return;
			var s = servants[key];
			if (s) {
				Vue.set(pet, "servant", true);
				if (s.icon && !pet.icon) Vue.set(pet, "icon", s.icon);
				if (s.kind && goodName(pet.name) && !/\((Pet|Partner)\)$/.test(pet.name)) pet.name = pet.name + " (" + s.kind + ")";
			}
			if (!goodName(pet.name)) {
				var alias = (Array.isArray(pet.aliases) ? pet.aliases : []).filter(goodName)[0];
				pet.name = alias || "Unnamed creature (" + key + ")";
			}
		});
		var groups = {};
		keys.forEach(function (key) {
			var pet = list[key];
			if (!pet || typeof pet !== "object") return;
			(groups[pet.name] = groups[pet.name] || []).push(key);
		});
		Object.keys(groups).forEach(function (name) {
			var same = groups[name];
			for (var i = 1; i < same.length; i++) list[same[i]].name = name + " (" + (i + 1) + ")";
		});
		if (ucPets) {
			var pets = keys.filter(function (key) { return list[key] && list[key].servant; }).length;
			ucPets.models = keys.length - pets;
			ucPets.hasPets = pets > 0;
		}
	}

	function mergeMobs() {
		if (mobsMerged || !extraDone || !mobsRes) return;
		mobsMerged = true;
		if (extraRes && extraRes.mobs) addAll(mobsRes, extraRes.mobs);
		tidyPets(mobsRes, (extraRes && extraRes.servants) || {});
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
				extraDone = true;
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
			error: function () {
				extraDone = true;
				mergeMobs();
			}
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
