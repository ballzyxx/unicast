"use strict";

// Mounts and pets the connected game client has that Unicast's built-in lists for this server do not.
//
// Mounts: every player mount skill (SkillData template 9999, type "mount") points at a vehicle. Unicast
// lists one entry per look (vehicle shape), keyed by the mount's skill book item, so new looks are added
// the same way. Vehicles that can fly (VehicleData flyingDataId) go to the flying list and to "canfly",
// which is how the main file tells a flying mount from a ground one when you ride.
//
// Pets: Unicast's pet list (mobs.json) is NPC models keyed "huntingZoneId-templateId". Every pet and
// partner (ServantData) is added under its own name, plus one entry for every NPC model (shape) that
// has an English name and is not in the list yet. The window also gets every pet/partner model with its
// picture (servantIconName) and kind, to show their icons and list them first.

const HANGUL = /[가-힣]/;

function attrsOf(row) {
	return (row && (row.attributes || row)) || {};
}

function kidsOf(row) {
	return row && Array.isArray(row.children) ? row.children : [];
}

function cleanName(value) {
	return String(value || "")
		.replace(/<[^>]*>/g, "")
		.replace(/\$BR\$/gi, " ")
		.replace(/\s+/g, " ")
		.trim();
}

function usableName(name) {
	return !!name && !HANGUL.test(name) && !/^test\b/i.test(name) && !/^\[#?\d+\]$/.test(name) && name.indexOf("{@") === -1;
}

function iconName(icon) {
	if (!icon) return "";
	return String(icon).split(".").pop().replace(/\.png$/i, "").toLowerCase();
}

function hasSpace(name) {
	return /\S\s+\S/.test(name);
}

// "vehicle_cozycapybara_tex" -> "Cozycapybara"
function lookLabel(icon) {
	const words = String(icon || "look")
		.replace(/^(vehicle|trans|icon)_/i, "")
		.replace(/_tex(_dup)?$/i, "")
		.split("_")
		.filter(Boolean)
		.map(function (w) { return w.charAt(0).toUpperCase() + w.slice(1); });
	return words.join(" ") || "Look";
}

// Lower is better: permanent, plain names first.
function nameRank(name) {
	let r = 0;
	if (/\b\d+\s*(day|days|hour|hours|min)\b|\(\d+/i.test(name)) r += 4;
	if (/\b(event|trial|rental|temporary|loan|untradeable|test)\b|\[/i.test(name)) r += 2;
	if (/\bfast\b/i.test(name)) r += 1;
	return r;
}

async function loadFollowersFromClient(mod) {
	const q = function (query, args, children, attrs) {
		return mod.queryData(query, args, true, children, attrs);
	};
	const out = {
		mountSkills: new Map(), // skill id -> vehicle id
		icons: new Map(), // skill id -> { icon, tip }
		vehicles: new Map(), // vehicle id -> { shape, fly, transform }
		servants: [],
		servantNames: new Map(),
		creatureNames: new Map(), // "hz-id" -> name
		npcs: new Map() // "hz-id" -> shape
	};

	const skills = await q("/SkillData/Skill@type=?/", ["mount"], true, ["id", "type", "templateId", "vehicleId"]);
	for (const row of skills || []) {
		const a = attrsOf(row);
		if (Number(a.templateId) !== 9999 || a.type !== "mount") continue;
		let vid = 0;
		for (const c of kidsOf(row)) {
			const ca = attrsOf(c);
			if (ca.vehicleId !== undefined) vid = Number(ca.vehicleId) || 0;
		}
		if (vid) out.mountSkills.set(Number(a.id), vid);
	}

	const icons = await q("/SkillIconData/Icon@class=?/", ["Common"], false, ["skillId", "iconName", "toolTip"]);
	for (const row of icons || []) {
		const a = attrsOf(row);
		const id = Number(a.skillId);
		if (id && out.mountSkills.has(id) && !out.icons.has(id)) out.icons.set(id, { icon: iconName(a.iconName), tip: cleanName(a.toolTip) });
	}

	const vehicles = await q("/VehicleData/Vehicle/", [], false, ["id", "shapeId", "flyingDataId", "isTransFormVehicle"]);
	for (const row of vehicles || []) {
		const a = attrsOf(row);
		const id = Number(a.id);
		if (!id) continue;
		out.vehicles.set(id, {
			shape: Number(a.shapeId) || 0,
			fly: Number(a.flyingDataId) > 0,
			transform: a.isTransFormVehicle === true || a.isTransFormVehicle === "True" || a.isTransFormVehicle === "true"
		});
	}

	const servants = await q("/ServantData/Servant/", [], false, ["id", "type", "huntingZoneId", "npcTemplateId", "defaultName", "servantIconName"]);
	for (const row of servants || []) {
		const a = attrsOf(row);
		const hz = Number(a.huntingZoneId);
		const tpl = Number(a.npcTemplateId);
		if (hz && tpl) out.servants.push({ id: Number(a.id), type: String(a.type || ""), hz: hz, tpl: tpl, nameRef: String(a.defaultName || ""), icon: iconName(a.servantIconName) });
	}
	const servantNames = await q("/StrSheet_Servant/String/", [], false, ["id", "string"]);
	for (const row of servantNames || []) {
		const a = attrsOf(row);
		const name = cleanName(a.string);
		if (a.id !== undefined && name) out.servantNames.set(Number(a.id), name);
	}

	const zones = await q("/StrSheet_Creature/HuntingZone/", [], true, ["id", "templateId", "name"]);
	const zoneIds = [];
	for (const zone of zones || []) {
		const hz = Number(attrsOf(zone).id);
		if (!Number.isFinite(hz)) continue;
		zoneIds.push(hz);
		for (const row of kidsOf(zone)) {
			const a = attrsOf(row);
			const name = cleanName(a.name);
			if (a.templateId !== undefined && name) out.creatureNames.set(hz + "-" + Number(a.templateId), name);
		}
	}
	for (const s of out.servants) if (zoneIds.indexOf(s.hz) === -1) zoneIds.push(s.hz);

	// NPC models, one hunting zone at a time (the zone id is only on the sheet, not on each NPC).
	let next = 0;
	async function worker() {
		while (next < zoneIds.length) {
			const hz = zoneIds[next++];
			let rows;
			try {
				rows = await q("/NpcData@huntingZoneId=?/Template/", [hz], false, ["id", "shapeId"]);
			} catch (err) {
				continue;
			}
			for (const row of rows || []) {
				const a = attrsOf(row);
				const shape = Number(a.shapeId) || 0;
				if (a.id !== undefined && shape) out.npcs.set(hz + "-" + Number(a.id), shape);
			}
		}
	}
	await Promise.all([worker(), worker(), worker(), worker()]);
	return out;
}

// books: [{ id, skill }] (mount skill books from ItemData), names: item id -> item name
function buildMounts(client, books, names, data, misc) {
	const mounts = (data && data.mounts) || {};
	const slots = (misc && misc.mounts) || {};
	const canfly = new Set(((misc && misc.canfly) || []).map(Number));
	const vehicles = client.vehicles;

	const haveLooks = new Set();
	for (const key of Object.keys(mounts)) {
		const v = vehicles.get(Number(mounts[key].vehicleId));
		if (v) haveLooks.add(v.shape + (v.fly ? "F" : "G"));
	}

	const booksBySkill = new Map();
	for (const b of books) {
		if (!client.mountSkills.has(b.skill)) continue;
		if (!booksBySkill.has(b.skill)) booksBySkill.set(b.skill, []);
		booksBySkill.get(b.skill).push(b.id);
	}

	// one group per look
	const groups = new Map();
	const skillIds = Array.from(client.mountSkills.keys()).sort(function (a, b) { return a - b; });
	for (const skill of skillIds) {
		const vid = client.mountSkills.get(skill);
		const v = vehicles.get(vid);
		if (!v || !v.shape || v.transform) continue;
		const look = v.shape + (v.fly ? "F" : "G");
		if (haveLooks.has(look)) continue;
		if (!groups.has(look)) groups.set(look, { fly: v.fly, options: [] });
		const icon = client.icons.get(skill);
		const bookIds = (booksBySkill.get(skill) || []).slice().sort(function (a, b) { return a - b; });
		for (const id of bookIds) {
			const name = cleanName(names.get(id));
			if (usableName(name)) groups.get(look).options.push({ key: id, name: name, vid: vid, icon: icon && icon.icon });
		}
		if (icon && usableName(icon.tip)) groups.get(look).options.push({ key: skill, name: icon.tip, vid: vid, icon: icon.icon, fromSkill: true });
	}

	const extra = { mounts: {}, mountSlots: { uniMountF: [], uniMountG: [] }, canfly: [] };
	let skipped = 0;
	for (const group of groups.values()) {
		const options = group.options.filter(function (o) { return o.icon || !o.fromSkill; });
		if (!options.length) { skipped++; continue; }
		// Real names have a space; tooltips such as "Gryph1", "SnekDragon1A" or "UFO" are placeholders.
		options.sort(function (a, b) {
			return (hasSpace(a.name) ? 0 : 1) - (hasSpace(b.name) ? 0 : 1) ||
				nameRank(a.name) - nameRank(b.name) ||
				(a.fromSkill ? 1 : 0) - (b.fromSkill ? 1 : 0) ||
				a.key - b.key;
		});
		const pick = options.find(function (o) { return !mounts[o.key] && !extra.mounts[o.key]; });
		if (!pick) { skipped++; continue; }
		const icon = pick.icon || (options.find(function (o) { return o.icon; }) || {}).icon || "";
		// Other names of the same look, for the search box (no time-limited copies, no placeholders).
		const aliases = [];
		for (const o of options) {
			if (o.name === pick.name || aliases.indexOf(o.name) !== -1 || aliases.length >= 6) continue;
			if (!hasSpace(o.name) || nameRank(o.name) >= 4 || (o.icon && o.icon !== icon)) continue;
			aliases.push(o.name);
		}
		extra.mounts[String(pick.key)] = { id: pick.key, icon: icon, name: pick.name, vehicleId: pick.vid, aliases: aliases };
		(group.fly ? extra.mountSlots.uniMountF : extra.mountSlots.uniMountG).push(pick.key);
	}

	// Some books share one name across different looks (copied names). Tell those apart by their icon.
	const used = new Map();
	Object.keys(mounts).forEach(function (key) {
		const name = mounts[key] && mounts[key].name;
		if (name) used.set(name, (used.get(name) || 0) + 1);
	});
	Object.keys(extra.mounts).forEach(function (key) {
		const name = extra.mounts[key].name;
		used.set(name, (used.get(name) || 0) + 1);
	});
	const taken = new Set(Object.keys(mounts).map(function (key) { return mounts[key] && mounts[key].name; }));
	Object.keys(extra.mounts).forEach(function (key) {
		const entry = extra.mounts[key];
		if (used.get(entry.name) > 1) {
			const base = entry.name + " (" + lookLabel(entry.icon) + ")";
			let name = base;
			for (let n = 2; taken.has(name); n++) name = base.slice(0, -1) + " " + n + ")";
			entry.aliases.unshift(entry.name);
			entry.name = name;
		}
		taken.add(entry.name);
	});

	// Every flying vehicle a mount skill can summon, so riding one picks your flying look.
	const flying = new Set();
	for (const vid of client.mountSkills.values()) {
		const v = vehicles.get(vid);
		if (v && v.fly && !canfly.has(vid)) flying.add(vid);
	}
	extra.canfly = Array.from(flying).sort(function (a, b) { return a - b; });
	extra.skipped = skipped;
	if (!Array.isArray(slots.uniMountF)) delete extra.mountSlots.uniMountF;
	if (!Array.isArray(slots.uniMountG)) delete extra.mountSlots.uniMountG;
	return extra;
}

function buildPets(client, mobs) {
	const list = mobs || {};
	const haveShapes = new Set();
	for (const key of Object.keys(list)) {
		const shape = client.npcs.get(key);
		if (shape) haveShapes.add(shape);
	}
	const extra = {};
	// Every pet and partner model (also the ones the list already has), with its picture and kind, so the
	// window can show their icons and list them first.
	const servants = {};
	let pets = 0;
	let models = 0;

	// Pets and partners, under their own names.
	const seen = new Set();
	for (const s of client.servants.slice().sort(function (a, b) { return a.id - b.id; })) {
		const key = s.hz + "-" + s.tpl;
		const kind = /partner/i.test(s.type) ? "Partner" : "Pet";
		if (!servants[key]) servants[key] = { kind: kind, icon: s.icon || "" };
		else if (!servants[key].icon && s.icon) servants[key].icon = s.icon;
		if (seen.has(key)) continue;
		seen.add(key);
		const shape = client.npcs.get(key);
		if (shape) haveShapes.add(shape);
		if (list[key]) continue;
		const ref = /^@servant:(\d+)$/i.exec(s.nameRef);
		let name = ref ? client.servantNames.get(Number(ref[1])) : "";
		// a few pets are only named "KR only" / "No EU license"
		if (!usableName(name) || /\b(license|only)\b/i.test(name)) name = client.creatureNames.get(key) || name || "";
		if (!usableName(name)) continue;
		extra[key] = { huntingZoneId: s.hz, templateId: s.tpl, aliases: [kind], name: name + " (" + kind + ")" };
		pets++;
	}
	Object.keys(extra).forEach(function (key) {
		if (servants[key] && servants[key].icon) extra[key].icon = servants[key].icon;
	});

	// Every other NPC model with an English name.
	const byShape = new Map();
	const keys = Array.from(client.npcs.keys()).sort(function (a, b) {
		const x = a.split("-").map(Number);
		const y = b.split("-").map(Number);
		return x[0] - y[0] || x[1] - y[1];
	});
	for (const key of keys) {
		const shape = client.npcs.get(key);
		if (haveShapes.has(shape) || list[key] || extra[key]) continue;
		const name = client.creatureNames.get(key);
		if (!usableName(name)) continue;
		if (!byShape.has(shape)) byShape.set(shape, { key: key, names: [] });
		const g = byShape.get(shape);
		if (g.names.indexOf(name) === -1) g.names.push(name);
	}
	for (const g of byShape.values()) {
		const parts = g.key.split("-").map(Number);
		extra[g.key] = { huntingZoneId: parts[0], templateId: parts[1], aliases: g.names.slice(1, 11), name: g.names[0] };
		models++;
	}
	return { mobs: extra, servants: servants, pets: pets, models: models };
}

function mergeFollowers(captured, extra) {
	if (!extra) return;
	const data = captured.data;
	const misc = captured.misc;
	if (extra.mounts && data && data.mounts && misc && misc.mounts) {
		Object.keys(extra.mounts).forEach(function (key) {
			if (!data.mounts[key]) data.mounts[key] = extra.mounts[key];
		});
		Object.keys(extra.mountSlots || {}).forEach(function (slot) {
			const list = misc.mounts[slot];
			if (!Array.isArray(list)) return;
			const have = new Set(list.map(Number));
			extra.mountSlots[slot].forEach(function (id) {
				if (!have.has(Number(id))) { list.push(Number(id)); have.add(Number(id)); }
			});
		});
	}
	if (Array.isArray(extra.canfly) && misc && Array.isArray(misc.canfly)) {
		const have = new Set(misc.canfly.map(Number));
		extra.canfly.forEach(function (id) {
			if (!have.has(Number(id))) { misc.canfly.push(Number(id)); have.add(Number(id)); }
		});
	}
	if (extra.mobs && captured.mobs) {
		Object.keys(extra.mobs).forEach(function (key) {
			if (!captured.mobs[key]) captured.mobs[key] = extra.mobs[key];
		});
	}
}

module.exports = {
	loadFollowersFromClient: loadFollowersFromClient,
	buildMounts: buildMounts,
	buildPets: buildPets,
	mergeFollowers: mergeFollowers,
	usableName: usableName
};
