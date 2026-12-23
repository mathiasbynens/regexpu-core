'use strict';

const fs = require('fs');
const jsesc = require('jsesc');

const hex = (number) => {
	return `0x${ number.toString(16).toUpperCase() }`;
};

const writeMap = (fileName, map) => {
	// Sort map by key.
	const sortedMap = new Map([...map].sort((a, b) => a[0] - b[0]));
	fs.writeFileSync(
		fileName,
		`module.exports = ${ jsesc(sortedMap, {
			'compact': false,
			'numbers': 'hexadecimal'
		}) };\n`
	);
}

// Given two code points, check if both are in the ASCII range and if one is
// the uppercased version of the other. In that case, ES5 engines know about
// this mapping, so it’s only needed to include one of the two in a
// case-insensitive regular expression.
const isES5CasedVariant = (a, b) => {
	return (a < 0x80 && b < 0x80) &&
		(oneWayMappings.get(a) == b || oneWayMappings.get(b) == a);
};

const extend = (map, key, value, callback) => {
	if (map.has(key)) {
		const currentValue = map.get(key);
		if (Array.isArray(currentValue)) {
			if (currentValue.indexOf(value) > -1) {
				return;
			}
			if (callback) {
				const skip = currentValue.some((codePoint) => {
					return callback(codePoint, value);
				});
				if (skip) {
					return;
				}
			}
			currentValue.push(value);
		} else {
			if (currentValue == value) {
				return;
			}
			if (callback) {
				if (callback(currentValue, value)) {
					return;
				}
			}
			map.set(key, [currentValue, value]);
		}
	} else {
		map.set(key, value);
	}
};

// Create a new map containing all `mapping` and their inverse.
const flattenMapping = (mapping, extendFilter) => {
	const result = new Map();
	for (const [from, to] of mapping) {
		if (Array.isArray(to)) {
			for (const codePoint of to) {
				extend(result, from, codePoint, extendFilter);
				extend(result, codePoint, from, extendFilter);
			}
		} else {
			extend(result, from, to, extendFilter);
			extend(result, to, from, extendFilter);
		}
	}
	return result;
};

const { default: simpleUppercaseMapping } = require('@unicode/unicode-18.0.0/Simple_Case_Mapping/Uppercase/symbols.mjs');
const { default: specialUppercaseMapping } = require('@unicode/unicode-18.0.0/Special_Casing/Uppercase/symbols.mjs');

const characterToUppercase = (character) => {
	// Note: While the spec requires pulling in the Final_Sigma casing context data
	// (can be accessed from ./Special_Casing/Uppercase--Final_Sigma/) to do a locale-
	// insensitive full case conversion, we intentionally skip this data because
	// Final_Sigma should not be activated when there is only one character in the string
	return (
		specialUppercaseMapping.get(character) ??
		simpleUppercaseMapping.get(character) ??
		character
	);
};

// https://tc39.es/ecma262/#sec-runtime-semantics-canonicalize-ch
const canonicalize = (codepoint) => {
	// when HasEitherUnicodeFlag is false and rer.[[IgnoreCase]] is true
	const character = String.fromCodePoint(codepoint);
	const u = characterToUppercase(character);
	if (u.length !== 1) {
		return codepoint;
	}
	const cu = u.codePointAt(0);
	if (codepoint >= 0x7F && cu < 0x7F) {
		return codepoint;
	}
	return cu;
}

// From <http://unicode.org/Public/UCD/latest/ucd/CaseFolding.txt>:
//
// The status field is:
// C: common case folding, common mappings shared by both simple and full
//    mappings.
// F: full case folding, mappings that cause strings to grow in length. Multiple
//    characters are separated by spaces.
// S: simple case folding, mappings to single characters where different from F.
// T: special case for uppercase I and dotted uppercase I
//    - For non-Turkic languages, this mapping is normally not used.
//    - For Turkic languages (tr, az), this mapping can be used instead of the
//      normal mapping for these characters. Note that the Turkic mappings do
//      not maintain canonical equivalence without additional processing.
//      See the discussions of case mapping in the Unicode Standard for more
//      information.
//
// Usage:
//  A. To do a simple case folding, use the mappings with status C + S.
//  B. To do a full case folding, use the mappings with status C + F.

const { default: commonMappings } = require('@unicode/unicode-18.0.0/Case_Folding/C/code-points.mjs');
const { default: simpleMappings } = require('@unicode/unicode-18.0.0/Case_Folding/S/code-points.mjs');

// We want the `C` mappings in both directions (i.e. `A` should fold to `a`
// and `a` to `A`), and the `S` mappings in both directions (i.e. `ẞ` should
// fold to `ß` and `ß` to `ẞ`). Let’s start with the simple case folding (in
// one direction) first, then filter the set, and then deal with the inverse.
const oneWayMappings = new Map();
for (const [from, to] of commonMappings) {
	oneWayMappings.set(from, to);
}
for (const [from, to] of simpleMappings) {
	oneWayMappings.set(from, to);
}
// Note: various code points can fold into the same code point, so it’s not
// possible to simply invert `oneWayMappings` — some entries would be lost in
// the process.

// In case-insignificant matches when `Unicode` is `true` (i.e. when the `u`
// flag is enabled), all characters are implicitly case-folded using the
// simple mapping provided by the Unicode standard immediately before they
// are compared. The simple mapping always maps to a single code point, so it
// does not map, for example, `ß` (U+00DF) to `SS`. It may however map a code
// point outside the Basic Latin range to a character within, for example, `ſ`
// (U+017F) to `s`. Such characters are not mapped if `Unicode` is `false`.
// This prevents Unicode code points such as U+017F and U+212A from matching
// regular expressions such as `/[a‑z]/i`, but they will match `/[a‑z]/ui`.
// https://mths.be/es6#sec-runtime-semantics-canonicalize-abstract-operation
// Get the mappings that are unique to regular expressions that have both the
// `i` and `u` flags set. In addition to the above, this includes all mappings
// for astral code points.
const filteredMappings = new Map();
for (const [from, to] of oneWayMappings) {
	// Case folding is applied to both the pattern and the string being matched.
	// Because of that e.g. `/[A-Z]/iu` matches U+017F and U+212A, just like
	// `/[a-z]/iu` would, even though no symbol in the range from `A` to `Z`
	// folds to U+017F or U+212A directly. Since we’re only transpiling regular
	// expressions and not strings, we have to account for this in regular
	// expressions only. This can be done as per this example:
	// 1. `oneWayMappings` already maps `S` to `s`. (83 → 115)
	// 2. `oneWayMappings` already maps `ſ` to `s`. (383 → 115)
	// 3. So, in the generated mappings, make sure `S` maps to `ſ`. (83 → 383)
	// Check if there are any other code points that map to the same `to` value.
	for (const [otherFrom, otherTo] of oneWayMappings) {
		if (otherFrom != from && otherTo == to) {
			// Note: we could use `extend` here, but it’s not necessary as there can
			// only be a single value for the key `from` at this point.
			filteredMappings.set(from, otherFrom);
		}
	}
	if (
		// Include astral code points.
		(from > 0xFFFF || to > 0xFFFF)
	) {
		extend(filteredMappings, from, to);
	} else {
		// https://mths.be/es6#sec-runtime-semantics-canonicalize-abstract-operation
		if (canonicalize(from) !== canonicalize(to)) {
			extend(filteredMappings, from, to);
		}
		const stringFrom = String.fromCodePoint(from);
		const stringTo = String.fromCodePoint(to);
		const code = `/${
			jsesc(stringFrom)
		}/i.test(${
			jsesc(stringTo, { 'wrap': true })
		})`;
		console.log(
			`Skipping ${ hex(from) } → ${ hex(to) } since ${ code } is already \`true\`.`
		);
		// The following snippet was used to create https://mths.be/demo/regex-i.
		// https://github.com/mathiasbynens/regexpu-core/issues/7#issuecomment-225894534
		// console.log(
		// 	`console.assert(${ code }, ${ JSON.stringify(code) });`
		// );
	}
}

const iuMappings = flattenMapping(filteredMappings, isES5CasedVariant);

// The BMP mapping is used when we expand case folds wrapped in the (?:i) modifiers,
// we have to further expand case folds that ES5 engines might already support,
// because the output regex may not have the `i` flag set. For example,
// /\u212A/ui can be transformed to /[K\u212A]/i
// while /(?i:\u212A)a/u must be transformed to /[Kk\u212A]a/u, where we have
// to manually expand 'K' into 'Kk'.
//
// Code points are case equivalent without the `u` flag when they canonicalize to
// the same code point, so group them by it and map each one to all the others in
// its group. Inverting the case foldings is not enough: U+0345, U+0399 and U+1FBE
// all fold to U+03B9, but they must also map to each other.
// ASCII code points are skipped since they are only equivalent to each other,
// which `rewrite-pattern.js` handles without this data.
const equivalentCodePoints = new Map();
for (let codePoint = 0x80; codePoint <= 0xFFFF; codePoint++) {
	const canonicalized = canonicalize(codePoint);
	if (equivalentCodePoints.has(canonicalized)) {
		equivalentCodePoints.get(canonicalized).push(codePoint);
	} else {
		equivalentCodePoints.set(canonicalized, [codePoint]);
	}
}
const iBMPMappings = new Map();
for (const codePoints of equivalentCodePoints.values()) {
	for (const codePoint of codePoints) {
		for (const equivalent of codePoints) {
			if (equivalent !== codePoint) {
				extend(iBMPMappings, codePoint, equivalent);
			}
		}
	}
}

writeMap('data/i-bmp-mappings.js', iBMPMappings);
writeMap('data/iu-mappings.js', iuMappings);
writeMap('data/iu-foldings.js', oneWayMappings);
