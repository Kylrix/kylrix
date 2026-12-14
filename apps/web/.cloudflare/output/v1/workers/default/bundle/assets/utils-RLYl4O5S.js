import { n as __esmMin, r as __exportAll } from "./rolldown-runtime-CYn-dmlW.js";
// ../../node_modules/.pnpm/unenv@2.0.0-rc.24/node_modules/unenv/dist/runtime/node/internal/tty/read-stream.mjs
var ReadStream;
var init_read_stream = __esmMin(() => {
	ReadStream = class {
		fd;
		isRaw = false;
		isTTY = false;
		constructor(fd) {
			this.fd = fd;
		}
		setRawMode(mode) {
			this.isRaw = mode;
			return this;
		}
	};
});
// ../../node_modules/.pnpm/unenv@2.0.0-rc.24/node_modules/unenv/dist/runtime/node/internal/tty/write-stream.mjs
var WriteStream;
var init_write_stream = __esmMin(() => {
	WriteStream = class {
		fd;
		columns = 80;
		rows = 24;
		isTTY = false;
		constructor(fd) {
			this.fd = fd;
		}
		clearLine(dir, callback) {
			callback && callback();
			return false;
		}
		clearScreenDown(callback) {
			callback && callback();
			return false;
		}
		cursorTo(x, y, callback) {
			callback && typeof callback === "function" && callback();
			return false;
		}
		moveCursor(dx, dy, callback) {
			callback && callback();
			return false;
		}
		getColorDepth(env) {
			return 1;
		}
		hasColors(count, env) {
			return false;
		}
		getWindowSize() {
			return [this.columns, this.rows];
		}
		write(str, encoding, cb) {
			if (str instanceof Uint8Array) str = new TextDecoder().decode(str);
			try {
				console.log(str);
			} catch {}
			cb && typeof cb === "function" && cb();
			return false;
		}
	};
});
// ../../node_modules/.pnpm/unenv@2.0.0-rc.24/node_modules/unenv/dist/runtime/node/tty.mjs
var tty_exports = /* @__PURE__ */ __exportAll({
	ReadStream: () => ReadStream,
	WriteStream: () => WriteStream,
	default: () => tty_default,
	isatty: () => isatty
});
var isatty, tty_default;
var init_tty = __esmMin(() => {
	init_read_stream();
	init_write_stream();
	isatty = function() {
		return false;
	};
	tty_default = {
		ReadStream,
		WriteStream,
		isatty
	};
});
// ../../node_modules/.pnpm/unenv@2.0.0-rc.24/node_modules/unenv/dist/runtime/_internal/utils.mjs
/* @__NO_SIDE_EFFECTS__ */
function createNotImplementedError(name) {
	return /* @__PURE__ */ new Error(`[unenv] ${name} is not implemented yet!`);
}
/* @__NO_SIDE_EFFECTS__ */
function notImplemented(name) {
	const fn = () => {
		throw /* @__PURE__ */ createNotImplementedError(name);
	};
	return Object.assign(fn, { __unenv__: true });
}
/* @__NO_SIDE_EFFECTS__ */
function notImplementedAsync(name) {
	const fn = /* @__PURE__ */ notImplemented(name);
	fn.__promisify__ = () => /* @__PURE__ */ notImplemented(name + ".__promisify__");
	fn.native = fn;
	return fn;
}
/* @__NO_SIDE_EFFECTS__ */
function notImplementedClass(name) {
	return class {
		__unenv__ = true;
		constructor() {
			throw new Error(`[unenv] ${name} is not implemented yet!`);
		}
	};
}
var init_utils = __esmMin(() => {});
export { notImplementedClass as a, WriteStream as c, init_read_stream as d, notImplementedAsync as i, init_write_stream as l, init_utils as n, init_tty as o, notImplemented as r, tty_exports as s, createNotImplementedError as t, ReadStream as u };
