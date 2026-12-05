"use strict";

const fs = require("fs");
const { start: startDetect, stop: stopDetect } = require("./detect-items");
const { install: installRoutes } = require("./icon-proxy");

// Unicast's main file reads ui/json/<server folder>/data.json, misc.json and mobs.json when each game
// connection starts. Catch those reads for every connection (not only the first one after Toolbox starts),
// so the skins, mounts and pets found on the connected client are added to that connection's own lists.
module.exports = function (modModule) {
	const factory = modModule.exports;

	function catchListReads(captured) {
		const origRead = fs.readFileSync;
		const origParse = JSON.parse;
		const pinned = new Map();
		fs.readFileSync = function (file) {
			const out = origRead.apply(fs, arguments);
			const name = String(file).replace(/\\/g, "/");
			let kind = null;
			if (name.indexOf("/ui/json/") !== -1 && name.endsWith("/data.json")) kind = "data";
			else if (name.indexOf("/ui/json/") !== -1 && name.endsWith("/misc.json")) kind = "misc";
			else if (name.indexOf("/ui/json/") !== -1 && name.endsWith("/mobs.json")) kind = "mobs";
			if (!kind) return out;
			try {
				const text = Buffer.isBuffer(out) ? out.toString("utf8") : String(out);
				const obj = origParse(text);
				captured[kind] = obj;
				captured.folder = name.slice(name.indexOf("/ui/json/") + 9, name.lastIndexOf("/"));
				const pinnedText = JSON.stringify(obj);
				pinned.set(pinnedText, obj);
				return pinnedText;
			} catch (err) {
				return out;
			}
		};
		JSON.parse = function (text, reviver) {
			if (typeof text === "string" && pinned.has(text)) return pinned.get(text);
			return origParse.call(JSON, text, reviver);
		};
		return function restore() {
			fs.readFileSync = origRead;
			JSON.parse = origParse;
			pinned.clear();
		};
	}

	modModule.exports = function (mod) {
		installRoutes(mod);
		const captured = { data: null, misc: null, mobs: null, folder: "" };
		const restore = catchListReads(captured);
		try {
			factory.call(this, mod);
		} finally {
			restore();
		}
		const destructor = this.destructor;
		this.destructor = function () {
			stopDetect(mod);
			if (typeof destructor === "function") return destructor.apply(this, arguments);
		};
		try {
			startDetect(mod, captured);
		} catch (err) {
			console.error("[unicast] skin detection could not start");
			console.error(err);
		}
	};
};
