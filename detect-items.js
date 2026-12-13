"use strict";

const fs = require("fs");
const path = require("path");
const follow = require("./detect-follow");

// Item category in the client's DataCenter -> Unicast slot.
const SLOT_BY_CATEGORY = {
	style_back: "styleBack",
	style_body: "styleBody",
	style_face: "styleFace",
	style_hair: "styleHead",
	style_foot_print: "styleFootprint",
	style_dual: "styleWeapon",
	style_lance: "styleWeapon",
	style_twohand: "styleWeapon",
	style_axe: "styleWeapon",
	style_circle: "styleWeapon",
	style_bow: "styleWeapon",
	style_staff: "styleWeapon",
	style_rod: "styleWeapon",
	style_blaster: "styleWeapon",
	style_glaive: "styleWeapon",
	style_chain: "styleWeapon",
	style_gauntlet: "styleWeapon",
	style_shuriken: "styleWeapon",
	// Gear looks (the Gear tab).
	dual: "weapon",
	lance: "weapon",
	twohand: "weapon",
	axe: "weapon",
	circle: "weapon",
	bow: "weapon",
	staff: "weapon",
	rod: "weapon",
	chain: "weapon",
	blaster: "weapon",
	gauntlet: "weapon",
	shuriken: "weapon",
	glaive: "weapon",
	bodyMail: "body",
	bodyLeather: "body",
	bodyRobe: "body",
	handMail: "hand",
	handLeather: "hand",
	handRobe: "hand",
	feetMail: "feet",
	feetLeather: "feet",
	feetRobe: "feet",
	accessoryFace: "face",
	underwear: "underwear"
};

const WEAPON_CLASS = {
	dual: 0, lance: 1, twohand: 2, axe: 3, circle: 4, bow: 5, staff: 6, rod: 7,
	chain: 8, blaster: 9, gauntlet: 10, shuriken: 11, glaive: 12
};

const CLASS_ID = {
	warrior: 0, lancer: 1, slayer: 2, berserker: 3, sorcerer: 4, archer: 5, priest: 6,
	elementalist: 7, mystic: 7, soulless: 8, reaper: 8, engineer: 9, gunner: 9,
	fighter: 10, brawler: 10, assassin: 11, ninja: 11, glaiver: 12, valkyrie: 12
};

// Unicast race code = race * 2 + (female ? 1 : 0). Elin is the female Popori.
const RACE_ID = { human: 0, highelf: 1, aman: 2, castanic: 3, popori: 4, elin: 4, baraka: 5 };

const STATE_DIR = path.join(__dirname, "servers");
const SCAN_WAIT_MS = 90000;
// Saved lists from an older version (no mounts and pets, no pet pictures, or footsteps the client has no
// effect for) are rescanned at the next connection.
const SAVE_VERSION = 4;

function cleanName(value) {
	return String(value || "")
		.replace(/<[^>]*>/g, "")
		.replace(/\$BR\$/gi, " ")
		.replace(/\s+/g, " ")
		.trim();
}

function iconName(icon) {
	if (!icon) return "";
	return String(icon).split(".").pop().replace(/\.png$/i, "").toLowerCase();
}

function splitList(value) {
	return String(value || "")
		.split(/[;,\s]+/)
		.map(function (s) { return s.trim().toLowerCase(); })
		.filter(Boolean);
}

function weaponCategory(category) {
	return String(category || "").replace(/^style_/, "");
}

function classesFor(item) {
	const weapon = WEAPON_CLASS[weaponCategory(item.category)];
	if (weapon !== undefined) return [weapon];
	const out = [];
	for (const name of splitList(item.requiredClass)) {
		const id = CLASS_ID[name];
		if (id !== undefined && out.indexOf(id) === -1) out.push(id);
	}
	return out.length ? out.sort(function (a, b) { return a - b; }) : false;
}

function racesFor(item) {
	const races = splitList(item.requiredRace);
	const genders = splitList(item.requiredGender);
	if (!races.length && !genders.length) return false;
	const raceIds = races.length ? races.map(function (r) { return RACE_ID[r]; }) : [0, 1, 2, 3, 4, 5];
	if (raceIds.some(function (id) { return id === undefined; })) return false;
	const out = [];
	for (let i = 0; i < raceIds.length; i++) {
		const race = races[i];
		let sexes = genders.length ? genders.map(function (g) { return g === "female" ? 1 : 0; }) : [0, 1];
		if (race === "elin") sexes = [1];
		for (const sex of sexes) {
			const code = raceIds[i] * 2 + sex;
			if (out.indexOf(code) === -1) out.push(code);
		}
	}
	return out.length ? out.sort(function (a, b) { return a - b; }) : false;
}

function rank(item, name) {
	const period = Number(item.periodInMinute);
	const permanent = !Number.isFinite(period) || period <= 0 || period >= 4000000000;
	const tradeable = !/untradeable/i.test(name || "");
	return (permanent ? 2 : 0) + (tradeable ? 1 : 0);
}

function isJunkName(name) {
	return /^test\b/i.test(name) || /[가-힣]/.test(name);
}

function lookKey(slot, item, name) {
	const look = Number(item.linkLookInfoId) || 0;
	return look > 0 ? slot + ":L" + look : slot + ":N" + String(name || "").toLowerCase();
}

// Skins the client has that Unicast's built-in list for this server does not.
// footEffects: ids in the client's StyleEffectItemData. A footstep without a row there crashes the game when
// worn (2026-12-13, "Gift A for Loyal Players"), so footsteps are only added when the set is known and has them.
function buildExtra(dcItems, names, misc, footEffects) {
	const categories = (misc && misc.categories) || {};
	const byId = new Map();
	for (const item of dcItems) {
		const id = Number(item.id);
		if (id) byId.set(id, item);
	}

	const present = new Set();
	const known = new Set();
	for (const slot of Object.keys(categories)) {
		for (const rawId of categories[slot] || []) {
			const id = Number(rawId);
			present.add(slot + ":" + id);
			const item = byId.get(id);
			if (item) known.add(lookKey(slot, item, cleanName(names.get(id))));
		}
	}

	const chosen = new Map();
	for (const item of dcItems) {
		const slot = SLOT_BY_CATEGORY[item.category];
		if (!slot || !Array.isArray(categories[slot])) continue;
		const id = Number(item.id);
		if (!id || present.has(slot + ":" + id)) continue;
		if (slot === "styleFootprint" && !(footEffects && footEffects.has(id))) continue;
		const name = cleanName(names.get(id));
		const icon = iconName(item.icon);
		if (!name || !icon || isJunkName(name)) continue;
		const key = lookKey(slot, item, name);
		if (known.has(key)) continue;
		const candidate = { id: id, slot: slot, item: item, name: name, icon: icon };
		const prev = chosen.get(key);
		const r1 = rank(item, name);
		const r0 = prev ? rank(prev.item, prev.name) : -1;
		if (!prev || r1 > r0 || (r1 === r0 && id < prev.id)) chosen.set(key, candidate);
	}

	const extra = { items: {}, categories: {} };
	const sorted = Array.from(chosen.values()).sort(function (a, b) { return a.id - b.id; });
	for (const c of sorted) {
		const item = c.item;
		extra.items[String(c.id)] = {
			id: c.id,
			icon: c.icon,
			name: c.name,
			classes: classesFor(item),
			races: racesFor(item),
			dyeable: item.changeColorEnable === true || item.changeColorEnable === 1 || item.changeColorEnable === "True" || item.changeColorEnable === "true",
			nameable: false
		};
		if (!extra.categories[c.slot]) extra.categories[c.slot] = [];
		extra.categories[c.slot].push(c.id);
	}
	return extra;
}

function dropFootsteps(extra) {
	const ids = (extra && extra.categories && extra.categories.styleFootprint) || [];
	ids.forEach(function (id) { delete extra.items[String(id)]; });
	if (extra && extra.categories) delete extra.categories.styleFootprint;
}

function mergeInto(captured, extra) {
	if (!extra) return;
	follow.mergeFollowers(captured, extra);
	if (!captured.data || !captured.data.items || !captured.misc || !captured.misc.categories) return;
	const items = captured.data.items;
	Object.keys(extra.items || {}).forEach(function (id) {
		if (!items[id]) items[id] = extra.items[id];
	});
	Object.keys(extra.categories || {}).forEach(function (slot) {
		const list = captured.misc.categories[slot];
		if (!Array.isArray(list)) return;
		const have = new Set(list.map(Number));
		extra.categories[slot].forEach(function (id) {
			if (!have.has(Number(id))) {
				list.push(Number(id));
				have.add(Number(id));
			}
		});
	});
}

async function loadFromClient(mod) {
	const query = function (attributes) {
		return mod.queryData("/ItemData/Item/", [], true, false, attributes);
	};
	let rows;
	try {
		rows = await query(["id", "category", "icon", "linkLookInfoId", "periodInMinute", "changeColorEnable", "requiredRace", "requiredGender", "requiredClass", "linkSkillId"]);
	} catch (err) {
		rows = await query(["id", "category", "icon", "linkSkillId"]);
	}
	const strings = await mod.queryData("/StrSheet_Item/String/", [], true, false, ["id", "string"]);
	const items = [];
	const books = [];
	for (const row of rows || []) {
		const attrs = row && (row.attributes || row);
		if (!attrs || !attrs.id) continue;
		if (SLOT_BY_CATEGORY[attrs.category]) items.push(attrs);
		else if (attrs.category === "skillbook" && Number(attrs.linkSkillId) > 0) books.push({ id: Number(attrs.id), skill: Number(attrs.linkSkillId) });
	}
	const names = new Map();
	for (const row of strings || []) {
		const attrs = row && (row.attributes || row);
		const id = Number(attrs && attrs.id);
		const name = cleanName(attrs && attrs.string);
		if (id && name && !names.has(id)) names.set(id, name);
	}
	// Footstep effects. If they can't be read, no footsteps are added (null), rather than risk a crash.
	let footEffects = null;
	try {
		const effects = await mod.queryData("/StyleEffectItemData/Item/", [], true, false, ["templateId"]);
		footEffects = new Set();
		for (const row of effects || []) {
			const attrs = row && (row.attributes || row);
			const id = Number(attrs && attrs.templateId);
			if (id) footEffects.add(id);
		}
	} catch (err) {
		console.error("[unicast] could not read footstep effects from the game client; footsteps from the client are skipped");
		console.error(err);
	}
	return { items: items, names: names, books: books, footEffects: footEffects };
}

// ---- which server ----

function serverInfo(mod) {
	let id = 0;
	let name = "";
	try { id = Number(mod.serverId) || 0; } catch (err) {}
	try {
		const list = mod.connection && mod.connection.metadata && mod.connection.metadata.serverList;
		const entry = list && list[id];
		name = entry && entry.name ? String(entry.name) : "";
	} catch (err) {}
	return { id: id, name: name };
}

function serverKey(server, folder) {
	const raw = [folder || "default", server.id || 0, server.name || ""].join("-");
	return raw.replace(/[^a-z0-9_.-]+/gi, "_").replace(/_+/g, "_").slice(0, 120);
}

function readSaved(key) {
	try {
		const saved = JSON.parse(fs.readFileSync(path.join(STATE_DIR, key + ".json"), "utf8"));
		if (saved && saved.items && saved.categories) return saved;
	} catch (err) {}
	return null;
}

function writeSaved(key, payload) {
	try {
		fs.mkdirSync(STATE_DIR, { recursive: true });
		const file = path.join(STATE_DIR, key + ".json");
		const tmp = file + "." + process.pid + ".tmp";
		fs.writeFileSync(tmp, JSON.stringify(payload));
		fs.renameSync(tmp, file);
	} catch (err) {
		console.error("[unicast] could not save the skin list for this server");
		console.error(err);
	}
}

// ---- per connection ----

const states = new WeakMap();

function start(mod, captured) {
	if (!captured || !captured.data || !captured.misc) return null;
	const server = serverInfo(mod);
	const key = serverKey(server, captured.folder);
	// The built-in lists as they are before anything found is added (what the scan compares against).
	const baseline = {
		categories: JSON.parse(JSON.stringify(captured.misc.categories)),
		data: { mounts: {} },
		misc: {
			mounts: JSON.parse(JSON.stringify(captured.misc.mounts || {})),
			canfly: (captured.misc.canfly || []).slice()
		},
		mobs: {}
	};
	Object.keys(captured.data.mounts || {}).forEach(function (id) {
		baseline.data.mounts[id] = { vehicleId: captured.data.mounts[id].vehicleId, name: captured.data.mounts[id].name };
	});
	Object.keys(captured.mobs || {}).forEach(function (id) { baseline.mobs[id] = true; });
	const state = {
		key: key,
		server: server,
		folder: captured.folder,
		extra: null,
		stale: false,
		scanned: false,
		scanning: null,
		stopped: false,
		waiters: [],
		timer: null
	};
	states.set(mod, state);

	const saved = readSaved(key);
	if (saved) {
		state.extra = {
			items: saved.items,
			categories: saved.categories,
			mounts: saved.mounts || {},
			mountSlots: saved.mountSlots || {},
			canfly: saved.canfly || [],
			mobs: saved.mobs || {},
			servants: saved.servants || {}
		};
		state.stale = saved.version !== SAVE_VERSION;
		// Lists saved before version 4 can hold footsteps without an effect (they crash the game when worn):
		// drop all their footsteps until the new scan adds the good ones back.
		if (!(saved.version >= 4)) dropFootsteps(state.extra);
		mergeInto(captured, state.extra);
	}

	function wake() {
		const list = state.waiters.splice(0);
		list.forEach(function (fn) { fn(); });
	}

	async function scan() {
		if (state.stopped || state.scanned) return;
		if (state.scanning) return state.scanning;
		if (typeof mod.queryData !== "function") return;
		state.scanning = (async function () {
			try {
				const loaded = await loadFromClient(mod);
				if (state.stopped) return;
				const extra = buildExtra(loaded.items, loaded.names, baseline, loaded.footEffects);
				let petCounts = null;
				try {
					const client = await follow.loadFollowersFromClient(mod);
					if (state.stopped) return;
					const mounts = follow.buildMounts(client, loaded.books, loaded.names, baseline.data, baseline.misc);
					const pets = captured.mobs ? follow.buildPets(client, baseline.mobs) : { mobs: {}, pets: 0, models: 0 };
					extra.mounts = mounts.mounts;
					extra.mountSlots = mounts.mountSlots;
					extra.canfly = mounts.canfly;
					extra.mobs = pets.mobs;
					extra.servants = pets.servants || {};
					petCounts = pets;
				} catch (err) {
					console.error("[unicast] could not read mounts and pets from the game client");
					console.error(err);
				}
				if (!petCounts && state.extra && state.extra.mobs) {
					// keep what was found last time
					extra.mounts = state.extra.mounts;
					extra.mountSlots = state.extra.mountSlots;
					extra.canfly = state.extra.canfly;
					extra.mobs = state.extra.mobs;
					extra.servants = state.extra.servants || {};
				}
				state.extra = extra;
				state.stale = false;
				state.scanned = true;
				mergeInto(captured, extra);
				const count = Object.keys(extra.items).length;
				const mountCount = Object.keys(extra.mounts || {}).length;
				const petCount = Object.keys(extra.mobs || {}).length;
				writeSaved(key, {
					version: petCounts ? SAVE_VERSION : 1,
					server: server.name,
					serverId: server.id,
					folder: state.folder,
					savedAt: new Date().toISOString(),
					count: count,
					items: extra.items,
					categories: extra.categories,
					mounts: extra.mounts || {},
					mountSlots: extra.mountSlots || {},
					canfly: extra.canfly || [],
					mobs: extra.mobs || {},
					servants: extra.servants || {}
				});
				console.log("[unicast] " + (server.name || "server " + server.id) + ": found on the game client and not in the built-in lists: " +
					count + " skins, " + mountCount + " mounts, " + petCount + " pets" +
					(petCounts ? " (" + petCounts.pets + " pets/partners, " + petCounts.models + " other models)" : ""));
			} catch (err) {
				console.error("[unicast] could not read skins from the game client (will try again at the next login)");
				console.error(err);
			} finally {
				state.scanning = null;
				wake();
			}
		})();
		return state.scanning;
	}

	state.scan = scan;
	// The client interface is already up when a game connection starts; read the skins right away
	// (server/character list), and try again at login if that failed.
	state.timer = setTimeout(function () {
		state.timer = null;
		scan();
	}, 1500);
	if (mod.game && typeof mod.game.on === "function") {
		mod.game.on("enter_game", function () {
			if (!state.scanned) scan();
		});
	}
	return state;
}

function stop(mod) {
	const state = states.get(mod);
	if (!state) return;
	state.stopped = true;
	if (state.timer) clearTimeout(state.timer);
	state.timer = null;
	const list = state.waiters.splice(0);
	list.forEach(function (fn) { fn(); });
	states.delete(mod);
}

// GET auto-items.json for the Unicast window of one connection.
function sendExtra(mod, res) {
	const state = states.get(mod);
	const empty = { items: {}, categories: {} };
	const reply = function () {
		if (res.headersSent) return;
		res.set("Content-Type", "application/json");
		res.set("Cache-Control", "no-store");
		const extra = (state && state.extra) || empty;
		res.end(JSON.stringify(Object.assign({ server: state ? state.server.name : "", folder: state ? state.folder : "" }, extra)));
	};
	if (!state || state.scanned || (state.extra && !state.stale) || state.stopped || typeof mod.queryData !== "function") return reply();
	// First visit to this server: wait for the client read to finish.
	let done = false;
	const finish = function () {
		if (done) return;
		done = true;
		clearTimeout(timer);
		reply();
	};
	const timer = setTimeout(finish, SCAN_WAIT_MS);
	state.waiters.push(finish);
	if (!state.scanning && state.scan) state.scan();
}

module.exports = {
	SLOT_BY_CATEGORY: SLOT_BY_CATEGORY,
	buildExtra: buildExtra,
	mergeInto: mergeInto,
	racesFor: racesFor,
	classesFor: classesFor,
	serverKey: serverKey,
	start: start,
	stop: stop,
	sendExtra: sendExtra
};
