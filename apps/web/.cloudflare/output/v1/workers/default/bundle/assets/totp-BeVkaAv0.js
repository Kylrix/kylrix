import { A as hmac, D as sha256, M as _createHasher, O as sha512, k as HashMD } from "./auth-Yf8khZfg.js";
// ../../node_modules/.pnpm/@noble+hashes@2.5.0/node_modules/@noble/hashes/legacy.js
/**

SHA1 (RFC 3174), MD5 (RFC 1321), and RIPEMD160 legacy, weak hash functions.
RFC 2286 only covers HMAC-RIPEMD160 wrapper material and test vectors,
not the base RIPEMD-160 compression spec.
Don't use them in a new protocol. What "weak" means:

- Collisions can be made with 2^18 effort in MD5, 2^60 in SHA1, 2^80 in RIPEMD160.
- No practical pre-image attacks (only theoretical, 2^123.4)
- HMAC seems kinda ok: https://www.rfc-editor.org/rfc/rfc6151
* @module
*/
/** Initial SHA-1 state from RFC 3174 §6.1. */
var SHA1_IV = /* @__PURE__ */ Uint32Array.from([
	0x67452301,
	0xefcdab89,
	0x98badcfe,
	271733878,
	0xc3d2e1f0
]);
var SHA1_W = /* @__PURE__ */ new Int32Array(/* @__PURE__ */ new ArrayBuffer(64));
/** Internal SHA1 legacy hash class. */
var _SHA1 = class extends HashMD {
	A = SHA1_IV[0] | 0;
	B = SHA1_IV[1] | 0;
	C = SHA1_IV[2] | 0;
	D = SHA1_IV[3] | 0;
	E = SHA1_IV[4] | 0;
	constructor() {
		super(64, 20, 8, false);
	}
	get() {
		const { A, B, C, D, E } = this;
		return [
			A,
			B,
			C,
			D,
			E
		];
	}
	set(A, B, C, D, E) {
		this.A = A | 0;
		this.B = B | 0;
		this.C = C | 0;
		this.D = D | 0;
		this.E = E | 0;
	}
	_cloneInto(to) {
		(to ||= new this.constructor()).set(...this.get());
		return this._cloneIntoMeta(to);
	}
	process(view, offset) {
		for (let i = 0; i < 16; i++, offset += 4) SHA1_W[i] = view.getInt32(offset, false);
		let { A, B, C, D, E } = this;
		let x, W;
		for (let i = 0; i < 15; i += 5) {
			E = (((E + 0x5a827999 | 0) + SHA1_W[i] | 0) + (D ^ B & (C ^ D)) | 0) + (A << 5 | A >>> 27) | 0;
			B = B << 30 | B >>> 2;
			D = (((D + 0x5a827999 | 0) + SHA1_W[i + 1] | 0) + (C ^ A & (B ^ C)) | 0) + (E << 5 | E >>> 27) | 0;
			A = A << 30 | A >>> 2;
			C = (((C + 0x5a827999 | 0) + SHA1_W[i + 2] | 0) + (B ^ E & (A ^ B)) | 0) + (D << 5 | D >>> 27) | 0;
			E = E << 30 | E >>> 2;
			B = (((B + 0x5a827999 | 0) + SHA1_W[i + 3] | 0) + (A ^ D & (E ^ A)) | 0) + (C << 5 | C >>> 27) | 0;
			D = D << 30 | D >>> 2;
			A = (((A + 0x5a827999 | 0) + SHA1_W[i + 4] | 0) + (E ^ C & (D ^ E)) | 0) + (B << 5 | B >>> 27) | 0;
			C = C << 30 | C >>> 2;
		}
		E = (((E + 0x5a827999 | 0) + SHA1_W[15] | 0) + (D ^ B & (C ^ D)) | 0) + (A << 5 | A >>> 27) | 0;
		B = B << 30 | B >>> 2;
		x = SHA1_W[13] ^ SHA1_W[8] ^ SHA1_W[2] ^ SHA1_W[0];
		W = SHA1_W[0] = x << 1 | x >>> 31;
		D = (((D + 0x5a827999 | 0) + W | 0) + (C ^ A & (B ^ C)) | 0) + (E << 5 | E >>> 27) | 0;
		A = A << 30 | A >>> 2;
		x = SHA1_W[14] ^ SHA1_W[9] ^ SHA1_W[3] ^ SHA1_W[1];
		W = SHA1_W[1] = x << 1 | x >>> 31;
		C = (((C + 0x5a827999 | 0) + W | 0) + (B ^ E & (A ^ B)) | 0) + (D << 5 | D >>> 27) | 0;
		E = E << 30 | E >>> 2;
		x = SHA1_W[15] ^ SHA1_W[10] ^ SHA1_W[4] ^ SHA1_W[2];
		W = SHA1_W[2] = x << 1 | x >>> 31;
		B = (((B + 0x5a827999 | 0) + W | 0) + (A ^ D & (E ^ A)) | 0) + (C << 5 | C >>> 27) | 0;
		D = D << 30 | D >>> 2;
		x = SHA1_W[0] ^ SHA1_W[11] ^ SHA1_W[5] ^ SHA1_W[3];
		W = SHA1_W[3] = x << 1 | x >>> 31;
		A = (((A + 0x5a827999 | 0) + W | 0) + (E ^ C & (D ^ E)) | 0) + (B << 5 | B >>> 27) | 0;
		C = C << 30 | C >>> 2;
		for (let i = 20; i < 40; i += 5) {
			x = SHA1_W[i + 13 & 15] ^ SHA1_W[i + 8 & 15] ^ SHA1_W[i + 2 & 15] ^ SHA1_W[i & 15];
			W = SHA1_W[i & 15] = x << 1 | x >>> 31;
			E = (((E + 0x6ed9eba1 | 0) + W | 0) + (B ^ (C ^ D)) | 0) + (A << 5 | A >>> 27) | 0;
			B = B << 30 | B >>> 2;
			x = SHA1_W[i + 14 & 15] ^ SHA1_W[i + 9 & 15] ^ SHA1_W[i + 3 & 15] ^ SHA1_W[i + 1 & 15];
			W = SHA1_W[i + 1 & 15] = x << 1 | x >>> 31;
			D = (((D + 0x6ed9eba1 | 0) + W | 0) + (A ^ (B ^ C)) | 0) + (E << 5 | E >>> 27) | 0;
			A = A << 30 | A >>> 2;
			x = SHA1_W[i + 15 & 15] ^ SHA1_W[i + 10 & 15] ^ SHA1_W[i + 4 & 15] ^ SHA1_W[i + 2 & 15];
			W = SHA1_W[i + 2 & 15] = x << 1 | x >>> 31;
			C = (((C + 0x6ed9eba1 | 0) + W | 0) + (E ^ (A ^ B)) | 0) + (D << 5 | D >>> 27) | 0;
			E = E << 30 | E >>> 2;
			x = SHA1_W[i & 15] ^ SHA1_W[i + 11 & 15] ^ SHA1_W[i + 5 & 15] ^ SHA1_W[i + 3 & 15];
			W = SHA1_W[i + 3 & 15] = x << 1 | x >>> 31;
			B = (((B + 0x6ed9eba1 | 0) + W | 0) + (D ^ (E ^ A)) | 0) + (C << 5 | C >>> 27) | 0;
			D = D << 30 | D >>> 2;
			x = SHA1_W[i + 1 & 15] ^ SHA1_W[i + 12 & 15] ^ SHA1_W[i + 6 & 15] ^ SHA1_W[i + 4 & 15];
			W = SHA1_W[i + 4 & 15] = x << 1 | x >>> 31;
			A = (((A + 0x6ed9eba1 | 0) + W | 0) + (C ^ (D ^ E)) | 0) + (B << 5 | B >>> 27) | 0;
			C = C << 30 | C >>> 2;
		}
		for (let i = 40; i < 60; i += 5) {
			x = SHA1_W[i + 13 & 15] ^ SHA1_W[i + 8 & 15] ^ SHA1_W[i + 2 & 15] ^ SHA1_W[i & 15];
			W = SHA1_W[i & 15] = x << 1 | x >>> 31;
			E = (((E + -0x70e44324 | 0) + W | 0) + (B & C | D & (B | C)) | 0) + (A << 5 | A >>> 27) | 0;
			B = B << 30 | B >>> 2;
			x = SHA1_W[i + 14 & 15] ^ SHA1_W[i + 9 & 15] ^ SHA1_W[i + 3 & 15] ^ SHA1_W[i + 1 & 15];
			W = SHA1_W[i + 1 & 15] = x << 1 | x >>> 31;
			D = (((D + -0x70e44324 | 0) + W | 0) + (A & B | C & (A | B)) | 0) + (E << 5 | E >>> 27) | 0;
			A = A << 30 | A >>> 2;
			x = SHA1_W[i + 15 & 15] ^ SHA1_W[i + 10 & 15] ^ SHA1_W[i + 4 & 15] ^ SHA1_W[i + 2 & 15];
			W = SHA1_W[i + 2 & 15] = x << 1 | x >>> 31;
			C = (((C + -0x70e44324 | 0) + W | 0) + (E & A | B & (E | A)) | 0) + (D << 5 | D >>> 27) | 0;
			E = E << 30 | E >>> 2;
			x = SHA1_W[i & 15] ^ SHA1_W[i + 11 & 15] ^ SHA1_W[i + 5 & 15] ^ SHA1_W[i + 3 & 15];
			W = SHA1_W[i + 3 & 15] = x << 1 | x >>> 31;
			B = (((B + -0x70e44324 | 0) + W | 0) + (D & E | A & (D | E)) | 0) + (C << 5 | C >>> 27) | 0;
			D = D << 30 | D >>> 2;
			x = SHA1_W[i + 1 & 15] ^ SHA1_W[i + 12 & 15] ^ SHA1_W[i + 6 & 15] ^ SHA1_W[i + 4 & 15];
			W = SHA1_W[i + 4 & 15] = x << 1 | x >>> 31;
			A = (((A + -0x70e44324 | 0) + W | 0) + (C & D | E & (C | D)) | 0) + (B << 5 | B >>> 27) | 0;
			C = C << 30 | C >>> 2;
		}
		for (let i = 60; i < 80; i += 5) {
			x = SHA1_W[i + 13 & 15] ^ SHA1_W[i + 8 & 15] ^ SHA1_W[i + 2 & 15] ^ SHA1_W[i & 15];
			W = SHA1_W[i & 15] = x << 1 | x >>> 31;
			E = (((E + -899497514 | 0) + W | 0) + (B ^ (C ^ D)) | 0) + (A << 5 | A >>> 27) | 0;
			B = B << 30 | B >>> 2;
			x = SHA1_W[i + 14 & 15] ^ SHA1_W[i + 9 & 15] ^ SHA1_W[i + 3 & 15] ^ SHA1_W[i + 1 & 15];
			W = SHA1_W[i + 1 & 15] = x << 1 | x >>> 31;
			D = (((D + -899497514 | 0) + W | 0) + (A ^ (B ^ C)) | 0) + (E << 5 | E >>> 27) | 0;
			A = A << 30 | A >>> 2;
			x = SHA1_W[i + 15 & 15] ^ SHA1_W[i + 10 & 15] ^ SHA1_W[i + 4 & 15] ^ SHA1_W[i + 2 & 15];
			W = SHA1_W[i + 2 & 15] = x << 1 | x >>> 31;
			C = (((C + -899497514 | 0) + W | 0) + (E ^ (A ^ B)) | 0) + (D << 5 | D >>> 27) | 0;
			E = E << 30 | E >>> 2;
			x = SHA1_W[i & 15] ^ SHA1_W[i + 11 & 15] ^ SHA1_W[i + 5 & 15] ^ SHA1_W[i + 3 & 15];
			W = SHA1_W[i + 3 & 15] = x << 1 | x >>> 31;
			B = (((B + -899497514 | 0) + W | 0) + (D ^ (E ^ A)) | 0) + (C << 5 | C >>> 27) | 0;
			D = D << 30 | D >>> 2;
			x = SHA1_W[i + 1 & 15] ^ SHA1_W[i + 12 & 15] ^ SHA1_W[i + 6 & 15] ^ SHA1_W[i + 4 & 15];
			W = SHA1_W[i + 4 & 15] = x << 1 | x >>> 31;
			A = (((A + -899497514 | 0) + W | 0) + (C ^ (D ^ E)) | 0) + (B << 5 | B >>> 27) | 0;
			C = C << 30 | C >>> 2;
		}
		this.set(A + this.A | 0, B + this.B | 0, C + this.C | 0, D + this.D | 0, E + this.E | 0);
	}
	roundClean() {
		for (let i = 0; i < 16; i++) SHA1_W[i] = 0;
	}
	destroy() {
		this.destroyed = true;
		this.set(0, 0, 0, 0, 0);
		this.buffer.fill(0);
	}
};
/**
* SHA1 (RFC 3174) legacy hash function. It was cryptographically broken.
* @param msg - message bytes to hash
* @param opts - Reserved hash options.
* @returns Digest bytes.
* @example
* Hash a message with SHA1.
* ```ts
* sha1(new Uint8Array([97, 98, 99]));
* ```
*/
var sha1 = /* @__PURE__ */ _createHasher(() => new _SHA1());
// src/lib/totp.ts
var ALPHABET = "ABCDEFGHIJKLMNOPQRSTUVWXYZ234567";
function base32ToBytes(secret) {
	const clean = secret.replace(/=+$/, "").replace(/\s+/g, "").toUpperCase();
	const bytes = new Uint8Array(Math.floor(clean.length * 5 / 8));
	let bits = 0;
	let value = 0;
	let index = 0;
	for (const char of clean) {
		const digit = ALPHABET.indexOf(char);
		if (digit === -1) continue;
		value = value << 5 | digit;
		bits += 5;
		if (bits >= 8) {
			bytes[index] = value >>> bits - 8 & 255;
			index += 1;
			bits -= 8;
		}
	}
	return bytes.subarray(0, index);
}
function hashFor(algorithm) {
	const normalized = algorithm.toUpperCase().replace(/[^A-Z0-9]/g, "");
	if (normalized.includes("512")) return sha512;
	if (normalized.includes("256")) return sha256;
	return sha1;
}
function generateTotp(secret, options = {}) {
	const step = options.step && options.step > 0 ? options.step : 30;
	const digits = options.digits && options.digits > 0 ? options.digits : 6;
	if (!secret) return "-".repeat(digits);
	const timestamp = options.timestamp ?? Date.now();
	let counter = Math.floor(timestamp / 1e3 / step);
	const counterBytes = /* @__PURE__ */ new Uint8Array(8);
	for (let index = 7; index >= 0; index -= 1) {
		counterBytes[index] = counter & 255;
		counter = Math.floor(counter / 256);
	}
	const digest = hmac(hashFor(options.algorithm ?? "SHA1"), base32ToBytes(secret), counterBytes);
	const offset = digest[digest.length - 1] & 15;
	return (((digest[offset] & 127) << 24 | (digest[offset + 1] & 255) << 16 | (digest[offset + 2] & 255) << 8 | digest[offset + 3] & 255) % 10 ** digits).toString().padStart(digits, "0");
}
function secondsRemaining(step = 30, timestamp = Date.now()) {
	const safeStep = step > 0 ? step : 30;
	return safeStep - Math.floor(timestamp / 1e3) % safeStep;
}
export { secondsRemaining as n, generateTotp as t };
