import { a as __toCommonJS, i as __requireESM, n as __esmMin, r as __exportAll, t as __commonJSMin } from "./rolldown-runtime-CYn-dmlW.js";
import { a as notImplementedClass, i as notImplementedAsync, o as init_tty, r as notImplemented, s as tty_exports } from "./utils-RLYl4O5S.js";
import * as m$11 from "crypto";
import * as m$10 from "events";
import * as m$9 from "assert";
import * as m$8 from "util";
import * as m$7 from "path";
import * as m$6 from "stream";
import * as m$5 from "buffer";
import * as m$4 from "node:diagnostics_channel";
import * as m$3 from "dns";
import * as m$2 from "net";
import * as m$1 from "tls";
import * as m from "string_decoder";
var PaymentMethod = /* @__PURE__ */ function(PaymentMethod) {
	PaymentMethod["CRYPTO"] = "CRYPTO";
	PaymentMethod["CARD"] = "CARD";
	return PaymentMethod;
}({});
// ../../node_modules/.pnpm/axios@1.22.0_debug@4.4.3_supports-color@10.2.2__supports-color@10.2.2/node_modules/axios/dist/browser/axios.cjs
/*! Axios v1.22.0 Copyright (c) 2026 Matt Zabriskie and contributors */
var require_axios = /* @__PURE__ */ __commonJSMin(((exports, module) => {
	/**
	* Create a bound version of a function with a specified `this` context
	*
	* @param {Function} fn - The function to bind
	* @param {*} thisArg - The value to be passed as the `this` parameter
	* @returns {Function} A new function that will call the original function with the specified `this` context
	*/
	function bind(fn, thisArg) {
		return function wrap() {
			return fn.apply(thisArg, arguments);
		};
	}
	var { toString } = Object.prototype;
	var { getPrototypeOf } = Object;
	var { iterator, toStringTag } = Symbol;
	var hasOwnProperty = (({ hasOwnProperty }) => (obj, prop) => hasOwnProperty.call(obj, prop))(Object.prototype);
	var isUnsafeObjectKey = (prop) => typeof prop === "string" && (prop === "__proto__" || prop === "constructor" || prop === "prototype");
	/**
	* Determine whether an inherited object must be treated as a shared-prototype
	* boundary. Cross-realm Object.prototype objects cannot be distinguished
	* reliably from application-created null-prototype objects because their
	* properties are mutable, so all inherited terminal prototypes are excluded
	* as a fail-closed boundary. A null-prototype source still keeps its own
	* properties, as produced by mergeConfig and other safe materialization paths.
	*
	* @param {*} obj The object to inspect
	* @param {*} prototype The object's prototype
	* @param {boolean} source Whether obj is the original traversal source
	*
	* @returns {boolean} True when obj is a safe prototype traversal boundary
	*/
	var isPrototypeBoundary = (obj, prototype, source) => obj === Object.prototype || !source && prototype === null;
	/**
	* Determine whether an object can retain its identity through code paths that
	* add, replace, and remove config properties without bypassing unsafe-key
	* filtering. Immutable objects, unsafe-key-bearing objects, and objects with
	* accessor or restricted data properties must be materialized instead.
	*
	* @param {*} obj The object to inspect
	*
	* @returns {boolean} True when every own property is safe and fully mutable
	*/
	var isSafeAndFullyMutable = (obj) => {
		if (!Object.isExtensible(obj)) return false;
		const props = Object.getOwnPropertyNames(obj);
		if (Object.getOwnPropertySymbols) props.push(...Object.getOwnPropertySymbols(obj));
		return props.every((prop) => {
			if (isUnsafeObjectKey(prop)) return false;
			const descriptor = Object.getOwnPropertyDescriptor(obj, prop);
			return !!descriptor && descriptor.configurable && descriptor.writable === true;
		});
	};
	/**
	* Walk the prototype chain (excluding the source realm's Object.prototype)
	* looking for an own `prop`. This distinguishes genuine own/inherited members
	* — including class accessors and template prototypes — from members injected
	* via Object.prototype pollution (e.g. `Object.prototype.username = '...'`),
	* which live on Object.prototype itself and are therefore never matched.
	*
	* @param {*} thing The value whose chain to inspect
	* @param {string|symbol} prop The property key to look for
	*
	* @returns {boolean} True when `prop` is owned below Object.prototype
	*/
	var hasOwnInPrototypeChain = (thing, prop) => {
		let obj = thing;
		const seen = [];
		while (obj != null) {
			if (seen.indexOf(obj) !== -1) return false;
			seen.push(obj);
			const prototype = getPrototypeOf(obj);
			if (isPrototypeBoundary(obj, prototype, obj === thing)) return false;
			if (hasOwnProperty(obj, prop)) return true;
			obj = prototype;
		}
		return false;
	};
	/**
	* Read `obj[prop]` only when it is safe from Object.prototype pollution. Own
	* properties and members inherited from a non-Object.prototype source (a class
	* instance or template object) are honored; a value reachable only through a
	* polluted Object.prototype is ignored and `undefined` is returned.
	*
	* @param {*} obj The source object
	* @param {string|symbol} prop The property key to read
	*
	* @returns {*} The resolved value, or undefined when unsafe/absent
	*/
	var getSafeProp = (obj, prop) => obj != null && hasOwnInPrototypeChain(obj, prop) ? obj[prop] : void 0;
	/**
	* Flatten an object and its application-defined prototype chain into a
	* null-prototype object. Members inherited only from the source realm's
	* Object.prototype are deliberately excluded, while class/template members
	* below that boundary are preserved.
	*
	* @param {*} thing The value to flatten
	*
	* @returns {*} A null-prototype copy, or the original value when it is already
	* structurally safe or is not an object
	*/
	var toSafeFlatObject = (thing) => {
		if (thing == null || typeof thing !== "object" && typeof thing !== "function") return thing;
		const sourcePrototype = getPrototypeOf(thing);
		if (sourcePrototype === null && isSafeAndFullyMutable(thing)) return thing;
		const result = Object.create(null);
		const merged = Object.create(null);
		const seen = [];
		let current = thing;
		while (current != null) {
			if (seen.indexOf(current) !== -1) break;
			seen.push(current);
			const prototype = current === thing ? sourcePrototype : getPrototypeOf(current);
			if (isPrototypeBoundary(current, prototype, current === thing)) break;
			const props = Object.getOwnPropertyNames(current);
			if (Object.getOwnPropertySymbols) props.push(...Object.getOwnPropertySymbols(current));
			for (const prop of props) {
				if (isUnsafeObjectKey(prop)) continue;
				if (!hasOwnProperty(merged, prop)) {
					result[prop] = thing[prop];
					merged[prop] = true;
				}
			}
			current = prototype;
		}
		return result;
	};
	var kindOf = ((cache) => (thing) => {
		const str = toString.call(thing);
		return cache[str] || (cache[str] = str.slice(8, -1).toLowerCase());
	})(Object.create(null));
	var kindOfTest = (type) => {
		type = type.toLowerCase();
		return (thing) => kindOf(thing) === type;
	};
	var typeOfTest = (type) => (thing) => typeof thing === type;
	/**
	* Determine if a value is a non-null object
	*
	* @param {Object} val The value to test
	*
	* @returns {boolean} True if value is an Array, otherwise false
	*/
	var { isArray } = Array;
	/**
	* Determine if a value is undefined
	*
	* @param {*} val The value to test
	*
	* @returns {boolean} True if the value is undefined, otherwise false
	*/
	var isUndefined = typeOfTest("undefined");
	/**
	* Determine if a value is a Buffer
	*
	* @param {*} val The value to test
	*
	* @returns {boolean} True if value is a Buffer, otherwise false
	*/
	function isBuffer(val) {
		return val !== null && !isUndefined(val) && val.constructor !== null && !isUndefined(val.constructor) && isFunction$1(val.constructor.isBuffer) && val.constructor.isBuffer(val);
	}
	/**
	* Determine if a value is an ArrayBuffer
	*
	* @param {*} val The value to test
	*
	* @returns {boolean} True if value is an ArrayBuffer, otherwise false
	*/
	var isArrayBuffer = kindOfTest("ArrayBuffer");
	/**
	* Determine if a value is a view on an ArrayBuffer
	*
	* @param {*} val The value to test
	*
	* @returns {boolean} True if value is a view on an ArrayBuffer, otherwise false
	*/
	function isArrayBufferView(val) {
		let result;
		if (typeof ArrayBuffer !== "undefined" && ArrayBuffer.isView) result = ArrayBuffer.isView(val);
		else result = val && val.buffer && isArrayBuffer(val.buffer);
		return result;
	}
	/**
	* Determine if a value is a String
	*
	* @param {*} val The value to test
	*
	* @returns {boolean} True if value is a String, otherwise false
	*/
	var isString = typeOfTest("string");
	/**
	* Determine if a value is a Function
	*
	* @param {*} val The value to test
	* @returns {boolean} True if value is a Function, otherwise false
	*/
	var isFunction$1 = typeOfTest("function");
	/**
	* Determine if a value is a Number
	*
	* @param {*} val The value to test
	*
	* @returns {boolean} True if value is a Number, otherwise false
	*/
	var isNumber = typeOfTest("number");
	/**
	* Determine if a value is an Object
	*
	* @param {*} thing The value to test
	*
	* @returns {boolean} True if value is an Object, otherwise false
	*/
	var isObject = (thing) => thing !== null && typeof thing === "object";
	/**
	* Determine if a value is a Boolean
	*
	* @param {*} thing The value to test
	* @returns {boolean} True if value is a Boolean, otherwise false
	*/
	var isBoolean = (thing) => thing === true || thing === false;
	/**
	* Determine if a value is a plain Object
	*
	* @param {*} val The value to test
	*
	* @returns {boolean} True if value is a plain Object, otherwise false
	*/
	var isPlainObject = (val) => {
		if (!isObject(val)) return false;
		const prototype = getPrototypeOf(val);
		return (prototype === null || prototype === Object.prototype || getPrototypeOf(prototype) === null) && (isPrototypeBoundary(val, prototype, true) || !hasOwnProperty(val, toStringTag) && !hasOwnProperty(val, iterator));
	};
	/**
	* Determine if a value is an empty object (safely handles Buffers)
	*
	* @param {*} val The value to test
	*
	* @returns {boolean} True if value is an empty object, otherwise false
	*/
	var isEmptyObject = (val) => {
		if (!isObject(val) || isBuffer(val)) return false;
		try {
			return Object.keys(val).length === 0 && Object.getPrototypeOf(val) === Object.prototype;
		} catch (e) {
			return false;
		}
	};
	/**
	* Determine if a value is a Date
	*
	* @param {*} val The value to test
	*
	* @returns {boolean} True if value is a Date, otherwise false
	*/
	var isDate = kindOfTest("Date");
	/**
	* Determine if a value is a File
	*
	* @param {*} val The value to test
	*
	* @returns {boolean} True if value is a File, otherwise false
	*/
	var isFile = kindOfTest("File");
	/**
	* Determine if a value is a React Native Blob
	* React Native "blob": an object with a `uri` attribute. Optionally, it can
	* also have a `name` and `type` attribute to specify filename and content type
	*
	* @see https://github.com/facebook/react-native/blob/26684cf3adf4094eb6c405d345a75bf8c7c0bf88/Libraries/Network/FormData.js#L68-L71
	*
	* @param {*} value The value to test
	*
	* @returns {boolean} True if value is a React Native Blob, otherwise false
	*/
	var isReactNativeBlob = (value) => {
		return !!(value && typeof value.uri !== "undefined");
	};
	/**
	* Determine if environment is React Native
	* ReactNative `FormData` has a non-standard `getParts()` method
	*
	* @param {*} formData The formData to test
	*
	* @returns {boolean} True if environment is React Native, otherwise false
	*/
	var isReactNative = (formData) => formData && typeof formData.getParts !== "undefined";
	/**
	* Determine if a value is a Blob
	*
	* @param {*} val The value to test
	*
	* @returns {boolean} True if value is a Blob, otherwise false
	*/
	var isBlob = kindOfTest("Blob");
	/**
	* Determine if a value is a FileList
	*
	* @param {*} val The value to test
	*
	* @returns {boolean} True if value is a FileList, otherwise false
	*/
	var isFileList = kindOfTest("FileList");
	var isSet = kindOfTest("Set");
	/**
	* Determine if a value is a Stream
	*
	* @param {*} val The value to test
	*
	* @returns {boolean} True if value is a Stream, otherwise false
	*/
	var isStream = (val) => isObject(val) && isFunction$1(val.pipe);
	/**
	* Determine if a value is a FormData
	*
	* @param {*} thing The value to test
	*
	* @returns {boolean} True if value is an FormData, otherwise false
	*/
	function getGlobal() {
		if (typeof globalThis !== "undefined") return globalThis;
		if (typeof self !== "undefined") return self;
		if (typeof window !== "undefined") return window;
		if (typeof global !== "undefined") return global;
		return {};
	}
	var G = getGlobal();
	var FormDataCtor = typeof G.FormData !== "undefined" ? G.FormData : void 0;
	var isFormData = (thing) => {
		if (!thing) return false;
		if (FormDataCtor && thing instanceof FormDataCtor) return true;
		const proto = getPrototypeOf(thing);
		if (!proto || proto === Object.prototype) return false;
		if (!isFunction$1(thing.append)) return false;
		const kind = kindOf(thing);
		return kind === "formdata" || kind === "object" && isFunction$1(thing.toString) && thing.toString() === "[object FormData]";
	};
	/**
	* Determine if a value is a URLSearchParams object
	*
	* @param {*} val The value to test
	*
	* @returns {boolean} True if value is a URLSearchParams object, otherwise false
	*/
	var isURLSearchParams = kindOfTest("URLSearchParams");
	var [isReadableStream, isRequest, isResponse, isHeaders] = [
		"ReadableStream",
		"Request",
		"Response",
		"Headers"
	].map(kindOfTest);
	/**
	* Trim excess whitespace off the beginning and end of a string
	*
	* @param {String} str The String to trim
	*
	* @returns {String} The String freed of excess whitespace
	*/
	var trim = (str) => {
		return str.trim ? str.trim() : str.replace(/^[\s\uFEFF\xA0]+|[\s\uFEFF\xA0]+$/g, "");
	};
	/**
	* Iterate over an Array or an Object invoking a function for each item.
	*
	* If `obj` is an Array callback will be called passing
	* the value, index, and complete array for each item.
	*
	* If 'obj' is an Object callback will be called passing
	* the value, key, and complete object for each property.
	*
	* @param {Object|Array<unknown>} obj The object to iterate
	* @param {Function} fn The callback to invoke for each item
	*
	* @param {Object} [options]
	* @param {Boolean} [options.allOwnKeys = false]
	* @returns {any}
	*/
	function forEach(obj, fn, { allOwnKeys = false } = {}) {
		if (obj === null || typeof obj === "undefined") return;
		let i;
		let l;
		if (typeof obj !== "object") obj = [obj];
		if (isArray(obj)) for (i = 0, l = obj.length; i < l; i++) fn.call(null, obj[i], i, obj);
		else {
			if (isBuffer(obj)) return;
			const keys = allOwnKeys ? Object.getOwnPropertyNames(obj) : Object.keys(obj);
			const len = keys.length;
			let key;
			for (i = 0; i < len; i++) {
				key = keys[i];
				fn.call(null, obj[key], key, obj);
			}
		}
	}
	/**
	* Finds a key in an object, case-insensitive, returning the actual key name.
	* Returns null if the object is a Buffer or if no match is found.
	*
	* @param {Object} obj - The object to search.
	* @param {string} key - The key to find (case-insensitive).
	* @returns {?string} The actual key name if found, otherwise null.
	*/
	function findKey(obj, key) {
		if (isBuffer(obj)) return null;
		key = key.toLowerCase();
		const keys = Object.keys(obj);
		let i = keys.length;
		let _key;
		while (i-- > 0) {
			_key = keys[i];
			if (key === _key.toLowerCase()) return _key;
		}
		return null;
	}
	var _global = (() => {
		if (typeof globalThis !== "undefined") return globalThis;
		return typeof self !== "undefined" ? self : typeof window !== "undefined" ? window : global;
	})();
	var isContextDefined = (context) => !isUndefined(context) && context !== _global;
	/**
	* Accepts varargs expecting each argument to be an object, then
	* immutably merges the properties of each object and returns result.
	*
	* When multiple objects contain the same key the later object in
	* the arguments list will take precedence.
	*
	* Example:
	*
	* ```js
	* const result = merge({foo: 123}, {foo: 456});
	* console.log(result.foo); // outputs 456
	* ```
	*
	* @param {Object} obj1 Object to merge
	*
	* @returns {Object} Result of all merge properties
	*/
	function merge(...objs) {
		const { caseless, skipUndefined } = isContextDefined(this) && this || {};
		const result = {};
		const lowerCaseKeys = caseless ? Object.create(null) : null;
		const assignValue = (val, key) => {
			if (key === "__proto__" || key === "constructor" || key === "prototype") return;
			let targetKey = key;
			if (lowerCaseKeys && typeof key === "string") {
				const lowerKey = key.toLowerCase();
				const knownKey = lowerCaseKeys[lowerKey];
				if (knownKey !== void 0 && hasOwnProperty(result, knownKey)) targetKey = knownKey;
				else lowerCaseKeys[lowerKey] = key;
			}
			const existing = hasOwnProperty(result, targetKey) ? result[targetKey] : void 0;
			if (isPlainObject(existing) && isPlainObject(val)) result[targetKey] = merge(existing, val);
			else if (isPlainObject(val)) result[targetKey] = merge({}, val);
			else if (isArray(val)) result[targetKey] = val.slice();
			else if (!skipUndefined || !isUndefined(val)) result[targetKey] = val;
		};
		for (let i = 0, l = objs.length; i < l; i++) {
			const source = objs[i];
			if (!source || isBuffer(source)) continue;
			forEach(source, assignValue);
			if (typeof source !== "object" || isArray(source) || !Object.getOwnPropertySymbols) continue;
			const symbols = Object.getOwnPropertySymbols(source);
			for (let j = 0; j < symbols.length; j++) {
				const symbol = symbols[j];
				if (propertyIsEnumerable.call(source, symbol)) assignValue(source[symbol], symbol);
			}
		}
		return result;
	}
	/**
	* Extends object a by mutably adding to it the properties of object b.
	*
	* @param {Object} a The object to be extended
	* @param {Object} b The object to copy properties from
	* @param {Object} thisArg The object to bind function to
	*
	* @param {Object} [options]
	* @param {Boolean} [options.allOwnKeys]
	* @returns {Object} The resulting value of object a
	*/
	var extend = (a, b, thisArg, { allOwnKeys } = {}) => {
		forEach(b, (val, key) => {
			if (thisArg && isFunction$1(val)) Object.defineProperty(a, key, {
				__proto__: null,
				value: bind(val, thisArg),
				writable: true,
				enumerable: true,
				configurable: true
			});
			else Object.defineProperty(a, key, {
				__proto__: null,
				value: val,
				writable: true,
				enumerable: true,
				configurable: true
			});
		}, { allOwnKeys });
		return a;
	};
	/**
	* Remove byte order marker. This catches EF BB BF (the UTF-8 BOM)
	*
	* @param {string} content with BOM
	*
	* @returns {string} content value without BOM
	*/
	var stripBOM = (content) => {
		if (content.charCodeAt(0) === 65279) content = content.slice(1);
		return content;
	};
	/**
	* Inherit the prototype methods from one constructor into another
	* @param {function} constructor
	* @param {function} superConstructor
	* @param {object} [props]
	* @param {object} [descriptors]
	*
	* @returns {void}
	*/
	var inherits = (constructor, superConstructor, props, descriptors) => {
		constructor.prototype = Object.create(superConstructor.prototype, descriptors);
		Object.defineProperty(constructor.prototype, "constructor", {
			__proto__: null,
			value: constructor,
			writable: true,
			enumerable: false,
			configurable: true
		});
		Object.defineProperty(constructor, "super", {
			__proto__: null,
			value: superConstructor.prototype
		});
		props && Object.assign(constructor.prototype, props);
	};
	/**
	* Resolve object with deep prototype chain to a flat object
	* @param {Object} sourceObj source object
	* @param {Object} [destObj]
	* @param {Function|Boolean} [filter]
	* @param {Function} [propFilter]
	*
	* @returns {Object}
	*/
	var toFlatObject = (sourceObj, destObj, filter, propFilter) => {
		let props;
		let i;
		let prop;
		const merged = {};
		destObj = destObj || {};
		if (sourceObj == null) return destObj;
		do {
			props = Object.getOwnPropertyNames(sourceObj);
			i = props.length;
			while (i-- > 0) {
				prop = props[i];
				if ((!propFilter || propFilter(prop, sourceObj, destObj)) && !merged[prop]) {
					destObj[prop] = sourceObj[prop];
					merged[prop] = true;
				}
			}
			sourceObj = filter !== false && getPrototypeOf(sourceObj);
		} while (sourceObj && (!filter || filter(sourceObj, destObj)) && sourceObj !== Object.prototype);
		return destObj;
	};
	/**
	* Determines whether a string ends with the characters of a specified string
	*
	* @param {String} str
	* @param {String} searchString
	* @param {Number} [position= 0]
	*
	* @returns {boolean}
	*/
	var endsWith = (str, searchString, position) => {
		str = String(str);
		if (position === void 0 || position > str.length) position = str.length;
		position -= searchString.length;
		const lastIndex = str.indexOf(searchString, position);
		return lastIndex !== -1 && lastIndex === position;
	};
	/**
	* Returns new array from array like object or null if failed
	*
	* @param {*} [thing]
	*
	* @returns {?Array}
	*/
	var toArray = (thing) => {
		if (!thing) return null;
		if (isArray(thing)) return thing;
		let i = thing.length;
		if (!Number.isSafeInteger(i) || i < 0 || i > 0xffffffff) return null;
		const indexes = /* @__PURE__ */ new Set();
		const seen = /* @__PURE__ */ new Set();
		let source = thing;
		while (source != null && indexes.size < i) {
			if (seen.has(source)) return null;
			seen.add(source);
			const prototype = getPrototypeOf(source);
			if (isPrototypeBoundary(source, prototype, source === thing)) break;
			Object.getOwnPropertyNames(source).forEach((key) => {
				const index = +key;
				if (Number.isInteger(index) && index >= 0 && index < i && String(index) === key && hasOwnProperty(source, key)) indexes.add(index);
			});
			source = prototype;
		}
		if (indexes.size !== i) return null;
		const arr = new Array(i);
		while (i-- > 0) arr[i] = thing[i];
		return arr;
	};
	/**
	* Checking if the Uint8Array exists and if it does, it returns a function that checks if the
	* thing passed in is an instance of Uint8Array
	*
	* @param {TypedArray}
	*
	* @returns {Array}
	*/
	var isTypedArray = ((TypedArray) => {
		return (thing) => {
			return TypedArray && thing instanceof TypedArray;
		};
	})(typeof Uint8Array !== "undefined" && getPrototypeOf(Uint8Array));
	/**
	* For each entry in the object, call the function with the key and value.
	*
	* @param {Object<any, any>} obj - The object to iterate over.
	* @param {Function} fn - The function to call for each entry.
	*
	* @returns {void}
	*/
	var forEachEntry = (obj, fn) => {
		const _iterator = (obj && obj[iterator]).call(obj);
		let result;
		while ((result = _iterator.next()) && !result.done) {
			const pair = result.value;
			fn.call(obj, pair[0], pair[1]);
		}
	};
	/**
	* It takes a regular expression and a string, and returns an array of all the matches
	*
	* @param {string} regExp - The regular expression to match against.
	* @param {string} str - The string to search.
	*
	* @returns {Array<boolean>}
	*/
	var matchAll = (regExp, str) => {
		let matches;
		const arr = [];
		while ((matches = regExp.exec(str)) !== null) arr.push(matches);
		return arr;
	};
	var isHTMLForm = kindOfTest("HTMLFormElement");
	var toCamelCase = (str) => {
		return str.toLowerCase().replace(/[-_\s]([a-z\d])(\w*)/g, function replacer(m, p1, p2) {
			return p1.toUpperCase() + p2;
		});
	};
	var { propertyIsEnumerable } = Object.prototype;
	/**
	* Determine if a value is a RegExp object
	*
	* @param {*} val The value to test
	*
	* @returns {boolean} True if value is a RegExp object, otherwise false
	*/
	var isRegExp = kindOfTest("RegExp");
	var reduceDescriptors = (obj, reducer) => {
		const descriptors = Object.getOwnPropertyDescriptors(obj);
		const reducedDescriptors = {};
		forEach(descriptors, (descriptor, name) => {
			let ret;
			if ((ret = reducer(descriptor, name, obj)) !== false) reducedDescriptors[name] = ret || descriptor;
		});
		Object.defineProperties(obj, reducedDescriptors);
	};
	/**
	* Makes all methods read-only
	* @param {Object} obj
	*/
	var freezeMethods = (obj) => {
		reduceDescriptors(obj, (descriptor, name) => {
			if (isFunction$1(obj) && [
				"arguments",
				"caller",
				"callee"
			].includes(name)) return false;
			if (!isFunction$1(obj[name])) return;
			descriptor.enumerable = false;
			if ("writable" in descriptor) {
				descriptor.writable = false;
				return;
			}
			if (!descriptor.set) descriptor.set = () => {
				throw Error("Can not rewrite read-only method '" + name + "'");
			};
		});
	};
	/**
	* Converts an array or a delimited string into an object set with values as keys and true as values.
	* Useful for fast membership checks.
	*
	* @param {Array|string} arrayOrString - The array or string to convert.
	* @param {string} delimiter - The delimiter to use if input is a string.
	* @returns {Object} An object with keys from the array or string, values set to true.
	*/
	var toObjectSet = (arrayOrString, delimiter) => {
		const obj = {};
		const define = (arr) => {
			arr.forEach((value) => {
				obj[value] = true;
			});
		};
		isArray(arrayOrString) ? define(arrayOrString) : define(String(arrayOrString).split(delimiter));
		return obj;
	};
	var noop = () => {};
	var toFiniteNumber = (value, defaultValue) => {
		return value != null && Number.isFinite(value = +value) ? value : defaultValue;
	};
	/**
	* If the thing is a FormData object, return true, otherwise return false.
	*
	* @param {unknown} thing - The thing to check.
	*
	* @returns {boolean}
	*/
	function isSpecCompliantForm(thing) {
		return !!(thing && isFunction$1(thing.append) && thing[toStringTag] === "FormData" && thing[iterator]);
	}
	/**
	* Recursively converts an object to a JSON-compatible object, handling circular references and Buffers.
	*
	* @param {Object} obj - The object to convert.
	* @returns {Object} The JSON-compatible object.
	*/
	var toJSONObject = (obj) => {
		const visited = /* @__PURE__ */ new WeakSet();
		const visit = (source) => {
			if (isObject(source)) {
				if (visited.has(source)) return;
				if (isBuffer(source)) return source;
				if (!("toJSON" in source)) {
					visited.add(source);
					let target;
					if (isSet(source)) {
						target = [];
						for (const value of source) {
							const reducedValue = visit(value);
							!isUndefined(reducedValue) && target.push(reducedValue);
						}
					} else {
						target = isArray(source) ? [] : {};
						forEach(source, (value, key) => {
							const reducedValue = visit(value);
							!isUndefined(reducedValue) && (target[key] = reducedValue);
						});
					}
					visited.delete(source);
					return target;
				}
			}
			return source;
		};
		return visit(obj);
	};
	/**
	* Determines if a value is an async function.
	*
	* @param {*} thing - The value to test.
	* @returns {boolean} True if value is an async function, otherwise false.
	*/
	var isAsyncFn = kindOfTest("AsyncFunction");
	/**
	* Determines if a value is thenable (has then and catch methods).
	*
	* @param {*} thing - The value to test.
	* @returns {boolean} True if value is thenable, otherwise false.
	*/
	var isThenable = (thing) => thing && (isObject(thing) || isFunction$1(thing)) && isFunction$1(thing.then) && isFunction$1(thing.catch);
	/**
	* Provides a cross-platform setImmediate implementation.
	* Uses native setImmediate if available, otherwise falls back to postMessage or setTimeout.
	*
	* @param {boolean} setImmediateSupported - Whether setImmediate is supported.
	* @param {boolean} postMessageSupported - Whether postMessage is supported.
	* @returns {Function} A function to schedule a callback asynchronously.
	*/
	var _setImmediate = ((setImmediateSupported, postMessageSupported) => {
		if (setImmediateSupported) return setImmediate;
		return postMessageSupported ? ((token, callbacks) => {
			_global.addEventListener("message", ({ source, data }) => {
				if (source === _global && data === token) callbacks.length && callbacks.shift()();
			}, false);
			return (cb) => {
				callbacks.push(cb);
				_global.postMessage(token, "*");
			};
		})(`axios@${Math.random()}`, []) : (cb) => setTimeout(cb);
	})(typeof setImmediate === "function", isFunction$1(_global.postMessage));
	/**
	* Schedules a microtask or asynchronous callback as soon as possible.
	* Uses queueMicrotask if available, otherwise falls back to process.nextTick or _setImmediate.
	*
	* @type {Function}
	*/
	var asap = typeof queueMicrotask !== "undefined" ? queueMicrotask.bind(_global) : typeof process !== "undefined" && process.nextTick || _setImmediate;
	var isIterable = (thing) => thing != null && isFunction$1(thing[iterator]);
	/**
	* Determine if a value is iterable via an iterator that is NOT sourced solely
	* from a polluted Object.prototype. Use this instead of `isIterable` whenever
	* the iterable comes from untrusted input (e.g. user-supplied header sources),
	* so `Object.prototype[Symbol.iterator] = ...` cannot turn an ordinary object
	* into an attacker-controlled entries iterator.
	*
	* @param {*} thing The value to test
	*
	* @returns {boolean} True if value has a non-polluted iterator
	*/
	var isSafeIterable = (thing) => thing != null && hasOwnInPrototypeChain(thing, iterator) && isIterable(thing);
	var utils$1 = {
		isArray,
		isArrayBuffer,
		isBuffer,
		isFormData,
		isArrayBufferView,
		isString,
		isNumber,
		isBoolean,
		isObject,
		isPlainObject,
		isEmptyObject,
		isReadableStream,
		isRequest,
		isResponse,
		isHeaders,
		isUndefined,
		isDate,
		isFile,
		isReactNativeBlob,
		isReactNative,
		isBlob,
		isRegExp,
		isFunction: isFunction$1,
		isStream,
		isURLSearchParams,
		isTypedArray,
		isFileList,
		forEach,
		merge,
		extend,
		trim,
		stripBOM,
		inherits,
		toFlatObject,
		kindOf,
		kindOfTest,
		endsWith,
		toArray,
		forEachEntry,
		matchAll,
		isHTMLForm,
		hasOwnProperty,
		hasOwnProp: hasOwnProperty,
		hasOwnInPrototypeChain,
		getSafeProp,
		toSafeFlatObject,
		reduceDescriptors,
		freezeMethods,
		toObjectSet,
		toCamelCase,
		noop,
		toFiniteNumber,
		findKey,
		global: _global,
		isContextDefined,
		isSpecCompliantForm,
		toJSONObject,
		isAsyncFn,
		isThenable,
		setImmediate: _setImmediate,
		asap,
		isIterable,
		isSafeIterable
	};
	var ignoreDuplicateOf = utils$1.toObjectSet([
		"age",
		"authorization",
		"content-length",
		"content-type",
		"etag",
		"expires",
		"from",
		"host",
		"if-modified-since",
		"if-unmodified-since",
		"last-modified",
		"location",
		"max-forwards",
		"proxy-authorization",
		"referer",
		"retry-after",
		"user-agent"
	]);
	/**
	* Parse headers into an object
	*
	* ```
	* Date: Wed, 27 Aug 2014 08:58:49 GMT
	* Content-Type: application/json
	* Connection: keep-alive
	* Transfer-Encoding: chunked
	* ```
	*
	* @param {String} rawHeaders Headers needing to be parsed
	*
	* @returns {Object} Headers parsed into an object
	*/
	var parseHeaders = (rawHeaders) => {
		const parsed = Object.create(null);
		let key;
		let val;
		let i;
		rawHeaders && rawHeaders.split("\n").forEach(function parser(line) {
			i = line.indexOf(":");
			key = line.substring(0, i).trim().toLowerCase();
			val = line.substring(i + 1).trim();
			const hasKey = utils$1.hasOwnProp(parsed, key);
			if (!key || hasKey && utils$1.hasOwnProp(ignoreDuplicateOf, key)) return;
			if (key === "set-cookie") {
				if (hasKey) parsed[key].push(val);
				else parsed[key] = [val];
			} else parsed[key] = hasKey ? parsed[key] + ", " + val : val;
		});
		return parsed;
	};
	function trimSPorHTAB(str) {
		let start = 0;
		let end = str.length;
		while (start < end) {
			const code = str.charCodeAt(start);
			if (code !== 9 && code !== 32) break;
			start += 1;
		}
		while (end > start) {
			const code = str.charCodeAt(end - 1);
			if (code !== 9 && code !== 32) break;
			end -= 1;
		}
		return start === 0 && end === str.length ? str : str.slice(start, end);
	}
	var INVALID_UNICODE_HEADER_VALUE_CHARS = /* @__PURE__ */ new RegExp("[\\u0000-\\u0008\\u000a-\\u001f\\u007f]+", "g");
	var INVALID_BYTE_STRING_HEADER_VALUE_CHARS = /* @__PURE__ */ new RegExp("[^\\u0009\\u0020-\\u007e\\u0080-\\u00ff]+", "g");
	function sanitizeValue(value, invalidChars) {
		if (utils$1.isArray(value)) return value.map((item) => sanitizeValue(item, invalidChars));
		return trimSPorHTAB(String(value).replace(invalidChars, ""));
	}
	var sanitizeHeaderValue = (value) => sanitizeValue(value, INVALID_UNICODE_HEADER_VALUE_CHARS);
	var sanitizeByteStringHeaderValue = (value) => sanitizeValue(value, INVALID_BYTE_STRING_HEADER_VALUE_CHARS);
	function toByteStringHeaderObject(headers) {
		const byteStringHeaders = Object.create(null);
		utils$1.forEach(headers.toJSON(), (value, header) => {
			byteStringHeaders[header] = sanitizeByteStringHeaderValue(value);
		});
		return byteStringHeaders;
	}
	var $internals$1 = Symbol("internals");
	function normalizeHeader(header) {
		return header && String(header).trim().toLowerCase();
	}
	function normalizeValue(value) {
		if (value === false || value == null) return value;
		return utils$1.isArray(value) ? value.map(normalizeValue) : sanitizeHeaderValue(String(value));
	}
	function parseTokens(str) {
		const tokens = Object.create(null);
		const tokensRE = /([^\s,;=]+)\s*(?:=\s*([^,;]+))?/g;
		let match;
		while (match = tokensRE.exec(str)) tokens[match[1]] = match[2];
		return tokens;
	}
	var parameterNameRE = /^[!#$%&'*+\-.^_`|~0-9A-Za-z]+$/;
	function trimOWS(value) {
		let start = 0;
		let end = value.length;
		while (start < end) {
			const code = value.charCodeAt(start);
			if (code !== 9 && code !== 32) break;
			start += 1;
		}
		while (end > start) {
			const code = value.charCodeAt(end - 1);
			if (code !== 9 && code !== 32) break;
			end -= 1;
		}
		return start === 0 && end === value.length ? value : value.slice(start, end);
	}
	function decodeQuotedString(value) {
		const last = value.length - 1;
		if (last < 1 || value.charCodeAt(0) !== 34 || value.charCodeAt(last) !== 34) return value;
		let decoded = "";
		for (let i = 1; i < last; i++) {
			const code = value.charCodeAt(i);
			if (code === 34) return value;
			if (code === 92) {
				i += 1;
				if (i >= last) return value;
			}
			decoded += value[i];
		}
		return decoded;
	}
	function parseParameters(value) {
		const parameters = Object.create(null);
		const str = String(value);
		let start = 0;
		let quoted = false;
		let escaped = false;
		function parseParameter(end) {
			const part = trimOWS(str.slice(start, end));
			const equals = part.indexOf("=");
			if (equals < 1) return;
			const name = trimOWS(part.slice(0, equals));
			if (!parameterNameRE.test(name)) return;
			const normalizedName = name.toLowerCase();
			if (normalizedName === "__proto__" || normalizedName === "constructor" || normalizedName === "prototype") return;
			const parameterValue = trimOWS(part.slice(equals + 1));
			parameters[normalizedName] = decodeQuotedString(parameterValue);
		}
		for (let i = 0; i < str.length; i++) {
			const code = str.charCodeAt(i);
			if (quoted) {
				if (escaped) escaped = false;
				else if (code === 92) escaped = true;
				else if (code === 34) quoted = false;
			} else if (code === 34) quoted = true;
			else if (code === 44 || code === 59) {
				parseParameter(i);
				start = i + 1;
			}
		}
		parseParameter(str.length);
		return parameters;
	}
	var isValidHeaderName = (str) => /^[-_a-zA-Z0-9^`|~,!#$%&'*+.]+$/.test(str.trim());
	var PROTO_HEADER_SLOT = "__Proto__";
	var headerSlot = (name) => name === "__proto__" ? PROTO_HEADER_SLOT : name;
	function matchHeaderValue(context, value, header, filter, isHeaderNameFilter) {
		if (utils$1.isFunction(filter)) return filter.call(context, value, header);
		if (isHeaderNameFilter) value = header;
		if (!utils$1.isString(value)) return;
		if (utils$1.isString(filter)) return value.indexOf(filter) !== -1;
		if (utils$1.isRegExp(filter)) return filter.test(value);
	}
	function formatHeader(header) {
		return header.trim().toLowerCase().replace(/([a-z\d])(\w*)/g, (w, char, str) => {
			return char.toUpperCase() + str;
		});
	}
	function buildAccessors(obj, header) {
		const accessorName = utils$1.toCamelCase(" " + header);
		[
			"get",
			"set",
			"has"
		].forEach((methodName) => {
			Object.defineProperty(obj, methodName + accessorName, {
				__proto__: null,
				value: function(arg1, arg2, arg3) {
					return this[methodName].call(this, header, arg1, arg2, arg3);
				},
				configurable: true
			});
		});
	}
	var AxiosHeaders = class {
		constructor(headers) {
			headers && this.set(headers);
		}
		set(header, valueOrRewrite, rewrite) {
			const self = this;
			function setHeader(_value, _header, _rewrite) {
				const lHeader = normalizeHeader(_header);
				if (!lHeader) return;
				const key = utils$1.findKey(self, lHeader);
				if (!key || self[key] === void 0 || _rewrite === true || _rewrite === void 0 && self[key] !== false) self[headerSlot(key || _header)] = normalizeValue(_value);
			}
			const setHeaders = (headers, _rewrite) => utils$1.forEach(headers, (_value, _header) => setHeader(_value, _header, _rewrite));
			if (utils$1.isPlainObject(header) || header instanceof this.constructor) setHeaders(header, valueOrRewrite);
			else if (utils$1.isString(header) && (header = header.trim()) && !isValidHeaderName(header)) setHeaders(parseHeaders(header), valueOrRewrite);
			else if (utils$1.isObject(header) && utils$1.isSafeIterable(header)) {
				let obj = Object.create(null), dest, key;
				for (const entry of header) {
					if (!utils$1.isArray(entry)) throw new TypeError("Object iterator must return a key-value pair");
					key = entry[0];
					if (utils$1.hasOwnProp(obj, key)) {
						dest = obj[key];
						obj[key] = utils$1.isArray(dest) ? [...dest, entry[1]] : [dest, entry[1]];
					} else obj[key] = entry[1];
				}
				setHeaders(obj, valueOrRewrite);
			} else header != null && setHeader(valueOrRewrite, header, rewrite);
			return this;
		}
		get(header, parser) {
			header = normalizeHeader(header);
			if (header) {
				const key = utils$1.findKey(this, header);
				if (key) {
					const value = this[key];
					if (!parser) return value;
					if (parser === true) return parseTokens(value);
					if (utils$1.isFunction(parser)) return parser.call(this, value, key);
					if (utils$1.isRegExp(parser)) return parser.exec(value);
					throw new TypeError("parser must be boolean|regexp|function");
				}
			}
		}
		has(header, matcher) {
			header = normalizeHeader(header);
			if (header) {
				const key = utils$1.findKey(this, header);
				return !!(key && this[key] !== void 0 && (!matcher || matchHeaderValue(this, this[key], key, matcher)));
			}
			return false;
		}
		delete(header, matcher) {
			const self = this;
			let deleted = false;
			function deleteHeader(_header) {
				_header = normalizeHeader(_header);
				if (_header) {
					const key = utils$1.findKey(self, _header);
					if (key && (!matcher || matchHeaderValue(self, self[key], key, matcher))) {
						delete self[key];
						deleted = true;
					}
				}
			}
			if (utils$1.isArray(header)) header.forEach(deleteHeader);
			else deleteHeader(header);
			return deleted;
		}
		clear(matcher) {
			const keys = Object.keys(this);
			let i = keys.length;
			let deleted = false;
			while (i--) {
				const key = keys[i];
				if (!matcher || matchHeaderValue(this, this[key], key, matcher, true)) {
					delete this[key];
					deleted = true;
				}
			}
			return deleted;
		}
		normalize(format) {
			const self = this;
			const headers = Object.create(null);
			utils$1.forEach(this, (value, header) => {
				const key = utils$1.findKey(headers, header);
				if (key) {
					self[key] = normalizeValue(value);
					delete self[header];
					return;
				}
				const normalized = headerSlot(format ? formatHeader(header) : String(header).trim());
				if (normalized !== header) delete self[header];
				self[normalized] = normalizeValue(value);
				headers[normalized] = true;
			});
			return this;
		}
		concat(...targets) {
			return this.constructor.concat(this, ...targets);
		}
		toJSON(asStrings) {
			const obj = Object.create(null);
			utils$1.forEach(this, (value, header) => {
				value != null && value !== false && (obj[header] = asStrings && utils$1.isArray(value) ? value.join(", ") : value);
			});
			return obj;
		}
		[Symbol.iterator]() {
			return Object.entries(this.toJSON())[Symbol.iterator]();
		}
		toString() {
			return Object.entries(this.toJSON()).map(([header, value]) => header + ": " + value).join("\n");
		}
		getSetCookie() {
			const value = this.get("set-cookie");
			return utils$1.isArray(value) ? value : value == null || value === false ? [] : [value];
		}
		get [Symbol.toStringTag]() {
			return "AxiosHeaders";
		}
		static from(thing) {
			return thing instanceof this ? thing : new this(thing);
		}
		static parseParameters(value) {
			return parseParameters(value);
		}
		static concat(first, ...targets) {
			const computed = new this(first);
			targets.forEach((target) => computed.set(target));
			return computed;
		}
		static accessor(header) {
			const accessors = (this[$internals$1] = this[$internals$1] = { accessors: {} }).accessors;
			const prototype = this.prototype;
			function defineAccessor(_header) {
				const lHeader = normalizeHeader(_header);
				if (!accessors[lHeader]) {
					buildAccessors(prototype, _header);
					accessors[lHeader] = true;
				}
			}
			utils$1.isArray(header) ? header.forEach(defineAccessor) : defineAccessor(header);
			return this;
		}
	};
	AxiosHeaders.accessor([
		"Content-Type",
		"Content-Length",
		"Content-Encoding",
		"Accept",
		"Accept-Encoding",
		"User-Agent",
		"Authorization"
	]);
	utils$1.reduceDescriptors(AxiosHeaders.prototype, ({ value }, key) => {
		let mapped = key[0].toUpperCase() + key.slice(1);
		return {
			get: () => value,
			set(headerValue) {
				this[mapped] = headerValue;
			}
		};
	});
	utils$1.freezeMethods(AxiosHeaders);
	var REDACTED = "[REDACTED ****]";
	function hasOwnOrPrototypeToJSON(source) {
		if (utils$1.hasOwnProp(source, "toJSON")) return true;
		let prototype = Object.getPrototypeOf(source);
		while (prototype && prototype !== Object.prototype) {
			if (utils$1.hasOwnProp(prototype, "toJSON")) return true;
			prototype = Object.getPrototypeOf(prototype);
		}
		return false;
	}
	function redactConfig(config, redactKeys) {
		const lowerKeys = new Set(redactKeys.map((k) => String(k).toLowerCase()));
		const seen = [];
		const visit = (source) => {
			if (source === null || typeof source !== "object") return source;
			if (utils$1.isBuffer(source)) return source;
			if (seen.indexOf(source) !== -1) return void 0;
			if (source instanceof AxiosHeaders) source = source.toJSON();
			seen.push(source);
			let result;
			if (utils$1.isArray(source)) {
				result = [];
				source.forEach((v, i) => {
					const reducedValue = visit(v);
					if (!utils$1.isUndefined(reducedValue)) result[i] = reducedValue;
				});
			} else {
				if (!utils$1.isPlainObject(source) && hasOwnOrPrototypeToJSON(source)) {
					seen.pop();
					return source;
				}
				result = Object.create(null);
				for (const [key, value] of Object.entries(source)) {
					const reducedValue = lowerKeys.has(key.toLowerCase()) ? REDACTED : visit(value);
					if (!utils$1.isUndefined(reducedValue)) result[key] = reducedValue;
				}
			}
			seen.pop();
			return result;
		};
		return visit(config);
	}
	function stringifySafely$1(value) {
		try {
			return String(value);
		} catch (err) {
			return "";
		}
	}
	function aggregateErrorMessage(error) {
		return error.errors.map((entry) => {
			try {
				return entry && entry.message ? stringifySafely$1(entry.message) : stringifySafely$1(entry);
			} catch (err) {
				return "";
			}
		}).filter(Boolean).join("; ") || error.name || "AggregateError";
	}
	var CAUSED_BY_SEPARATOR = "\nCaused by: ";
	var $causeStack = Symbol("causeStack");
	function getCauseStackIndex(error, stack) {
		const causeStack = utils$1.hasOwnProp(error, $causeStack) && error[$causeStack];
		return causeStack && stack.endsWith(causeStack) ? stack.length - causeStack.length : -1;
	}
	/**
	* Append the stack of a wrapped error to `target.stack`.
	*
	* `cause` already exposes the original error for tooling that walks the standard
	* cause chain, but many error reporters read `stack` and nothing else. Inlining
	* the wrapped stack there means those reporters surface the underlying failure
	* instead of the axios frames that normalized it (see #6670).
	*
	* Every read is defensive: a custom `Error.prepareStackTrace` hook, a runtime
	* without stack support, or a replaced `stack` property can leave the value
	* missing, non-string, or read-only, and normalizing an error must not throw
	* because of that.
	*
	* @param {Error} target The AxiosError being built.
	* @param {Error} source The error being wrapped.
	*
	* @returns {void}
	*/
	function appendCauseStack(target, source) {
		try {
			const sourceStack = source && source.stack;
			if (typeof sourceStack !== "string" || !sourceStack) return;
			const targetStack = target.stack;
			if (typeof targetStack !== "string" || !targetStack) return;
			const causeStack = CAUSED_BY_SEPARATOR + sourceStack;
			target.stack = targetStack + causeStack;
			Object.defineProperty(target, $causeStack, {
				__proto__: null,
				value: causeStack
			});
		} catch (e) {}
	}
	var AxiosError = class AxiosError extends Error {
		static from(error, code, config, request, response, customProps) {
			let message = error.message;
			if (!message && utils$1.isArray(error.errors) && error.errors.length) message = aggregateErrorMessage(error);
			const axiosError = new AxiosError(message, code || error.code, config, request, response);
			Object.defineProperty(axiosError, "cause", {
				__proto__: null,
				value: error,
				writable: true,
				enumerable: false,
				configurable: true
			});
			axiosError.name = error.name;
			appendCauseStack(axiosError, error);
			if (error.status != null && axiosError.status == null) axiosError.status = error.status;
			customProps && Object.assign(axiosError, customProps);
			return axiosError;
		}
		/**
		* Create an Error with the specified message, config, error code, request and response.
		*
		* @param {string} message The error message.
		* @param {string} [code] The error code (for example, 'ECONNABORTED').
		* @param {Object} [config] The config.
		* @param {Object} [request] The request.
		* @param {Object} [response] The response.
		*
		* @returns {Error} The created error.
		*/
		constructor(message, code, config, request, response) {
			super(message);
			Object.defineProperty(this, "message", {
				__proto__: null,
				value: message,
				enumerable: true,
				writable: true,
				configurable: true
			});
			this.name = "AxiosError";
			this.isAxiosError = true;
			code && (this.code = code);
			config && (this.config = config);
			request && (this.request = request);
			if (response) {
				this.response = response;
				this.status = response.status;
			}
		}
		toJSON() {
			const config = this.config;
			const redactKeys = config && utils$1.hasOwnProp(config, "redact") ? config.redact : void 0;
			const serializedConfig = utils$1.isArray(redactKeys) && redactKeys.length > 0 ? redactConfig(config, redactKeys) : utils$1.toJSONObject(config);
			return {
				message: this.message,
				name: this.name,
				description: this.description,
				number: this.number,
				fileName: this.fileName,
				lineNumber: this.lineNumber,
				columnNumber: this.columnNumber,
				stack: this.stack,
				config: serializedConfig,
				code: this.code,
				status: this.status
			};
		}
	};
	AxiosError.ERR_BAD_OPTION_VALUE = "ERR_BAD_OPTION_VALUE";
	AxiosError.ERR_BAD_OPTION = "ERR_BAD_OPTION";
	AxiosError.ECONNABORTED = "ECONNABORTED";
	AxiosError.ETIMEDOUT = "ETIMEDOUT";
	AxiosError.ECONNREFUSED = "ECONNREFUSED";
	AxiosError.ERR_NETWORK = "ERR_NETWORK";
	AxiosError.ERR_FR_TOO_MANY_REDIRECTS = "ERR_FR_TOO_MANY_REDIRECTS";
	AxiosError.ERR_DEPRECATED = "ERR_DEPRECATED";
	AxiosError.ERR_BAD_RESPONSE = "ERR_BAD_RESPONSE";
	AxiosError.ERR_BAD_REQUEST = "ERR_BAD_REQUEST";
	AxiosError.ERR_CANCELED = "ERR_CANCELED";
	AxiosError.ERR_NOT_SUPPORT = "ERR_NOT_SUPPORT";
	AxiosError.ERR_INVALID_URL = "ERR_INVALID_URL";
	AxiosError.ERR_FORM_DATA_DEPTH_EXCEEDED = "ERR_FORM_DATA_DEPTH_EXCEEDED";
	var httpAdapter = null;
	var DEFAULT_FORM_DATA_MAX_DEPTH = 100;
	/**
	* Determines if the given thing is a array or js object.
	*
	* @param {string} thing - The object or array to be visited.
	*
	* @returns {boolean}
	*/
	function isVisitable(thing) {
		return utils$1.isPlainObject(thing) || utils$1.isArray(thing);
	}
	/**
	* It removes the brackets from the end of a string
	*
	* @param {string} key - The key of the parameter.
	*
	* @returns {string} the key without the brackets.
	*/
	function removeBrackets(key) {
		return utils$1.endsWith(key, "[]") ? key.slice(0, -2) : key;
	}
	/**
	* It takes a path, a key, and a boolean, and returns a string
	*
	* @param {string} path - The path to the current key.
	* @param {string} key - The key of the current object being iterated over.
	* @param {string} dots - If true, the key will be rendered with dots instead of brackets.
	*
	* @returns {string} The path to the current key.
	*/
	function renderKey(path, key, dots) {
		if (!path) return key;
		return path.concat(key).map(function each(token, i) {
			token = removeBrackets(token);
			return !dots && i ? "[" + token + "]" : token;
		}).join(dots ? "." : "");
	}
	/**
	* If the array is an array and none of its elements are visitable, then it's a flat array.
	*
	* @param {Array<any>} arr - The array to check
	*
	* @returns {boolean}
	*/
	function isFlatArray(arr) {
		return utils$1.isArray(arr) && !arr.some(isVisitable);
	}
	var predicates = utils$1.toFlatObject(utils$1, {}, null, function filter(prop) {
		return /^is[A-Z]/.test(prop);
	});
	/**
	* Convert a data object to FormData
	*
	* @param {Object} obj
	* @param {?Object} [formData]
	* @param {?Object} [options]
	* @param {Function} [options.visitor]
	* @param {Boolean} [options.metaTokens = true]
	* @param {Boolean} [options.dots = false]
	* @param {?Boolean} [options.indexes = false]
	*
	* @returns {Object}
	**/
	/**
	* It converts an object into a FormData object
	*
	* @param {Object<any, any>} obj - The object to convert to form data.
	* @param {string} formData - The FormData object to append to.
	* @param {Object<string, any>} options
	*
	* @returns
	*/
	function toFormData(obj, formData, options) {
		if (!utils$1.isObject(obj)) throw new TypeError("target must be an object");
		formData = formData || new FormData();
		const option = (name, fallback) => {
			const value = utils$1.getSafeProp(options, name);
			return utils$1.isUndefined(value) ? fallback : value;
		};
		const metaTokens = option("metaTokens", true);
		const visitor = option("visitor") || defaultVisitor;
		const dots = option("dots", false);
		const indexes = option("indexes", false);
		const _Blob = option("Blob") || typeof Blob !== "undefined" && Blob;
		const maxDepth = option("maxDepth", DEFAULT_FORM_DATA_MAX_DEPTH);
		const useBlob = _Blob && utils$1.isSpecCompliantForm(formData);
		const stack = [];
		if (!utils$1.isFunction(visitor)) throw new TypeError("visitor must be a function");
		function convertValue(value) {
			if (value === null) return "";
			if (utils$1.isDate(value)) return value.toISOString();
			if (utils$1.isBoolean(value)) return value.toString();
			if (!useBlob && utils$1.isBlob(value)) throw new AxiosError("Blob is not supported. Use a Buffer instead.");
			if (utils$1.isArrayBuffer(value) || utils$1.isTypedArray(value)) {
				if (useBlob && typeof _Blob === "function") return new _Blob([value]);
				throw new AxiosError("Blob is not supported. Use a Buffer instead.", AxiosError.ERR_NOT_SUPPORT);
			}
			return value;
		}
		function throwIfMaxDepthExceeded(depth) {
			if (depth > maxDepth) throw new AxiosError("Object is too deeply nested (" + depth + " levels). Max depth: " + maxDepth, AxiosError.ERR_FORM_DATA_DEPTH_EXCEEDED);
		}
		function stringifyWithDepthLimit(value, depth) {
			if (maxDepth === 1e400) return JSON.stringify(value);
			const ancestors = [];
			return JSON.stringify(value, function limitDepth(_key, currentValue) {
				if (!utils$1.isObject(currentValue)) return currentValue;
				while (ancestors.length && ancestors[ancestors.length - 1] !== this) ancestors.pop();
				ancestors.push(currentValue);
				throwIfMaxDepthExceeded(depth + ancestors.length - 1);
				return currentValue;
			});
		}
		/**
		* Default visitor.
		*
		* @param {*} value
		* @param {String|Number} key
		* @param {Array<String|Number>} path
		* @this {FormData}
		*
		* @returns {boolean} return true to visit the each prop of the value recursively
		*/
		function defaultVisitor(value, key, path) {
			let arr = value;
			if (utils$1.isReactNative(formData) && utils$1.isReactNativeBlob(value)) {
				formData.append(renderKey(path, key, dots), convertValue(value));
				return false;
			}
			if (value && !path && typeof value === "object") {
				if (utils$1.endsWith(key, "{}")) {
					key = metaTokens ? key : key.slice(0, -2);
					value = stringifyWithDepthLimit(value, 1);
				} else if (utils$1.isArray(value) && isFlatArray(value) || (utils$1.isFileList(value) || utils$1.endsWith(key, "[]")) && (arr = utils$1.toArray(value))) {
					key = removeBrackets(key);
					arr.forEach(function each(el, index) {
						!(utils$1.isUndefined(el) || el === null) && formData.append(indexes === true ? renderKey([key], index, dots) : indexes === null ? key : key + "[]", convertValue(el));
					});
					return false;
				}
			}
			if (isVisitable(value)) return true;
			formData.append(renderKey(path, key, dots), convertValue(value));
			return false;
		}
		const exposedHelpers = Object.assign(predicates, {
			defaultVisitor,
			convertValue,
			isVisitable
		});
		function build(value, path, depth = 0) {
			if (utils$1.isUndefined(value)) return;
			throwIfMaxDepthExceeded(depth);
			if (stack.indexOf(value) !== -1) throw new Error("Circular reference detected in " + path.join("."));
			stack.push(value);
			utils$1.forEach(value, function each(el, key) {
				if ((!(utils$1.isUndefined(el) || el === null) && visitor.call(formData, el, utils$1.isString(key) ? key.trim() : key, path, exposedHelpers)) === true) build(el, path ? path.concat(key) : [key], depth + 1);
			});
			stack.pop();
		}
		if (!utils$1.isObject(obj)) throw new TypeError("data must be an object");
		build(obj);
		return formData;
	}
	/**
	* It encodes a string by replacing all characters that are not in the unreserved set with
	* their percent-encoded equivalents
	*
	* @param {string} str - The string to encode.
	*
	* @returns {string} The encoded string.
	*/
	function encode$1(str) {
		const charMap = {
			"!": "%21",
			"'": "%27",
			"(": "%28",
			")": "%29",
			"~": "%7E",
			"%20": "+"
		};
		return encodeURIComponent(str).replace(/[!'()~]|%20/g, function replacer(match) {
			return charMap[match];
		});
	}
	/**
	* It takes a params object and converts it to a FormData object
	*
	* @param {Object<string, any>} params - The parameters to be converted to a FormData object.
	* @param {Object<string, any>} options - The options object passed to the Axios constructor.
	*
	* @returns {void}
	*/
	function AxiosURLSearchParams(params, options) {
		this._pairs = [];
		params && toFormData(params, this, options);
	}
	var prototype = AxiosURLSearchParams.prototype;
	prototype.append = function append(name, value) {
		this._pairs.push([name, value]);
	};
	prototype.toString = function toString(encoder) {
		const _encode = encoder ? (value) => encoder.call(this, value, encode$1) : encode$1;
		return this._pairs.map(function each(pair) {
			return _encode(pair[0]) + "=" + _encode(pair[1]);
		}, "").join("&");
	};
	/**
	* It replaces URL-encoded forms of `:`, `$`, `,`, and spaces with
	* their plain counterparts (`:`, `$`, `,`, `+`).
	*
	* @param {string} val The value to be encoded.
	*
	* @returns {string} The encoded value.
	*/
	function encode(val) {
		return encodeURIComponent(val).replace(/%3A/gi, ":").replace(/%24/g, "$").replace(/%2C/gi, ",").replace(/%20/g, "+");
	}
	/**
	* Build a URL by appending params to the end
	*
	* @param {string} url The base of the url (e.g., http://www.google.com)
	* @param {object} [params] The params to be appended
	* @param {?(object|Function)} options
	*
	* @returns {string} The formatted url
	*/
	function buildURL(url, params, options) {
		if (!params) return url;
		url = url || "";
		const _options = utils$1.isFunction(options) ? { serialize: options } : options;
		const _encode = utils$1.getSafeProp(_options, "encode") || encode;
		const serializeFn = utils$1.getSafeProp(_options, "serialize");
		let serializedParams;
		if (serializeFn) serializedParams = serializeFn(params, _options);
		else serializedParams = utils$1.isURLSearchParams(params) ? params.toString() : new AxiosURLSearchParams(params, _options).toString(_encode);
		if (serializedParams) {
			const hashmarkIndex = url.indexOf("#");
			if (hashmarkIndex !== -1) url = url.slice(0, hashmarkIndex);
			url += (url.indexOf("?") === -1 ? "?" : "&") + serializedParams;
		}
		return url;
	}
	var $internals = Symbol("internals");
	function countHandlers(handlers) {
		return handlers ? handlers.length : 0;
	}
	function trimHandlers(handlers) {
		if (!handlers) return;
		while (handlers.length && handlers[handlers.length - 1] === null) handlers.pop();
	}
	function normalizeHandlerId(id) {
		if (typeof id === "string" && id !== "" && String(Number(id)) === id) return Number(id);
		return id;
	}
	function syncHandlerEntries(manager, internals) {
		const handlers = manager.handlers;
		const length = countHandlers(handlers);
		if (handlers !== internals.handlersRef) {
			internals.handlersRef = handlers;
			internals.handlerEntries.clear();
		} else if (length !== internals.handlersLength) {
			if (!length) internals.handlerEntries.clear();
			else internals.handlerEntries.forEach(function removeStaleEntry(entry, id) {
				if (handlers[entry.index] !== entry.handler) internals.handlerEntries.delete(id);
			});
		}
		internals.handlersLength = length;
	}
	var InterceptorManager = class {
		constructor() {
			this.handlers = [];
			this[$internals] = {
				handlersRef: this.handlers,
				handlersLength: this.handlers.length,
				handlerEntries: /* @__PURE__ */ new Map(),
				iterationDepth: 0,
				nextId: 0
			};
		}
		/**
		* Add a new interceptor to the stack
		*
		* @param {Function} fulfilled The function to handle `then` for a `Promise`
		* @param {Function} rejected The function to handle `reject` for a `Promise`
		* @param {Object} options The options for the interceptor, synchronous and runWhen
		*
		* @return {Number} An ID used to remove interceptor later
		*/
		use(fulfilled, rejected, options) {
			const handler = {
				fulfilled,
				rejected,
				synchronous: options && utils$1.hasOwnInPrototypeChain(options, "synchronous") ? options.synchronous : false,
				runWhen: options && utils$1.hasOwnInPrototypeChain(options, "runWhen") ? options.runWhen : null
			};
			const internals = this[$internals];
			if (this.handlers == null) this.handlers = [];
			syncHandlerEntries(this, internals);
			const id = internals.nextId++;
			this.handlers.push(handler);
			internals.handlerEntries.set(id, {
				handler,
				index: this.handlers.length - 1
			});
			internals.handlersLength = this.handlers.length;
			return id;
		}
		/**
		* Remove an interceptor from the stack
		*
		* @param {Number} id The ID that was returned by `use`
		*
		* @returns {void}
		*/
		eject(id) {
			const internals = this[$internals];
			syncHandlerEntries(this, internals);
			const handlerId = normalizeHandlerId(id);
			const entry = internals.handlerEntries.get(handlerId);
			if (entry) {
				internals.handlerEntries.delete(handlerId);
				if (this.handlers[entry.index] !== entry.handler) return;
				this.handlers[entry.index] = null;
				if (!internals.iterationDepth) {
					trimHandlers(this.handlers);
					internals.handlersLength = this.handlers.length;
				}
			}
		}
		/**
		* Clear all interceptors from the stack
		*
		* @returns {void}
		*/
		clear() {
			if (this.handlers) {
				this.handlers = [];
				syncHandlerEntries(this, this[$internals]);
			}
		}
		/**
		* Iterate over all the registered interceptors
		*
		* This method is particularly useful for skipping over any
		* interceptors that may have become `null` calling `eject`.
		*
		* @param {Function} fn The function to call for each interceptor
		*
		* @returns {void}
		*/
		forEach(fn) {
			const internals = this[$internals];
			syncHandlerEntries(this, internals);
			internals.iterationDepth++;
			try {
				utils$1.forEach(this.handlers, function forEachHandler(h) {
					if (h !== null) fn(h);
				});
			} finally {
				if (!--internals.iterationDepth) {
					syncHandlerEntries(this, internals);
					trimHandlers(this.handlers);
					internals.handlersLength = countHandlers(this.handlers);
				}
			}
		}
	};
	var transitionalDefaults = {
		silentJSONParsing: true,
		forcedJSONParsing: true,
		clarifyTimeoutError: false,
		legacyInterceptorReqResOrdering: true,
		advertiseZstdAcceptEncoding: false,
		validateStatusUndefinedResolves: true,
		encodeBasicAuthUsername: false
	};
	var platform$1 = {
		isBrowser: true,
		classes: {
			URLSearchParams: typeof URLSearchParams !== "undefined" ? URLSearchParams : AxiosURLSearchParams,
			FormData: typeof FormData !== "undefined" ? FormData : null,
			Blob: typeof Blob !== "undefined" ? Blob : null
		},
		protocols: [
			"http",
			"https",
			"file",
			"blob",
			"url",
			"data"
		]
	};
	var hasBrowserEnv = typeof window !== "undefined" && typeof document !== "undefined";
	var _navigator = typeof navigator === "object" && navigator || void 0;
	/**
	* Determine if we're running in a standard browser environment
	*
	* This allows axios to run in a web worker, and react-native.
	* Both environments support XMLHttpRequest, but not fully standard globals.
	*
	* web workers:
	*  typeof window -> undefined
	*  typeof document -> undefined
	*
	* react-native:
	*  navigator.product -> 'ReactNative'
	* nativescript
	*  navigator.product -> 'NativeScript' or 'NS'
	*
	* @returns {boolean}
	*/
	var hasStandardBrowserEnv = hasBrowserEnv && (!_navigator || [
		"ReactNative",
		"NativeScript",
		"NS"
	].indexOf(_navigator.product) < 0);
	/**
	* Determine if we're running in a standard browser webWorker environment
	*
	* Although the `isStandardBrowserEnv` method indicates that
	* `allows axios to run in a web worker`, the WebWorker will still be
	* filtered out due to its judgment standard
	* `typeof window !== 'undefined' && typeof document !== 'undefined'`.
	* This leads to a problem when axios post `FormData` in webWorker
	*/
	var hasStandardBrowserWebWorkerEnv = (() => {
		return typeof WorkerGlobalScope !== "undefined" && self instanceof WorkerGlobalScope && typeof self.importScripts === "function";
	})();
	var origin = hasBrowserEnv && window.location.href || "http://localhost";
	var platform = {
		.../* @__PURE__ */ Object.freeze({
			__proto__: null,
			hasBrowserEnv,
			hasStandardBrowserEnv,
			hasStandardBrowserWebWorkerEnv,
			navigator: _navigator,
			origin
		}),
		...platform$1
	};
	function toURLEncodedForm(data, options) {
		return toFormData(data, new platform.classes.URLSearchParams(), {
			visitor: function(value, key, path, helpers) {
				if (platform.isNode && utils$1.isBuffer(value)) {
					this.append(key, value.toString("base64"));
					return false;
				}
				return helpers.defaultVisitor.apply(this, arguments);
			},
			...options
		});
	}
	var MAX_DEPTH = DEFAULT_FORM_DATA_MAX_DEPTH;
	function throwIfDepthExceeded(index) {
		if (index > MAX_DEPTH) throw new AxiosError("FormData field is too deeply nested (" + index + " levels). Max depth: 100", AxiosError.ERR_FORM_DATA_DEPTH_EXCEEDED);
	}
	/**
	* It takes a string like `foo[x][y][z]` and returns an array like `['foo', 'x', 'y', 'z']
	*
	* @param {string} name - The name of the property to get.
	*
	* @returns An array of strings.
	*/
	function parsePropPath(name) {
		const path = [];
		const pattern = /[^.[\]]+|\[([^.[\]]*)]/g;
		let match;
		while ((match = pattern.exec(name)) !== null) {
			throwIfDepthExceeded(path.length);
			path.push(match[0] === "[]" ? "" : match[1] || match[0]);
		}
		return path;
	}
	/**
	* Convert an array to an object.
	*
	* @param {Array<any>} arr - The array to convert to an object.
	*
	* @returns An object with the same keys and values as the array.
	*/
	function arrayToObject(arr) {
		const obj = {};
		const keys = Object.keys(arr);
		let i;
		const len = keys.length;
		let key;
		for (i = 0; i < len; i++) {
			key = keys[i];
			obj[key] = arr[key];
		}
		return obj;
	}
	function normalizeArray(value) {
		if (!utils$1.isArray(value)) return value;
		const keys = Object.keys(value);
		return keys.length !== value.length || keys.some((key, index) => key !== String(index)) ? arrayToObject(value) : value;
	}
	function normalizeArrays(obj) {
		const pending = [obj];
		while (pending.length) {
			const target = pending.pop();
			Object.keys(target).forEach((key) => {
				const value = target[key] = normalizeArray(target[key]);
				if (utils$1.isArray(value) || utils$1.isPlainObject(value)) pending.push(value);
			});
		}
		return obj;
	}
	/**
	* It takes a FormData object and returns a JavaScript object
	*
	* @param {string} formData The FormData object to convert to JSON.
	*
	* @returns {Object<string, any> | null} The converted object.
	*/
	function formDataToJSON(formData) {
		function buildPath(path, value, target, index) {
			throwIfDepthExceeded(index);
			let name = path[index++];
			if (name === "__proto__") return true;
			const isNumericKey = Number.isFinite(+name);
			const isLast = index >= path.length;
			name = !name && utils$1.isArray(target) ? target.length : name;
			if (isLast) {
				if (utils$1.hasOwnProp(target, name)) {
					target[name] = normalizeArray(target[name]);
					target[name] = utils$1.isArray(target[name]) ? target[name].concat(value) : [target[name], value];
				} else target[name] = value;
				return !isNumericKey;
			}
			if (!utils$1.hasOwnProp(target, name) || !utils$1.isObject(target[name])) target[name] = [];
			if (buildPath(path, value, target[name], index) && utils$1.isArray(target[name])) target[name] = arrayToObject(target[name]);
			return !isNumericKey;
		}
		if (utils$1.isFormData(formData) && utils$1.isFunction(formData.entries)) {
			const obj = {};
			utils$1.forEachEntry(formData, (name, value) => {
				buildPath(parsePropPath(name), value, obj, 0);
			});
			return normalizeArrays(obj);
		}
		return null;
	}
	var methodList = Object.freeze([
		"get",
		"delete",
		"head",
		"options",
		"post",
		"put",
		"patch",
		"purge",
		"link",
		"unlink",
		"query"
	]);
	var own = (obj, key) => obj != null && utils$1.hasOwnProp(obj, key) ? obj[key] : void 0;
	/**
	* It takes a string, tries to parse it, and if it fails, it returns the stringified version
	* of the input
	*
	* @param {any} rawValue - The value to be stringified.
	* @param {Function} parser - A function that parses a string into a JavaScript object.
	* @param {Function} encoder - A function that takes a value and returns a string.
	*
	* @returns {string} A stringified version of the rawValue.
	*/
	function stringifySafely(rawValue, parser, encoder) {
		if (utils$1.isString(rawValue)) try {
			(parser || JSON.parse)(rawValue);
			return utils$1.trim(rawValue);
		} catch (e) {
			if (e.name !== "SyntaxError") throw e;
		}
		return (encoder || JSON.stringify)(rawValue);
	}
	var defaults = {
		transitional: transitionalDefaults,
		adapter: [
			"xhr",
			"http",
			"fetch"
		],
		transformRequest: [function transformRequest(data, headers) {
			const contentType = headers.getContentType() || "";
			const hasJSONContentType = contentType.indexOf("application/json") > -1;
			const isObjectPayload = utils$1.isObject(data);
			if (isObjectPayload && utils$1.isHTMLForm(data)) data = new FormData(data);
			if (utils$1.isFormData(data)) return hasJSONContentType ? JSON.stringify(formDataToJSON(data)) : data;
			if (utils$1.isArrayBuffer(data) || utils$1.isBuffer(data) || utils$1.isStream(data) || utils$1.isFile(data) || utils$1.isBlob(data) || utils$1.isReadableStream(data)) return data;
			if (utils$1.isArrayBufferView(data)) return data.buffer;
			if (utils$1.isURLSearchParams(data)) {
				headers.setContentType("application/x-www-form-urlencoded;charset=utf-8", false);
				return data.toString();
			}
			let isFileList;
			if (isObjectPayload) {
				const formSerializer = own(this, "formSerializer");
				if (contentType.indexOf("application/x-www-form-urlencoded") > -1) return toURLEncodedForm(data, formSerializer).toString();
				if ((isFileList = utils$1.isFileList(data)) || contentType.indexOf("multipart/form-data") > -1) {
					const env = own(this, "env");
					const _FormData = env && env.FormData;
					return toFormData(isFileList ? { "files[]": data } : data, _FormData && new _FormData(), formSerializer);
				}
			}
			if (isObjectPayload || hasJSONContentType) {
				headers.setContentType("application/json", false);
				return stringifySafely(data);
			}
			return data;
		}],
		transformResponse: [function transformResponse(data) {
			const transitional = own(this, "transitional") || defaults.transitional;
			const forcedJSONParsing = transitional && transitional.forcedJSONParsing;
			const responseType = own(this, "responseType");
			const JSONRequested = responseType === "json";
			if (utils$1.isResponse(data) || utils$1.isReadableStream(data)) return data;
			if (data && utils$1.isString(data) && (forcedJSONParsing && !responseType || JSONRequested)) {
				const strictJSONParsing = !(transitional && transitional.silentJSONParsing) && JSONRequested;
				try {
					return JSON.parse(data, own(this, "parseReviver"));
				} catch (e) {
					if (strictJSONParsing) {
						if (e.name === "SyntaxError") throw AxiosError.from(e, AxiosError.ERR_BAD_RESPONSE, this, null, own(this, "response"));
						throw e;
					}
				}
			}
			return data;
		}],
		/**
		* A timeout in milliseconds to abort a request. If set to 0 (default) a
		* timeout is not created.
		*/
		timeout: 0,
		xsrfCookieName: "XSRF-TOKEN",
		xsrfHeaderName: "X-XSRF-TOKEN",
		maxContentLength: -1,
		maxBodyLength: -1,
		env: {
			FormData: platform.classes.FormData,
			Blob: platform.classes.Blob
		},
		validateStatus: function validateStatus(status) {
			return status >= 200 && status < 300;
		},
		headers: { common: {
			Accept: "application/json, text/plain, */*",
			"Content-Type": void 0
		} }
	};
	utils$1.forEach(methodList, (method) => {
		defaults.headers[method] = {};
	});
	/**
	* Transform the data for a request or a response
	*
	* @param {Array|Function} fns A single function or Array of functions
	* @param {?Object} response The response object
	*
	* @returns {*} The resulting transformed data
	*/
	function transformData(fns, response) {
		const config = this || defaults;
		const context = response || config;
		const headers = AxiosHeaders.from(context.headers);
		let data = context.data;
		utils$1.forEach(fns, function transform(fn) {
			data = fn.call(config, data, headers.normalize(), response ? response.status : void 0);
		});
		headers.normalize();
		return data;
	}
	function isCancel(value) {
		return !!(value && value.__CANCEL__);
	}
	var CanceledError = class extends AxiosError {
		/**
		* A `CanceledError` is an object that is thrown when an operation is canceled.
		*
		* @param {string=} message The message.
		* @param {Object=} config The config.
		* @param {Object=} request The request.
		*
		* @returns {CanceledError} The created error.
		*/
		constructor(message, config, request) {
			super(message == null ? "canceled" : message, AxiosError.ERR_CANCELED, config, request);
			this.name = "CanceledError";
			this.__CANCEL__ = true;
		}
	};
	/**
	* Resolve or reject a Promise based on response status.
	*
	* @param {Function} resolve A function that resolves the promise.
	* @param {Function} reject A function that rejects the promise.
	* @param {object} response The response.
	*
	* @returns {object} The response.
	*/
	function settle(resolve, reject, response) {
		const validateStatus = response.config.validateStatus;
		if (!response.status || !validateStatus || validateStatus(response.status)) resolve(response);
		else reject(new AxiosError("Request failed with status code " + response.status, response.status >= 400 && response.status < 500 ? AxiosError.ERR_BAD_REQUEST : AxiosError.ERR_BAD_RESPONSE, response.config, response.request, response));
	}
	var urlParserControlCharacters = /[\t\n\r]/g;
	/**
	* Match WHATWG URL preprocessing before checking a URL's protocol.
	*
	* @param {string} url
	*
	* @returns {string}
	*/
	function normalizeURLForProtocolCheck(url) {
		if (typeof url !== "string") return url;
		let start = 0;
		while (start < url.length && url.charCodeAt(start) <= 32) start++;
		return url.slice(start).replace(urlParserControlCharacters, "");
	}
	function parseProtocol(url) {
		const match = /^([-+\w]{1,25}):(?:\/\/)?/.exec(url);
		return match && match[1].toLowerCase() || "";
	}
	var decodeCookieValue = (value) => {
		try {
			return decodeURIComponent(value);
		} catch (e) {
			return value;
		}
	};
	var cookies = platform.hasStandardBrowserEnv ? {
		write(name, value, expires, path, domain, secure, sameSite) {
			if (typeof document === "undefined") return;
			const cookie = [`${name}=${encodeURIComponent(value)}`];
			if (utils$1.isNumber(expires)) cookie.push(`expires=${new Date(expires).toUTCString()}`);
			if (utils$1.isString(path)) cookie.push(`path=${path}`);
			if (utils$1.isString(domain)) cookie.push(`domain=${domain}`);
			if (secure === true) cookie.push("secure");
			if (utils$1.isString(sameSite)) cookie.push(`SameSite=${sameSite}`);
			document.cookie = cookie.join("; ");
		},
		read(name) {
			if (typeof document === "undefined") return null;
			const cookieString = document.cookie;
			if (!cookieString) return null;
			const cookies = cookieString.split(";");
			for (let i = 0; i < cookies.length; i++) {
				const cookie = cookies[i].replace(/^\s+/, "");
				const eq = cookie.indexOf("=");
				if (eq !== -1 && cookie.slice(0, eq) === name) return decodeCookieValue(cookie.slice(eq + 1));
			}
			return null;
		},
		async readAsync(name) {
			try {
				const store = typeof window !== "undefined" && window.cookieStore;
				if (store && utils$1.isFunction(store.get)) {
					const cookie = await store.get(name);
					return cookie ? decodeCookieValue(cookie.value) : null;
				}
			} catch (e) {}
			return this.read(name);
		},
		remove(name) {
			this.write(name, "", Date.now() - 864e5, "/");
		}
	} : {
		write() {},
		read() {
			return null;
		},
		async readAsync() {
			return null;
		},
		remove() {}
	};
	/**
	* Calculate data maxRate
	* @param {Number} [samplesCount= 10]
	* @param {Number} [min= 1000]
	* @returns {Function}
	*/
	function speedometer(samplesCount, min) {
		samplesCount = samplesCount || 10;
		const bytes = new Array(samplesCount);
		const timestamps = new Array(samplesCount);
		let head = 0;
		let tail = 0;
		let firstSampleTS;
		min = min !== void 0 ? min : 1e3;
		return function push(chunkLength) {
			const now = Date.now();
			const startedAt = timestamps[tail];
			if (!firstSampleTS) firstSampleTS = now;
			bytes[head] = chunkLength;
			timestamps[head] = now;
			let i = tail;
			let bytesCount = 0;
			while (i !== head) {
				bytesCount += bytes[i++];
				i = i % samplesCount;
			}
			head = (head + 1) % samplesCount;
			if (head === tail) tail = (tail + 1) % samplesCount;
			if (now - firstSampleTS < min) return;
			const passed = startedAt && now - startedAt;
			return passed ? Math.round(bytesCount * 1e3 / passed) : void 0;
		};
	}
	/**
	* Throttle decorator
	* @param {Function} fn
	* @param {Number} freq
	* @return {Array<Function>}
	*/
	function throttle(fn, freq) {
		let timestamp = 0;
		let threshold = 1e3 / freq;
		let lastArgs;
		let timer;
		const invoke = (args, now = Date.now()) => {
			timestamp = now;
			lastArgs = null;
			if (timer) {
				clearTimeout(timer);
				timer = null;
			}
			fn(...args);
		};
		const throttled = (...args) => {
			const now = Date.now();
			const passed = now - timestamp;
			if (passed >= threshold) invoke(args, now);
			else {
				lastArgs = args;
				if (!timer) timer = setTimeout(() => {
					timer = null;
					invoke(lastArgs);
				}, threshold - passed);
			}
		};
		const flush = () => lastArgs && invoke(lastArgs);
		const flushWith = (...args) => invoke(args);
		return [
			throttled,
			flush,
			flushWith
		];
	}
	var progressEventReducer = (listener, isDownloadStream, freq = 3) => {
		let bytesNotified = 0;
		const _speedometer = speedometer(50, 250);
		return throttle((e) => {
			if (!e || !utils$1.isNumber(e.loaded)) return;
			const rawLoaded = e.loaded;
			const total = e.lengthComputable ? e.total : void 0;
			const loaded = Math.max(0, total != null ? Math.min(rawLoaded, total) : rawLoaded);
			const progressBytes = Math.max(0, loaded - bytesNotified);
			const rate = _speedometer(progressBytes);
			bytesNotified = Math.max(bytesNotified, loaded);
			listener({
				loaded,
				total,
				progress: total ? loaded / total : void 0,
				bytes: progressBytes,
				rate: rate ? rate : void 0,
				estimated: rate && total ? (total - loaded) / rate : void 0,
				event: e,
				lengthComputable: total != null,
				[isDownloadStream ? "download" : "upload"]: true
			});
		}, freq);
	};
	var progressEventDecorator = (total, throttled) => {
		const lengthComputable = total != null;
		return [(loaded) => throttled[0]({
			lengthComputable,
			total,
			loaded
		}), throttled[1]];
	};
	var asyncDecorator = (fn, scheduler = utils$1.asap) => (...args) => scheduler(() => fn(...args));
	var isURLSameOrigin = platform.hasStandardBrowserEnv ? ((origin) => (url) => {
		url = new URL(url, document.baseURI || platform.origin);
		return origin.protocol === url.protocol && origin.host === url.host && origin.port === url.port;
	})(new URL(platform.origin)) : () => true;
	/**
	* Determines whether the specified URL is absolute
	*
	* @param {string} url The URL to test
	*
	* @returns {boolean} True if the specified URL is absolute, otherwise false
	*/
	function isAbsoluteURL(url) {
		if (typeof url !== "string") return false;
		return /^([a-z][a-z\d+\-.]*:)?\/\//i.test(url);
	}
	/**
	* Creates a new URL by combining the specified URLs
	*
	* @param {string} baseURL The base URL
	* @param {string} relativeURL The relative URL
	*
	* @returns {string} The combined URL
	*/
	function combineURLs(baseURL, relativeURL) {
		if (!relativeURL) return baseURL;
		let end = baseURL.length;
		while (end > 0 && baseURL.charCodeAt(end - 1) === 47) end--;
		if (end === 0) return "/" + relativeURL.replace(/^[/\\\t\n\r]+/, "");
		return baseURL.slice(0, end) + "/" + relativeURL.replace(/^\/+/, "");
	}
	var malformedHttpProtocol = /^https?:(?!\/\/)/i;
	function redactFragment(fragment) {
		if (!fragment) return fragment;
		return fragment.replace(/(^|&)([^=&]*=)?[^&]+/g, (match, separator, parameterName = "") => {
			return `${separator}${parameterName}${REDACTED}`;
		});
	}
	function redactSensitiveURLParts(url) {
		const redactedURL = url.replace(/^(https?:\/{0,2})[^/?#]*@/i, `$1${REDACTED}@`);
		const fragmentIndex = redactedURL.indexOf("#");
		const redactedURLWithoutFragment = (fragmentIndex === -1 ? redactedURL : redactedURL.slice(0, fragmentIndex)).replace(/([?&][^=&#]*=)[^&#]*/g, `$1${REDACTED}`);
		if (fragmentIndex === -1) return redactedURLWithoutFragment;
		return `${redactedURLWithoutFragment}#${redactFragment(redactedURL.slice(fragmentIndex + 1))}`;
	}
	function assertValidHttpProtocolURL(url, config) {
		if (typeof url === "string") {
			const normalizedURL = normalizeURLForProtocolCheck(url);
			if (malformedHttpProtocol.test(normalizedURL)) throw new AxiosError(`Invalid URL ${JSON.stringify(redactSensitiveURLParts(normalizedURL))}: missing "//" after protocol`, AxiosError.ERR_INVALID_URL, config);
		}
	}
	/**
	* Creates a new URL by combining the baseURL with the requestedURL,
	* only when the requestedURL is not already an absolute URL.
	* If the requestURL is absolute, this function returns the requestedURL untouched.
	*
	* @param {string} baseURL The base URL
	* @param {string} requestedURL Absolute or relative URL to combine
	*
	* @returns {string} The combined full path
	*/
	function buildFullPath(baseURL, requestedURL, allowAbsoluteUrls, config) {
		assertValidHttpProtocolURL(requestedURL, config);
		let isRelativeUrl = !isAbsoluteURL(requestedURL);
		if (baseURL && (isRelativeUrl || allowAbsoluteUrls === false)) {
			assertValidHttpProtocolURL(baseURL, config);
			return combineURLs(baseURL, requestedURL);
		}
		return requestedURL;
	}
	function assertParamsAcyclic(params) {
		const pending = [{ value: params }];
		const active = /* @__PURE__ */ new WeakSet();
		const visited = /* @__PURE__ */ new WeakSet();
		while (pending.length) {
			const { value, done } = pending.pop();
			if (!utils$1.isPlainObject(value) && !utils$1.isArray(value)) continue;
			if (done) {
				active.delete(value);
				continue;
			}
			if (active.has(value)) throw new AxiosError("Circular reference detected in params", AxiosError.ERR_BAD_OPTION_VALUE);
			if (visited.has(value)) continue;
			visited.add(value);
			active.add(value);
			pending.push({
				value,
				done: true
			});
			const keys = Object.keys(value);
			if (Object.getOwnPropertySymbols && Object.getOwnPropertyDescriptor) Object.getOwnPropertySymbols(value).forEach((key) => {
				const descriptor = Object.getOwnPropertyDescriptor(value, key);
				if (descriptor && descriptor.enumerable) keys.push(key);
			});
			keys.forEach((key) => {
				if (key === "__proto__" || key === "constructor" || key === "prototype") {
					const descriptor = Object.getOwnPropertyDescriptor(value, key);
					if (descriptor && utils$1.hasOwnProp(descriptor, "value")) pending.push({ value: descriptor.value });
				} else pending.push({ value: value[key] });
			});
		}
	}
	var headersToObject = (thing) => thing instanceof AxiosHeaders ? { ...thing } : thing;
	var ownEnumerableKeys = (thing) => {
		if (Object.getOwnPropertySymbols && Object.getOwnPropertyDescriptor) return Object.keys(thing).concat(Object.getOwnPropertySymbols(thing).filter((symbol) => {
			const descriptor = Object.getOwnPropertyDescriptor(thing, symbol);
			return descriptor && descriptor.enumerable;
		}));
		return Object.keys(thing);
	};
	function mergeParams(a, b) {
		const pending = [];
		const copies = /* @__PURE__ */ new WeakMap();
		const empty = {};
		function copy(target, source) {
			if (!utils$1.isPlainObject(source)) return utils$1.isArray(source) ? source.slice() : source;
			const base = utils$1.isPlainObject(target) ? target : empty;
			let bases = copies.get(source);
			if (!bases) {
				bases = /* @__PURE__ */ new WeakMap();
				copies.set(source, bases);
			}
			if (bases.has(base)) return bases.get(base);
			const result = {};
			bases.set(base, result);
			pending.push({
				base,
				source,
				result
			});
			return result;
		}
		const result = utils$1.isUndefined(b) ? copy(void 0, a) : copy(a, b);
		while (pending.length) {
			const { base, source, result: target } = pending.pop();
			const baseKeys = new Set(ownEnumerableKeys(base));
			const sourceKeys = new Set(ownEnumerableKeys(source));
			(/* @__PURE__ */ new Set([...baseKeys, ...sourceKeys])).forEach((key) => {
				if (key === "__proto__" || key === "constructor" || key === "prototype") return;
				const hasSource = sourceKeys.has(key);
				const value = hasSource ? source[key] : void 0;
				const previous = (!hasSource || utils$1.isPlainObject(value)) && baseKeys.has(key) ? base[key] : void 0;
				target[key] = hasSource ? copy(previous, value) : copy(void 0, previous);
			});
		}
		assertParamsAcyclic(result);
		return result;
	}
	function getMergedValue(target, source, prop, caseless) {
		if (utils$1.isPlainObject(target) && utils$1.isPlainObject(source)) return utils$1.merge.call({ caseless }, target, source);
		else if (utils$1.isPlainObject(source)) return utils$1.merge({}, source);
		else if (utils$1.isArray(source)) return source.slice();
		return source;
	}
	function mergeDeepProperties(a, b, prop, caseless) {
		if (!utils$1.isUndefined(b)) return getMergedValue(a, b, prop, caseless);
		else if (!utils$1.isUndefined(a)) return getMergedValue(void 0, a, prop, caseless);
	}
	function valueFromConfig2(a, b) {
		if (!utils$1.isUndefined(b)) return getMergedValue(void 0, b);
	}
	function defaultToConfig2(a, b) {
		if (!utils$1.isUndefined(b)) return getMergedValue(void 0, b);
		else if (!utils$1.isUndefined(a)) return getMergedValue(void 0, a);
	}
	function getMergedTransitionalOption(config1, config2, prop) {
		const transitional2 = utils$1.hasOwnProp(config2, "transitional") ? config2.transitional : void 0;
		if (!utils$1.isUndefined(transitional2)) {
			if (utils$1.isPlainObject(transitional2)) {
				if (utils$1.hasOwnProp(transitional2, prop)) return transitional2[prop];
			} else return;
		}
		const transitional1 = utils$1.hasOwnProp(config1, "transitional") ? config1.transitional : void 0;
		if (utils$1.isPlainObject(transitional1) && utils$1.hasOwnProp(transitional1, prop)) return transitional1[prop];
	}
	function mergeDirectKeys(a, b, prop, config1, config2) {
		if (utils$1.hasOwnProp(config2, prop)) return getMergedValue(a, b);
		else if (utils$1.hasOwnProp(config1, prop)) return getMergedValue(void 0, a);
	}
	function mergeHeaders(a, b, prop) {
		return mergeDeepProperties(headersToObject(a), headersToObject(b), prop, true);
	}
	var hasOwnPropertyDescriptor = Object.freeze({
		__proto__: null,
		value: Object.prototype.hasOwnProperty,
		enumerable: false,
		writable: true,
		configurable: true
	});
	var mergeMap = {
		url: valueFromConfig2,
		method: valueFromConfig2,
		data: valueFromConfig2,
		baseURL: defaultToConfig2,
		transformRequest: defaultToConfig2,
		transformResponse: defaultToConfig2,
		params: mergeParams,
		paramsSerializer: defaultToConfig2,
		timeout: defaultToConfig2,
		timeoutErrorMessage: defaultToConfig2,
		withCredentials: defaultToConfig2,
		withXSRFToken: defaultToConfig2,
		adapter: defaultToConfig2,
		responseType: defaultToConfig2,
		xsrfCookieName: defaultToConfig2,
		xsrfHeaderName: defaultToConfig2,
		onUploadProgress: defaultToConfig2,
		onDownloadProgress: defaultToConfig2,
		decompress: defaultToConfig2,
		maxContentLength: defaultToConfig2,
		maxBodyLength: defaultToConfig2,
		beforeRedirect: defaultToConfig2,
		transport: defaultToConfig2,
		httpAgent: defaultToConfig2,
		httpsAgent: defaultToConfig2,
		cancelToken: defaultToConfig2,
		socketPath: defaultToConfig2,
		allowedSocketPaths: defaultToConfig2,
		responseEncoding: defaultToConfig2,
		validateStatus: mergeDirectKeys,
		headers: mergeHeaders
	};
	/**
	* Config-specific merge-function which creates a new config-object
	* by merging two configuration objects together.
	*
	* @param {Object} config1
	* @param {Object} config2
	*
	* @returns {Object} New object resulting from merging config2 to config1
	*/
	function mergeConfig(config1, config2) {
		config1 = config1 || {};
		config2 = config2 || {};
		const config = Object.create(null);
		Object.defineProperty(config, "hasOwnProperty", hasOwnPropertyDescriptor);
		const keys = ownEnumerableKeys({
			...config1,
			...config2
		});
		for (let i = 0, len = keys.length; i < len; i++) {
			const prop = keys[i];
			if (prop === "__proto__" || prop === "constructor" || prop === "prototype") continue;
			const merge = utils$1.hasOwnProp(mergeMap, prop) ? mergeMap[prop] : mergeDeepProperties;
			const a = utils$1.hasOwnProp(config1, prop) ? config1[prop] : void 0;
			const b = utils$1.hasOwnProp(config2, prop) ? config2[prop] : void 0;
			const configValue = merge === mergeDirectKeys ? merge(a, b, prop, config1, config2) : merge(a, b, prop);
			utils$1.isUndefined(configValue) && merge !== mergeDirectKeys || (config[prop] = configValue);
		}
		if (utils$1.hasOwnProp(config2, "validateStatus") && utils$1.isUndefined(config2.validateStatus) && getMergedTransitionalOption(config1, config2, "validateStatusUndefinedResolves") === false) {
			if (utils$1.hasOwnProp(config1, "validateStatus")) config.validateStatus = getMergedValue(void 0, config1.validateStatus);
			else delete config.validateStatus;
		}
		return config;
	}
	var FORM_DATA_CONTENT_HEADERS = ["content-type", "content-length"];
	/**
	* Apply the headers generated by a FormData implementation to the request headers,
	* honoring the `formDataHeaderPolicy` option: with 'content-only', copy only the
	* content-* headers; otherwise merge all of them.
	*
	* @param {AxiosHeaders} headers - the request headers to mutate
	* @param {Object | null | undefined} formHeaders - headers produced by the FormData implementation
	* @param {String} [policy] - the resolved `formDataHeaderPolicy` config value
	*
	* @returns {void}
	*/
	function setFormDataHeaders(headers, formHeaders, policy) {
		if (policy !== "content-only") {
			headers.set(formHeaders);
			return;
		}
		Object.entries(formHeaders || {}).forEach(([key, val]) => {
			if (FORM_DATA_CONTENT_HEADERS.includes(key.toLowerCase())) headers.set(key, val);
		});
	}
	/**
	* Encode a UTF-8 string to a Latin-1 byte string for use with btoa().
	* This is a modern replacement for the deprecated unescape(encodeURIComponent(str)) pattern.
	*
	* @param {string} str The string to encode
	*
	* @returns {string} UTF-8 bytes as a Latin-1 string
	*/
	var encodeUTF8$1 = (str) => encodeURIComponent(str).replace(/%([0-9A-F]{2})/gi, (_, hex) => String.fromCharCode(parseInt(hex, 16)));
	var readCookie = (name) => cookies.read(name);
	function resolveConfig(config, readXsrfCookie = readCookie) {
		const newConfig = mergeConfig({}, config);
		const own = (key) => utils$1.hasOwnProp(newConfig, key) ? newConfig[key] : void 0;
		const data = own("data");
		let withXSRFToken = own("withXSRFToken");
		const xsrfHeaderName = own("xsrfHeaderName");
		const xsrfCookieName = own("xsrfCookieName");
		let headers = own("headers");
		const auth = own("auth");
		const baseURL = own("baseURL");
		const allowAbsoluteUrls = own("allowAbsoluteUrls");
		const url = own("url");
		newConfig.headers = headers = AxiosHeaders.from(headers);
		newConfig.url = buildURL(buildFullPath(baseURL, url, allowAbsoluteUrls, newConfig), own("params"), own("paramsSerializer"));
		if (auth) {
			const username = utils$1.getSafeProp(auth, "username") || "";
			const password = utils$1.getSafeProp(auth, "password") || "";
			const transitional = own("transitional");
			const encodeUsername = transitional && utils$1.hasOwnProp(transitional, "encodeBasicAuthUsername") && transitional.encodeBasicAuthUsername === true;
			try {
				headers.set("Authorization", "Basic " + btoa((encodeUsername ? encodeUTF8$1(username) : username) + ":" + (password ? encodeUTF8$1(password) : "")));
			} catch (e) {
				throw AxiosError.from(e, AxiosError.ERR_BAD_OPTION_VALUE, config);
			}
		}
		if (utils$1.isFormData(data)) {
			const getHeaders = utils$1.getSafeProp(data, "getHeaders");
			if (platform.hasStandardBrowserEnv || platform.hasStandardBrowserWebWorkerEnv || utils$1.isReactNative(data)) headers.setContentType(void 0);
			else if (utils$1.isFunction(getHeaders)) setFormDataHeaders(headers, getHeaders.call(data), own("formDataHeaderPolicy"));
		}
		if (platform.hasStandardBrowserEnv) {
			if (utils$1.isFunction(withXSRFToken)) withXSRFToken = withXSRFToken(newConfig);
			if (withXSRFToken === true || withXSRFToken == null && isURLSameOrigin(newConfig.url)) {
				const xsrfValue = xsrfHeaderName && xsrfCookieName && readXsrfCookie(xsrfCookieName);
				if (xsrfValue) headers.set(xsrfHeaderName, xsrfValue);
			}
		}
		return newConfig;
	}
	var xhrAdapter = typeof XMLHttpRequest !== "undefined" && function(config) {
		return new Promise(function dispatchXhrRequest(resolve, reject) {
			let useAsyncXsrf;
			try {
				const store = platform.hasStandardBrowserEnv && typeof window !== "undefined" && window.cookieStore;
				useAsyncXsrf = store && utils$1.isFunction(store.get);
			} catch (e) {}
			let xsrfCookieName;
			const _config = resolveConfig(config, useAsyncXsrf ? (name) => {
				xsrfCookieName = name;
				return null;
			} : void 0);
			let requestData = _config.data;
			const requestHeaders = AxiosHeaders.from(_config.headers).normalize();
			let { responseType, onUploadProgress, onDownloadProgress } = _config;
			let onCanceled;
			let timeoutId;
			let uploadThrottled, downloadThrottled;
			let flushUpload, flushDownload, flushDownloadWithEvent;
			function done() {
				clearTimeout(timeoutId);
				try {
					flushUpload && flushUpload();
				} catch (err) {
					setTimeout(() => {
						throw err;
					});
				}
				try {
					flushDownload && flushDownload();
				} catch (err) {
					setTimeout(() => {
						throw err;
					});
				}
				if (request) {
					downloadThrottled && request.removeEventListener("progress", downloadThrottled);
					if (request.upload) {
						uploadThrottled && request.upload.removeEventListener("progress", uploadThrottled);
						flushUpload && request.upload.removeEventListener("loadend", flushUpload);
					}
				}
				_config.cancelToken && _config.cancelToken.unsubscribe(onCanceled);
				_config.signal && _config.signal.removeEventListener("abort", onCanceled);
			}
			let request = new XMLHttpRequest();
			request.open(_config.method.toUpperCase(), _config.url, true);
			request.timeout = _config.timeout;
			function onloadend(event) {
				if (!request) return;
				if (request.status === 0 && (parseProtocol(normalizeURLForProtocolCheck(_config.url)) || parseProtocol(platform.origin)) !== "file" && !(request.responseURL && request.responseURL.startsWith("file:"))) {
					reject(new AxiosError("Request aborted", AxiosError.ECONNABORTED, config, request));
					done();
					request = null;
					return;
				}
				try {
					if (event) flushDownloadWithEvent && flushDownloadWithEvent(event);
					else flushDownload && flushDownload();
				} catch (err) {
					setTimeout(() => {
						throw err;
					});
				}
				if (!request) return;
				const responseHeaders = AxiosHeaders.from("getAllResponseHeaders" in request && request.getAllResponseHeaders());
				settle(function _resolve(value) {
					resolve(value);
					done();
				}, function _reject(err) {
					reject(err);
					done();
				}, {
					data: !responseType || responseType === "text" || responseType === "json" ? request.responseText : request.response,
					status: request.status,
					statusText: request.statusText,
					headers: responseHeaders,
					config,
					request
				});
				request = null;
			}
			if ("onloadend" in request) request.onloadend = onloadend;
			else request.onreadystatechange = function handleLoad() {
				if (!request || request.readyState !== 4) return;
				if (request.status === 0 && !(request.responseURL && request.responseURL.startsWith("file:"))) return;
				setTimeout(onloadend);
			};
			request.onabort = function handleAbort() {
				if (!request) return;
				reject(new AxiosError("Request aborted", AxiosError.ECONNABORTED, config, request));
				done();
				request = null;
			};
			request.onerror = function handleError(event) {
				const err = new AxiosError(event && event.message ? event.message : "Network Error", AxiosError.ERR_NETWORK, config, request);
				err.event = event || null;
				reject(err);
				done();
				request = null;
			};
			request.ontimeout = function handleTimeout() {
				if (!request) return;
				let timeoutErrorMessage = _config.timeout ? "timeout of " + _config.timeout + "ms exceeded" : "timeout exceeded";
				const transitional = _config.transitional || transitionalDefaults;
				if (_config.timeoutErrorMessage) timeoutErrorMessage = _config.timeoutErrorMessage;
				reject(new AxiosError(timeoutErrorMessage, transitional.clarifyTimeoutError ? AxiosError.ETIMEDOUT : AxiosError.ECONNABORTED, config, request));
				done();
				request = null;
			};
			requestData === void 0 && requestHeaders.setContentType(null);
			if (!utils$1.isUndefined(_config.withCredentials)) request.withCredentials = !!_config.withCredentials;
			if (responseType && responseType !== "json") request.responseType = _config.responseType;
			if (onDownloadProgress) {
				[downloadThrottled, flushDownload, flushDownloadWithEvent] = progressEventReducer(onDownloadProgress, true);
				request.addEventListener("progress", downloadThrottled);
			}
			if (onUploadProgress && request.upload) {
				[uploadThrottled, flushUpload] = progressEventReducer(onUploadProgress);
				request.upload.addEventListener("progress", uploadThrottled);
				request.upload.addEventListener("loadend", flushUpload);
			}
			if (_config.cancelToken || _config.signal) {
				onCanceled = (cancel) => {
					if (!request) return;
					reject(!cancel || cancel.type ? new CanceledError(null, config, request) : cancel);
					const xhr = request;
					done();
					request = null;
					xhr.abort();
				};
				_config.cancelToken && _config.cancelToken.subscribe(onCanceled);
				if (!request) return;
				if (_config.signal) _config.signal.aborted ? onCanceled() : _config.signal.addEventListener("abort", onCanceled);
			}
			if (!request) return;
			const protocol = parseProtocol(_config.url);
			if (protocol && !platform.protocols.includes(protocol)) {
				reject(new AxiosError("Unsupported protocol " + protocol + ":", AxiosError.ERR_BAD_REQUEST, config));
				done();
				return;
			}
			const sendRequest = () => {
				if (!request) return;
				if ("setRequestHeader" in request) utils$1.forEach(toByteStringHeaderObject(requestHeaders), function setRequestHeader(val, key) {
					request.setRequestHeader(key, val);
				});
				request.send(requestData || null);
			};
			if (xsrfCookieName) {
				const now = typeof performance !== "undefined" && utils$1.isFunction(performance.now) ? () => performance.now() : Date.now;
				const deadline = request.timeout > 0 ? now() + Number(request.timeout) : void 0;
				const abortOnTimeout = () => {
					if (!request) return;
					const xhr = request;
					xhr.ontimeout();
					xhr.abort();
				};
				if (deadline !== void 0) {
					const scheduleTimeout = () => {
						const remaining = deadline - now();
						if (remaining > 0) timeoutId = setTimeout(scheduleTimeout, Math.min(remaining, 0x7fffffff));
						else abortOnTimeout();
					};
					scheduleTimeout();
				}
				cookies.readAsync(xsrfCookieName).then((value) => {
					if (!request) return;
					if (deadline !== void 0 && now() >= deadline) {
						abortOnTimeout();
						return;
					}
					if (value) {
						const headerName = utils$1.hasOwnProp(_config, "xsrfHeaderName") && _config.xsrfHeaderName;
						requestHeaders.set(headerName, value);
					}
					sendRequest();
				}).catch((error) => {
					if (!request) return;
					reject(AxiosError.from(error, null, config, request));
					done();
					request = null;
				});
			} else sendRequest();
		});
	};
	var composeSignals = (signals, timeout) => {
		signals = signals ? signals.filter(Boolean) : [];
		if (!timeout && !signals.length) return;
		const controller = new AbortController();
		let aborted = false;
		const onabort = function(reason) {
			if (!aborted) {
				aborted = true;
				unsubscribe();
				const err = reason instanceof Error ? reason : this.reason;
				controller.abort(err instanceof AxiosError ? err : new CanceledError(err instanceof Error ? err.message : err));
			}
		};
		let timer = timeout && setTimeout(() => {
			timer = null;
			onabort(new AxiosError(`timeout of ${timeout}ms exceeded`, AxiosError.ETIMEDOUT));
		}, timeout);
		const unsubscribe = () => {
			if (!signals) return;
			timer && clearTimeout(timer);
			timer = null;
			signals.forEach((signal) => {
				const unsubscribeSignal = utils$1.getSafeProp(signal, "unsubscribe");
				utils$1.isFunction(unsubscribeSignal) ? unsubscribeSignal.call(signal, onabort) : signal.removeEventListener("abort", onabort);
			});
			signals = null;
		};
		signals.forEach((signal) => {
			if (aborted) return;
			if (signal.aborted) {
				onabort.call(signal);
				return;
			}
			signal.addEventListener("abort", onabort, { once: true });
		});
		const { signal } = controller;
		signal.unsubscribe = () => utils$1.asap(unsubscribe);
		return signal;
	};
	var streamChunk = function* (chunk, chunkSize) {
		let len = chunk.byteLength;
		if (len < chunkSize) {
			yield chunk;
			return;
		}
		let pos = 0;
		let end;
		while (pos < len) {
			end = pos + chunkSize;
			yield chunk.slice(pos, end);
			pos = end;
		}
	};
	var readBytes = async function* (iterable, chunkSize) {
		for await (const chunk of readStream(iterable)) yield* streamChunk(chunk, chunkSize);
	};
	var readStream = async function* (stream) {
		if (stream[Symbol.asyncIterator]) {
			yield* stream;
			return;
		}
		const reader = stream.getReader();
		try {
			for (;;) {
				const { done, value } = await reader.read();
				if (done) break;
				yield value;
			}
		} finally {
			await reader.cancel();
		}
	};
	var trackStream = (stream, chunkSize, onProgress, onFinish) => {
		const iterator = readBytes(stream, chunkSize);
		let bytes = 0;
		let done;
		let _onFinish = (e) => {
			if (!done) {
				done = true;
				onFinish && onFinish(e);
			}
		};
		return new ReadableStream({
			async pull(controller) {
				try {
					const { done, value } = await iterator.next();
					if (done) {
						_onFinish();
						controller.close();
						return;
					}
					let len = value.byteLength;
					if (onProgress) onProgress(bytes += len);
					controller.enqueue(new Uint8Array(value));
				} catch (err) {
					iterator.return().catch(() => {});
					_onFinish(err);
					throw err;
				}
			},
			cancel(reason) {
				_onFinish(reason);
				return iterator.return();
			}
		}, { highWaterMark: 2 });
	};
	var CRLF = "\r\n";
	var normalizeLines = (value) => String(value).replace(/\r\n|\r|\n/g, CRLF);
	var escapeName = (value) => String(value).replace(/[\r\n"]/g, (char) => char === "\r" ? "%0D" : char === "\n" ? "%0A" : "%22");
	var stringBytes = (value, normalize) => {
		let length = 0;
		for (let i = 0; i < value.length; i++) {
			const code = value.charCodeAt(i);
			if (normalize && (code === 13 || code === 10)) {
				if (code === 13 && value.charCodeAt(i + 1) === 10) i++;
				length += 2;
			} else if (code < 128) length++;
			else if (code < 2048) length += 2;
			else if (code >= 55296 && code <= 56319 && value.charCodeAt(i + 1) >= 56320 && value.charCodeAt(i + 1) <= 57343) {
				length += 4;
				i++;
			} else length += 3;
		}
		return length;
	};
	var FormDataError = class extends TypeError {
		constructor(message, reason) {
			super(message);
			this.name = "FormDataError";
			this.reason = reason;
		}
	};
	function formDataToBlob(form, Blob, limit, limitError, boundary) {
		if (!utils$1.isFunction(Blob)) throw new FormDataError("Blob is not supported", "blob");
		if (!utils$1.isString(boundary) || !/^[A-Za-z0-9'()+_,./:=? -]{1,70}$/.test(boundary) || / $/.test(boundary)) throw new FormDataError("Invalid multipart boundary", "boundary");
		const footer = "--" + boundary + "--\r\n";
		let length = footer.length;
		const parts = [];
		const checkLength = (extra) => {
			if (length + extra > limit) throw limitError();
		};
		checkLength(0);
		for (const [name, value] of form) {
			const isString = utils$1.isString(value);
			const valueLength = isString ? stringBytes(value, true) : value.size;
			if (!Number.isFinite(valueLength) || valueLength < 0) throw new FormDataError("Unsupported FormData part size", "part");
			checkLength(valueLength + stringBytes(name, true) + (!isString && value.name ? stringBytes(value.name, false) : 0) + (!isString && value.type ? stringBytes(value.type, false) : 0));
			let header = "--" + boundary + "\r\nContent-Disposition: form-data; name=\"" + escapeName(normalizeLines(name)) + "\"";
			if (!isString) header += "; filename=\"" + escapeName(utils$1.isString(value.name) ? value.name : "blob") + "\"\r\nContent-Type: " + String(value.type || "application/octet-stream").replace(/[\r\n]/g, "");
			header += "\r\n\r\n";
			const partLength = stringBytes(header, false) + valueLength + 2;
			checkLength(partLength);
			length += partLength;
			parts.push({
				header,
				value,
				isString
			});
		}
		const blobParts = [];
		for (const part of parts) blobParts.push(part.header, part.isString ? normalizeLines(part.value) : part.value, CRLF);
		blobParts.push(footer);
		return new Blob(blobParts, { type: "multipart/form-data; boundary=" + boundary });
	}
	function createMultipartBody(form, Blob, limit, limitError, boundary) {
		if (!utils$1.isFunction(Blob)) throw new AxiosError("Blob is not supported", AxiosError.ERR_NOT_SUPPORT);
		if (boundary === void 0) {
			if (utils$1.isFunction(platform.generateString)) boundary = "axios-" + platform.generateString(36, "0123456789abcdef");
			else {
				const crypto = utils$1.global.crypto;
				if (!crypto || !utils$1.isFunction(crypto.getRandomValues)) throw new AxiosError("Random byte generation is not supported", AxiosError.ERR_NOT_SUPPORT);
				const random = /* @__PURE__ */ new Uint8Array(18);
				crypto.getRandomValues(random);
				boundary = "axios-" + Array.from(random, (value) => ("0" + value.toString(16)).slice(-2)).join("");
			}
		}
		try {
			return formDataToBlob(form, Blob, limit, limitError, boundary);
		} catch (error) {
			if (error instanceof FormDataError) {
				const code = error.reason === "boundary" ? AxiosError.ERR_BAD_OPTION_VALUE : AxiosError.ERR_BAD_REQUEST;
				throw new AxiosError(error.message, code);
			}
			throw error;
		}
	}
	/**
	* Estimate data: URL byte lengths *without* allocating large buffers.
	* - Fetch percent-decodes a base64 body before decoding it.
	* - Node's Buffer.from(body, 'base64') sizes its backing allocation from the
	*   percent-decoded body, including ignored characters and content after padding.
	* - Non-base64 data is percent-decoded and then encoded as UTF-8.
	*/
	var isHexDigit = (charCode) => charCode >= 48 && charCode <= 57 || charCode >= 65 && charCode <= 70 || charCode >= 97 && charCode <= 102;
	var isPercentEncodedByte = (str, i, len) => i + 2 < len && isHexDigit(str.charCodeAt(i + 1)) && isHexDigit(str.charCodeAt(i + 2));
	var hexValue = (charCode) => charCode <= 57 ? charCode - 48 : (charCode & 223) - 55;
	var isBase64Char = (charCode) => charCode >= 65 && charCode <= 90 || charCode >= 97 && charCode <= 122 || charCode >= 48 && charCode <= 57 || charCode === 43 || charCode === 47 || charCode === 45 || charCode === 95;
	var isBase64Whitespace = (charCode) => charCode === 9 || charCode === 10 || charCode === 12 || charCode === 13 || charCode === 32;
	var base64Bytes = (significant) => {
		const groups = Math.floor(significant / 4);
		const remainder = significant % 4;
		return groups * 3 + (remainder === 2 ? 1 : remainder === 3 ? 2 : 0);
	};
	var estimateBase64BufferAllocation = (body) => {
		const len = body.length;
		let padding = 0;
		if (len > 0 && body.charCodeAt(len - 1) === 61) {
			padding++;
			if (len > 1 && body.charCodeAt(len - 2) === 61) padding++;
		}
		return Math.floor((len - padding) * 3 / 4);
	};
	var estimatePercentDecodedBase64Bytes = (body) => {
		const len = body.length;
		let significant = 0;
		let padding = 0;
		let invalid = false;
		for (let i = 0; i < len; i++) {
			let code = body.charCodeAt(i);
			if (code === 37 && isPercentEncodedByte(body, i, len)) {
				code = hexValue(body.charCodeAt(i + 1)) * 16 + hexValue(body.charCodeAt(i + 2));
				i += 2;
			}
			if (isBase64Whitespace(code)) continue;
			if (code === 61) {
				padding++;
				continue;
			}
			if (!isBase64Char(code) || padding > 0) {
				invalid = true;
				continue;
			}
			significant++;
		}
		if (invalid || padding > 2 || padding > 0 && (significant + padding) % 4 !== 0 || significant % 4 === 1) return estimateBase64BufferAllocation(body);
		return base64Bytes(significant);
	};
	var estimateDataURLBytes = (url, estimateBase64, base64Pattern) => {
		if (!url || typeof url !== "string") return 0;
		if (!/^data:/i.test(url)) return 0;
		const comma = url.indexOf(",");
		if (comma < 0) return 0;
		const meta = url.slice(5, comma);
		const body = url.slice(comma + 1);
		if (base64Pattern.test(meta)) return estimateBase64(body);
		let bytes = 0;
		for (let i = 0, len = body.length; i < len; i++) {
			const c = body.charCodeAt(i);
			if (c === 37 && isPercentEncodedByte(body, i, len)) {
				bytes += 1;
				i += 2;
			} else if (c < 128) bytes += 1;
			else if (c < 2048) bytes += 2;
			else if (c >= 55296 && c <= 56319 && i + 1 < len) {
				const next = body.charCodeAt(i + 1);
				if (next >= 56320 && next <= 57343) {
					bytes += 4;
					i++;
				} else bytes += 3;
			} else bytes += 3;
		}
		return bytes;
	};
	/**
	* Estimate the percent-decoded payload size used by Fetch data: URLs.
	*
	* @param {string} url
	* @returns {number}
	*/
	function estimateDataURLDecodedBytes(url) {
		const fragmentIndex = typeof url === "string" ? url.indexOf("#") : -1;
		return estimateDataURLBytes(fragmentIndex === -1 ? url : url.slice(0, fragmentIndex), estimatePercentDecodedBase64Bytes, /; *base64[\t\n\f\r ]*$/i);
	}
	var VERSION = "1.22.0";
	var DEFAULT_CHUNK_SIZE = 65536;
	var DEFAULT_REQUEST_OPTIONS = {
		cache: "default",
		redirect: "follow",
		referrer: "about:client",
		referrerPolicy: "",
		mode: "cors",
		integrity: "",
		keepalive: false,
		priority: "auto",
		window: null
	};
	var { isFunction } = utils$1;
	/**
	* Encode a UTF-8 string to a Latin-1 byte string for use with btoa().
	* This is a modern replacement for the deprecated unescape(encodeURIComponent(str)) pattern.
	*
	* @param {string} str The string to encode
	*
	* @returns {string} UTF-8 bytes as a Latin-1 string
	*/
	var encodeUTF8 = (str) => encodeURIComponent(str).replace(/%([0-9A-F]{2})/gi, (_, hex) => String.fromCharCode(parseInt(hex, 16)));
	var decodeURIComponentSafe = (value) => {
		if (!utils$1.isString(value)) return value;
		try {
			return decodeURIComponent(value);
		} catch (error) {
			return value;
		}
	};
	var test = (fn, ...args) => {
		try {
			return !!fn(...args);
		} catch (e) {
			return false;
		}
	};
	var ignoreRejection = (result) => {
		try {
			if (result !== null && (typeof result === "object" || typeof result === "function")) {
				const then = result.then;
				if (isFunction(then)) then.call(result, void 0, utils$1.noop);
			}
		} catch (e) {}
	};
	var cancelProbeBody = (body) => {
		if (body == null) return;
		try {
			const cancel = body.cancel;
			if (isFunction(cancel)) ignoreRejection(cancel.call(body));
		} catch (e) {}
	};
	var maybeWithAuthCredentials = (url) => {
		const protocolIndex = url.indexOf("://");
		let urlToCheck = url;
		if (protocolIndex !== -1) urlToCheck = urlToCheck.slice(protocolIndex + 3);
		return urlToCheck.includes("@") || urlToCheck.includes(":");
	};
	var factory = (env) => {
		const globalObject = utils$1.global !== void 0 && utils$1.global !== null ? utils$1.global : globalThis;
		const { ReadableStream, TextEncoder } = globalObject;
		env = utils$1.merge.call({ skipUndefined: true }, {
			Request: globalObject.Request,
			Response: globalObject.Response,
			Blob: globalObject.Blob
		}, env);
		const envFetch = utils$1.hasOwnProp(env, "fetch") ? env.fetch : void 0;
		const { Request, Response, Blob } = env;
		const isFetchSupported = envFetch ? isFunction(envFetch) : typeof fetch === "function";
		const isRequestSupported = isFunction(Request);
		const isResponseSupported = isFunction(Response);
		if (!isFetchSupported) return false;
		const isReadableStreamSupported = isFetchSupported && isFunction(ReadableStream);
		const encodeText = isFetchSupported && (typeof TextEncoder === "function" ? ((encoder) => (str) => encoder.encode(str))(new TextEncoder()) : async (str) => new Uint8Array(await new Request(str).arrayBuffer()));
		const supportsRequestStream = isRequestSupported && isReadableStreamSupported && test(() => {
			let duplexAccessed = false;
			const request = new Request(platform.origin, {
				body: new ReadableStream(),
				method: "POST",
				get duplex() {
					duplexAccessed = true;
					return "half";
				}
			});
			const hasContentType = request.headers.has("Content-Type");
			if (request.body != null) ignoreRejection(request.body.cancel());
			return duplexAccessed && !hasContentType;
		});
		const supportsResponseStream = isResponseSupported && isReadableStreamSupported && test(() => {
			const probeBody = new Response("").body;
			try {
				return utils$1.isReadableStream(probeBody);
			} finally {
				cancelProbeBody(probeBody);
			}
		});
		const requestDefaults = Object.assign(Object.create(null), DEFAULT_REQUEST_OPTIONS);
		if (isRequestSupported && !test(() => new Request(platform.origin, requestDefaults))) {
			delete requestDefaults.cache;
			if (!test(() => new Request(platform.origin, requestDefaults))) requestDefaults.cache = DEFAULT_REQUEST_OPTIONS.cache;
		}
		const resolvers = { stream: supportsResponseStream && ((res) => res.body) };
		isFetchSupported && (() => {
			[
				"text",
				"arrayBuffer",
				"blob",
				"formData",
				"stream"
			].forEach((type) => {
				!resolvers[type] && (resolvers[type] = (res, config) => {
					let method = res && res[type];
					if (method) return method.call(res);
					throw new AxiosError(`Response type '${type}' is not supported`, AxiosError.ERR_NOT_SUPPORT, config);
				});
			});
		})();
		const getBodyLength = async (body) => {
			if (body == null) return 0;
			if (utils$1.isBlob(body)) return body.size;
			if (utils$1.isArrayBufferView(body) || utils$1.isArrayBuffer(body)) return body.byteLength;
			if (utils$1.isURLSearchParams(body)) body = body + "";
			if (utils$1.isString(body)) return (await encodeText(body)).byteLength;
		};
		const resolveBodyLength = async (headers, body) => {
			const length = utils$1.toFiniteNumber(headers.getContentLength());
			return length == null ? getBodyLength(body) : length;
		};
		return async (config) => {
			let { url, method, data, signal, cancelToken, timeout, onDownloadProgress, onUploadProgress, responseType, headers, withCredentials = "same-origin", fetchOptions, maxContentLength, maxBodyLength, maxRedirects } = resolveConfig(config);
			const hasMaxContentLength = utils$1.isNumber(maxContentLength) && maxContentLength > -1;
			const hasMaxBodyLength = utils$1.isNumber(maxBodyLength) && maxBodyLength > -1;
			const own = (key) => utils$1.hasOwnProp(config, key) ? config[key] : void 0;
			let _fetch = envFetch || fetch;
			responseType = responseType ? (responseType + "").toLowerCase() : "text";
			let composedSignal = composeSignals([signal, cancelToken && cancelToken.toAbortSignal()], timeout);
			let request = null;
			const unsubscribe = composedSignal && composedSignal.unsubscribe && (() => {
				composedSignal.unsubscribe();
			});
			let requestContentLength;
			let pendingBodyError = null;
			let pendingResponseError = null;
			const maxBodyLengthError = () => new AxiosError("Request body larger than maxBodyLength limit", AxiosError.ERR_BAD_REQUEST, config, request);
			try {
				let auth = void 0;
				const configAuth = own("auth");
				if (configAuth) auth = {
					username: utils$1.getSafeProp(configAuth, "username") || "",
					password: utils$1.getSafeProp(configAuth, "password") || ""
				};
				let parsedURL;
				if (maybeWithAuthCredentials(url)) {
					parsedURL = new URL(url, platform.origin);
					if (!auth && (parsedURL.username || parsedURL.password)) auth = {
						username: decodeURIComponentSafe(parsedURL.username),
						password: decodeURIComponentSafe(parsedURL.password)
					};
					if (parsedURL.username || parsedURL.password) {
						parsedURL.username = "";
						parsedURL.password = "";
						url = parsedURL.href;
					}
				}
				if (auth) {
					headers.delete("authorization");
					headers.set("Authorization", "Basic " + btoa(encodeUTF8((auth.username || "") + ":" + (auth.password || ""))));
				}
				if (hasMaxContentLength && parsedURL && parsedURL.protocol === "data:") {
					if (estimateDataURLDecodedBytes(parsedURL.href) > maxContentLength) throw new AxiosError("maxContentLength size of " + maxContentLength + " exceeded", AxiosError.ERR_BAD_RESPONSE, config, request);
				}
				const formContentType = utils$1.isSpecCompliantForm(data) && AxiosHeaders.from(own("headers")).getContentType();
				let formBoundary;
				if (utils$1.isString(formContentType) && /^multipart\/form-data(?:\s*;|$)/i.test(formContentType.trim())) {
					const parameters = AxiosHeaders.parseParameters(formContentType);
					if (utils$1.hasOwnProp(parameters, "boundary")) formBoundary = parameters.boundary;
				}
				if (utils$1.isSpecCompliantForm(data) && method !== "get" && method !== "head" && (hasMaxBodyLength || onUploadProgress && supportsRequestStream || formBoundary !== void 0)) {
					data = createMultipartBody(data, Blob, hasMaxBodyLength ? maxBodyLength : 1e400, maxBodyLengthError, formBoundary);
					headers.setContentType(formBoundary === void 0 ? data.type : formContentType);
					requestContentLength = data.size;
				}
				if (hasMaxBodyLength && method !== "get" && method !== "head") {
					const outboundLength = await getBodyLength(data);
					if (typeof outboundLength === "number" && isFinite(outboundLength)) {
						requestContentLength = outboundLength;
						if (outboundLength > maxBodyLength) throw maxBodyLengthError();
					}
				}
				const mustEnforceStreamBody = hasMaxBodyLength && (utils$1.isReadableStream(data) || utils$1.isStream(data));
				const trackRequestStream = (stream, onProgress, flush) => trackStream(stream, DEFAULT_CHUNK_SIZE, (loadedBytes) => {
					if (hasMaxBodyLength && loadedBytes > maxBodyLength) throw pendingBodyError = maxBodyLengthError();
					onProgress && onProgress(loadedBytes);
				}, flush);
				if (supportsRequestStream && method !== "get" && method !== "head" && (onUploadProgress || mustEnforceStreamBody)) {
					requestContentLength = requestContentLength == null ? await resolveBodyLength(headers, data) : requestContentLength;
					if (requestContentLength !== 0 || mustEnforceStreamBody) {
						let _request = new Request(url, {
							method: "POST",
							body: data,
							duplex: "half"
						});
						let contentTypeHeader;
						if (utils$1.isFormData(data) && (contentTypeHeader = _request.headers.get("content-type"))) headers.setContentType(contentTypeHeader);
						if (_request.body) {
							const [onProgress, flush] = onUploadProgress && progressEventDecorator(requestContentLength, progressEventReducer(asyncDecorator(onUploadProgress))) || [];
							data = trackRequestStream(_request.body, onProgress, flush);
						}
					}
				} else if (mustEnforceStreamBody && !isRequestSupported && isReadableStreamSupported && method !== "get" && method !== "head") data = trackRequestStream(data);
				else if (mustEnforceStreamBody && isRequestSupported && !supportsRequestStream && method !== "get" && method !== "head") throw new AxiosError("Stream request bodies are not supported by the current fetch implementation", AxiosError.ERR_NOT_SUPPORT, config, request);
				if (!utils$1.isString(withCredentials)) withCredentials = withCredentials ? "include" : "omit";
				const isCredentialsSupported = isRequestSupported && "credentials" in Request.prototype;
				if (utils$1.isFormData(data)) {
					const contentType = headers.getContentType();
					if (contentType && /^multipart\/form-data/i.test(contentType) && !/boundary=/i.test(contentType)) headers.delete("content-type");
				}
				headers.set("User-Agent", "axios/1.22.0", false);
				const safeFetchOptions = fetchOptions == null ? fetchOptions : Object.assign(Object.create(null), fetchOptions);
				if (safeFetchOptions) {
					delete safeFetchOptions.body;
					delete safeFetchOptions.headers;
					delete safeFetchOptions.method;
					delete safeFetchOptions.signal;
					delete safeFetchOptions.duplex;
					delete safeFetchOptions.credentials;
				}
				const resolvedOptions = Object.assign(Object.create(null), safeFetchOptions, {
					signal: composedSignal,
					method: method.toUpperCase(),
					headers: toByteStringHeaderObject(headers.normalize()),
					body: data,
					duplex: "half",
					credentials: isCredentialsSupported ? withCredentials : void 0
				});
				if (isRequestSupported) {
					utils$1.forEach(requestDefaults, (value, key) => {
						if (resolvedOptions[key] === void 0) resolvedOptions[key] = value;
					});
					if (resolvedOptions.signal === void 0) resolvedOptions.signal = null;
					if (resolvedOptions.body === void 0) resolvedOptions.body = null;
				}
				if (maxRedirects === 0) {
					resolvedOptions.redirect = "manual";
					if (safeFetchOptions) safeFetchOptions.redirect = "manual";
				}
				request = isRequestSupported && new Request(url, resolvedOptions);
				let response = await (isRequestSupported ? _fetch(request, safeFetchOptions) : _fetch(url, resolvedOptions));
				const responseHeaders = AxiosHeaders.from(response.headers);
				if (hasMaxContentLength) {
					const declaredLength = utils$1.toFiniteNumber(responseHeaders.getContentLength());
					if (declaredLength != null && declaredLength > maxContentLength) throw new AxiosError("maxContentLength size of " + maxContentLength + " exceeded", AxiosError.ERR_BAD_RESPONSE, config, request);
				}
				const isStreamResponse = supportsResponseStream && (responseType === "stream" || responseType === "response");
				if (supportsResponseStream && response.body && (onDownloadProgress || hasMaxContentLength || isStreamResponse && unsubscribe)) {
					const options = {};
					[
						"status",
						"statusText",
						"headers"
					].forEach((prop) => {
						options[prop] = response[prop];
					});
					const responseContentLength = utils$1.toFiniteNumber(responseHeaders.getContentLength());
					const [onProgress, flush] = onDownloadProgress && progressEventDecorator(responseContentLength, progressEventReducer(asyncDecorator(onDownloadProgress), true)) || [];
					let bytesRead = 0;
					const onChunkProgress = (loadedBytes) => {
						if (hasMaxContentLength) {
							bytesRead = loadedBytes;
							if (bytesRead > maxContentLength) throw pendingResponseError = new AxiosError("maxContentLength size of " + maxContentLength + " exceeded", AxiosError.ERR_BAD_RESPONSE, config, request);
						}
						onProgress && onProgress(loadedBytes);
					};
					response = new Response(trackStream(response.body, DEFAULT_CHUNK_SIZE, onChunkProgress, () => {
						flush && flush();
						unsubscribe && unsubscribe();
					}), options);
				}
				responseType = responseType || "text";
				let responseData = await resolvers[utils$1.findKey(resolvers, responseType) || "text"](response, config);
				if (hasMaxContentLength && !supportsResponseStream && !isStreamResponse) {
					let materializedSize;
					if (responseData != null) {
						if (typeof responseData.byteLength === "number") materializedSize = responseData.byteLength;
						else if (typeof responseData.size === "number") materializedSize = responseData.size;
						else if (typeof responseData === "string") materializedSize = typeof TextEncoder === "function" ? new TextEncoder().encode(responseData).byteLength : responseData.length;
					}
					if (typeof materializedSize === "number" && materializedSize > maxContentLength) throw new AxiosError("maxContentLength size of " + maxContentLength + " exceeded", AxiosError.ERR_BAD_RESPONSE, config, request);
				}
				!isStreamResponse && unsubscribe && unsubscribe();
				return await new Promise((resolve, reject) => {
					settle(resolve, reject, {
						data: responseData,
						headers: AxiosHeaders.from(response.headers),
						status: response.status,
						statusText: response.statusText,
						config,
						request
					});
				});
			} catch (err) {
				unsubscribe && unsubscribe();
				if (composedSignal && composedSignal.aborted && composedSignal.reason instanceof AxiosError) {
					const canceledError = composedSignal.reason;
					canceledError.config = config;
					request && (canceledError.request = request);
					if (err !== canceledError) Object.defineProperty(canceledError, "cause", {
						__proto__: null,
						value: err,
						writable: true,
						enumerable: false,
						configurable: true
					});
					throw canceledError;
				}
				if (pendingBodyError) {
					request && !pendingBodyError.request && (pendingBodyError.request = request);
					throw pendingBodyError;
				}
				if (pendingResponseError) throw pendingResponseError;
				if (err instanceof AxiosError) {
					request && !err.request && (err.request = request);
					throw err;
				}
				if (err && err.name === "TypeError" && /Load failed|fetch/i.test(err.message)) {
					const networkError = new AxiosError("Network Error", AxiosError.ERR_NETWORK, config, request, err && err.response);
					Object.defineProperty(networkError, "cause", {
						__proto__: null,
						value: err.cause || err,
						writable: true,
						enumerable: false,
						configurable: true
					});
					throw networkError;
				}
				throw AxiosError.from(err, err && err.code, config, request, err && err.response);
			}
		};
	};
	var seedCache = /* @__PURE__ */ new Map();
	var createdAdapters = /* @__PURE__ */ new WeakSet();
	var createAdapter = (env) => {
		const adapter = factory(env);
		adapter && createdAdapters.add(adapter);
		return adapter;
	};
	/**
	* Check whether a function was created by the fetch adapter factory.
	*
	* @param {*} adapter The value to check
	*
	* @returns {boolean} `true` for a built-in fetch adapter
	*/
	var isFetchAdapter = (adapter) => createdAdapters.has(adapter);
	var getFetch = (config) => {
		const env = Object.create(null);
		const configuredEnv = config && utils$1.hasOwnProp(config, "env") && config.env;
		[
			"fetch",
			"Request",
			"Response",
			"Blob"
		].forEach((key) => {
			if (configuredEnv && utils$1.hasOwnProp(configuredEnv, key)) env[key] = configuredEnv[key];
		});
		const { fetch, Request, Response, Blob } = env;
		const seeds = [
			Request,
			Response,
			fetch,
			Blob
		];
		let i = seeds.length, seed, target, map = seedCache;
		while (i--) {
			seed = seeds[i];
			target = map.get(seed);
			target === void 0 && map.set(seed, target = i ? /* @__PURE__ */ new Map() : createAdapter(env));
			map = target;
		}
		return target;
	};
	getFetch();
	/**
	* Known adapters mapping.
	* Provides environment-specific adapters for Axios:
	* - `http` for Node.js
	* - `xhr` for browsers
	* - `fetch` for fetch API-based requests
	*
	* @type {Object<string, Function|Object>}
	*/
	var knownAdapters = {
		http: httpAdapter,
		xhr: xhrAdapter,
		fetch: { get: getFetch }
	};
	utils$1.forEach(knownAdapters, (fn, value) => {
		if (fn) {
			try {
				Object.defineProperty(fn, "name", {
					__proto__: null,
					value
				});
			} catch (e) {}
			Object.defineProperty(fn, "adapterName", {
				__proto__: null,
				value
			});
		}
	});
	/**
	* Render a rejection reason string for unknown or unsupported adapters
	*
	* @param {string} reason
	* @returns {string}
	*/
	var renderReason = (reason) => `- ${reason}`;
	/**
	* Check if the adapter is resolved (function, null, or false)
	*
	* @param {Function|null|false} adapter
	* @returns {boolean}
	*/
	var isResolvedHandle = (adapter) => utils$1.isFunction(adapter) || adapter === null || adapter === false;
	/**
	* Get the first suitable adapter from the provided list.
	* Tries each adapter in order until a supported one is found.
	* Throws an AxiosError if no adapter is suitable.
	*
	* @param {Array<string|Function>|string|Function} adapters - Adapter(s) by name or function.
	* @param {Object} config - Axios request configuration
	* @throws {AxiosError} If no suitable adapter is available
	* @returns {Function} The resolved adapter function
	*/
	function getAdapter(adapters, config) {
		adapters = utils$1.isArray(adapters) ? adapters : [adapters];
		const { length } = adapters;
		let nameOrAdapter;
		let adapter;
		const rejectedReasons = {};
		for (let i = 0; i < length; i++) {
			nameOrAdapter = adapters[i];
			let id;
			adapter = nameOrAdapter;
			if (!isResolvedHandle(nameOrAdapter)) {
				adapter = knownAdapters[(id = String(nameOrAdapter)).toLowerCase()];
				if (adapter === void 0) throw new AxiosError(`Unknown adapter '${id}'`);
			}
			if (adapter && (utils$1.isFunction(adapter) || (adapter = adapter.get(config)))) break;
			rejectedReasons[id || "#" + i] = adapter;
		}
		if (!adapter) {
			const reasons = Object.entries(rejectedReasons).map(([id, state]) => `adapter ${id} ` + (state === false ? "is not supported by the environment" : "is not available in the build"));
			throw new AxiosError(`There is no suitable adapter to dispatch the request ` + (length ? reasons.length > 1 ? "since :\n" + reasons.map(renderReason).join("\n") : " " + renderReason(reasons[0]) : "as no adapter specified"), AxiosError.ERR_NOT_SUPPORT);
		}
		return adapter;
	}
	/**
	* Check whether a resolved adapter function is one of the built-in adapters.
	*
	* @param {Function} adapter The adapter resolved by `getAdapter`
	* @returns {boolean} `true` for the built-in `xhr`, `http` or `fetch` adapter
	*/
	function isBuiltinAdapter(adapter) {
		return !!adapter && (adapter === knownAdapters.xhr || adapter === knownAdapters.http || isFetchAdapter(adapter));
	}
	/**
	* Exports Axios adapters and utility to resolve an adapter
	*/
	var adapters = {
		/**
		* Resolve an adapter from a list of adapter names or functions.
		* @type {Function}
		*/
		getAdapter,
		/**
		* Check whether a resolved adapter is a built-in one.
		* @type {Function}
		*/
		isBuiltinAdapter,
		/**
		* Exposes all known adapters
		* @type {Object<string, Function|Object>}
		*/
		adapters: knownAdapters
	};
	/**
	* Reject a `null` or `undefined` url that a built-in adapter would send
	* somewhere the caller did not choose.
	*
	* With params, the nullish url becomes a query-only url such as `?foo=bar`,
	* which a browser resolves against the current page. Without params, XHR
	* requests `./null` or `./undefined` and the Node adapter throws a native
	* `TypeError`.
	*
	* The request still has a destination when `baseURL` is set, or when the Node
	* HTTP adapter is given a `socketPath`. A caller-supplied adapter handles its
	* own destination and is not checked.
	*
	* `dispatchRequest` and `Axios#getUri` both call this, so `getUri` rejects
	* exactly the configs that a request would reject. Request interceptors are
	* not run by `getUri`, so a url that an interceptor would supply is still
	* missing there. Keep this out of `buildURL` and `buildFullPath`: they only
	* format urls and have other callers.
	*
	* @param {Object} config The merged request config
	* @param {Function} resolveAdapter Returns the adapter that handles the
	* request. Called only for a nullish url without `baseURL`, so a usable url
	* never depends on adapter resolution.
	*
	* @returns {void}
	*/
	function assertValidRequestUrl(config, resolveAdapter) {
		const url = utils$1.getSafeProp(config, "url");
		if (url !== null && url !== void 0) return;
		if (utils$1.getSafeProp(config, "baseURL")) return;
		const adapter = resolveAdapter();
		const httpAdapter = adapters.adapters.http;
		if (httpAdapter && adapter === httpAdapter && utils$1.getSafeProp(config, "socketPath")) return;
		if (!adapters.isBuiltinAdapter(adapter)) return;
		throw new AxiosError(`Invalid URL: url cannot be ${url === null ? "null" : "undefined"} when baseURL is not set`, AxiosError.ERR_INVALID_URL, config);
	}
	/**
	* Throws a `CanceledError` if cancellation has been requested.
	*
	* @param {Object} config The config that is to be used for the request
	*
	* @returns {void}
	*/
	function throwIfCancellationRequested(config) {
		if (config.cancelToken) config.cancelToken.throwIfRequested();
		if (config.signal && config.signal.aborted) throw new CanceledError(null, config);
	}
	/**
	* Resolve the clock used to time adapter execution.
	*
	* Prefers the monotonic `performance.now()` so wall-clock adjustments do not
	* skew the measurement, and so frameworks that forbid reading the current
	* time during prerendering (e.g. Next.js Cache Components) accept it. Falls
	* back to `Date.now()` in runtimes without the High Resolution Time API.
	*
	* @returns {() => number} Millisecond clock
	*/
	function resolveClock() {
		return typeof performance !== "undefined" && utils$1.isFunction(performance.now) ? () => performance.now() : Date.now;
	}
	/**
	* Whole milliseconds elapsed since `start`, floored at zero.
	*
	* Rounded so the value stays an integer as with `Date.now()`. The fallback
	* wall clock can move backwards mid-request, so the result is clamped.
	*
	* @param {() => number} now Clock returned by `resolveClock()`
	* @param {number} start Timestamp read from `now`
	*
	* @returns {number} Non-negative elapsed milliseconds
	*/
	function elapsedSince(now, start) {
		return Math.max(0, Math.round(now() - start));
	}
	/**
	* Dispatch a request to the server using the configured adapter.
	*
	* @param {object} config The config that is to be used for the request
	*
	* @returns {Promise} The Promise to be fulfilled
	*/
	function dispatchRequest(_config) {
		const config = utils$1.toSafeFlatObject(_config);
		throwIfCancellationRequested(config);
		config.headers = AxiosHeaders.from(utils$1.getSafeProp(config, "headers"));
		config.data = transformData.call(config, config.transformRequest);
		if ([
			"post",
			"put",
			"patch"
		].indexOf(config.method) !== -1) config.headers.setContentType("application/x-www-form-urlencoded", false);
		const adapter = adapters.getAdapter(config.adapter || defaults.adapter, config);
		assertValidRequestUrl(config, () => adapter);
		const now = resolveClock();
		const start = now();
		return adapter(config).then(function onAdapterResolution(response) {
			throwIfCancellationRequested(config);
			response.duration = elapsedSince(now, start);
			config.response = response;
			try {
				response.data = transformData.call(config, config.transformResponse, response);
			} finally {
				delete config.response;
			}
			response.headers = AxiosHeaders.from(response.headers);
			return response;
		}, function onAdapterRejection(reason) {
			if (!isCancel(reason)) {
				throwIfCancellationRequested(config);
				if (reason && reason.response) {
					reason.response.duration = elapsedSince(now, start);
					config.response = reason.response;
					try {
						reason.response.data = transformData.call(config, config.transformResponse, reason.response);
					} finally {
						delete config.response;
					}
					reason.response.headers = AxiosHeaders.from(reason.response.headers);
				}
			}
			return Promise.reject(reason);
		});
	}
	var validators$1 = {};
	[
		"object",
		"boolean",
		"number",
		"function",
		"string",
		"symbol"
	].forEach((type, i) => {
		validators$1[type] = function validator(thing) {
			return typeof thing === type || "a" + (i < 1 ? "n " : " ") + type;
		};
	});
	var deprecatedWarnings = {};
	/**
	* Transitional option validator
	*
	* @param {function|boolean?} validator - set to false if the transitional option has been removed
	* @param {string?} version - deprecated version / removed since version
	* @param {string?} message - some message with additional info
	*
	* @returns {function}
	*/
	validators$1.transitional = function transitional(validator, version, message) {
		function formatMessage(opt, desc) {
			return "[Axios v1.22.0] Transitional option '" + opt + "'" + desc + (message ? ". " + message : "");
		}
		return (value, opt, opts) => {
			if (validator === false) throw new AxiosError(formatMessage(opt, " has been removed" + (version ? " in " + version : "")), AxiosError.ERR_DEPRECATED);
			if (version && !deprecatedWarnings[opt]) {
				deprecatedWarnings[opt] = true;
				console.warn(formatMessage(opt, " has been deprecated since v" + version + " and will be removed in the near future"));
			}
			return validator ? validator(value, opt, opts) : true;
		};
	};
	validators$1.spelling = function spelling(correctSpelling) {
		return (value, opt) => {
			console.warn(`${opt} is likely a misspelling of ${correctSpelling}`);
			return true;
		};
	};
	/**
	* Assert object's properties type
	*
	* @param {object} options
	* @param {object} schema
	* @param {boolean?} allowUnknown
	*
	* @returns {object}
	*/
	function assertOptions(options, schema, allowUnknown) {
		if (typeof options !== "object" || options === null) throw new AxiosError("options must be an object", AxiosError.ERR_BAD_OPTION_VALUE);
		const keys = Object.keys(options);
		let i = keys.length;
		while (i-- > 0) {
			const opt = keys[i];
			const validator = Object.prototype.hasOwnProperty.call(schema, opt) ? schema[opt] : void 0;
			if (validator) {
				const value = options[opt];
				const result = value === void 0 || validator(value, opt, options);
				if (result !== true) throw new AxiosError("option " + opt + " must be " + result, AxiosError.ERR_BAD_OPTION_VALUE);
				continue;
			}
			if (allowUnknown !== true) throw new AxiosError("Unknown option " + opt, AxiosError.ERR_BAD_OPTION);
		}
	}
	var validator = {
		assertOptions,
		validators: validators$1
	};
	var validators = validator.validators;
	var isHeadersBucket = (value) => {
		if (value == null || utils$1.isPlainObject(value) || value instanceof AxiosHeaders) return true;
		try {
			return utils$1.isObject(value) && utils$1.getSafeProp(value, Symbol.toStringTag) === "AxiosHeaders" && [
				"toJSON",
				"set",
				"get",
				"has",
				"delete",
				"clear",
				"normalize",
				"concat",
				"toString",
				Symbol.iterator
			].every((method) => utils$1.isFunction(utils$1.getSafeProp(value, method)));
		} catch (e) {
			return false;
		}
	};
	/**
	* Create a new instance of Axios
	*
	* @param {Object} instanceConfig The default config for the instance
	*
	* @return {Axios} A new instance of Axios
	*/
	var Axios = class {
		constructor(instanceConfig) {
			this.defaults = instanceConfig || {};
			this.interceptors = {
				request: new InterceptorManager(),
				response: new InterceptorManager()
			};
		}
		/**
		* Dispatch a request
		*
		* @param {String|Object} configOrUrl The config specific for this request (merged with this.defaults)
		* @param {?Object} config
		*
		* @returns {Promise} The Promise to be fulfilled
		*/
		async request(configOrUrl, config) {
			try {
				return await this._request(configOrUrl, config);
			} catch (err) {
				if (err instanceof Error) try {
					let dummy = {};
					Error.captureStackTrace ? Error.captureStackTrace(dummy) : dummy = /* @__PURE__ */ new Error();
					const dummyStack = dummy.stack;
					let stack = "";
					if (typeof dummyStack === "string") {
						const firstNewlineIndex = dummyStack.indexOf("\n");
						stack = firstNewlineIndex === -1 ? "" : dummyStack.slice(firstNewlineIndex + 1);
					}
					if (!err.stack) err.stack = stack;
					else if (stack) {
						const firstNewlineIndex = stack.indexOf("\n");
						const secondNewlineIndex = firstNewlineIndex === -1 ? -1 : stack.indexOf("\n", firstNewlineIndex + 1);
						const duplicateCheckSuffix = secondNewlineIndex === -1 ? stack : stack.slice(secondNewlineIndex + 1);
						const currentStack = String(err.stack);
						const causeIndex = getCauseStackIndex(err, currentStack);
						const stackHead = causeIndex === -1 ? currentStack : currentStack.slice(0, causeIndex);
						const causeSection = causeIndex === -1 ? "" : currentStack.slice(causeIndex);
						if (!stackHead.endsWith(duplicateCheckSuffix)) err.stack = stackHead + "\n" + stack + causeSection;
					}
				} catch (e) {}
				throw err;
			}
		}
		_request(configOrUrl, config) {
			if (typeof configOrUrl === "string") {
				config = config || {};
				config.url = configOrUrl;
			} else config = configOrUrl || {};
			config = mergeConfig(this.defaults, config);
			const { transitional, paramsSerializer, headers } = config;
			if (transitional !== void 0) validator.assertOptions(transitional, {
				silentJSONParsing: validators.transitional(validators.boolean),
				forcedJSONParsing: validators.transitional(validators.boolean),
				clarifyTimeoutError: validators.transitional(validators.boolean),
				legacyInterceptorReqResOrdering: validators.transitional(validators.boolean),
				advertiseZstdAcceptEncoding: validators.transitional(validators.boolean),
				validateStatusUndefinedResolves: validators.transitional(validators.boolean),
				encodeBasicAuthUsername: validators.transitional(validators.boolean)
			}, false);
			if (paramsSerializer != null) {
				if (utils$1.isFunction(paramsSerializer)) config.paramsSerializer = { serialize: paramsSerializer };
				else validator.assertOptions(paramsSerializer, {
					encode: validators.function,
					serialize: validators.function
				}, true);
			}
			if (config.allowAbsoluteUrls !== void 0);
			else if (utils$1.hasOwnProp(this.defaults, "allowAbsoluteUrls") && this.defaults.allowAbsoluteUrls !== void 0) config.allowAbsoluteUrls = this.defaults.allowAbsoluteUrls;
			else config.allowAbsoluteUrls = true;
			validator.assertOptions(config, {
				baseUrl: validators.spelling("baseURL"),
				withXsrfToken: validators.spelling("withXSRFToken")
			}, true);
			config.method = (utils$1.getSafeProp(config, "method") || utils$1.getSafeProp(this.defaults, "method") || "get").toLowerCase();
			const commonHeaders = utils$1.getSafeProp(headers, "common");
			const methodHeaders = utils$1.getSafeProp(headers, config.method);
			const contextHeaders = headers && utils$1.merge(isHeadersBucket(commonHeaders) ? commonHeaders : void 0, isHeadersBucket(methodHeaders) ? methodHeaders : void 0);
			headers && utils$1.forEach(methodList.concat("common"), (method) => {
				if (isHeadersBucket(utils$1.getSafeProp(headers, method))) delete headers[method];
			});
			config.headers = AxiosHeaders.concat(contextHeaders, headers);
			const requestInterceptorChain = [];
			let synchronousRequestInterceptors = true;
			this.interceptors.request.forEach(function unshiftRequestInterceptors(interceptor) {
				if (typeof interceptor.runWhen === "function" && interceptor.runWhen(config) === false) return;
				synchronousRequestInterceptors = synchronousRequestInterceptors && interceptor.synchronous;
				const transitional = config.transitional || transitionalDefaults;
				if (transitional && transitional.legacyInterceptorReqResOrdering) requestInterceptorChain.unshift(interceptor.fulfilled, interceptor.rejected);
				else requestInterceptorChain.push(interceptor.fulfilled, interceptor.rejected);
			});
			const responseInterceptorChain = [];
			this.interceptors.response.forEach(function pushResponseInterceptors(interceptor) {
				responseInterceptorChain.push(interceptor.fulfilled, interceptor.rejected);
			});
			let promise;
			let i = 0;
			let len;
			if (!synchronousRequestInterceptors) {
				const chain = [dispatchRequest.bind(this), void 0];
				chain.unshift(...requestInterceptorChain);
				chain.push(...responseInterceptorChain);
				len = chain.length;
				promise = Promise.resolve(config);
				while (i < len) promise = promise.then(chain[i++], chain[i++]);
				return promise;
			}
			len = requestInterceptorChain.length;
			let newConfig = config;
			while (i < len) {
				const onFulfilled = requestInterceptorChain[i++];
				const onRejected = requestInterceptorChain[i++];
				try {
					newConfig = onFulfilled ? onFulfilled(newConfig) : newConfig;
				} catch (error) {
					if (!onRejected) {
						promise = Promise.reject(error);
						break;
					}
					try {
						const rejectedResult = onRejected.call(this, error);
						if (utils$1.isThenable(rejectedResult)) promise = Promise.resolve(rejectedResult).then(() => dispatchRequest.call(this, newConfig));
					} catch (rejectedError) {
						promise = Promise.reject(rejectedError);
					}
					break;
				}
			}
			if (!promise) try {
				promise = dispatchRequest.call(this, newConfig);
			} catch (error) {
				promise = Promise.reject(error);
			}
			i = 0;
			len = responseInterceptorChain.length;
			while (i < len) promise = promise.then(responseInterceptorChain[i++], responseInterceptorChain[i++]);
			return promise;
		}
		getUri(config) {
			config = mergeConfig(this.defaults, config);
			assertValidRequestUrl(config, () => adapters.getAdapter(config.adapter || defaults.adapter, config));
			return buildURL(buildFullPath(config.baseURL, config.url, config.allowAbsoluteUrls, config), config.params, config.paramsSerializer);
		}
	};
	utils$1.forEach([
		"delete",
		"get",
		"head",
		"options"
	], function forEachMethodNoData(method) {
		Axios.prototype[method] = async function(url, config) {
			return this.request(mergeConfig(config || {}, {
				method,
				url,
				data: config && utils$1.hasOwnProp(config, "data") ? config.data : void 0
			}));
		};
	});
	utils$1.forEach([
		"post",
		"put",
		"patch",
		"query"
	], function forEachMethodWithData(method) {
		function generateHTTPMethod(isForm) {
			return async function httpMethod(url, data, config) {
				return this.request(mergeConfig(config || {}, {
					method,
					headers: isForm ? { "Content-Type": "multipart/form-data" } : {},
					url,
					data
				}));
			};
		}
		Axios.prototype[method] = generateHTTPMethod();
		if (method !== "query") Axios.prototype[method + "Form"] = generateHTTPMethod(true);
	});
	/**
	* A `CancelToken` is an object that can be used to request cancellation of an operation.
	*
	* @param {Function} executor The executor function.
	*
	* @returns {CancelToken}
	*/
	var CancelToken = class CancelToken {
		constructor(executor) {
			if (typeof executor !== "function") throw new TypeError("executor must be a function.");
			let resolvePromise;
			this.promise = new Promise(function promiseExecutor(resolve) {
				resolvePromise = resolve;
			});
			const token = this;
			this.promise.then((cancel) => {
				if (!token._listeners) return;
				let i = token._listeners.length;
				while (i-- > 0) token._listeners[i](cancel);
				token._listeners = null;
			});
			this.promise.then = (onfulfilled) => {
				let _resolve;
				const promise = new Promise((resolve) => {
					token.subscribe(resolve);
					_resolve = resolve;
				}).then(onfulfilled);
				promise.cancel = function reject() {
					token.unsubscribe(_resolve);
				};
				return promise;
			};
			executor(function cancel(message, config, request) {
				if (token.reason) return;
				token.reason = new CanceledError(message, config, request);
				resolvePromise(token.reason);
			});
		}
		/**
		* Throws a `CanceledError` if cancellation has been requested.
		*/
		throwIfRequested() {
			if (this.reason) throw this.reason;
		}
		/**
		* Subscribe to the cancel signal
		*/
		subscribe(listener) {
			if (this.reason) {
				listener(this.reason);
				return;
			}
			if (this._listeners) this._listeners.push(listener);
			else this._listeners = [listener];
		}
		/**
		* Unsubscribe from the cancel signal
		*/
		unsubscribe(listener) {
			if (!this._listeners) return;
			const index = this._listeners.indexOf(listener);
			if (index !== -1) this._listeners.splice(index, 1);
		}
		toAbortSignal() {
			const controller = new AbortController();
			const abort = (err) => {
				controller.abort(err);
			};
			this.subscribe(abort);
			controller.signal.unsubscribe = () => this.unsubscribe(abort);
			return controller.signal;
		}
		/**
		* Returns an object that contains a new `CancelToken` and a function that, when called,
		* cancels the `CancelToken`.
		*/
		static source() {
			let cancel;
			return {
				token: new CancelToken(function executor(c) {
					cancel = c;
				}),
				cancel
			};
		}
	};
	/**
	* Syntactic sugar for invoking a function and expanding an array for arguments.
	*
	* Common use case would be to use `Function.prototype.apply`.
	*
	*  ```js
	*  function f(x, y, z) {}
	*  const args = [1, 2, 3];
	*  f.apply(null, args);
	*  ```
	*
	* With `spread` this example can be re-written.
	*
	*  ```js
	*  spread(function(x, y, z) {})([1, 2, 3]);
	*  ```
	*
	* @param {Function} callback
	*
	* @returns {Function}
	*/
	function spread(callback) {
		return function wrap(arr) {
			return callback.apply(null, arr);
		};
	}
	/**
	* Determines whether the payload is an error thrown by Axios
	*
	* @param {*} payload The value to test
	*
	* @returns {boolean} True if the payload is an error thrown by Axios, otherwise false
	*/
	function isAxiosError(payload) {
		return utils$1.isObject(payload) && payload.isAxiosError === true;
	}
	var HttpStatusCode = {
		Continue: 100,
		SwitchingProtocols: 101,
		Processing: 102,
		EarlyHints: 103,
		Ok: 200,
		Created: 201,
		Accepted: 202,
		NonAuthoritativeInformation: 203,
		NoContent: 204,
		ResetContent: 205,
		PartialContent: 206,
		MultiStatus: 207,
		AlreadyReported: 208,
		ImUsed: 226,
		MultipleChoices: 300,
		MovedPermanently: 301,
		Found: 302,
		SeeOther: 303,
		NotModified: 304,
		UseProxy: 305,
		Unused: 306,
		TemporaryRedirect: 307,
		PermanentRedirect: 308,
		BadRequest: 400,
		Unauthorized: 401,
		PaymentRequired: 402,
		Forbidden: 403,
		NotFound: 404,
		MethodNotAllowed: 405,
		NotAcceptable: 406,
		ProxyAuthenticationRequired: 407,
		RequestTimeout: 408,
		Conflict: 409,
		Gone: 410,
		LengthRequired: 411,
		PreconditionFailed: 412,
		/**
		* @deprecated Use `ContentTooLarge` instead.
		*/
		PayloadTooLarge: 413,
		ContentTooLarge: 413,
		UriTooLong: 414,
		UnsupportedMediaType: 415,
		RangeNotSatisfiable: 416,
		ExpectationFailed: 417,
		ImATeapot: 418,
		MisdirectedRequest: 421,
		/**
		* @deprecated Use `UnprocessableContent` instead.
		*/
		UnprocessableEntity: 422,
		UnprocessableContent: 422,
		Locked: 423,
		FailedDependency: 424,
		TooEarly: 425,
		UpgradeRequired: 426,
		PreconditionRequired: 428,
		TooManyRequests: 429,
		RequestHeaderFieldsTooLarge: 431,
		UnavailableForLegalReasons: 451,
		InternalServerError: 500,
		NotImplemented: 501,
		BadGateway: 502,
		ServiceUnavailable: 503,
		GatewayTimeout: 504,
		HttpVersionNotSupported: 505,
		VariantAlsoNegotiates: 506,
		InsufficientStorage: 507,
		LoopDetected: 508,
		NotExtended: 510,
		NetworkAuthenticationRequired: 511,
		WebServerReturnsAnUnknownError: 520,
		WebServerIsDown: 521,
		ConnectionTimedOut: 522,
		OriginIsUnreachable: 523,
		TimeoutOccurred: 524,
		SslHandshakeFailed: 525,
		InvalidSslCertificate: 526
	};
	Object.entries(HttpStatusCode).forEach(([key, value]) => {
		if (HttpStatusCode[value] === void 0) HttpStatusCode[value] = key;
	});
	/**
	* Create an instance of Axios
	*
	* @param {Object} defaultConfig The default config for the instance
	*
	* @returns {Axios} A new instance of Axios
	*/
	function createInstance(defaultConfig) {
		const context = new Axios(defaultConfig);
		const instance = bind(Axios.prototype.request, context);
		utils$1.extend(instance, Axios.prototype, context, { allOwnKeys: true });
		utils$1.extend(instance, context, null, { allOwnKeys: true });
		instance.create = function create(instanceConfig) {
			return createInstance(mergeConfig(defaultConfig, instanceConfig));
		};
		return instance;
	}
	var axios = createInstance(defaults);
	axios.Axios = Axios;
	axios.CanceledError = CanceledError;
	axios.CancelToken = CancelToken;
	axios.isCancel = isCancel;
	axios.VERSION = VERSION;
	axios.toFormData = toFormData;
	axios.AxiosError = AxiosError;
	axios.Cancel = axios.CanceledError;
	axios.all = function all(promises) {
		return Promise.all(promises);
	};
	axios.spread = spread;
	axios.isAxiosError = isAxiosError;
	axios.mergeConfig = mergeConfig;
	axios.AxiosHeaders = AxiosHeaders;
	axios.formToJSON = (thing) => formDataToJSON(utils$1.isHTMLForm(thing) ? new FormData(thing) : thing);
	axios.getAdapter = adapters.getAdapter;
	axios.HttpStatusCode = HttpStatusCode;
	axios.default = axios;
	module.exports = axios;
}));
// ../../node_modules/.pnpm/@kelviq+node-sdk@3.0.0-beta.1_debug@4.4.3_supports-color@10.2.2__supports-color@10.2.2/node_modules/@kelviq/node-sdk/dist/constants.js
var require_constants = /* @__PURE__ */ __commonJSMin(((exports) => {
	Object.defineProperty(exports, "__esModule", { value: true });
	exports.TRANSACTIONS_MODULE_PREFIX = exports.PAYMENT_METHODS_MODULE_PREFIX = exports.REFUNDS_MODULE_PREFIX = exports.CHARGES_MODULE_PREFIX = exports.PORTAL_MODULE_PREFIX = exports.SUBSCRIPTION_MODULE_PREFIX = exports.RESUME_BILLING_BEHAVIORS = exports.CUSTOMERS_MODULE_PREFIX = exports.ENTITLEMENTS_MODULE_PREFIX = exports.CHECKOUT_MODULE_PREFIX = exports.REPORT_MODULE_PREFIX = exports.CANCELLATION_FEEDBACK = exports.MAX_PAUSE_MONTHS = exports.CHECKOUT_UI_MODES = exports.PAYMENT_BEHAVIORS = exports.PROBATION_BEHAVIOURS = exports.PRORATION_BEHAVIORS = exports.CANCELLATION_TYPES = exports.CHARGE_PERIOD_CHOICES = exports.BEHAVIOUR_CHOICES = exports.SANDBOX_EDGE_API_URL = exports.SANDBOX_API_URL = exports.EDGE_API_URL = exports.DEFAULT_TIMEOUT_MS = exports.API_BASE_PATH_PREFIX = exports.DEFAULT_API_VERSION = exports.DEFAULT_API_URL = void 0;
	/** Default base URL for the Kelviq API. */
	exports.DEFAULT_API_URL = "https://api.kelviq.com";
	/** Default API version. */
	exports.DEFAULT_API_VERSION = "v1";
	/** Fixed base path prefix for all API calls (e.g., /api). */
	exports.API_BASE_PATH_PREFIX = "/api";
	/** Default timeout for API requests in milliseconds. */
	exports.DEFAULT_TIMEOUT_MS = 1e4;
	/** Base URL for Edge services like the Entitlements API. */
	exports.EDGE_API_URL = "https://edge.api.kelviq.com";
	exports.SANDBOX_API_URL = "https://sandboxapi.kelviq.com";
	exports.SANDBOX_EDGE_API_URL = "https://edge.sandboxapi.kelviq.com";
	/**
	* Behaviour choices for usage reporting.
	*/
	exports.BEHAVIOUR_CHOICES = {
		SET: "SET",
		DELTA: "DELTA"
	};
	/**
	* Charge period choices for subscriptions and checkouts.
	*/
	exports.CHARGE_PERIOD_CHOICES = {
		ONE_TIME: "ONE_TIME",
		MONTHLY: "MONTHLY",
		YEARLY: "YEARLY",
		WEEKLY: "WEEKLY",
		DAILY: "DAILY",
		TWENTY_EIGHT_DAYS: "TWENTY_EIGHT_DAYS",
		THREE_MONTHS: "THREE_MONTHS",
		SIX_MONTHS: "SIX_MONTHS"
	};
	/**
	* Cancellation types for subscriptions.
	*/
	exports.CANCELLATION_TYPES = {
		IMMEDIATE: "IMMEDIATE",
		CURRENT_PERIOD_ENDS: "CURRENT_PERIOD_ENDS",
		SPECIFIC_DATE: "SPECIFIC_DATE"
	};
	/**
	* Controls when the customer is billed for a mid-period subscription change.
	*
	* Note that changing the billing interval (e.g. MONTHLY to YEARLY) always resets
	* the billing cycle and invoices the new period immediately, whichever value is
	* used — and with `NO_PRORATION` that happens with no credit for unused time on
	* the old plan.
	*/
	exports.PRORATION_BEHAVIORS = {
		/** Prorate and invoice the difference right now. */
		IMMEDIATE_CHARGE: "IMMEDIATE_CHARGE",
		/** Prorate now, but carry the credit/charge onto the next invoice. */
		PRORATE_NEXT_INVOICE: "PRORATE_NEXT_INVOICE",
		/** The plan changes immediately; the partial period is not credited or charged. */
		NO_PRORATION: "NO_PRORATION"
	};
	/**
	* @deprecated Renamed to {@link PRORATION_BEHAVIORS} ("probation" was a typo for
	* "proration"). `NEXT_BILLING_CYCLE` and `PRO_RATA` were never supported by the
	* API and are rejected — use `NO_PRORATION` and `PRORATE_NEXT_INVOICE`.
	*/
	exports.PROBATION_BEHAVIOURS = {
		IMMEDIATE_CHARGE: "IMMEDIATE_CHARGE",
		NEXT_BILLING_CYCLE: "NEXT_BILLING_CYCLE",
		PRO_RATA: "PRO_RATA"
	};
	/**
	* Payment behavior choices for subscription updates.
	*/
	exports.PAYMENT_BEHAVIORS = { ACTIVATE_ON_PAYMENT: "activate_on_payment" };
	/** How a checkout session is presented to the customer. */
	exports.CHECKOUT_UI_MODES = {
		/** The customer is sent to the Kelviq checkout page. Needs a `successUrl`. */
		HOSTED: "hosted",
		/** The checkout is shown inside your own page; `successUrl` is optional. */
		EMBEDDED: "embedded"
	};
	/** The longest pause, in months, that `subscriptions.pause()` accepts as `pauseMonths`. */
	exports.MAX_PAUSE_MONTHS = 12;
	/** Why a customer cancelled, as accepted by the cancel endpoint. */
	exports.CANCELLATION_FEEDBACK = {
		TOO_EXPENSIVE: "TOO_EXPENSIVE",
		MISSING_FEATURES: "MISSING_FEATURES",
		SWITCHED_SERVICE: "SWITCHED_SERVICE",
		UNUSED: "UNUSED",
		CUSTOMER_SERVICE: "CUSTOMER_SERVICE",
		LOW_QUALITY: "LOW_QUALITY",
		TOO_COMPLEX: "TOO_COMPLEX",
		OTHER: "OTHER"
	};
	/** Module path prefix for reporting endpoints. */
	exports.REPORT_MODULE_PREFIX = "/report";
	/** Module path prefix for checkout endpoints. */
	exports.CHECKOUT_MODULE_PREFIX = "/checkout";
	/** Module path prefix for entitlements endpoints. */
	exports.ENTITLEMENTS_MODULE_PREFIX = "/entitlements";
	/** Module path prefix for customer endpoints. */
	exports.CUSTOMERS_MODULE_PREFIX = "/customers";
	/** Module path prefix for subscription endpoints. */
	/**
	* When billing restarts after a *manual* resume.
	*
	* An automatic resume is aligned to a renewal when the pause is created, so
	* this does not apply to it. A customer resuming inside a period they already
	* paid for is never re-invoiced, whichever value is used.
	*/
	exports.RESUME_BILLING_BEHAVIORS = {
		/** Invoice a full period on the resume date; the billing day moves. */
		RESET_BILLING_CYCLE: "RESET_BILLING_CYCLE",
		/** Keep the original billing day; nothing is charged until it comes round. */
		KEEP_BILLING_DAY: "KEEP_BILLING_DAY"
	};
	exports.SUBSCRIPTION_MODULE_PREFIX = "/subscriptions";
	/** Module path prefix for portal endpoints. */
	exports.PORTAL_MODULE_PREFIX = "/portal";
	/** Module path prefix for one-time charge endpoints. */
	exports.CHARGES_MODULE_PREFIX = "/charges";
	/** Module path prefix for refund endpoints. */
	exports.REFUNDS_MODULE_PREFIX = "/refunds";
	/** Module path prefix for payment method endpoints. */
	exports.PAYMENT_METHODS_MODULE_PREFIX = "/payment-methods";
	/** Module path prefix for transaction endpoints. */
	exports.TRANSACTIONS_MODULE_PREFIX = "/transaction";
}));
// ../../node_modules/.pnpm/@kelviq+node-sdk@3.0.0-beta.1_debug@4.4.3_supports-color@10.2.2__supports-color@10.2.2/node_modules/@kelviq/node-sdk/dist/exceptions.js
var require_exceptions = /* @__PURE__ */ __commonJSMin(((exports) => {
	Object.defineProperty(exports, "__esModule", { value: true });
	exports.NotFoundError = exports.ServerError = exports.InvalidRequestError = exports.AuthenticationError = exports.ApiError = void 0;
	/**
	* Base class for all API-related errors in the Kelviq SDK.
	*/
	var ApiError = class extends Error {
		constructor(message, statusCode, details, cause, requestUrl, requestMethod) {
			super(message);
			this.name = this.constructor.name;
			this.statusCode = statusCode;
			this.details = details;
			this.cause = cause;
			this.requestUrl = requestUrl;
			this.requestMethod = requestMethod;
			if (Error.captureStackTrace) Error.captureStackTrace(this, this.constructor);
		}
		toString() {
			let str = `${this.name}: ${this.message}`;
			if (this.statusCode) str += ` (Status Code: ${this.statusCode})`;
			if (this.requestMethod && this.requestUrl) str += ` [${this.requestMethod} ${this.requestUrl}]`;
			if (this.details) try {
				const detailsStr = typeof this.details === "string" ? this.details : JSON.stringify(this.details, null, 2);
				str += `\nDetails:\n${detailsStr}`;
			} catch (e) {
				str += `\nDetails: ${String(this.details)}`;
			}
			if (this.cause) str += `\nCaused by: ${this.cause.stack || this.cause.message}`;
			return str;
		}
	};
	exports.ApiError = ApiError;
	var AuthenticationError = class extends ApiError {
		constructor(message = "Authentication failed. Please check your access token and permissions.", statusCode, details, cause, requestUrl, requestMethod) {
			super(message, statusCode, details, cause, requestUrl, requestMethod);
		}
	};
	exports.AuthenticationError = AuthenticationError;
	var InvalidRequestError = class extends ApiError {
		constructor(message = "The request was invalid or malformed. Please check the input parameters.", statusCode, details, cause, requestUrl, requestMethod) {
			super(message, statusCode, details, cause, requestUrl, requestMethod);
		}
	};
	exports.InvalidRequestError = InvalidRequestError;
	var ServerError = class extends ApiError {
		constructor(message = "The API server encountered an internal error. Please try again later.", statusCode, details, cause, requestUrl, requestMethod) {
			super(message, statusCode, details, cause, requestUrl, requestMethod);
		}
	};
	exports.ServerError = ServerError;
	var NotFoundError = class extends ApiError {
		constructor(message = "The requested resource was not found.", statusCode, details, cause, requestUrl, requestMethod) {
			super(message, statusCode, details, cause, requestUrl, requestMethod);
		}
	};
	exports.NotFoundError = NotFoundError;
}));
// builtin:esm-external-require-crypto
var require_builtin_esm_external_require_crypto = /* @__PURE__ */ __commonJSMin(((exports, module) => {
	module.exports = m$11.default;
}));
// ../../node_modules/.pnpm/@kelviq+node-sdk@3.0.0-beta.1_debug@4.4.3_supports-color@10.2.2__supports-color@10.2.2/node_modules/@kelviq/node-sdk/dist/reporting.js
var require_reporting$1 = /* @__PURE__ */ __commonJSMin(((exports) => {
	Object.defineProperty(exports, "__esModule", { value: true });
	exports.ReportingOperations = void 0;
	var constants_1 = require_constants();
	var crypto_1 = require_builtin_esm_external_require_crypto();
	/** Formats a Date as the API timestamp string "YYYY-MM-DD HH:MM:SS.ffffff" (UTC). */
	function formatTimestamp(d) {
		const pad = (n, w = 2) => String(n).padStart(w, "0");
		return `${d.getUTCFullYear()}-${pad(d.getUTCMonth() + 1)}-${pad(d.getUTCDate())} ${pad(d.getUTCHours())}:${pad(d.getUTCMinutes())}:${pad(d.getUTCSeconds())}.${pad(d.getUTCMilliseconds(), 3)}000`;
	}
	/**
	* Handles 'reporting' related API operations.
	* This class is instantiated by the Kelviq client and accessed
	* via `client.reporting`. All methods are asynchronous.
	*/
	var ReportingOperations = class {
		constructor(client) {
			this.client = client;
			this.client.logger.debug("ReportingOperations initialized.");
		}
		/**
		* Best-effort replay of queued reports. Stops on the first network failure
		* (keeping the remainder queued, in order) and drops reports that fail with a
		* permanent client error (e.g. a 400).
		*/
		async _flushQueue() {
			const cache = this.client.cache;
			if (!cache) return;
			const items = await cache.takeQueue();
			if (items.length === 0) return;
			const remaining = [];
			for (const item of items) {
				if (remaining.length > 0) {
					remaining.push(item);
					continue;
				}
				try {
					await this.client._request("POST", item.path, item.payload);
					this.client.logger.debug(`Flushed queued ${item.kind} report.`);
				} catch (error) {
					if (this.client._shouldFallbackToCache(error, true)) remaining.push(item);
					else this.client.logger.warn(`Dropping queued ${item.kind} report due to client error: ${error?.message}`);
				}
			}
			if (remaining.length > 0) await cache.requeueFront(remaining);
		}
		/**
		* Attempts to deliver any reports queued while offline.
		* @returns The number of reports still queued afterward.
		*/
		async flush() {
			await this._flushQueue();
			return this.client.cache ? await this.client.cache.queueSize() : 0;
		}
		/**
		* Reports usage information to the API.
		* @param params - Parameters for reporting usage.
		* - customerId: string - Customer's unique identifier.
		* - featureId: string - Feature's unique identifier.
		* - value: number - The usage value.
		* - behaviour: Behaviour - How the usage should be interpreted ('SET' or 'DELTA').
		* - resourceId?: string | null - Optional resource identifier.
		* @returns A Promise resolving to ReportUsageResponse.
		*/
		async reportUsage(params) {
			this.client.logger.info(`Initiating reportUsage for customerId: ${params.customerId}, featureId: ${params.featureId}`);
			const payload = {
				value: params.value,
				customerId: params.customerId,
				featureId: params.featureId,
				behaviour: params.behaviour,
				resourceId: params.resourceId
			};
			const endpointModulePath = `${constants_1.REPORT_MODULE_PREFIX}/usage/`;
			this.client.logger.debug(`ReportUsage payload (camelCase, before client processing): ${JSON.stringify(payload)}`);
			await this._flushQueue();
			const cache = this.client.cache;
			if (cache) cache.applyUsage(params.customerId, params.featureId, params.value, params.behaviour);
			try {
				return await this.client._request("POST", endpointModulePath, payload);
			} catch (error) {
				if (cache && this.client._shouldFallbackToCache(error, true)) {
					await cache.enqueueReport({
						path: endpointModulePath,
						payload,
						kind: "usage"
					});
					this.client.logger.warn(`reportUsage failed (${error?.message}); queued for later delivery. Pending reports: ${await cache.queueSize()}`);
					return {
						value: params.value,
						customerId: params.customerId,
						featureId: params.featureId,
						behaviour: params.behaviour,
						resourceId: params.resourceId ?? null,
						orgId: "",
						eventName: "$usage.reported",
						idempotencyKey: (0, crypto_1.randomUUID)(),
						timestamp: formatTimestamp(/* @__PURE__ */ new Date())
					};
				}
				throw error;
			}
		}
		/**
		* Reports an event to the API.
		* @param params - Parameters for reporting an event.
		* - customerId: string - Customer's unique identifier.
		* - eventName: string - Name of the event.
		* - idempotencyKey: string - Unique key for the event.
		* - timestamp: string - UTC timestamp string ("YYYY-MM-DD HH:MM:SS.ffffff").
		* - resourceId?: string | null - Optional resource identifier.
		* - properties?: Record<string, any> | null - Optional additional properties for the event.
		* @returns A Promise resolving to ReportEventResponse.
		*/
		async reportEvent(params) {
			this.client.logger.info(`Initiating reportEvent for customerId: ${params.customerId}, eventName: ${params.eventName}`);
			const payload = {
				customerId: params.customerId,
				eventName: params.eventName,
				idempotencyKey: params.idempotencyKey,
				timestamp: params.timestamp,
				resourceId: params.resourceId,
				properties: params.properties
			};
			const endpointModulePath = `${constants_1.REPORT_MODULE_PREFIX}/event/`;
			this.client.logger.debug(`ReportEvent payload (camelCase, before client processing): ${JSON.stringify(payload)}`);
			await this._flushQueue();
			const cache = this.client.cache;
			try {
				return await this.client._request("POST", endpointModulePath, payload);
			} catch (error) {
				if (cache && this.client._shouldFallbackToCache(error, true)) {
					await cache.enqueueReport({
						path: endpointModulePath,
						payload,
						kind: "event"
					});
					this.client.logger.warn(`reportEvent failed (${error?.message}); queued for later delivery. Pending reports: ${await cache.queueSize()}`);
					return {
						customerId: params.customerId,
						eventName: params.eventName,
						idempotencyKey: params.idempotencyKey,
						timestamp: params.timestamp,
						resourceId: params.resourceId ?? null,
						properties: params.properties ?? null,
						orgId: ""
					};
				}
				throw error;
			}
		}
	};
	exports.ReportingOperations = ReportingOperations;
}));
// ../../node_modules/.pnpm/@kelviq+node-sdk@3.0.0-beta.1_debug@4.4.3_supports-color@10.2.2__supports-color@10.2.2/node_modules/@kelviq/node-sdk/dist/checkout.js
var require_checkout$1 = /* @__PURE__ */ __commonJSMin(((exports) => {
	Object.defineProperty(exports, "__esModule", { value: true });
	exports.CheckoutOperations = void 0;
	var constants_1 = require_constants();
	var exceptions_1 = require_exceptions();
	/**
	* Handles 'checkout' related API operations.
	* This class is instantiated by the Kelviq client and accessed
	* via `client.checkout`. All methods are asynchronous.
	*/
	var CheckoutOperations = class {
		constructor(client) {
			this.client = client;
			this.client.logger.debug("CheckoutOperations initialized.");
		}
		/**
		* Creates a new checkout session.
		* @param params - Parameters for creating a checkout session, matching the CreateCheckoutSessionPayload interface.
		* - pricingTableId: string
		* - ruleId: string
		* - chargePeriod: ChargePeriod
		* - customerId: string
		* - features: FeatureListItem[]
		* - planIdentifier: string
		* - successUrl?: string | null - required unless uiMode is 'embedded'
		* - uiMode?: 'hosted' | 'embedded'
		* - offeringId?: string | null
		* - ipAddress?: string | null
		* - cancelUrl, discountCode, email, plansEnabled, billingPeriodsEnabled,
		*   customFields, customization: see CreateCheckoutSessionPayload.
		* @returns A Promise resolving to CreateCheckoutSessionResponse.
		*/
		async createSession(params) {
			if (params.trialPeriod != null && (!Number.isInteger(params.trialPeriod) || params.trialPeriod < 1)) throw new exceptions_1.InvalidRequestError("trialPeriod must be an integer greater than or equal to 1.");
			if (params.uiMode != null && !Object.values(constants_1.CHECKOUT_UI_MODES).includes(params.uiMode)) throw new exceptions_1.InvalidRequestError(`uiMode must be one of: ${Object.values(constants_1.CHECKOUT_UI_MODES).join(", ")}.`);
			if (!params.successUrl && params.uiMode !== constants_1.CHECKOUT_UI_MODES.EMBEDDED) throw new exceptions_1.InvalidRequestError("successUrl is required unless uiMode is 'embedded'.");
			const payload = { ...params };
			if (Array.isArray(payload.plansEnabled)) payload.plansEnabled = payload.plansEnabled.join(",");
			if (Array.isArray(payload.billingPeriodsEnabled)) payload.billingPeriodsEnabled = payload.billingPeriodsEnabled.join(",");
			this.client.logger.info(`Initiating createCheckoutSession for customerId: ${params.customerId}, pricingTableId: ${params.pricingTableId}`);
			const endpointModulePath = `${constants_1.CHECKOUT_MODULE_PREFIX}/`;
			this.client.logger.debug(`CreateCheckoutSession payload (camelCase, before client processing): ${JSON.stringify(payload)}`);
			return this.client._request("POST", endpointModulePath, payload);
		}
	};
	exports.CheckoutOperations = CheckoutOperations;
}));
// ../../node_modules/.pnpm/@kelviq+node-sdk@3.0.0-beta.1_debug@4.4.3_supports-color@10.2.2__supports-color@10.2.2/node_modules/@kelviq/node-sdk/dist/entitlements.js
var require_entitlements$1 = /* @__PURE__ */ __commonJSMin(((exports) => {
	Object.defineProperty(exports, "__esModule", { value: true });
	exports.EntitlementsOperations = void 0;
	var constants_1 = require_constants();
	/**
	* Aggregates raw entitlement entries by featureId.
	* Groups duplicate featureId entries and produces one Entitlement per unique featureId
	* with an `.items[]` array containing all raw entries.
	*/
	function aggregateEntitlements(rawEntitlements) {
		const grouped = /* @__PURE__ */ new Map();
		for (const entry of rawEntitlements) {
			const existing = grouped.get(entry.featureId);
			if (existing) existing.push(entry);
			else grouped.set(entry.featureId, [entry]);
		}
		const aggregated = [];
		for (const [featureId, items] of grouped) {
			const first = items[0];
			let usageLimit = null;
			let currentUsage = 0;
			let remaining = null;
			let hardLimit = false;
			if (first.featureType === "METER") {
				usageLimit = items.reduce((sum, item) => {
					if (item.usageLimit == null) return sum;
					return (sum ?? 0) + item.usageLimit;
				}, null);
				currentUsage = items.reduce((sum, item) => {
					if (item.currentUsage == null) return sum;
					return (sum ?? 0) + item.currentUsage;
				}, null);
				remaining = usageLimit !== null && currentUsage !== null ? usageLimit - currentUsage : null;
				hardLimit = items.some((item) => item.hardLimit === true);
			} else if (first.featureType === "CUSTOMIZABLE") {
				usageLimit = first.usageLimit ?? null;
				currentUsage = first.currentUsage ?? 0;
				remaining = first.remaining ?? null;
				hardLimit = first.hardLimit === true;
			}
			const hasAccess = first.featureType === "METER" ? remaining === null || remaining > 0 : items.some((item) => item.hasAccess);
			aggregated.push({
				featureId,
				hasAccess,
				featureType: first.featureType,
				hardLimit,
				usageLimit,
				currentUsage,
				remaining,
				items
			});
		}
		return aggregated;
	}
	/**
	* Handles 'entitlements' related API operations.
	* This class is instantiated by the Kelviq client and accessed
	* via `client.entitlements`. All methods are asynchronous.
	* These operations target the Edge API URL.
	*/
	var EntitlementsOperations = class {
		constructor(client) {
			this.client = client;
			this.client.logger.debug("EntitlementsOperations initialized.");
		}
		/**
		* Fetches the raw entitlements response, using the in-memory cache for resilience.
		*
		* - If a fresh cache entry exists, it is returned without a network call.
		* - Otherwise the network is queried; on success the cache is refreshed.
		* - On a network/server failure, a stale cache entry (if any) is served as a
		*   fallback; if no cached entry exists, the original error is re-thrown.
		*/
		async _fetchRaw(customerId, featureId) {
			const cache = this.client.cache;
			if (cache) {
				const fresh = await cache.getFresh(customerId, featureId);
				if (fresh) {
					this.client.logger.debug(`Serving entitlements from fresh cache for customerId: ${customerId}, featureId: ${featureId ?? "(all)"}`);
					return fresh;
				}
			}
			const queryParams = { customerId };
			if (featureId !== void 0) queryParams.featureId = featureId;
			try {
				const response = await this.client._request("GET", constants_1.ENTITLEMENTS_MODULE_PREFIX, void 0, queryParams, true);
				if (cache) await cache.storeEntitlements(customerId, response, featureId);
				return response;
			} catch (error) {
				if (cache && this.client._shouldFallbackToCache(error)) {
					const stale = await cache.getStale(customerId, featureId);
					if (stale) {
						this.client.logger.warn(`Entitlements request failed (${error?.message}); serving stale cache for customerId: ${customerId}, featureId: ${featureId ?? "(all)"}`);
						return stale;
					}
				}
				throw error;
			}
		}
		/**
		* Drops this client's cached entitlements for a customer.
		*
		* Entitlement responses are cached for the configured TTL, so after a change
		* that alters access - a pause, a resume, a cancellation - checks keep
		* returning the previous answer until it expires. On a pause that means
		* continuing to grant access the customer no longer has. Call this from the
		* matching webhook handler to make the change take effect at once.
		*
		* Omit `featureId` to drop every feature for the customer, which is what a
		* subscription-level change calls for.
		*/
		async invalidateCache(params) {
			const cache = this.client.cache;
			if (!cache) return;
			await cache.invalidate(params.customerId, params.featureId);
			this.client.logger.debug(`Invalidated cached entitlements for customerId: ${params.customerId}, featureId: ${params.featureId ?? "(all)"}`);
		}
		/**
		* Checks if a customer has access to a specific feature.
		* @param params.customerId - Customer's unique identifier.
		* @param params.featureId - Feature's unique identifier.
		* @returns A Promise resolving to a boolean indicating access status.
		*/
		async hasAccess(params) {
			this.client.logger.info(`Initiating hasAccess check for customerId: ${params.customerId}, featureId: ${params.featureId}`);
			const entitlement = await this.getEntitlement(params);
			if (!entitlement) {
				this.client.logger.warn(`FeatureId '${params.featureId}' not found for customerId: ${params.customerId}. Returning hasAccess=false.`);
				return false;
			}
			this.client.logger.info(`Access check for customerId: ${params.customerId}, featureId: ${params.featureId} - Result: ${entitlement.hasAccess}`);
			return !!entitlement.hasAccess;
		}
		/**
		* Retrieves one aggregated entitlement for a specific feature.
		* @param params.customerId - Customer's unique identifier.
		* @param params.featureId - Feature's unique identifier.
		* @returns A Promise resolving to an aggregated Entitlement object, or null if not found.
		*/
		async getEntitlement(params) {
			this.client.logger.info(`Initiating getEntitlement for customerId: ${params.customerId}, featureId: ${params.featureId}`);
			return aggregateEntitlements((await this._fetchRaw(params.customerId, params.featureId)).entitlements).find((e) => e.featureId === params.featureId) ?? null;
		}
		/**
		* Retrieves all aggregated entitlements for a customer.
		* @param params.customerId - Customer's unique identifier.
		* @returns A Promise resolving to a Record keyed by featureId with aggregated Entitlement values.
		*/
		async getEntitlements(params) {
			this.client.logger.info(`Initiating getEntitlements for customerId: ${params.customerId}`);
			const aggregated = aggregateEntitlements((await this._fetchRaw(params.customerId)).entitlements);
			const result = {};
			for (const ent of aggregated) result[ent.featureId] = ent;
			return result;
		}
		/**
		* Retrieves the raw API response for a specific feature entitlement.
		* @param params.customerId - Customer's unique identifier.
		* @param params.featureId - Feature's unique identifier.
		* @returns A Promise resolving to the raw CheckEntitlementsResponse from the API.
		*/
		async getRawEntitlement(params) {
			this.client.logger.info(`Initiating getRawEntitlement for customerId: ${params.customerId}, featureId: ${params.featureId}`);
			return this._fetchRaw(params.customerId, params.featureId);
		}
		/**
		* Retrieves the raw API response for all entitlements.
		* @param params.customerId - Customer's unique identifier.
		* @returns A Promise resolving to the raw CheckEntitlementsResponse from the API.
		*/
		async getRawEntitlements(params) {
			this.client.logger.info(`Initiating getRawEntitlements for customerId: ${params.customerId}`);
			return this._fetchRaw(params.customerId);
		}
	};
	exports.EntitlementsOperations = EntitlementsOperations;
}));
// ../../node_modules/.pnpm/@kelviq+node-sdk@3.0.0-beta.1_debug@4.4.3_supports-color@10.2.2__supports-color@10.2.2/node_modules/@kelviq/node-sdk/dist/customers.js
var require_customers$1 = /* @__PURE__ */ __commonJSMin(((exports) => {
	Object.defineProperty(exports, "__esModule", { value: true });
	exports.CustomersOperations = void 0;
	var constants_1 = require_constants();
	var exceptions_1 = require_exceptions();
	/** The API rejects an address that has any field set but no country. */
	function assertBillingAddressHasCountry(billingAddress) {
		if (!billingAddress) return;
		if (Object.values(billingAddress).some((value) => value !== void 0 && value !== null && value !== "") && !billingAddress.country) {
			const errMsg = "billingAddress.country is required when a billing address is provided.";
			throw new exceptions_1.InvalidRequestError(errMsg, void 0, [{
				type: "value_error",
				loc: ["billingAddress", "country"],
				msg: errMsg,
				input: billingAddress
			}]);
		}
	}
	var CustomersOperations = class {
		constructor(client) {
			this.client = client;
			this.client.logger.debug("CustomersOperations initialized.");
		}
		/**
		* Retrieves a paginated list of customers.
		* @param params - Optional search and pagination parameters.
		* - search?: string - Matches against name, email and customer ID.
		* - page?: number - Page number to retrieve.
		* - pageSize?: number - Number of items per page.
		* @returns A Promise resolving to PaginatedCustomerResponse.
		*/
		async list(params) {
			this.client.logger.info(`Initiating list customers. Params: ${JSON.stringify(params) || "None"}`);
			const endpointModulePath = `${constants_1.CUSTOMERS_MODULE_PREFIX}/`;
			const queryParams = params || {};
			this.client.logger.debug(`listCustomers query params (camelCase, before client processing): ${JSON.stringify(queryParams)}`);
			return this.client._request("GET", endpointModulePath, void 0, queryParams);
		}
		/**
		* Creates a new customer record.
		* @param params - Parameters for creating a customer.
		* - customerId: string - Client-defined unique identifier for the customer.
		* - email: string - Email address of the customer.
		* - name?: string | null - Optional name of the customer.
		* - metadata?: Record<string, any> | null - Optional metadata for the customer.
		* - billingAddress?: CustomerBillingAddressInput | null - Optional billing address; `country` is required in it.
		* @returns A Promise resolving to CustomerResponse.
		*/
		async create(params) {
			this.client.logger.info(`Initiating create customer for customerId: ${params.customerId}`);
			assertBillingAddressHasCountry(params.billingAddress);
			const payload = {
				customerId: params.customerId,
				email: params.email,
				name: params.name,
				metadata: params.metadata,
				billingAddress: params.billingAddress
			};
			const endpointModulePath = `${constants_1.CUSTOMERS_MODULE_PREFIX}/`;
			this.client.logger.debug(`Create customer payload (camelCase, before client processing): ${JSON.stringify(payload)}`);
			return this.client._request("POST", endpointModulePath, payload);
		}
		/**
		* Retrieves a specific customer by their client-defined customerId.
		* @param params - Parameters for retrieving a customer.
		* - customerId: string - The unique identifier of the customer.
		* @returns A Promise resolving to CustomerResponse.
		*/
		async retrieve(params) {
			this.client.logger.info(`Initiating retrieve customer for customerId: ${params.customerId}`);
			const endpointModulePath = `${constants_1.CUSTOMERS_MODULE_PREFIX}/${params.customerId}/`;
			return this.client._request("GET", endpointModulePath);
		}
		/**
		* Updates an existing customer record (partial update).
		* @param params - Parameters for updating a customer.
		* - customerId: string - The unique identifier of the customer to update.
		* - name?: string | null - Optional new name for the customer.
		* - email?: string | null - Optional new email for the customer.
		* - metadata?: Record<string, any> | null - Optional new metadata for the customer.
		* - billingAddress?: CustomerBillingAddressInput | null - Optional new billing address; `country` is required in it.
		* @returns A Promise resolving to CustomerResponse.
		*/
		async update(params) {
			this.client.logger.info(`Initiating update customer for customerId: ${params.customerId}`);
			assertBillingAddressHasCountry(params.billingAddress);
			const payload = {
				name: params.name,
				email: params.email,
				metadata: params.metadata,
				billingAddress: params.billingAddress
			};
			if (Object.values(payload).every((value) => value === void 0 || value === null)) {
				const errMsg = "Update payload cannot be empty for PATCH request. At least one field (name, email, metadata, or billingAddress) to update must be provided.";
				this.client.logger.warn(errMsg);
				throw new exceptions_1.InvalidRequestError(errMsg);
			}
			const endpointModulePath = `${constants_1.CUSTOMERS_MODULE_PREFIX}/${params.customerId}/`;
			this.client.logger.debug(`Update customer payload (camelCase, before client processing): ${JSON.stringify(payload)}`);
			return this.client._request("PATCH", endpointModulePath, payload);
		}
		/**
		* Archives (soft deletes) a customer.
		* @param params - Parameters for archiving a customer.
		* - customerId: string - The unique identifier of the customer to archive.
		* @returns A Promise resolving to ArchiveSuccessResponse.
		*/
		async archive(params) {
			this.client.logger.info(`Initiating archive customer for customerId: ${params.customerId}`);
			const endpointModulePath = `${constants_1.CUSTOMERS_MODULE_PREFIX}/${params.customerId}/`;
			return this.client._request("DELETE", endpointModulePath);
		}
	};
	exports.CustomersOperations = CustomersOperations;
}));
// ../../node_modules/.pnpm/@kelviq+node-sdk@3.0.0-beta.1_debug@4.4.3_supports-color@10.2.2__supports-color@10.2.2/node_modules/@kelviq/node-sdk/dist/subscription.js
var require_subscription$1 = /* @__PURE__ */ __commonJSMin(((exports) => {
	Object.defineProperty(exports, "__esModule", { value: true });
	exports.SubscriptionOperations = void 0;
	var constants_1 = require_constants();
	var exceptions_1 = require_exceptions();
	/**
	* Handles 'subscription' related API operations.
	* This class is instantiated by the Kelviq client and accessed
	* via `client.subscriptions`. All methods are asynchronous.
	*/
	var SubscriptionOperations = class {
		constructor(client) {
			this.client = client;
			this.client.logger.debug("SubscriptionOperations initialized.");
		}
		/** Retrieves a paginated list of subscriptions. */
		async list(params) {
			const endpointModulePath = `${constants_1.SUBSCRIPTION_MODULE_PREFIX}/`;
			const queryParams = params && Array.isArray(params.status) ? {
				...params,
				status: params.status.join(",")
			} : params;
			return this.client._request("GET", endpointModulePath, void 0, queryParams);
		}
		/** Retrieves a subscription by its Kelviq subscription ID. */
		async retrieve(params) {
			const endpointModulePath = `${constants_1.SUBSCRIPTION_MODULE_PREFIX}/${params.subscriptionId}/`;
			return this.client._request("GET", endpointModulePath);
		}
		/** Creates a subscription directly for a customer. */
		async create(params) {
			if (params.trialPeriod != null && (!Number.isInteger(params.trialPeriod) || params.trialPeriod < 1)) throw new exceptions_1.InvalidRequestError("trialPeriod must be an integer greater than or equal to 1.");
			const endpointModulePath = `${constants_1.SUBSCRIPTION_MODULE_PREFIX}/create/`;
			return this.client._request("POST", endpointModulePath, params);
		}
		/**
		* Cancels an active subscription.
		* @param params - Parameters for cancelling a subscription, matching CancelSubscriptionPayload.
		* - subscriptionId: string - The ID of the subscription to cancel (used in URL path).
		* - cancellationType: CancellationType - When the cancellation should take effect.
		* - cancellationDate?: string | null - Required if cancellationType is "SPECIFIC_DATE" (YYYY-MM-DD).
		* - cancellationFeedback?: CancellationFeedback | null - Why the customer cancelled.
		* - cancellationComment?: string | null - Free-text note stored with the cancellation.
		* @returns A Promise resolving to CancelSubscriptionResponse.
		*/
		async cancel(params) {
			this.client.logger.info(`Initiating cancel subscription for subscriptionId: ${params.subscriptionId}, type: ${params.cancellationType}`);
			if (params.cancellationType === "SPECIFIC_DATE" && !params.cancellationDate) {
				const errMsg = "cancellationDate is required when cancellationType is 'SPECIFIC_DATE'.";
				this.client.logger.warn(errMsg);
				throw new exceptions_1.InvalidRequestError(errMsg, void 0, [{
					type: "value_error",
					loc: ["cancellationDate"],
					msg: errMsg,
					input: params
				}]);
			}
			if (params.cancellationType !== "SPECIFIC_DATE" && params.cancellationDate) this.client.logger.warn("cancellationDate provided but cancellationType is not 'SPECIFIC_DATE'. It might be ignored by the API or cause an error.");
			const payloadForBody = {
				cancellationType: params.cancellationType,
				cancellationDate: params.cancellationDate,
				cancellationFeedback: params.cancellationFeedback,
				cancellationComment: params.cancellationComment
			};
			const endpointModulePath = `${constants_1.SUBSCRIPTION_MODULE_PREFIX}/${params.subscriptionId}/cancel/`;
			this.client.logger.debug(`Cancel subscription payload (camelCase, before client processing): ${JSON.stringify(payloadForBody)}`);
			return this.client._request("POST", endpointModulePath, payloadForBody);
		}
		/**
		* Updates an existing subscription.
		* @param params - Parameters for updating a subscription, matching UpdateSubscriptionPayload plus subscriptionId.
		* - subscriptionId: string - The ID of the subscription to update (used in URL path).
		* - planIdentifier: string - Identifier of the new plan.
		* - chargePeriod: ChargePeriod - The new charging period.
		* - prorationBehavior?: ProrationBehavior | null - Optional. When the customer is
		*   billed for this change: `IMMEDIATE_CHARGE`, `PRORATE_NEXT_INVOICE`, or
		*   `NO_PRORATION`. Omit to use the organization's default.
		* - probationBehaviour?: ProbationBehaviour | null - Deprecated alias for
		*   `prorationBehavior`.
		* - offeringId?: string | null - Optional ID of the new offering.
		* - pricingTableId?: string | null - Optional ID of the new pricingTable.
		* - ruleId?: string | null - Optional ID of the new pricing rule.
		* - features?: FeatureListItem[] | null - Optional list of features and their quantities.
		* - ipAddress?: string | null - Optional IP address of the customer.
		* - trialEnd?: string | null - Optional. `"now"` to end the trial immediately,
		*   or an ISO 8601 datetime string in the future. Naive datetimes are
		*   treated as UTC.
		* - paymentBehavior?: PaymentBehavior | null - Optional. Use
		*   `activate_on_payment` to apply the update only after payment succeeds.
		* @returns A Promise resolving to UpdateSubscriptionResponse.
		*/
		async update(params) {
			this.client.logger.info(`Initiating update subscription for subscriptionId: ${params.subscriptionId}`);
			if (params.trialEnd !== void 0 && params.trialEnd !== null && params.trialEnd !== "now") {
				const value = params.trialEnd;
				if (typeof value !== "string") {
					const errMsg = "trialEnd must be 'now' or an ISO 8601 datetime string like '2025-12-31T23:59:59Z'.";
					throw new exceptions_1.InvalidRequestError(errMsg, void 0, [{
						type: "value_error",
						loc: ["trialEnd"],
						msg: errMsg,
						input: value
					}]);
				}
				const parseInput = /(?:Z|[+-]\d{2}:?\d{2})$/.test(value) ? value : `${value.replace(" ", "T")}Z`;
				const parsed = new Date(parseInput);
				if (Number.isNaN(parsed.getTime())) {
					const errMsg = "trialEnd must be 'now' or an ISO 8601 datetime string like '2025-12-31T23:59:59Z'.";
					throw new exceptions_1.InvalidRequestError(errMsg, void 0, [{
						type: "value_error",
						loc: ["trialEnd"],
						msg: errMsg,
						input: value
					}]);
				}
				if (parsed.getTime() <= Date.now()) {
					const errMsg = "trialEnd must be in the future.";
					throw new exceptions_1.InvalidRequestError(errMsg, void 0, [{
						type: "value_error",
						loc: ["trialEnd"],
						msg: errMsg,
						input: value
					}]);
				}
			}
			const payloadForBody = {
				planIdentifier: params.planIdentifier,
				chargePeriod: params.chargePeriod,
				prorationBehavior: params.prorationBehavior,
				probationBehaviour: params.probationBehaviour,
				offeringId: params.offeringId,
				pricingTableId: params.pricingTableId,
				ruleId: params.ruleId,
				features: params.features,
				ipAddress: params.ipAddress,
				trialEnd: params.trialEnd,
				paymentBehavior: params.paymentBehavior
			};
			const endpointModulePath = `${constants_1.SUBSCRIPTION_MODULE_PREFIX}/${params.subscriptionId}/update/`;
			this.client.logger.debug(`Update subscription payload (camelCase, before client processing): ${JSON.stringify(payloadForBody)}`);
			return this.client._request("POST", endpointModulePath, payloadForBody);
		}
		/**
		* Pauses billing and access on a subscription.
		*
		* Both stop: invoices generated during the pause are voided, and the
		* subscription's feature entitlements are switched off for its duration, then
		* recreated with usage reset when it resumes.
		*
		* @param params.pauseMonths - How long to pause for, a whole number of months
		*   from 1 to 12. Must be at least as long
		*   as one billing period, or the pause skips no renewal.
		* @param params.resumesAt - An explicit resume date (`YYYY-MM-DD`) instead of
		*   a length. Pass neither to pause until a resume call.
		*/
		async pause(params) {
			const { subscriptionId, pauseMonths, resumesAt } = params;
			if (pauseMonths != null && resumesAt != null) {
				const errMsg = "Pass either pauseMonths or resumesAt, not both.";
				throw new exceptions_1.InvalidRequestError(errMsg, void 0, [{
					type: "value_error",
					loc: ["pauseMonths"],
					msg: errMsg,
					input: params
				}]);
			}
			if (pauseMonths != null && (!Number.isInteger(pauseMonths) || pauseMonths < 1 || pauseMonths > constants_1.MAX_PAUSE_MONTHS)) {
				const errMsg = `pauseMonths must be a whole number from 1 to ${constants_1.MAX_PAUSE_MONTHS}.`;
				throw new exceptions_1.InvalidRequestError(errMsg, void 0, [{
					type: "value_error",
					loc: ["pauseMonths"],
					msg: errMsg,
					input: pauseMonths
				}]);
			}
			if (resumesAt != null && !/^\d{4}-\d{2}-\d{2}$/.test(resumesAt)) {
				const errMsg = "resumesAt must be in YYYY-MM-DD format.";
				throw new exceptions_1.InvalidRequestError(errMsg, void 0, [{
					type: "value_error",
					loc: ["resumesAt"],
					msg: errMsg,
					input: resumesAt
				}]);
			}
			this.client.logger.info(`Initiating pause for subscriptionId: ${subscriptionId}`);
			return this.client._request("POST", `${constants_1.SUBSCRIPTION_MODULE_PREFIX}/${subscriptionId}/pause/`, {
				pauseMonths,
				resumesAt
			});
		}
		/**
		* Resumes a paused subscription, restoring billing and access.
		*
		* @param params.billingBehavior - `RESET_BILLING_CYCLE` invoices a full period
		*   on the resume date and moves the billing day; `KEEP_BILLING_DAY` waits for
		*   the original renewal day. Omit to use the organization's setting. Ignored
		*   when resuming inside a period the customer already paid for, which is
		*   never re-invoiced.
		*/
		async resume(params) {
			const { subscriptionId, billingBehavior } = params;
			this.client.logger.info(`Initiating resume for subscriptionId: ${subscriptionId}`);
			return this.client._request("POST", `${constants_1.SUBSCRIPTION_MODULE_PREFIX}/${subscriptionId}/resume/`, { billingBehavior });
		}
		/**
		* Undoes a cancellation that has not taken effect yet, so the subscription
		* renews as usual.
		*
		* Works on a subscription cancelled with `CURRENT_PERIOD_ENDS` (or a future
		* `SPECIFIC_DATE`) for as long as it is still running. Nothing is charged
		* now; the next charge is the normal renewal. Once the subscription has
		* ended the API rejects the call and a new subscription is needed.
		*/
		async cancelScheduledUpdate(params) {
			const { subscriptionId } = params;
			this.client.logger.info(`Initiating cancelScheduledUpdate for subscriptionId: ${subscriptionId}`);
			return this.client._request("DELETE", `${constants_1.SUBSCRIPTION_MODULE_PREFIX}/${subscriptionId}/scheduled-update/`);
		}
		/** Calculates the financial effect of an update without changing the subscription. */
		async previewUpdate(params) {
			const { subscriptionId, ...payload } = params;
			const endpointModulePath = `${constants_1.SUBSCRIPTION_MODULE_PREFIX}/${subscriptionId}/update/preview/`;
			return this.client._request("POST", endpointModulePath, payload);
		}
	};
	exports.SubscriptionOperations = SubscriptionOperations;
}));
// ../../node_modules/.pnpm/@kelviq+node-sdk@3.0.0-beta.1_debug@4.4.3_supports-color@10.2.2__supports-color@10.2.2/node_modules/@kelviq/node-sdk/dist/license.js
var require_license$1 = /* @__PURE__ */ __commonJSMin(((exports) => {
	Object.defineProperty(exports, "__esModule", { value: true });
	exports.LicenseOperations = void 0;
	var LICENSE_MODULE_PREFIX = "/license";
	/**
	* Handles license related API operations.
	* Accessed via `client.license`.
	*/
	var LicenseOperations = class {
		constructor(client) {
			this.client = client;
			this.client.logger.debug("LicenseOperations initialized.");
		}
		/**
		* Activates a license key, creating a new instance.
		* @param params - licenseKey, optional customerId, instanceName, metadata.
		* @returns A Promise resolving to LicenseActivateResponse.
		*/
		async activate(params) {
			this.client.logger.info(`Activating license: ${params.licenseKey}`);
			return this.client._request("POST", `${LICENSE_MODULE_PREFIX}/activate/`, params);
		}
		/**
		* Deactivates a specific license instance.
		* @param params - licenseKey and instanceId.
		* @returns A Promise resolving to LicenseDeactivateResponse.
		*/
		async deactivate(params) {
			this.client.logger.info(`Deactivating license: ${params.licenseKey}, instance: ${params.instanceId}`);
			return this.client._request("POST", `${LICENSE_MODULE_PREFIX}/deactivate/`, params);
		}
		/**
		* Validates a license key, optionally checking a specific instance.
		* @param params - licenseKey and optional instanceId.
		* @returns A Promise resolving to LicenseValidateResponse.
		*/
		async validate(params) {
			this.client.logger.info(`Validating license: ${params.licenseKey}`);
			return this.client._request("POST", `${LICENSE_MODULE_PREFIX}/validate/`, params);
		}
	};
	exports.LicenseOperations = LicenseOperations;
}));
// ../../node_modules/.pnpm/@kelviq+node-sdk@3.0.0-beta.1_debug@4.4.3_supports-color@10.2.2__supports-color@10.2.2/node_modules/@kelviq/node-sdk/dist/portal.js
var require_portal$1 = /* @__PURE__ */ __commonJSMin(((exports) => {
	Object.defineProperty(exports, "__esModule", { value: true });
	exports.PortalOperations = void 0;
	var constants_1 = require_constants();
	/**
	* Handles 'portal' related API operations.
	* This class is instantiated by the Kelviq client and accessed
	* via `client.portal`. All methods are asynchronous.
	*/
	var PortalOperations = class {
		constructor(client) {
			this.client = client;
			this.client.logger.debug("PortalOperations initialized.");
		}
		/**
		* Creates a new customer portal session.
		* @param params - Parameters for creating a portal session.
		* - customerId: string - The unique identifier of the customer.
		* @returns A Promise resolving to CreatePortalSessionResponse.
		*/
		async createSession(params) {
			this.client.logger.info(`Initiating createPortalSession for customerId: ${params.customerId}`);
			const endpointModulePath = `${constants_1.PORTAL_MODULE_PREFIX}/session/`;
			return this.client._request("POST", endpointModulePath, params);
		}
	};
	exports.PortalOperations = PortalOperations;
}));
// ../../node_modules/.pnpm/@kelviq+node-sdk@3.0.0-beta.1_debug@4.4.3_supports-color@10.2.2__supports-color@10.2.2/node_modules/@kelviq/node-sdk/dist/charges.js
var require_charges$1 = /* @__PURE__ */ __commonJSMin(((exports) => {
	Object.defineProperty(exports, "__esModule", { value: true });
	exports.ChargeOperations = void 0;
	var constants_1 = require_constants();
	var exceptions_1 = require_exceptions();
	/** Operations for charging a customer's saved payment method. */
	var ChargeOperations = class {
		constructor(client) {
			this.client = client;
			this.client.logger.debug("ChargeOperations initialized.");
		}
		/** Creates and immediately bills a one-time charge. */
		async create(params) {
			if (params.customAmount != null && params.currencyCode == null) throw new exceptions_1.InvalidRequestError("currencyCode is required when customAmount is provided.");
			if (params.customAmount != null && (!Number.isFinite(params.customAmount) || params.customAmount <= 0)) throw new exceptions_1.InvalidRequestError("customAmount must be greater than 0.");
			this.client.logger.info(`Creating one-time charge for customerId: ${params.customerId}`);
			return this.client._request("POST", `${constants_1.CHARGES_MODULE_PREFIX}/`, params);
		}
	};
	exports.ChargeOperations = ChargeOperations;
}));
// ../../node_modules/.pnpm/@kelviq+node-sdk@3.0.0-beta.1_debug@4.4.3_supports-color@10.2.2__supports-color@10.2.2/node_modules/@kelviq/node-sdk/dist/refunds.js
var require_refunds$1 = /* @__PURE__ */ __commonJSMin(((exports) => {
	Object.defineProperty(exports, "__esModule", { value: true });
	exports.RefundOperations = void 0;
	var constants_1 = require_constants();
	var exceptions_1 = require_exceptions();
	/** Operations for listing, creating, and retrieving refunds. */
	var RefundOperations = class {
		constructor(client) {
			this.client = client;
			this.client.logger.debug("RefundOperations initialized.");
		}
		/** Retrieves a paginated list of refunds for the authenticated organization. */
		async list(params) {
			this.client.logger.info(`Listing refunds. Params: ${JSON.stringify(params) || "None"}`);
			return this.client._request("GET", `${constants_1.REFUNDS_MODULE_PREFIX}/`, void 0, params || {});
		}
		/** Creates a full or partial refund for an order owned by the authenticated organization. */
		async create(params) {
			if (!params.orderId) throw new exceptions_1.InvalidRequestError("orderId is required to create a refund.");
			this.client.logger.info(`Creating refund for orderId: ${params.orderId}`);
			return this.client._request("POST", `${constants_1.REFUNDS_MODULE_PREFIX}/`, params);
		}
		/** Retrieves a refund owned by the authenticated organization. */
		async retrieve(params) {
			this.client.logger.info(`Retrieving refund: ${params.refundId}`);
			return this.client._request("GET", `${constants_1.REFUNDS_MODULE_PREFIX}/${params.refundId}/`);
		}
	};
	exports.RefundOperations = RefundOperations;
}));
// ../../node_modules/.pnpm/@kelviq+node-sdk@3.0.0-beta.1_debug@4.4.3_supports-color@10.2.2__supports-color@10.2.2/node_modules/@kelviq/node-sdk/dist/transactions.js
var require_transactions$1 = /* @__PURE__ */ __commonJSMin(((exports) => {
	Object.defineProperty(exports, "__esModule", { value: true });
	exports.TransactionOperations = void 0;
	var constants_1 = require_constants();
	/** Operations for listing and retrieving financial transactions. */
	var TransactionOperations = class {
		constructor(client) {
			this.client = client;
			this.client.logger.debug("TransactionOperations initialized.");
		}
		/** Retrieves a paginated list of financial transactions for the authenticated organization. */
		async list(params) {
			this.client.logger.info(`Listing transactions. Params: ${JSON.stringify(params) || "None"}`);
			return this.client._request("GET", `${constants_1.TRANSACTIONS_MODULE_PREFIX}/`, void 0, params || {});
		}
		/**
		* Retrieves one financial transaction of the authenticated organization by its ID.
		* Accepts the `transaction_id` sent in `invoice.*` and `refund.*` webhook payloads.
		*/
		async retrieve(params) {
			this.client.logger.info(`Retrieving transaction: ${params.transactionId}`);
			return this.client._request("GET", `${constants_1.TRANSACTIONS_MODULE_PREFIX}/${params.transactionId}/`);
		}
	};
	exports.TransactionOperations = TransactionOperations;
}));
// ../../node_modules/.pnpm/@kelviq+node-sdk@3.0.0-beta.1_debug@4.4.3_supports-color@10.2.2__supports-color@10.2.2/node_modules/@kelviq/node-sdk/dist/paymentMethods.js
var require_paymentMethods$1 = /* @__PURE__ */ __commonJSMin(((exports) => {
	Object.defineProperty(exports, "__esModule", { value: true });
	exports.PaymentMethodOperations = void 0;
	var constants_1 = require_constants();
	/** Operations for listing saved payment methods. */
	var PaymentMethodOperations = class {
		constructor(client) {
			this.client = client;
			this.client.logger.debug("PaymentMethodOperations initialized.");
		}
		/** Retrieves a paginated list of saved payment methods for the authenticated organization. */
		async list(params) {
			this.client.logger.info(`Listing payment methods. Params: ${JSON.stringify(params) || "None"}`);
			return this.client._request("GET", `${constants_1.PAYMENT_METHODS_MODULE_PREFIX}/`, void 0, params || {});
		}
	};
	exports.PaymentMethodOperations = PaymentMethodOperations;
}));
// ../../node_modules/.pnpm/@kelviq+node-sdk@3.0.0-beta.1_debug@4.4.3_supports-color@10.2.2__supports-color@10.2.2/node_modules/@kelviq/node-sdk/dist/utils.js
var require_utils$2 = /* @__PURE__ */ __commonJSMin(((exports) => {
	Object.defineProperty(exports, "__esModule", { value: true });
	exports.toSnakeCase = toSnakeCase;
	exports.keysToSnakeCase = keysToSnakeCase;
	exports.prepareSnakeCaseParams = prepareSnakeCaseParams;
	/**
	* Converts a camelCase or PascalCase string to snake_case.
	* Examples:
	* toSnakeCase("helloWorld")  // "hello_world"
	* toSnakeCase("HelloWorld")  // "hello_world"
	* toSnakeCase("CustomerID")  // "customer_id"
	* toSnakeCase("IPAddress")   // "ip_address"
	* @param str The string to convert.
	* @returns The snake_cased string.
	*/
	function toSnakeCase(str) {
		if (!str) return str;
		return str.replace(/([a-z0-9])([A-Z])/g, "$1_$2").replace(/([A-Z])([A-Z][a-z])/g, "$1_$2").toLowerCase();
	}
	/**
	* Keys whose values are user-supplied free-form objects and must be passed
	* through verbatim, without their nested keys being snake_cased.
	* Mirrors the server's `JSON_UNDERSCOREIZE.ignore_fields` configuration.
	*/
	var PRESERVE_VALUE_KEYS = /* @__PURE__ */ new Set(["metadata"]);
	/**
	* Recursively converts all keys of an object (and its nested objects/arrays) from camelCase to snake_case.
	* Values under {@link PRESERVE_VALUE_KEYS} (e.g. `metadata`) are left untouched so caller-defined
	* keys survive the round-trip to the API and back through webhooks.
	* @param obj The object or array to transform.
	* @returns A new object or array with snake_case keys.
	*/
	function keysToSnakeCase(obj) {
		if (Array.isArray(obj)) return obj.map((v) => keysToSnakeCase(v));
		else if (obj !== null && typeof obj === "object" && obj.constructor === Object) return Object.keys(obj).reduce((acc, key) => {
			const snakeKey = toSnakeCase(key);
			acc[snakeKey] = PRESERVE_VALUE_KEYS.has(snakeKey) ? obj[key] : keysToSnakeCase(obj[key]);
			return acc;
		}, {});
		return obj;
	}
	/**
	* Converts object keys for query parameters to snake_case and filters out null or undefined values.
	* This is useful for preparing objects to be used as query parameters.
	* @param params The parameters object (keys typically in camelCase).
	* @returns A new object with snake_case keys and only defined (non-null, non-undefined) values.
	*/
	function prepareSnakeCaseParams(params) {
		const snakeCaseParams = {};
		for (const key in params) if (Object.prototype.hasOwnProperty.call(params, key) && params[key] !== void 0 && params[key] !== null) snakeCaseParams[toSnakeCase(key)] = params[key];
		return snakeCaseParams;
	}
}));
// ../../node_modules/.pnpm/@kelviq+node-sdk@3.0.0-beta.1_debug@4.4.3_supports-color@10.2.2__supports-color@10.2.2/node_modules/@kelviq/node-sdk/dist/cache.js
var require_cache = /* @__PURE__ */ __commonJSMin(((exports) => {
	Object.defineProperty(exports, "__esModule", { value: true });
	exports.InMemoryCache = void 0;
	var NS = "kelviq";
	var QUEUE_KEY = `${NS}:report_queue`;
	var entKey = (customerId, featureId) => `${NS}:ent:${customerId}:${featureId ? featureId : "*"}`;
	var invalidatedKey = (customerId) => `${NS}:ent_invalidated:${customerId}`;
	exports.InMemoryCache = class InMemoryCache {
		constructor(ttlMs = 6e4, store, logger) {
			this.entitlements = /* @__PURE__ */ new Map();
			this.reportQueue = [];
			this.ttlMs = ttlMs;
			this.store = store;
			this.logger = logger;
		}
		logL2Error(op, err) {
			this.logger?.warn(`L2 cache store error during ${op}: ${err?.message ?? err}`);
		}
		get l2TtlSeconds() {
			if (this.ttlMs > 0) return Math.max(Math.floor(this.ttlMs / 1e3) * 10, 300);
		}
		isFresh(storedAt) {
			return Date.now() - storedAt < this.ttlMs;
		}
		static featureKey(featureId) {
			return featureId ? featureId : "*";
		}
		l1Get(customerId, featureId) {
			return this.entitlements.get(customerId)?.get(InMemoryCache.featureKey(featureId));
		}
		l1Set(customerId, value, storedAt, featureId) {
			let byFeature = this.entitlements.get(customerId);
			if (!byFeature) {
				byFeature = /* @__PURE__ */ new Map();
				this.entitlements.set(customerId, byFeature);
			}
			byFeature.set(InMemoryCache.featureKey(featureId), {
				value,
				storedAt
			});
		}
		async l2Read(customerId, featureId) {
			if (!this.store) return null;
			try {
				const raw = await this.store.get(entKey(customerId, featureId));
				if (!raw) return null;
				const env = JSON.parse(raw);
				if (!(env && env.v && typeof env.t === "number")) return null;
				const invalidatedAt = Number(await this.store.get(invalidatedKey(customerId)));
				if (invalidatedAt && env.t <= invalidatedAt) return null;
				return env;
			} catch (err) {
				this.logL2Error("get", err);
				return null;
			}
		}
		async l2Write(customerId, value, storedAt, featureId) {
			if (!this.store) return;
			try {
				await this.store.set(entKey(customerId, featureId), JSON.stringify({
					v: value,
					t: storedAt
				}), this.l2TtlSeconds);
			} catch (err) {
				this.logL2Error("set", err);
			}
		}
		/** Return a fresh cached value (L1 then L2), or null if none is fresh. */
		async getFresh(customerId, featureId) {
			const entry = this.l1Get(customerId, featureId);
			if (entry && this.isFresh(entry.storedAt)) return entry.value;
			const env = await this.l2Read(customerId, featureId);
			if (env && this.isFresh(env.t)) {
				this.l1Set(customerId, env.v, env.t, featureId);
				return env.v;
			}
			return null;
		}
		/** Return any cached value (L1 then L2), regardless of age, for fallback. */
		async getStale(customerId, featureId) {
			const entry = this.l1Get(customerId, featureId);
			if (entry) return entry.value;
			const env = await this.l2Read(customerId, featureId);
			if (env) {
				this.l1Set(customerId, env.v, env.t, featureId);
				return env.v;
			}
			return null;
		}
		/** Write a raw entitlements response through to L1 and L2. */
		async storeEntitlements(customerId, value, featureId) {
			const now = Date.now();
			this.l1Set(customerId, value, now, featureId);
			await this.l2Write(customerId, value, now, featureId);
		}
		/**
		* Optimistically update cached entitlement usage for a feature (L1 only). The
		* authoritative recount re-syncs on the next read-through.
		*/
		applyUsage(customerId, featureId, value, behaviour) {
			const byFeature = this.entitlements.get(customerId);
			if (!byFeature) return;
			for (const entry of byFeature.values()) for (const detail of entry.value.entitlements ?? []) {
				if (detail.featureId !== featureId) continue;
				const current = detail.currentUsage ?? 0;
				const newUsage = behaviour === "SET" ? value : current + value;
				detail.currentUsage = newUsage;
				if (detail.usageLimit != null) detail.remaining = detail.usageLimit - newUsage;
			}
		}
		/**
		* Drops cached entitlements for a customer, so the next check goes to the
		* network instead of serving what was cached before their access changed.
		*
		* Call this from a `subscription.paused` / `subscription.resumed` /
		* `subscription.cancelled` webhook handler. Without it an entitlement check
		* keeps returning the pre-change answer for up to the cache TTL, which on a
		* pause means continuing to grant access the customer no longer has.
		*
		* Omit `featureId` to drop every feature for the customer, which is what a
		* subscription-level change calls for.
		*
		* In the distributed tier a customer-wide invalidation covers every entry
		* for the customer, including per-feature ones written by single-feature
		* lookups: it records the time of the invalidation in the store, and any
		* entry written at or before that time is ignored from then on.
		*
		* Two limits worth knowing. This process's L1 is always cleared in full, but
		* other processes keep their own L1 entries until those pass the cache TTL.
		* And if the store is unreachable the write is logged and swallowed, like
		* every other L2 operation, leaving the entries to expire on their own; a
		* read falls through to them meanwhile and still returns the stale answer.
		*/
		async invalidate(customerId, featureId) {
			if (featureId) this.entitlements.get(customerId)?.delete(InMemoryCache.featureKey(featureId));
			else this.entitlements.delete(customerId);
			if (!this.store) return;
			try {
				if (!featureId) await this.store.set(invalidatedKey(customerId), String(Date.now()), this.l2TtlSeconds);
				await this.store.delete(entKey(customerId, featureId));
			} catch (err) {
				this.logL2Error("invalidate", err);
			}
		}
		async enqueueReport(report) {
			if (this.store) try {
				await this.store.listAppend(QUEUE_KEY, JSON.stringify(report));
				return;
			} catch (err) {
				this.logL2Error("listAppend", err);
			}
			this.reportQueue.push(report);
		}
		async queueSize() {
			if (this.store) try {
				const items = await this.store.listPopAll(QUEUE_KEY);
				if (items.length) await this.store.listPrependMany(QUEUE_KEY, items);
				return items.length;
			} catch (err) {
				this.logL2Error("queueSize", err);
			}
			return this.reportQueue.length;
		}
		/** Atomically remove and return all queued reports for a flush attempt. */
		async takeQueue() {
			if (this.store) try {
				return (await this.store.listPopAll(QUEUE_KEY)).map((i) => JSON.parse(i));
			} catch (err) {
				this.logL2Error("listPopAll", err);
				return [];
			}
			const items = this.reportQueue;
			this.reportQueue = [];
			return items;
		}
		/** Put un-delivered items back at the front of the queue, preserving order. */
		async requeueFront(items) {
			if (items.length === 0) return;
			if (this.store) try {
				await this.store.listPrependMany(QUEUE_KEY, items.map((i) => JSON.stringify(i)));
				return;
			} catch (err) {
				this.logL2Error("listPrependMany", err);
			}
			this.reportQueue = items.concat(this.reportQueue);
		}
	};
}));
// ../../node_modules/.pnpm/@kelviq+node-sdk@3.0.0-beta.1_debug@4.4.3_supports-color@10.2.2__supports-color@10.2.2/node_modules/@kelviq/node-sdk/dist/client.js
var require_client = /* @__PURE__ */ __commonJSMin(((exports, module, this$5) => {
	var __importDefault = this$5 && this$5.__importDefault || function(mod) {
		return mod && mod.__esModule ? mod : { "default": mod };
	};
	Object.defineProperty(exports, "__esModule", { value: true });
	exports.Kelviq = void 0;
	var axios_1 = __importDefault(require_axios());
	var constants_1 = require_constants();
	var exceptions_1 = require_exceptions();
	var reporting_1 = require_reporting$1();
	var checkout_1 = require_checkout$1();
	var entitlements_1 = require_entitlements$1();
	var customers_1 = require_customers$1();
	var subscription_1 = require_subscription$1();
	var license_1 = require_license$1();
	var portal_1 = require_portal$1();
	var charges_1 = require_charges$1();
	var refunds_1 = require_refunds$1();
	var transactions_1 = require_transactions$1();
	var paymentMethods_1 = require_paymentMethods$1();
	var utils_1 = require_utils$2();
	var cache_1 = require_cache();
	/** Default time-to-live for cached entitlements, in milliseconds. */
	var DEFAULT_CACHE_TTL_MS = 6e4;
	var defaultLogger = {
		debug: (...args) => {},
		info: (...args) => console.info("[KelviqSDK INFO]", ...args),
		warn: (...args) => console.warn("[KelviqSDK WARN]", ...args),
		error: (...args) => console.error("[KelviqSDK ERROR]", ...args)
	};
	var Kelviq = class {
		/** @deprecated Use `subscriptions` instead. */
		get subscription() {
			return this.subscriptions;
		}
		constructor(options) {
			if (!options.accessToken) throw new Error("accessToken is required to initialize the Kelviq client.");
			this.accessToken = options.accessToken;
			if (options.logger === false) this.logger = {
				debug: () => {},
				info: () => {},
				warn: () => {},
				error: () => {}
			};
			else this.logger = options.logger || defaultLogger;
			const { environment = "production" } = options;
			if (environment === "sandbox") {
				this.defaultBaseUrl = (options.baseUrl || constants_1.SANDBOX_API_URL).replace(/\/$/, "");
				this.edgeApiUrl = (options.edgeApiUrl || constants_1.SANDBOX_EDGE_API_URL).replace(/\/$/, "");
			} else {
				this.defaultBaseUrl = (options.baseUrl || constants_1.DEFAULT_API_URL).replace(/\/$/, "");
				this.edgeApiUrl = (options.edgeApiUrl || constants_1.EDGE_API_URL).replace(/\/$/, "");
			}
			this.apiVersion = options.apiVersion || constants_1.DEFAULT_API_VERSION;
			this.logger.info(`Kelviq client initialized. Environment: ${environment}, Default Base URL: ${this.defaultBaseUrl}, Edge URL: ${this.edgeApiUrl}, API Version: ${this.apiVersion}`);
			this.httpClient = axios_1.default.create({
				timeout: options.timeout || constants_1.DEFAULT_TIMEOUT_MS,
				headers: {
					"Content-Type": "application/json",
					"Accept": "application/json"
				},
				adapter: options.adapter
			});
			const enableCache = options.enableCache !== false;
			this.cache = enableCache ? new cache_1.InMemoryCache(options.cacheTtlMs ?? DEFAULT_CACHE_TTL_MS, options.cacheStore, this.logger) : null;
			this.reporting = new reporting_1.ReportingOperations(this);
			this.checkout = new checkout_1.CheckoutOperations(this);
			this.entitlements = new entitlements_1.EntitlementsOperations(this);
			this.customers = new customers_1.CustomersOperations(this);
			this.subscriptions = new subscription_1.SubscriptionOperations(this);
			this.license = new license_1.LicenseOperations(this);
			this.portal = new portal_1.PortalOperations(this);
			this.charges = new charges_1.ChargeOperations(this);
			this.refunds = new refunds_1.RefundOperations(this);
			this.transactions = new transactions_1.TransactionOperations(this);
			this.paymentMethods = new paymentMethods_1.PaymentMethodOperations(this);
		}
		_getHeaders() {
			return {
				"Content-Type": "application/json",
				"Accept": "application/json",
				"Authorization": `Bearer ${this.accessToken}`
			};
		}
		/**
		* Determines whether a failed request should fall back to (or be served from)
		* the local cache.
		*
		* Network-level failures (no status code) always qualify. When networkOnly is
		* false, server-side errors (5xx) also qualify. Client errors (400/401/403/404)
		* indicate a request that would fail again regardless of connectivity, so they
		* are always propagated.
		*
		* Reporting uses networkOnly=true so that a 5xx still surfaces as a ServerError,
		* whereas entitlement reads also fall back on 5xx (serving stale cache).
		* @internal
		*/
		_shouldFallbackToCache(error, networkOnly = false) {
			if (!(error instanceof exceptions_1.ApiError)) return false;
			const status = error.statusCode;
			if (status == null) return true;
			if (networkOnly) return false;
			return status >= 500;
		}
		/** @internal */
		_prepareUrl(endpointModulePath, useEdgeUrl = false) {
			const baseUrlToUse = useEdgeUrl ? this.edgeApiUrl : this.defaultBaseUrl;
			let path = endpointModulePath;
			if (!path.startsWith("/")) path = "/" + path;
			let prefix = constants_1.API_BASE_PATH_PREFIX;
			if (!prefix.startsWith("/")) prefix = "/" + prefix;
			if (prefix.endsWith("/")) prefix = prefix.slice(0, -1);
			const url = `${baseUrlToUse}${prefix}/${this.apiVersion}${path}`;
			this.logger.debug(`Prepared URL: ${url} (using base: ${baseUrlToUse})`);
			return url;
		}
		/** @internal */
		async _request(method, endpointModulePath, payload, queryParams, useEdgeUrl = false) {
			const fullUrl = this._prepareUrl(endpointModulePath, useEdgeUrl);
			this.logger.info(`Making ${method} request to: ${fullUrl}`);
			let processedPayload = payload;
			let processedQueryParams = queryParams;
			if (payload && (method === "POST" || method === "PUT" || method === "PATCH")) {
				processedPayload = (0, utils_1.keysToSnakeCase)(payload);
				this.logger.debug(`Request body (snake_case): ${JSON.stringify(processedPayload).substring(0, 500)}...`);
			}
			if (queryParams && method === "GET") {
				processedQueryParams = (0, utils_1.prepareSnakeCaseParams)(queryParams);
				this.logger.debug(`Request query params (snake_case): ${JSON.stringify(processedQueryParams)}`);
			}
			try {
				const response = await this.httpClient.request({
					method,
					url: fullUrl,
					data: processedPayload,
					params: processedQueryParams,
					headers: this._getHeaders()
				});
				this.logger.debug(`Response received. Status: ${response.status}, URL: ${response.config?.url || fullUrl}`);
				if (response.data && typeof response.data === "object") this.logger.debug(`Response data snippet: ${JSON.stringify(response.data).substring(0, 200)}...`);
				else if (response.data) this.logger.debug(`Response data snippet (non-JSON): ${String(response.data).substring(0, 200)}...`);
				else this.logger.debug("Response data is empty or undefined.");
				if (response.status === 204 && (method === "DELETE" || method === "POST")) {
					this.logger.info(`Successful API call with 204 No Content. URL: ${fullUrl}, Method: ${method}`);
					return { message: "Operation completed successfully (204 No Content)." };
				}
				if (response.status >= 200 && response.status < 300) {
					this.logger.info(`Successful API call. Status: ${response.status}, URL: ${fullUrl}, Method: ${method}`);
					return response.data === void 0 ? {} : response.data;
				}
				this.logger.warn(`Unhandled successful status code: ${response.status} for ${method} ${fullUrl}. Treating as error.`);
				throw new exceptions_1.ApiError(`Unhandled successful status code: ${response.status}`, response.status, response.data, void 0, fullUrl, method);
			} catch (error) {
				const requestUrl = error?.config?.url || error?.request?.responseURL || fullUrl;
				const requestMethod = (error?.config?.method || method).toUpperCase();
				if (error && typeof error === "object" && error.response && typeof error.response.status === "number") {
					const errResponse = error.response;
					const status = errResponse.status;
					const errorDetails = errResponse.data;
					const originalError = error;
					this.logger.error(`API Error with response: ${error.message || "HTTP Error"}, Status: ${status}, Method: ${requestMethod}, URL: ${requestUrl}`, errorDetails ? `Data: ${JSON.stringify(errorDetails)}` : "");
					const finalMessage = errorDetails?.message || errorDetails?.detail || (typeof errorDetails === "string" ? errorDetails : null) || error.message || "An API error occurred";
					if (status === 400) throw new exceptions_1.InvalidRequestError(finalMessage, status, errorDetails, originalError, requestUrl, requestMethod);
					else if (status === 401) throw new exceptions_1.AuthenticationError(finalMessage, status, errorDetails, originalError, requestUrl, requestMethod);
					else if (status === 403) throw new exceptions_1.AuthenticationError(finalMessage, status, errorDetails, originalError, requestUrl, requestMethod);
					else if (status === 404) throw new exceptions_1.NotFoundError(finalMessage, status, errorDetails, originalError, requestUrl, requestMethod);
					else if (status >= 500) throw new exceptions_1.ServerError(finalMessage, status, errorDetails, originalError, requestUrl, requestMethod);
					else throw new exceptions_1.ApiError(finalMessage, status, errorDetails, originalError, requestUrl, requestMethod);
				} else if (axios_1.default.isAxiosError(error)) {
					const axiosError = error;
					this.logger.error(`Axios API Error without response: ${axiosError.message}, Method: ${requestMethod}, URL: ${requestUrl}`);
					throw new exceptions_1.ApiError(axiosError.message, void 0, void 0, axiosError, requestUrl, requestMethod);
				}
				this.logger.error(`Unexpected non-Axios error during API request: ${error}`);
				const err = error instanceof Error ? error : new Error(String(error));
				throw new exceptions_1.ApiError(`An unexpected error occurred: ${err.message}`, void 0, void 0, err, requestUrl, requestMethod);
			}
		}
	};
	exports.Kelviq = Kelviq;
}));
// ../../node_modules/.pnpm/@kelviq+node-sdk@3.0.0-beta.1_debug@4.4.3_supports-color@10.2.2__supports-color@10.2.2/node_modules/@kelviq/node-sdk/dist/environment.js
var require_environment = /* @__PURE__ */ __commonJSMin(((exports) => {
	Object.defineProperty(exports, "__esModule", { value: true });
	exports.environmentFromEnv = environmentFromEnv;
	/**
	* Turns the KELVIQ_ENV convention shared by the Kelviq CLI and MCP server into
	* a typed client option: 'sandbox' when unset or empty, 'production' or
	* 'sandbox' when set to one of those, and a thrown Error naming the bad value
	* otherwise.
	*/
	function environmentFromEnv(value = process.env.KELVIQ_ENV) {
		const normalized = (value ?? "").trim();
		if (normalized === "") return "sandbox";
		if (normalized === "production" || normalized === "sandbox") return normalized;
		throw new Error(`Invalid KELVIQ_ENV value "${value}": expected "production" or "sandbox".`);
	}
}));
// ../../node_modules/.pnpm/@ioredis+commands@1.10.0/node_modules/@ioredis/commands/built/commands.json
var commands_exports = /* @__PURE__ */ __exportAll({
	acl: () => acl,
	append: () => append,
	arcount: () => arcount,
	ardel: () => ardel,
	ardelrange: () => ardelrange,
	arget: () => arget,
	argetrange: () => argetrange,
	argrep: () => argrep,
	arinfo: () => arinfo,
	arinsert: () => arinsert,
	arlastitems: () => arlastitems,
	arlen: () => arlen,
	armget: () => armget,
	armset: () => armset,
	arnext: () => arnext,
	arop: () => arop,
	arring: () => arring,
	arscan: () => arscan,
	arseek: () => arseek,
	arset: () => arset,
	asking: () => asking,
	auth: () => auth,
	bgrewriteaof: () => bgrewriteaof,
	bgsave: () => bgsave,
	bitcount: () => bitcount,
	bitfield: () => bitfield,
	bitfield_ro: () => bitfield_ro,
	bitop: () => bitop,
	bitpos: () => bitpos,
	blmove: () => blmove,
	blmpop: () => blmpop,
	blpop: () => blpop,
	brpop: () => brpop,
	brpoplpush: () => brpoplpush,
	bzmpop: () => bzmpop,
	bzpopmax: () => bzpopmax,
	bzpopmin: () => bzpopmin,
	client: () => client,
	cluster: () => cluster,
	command: () => command,
	config: () => config,
	copy: () => copy,
	dbsize: () => dbsize,
	debug: () => debug,
	decr: () => decr,
	decrby: () => decrby,
	default: () => commands_default,
	del: () => del,
	discard: () => discard,
	dump: () => dump,
	echo: () => echo,
	eval_ro: () => eval_ro,
	evalsha: () => evalsha,
	evalsha_ro: () => evalsha_ro,
	exec: () => exec,
	exists: () => exists$1,
	expire: () => expire,
	expireat: () => expireat,
	expiretime: () => expiretime,
	failover: () => failover,
	fcall: () => fcall,
	fcall_ro: () => fcall_ro,
	flushall: () => flushall,
	flushdb: () => flushdb,
	geoadd: () => geoadd,
	geodist: () => geodist,
	geohash: () => geohash,
	geopos: () => geopos,
	georadius: () => georadius,
	georadius_ro: () => georadius_ro,
	georadiusbymember: () => georadiusbymember,
	georadiusbymember_ro: () => georadiusbymember_ro,
	geosearch: () => geosearch,
	geosearchstore: () => geosearchstore,
	get: () => get,
	getbit: () => getbit,
	getdel: () => getdel,
	getex: () => getex,
	getrange: () => getrange,
	getset: () => getset,
	hdel: () => hdel,
	hello: () => hello,
	hexists: () => hexists,
	hexpire: () => hexpire,
	hexpireat: () => hexpireat,
	hexpiretime: () => hexpiretime,
	hget: () => hget,
	hgetall: () => hgetall,
	hgetdel: () => hgetdel,
	hgetex: () => hgetex,
	hincrby: () => hincrby,
	hincrbyfloat: () => hincrbyfloat,
	hkeys: () => hkeys,
	hlen: () => hlen,
	hmget: () => hmget,
	hmset: () => hmset,
	hpersist: () => hpersist,
	hpexpire: () => hpexpire,
	hpexpireat: () => hpexpireat,
	hpexpiretime: () => hpexpiretime,
	hpttl: () => hpttl,
	hrandfield: () => hrandfield,
	hscan: () => hscan,
	hset: () => hset,
	hsetex: () => hsetex,
	hsetnx: () => hsetnx,
	hstrlen: () => hstrlen,
	httl: () => httl,
	hvals: () => hvals,
	incr: () => incr,
	incrby: () => incrby,
	incrbyfloat: () => incrbyfloat,
	increx: () => increx,
	info: () => info,
	keys: () => keys,
	lastsave: () => lastsave,
	latency: () => latency,
	lcs: () => lcs,
	lindex: () => lindex,
	linsert: () => linsert,
	llen: () => llen,
	lmove: () => lmove,
	lmpop: () => lmpop,
	lolwut: () => lolwut,
	lpop: () => lpop,
	lpos: () => lpos,
	lpush: () => lpush,
	lpushx: () => lpushx,
	lrange: () => lrange,
	lrem: () => lrem,
	lset: () => lset,
	ltrim: () => ltrim,
	memory: () => memory,
	mget: () => mget,
	migrate: () => migrate,
	module: () => module$1,
	monitor: () => monitor,
	move: () => move,
	mset: () => mset,
	msetex: () => msetex,
	msetnx: () => msetnx,
	multi: () => multi,
	object: () => object,
	persist: () => persist,
	pexpire: () => pexpire,
	pexpireat: () => pexpireat,
	pexpiretime: () => pexpiretime,
	pfadd: () => pfadd,
	pfcount: () => pfcount,
	pfdebug: () => pfdebug,
	pfmerge: () => pfmerge,
	pfselftest: () => pfselftest,
	ping: () => ping,
	psetex: () => psetex,
	psubscribe: () => psubscribe,
	psync: () => psync,
	pttl: () => pttl,
	publish: () => publish,
	pubsub: () => pubsub,
	punsubscribe: () => punsubscribe,
	quit: () => quit,
	randomkey: () => randomkey,
	readonly: () => readonly,
	readwrite: () => readwrite,
	rename: () => rename$2,
	renamenx: () => renamenx,
	replconf: () => replconf,
	replicaof: () => replicaof,
	reset: () => reset,
	restore: () => restore,
	role: () => role,
	rpop: () => rpop,
	rpoplpush: () => rpoplpush,
	rpush: () => rpush,
	rpushx: () => rpushx,
	sadd: () => sadd,
	save: () => save,
	scan: () => scan,
	scard: () => scard,
	script: () => script,
	sdiff: () => sdiff,
	sdiffstore: () => sdiffstore,
	select: () => select,
	set: () => set,
	setbit: () => setbit,
	setex: () => setex,
	setnx: () => setnx,
	setrange: () => setrange,
	shutdown: () => shutdown,
	sinter: () => sinter,
	sintercard: () => sintercard,
	sinterstore: () => sinterstore,
	sismember: () => sismember,
	slaveof: () => slaveof,
	slowlog: () => slowlog,
	smembers: () => smembers,
	smismember: () => smismember,
	smove: () => smove,
	sort: () => sort,
	sort_ro: () => sort_ro,
	spop: () => spop,
	spublish: () => spublish,
	srandmember: () => srandmember,
	srem: () => srem,
	sscan: () => sscan,
	ssubscribe: () => ssubscribe,
	strlen: () => strlen,
	subscribe: () => subscribe,
	substr: () => substr,
	sunion: () => sunion,
	sunionstore: () => sunionstore,
	sunsubscribe: () => sunsubscribe,
	swapdb: () => swapdb,
	sync: () => sync,
	time: () => time,
	touch: () => touch,
	ttl: () => ttl,
	type: () => type,
	unlink: () => unlink$2,
	unsubscribe: () => unsubscribe,
	unwatch: () => unwatch,
	vadd: () => vadd,
	vcard: () => vcard,
	vdim: () => vdim,
	vemb: () => vemb,
	vgetattr: () => vgetattr,
	vinfo: () => vinfo,
	vismember: () => vismember,
	vlinks: () => vlinks,
	vrandmember: () => vrandmember,
	vrange: () => vrange,
	vrem: () => vrem,
	vsetattr: () => vsetattr,
	vsim: () => vsim,
	wait: () => wait,
	watch: () => watch$2,
	xack: () => xack,
	xadd: () => xadd,
	xautoclaim: () => xautoclaim,
	xclaim: () => xclaim,
	xdel: () => xdel,
	xdelex: () => xdelex,
	xgroup: () => xgroup,
	xinfo: () => xinfo,
	xlen: () => xlen,
	xnack: () => xnack,
	xpending: () => xpending,
	xrange: () => xrange,
	xread: () => xread,
	xreadgroup: () => xreadgroup,
	xrevrange: () => xrevrange,
	xsetid: () => xsetid,
	xtrim: () => xtrim,
	zadd: () => zadd,
	zcard: () => zcard,
	zcount: () => zcount,
	zdiff: () => zdiff,
	zdiffstore: () => zdiffstore,
	zincrby: () => zincrby,
	zinter: () => zinter,
	zintercard: () => zintercard,
	zinterstore: () => zinterstore,
	zlexcount: () => zlexcount,
	zmpop: () => zmpop,
	zmscore: () => zmscore,
	zpopmax: () => zpopmax,
	zpopmin: () => zpopmin,
	zrandmember: () => zrandmember,
	zrange: () => zrange,
	zrangebylex: () => zrangebylex,
	zrangebyscore: () => zrangebyscore,
	zrangestore: () => zrangestore,
	zrank: () => zrank,
	zrem: () => zrem,
	zremrangebylex: () => zremrangebylex,
	zremrangebyrank: () => zremrangebyrank,
	zremrangebyscore: () => zremrangebyscore,
	zrevrange: () => zrevrange,
	zrevrangebylex: () => zrevrangebylex,
	zrevrangebyscore: () => zrevrangebyscore,
	zrevrank: () => zrevrank,
	zscan: () => zscan,
	zscore: () => zscore,
	zunion: () => zunion,
	zunionstore: () => zunionstore
});
var vadd, vcard, vdim, vemb, vgetattr, vinfo, vismember, vlinks, vrandmember, vrange, vrem, vsetattr, vsim, acl, append, arcount, ardel, ardelrange, arget, argetrange, argrep, arinfo, arinsert, arlastitems, arlen, armget, armset, arnext, arop, arring, arscan, arseek, arset, asking, auth, bgrewriteaof, bgsave, bitcount, bitfield, bitfield_ro, bitop, bitpos, blmove, blmpop, blpop, brpop, brpoplpush, bzmpop, bzpopmax, bzpopmin, client, cluster, command, config, copy, dbsize, debug, decr, decrby, del, discard, dump, echo, eval_ro, evalsha, evalsha_ro, exec, exists$1, expire, expireat, expiretime, failover, fcall, fcall_ro, flushall, flushdb, geoadd, geodist, geohash, geopos, georadius, georadius_ro, georadiusbymember, georadiusbymember_ro, geosearch, geosearchstore, get, getbit, getdel, getex, getrange, getset, hdel, hello, hexists, hexpire, hexpireat, hexpiretime, hget, hgetall, hgetdel, hgetex, hincrby, hincrbyfloat, hkeys, hlen, hmget, hmset, hpersist, hpexpire, hpexpireat, hpexpiretime, hpttl, hrandfield, hscan, hset, hsetex, hsetnx, hstrlen, httl, hvals, incr, incrby, incrbyfloat, increx, info, keys, lastsave, latency, lcs, lindex, linsert, llen, lmove, lmpop, lolwut, lpop, lpos, lpush, lpushx, lrange, lrem, lset, ltrim, memory, mget, migrate, module$1, monitor, move, mset, msetex, msetnx, multi, object, persist, pexpire, pexpireat, pexpiretime, pfadd, pfcount, pfdebug, pfmerge, pfselftest, ping, psetex, psubscribe, psync, pttl, publish, pubsub, punsubscribe, quit, randomkey, readonly, readwrite, rename$2, renamenx, replconf, replicaof, reset, restore, role, rpop, rpoplpush, rpush, rpushx, sadd, save, scan, scard, script, sdiff, sdiffstore, select, set, setbit, setex, setnx, setrange, shutdown, sinter, sintercard, sinterstore, sismember, slaveof, slowlog, smembers, smismember, smove, sort, sort_ro, spop, spublish, srandmember, srem, sscan, ssubscribe, strlen, subscribe, substr, sunion, sunionstore, sunsubscribe, swapdb, sync, time, touch, ttl, type, unlink$2, unsubscribe, unwatch, wait, watch$2, xack, xadd, xautoclaim, xclaim, xdel, xdelex, xgroup, xinfo, xlen, xnack, xpending, xrange, xread, xreadgroup, xrevrange, xsetid, xtrim, zadd, zcard, zcount, zdiff, zdiffstore, zincrby, zinter, zintercard, zinterstore, zlexcount, zmpop, zmscore, zpopmax, zpopmin, zrandmember, zrange, zrangebylex, zrangebyscore, zrangestore, zrank, zrem, zremrangebylex, zremrangebyrank, zremrangebyscore, zrevrange, zrevrangebylex, zrevrangebyscore, zrevrank, zscan, zscore, zunion, zunionstore, commands_default;
var init_commands = __esmMin(() => {
	vadd = {
		"arity": -5,
		"flags": [
			"write",
			"denyoom",
			"module"
		],
		"keyStart": 1,
		"keyStop": 1,
		"step": 1
	};
	vcard = {
		"arity": 2,
		"flags": [
			"readonly",
			"module",
			"fast"
		],
		"keyStart": 1,
		"keyStop": 1,
		"step": 1
	};
	vdim = {
		"arity": 2,
		"flags": [
			"readonly",
			"module",
			"fast"
		],
		"keyStart": 1,
		"keyStop": 1,
		"step": 1
	};
	vemb = {
		"arity": -3,
		"flags": [
			"readonly",
			"module",
			"fast"
		],
		"keyStart": 1,
		"keyStop": 1,
		"step": 1
	};
	vgetattr = {
		"arity": 3,
		"flags": [
			"readonly",
			"module",
			"fast"
		],
		"keyStart": 1,
		"keyStop": 1,
		"step": 1
	};
	vinfo = {
		"arity": 2,
		"flags": [
			"readonly",
			"module",
			"fast"
		],
		"keyStart": 1,
		"keyStop": 1,
		"step": 1
	};
	vismember = {
		"arity": 3,
		"flags": ["readonly", "module"],
		"keyStart": 1,
		"keyStop": 1,
		"step": 1
	};
	vlinks = {
		"arity": -3,
		"flags": [
			"readonly",
			"module",
			"fast"
		],
		"keyStart": 1,
		"keyStop": 1,
		"step": 1
	};
	vrandmember = {
		"arity": -2,
		"flags": ["readonly", "module"],
		"keyStart": 1,
		"keyStop": 1,
		"step": 1
	};
	vrange = {
		"arity": -4,
		"flags": ["readonly", "module"],
		"keyStart": 1,
		"keyStop": 1,
		"step": 1
	};
	vrem = {
		"arity": 3,
		"flags": ["write", "module"],
		"keyStart": 1,
		"keyStop": 1,
		"step": 1
	};
	vsetattr = {
		"arity": 4,
		"flags": [
			"write",
			"module",
			"fast"
		],
		"keyStart": 1,
		"keyStop": 1,
		"step": 1
	};
	vsim = {
		"arity": -4,
		"flags": ["readonly", "module"],
		"keyStart": 1,
		"keyStop": 1,
		"step": 1
	};
	acl = {
		"arity": -2,
		"flags": [],
		"keyStart": 0,
		"keyStop": 0,
		"step": 0
	};
	append = {
		"arity": 3,
		"flags": [
			"write",
			"denyoom",
			"fast"
		],
		"keyStart": 1,
		"keyStop": 1,
		"step": 1
	};
	arcount = {
		"arity": 2,
		"flags": ["readonly", "fast"],
		"keyStart": 1,
		"keyStop": 1,
		"step": 1
	};
	ardel = {
		"arity": -3,
		"flags": ["write", "fast"],
		"keyStart": 1,
		"keyStop": 1,
		"step": 1
	};
	ardelrange = {
		"arity": -4,
		"flags": ["write"],
		"keyStart": 1,
		"keyStop": 1,
		"step": 1
	};
	arget = {
		"arity": 3,
		"flags": ["readonly", "fast"],
		"keyStart": 1,
		"keyStop": 1,
		"step": 1
	};
	argetrange = {
		"arity": 4,
		"flags": ["readonly"],
		"keyStart": 1,
		"keyStop": 1,
		"step": 1
	};
	argrep = {
		"arity": -6,
		"flags": ["readonly"],
		"keyStart": 1,
		"keyStop": 1,
		"step": 1
	};
	arinfo = {
		"arity": -2,
		"flags": ["readonly"],
		"keyStart": 1,
		"keyStop": 1,
		"step": 1
	};
	arinsert = {
		"arity": -3,
		"flags": [
			"write",
			"denyoom",
			"fast"
		],
		"keyStart": 1,
		"keyStop": 1,
		"step": 1
	};
	arlastitems = {
		"arity": -3,
		"flags": ["readonly"],
		"keyStart": 1,
		"keyStop": 1,
		"step": 1
	};
	arlen = {
		"arity": 2,
		"flags": ["readonly", "fast"],
		"keyStart": 1,
		"keyStop": 1,
		"step": 1
	};
	armget = {
		"arity": -3,
		"flags": ["readonly", "fast"],
		"keyStart": 1,
		"keyStop": 1,
		"step": 1
	};
	armset = {
		"arity": -4,
		"flags": [
			"write",
			"denyoom",
			"fast"
		],
		"keyStart": 1,
		"keyStop": 1,
		"step": 1
	};
	arnext = {
		"arity": 2,
		"flags": ["readonly", "fast"],
		"keyStart": 1,
		"keyStop": 1,
		"step": 1
	};
	arop = {
		"arity": -5,
		"flags": ["readonly"],
		"keyStart": 1,
		"keyStop": 1,
		"step": 1
	};
	arring = {
		"arity": -4,
		"flags": ["write", "denyoom"],
		"keyStart": 1,
		"keyStop": 1,
		"step": 1
	};
	arscan = {
		"arity": -4,
		"flags": ["readonly"],
		"keyStart": 1,
		"keyStop": 1,
		"step": 1
	};
	arseek = {
		"arity": 3,
		"flags": ["write", "fast"],
		"keyStart": 1,
		"keyStop": 1,
		"step": 1
	};
	arset = {
		"arity": -4,
		"flags": [
			"write",
			"denyoom",
			"fast"
		],
		"keyStart": 1,
		"keyStop": 1,
		"step": 1
	};
	asking = {
		"arity": 1,
		"flags": ["fast"],
		"keyStart": 0,
		"keyStop": 0,
		"step": 0
	};
	auth = {
		"arity": -2,
		"flags": [
			"noscript",
			"loading",
			"stale",
			"fast",
			"no_auth",
			"allow_busy"
		],
		"keyStart": 0,
		"keyStop": 0,
		"step": 0
	};
	bgrewriteaof = {
		"arity": 1,
		"flags": [
			"admin",
			"noscript",
			"no_async_loading"
		],
		"keyStart": 0,
		"keyStop": 0,
		"step": 0
	};
	bgsave = {
		"arity": -1,
		"flags": [
			"admin",
			"noscript",
			"no_async_loading"
		],
		"keyStart": 0,
		"keyStop": 0,
		"step": 0
	};
	bitcount = {
		"arity": -2,
		"flags": ["readonly"],
		"keyStart": 1,
		"keyStop": 1,
		"step": 1
	};
	bitfield = {
		"arity": -2,
		"flags": ["write", "denyoom"],
		"keyStart": 1,
		"keyStop": 1,
		"step": 1
	};
	bitfield_ro = {
		"arity": -2,
		"flags": ["readonly", "fast"],
		"keyStart": 1,
		"keyStop": 1,
		"step": 1
	};
	bitop = {
		"arity": -4,
		"flags": ["write", "denyoom"],
		"keyStart": 2,
		"keyStop": -1,
		"step": 1
	};
	bitpos = {
		"arity": -3,
		"flags": ["readonly"],
		"keyStart": 1,
		"keyStop": 1,
		"step": 1
	};
	blmove = {
		"arity": 6,
		"flags": [
			"write",
			"denyoom",
			"noscript",
			"blocking"
		],
		"keyStart": 1,
		"keyStop": 2,
		"step": 1
	};
	blmpop = {
		"arity": -5,
		"flags": [
			"write",
			"blocking",
			"movablekeys"
		],
		"keyStart": 0,
		"keyStop": 0,
		"step": 0
	};
	blpop = {
		"arity": -3,
		"flags": [
			"write",
			"noscript",
			"blocking"
		],
		"keyStart": 1,
		"keyStop": -2,
		"step": 1
	};
	brpop = {
		"arity": -3,
		"flags": [
			"write",
			"noscript",
			"blocking"
		],
		"keyStart": 1,
		"keyStop": -2,
		"step": 1
	};
	brpoplpush = {
		"arity": 4,
		"flags": [
			"write",
			"denyoom",
			"noscript",
			"blocking"
		],
		"keyStart": 1,
		"keyStop": 2,
		"step": 1
	};
	bzmpop = {
		"arity": -5,
		"flags": [
			"write",
			"blocking",
			"movablekeys"
		],
		"keyStart": 0,
		"keyStop": 0,
		"step": 0
	};
	bzpopmax = {
		"arity": -3,
		"flags": [
			"write",
			"noscript",
			"blocking",
			"fast"
		],
		"keyStart": 1,
		"keyStop": -2,
		"step": 1
	};
	bzpopmin = {
		"arity": -3,
		"flags": [
			"write",
			"noscript",
			"blocking",
			"fast"
		],
		"keyStart": 1,
		"keyStop": -2,
		"step": 1
	};
	client = {
		"arity": -2,
		"flags": [],
		"keyStart": 0,
		"keyStop": 0,
		"step": 0
	};
	cluster = {
		"arity": -2,
		"flags": [],
		"keyStart": 0,
		"keyStop": 0,
		"step": 0
	};
	command = {
		"arity": -1,
		"flags": ["loading", "stale"],
		"keyStart": 0,
		"keyStop": 0,
		"step": 0
	};
	config = {
		"arity": -2,
		"flags": [],
		"keyStart": 0,
		"keyStop": 0,
		"step": 0
	};
	copy = {
		"arity": -3,
		"flags": ["write", "denyoom"],
		"keyStart": 1,
		"keyStop": 2,
		"step": 1
	};
	dbsize = {
		"arity": 1,
		"flags": ["readonly", "fast"],
		"keyStart": 0,
		"keyStop": 0,
		"step": 0
	};
	debug = {
		"arity": -2,
		"flags": [
			"admin",
			"noscript",
			"loading",
			"stale"
		],
		"keyStart": 0,
		"keyStop": 0,
		"step": 0
	};
	decr = {
		"arity": 2,
		"flags": [
			"write",
			"denyoom",
			"fast"
		],
		"keyStart": 1,
		"keyStop": 1,
		"step": 1
	};
	decrby = {
		"arity": 3,
		"flags": [
			"write",
			"denyoom",
			"fast"
		],
		"keyStart": 1,
		"keyStop": 1,
		"step": 1
	};
	del = {
		"arity": -2,
		"flags": ["write"],
		"keyStart": 1,
		"keyStop": -1,
		"step": 1
	};
	discard = {
		"arity": 1,
		"flags": [
			"noscript",
			"loading",
			"stale",
			"fast",
			"allow_busy"
		],
		"keyStart": 0,
		"keyStop": 0,
		"step": 0
	};
	dump = {
		"arity": 2,
		"flags": ["readonly"],
		"keyStart": 1,
		"keyStop": 1,
		"step": 1
	};
	echo = {
		"arity": 2,
		"flags": ["fast"],
		"keyStart": 0,
		"keyStop": 0,
		"step": 0
	};
	eval_ro = {
		"arity": -3,
		"flags": [
			"readonly",
			"noscript",
			"stale",
			"skip_monitor",
			"no_mandatory_keys",
			"movablekeys"
		],
		"keyStart": 0,
		"keyStop": 0,
		"step": 0
	};
	evalsha = {
		"arity": -3,
		"flags": [
			"noscript",
			"stale",
			"skip_monitor",
			"no_mandatory_keys",
			"movablekeys"
		],
		"keyStart": 0,
		"keyStop": 0,
		"step": 0
	};
	evalsha_ro = {
		"arity": -3,
		"flags": [
			"readonly",
			"noscript",
			"stale",
			"skip_monitor",
			"no_mandatory_keys",
			"movablekeys"
		],
		"keyStart": 0,
		"keyStop": 0,
		"step": 0
	};
	exec = {
		"arity": 1,
		"flags": [
			"noscript",
			"loading",
			"stale",
			"skip_slowlog"
		],
		"keyStart": 0,
		"keyStop": 0,
		"step": 0
	};
	exists$1 = {
		"arity": -2,
		"flags": ["readonly", "fast"],
		"keyStart": 1,
		"keyStop": -1,
		"step": 1
	};
	expire = {
		"arity": -3,
		"flags": ["write", "fast"],
		"keyStart": 1,
		"keyStop": 1,
		"step": 1
	};
	expireat = {
		"arity": -3,
		"flags": ["write", "fast"],
		"keyStart": 1,
		"keyStop": 1,
		"step": 1
	};
	expiretime = {
		"arity": 2,
		"flags": ["readonly", "fast"],
		"keyStart": 1,
		"keyStop": 1,
		"step": 1
	};
	failover = {
		"arity": -1,
		"flags": [
			"admin",
			"noscript",
			"stale"
		],
		"keyStart": 0,
		"keyStop": 0,
		"step": 0
	};
	fcall = {
		"arity": -3,
		"flags": [
			"noscript",
			"stale",
			"skip_monitor",
			"no_mandatory_keys",
			"movablekeys"
		],
		"keyStart": 0,
		"keyStop": 0,
		"step": 0
	};
	fcall_ro = {
		"arity": -3,
		"flags": [
			"readonly",
			"noscript",
			"stale",
			"skip_monitor",
			"no_mandatory_keys",
			"movablekeys"
		],
		"keyStart": 0,
		"keyStop": 0,
		"step": 0
	};
	flushall = {
		"arity": -1,
		"flags": ["write"],
		"keyStart": 0,
		"keyStop": 0,
		"step": 0
	};
	flushdb = {
		"arity": -1,
		"flags": ["write"],
		"keyStart": 0,
		"keyStop": 0,
		"step": 0
	};
	geoadd = {
		"arity": -5,
		"flags": ["write", "denyoom"],
		"keyStart": 1,
		"keyStop": 1,
		"step": 1
	};
	geodist = {
		"arity": -4,
		"flags": ["readonly"],
		"keyStart": 1,
		"keyStop": 1,
		"step": 1
	};
	geohash = {
		"arity": -2,
		"flags": ["readonly"],
		"keyStart": 1,
		"keyStop": 1,
		"step": 1
	};
	geopos = {
		"arity": -2,
		"flags": ["readonly"],
		"keyStart": 1,
		"keyStop": 1,
		"step": 1
	};
	georadius = {
		"arity": -6,
		"flags": [
			"write",
			"denyoom",
			"movablekeys"
		],
		"keyStart": 1,
		"keyStop": 1,
		"step": 1
	};
	georadius_ro = {
		"arity": -6,
		"flags": ["readonly"],
		"keyStart": 1,
		"keyStop": 1,
		"step": 1
	};
	georadiusbymember = {
		"arity": -5,
		"flags": [
			"write",
			"denyoom",
			"movablekeys"
		],
		"keyStart": 1,
		"keyStop": 1,
		"step": 1
	};
	georadiusbymember_ro = {
		"arity": -5,
		"flags": ["readonly"],
		"keyStart": 1,
		"keyStop": 1,
		"step": 1
	};
	geosearch = {
		"arity": -7,
		"flags": ["readonly"],
		"keyStart": 1,
		"keyStop": 1,
		"step": 1
	};
	geosearchstore = {
		"arity": -8,
		"flags": ["write", "denyoom"],
		"keyStart": 1,
		"keyStop": 2,
		"step": 1
	};
	get = {
		"arity": 2,
		"flags": ["readonly", "fast"],
		"keyStart": 1,
		"keyStop": 1,
		"step": 1
	};
	getbit = {
		"arity": 3,
		"flags": ["readonly", "fast"],
		"keyStart": 1,
		"keyStop": 1,
		"step": 1
	};
	getdel = {
		"arity": 2,
		"flags": ["write", "fast"],
		"keyStart": 1,
		"keyStop": 1,
		"step": 1
	};
	getex = {
		"arity": -2,
		"flags": ["write", "fast"],
		"keyStart": 1,
		"keyStop": 1,
		"step": 1
	};
	getrange = {
		"arity": 4,
		"flags": ["readonly"],
		"keyStart": 1,
		"keyStop": 1,
		"step": 1
	};
	getset = {
		"arity": 3,
		"flags": [
			"write",
			"denyoom",
			"fast"
		],
		"keyStart": 1,
		"keyStop": 1,
		"step": 1
	};
	hdel = {
		"arity": -3,
		"flags": ["write", "fast"],
		"keyStart": 1,
		"keyStop": 1,
		"step": 1
	};
	hello = {
		"arity": -1,
		"flags": [
			"noscript",
			"loading",
			"stale",
			"fast",
			"no_auth",
			"allow_busy"
		],
		"keyStart": 0,
		"keyStop": 0,
		"step": 0
	};
	hexists = {
		"arity": 3,
		"flags": ["readonly", "fast"],
		"keyStart": 1,
		"keyStop": 1,
		"step": 1
	};
	hexpire = {
		"arity": -6,
		"flags": ["write", "fast"],
		"keyStart": 1,
		"keyStop": 1,
		"step": 1
	};
	hexpireat = {
		"arity": -6,
		"flags": ["write", "fast"],
		"keyStart": 1,
		"keyStop": 1,
		"step": 1
	};
	hexpiretime = {
		"arity": -5,
		"flags": ["readonly", "fast"],
		"keyStart": 1,
		"keyStop": 1,
		"step": 1
	};
	hget = {
		"arity": 3,
		"flags": ["readonly", "fast"],
		"keyStart": 1,
		"keyStop": 1,
		"step": 1
	};
	hgetall = {
		"arity": 2,
		"flags": ["readonly"],
		"keyStart": 1,
		"keyStop": 1,
		"step": 1
	};
	hgetdel = {
		"arity": -5,
		"flags": ["write", "fast"],
		"keyStart": 1,
		"keyStop": 1,
		"step": 1
	};
	hgetex = {
		"arity": -5,
		"flags": ["write", "fast"],
		"keyStart": 1,
		"keyStop": 1,
		"step": 1
	};
	hincrby = {
		"arity": 4,
		"flags": [
			"write",
			"denyoom",
			"fast"
		],
		"keyStart": 1,
		"keyStop": 1,
		"step": 1
	};
	hincrbyfloat = {
		"arity": 4,
		"flags": [
			"write",
			"denyoom",
			"fast"
		],
		"keyStart": 1,
		"keyStop": 1,
		"step": 1
	};
	hkeys = {
		"arity": 2,
		"flags": ["readonly"],
		"keyStart": 1,
		"keyStop": 1,
		"step": 1
	};
	hlen = {
		"arity": 2,
		"flags": ["readonly", "fast"],
		"keyStart": 1,
		"keyStop": 1,
		"step": 1
	};
	hmget = {
		"arity": -3,
		"flags": ["readonly", "fast"],
		"keyStart": 1,
		"keyStop": 1,
		"step": 1
	};
	hmset = {
		"arity": -4,
		"flags": [
			"write",
			"denyoom",
			"fast"
		],
		"keyStart": 1,
		"keyStop": 1,
		"step": 1
	};
	hpersist = {
		"arity": -5,
		"flags": ["write", "fast"],
		"keyStart": 1,
		"keyStop": 1,
		"step": 1
	};
	hpexpire = {
		"arity": -6,
		"flags": ["write", "fast"],
		"keyStart": 1,
		"keyStop": 1,
		"step": 1
	};
	hpexpireat = {
		"arity": -6,
		"flags": ["write", "fast"],
		"keyStart": 1,
		"keyStop": 1,
		"step": 1
	};
	hpexpiretime = {
		"arity": -5,
		"flags": ["readonly", "fast"],
		"keyStart": 1,
		"keyStop": 1,
		"step": 1
	};
	hpttl = {
		"arity": -5,
		"flags": ["readonly", "fast"],
		"keyStart": 1,
		"keyStop": 1,
		"step": 1
	};
	hrandfield = {
		"arity": -2,
		"flags": ["readonly"],
		"keyStart": 1,
		"keyStop": 1,
		"step": 1
	};
	hscan = {
		"arity": -3,
		"flags": ["readonly"],
		"keyStart": 1,
		"keyStop": 1,
		"step": 1
	};
	hset = {
		"arity": -4,
		"flags": [
			"write",
			"denyoom",
			"fast"
		],
		"keyStart": 1,
		"keyStop": 1,
		"step": 1
	};
	hsetex = {
		"arity": -6,
		"flags": [
			"write",
			"denyoom",
			"fast"
		],
		"keyStart": 1,
		"keyStop": 1,
		"step": 1
	};
	hsetnx = {
		"arity": 4,
		"flags": [
			"write",
			"denyoom",
			"fast"
		],
		"keyStart": 1,
		"keyStop": 1,
		"step": 1
	};
	hstrlen = {
		"arity": 3,
		"flags": ["readonly", "fast"],
		"keyStart": 1,
		"keyStop": 1,
		"step": 1
	};
	httl = {
		"arity": -5,
		"flags": ["readonly", "fast"],
		"keyStart": 1,
		"keyStop": 1,
		"step": 1
	};
	hvals = {
		"arity": 2,
		"flags": ["readonly"],
		"keyStart": 1,
		"keyStop": 1,
		"step": 1
	};
	incr = {
		"arity": 2,
		"flags": [
			"write",
			"denyoom",
			"fast"
		],
		"keyStart": 1,
		"keyStop": 1,
		"step": 1
	};
	incrby = {
		"arity": 3,
		"flags": [
			"write",
			"denyoom",
			"fast"
		],
		"keyStart": 1,
		"keyStop": 1,
		"step": 1
	};
	incrbyfloat = {
		"arity": 3,
		"flags": [
			"write",
			"denyoom",
			"fast"
		],
		"keyStart": 1,
		"keyStop": 1,
		"step": 1
	};
	increx = {
		"arity": -2,
		"flags": [
			"write",
			"denyoom",
			"fast"
		],
		"keyStart": 1,
		"keyStop": 1,
		"step": 1
	};
	info = {
		"arity": -1,
		"flags": ["loading", "stale"],
		"keyStart": 0,
		"keyStop": 0,
		"step": 0
	};
	keys = {
		"arity": 2,
		"flags": ["readonly"],
		"keyStart": 0,
		"keyStop": 0,
		"step": 0
	};
	lastsave = {
		"arity": 1,
		"flags": [
			"loading",
			"stale",
			"fast"
		],
		"keyStart": 0,
		"keyStop": 0,
		"step": 0
	};
	latency = {
		"arity": -2,
		"flags": [],
		"keyStart": 0,
		"keyStop": 0,
		"step": 0
	};
	lcs = {
		"arity": -3,
		"flags": ["readonly"],
		"keyStart": 1,
		"keyStop": 2,
		"step": 1
	};
	lindex = {
		"arity": 3,
		"flags": ["readonly"],
		"keyStart": 1,
		"keyStop": 1,
		"step": 1
	};
	linsert = {
		"arity": 5,
		"flags": ["write", "denyoom"],
		"keyStart": 1,
		"keyStop": 1,
		"step": 1
	};
	llen = {
		"arity": 2,
		"flags": ["readonly", "fast"],
		"keyStart": 1,
		"keyStop": 1,
		"step": 1
	};
	lmove = {
		"arity": 5,
		"flags": ["write", "denyoom"],
		"keyStart": 1,
		"keyStop": 2,
		"step": 1
	};
	lmpop = {
		"arity": -4,
		"flags": ["write", "movablekeys"],
		"keyStart": 0,
		"keyStop": 0,
		"step": 0
	};
	lolwut = {
		"arity": -1,
		"flags": ["readonly", "fast"],
		"keyStart": 0,
		"keyStop": 0,
		"step": 0
	};
	lpop = {
		"arity": -2,
		"flags": ["write", "fast"],
		"keyStart": 1,
		"keyStop": 1,
		"step": 1
	};
	lpos = {
		"arity": -3,
		"flags": ["readonly"],
		"keyStart": 1,
		"keyStop": 1,
		"step": 1
	};
	lpush = {
		"arity": -3,
		"flags": [
			"write",
			"denyoom",
			"fast"
		],
		"keyStart": 1,
		"keyStop": 1,
		"step": 1
	};
	lpushx = {
		"arity": -3,
		"flags": [
			"write",
			"denyoom",
			"fast"
		],
		"keyStart": 1,
		"keyStop": 1,
		"step": 1
	};
	lrange = {
		"arity": 4,
		"flags": ["readonly"],
		"keyStart": 1,
		"keyStop": 1,
		"step": 1
	};
	lrem = {
		"arity": 4,
		"flags": ["write"],
		"keyStart": 1,
		"keyStop": 1,
		"step": 1
	};
	lset = {
		"arity": 4,
		"flags": ["write", "denyoom"],
		"keyStart": 1,
		"keyStop": 1,
		"step": 1
	};
	ltrim = {
		"arity": 4,
		"flags": ["write"],
		"keyStart": 1,
		"keyStop": 1,
		"step": 1
	};
	memory = {
		"arity": -2,
		"flags": [],
		"keyStart": 0,
		"keyStop": 0,
		"step": 0
	};
	mget = {
		"arity": -2,
		"flags": ["readonly", "fast"],
		"keyStart": 1,
		"keyStop": -1,
		"step": 1
	};
	migrate = {
		"arity": -6,
		"flags": ["write", "movablekeys"],
		"keyStart": 3,
		"keyStop": 3,
		"step": 1
	};
	module$1 = {
		"arity": -2,
		"flags": [],
		"keyStart": 0,
		"keyStop": 0,
		"step": 0
	};
	monitor = {
		"arity": 1,
		"flags": [
			"admin",
			"noscript",
			"loading",
			"stale"
		],
		"keyStart": 0,
		"keyStop": 0,
		"step": 0
	};
	move = {
		"arity": 3,
		"flags": ["write", "fast"],
		"keyStart": 1,
		"keyStop": 1,
		"step": 1
	};
	mset = {
		"arity": -3,
		"flags": ["write", "denyoom"],
		"keyStart": 1,
		"keyStop": -1,
		"step": 2
	};
	msetex = {
		"arity": -4,
		"flags": [
			"write",
			"denyoom",
			"movablekeys"
		],
		"keyStart": 0,
		"keyStop": 0,
		"step": 0
	};
	msetnx = {
		"arity": -3,
		"flags": ["write", "denyoom"],
		"keyStart": 1,
		"keyStop": -1,
		"step": 2
	};
	multi = {
		"arity": 1,
		"flags": [
			"noscript",
			"loading",
			"stale",
			"fast",
			"allow_busy"
		],
		"keyStart": 0,
		"keyStop": 0,
		"step": 0
	};
	object = {
		"arity": -2,
		"flags": [],
		"keyStart": 0,
		"keyStop": 0,
		"step": 0
	};
	persist = {
		"arity": 2,
		"flags": ["write", "fast"],
		"keyStart": 1,
		"keyStop": 1,
		"step": 1
	};
	pexpire = {
		"arity": -3,
		"flags": ["write", "fast"],
		"keyStart": 1,
		"keyStop": 1,
		"step": 1
	};
	pexpireat = {
		"arity": -3,
		"flags": ["write", "fast"],
		"keyStart": 1,
		"keyStop": 1,
		"step": 1
	};
	pexpiretime = {
		"arity": 2,
		"flags": ["readonly", "fast"],
		"keyStart": 1,
		"keyStop": 1,
		"step": 1
	};
	pfadd = {
		"arity": -2,
		"flags": [
			"write",
			"denyoom",
			"fast"
		],
		"keyStart": 1,
		"keyStop": 1,
		"step": 1
	};
	pfcount = {
		"arity": -2,
		"flags": ["readonly"],
		"keyStart": 1,
		"keyStop": -1,
		"step": 1
	};
	pfdebug = {
		"arity": 3,
		"flags": [
			"write",
			"denyoom",
			"admin"
		],
		"keyStart": 2,
		"keyStop": 2,
		"step": 1
	};
	pfmerge = {
		"arity": -2,
		"flags": ["write", "denyoom"],
		"keyStart": 1,
		"keyStop": -1,
		"step": 1
	};
	pfselftest = {
		"arity": 1,
		"flags": ["admin"],
		"keyStart": 0,
		"keyStop": 0,
		"step": 0
	};
	ping = {
		"arity": -1,
		"flags": ["fast"],
		"keyStart": 0,
		"keyStop": 0,
		"step": 0
	};
	psetex = {
		"arity": 4,
		"flags": ["write", "denyoom"],
		"keyStart": 1,
		"keyStop": 1,
		"step": 1
	};
	psubscribe = {
		"arity": -2,
		"flags": [
			"pubsub",
			"noscript",
			"loading",
			"stale"
		],
		"keyStart": 0,
		"keyStop": 0,
		"step": 0
	};
	psync = {
		"arity": -3,
		"flags": [
			"admin",
			"noscript",
			"no_async_loading",
			"no_multi"
		],
		"keyStart": 0,
		"keyStop": 0,
		"step": 0
	};
	pttl = {
		"arity": 2,
		"flags": ["readonly", "fast"],
		"keyStart": 1,
		"keyStop": 1,
		"step": 1
	};
	publish = {
		"arity": 3,
		"flags": [
			"pubsub",
			"loading",
			"stale",
			"fast"
		],
		"keyStart": 0,
		"keyStop": 0,
		"step": 0
	};
	pubsub = {
		"arity": -2,
		"flags": [],
		"keyStart": 0,
		"keyStop": 0,
		"step": 0
	};
	punsubscribe = {
		"arity": -1,
		"flags": [
			"pubsub",
			"noscript",
			"loading",
			"stale"
		],
		"keyStart": 0,
		"keyStop": 0,
		"step": 0
	};
	quit = {
		"arity": -1,
		"flags": [
			"noscript",
			"loading",
			"stale",
			"fast",
			"no_auth",
			"allow_busy"
		],
		"keyStart": 0,
		"keyStop": 0,
		"step": 0
	};
	randomkey = {
		"arity": 1,
		"flags": ["readonly"],
		"keyStart": 0,
		"keyStop": 0,
		"step": 0
	};
	readonly = {
		"arity": 1,
		"flags": [
			"loading",
			"stale",
			"fast"
		],
		"keyStart": 0,
		"keyStop": 0,
		"step": 0
	};
	readwrite = {
		"arity": 1,
		"flags": [
			"loading",
			"stale",
			"fast"
		],
		"keyStart": 0,
		"keyStop": 0,
		"step": 0
	};
	rename$2 = {
		"arity": 3,
		"flags": ["write"],
		"keyStart": 1,
		"keyStop": 2,
		"step": 1
	};
	renamenx = {
		"arity": 3,
		"flags": ["write", "fast"],
		"keyStart": 1,
		"keyStop": 2,
		"step": 1
	};
	replconf = {
		"arity": -1,
		"flags": [
			"admin",
			"noscript",
			"loading",
			"stale",
			"allow_busy"
		],
		"keyStart": 0,
		"keyStop": 0,
		"step": 0
	};
	replicaof = {
		"arity": 3,
		"flags": [
			"admin",
			"noscript",
			"stale",
			"no_async_loading"
		],
		"keyStart": 0,
		"keyStop": 0,
		"step": 0
	};
	reset = {
		"arity": 1,
		"flags": [
			"noscript",
			"loading",
			"stale",
			"fast",
			"no_auth",
			"allow_busy"
		],
		"keyStart": 0,
		"keyStop": 0,
		"step": 0
	};
	restore = {
		"arity": -4,
		"flags": ["write", "denyoom"],
		"keyStart": 1,
		"keyStop": 1,
		"step": 1
	};
	role = {
		"arity": 1,
		"flags": [
			"noscript",
			"loading",
			"stale",
			"fast"
		],
		"keyStart": 0,
		"keyStop": 0,
		"step": 0
	};
	rpop = {
		"arity": -2,
		"flags": ["write", "fast"],
		"keyStart": 1,
		"keyStop": 1,
		"step": 1
	};
	rpoplpush = {
		"arity": 3,
		"flags": ["write", "denyoom"],
		"keyStart": 1,
		"keyStop": 2,
		"step": 1
	};
	rpush = {
		"arity": -3,
		"flags": [
			"write",
			"denyoom",
			"fast"
		],
		"keyStart": 1,
		"keyStop": 1,
		"step": 1
	};
	rpushx = {
		"arity": -3,
		"flags": [
			"write",
			"denyoom",
			"fast"
		],
		"keyStart": 1,
		"keyStop": 1,
		"step": 1
	};
	sadd = {
		"arity": -3,
		"flags": [
			"write",
			"denyoom",
			"fast"
		],
		"keyStart": 1,
		"keyStop": 1,
		"step": 1
	};
	save = {
		"arity": 1,
		"flags": [
			"admin",
			"noscript",
			"no_async_loading",
			"no_multi"
		],
		"keyStart": 0,
		"keyStop": 0,
		"step": 0
	};
	scan = {
		"arity": -2,
		"flags": ["readonly"],
		"keyStart": 0,
		"keyStop": 0,
		"step": 0
	};
	scard = {
		"arity": 2,
		"flags": ["readonly", "fast"],
		"keyStart": 1,
		"keyStop": 1,
		"step": 1
	};
	script = {
		"arity": -2,
		"flags": [],
		"keyStart": 0,
		"keyStop": 0,
		"step": 0
	};
	sdiff = {
		"arity": -2,
		"flags": ["readonly"],
		"keyStart": 1,
		"keyStop": -1,
		"step": 1
	};
	sdiffstore = {
		"arity": -3,
		"flags": ["write", "denyoom"],
		"keyStart": 1,
		"keyStop": -1,
		"step": 1
	};
	select = {
		"arity": 2,
		"flags": [
			"loading",
			"stale",
			"fast"
		],
		"keyStart": 0,
		"keyStop": 0,
		"step": 0
	};
	set = {
		"arity": -3,
		"flags": ["write", "denyoom"],
		"keyStart": 1,
		"keyStop": 1,
		"step": 1
	};
	setbit = {
		"arity": 4,
		"flags": ["write", "denyoom"],
		"keyStart": 1,
		"keyStop": 1,
		"step": 1
	};
	setex = {
		"arity": 4,
		"flags": ["write", "denyoom"],
		"keyStart": 1,
		"keyStop": 1,
		"step": 1
	};
	setnx = {
		"arity": 3,
		"flags": [
			"write",
			"denyoom",
			"fast"
		],
		"keyStart": 1,
		"keyStop": 1,
		"step": 1
	};
	setrange = {
		"arity": 4,
		"flags": ["write", "denyoom"],
		"keyStart": 1,
		"keyStop": 1,
		"step": 1
	};
	shutdown = {
		"arity": -1,
		"flags": [
			"admin",
			"noscript",
			"loading",
			"stale",
			"no_multi",
			"allow_busy"
		],
		"keyStart": 0,
		"keyStop": 0,
		"step": 0
	};
	sinter = {
		"arity": -2,
		"flags": ["readonly"],
		"keyStart": 1,
		"keyStop": -1,
		"step": 1
	};
	sintercard = {
		"arity": -3,
		"flags": ["readonly", "movablekeys"],
		"keyStart": 0,
		"keyStop": 0,
		"step": 0
	};
	sinterstore = {
		"arity": -3,
		"flags": ["write", "denyoom"],
		"keyStart": 1,
		"keyStop": -1,
		"step": 1
	};
	sismember = {
		"arity": 3,
		"flags": ["readonly", "fast"],
		"keyStart": 1,
		"keyStop": 1,
		"step": 1
	};
	slaveof = {
		"arity": 3,
		"flags": [
			"admin",
			"noscript",
			"stale",
			"no_async_loading"
		],
		"keyStart": 0,
		"keyStop": 0,
		"step": 0
	};
	slowlog = {
		"arity": -2,
		"flags": [],
		"keyStart": 0,
		"keyStop": 0,
		"step": 0
	};
	smembers = {
		"arity": 2,
		"flags": ["readonly"],
		"keyStart": 1,
		"keyStop": 1,
		"step": 1
	};
	smismember = {
		"arity": -3,
		"flags": ["readonly", "fast"],
		"keyStart": 1,
		"keyStop": 1,
		"step": 1
	};
	smove = {
		"arity": 4,
		"flags": ["write", "fast"],
		"keyStart": 1,
		"keyStop": 2,
		"step": 1
	};
	sort = {
		"arity": -2,
		"flags": [
			"write",
			"denyoom",
			"movablekeys"
		],
		"keyStart": 1,
		"keyStop": 1,
		"step": 1
	};
	sort_ro = {
		"arity": -2,
		"flags": ["readonly", "movablekeys"],
		"keyStart": 1,
		"keyStop": 1,
		"step": 1
	};
	spop = {
		"arity": -2,
		"flags": ["write", "fast"],
		"keyStart": 1,
		"keyStop": 1,
		"step": 1
	};
	spublish = {
		"arity": 3,
		"flags": [
			"pubsub",
			"loading",
			"stale",
			"fast"
		],
		"keyStart": 1,
		"keyStop": 1,
		"step": 1
	};
	srandmember = {
		"arity": -2,
		"flags": ["readonly"],
		"keyStart": 1,
		"keyStop": 1,
		"step": 1
	};
	srem = {
		"arity": -3,
		"flags": ["write", "fast"],
		"keyStart": 1,
		"keyStop": 1,
		"step": 1
	};
	sscan = {
		"arity": -3,
		"flags": ["readonly"],
		"keyStart": 1,
		"keyStop": 1,
		"step": 1
	};
	ssubscribe = {
		"arity": -2,
		"flags": [
			"pubsub",
			"noscript",
			"loading",
			"stale"
		],
		"keyStart": 1,
		"keyStop": -1,
		"step": 1
	};
	strlen = {
		"arity": 2,
		"flags": ["readonly", "fast"],
		"keyStart": 1,
		"keyStop": 1,
		"step": 1
	};
	subscribe = {
		"arity": -2,
		"flags": [
			"pubsub",
			"noscript",
			"loading",
			"stale"
		],
		"keyStart": 0,
		"keyStop": 0,
		"step": 0
	};
	substr = {
		"arity": 4,
		"flags": ["readonly"],
		"keyStart": 1,
		"keyStop": 1,
		"step": 1
	};
	sunion = {
		"arity": -2,
		"flags": ["readonly"],
		"keyStart": 1,
		"keyStop": -1,
		"step": 1
	};
	sunionstore = {
		"arity": -3,
		"flags": ["write", "denyoom"],
		"keyStart": 1,
		"keyStop": -1,
		"step": 1
	};
	sunsubscribe = {
		"arity": -1,
		"flags": [
			"pubsub",
			"noscript",
			"loading",
			"stale"
		],
		"keyStart": 1,
		"keyStop": -1,
		"step": 1
	};
	swapdb = {
		"arity": 3,
		"flags": ["write", "fast"],
		"keyStart": 0,
		"keyStop": 0,
		"step": 0
	};
	sync = {
		"arity": 1,
		"flags": [
			"admin",
			"noscript",
			"no_async_loading",
			"no_multi"
		],
		"keyStart": 0,
		"keyStop": 0,
		"step": 0
	};
	time = {
		"arity": 1,
		"flags": [
			"loading",
			"stale",
			"fast"
		],
		"keyStart": 0,
		"keyStop": 0,
		"step": 0
	};
	touch = {
		"arity": -2,
		"flags": ["readonly", "fast"],
		"keyStart": 1,
		"keyStop": -1,
		"step": 1
	};
	ttl = {
		"arity": 2,
		"flags": ["readonly", "fast"],
		"keyStart": 1,
		"keyStop": 1,
		"step": 1
	};
	type = {
		"arity": 2,
		"flags": ["readonly", "fast"],
		"keyStart": 1,
		"keyStop": 1,
		"step": 1
	};
	unlink$2 = {
		"arity": -2,
		"flags": ["write", "fast"],
		"keyStart": 1,
		"keyStop": -1,
		"step": 1
	};
	unsubscribe = {
		"arity": -1,
		"flags": [
			"pubsub",
			"noscript",
			"loading",
			"stale"
		],
		"keyStart": 0,
		"keyStop": 0,
		"step": 0
	};
	unwatch = {
		"arity": 1,
		"flags": [
			"noscript",
			"loading",
			"stale",
			"fast",
			"allow_busy"
		],
		"keyStart": 0,
		"keyStop": 0,
		"step": 0
	};
	wait = {
		"arity": 3,
		"flags": ["noscript"],
		"keyStart": 0,
		"keyStop": 0,
		"step": 0
	};
	watch$2 = {
		"arity": -2,
		"flags": [
			"noscript",
			"loading",
			"stale",
			"fast",
			"allow_busy"
		],
		"keyStart": 1,
		"keyStop": -1,
		"step": 1
	};
	xack = {
		"arity": -4,
		"flags": ["write", "fast"],
		"keyStart": 1,
		"keyStop": 1,
		"step": 1
	};
	xadd = {
		"arity": -5,
		"flags": [
			"write",
			"denyoom",
			"fast"
		],
		"keyStart": 1,
		"keyStop": 1,
		"step": 1
	};
	xautoclaim = {
		"arity": -6,
		"flags": ["write", "fast"],
		"keyStart": 1,
		"keyStop": 1,
		"step": 1
	};
	xclaim = {
		"arity": -6,
		"flags": ["write", "fast"],
		"keyStart": 1,
		"keyStop": 1,
		"step": 1
	};
	xdel = {
		"arity": -3,
		"flags": ["write", "fast"],
		"keyStart": 1,
		"keyStop": 1,
		"step": 1
	};
	xdelex = {
		"arity": -5,
		"flags": ["write", "fast"],
		"keyStart": 1,
		"keyStop": 1,
		"step": 1
	};
	xgroup = {
		"arity": -2,
		"flags": [],
		"keyStart": 0,
		"keyStop": 0,
		"step": 0
	};
	xinfo = {
		"arity": -2,
		"flags": [],
		"keyStart": 0,
		"keyStop": 0,
		"step": 0
	};
	xlen = {
		"arity": 2,
		"flags": ["readonly", "fast"],
		"keyStart": 1,
		"keyStop": 1,
		"step": 1
	};
	xnack = {
		"arity": -7,
		"flags": ["write", "fast"],
		"keyStart": 1,
		"keyStop": 1,
		"step": 1
	};
	xpending = {
		"arity": -3,
		"flags": ["readonly"],
		"keyStart": 1,
		"keyStop": 1,
		"step": 1
	};
	xrange = {
		"arity": -4,
		"flags": ["readonly"],
		"keyStart": 1,
		"keyStop": 1,
		"step": 1
	};
	xread = {
		"arity": -4,
		"flags": [
			"readonly",
			"blocking",
			"movablekeys"
		],
		"keyStart": 0,
		"keyStop": 0,
		"step": 0
	};
	xreadgroup = {
		"arity": -7,
		"flags": [
			"write",
			"blocking",
			"movablekeys"
		],
		"keyStart": 0,
		"keyStop": 0,
		"step": 0
	};
	xrevrange = {
		"arity": -4,
		"flags": ["readonly"],
		"keyStart": 1,
		"keyStop": 1,
		"step": 1
	};
	xsetid = {
		"arity": -3,
		"flags": [
			"write",
			"denyoom",
			"fast"
		],
		"keyStart": 1,
		"keyStop": 1,
		"step": 1
	};
	xtrim = {
		"arity": -4,
		"flags": ["write"],
		"keyStart": 1,
		"keyStop": 1,
		"step": 1
	};
	zadd = {
		"arity": -4,
		"flags": [
			"write",
			"denyoom",
			"fast"
		],
		"keyStart": 1,
		"keyStop": 1,
		"step": 1
	};
	zcard = {
		"arity": 2,
		"flags": ["readonly", "fast"],
		"keyStart": 1,
		"keyStop": 1,
		"step": 1
	};
	zcount = {
		"arity": 4,
		"flags": ["readonly", "fast"],
		"keyStart": 1,
		"keyStop": 1,
		"step": 1
	};
	zdiff = {
		"arity": -3,
		"flags": ["readonly", "movablekeys"],
		"keyStart": 0,
		"keyStop": 0,
		"step": 0
	};
	zdiffstore = {
		"arity": -4,
		"flags": [
			"write",
			"denyoom",
			"movablekeys"
		],
		"keyStart": 1,
		"keyStop": 1,
		"step": 1
	};
	zincrby = {
		"arity": 4,
		"flags": [
			"write",
			"denyoom",
			"fast"
		],
		"keyStart": 1,
		"keyStop": 1,
		"step": 1
	};
	zinter = {
		"arity": -3,
		"flags": ["readonly", "movablekeys"],
		"keyStart": 0,
		"keyStop": 0,
		"step": 0
	};
	zintercard = {
		"arity": -3,
		"flags": ["readonly", "movablekeys"],
		"keyStart": 0,
		"keyStop": 0,
		"step": 0
	};
	zinterstore = {
		"arity": -4,
		"flags": [
			"write",
			"denyoom",
			"movablekeys"
		],
		"keyStart": 1,
		"keyStop": 1,
		"step": 1
	};
	zlexcount = {
		"arity": 4,
		"flags": ["readonly", "fast"],
		"keyStart": 1,
		"keyStop": 1,
		"step": 1
	};
	zmpop = {
		"arity": -4,
		"flags": ["write", "movablekeys"],
		"keyStart": 0,
		"keyStop": 0,
		"step": 0
	};
	zmscore = {
		"arity": -3,
		"flags": ["readonly", "fast"],
		"keyStart": 1,
		"keyStop": 1,
		"step": 1
	};
	zpopmax = {
		"arity": -2,
		"flags": ["write", "fast"],
		"keyStart": 1,
		"keyStop": 1,
		"step": 1
	};
	zpopmin = {
		"arity": -2,
		"flags": ["write", "fast"],
		"keyStart": 1,
		"keyStop": 1,
		"step": 1
	};
	zrandmember = {
		"arity": -2,
		"flags": ["readonly"],
		"keyStart": 1,
		"keyStop": 1,
		"step": 1
	};
	zrange = {
		"arity": -4,
		"flags": ["readonly"],
		"keyStart": 1,
		"keyStop": 1,
		"step": 1
	};
	zrangebylex = {
		"arity": -4,
		"flags": ["readonly"],
		"keyStart": 1,
		"keyStop": 1,
		"step": 1
	};
	zrangebyscore = {
		"arity": -4,
		"flags": ["readonly"],
		"keyStart": 1,
		"keyStop": 1,
		"step": 1
	};
	zrangestore = {
		"arity": -5,
		"flags": ["write", "denyoom"],
		"keyStart": 1,
		"keyStop": 2,
		"step": 1
	};
	zrank = {
		"arity": 3,
		"flags": ["readonly", "fast"],
		"keyStart": 1,
		"keyStop": 1,
		"step": 1
	};
	zrem = {
		"arity": -3,
		"flags": ["write", "fast"],
		"keyStart": 1,
		"keyStop": 1,
		"step": 1
	};
	zremrangebylex = {
		"arity": 4,
		"flags": ["write"],
		"keyStart": 1,
		"keyStop": 1,
		"step": 1
	};
	zremrangebyrank = {
		"arity": 4,
		"flags": ["write"],
		"keyStart": 1,
		"keyStop": 1,
		"step": 1
	};
	zremrangebyscore = {
		"arity": 4,
		"flags": ["write"],
		"keyStart": 1,
		"keyStop": 1,
		"step": 1
	};
	zrevrange = {
		"arity": -4,
		"flags": ["readonly"],
		"keyStart": 1,
		"keyStop": 1,
		"step": 1
	};
	zrevrangebylex = {
		"arity": -4,
		"flags": ["readonly"],
		"keyStart": 1,
		"keyStop": 1,
		"step": 1
	};
	zrevrangebyscore = {
		"arity": -4,
		"flags": ["readonly"],
		"keyStart": 1,
		"keyStop": 1,
		"step": 1
	};
	zrevrank = {
		"arity": 3,
		"flags": ["readonly", "fast"],
		"keyStart": 1,
		"keyStop": 1,
		"step": 1
	};
	zscan = {
		"arity": -3,
		"flags": ["readonly"],
		"keyStart": 1,
		"keyStop": 1,
		"step": 1
	};
	zscore = {
		"arity": 3,
		"flags": ["readonly", "fast"],
		"keyStart": 1,
		"keyStop": 1,
		"step": 1
	};
	zunion = {
		"arity": -3,
		"flags": ["readonly", "movablekeys"],
		"keyStart": 0,
		"keyStop": 0,
		"step": 0
	};
	zunionstore = {
		"arity": -4,
		"flags": [
			"write",
			"denyoom",
			"movablekeys"
		],
		"keyStart": 1,
		"keyStop": 1,
		"step": 1
	};
	commands_default = {
		vadd,
		vcard,
		vdim,
		vemb,
		vgetattr,
		vinfo,
		vismember,
		vlinks,
		vrandmember,
		vrange,
		vrem,
		vsetattr,
		vsim,
		acl,
		append,
		arcount,
		ardel,
		ardelrange,
		arget,
		argetrange,
		argrep,
		arinfo,
		arinsert,
		arlastitems,
		arlen,
		armget,
		armset,
		arnext,
		arop,
		arring,
		arscan,
		arseek,
		arset,
		asking,
		auth,
		bgrewriteaof,
		bgsave,
		bitcount,
		bitfield,
		bitfield_ro,
		bitop,
		bitpos,
		blmove,
		blmpop,
		blpop,
		brpop,
		brpoplpush,
		bzmpop,
		bzpopmax,
		bzpopmin,
		client,
		cluster,
		command,
		config,
		copy,
		dbsize,
		debug,
		decr,
		decrby,
		del,
		discard,
		dump,
		echo,
		"eval": {
			"arity": -3,
			"flags": [
				"noscript",
				"stale",
				"skip_monitor",
				"no_mandatory_keys",
				"movablekeys"
			],
			"keyStart": 0,
			"keyStop": 0,
			"step": 0
		},
		eval_ro,
		evalsha,
		evalsha_ro,
		exec,
		exists: exists$1,
		expire,
		expireat,
		expiretime,
		failover,
		fcall,
		fcall_ro,
		flushall,
		flushdb,
		"function": {
			"arity": -2,
			"flags": [],
			"keyStart": 0,
			"keyStop": 0,
			"step": 0
		},
		geoadd,
		geodist,
		geohash,
		geopos,
		georadius,
		georadius_ro,
		georadiusbymember,
		georadiusbymember_ro,
		geosearch,
		geosearchstore,
		get,
		getbit,
		getdel,
		getex,
		getrange,
		getset,
		hdel,
		hello,
		hexists,
		hexpire,
		hexpireat,
		hexpiretime,
		hget,
		hgetall,
		hgetdel,
		hgetex,
		hincrby,
		hincrbyfloat,
		hkeys,
		hlen,
		hmget,
		hmset,
		hpersist,
		hpexpire,
		hpexpireat,
		hpexpiretime,
		hpttl,
		hrandfield,
		hscan,
		hset,
		hsetex,
		hsetnx,
		hstrlen,
		httl,
		hvals,
		incr,
		incrby,
		incrbyfloat,
		increx,
		info,
		keys,
		lastsave,
		latency,
		lcs,
		lindex,
		linsert,
		llen,
		lmove,
		lmpop,
		lolwut,
		lpop,
		lpos,
		lpush,
		lpushx,
		lrange,
		lrem,
		lset,
		ltrim,
		memory,
		mget,
		migrate,
		module: module$1,
		monitor,
		move,
		mset,
		msetex,
		msetnx,
		multi,
		object,
		persist,
		pexpire,
		pexpireat,
		pexpiretime,
		pfadd,
		pfcount,
		pfdebug,
		pfmerge,
		pfselftest,
		ping,
		psetex,
		psubscribe,
		psync,
		pttl,
		publish,
		pubsub,
		punsubscribe,
		quit,
		randomkey,
		readonly,
		readwrite,
		rename: rename$2,
		renamenx,
		replconf,
		replicaof,
		reset,
		restore,
		"restore-asking": {
			"arity": -4,
			"flags": [
				"write",
				"denyoom",
				"asking"
			],
			"keyStart": 1,
			"keyStop": 1,
			"step": 1
		},
		role,
		rpop,
		rpoplpush,
		rpush,
		rpushx,
		sadd,
		save,
		scan,
		scard,
		script,
		sdiff,
		sdiffstore,
		select,
		set,
		setbit,
		setex,
		setnx,
		setrange,
		shutdown,
		sinter,
		sintercard,
		sinterstore,
		sismember,
		slaveof,
		slowlog,
		smembers,
		smismember,
		smove,
		sort,
		sort_ro,
		spop,
		spublish,
		srandmember,
		srem,
		sscan,
		ssubscribe,
		strlen,
		subscribe,
		substr,
		sunion,
		sunionstore,
		sunsubscribe,
		swapdb,
		sync,
		time,
		touch,
		ttl,
		type,
		unlink: unlink$2,
		unsubscribe,
		unwatch,
		wait,
		watch: watch$2,
		xack,
		xadd,
		xautoclaim,
		xclaim,
		xdel,
		xdelex,
		xgroup,
		xinfo,
		xlen,
		xnack,
		xpending,
		xrange,
		xread,
		xreadgroup,
		xrevrange,
		xsetid,
		xtrim,
		zadd,
		zcard,
		zcount,
		zdiff,
		zdiffstore,
		zincrby,
		zinter,
		zintercard,
		zinterstore,
		zlexcount,
		zmpop,
		zmscore,
		zpopmax,
		zpopmin,
		zrandmember,
		zrange,
		zrangebylex,
		zrangebyscore,
		zrangestore,
		zrank,
		zrem,
		zremrangebylex,
		zremrangebyrank,
		zremrangebyscore,
		zrevrange,
		zrevrangebylex,
		zrevrangebyscore,
		zrevrank,
		zscan,
		zscore,
		zunion,
		zunionstore
	};
});
// ../../node_modules/.pnpm/@ioredis+commands@1.10.0/node_modules/@ioredis/commands/built/index.js
var require_built$2 = /* @__PURE__ */ __commonJSMin(((exports, module, this$4) => {
	var __importDefault = this$4 && this$4.__importDefault || function(mod) {
		return mod && mod.__esModule ? mod : { "default": mod };
	};
	Object.defineProperty(exports, "__esModule", { value: true });
	exports.getKeyIndexes = exports.hasFlag = exports.exists = exports.list = void 0;
	var commands_json_1 = __importDefault((init_commands(), __toCommonJS(commands_exports).default));
	/**
	* Redis command list
	*
	* All commands are lowercased.
	*/
	exports.list = Object.keys(commands_json_1.default);
	var flags = {};
	exports.list.forEach((commandName) => {
		flags[commandName] = commands_json_1.default[commandName].flags.reduce(function(flags, flag) {
			flags[flag] = true;
			return flags;
		}, {});
	});
	/**
	* Check if the command exists
	*/
	function exists(commandName, options) {
		commandName = (options === null || options === void 0 ? void 0 : options.caseInsensitive) ? String(commandName).toLowerCase() : commandName;
		return Boolean(commands_json_1.default[commandName]);
	}
	exports.exists = exists;
	/**
	* Check if the command has the flag
	*
	* Some of possible flags: readonly, noscript, loading
	*/
	function hasFlag(commandName, flag, options) {
		commandName = (options === null || options === void 0 ? void 0 : options.nameCaseInsensitive) ? String(commandName).toLowerCase() : commandName;
		if (!flags[commandName]) throw new Error("Unknown command " + commandName);
		return Boolean(flags[commandName][flag]);
	}
	exports.hasFlag = hasFlag;
	/**
	* Get indexes of keys in the command arguments
	*
	* @example
	* ```javascript
	* getKeyIndexes('set', ['key', 'value']) // [0]
	* getKeyIndexes('mget', ['key1', 'key2']) // [0, 1]
	* ```
	*/
	function getKeyIndexes(commandName, args, options) {
		commandName = (options === null || options === void 0 ? void 0 : options.nameCaseInsensitive) ? String(commandName).toLowerCase() : commandName;
		const command = commands_json_1.default[commandName];
		if (!command) throw new Error("Unknown command " + commandName);
		if (!Array.isArray(args)) throw new Error("Expect args to be an array");
		const keys = [];
		const parseExternalKey = Boolean(options && options.parseExternalKey);
		const takeDynamicKeys = (args, startIndex) => {
			const keys = [];
			const keyStop = Number(args[startIndex]);
			for (let i = 0; i < keyStop; i++) keys.push(i + startIndex + 1);
			return keys;
		};
		const takeKeyAfterToken = (args, startIndex, token) => {
			for (let i = startIndex; i < args.length - 1; i += 1) if (String(args[i]).toLowerCase() === token.toLowerCase()) return i + 1;
			return null;
		};
		switch (commandName) {
			case "zunionstore":
			case "zinterstore":
			case "zdiffstore":
				keys.push(0, ...takeDynamicKeys(args, 1));
				break;
			case "eval":
			case "evalsha":
			case "eval_ro":
			case "evalsha_ro":
			case "fcall":
			case "fcall_ro":
			case "blmpop":
			case "bzmpop":
				keys.push(...takeDynamicKeys(args, 1));
				break;
			case "sintercard":
			case "lmpop":
			case "zunion":
			case "zinter":
			case "zmpop":
			case "zintercard":
			case "zdiff":
				keys.push(...takeDynamicKeys(args, 0));
				break;
			case "msetex": {
				const numKeys = Number(args[0]);
				for (let i = 0; i < numKeys; i++) keys.push(1 + i * 2);
				break;
			}
			case "georadius": {
				keys.push(0);
				const storeKey = takeKeyAfterToken(args, 5, "STORE");
				if (storeKey) keys.push(storeKey);
				const distKey = takeKeyAfterToken(args, 5, "STOREDIST");
				if (distKey) keys.push(distKey);
				break;
			}
			case "georadiusbymember": {
				keys.push(0);
				const storeKey = takeKeyAfterToken(args, 4, "STORE");
				if (storeKey) keys.push(storeKey);
				const distKey = takeKeyAfterToken(args, 4, "STOREDIST");
				if (distKey) keys.push(distKey);
				break;
			}
			case "sort":
			case "sort_ro":
				keys.push(0);
				for (let i = 1; i < args.length - 1; i++) {
					let arg = args[i];
					if (typeof arg !== "string") continue;
					const directive = arg.toUpperCase();
					if (directive === "GET") {
						i += 1;
						arg = args[i];
						if (arg !== "#") {
							if (parseExternalKey) keys.push([i, getExternalKeyNameLength(arg)]);
							else keys.push(i);
						}
					} else if (directive === "BY") {
						i += 1;
						if (parseExternalKey) keys.push([i, getExternalKeyNameLength(args[i])]);
						else keys.push(i);
					} else if (directive === "STORE") {
						i += 1;
						keys.push(i);
					}
				}
				break;
			case "migrate":
				if (args[2] === "") for (let i = 5; i < args.length - 1; i++) {
					const arg = args[i];
					if (typeof arg === "string" && arg.toUpperCase() === "KEYS") {
						for (let j = i + 1; j < args.length; j++) keys.push(j);
						break;
					}
				}
				else keys.push(2);
				break;
			case "xreadgroup":
			case "xread":
				for (let i = commandName === "xread" ? 0 : 3; i < args.length - 1; i++) if (String(args[i]).toUpperCase() === "STREAMS") {
					for (let j = i + 1; j <= i + (args.length - 1 - i) / 2; j++) keys.push(j);
					break;
				}
				break;
			default: if (command.step > 0) {
				const keyStart = command.keyStart - 1;
				const keyStop = command.keyStop > 0 ? command.keyStop : args.length + command.keyStop + 1;
				for (let i = keyStart; i < keyStop; i += command.step) keys.push(i);
			}
		}
		return keys;
	}
	exports.getKeyIndexes = getKeyIndexes;
	function getExternalKeyNameLength(key) {
		if (typeof key !== "string") key = String(key);
		const hashPos = key.indexOf("->");
		return hashPos === -1 ? key.length : hashPos;
	}
}));
// builtin:esm-external-require-events
var require_builtin_esm_external_require_events = /* @__PURE__ */ __commonJSMin(((exports, module) => {
	module.exports = m$10.default;
}));
// ../../node_modules/.pnpm/standard-as-callback@2.1.0/node_modules/standard-as-callback/built/utils.js
var require_utils$1 = /* @__PURE__ */ __commonJSMin(((exports) => {
	Object.defineProperty(exports, "__esModule", { value: true });
	exports.tryCatch = exports.errorObj = void 0;
	exports.errorObj = { e: {} };
	var tryCatchTarget;
	function tryCatcher(err, val) {
		try {
			const target = tryCatchTarget;
			tryCatchTarget = null;
			return target.apply(this, arguments);
		} catch (e) {
			exports.errorObj.e = e;
			return exports.errorObj;
		}
	}
	function tryCatch(fn) {
		tryCatchTarget = fn;
		return tryCatcher;
	}
	exports.tryCatch = tryCatch;
}));
// ../../node_modules/.pnpm/standard-as-callback@2.1.0/node_modules/standard-as-callback/built/index.js
var require_built$1 = /* @__PURE__ */ __commonJSMin(((exports) => {
	Object.defineProperty(exports, "__esModule", { value: true });
	var utils_1 = require_utils$1();
	function throwLater(e) {
		setTimeout(function() {
			throw e;
		}, 0);
	}
	function asCallback(promise, nodeback, options) {
		if (typeof nodeback === "function") promise.then((val) => {
			let ret;
			if (options !== void 0 && Object(options).spread && Array.isArray(val)) ret = utils_1.tryCatch(nodeback).apply(void 0, [null].concat(val));
			else ret = val === void 0 ? utils_1.tryCatch(nodeback)(null) : utils_1.tryCatch(nodeback)(null, val);
			if (ret === utils_1.errorObj) throwLater(ret.e);
		}, (cause) => {
			if (!cause) {
				const newReason = /* @__PURE__ */ new Error(cause + "");
				Object.assign(newReason, { cause });
				cause = newReason;
			}
			const ret = utils_1.tryCatch(nodeback)(cause);
			if (ret === utils_1.errorObj) throwLater(ret.e);
		});
		return promise;
	}
	exports.default = asCallback;
}));
// builtin:esm-external-require-assert
var require_builtin_esm_external_require_assert = /* @__PURE__ */ __commonJSMin(((exports, module) => {
	module.exports = m$9.default;
}));
// builtin:esm-external-require-util
var require_builtin_esm_external_require_util = /* @__PURE__ */ __commonJSMin(((exports, module) => {
	module.exports = m$8.default;
}));
// ../../node_modules/.pnpm/redis-errors@1.2.0/node_modules/redis-errors/lib/old.js
var require_old = /* @__PURE__ */ __commonJSMin(((exports, module) => {
	var assert = require_builtin_esm_external_require_assert();
	var util = require_builtin_esm_external_require_util();
	function RedisError(message) {
		Object.defineProperty(this, "message", {
			value: message || "",
			configurable: true,
			writable: true
		});
		Error.captureStackTrace(this, this.constructor);
	}
	util.inherits(RedisError, Error);
	Object.defineProperty(RedisError.prototype, "name", {
		value: "RedisError",
		configurable: true,
		writable: true
	});
	function ParserError(message, buffer, offset) {
		assert(buffer);
		assert.strictEqual(typeof offset, "number");
		Object.defineProperty(this, "message", {
			value: message || "",
			configurable: true,
			writable: true
		});
		const tmp = Error.stackTraceLimit;
		Error.stackTraceLimit = 2;
		Error.captureStackTrace(this, this.constructor);
		Error.stackTraceLimit = tmp;
		this.offset = offset;
		this.buffer = buffer;
	}
	util.inherits(ParserError, RedisError);
	Object.defineProperty(ParserError.prototype, "name", {
		value: "ParserError",
		configurable: true,
		writable: true
	});
	function ReplyError(message) {
		Object.defineProperty(this, "message", {
			value: message || "",
			configurable: true,
			writable: true
		});
		const tmp = Error.stackTraceLimit;
		Error.stackTraceLimit = 2;
		Error.captureStackTrace(this, this.constructor);
		Error.stackTraceLimit = tmp;
	}
	util.inherits(ReplyError, RedisError);
	Object.defineProperty(ReplyError.prototype, "name", {
		value: "ReplyError",
		configurable: true,
		writable: true
	});
	function AbortError(message) {
		Object.defineProperty(this, "message", {
			value: message || "",
			configurable: true,
			writable: true
		});
		Error.captureStackTrace(this, this.constructor);
	}
	util.inherits(AbortError, RedisError);
	Object.defineProperty(AbortError.prototype, "name", {
		value: "AbortError",
		configurable: true,
		writable: true
	});
	function InterruptError(message) {
		Object.defineProperty(this, "message", {
			value: message || "",
			configurable: true,
			writable: true
		});
		Error.captureStackTrace(this, this.constructor);
	}
	util.inherits(InterruptError, AbortError);
	Object.defineProperty(InterruptError.prototype, "name", {
		value: "InterruptError",
		configurable: true,
		writable: true
	});
	module.exports = {
		RedisError,
		ParserError,
		ReplyError,
		AbortError,
		InterruptError
	};
}));
// ../../node_modules/.pnpm/redis-errors@1.2.0/node_modules/redis-errors/lib/modern.js
var require_modern = /* @__PURE__ */ __commonJSMin(((exports, module) => {
	var assert = require_builtin_esm_external_require_assert();
	var RedisError = class extends Error {
		get name() {
			return this.constructor.name;
		}
	};
	var ParserError = class extends RedisError {
		constructor(message, buffer, offset) {
			assert(buffer);
			assert.strictEqual(typeof offset, "number");
			const tmp = Error.stackTraceLimit;
			Error.stackTraceLimit = 2;
			super(message);
			Error.stackTraceLimit = tmp;
			this.offset = offset;
			this.buffer = buffer;
		}
		get name() {
			return this.constructor.name;
		}
	};
	var ReplyError = class extends RedisError {
		constructor(message) {
			const tmp = Error.stackTraceLimit;
			Error.stackTraceLimit = 2;
			super(message);
			Error.stackTraceLimit = tmp;
		}
		get name() {
			return this.constructor.name;
		}
	};
	var AbortError = class extends RedisError {
		get name() {
			return this.constructor.name;
		}
	};
	var InterruptError = class extends AbortError {
		get name() {
			return this.constructor.name;
		}
	};
	module.exports = {
		RedisError,
		ParserError,
		ReplyError,
		AbortError,
		InterruptError
	};
}));
// ../../node_modules/.pnpm/redis-errors@1.2.0/node_modules/redis-errors/index.js
var require_redis_errors = /* @__PURE__ */ __commonJSMin(((exports, module) => {
	module.exports = process.version.charCodeAt(1) < 55 && process.version.charCodeAt(2) === 46 ? require_old() : require_modern();
}));
// ../../node_modules/.pnpm/cluster-key-slot@1.1.1/node_modules/cluster-key-slot/lib/index.js
var require_lib = /* @__PURE__ */ __commonJSMin(((exports, module) => {
	var lookup = [
		0,
		4129,
		8258,
		12387,
		16516,
		20645,
		24774,
		28903,
		33032,
		37161,
		41290,
		45419,
		49548,
		53677,
		57806,
		61935,
		4657,
		528,
		12915,
		8786,
		21173,
		17044,
		29431,
		25302,
		37689,
		33560,
		45947,
		41818,
		54205,
		50076,
		62463,
		58334,
		9314,
		13379,
		1056,
		5121,
		25830,
		29895,
		17572,
		21637,
		42346,
		46411,
		34088,
		38153,
		58862,
		62927,
		50604,
		54669,
		13907,
		9842,
		5649,
		1584,
		30423,
		26358,
		22165,
		18100,
		46939,
		42874,
		38681,
		34616,
		63455,
		59390,
		55197,
		51132,
		18628,
		22757,
		26758,
		30887,
		2112,
		6241,
		10242,
		14371,
		51660,
		55789,
		59790,
		63919,
		35144,
		39273,
		43274,
		47403,
		23285,
		19156,
		31415,
		27286,
		6769,
		2640,
		14899,
		10770,
		56317,
		52188,
		64447,
		60318,
		39801,
		35672,
		47931,
		43802,
		27814,
		31879,
		19684,
		23749,
		11298,
		15363,
		3168,
		7233,
		60846,
		64911,
		52716,
		56781,
		44330,
		48395,
		36200,
		40265,
		32407,
		28342,
		24277,
		20212,
		15891,
		11826,
		7761,
		3696,
		65439,
		61374,
		57309,
		53244,
		48923,
		44858,
		40793,
		36728,
		37256,
		33193,
		45514,
		41451,
		53516,
		49453,
		61774,
		57711,
		4224,
		161,
		12482,
		8419,
		20484,
		16421,
		28742,
		24679,
		33721,
		37784,
		41979,
		46042,
		49981,
		54044,
		58239,
		62302,
		689,
		4752,
		8947,
		13010,
		16949,
		21012,
		25207,
		29270,
		46570,
		42443,
		38312,
		34185,
		62830,
		58703,
		54572,
		50445,
		13538,
		9411,
		5280,
		1153,
		29798,
		25671,
		21540,
		17413,
		42971,
		47098,
		34713,
		38840,
		59231,
		63358,
		50973,
		55100,
		9939,
		14066,
		1681,
		5808,
		26199,
		30326,
		17941,
		22068,
		55628,
		51565,
		63758,
		59695,
		39368,
		35305,
		47498,
		43435,
		22596,
		18533,
		30726,
		26663,
		6336,
		2273,
		14466,
		10403,
		52093,
		56156,
		60223,
		64286,
		35833,
		39896,
		43963,
		48026,
		19061,
		23124,
		27191,
		31254,
		2801,
		6864,
		10931,
		14994,
		64814,
		60687,
		56684,
		52557,
		48554,
		44427,
		40424,
		36297,
		31782,
		27655,
		23652,
		19525,
		15522,
		11395,
		7392,
		3265,
		61215,
		65342,
		53085,
		57212,
		44955,
		49082,
		36825,
		40952,
		28183,
		32310,
		20053,
		24180,
		11923,
		16050,
		3793,
		7920
	];
	/**
	* Convert a string to a UTF8 array - faster than via buffer
	* @param str
	* @returns {Array}
	*/
	var toUTF8Array = function toUTF8Array(str) {
		var char;
		var i = 0;
		var p = 0;
		var utf8 = [];
		var len = str.length;
		for (; i < len; i++) {
			char = str.charCodeAt(i);
			if (char < 128) utf8[p++] = char;
			else if (char < 2048) {
				utf8[p++] = char >> 6 | 192;
				utf8[p++] = char & 63 | 128;
			} else if ((char & 64512) === 55296 && i + 1 < str.length && (str.charCodeAt(i + 1) & 64512) === 56320) {
				char = 65536 + ((char & 1023) << 10) + (str.charCodeAt(++i) & 1023);
				utf8[p++] = char >> 18 | 240;
				utf8[p++] = char >> 12 & 63 | 128;
				utf8[p++] = char >> 6 & 63 | 128;
				utf8[p++] = char & 63 | 128;
			} else {
				utf8[p++] = char >> 12 | 224;
				utf8[p++] = char >> 6 & 63 | 128;
				utf8[p++] = char & 63 | 128;
			}
		}
		return utf8;
	};
	/**
	* Convert a string into a redis slot hash.
	* @param str
	* @returns {number}
	*/
	var generate = module.exports = function generate(str) {
		var char;
		var i = 0;
		var start = -1;
		var result = 0;
		var resultHash = 0;
		var utf8 = typeof str === "string" ? toUTF8Array(str) : str;
		var len = utf8.length;
		while (i < len) {
			char = utf8[i++];
			if (start === -1) {
				if (char === 123) start = i;
			} else if (char !== 125) resultHash = lookup[(char ^ resultHash >> 8) & 255] ^ resultHash << 8;
			else if (i - 1 !== start) return resultHash & 16383;
			result = lookup[(char ^ result >> 8) & 255] ^ result << 8;
		}
		return result & 16383;
	};
	/**
	* Convert an array of multiple strings into a redis slot hash.
	* Returns -1 if one of the keys is not for the same slot as the others
	* @param keys
	* @returns {number}
	*/
	module.exports.generateMulti = function generateMulti(keys) {
		var i = 1;
		var len = keys.length;
		var base = generate(keys[0]);
		while (i < len) if (generate(keys[i++]) !== base) return -1;
		return base;
	};
}));
// ../../node_modules/.pnpm/unenv@2.0.0-rc.24/node_modules/unenv/dist/runtime/node/internal/fs/promises.mjs
var access$1, copyFile$1, cp$1, open$1, opendir$1, rename$1, truncate$1, rm$1, rmdir$1, mkdir$1, readdir$1, readlink$1, symlink$1, lstat$1, stat$1, link$1, unlink$1, chmod$1, lchmod$1, lchown$1, chown$1, utimes$1, lutimes$1, realpath$1, mkdtemp$1, writeFile$1, appendFile$1, readFile$1, watch$1, statfs$1, glob$1;
var init_promises$1 = __esmMin(() => {
	access$1 = /* @__PURE__ */ notImplemented("fs.access");
	copyFile$1 = /* @__PURE__ */ notImplemented("fs.copyFile");
	cp$1 = /* @__PURE__ */ notImplemented("fs.cp");
	open$1 = /* @__PURE__ */ notImplemented("fs.open");
	opendir$1 = /* @__PURE__ */ notImplemented("fs.opendir");
	rename$1 = /* @__PURE__ */ notImplemented("fs.rename");
	truncate$1 = /* @__PURE__ */ notImplemented("fs.truncate");
	rm$1 = /* @__PURE__ */ notImplemented("fs.rm");
	rmdir$1 = /* @__PURE__ */ notImplemented("fs.rmdir");
	mkdir$1 = /* @__PURE__ */ notImplemented("fs.mkdir");
	readdir$1 = /* @__PURE__ */ notImplemented("fs.readdir");
	readlink$1 = /* @__PURE__ */ notImplemented("fs.readlink");
	symlink$1 = /* @__PURE__ */ notImplemented("fs.symlink");
	lstat$1 = /* @__PURE__ */ notImplemented("fs.lstat");
	stat$1 = /* @__PURE__ */ notImplemented("fs.stat");
	link$1 = /* @__PURE__ */ notImplemented("fs.link");
	unlink$1 = /* @__PURE__ */ notImplemented("fs.unlink");
	chmod$1 = /* @__PURE__ */ notImplemented("fs.chmod");
	lchmod$1 = /* @__PURE__ */ notImplemented("fs.lchmod");
	lchown$1 = /* @__PURE__ */ notImplemented("fs.lchown");
	chown$1 = /* @__PURE__ */ notImplemented("fs.chown");
	utimes$1 = /* @__PURE__ */ notImplemented("fs.utimes");
	lutimes$1 = /* @__PURE__ */ notImplemented("fs.lutimes");
	realpath$1 = /* @__PURE__ */ notImplemented("fs.realpath");
	mkdtemp$1 = /* @__PURE__ */ notImplemented("fs.mkdtemp");
	writeFile$1 = /* @__PURE__ */ notImplemented("fs.writeFile");
	appendFile$1 = /* @__PURE__ */ notImplemented("fs.appendFile");
	readFile$1 = /* @__PURE__ */ notImplemented("fs.readFile");
	watch$1 = /* @__PURE__ */ notImplemented("fs.watch");
	statfs$1 = /* @__PURE__ */ notImplemented("fs.statfs");
	glob$1 = /* @__PURE__ */ notImplemented("fs.glob");
});
// ../../node_modules/.pnpm/unenv@2.0.0-rc.24/node_modules/unenv/dist/runtime/node/internal/fs/constants.mjs
var constants_exports = /* @__PURE__ */ __exportAll({
	COPYFILE_EXCL: () => 1,
	COPYFILE_FICLONE: () => 2,
	COPYFILE_FICLONE_FORCE: () => 4,
	EXTENSIONLESS_FORMAT_JAVASCRIPT: () => 0,
	EXTENSIONLESS_FORMAT_WASM: () => 1,
	F_OK: () => 0,
	O_APPEND: () => O_APPEND,
	O_CREAT: () => 64,
	O_DIRECT: () => O_DIRECT,
	O_DIRECTORY: () => O_DIRECTORY,
	O_DSYNC: () => O_DSYNC,
	O_EXCL: () => 128,
	O_NOATIME: () => O_NOATIME,
	O_NOCTTY: () => 256,
	O_NOFOLLOW: () => O_NOFOLLOW,
	O_NONBLOCK: () => O_NONBLOCK,
	O_RDONLY: () => 0,
	O_RDWR: () => 2,
	O_SYNC: () => O_SYNC,
	O_TRUNC: () => 512,
	O_WRONLY: () => 1,
	R_OK: () => 4,
	S_IFBLK: () => S_IFBLK,
	S_IFCHR: () => S_IFCHR,
	S_IFDIR: () => S_IFDIR,
	S_IFIFO: () => S_IFIFO,
	S_IFLNK: () => S_IFLNK,
	S_IFMT: () => S_IFMT,
	S_IFREG: () => S_IFREG,
	S_IFSOCK: () => S_IFSOCK,
	S_IRGRP: () => 32,
	S_IROTH: () => 4,
	S_IRUSR: () => 256,
	S_IRWXG: () => 56,
	S_IRWXO: () => 7,
	S_IRWXU: () => 448,
	S_IWGRP: () => 16,
	S_IWOTH: () => 2,
	S_IWUSR: () => 128,
	S_IXGRP: () => 8,
	S_IXOTH: () => 1,
	S_IXUSR: () => 64,
	UV_DIRENT_BLOCK: () => 7,
	UV_DIRENT_CHAR: () => 6,
	UV_DIRENT_DIR: () => 2,
	UV_DIRENT_FIFO: () => 4,
	UV_DIRENT_FILE: () => 1,
	UV_DIRENT_LINK: () => 3,
	UV_DIRENT_SOCKET: () => 5,
	UV_DIRENT_UNKNOWN: () => 0,
	UV_FS_COPYFILE_EXCL: () => 1,
	UV_FS_COPYFILE_FICLONE: () => 2,
	UV_FS_COPYFILE_FICLONE_FORCE: () => 4,
	UV_FS_O_FILEMAP: () => 0,
	UV_FS_SYMLINK_DIR: () => 1,
	UV_FS_SYMLINK_JUNCTION: () => 2,
	W_OK: () => 2,
	X_OK: () => 1
}), S_IFMT, S_IFREG, S_IFDIR, S_IFCHR, S_IFBLK, S_IFIFO, S_IFLNK, S_IFSOCK, O_APPEND, O_DIRECTORY, O_NOATIME, O_NOFOLLOW, O_SYNC, O_DSYNC, O_DIRECT, O_NONBLOCK;
var init_constants = __esmMin(() => {
	S_IFMT = 61440;
	S_IFREG = 32768;
	S_IFDIR = 16384;
	S_IFCHR = 8192;
	S_IFBLK = 24576;
	S_IFIFO = 4096;
	S_IFLNK = 40960;
	S_IFSOCK = 49152;
	O_APPEND = 1024;
	O_DIRECTORY = 65536;
	O_NOATIME = 262144;
	O_NOFOLLOW = 131072;
	O_SYNC = 1052672;
	O_DSYNC = 4096;
	O_DIRECT = 16384;
	O_NONBLOCK = 2048;
});
// ../../node_modules/.pnpm/unenv@2.0.0-rc.24/node_modules/unenv/dist/runtime/node/fs/promises.mjs
var promises_default;
var init_promises = __esmMin(() => {
	init_promises$1();
	init_constants();
	init_promises$1();
	promises_default = {
		constants: constants_exports,
		access: access$1,
		appendFile: appendFile$1,
		chmod: chmod$1,
		chown: chown$1,
		copyFile: copyFile$1,
		cp: cp$1,
		glob: glob$1,
		lchmod: lchmod$1,
		lchown: lchown$1,
		link: link$1,
		lstat: lstat$1,
		lutimes: lutimes$1,
		mkdir: mkdir$1,
		mkdtemp: mkdtemp$1,
		open: open$1,
		opendir: opendir$1,
		readFile: readFile$1,
		readdir: readdir$1,
		readlink: readlink$1,
		realpath: realpath$1,
		rename: rename$1,
		rm: rm$1,
		rmdir: rmdir$1,
		stat: stat$1,
		statfs: statfs$1,
		symlink: symlink$1,
		truncate: truncate$1,
		unlink: unlink$1,
		utimes: utimes$1,
		watch: watch$1,
		writeFile: writeFile$1
	};
});
// ../../node_modules/.pnpm/unenv@2.0.0-rc.24/node_modules/unenv/dist/runtime/node/internal/fs/classes.mjs
var Dir, Dirent, Stats, ReadStream, WriteStream, FileReadStream, FileWriteStream;
var init_classes = __esmMin(() => {
	Dir = /* @__PURE__ */ notImplementedClass("fs.Dir");
	Dirent = /* @__PURE__ */ notImplementedClass("fs.Dirent");
	Stats = /* @__PURE__ */ notImplementedClass("fs.Stats");
	ReadStream = /* @__PURE__ */ notImplementedClass("fs.ReadStream");
	WriteStream = /* @__PURE__ */ notImplementedClass("fs.WriteStream");
	FileReadStream = ReadStream;
	FileWriteStream = WriteStream;
});
// ../../node_modules/.pnpm/unenv@2.0.0-rc.24/node_modules/unenv/dist/runtime/node/internal/fs/fs.mjs
function callbackify(fn) {
	const fnc = function(...args) {
		const cb = args.pop();
		fn().catch((error) => cb(error)).then((val) => cb(void 0, val));
	};
	fnc.__promisify__ = fn;
	fnc.native = fnc;
	return fnc;
}
var access, appendFile, chown, chmod, copyFile, cp, lchown, lchmod, link, lstat, lutimes, mkdir, mkdtemp, realpath, open, opendir, readdir, readFile, readlink, rename, rm, rmdir, stat, symlink, truncate, unlink, utimes, writeFile, statfs, close, createReadStream, createWriteStream, exists, fchown, fchmod, fdatasync, fstat, fsync, ftruncate, futimes, lstatSync, read, readv, realpathSync, statSync, unwatchFile, watch, watchFile, write, writev, _toUnixTimestamp, openAsBlob, glob, appendFileSync, accessSync, chownSync, chmodSync, closeSync, copyFileSync, cpSync, existsSync, fchownSync, fchmodSync, fdatasyncSync, fstatSync, fsyncSync, ftruncateSync, futimesSync, lchownSync, lchmodSync, linkSync, lutimesSync, mkdirSync, mkdtempSync, openSync, opendirSync, readdirSync, readSync, readvSync, readFileSync, readlinkSync, renameSync, rmSync, rmdirSync, symlinkSync, truncateSync, unlinkSync, utimesSync, writeFileSync, writeSync, writevSync, statfsSync, globSync;
var init_fs$1 = __esmMin(() => {
	init_promises$1();
	access = callbackify(access$1);
	appendFile = callbackify(appendFile$1);
	chown = callbackify(chown$1);
	chmod = callbackify(chmod$1);
	copyFile = callbackify(copyFile$1);
	cp = callbackify(cp$1);
	lchown = callbackify(lchown$1);
	lchmod = callbackify(lchmod$1);
	link = callbackify(link$1);
	lstat = callbackify(lstat$1);
	lutimes = callbackify(lutimes$1);
	mkdir = callbackify(mkdir$1);
	mkdtemp = callbackify(mkdtemp$1);
	realpath = callbackify(realpath$1);
	open = callbackify(open$1);
	opendir = callbackify(opendir$1);
	readdir = callbackify(readdir$1);
	readFile = callbackify(readFile$1);
	readlink = callbackify(readlink$1);
	rename = callbackify(rename$1);
	rm = callbackify(rm$1);
	rmdir = callbackify(rmdir$1);
	stat = callbackify(stat$1);
	symlink = callbackify(symlink$1);
	truncate = callbackify(truncate$1);
	unlink = callbackify(unlink$1);
	utimes = callbackify(utimes$1);
	writeFile = callbackify(writeFile$1);
	statfs = callbackify(statfs$1);
	close = /* @__PURE__ */ notImplementedAsync("fs.close");
	createReadStream = /* @__PURE__ */ notImplementedAsync("fs.createReadStream");
	createWriteStream = /* @__PURE__ */ notImplementedAsync("fs.createWriteStream");
	exists = /* @__PURE__ */ notImplementedAsync("fs.exists");
	fchown = /* @__PURE__ */ notImplementedAsync("fs.fchown");
	fchmod = /* @__PURE__ */ notImplementedAsync("fs.fchmod");
	fdatasync = /* @__PURE__ */ notImplementedAsync("fs.fdatasync");
	fstat = /* @__PURE__ */ notImplementedAsync("fs.fstat");
	fsync = /* @__PURE__ */ notImplementedAsync("fs.fsync");
	ftruncate = /* @__PURE__ */ notImplementedAsync("fs.ftruncate");
	futimes = /* @__PURE__ */ notImplementedAsync("fs.futimes");
	lstatSync = /* @__PURE__ */ notImplementedAsync("fs.lstatSync");
	read = /* @__PURE__ */ notImplementedAsync("fs.read");
	readv = /* @__PURE__ */ notImplementedAsync("fs.readv");
	realpathSync = /* @__PURE__ */ notImplementedAsync("fs.realpathSync");
	statSync = /* @__PURE__ */ notImplementedAsync("fs.statSync");
	unwatchFile = /* @__PURE__ */ notImplementedAsync("fs.unwatchFile");
	watch = /* @__PURE__ */ notImplementedAsync("fs.watch");
	watchFile = /* @__PURE__ */ notImplementedAsync("fs.watchFile");
	write = /* @__PURE__ */ notImplementedAsync("fs.write");
	writev = /* @__PURE__ */ notImplementedAsync("fs.writev");
	_toUnixTimestamp = /* @__PURE__ */ notImplementedAsync("fs._toUnixTimestamp");
	openAsBlob = /* @__PURE__ */ notImplementedAsync("fs.openAsBlob");
	glob = /* @__PURE__ */ notImplementedAsync("fs.glob");
	appendFileSync = /* @__PURE__ */ notImplemented("fs.appendFileSync");
	accessSync = /* @__PURE__ */ notImplemented("fs.accessSync");
	chownSync = /* @__PURE__ */ notImplemented("fs.chownSync");
	chmodSync = /* @__PURE__ */ notImplemented("fs.chmodSync");
	closeSync = /* @__PURE__ */ notImplemented("fs.closeSync");
	copyFileSync = /* @__PURE__ */ notImplemented("fs.copyFileSync");
	cpSync = /* @__PURE__ */ notImplemented("fs.cpSync");
	existsSync = () => false;
	fchownSync = /* @__PURE__ */ notImplemented("fs.fchownSync");
	fchmodSync = /* @__PURE__ */ notImplemented("fs.fchmodSync");
	fdatasyncSync = /* @__PURE__ */ notImplemented("fs.fdatasyncSync");
	fstatSync = /* @__PURE__ */ notImplemented("fs.fstatSync");
	fsyncSync = /* @__PURE__ */ notImplemented("fs.fsyncSync");
	ftruncateSync = /* @__PURE__ */ notImplemented("fs.ftruncateSync");
	futimesSync = /* @__PURE__ */ notImplemented("fs.futimesSync");
	lchownSync = /* @__PURE__ */ notImplemented("fs.lchownSync");
	lchmodSync = /* @__PURE__ */ notImplemented("fs.lchmodSync");
	linkSync = /* @__PURE__ */ notImplemented("fs.linkSync");
	lutimesSync = /* @__PURE__ */ notImplemented("fs.lutimesSync");
	mkdirSync = /* @__PURE__ */ notImplemented("fs.mkdirSync");
	mkdtempSync = /* @__PURE__ */ notImplemented("fs.mkdtempSync");
	openSync = /* @__PURE__ */ notImplemented("fs.openSync");
	opendirSync = /* @__PURE__ */ notImplemented("fs.opendirSync");
	readdirSync = /* @__PURE__ */ notImplemented("fs.readdirSync");
	readSync = /* @__PURE__ */ notImplemented("fs.readSync");
	readvSync = /* @__PURE__ */ notImplemented("fs.readvSync");
	readFileSync = /* @__PURE__ */ notImplemented("fs.readFileSync");
	readlinkSync = /* @__PURE__ */ notImplemented("fs.readlinkSync");
	renameSync = /* @__PURE__ */ notImplemented("fs.renameSync");
	rmSync = /* @__PURE__ */ notImplemented("fs.rmSync");
	rmdirSync = /* @__PURE__ */ notImplemented("fs.rmdirSync");
	symlinkSync = /* @__PURE__ */ notImplemented("fs.symlinkSync");
	truncateSync = /* @__PURE__ */ notImplemented("fs.truncateSync");
	unlinkSync = /* @__PURE__ */ notImplemented("fs.unlinkSync");
	utimesSync = /* @__PURE__ */ notImplemented("fs.utimesSync");
	writeFileSync = /* @__PURE__ */ notImplemented("fs.writeFileSync");
	writeSync = /* @__PURE__ */ notImplemented("fs.writeSync");
	writevSync = /* @__PURE__ */ notImplemented("fs.writevSync");
	statfsSync = /* @__PURE__ */ notImplemented("fs.statfsSync");
	globSync = /* @__PURE__ */ notImplemented("fs.globSync");
});
// ../../node_modules/.pnpm/unenv@2.0.0-rc.24/node_modules/unenv/dist/runtime/node/fs.mjs
var fs_exports = /* @__PURE__ */ __exportAll({
	Dir: () => Dir,
	Dirent: () => Dirent,
	F_OK: () => 0,
	FileReadStream: () => FileReadStream,
	FileWriteStream: () => FileWriteStream,
	R_OK: () => 4,
	ReadStream: () => ReadStream,
	Stats: () => Stats,
	W_OK: () => 2,
	WriteStream: () => WriteStream,
	X_OK: () => 1,
	_toUnixTimestamp: () => _toUnixTimestamp,
	access: () => access,
	accessSync: () => accessSync,
	appendFile: () => appendFile,
	appendFileSync: () => appendFileSync,
	chmod: () => chmod,
	chmodSync: () => chmodSync,
	chown: () => chown,
	chownSync: () => chownSync,
	close: () => close,
	closeSync: () => closeSync,
	constants: () => constants_exports,
	copyFile: () => copyFile,
	copyFileSync: () => copyFileSync,
	cp: () => cp,
	cpSync: () => cpSync,
	createReadStream: () => createReadStream,
	createWriteStream: () => createWriteStream,
	default: () => fs_default,
	exists: () => exists,
	existsSync: () => existsSync,
	fchmod: () => fchmod,
	fchmodSync: () => fchmodSync,
	fchown: () => fchown,
	fchownSync: () => fchownSync,
	fdatasync: () => fdatasync,
	fdatasyncSync: () => fdatasyncSync,
	fstat: () => fstat,
	fstatSync: () => fstatSync,
	fsync: () => fsync,
	fsyncSync: () => fsyncSync,
	ftruncate: () => ftruncate,
	ftruncateSync: () => ftruncateSync,
	futimes: () => futimes,
	futimesSync: () => futimesSync,
	glob: () => glob,
	globSync: () => globSync,
	lchmod: () => lchmod,
	lchmodSync: () => lchmodSync,
	lchown: () => lchown,
	lchownSync: () => lchownSync,
	link: () => link,
	linkSync: () => linkSync,
	lstat: () => lstat,
	lstatSync: () => lstatSync,
	lutimes: () => lutimes,
	lutimesSync: () => lutimesSync,
	mkdir: () => mkdir,
	mkdirSync: () => mkdirSync,
	mkdtemp: () => mkdtemp,
	mkdtempSync: () => mkdtempSync,
	open: () => open,
	openAsBlob: () => openAsBlob,
	openSync: () => openSync,
	opendir: () => opendir,
	opendirSync: () => opendirSync,
	promises: () => promises_default,
	read: () => read,
	readFile: () => readFile,
	readFileSync: () => readFileSync,
	readSync: () => readSync,
	readdir: () => readdir,
	readdirSync: () => readdirSync,
	readlink: () => readlink,
	readlinkSync: () => readlinkSync,
	readv: () => readv,
	readvSync: () => readvSync,
	realpath: () => realpath,
	realpathSync: () => realpathSync,
	rename: () => rename,
	renameSync: () => renameSync,
	rm: () => rm,
	rmSync: () => rmSync,
	rmdir: () => rmdir,
	rmdirSync: () => rmdirSync,
	stat: () => stat,
	statSync: () => statSync,
	statfs: () => statfs,
	statfsSync: () => statfsSync,
	symlink: () => symlink,
	symlinkSync: () => symlinkSync,
	truncate: () => truncate,
	truncateSync: () => truncateSync,
	unlink: () => unlink,
	unlinkSync: () => unlinkSync,
	unwatchFile: () => unwatchFile,
	utimes: () => utimes,
	utimesSync: () => utimesSync,
	watch: () => watch,
	watchFile: () => watchFile,
	write: () => write,
	writeFile: () => writeFile,
	writeFileSync: () => writeFileSync,
	writeSync: () => writeSync,
	writev: () => writev,
	writevSync: () => writevSync
});
var fs_default;
var init_fs = __esmMin(() => {
	init_promises();
	init_classes();
	init_fs$1();
	init_constants();
	init_fs$1();
	init_classes();
	fs_default = {
		F_OK: 0,
		R_OK: 4,
		W_OK: 2,
		X_OK: 1,
		constants: constants_exports,
		promises: promises_default,
		Dir,
		Dirent,
		FileReadStream,
		FileWriteStream,
		ReadStream,
		Stats,
		WriteStream,
		_toUnixTimestamp,
		access,
		accessSync,
		appendFile,
		appendFileSync,
		chmod,
		chmodSync,
		chown,
		chownSync,
		close,
		closeSync,
		copyFile,
		copyFileSync,
		cp,
		cpSync,
		createReadStream,
		createWriteStream,
		exists,
		existsSync,
		fchmod,
		fchmodSync,
		fchown,
		fchownSync,
		fdatasync,
		fdatasyncSync,
		fstat,
		fstatSync,
		fsync,
		fsyncSync,
		ftruncate,
		ftruncateSync,
		futimes,
		futimesSync,
		glob,
		lchmod,
		globSync,
		lchmodSync,
		lchown,
		lchownSync,
		link,
		linkSync,
		lstat,
		lstatSync,
		lutimes,
		lutimesSync,
		mkdir,
		mkdirSync,
		mkdtemp,
		mkdtempSync,
		open,
		openAsBlob,
		openSync,
		opendir,
		opendirSync,
		read,
		readFile,
		readFileSync,
		readSync,
		readdir,
		readdirSync,
		readlink,
		readlinkSync,
		readv,
		readvSync,
		realpath,
		realpathSync,
		rename,
		renameSync,
		rm,
		rmSync,
		rmdir,
		rmdirSync,
		stat,
		statSync,
		statfs,
		statfsSync,
		symlink,
		symlinkSync,
		truncate,
		truncateSync,
		unlink,
		unlinkSync,
		unwatchFile,
		utimes,
		utimesSync,
		watch,
		watchFile,
		write,
		writeFile,
		writeFileSync,
		writeSync,
		writev,
		writevSync
	};
});
// builtin:esm-external-require-path
var require_builtin_esm_external_require_path = /* @__PURE__ */ __commonJSMin(((exports, module) => {
	module.exports = m$7.default;
}));
// ../../node_modules/.pnpm/ioredis@5.11.1_supports-color@10.2.2/node_modules/ioredis/built/utils/defaults.js
var require_defaults = /* @__PURE__ */ __commonJSMin(((exports) => {
	Object.defineProperty(exports, "__esModule", { value: true });
	exports.defaults = void 0;
	var IS_UNSIGNED_INTEGER = /^(?:0|[1-9]\d*)$/;
	function isNil(value) {
		return value == null;
	}
	function eq(value, other) {
		return value === other || Number.isNaN(value) && Number.isNaN(other);
	}
	function isLength(value) {
		return Number.isSafeInteger(value) && value >= 0;
	}
	function isArrayLike(value) {
		return value != null && typeof value !== "function" && isLength(value.length);
	}
	function isObject(value) {
		return value !== null && (typeof value === "object" || typeof value === "function");
	}
	function isIndex(value, length = Number.MAX_SAFE_INTEGER) {
		switch (typeof value) {
			case "number": return Number.isInteger(value) && value >= 0 && value < length;
			case "symbol": return false;
			case "string": return IS_UNSIGNED_INTEGER.test(value);
		}
	}
	function isIterateeCall(value, index, object) {
		if (!isObject(object)) return false;
		if (typeof index === "number" && isArrayLike(object) && isIndex(index) && index < object.length || typeof index === "string" && index in object) return eq(object[index], value);
		return false;
	}
	function defaults(object, ...sources) {
		object = Object(object);
		const objectProto = Object.prototype;
		let length = sources.length;
		const guard = length > 2 ? sources[2] : void 0;
		if (guard && isIterateeCall(sources[0], sources[1], guard)) length = 1;
		for (let i = 0; i < length; i++) {
			if (isNil(sources[i])) continue;
			const source = sources[i];
			for (const key in source) {
				const value = object[key];
				if (value === void 0 || !objectProto.hasOwnProperty.call(object, key) && eq(value, objectProto[key])) object[key] = source[key];
			}
		}
		return object;
	}
	exports.defaults = defaults;
}));
// ../../node_modules/.pnpm/ioredis@5.11.1_supports-color@10.2.2/node_modules/ioredis/built/utils/isArguments.js
var require_isArguments = /* @__PURE__ */ __commonJSMin(((exports) => {
	Object.defineProperty(exports, "__esModule", { value: true });
	exports.isArguments = void 0;
	function getTag(value) {
		if (value == null) return value === void 0 ? "[object Undefined]" : "[object Null]";
		return Object.prototype.toString.call(value);
	}
	function isArguments(value) {
		return value !== null && typeof value === "object" && getTag(value) === "[object Arguments]";
	}
	exports.isArguments = isArguments;
}));
// ../../node_modules/.pnpm/ioredis@5.11.1_supports-color@10.2.2/node_modules/ioredis/built/utils/lodash.js
var require_lodash = /* @__PURE__ */ __commonJSMin(((exports, module, this$3) => {
	var __createBinding = this$3 && this$3.__createBinding || (Object.create ? (function(o, m, k, k2) {
		if (k2 === void 0) k2 = k;
		Object.defineProperty(o, k2, {
			enumerable: true,
			get: function() {
				return m[k];
			}
		});
	}) : (function(o, m, k, k2) {
		if (k2 === void 0) k2 = k;
		o[k2] = m[k];
	}));
	var __exportStar = this$3 && this$3.__exportStar || function(m, exports) {
		for (var p in m) if (p !== "default" && !Object.prototype.hasOwnProperty.call(exports, p)) __createBinding(exports, m, p);
	};
	Object.defineProperty(exports, "__esModule", { value: true });
	exports.noop = void 0;
	function noop() {}
	exports.noop = noop;
	__exportStar(require_defaults(), exports);
	__exportStar(require_isArguments(), exports);
}));
// ../../node_modules/.pnpm/ms@2.1.3/node_modules/ms/index.js
var require_ms = /* @__PURE__ */ __commonJSMin(((exports, module) => {
	/**
	* Helpers.
	*/
	var s = 1e3;
	var m = s * 60;
	var h = m * 60;
	var d = h * 24;
	var w = d * 7;
	var y = d * 365.25;
	/**
	* Parse or format the given `val`.
	*
	* Options:
	*
	*  - `long` verbose formatting [false]
	*
	* @param {String|Number} val
	* @param {Object} [options]
	* @throws {Error} throw an error if val is not a non-empty string or a number
	* @return {String|Number}
	* @api public
	*/
	module.exports = function(val, options) {
		options = options || {};
		var type = typeof val;
		if (type === "string" && val.length > 0) return parse(val);
		else if (type === "number" && isFinite(val)) return options.long ? fmtLong(val) : fmtShort(val);
		throw new Error("val is not a non-empty string or a valid number. val=" + JSON.stringify(val));
	};
	/**
	* Parse the given `str` and return milliseconds.
	*
	* @param {String} str
	* @return {Number}
	* @api private
	*/
	function parse(str) {
		str = String(str);
		if (str.length > 100) return;
		var match = /^(-?(?:\d+)?\.?\d+) *(milliseconds?|msecs?|ms|seconds?|secs?|s|minutes?|mins?|m|hours?|hrs?|h|days?|d|weeks?|w|years?|yrs?|y)?$/i.exec(str);
		if (!match) return;
		var n = parseFloat(match[1]);
		switch ((match[2] || "ms").toLowerCase()) {
			case "years":
			case "year":
			case "yrs":
			case "yr":
			case "y": return n * y;
			case "weeks":
			case "week":
			case "w": return n * w;
			case "days":
			case "day":
			case "d": return n * d;
			case "hours":
			case "hour":
			case "hrs":
			case "hr":
			case "h": return n * h;
			case "minutes":
			case "minute":
			case "mins":
			case "min":
			case "m": return n * m;
			case "seconds":
			case "second":
			case "secs":
			case "sec":
			case "s": return n * s;
			case "milliseconds":
			case "millisecond":
			case "msecs":
			case "msec":
			case "ms": return n;
			default: return;
		}
	}
	/**
	* Short format for `ms`.
	*
	* @param {Number} ms
	* @return {String}
	* @api private
	*/
	function fmtShort(ms) {
		var msAbs = Math.abs(ms);
		if (msAbs >= d) return Math.round(ms / d) + "d";
		if (msAbs >= h) return Math.round(ms / h) + "h";
		if (msAbs >= m) return Math.round(ms / m) + "m";
		if (msAbs >= s) return Math.round(ms / s) + "s";
		return ms + "ms";
	}
	/**
	* Long format for `ms`.
	*
	* @param {Number} ms
	* @return {String}
	* @api private
	*/
	function fmtLong(ms) {
		var msAbs = Math.abs(ms);
		if (msAbs >= d) return plural(ms, msAbs, d, "day");
		if (msAbs >= h) return plural(ms, msAbs, h, "hour");
		if (msAbs >= m) return plural(ms, msAbs, m, "minute");
		if (msAbs >= s) return plural(ms, msAbs, s, "second");
		return ms + " ms";
	}
	/**
	* Pluralization helper.
	*/
	function plural(ms, msAbs, n, name) {
		var isPlural = msAbs >= n * 1.5;
		return Math.round(ms / n) + " " + name + (isPlural ? "s" : "");
	}
}));
// ../../node_modules/.pnpm/debug@4.4.3_supports-color@10.2.2/node_modules/debug/src/common.js
var require_common$1 = /* @__PURE__ */ __commonJSMin(((exports, module) => {
	/**
	* This is the common logic for both the Node.js and web browser
	* implementations of `debug()`.
	*/
	function setup(env) {
		createDebug.debug = createDebug;
		createDebug.default = createDebug;
		createDebug.coerce = coerce;
		createDebug.disable = disable;
		createDebug.enable = enable;
		createDebug.enabled = enabled;
		createDebug.humanize = require_ms();
		createDebug.destroy = destroy;
		Object.keys(env).forEach((key) => {
			createDebug[key] = env[key];
		});
		/**
		* The currently active debug mode names, and names to skip.
		*/
		createDebug.names = [];
		createDebug.skips = [];
		/**
		* Map of special "%n" handling functions, for the debug "format" argument.
		*
		* Valid key names are a single, lower or upper-case letter, i.e. "n" and "N".
		*/
		createDebug.formatters = {};
		/**
		* Selects a color for a debug namespace
		* @param {String} namespace The namespace string for the debug instance to be colored
		* @return {Number|String} An ANSI color code for the given namespace
		* @api private
		*/
		function selectColor(namespace) {
			let hash = 0;
			for (let i = 0; i < namespace.length; i++) {
				hash = (hash << 5) - hash + namespace.charCodeAt(i);
				hash |= 0;
			}
			return createDebug.colors[Math.abs(hash) % createDebug.colors.length];
		}
		createDebug.selectColor = selectColor;
		/**
		* Create a debugger with the given `namespace`.
		*
		* @param {String} namespace
		* @return {Function}
		* @api public
		*/
		function createDebug(namespace) {
			let prevTime;
			let enableOverride = null;
			let namespacesCache;
			let enabledCache;
			function debug(...args) {
				if (!debug.enabled) return;
				const self = debug;
				const curr = Number(/* @__PURE__ */ new Date());
				self.diff = curr - (prevTime || curr);
				self.prev = prevTime;
				self.curr = curr;
				prevTime = curr;
				args[0] = createDebug.coerce(args[0]);
				if (typeof args[0] !== "string") args.unshift("%O");
				let index = 0;
				args[0] = args[0].replace(/%([a-zA-Z%])/g, (match, format) => {
					if (match === "%%") return "%";
					index++;
					const formatter = createDebug.formatters[format];
					if (typeof formatter === "function") {
						const val = args[index];
						match = formatter.call(self, val);
						args.splice(index, 1);
						index--;
					}
					return match;
				});
				createDebug.formatArgs.call(self, args);
				(self.log || createDebug.log).apply(self, args);
			}
			debug.namespace = namespace;
			debug.useColors = createDebug.useColors();
			debug.color = createDebug.selectColor(namespace);
			debug.extend = extend;
			debug.destroy = createDebug.destroy;
			Object.defineProperty(debug, "enabled", {
				enumerable: true,
				configurable: false,
				get: () => {
					if (enableOverride !== null) return enableOverride;
					if (namespacesCache !== createDebug.namespaces) {
						namespacesCache = createDebug.namespaces;
						enabledCache = createDebug.enabled(namespace);
					}
					return enabledCache;
				},
				set: (v) => {
					enableOverride = v;
				}
			});
			if (typeof createDebug.init === "function") createDebug.init(debug);
			return debug;
		}
		function extend(namespace, delimiter) {
			const newDebug = createDebug(this.namespace + (typeof delimiter === "undefined" ? ":" : delimiter) + namespace);
			newDebug.log = this.log;
			return newDebug;
		}
		/**
		* Enables a debug mode by namespaces. This can include modes
		* separated by a colon and wildcards.
		*
		* @param {String} namespaces
		* @api public
		*/
		function enable(namespaces) {
			createDebug.save(namespaces);
			createDebug.namespaces = namespaces;
			createDebug.names = [];
			createDebug.skips = [];
			const split = (typeof namespaces === "string" ? namespaces : "").trim().replace(/\s+/g, ",").split(",").filter(Boolean);
			for (const ns of split) if (ns[0] === "-") createDebug.skips.push(ns.slice(1));
			else createDebug.names.push(ns);
		}
		/**
		* Checks if the given string matches a namespace template, honoring
		* asterisks as wildcards.
		*
		* @param {String} search
		* @param {String} template
		* @return {Boolean}
		*/
		function matchesTemplate(search, template) {
			let searchIndex = 0;
			let templateIndex = 0;
			let starIndex = -1;
			let matchIndex = 0;
			while (searchIndex < search.length) if (templateIndex < template.length && (template[templateIndex] === search[searchIndex] || template[templateIndex] === "*")) {
				if (template[templateIndex] === "*") {
					starIndex = templateIndex;
					matchIndex = searchIndex;
					templateIndex++;
				} else {
					searchIndex++;
					templateIndex++;
				}
			} else if (starIndex !== -1) {
				templateIndex = starIndex + 1;
				matchIndex++;
				searchIndex = matchIndex;
			} else return false;
			while (templateIndex < template.length && template[templateIndex] === "*") templateIndex++;
			return templateIndex === template.length;
		}
		/**
		* Disable debug output.
		*
		* @return {String} namespaces
		* @api public
		*/
		function disable() {
			const namespaces = [...createDebug.names, ...createDebug.skips.map((namespace) => "-" + namespace)].join(",");
			createDebug.enable("");
			return namespaces;
		}
		/**
		* Returns true if the given mode name is enabled, false otherwise.
		*
		* @param {String} name
		* @return {Boolean}
		* @api public
		*/
		function enabled(name) {
			for (const skip of createDebug.skips) if (matchesTemplate(name, skip)) return false;
			for (const ns of createDebug.names) if (matchesTemplate(name, ns)) return true;
			return false;
		}
		/**
		* Coerce `val`.
		*
		* @param {Mixed} val
		* @return {Mixed}
		* @api private
		*/
		function coerce(val) {
			if (val instanceof Error) return val.stack || val.message;
			return val;
		}
		/**
		* XXX DO NOT USE. This is a temporary stub function.
		* XXX It WILL be removed in the next major release.
		*/
		function destroy() {
			console.warn("Instance method `debug.destroy()` is deprecated and no longer does anything. It will be removed in the next major version of `debug`.");
		}
		createDebug.enable(createDebug.load());
		return createDebug;
	}
	module.exports = setup;
}));
// ../../node_modules/.pnpm/debug@4.4.3_supports-color@10.2.2/node_modules/debug/src/browser.js
var require_browser = /* @__PURE__ */ __commonJSMin(((exports, module) => {
	/**
	* This is the web browser implementation of `debug()`.
	*/
	exports.formatArgs = formatArgs;
	exports.save = save;
	exports.load = load;
	exports.useColors = useColors;
	exports.storage = localstorage();
	exports.destroy = (() => {
		let warned = false;
		return () => {
			if (!warned) {
				warned = true;
				console.warn("Instance method `debug.destroy()` is deprecated and no longer does anything. It will be removed in the next major version of `debug`.");
			}
		};
	})();
	/**
	* Colors.
	*/
	exports.colors = [
		"#0000CC",
		"#0000FF",
		"#0033CC",
		"#0033FF",
		"#0066CC",
		"#0066FF",
		"#0099CC",
		"#0099FF",
		"#00CC00",
		"#00CC33",
		"#00CC66",
		"#00CC99",
		"#00CCCC",
		"#00CCFF",
		"#3300CC",
		"#3300FF",
		"#3333CC",
		"#3333FF",
		"#3366CC",
		"#3366FF",
		"#3399CC",
		"#3399FF",
		"#33CC00",
		"#33CC33",
		"#33CC66",
		"#33CC99",
		"#33CCCC",
		"#33CCFF",
		"#6600CC",
		"#6600FF",
		"#6633CC",
		"#6633FF",
		"#66CC00",
		"#66CC33",
		"#9900CC",
		"#9900FF",
		"#9933CC",
		"#9933FF",
		"#99CC00",
		"#99CC33",
		"#CC0000",
		"#CC0033",
		"#CC0066",
		"#CC0099",
		"#CC00CC",
		"#CC00FF",
		"#CC3300",
		"#CC3333",
		"#CC3366",
		"#CC3399",
		"#CC33CC",
		"#CC33FF",
		"#CC6600",
		"#CC6633",
		"#CC9900",
		"#CC9933",
		"#CCCC00",
		"#CCCC33",
		"#FF0000",
		"#FF0033",
		"#FF0066",
		"#FF0099",
		"#FF00CC",
		"#FF00FF",
		"#FF3300",
		"#FF3333",
		"#FF3366",
		"#FF3399",
		"#FF33CC",
		"#FF33FF",
		"#FF6600",
		"#FF6633",
		"#FF9900",
		"#FF9933",
		"#FFCC00",
		"#FFCC33"
	];
	/**
	* Currently only WebKit-based Web Inspectors, Firefox >= v31,
	* and the Firebug extension (any Firefox version) are known
	* to support "%c" CSS customizations.
	*
	* TODO: add a `localStorage` variable to explicitly enable/disable colors
	*/
	function useColors() {
		if (typeof window !== "undefined" && window.process && (window.process.type === "renderer" || window.process.__nwjs)) return true;
		if (typeof navigator !== "undefined" && navigator.userAgent && navigator.userAgent.toLowerCase().match(/(edge|trident)\/(\d+)/)) return false;
		let m;
		return typeof document !== "undefined" && document.documentElement && document.documentElement.style && document.documentElement.style.WebkitAppearance || typeof window !== "undefined" && window.console && (window.console.firebug || window.console.exception && window.console.table) || typeof navigator !== "undefined" && navigator.userAgent && (m = navigator.userAgent.toLowerCase().match(/firefox\/(\d+)/)) && parseInt(m[1], 10) >= 31 || typeof navigator !== "undefined" && navigator.userAgent && navigator.userAgent.toLowerCase().match(/applewebkit\/(\d+)/);
	}
	/**
	* Colorize log arguments if enabled.
	*
	* @api public
	*/
	function formatArgs(args) {
		args[0] = (this.useColors ? "%c" : "") + this.namespace + (this.useColors ? " %c" : " ") + args[0] + (this.useColors ? "%c " : " ") + "+" + module.exports.humanize(this.diff);
		if (!this.useColors) return;
		const c = "color: " + this.color;
		args.splice(1, 0, c, "color: inherit");
		let index = 0;
		let lastC = 0;
		args[0].replace(/%[a-zA-Z%]/g, (match) => {
			if (match === "%%") return;
			index++;
			if (match === "%c") lastC = index;
		});
		args.splice(lastC, 0, c);
	}
	/**
	* Invokes `console.debug()` when available.
	* No-op when `console.debug` is not a "function".
	* If `console.debug` is not available, falls back
	* to `console.log`.
	*
	* @api public
	*/
	exports.log = console.debug || console.log || (() => {});
	/**
	* Save `namespaces`.
	*
	* @param {String} namespaces
	* @api private
	*/
	function save(namespaces) {
		try {
			if (namespaces) exports.storage.setItem("debug", namespaces);
			else exports.storage.removeItem("debug");
		} catch (error) {}
	}
	/**
	* Load `namespaces`.
	*
	* @return {String} returns the previously persisted debug modes
	* @api private
	*/
	function load() {
		let r;
		try {
			r = exports.storage.getItem("debug") || exports.storage.getItem("DEBUG");
		} catch (error) {}
		if (!r && typeof process !== "undefined" && "env" in process) r = process.env.DEBUG;
		return r;
	}
	/**
	* Localstorage attempts to return the localstorage.
	*
	* This is necessary because safari throws
	* when a user disables cookies/localstorage
	* and you attempt to access it.
	*
	* @return {LocalStorage}
	* @api private
	*/
	function localstorage() {
		try {
			return localStorage;
		} catch (error) {}
	}
	module.exports = require_common$1()(exports);
	var { formatters } = module.exports;
	/**
	* Map %j to `JSON.stringify()`, since no Web Inspectors do that by default.
	*/
	formatters.j = function(v) {
		try {
			return JSON.stringify(v);
		} catch (error) {
			return "[UnexpectedJSONParseError]: " + error.message;
		}
	};
}));
// ../../node_modules/.pnpm/supports-color@10.2.2/node_modules/supports-color/browser.js
var browser_exports = /* @__PURE__ */ __exportAll({ default: () => supportsColor });
var level, colorSupport, supportsColor;
var init_browser = __esmMin(() => {
	level = (() => {
		if (!("navigator" in globalThis)) return 0;
		if (globalThis.navigator.userAgentData) {
			if (navigator.userAgentData.brands.find(({ brand }) => brand === "Chromium")?.version > 93) return 3;
		}
		if (/\b(Chrome|Chromium)\//.test(globalThis.navigator.userAgent)) return 1;
		return 0;
	})();
	colorSupport = level !== 0 && {
		level,
		hasBasic: true,
		has256: level >= 2,
		has16m: level >= 3
	};
	supportsColor = {
		stdout: colorSupport,
		stderr: colorSupport
	};
});
// ../../node_modules/.pnpm/debug@4.4.3_supports-color@10.2.2/node_modules/debug/src/node.js
var require_node = /* @__PURE__ */ __commonJSMin(((exports, module) => {
	/**
	* Module dependencies.
	*/
	var tty = (init_tty(), __requireESM(tty_exports));
	var util = require_builtin_esm_external_require_util();
	/**
	* This is the Node.js implementation of `debug()`.
	*/
	exports.init = init;
	exports.log = log;
	exports.formatArgs = formatArgs;
	exports.save = save;
	exports.load = load;
	exports.useColors = useColors;
	exports.destroy = util.deprecate(() => {}, "Instance method `debug.destroy()` is deprecated and no longer does anything. It will be removed in the next major version of `debug`.");
	/**
	* Colors.
	*/
	exports.colors = [
		6,
		2,
		3,
		4,
		5,
		1
	];
	try {
		const supportsColor = (init_browser(), __requireESM(browser_exports));
		if (supportsColor && (supportsColor.stderr || supportsColor).level >= 2) exports.colors = [
			20,
			21,
			26,
			27,
			32,
			33,
			38,
			39,
			40,
			41,
			42,
			43,
			44,
			45,
			56,
			57,
			62,
			63,
			68,
			69,
			74,
			75,
			76,
			77,
			78,
			79,
			80,
			81,
			92,
			93,
			98,
			99,
			112,
			113,
			128,
			129,
			134,
			135,
			148,
			149,
			160,
			161,
			162,
			163,
			164,
			165,
			166,
			167,
			168,
			169,
			170,
			171,
			172,
			173,
			178,
			179,
			184,
			185,
			196,
			197,
			198,
			199,
			200,
			201,
			202,
			203,
			204,
			205,
			206,
			207,
			208,
			209,
			214,
			215,
			220,
			221
		];
	} catch (error) {}
	/**
	* Build up the default `inspectOpts` object from the environment variables.
	*
	*   $ DEBUG_COLORS=no DEBUG_DEPTH=10 DEBUG_SHOW_HIDDEN=enabled node script.js
	*/
	exports.inspectOpts = Object.keys(process.env).filter((key) => {
		return /^debug_/i.test(key);
	}).reduce((obj, key) => {
		const prop = key.substring(6).toLowerCase().replace(/_([a-z])/g, (_, k) => {
			return k.toUpperCase();
		});
		let val = process.env[key];
		if (/^(yes|on|true|enabled)$/i.test(val)) val = true;
		else if (/^(no|off|false|disabled)$/i.test(val)) val = false;
		else if (val === "null") val = null;
		else val = Number(val);
		obj[prop] = val;
		return obj;
	}, {});
	/**
	* Is stdout a TTY? Colored output is enabled when `true`.
	*/
	function useColors() {
		return "colors" in exports.inspectOpts ? Boolean(exports.inspectOpts.colors) : tty.isatty(process.stderr.fd);
	}
	/**
	* Adds ANSI color escape codes if enabled.
	*
	* @api public
	*/
	function formatArgs(args) {
		const { namespace: name, useColors } = this;
		if (useColors) {
			const c = this.color;
			const colorCode = "\x1B[3" + (c < 8 ? c : "8;5;" + c);
			const prefix = `  ${colorCode};1m${name} \u001B[0m`;
			args[0] = prefix + args[0].split("\n").join("\n" + prefix);
			args.push(colorCode + "m+" + module.exports.humanize(this.diff) + "\x1B[0m");
		} else args[0] = getDate() + name + " " + args[0];
	}
	function getDate() {
		if (exports.inspectOpts.hideDate) return "";
		return (/* @__PURE__ */ new Date()).toISOString() + " ";
	}
	/**
	* Invokes `util.formatWithOptions()` with the specified arguments and writes to stderr.
	*/
	function log(...args) {
		return process.stderr.write(util.formatWithOptions(exports.inspectOpts, ...args) + "\n");
	}
	/**
	* Save `namespaces`.
	*
	* @param {String} namespaces
	* @api private
	*/
	function save(namespaces) {
		if (namespaces) process.env.DEBUG = namespaces;
		else delete process.env.DEBUG;
	}
	/**
	* Load `namespaces`.
	*
	* @return {String} returns the previously persisted debug modes
	* @api private
	*/
	function load() {
		return process.env.DEBUG;
	}
	/**
	* Init logic for `debug` instances.
	*
	* Create a new `inspectOpts` object in case `useColors` is set
	* differently for a particular `debug` instance.
	*/
	function init(debug) {
		debug.inspectOpts = {};
		const keys = Object.keys(exports.inspectOpts);
		for (let i = 0; i < keys.length; i++) debug.inspectOpts[keys[i]] = exports.inspectOpts[keys[i]];
	}
	module.exports = require_common$1()(exports);
	var { formatters } = module.exports;
	/**
	* Map %o to `util.inspect()`, all on a single line.
	*/
	formatters.o = function(v) {
		this.inspectOpts.colors = this.useColors;
		return util.inspect(v, this.inspectOpts).split("\n").map((str) => str.trim()).join(" ");
	};
	/**
	* Map %O to `util.inspect()`, allowing multiple lines if needed.
	*/
	formatters.O = function(v) {
		this.inspectOpts.colors = this.useColors;
		return util.inspect(v, this.inspectOpts);
	};
}));
// ../../node_modules/.pnpm/debug@4.4.3_supports-color@10.2.2/node_modules/debug/src/index.js
var require_src = /* @__PURE__ */ __commonJSMin(((exports, module) => {
	/**
	* Detect Electron renderer / nwjs process, which is node, but we should
	* treat as a browser.
	*/
	if (typeof process === "undefined" || process.type === "renderer" || process.browser === true || process.__nwjs) module.exports = require_browser();
	else module.exports = require_node();
}));
// ../../node_modules/.pnpm/ioredis@5.11.1_supports-color@10.2.2/node_modules/ioredis/built/utils/debug.js
var require_debug = /* @__PURE__ */ __commonJSMin(((exports) => {
	Object.defineProperty(exports, "__esModule", { value: true });
	exports.genRedactedString = exports.getStringValue = exports.MAX_ARGUMENT_LENGTH = void 0;
	var debug_1 = require_src();
	var MAX_ARGUMENT_LENGTH = 200;
	exports.MAX_ARGUMENT_LENGTH = MAX_ARGUMENT_LENGTH;
	var NAMESPACE_PREFIX = "ioredis";
	/**
	* helper function that tried to get a string value for
	* arbitrary "debug" arg
	*/
	function getStringValue(v) {
		if (v === null) return;
		switch (typeof v) {
			case "boolean": return;
			case "number": return;
			case "object":
				if (Buffer.isBuffer(v)) return v.toString("hex");
				if (Array.isArray(v)) return v.join(",");
				try {
					return JSON.stringify(v);
				} catch (e) {
					return;
				}
			case "string": return v;
		}
	}
	exports.getStringValue = getStringValue;
	/**
	* helper function that redacts a string representation of a "debug" arg
	*/
	function genRedactedString(str, maxLen) {
		const { length } = str;
		return length <= maxLen ? str : str.slice(0, maxLen) + " ... <REDACTED full-length=\"" + length + "\">";
	}
	exports.genRedactedString = genRedactedString;
	/**
	* a wrapper for the `debug` module, used to generate
	* "debug functions" that trim the values in their output
	*/
	function genDebugFunction(namespace) {
		const fn = (0, debug_1.default)(`${NAMESPACE_PREFIX}:${namespace}`);
		function wrappedDebug(...args) {
			if (!fn.enabled) return;
			for (let i = 1; i < args.length; i++) {
				const str = getStringValue(args[i]);
				if (typeof str === "string" && str.length > MAX_ARGUMENT_LENGTH) args[i] = genRedactedString(str, MAX_ARGUMENT_LENGTH);
			}
			return fn.apply(null, args);
		}
		Object.defineProperties(wrappedDebug, {
			namespace: { get() {
				return fn.namespace;
			} },
			enabled: { get() {
				return fn.enabled;
			} },
			destroy: { get() {
				return fn.destroy;
			} },
			log: {
				get() {
					return fn.log;
				},
				set(l) {
					fn.log = l;
				}
			}
		});
		return wrappedDebug;
	}
	exports.default = genDebugFunction;
}));
// ../../node_modules/.pnpm/ioredis@5.11.1_supports-color@10.2.2/node_modules/ioredis/built/constants/TLSProfiles.js
var require_TLSProfiles = /* @__PURE__ */ __commonJSMin(((exports) => {
	Object.defineProperty(exports, "__esModule", { value: true });
	/**
	* TLS settings for Redis Cloud. Updated on 2022-08-19.
	*/
	var RedisCloudCA = `-----BEGIN CERTIFICATE-----
MIIDTzCCAjegAwIBAgIJAKSVpiDswLcwMA0GCSqGSIb3DQEBBQUAMD4xFjAUBgNV
BAoMDUdhcmFudGlhIERhdGExJDAiBgNVBAMMG1NTTCBDZXJ0aWZpY2F0aW9uIEF1
dGhvcml0eTAeFw0xMzEwMDExMjE0NTVaFw0yMzA5MjkxMjE0NTVaMD4xFjAUBgNV
BAoMDUdhcmFudGlhIERhdGExJDAiBgNVBAMMG1NTTCBDZXJ0aWZpY2F0aW9uIEF1
dGhvcml0eTCCASIwDQYJKoZIhvcNAQEBBQADggEPADCCAQoCggEBALZqkh/DczWP
JnxnHLQ7QL0T4B4CDKWBKCcisriGbA6ZePWVNo4hfKQC6JrzfR+081NeD6VcWUiz
rmd+jtPhIY4c+WVQYm5PKaN6DT1imYdxQw7aqO5j2KUCEh/cznpLxeSHoTxlR34E
QwF28Wl3eg2vc5ct8LjU3eozWVk3gb7alx9mSA2SgmuX5lEQawl++rSjsBStemY2
BDwOpAMXIrdEyP/cVn8mkvi/BDs5M5G+09j0gfhyCzRWMQ7Hn71u1eolRxwVxgi3
TMn+/vTaFSqxKjgck6zuAYjBRPaHe7qLxHNr1So/Mc9nPy+3wHebFwbIcnUojwbp
4nctkWbjb2cCAwEAAaNQME4wHQYDVR0OBBYEFP1whtcrydmW3ZJeuSoKZIKjze3w
MB8GA1UdIwQYMBaAFP1whtcrydmW3ZJeuSoKZIKjze3wMAwGA1UdEwQFMAMBAf8w
DQYJKoZIhvcNAQEFBQADggEBAG2erXhwRAa7+ZOBs0B6X57Hwyd1R4kfmXcs0rta
lbPpvgULSiB+TCbf3EbhJnHGyvdCY1tvlffLjdA7HJ0PCOn+YYLBA0pTU/dyvrN6
Su8NuS5yubnt9mb13nDGYo1rnt0YRfxN+8DM3fXIVr038A30UlPX2Ou1ExFJT0MZ
uFKY6ZvLdI6/1cbgmguMlAhM+DhKyV6Sr5699LM3zqeI816pZmlREETYkGr91q7k
BpXJu/dtHaGxg1ZGu6w/PCsYGUcECWENYD4VQPd8N32JjOfu6vEgoEAwfPP+3oGp
Z4m3ewACcWOAenqflb+cQYC4PsF7qbXDmRaWrbKntOlZ3n0=
-----END CERTIFICATE-----
-----BEGIN CERTIFICATE-----
MIIGMTCCBBmgAwIBAgICEAAwDQYJKoZIhvcNAQELBQAwajELMAkGA1UEBhMCVVMx
CzAJBgNVBAgMAkNBMQswCQYDVQQHDAJDQTESMBAGA1UECgwJUmVkaXNMYWJzMS0w
KwYDVQQDDCRSZWRpc0xhYnMgUm9vdCBDZXJ0aWZpY2F0ZSBBdXRob3JpdHkwHhcN
MTgwMjI1MTUzNzM3WhcNMjgwMjIzMTUzNzM3WjBfMQswCQYDVQQGEwJVUzELMAkG
A1UECAwCQ0ExEjAQBgNVBAoMCVJlZGlzTGFiczEvMC0GA1UEAwwmUkNQIEludGVy
bWVkaWF0ZSBDZXJ0aWZpY2F0ZSBBdXRob3JpdHkwggIiMA0GCSqGSIb3DQEBAQUA
A4ICDwAwggIKAoICAQDf9dqbxc8Bq7Ctq9rWcxrGNKKHivqLAFpPq02yLPx6fsOv
Tq7GsDChAYBBc4v7Y2Ap9RD5Vs3dIhEANcnolf27QwrG9RMnnvzk8pCvp1o6zSU4
VuOE1W66/O1/7e2rVxyrnTcP7UgK43zNIXu7+tiAqWsO92uSnuMoGPGpeaUm1jym
hjWKtkAwDFSqvHY+XL5qDVBEjeUe+WHkYUg40cAXjusAqgm2hZt29c2wnVrxW25W
P0meNlzHGFdA2AC5z54iRiqj57dTfBTkHoBczQxcyw6hhzxZQ4e5I5zOKjXXEhZN
r0tA3YC14CTabKRus/JmZieyZzRgEy2oti64tmLYTqSlAD78pRL40VNoaSYetXLw
hhNsXCHgWaY6d5bLOc/aIQMAV5oLvZQKvuXAF1IDmhPA+bZbpWipp0zagf1P1H3s
UzsMdn2KM0ejzgotbtNlj5TcrVwpmvE3ktvUAuA+hi3FkVx1US+2Gsp5x4YOzJ7u
P1WPk6ShF0JgnJH2ILdj6kttTWwFzH17keSFICWDfH/+kM+k7Y1v3EXMQXE7y0T9
MjvJskz6d/nv+sQhY04xt64xFMGTnZjlJMzfQNi7zWFLTZnDD0lPowq7l3YiPoTT
t5Xky83lu0KZsZBo0WlWaDG00gLVdtRgVbcuSWxpi5BdLb1kRab66JptWjxwXQID
AQABo4HrMIHoMDoGA1UdHwQzMDEwL6AtoCuGKWh0dHBzOi8vcmwtY2Etc2VydmVy
LnJlZGlzbGFicy5jb20vdjEvY3JsMEYGCCsGAQUFBwEBBDowODA2BggrBgEFBQcw
AYYqaHR0cHM6Ly9ybC1jYS1zZXJ2ZXIucmVkaXNsYWJzLmNvbS92MS9vY3NwMB0G
A1UdDgQWBBQHar5OKvQUpP2qWt6mckzToeCOHDAfBgNVHSMEGDAWgBQi42wH6hM4
L2sujEvLM0/u8lRXTzASBgNVHRMBAf8ECDAGAQH/AgEAMA4GA1UdDwEB/wQEAwIB
hjANBgkqhkiG9w0BAQsFAAOCAgEAirEn/iTsAKyhd+pu2W3Z5NjCko4NPU0EYUbr
AP7+POK2rzjIrJO3nFYQ/LLuC7KCXG+2qwan2SAOGmqWst13Y+WHp44Kae0kaChW
vcYLXXSoGQGC8QuFSNUdaeg3RbMDYFT04dOkqufeWVccoHVxyTSg9eD8LZuHn5jw
7QDLiEECBmIJHk5Eeo2TAZrx4Yx6ufSUX5HeVjlAzqwtAqdt99uCJ/EL8bgpWbe+
XoSpvUv0SEC1I1dCAhCKAvRlIOA6VBcmzg5Am12KzkqTul12/VEFIgzqu0Zy2Jbc
AUPrYVu/+tOGXQaijy7YgwH8P8n3s7ZeUa1VABJHcxrxYduDDJBLZi+MjheUDaZ1
jQRHYevI2tlqeSBqdPKG4zBY5lS0GiAlmuze5oENt0P3XboHoZPHiqcK3VECgTVh
/BkJcuudETSJcZDmQ8YfoKfBzRQNg2sv/hwvUv73Ss51Sco8GEt2lD8uEdib1Q6z
zDT5lXJowSzOD5ZA9OGDjnSRL+2riNtKWKEqvtEG3VBJoBzu9GoxbAc7wIZLxmli
iF5a/Zf5X+UXD3s4TMmy6C4QZJpAA2egsSQCnraWO2ULhh7iXMysSkF/nzVfZn43
iqpaB8++9a37hWq14ZmOv0TJIDz//b2+KC4VFXWQ5W5QC6whsjT+OlG4p5ZYG0jo
616pxqo=
-----END CERTIFICATE-----
-----BEGIN CERTIFICATE-----
MIIFujCCA6KgAwIBAgIJAJ1aTT1lu2ScMA0GCSqGSIb3DQEBCwUAMGoxCzAJBgNV
BAYTAlVTMQswCQYDVQQIDAJDQTELMAkGA1UEBwwCQ0ExEjAQBgNVBAoMCVJlZGlz
TGFiczEtMCsGA1UEAwwkUmVkaXNMYWJzIFJvb3QgQ2VydGlmaWNhdGUgQXV0aG9y
aXR5MB4XDTE4MDIyNTE1MjA0MloXDTM4MDIyMDE1MjA0MlowajELMAkGA1UEBhMC
VVMxCzAJBgNVBAgMAkNBMQswCQYDVQQHDAJDQTESMBAGA1UECgwJUmVkaXNMYWJz
MS0wKwYDVQQDDCRSZWRpc0xhYnMgUm9vdCBDZXJ0aWZpY2F0ZSBBdXRob3JpdHkw
ggIiMA0GCSqGSIb3DQEBAQUAA4ICDwAwggIKAoICAQDLEjXy7YrbN5Waau5cd6g1
G5C2tMmeTpZ0duFAPxNU4oE3RHS5gGiok346fUXuUxbZ6QkuzeN2/2Z+RmRcJhQY
Dm0ZgdG4x59An1TJfnzKKoWj8ISmoHS/TGNBdFzXV7FYNLBuqZouqePI6ReC6Qhl
pp45huV32Q3a6IDrrvx7Wo5ZczEQeFNbCeCOQYNDdTmCyEkHqc2AGo8eoIlSTutT
ULOC7R5gzJVTS0e1hesQ7jmqHjbO+VQS1NAL4/5K6cuTEqUl+XhVhPdLWBXJQ5ag
54qhX4v+ojLzeU1R/Vc6NjMvVtptWY6JihpgplprN0Yh2556ewcXMeturcKgXfGJ
xeYzsjzXerEjrVocX5V8BNrg64NlifzTMKNOOv4fVZszq1SIHR8F9ROrqiOdh8iC
JpUbLpXH9hWCSEO6VRMB2xJoKu3cgl63kF30s77x7wLFMEHiwsQRKxooE1UhgS9K
2sO4TlQ1eWUvFvHSTVDQDlGQ6zu4qjbOpb3Q8bQwoK+ai2alkXVR4Ltxe9QlgYK3
StsnPhruzZGA0wbXdpw0bnM+YdlEm5ffSTpNIfgHeaa7Dtb801FtA71ZlH7A6TaI
SIQuUST9EKmv7xrJyx0W1pGoPOLw5T029aTjnICSLdtV9bLwysrLhIYG5bnPq78B
cS+jZHFGzD7PUVGQD01nOQIDAQABo2MwYTAdBgNVHQ4EFgQUIuNsB+oTOC9rLoxL
yzNP7vJUV08wHwYDVR0jBBgwFoAUIuNsB+oTOC9rLoxLyzNP7vJUV08wDwYDVR0T
AQH/BAUwAwEB/zAOBgNVHQ8BAf8EBAMCAYYwDQYJKoZIhvcNAQELBQADggIBAHfg
z5pMNUAKdMzK1aS1EDdK9yKz4qicILz5czSLj1mC7HKDRy8cVADUxEICis++CsCu
rYOvyCVergHQLREcxPq4rc5Nq1uj6J6649NEeh4WazOOjL4ZfQ1jVznMbGy+fJm3
3Hoelv6jWRG9iqeJZja7/1s6YC6bWymI/OY1e4wUKeNHAo+Vger7MlHV+RuabaX+
hSJ8bJAM59NCM7AgMTQpJCncrcdLeceYniGy5Q/qt2b5mJkQVkIdy4TPGGB+AXDJ
D0q3I/JDRkDUFNFdeW0js7fHdsvCR7O3tJy5zIgEV/o/BCkmJVtuwPYOrw/yOlKj
TY/U7ATAx9VFF6/vYEOMYSmrZlFX+98L6nJtwDqfLB5VTltqZ4H/KBxGE3IRSt9l
FXy40U+LnXzhhW+7VBAvyYX8GEXhHkKU8Gqk1xitrqfBXY74xKgyUSTolFSfFVgj
mcM/X4K45bka+qpkj7Kfv/8D4j6aZekwhN2ly6hhC1SmQ8qjMjpG/mrWOSSHZFmf
ybu9iD2AYHeIOkshIl6xYIa++Q/00/vs46IzAbQyriOi0XxlSMMVtPx0Q3isp+ji
n8Mq9eOuxYOEQ4of8twUkUDd528iwGtEdwf0Q01UyT84S62N8AySl1ZBKXJz6W4F
UhWfa/HQYOAPDdEjNgnVwLI23b8t0TozyCWw7q8h
-----END CERTIFICATE-----

-----BEGIN CERTIFICATE-----
MIIEjzCCA3egAwIBAgIQe55B/ALCKJDZtdNT8kD6hTANBgkqhkiG9w0BAQsFADBM
MSAwHgYDVQQLExdHbG9iYWxTaWduIFJvb3QgQ0EgLSBSMzETMBEGA1UEChMKR2xv
YmFsU2lnbjETMBEGA1UEAxMKR2xvYmFsU2lnbjAeFw0yMjAxMjYxMjAwMDBaFw0y
NTAxMjYwMDAwMDBaMFgxCzAJBgNVBAYTAkJFMRkwFwYDVQQKExBHbG9iYWxTaWdu
IG52LXNhMS4wLAYDVQQDEyVHbG9iYWxTaWduIEF0bGFzIFIzIE9WIFRMUyBDQSAy
MDIyIFEyMIIBIjANBgkqhkiG9w0BAQEFAAOCAQ8AMIIBCgKCAQEAmGmg1LW9b7Lf
8zDD83yBDTEkt+FOxKJZqF4veWc5KZsQj9HfnUS2e5nj/E+JImlGPsQuoiosLuXD
BVBNAMcUFa11buFMGMeEMwiTmCXoXRrXQmH0qjpOfKgYc5gHG3BsRGaRrf7VR4eg
ofNMG9wUBw4/g/TT7+bQJdA4NfE7Y4d5gEryZiBGB/swaX6Jp/8MF4TgUmOWmalK
dZCKyb4sPGQFRTtElk67F7vU+wdGcrcOx1tDcIB0ncjLPMnaFicagl+daWGsKqTh
counQb6QJtYHa91KvCfKWocMxQ7OIbB5UARLPmC4CJ1/f8YFm35ebfzAeULYdGXu
jE9CLor0OwIDAQABo4IBXzCCAVswDgYDVR0PAQH/BAQDAgGGMB0GA1UdJQQWMBQG
CCsGAQUFBwMBBggrBgEFBQcDAjASBgNVHRMBAf8ECDAGAQH/AgEAMB0GA1UdDgQW
BBSH5Zq7a7B/t95GfJWkDBpA8HHqdjAfBgNVHSMEGDAWgBSP8Et/qC5FJK5NUPpj
move4t0bvDB7BggrBgEFBQcBAQRvMG0wLgYIKwYBBQUHMAGGImh0dHA6Ly9vY3Nw
Mi5nbG9iYWxzaWduLmNvbS9yb290cjMwOwYIKwYBBQUHMAKGL2h0dHA6Ly9zZWN1
cmUuZ2xvYmFsc2lnbi5jb20vY2FjZXJ0L3Jvb3QtcjMuY3J0MDYGA1UdHwQvMC0w
K6ApoCeGJWh0dHA6Ly9jcmwuZ2xvYmFsc2lnbi5jb20vcm9vdC1yMy5jcmwwIQYD
VR0gBBowGDAIBgZngQwBAgIwDAYKKwYBBAGgMgoBAjANBgkqhkiG9w0BAQsFAAOC
AQEAKRic9/f+nmhQU/wz04APZLjgG5OgsuUOyUEZjKVhNGDwxGTvKhyXGGAMW2B/
3bRi+aElpXwoxu3pL6fkElbX3B0BeS5LoDtxkyiVEBMZ8m+sXbocwlPyxrPbX6mY
0rVIvnuUeBH8X0L5IwfpNVvKnBIilTbcebfHyXkPezGwz7E1yhUULjJFm2bt0SdX
y+4X/WeiiYIv+fTVgZZgl+/2MKIsu/qdBJc3f3TvJ8nz+Eax1zgZmww+RSQWeOj3
15Iw6Z5FX+NwzY/Ab+9PosR5UosSeq+9HhtaxZttXG1nVh+avYPGYddWmiMT90J5
ZgKnO/Fx2hBgTxhOTMYaD312kg==
-----END CERTIFICATE-----

-----BEGIN CERTIFICATE-----
MIIDXzCCAkegAwIBAgILBAAAAAABIVhTCKIwDQYJKoZIhvcNAQELBQAwTDEgMB4G
A1UECxMXR2xvYmFsU2lnbiBSb290IENBIC0gUjMxEzARBgNVBAoTCkdsb2JhbFNp
Z24xEzARBgNVBAMTCkdsb2JhbFNpZ24wHhcNMDkwMzE4MTAwMDAwWhcNMjkwMzE4
MTAwMDAwWjBMMSAwHgYDVQQLExdHbG9iYWxTaWduIFJvb3QgQ0EgLSBSMzETMBEG
A1UEChMKR2xvYmFsU2lnbjETMBEGA1UEAxMKR2xvYmFsU2lnbjCCASIwDQYJKoZI
hvcNAQEBBQADggEPADCCAQoCggEBAMwldpB5BngiFvXAg7aEyiie/QV2EcWtiHL8
RgJDx7KKnQRfJMsuS+FggkbhUqsMgUdwbN1k0ev1LKMPgj0MK66X17YUhhB5uzsT
gHeMCOFJ0mpiLx9e+pZo34knlTifBtc+ycsmWQ1z3rDI6SYOgxXG71uL0gRgykmm
KPZpO/bLyCiR5Z2KYVc3rHQU3HTgOu5yLy6c+9C7v/U9AOEGM+iCK65TpjoWc4zd
QQ4gOsC0p6Hpsk+QLjJg6VfLuQSSaGjlOCZgdbKfd/+RFO+uIEn8rUAVSNECMWEZ
XriX7613t2Saer9fwRPvm2L7DWzgVGkWqQPabumDk3F2xmmFghcCAwEAAaNCMEAw
DgYDVR0PAQH/BAQDAgEGMA8GA1UdEwEB/wQFMAMBAf8wHQYDVR0OBBYEFI/wS3+o
LkUkrk1Q+mOai97i3Ru8MA0GCSqGSIb3DQEBCwUAA4IBAQBLQNvAUKr+yAzv95ZU
RUm7lgAJQayzE4aGKAczymvmdLm6AC2upArT9fHxD4q/c2dKg8dEe3jgr25sbwMp
jjM5RcOO5LlXbKr8EpbsU8Yt5CRsuZRj+9xTaGdWPoO4zzUhw8lo/s7awlOqzJCK
6fBdRoyV3XpYKBovHd7NADdBj+1EbddTKJd+82cEHhXXipa0095MJ6RMG3NzdvQX
mcIfeg7jLQitChws/zyrVQ4PkX4268NXSb7hLi18YIvDQVETI53O9zJrlAGomecs
Mx86OyXShkDOOyyGeMlhLxS67ttVb9+E7gUJTb0o2HLO02JQZR7rkpeDMdmztcpH
WD9f
-----END CERTIFICATE-----`;
	exports.default = {
		RedisCloudFixed: { ca: RedisCloudCA },
		RedisCloudFlexible: { ca: RedisCloudCA }
	};
}));
// ../../node_modules/.pnpm/ioredis@5.11.1_supports-color@10.2.2/node_modules/ioredis/built/utils/index.js
var require_utils = /* @__PURE__ */ __commonJSMin(((exports) => {
	Object.defineProperty(exports, "__esModule", { value: true });
	exports.noop = exports.isArguments = exports.defaults = exports.Debug = exports.getPackageMeta = exports.zipMap = exports.CONNECTION_CLOSED_ERROR_MSG = exports.shuffle = exports.sample = exports.resolveTLSProfile = exports.parseURL = exports.optimizeErrorStack = exports.toArg = exports.convertMapToArray = exports.convertObjectToArray = exports.timeout = exports.packObject = exports.isInt = exports.wrapMultiResult = exports.convertBufferToString = void 0;
	var fs_1 = (init_fs(), __requireESM(fs_exports));
	var path_1 = require_builtin_esm_external_require_path();
	var lodash_1 = require_lodash();
	Object.defineProperty(exports, "defaults", {
		enumerable: true,
		get: function() {
			return lodash_1.defaults;
		}
	});
	Object.defineProperty(exports, "isArguments", {
		enumerable: true,
		get: function() {
			return lodash_1.isArguments;
		}
	});
	Object.defineProperty(exports, "noop", {
		enumerable: true,
		get: function() {
			return lodash_1.noop;
		}
	});
	exports.Debug = require_debug().default;
	var TLSProfiles_1 = require_TLSProfiles();
	/**
	* Convert a buffer to string, supports buffer array
	*
	* @example
	* ```js
	* const input = [Buffer.from('foo'), [Buffer.from('bar')]]
	* const res = convertBufferToString(input, 'utf8')
	* expect(res).to.eql(['foo', ['bar']])
	* ```
	*/
	function convertBufferToString(value, encoding) {
		if (value instanceof Buffer) return value.toString(encoding);
		if (Array.isArray(value)) {
			const length = value.length;
			const res = Array(length);
			for (let i = 0; i < length; ++i) res[i] = value[i] instanceof Buffer && encoding === "utf8" ? value[i].toString() : convertBufferToString(value[i], encoding);
			return res;
		}
		return value;
	}
	exports.convertBufferToString = convertBufferToString;
	/**
	* Convert a list of results to node-style
	*
	* @example
	* ```js
	* const input = ['a', 'b', new Error('c'), 'd']
	* const output = exports.wrapMultiResult(input)
	* expect(output).to.eql([[null, 'a'], [null, 'b'], [new Error('c')], [null, 'd'])
	* ```
	*/
	function wrapMultiResult(arr) {
		if (!arr) return null;
		const result = [];
		const length = arr.length;
		for (let i = 0; i < length; ++i) {
			const item = arr[i];
			if (item instanceof Error) result.push([item]);
			else result.push([null, item]);
		}
		return result;
	}
	exports.wrapMultiResult = wrapMultiResult;
	/**
	* Detect if the argument is a int
	* @example
	* ```js
	* > isInt('123')
	* true
	* > isInt('123.3')
	* false
	* > isInt('1x')
	* false
	* > isInt(123)
	* true
	* > isInt(true)
	* false
	* ```
	*/
	function isInt(value) {
		const x = parseFloat(value);
		return !isNaN(value) && (x | 0) === x;
	}
	exports.isInt = isInt;
	/**
	* Pack an array to an Object
	*
	* @example
	* ```js
	* > packObject(['a', 'b', 'c', 'd'])
	* { a: 'b', c: 'd' }
	* ```
	*/
	function packObject(array) {
		const result = {};
		const length = array.length;
		for (let i = 1; i < length; i += 2) result[array[i - 1]] = array[i];
		return result;
	}
	exports.packObject = packObject;
	/**
	* Return a callback with timeout
	*/
	function timeout(callback, timeout) {
		let timer = null;
		const run = function() {
			if (timer) {
				clearTimeout(timer);
				timer = null;
				callback.apply(this, arguments);
			}
		};
		timer = setTimeout(run, timeout, /* @__PURE__ */ new Error("timeout"));
		return run;
	}
	exports.timeout = timeout;
	/**
	* Convert an object to an array
	* @example
	* ```js
	* > convertObjectToArray({ a: '1' })
	* ['a', '1']
	* ```
	*/
	function convertObjectToArray(obj) {
		const result = [];
		const keys = Object.keys(obj);
		for (let i = 0, l = keys.length; i < l; i++) result.push(keys[i], obj[keys[i]]);
		return result;
	}
	exports.convertObjectToArray = convertObjectToArray;
	/**
	* Convert a map to an array
	* @example
	* ```js
	* > convertMapToArray(new Map([[1, '2']]))
	* [1, '2']
	* ```
	*/
	function convertMapToArray(map) {
		const result = [];
		let pos = 0;
		map.forEach(function(value, key) {
			result[pos] = key;
			result[pos + 1] = value;
			pos += 2;
		});
		return result;
	}
	exports.convertMapToArray = convertMapToArray;
	/**
	* Convert a non-string arg to a string
	*/
	function toArg(arg) {
		if (arg === null || typeof arg === "undefined") return "";
		return String(arg);
	}
	exports.toArg = toArg;
	/**
	* Optimize error stack
	*
	* @param error actually error
	* @param friendlyStack the stack that more meaningful
	* @param filterPath only show stacks with the specified path
	*/
	function optimizeErrorStack(error, friendlyStack, filterPath) {
		const stacks = friendlyStack.split("\n");
		let lines = "";
		let i = 1;
		for (; i < stacks.length; ++i) if (stacks[i].indexOf(filterPath) === -1) break;
		for (let j = i; j < stacks.length; ++j) lines += "\n" + stacks[j];
		if (error.stack) {
			const pos = error.stack.indexOf("\n");
			error.stack = error.stack.slice(0, pos) + lines;
		}
		return error;
	}
	exports.optimizeErrorStack = optimizeErrorStack;
	/**
	* Parse the redis protocol url
	*/
	function parseURL(url) {
		if (isInt(url)) return { port: url };
		const rawUrl = url;
		const hasProtocol = /^rediss?:\/\//i.test(rawUrl);
		const isProtocolRelative = rawUrl.startsWith("//");
		if (rawUrl[0] === "/" && !isProtocolRelative) {
			const qIdx = rawUrl.indexOf("?");
			const result = { path: qIdx === -1 ? rawUrl : rawUrl.slice(0, qIdx) };
			if (qIdx !== -1) {
				const options = {};
				new URLSearchParams(rawUrl.slice(qIdx + 1)).forEach((value, key) => {
					options[key] = parseURLQueryItem(key, value);
				});
				(0, lodash_1.defaults)(result, options);
			}
			return result;
		}
		let parsed;
		if (hasProtocol) parsed = new URL(rawUrl);
		else if (isProtocolRelative) parsed = new URL("redis:" + rawUrl);
		else parsed = new URL("redis://" + rawUrl);
		const options = {};
		parsed.searchParams.forEach((value, key) => {
			options[key] = parseURLQueryItem(key, value);
		});
		const result = {};
		if (parsed.username || parsed.password) {
			result.username = decodeURIComponent(parsed.username);
			result.password = decodeURIComponent(parsed.password);
		}
		if (parsed.pathname && parsed.pathname !== "/") {
			if (hasProtocol || isProtocolRelative) {
				if (parsed.pathname.length > 1) result.db = parsed.pathname.slice(1);
			} else result.path = parsed.pathname;
		}
		if (parsed.hostname) result.host = parsed.hostname.replace(/^\[|\]$/g, "");
		if (parsed.port) result.port = parsed.port;
		(0, lodash_1.defaults)(result, options);
		return result;
	}
	exports.parseURL = parseURL;
	function parseURLQueryItem(key, value) {
		if (key === "family") {
			const intFamily = Number.parseInt(value, 10);
			if (!Number.isNaN(intFamily)) return intFamily;
		}
		return value;
	}
	/**
	* Resolve TLS profile shortcut in connection options
	*/
	function resolveTLSProfile(options) {
		let tls = options === null || options === void 0 ? void 0 : options.tls;
		if (typeof tls === "string") tls = { profile: tls };
		const profile = TLSProfiles_1.default[tls === null || tls === void 0 ? void 0 : tls.profile];
		if (profile) {
			tls = Object.assign({}, profile, tls);
			delete tls.profile;
			options = Object.assign({}, options, { tls });
		}
		return options;
	}
	exports.resolveTLSProfile = resolveTLSProfile;
	/**
	* Get a random element from `array`
	*/
	function sample(array, from = 0) {
		const length = array.length;
		if (from >= length) return null;
		return array[from + Math.floor(Math.random() * (length - from))];
	}
	exports.sample = sample;
	/**
	* Shuffle the array using the Fisher-Yates Shuffle.
	* This method will mutate the original array.
	*/
	function shuffle(array) {
		let counter = array.length;
		while (counter > 0) {
			const index = Math.floor(Math.random() * counter);
			counter--;
			[array[counter], array[index]] = [array[index], array[counter]];
		}
		return array;
	}
	exports.shuffle = shuffle;
	/**
	* Error message for connection being disconnected
	*/
	exports.CONNECTION_CLOSED_ERROR_MSG = "Connection is closed.";
	function zipMap(keys, values) {
		const map = /* @__PURE__ */ new Map();
		keys.forEach((key, index) => {
			map.set(key, values[index]);
		});
		return map;
	}
	exports.zipMap = zipMap;
	/**
	* Memoized package metadata to avoid repeated file system reads.
	*
	* @internal
	*/
	var cachedPackageMeta = null;
	/**
	* Retrieves cached package metadata from package.json.
	*
	* @internal
	* @returns {Promise<{version: string} | null>} Package metadata or null if unavailable
	*/
	async function getPackageMeta() {
		if (cachedPackageMeta) return cachedPackageMeta;
		try {
			const filePath = (0, path_1.resolve)(__dirname, "..", "..", "package.json");
			const data = await fs_1.promises.readFile(filePath, "utf8");
			cachedPackageMeta = { version: JSON.parse(data).version };
			return cachedPackageMeta;
		} catch (err) {
			cachedPackageMeta = { version: "error-fetching-version" };
			return cachedPackageMeta;
		}
	}
	exports.getPackageMeta = getPackageMeta;
}));
// ../../node_modules/.pnpm/ioredis@5.11.1_supports-color@10.2.2/node_modules/ioredis/built/utils/argumentParsers.js
var require_argumentParsers = /* @__PURE__ */ __commonJSMin(((exports) => {
	Object.defineProperty(exports, "__esModule", { value: true });
	exports.parseBlockOption = exports.parseSecondsArgument = void 0;
	/**
	* Parses a command parameter to a number.
	* @param arg - The command parameter to parse (number, string, or Buffer)
	* @returns The parsed number, or undefined if parsing fails or arg is undefined
	*/
	var parseNumberArgument = (arg) => {
		if (typeof arg === "number") return arg;
		if (Buffer.isBuffer(arg)) return parseNumberArgument(arg.toString());
		if (typeof arg === "string") {
			const value = Number(arg);
			return Number.isFinite(value) ? value : void 0;
		}
	};
	/**
	* Parses a command parameter to a string.
	* @param arg - The command parameter to parse (string or Buffer)
	* @returns The parsed string, or undefined if arg is not a string/Buffer or is undefined
	*/
	var parseStringArgument = (arg) => {
		if (typeof arg === "string") return arg;
		if (Buffer.isBuffer(arg)) return arg.toString();
	};
	/**
	* Parses a command parameter as seconds and converts to milliseconds.
	* @param arg - The command parameter representing seconds
	* @returns The value in milliseconds, 0 if value is <= 0, or undefined if parsing fails
	*/
	var parseSecondsArgument = (arg) => {
		const value = parseNumberArgument(arg);
		if (value === void 0) return;
		if (value <= 0) return 0;
		return value * 1e3;
	};
	exports.parseSecondsArgument = parseSecondsArgument;
	/**
	* Parses the BLOCK option from Redis command arguments (e.g., XREAD, XREADGROUP).
	* @param args - Array of command parameters to search for the BLOCK option
	* @returns The block duration in milliseconds, 0 if duration is <= 0,
	*          null if BLOCK option is not found, or undefined if BLOCK is found but duration is invalid
	*/
	var parseBlockOption = (args) => {
		for (let i = 0; i < args.length; i++) {
			const token = parseStringArgument(args[i]);
			if (token && token.toLowerCase() === "block") {
				const duration = parseNumberArgument(args[i + 1]);
				if (duration === void 0) return;
				if (duration <= 0) return 0;
				return duration;
			}
		}
		return null;
	};
	exports.parseBlockOption = parseBlockOption;
}));
// ../../node_modules/.pnpm/ioredis@5.11.1_supports-color@10.2.2/node_modules/ioredis/built/Command.js
var require_Command = /* @__PURE__ */ __commonJSMin(((exports) => {
	Object.defineProperty(exports, "__esModule", { value: true });
	var commands_1 = require_built$2();
	var calculateSlot = require_lib();
	var standard_as_callback_1 = require_built$1();
	var utils_1 = require_utils();
	var argumentParsers_1 = require_argumentParsers();
	/**
	* Command instance
	*
	* It's rare that you need to create a Command instance yourself.
	*
	* ```js
	* var infoCommand = new Command('info', null, function (err, result) {
	*   console.log('result', result);
	* });
	*
	* redis.sendCommand(infoCommand);
	*
	* // When no callback provided, Command instance will have a `promise` property,
	* // which will resolve/reject with the result of the command.
	* var getCommand = new Command('get', ['foo']);
	* getCommand.promise.then(function (result) {
	*   console.log('result', result);
	* });
	* ```
	*/
	var Command = class Command {
		/**
		* Creates an instance of Command.
		* @param name Command name
		* @param args An array of command arguments
		* @param options
		* @param callback The callback that handles the response.
		* If omit, the response will be handled via Promise
		*/
		constructor(name, args = [], options = {}, callback) {
			this.name = name;
			this.inTransaction = false;
			this.isTraced = false;
			this.isResolved = false;
			this.transformed = false;
			this.replyEncoding = options.replyEncoding;
			this.errorStack = options.errorStack;
			this.args = args.flat();
			this.callback = callback;
			this.initPromise();
			if (options.keyPrefix) {
				const isBufferKeyPrefix = options.keyPrefix instanceof Buffer;
				let keyPrefixBuffer = isBufferKeyPrefix ? options.keyPrefix : null;
				this._iterateKeys((key) => {
					if (key instanceof Buffer) {
						if (keyPrefixBuffer === null) keyPrefixBuffer = Buffer.from(options.keyPrefix);
						return Buffer.concat([keyPrefixBuffer, key]);
					} else if (isBufferKeyPrefix) return Buffer.concat([options.keyPrefix, Buffer.from(String(key))]);
					return options.keyPrefix + key;
				});
			}
			if (options.readOnly) this.isReadOnly = true;
		}
		/**
		* Check whether the command has the flag
		*/
		static checkFlag(flagName, commandName) {
			commandName = commandName.toLowerCase();
			return !!this.getFlagMap()[flagName][commandName];
		}
		static setArgumentTransformer(name, func) {
			this._transformer.argument[name] = func;
		}
		static setReplyTransformer(name, func) {
			this._transformer.reply[name] = func;
		}
		static getFlagMap() {
			if (!this.flagMap) this.flagMap = Object.keys(Command.FLAGS).reduce((map, flagName) => {
				map[flagName] = {};
				Command.FLAGS[flagName].forEach((commandName) => {
					map[flagName][commandName] = true;
				});
				return map;
			}, {});
			return this.flagMap;
		}
		getSlot() {
			if (typeof this.slot === "undefined") {
				const key = this.getKeys()[0];
				this.slot = key == null ? null : calculateSlot(key);
			}
			return this.slot;
		}
		getKeys() {
			return this._iterateKeys();
		}
		/**
		* Convert command to writable buffer or string
		*/
		toWritable(_socket) {
			let result;
			const commandStr = "*" + (this.args.length + 1) + "\r\n$" + Buffer.byteLength(this.name) + "\r\n" + this.name + "\r\n";
			if (this.bufferMode) {
				const buffers = new MixedBuffers();
				buffers.push(commandStr);
				for (let i = 0; i < this.args.length; ++i) {
					const arg = this.args[i];
					if (arg instanceof Buffer) {
						if (arg.length === 0) buffers.push("$0\r\n\r\n");
						else {
							buffers.push("$" + arg.length + "\r\n");
							buffers.push(arg);
							buffers.push("\r\n");
						}
					} else buffers.push("$" + Buffer.byteLength(arg) + "\r\n" + arg + "\r\n");
				}
				result = buffers.toBuffer();
			} else {
				result = commandStr;
				for (let i = 0; i < this.args.length; ++i) {
					const arg = this.args[i];
					result += "$" + Buffer.byteLength(arg) + "\r\n" + arg + "\r\n";
				}
			}
			return result;
		}
		stringifyArguments() {
			for (let i = 0; i < this.args.length; ++i) {
				const arg = this.args[i];
				if (typeof arg === "string") {} else if (arg instanceof Buffer) this.bufferMode = true;
				else this.args[i] = (0, utils_1.toArg)(arg);
			}
		}
		/**
		* Convert buffer/buffer[] to string/string[],
		* and apply reply transformer.
		*/
		transformReply(result) {
			if (this.replyEncoding) result = (0, utils_1.convertBufferToString)(result, this.replyEncoding);
			const transformer = Command._transformer.reply[this.name];
			if (transformer) result = transformer(result);
			return result;
		}
		/**
		* Set the wait time before terminating the attempt to execute a command
		* and generating an error.
		*/
		setTimeout(ms) {
			if (!this._commandTimeoutTimer) this._commandTimeoutTimer = setTimeout(() => {
				if (!this.isResolved) this.reject(/* @__PURE__ */ new Error("Command timed out"));
			}, ms);
		}
		/**
		* Set a timeout for blocking commands.
		* When the timeout expires, the command resolves with null (matching Redis behavior).
		* This handles the case of undetectable network failures (e.g., docker network disconnect)
		* where the TCP connection becomes a zombie and no close event fires.
		*/
		setBlockingTimeout(ms) {
			if (ms <= 0) return;
			if (this._blockingTimeoutTimer) {
				clearTimeout(this._blockingTimeoutTimer);
				this._blockingTimeoutTimer = void 0;
			}
			const now = Date.now();
			if (this._blockingDeadline === void 0) this._blockingDeadline = now + ms;
			const remaining = this._blockingDeadline - now;
			if (remaining <= 0) {
				this.resolve(null);
				return;
			}
			this._blockingTimeoutTimer = setTimeout(() => {
				if (this.isResolved) {
					this._blockingTimeoutTimer = void 0;
					return;
				}
				this._blockingTimeoutTimer = void 0;
				this.resolve(null);
			}, remaining);
		}
		/**
		* Extract the blocking timeout from the command arguments.
		*
		* @returns The timeout in seconds, null for indefinite blocking (timeout of 0),
		*          or undefined if this is not a blocking command
		*/
		extractBlockingTimeout() {
			const args = this.args;
			if (!args || args.length === 0) return;
			const name = this.name.toLowerCase();
			if (Command.checkFlag("LAST_ARG_TIMEOUT_COMMANDS", name)) return (0, argumentParsers_1.parseSecondsArgument)(args[args.length - 1]);
			if (Command.checkFlag("FIRST_ARG_TIMEOUT_COMMANDS", name)) return (0, argumentParsers_1.parseSecondsArgument)(args[0]);
			if (Command.checkFlag("BLOCK_OPTION_COMMANDS", name)) return (0, argumentParsers_1.parseBlockOption)(args);
		}
		/**
		* Clear the command and blocking timers
		*/
		_clearTimers() {
			const existingTimer = this._commandTimeoutTimer;
			if (existingTimer) {
				clearTimeout(existingTimer);
				delete this._commandTimeoutTimer;
			}
			const blockingTimer = this._blockingTimeoutTimer;
			if (blockingTimer) {
				clearTimeout(blockingTimer);
				delete this._blockingTimeoutTimer;
			}
		}
		initPromise() {
			const promise = new Promise((resolve, reject) => {
				if (!this.transformed) {
					this.transformed = true;
					const transformer = Command._transformer.argument[this.name];
					if (transformer) this.args = transformer(this.args);
					this.stringifyArguments();
				}
				this.resolve = this._convertValue(resolve);
				this.reject = (err) => {
					this._clearTimers();
					if (this.errorStack) reject((0, utils_1.optimizeErrorStack)(err, this.errorStack.stack, __dirname));
					else reject(err);
				};
			});
			this.promise = (0, standard_as_callback_1.default)(promise, this.callback);
		}
		/**
		* Iterate through the command arguments that are considered keys.
		*/
		_iterateKeys(transform = (key) => key) {
			if (typeof this.keys === "undefined") {
				this.keys = [];
				if ((0, commands_1.exists)(this.name, { caseInsensitive: true })) {
					const keyIndexes = (0, commands_1.getKeyIndexes)(this.name, this.args, { nameCaseInsensitive: true });
					for (const index of keyIndexes) {
						this.args[index] = transform(this.args[index]);
						this.keys.push(this.args[index]);
					}
				}
			}
			return this.keys;
		}
		/**
		* Convert the value from buffer to the target encoding.
		*/
		_convertValue(resolve) {
			return (value) => {
				try {
					this._clearTimers();
					resolve(this.transformReply(value));
					this.isResolved = true;
				} catch (err) {
					this.reject(err);
				}
				return this.promise;
			};
		}
	};
	exports.default = Command;
	Command.FLAGS = {
		VALID_IN_SUBSCRIBER_MODE: [
			"subscribe",
			"psubscribe",
			"unsubscribe",
			"punsubscribe",
			"ssubscribe",
			"sunsubscribe",
			"ping",
			"quit"
		],
		VALID_IN_MONITOR_MODE: ["monitor", "auth"],
		ENTER_SUBSCRIBER_MODE: [
			"subscribe",
			"psubscribe",
			"ssubscribe"
		],
		EXIT_SUBSCRIBER_MODE: [
			"unsubscribe",
			"punsubscribe",
			"sunsubscribe"
		],
		WILL_DISCONNECT: ["quit"],
		HANDSHAKE_COMMANDS: [
			"auth",
			"select",
			"client",
			"readonly",
			"info"
		],
		IGNORE_RECONNECT_ON_ERROR: ["client"],
		BLOCKING_COMMANDS: [
			"blpop",
			"brpop",
			"brpoplpush",
			"blmove",
			"bzpopmin",
			"bzpopmax",
			"bzmpop",
			"blmpop",
			"xread",
			"xreadgroup"
		],
		LAST_ARG_TIMEOUT_COMMANDS: [
			"blpop",
			"brpop",
			"brpoplpush",
			"blmove",
			"bzpopmin",
			"bzpopmax"
		],
		FIRST_ARG_TIMEOUT_COMMANDS: ["bzmpop", "blmpop"],
		BLOCK_OPTION_COMMANDS: ["xread", "xreadgroup"]
	};
	Command._transformer = {
		argument: {},
		reply: {}
	};
	var msetArgumentTransformer = function(args) {
		if (args.length === 1) {
			if (args[0] instanceof Map) return (0, utils_1.convertMapToArray)(args[0]);
			if (typeof args[0] === "object" && args[0] !== null) return (0, utils_1.convertObjectToArray)(args[0]);
		}
		return args;
	};
	var hsetArgumentTransformer = function(args) {
		if (args.length === 2) {
			if (args[1] instanceof Map) return [args[0]].concat((0, utils_1.convertMapToArray)(args[1]));
			if (typeof args[1] === "object" && args[1] !== null) return [args[0]].concat((0, utils_1.convertObjectToArray)(args[1]));
		}
		return args;
	};
	Command.setArgumentTransformer("mset", msetArgumentTransformer);
	Command.setArgumentTransformer("msetnx", msetArgumentTransformer);
	Command.setArgumentTransformer("hset", hsetArgumentTransformer);
	Command.setArgumentTransformer("hmset", hsetArgumentTransformer);
	Command.setReplyTransformer("hgetall", function(result) {
		if (Array.isArray(result)) {
			const obj = {};
			for (let i = 0; i < result.length; i += 2) {
				const key = result[i];
				const value = result[i + 1];
				if (key in obj) Object.defineProperty(obj, key, {
					value,
					configurable: true,
					enumerable: true,
					writable: true
				});
				else obj[key] = value;
			}
			return obj;
		}
		return result;
	});
	var MixedBuffers = class {
		constructor() {
			this.length = 0;
			this.items = [];
		}
		push(x) {
			this.length += Buffer.byteLength(x);
			this.items.push(x);
		}
		toBuffer() {
			const result = Buffer.allocUnsafe(this.length);
			let offset = 0;
			for (const item of this.items) {
				const length = Buffer.byteLength(item);
				Buffer.isBuffer(item) ? item.copy(result, offset) : result.write(item, offset, length);
				offset += length;
			}
			return result;
		}
	};
}));
// ../../node_modules/.pnpm/ioredis@5.11.1_supports-color@10.2.2/node_modules/ioredis/built/errors/ClusterAllFailedError.js
var require_ClusterAllFailedError = /* @__PURE__ */ __commonJSMin(((exports) => {
	Object.defineProperty(exports, "__esModule", { value: true });
	var redis_errors_1 = require_redis_errors();
	var ClusterAllFailedError = class extends redis_errors_1.RedisError {
		constructor(message, lastNodeError) {
			super(message);
			this.lastNodeError = lastNodeError;
			Error.captureStackTrace(this, this.constructor);
		}
		get name() {
			return this.constructor.name;
		}
	};
	exports.default = ClusterAllFailedError;
	ClusterAllFailedError.defaultMessage = "Failed to refresh slots cache.";
}));
// builtin:esm-external-require-stream
var require_builtin_esm_external_require_stream = /* @__PURE__ */ __commonJSMin(((exports, module) => {
	module.exports = m$6.default;
}));
// ../../node_modules/.pnpm/ioredis@5.11.1_supports-color@10.2.2/node_modules/ioredis/built/ScanStream.js
var require_ScanStream = /* @__PURE__ */ __commonJSMin(((exports) => {
	Object.defineProperty(exports, "__esModule", { value: true });
	var stream_1 = require_builtin_esm_external_require_stream();
	/**
	* Convenient class to convert the process of scanning keys to a readable stream.
	*/
	var ScanStream = class extends stream_1.Readable {
		constructor(opt) {
			super(opt);
			this.opt = opt;
			this._redisCursor = "0";
			this._redisDrained = false;
		}
		_read() {
			if (this._redisDrained) {
				this.push(null);
				return;
			}
			const args = [this._redisCursor];
			if (this.opt.key) args.unshift(this.opt.key);
			if (this.opt.match) args.push("MATCH", this.opt.match);
			if (this.opt.type) args.push("TYPE", this.opt.type);
			if (this.opt.count) args.push("COUNT", String(this.opt.count));
			if (this.opt.noValues) args.push("NOVALUES");
			this.opt.redis[this.opt.command](args, (err, res) => {
				if (err) {
					this.emit("error", err);
					return;
				}
				this._redisCursor = res[0] instanceof Buffer ? res[0].toString() : res[0];
				if (this._redisCursor === "0") this._redisDrained = true;
				this.push(res[1]);
			});
		}
		close() {
			this._redisDrained = true;
		}
	};
	exports.default = ScanStream;
}));
// builtin:esm-external-require-buffer
var require_builtin_esm_external_require_buffer = /* @__PURE__ */ __commonJSMin(((exports, module) => {
	module.exports = m$5.default;
}));
// ../../node_modules/.pnpm/ioredis@5.11.1_supports-color@10.2.2/node_modules/ioredis/built/autoPipelining.js
var require_autoPipelining = /* @__PURE__ */ __commonJSMin(((exports) => {
	Object.defineProperty(exports, "__esModule", { value: true });
	exports.executeWithAutoPipelining = exports.getFirstValueInFlattenedArray = exports.shouldUseAutoPipelining = exports.notAllowedAutoPipelineCommands = exports.kCallbacks = exports.kExec = void 0;
	var lodash_1 = require_lodash();
	var calculateSlot = require_lib();
	var standard_as_callback_1 = require_built$1();
	var commands_1 = require_built$2();
	exports.kExec = Symbol("exec");
	exports.kCallbacks = Symbol("callbacks");
	exports.notAllowedAutoPipelineCommands = [
		"auth",
		"info",
		"script",
		"quit",
		"cluster",
		"pipeline",
		"multi",
		"subscribe",
		"psubscribe",
		"unsubscribe",
		"unpsubscribe",
		"select",
		"client"
	];
	function executeAutoPipeline(client, slotKey) {
		if (client._runningAutoPipelines.has(slotKey)) return;
		if (!client._autoPipelines.has(slotKey)) return;
		client._runningAutoPipelines.add(slotKey);
		const pipeline = client._autoPipelines.get(slotKey);
		client._autoPipelines.delete(slotKey);
		const callbacks = pipeline[exports.kCallbacks];
		pipeline[exports.kCallbacks] = null;
		pipeline.exec(function(err, results) {
			client._runningAutoPipelines.delete(slotKey);
			if (err) for (let i = 0; i < callbacks.length; i++) process.nextTick(callbacks[i], err);
			else for (let i = 0; i < callbacks.length; i++) process.nextTick(callbacks[i], ...results[i]);
			if (client._autoPipelines.has(slotKey)) executeAutoPipeline(client, slotKey);
		});
	}
	function shouldUseAutoPipelining(client, functionName, commandName) {
		return functionName && client.options.enableAutoPipelining && !client.isPipeline && !exports.notAllowedAutoPipelineCommands.includes(commandName) && !client.options.autoPipeliningIgnoredCommands.includes(commandName);
	}
	exports.shouldUseAutoPipelining = shouldUseAutoPipelining;
	function getFirstValueInFlattenedArray(args) {
		for (let i = 0; i < args.length; i++) {
			const arg = args[i];
			if (typeof arg === "string") return arg;
			else if (Array.isArray(arg) || (0, lodash_1.isArguments)(arg)) {
				if (arg.length === 0) continue;
				return arg[0];
			}
			const flattened = [arg].flat();
			if (flattened.length > 0) return flattened[0];
		}
	}
	exports.getFirstValueInFlattenedArray = getFirstValueInFlattenedArray;
	function getFirstKeyForCommand(commandName, args) {
		if ((0, commands_1.exists)(commandName, { caseInsensitive: true })) {
			const flattenedArgs = args.flat();
			const keyIndexes = (0, commands_1.getKeyIndexes)(commandName, flattenedArgs, { nameCaseInsensitive: true });
			if (keyIndexes.length) return flattenedArgs[keyIndexes[0]];
		}
		return getFirstValueInFlattenedArray(args);
	}
	function executeWithAutoPipelining(client, functionName, commandName, args, callback) {
		if (client.isCluster && !client.slots.length) {
			if (client.status === "wait") client.connect().catch(lodash_1.noop);
			return (0, standard_as_callback_1.default)(new Promise(function(resolve, reject) {
				client.delayUntilReady((err) => {
					if (err) {
						reject(err);
						return;
					}
					executeWithAutoPipelining(client, functionName, commandName, args, null).then(resolve, reject);
				});
			}), callback);
		}
		const prefix = client.options.keyPrefix || "";
		let slotKey = client.isCluster ? client.slots[calculateSlot(`${prefix}${getFirstKeyForCommand(commandName, args)}`)].join(",") : "main";
		if (client.isCluster && client.options.scaleReads !== "master") {
			const isReadOnly = (0, commands_1.exists)(commandName) && (0, commands_1.hasFlag)(commandName, "readonly");
			slotKey += isReadOnly ? ":read" : ":write";
		}
		if (!client._autoPipelines.has(slotKey)) {
			const pipeline = client.pipeline();
			pipeline[exports.kExec] = false;
			pipeline[exports.kCallbacks] = [];
			client._autoPipelines.set(slotKey, pipeline);
		}
		const pipeline = client._autoPipelines.get(slotKey);
		if (!pipeline[exports.kExec]) {
			pipeline[exports.kExec] = true;
			setImmediate(executeAutoPipeline, client, slotKey);
		}
		const autoPipelinePromise = new Promise(function(resolve, reject) {
			pipeline[exports.kCallbacks].push(function(err, value) {
				if (err) {
					reject(err);
					return;
				}
				resolve(value);
			});
			if (functionName === "call") args.unshift(commandName);
			pipeline[functionName](...args);
		});
		return (0, standard_as_callback_1.default)(autoPipelinePromise, callback);
	}
	exports.executeWithAutoPipelining = executeWithAutoPipelining;
}));
// ../../node_modules/.pnpm/ioredis@5.11.1_supports-color@10.2.2/node_modules/ioredis/built/Script.js
var require_Script = /* @__PURE__ */ __commonJSMin(((exports) => {
	Object.defineProperty(exports, "__esModule", { value: true });
	var crypto_1 = require_builtin_esm_external_require_crypto();
	var Command_1 = require_Command();
	var standard_as_callback_1 = require_built$1();
	var Script = class {
		constructor(lua, numberOfKeys = null, keyPrefix = "", readOnly = false) {
			this.lua = lua;
			this.numberOfKeys = numberOfKeys;
			this.keyPrefix = keyPrefix;
			this.readOnly = readOnly;
			this.sha = (0, crypto_1.createHash)("sha1").update(lua).digest("hex");
			const sha = this.sha;
			const socketHasScriptLoaded = /* @__PURE__ */ new WeakSet();
			this.Command = class CustomScriptCommand extends Command_1.default {
				toWritable(socket) {
					const origReject = this.reject;
					this.reject = (err) => {
						if (err.message.indexOf("NOSCRIPT") !== -1) socketHasScriptLoaded.delete(socket);
						origReject.call(this, err);
					};
					if (!socketHasScriptLoaded.has(socket)) {
						socketHasScriptLoaded.add(socket);
						this.name = "eval";
						this.args[0] = lua;
					} else if (this.name === "eval") {
						this.name = "evalsha";
						this.args[0] = sha;
					}
					return super.toWritable(socket);
				}
			};
		}
		execute(container, args, options, callback) {
			if (typeof this.numberOfKeys === "number") args.unshift(this.numberOfKeys);
			if (this.keyPrefix) options.keyPrefix = this.keyPrefix;
			if (this.readOnly) options.readOnly = true;
			const evalsha = new this.Command("evalsha", [this.sha, ...args], options);
			evalsha.promise = evalsha.promise.catch((err) => {
				if (err.message.indexOf("NOSCRIPT") === -1) throw err;
				const resend = new this.Command("evalsha", [this.sha, ...args], options);
				return (container.isPipeline ? container.redis : container).sendCommand(resend);
			});
			(0, standard_as_callback_1.default)(evalsha.promise, callback);
			return container.sendCommand(evalsha);
		}
	};
	exports.default = Script;
}));
// ../../node_modules/.pnpm/ioredis@5.11.1_supports-color@10.2.2/node_modules/ioredis/built/utils/Commander.js
var require_Commander = /* @__PURE__ */ __commonJSMin(((exports) => {
	Object.defineProperty(exports, "__esModule", { value: true });
	var commands_1 = require_built$2();
	var autoPipelining_1 = require_autoPipelining();
	var Command_1 = require_Command();
	var Script_1 = require_Script();
	var Commander = class {
		constructor() {
			this.options = {};
			/**
			* @ignore
			*/
			this.scriptsSet = {};
			/**
			* @ignore
			*/
			this.addedBuiltinSet = /* @__PURE__ */ new Set();
		}
		/**
		* Return supported builtin commands
		*/
		getBuiltinCommands() {
			return commands.slice(0);
		}
		/**
		* Create a builtin command
		*/
		createBuiltinCommand(commandName) {
			return {
				string: generateFunction(null, commandName, "utf8"),
				buffer: generateFunction(null, commandName, null)
			};
		}
		/**
		* Create add builtin command
		*/
		addBuiltinCommand(commandName) {
			this.addedBuiltinSet.add(commandName);
			this[commandName] = generateFunction(commandName, commandName, "utf8");
			this[commandName + "Buffer"] = generateFunction(commandName + "Buffer", commandName, null);
		}
		/**
		* Define a custom command using lua script
		*/
		defineCommand(name, definition) {
			const script = new Script_1.default(definition.lua, definition.numberOfKeys, this.options.keyPrefix, definition.readOnly);
			this.scriptsSet[name] = script;
			this[name] = generateScriptingFunction(name, name, script, "utf8");
			this[name + "Buffer"] = generateScriptingFunction(name + "Buffer", name, script, null);
		}
		/**
		* @ignore
		*/
		sendCommand(command, stream, node) {
			throw new Error("\"sendCommand\" is not implemented");
		}
	};
	var commands = commands_1.list.filter((command) => command !== "monitor");
	commands.push("sentinel");
	commands.forEach(function(commandName) {
		Commander.prototype[commandName] = generateFunction(commandName, commandName, "utf8");
		Commander.prototype[commandName + "Buffer"] = generateFunction(commandName + "Buffer", commandName, null);
	});
	Commander.prototype.call = generateFunction("call", "utf8");
	Commander.prototype.callBuffer = generateFunction("callBuffer", null);
	Commander.prototype.send_command = Commander.prototype.call;
	function generateFunction(functionName, _commandName, _encoding) {
		if (typeof _encoding === "undefined") {
			_encoding = _commandName;
			_commandName = null;
		}
		return function(...args) {
			const commandName = _commandName || args.shift();
			let callback = args[args.length - 1];
			if (typeof callback === "function") args.pop();
			else callback = void 0;
			const options = {
				errorStack: this.options.showFriendlyErrorStack ? /* @__PURE__ */ new Error() : void 0,
				keyPrefix: this.options.keyPrefix,
				replyEncoding: _encoding
			};
			if (!(0, autoPipelining_1.shouldUseAutoPipelining)(this, functionName, commandName)) return this.sendCommand(new Command_1.default(commandName, args, options, callback));
			return (0, autoPipelining_1.executeWithAutoPipelining)(this, functionName, commandName, args, callback);
		};
	}
	function generateScriptingFunction(functionName, commandName, script, encoding) {
		return function(...args) {
			const callback = typeof args[args.length - 1] === "function" ? args.pop() : void 0;
			const options = { replyEncoding: encoding };
			if (this.options.showFriendlyErrorStack) options.errorStack = /* @__PURE__ */ new Error();
			if (!(0, autoPipelining_1.shouldUseAutoPipelining)(this, functionName, commandName)) return script.execute(this, args, options, callback);
			return (0, autoPipelining_1.executeWithAutoPipelining)(this, functionName, commandName, args, callback);
		};
	}
	exports.default = Commander;
}));
// ../../node_modules/.pnpm/ioredis@5.11.1_supports-color@10.2.2/node_modules/ioredis/built/Pipeline.js
var require_Pipeline = /* @__PURE__ */ __commonJSMin(((exports) => {
	Object.defineProperty(exports, "__esModule", { value: true });
	var calculateSlot = require_lib();
	var commands_1 = require_built$2();
	var standard_as_callback_1 = require_built$1();
	var util_1 = require_builtin_esm_external_require_util();
	var Command_1 = require_Command();
	var buffer_1 = require_builtin_esm_external_require_buffer();
	var utils_1 = require_utils();
	var Commander_1 = require_Commander();
	function generateMultiWithNodes(redis, keys) {
		const slot = calculateSlot(keys[0]);
		const target = redis._groupsBySlot[slot];
		for (let i = 1; i < keys.length; i++) if (redis._groupsBySlot[calculateSlot(keys[i])] !== target) return -1;
		return slot;
	}
	var Pipeline = class extends Commander_1.default {
		constructor(redis) {
			super();
			this.redis = redis;
			this.isPipeline = true;
			this.replyPending = 0;
			this._queue = [];
			this._result = [];
			this._transactions = 0;
			this._shaToScript = {};
			this.isCluster = this.redis.constructor.name === "Cluster" || this.redis.isCluster;
			this.options = redis.options;
			Object.keys(redis.scriptsSet).forEach((name) => {
				const script = redis.scriptsSet[name];
				this._shaToScript[script.sha] = script;
				this[name] = redis[name];
				this[name + "Buffer"] = redis[name + "Buffer"];
			});
			redis.addedBuiltinSet.forEach((name) => {
				this[name] = redis[name];
				this[name + "Buffer"] = redis[name + "Buffer"];
			});
			this.promise = new Promise((resolve, reject) => {
				this.resolve = resolve;
				this.reject = reject;
			});
			const _this = this;
			Object.defineProperty(this, "length", { get: function() {
				return _this._queue.length;
			} });
		}
		fillResult(value, position) {
			if (this._queue[position].name === "exec" && Array.isArray(value[1])) {
				const execLength = value[1].length;
				for (let i = 0; i < execLength; i++) {
					if (value[1][i] instanceof Error) continue;
					const cmd = this._queue[position - (execLength - i)];
					try {
						value[1][i] = cmd.transformReply(value[1][i]);
					} catch (err) {
						value[1][i] = err;
					}
				}
			}
			this._result[position] = value;
			if (--this.replyPending) return;
			if (this.isCluster) {
				let retriable = true;
				let commonError;
				for (let i = 0; i < this._result.length; ++i) {
					const error = this._result[i][0];
					const command = this._queue[i];
					if (error) {
						if (command.name === "exec" && error.message === "EXECABORT Transaction discarded because of previous errors.") continue;
						if (!commonError) commonError = {
							name: error.name,
							message: error.message
						};
						else if (commonError.name !== error.name || commonError.message !== error.message) {
							retriable = false;
							break;
						}
					} else if (!command.inTransaction) {
						if (!((0, commands_1.exists)(command.name, { caseInsensitive: true }) && (0, commands_1.hasFlag)(command.name, "readonly", { nameCaseInsensitive: true }))) {
							retriable = false;
							break;
						}
					}
				}
				if (commonError && retriable) {
					const _this = this;
					const errv = commonError.message.split(" ");
					const queue = this._queue;
					let inTransaction = false;
					this._queue = [];
					for (let i = 0; i < queue.length; ++i) {
						if (errv[0] === "ASK" && !inTransaction && queue[i].name !== "asking" && (!queue[i - 1] || queue[i - 1].name !== "asking")) {
							const asking = new Command_1.default("asking");
							asking.ignore = true;
							this.sendCommand(asking);
						}
						queue[i].initPromise();
						this.sendCommand(queue[i]);
						inTransaction = queue[i].inTransaction;
					}
					let matched = true;
					if (typeof this.leftRedirections === "undefined") this.leftRedirections = {};
					const exec = function() {
						_this.exec();
					};
					const cluster = this.redis;
					cluster.handleError(commonError, this.leftRedirections, {
						moved: function(_slot, key) {
							_this.preferKey = key;
							if (cluster.slots[errv[1]]) {
								if (cluster.slots[errv[1]][0] !== key) cluster.slots[errv[1]] = [key];
							} else cluster.slots[errv[1]] = [key];
							cluster._groupsBySlot[errv[1]] = cluster._groupsIds[cluster.slots[errv[1]].join(";")];
							cluster.refreshSlotsCache();
							_this.exec();
						},
						ask: function(_slot, key) {
							_this.preferKey = key;
							_this.exec();
						},
						tryagain: exec,
						clusterDown: exec,
						connectionClosed: exec,
						maxRedirections: () => {
							matched = false;
						},
						defaults: () => {
							matched = false;
						}
					});
					if (matched) return;
				}
			}
			let ignoredCount = 0;
			for (let i = 0; i < this._queue.length - ignoredCount; ++i) {
				if (this._queue[i + ignoredCount].ignore) ignoredCount += 1;
				this._result[i] = this._result[i + ignoredCount];
			}
			this.resolve(this._result.slice(0, this._result.length - ignoredCount));
		}
		sendCommand(command) {
			if (this._transactions > 0) command.inTransaction = true;
			const position = this._queue.length;
			command.pipelineIndex = position;
			command.promise.then((result) => {
				this.fillResult([null, result], position);
			}).catch((error) => {
				this.fillResult([error], position);
			});
			this._queue.push(command);
			return this;
		}
		addBatch(commands) {
			let command, commandName, args;
			for (let i = 0; i < commands.length; ++i) {
				command = commands[i];
				commandName = command[0];
				args = command.slice(1);
				this[commandName].apply(this, args);
			}
			return this;
		}
	};
	exports.default = Pipeline;
	var multi = Pipeline.prototype.multi;
	Pipeline.prototype.multi = function() {
		this._transactions += 1;
		return multi.apply(this, arguments);
	};
	var execBuffer = Pipeline.prototype.execBuffer;
	Pipeline.prototype.execBuffer = (0, util_1.deprecate)(function() {
		if (this._transactions > 0) this._transactions -= 1;
		return execBuffer.apply(this, arguments);
	}, "Pipeline#execBuffer: Use Pipeline#exec instead");
	Pipeline.prototype.exec = function(callback) {
		if (this.isCluster && !this.redis.slots.length) {
			if (this.redis.status === "wait") this.redis.connect().catch(utils_1.noop);
			if (callback && !this.nodeifiedPromise) {
				this.nodeifiedPromise = true;
				(0, standard_as_callback_1.default)(this.promise, callback);
			}
			this.redis.delayUntilReady((err) => {
				if (err) {
					this.reject(err);
					return;
				}
				this.exec(callback);
			});
			return this.promise;
		}
		if (this._transactions > 0) {
			this._transactions -= 1;
			return execBuffer.apply(this, arguments);
		}
		if (!this.nodeifiedPromise) {
			this.nodeifiedPromise = true;
			(0, standard_as_callback_1.default)(this.promise, callback);
		}
		if (!this._queue.length) this.resolve([]);
		let pipelineSlot;
		if (this.isCluster) {
			const sampleKeys = [];
			for (let i = 0; i < this._queue.length; i++) {
				const keys = this._queue[i].getKeys();
				if (keys.length) sampleKeys.push(keys[0]);
				if (keys.length && calculateSlot.generateMulti(keys) < 0) {
					this.reject(/* @__PURE__ */ new Error("All the keys in a pipeline command should belong to the same slot"));
					return this.promise;
				}
			}
			if (sampleKeys.length) {
				pipelineSlot = generateMultiWithNodes(this.redis, sampleKeys);
				if (pipelineSlot < 0) {
					this.reject(/* @__PURE__ */ new Error("All keys in the pipeline should belong to the same slots allocation group"));
					return this.promise;
				}
			} else pipelineSlot = Math.random() * 16384 | 0;
		}
		const _this = this;
		execPipeline();
		return this.promise;
		function execPipeline() {
			let writePending = _this.replyPending = _this._queue.length;
			let node;
			if (_this.isCluster) node = {
				slot: pipelineSlot,
				redis: _this.redis.connectionPool.nodes.all[_this.preferKey]
			};
			let data = "";
			let buffers;
			const stream = {
				isPipeline: true,
				destination: _this.isCluster ? node : { redis: _this.redis },
				write(writable) {
					if (typeof writable !== "string") {
						if (!buffers) buffers = [];
						if (data) {
							buffers.push(Buffer.from(data, "utf8"));
							data = "";
						}
						buffers.push(writable);
					} else {
						if (data.length + writable.length >= buffer_1.constants.MAX_STRING_LENGTH) {
							if (!buffers) buffers = [];
							if (data) {
								buffers.push(Buffer.from(data, "utf8"));
								data = "";
							}
						}
						data += writable;
					}
					if (!--writePending) {
						if (buffers) {
							if (data) buffers.push(Buffer.from(data, "utf8"));
							stream.destination.redis.stream.write(Buffer.concat(buffers));
						} else stream.destination.redis.stream.write(data);
						writePending = _this._queue.length;
						data = "";
						buffers = void 0;
					}
				}
			};
			for (let i = 0; i < _this._queue.length; ++i) _this.redis.sendCommand(_this._queue[i], stream, node);
			return _this.promise;
		}
	};
}));
// builtin:esm-external-require-node:diagnostics_channel
var require_builtin_esm_external_require_node_diagnostics_channel = /* @__PURE__ */ __commonJSMin(((exports, module) => {
	module.exports = m$4.default;
}));
// ../../node_modules/.pnpm/ioredis@5.11.1_supports-color@10.2.2/node_modules/ioredis/built/tracing.js
var require_tracing = /* @__PURE__ */ __commonJSMin(((exports) => {
	Object.defineProperty(exports, "__esModule", { value: true });
	exports.traceConnect = exports.traceBatch = exports.traceCommand = exports.sanitizeArgs = void 0;
	var SERIALIZATION_SUBSETS = [
		{
			regex: /^ECHO/i,
			args: 0
		},
		{
			regex: /^(LPUSH|MSET|PFA|PUBLISH|RPUSH|SADD|SET|SPUBLISH|XADD|ZADD)/i,
			args: 1
		},
		{
			regex: /^(HSET|HMSET|LSET|LINSERT)/i,
			args: 2
		},
		{
			regex: /^(ACL|BIT|B[LRZ]|CLIENT|CLUSTER|CONFIG|COMMAND|DECR|DEL|EVAL|EX|FUNCTION|GEO|GET|HINCR|HMGET|HSCAN|INCR|L[TRLM]|MEMORY|P[EFISTU]|RPOP|S[CDIMORSU]|XACK|X[CDGILPRT]|Z[CDILMPRS])/i,
			args: -1
		}
	];
	function sanitizeArgs(commandName, args) {
		let allowedArgCount = 0;
		for (const subset of SERIALIZATION_SUBSETS) if (subset.regex.test(commandName)) {
			allowedArgCount = subset.args;
			break;
		}
		if (allowedArgCount === -1) return args.map((a) => String(a));
		const result = [];
		for (let i = 0; i < args.length; i++) if (i < allowedArgCount) result.push(String(args[i]));
		else result.push("?");
		return result;
	}
	exports.sanitizeArgs = sanitizeArgs;
	var dc = (() => {
		try {
			return "getBuiltinModule" in process ? process.getBuiltinModule("node:diagnostics_channel") : require_builtin_esm_external_require_node_diagnostics_channel();
		} catch {
			return;
		}
	})();
	var hasTracingChannel = dc && typeof dc.tracingChannel === "function";
	var commandChannel = hasTracingChannel ? dc.tracingChannel("ioredis:command") : void 0;
	var batchChannel = hasTracingChannel ? dc.tracingChannel("ioredis:batch") : void 0;
	var connectChannel = hasTracingChannel ? dc.tracingChannel("ioredis:connect") : void 0;
	function shouldTrace(channel) {
		return !!channel && channel.hasSubscribers !== false;
	}
	var noop = () => {};
	function traceCommand(fn, contextFactory) {
		if (!shouldTrace(commandChannel)) return fn();
		const traced = commandChannel.tracePromise(fn, contextFactory());
		traced.catch(noop);
		return traced;
	}
	exports.traceCommand = traceCommand;
	function traceBatch(fn, contextFactory) {
		if (!shouldTrace(batchChannel)) return fn();
		const traced = batchChannel.tracePromise(fn, contextFactory());
		traced.catch(noop);
		return traced;
	}
	exports.traceBatch = traceBatch;
	function traceConnect(fn, contextFactory) {
		if (!shouldTrace(connectChannel)) return fn();
		return connectChannel.tracePromise(fn, contextFactory());
	}
	exports.traceConnect = traceConnect;
}));
// ../../node_modules/.pnpm/ioredis@5.11.1_supports-color@10.2.2/node_modules/ioredis/built/transaction.js
var require_transaction = /* @__PURE__ */ __commonJSMin(((exports) => {
	Object.defineProperty(exports, "__esModule", { value: true });
	exports.addTransactionSupport = void 0;
	var utils_1 = require_utils();
	var standard_as_callback_1 = require_built$1();
	var Pipeline_1 = require_Pipeline();
	var tracing_1 = require_tracing();
	function addTransactionSupport(redis) {
		redis.pipeline = function(commands) {
			const pipeline = new Pipeline_1.default(this);
			if (Array.isArray(commands)) pipeline.addBatch(commands);
			return pipeline;
		};
		const { multi } = redis;
		redis.multi = function(commands, options) {
			if (typeof options === "undefined" && !Array.isArray(commands)) {
				options = commands;
				commands = null;
			}
			if (options && options.pipeline === false) return multi.call(this);
			const pipeline = new Pipeline_1.default(this);
			pipeline.multi();
			if (Array.isArray(commands)) pipeline.addBatch(commands);
			const exec = pipeline.exec;
			pipeline.exec = function(callback) {
				if (this.isCluster && !this.redis.slots.length) {
					if (this.redis.status === "wait") this.redis.connect().catch(utils_1.noop);
					return (0, standard_as_callback_1.default)(new Promise((resolve, reject) => {
						this.redis.delayUntilReady((err) => {
							if (err) {
								reject(err);
								return;
							}
							this.exec(pipeline).then(resolve, reject);
						});
					}), callback);
				}
				if (this._transactions > 0) exec.call(pipeline);
				if (this.nodeifiedPromise) return exec.call(pipeline);
				const batchSize = Math.max(pipeline.length - 2, 0);
				const execAndUnwrap = () => exec.call(pipeline).then(function(result) {
					const execResult = result[result.length - 1];
					if (typeof execResult === "undefined") throw new Error("Pipeline cannot be used to send any commands when the `exec()` has been called on it.");
					if (execResult[0]) {
						execResult[0].previousErrors = [];
						for (let i = 0; i < result.length - 1; ++i) if (result[i][0]) execResult[0].previousErrors.push(result[i][0]);
						throw execResult[0];
					}
					return (0, utils_1.wrapMultiResult)(execResult[1]);
				});
				const promise = "_buildBatchContext" in this.redis ? (0, tracing_1.traceBatch)(execAndUnwrap, () => this.redis._buildBatchContext(batchSize)) : execAndUnwrap();
				return (0, standard_as_callback_1.default)(promise, callback);
			};
			const { execBuffer } = pipeline;
			pipeline.execBuffer = function(callback) {
				if (this._transactions > 0) execBuffer.call(pipeline);
				return pipeline.exec(callback);
			};
			return pipeline;
		};
		const { exec } = redis;
		redis.exec = function(callback) {
			return (0, standard_as_callback_1.default)(exec.call(this).then(function(results) {
				if (Array.isArray(results)) results = (0, utils_1.wrapMultiResult)(results);
				return results;
			}), callback);
		};
	}
	exports.addTransactionSupport = addTransactionSupport;
}));
// ../../node_modules/.pnpm/ioredis@5.11.1_supports-color@10.2.2/node_modules/ioredis/built/utils/applyMixin.js
var require_applyMixin = /* @__PURE__ */ __commonJSMin(((exports) => {
	Object.defineProperty(exports, "__esModule", { value: true });
	function applyMixin(derivedConstructor, mixinConstructor) {
		Object.getOwnPropertyNames(mixinConstructor.prototype).forEach((name) => {
			Object.defineProperty(derivedConstructor.prototype, name, Object.getOwnPropertyDescriptor(mixinConstructor.prototype, name));
		});
	}
	exports.default = applyMixin;
}));
// builtin:esm-external-require-dns
var require_builtin_esm_external_require_dns = /* @__PURE__ */ __commonJSMin(((exports, module) => {
	module.exports = m$3.default;
}));
// ../../node_modules/.pnpm/ioredis@5.11.1_supports-color@10.2.2/node_modules/ioredis/built/cluster/ClusterOptions.js
var require_ClusterOptions = /* @__PURE__ */ __commonJSMin(((exports) => {
	Object.defineProperty(exports, "__esModule", { value: true });
	exports.DEFAULT_CLUSTER_OPTIONS = void 0;
	var dns_1 = require_builtin_esm_external_require_dns();
	exports.DEFAULT_CLUSTER_OPTIONS = {
		clusterRetryStrategy: (times) => Math.min(100 + times * 2, 2e3),
		clusterNodeRetryStrategy: null,
		enableOfflineQueue: true,
		enableReadyCheck: true,
		scaleReads: "master",
		maxRedirections: 16,
		retryDelayOnMoved: 0,
		retryDelayOnFailover: 100,
		retryDelayOnClusterDown: 100,
		retryDelayOnTryAgain: 100,
		slotsRefreshTimeout: 1e3,
		useSRVRecords: false,
		resolveSrv: dns_1.resolveSrv,
		dnsLookup: dns_1.lookup,
		enableAutoPipelining: false,
		autoPipeliningIgnoredCommands: [],
		shardedSubscribers: false
	};
}));
// builtin:esm-external-require-net
var require_builtin_esm_external_require_net = /* @__PURE__ */ __commonJSMin(((exports, module) => {
	module.exports = m$2.default;
}));
// ../../node_modules/.pnpm/ioredis@5.11.1_supports-color@10.2.2/node_modules/ioredis/built/cluster/util.js
var require_util = /* @__PURE__ */ __commonJSMin(((exports) => {
	Object.defineProperty(exports, "__esModule", { value: true });
	exports.getConnectionName = exports.weightSrvRecords = exports.groupSrvRecords = exports.getUniqueHostnamesFromOptions = exports.normalizeNodeOptions = exports.nodeKeyToRedisOptions = exports.getNodeKey = void 0;
	var utils_1 = require_utils();
	var net_1 = require_builtin_esm_external_require_net();
	function getNodeKey(node) {
		node.port = node.port || 6379;
		node.host = node.host || "127.0.0.1";
		return node.host + ":" + node.port;
	}
	exports.getNodeKey = getNodeKey;
	function nodeKeyToRedisOptions(nodeKey) {
		const portIndex = nodeKey.lastIndexOf(":");
		if (portIndex === -1) throw new Error(`Invalid node key ${nodeKey}`);
		return {
			host: nodeKey.slice(0, portIndex),
			port: Number(nodeKey.slice(portIndex + 1))
		};
	}
	exports.nodeKeyToRedisOptions = nodeKeyToRedisOptions;
	function normalizeNodeOptions(nodes) {
		return nodes.map((node) => {
			const options = {};
			if (typeof node === "object") Object.assign(options, node);
			else if (typeof node === "string") Object.assign(options, (0, utils_1.parseURL)(node));
			else if (typeof node === "number") options.port = node;
			else throw new Error("Invalid argument " + node);
			if (typeof options.port === "string") options.port = parseInt(options.port, 10);
			delete options.db;
			if (!options.port) options.port = 6379;
			if (!options.host) options.host = "127.0.0.1";
			return (0, utils_1.resolveTLSProfile)(options);
		});
	}
	exports.normalizeNodeOptions = normalizeNodeOptions;
	function getUniqueHostnamesFromOptions(nodes) {
		const uniqueHostsMap = {};
		nodes.forEach((node) => {
			uniqueHostsMap[node.host] = true;
		});
		return Object.keys(uniqueHostsMap).filter((host) => !(0, net_1.isIP)(host));
	}
	exports.getUniqueHostnamesFromOptions = getUniqueHostnamesFromOptions;
	function groupSrvRecords(records) {
		const recordsByPriority = {};
		for (const record of records) if (!recordsByPriority.hasOwnProperty(record.priority)) recordsByPriority[record.priority] = {
			totalWeight: record.weight,
			records: [record]
		};
		else {
			recordsByPriority[record.priority].totalWeight += record.weight;
			recordsByPriority[record.priority].records.push(record);
		}
		return recordsByPriority;
	}
	exports.groupSrvRecords = groupSrvRecords;
	function weightSrvRecords(recordsGroup) {
		if (recordsGroup.records.length === 1) {
			recordsGroup.totalWeight = 0;
			return recordsGroup.records.shift();
		}
		const random = Math.floor(Math.random() * (recordsGroup.totalWeight + recordsGroup.records.length));
		let total = 0;
		for (const [i, record] of recordsGroup.records.entries()) {
			total += 1 + record.weight;
			if (total > random) {
				recordsGroup.totalWeight -= record.weight;
				recordsGroup.records.splice(i, 1);
				return record;
			}
		}
	}
	exports.weightSrvRecords = weightSrvRecords;
	function getConnectionName(component, nodeConnectionName) {
		const prefix = `ioredis-cluster(${component})`;
		return nodeConnectionName ? `${prefix}:${nodeConnectionName}` : prefix;
	}
	exports.getConnectionName = getConnectionName;
}));
// ../../node_modules/.pnpm/ioredis@5.11.1_supports-color@10.2.2/node_modules/ioredis/built/cluster/ClusterSubscriber.js
var require_ClusterSubscriber = /* @__PURE__ */ __commonJSMin(((exports) => {
	Object.defineProperty(exports, "__esModule", { value: true });
	var util_1 = require_util();
	var utils_1 = require_utils();
	var Redis_1 = require_Redis();
	var debug = (0, utils_1.Debug)("cluster:subscriber");
	var ClusterSubscriber = class {
		constructor(connectionPool, emitter, isSharded = false) {
			this.connectionPool = connectionPool;
			this.emitter = emitter;
			this.isSharded = isSharded;
			this.started = false;
			this.subscriber = null;
			this.slotRange = [];
			this.onSubscriberEnd = () => {
				if (!this.started) {
					debug("subscriber has disconnected, but ClusterSubscriber is not started, so not reconnecting.");
					return;
				}
				debug("subscriber has disconnected, selecting a new one...");
				this.selectSubscriber();
			};
			this.connectionPool.on("-node", (_, key) => {
				if (!this.started || !this.subscriber) return;
				if ((0, util_1.getNodeKey)(this.subscriber.options) === key) {
					debug("subscriber has left, selecting a new one...");
					this.selectSubscriber();
				}
			});
			this.connectionPool.on("+node", () => {
				if (!this.started || this.subscriber) return;
				debug("a new node is discovered and there is no subscriber, selecting a new one...");
				this.selectSubscriber();
			});
		}
		getInstance() {
			return this.subscriber;
		}
		/**
		* Associate this subscriber to a specific slot range.
		*
		* Returns the range or an empty array if the slot range couldn't be associated.
		*
		* BTW: This is more for debugging and testing purposes.
		*
		* @param range
		*/
		associateSlotRange(range) {
			if (this.isSharded) this.slotRange = range;
			return this.slotRange;
		}
		start() {
			this.started = true;
			this.selectSubscriber();
			debug("started");
		}
		stop() {
			this.started = false;
			if (this.subscriber) {
				this.subscriber.disconnect();
				this.subscriber = null;
			}
		}
		isStarted() {
			return this.started;
		}
		selectSubscriber() {
			const lastActiveSubscriber = this.lastActiveSubscriber;
			if (lastActiveSubscriber) {
				lastActiveSubscriber.off("end", this.onSubscriberEnd);
				lastActiveSubscriber.disconnect();
			}
			if (this.subscriber) {
				this.subscriber.off("end", this.onSubscriberEnd);
				this.subscriber.disconnect();
			}
			const sampleNode = (0, utils_1.sample)(this.connectionPool.getNodes());
			if (!sampleNode) {
				debug("selecting subscriber failed since there is no node discovered in the cluster yet");
				this.subscriber = null;
				return;
			}
			const { options } = sampleNode;
			debug("selected a subscriber %s:%s", options.host, options.port);
			let connectionPrefix = "subscriber";
			if (this.isSharded) connectionPrefix = "ssubscriber";
			this.subscriber = new Redis_1.default({
				port: options.port,
				host: options.host,
				username: options.username,
				password: options.password,
				enableReadyCheck: true,
				connectionName: (0, util_1.getConnectionName)(connectionPrefix, options.connectionName),
				lazyConnect: true,
				tls: options.tls,
				retryStrategy: null
			});
			this.subscriber.on("error", utils_1.noop);
			this.subscriber.on("moved", () => {
				this.emitter.emit("forceRefresh");
			});
			this.subscriber.once("end", this.onSubscriberEnd);
			const previousChannels = {
				subscribe: [],
				psubscribe: [],
				ssubscribe: []
			};
			if (lastActiveSubscriber) {
				const condition = lastActiveSubscriber.condition || lastActiveSubscriber.prevCondition;
				if (condition && condition.subscriber) {
					previousChannels.subscribe = condition.subscriber.channels("subscribe");
					previousChannels.psubscribe = condition.subscriber.channels("psubscribe");
					previousChannels.ssubscribe = condition.subscriber.channels("ssubscribe");
				}
			}
			if (previousChannels.subscribe.length || previousChannels.psubscribe.length || previousChannels.ssubscribe.length) {
				let pending = 0;
				for (const type of [
					"subscribe",
					"psubscribe",
					"ssubscribe"
				]) {
					const channels = previousChannels[type];
					if (channels.length == 0) continue;
					debug("%s %d channels", type, channels.length);
					if (type === "ssubscribe") for (const channel of channels) {
						pending += 1;
						this.subscriber[type](channel).then(() => {
							if (!--pending) this.lastActiveSubscriber = this.subscriber;
						}).catch(() => {
							debug("failed to ssubscribe to channel: %s", channel);
						});
					}
					else {
						pending += 1;
						this.subscriber[type](channels).then(() => {
							if (!--pending) this.lastActiveSubscriber = this.subscriber;
						}).catch(() => {
							debug("failed to %s %d channels", type, channels.length);
						});
					}
				}
			} else this.lastActiveSubscriber = this.subscriber;
			for (const event of ["message", "messageBuffer"]) this.subscriber.on(event, (arg1, arg2) => {
				this.emitter.emit(event, arg1, arg2);
			});
			for (const event of ["pmessage", "pmessageBuffer"]) this.subscriber.on(event, (arg1, arg2, arg3) => {
				this.emitter.emit(event, arg1, arg2, arg3);
			});
			if (this.isSharded == true) for (const event of ["smessage", "smessageBuffer"]) this.subscriber.on(event, (arg1, arg2) => {
				this.emitter.emit(event, arg1, arg2);
			});
		}
	};
	exports.default = ClusterSubscriber;
}));
// ../../node_modules/.pnpm/ioredis@5.11.1_supports-color@10.2.2/node_modules/ioredis/built/cluster/ConnectionPool.js
var require_ConnectionPool = /* @__PURE__ */ __commonJSMin(((exports) => {
	Object.defineProperty(exports, "__esModule", { value: true });
	var events_1 = require_builtin_esm_external_require_events();
	var utils_1 = require_utils();
	var util_1 = require_util();
	var Redis_1 = require_Redis();
	var debug = (0, utils_1.Debug)("cluster:connectionPool");
	var ConnectionPool = class extends events_1.EventEmitter {
		constructor(redisOptions, clusterNodeRetryStrategy = null) {
			super();
			this.redisOptions = redisOptions;
			this.clusterNodeRetryStrategy = clusterNodeRetryStrategy;
			this.nodes = {
				all: {},
				master: {},
				slave: {}
			};
			this.specifiedOptions = {};
		}
		getNodes(role = "all") {
			const nodes = this.nodes[role];
			return Object.keys(nodes).map((key) => nodes[key]);
		}
		getInstanceByKey(key) {
			return this.nodes.all[key];
		}
		getSampleInstance(role) {
			const keys = Object.keys(this.nodes[role]);
			const sampleKey = (0, utils_1.sample)(keys);
			return this.nodes[role][sampleKey];
		}
		/**
		* Add a master node to the pool
		* @param node
		*/
		addMasterNode(node) {
			const key = (0, util_1.getNodeKey)(node.options);
			const redis = this.createRedisFromOptions(node, node.options.readOnly);
			if (!node.options.readOnly) {
				this.nodes.all[key] = redis;
				this.nodes.master[key] = redis;
				return true;
			}
			return false;
		}
		/**
		* Creates a Redis connection instance from the node options
		* @param node
		* @param readOnly
		*/
		createRedisFromOptions(node, readOnly) {
			return new Redis_1.default((0, utils_1.defaults)({
				retryStrategy: typeof this.clusterNodeRetryStrategy === "function" ? this.clusterNodeRetryStrategy : null,
				enableOfflineQueue: true,
				readOnly
			}, node, this.redisOptions, { lazyConnect: true }));
		}
		/**
		* Find or create a connection to the node
		*/
		findOrCreate(node, readOnly = false) {
			const key = (0, util_1.getNodeKey)(node);
			readOnly = Boolean(readOnly);
			if (this.specifiedOptions[key]) Object.assign(node, this.specifiedOptions[key]);
			else this.specifiedOptions[key] = node;
			let redis;
			if (this.nodes.all[key]) {
				redis = this.nodes.all[key];
				if (redis.options.readOnly !== readOnly) {
					redis.options.readOnly = readOnly;
					debug("Change role of %s to %s", key, readOnly ? "slave" : "master");
					redis[readOnly ? "readonly" : "readwrite"]().catch(utils_1.noop);
					if (readOnly) {
						delete this.nodes.master[key];
						this.nodes.slave[key] = redis;
					} else {
						delete this.nodes.slave[key];
						this.nodes.master[key] = redis;
					}
				}
			} else {
				debug("Connecting to %s as %s", key, readOnly ? "slave" : "master");
				redis = this.createRedisFromOptions(node, readOnly);
				this.nodes.all[key] = redis;
				this.nodes[readOnly ? "slave" : "master"][key] = redis;
				redis.once("end", () => {
					this.removeNode(key);
					this.emit("-node", redis, key);
					if (!Object.keys(this.nodes.all).length) this.emit("drain");
				});
				this.emit("+node", redis, key);
				redis.on("error", (error) => {
					this.emit("nodeError", error, key);
				});
			}
			return redis;
		}
		/**
		* Reset the pool with a set of nodes.
		* The old node will be removed.
		*/
		reset(nodes) {
			debug("Reset with %O", nodes);
			const newNodes = {};
			nodes.forEach((node) => {
				const key = (0, util_1.getNodeKey)(node);
				if (!(node.readOnly && newNodes[key])) newNodes[key] = node;
			});
			Object.keys(this.nodes.all).forEach((key) => {
				if (!newNodes[key]) {
					debug("Disconnect %s because the node does not hold any slot", key);
					this.nodes.all[key].disconnect();
					this.removeNode(key);
				}
			});
			Object.keys(newNodes).forEach((key) => {
				const node = newNodes[key];
				this.findOrCreate(node, node.readOnly);
			});
		}
		/**
		* Remove a node from the pool.
		*/
		removeNode(key) {
			const { nodes } = this;
			if (nodes.all[key]) {
				debug("Remove %s from the pool", key);
				delete nodes.all[key];
			}
			delete nodes.master[key];
			delete nodes.slave[key];
		}
	};
	exports.default = ConnectionPool;
}));
// ../../node_modules/.pnpm/denque@2.1.0/node_modules/denque/index.js
var require_denque = /* @__PURE__ */ __commonJSMin(((exports, module) => {
	/**
	* Custom implementation of a double ended queue.
	*/
	function Denque(array, options) {
		var options = options || {};
		this._capacity = options.capacity;
		this._head = 0;
		this._tail = 0;
		if (Array.isArray(array)) this._fromArray(array);
		else {
			this._capacityMask = 3;
			this._list = new Array(4);
		}
	}
	/**
	* --------------
	*  PUBLIC API
	* -------------
	*/
	/**
	* Returns the item at the specified index from the list.
	* 0 is the first element, 1 is the second, and so on...
	* Elements at negative values are that many from the end: -1 is one before the end
	* (the last element), -2 is two before the end (one before last), etc.
	* @param index
	* @returns {*}
	*/
	Denque.prototype.peekAt = function peekAt(index) {
		var i = index;
		if (i !== (i | 0)) return;
		var len = this.size();
		if (i >= len || i < -len) return void 0;
		if (i < 0) i += len;
		i = this._head + i & this._capacityMask;
		return this._list[i];
	};
	/**
	* Alias for peekAt()
	* @param i
	* @returns {*}
	*/
	Denque.prototype.get = function get(i) {
		return this.peekAt(i);
	};
	/**
	* Returns the first item in the list without removing it.
	* @returns {*}
	*/
	Denque.prototype.peek = function peek() {
		if (this._head === this._tail) return void 0;
		return this._list[this._head];
	};
	/**
	* Alias for peek()
	* @returns {*}
	*/
	Denque.prototype.peekFront = function peekFront() {
		return this.peek();
	};
	/**
	* Returns the item that is at the back of the queue without removing it.
	* Uses peekAt(-1)
	*/
	Denque.prototype.peekBack = function peekBack() {
		return this.peekAt(-1);
	};
	/**
	* Returns the current length of the queue
	* @return {Number}
	*/
	Object.defineProperty(Denque.prototype, "length", { get: function length() {
		return this.size();
	} });
	/**
	* Return the number of items on the list, or 0 if empty.
	* @returns {number}
	*/
	Denque.prototype.size = function size() {
		if (this._head === this._tail) return 0;
		if (this._head < this._tail) return this._tail - this._head;
		else return this._capacityMask + 1 - (this._head - this._tail);
	};
	/**
	* Add an item at the beginning of the list.
	* @param item
	*/
	Denque.prototype.unshift = function unshift(item) {
		if (arguments.length === 0) return this.size();
		var len = this._list.length;
		this._head = this._head - 1 + len & this._capacityMask;
		this._list[this._head] = item;
		if (this._tail === this._head) this._growArray();
		if (this._capacity && this.size() > this._capacity) this.pop();
		if (this._head < this._tail) return this._tail - this._head;
		else return this._capacityMask + 1 - (this._head - this._tail);
	};
	/**
	* Remove and return the first item on the list,
	* Returns undefined if the list is empty.
	* @returns {*}
	*/
	Denque.prototype.shift = function shift() {
		var head = this._head;
		if (head === this._tail) return void 0;
		var item = this._list[head];
		this._list[head] = void 0;
		this._head = head + 1 & this._capacityMask;
		if (head < 2 && this._tail > 1e4 && this._tail <= this._list.length >>> 2) this._shrinkArray();
		return item;
	};
	/**
	* Add an item to the bottom of the list.
	* @param item
	*/
	Denque.prototype.push = function push(item) {
		if (arguments.length === 0) return this.size();
		var tail = this._tail;
		this._list[tail] = item;
		this._tail = tail + 1 & this._capacityMask;
		if (this._tail === this._head) this._growArray();
		if (this._capacity && this.size() > this._capacity) this.shift();
		if (this._head < this._tail) return this._tail - this._head;
		else return this._capacityMask + 1 - (this._head - this._tail);
	};
	/**
	* Remove and return the last item on the list.
	* Returns undefined if the list is empty.
	* @returns {*}
	*/
	Denque.prototype.pop = function pop() {
		var tail = this._tail;
		if (tail === this._head) return void 0;
		var len = this._list.length;
		this._tail = tail - 1 + len & this._capacityMask;
		var item = this._list[this._tail];
		this._list[this._tail] = void 0;
		if (this._head < 2 && tail > 1e4 && tail <= len >>> 2) this._shrinkArray();
		return item;
	};
	/**
	* Remove and return the item at the specified index from the list.
	* Returns undefined if the list is empty.
	* @param index
	* @returns {*}
	*/
	Denque.prototype.removeOne = function removeOne(index) {
		var i = index;
		if (i !== (i | 0)) return;
		if (this._head === this._tail) return void 0;
		var size = this.size();
		var len = this._list.length;
		if (i >= size || i < -size) return void 0;
		if (i < 0) i += size;
		i = this._head + i & this._capacityMask;
		var item = this._list[i];
		var k;
		if (index < size / 2) {
			for (k = index; k > 0; k--) this._list[i] = this._list[i = i - 1 + len & this._capacityMask];
			this._list[i] = void 0;
			this._head = this._head + 1 + len & this._capacityMask;
		} else {
			for (k = size - 1 - index; k > 0; k--) this._list[i] = this._list[i = i + 1 + len & this._capacityMask];
			this._list[i] = void 0;
			this._tail = this._tail - 1 + len & this._capacityMask;
		}
		return item;
	};
	/**
	* Remove number of items from the specified index from the list.
	* Returns array of removed items.
	* Returns undefined if the list is empty.
	* @param index
	* @param count
	* @returns {array}
	*/
	Denque.prototype.remove = function remove(index, count) {
		var i = index;
		var removed;
		var del_count = count;
		if (i !== (i | 0)) return;
		if (this._head === this._tail) return void 0;
		var size = this.size();
		var len = this._list.length;
		if (i >= size || i < -size || count < 1) return void 0;
		if (i < 0) i += size;
		if (count === 1 || !count) {
			removed = new Array(1);
			removed[0] = this.removeOne(i);
			return removed;
		}
		if (i === 0 && i + count >= size) {
			removed = this.toArray();
			this.clear();
			return removed;
		}
		if (i + count > size) count = size - i;
		var k;
		removed = new Array(count);
		for (k = 0; k < count; k++) removed[k] = this._list[this._head + i + k & this._capacityMask];
		i = this._head + i & this._capacityMask;
		if (index + count === size) {
			this._tail = this._tail - count + len & this._capacityMask;
			for (k = count; k > 0; k--) this._list[i = i + 1 + len & this._capacityMask] = void 0;
			return removed;
		}
		if (index === 0) {
			this._head = this._head + count + len & this._capacityMask;
			for (k = count - 1; k > 0; k--) this._list[i = i + 1 + len & this._capacityMask] = void 0;
			return removed;
		}
		if (i < size / 2) {
			this._head = this._head + index + count + len & this._capacityMask;
			for (k = index; k > 0; k--) this.unshift(this._list[i = i - 1 + len & this._capacityMask]);
			i = this._head - 1 + len & this._capacityMask;
			while (del_count > 0) {
				this._list[i = i - 1 + len & this._capacityMask] = void 0;
				del_count--;
			}
			if (index < 0) this._tail = i;
		} else {
			this._tail = i;
			i = i + count + len & this._capacityMask;
			for (k = size - (count + index); k > 0; k--) this.push(this._list[i++]);
			i = this._tail;
			while (del_count > 0) {
				this._list[i = i + 1 + len & this._capacityMask] = void 0;
				del_count--;
			}
		}
		if (this._head < 2 && this._tail > 1e4 && this._tail <= len >>> 2) this._shrinkArray();
		return removed;
	};
	/**
	* Native splice implementation.
	* Remove number of items from the specified index from the list and/or add new elements.
	* Returns array of removed items or empty array if count == 0.
	* Returns undefined if the list is empty.
	*
	* @param index
	* @param count
	* @param {...*} [elements]
	* @returns {array}
	*/
	Denque.prototype.splice = function splice(index, count) {
		var i = index;
		if (i !== (i | 0)) return;
		var size = this.size();
		if (i < 0) i += size;
		if (i > size) return void 0;
		if (arguments.length > 2) {
			var k;
			var temp;
			var removed;
			var arg_len = arguments.length;
			var len = this._list.length;
			var arguments_index = 2;
			if (!size || i < size / 2) {
				temp = new Array(i);
				for (k = 0; k < i; k++) temp[k] = this._list[this._head + k & this._capacityMask];
				if (count === 0) {
					removed = [];
					if (i > 0) this._head = this._head + i + len & this._capacityMask;
				} else {
					removed = this.remove(i, count);
					this._head = this._head + i + len & this._capacityMask;
				}
				while (arg_len > arguments_index) this.unshift(arguments[--arg_len]);
				for (k = i; k > 0; k--) this.unshift(temp[k - 1]);
			} else {
				temp = new Array(size - (i + count));
				var leng = temp.length;
				for (k = 0; k < leng; k++) temp[k] = this._list[this._head + i + count + k & this._capacityMask];
				if (count === 0) {
					removed = [];
					if (i != size) this._tail = this._head + i + len & this._capacityMask;
				} else {
					removed = this.remove(i, count);
					this._tail = this._tail - leng + len & this._capacityMask;
				}
				while (arguments_index < arg_len) this.push(arguments[arguments_index++]);
				for (k = 0; k < leng; k++) this.push(temp[k]);
			}
			return removed;
		} else return this.remove(i, count);
	};
	/**
	* Soft clear - does not reset capacity.
	*/
	Denque.prototype.clear = function clear() {
		this._list = new Array(this._list.length);
		this._head = 0;
		this._tail = 0;
	};
	/**
	* Returns true or false whether the list is empty.
	* @returns {boolean}
	*/
	Denque.prototype.isEmpty = function isEmpty() {
		return this._head === this._tail;
	};
	/**
	* Returns an array of all queue items.
	* @returns {Array}
	*/
	Denque.prototype.toArray = function toArray() {
		return this._copyArray(false);
	};
	/**
	* -------------
	*   INTERNALS
	* -------------
	*/
	/**
	* Fills the queue with items from an array
	* For use in the constructor
	* @param array
	* @private
	*/
	Denque.prototype._fromArray = function _fromArray(array) {
		var length = array.length;
		var capacity = this._nextPowerOf2(length);
		this._list = new Array(capacity);
		this._capacityMask = capacity - 1;
		this._tail = length;
		for (var i = 0; i < length; i++) this._list[i] = array[i];
	};
	/**
	*
	* @param fullCopy
	* @param size Initialize the array with a specific size. Will default to the current list size
	* @returns {Array}
	* @private
	*/
	Denque.prototype._copyArray = function _copyArray(fullCopy, size) {
		var src = this._list;
		var capacity = src.length;
		var length = this.length;
		size = size | length;
		if (size == length && this._head < this._tail) return this._list.slice(this._head, this._tail);
		var dest = new Array(size);
		var k = 0;
		var i;
		if (fullCopy || this._head > this._tail) {
			for (i = this._head; i < capacity; i++) dest[k++] = src[i];
			for (i = 0; i < this._tail; i++) dest[k++] = src[i];
		} else for (i = this._head; i < this._tail; i++) dest[k++] = src[i];
		return dest;
	};
	/**
	* Grows the internal list array.
	* @private
	*/
	Denque.prototype._growArray = function _growArray() {
		if (this._head != 0) {
			var newList = this._copyArray(true, this._list.length << 1);
			this._tail = this._list.length;
			this._head = 0;
			this._list = newList;
		} else {
			this._tail = this._list.length;
			this._list.length <<= 1;
		}
		this._capacityMask = this._capacityMask << 1 | 1;
	};
	/**
	* Shrinks the internal list array.
	* @private
	*/
	Denque.prototype._shrinkArray = function _shrinkArray() {
		this._list.length >>>= 1;
		this._capacityMask >>>= 1;
	};
	/**
	* Find the next power of 2, at least 4
	* @private
	* @param {number} num 
	* @returns {number}
	*/
	Denque.prototype._nextPowerOf2 = function _nextPowerOf2(num) {
		var nextPow2 = 1 << Math.log(num) / Math.log(2) + 1;
		return Math.max(nextPow2, 4);
	};
	module.exports = Denque;
}));
// ../../node_modules/.pnpm/ioredis@5.11.1_supports-color@10.2.2/node_modules/ioredis/built/cluster/DelayQueue.js
var require_DelayQueue = /* @__PURE__ */ __commonJSMin(((exports) => {
	Object.defineProperty(exports, "__esModule", { value: true });
	var utils_1 = require_utils();
	var Deque = require_denque();
	var debug = (0, utils_1.Debug)("delayqueue");
	/**
	* Queue that runs items after specified duration
	*/
	var DelayQueue = class {
		constructor() {
			this.queues = {};
			this.timeouts = {};
		}
		/**
		* Add a new item to the queue
		*
		* @param bucket bucket name
		* @param item function that will run later
		* @param options
		*/
		push(bucket, item, options) {
			const callback = options.callback || process.nextTick;
			if (!this.queues[bucket]) this.queues[bucket] = new Deque();
			this.queues[bucket].push(item);
			if (!this.timeouts[bucket]) this.timeouts[bucket] = setTimeout(() => {
				callback(() => {
					this.timeouts[bucket] = null;
					this.execute(bucket);
				});
			}, options.timeout);
		}
		execute(bucket) {
			const queue = this.queues[bucket];
			if (!queue) return;
			const { length } = queue;
			if (!length) return;
			debug("send %d commands in %s queue", length, bucket);
			this.queues[bucket] = null;
			while (queue.length > 0) queue.shift()();
		}
	};
	exports.default = DelayQueue;
}));
// ../../node_modules/.pnpm/ioredis@5.11.1_supports-color@10.2.2/node_modules/ioredis/built/cluster/ShardedSubscriber.js
var require_ShardedSubscriber = /* @__PURE__ */ __commonJSMin(((exports) => {
	Object.defineProperty(exports, "__esModule", { value: true });
	var util_1 = require_util();
	var utils_1 = require_utils();
	var Redis_1 = require_Redis();
	var debug = (0, utils_1.Debug)("cluster:subscriberGroup:shardedSubscriber");
	var SubscriberStatus = {
		IDLE: "idle",
		STARTING: "starting",
		CONNECTED: "connected",
		STOPPING: "stopping",
		ENDED: "ended"
	};
	var ALLOWED_STATUS_UPDATES = {
		[SubscriberStatus.IDLE]: [
			SubscriberStatus.STARTING,
			SubscriberStatus.STOPPING,
			SubscriberStatus.ENDED
		],
		[SubscriberStatus.STARTING]: [
			SubscriberStatus.CONNECTED,
			SubscriberStatus.STOPPING,
			SubscriberStatus.ENDED
		],
		[SubscriberStatus.CONNECTED]: [SubscriberStatus.STOPPING, SubscriberStatus.ENDED],
		[SubscriberStatus.STOPPING]: [SubscriberStatus.ENDED],
		[SubscriberStatus.ENDED]: []
	};
	var ShardedSubscriber = class {
		constructor(emitter, options, redisOptions) {
			var _a;
			this.emitter = emitter;
			this.status = SubscriberStatus.IDLE;
			this.instance = null;
			this.connectPromise = null;
			this.messageListeners = /* @__PURE__ */ new Map();
			this.onEnd = () => {
				this.updateStatus(SubscriberStatus.ENDED);
				this.emitter.emit("-node", this.instance, this.nodeKey);
			};
			this.onError = (error) => {
				this.emitter.emit("nodeError", error, this.nodeKey);
			};
			this.onMoved = () => {
				this.emitter.emit("moved");
			};
			this.instance = new Redis_1.default((0, utils_1.defaults)({
				enableReadyCheck: false,
				enableOfflineQueue: true,
				connectionName: (0, util_1.getConnectionName)("ssubscriber", options.connectionName),
				/**
				* Disable auto reconnection for subscribers.
				* The ClusterSubscriberGroup will handle the reconnection.
				*/
				retryStrategy: null,
				lazyConnect: true
			}, options, redisOptions));
			this.lazyConnect = (_a = redisOptions === null || redisOptions === void 0 ? void 0 : redisOptions.lazyConnect) !== null && _a !== void 0 ? _a : true;
			this.nodeKey = (0, util_1.getNodeKey)(options);
			this.instance.on("end", this.onEnd);
			this.instance.on("error", this.onError);
			this.instance.on("moved", this.onMoved);
			for (const event of ["smessage", "smessageBuffer"]) {
				const listener = (...args) => {
					this.emitter.emit(event, ...args);
				};
				this.messageListeners.set(event, listener);
				this.instance.on(event, listener);
			}
		}
		async start() {
			if (this.connectPromise) return this.connectPromise;
			if (this.status === SubscriberStatus.STARTING || this.status === SubscriberStatus.CONNECTED) return;
			if (this.status === SubscriberStatus.ENDED || !this.instance) throw new Error(`Sharded subscriber ${this.nodeKey} cannot be restarted once ended.`);
			this.updateStatus(SubscriberStatus.STARTING);
			this.connectPromise = this.instance.connect();
			try {
				await this.connectPromise;
				this.updateStatus(SubscriberStatus.CONNECTED);
			} catch (err) {
				this.updateStatus(SubscriberStatus.ENDED);
				throw err;
			} finally {
				this.connectPromise = null;
			}
		}
		stop() {
			this.updateStatus(SubscriberStatus.STOPPING);
			if (this.instance) {
				this.instance.disconnect();
				this.instance.removeAllListeners();
				this.messageListeners.clear();
				this.instance = null;
			}
			this.updateStatus(SubscriberStatus.ENDED);
			debug("stopped %s", this.nodeKey);
		}
		isStarted() {
			return [SubscriberStatus.CONNECTED, SubscriberStatus.STARTING].includes(this.status);
		}
		get subscriberStatus() {
			return this.status;
		}
		isHealthy() {
			return (this.status === SubscriberStatus.IDLE || this.status === SubscriberStatus.CONNECTED || this.status === SubscriberStatus.STARTING) && this.instance !== null;
		}
		getInstance() {
			return this.instance;
		}
		getNodeKey() {
			return this.nodeKey;
		}
		isLazyConnect() {
			return this.lazyConnect;
		}
		updateStatus(nextStatus) {
			if (this.status === nextStatus) return;
			if (!ALLOWED_STATUS_UPDATES[this.status].includes(nextStatus)) {
				debug("Invalid status transition for %s: %s -> %s", this.nodeKey, this.status, nextStatus);
				return;
			}
			this.status = nextStatus;
		}
	};
	exports.default = ShardedSubscriber;
}));
// ../../node_modules/.pnpm/ioredis@5.11.1_supports-color@10.2.2/node_modules/ioredis/built/cluster/ClusterSubscriberGroup.js
var require_ClusterSubscriberGroup = /* @__PURE__ */ __commonJSMin(((exports) => {
	Object.defineProperty(exports, "__esModule", { value: true });
	var utils_1 = require_utils();
	var util_1 = require_util();
	var calculateSlot = require_lib();
	var ShardedSubscriber_1 = require_ShardedSubscriber();
	var debug = (0, utils_1.Debug)("cluster:subscriberGroup");
	/**
	* Redis distinguishes between "normal" and sharded PubSub. When using the normal PubSub feature,
	* exactly one subscriber exists per cluster instance because the Redis cluster bus forwards
	* messages between shards. Sharded PubSub removes this limitation by making each shard
	* responsible for its own messages.
	*
	* This class coordinates one ShardedSubscriber per master node in the cluster, providing
	* sharded PubSub support while keeping the public API backward compatible.
	*/
	var ClusterSubscriberGroup = class ClusterSubscriberGroup {
		/**
		* Register callbacks
		*
		* @param cluster
		*/
		constructor(subscriberGroupEmitter, options) {
			this.subscriberGroupEmitter = subscriberGroupEmitter;
			this.options = options;
			this.shardedSubscribers = /* @__PURE__ */ new Map();
			this.clusterSlots = [];
			this.subscriberToSlotsIndex = /* @__PURE__ */ new Map();
			this.channels = /* @__PURE__ */ new Map();
			this.failedAttemptsByNode = /* @__PURE__ */ new Map();
			this.isResetting = false;
			this.pendingReset = null;
			/**
			* Handles failed subscriber connections by emitting an event to refresh the slots cache
			* after a backoff period.
			*
			* @param error
			* @param nodeKey
			*/
			this.handleSubscriberConnectFailed = (error, nodeKey) => {
				const failedAttempts = (this.failedAttemptsByNode.get(nodeKey) || 0) + 1;
				this.failedAttemptsByNode.set(nodeKey, failedAttempts);
				const attempts = Math.min(failedAttempts, ClusterSubscriberGroup.MAX_RETRY_ATTEMPTS);
				const backoff = Math.min(ClusterSubscriberGroup.BASE_BACKOFF_MS * 2 ** attempts, ClusterSubscriberGroup.MAX_BACKOFF_MS);
				const jitter = Math.floor((Math.random() - .5) * (backoff * .5));
				const delay = Math.max(0, backoff + jitter);
				debug("Failed to connect subscriber for %s. Refreshing slots in %dms", nodeKey, delay);
				this.subscriberGroupEmitter.emit("subscriberConnectFailed", {
					delay,
					error
				});
			};
			/**
			* Handles successful subscriber connections by resetting the failed attempts counter.
			*
			* @param nodeKey
			*/
			this.handleSubscriberConnectSucceeded = (nodeKey) => {
				this.failedAttemptsByNode.delete(nodeKey);
			};
		}
		/**
		* Get the responsible subscriber.
		*
		* @param slot
		*/
		getResponsibleSubscriber(slot) {
			const nodeKey = this.clusterSlots[slot][0];
			const sub = this.shardedSubscribers.get(nodeKey);
			if (sub && sub.subscriberStatus === "idle") sub.start().then(() => {
				this.handleSubscriberConnectSucceeded(sub.getNodeKey());
			}).catch((err) => {
				this.handleSubscriberConnectFailed(err, sub.getNodeKey());
			});
			return sub;
		}
		/**
		* Adds a channel for which this subscriber group is responsible
		*
		* @param channels
		*/
		addChannels(channels) {
			const slot = calculateSlot(channels[0]);
			for (const c of channels) if (calculateSlot(c) !== slot) return -1;
			const currChannels = this.channels.get(slot);
			if (!currChannels) this.channels.set(slot, channels);
			else this.channels.set(slot, currChannels.concat(channels));
			return Array.from(this.channels.values()).reduce((sum, array) => sum + array.length, 0);
		}
		/**
		* Removes channels for which the subscriber group is responsible by optionally unsubscribing
		* @param channels
		*/
		removeChannels(channels) {
			const slot = calculateSlot(channels[0]);
			for (const c of channels) if (calculateSlot(c) !== slot) return -1;
			const slotChannels = this.channels.get(slot);
			if (slotChannels) {
				const updatedChannels = slotChannels.filter((c) => !channels.includes(c));
				this.channels.set(slot, updatedChannels);
			}
			return Array.from(this.channels.values()).reduce((sum, array) => sum + array.length, 0);
		}
		/**
		* Disconnect all subscribers and clear some of the internal state.
		*/
		stop() {
			for (const s of this.shardedSubscribers.values()) s.stop();
			this.pendingReset = null;
			this.shardedSubscribers.clear();
			this.subscriberToSlotsIndex.clear();
		}
		/**
		* Start all not yet started subscribers
		*/
		start() {
			const startPromises = [];
			for (const s of this.shardedSubscribers.values()) if (this.shouldStartSubscriber(s)) {
				startPromises.push(s.start().then(() => {
					this.handleSubscriberConnectSucceeded(s.getNodeKey());
				}).catch((err) => {
					this.handleSubscriberConnectFailed(err, s.getNodeKey());
				}));
				this.subscriberGroupEmitter.emit("+subscriber");
			}
			return Promise.all(startPromises);
		}
		/**
		* Resets the subscriber group by disconnecting all subscribers that are no longer needed and connecting new ones.
		*/
		async reset(clusterSlots, clusterNodes) {
			if (this.isResetting) {
				this.pendingReset = {
					slots: clusterSlots,
					nodes: clusterNodes
				};
				return;
			}
			this.isResetting = true;
			try {
				const hasTopologyChanged = this._refreshSlots(clusterSlots);
				const hasFailedSubscribers = this.hasUnhealthySubscribers();
				if (!hasTopologyChanged && !hasFailedSubscribers) {
					debug("No topology change detected or failed subscribers. Skipping reset.");
					return;
				}
				for (const [nodeKey, shardedSubscriber] of this.shardedSubscribers) {
					if (this.subscriberToSlotsIndex.has(nodeKey) && shardedSubscriber.isHealthy()) {
						debug("Skipping deleting subscriber for %s", nodeKey);
						continue;
					}
					debug("Removing subscriber for %s", nodeKey);
					shardedSubscriber.stop();
					this.shardedSubscribers.delete(nodeKey);
					this.subscriberGroupEmitter.emit("-subscriber");
				}
				const startPromises = [];
				for (const [nodeKey, _] of this.subscriberToSlotsIndex) {
					const existingSubscriber = this.shardedSubscribers.get(nodeKey);
					if (existingSubscriber && existingSubscriber.isHealthy()) {
						debug("Skipping creating new subscriber for %s", nodeKey);
						if (!existingSubscriber.isStarted() && this.shouldStartSubscriber(existingSubscriber)) startPromises.push(existingSubscriber.start().then(() => {
							this.handleSubscriberConnectSucceeded(nodeKey);
						}).catch((error) => {
							this.handleSubscriberConnectFailed(error, nodeKey);
						}));
						continue;
					}
					if (existingSubscriber && !existingSubscriber.isHealthy()) {
						debug("Replacing subscriber for %s", nodeKey);
						existingSubscriber.stop();
						this.shardedSubscribers.delete(nodeKey);
						this.subscriberGroupEmitter.emit("-subscriber");
					}
					debug("Creating new subscriber for %s", nodeKey);
					const redis = clusterNodes.find((node) => {
						return (0, util_1.getNodeKey)(node.options) === nodeKey;
					});
					if (!redis) {
						debug("Failed to find node for key %s", nodeKey);
						continue;
					}
					const sub = new ShardedSubscriber_1.default(this.subscriberGroupEmitter, redis.options, this.options.redisOptions);
					this.shardedSubscribers.set(nodeKey, sub);
					if (this.shouldStartSubscriber(sub)) startPromises.push(sub.start().then(() => {
						this.handleSubscriberConnectSucceeded(nodeKey);
					}).catch((error) => {
						this.handleSubscriberConnectFailed(error, nodeKey);
					}));
					this.subscriberGroupEmitter.emit("+subscriber");
				}
				await Promise.all(startPromises);
				this._resubscribe();
				this.subscriberGroupEmitter.emit("subscribersReady");
			} finally {
				this.isResetting = false;
				if (this.pendingReset) {
					const { slots, nodes } = this.pendingReset;
					this.pendingReset = null;
					await this.reset(slots, nodes);
				}
			}
		}
		/**
		* Refreshes the subscriber-related slot ranges
		*
		* Returns false if no refresh was needed
		*
		* @param targetSlots
		*/
		_refreshSlots(targetSlots) {
			if (this._slotsAreEqual(targetSlots) && this.subscriberToSlotsIndex.size > 0) {
				debug("Nothing to refresh because the new cluster map is equal to the previous one.");
				return false;
			}
			debug("Refreshing the slots of the subscriber group.");
			this.subscriberToSlotsIndex = /* @__PURE__ */ new Map();
			for (let slot = 0; slot < targetSlots.length; slot++) {
				const node = targetSlots[slot][0];
				if (!this.subscriberToSlotsIndex.has(node)) this.subscriberToSlotsIndex.set(node, []);
				this.subscriberToSlotsIndex.get(node).push(Number(slot));
			}
			this.clusterSlots = JSON.parse(JSON.stringify(targetSlots));
			return true;
		}
		/**
		* Resubscribes to the previous channels
		*
		* @private
		*/
		_resubscribe() {
			if (this.shardedSubscribers) this.shardedSubscribers.forEach((s, nodeKey) => {
				const subscriberSlots = this.subscriberToSlotsIndex.get(nodeKey);
				if (subscriberSlots) subscriberSlots.forEach((ss) => {
					const redis = s.getInstance();
					const channels = this.channels.get(ss);
					if (channels && channels.length > 0) {
						if (!redis || redis.status === "end") return;
						if (redis.status === "ready") redis.ssubscribe(...channels).catch((err) => {
							debug("Failed to ssubscribe on node %s: %s", nodeKey, err);
						});
						else redis.once("ready", () => {
							redis.ssubscribe(...channels).catch((err) => {
								debug("Failed to ssubscribe on node %s: %s", nodeKey, err);
							});
						});
					}
				});
			});
		}
		/**
		* Deep equality of the cluster slots objects
		*
		* @param other
		* @private
		*/
		_slotsAreEqual(other) {
			if (this.clusterSlots === void 0) return false;
			else return JSON.stringify(this.clusterSlots) === JSON.stringify(other);
		}
		/**
		* Checks if any subscribers are in an unhealthy state.
		*
		* A subscriber is considered unhealthy if:
		* - It exists but is not started (failed/disconnected)
		* - It's missing entirely for a node that should have one
		*
		* @returns true if any subscribers need to be recreated
		*/
		hasUnhealthySubscribers() {
			const hasFailedSubscribers = Array.from(this.shardedSubscribers.values()).some((sub) => !sub.isHealthy());
			const hasMissingSubscribers = Array.from(this.subscriberToSlotsIndex.keys()).some((nodeKey) => !this.shardedSubscribers.has(nodeKey));
			return hasFailedSubscribers || hasMissingSubscribers;
		}
		shouldStartSubscriber(sub) {
			if (sub.isStarted()) return false;
			if (!sub.isLazyConnect()) return true;
			const subscriberSlots = this.subscriberToSlotsIndex.get(sub.getNodeKey());
			if (!subscriberSlots) return false;
			return subscriberSlots.some((slot) => {
				const channels = this.channels.get(slot);
				return Boolean(channels && channels.length > 0);
			});
		}
	};
	exports.default = ClusterSubscriberGroup;
	ClusterSubscriberGroup.MAX_RETRY_ATTEMPTS = 10;
	ClusterSubscriberGroup.MAX_BACKOFF_MS = 2e3;
	ClusterSubscriberGroup.BASE_BACKOFF_MS = 100;
}));
// ../../node_modules/.pnpm/ioredis@5.11.1_supports-color@10.2.2/node_modules/ioredis/built/cluster/index.js
var require_cluster = /* @__PURE__ */ __commonJSMin(((exports) => {
	Object.defineProperty(exports, "__esModule", { value: true });
	var commands_1 = require_built$2();
	var events_1 = require_builtin_esm_external_require_events();
	var redis_errors_1 = require_redis_errors();
	var standard_as_callback_1 = require_built$1();
	var Command_1 = require_Command();
	var ClusterAllFailedError_1 = require_ClusterAllFailedError();
	var Redis_1 = require_Redis();
	var ScanStream_1 = require_ScanStream();
	var transaction_1 = require_transaction();
	var utils_1 = require_utils();
	var applyMixin_1 = require_applyMixin();
	var Commander_1 = require_Commander();
	var ClusterOptions_1 = require_ClusterOptions();
	var ClusterSubscriber_1 = require_ClusterSubscriber();
	var ConnectionPool_1 = require_ConnectionPool();
	var DelayQueue_1 = require_DelayQueue();
	var util_1 = require_util();
	var Deque = require_denque();
	var ClusterSubscriberGroup_1 = require_ClusterSubscriberGroup();
	var debug = (0, utils_1.Debug)("cluster");
	var REJECT_OVERWRITTEN_COMMANDS = /* @__PURE__ */ new WeakSet();
	/**
	* Client for the official Redis Cluster
	*/
	var Cluster = class Cluster extends Commander_1.default {
		/**
		* Creates an instance of Cluster.
		*/
		constructor(startupNodes, options = {}) {
			var _a;
			super();
			this.slots = [];
			/**
			* @ignore
			*/
			this._groupsIds = {};
			/**
			* @ignore
			*/
			this._groupsBySlot = Array(16384);
			/**
			* @ignore
			*/
			this.isCluster = true;
			this.retryAttempts = 0;
			this.delayQueue = new DelayQueue_1.default();
			this.offlineQueue = new Deque();
			this.isRefreshing = false;
			this._refreshSlotsCacheCallbacks = [];
			this._autoPipelines = /* @__PURE__ */ new Map();
			this._runningAutoPipelines = /* @__PURE__ */ new Set();
			this._readyDelayedCallbacks = [];
			/**
			* Every time Cluster#connect() is called, this value will be
			* auto-incrementing. The purpose of this value is used for
			* discarding previous connect attampts when creating a new
			* connection.
			*/
			this.connectionEpoch = 0;
			events_1.EventEmitter.call(this);
			this.startupNodes = startupNodes;
			this.options = (0, utils_1.defaults)({}, options, ClusterOptions_1.DEFAULT_CLUSTER_OPTIONS, this.options);
			if (this.options.shardedSubscribers) this.createShardedSubscriberGroup();
			if (this.options.redisOptions && this.options.redisOptions.keyPrefix && !this.options.keyPrefix) this.options.keyPrefix = this.options.redisOptions.keyPrefix;
			if (typeof this.options.scaleReads !== "function" && [
				"all",
				"master",
				"slave"
			].indexOf(this.options.scaleReads) === -1) throw new Error("Invalid option scaleReads \"" + this.options.scaleReads + "\". Expected \"all\", \"master\", \"slave\" or a custom function");
			this.connectionPool = new ConnectionPool_1.default((_a = this.options.redisOptions) !== null && _a !== void 0 ? _a : {}, this.options.clusterNodeRetryStrategy);
			this.connectionPool.on("-node", (redis, key) => {
				this.emit("-node", redis);
			});
			this.connectionPool.on("+node", (redis) => {
				this.emit("+node", redis);
			});
			this.connectionPool.on("drain", () => {
				this.setStatus("close");
			});
			this.connectionPool.on("nodeError", (error, key) => {
				this.emit("node error", error, key);
			});
			this.subscriber = new ClusterSubscriber_1.default(this.connectionPool, this);
			if (this.options.scripts) Object.entries(this.options.scripts).forEach(([name, definition]) => {
				this.defineCommand(name, definition);
			});
			if (this.options.lazyConnect) this.setStatus("wait");
			else this.connect().catch((err) => {
				debug("connecting failed: %s", err);
			});
		}
		/**
		* Connect to a cluster
		*/
		connect() {
			return new Promise((resolve, reject) => {
				if (this.status === "connecting" || this.status === "connect" || this.status === "ready") {
					reject(/* @__PURE__ */ new Error("Redis is already connecting/connected"));
					return;
				}
				const epoch = ++this.connectionEpoch;
				this.setStatus("connecting");
				this.resolveStartupNodeHostnames().then((nodes) => {
					if (this.connectionEpoch !== epoch) {
						debug("discard connecting after resolving startup nodes because epoch not match: %d != %d", epoch, this.connectionEpoch);
						reject(new redis_errors_1.RedisError("Connection is discarded because a new connection is made"));
						return;
					}
					if (this.status !== "connecting") {
						debug("discard connecting after resolving startup nodes because the status changed to %s", this.status);
						reject(new redis_errors_1.RedisError("Connection is aborted"));
						return;
					}
					this.connectionPool.reset(nodes);
					if (this.options.shardedSubscribers) this.shardedSubscribers.reset(this.slots, this.connectionPool.getNodes("all")).catch((err) => {
						debug("Error while starting subscribers: %s", err);
					});
					const readyHandler = () => {
						this.setStatus("ready");
						this.retryAttempts = 0;
						this.executeOfflineCommands();
						this.resetNodesRefreshInterval();
						resolve();
					};
					let closeListener = void 0;
					const refreshListener = () => {
						this.invokeReadyDelayedCallbacks(void 0);
						this.removeListener("close", closeListener);
						this.manuallyClosing = false;
						this.setStatus("connect");
						if (this.options.enableReadyCheck) this.readyCheck((err, fail) => {
							if (err || fail) {
								debug("Ready check failed (%s). Reconnecting...", err || fail);
								if (this.status === "connect") this.disconnect(true);
							} else readyHandler();
						});
						else readyHandler();
					};
					closeListener = () => {
						const error = /* @__PURE__ */ new Error("None of startup nodes is available");
						this.removeListener("refresh", refreshListener);
						this.invokeReadyDelayedCallbacks(error);
						reject(error);
					};
					this.once("refresh", refreshListener);
					this.once("close", closeListener);
					this.once("close", this.handleCloseEvent.bind(this));
					this.refreshSlotsCache((err) => {
						if (err && err.message === ClusterAllFailedError_1.default.defaultMessage) {
							Redis_1.default.prototype.silentEmit.call(this, "error", err);
							this.connectionPool.reset([]);
						}
					});
					this.subscriber.start();
					if (this.options.shardedSubscribers) this.shardedSubscribers.start().catch((err) => {
						debug("Error while starting subscribers: %s", err);
					});
				}).catch((err) => {
					this.setStatus("close");
					this.handleCloseEvent(err);
					this.invokeReadyDelayedCallbacks(err);
					reject(err);
				});
			});
		}
		/**
		* Disconnect from every node in the cluster.
		*/
		disconnect(reconnect = false) {
			const status = this.status;
			this.setStatus("disconnecting");
			if (!reconnect) this.manuallyClosing = true;
			if (this.reconnectTimeout && !reconnect) {
				clearTimeout(this.reconnectTimeout);
				this.reconnectTimeout = null;
				debug("Canceled reconnecting attempts");
			}
			this.clearNodesRefreshInterval();
			this.subscriber.stop();
			if (this.options.shardedSubscribers) this.shardedSubscribers.stop();
			if (status === "wait") {
				this.setStatus("close");
				this.handleCloseEvent();
			} else this.connectionPool.reset([]);
		}
		/**
		* Quit the cluster gracefully.
		*/
		quit(callback) {
			const status = this.status;
			this.setStatus("disconnecting");
			this.manuallyClosing = true;
			if (this.reconnectTimeout) {
				clearTimeout(this.reconnectTimeout);
				this.reconnectTimeout = null;
			}
			this.clearNodesRefreshInterval();
			this.subscriber.stop();
			if (this.options.shardedSubscribers) this.shardedSubscribers.stop();
			if (status === "wait") {
				const ret = (0, standard_as_callback_1.default)(Promise.resolve("OK"), callback);
				setImmediate(function() {
					this.setStatus("close");
					this.handleCloseEvent();
				}.bind(this));
				return ret;
			}
			return (0, standard_as_callback_1.default)(Promise.all(this.nodes().map((node) => node.quit().catch((err) => {
				if (err.message === utils_1.CONNECTION_CLOSED_ERROR_MSG) return "OK";
				throw err;
			}))).then(() => "OK"), callback);
		}
		/**
		* Create a new instance with the same startup nodes and options as the current one.
		*
		* @example
		* ```js
		* var cluster = new Redis.Cluster([{ host: "127.0.0.1", port: "30001" }]);
		* var anotherCluster = cluster.duplicate();
		* ```
		*/
		duplicate(overrideStartupNodes = [], overrideOptions = {}) {
			const startupNodes = overrideStartupNodes.length > 0 ? overrideStartupNodes : this.startupNodes.slice(0);
			const options = Object.assign({}, this.options, overrideOptions);
			return new Cluster(startupNodes, options);
		}
		/**
		* Get nodes with the specified role
		*/
		nodes(role = "all") {
			if (role !== "all" && role !== "master" && role !== "slave") throw new Error("Invalid role \"" + role + "\". Expected \"all\", \"master\" or \"slave\"");
			return this.connectionPool.getNodes(role);
		}
		/**
		* This is needed in order not to install a listener for each auto pipeline
		*
		* @ignore
		*/
		delayUntilReady(callback) {
			this._readyDelayedCallbacks.push(callback);
		}
		/**
		* Get the number of commands queued in automatic pipelines.
		*
		* This is not available (and returns 0) until the cluster is connected and slots information have been received.
		*/
		get autoPipelineQueueSize() {
			let queued = 0;
			for (const pipeline of this._autoPipelines.values()) queued += pipeline.length;
			return queued;
		}
		/**
		* Refresh the slot cache
		*
		* @ignore
		*/
		refreshSlotsCache(callback) {
			if (callback) this._refreshSlotsCacheCallbacks.push(callback);
			if (this.isRefreshing) return;
			this.isRefreshing = true;
			const _this = this;
			const wrapper = (error) => {
				this.isRefreshing = false;
				for (const callback of this._refreshSlotsCacheCallbacks) callback(error);
				this._refreshSlotsCacheCallbacks = [];
			};
			const nodes = (0, utils_1.shuffle)(this.connectionPool.getNodes());
			let lastNodeError = null;
			function tryNode(index) {
				if (index === nodes.length) {
					const error = new ClusterAllFailedError_1.default(ClusterAllFailedError_1.default.defaultMessage, lastNodeError);
					return wrapper(error);
				}
				const node = nodes[index];
				const key = `${node.options.host}:${node.options.port}`;
				debug("getting slot cache from %s", key);
				_this.getInfoFromNode(node, function(err) {
					switch (_this.status) {
						case "close":
						case "end": return wrapper(/* @__PURE__ */ new Error("Cluster is disconnected."));
						case "disconnecting": return wrapper(/* @__PURE__ */ new Error("Cluster is disconnecting."));
					}
					if (err) {
						_this.emit("node error", err, key);
						lastNodeError = err;
						tryNode(index + 1);
					} else {
						_this.emit("refresh");
						wrapper();
					}
				});
			}
			tryNode(0);
		}
		/**
		* @ignore
		*/
		sendCommand(command, stream, node) {
			if (this.status === "wait") this.connect().catch(utils_1.noop);
			if (this.status === "end") {
				command.reject(new Error(utils_1.CONNECTION_CLOSED_ERROR_MSG));
				return command.promise;
			}
			let to = this.options.scaleReads;
			if (to !== "master") {
				if (!(command.isReadOnly || (0, commands_1.exists)(command.name) && (0, commands_1.hasFlag)(command.name, "readonly"))) to = "master";
			}
			let targetSlot = node ? node.slot : command.getSlot();
			const ttl = {};
			const _this = this;
			if (!node && !REJECT_OVERWRITTEN_COMMANDS.has(command)) {
				REJECT_OVERWRITTEN_COMMANDS.add(command);
				const reject = command.reject;
				command.reject = function(err) {
					const partialTry = tryConnection.bind(null, true);
					_this.handleError(err, ttl, {
						moved: function(slot, key) {
							debug("command %s is moved to %s", command.name, key);
							targetSlot = Number(slot);
							if (_this.slots[slot]) _this.slots[slot][0] = key;
							else _this.slots[slot] = [key];
							_this._groupsBySlot[slot] = _this._groupsIds[_this.slots[slot].join(";")];
							_this.connectionPool.findOrCreate(_this.natMapper(key));
							tryConnection();
							debug("refreshing slot caches... (triggered by MOVED error)");
							_this.refreshSlotsCache();
						},
						ask: function(slot, key) {
							debug("command %s is required to ask %s:%s", command.name, key);
							const mapped = _this.natMapper(key);
							_this.connectionPool.findOrCreate(mapped);
							tryConnection(false, `${mapped.host}:${mapped.port}`);
						},
						tryagain: partialTry,
						clusterDown: partialTry,
						connectionClosed: partialTry,
						maxRedirections: function(redirectionError) {
							reject.call(command, redirectionError);
						},
						defaults: function() {
							reject.call(command, err);
						}
					});
				};
			}
			tryConnection();
			function tryConnection(random, asking) {
				if (_this.status === "end") {
					command.reject(new redis_errors_1.AbortError("Cluster is ended."));
					return;
				}
				let redis;
				if (_this.status === "ready" || command.name === "cluster") {
					if (node && node.redis) redis = node.redis;
					else if (Command_1.default.checkFlag("ENTER_SUBSCRIBER_MODE", command.name) || Command_1.default.checkFlag("EXIT_SUBSCRIBER_MODE", command.name)) {
						if (_this.options.shardedSubscribers && (command.name == "ssubscribe" || command.name == "sunsubscribe")) {
							const sub = _this.shardedSubscribers.getResponsibleSubscriber(targetSlot);
							if (!sub) {
								command.reject(new redis_errors_1.AbortError(`No sharded subscriber for slot: ${targetSlot}`));
								return;
							}
							let status = -1;
							if (command.name == "ssubscribe") status = _this.shardedSubscribers.addChannels(command.getKeys());
							if (command.name == "sunsubscribe") status = _this.shardedSubscribers.removeChannels(command.getKeys());
							if (status !== -1) redis = sub.getInstance();
							else command.reject(new redis_errors_1.AbortError("Possible CROSSSLOT error: All channels must hash to the same slot"));
						} else redis = _this.subscriber.getInstance();
						if (!redis) {
							command.reject(new redis_errors_1.AbortError("No subscriber for the cluster"));
							return;
						}
					} else {
						if (!random) {
							if (typeof targetSlot === "number" && _this.slots[targetSlot]) {
								const nodeKeys = _this.slots[targetSlot];
								if (typeof to === "function") {
									const nodes = nodeKeys.map(function(key) {
										return _this.connectionPool.getInstanceByKey(key);
									});
									redis = to(nodes, command);
									if (Array.isArray(redis)) redis = (0, utils_1.sample)(redis);
									if (!redis) redis = nodes[0];
								} else {
									let key;
									if (to === "all") key = (0, utils_1.sample)(nodeKeys);
									else if (to === "slave" && nodeKeys.length > 1) key = (0, utils_1.sample)(nodeKeys, 1);
									else key = nodeKeys[0];
									redis = _this.connectionPool.getInstanceByKey(key);
								}
							}
							if (asking) {
								redis = _this.connectionPool.getInstanceByKey(asking);
								redis.asking();
							}
						}
						if (!redis) redis = (typeof to === "function" ? null : _this.connectionPool.getSampleInstance(to)) || _this.connectionPool.getSampleInstance("all");
						if (redis && !_this.options.enableOfflineQueue && redis.status !== "ready" && redis.status !== "wait") {
							command.reject(new Error(utils_1.CONNECTION_CLOSED_ERROR_MSG));
							return;
						}
					}
					if (node && !node.redis) node.redis = redis;
				}
				if (!redis && _this.options.enableOfflineQueue) {
					_this.offlineQueue.push({
						command,
						stream,
						node
					});
					return;
				}
				if (!redis) {
					command.reject(/* @__PURE__ */ new Error("Cluster isn't ready and enableOfflineQueue options is false"));
					return;
				}
				redis.sendCommand(command, stream);
			}
			return command.promise;
		}
		sscanStream(key, options) {
			return this.createScanStream("sscan", {
				key,
				options
			});
		}
		sscanBufferStream(key, options) {
			return this.createScanStream("sscanBuffer", {
				key,
				options
			});
		}
		hscanStream(key, options) {
			return this.createScanStream("hscan", {
				key,
				options
			});
		}
		hscanBufferStream(key, options) {
			return this.createScanStream("hscanBuffer", {
				key,
				options
			});
		}
		zscanStream(key, options) {
			return this.createScanStream("zscan", {
				key,
				options
			});
		}
		zscanBufferStream(key, options) {
			return this.createScanStream("zscanBuffer", {
				key,
				options
			});
		}
		/**
		* @ignore
		*/
		handleError(error, ttl, handlers) {
			if (typeof ttl.value === "undefined") ttl.value = this.options.maxRedirections;
			else ttl.value -= 1;
			if (ttl.value <= 0) {
				handlers.maxRedirections(/* @__PURE__ */ new Error("Too many Cluster redirections. Last error: " + error));
				return;
			}
			const errv = error.message.split(" ");
			if (errv[0] === "MOVED") {
				const timeout = this.options.retryDelayOnMoved;
				if (timeout && typeof timeout === "number") this.delayQueue.push("moved", handlers.moved.bind(null, errv[1], errv[2]), { timeout });
				else handlers.moved(errv[1], errv[2]);
			} else if (errv[0] === "ASK") handlers.ask(errv[1], errv[2]);
			else if (errv[0] === "TRYAGAIN") this.delayQueue.push("tryagain", handlers.tryagain, { timeout: this.options.retryDelayOnTryAgain });
			else if (errv[0] === "CLUSTERDOWN" && this.options.retryDelayOnClusterDown > 0) this.delayQueue.push("clusterdown", handlers.connectionClosed, {
				timeout: this.options.retryDelayOnClusterDown,
				callback: this.refreshSlotsCache.bind(this)
			});
			else if (error.message === utils_1.CONNECTION_CLOSED_ERROR_MSG && this.options.retryDelayOnFailover > 0 && this.status === "ready") this.delayQueue.push("failover", handlers.connectionClosed, {
				timeout: this.options.retryDelayOnFailover,
				callback: this.refreshSlotsCache.bind(this)
			});
			else handlers.defaults();
		}
		resetOfflineQueue() {
			this.offlineQueue = new Deque();
		}
		clearNodesRefreshInterval() {
			if (this.slotsTimer) {
				clearTimeout(this.slotsTimer);
				this.slotsTimer = null;
			}
		}
		resetNodesRefreshInterval() {
			if (this.slotsTimer || !this.options.slotsRefreshInterval) return;
			const nextRound = () => {
				this.slotsTimer = setTimeout(() => {
					debug("refreshing slot caches... (triggered by \"slotsRefreshInterval\" option)");
					this.refreshSlotsCache(() => {
						nextRound();
					});
				}, this.options.slotsRefreshInterval);
			};
			nextRound();
		}
		/**
		* Change cluster instance's status
		*/
		setStatus(status) {
			debug("status: %s -> %s", this.status || "[empty]", status);
			this.status = status;
			process.nextTick(() => {
				this.emit(status);
			});
		}
		/**
		* Called when closed to check whether a reconnection should be made
		*/
		handleCloseEvent(reason) {
			var _a;
			if (reason) debug("closed because %s", reason);
			let retryDelay;
			if (!this.manuallyClosing && typeof this.options.clusterRetryStrategy === "function") retryDelay = this.options.clusterRetryStrategy.call(this, ++this.retryAttempts, reason);
			if (typeof retryDelay === "number") {
				this.setStatus("reconnecting");
				this.reconnectTimeout = setTimeout(() => {
					this.reconnectTimeout = null;
					debug("Cluster is disconnected. Retrying after %dms", retryDelay);
					this.connect().catch(function(err) {
						debug("Got error %s when reconnecting. Ignoring...", err);
					});
				}, retryDelay);
			} else {
				if (this.options.shardedSubscribers) (_a = this.subscriberGroupEmitter) === null || _a === void 0 || _a.removeAllListeners();
				this.setStatus("end");
				this.flushQueue(/* @__PURE__ */ new Error("None of startup nodes is available"));
			}
		}
		/**
		* Flush offline queue with error.
		*/
		flushQueue(error) {
			let item;
			while (item = this.offlineQueue.shift()) item.command.reject(error);
		}
		executeOfflineCommands() {
			if (this.offlineQueue.length) {
				debug("send %d commands in offline queue", this.offlineQueue.length);
				const offlineQueue = this.offlineQueue;
				this.resetOfflineQueue();
				let item;
				while (item = offlineQueue.shift()) this.sendCommand(item.command, item.stream, item.node);
			}
		}
		natMapper(nodeKey) {
			const key = typeof nodeKey === "string" ? nodeKey : `${nodeKey.host}:${nodeKey.port}`;
			let mapped = null;
			if (this.options.natMap && typeof this.options.natMap === "function") mapped = this.options.natMap(key);
			else if (this.options.natMap && typeof this.options.natMap === "object") mapped = this.options.natMap[key];
			if (mapped) {
				debug("NAT mapping %s -> %O", key, mapped);
				return Object.assign({}, mapped);
			}
			return typeof nodeKey === "string" ? (0, util_1.nodeKeyToRedisOptions)(nodeKey) : nodeKey;
		}
		getInfoFromNode(redis, callback) {
			if (!redis) return callback(/* @__PURE__ */ new Error("Node is disconnected"));
			const duplicatedConnection = redis.duplicate({
				enableOfflineQueue: true,
				enableReadyCheck: false,
				retryStrategy: null,
				connectionName: (0, util_1.getConnectionName)("refresher", this.options.redisOptions && this.options.redisOptions.connectionName)
			});
			duplicatedConnection.on("error", utils_1.noop);
			duplicatedConnection.cluster("SLOTS", (0, utils_1.timeout)((err, result) => {
				duplicatedConnection.disconnect();
				if (err) {
					debug("error encountered running CLUSTER.SLOTS: %s", err);
					return callback(err);
				}
				if (this.status === "disconnecting" || this.status === "close" || this.status === "end") {
					debug("ignore CLUSTER.SLOTS results (count: %d) since cluster status is %s", result.length, this.status);
					callback();
					return;
				}
				const nodes = [];
				debug("cluster slots result count: %d", result.length);
				for (let i = 0; i < result.length; ++i) {
					const items = result[i];
					const slotRangeStart = items[0];
					const slotRangeEnd = items[1];
					const keys = [];
					for (let j = 2; j < items.length; j++) {
						if (!items[j][0]) continue;
						const node = this.natMapper({
							host: items[j][0],
							port: items[j][1]
						});
						node.readOnly = j !== 2;
						nodes.push(node);
						keys.push(node.host + ":" + node.port);
					}
					debug("cluster slots result [%d]: slots %d~%d served by %s", i, slotRangeStart, slotRangeEnd, keys);
					for (let slot = slotRangeStart; slot <= slotRangeEnd; slot++) this.slots[slot] = keys;
				}
				this._groupsIds = Object.create(null);
				let j = 0;
				for (let i = 0; i < 16384; i++) {
					const target = (this.slots[i] || []).join(";");
					if (!target.length) {
						this._groupsBySlot[i] = void 0;
						continue;
					}
					if (!this._groupsIds[target]) this._groupsIds[target] = ++j;
					this._groupsBySlot[i] = this._groupsIds[target];
				}
				this.connectionPool.reset(nodes);
				if (this.options.shardedSubscribers) this.shardedSubscribers.reset(this.slots, this.connectionPool.getNodes("all")).catch((err) => {
					debug("Error while starting subscribers: %s", err);
				});
				callback();
			}, this.options.slotsRefreshTimeout));
		}
		invokeReadyDelayedCallbacks(err) {
			for (const c of this._readyDelayedCallbacks) process.nextTick(c, err);
			this._readyDelayedCallbacks = [];
		}
		/**
		* Check whether Cluster is able to process commands
		*/
		readyCheck(callback) {
			this.cluster("INFO", (err, res) => {
				if (err) return callback(err);
				if (typeof res !== "string") return callback();
				let state;
				const lines = res.split("\r\n");
				for (let i = 0; i < lines.length; ++i) {
					const parts = lines[i].split(":");
					if (parts[0] === "cluster_state") {
						state = parts[1];
						break;
					}
				}
				if (state === "fail") {
					debug("cluster state not ok (%s)", state);
					callback(null, state);
				} else callback();
			});
		}
		resolveSrv(hostname) {
			return new Promise((resolve, reject) => {
				this.options.resolveSrv(hostname, (err, records) => {
					if (err) return reject(err);
					const self = this, groupedRecords = (0, util_1.groupSrvRecords)(records), sortedKeys = Object.keys(groupedRecords).sort((a, b) => parseInt(a) - parseInt(b));
					function tryFirstOne(err) {
						if (!sortedKeys.length) return reject(err);
						const key = sortedKeys[0], group = groupedRecords[key], record = (0, util_1.weightSrvRecords)(group);
						if (!group.records.length) sortedKeys.shift();
						self.dnsLookup(record.name).then((host) => resolve({
							host,
							port: record.port
						}), tryFirstOne);
					}
					tryFirstOne();
				});
			});
		}
		dnsLookup(hostname) {
			return new Promise((resolve, reject) => {
				this.options.dnsLookup(hostname, (err, address) => {
					if (err) {
						debug("failed to resolve hostname %s to IP: %s", hostname, err.message);
						reject(err);
					} else {
						debug("resolved hostname %s to IP %s", hostname, address);
						resolve(address);
					}
				});
			});
		}
		/**
		* Normalize startup nodes, and resolving hostnames to IPs.
		*
		* This process happens every time when #connect() is called since
		* #startupNodes and DNS records may chanage.
		*/
		async resolveStartupNodeHostnames() {
			if (!Array.isArray(this.startupNodes) || this.startupNodes.length === 0) throw new Error("`startupNodes` should contain at least one node.");
			const startupNodes = (0, util_1.normalizeNodeOptions)(this.startupNodes);
			const hostnames = (0, util_1.getUniqueHostnamesFromOptions)(startupNodes);
			if (hostnames.length === 0) return startupNodes;
			const configs = await Promise.all(hostnames.map((this.options.useSRVRecords ? this.resolveSrv : this.dnsLookup).bind(this)));
			const hostnameToConfig = (0, utils_1.zipMap)(hostnames, configs);
			return startupNodes.map((node) => {
				const config = hostnameToConfig.get(node.host);
				if (!config) return node;
				if (this.options.useSRVRecords) return Object.assign({}, node, config);
				return Object.assign({}, node, { host: config });
			});
		}
		createScanStream(command, { key, options = {} }) {
			return new ScanStream_1.default({
				objectMode: true,
				key,
				redis: this,
				command,
				...options
			});
		}
		createShardedSubscriberGroup() {
			this.subscriberGroupEmitter = new events_1.EventEmitter();
			this.shardedSubscribers = new ClusterSubscriberGroup_1.default(this.subscriberGroupEmitter, this.options);
			const refreshSlotsCacheCallback = (err) => {
				if (err instanceof ClusterAllFailedError_1.default) this.disconnect(true);
			};
			this.subscriberGroupEmitter.on("-node", (redis, nodeKey) => {
				this.emit("-node", redis, nodeKey);
				this.refreshSlotsCache(refreshSlotsCacheCallback);
			});
			this.subscriberGroupEmitter.on("subscriberConnectFailed", ({ delay, error }) => {
				this.emit("error", error);
				setTimeout(() => {
					this.refreshSlotsCache(refreshSlotsCacheCallback);
				}, delay);
			});
			this.subscriberGroupEmitter.on("moved", () => {
				this.refreshSlotsCache(refreshSlotsCacheCallback);
			});
			this.subscriberGroupEmitter.on("-subscriber", () => {
				this.emit("-subscriber");
			});
			this.subscriberGroupEmitter.on("+subscriber", () => {
				this.emit("+subscriber");
			});
			this.subscriberGroupEmitter.on("nodeError", (error, nodeKey) => {
				this.emit("nodeError", error, nodeKey);
			});
			this.subscriberGroupEmitter.on("subscribersReady", () => {
				this.emit("subscribersReady");
			});
			for (const event of ["smessage", "smessageBuffer"]) this.subscriberGroupEmitter.on(event, (arg1, arg2, arg3) => {
				this.emit(event, arg1, arg2, arg3);
			});
		}
	};
	(0, applyMixin_1.default)(Cluster, events_1.EventEmitter);
	(0, transaction_1.addTransactionSupport)(Cluster.prototype);
	exports.default = Cluster;
}));
// builtin:esm-external-require-tls
var require_builtin_esm_external_require_tls = /* @__PURE__ */ __commonJSMin(((exports, module) => {
	module.exports = m$1.default;
}));
// ../../node_modules/.pnpm/ioredis@5.11.1_supports-color@10.2.2/node_modules/ioredis/built/connectors/AbstractConnector.js
var require_AbstractConnector = /* @__PURE__ */ __commonJSMin(((exports) => {
	Object.defineProperty(exports, "__esModule", { value: true });
	var debug = (0, require_utils().Debug)("AbstractConnector");
	var AbstractConnector = class {
		constructor(disconnectTimeout) {
			this.connecting = false;
			this.disconnectTimeout = disconnectTimeout;
		}
		check(info) {
			return true;
		}
		disconnect() {
			this.connecting = false;
			if (this.stream) {
				const stream = this.stream;
				const timeout = setTimeout(() => {
					debug("stream %s:%s still open, destroying it", stream.remoteAddress, stream.remotePort);
					stream.destroy();
				}, this.disconnectTimeout);
				stream.on("close", () => clearTimeout(timeout));
				stream.end();
			}
		}
	};
	exports.default = AbstractConnector;
}));
// ../../node_modules/.pnpm/ioredis@5.11.1_supports-color@10.2.2/node_modules/ioredis/built/connectors/StandaloneConnector.js
var require_StandaloneConnector = /* @__PURE__ */ __commonJSMin(((exports) => {
	Object.defineProperty(exports, "__esModule", { value: true });
	var net_1 = require_builtin_esm_external_require_net();
	var tls_1 = require_builtin_esm_external_require_tls();
	var utils_1 = require_utils();
	var AbstractConnector_1 = require_AbstractConnector();
	var StandaloneConnector = class extends AbstractConnector_1.default {
		constructor(options) {
			super(options.disconnectTimeout);
			this.options = options;
		}
		connect(_) {
			const { options } = this;
			this.connecting = true;
			let connectionOptions;
			if ("path" in options && options.path) connectionOptions = { path: options.path };
			else {
				connectionOptions = {};
				if ("port" in options && options.port != null) connectionOptions.port = options.port;
				if ("host" in options && options.host != null) connectionOptions.host = options.host;
				if ("family" in options && options.family != null) connectionOptions.family = options.family;
			}
			if (options.tls) Object.assign(connectionOptions, options.tls);
			return new Promise((resolve, reject) => {
				process.nextTick(() => {
					if (!this.connecting) {
						reject(new Error(utils_1.CONNECTION_CLOSED_ERROR_MSG));
						return;
					}
					try {
						if (options.tls) this.stream = (0, tls_1.connect)(connectionOptions);
						else this.stream = (0, net_1.createConnection)(connectionOptions);
					} catch (err) {
						reject(err);
						return;
					}
					this.stream.once("error", (err) => {
						this.firstError = err;
					});
					resolve(this.stream);
				});
			});
		}
	};
	exports.default = StandaloneConnector;
}));
// ../../node_modules/.pnpm/ioredis@5.11.1_supports-color@10.2.2/node_modules/ioredis/built/connectors/SentinelConnector/SentinelIterator.js
var require_SentinelIterator = /* @__PURE__ */ __commonJSMin(((exports) => {
	Object.defineProperty(exports, "__esModule", { value: true });
	function isSentinelEql(a, b) {
		return (a.host || "127.0.0.1") === (b.host || "127.0.0.1") && (a.port || 26379) === (b.port || 26379);
	}
	var SentinelIterator = class {
		constructor(sentinels) {
			this.cursor = 0;
			this.sentinels = sentinels.slice(0);
		}
		next() {
			const done = this.cursor >= this.sentinels.length;
			return {
				done,
				value: done ? void 0 : this.sentinels[this.cursor++]
			};
		}
		reset(moveCurrentEndpointToFirst) {
			if (moveCurrentEndpointToFirst && this.sentinels.length > 1 && this.cursor !== 1) this.sentinels.unshift(...this.sentinels.splice(this.cursor - 1));
			this.cursor = 0;
		}
		add(sentinel) {
			for (let i = 0; i < this.sentinels.length; i++) if (isSentinelEql(sentinel, this.sentinels[i])) return false;
			this.sentinels.push(sentinel);
			return true;
		}
		toString() {
			return `${JSON.stringify(this.sentinels)} @${this.cursor}`;
		}
	};
	exports.default = SentinelIterator;
}));
// ../../node_modules/.pnpm/ioredis@5.11.1_supports-color@10.2.2/node_modules/ioredis/built/connectors/SentinelConnector/FailoverDetector.js
var require_FailoverDetector = /* @__PURE__ */ __commonJSMin(((exports) => {
	Object.defineProperty(exports, "__esModule", { value: true });
	exports.FailoverDetector = void 0;
	var debug = (0, require_utils().Debug)("FailoverDetector");
	var CHANNEL_NAME = "+switch-master";
	var FailoverDetector = class {
		constructor(connector, sentinels) {
			this.isDisconnected = false;
			this.connector = connector;
			this.sentinels = sentinels;
		}
		cleanup() {
			this.isDisconnected = true;
			for (const sentinel of this.sentinels) sentinel.client.disconnect();
		}
		async subscribe() {
			debug("Starting FailoverDetector");
			const promises = [];
			for (const sentinel of this.sentinels) {
				const promise = sentinel.client.subscribe(CHANNEL_NAME).catch((err) => {
					debug("Failed to subscribe to failover messages on sentinel %s:%s (%s)", sentinel.address.host || "127.0.0.1", sentinel.address.port || 26739, err.message);
				});
				promises.push(promise);
				sentinel.client.on("message", (channel) => {
					if (!this.isDisconnected && channel === CHANNEL_NAME) this.disconnect();
				});
			}
			await Promise.all(promises);
		}
		disconnect() {
			this.isDisconnected = true;
			debug("Failover detected, disconnecting");
			this.connector.disconnect();
		}
	};
	exports.FailoverDetector = FailoverDetector;
}));
// ../../node_modules/.pnpm/ioredis@5.11.1_supports-color@10.2.2/node_modules/ioredis/built/connectors/SentinelConnector/index.js
var require_SentinelConnector = /* @__PURE__ */ __commonJSMin(((exports) => {
	Object.defineProperty(exports, "__esModule", { value: true });
	exports.SentinelIterator = void 0;
	var net_1 = require_builtin_esm_external_require_net();
	var utils_1 = require_utils();
	var tls_1 = require_builtin_esm_external_require_tls();
	var SentinelIterator_1 = require_SentinelIterator();
	exports.SentinelIterator = SentinelIterator_1.default;
	var AbstractConnector_1 = require_AbstractConnector();
	var Redis_1 = require_Redis();
	var FailoverDetector_1 = require_FailoverDetector();
	var debug = (0, utils_1.Debug)("SentinelConnector");
	var SentinelConnector = class extends AbstractConnector_1.default {
		constructor(options) {
			super(options.disconnectTimeout);
			this.options = options;
			this.emitter = null;
			this.failoverDetector = null;
			if (!this.options.sentinels.length) throw new Error("Requires at least one sentinel to connect to.");
			if (!this.options.name) throw new Error("Requires the name of master.");
			this.sentinelIterator = new SentinelIterator_1.default(this.options.sentinels);
		}
		check(info) {
			const roleMatches = !info.role || this.options.role === info.role;
			if (!roleMatches) {
				debug("role invalid, expected %s, but got %s", this.options.role, info.role);
				this.sentinelIterator.next();
				this.sentinelIterator.next();
				this.sentinelIterator.reset(true);
			}
			return roleMatches;
		}
		disconnect() {
			super.disconnect();
			if (this.failoverDetector) this.failoverDetector.cleanup();
		}
		connect(eventEmitter) {
			this.connecting = true;
			this.retryAttempts = 0;
			let lastError;
			const connectToNext = async () => {
				const endpoint = this.sentinelIterator.next();
				if (endpoint.done) {
					this.sentinelIterator.reset(false);
					const retryDelay = typeof this.options.sentinelRetryStrategy === "function" ? this.options.sentinelRetryStrategy(++this.retryAttempts) : null;
					let errorMsg = typeof retryDelay !== "number" ? "All sentinels are unreachable and retry is disabled." : `All sentinels are unreachable. Retrying from scratch after ${retryDelay}ms.`;
					if (lastError) errorMsg += ` Last error: ${lastError.message}`;
					debug(errorMsg);
					const error = new Error(errorMsg);
					if (typeof retryDelay === "number") {
						eventEmitter("error", error);
						await new Promise((resolve) => setTimeout(resolve, retryDelay));
						return connectToNext();
					} else throw error;
				}
				let resolved = null;
				let err = null;
				try {
					resolved = await this.resolve(endpoint.value);
				} catch (error) {
					err = error;
				}
				if (!this.connecting) throw new Error(utils_1.CONNECTION_CLOSED_ERROR_MSG);
				const endpointAddress = endpoint.value.host + ":" + endpoint.value.port;
				if (resolved) {
					debug("resolved: %s:%s from sentinel %s", resolved.host, resolved.port, endpointAddress);
					if (this.options.enableTLSForSentinelMode && this.options.tls) {
						Object.assign(resolved, this.options.tls);
						this.stream = (0, tls_1.connect)(resolved);
						this.stream.once("secureConnect", this.initFailoverDetector.bind(this));
					} else {
						this.stream = (0, net_1.createConnection)(resolved);
						this.stream.once("connect", this.initFailoverDetector.bind(this));
					}
					this.stream.once("error", (err) => {
						this.firstError = err;
					});
					return this.stream;
				} else {
					const errorMsg = err ? "failed to connect to sentinel " + endpointAddress + " because " + err.message : "connected to sentinel " + endpointAddress + " successfully, but got an invalid reply: " + resolved;
					debug(errorMsg);
					eventEmitter("sentinelError", new Error(errorMsg));
					if (err) lastError = err;
					return connectToNext();
				}
			};
			return connectToNext();
		}
		async updateSentinels(client) {
			if (!this.options.updateSentinels) return;
			const result = await client.sentinel("sentinels", this.options.name);
			if (!Array.isArray(result)) return;
			result.map(utils_1.packObject).forEach((sentinel) => {
				if ((sentinel.flags ? sentinel.flags.split(",") : []).indexOf("disconnected") === -1 && sentinel.ip && sentinel.port) {
					const endpoint = this.sentinelNatResolve(addressResponseToAddress(sentinel));
					if (this.sentinelIterator.add(endpoint)) debug("adding sentinel %s:%s", endpoint.host, endpoint.port);
				}
			});
			debug("Updated internal sentinels: %s", this.sentinelIterator);
		}
		async resolveMaster(client) {
			const result = await client.sentinel("get-master-addr-by-name", this.options.name);
			await this.updateSentinels(client);
			return this.sentinelNatResolve(Array.isArray(result) ? {
				host: result[0],
				port: Number(result[1])
			} : null);
		}
		async resolveSlave(client) {
			const result = await client.sentinel("slaves", this.options.name);
			if (!Array.isArray(result)) return null;
			const availableSlaves = result.map(utils_1.packObject).filter((slave) => slave.flags && !slave.flags.match(/(disconnected|s_down|o_down)/));
			return this.sentinelNatResolve(selectPreferredSentinel(availableSlaves, this.options.preferredSlaves));
		}
		sentinelNatResolve(item) {
			if (!item || !this.options.natMap) return item;
			const key = `${item.host}:${item.port}`;
			let result = item;
			if (typeof this.options.natMap === "function") result = this.options.natMap(key) || item;
			else if (typeof this.options.natMap === "object") result = this.options.natMap[key] || item;
			return result;
		}
		connectToSentinel(endpoint, options) {
			return new Redis_1.default({
				port: endpoint.port || 26379,
				host: endpoint.host,
				username: this.options.sentinelUsername || null,
				password: this.options.sentinelPassword || null,
				family: endpoint.family || ("path" in this.options && this.options.path ? void 0 : this.options.family),
				tls: this.options.sentinelTLS,
				retryStrategy: null,
				enableReadyCheck: false,
				connectTimeout: this.options.connectTimeout,
				commandTimeout: this.options.sentinelCommandTimeout,
				...options
			});
		}
		async resolve(endpoint) {
			const client = this.connectToSentinel(endpoint);
			client.on("error", noop);
			try {
				if (this.options.role === "slave") return await this.resolveSlave(client);
				else return await this.resolveMaster(client);
			} finally {
				client.disconnect();
			}
		}
		async initFailoverDetector() {
			var _a;
			if (!this.options.failoverDetector) return;
			this.sentinelIterator.reset(true);
			const sentinels = [];
			while (sentinels.length < this.options.sentinelMaxConnections) {
				const { done, value } = this.sentinelIterator.next();
				if (done) break;
				const client = this.connectToSentinel(value, {
					lazyConnect: true,
					retryStrategy: this.options.sentinelReconnectStrategy
				});
				client.on("reconnecting", () => {
					var _a;
					(_a = this.emitter) === null || _a === void 0 || _a.emit("sentinelReconnecting");
				});
				sentinels.push({
					address: value,
					client
				});
			}
			this.sentinelIterator.reset(false);
			if (this.failoverDetector) this.failoverDetector.cleanup();
			this.failoverDetector = new FailoverDetector_1.FailoverDetector(this, sentinels);
			await this.failoverDetector.subscribe();
			(_a = this.emitter) === null || _a === void 0 || _a.emit("failoverSubscribed");
		}
	};
	exports.default = SentinelConnector;
	function selectPreferredSentinel(availableSlaves, preferredSlaves) {
		if (availableSlaves.length === 0) return null;
		let selectedSlave;
		if (typeof preferredSlaves === "function") selectedSlave = preferredSlaves(availableSlaves);
		else if (preferredSlaves !== null && typeof preferredSlaves === "object") {
			const preferredSlavesArray = Array.isArray(preferredSlaves) ? preferredSlaves : [preferredSlaves];
			preferredSlavesArray.sort((a, b) => {
				if (!a.prio) a.prio = 1;
				if (!b.prio) b.prio = 1;
				if (a.prio < b.prio) return -1;
				if (a.prio > b.prio) return 1;
				return 0;
			});
			for (let p = 0; p < preferredSlavesArray.length; p++) {
				for (let a = 0; a < availableSlaves.length; a++) {
					const slave = availableSlaves[a];
					if (slave.ip === preferredSlavesArray[p].ip) {
						if (slave.port === preferredSlavesArray[p].port) {
							selectedSlave = slave;
							break;
						}
					}
				}
				if (selectedSlave) break;
			}
		}
		if (!selectedSlave) selectedSlave = (0, utils_1.sample)(availableSlaves);
		return addressResponseToAddress(selectedSlave);
	}
	function addressResponseToAddress(input) {
		return {
			host: input.ip,
			port: Number(input.port)
		};
	}
	function noop() {}
}));
// ../../node_modules/.pnpm/ioredis@5.11.1_supports-color@10.2.2/node_modules/ioredis/built/connectors/index.js
var require_connectors = /* @__PURE__ */ __commonJSMin(((exports) => {
	Object.defineProperty(exports, "__esModule", { value: true });
	exports.SentinelConnector = exports.StandaloneConnector = void 0;
	exports.StandaloneConnector = require_StandaloneConnector().default;
	exports.SentinelConnector = require_SentinelConnector().default;
}));
// ../../node_modules/.pnpm/ioredis@5.11.1_supports-color@10.2.2/node_modules/ioredis/built/errors/MaxRetriesPerRequestError.js
var require_MaxRetriesPerRequestError = /* @__PURE__ */ __commonJSMin(((exports) => {
	Object.defineProperty(exports, "__esModule", { value: true });
	var redis_errors_1 = require_redis_errors();
	var MaxRetriesPerRequestError = class extends redis_errors_1.AbortError {
		constructor(maxRetriesPerRequest) {
			const message = `Reached the max retries per request limit (which is ${maxRetriesPerRequest}). Refer to "maxRetriesPerRequest" option for details.`;
			super(message);
			Error.captureStackTrace(this, this.constructor);
		}
		get name() {
			return this.constructor.name;
		}
	};
	exports.default = MaxRetriesPerRequestError;
}));
// ../../node_modules/.pnpm/ioredis@5.11.1_supports-color@10.2.2/node_modules/ioredis/built/errors/index.js
var require_errors = /* @__PURE__ */ __commonJSMin(((exports) => {
	Object.defineProperty(exports, "__esModule", { value: true });
	exports.MaxRetriesPerRequestError = void 0;
	exports.MaxRetriesPerRequestError = require_MaxRetriesPerRequestError().default;
}));
// builtin:esm-external-require-string_decoder
var require_builtin_esm_external_require_string_decoder = /* @__PURE__ */ __commonJSMin(((exports, module) => {
	module.exports = m.default;
}));
// ../../node_modules/.pnpm/redis-parser@3.0.0/node_modules/redis-parser/lib/parser.js
var require_parser = /* @__PURE__ */ __commonJSMin(((exports, module) => {
	var Buffer = require_builtin_esm_external_require_buffer().Buffer;
	var decoder = new (require_builtin_esm_external_require_string_decoder()).StringDecoder();
	var errors = require_redis_errors();
	var ReplyError = errors.ReplyError;
	var ParserError = errors.ParserError;
	var bufferPool = Buffer.allocUnsafe(32768);
	var bufferOffset = 0;
	var interval = null;
	var counter = 0;
	var notDecreased = 0;
	/**
	* Used for integer numbers only
	* @param {JavascriptRedisParser} parser
	* @returns {undefined|number}
	*/
	function parseSimpleNumbers(parser) {
		const length = parser.buffer.length - 1;
		var offset = parser.offset;
		var number = 0;
		var sign = 1;
		if (parser.buffer[offset] === 45) {
			sign = -1;
			offset++;
		}
		while (offset < length) {
			const c1 = parser.buffer[offset++];
			if (c1 === 13) {
				parser.offset = offset + 1;
				return sign * number;
			}
			number = number * 10 + (c1 - 48);
		}
	}
	/**
	* Used for integer numbers in case of the returnNumbers option
	*
	* Reading the string as parts of n SMI is more efficient than
	* using a string directly.
	*
	* @param {JavascriptRedisParser} parser
	* @returns {undefined|string}
	*/
	function parseStringNumbers(parser) {
		const length = parser.buffer.length - 1;
		var offset = parser.offset;
		var number = 0;
		var res = "";
		if (parser.buffer[offset] === 45) {
			res += "-";
			offset++;
		}
		while (offset < length) {
			var c1 = parser.buffer[offset++];
			if (c1 === 13) {
				parser.offset = offset + 1;
				if (number !== 0) res += number;
				return res;
			} else if (number > 429496728) {
				res += number * 10 + (c1 - 48);
				number = 0;
			} else if (c1 === 48 && number === 0) res += 0;
			else number = number * 10 + (c1 - 48);
		}
	}
	/**
	* Parse a '+' redis simple string response but forward the offsets
	* onto convertBufferRange to generate a string.
	* @param {JavascriptRedisParser} parser
	* @returns {undefined|string|Buffer}
	*/
	function parseSimpleString(parser) {
		const start = parser.offset;
		const buffer = parser.buffer;
		const length = buffer.length - 1;
		var offset = start;
		while (offset < length) if (buffer[offset++] === 13) {
			parser.offset = offset + 1;
			if (parser.optionReturnBuffers === true) return parser.buffer.slice(start, offset - 1);
			return parser.buffer.toString("utf8", start, offset - 1);
		}
	}
	/**
	* Returns the read length
	* @param {JavascriptRedisParser} parser
	* @returns {undefined|number}
	*/
	function parseLength(parser) {
		const length = parser.buffer.length - 1;
		var offset = parser.offset;
		var number = 0;
		while (offset < length) {
			const c1 = parser.buffer[offset++];
			if (c1 === 13) {
				parser.offset = offset + 1;
				return number;
			}
			number = number * 10 + (c1 - 48);
		}
	}
	/**
	* Parse a ':' redis integer response
	*
	* If stringNumbers is activated the parser always returns numbers as string
	* This is important for big numbers (number > Math.pow(2, 53)) as js numbers
	* are 64bit floating point numbers with reduced precision
	*
	* @param {JavascriptRedisParser} parser
	* @returns {undefined|number|string}
	*/
	function parseInteger(parser) {
		if (parser.optionStringNumbers === true) return parseStringNumbers(parser);
		return parseSimpleNumbers(parser);
	}
	/**
	* Parse a '$' redis bulk string response
	* @param {JavascriptRedisParser} parser
	* @returns {undefined|null|string}
	*/
	function parseBulkString(parser) {
		const length = parseLength(parser);
		if (length === void 0) return;
		if (length < 0) return null;
		const offset = parser.offset + length;
		if (offset + 2 > parser.buffer.length) {
			parser.bigStrSize = offset + 2;
			parser.totalChunkSize = parser.buffer.length;
			parser.bufferCache.push(parser.buffer);
			return;
		}
		const start = parser.offset;
		parser.offset = offset + 2;
		if (parser.optionReturnBuffers === true) return parser.buffer.slice(start, offset);
		return parser.buffer.toString("utf8", start, offset);
	}
	/**
	* Parse a '-' redis error response
	* @param {JavascriptRedisParser} parser
	* @returns {ReplyError}
	*/
	function parseError(parser) {
		var string = parseSimpleString(parser);
		if (string !== void 0) {
			if (parser.optionReturnBuffers === true) string = string.toString();
			return new ReplyError(string);
		}
	}
	/**
	* Parsing error handler, resets parser buffer
	* @param {JavascriptRedisParser} parser
	* @param {number} type
	* @returns {undefined}
	*/
	function handleError(parser, type) {
		const err = new ParserError("Protocol error, got " + JSON.stringify(String.fromCharCode(type)) + " as reply type byte", JSON.stringify(parser.buffer), parser.offset);
		parser.buffer = null;
		parser.returnFatalError(err);
	}
	/**
	* Parse a '*' redis array response
	* @param {JavascriptRedisParser} parser
	* @returns {undefined|null|any[]}
	*/
	function parseArray(parser) {
		const length = parseLength(parser);
		if (length === void 0) return;
		if (length < 0) return null;
		return parseArrayElements(parser, new Array(length), 0);
	}
	/**
	* Push a partly parsed array to the stack
	*
	* @param {JavascriptRedisParser} parser
	* @param {any[]} array
	* @param {number} pos
	* @returns {undefined}
	*/
	function pushArrayCache(parser, array, pos) {
		parser.arrayCache.push(array);
		parser.arrayPos.push(pos);
	}
	/**
	* Parse chunked redis array response
	* @param {JavascriptRedisParser} parser
	* @returns {undefined|any[]}
	*/
	function parseArrayChunks(parser) {
		const tmp = parser.arrayCache.pop();
		var pos = parser.arrayPos.pop();
		if (parser.arrayCache.length) {
			const res = parseArrayChunks(parser);
			if (res === void 0) {
				pushArrayCache(parser, tmp, pos);
				return;
			}
			tmp[pos++] = res;
		}
		return parseArrayElements(parser, tmp, pos);
	}
	/**
	* Parse redis array response elements
	* @param {JavascriptRedisParser} parser
	* @param {Array} responses
	* @param {number} i
	* @returns {undefined|null|any[]}
	*/
	function parseArrayElements(parser, responses, i) {
		const bufferLength = parser.buffer.length;
		while (i < responses.length) {
			const offset = parser.offset;
			if (parser.offset >= bufferLength) {
				pushArrayCache(parser, responses, i);
				return;
			}
			const response = parseType(parser, parser.buffer[parser.offset++]);
			if (response === void 0) {
				if (!(parser.arrayCache.length || parser.bufferCache.length)) parser.offset = offset;
				pushArrayCache(parser, responses, i);
				return;
			}
			responses[i] = response;
			i++;
		}
		return responses;
	}
	/**
	* Called the appropriate parser for the specified type.
	*
	* 36: $
	* 43: +
	* 42: *
	* 58: :
	* 45: -
	*
	* @param {JavascriptRedisParser} parser
	* @param {number} type
	* @returns {*}
	*/
	function parseType(parser, type) {
		switch (type) {
			case 36: return parseBulkString(parser);
			case 43: return parseSimpleString(parser);
			case 42: return parseArray(parser);
			case 58: return parseInteger(parser);
			case 45: return parseError(parser);
			default: return handleError(parser, type);
		}
	}
	/**
	* Decrease the bufferPool size over time
	*
	* Balance between increasing and decreasing the bufferPool.
	* Decrease the bufferPool by 10% by removing the first 10% of the current pool.
	* @returns {undefined}
	*/
	function decreaseBufferPool() {
		if (bufferPool.length > 51200) {
			if (counter === 1 || notDecreased > counter * 2) {
				const minSliceLen = Math.floor(bufferPool.length / 10);
				const sliceLength = minSliceLen < bufferOffset ? bufferOffset : minSliceLen;
				bufferOffset = 0;
				bufferPool = bufferPool.slice(sliceLength, bufferPool.length);
			} else {
				notDecreased++;
				counter--;
			}
		} else {
			clearInterval(interval);
			counter = 0;
			notDecreased = 0;
			interval = null;
		}
	}
	/**
	* Check if the requested size fits in the current bufferPool.
	* If it does not, reset and increase the bufferPool accordingly.
	*
	* @param {number} length
	* @returns {undefined}
	*/
	function resizeBuffer(length) {
		if (bufferPool.length < length + bufferOffset) {
			const multiplier = length > 78643200 ? 2 : 3;
			if (bufferOffset > 0x6f00000) bufferOffset = 52428800;
			bufferPool = Buffer.allocUnsafe(length * multiplier + bufferOffset);
			bufferOffset = 0;
			counter++;
			if (interval === null) interval = setInterval(decreaseBufferPool, 50);
		}
	}
	/**
	* Concat a bulk string containing multiple chunks
	*
	* Notes:
	* 1) The first chunk might contain the whole bulk string including the \r
	* 2) We are only safe to fully add up elements that are neither the first nor any of the last two elements
	*
	* @param {JavascriptRedisParser} parser
	* @returns {String}
	*/
	function concatBulkString(parser) {
		const list = parser.bufferCache;
		const oldOffset = parser.offset;
		var chunks = list.length;
		var offset = parser.bigStrSize - parser.totalChunkSize;
		parser.offset = offset;
		if (offset <= 2) {
			if (chunks === 2) return list[0].toString("utf8", oldOffset, list[0].length + offset - 2);
			chunks--;
			offset = list[list.length - 2].length + offset;
		}
		var res = decoder.write(list[0].slice(oldOffset));
		for (var i = 1; i < chunks - 1; i++) res += decoder.write(list[i]);
		res += decoder.end(list[i].slice(0, offset - 2));
		return res;
	}
	/**
	* Concat the collected chunks from parser.bufferCache.
	*
	* Increases the bufferPool size beforehand if necessary.
	*
	* @param {JavascriptRedisParser} parser
	* @returns {Buffer}
	*/
	function concatBulkBuffer(parser) {
		const list = parser.bufferCache;
		const oldOffset = parser.offset;
		const length = parser.bigStrSize - oldOffset - 2;
		var chunks = list.length;
		var offset = parser.bigStrSize - parser.totalChunkSize;
		parser.offset = offset;
		if (offset <= 2) {
			if (chunks === 2) return list[0].slice(oldOffset, list[0].length + offset - 2);
			chunks--;
			offset = list[list.length - 2].length + offset;
		}
		resizeBuffer(length);
		const start = bufferOffset;
		list[0].copy(bufferPool, start, oldOffset, list[0].length);
		bufferOffset += list[0].length - oldOffset;
		for (var i = 1; i < chunks - 1; i++) {
			list[i].copy(bufferPool, bufferOffset);
			bufferOffset += list[i].length;
		}
		list[i].copy(bufferPool, bufferOffset, 0, offset - 2);
		bufferOffset += offset - 2;
		return bufferPool.slice(start, bufferOffset);
	}
	var JavascriptRedisParser = class {
		/**
		* Javascript Redis Parser constructor
		* @param {{returnError: Function, returnReply: Function, returnFatalError?: Function, returnBuffers: boolean, stringNumbers: boolean }} options
		* @constructor
		*/
		constructor(options) {
			if (!options) throw new TypeError("Options are mandatory.");
			if (typeof options.returnError !== "function" || typeof options.returnReply !== "function") throw new TypeError("The returnReply and returnError options have to be functions.");
			this.setReturnBuffers(!!options.returnBuffers);
			this.setStringNumbers(!!options.stringNumbers);
			this.returnError = options.returnError;
			this.returnFatalError = options.returnFatalError || options.returnError;
			this.returnReply = options.returnReply;
			this.reset();
		}
		/**
		* Reset the parser values to the initial state
		*
		* @returns {undefined}
		*/
		reset() {
			this.offset = 0;
			this.buffer = null;
			this.bigStrSize = 0;
			this.totalChunkSize = 0;
			this.bufferCache = [];
			this.arrayCache = [];
			this.arrayPos = [];
		}
		/**
		* Set the returnBuffers option
		*
		* @param {boolean} returnBuffers
		* @returns {undefined}
		*/
		setReturnBuffers(returnBuffers) {
			if (typeof returnBuffers !== "boolean") throw new TypeError("The returnBuffers argument has to be a boolean");
			this.optionReturnBuffers = returnBuffers;
		}
		/**
		* Set the stringNumbers option
		*
		* @param {boolean} stringNumbers
		* @returns {undefined}
		*/
		setStringNumbers(stringNumbers) {
			if (typeof stringNumbers !== "boolean") throw new TypeError("The stringNumbers argument has to be a boolean");
			this.optionStringNumbers = stringNumbers;
		}
		/**
		* Parse the redis buffer
		* @param {Buffer} buffer
		* @returns {undefined}
		*/
		execute(buffer) {
			if (this.buffer === null) {
				this.buffer = buffer;
				this.offset = 0;
			} else if (this.bigStrSize === 0) {
				const oldLength = this.buffer.length;
				const remainingLength = oldLength - this.offset;
				const newBuffer = Buffer.allocUnsafe(remainingLength + buffer.length);
				this.buffer.copy(newBuffer, 0, this.offset, oldLength);
				buffer.copy(newBuffer, remainingLength, 0, buffer.length);
				this.buffer = newBuffer;
				this.offset = 0;
				if (this.arrayCache.length) {
					const arr = parseArrayChunks(this);
					if (arr === void 0) return;
					this.returnReply(arr);
				}
			} else if (this.totalChunkSize + buffer.length >= this.bigStrSize) {
				this.bufferCache.push(buffer);
				var tmp = this.optionReturnBuffers ? concatBulkBuffer(this) : concatBulkString(this);
				this.bigStrSize = 0;
				this.bufferCache = [];
				this.buffer = buffer;
				if (this.arrayCache.length) {
					this.arrayCache[0][this.arrayPos[0]++] = tmp;
					tmp = parseArrayChunks(this);
					if (tmp === void 0) return;
				}
				this.returnReply(tmp);
			} else {
				this.bufferCache.push(buffer);
				this.totalChunkSize += buffer.length;
				return;
			}
			while (this.offset < this.buffer.length) {
				const offset = this.offset;
				const type = this.buffer[this.offset++];
				const response = parseType(this, type);
				if (response === void 0) {
					if (!(this.arrayCache.length || this.bufferCache.length)) this.offset = offset;
					return;
				}
				if (type === 45) this.returnError(response);
				else this.returnReply(response);
			}
			this.buffer = null;
		}
	};
	module.exports = JavascriptRedisParser;
}));
// ../../node_modules/.pnpm/redis-parser@3.0.0/node_modules/redis-parser/index.js
var require_redis_parser = /* @__PURE__ */ __commonJSMin(((exports, module) => {
	module.exports = require_parser();
}));
// ../../node_modules/.pnpm/ioredis@5.11.1_supports-color@10.2.2/node_modules/ioredis/built/SubscriptionSet.js
var require_SubscriptionSet = /* @__PURE__ */ __commonJSMin(((exports) => {
	Object.defineProperty(exports, "__esModule", { value: true });
	/**
	* Tiny class to simplify dealing with subscription set
	*/
	var SubscriptionSet = class {
		constructor() {
			this.set = {
				subscribe: {},
				psubscribe: {},
				ssubscribe: {}
			};
		}
		add(set, channel) {
			this.set[mapSet(set)][channel] = true;
		}
		del(set, channel) {
			delete this.set[mapSet(set)][channel];
		}
		channels(set) {
			return Object.keys(this.set[mapSet(set)]);
		}
		isEmpty() {
			return this.channels("subscribe").length === 0 && this.channels("psubscribe").length === 0 && this.channels("ssubscribe").length === 0;
		}
	};
	exports.default = SubscriptionSet;
	function mapSet(set) {
		if (set === "unsubscribe") return "subscribe";
		if (set === "punsubscribe") return "psubscribe";
		if (set === "sunsubscribe") return "ssubscribe";
		return set;
	}
}));
// ../../node_modules/.pnpm/ioredis@5.11.1_supports-color@10.2.2/node_modules/ioredis/built/DataHandler.js
var require_DataHandler = /* @__PURE__ */ __commonJSMin(((exports) => {
	Object.defineProperty(exports, "__esModule", { value: true });
	var Command_1 = require_Command();
	var utils_1 = require_utils();
	var RedisParser = require_redis_parser();
	var SubscriptionSet_1 = require_SubscriptionSet();
	var debug = (0, utils_1.Debug)("dataHandler");
	var DataHandler = class {
		constructor(redis, parserOptions) {
			this.redis = redis;
			const parser = new RedisParser({
				stringNumbers: parserOptions.stringNumbers,
				returnBuffers: true,
				returnError: (err) => {
					this.returnError(err);
				},
				returnFatalError: (err) => {
					this.returnFatalError(err);
				},
				returnReply: (reply) => {
					this.returnReply(reply);
				}
			});
			redis.stream.prependListener("data", (data) => {
				parser.execute(data);
			});
			redis.stream.resume();
		}
		returnFatalError(err) {
			err.message += ". Please report this.";
			this.redis.recoverFromFatalError(err, err, { offlineQueue: false });
		}
		returnError(err) {
			const item = this.shiftCommand(err);
			if (!item) return;
			err.command = {
				name: item.command.name,
				args: item.command.args
			};
			if (item.command.name == "ssubscribe" && err.message.includes("MOVED")) {
				this.redis.emit("moved");
				return;
			}
			this.redis.handleReconnection(err, item);
		}
		returnReply(reply) {
			if (this.handleMonitorReply(reply)) return;
			if (this.handleSubscriberReply(reply)) return;
			const item = this.shiftCommand(reply);
			if (!item) return;
			if (Command_1.default.checkFlag("ENTER_SUBSCRIBER_MODE", item.command.name)) {
				this.redis.condition.subscriber = new SubscriptionSet_1.default();
				this.redis.condition.subscriber.add(item.command.name, reply[1].toString());
				if (!fillSubCommand(item.command, reply[2])) this.redis.commandQueue.unshift(item);
			} else if (Command_1.default.checkFlag("EXIT_SUBSCRIBER_MODE", item.command.name)) {
				if (!fillUnsubCommand(item.command, reply[2])) this.redis.commandQueue.unshift(item);
			} else item.command.resolve(reply);
		}
		handleSubscriberReply(reply) {
			if (!this.redis.condition.subscriber) return false;
			const replyType = Array.isArray(reply) ? reply[0].toString() : null;
			debug("receive reply \"%s\" in subscriber mode", replyType);
			switch (replyType) {
				case "message":
					if (this.redis.listeners("message").length > 0) this.redis.emit("message", reply[1].toString(), reply[2] ? reply[2].toString() : "");
					this.redis.emit("messageBuffer", reply[1], reply[2]);
					break;
				case "pmessage": {
					const pattern = reply[1].toString();
					if (this.redis.listeners("pmessage").length > 0) this.redis.emit("pmessage", pattern, reply[2].toString(), reply[3].toString());
					this.redis.emit("pmessageBuffer", pattern, reply[2], reply[3]);
					break;
				}
				case "smessage":
					if (this.redis.listeners("smessage").length > 0) this.redis.emit("smessage", reply[1].toString(), reply[2] ? reply[2].toString() : "");
					this.redis.emit("smessageBuffer", reply[1], reply[2]);
					break;
				case "ssubscribe":
				case "subscribe":
				case "psubscribe": {
					const channel = reply[1].toString();
					this.redis.condition.subscriber.add(replyType, channel);
					const item = this.shiftCommand(reply);
					if (!item) return;
					if (!fillSubCommand(item.command, reply[2])) this.redis.commandQueue.unshift(item);
					break;
				}
				case "sunsubscribe":
				case "unsubscribe":
				case "punsubscribe": {
					const channel = reply[1] ? reply[1].toString() : null;
					if (channel) this.redis.condition.subscriber.del(replyType, channel);
					const count = reply[2];
					if (Number(count) === 0) this.redis.condition.subscriber = false;
					const item = this.shiftCommand(reply);
					if (!item) return;
					if (!fillUnsubCommand(item.command, count)) this.redis.commandQueue.unshift(item);
					break;
				}
				default: {
					const item = this.shiftCommand(reply);
					if (!item) return;
					item.command.resolve(reply);
				}
			}
			return true;
		}
		handleMonitorReply(reply) {
			if (this.redis.status !== "monitoring") return false;
			const replyStr = reply.toString();
			if (replyStr === "OK") return false;
			const len = replyStr.indexOf(" ");
			const timestamp = replyStr.slice(0, len);
			const argIndex = replyStr.indexOf("\"");
			const args = replyStr.slice(argIndex + 1, -1).split("\" \"").map((elem) => elem.replace(/\\"/g, "\""));
			const dbAndSource = replyStr.slice(len + 2, argIndex - 2).split(" ");
			this.redis.emit("monitor", timestamp, args, dbAndSource[1], dbAndSource[0]);
			return true;
		}
		shiftCommand(reply) {
			const item = this.redis.commandQueue.shift();
			if (!item) {
				const error = /* @__PURE__ */ new Error("Command queue state error. If you can reproduce this, please report it." + (reply instanceof Error ? ` Last error: ${reply.message}` : ` Last reply: ${reply.toString()}`));
				this.redis.emit("error", error);
				return null;
			}
			return item;
		}
	};
	exports.default = DataHandler;
	var remainingRepliesMap = /* @__PURE__ */ new WeakMap();
	function fillSubCommand(command, count) {
		let remainingReplies = remainingRepliesMap.has(command) ? remainingRepliesMap.get(command) : command.args.length;
		remainingReplies -= 1;
		if (remainingReplies <= 0) {
			command.resolve(count);
			remainingRepliesMap.delete(command);
			return true;
		}
		remainingRepliesMap.set(command, remainingReplies);
		return false;
	}
	function fillUnsubCommand(command, count) {
		let remainingReplies = remainingRepliesMap.has(command) ? remainingRepliesMap.get(command) : command.args.length;
		if (remainingReplies === 0) {
			if (Number(count) === 0) {
				remainingRepliesMap.delete(command);
				command.resolve(count);
				return true;
			}
			return false;
		}
		remainingReplies -= 1;
		if (remainingReplies <= 0) {
			command.resolve(count);
			return true;
		}
		remainingRepliesMap.set(command, remainingReplies);
		return false;
	}
}));
// ../../node_modules/.pnpm/ioredis@5.11.1_supports-color@10.2.2/node_modules/ioredis/built/redis/event_handler.js
var require_event_handler = /* @__PURE__ */ __commonJSMin(((exports) => {
	Object.defineProperty(exports, "__esModule", { value: true });
	exports.readyHandler = exports.errorHandler = exports.closeHandler = exports.connectHandler = void 0;
	var redis_errors_1 = require_redis_errors();
	var Command_1 = require_Command();
	var errors_1 = require_errors();
	var utils_1 = require_utils();
	var DataHandler_1 = require_DataHandler();
	var debug = (0, utils_1.Debug)("connection");
	function connectHandler(self) {
		return function() {
			var _a;
			self.setStatus("connect");
			self.resetCommandQueue();
			let flushed = false;
			const { connectionEpoch } = self;
			if (self.condition.auth) self.auth(self.condition.auth, function(err) {
				if (connectionEpoch !== self.connectionEpoch) return;
				if (err) {
					if (err.message.indexOf("no password is set") !== -1) console.warn("[WARN] Redis server does not require a password, but a password was supplied.");
					else if (err.message.indexOf("without any password configured for the default user") !== -1) console.warn("[WARN] This Redis server's `default` user does not require a password, but a password was supplied");
					else if (err.message.indexOf("wrong number of arguments for 'auth' command") !== -1) console.warn(`[ERROR] The server returned "wrong number of arguments for 'auth' command". You are probably passing both username and password to Redis version 5 or below. You should only pass the 'password' option for Redis version 5 and under.`);
					else {
						flushed = true;
						self.recoverFromFatalError(err, err);
					}
				}
			});
			if (self.condition.select) self.select(self.condition.select).catch((err) => {
				self.silentEmit("error", err);
			});
			new DataHandler_1.default(self, { stringNumbers: self.options.stringNumbers });
			const clientCommandPromises = [];
			if (self.options.connectionName) {
				debug("set the connection name [%s]", self.options.connectionName);
				clientCommandPromises.push(self.client("setname", self.options.connectionName).catch(utils_1.noop));
			}
			if (!self.options.disableClientInfo) {
				debug("set the client info");
				clientCommandPromises.push((0, utils_1.getPackageMeta)().then((packageMeta) => {
					return self.client("SETINFO", "LIB-VER", packageMeta.version).catch(utils_1.noop);
				}).catch(utils_1.noop));
				clientCommandPromises.push(self.client("SETINFO", "LIB-NAME", ((_a = self.options) === null || _a === void 0 ? void 0 : _a.clientInfoTag) ? `ioredis(${self.options.clientInfoTag})` : "ioredis").catch(utils_1.noop));
			}
			Promise.all(clientCommandPromises).catch(utils_1.noop).finally(() => {
				if (!self.options.enableReadyCheck) exports.readyHandler(self)();
				if (self.options.enableReadyCheck) self._readyCheck(function(err, info) {
					if (connectionEpoch !== self.connectionEpoch) return;
					if (err) {
						if (!flushed) self.recoverFromFatalError(/* @__PURE__ */ new Error("Ready check failed: " + err.message), err);
					} else if (self.connector.check(info)) exports.readyHandler(self)();
					else self.disconnect(true);
				});
			});
		};
	}
	exports.connectHandler = connectHandler;
	function abortError(command) {
		const err = new redis_errors_1.AbortError("Command aborted due to connection close");
		err.command = {
			name: command.name,
			args: command.args
		};
		return err;
	}
	function abortIncompletePipelines(commandQueue) {
		var _a;
		let expectedIndex = 0;
		for (let i = 0; i < commandQueue.length;) {
			const command = (_a = commandQueue.peekAt(i)) === null || _a === void 0 ? void 0 : _a.command;
			const pipelineIndex = command.pipelineIndex;
			if (pipelineIndex === void 0 || pipelineIndex === 0) expectedIndex = 0;
			if (pipelineIndex !== void 0 && pipelineIndex !== expectedIndex++) {
				commandQueue.remove(i, 1);
				command.reject(abortError(command));
				continue;
			}
			i++;
		}
	}
	function abortTransactionFragments(commandQueue) {
		var _a;
		for (let i = 0; i < commandQueue.length;) {
			const command = (_a = commandQueue.peekAt(i)) === null || _a === void 0 ? void 0 : _a.command;
			if (command.name === "multi") break;
			if (command.name === "exec") {
				commandQueue.remove(i, 1);
				command.reject(abortError(command));
				break;
			}
			if (command.inTransaction) {
				commandQueue.remove(i, 1);
				command.reject(abortError(command));
			} else i++;
		}
	}
	function closeHandler(self) {
		return function() {
			const prevStatus = self.status;
			self.setStatus("close");
			if (self.commandQueue.length) abortIncompletePipelines(self.commandQueue);
			if (self.offlineQueue.length) abortTransactionFragments(self.offlineQueue);
			if (prevStatus === "ready") {
				if (!self.prevCondition) self.prevCondition = self.condition;
				if (self.commandQueue.length) self.prevCommandQueue = self.commandQueue;
			}
			if (self.manuallyClosing) {
				self.manuallyClosing = false;
				debug("skip reconnecting since the connection is manually closed.");
				return close();
			}
			if (typeof self.options.retryStrategy !== "function") {
				debug("skip reconnecting because `retryStrategy` is not a function");
				return close();
			}
			const retryDelay = self.options.retryStrategy(++self.retryAttempts);
			if (typeof retryDelay !== "number") {
				debug("skip reconnecting because `retryStrategy` doesn't return a number");
				return close();
			}
			debug("reconnect in %sms", retryDelay);
			self.setStatus("reconnecting", retryDelay);
			self.reconnectTimeout = setTimeout(function() {
				self.reconnectTimeout = null;
				self.connect().catch(utils_1.noop);
			}, retryDelay);
			const { maxRetriesPerRequest } = self.options;
			if (typeof maxRetriesPerRequest === "number") {
				if (maxRetriesPerRequest < 0) debug("maxRetriesPerRequest is negative, ignoring...");
				else if (self.retryAttempts % (maxRetriesPerRequest + 1) === 0) {
					debug("reach maxRetriesPerRequest limitation, flushing command queue...");
					self.flushQueue(new errors_1.MaxRetriesPerRequestError(maxRetriesPerRequest));
				}
			}
		};
		function close() {
			self.setStatus("end");
			self.flushQueue(new Error(utils_1.CONNECTION_CLOSED_ERROR_MSG));
		}
	}
	exports.closeHandler = closeHandler;
	function errorHandler(self) {
		return function(error) {
			debug("error: %s", error);
			self.silentEmit("error", error);
		};
	}
	exports.errorHandler = errorHandler;
	function readyHandler(self) {
		return function() {
			self.setStatus("ready");
			self.retryAttempts = 0;
			if (self.options.monitor) {
				self.call("monitor").then(() => self.setStatus("monitoring"), (error) => self.emit("error", error));
				const { sendCommand } = self;
				self.sendCommand = function(command) {
					if (Command_1.default.checkFlag("VALID_IN_MONITOR_MODE", command.name)) return sendCommand.call(self, command);
					command.reject(/* @__PURE__ */ new Error("Connection is in monitoring mode, can't process commands."));
					return command.promise;
				};
				self.once("close", function() {
					delete self.sendCommand;
				});
				return;
			}
			const finalSelect = self.prevCondition ? self.prevCondition.select : self.condition.select;
			if (self.options.readOnly) {
				debug("set the connection to readonly mode");
				self.readonly().catch(utils_1.noop);
			}
			if (self.prevCondition) {
				const condition = self.prevCondition;
				self.prevCondition = null;
				if (condition.subscriber && self.options.autoResubscribe) {
					if (self.condition.select !== finalSelect) {
						debug("connect to db [%d]", finalSelect);
						self.select(finalSelect);
					}
					const subscribeChannels = condition.subscriber.channels("subscribe");
					if (subscribeChannels.length) {
						debug("subscribe %d channels", subscribeChannels.length);
						self.subscribe(subscribeChannels);
					}
					const psubscribeChannels = condition.subscriber.channels("psubscribe");
					if (psubscribeChannels.length) {
						debug("psubscribe %d channels", psubscribeChannels.length);
						self.psubscribe(psubscribeChannels);
					}
					const ssubscribeChannels = condition.subscriber.channels("ssubscribe");
					if (ssubscribeChannels.length) {
						debug("ssubscribe %s", ssubscribeChannels.length);
						for (const channel of ssubscribeChannels) self.ssubscribe(channel);
					}
				}
			}
			if (self.prevCommandQueue) {
				if (self.options.autoResendUnfulfilledCommands) {
					debug("resend %d unfulfilled commands", self.prevCommandQueue.length);
					while (self.prevCommandQueue.length > 0) {
						const item = self.prevCommandQueue.shift();
						if (item.select !== self.condition.select && item.command.name !== "select") self.select(item.select);
						self.sendCommand(item.command, item.stream);
					}
				} else self.prevCommandQueue = null;
			}
			if (self.offlineQueue.length) {
				debug("send %d commands in offline queue", self.offlineQueue.length);
				const offlineQueue = self.offlineQueue;
				self.resetOfflineQueue();
				while (offlineQueue.length > 0) {
					const item = offlineQueue.shift();
					if (item.select !== self.condition.select && item.command.name !== "select") self.select(item.select);
					self.sendCommand(item.command, item.stream);
				}
			}
			if (self.condition.select !== finalSelect) {
				debug("connect to db [%d]", finalSelect);
				self.select(finalSelect);
			}
		};
	}
	exports.readyHandler = readyHandler;
}));
// ../../node_modules/.pnpm/ioredis@5.11.1_supports-color@10.2.2/node_modules/ioredis/built/redis/RedisOptions.js
var require_RedisOptions = /* @__PURE__ */ __commonJSMin(((exports) => {
	Object.defineProperty(exports, "__esModule", { value: true });
	exports.DEFAULT_REDIS_OPTIONS = void 0;
	exports.DEFAULT_REDIS_OPTIONS = {
		port: 6379,
		host: "localhost",
		family: 0,
		connectTimeout: 1e4,
		disconnectTimeout: 2e3,
		retryStrategy: function(times) {
			return Math.min(times * 50, 2e3);
		},
		keepAlive: 0,
		noDelay: true,
		connectionName: null,
		disableClientInfo: false,
		clientInfoTag: void 0,
		sentinels: null,
		name: null,
		role: "master",
		sentinelRetryStrategy: function(times) {
			return Math.min(times * 10, 1e3);
		},
		sentinelReconnectStrategy: function() {
			return 6e4;
		},
		natMap: null,
		enableTLSForSentinelMode: false,
		updateSentinels: true,
		failoverDetector: false,
		username: null,
		password: null,
		db: 0,
		enableOfflineQueue: true,
		enableReadyCheck: true,
		autoResubscribe: true,
		autoResendUnfulfilledCommands: true,
		lazyConnect: false,
		keyPrefix: "",
		reconnectOnError: null,
		readOnly: false,
		stringNumbers: false,
		maxRetriesPerRequest: 20,
		maxLoadingRetryTime: 1e4,
		enableAutoPipelining: false,
		autoPipeliningIgnoredCommands: [],
		sentinelMaxConnections: 10,
		blockingTimeoutGrace: 100
	};
}));
// ../../node_modules/.pnpm/ioredis@5.11.1_supports-color@10.2.2/node_modules/ioredis/built/Redis.js
var require_Redis = /* @__PURE__ */ __commonJSMin(((exports) => {
	Object.defineProperty(exports, "__esModule", { value: true });
	var commands_1 = require_built$2();
	var events_1 = require_builtin_esm_external_require_events();
	var standard_as_callback_1 = require_built$1();
	var cluster_1 = require_cluster();
	var Command_1 = require_Command();
	var connectors_1 = require_connectors();
	var SentinelConnector_1 = require_SentinelConnector();
	var eventHandler = require_event_handler();
	var RedisOptions_1 = require_RedisOptions();
	var ScanStream_1 = require_ScanStream();
	var transaction_1 = require_transaction();
	var utils_1 = require_utils();
	var tracing_1 = require_tracing();
	var applyMixin_1 = require_applyMixin();
	var Commander_1 = require_Commander();
	var lodash_1 = require_lodash();
	var Deque = require_denque();
	var debug = (0, utils_1.Debug)("redis");
	/**
	* This is the major component of ioredis.
	* Use it to connect to a standalone Redis server or Sentinels.
	*
	* ```typescript
	* const redis = new Redis(); // Default port is 6379
	* async function main() {
	*   redis.set("foo", "bar");
	*   redis.get("foo", (err, result) => {
	*     // `result` should be "bar"
	*     console.log(err, result);
	*   });
	*   // Or use Promise
	*   const result = await redis.get("foo");
	* }
	* ```
	*/
	var Redis = class Redis extends Commander_1.default {
		constructor(arg1, arg2, arg3) {
			super();
			this.status = "wait";
			/**
			* @ignore
			*/
			this.isCluster = false;
			this.reconnectTimeout = null;
			this.connectionEpoch = 0;
			this.retryAttempts = 0;
			this.manuallyClosing = false;
			this._autoPipelines = /* @__PURE__ */ new Map();
			this._runningAutoPipelines = /* @__PURE__ */ new Set();
			this.parseOptions(arg1, arg2, arg3);
			events_1.EventEmitter.call(this);
			this.resetCommandQueue();
			this.resetOfflineQueue();
			if (this.options.Connector) this.connector = new this.options.Connector(this.options);
			else if (this.options.sentinels) {
				const sentinelConnector = new SentinelConnector_1.default(this.options);
				sentinelConnector.emitter = this;
				this.connector = sentinelConnector;
			} else this.connector = new connectors_1.StandaloneConnector(this.options);
			if (this.options.scripts) Object.entries(this.options.scripts).forEach(([name, definition]) => {
				this.defineCommand(name, definition);
			});
			if (this.options.lazyConnect) this.setStatus("wait");
			else this.connect().catch(lodash_1.noop);
		}
		/**
		* Create a Redis instance.
		* This is the same as `new Redis()` but is included for compatibility with node-redis.
		*/
		static createClient(...args) {
			return new Redis(...args);
		}
		get autoPipelineQueueSize() {
			let queued = 0;
			for (const pipeline of this._autoPipelines.values()) queued += pipeline.length;
			return queued;
		}
		/**
		* Create a connection to Redis.
		* This method will be invoked automatically when creating a new Redis instance
		* unless `lazyConnect: true` is passed.
		*
		* When calling this method manually, a Promise is returned, which will
		* be resolved when the connection status is ready. The promise can reject
		* if the connection fails, times out, or if Redis is already connecting/connected.
		*/
		connect(callback) {
			const promise = (0, tracing_1.traceConnect)(() => this._connect(), () => {
				const { address, port } = this._getServerAddress();
				return {
					serverAddress: address,
					serverPort: port,
					connectionEpoch: this.connectionEpoch
				};
			});
			return (0, standard_as_callback_1.default)(promise, callback);
		}
		_connect() {
			return new Promise((resolve, reject) => {
				if (this.status === "connecting" || this.status === "connect" || this.status === "ready") {
					reject(/* @__PURE__ */ new Error("Redis is already connecting/connected"));
					return;
				}
				this.connectionEpoch += 1;
				this.setStatus("connecting");
				const { options } = this;
				this.condition = {
					select: options.db,
					auth: options.username ? [options.username, options.password] : options.password,
					subscriber: false
				};
				const _this = this;
				(0, standard_as_callback_1.default)(this.connector.connect(function(type, err) {
					_this.silentEmit(type, err);
				}), function(err, stream) {
					if (err) {
						_this.flushQueue(err);
						_this.silentEmit("error", err);
						reject(err);
						_this.setStatus("end");
						return;
					}
					let CONNECT_EVENT = options.tls ? "secureConnect" : "connect";
					if ("sentinels" in options && options.sentinels && !options.enableTLSForSentinelMode) CONNECT_EVENT = "connect";
					_this.stream = stream;
					if (options.noDelay) stream.setNoDelay(true);
					if (typeof options.keepAlive === "number") {
						if (stream.connecting) stream.once(CONNECT_EVENT, () => {
							stream.setKeepAlive(true, options.keepAlive);
						});
						else stream.setKeepAlive(true, options.keepAlive);
					}
					if (stream.connecting) {
						stream.once(CONNECT_EVENT, eventHandler.connectHandler(_this));
						if (options.connectTimeout) {
							let connectTimeoutCleared = false;
							stream.setTimeout(options.connectTimeout, function() {
								if (connectTimeoutCleared) return;
								stream.setTimeout(0);
								stream.destroy();
								const err = /* @__PURE__ */ new Error("connect ETIMEDOUT");
								err.errorno = "ETIMEDOUT";
								err.code = "ETIMEDOUT";
								err.syscall = "connect";
								eventHandler.errorHandler(_this)(err);
							});
							stream.once(CONNECT_EVENT, function() {
								connectTimeoutCleared = true;
								stream.setTimeout(0);
							});
						}
					} else if (stream.destroyed) {
						const firstError = _this.connector.firstError;
						if (firstError) process.nextTick(() => {
							eventHandler.errorHandler(_this)(firstError);
						});
						process.nextTick(eventHandler.closeHandler(_this));
					} else process.nextTick(eventHandler.connectHandler(_this));
					if (!stream.destroyed) {
						stream.once("error", eventHandler.errorHandler(_this));
						stream.once("close", eventHandler.closeHandler(_this));
					}
					const connectionReadyHandler = function() {
						_this.removeListener("close", connectionCloseHandler);
						resolve();
					};
					var connectionCloseHandler = function() {
						_this.removeListener("ready", connectionReadyHandler);
						reject(new Error(utils_1.CONNECTION_CLOSED_ERROR_MSG));
					};
					_this.once("ready", connectionReadyHandler);
					_this.once("close", connectionCloseHandler);
				});
			});
		}
		/**
		* Disconnect from Redis.
		*
		* This method closes the connection immediately,
		* and may lose some pending replies that haven't written to client.
		* If you want to wait for the pending replies, use Redis#quit instead.
		*/
		disconnect(reconnect = false) {
			if (!reconnect) this.manuallyClosing = true;
			if (this.reconnectTimeout && !reconnect) {
				clearTimeout(this.reconnectTimeout);
				this.reconnectTimeout = null;
			}
			if (this.status === "wait") eventHandler.closeHandler(this)();
			else this.connector.disconnect();
		}
		/**
		* Disconnect from Redis.
		*
		* @deprecated
		*/
		end() {
			this.disconnect();
		}
		/**
		* Create a new instance with the same options as the current one.
		*
		* @example
		* ```js
		* var redis = new Redis(6380);
		* var anotherRedis = redis.duplicate();
		* ```
		*/
		duplicate(override) {
			return new Redis({
				...this.options,
				...override
			});
		}
		/**
		* Mode of the connection.
		*
		* One of `"normal"`, `"subscriber"`, or `"monitor"`. When the connection is
		* not in `"normal"` mode, certain commands are not allowed.
		*/
		get mode() {
			var _a;
			return this.options.monitor ? "monitor" : ((_a = this.condition) === null || _a === void 0 ? void 0 : _a.subscriber) ? "subscriber" : "normal";
		}
		/**
		* Listen for all requests received by the server in real time.
		*
		* This command will create a new connection to Redis and send a
		* MONITOR command via the new connection in order to avoid disturbing
		* the current connection.
		*
		* @param callback The callback function. If omit, a promise will be returned.
		* @example
		* ```js
		* var redis = new Redis();
		* redis.monitor(function (err, monitor) {
		*   // Entering monitoring mode.
		*   monitor.on('monitor', function (time, args, source, database) {
		*     console.log(time + ": " + util.inspect(args));
		*   });
		* });
		*
		* // supports promise as well as other commands
		* redis.monitor().then(function (monitor) {
		*   monitor.on('monitor', function (time, args, source, database) {
		*     console.log(time + ": " + util.inspect(args));
		*   });
		* });
		* ```
		*/
		monitor(callback) {
			const monitorInstance = this.duplicate({
				monitor: true,
				lazyConnect: false
			});
			return (0, standard_as_callback_1.default)(new Promise(function(resolve, reject) {
				monitorInstance.once("error", reject);
				monitorInstance.once("monitoring", function() {
					resolve(monitorInstance);
				});
			}), callback);
		}
		/**
		* Send a command to Redis
		*
		* This method is used internally and in most cases you should not
		* use it directly. If you need to send a command that is not supported
		* by the library, you can use the `call` method:
		*
		* ```js
		* const redis = new Redis();
		*
		* redis.call('set', 'foo', 'bar');
		* // or
		* redis.call(['set', 'foo', 'bar']);
		* ```
		*
		* @ignore
		*/
		sendCommand(command, stream) {
			var _a, _b;
			if (this.status === "wait") this.connect().catch(lodash_1.noop);
			if (this.status === "end") {
				command.reject(new Error(utils_1.CONNECTION_CLOSED_ERROR_MSG));
				return command.promise;
			}
			if (((_a = this.condition) === null || _a === void 0 ? void 0 : _a.subscriber) && !Command_1.default.checkFlag("VALID_IN_SUBSCRIBER_MODE", command.name)) {
				command.reject(/* @__PURE__ */ new Error("Connection in subscriber mode, only subscriber commands may be used"));
				return command.promise;
			}
			if (typeof this.options.commandTimeout === "number") command.setTimeout(this.options.commandTimeout);
			const blockingTimeout = this.getBlockingTimeoutInMs(command);
			let writable = this.status === "ready" || !stream && this.status === "connect" && (0, commands_1.exists)(command.name, { caseInsensitive: true }) && ((0, commands_1.hasFlag)(command.name, "loading", { nameCaseInsensitive: true }) || Command_1.default.checkFlag("HANDSHAKE_COMMANDS", command.name));
			if (!this.stream) writable = false;
			else if (!this.stream.writable) writable = false;
			else if (this.stream._writableState && this.stream._writableState.ended) writable = false;
			if (!writable) {
				if (!this.options.enableOfflineQueue) {
					command.reject(/* @__PURE__ */ new Error("Stream isn't writeable and enableOfflineQueue options is false"));
					return command.promise;
				}
				if (command.name === "quit" && this.offlineQueue.length === 0) {
					this.disconnect();
					command.resolve(Buffer.from("OK"));
					return command.promise;
				}
				if (debug.enabled) debug("queue command[%s]: %d -> %s(%o)", this._getDescription(), this.condition.select, command.name, command.args);
				this.offlineQueue.push({
					command,
					stream,
					select: this.condition.select
				});
				if (Command_1.default.checkFlag("BLOCKING_COMMANDS", command.name)) {
					const offlineTimeout = this.getConfiguredBlockingTimeout();
					if (offlineTimeout !== void 0) command.setBlockingTimeout(offlineTimeout);
				}
			} else {
				if (debug.enabled) debug("write command[%s]: %d -> %s(%o)", this._getDescription(), (_b = this.condition) === null || _b === void 0 ? void 0 : _b.select, command.name, command.args);
				if (stream) {
					if ("isPipeline" in stream && stream.isPipeline) stream.write(command.toWritable(stream.destination.redis.stream));
					else stream.write(command.toWritable(stream));
				} else this.stream.write(command.toWritable(this.stream));
				this.commandQueue.push({
					command,
					stream,
					select: this.condition.select
				});
				if (blockingTimeout !== void 0) command.setBlockingTimeout(blockingTimeout);
				if (Command_1.default.checkFlag("WILL_DISCONNECT", command.name)) this.manuallyClosing = true;
				if (this.options.socketTimeout !== void 0 && this.socketTimeoutTimer === void 0) this.setSocketTimeout();
			}
			if (command.name === "select" && (0, utils_1.isInt)(command.args[0])) {
				const db = parseInt(command.args[0], 10);
				if (this.condition.select !== db) {
					this.condition.select = db;
					this.emit("select", db);
					debug("switch to db [%d]", this.condition.select);
				}
			}
			if (!writable || command.isTraced) return command.promise;
			command.isTraced = true;
			return (0, tracing_1.traceCommand)(() => command.promise, () => this._buildCommandContext(command));
		}
		getBlockingTimeoutInMs(command) {
			var _a;
			if (!Command_1.default.checkFlag("BLOCKING_COMMANDS", command.name)) return;
			const configuredTimeout = this.getConfiguredBlockingTimeout();
			if (configuredTimeout === void 0) return;
			const timeout = command.extractBlockingTimeout();
			if (typeof timeout === "number") {
				if (timeout > 0) return timeout + ((_a = this.options.blockingTimeoutGrace) !== null && _a !== void 0 ? _a : RedisOptions_1.DEFAULT_REDIS_OPTIONS.blockingTimeoutGrace);
				return configuredTimeout;
			}
			if (timeout === null) return configuredTimeout;
		}
		getConfiguredBlockingTimeout() {
			if (typeof this.options.blockingTimeout === "number" && this.options.blockingTimeout > 0) return this.options.blockingTimeout;
		}
		setSocketTimeout() {
			this.socketTimeoutTimer = setTimeout(() => {
				this.stream.destroy(/* @__PURE__ */ new Error(`Socket timeout. Expecting data, but didn't receive any in ${this.options.socketTimeout}ms.`));
				this.socketTimeoutTimer = void 0;
			}, this.options.socketTimeout);
			this.stream.once("data", () => {
				clearTimeout(this.socketTimeoutTimer);
				this.socketTimeoutTimer = void 0;
				if (this.commandQueue.length === 0) return;
				this.setSocketTimeout();
			});
		}
		scanStream(options) {
			return this.createScanStream("scan", { options });
		}
		scanBufferStream(options) {
			return this.createScanStream("scanBuffer", { options });
		}
		sscanStream(key, options) {
			return this.createScanStream("sscan", {
				key,
				options
			});
		}
		sscanBufferStream(key, options) {
			return this.createScanStream("sscanBuffer", {
				key,
				options
			});
		}
		hscanStream(key, options) {
			return this.createScanStream("hscan", {
				key,
				options
			});
		}
		hscanBufferStream(key, options) {
			return this.createScanStream("hscanBuffer", {
				key,
				options
			});
		}
		zscanStream(key, options) {
			return this.createScanStream("zscan", {
				key,
				options
			});
		}
		zscanBufferStream(key, options) {
			return this.createScanStream("zscanBuffer", {
				key,
				options
			});
		}
		/**
		* Emit only when there's at least one listener.
		*
		* @ignore
		*/
		silentEmit(eventName, arg) {
			let error;
			if (eventName === "error") {
				error = arg;
				if (this.status === "end") return;
				if (this.manuallyClosing) {
					if (error instanceof Error && (error.message === utils_1.CONNECTION_CLOSED_ERROR_MSG || error.syscall === "connect" || error.syscall === "read")) return;
				}
			}
			if (this.listeners(eventName).length > 0) return this.emit.apply(this, arguments);
			if (error && error instanceof Error) console.error("[ioredis] Unhandled error event:", error.stack);
			return false;
		}
		/**
		* @ignore
		*/
		recoverFromFatalError(_commandError, err, options) {
			this.flushQueue(err, options);
			this.silentEmit("error", err);
			this.disconnect(true);
		}
		/**
		* @ignore
		*/
		handleReconnection(err, item) {
			var _a;
			let needReconnect = false;
			if (this.options.reconnectOnError && !Command_1.default.checkFlag("IGNORE_RECONNECT_ON_ERROR", item.command.name)) needReconnect = this.options.reconnectOnError(err);
			switch (needReconnect) {
				case 1:
				case true:
					if (this.status !== "reconnecting") this.disconnect(true);
					item.command.reject(err);
					break;
				case 2:
					if (this.status !== "reconnecting") this.disconnect(true);
					if (((_a = this.condition) === null || _a === void 0 ? void 0 : _a.select) !== item.select && item.command.name !== "select") this.select(item.select);
					this.sendCommand(item.command);
					break;
				default: item.command.reject(err);
			}
		}
		/**
		* @ignore
		*/
		_getServerAddress() {
			if ("path" in this.options && this.options.path) return {
				address: this.options.path,
				port: void 0
			};
			return {
				address: "host" in this.options && this.options.host || "localhost",
				port: "port" in this.options && this.options.port || 6379
			};
		}
		_buildCommandContext(command) {
			var _a, _b, _c;
			const { address, port } = this._getServerAddress();
			return {
				command: command.name,
				args: (0, tracing_1.sanitizeArgs)(command.name, command.args),
				database: (_c = (_b = (_a = this.condition) === null || _a === void 0 ? void 0 : _a.select) !== null && _b !== void 0 ? _b : this.options.db) !== null && _c !== void 0 ? _c : 0,
				serverAddress: address,
				serverPort: port
			};
		}
		_buildBatchContext(batchSize) {
			var _a, _b, _c;
			const { address, port } = this._getServerAddress();
			return {
				batchMode: "MULTI",
				batchSize,
				database: (_c = (_b = (_a = this.condition) === null || _a === void 0 ? void 0 : _a.select) !== null && _b !== void 0 ? _b : this.options.db) !== null && _c !== void 0 ? _c : 0,
				serverAddress: address,
				serverPort: port
			};
		}
		/**
		* Get description of the connection. Used for debugging.
		*/
		_getDescription() {
			let description;
			if ("path" in this.options && this.options.path) description = this.options.path;
			else if (this.stream && this.stream.remoteAddress && this.stream.remotePort) description = this.stream.remoteAddress + ":" + this.stream.remotePort;
			else if ("host" in this.options && this.options.host) description = this.options.host + ":" + this.options.port;
			else description = "";
			if (this.options.connectionName) description += ` (${this.options.connectionName})`;
			return description;
		}
		resetCommandQueue() {
			this.commandQueue = new Deque();
		}
		resetOfflineQueue() {
			this.offlineQueue = new Deque();
		}
		parseOptions(...args) {
			const options = {};
			let isTls = false;
			for (let i = 0; i < args.length; ++i) {
				const arg = args[i];
				if (arg === null || typeof arg === "undefined") continue;
				if (typeof arg === "object") (0, lodash_1.defaults)(options, arg);
				else if (typeof arg === "string") {
					(0, lodash_1.defaults)(options, (0, utils_1.parseURL)(arg));
					if (arg.startsWith("rediss://")) isTls = true;
				} else if (typeof arg === "number") options.port = arg;
				else throw new Error("Invalid argument " + arg);
			}
			if (isTls) (0, lodash_1.defaults)(options, { tls: true });
			(0, lodash_1.defaults)(options, Redis.defaultOptions);
			if (typeof options.port === "string") options.port = parseInt(options.port, 10);
			if (typeof options.db === "string") options.db = parseInt(options.db, 10);
			this.options = (0, utils_1.resolveTLSProfile)(options);
		}
		/**
		* Change instance's status
		*/
		setStatus(status, arg) {
			if (debug.enabled) debug("status[%s]: %s -> %s", this._getDescription(), this.status || "[empty]", status);
			this.status = status;
			process.nextTick(this.emit.bind(this, status, arg));
		}
		createScanStream(command, { key, options = {} }) {
			return new ScanStream_1.default({
				objectMode: true,
				key,
				redis: this,
				command,
				...options
			});
		}
		/**
		* Flush offline queue and command queue with error.
		*
		* @param error The error object to send to the commands
		* @param options options
		*/
		flushQueue(error, options) {
			options = (0, lodash_1.defaults)({}, options, {
				offlineQueue: true,
				commandQueue: true
			});
			let item;
			if (options.offlineQueue) while (item = this.offlineQueue.shift()) item.command.reject(error);
			if (options.commandQueue) {
				if (this.commandQueue.length > 0) {
					if (this.stream) this.stream.removeAllListeners("data");
					while (item = this.commandQueue.shift()) item.command.reject(error);
				}
			}
		}
		/**
		* Check whether Redis has finished loading the persistent data and is able to
		* process commands.
		*/
		_readyCheck(callback) {
			const _this = this;
			this.info(function(err, res) {
				if (err) {
					if (err.message && err.message.includes("NOPERM")) {
						console.warn(`Skipping the ready check because INFO command fails: "${err.message}". You can disable ready check with "enableReadyCheck". More: https://github.com/luin/ioredis/wiki/Disable-ready-check.`);
						return callback(null, {});
					}
					return callback(err);
				}
				if (typeof res !== "string") return callback(null, res);
				const info = {};
				const lines = res.split("\r\n");
				for (let i = 0; i < lines.length; ++i) {
					const [fieldName, ...fieldValueParts] = lines[i].split(":");
					const fieldValue = fieldValueParts.join(":");
					if (fieldValue) info[fieldName] = fieldValue;
				}
				if (!info.loading || info.loading === "0") callback(null, info);
				else {
					const loadingEtaMs = (info.loading_eta_seconds || 1) * 1e3;
					const retryTime = _this.options.maxLoadingRetryTime && _this.options.maxLoadingRetryTime < loadingEtaMs ? _this.options.maxLoadingRetryTime : loadingEtaMs;
					debug("Redis server still loading, trying again in " + retryTime + "ms");
					setTimeout(function() {
						_this._readyCheck(callback);
					}, retryTime);
				}
			}).catch(lodash_1.noop);
		}
	};
	Redis.Cluster = cluster_1.default;
	Redis.Command = Command_1.default;
	/**
	* Default options
	*/
	Redis.defaultOptions = RedisOptions_1.DEFAULT_REDIS_OPTIONS;
	(0, applyMixin_1.default)(Redis, events_1.EventEmitter);
	(0, transaction_1.addTransactionSupport)(Redis.prototype);
	exports.default = Redis;
}));
// ../../node_modules/.pnpm/ioredis@5.11.1_supports-color@10.2.2/node_modules/ioredis/built/index.js
var require_built = /* @__PURE__ */ __commonJSMin(((exports, module) => {
	Object.defineProperty(exports, "__esModule", { value: true });
	exports.print = exports.ReplyError = exports.SentinelIterator = exports.SentinelConnector = exports.AbstractConnector = exports.Pipeline = exports.ScanStream = exports.Command = exports.Cluster = exports.Redis = exports.default = void 0;
	exports = module.exports = require_Redis().default;
	var Redis_1 = require_Redis();
	Object.defineProperty(exports, "default", {
		enumerable: true,
		get: function() {
			return Redis_1.default;
		}
	});
	var Redis_2 = require_Redis();
	Object.defineProperty(exports, "Redis", {
		enumerable: true,
		get: function() {
			return Redis_2.default;
		}
	});
	var cluster_1 = require_cluster();
	Object.defineProperty(exports, "Cluster", {
		enumerable: true,
		get: function() {
			return cluster_1.default;
		}
	});
	/**
	* @ignore
	*/
	var Command_1 = require_Command();
	Object.defineProperty(exports, "Command", {
		enumerable: true,
		get: function() {
			return Command_1.default;
		}
	});
	/**
	* @ignore
	*/
	var ScanStream_1 = require_ScanStream();
	Object.defineProperty(exports, "ScanStream", {
		enumerable: true,
		get: function() {
			return ScanStream_1.default;
		}
	});
	/**
	* @ignore
	*/
	var Pipeline_1 = require_Pipeline();
	Object.defineProperty(exports, "Pipeline", {
		enumerable: true,
		get: function() {
			return Pipeline_1.default;
		}
	});
	/**
	* @ignore
	*/
	var AbstractConnector_1 = require_AbstractConnector();
	Object.defineProperty(exports, "AbstractConnector", {
		enumerable: true,
		get: function() {
			return AbstractConnector_1.default;
		}
	});
	/**
	* @ignore
	*/
	var SentinelConnector_1 = require_SentinelConnector();
	Object.defineProperty(exports, "SentinelConnector", {
		enumerable: true,
		get: function() {
			return SentinelConnector_1.default;
		}
	});
	Object.defineProperty(exports, "SentinelIterator", {
		enumerable: true,
		get: function() {
			return SentinelConnector_1.SentinelIterator;
		}
	});
	exports.ReplyError = require_redis_errors().ReplyError;
	/**
	* @ignore
	*/
	Object.defineProperty(exports, "Promise", {
		get() {
			console.warn("ioredis v5 does not support plugging third-party Promise library anymore. Native Promise will be used.");
			return Promise;
		},
		set(_lib) {
			console.warn("ioredis v5 does not support plugging third-party Promise library anymore. Native Promise will be used.");
		}
	});
	/**
	* @ignore
	*/
	function print(err, reply) {
		if (err) console.log("Error: " + err);
		else console.log("Reply: " + reply);
	}
	exports.print = print;
}));
// ../../node_modules/.pnpm/@kelviq+node-sdk@3.0.0-beta.1_debug@4.4.3_supports-color@10.2.2__supports-color@10.2.2/node_modules/@kelviq/node-sdk/dist/redisStore.js
var require_redisStore = /* @__PURE__ */ __commonJSMin(((exports) => {
	Object.defineProperty(exports, "__esModule", { value: true });
	exports.RedisStore = void 0;
	var RedisStore = class {
		constructor(options = {}) {
			this.prefix = options.prefix ?? "kelviq";
			if (options.client) {
				this.r = options.client;
				return;
			}
			let Redis;
			try {
				Redis = require_built();
				Redis = Redis.default ?? Redis;
			} catch (e) {
				throw new Error("RedisStore requires the 'ioredis' package. Install with `npm install ioredis`.");
			}
			if (options.url) this.r = new Redis(options.url);
			else this.r = new Redis({
				host: options.host ?? "localhost",
				port: options.port ?? 6379,
				db: options.db ?? 0
			});
		}
		k(key) {
			return `${this.prefix}:${key}`;
		}
		async get(key) {
			return this.r.get(this.k(key));
		}
		async set(key, value, ttlSeconds) {
			if (ttlSeconds) await this.r.set(this.k(key), value, "EX", ttlSeconds);
			else await this.r.set(this.k(key), value);
		}
		async delete(key) {
			await this.r.del(this.k(key));
		}
		async listAppend(key, value) {
			await this.r.rpush(this.k(key), value);
		}
		async listPopAll(key) {
			const k = this.k(key);
			const res = await this.r.multi().lrange(k, 0, -1).del(k).exec();
			return (res && res[0] ? res[0][1] : []) ?? [];
		}
		async listPrependMany(key, values) {
			if (values.length) await this.r.lpush(this.k(key), ...[...values].reverse());
		}
	};
	exports.RedisStore = RedisStore;
}));
// ../../node_modules/.pnpm/@kelviq+node-sdk@3.0.0-beta.1_debug@4.4.3_supports-color@10.2.2__supports-color@10.2.2/node_modules/@kelviq/node-sdk/dist/webhook.js
var require_webhook = /* @__PURE__ */ __commonJSMin(((exports) => {
	Object.defineProperty(exports, "__esModule", { value: true });
	exports.WebhookVerificationError = void 0;
	exports.validateEvent = validateEvent;
	var crypto_1 = require_builtin_esm_external_require_crypto();
	var WebhookVerificationError = class extends Error {
		constructor(message = "Webhook signature verification failed.") {
			super(message);
			this.name = "WebhookVerificationError";
			if (Error.captureStackTrace) Error.captureStackTrace(this, this.constructor);
		}
	};
	exports.WebhookVerificationError = WebhookVerificationError;
	function validateEvent(payload, headers, secret) {
		const lower = {};
		for (const [k, v] of Object.entries(headers)) lower[k.toLowerCase()] = Array.isArray(v) ? v[0] : v;
		const webhookId = lower["webhook-id"];
		const timestamp = lower["webhook-timestamp"];
		const signatureHeader = lower["webhook-signature"];
		if (!webhookId || !timestamp || !signatureHeader) throw new WebhookVerificationError("Missing required webhook headers.");
		if (!signatureHeader.startsWith("v1,")) throw new WebhookVerificationError("Invalid signature format.");
		const expectedSignature = signatureHeader.slice(3);
		const body = Buffer.isBuffer(payload) ? payload.toString("utf8") : payload;
		const signedPayload = `${webhookId}.${timestamp}.${body}`;
		const computed = (0, crypto_1.createHmac)("sha256", secret).update(signedPayload, "utf8").digest("hex");
		const computedBuf = Buffer.from(computed, "hex");
		const expectedBuf = Buffer.from(expectedSignature, "hex");
		if (computedBuf.length !== expectedBuf.length || !(0, crypto_1.timingSafeEqual)(computedBuf, expectedBuf)) throw new WebhookVerificationError("Webhook signature verification failed.");
		return JSON.parse(body);
	}
}));
// ../../node_modules/.pnpm/@kelviq+node-sdk@3.0.0-beta.1_debug@4.4.3_supports-color@10.2.2__supports-color@10.2.2/node_modules/@kelviq/node-sdk/dist/models/common.js
var require_common = /* @__PURE__ */ __commonJSMin(((exports) => {
	Object.defineProperty(exports, "__esModule", { value: true });
}));
// ../../node_modules/.pnpm/@kelviq+node-sdk@3.0.0-beta.1_debug@4.4.3_supports-color@10.2.2__supports-color@10.2.2/node_modules/@kelviq/node-sdk/dist/models/reporting.js
var require_reporting = /* @__PURE__ */ __commonJSMin(((exports) => {
	Object.defineProperty(exports, "__esModule", { value: true });
}));
// ../../node_modules/.pnpm/@kelviq+node-sdk@3.0.0-beta.1_debug@4.4.3_supports-color@10.2.2__supports-color@10.2.2/node_modules/@kelviq/node-sdk/dist/models/checkout.js
var require_checkout = /* @__PURE__ */ __commonJSMin(((exports) => {
	Object.defineProperty(exports, "__esModule", { value: true });
}));
// ../../node_modules/.pnpm/@kelviq+node-sdk@3.0.0-beta.1_debug@4.4.3_supports-color@10.2.2__supports-color@10.2.2/node_modules/@kelviq/node-sdk/dist/models/entitlements.js
var require_entitlements = /* @__PURE__ */ __commonJSMin(((exports) => {
	Object.defineProperty(exports, "__esModule", { value: true });
}));
// ../../node_modules/.pnpm/@kelviq+node-sdk@3.0.0-beta.1_debug@4.4.3_supports-color@10.2.2__supports-color@10.2.2/node_modules/@kelviq/node-sdk/dist/models/customers.js
var require_customers = /* @__PURE__ */ __commonJSMin(((exports) => {
	Object.defineProperty(exports, "__esModule", { value: true });
}));
// ../../node_modules/.pnpm/@kelviq+node-sdk@3.0.0-beta.1_debug@4.4.3_supports-color@10.2.2__supports-color@10.2.2/node_modules/@kelviq/node-sdk/dist/models/subscription.js
var require_subscription = /* @__PURE__ */ __commonJSMin(((exports) => {
	Object.defineProperty(exports, "__esModule", { value: true });
}));
// ../../node_modules/.pnpm/@kelviq+node-sdk@3.0.0-beta.1_debug@4.4.3_supports-color@10.2.2__supports-color@10.2.2/node_modules/@kelviq/node-sdk/dist/models/license.js
var require_license = /* @__PURE__ */ __commonJSMin(((exports) => {
	Object.defineProperty(exports, "__esModule", { value: true });
}));
// ../../node_modules/.pnpm/@kelviq+node-sdk@3.0.0-beta.1_debug@4.4.3_supports-color@10.2.2__supports-color@10.2.2/node_modules/@kelviq/node-sdk/dist/models/portal.js
var require_portal = /* @__PURE__ */ __commonJSMin(((exports) => {
	Object.defineProperty(exports, "__esModule", { value: true });
}));
// ../../node_modules/.pnpm/@kelviq+node-sdk@3.0.0-beta.1_debug@4.4.3_supports-color@10.2.2__supports-color@10.2.2/node_modules/@kelviq/node-sdk/dist/models/charges.js
var require_charges = /* @__PURE__ */ __commonJSMin(((exports) => {
	Object.defineProperty(exports, "__esModule", { value: true });
}));
// ../../node_modules/.pnpm/@kelviq+node-sdk@3.0.0-beta.1_debug@4.4.3_supports-color@10.2.2__supports-color@10.2.2/node_modules/@kelviq/node-sdk/dist/models/refunds.js
var require_refunds = /* @__PURE__ */ __commonJSMin(((exports) => {
	Object.defineProperty(exports, "__esModule", { value: true });
}));
// ../../node_modules/.pnpm/@kelviq+node-sdk@3.0.0-beta.1_debug@4.4.3_supports-color@10.2.2__supports-color@10.2.2/node_modules/@kelviq/node-sdk/dist/models/transactions.js
var require_transactions = /* @__PURE__ */ __commonJSMin(((exports) => {
	Object.defineProperty(exports, "__esModule", { value: true });
}));
// ../../node_modules/.pnpm/@kelviq+node-sdk@3.0.0-beta.1_debug@4.4.3_supports-color@10.2.2__supports-color@10.2.2/node_modules/@kelviq/node-sdk/dist/models/paymentMethods.js
var require_paymentMethods = /* @__PURE__ */ __commonJSMin(((exports) => {
	Object.defineProperty(exports, "__esModule", { value: true });
}));
// ../../node_modules/.pnpm/@kelviq+node-sdk@3.0.0-beta.1_debug@4.4.3_supports-color@10.2.2__supports-color@10.2.2/node_modules/@kelviq/node-sdk/dist/models/index.js
var require_models = /* @__PURE__ */ __commonJSMin(((exports, module, this$2) => {
	var __createBinding = this$2 && this$2.__createBinding || (Object.create ? (function(o, m, k, k2) {
		if (k2 === void 0) k2 = k;
		var desc = Object.getOwnPropertyDescriptor(m, k);
		if (!desc || ("get" in desc ? !m.__esModule : desc.writable || desc.configurable)) desc = {
			enumerable: true,
			get: function() {
				return m[k];
			}
		};
		Object.defineProperty(o, k2, desc);
	}) : (function(o, m, k, k2) {
		if (k2 === void 0) k2 = k;
		o[k2] = m[k];
	}));
	var __exportStar = this$2 && this$2.__exportStar || function(m, exports) {
		for (var p in m) if (p !== "default" && !Object.prototype.hasOwnProperty.call(exports, p)) __createBinding(exports, m, p);
	};
	Object.defineProperty(exports, "__esModule", { value: true });
	__exportStar(require_common(), exports);
	__exportStar(require_reporting(), exports);
	__exportStar(require_checkout(), exports);
	__exportStar(require_entitlements(), exports);
	__exportStar(require_customers(), exports);
	__exportStar(require_subscription(), exports);
	__exportStar(require_license(), exports);
	__exportStar(require_portal(), exports);
	__exportStar(require_charges(), exports);
	__exportStar(require_refunds(), exports);
	__exportStar(require_transactions(), exports);
	__exportStar(require_paymentMethods(), exports);
}));
// ../../node_modules/.pnpm/@kelviq+node-sdk@3.0.0-beta.1_debug@4.4.3_supports-color@10.2.2__supports-color@10.2.2/node_modules/@kelviq/node-sdk/dist/index.js
var require_dist = /* @__PURE__ */ __commonJSMin(((exports, module, this$1) => {
	var __createBinding = this$1 && this$1.__createBinding || (Object.create ? (function(o, m, k, k2) {
		if (k2 === void 0) k2 = k;
		var desc = Object.getOwnPropertyDescriptor(m, k);
		if (!desc || ("get" in desc ? !m.__esModule : desc.writable || desc.configurable)) desc = {
			enumerable: true,
			get: function() {
				return m[k];
			}
		};
		Object.defineProperty(o, k2, desc);
	}) : (function(o, m, k, k2) {
		if (k2 === void 0) k2 = k;
		o[k2] = m[k];
	}));
	var __exportStar = this$1 && this$1.__exportStar || function(m, exports) {
		for (var p in m) if (p !== "default" && !Object.prototype.hasOwnProperty.call(exports, p)) __createBinding(exports, m, p);
	};
	Object.defineProperty(exports, "__esModule", { value: true });
	exports.WebhookVerificationError = exports.validateEvent = exports.RedisStore = exports.InMemoryCache = exports.environmentFromEnv = exports.Kelviq = void 0;
	var client_1 = require_client();
	Object.defineProperty(exports, "Kelviq", {
		enumerable: true,
		get: function() {
			return client_1.Kelviq;
		}
	});
	var environment_1 = require_environment();
	Object.defineProperty(exports, "environmentFromEnv", {
		enumerable: true,
		get: function() {
			return environment_1.environmentFromEnv;
		}
	});
	var cache_1 = require_cache();
	Object.defineProperty(exports, "InMemoryCache", {
		enumerable: true,
		get: function() {
			return cache_1.InMemoryCache;
		}
	});
	var redisStore_1 = require_redisStore();
	Object.defineProperty(exports, "RedisStore", {
		enumerable: true,
		get: function() {
			return redisStore_1.RedisStore;
		}
	});
	__exportStar(require_constants(), exports);
	__exportStar(require_exceptions(), exports);
	var webhook_1 = require_webhook();
	Object.defineProperty(exports, "validateEvent", {
		enumerable: true,
		get: function() {
			return webhook_1.validateEvent;
		}
	});
	Object.defineProperty(exports, "WebhookVerificationError", {
		enumerable: true,
		get: function() {
			return webhook_1.WebhookVerificationError;
		}
	});
	__exportStar(require_models(), exports);
}));
// src/server/billing/kelviq.ts
var import_dist = require_dist();
var cachedClient = null;
function isKelviqConfigured() {
	return Boolean(process.env.KELVIQ_SERVER_API_KEY?.trim());
}
function getKelviqClient() {
	const accessToken = process.env.KELVIQ_SERVER_API_KEY?.trim();
	if (!accessToken) throw new Error("KELVIQ_SERVER_API_KEY is not configured");
	if (!cachedClient) cachedClient = new import_dist.Kelviq({
		accessToken,
		environment: (0, import_dist.environmentFromEnv)(process.env.KELVIQ_ENV)
	});
	return cachedClient;
}
/**
* Kelviq publishes only the `pro` and `teams` plans, each monthly or yearly.
* Multi-month prepayment stays crypto-only, so card checkouts collapse to the
* closest published period.
*/
function resolveKelviqPlan(planId, months = 1) {
	const normalized = String(planId || "").trim().toUpperCase();
	let tier;
	let planIdentifier;
	if (normalized.startsWith("TEAMS") || normalized === "TEAM") {
		tier = "TEAMS";
		planIdentifier = "teams";
	} else if (normalized.startsWith("PRO")) {
		tier = "PRO";
		planIdentifier = "pro";
	} else return null;
	const chargePeriod = normalized.includes("YEAR") || months >= 12 ? "YEARLY" : "MONTHLY";
	return {
		planIdentifier,
		chargePeriod,
		tier,
		months: chargePeriod === "YEARLY" ? 12 : 1
	};
}
function tierFromKelviqPlanIdentifier(value) {
	const raw = String(value || "").trim().toLowerCase();
	if (!raw) return null;
	if (raw.includes("teams") || raw === "team") return "TEAMS";
	if (raw.includes("pro")) return "PRO";
	return null;
}
// src/server/billing/providers.ts
var CHECKOUT_TIMEOUT_MS = 25e3;
function asRecord(value) {
	return typeof value === "object" && value !== null ? value : {};
}
function readString(record, key) {
	const value = record[key];
	return typeof value === "string" ? value.trim() : "";
}
function describeProviderError(record) {
	const message = readString(record, "detail") || readString(record, "message") || readString(record, "error");
	if (message) return message;
	return JSON.stringify(record);
}
function parseEnabledMethods() {
	const raw = (process.env.BILLING_ENABLED_METHODS ?? "").trim();
	if (!raw) return [PaymentMethod.CRYPTO, PaymentMethod.CARD];
	const allowed = new Set(Object.values(PaymentMethod));
	return raw.split(",").map((entry) => entry.trim().toUpperCase()).filter((entry) => allowed.has(entry));
}
var BlockBeeBillingAdapter = class {
	id = "blockbee";
	method = PaymentMethod.CRYPTO;
	displayName = "Crypto (BlockBee)";
	isConfigured() {
		return Boolean(process.env.BLOCKBEE_API?.trim());
	}
	async createCheckoutSession(input) {
		const apiKey = process.env.BLOCKBEE_API?.trim();
		if (!apiKey) throw new Error("BLOCKBEE_API is not configured");
		const apiBase = (process.env.BLOCKBEE_API_BASE ?? "https://api.blockbee.io").replace(/\/+$/, "");
		const params = {
			apikey: apiKey,
			value: input.amountUsd.toString(),
			currency: "USD",
			redirect_url: input.redirectUrl,
			notify_url: input.notifyUrl,
			post: "1"
		};
		if (input.email) params.customer_email = input.email;
		const data = asRecord(await (await fetch(`${apiBase}/checkout/request/?${new URLSearchParams(params).toString()}`, { signal: AbortSignal.timeout(CHECKOUT_TIMEOUT_MS) })).json());
		if (readString(data, "status") !== "success") throw new Error(`BlockBee API error: ${describeProviderError(data)}`);
		const paymentId = readString(data, "payment_id");
		const paymentUrl = readString(data, "payment_url");
		if (!paymentId || !paymentUrl) throw new Error("BlockBee returned an incomplete checkout session");
		return {
			id: paymentId,
			url: paymentUrl,
			provider: this.method,
			adapterId: this.id
		};
	}
	async verifyTransaction() {
		return true;
	}
};
var KelviqBillingAdapter = class {
	id = "kelviq";
	method = PaymentMethod.CARD;
	displayName = "Credit / Debit Card (Kelviq)";
	isConfigured() {
		return isKelviqConfigured();
	}
	async createCheckoutSession(input) {
		const mapping = resolveKelviqPlan(input.planId, input.months);
		if (!mapping) throw new Error("Kelviq checkout supports the Pro and Teams plans only.");
		const session = await getKelviqClient().checkout.createSession({
			planIdentifier: mapping.planIdentifier,
			chargePeriod: mapping.chargePeriod,
			customerId: input.userId,
			successUrl: input.redirectUrl,
			cancelUrl: input.redirectUrl,
			email: input.email ?? null,
			metadata: {
				source: "kylrix",
				planId: input.planId,
				userId: input.userId,
				months: mapping.months,
				chargePeriod: mapping.chargePeriod,
				countryCode: input.countryCode,
				couponId: input.options?.couponId ?? null,
				giftRecipientId: input.giftDetails?.recipientUserId ?? null,
				giftRecipientName: input.giftDetails?.recipientName ?? null,
				giftMessage: input.giftDetails?.giftMessage ?? null
			}
		});
		if (!session.checkoutSessionId || !session.checkoutUrl) throw new Error("Kelviq returned an incomplete checkout session");
		return {
			id: session.checkoutSessionId,
			url: session.checkoutUrl,
			provider: this.method,
			adapterId: this.id
		};
	}
	async verifyTransaction(transactionId) {
		try {
			const subscriptions = await getKelviqClient().subscriptions.list({ status: ["active", "trialing"] });
			return (Array.isArray(subscriptions.results) ? subscriptions.results : []).some((subscription) => subscription.id === transactionId || subscription.externalSubscriptionId === transactionId);
		} catch {
			return false;
		}
	}
};
/** Local/self-host checkout with no processor attached — proves the flow only. */
var StubBillingAdapter = class {
	id = "stub";
	method = PaymentMethod.CRYPTO;
	displayName = "Stub (no processor)";
	isConfigured() {
		return true;
	}
	async createCheckoutSession(input) {
		const paymentId = `stub_${input.userId}_${Date.now()}`;
		const url = new URL(input.redirectUrl);
		url.searchParams.set("stub_checkout", "1");
		url.searchParams.set("payment_id", paymentId);
		url.searchParams.set("plan_id", input.planId);
		return {
			id: paymentId,
			url: url.toString(),
			provider: this.method,
			adapterId: this.id
		};
	}
};
var BUILTIN_ADAPTERS = [
	new BlockBeeBillingAdapter(),
	new KelviqBillingAdapter(),
	new StubBillingAdapter()
];
var adapterById = new Map(BUILTIN_ADAPTERS.map((adapter) => [adapter.id, adapter]));
function getBillingAdapter(adapterId) {
	return adapterById.get(adapterId.trim().toLowerCase());
}
function resolveCryptoBillingAdapter() {
	const explicit = (process.env.BILLING_CRYPTO_PROVIDER ?? "").trim().toLowerCase();
	if (explicit) {
		const adapter = getBillingAdapter(explicit);
		if (!adapter) throw new Error(`Unknown BILLING_CRYPTO_PROVIDER="${explicit}"`);
		if (!adapter.isConfigured()) throw new Error(`Billing adapter "${explicit}" is not configured for this deployment.`);
		return adapter;
	}
	const blockbee = getBillingAdapter("blockbee");
	if (blockbee?.isConfigured()) return blockbee;
	const stub = getBillingAdapter("stub");
	if (!stub) throw new Error("Billing stub adapter is not registered");
	return stub;
}
function resolveCardBillingAdapter() {
	const explicit = (process.env.BILLING_CARD_PROVIDER ?? "").trim().toLowerCase();
	if (explicit) {
		const adapter = getBillingAdapter(explicit);
		if (!adapter) throw new Error(`Unknown BILLING_CARD_PROVIDER="${explicit}"`);
		if (!adapter.isConfigured()) throw new Error(`Billing adapter "${explicit}" is not configured for this deployment.`);
		return adapter;
	}
	const kelviq = getBillingAdapter("kelviq");
	if (kelviq?.isConfigured()) return kelviq;
	return null;
}
/**
* Methods this deployment can actually charge with. A method whose adapter is
* unconfigured is hidden instead of failing at click time.
*/
function listEnabledPaymentMethods() {
	const allowed = parseEnabledMethods();
	const methods = [];
	if (allowed.includes(PaymentMethod.CRYPTO)) {
		const adapter = resolveCryptoBillingAdapter();
		methods.push({
			id: "CRYPTO",
			label: "Crypto",
			description: "BTC, ETH, USDT and other assets via BlockBee.",
			adapterId: adapter.id
		});
	}
	if (allowed.includes(PaymentMethod.CARD)) {
		const adapter = resolveCardBillingAdapter();
		if (adapter) methods.push({
			id: "CARD",
			label: "Card",
			description: "Visa and Mastercard, securely processed by Kelviq.",
			adapterId: adapter.id
		});
	}
	return methods;
}
function resolveAdapterForMethod(method) {
	return method === PaymentMethod.CRYPTO ? resolveCryptoBillingAdapter() : resolveCardBillingAdapter();
}
// src/server/billing/urls.ts
var CANONICAL_ORIGIN = "https://kylrix.space";
function trimSlash(value) {
	return value.trim().replace(/\/+$/, "");
}
function resolveBaseUrl() {
	const explicit = trimSlash(process.env.BILLING_CALLBACK_BASE_URL ?? process.env.BLOCKBEE_BILLING_BASE_URL ?? "");
	if (explicit) {
		if (explicit.endsWith("/billing")) return explicit;
		return `${explicit}/billing`;
	}
	const appUrl = trimSlash(process.env.BETTER_AUTH_URL ?? process.env.NEXT_PUBLIC_APP_URL ?? process.env.APP_URL ?? "");
	const base = appUrl && !appUrl.includes("localhost") && !appUrl.includes("127.0.0.1") ? appUrl : CANONICAL_ORIGIN;
	if (base.endsWith("/billing")) return base;
	return `${base}/billing`;
}
function resolveBillingNotifyUrl() {
	const override = trimSlash(process.env.BILLING_NOTIFY_URL ?? process.env.BLOCKBEE_NOTIFY_URL ?? "");
	if (override) return override;
	return `${resolveBaseUrl()}/notify`;
}
function resolveBillingSuccessUrl() {
	const override = trimSlash(process.env.BILLING_SUCCESS_URL ?? process.env.BLOCKBEE_REDIRECT_URL ?? "");
	if (override) return override;
	return `${resolveBaseUrl()}/success`;
}
export { resolveCryptoBillingAdapter as a, PaymentMethod as c, resolveAdapterForMethod as i, resolveBillingSuccessUrl as n, tierFromKelviqPlanIdentifier as o, listEnabledPaymentMethods as r, require_dist as s, resolveBillingNotifyUrl as t };
