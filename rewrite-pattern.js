'use strict';

const generate = require('regjsgen').generate;
const parse = require('regjsparser').parse;
const regenerate = require('regenerate');
const unicodeMatchProperty = require('unicode-match-property-ecmascript');
const unicodeMatchPropertyValue = require('unicode-match-property-value-ecmascript');
const iuMappings = require('./data/iu-mappings.js');
const iBMPMappings = require('./data/i-bmp-mappings.js');
const iuFoldings = require('./data/iu-foldings.js');
const ESCAPE_SETS = require('./data/character-class-escape-sets.js');
const { UNICODE_SET, UNICODE_IV_SET } = require('./data/all-characters.js');

function flatMap(array, callback) {
	const result = [];
	array.forEach(item => {
		const res = callback(item);
		if (Array.isArray(res)) {
			result.push.apply(result, res);
		} else {
			result.push(res);
		}
	});
	return result;
}

// https://tc39.es/ecma262/#prod-SyntaxCharacter
const SYNTAX_CHARS = /[\\^$.*+?()[\]{}|]/g;
const SYNTAX_CODE_POINTS = new Set(Array.from('\\^$.*+?()[]{}|', (ch) => ch.codePointAt(0)));

const ASTRAL_SET = regenerate().addRange(0x10000, 0x10FFFF);

const NEWLINE_SET = regenerate().add(
	// `LineTerminator`s (https://mths.be/es6#sec-line-terminators):
	0x000A, // Line Feed <LF>
	0x000D, // Carriage Return <CR>
	0x2028, // Line Separator <LS>
	0x2029  // Paragraph Separator <PS>
);

// Prepare a Regenerate set containing all code points that are supposed to be
// matched by `/./u`. https://mths.be/es6#sec-atom
const DOT_SET_UNICODE = UNICODE_SET.clone() // all Unicode code points
	.remove(NEWLINE_SET);

const getCharacterClassEscapeSet = (character, unicode, ignoreCase, shouldApplySCF) => {
	if (unicode) {
		if (ignoreCase) {
			const result = ESCAPE_SETS.UNICODE_IGNORE_CASE.get(character);
			if (shouldApplySCF) {
				return ESCAPE_SETS.UNICODESET_IGNORE_CASE.get(character);
			} else {
				return result;
			}
		}
		return ESCAPE_SETS.UNICODE.get(character);
	}
	return ESCAPE_SETS.REGULAR.get(character);
};

const getUnicodeDotSet = (dotAll) => {
	return dotAll ? UNICODE_SET : DOT_SET_UNICODE;
};

const getUnicodePropertyValueSet = (property, value) => {
	const path = value ?
		`${ property }/${ value }` :
		`Binary_Property/${ property }`;
	try {
		return require(`regenerate-unicode-properties/${ path }.js`);
	} catch (exception) {
		throw new Error(
			`Failed to recognize value \`${ value }\` for property ` +
			`\`${ property }\`.`
		);
	}
};

const handleLoneUnicodePropertyNameOrValue = (value) => {
	// It could be a `General_Category` value or a binary property.
	// Note: `unicodeMatchPropertyValue` throws on invalid values.
	try {
		const property = 'General_Category';
		const category = unicodeMatchPropertyValue(property, value);
		return getUnicodePropertyValueSet(property, category);
	} catch (exception) {}
	// It’s not a `General_Category` value, so check if it’s a property
	// of strings.
	try {
		return getUnicodePropertyValueSet('Property_of_Strings', value);
	} catch (exception) {}
	// Lastly, check if it’s a binary property of single code points.
	// Note: `unicodeMatchProperty` throws on invalid properties.
	const property = unicodeMatchProperty(value);
	return getUnicodePropertyValueSet(property);
};

const getUnicodePropertyEscapeSet = (value, isNegative, isUnicodeSetIgnoreCase) => {
	const parts = value.split('=');
	const firstPart = parts[0];
	let set;
	if (parts.length == 1) {
		set = handleLoneUnicodePropertyNameOrValue(firstPart);
	} else {
		// The pattern consists of two parts, i.e. `Property=Value`.
		const property = unicodeMatchProperty(firstPart);
		const value = unicodeMatchPropertyValue(property, parts[1]);
		set = getUnicodePropertyValueSet(property, value);
	}
	if (isNegative) {
		if (set.strings) {
			throw new Error('Cannot negate Unicode property of strings');
		}
		return {
			characters: getCharacterComplementSet(set.characters, isUnicodeSetIgnoreCase),
			strings: new Map()
		};
	}
	return {
		characters: set.characters.clone(),
		strings: set.strings ? getPropertyOfStringsEntries(set, isUnicodeSetIgnoreCase) : new Map()
	};
};

// The `longStrings` entries of each property of strings, which only depend on
// the property's data and on whether the keys are case-folded, so that they
// are computed once per property.
const PROPERTY_OF_STRINGS_ENTRIES = new WeakMap();
const PROPERTY_OF_STRINGS_ENTRIES_IGNORE_CASE = new WeakMap();

const getPropertyOfStringsEntries = (set, ignoreCase) => {
	const cache = ignoreCase ? PROPERTY_OF_STRINGS_ENTRIES_IGNORE_CASE : PROPERTY_OF_STRINGS_ENTRIES;
	let entries = cache.get(set);
	if (!entries) {
		entries = new Map();
		for (const str of set.strings) {
			entries.set(getClassStringKey(Array.from(str, ch => ch.codePointAt(0)), ignoreCase), {
				// We need to escape strings like *️⃣ to make sure that they can be safely used in unions.
				source: str.replace(SYNTAX_CHARS, '\\$&'),
				length: str.length
			});
		}
		cache.set(set, entries);
	}
	// This is shared by all patterns, so it must not be modified: set operations
	// add the `longStrings` of their operands to their own map.
	return entries;
};

const getUnicodePropertyEscapeCharacterClassData = (property, isNegative, isUnicodeSetIgnoreCase, shouldApplySCF) => {
	const set = getUnicodePropertyEscapeSet(property, isNegative, isUnicodeSetIgnoreCase);
	const data = getCharacterClassEmptyData();
	const singleChars = shouldApplySCF ? simpleCaseFoldingSet(set.characters) : set.characters;
	const caseEqFlags = configGetCaseEqFlags();
	if (caseEqFlags) {
		singleChars.add(getCaseEquivalentsOfSet(singleChars, caseEqFlags));
	}
	data.singleChars = singleChars;
	if (set.strings.size > 0) {
		data.longStrings = set.strings;
		data.maybeIncludesStrings = true;
	}
	return data;
};

const CASE_EQ_FLAG_NONE = 0b00;
const CASE_EQ_FLAG_BMP = 0b01;
const CASE_EQ_FLAG_UNICODE = 0b10;

// Code points for which getCaseEquivalents may return a non-empty list,
// regardless of the flags.
const CASE_EQ_CANDIDATES = regenerate(Array.from(iuMappings.keys()), Array.from(iBMPMappings.keys()))
	.addRange(0x41, 0x5A)
	.addRange(0x61, 0x7A);

// Returns the case equivalents of all code points in the given set. Only the
// candidates are visited, instead of every code point of a (potentially huge) set.
const getCaseEquivalentsOfSet = (set, caseEqFlags) => {
	const result = [];
	for (const codePoint of set.clone().intersection(CASE_EQ_CANDIDATES).toArray()) {
		const list = getCaseEquivalents(codePoint, caseEqFlags);
		if (list) result.push(...list);
	}
	return result;
};

function configGetCaseEqFlags() {
	let flags = CASE_EQ_FLAG_NONE;
	if (config.modifiersData.i === true) {
		if (config.transform.modifiers) {
			flags |= CASE_EQ_FLAG_BMP;
			if (config.flags.unicode || config.flags.unicodeSets) {
				flags |= CASE_EQ_FLAG_UNICODE;
			}
		}
	} else if (config.modifiersData.i === undefined) {
		if (config.transform.unicodeFlag && config.flags.ignoreCase) {
			flags |= CASE_EQ_FLAG_UNICODE;
		}
	}
	return flags;
}

function configWordCharactersChanged() {
	if (!config.transform.modifiers || !config.useUnicodeFlag) {
		return false;
	}
	return config.isIgnoreCaseMode !== config.outputIgnoreCase;
}

// Ranges with fewer code points than this, e.g. `a-z`, are visited code point
// by code point, which is faster than intersecting them with the candidates.
const SMALL_RANGE_SIZE = 32;

// Returns the case equivalents of all code points in the given range.
const getCaseEquivalentsOfRange = (min, max, caseEqFlags) => {
	if (max - min >= SMALL_RANGE_SIZE) {
		return getCaseEquivalentsOfSet(regenerate().addRange(min, max), caseEqFlags);
	}
	const result = [];
	for (let codePoint = min; codePoint <= max; codePoint++) {
		const list = getCaseEquivalents(codePoint, caseEqFlags);
		if (list) result.push(...list);
	}
	return result;
};

// Given a range of code points, add any case-equivalent code points in that range
// to a set.
regenerate.prototype.iuAddRange = function(min, max, caseEqFlags) {
	return this.add(getCaseEquivalentsOfRange(min, max, caseEqFlags));
};
regenerate.prototype.iuRemoveRange = function(min, max, caseEqFlags) {
	return this.remove(getCaseEquivalentsOfRange(min, max, caseEqFlags));
};

const update = (item, pattern) => {
	let tree = parse(pattern, config.useUnicodeFlag ? 'u' : '', {
		lookbehind: true,
		namedGroups: true,
		unicodePropertyEscape: true,
		unicodeSet: true,
		modifiers: true,
	});
	switch (tree.type) {
		case 'anchor':
		case 'characterClass':
		case 'group':
		case 'value':
			// No wrapping needed.
			break;
		default:
			// Wrap the pattern in a non-capturing group.
			tree = wrap(tree, pattern);
	}
	Object.assign(item, tree);
};

const wrap = (tree, pattern) => {
	// Wrap the pattern in a non-capturing group.
	return {
		'type': 'group',
		'behavior': 'ignore',
		'body': [tree],
		'raw': `(?:${ pattern })`
	};
};

/**
 * Given any codepoint ch, returns false or an array of characters,
 * such that for every c in the array,
 *   c != ch and Canonicalize(~, c) == Canonicalize(~, ch)
 *
 * where Canonicalize is defined in
 * https://tc39.es/ecma262/#sec-runtime-semantics-canonicalize-ch
 * @param {number} codePoint input code point
 * @param {number} flags bitwise flags composed of CASE_EQ_FLAG_*
 * @returns false | number[]
 */
const getCaseEquivalents = (codePoint, flags) => {
	// Most code points have no case equivalents, so look them up without
	// allocating any arrays.
	const unicodeMapping = (flags & CASE_EQ_FLAG_UNICODE) ? iuMappings.get(codePoint) : undefined;
	const bmpMapping = (flags & CASE_EQ_FLAG_BMP) ? getBMPCaseMapping(codePoint) : undefined;
	if (unicodeMapping === undefined) {
		if (bmpMapping === undefined) return false;
		return typeof bmpMapping === 'number' ? [bmpMapping] : bmpMapping.slice();
	}
	const result = typeof unicodeMapping === 'number' ? [unicodeMapping] : unicodeMapping.slice();
	if (flags & CASE_EQ_FLAG_BMP) {
		// Also add what the `u` flag equivalents are equivalent to without it.
		const length = result.length;
		for (let index = 0; index < length; index++) {
			const mapping = getBMPCaseMapping(result[index]);
			if (mapping !== undefined) {
				pushMapping(result, mapping);
			}
		}
		if (bmpMapping !== undefined) {
			pushMapping(result, bmpMapping);
		}
	}
	return result;
};

// Appends a mapping value, which is a code point or an array of code points.
const pushMapping = (array, mapping) => {
	if (typeof mapping === 'number') {
		array.push(mapping);
	} else {
		array.push(...mapping);
	}
};

// Returns the code point or code points that the given code point is case
// equivalent to without the `u` flag, or `undefined` if there are none.
const getBMPCaseMapping = (codePoint) => {
	// Fast path for ASCII characters
	if (codePoint >= 0x41 && codePoint <= 0x5A) {
		return codePoint + 0x20;
	}
	if (codePoint >= 0x61 && codePoint <= 0x7A) {
		return codePoint - 0x20;
	}
	return iBMPMappings.get(codePoint);
};

// https://tc39.es/ecma262/#sec-maybesimplecasefolding
const simpleCaseFolding = (codePoint) => {
	// Fast path for ASCII characters
	if (codePoint <= 0x7F) {
		if (codePoint >= 0x41 && codePoint <= 0x5A) {
			return codePoint + 0x20;
		}
		return codePoint;
	}
	return iuFoldings.get(codePoint) || codePoint;
}

// Code points that simpleCaseFolding may map to a different code point.
const SCF_CANDIDATES = regenerate(Array.from(iuFoldings.keys())).addRange(0x41, 0x5A);

// Returns a new set with simpleCaseFolding applied to every code point of the
// given set. Only the candidates are visited, instead of every code point.
const simpleCaseFoldingSet = (set) => {
	const candidates = set.clone().intersection(SCF_CANDIDATES).toArray();
	// Remove all candidates before adding the folded ones, so that a folded
	// code point that is also in the set is not removed again.
	return set.clone().remove(candidates).add(candidates.map(simpleCaseFolding));
};

// Returns the complement of the given code points, i.e. of `[^...]` or
// `\P{...}`. With the `v` and `i` flags, the complement only contains code
// points that are their own simple case folding, and the given code points are
// case folded before they are removed
// (see https://tc39.es/ecma262/#sec-charactercomplement).
const getCharacterComplementSet = (set, isUnicodeSetIgnoreCase) => {
	return isUnicodeSetIgnoreCase
		? UNICODE_IV_SET.clone().remove(simpleCaseFoldingSet(set))
		: UNICODE_SET.clone().remove(set);
};

// How each kind of class combines its operands into its data. The first
// operand of `&&` and `--` is added to the empty set with `union`, so only
// `union` handles ranges, which cannot be operands of `&&` and `--`.
const SET_OPERATION_HANDLERS = {
	union: {
		regSet: (data, set) => {
			data.singleChars.add(set);
		},
		range: (data, start, end) => {
			data.singleChars.addRange(start, end);
		},
		iuRange: (data, start, end, caseEqFlags) => {
			data.singleChars.iuAddRange(start, end, caseEqFlags);
		},
		nested: (data, nestedData) => {
			data.singleChars.add(nestedData.singleChars);
			nestedData.longStrings.forEach((value, key) => data.longStrings.set(key, value));
			if (nestedData.maybeIncludesStrings) data.maybeIncludesStrings = true;
		}
	},
	intersection: {
		regSet: (data, set) => {
			data.singleChars.intersection(set);
			data.longStrings.clear();
			data.maybeIncludesStrings = false;
		},
		nested: (data, nestedData) => {
			data.singleChars.intersection(nestedData.singleChars);
			for (const key of data.longStrings.keys()) {
				if (!nestedData.longStrings.has(key)) data.longStrings.delete(key);
			}
			if (!nestedData.maybeIncludesStrings) data.maybeIncludesStrings = false;
		}
	},
	subtraction: {
		regSet: (data, set) => {
			data.singleChars.remove(set);
		},
		nested: (data, nestedData) => {
			data.singleChars.remove(nestedData.singleChars);
			for (const key of data.longStrings.keys()) {
				if (nestedData.longStrings.has(key)) data.longStrings.delete(key);
			}
		}
	}
};

// `A && [^B]` and `A -- [^B]` remove or keep the code points of `B`, which is
// much faster than computing the complement of `B` first. Since `[^B]` never
// contains strings, the strings of `A` are all removed or all kept.
const NEGATED_OPERAND_HANDLERS = {
	intersection: (data, nestedData) => {
		data.singleChars.remove(nestedData.singleChars);
		data.longStrings.clear();
		data.maybeIncludesStrings = false;
	},
	subtraction: (data, nestedData) => {
		data.singleChars.intersection(nestedData.singleChars);
	}
};

// Returns the key that identifies a class string by the code points it matches.
// The code points are not joined into a string, which would give a lone lead
// surrogate followed by a lone trail surrogate, e.g. `\uD83D\u{DE00}`, the same
// key as the astral code point they encode. With `ignoreCase`, the code points
// are simple case folded, so that e.g. `ab` and `AB` get the same key.
const getClassStringKey = (codePoints, ignoreCase) =>
	(ignoreCase ? codePoints.map(simpleCaseFolding) : codePoints).join(',');

const getCharacterClassEmptyData = () => ({
	transformed: config.transform.unicodeFlag,
	singleChars: regenerate(),
	// Maps the key of each string (see `getClassStringKey`) to its pattern
	// `source` and its `length` in code units. Strings are compared by their
	// keys, since the same string can be spelled in different ways, e.g.
	// `\q{ab}` and `\q{\x61b}`, and under the `i` flag in different cases.
	longStrings: new Map(),
	hasEmptyString: false,
	maybeIncludesStrings: false
});

const concatCaseEquivalents = (codePoint, caseEqFlags) => {
	const caseEquivalents = getCaseEquivalents(codePoint, caseEqFlags);
	if (caseEquivalents) {
		return [codePoint, ...caseEquivalents];
	}
	return [codePoint];
};

const isSurrogate = (codePoint) => codePoint >= 0xD800 && codePoint <= 0xDFFF;

// Without the `u` flag, regenerate keeps a lone surrogate from matching half of
// a surrogate pair: a lead surrogate is followed by `(?![\uDC00-\uDFFF])`, and
// a trail surrogate is preceded by `(?:[^\uD800-\uDBFF]|^)`, which matches the
// preceding character as well. In a class string, the character preceding a
// trail surrogate is the previous code point of the string, so the guard is
// left out there. If that code point is a lead surrogate, its lookahead fails.
const classStringCodePointToString = (set, codePoint, isFirst, regenerateOptions) =>
	!isFirst && !regenerateOptions.hasUnicodeFlag && codePoint >= 0xDC00 && codePoint <= 0xDFFF
		? set.toString({ bmpOnly: true })
		: set.toString(regenerateOptions);

const computeClassStrings = (classStrings, regenerateOptions, caseEqFlags, shouldApplySCF) => {
	let data = getCharacterClassEmptyData();

	for (const string of classStrings.strings) {
		if (string.characters.length === 1) {
			const codePoint = shouldApplySCF ? simpleCaseFolding(string.characters[0].codePoint) : string.characters[0].codePoint
			concatCaseEquivalents(codePoint, caseEqFlags).forEach((cp) => {
				data.singleChars.add(cp);
			});
		} else {
			const codePoints = [];
			let stringifiedString = '';
			if (caseEqFlags) {
				for (const ch of string.characters) {
					const codePoint = shouldApplySCF ? simpleCaseFolding(ch.codePoint) : ch.codePoint;
					const set = regenerate(concatCaseEquivalents(codePoint, caseEqFlags));
					stringifiedString += classStringCodePointToString(set, codePoint, codePoints.length === 0, regenerateOptions);
					codePoints.push(codePoint);
				}
			} else {
				for (const ch of string.characters) {
					const codePoint = shouldApplySCF ? simpleCaseFolding(ch.codePoint) : ch.codePoint;
					if (!config.useUnicodeFlag && isSurrogate(codePoint)) {
						// However it's spelled, a lone surrogate needs a guard against
						// matching half of a surrogate pair.
						stringifiedString += classStringCodePointToString(regenerate(codePoint), codePoint, codePoints.length === 0, regenerateOptions);
					} else if (codePoint !== ch.codePoint) {
						stringifiedString += regenerate(codePoint).toString(regenerateOptions);
					} else if (ch.kind === 'symbol' && SYNTAX_CODE_POINTS.has(codePoint)) {
						// Characters such as `*` and `.` need no escaping in `\q{}`, but
						// they do once the string is emitted outside of a class.
						stringifiedString += '\\' + generate(ch);
					} else if (
						ch.kind === 'identifier' ||
						ch.kind === 'singleEscape' ||
						(ch.kind === 'unicodeCodePointEscape' && !config.useUnicodeFlag)
					) {
						// Escapes such as `\&` and `\-` are only valid in classes, `\b`
						// only means U+0008 in classes, and `\u{...}` needs the `u` flag,
						// so generate these from their code point instead.
						stringifiedString += regenerate(codePoint).toString(regenerateOptions);
					} else {
						stringifiedString += generate(ch);
					}
					codePoints.push(codePoint);
				}
			}

			data.longStrings.set(getClassStringKey(codePoints, config.isIgnoreCaseMode), {
				source: stringifiedString,
				length: codePoints.reduce((length, codePoint) => length + (codePoint > 0xFFFF ? 2 : 1), 0)
			});
			data.maybeIncludesStrings = true;
		}
	}

	return data;
}

// Returns the data of the complement of the given nested class data, i.e. of
// `[^...]`, which never contains strings: negating a class that may contain
// strings throws when its data is computed.
const getCharacterClassComplementData = (nestedData, caseEqFlags) => {
	const data = getCharacterClassEmptyData();
	data.singleChars = getCharacterComplementSet(
		nestedData.singleChars,
		config.flags.unicodeSets && config.isIgnoreCaseMode
	);
	if (caseEqFlags) {
		data.singleChars.add(getCaseEquivalentsOfSet(data.singleChars, caseEqFlags));
	}
	return data;
};

const computeCharacterClass = (characterClassItem, regenerateOptions, shouldApplySCF) => {
	let data = getCharacterClassEmptyData();

	let caseEqFlags = configGetCaseEqFlags();

	switch (characterClassItem.kind) {
		case 'union':
			break;
		case 'intersection':
		case 'subtraction':
			if (config.transform.unicodeSetsFlag) data.transformed = true;
			if (config.isIgnoreCaseMode) {
				shouldApplySCF = true;
			}
			break;
		// The `default` clause is only here as a safeguard; it should never be
		// reached. Code coverage tools should ignore it.
		/* node:coverage ignore next */
		default:
			throw new Error(`Unknown character class kind: ${ characterClassItem.kind }`);
	}

	for (const [index, item] of characterClassItem.body.entries()) {
		const handler = SET_OPERATION_HANDLERS[index === 0 ? 'union' : characterClassItem.kind];
		switch (item.type) {
			case 'value':
				const codePoint = shouldApplySCF ? simpleCaseFolding(item.codePoint) : item.codePoint;
				const list = concatCaseEquivalents(codePoint, caseEqFlags);
				handler.regSet(data, regenerate(list));
				if (list.length > 1) {
					data.transformed = true;
				}
				break;
			case 'characterClassRange':
				const min = item.min.codePoint;
				const max = item.max.codePoint;
				if (shouldApplySCF) {
					handler.regSet(data, simpleCaseFoldingSet(regenerate().addRange(min, max)));
				} else {
					handler.range(data, min, max);
				}
				if (caseEqFlags) {
					// If shouldApplySCF is true, it is still ok to call iuRange because
					// the set [min, max] shares the same case equivalents with scf([min, max])
					handler.iuRange(data, min, max, caseEqFlags);
					data.transformed = true;
				}
				break;
			case 'characterClassEscape':
				handler.regSet(data, getCharacterClassEscapeSet(
					item.value,
					config.flags.unicode || config.flags.unicodeSets,
					config.isIgnoreCaseMode,
					// When the `i` modifier is removed (`CASE_EQ_FLAG_BMP`), the other
					// operands include all their case equivalents, so the
					// case-insensitive escape set, which already includes them, is used
					// instead of its simple case folding.
					shouldApplySCF && !(caseEqFlags & CASE_EQ_FLAG_BMP)
				));
				if ((item.value === 'w' || item.value === 'W') && configWordCharactersChanged()) {
					data.transformed = true;
				}
				break;
			case 'unicodePropertyEscape':
				const nestedData = getUnicodePropertyEscapeCharacterClassData(
					item.value,
					item.negative,
					config.flags.unicodeSets && config.isIgnoreCaseMode,
					shouldApplySCF
				);
				handler.nested(data, nestedData);
				data.transformed =
					data.transformed ||
					config.transform.unicodePropertyEscapes ||
					(config.transform.unicodeSetsFlag && (nestedData.maybeIncludesStrings || characterClassItem.kind !== "union" || item.negative));
				break;
			case 'characterClass':
				const res = computeCharacterClass(item, regenerateOptions, shouldApplySCF);
				if (!item.negative) {
					handler.nested(data, res);
				} else if (index === 0 || characterClassItem.kind === 'union') {
					handler.nested(data, getCharacterClassComplementData(res, caseEqFlags));
				} else {
					NEGATED_OPERAND_HANDLERS[characterClassItem.kind](data, res);
				}
				data.transformed = true;
				break;
			case 'classStrings':
				handler.nested(data, computeClassStrings(item, regenerateOptions, caseEqFlags, shouldApplySCF));
				data.transformed = true;
				break;
			// The `default` clause is only here as a safeguard; it should never be
			// reached. Code coverage tools should ignore it.
			/* node:coverage ignore next */
			default:
				throw new Error(`Unknown term type: ${ item.type }`);
		}
	}

	if (characterClassItem.negative && data.maybeIncludesStrings) {
		throw new SyntaxError('Cannot negate set containing strings');
	}

	return data;
}

const processCharacterClass = (
	characterClassItem,
	regenerateOptions,
	computed = computeCharacterClass(characterClassItem, regenerateOptions)
) => {
	const negative = characterClassItem.negative;
	const { singleChars, transformed, longStrings } = computed;
	if (transformed) {
		const setStr = singleChars.toString(regenerateOptions);

		if (negative) {
			if (config.useUnicodeFlag) {
				update(characterClassItem, `[^${setStr[0] === '[' ? setStr.slice(1, -1) : setStr}]`)
			} else {
				if (config.flags.unicode || config.flags.unicodeSets) {
					if (config.flags.ignoreCase) {
						const astralCharsSet = singleChars.clone().intersection(ASTRAL_SET);
						// Assumption: singleChars do not contain lone surrogates.
						// Regex like /[^\ud800]/u is not supported
						const surrogateOrBMPSetStr = singleChars
							.clone()
							.remove(astralCharsSet)
							.addRange(0xd800, 0xdfff)
							.toString({ bmpOnly: true });
						// Don't generate negative lookahead for astral characters
						// because the case folding is not working anyway as we break
						// code points into surrogate pairs.
						const astralNegativeSetStr = ASTRAL_SET
							.clone()
							.remove(astralCharsSet)
							.toString(regenerateOptions);
						// The transform here does not support lone surrogates.
						update(
							characterClassItem,
							`(?!${surrogateOrBMPSetStr})[^]|${astralNegativeSetStr}`
						);
					} else {
						// Generate negative set directly when case folding is not involved.
						const negativeSet = UNICODE_SET.clone().remove(singleChars);
						update(characterClassItem, negativeSet.toString(regenerateOptions));
					}
				} else {
					update(characterClassItem, `(?!${setStr})[^]`);
				}
			}
		} else {
			const hasEmptyString = longStrings.has('');
			const strings = Array.from(longStrings.values()).sort((a, b) => b.length - a.length);
			const pieces = strings.map(string => string.source);

			if (setStr !== '[]' || longStrings.size === 0) {
				pieces.splice(pieces.length - (hasEmptyString ? 1 : 0), 0, setStr);
			}

			update(characterClassItem, pieces.join('|'));
		}
	}
	return characterClassItem;
};

const assertNoUnmatchedReferences = (groups) => {
	const unmatchedReferencesNames = Object.keys(groups.unmatchedReferences);
	if (unmatchedReferencesNames.length > 0) {
		throw new Error(`Unknown group names: ${unmatchedReferencesNames}`);
	}
};

const processModifiers = (item, regenerateOptions, groups) => {
	const enabling = item.modifierFlags.enabling;
	const disabling = item.modifierFlags.disabling;

	const oldData = Object.assign({}, config.modifiersData);

	for (const flag of enabling) {
		config.modifiersData[flag] = true;
	}
	for (const flag of disabling) {
		config.modifiersData[flag] = false;
	}

	if (config.transform.modifiers) {
		delete item.modifierFlags;
		item.behavior = 'ignore';
	}

	item.body = item.body.map(term => {
		return processTerm(term, regenerateOptions, groups);
	});

	config.modifiersData = oldData;

	return item;
}

// https://tc39.es/proposal-regexp-buffer-boundaries/
// The anchor kinds produced by regjsparser for `\A`, `\z` and `\Z`.
const BUFFER_BOUNDARY_KINDS = new Set([
	'start-buffer',
	'end-buffer',
	'end-buffer-optional-newline',
]);

const processBufferBoundary = (item) => {
	if (!config.transform.bufferBoundaries) {
		return;
	}
	// Without the `m` flag, `^` and `$` only match at the start and the end
	// of the input. With it, they also match around line terminators, so
	// "no character before/after" lookarounds are used instead.
	// What matters is the mode of the output pattern at this point: when the
	// modifiers are transformed, the modifier groups are gone and only the
	// output `m` flag is left.
	const multiline = config.transform.modifiers ? config.outputMultiline : config.isMultilineMode;
	const endOfInput = multiline ? '(?![^])' : '$';
	switch (item.kind) {
		case 'start-buffer':
			update(item, multiline ? '(?<![^])' : '^');
			break;
		case 'end-buffer':
			update(item, endOfInput);
			break;
		case 'end-buffer-optional-newline':
			// Like `\z`, but also before a single trailing line terminator,
			// where <CR><LF> counts as one.
			update(item, `(?=(?:\\r\\n|${ NEWLINE_SET.toString() })?${ endOfInput })`);
			break;
	}
};

const processTerm = (item, regenerateOptions, groups) => {
	switch (item.type) {
		case 'dot':
			if (config.transform.unicodeFlag) {
				update(
					item,
					getUnicodeDotSet(config.isDotAllMode).toString(regenerateOptions)
				);
			} else if ((config.modifiersData.s != null ? config.modifiersData.s && config.transform.modifiers : config.transform.dotAllFlag)) {
				// TODO: consider changing this at the regenerate level.
				update(item, '[^]');
			}
			break;
		case 'characterClass':
			item = processCharacterClass(item, regenerateOptions);
			break;
		case 'unicodePropertyEscape':
			const data = getUnicodePropertyEscapeCharacterClassData(item.value, item.negative, config.flags.unicodeSets && config.isIgnoreCaseMode);
			if (data.maybeIncludesStrings) {
				if (!config.flags.unicodeSets) {
					throw new Error(
						'Properties of strings are only supported when using the unicodeSets (v) flag.'
					);
				}
				if (config.transform.unicodeSetsFlag) {
					data.transformed = true;
					item = processCharacterClass(item, regenerateOptions, data);
				}
			} else if (config.transform.unicodePropertyEscapes || configGetCaseEqFlags()) {
				update(
					item,
					data.singleChars.toString(regenerateOptions)
				);
			} else if (item.negative && config.transform.unicodeSetsFlag && config.isIgnoreCaseMode) {
				// With the `i` flag, `\P{...}` matches the code points whose simple
				// case folding is not in the case folded property with the `v` flag,
				// but all code points that are not in the property with the `u` flag.
				// `[^\p{...}]` matches the former with both flags.
				update(item, `[^\\p{${ item.value }}]`);
			}
			break;
		case 'characterClassEscape':
			if (
				config.transform.unicodeFlag ||
				((item.value === 'w' || item.value === 'W') && configWordCharactersChanged())
			) {
				update(
					item,
					getCharacterClassEscapeSet(
						item.value,
						/* both conditions above imply config.flags.unicode or config.flags.unicodeSets */ true,
						config.isIgnoreCaseMode
					).toString(regenerateOptions)
				);
			}
			break;
		case 'group':
			if (item.behavior == 'normal') {
				groups.lastIndex++;
			}
			if (item.name) {
				const name = item.name.value;

				if (groups.namesConflicts[name]) {
					throw new Error(
						`Group '${ name }' has already been defined in this context.`
					);
				}
				groups.namesConflicts[name] = true;

				if (config.transform.namedGroups) {
					delete item.name;
				}

				const index = groups.lastIndex;
				if (!groups.names[name]) {
					groups.names[name] = [];
				}
				groups.names[name].push(index);

				if (groups.onNamedGroup) {
					groups.onNamedGroup.call(null, name, index);
				}

				if (groups.unmatchedReferences[name]) {
					delete groups.unmatchedReferences[name];
				}
			}
			if (item.modifierFlags) {
				return processModifiers(item, regenerateOptions, groups);
			}
			/* falls through */
		case 'quantifier':
			item.body = item.body.map(term => {
				return processTerm(term, regenerateOptions, groups);
			});
			break;
		case 'disjunction':
			const outerNamesConflicts = groups.namesConflicts;
			item.body = item.body.map(term => {
				groups.namesConflicts = Object.create(outerNamesConflicts);
				return processTerm(term, regenerateOptions, groups);
			});
			break;
		case 'alternative':
			item.body = flatMap(item.body, term => {
				const res = processTerm(term, regenerateOptions, groups);
				// Alternatives cannot contain alternatives; flatten them.
				return res.type === 'alternative' ? res.body : res;
			});
			break;
		case 'value':
			const codePoint = item.codePoint;
			const caseEqFlags = configGetCaseEqFlags();
			const list = concatCaseEquivalents(codePoint, caseEqFlags);
			if (list.length === 1 && item.kind === "symbol" && codePoint >= 0x20 && codePoint <= 0x7E) {
				// skip regenerate when it is a printable ASCII symbol
				break;
			}
			const set = regenerate(list);
			update(item, set.toString(regenerateOptions));
			break;
		case 'reference':
			if (item.name) {
				const name = item.name.value;
				const indexes = groups.names[name];
				if (!indexes) {
					groups.unmatchedReferences[name] = true;
				}

				if (config.transform.namedGroups) {
					if (indexes) {
						const body = indexes.map(index => ({
							'type': 'reference',
							'matchIndex': index,
							'raw': '\\' + index,
						}));
						if (body.length === 1) {
							return body[0];
						}
						return {
							'type': 'alternative',
							'body': body,
							'raw': body.map(term => term.raw).join(''),
						};
					}

					// This named reference comes before the group where it’s defined,
					// so it’s always an empty match.
					return {
						'type': 'group',
						'behavior': 'ignore',
						'body': [],
						'raw': '(?:)',
					};
				}
			}
			break;
		case 'anchor':
			if (BUFFER_BOUNDARY_KINDS.has(item.kind)) {
				processBufferBoundary(item);
				break;
			}
			if (config.modifiersData.m && config.transform.modifiers) {
				if (item.kind == 'start') {
					update(item, `(?:^|(?<=${NEWLINE_SET.toString()}))`);
				} else if (item.kind == 'end') {
					update(item, `(?:$|(?=${NEWLINE_SET.toString()}))`);
				}
			}
		case 'empty':
			// Nothing to do here.
			break;
		// The `default` clause is only here as a safeguard; it should never be
		// reached. Code coverage tools should ignore it.
		/* node:coverage ignore next */
		default:
			throw new Error(`Unknown term type: ${ item.type }`);
	}
	return item;
};

const config = {
	'flags': {
		'ignoreCase': false,
		'unicode': false,
		'unicodeSets': false,
		'dotAll': false,
		'multiline': false,
	},
	'transform': {
		'dotAllFlag': false,
		'unicodeFlag': false,
		'unicodeSetsFlag': false,
		'unicodePropertyEscapes': false,
		'namedGroups': false,
		'modifiers': false,
		'bufferBoundaries': false,
	},
	'modifiersData': {
		'i': undefined,
		's': undefined,
		'm': undefined,
	},
	// Whether the output regex has the `i` flag.
	'outputIgnoreCase': false,
	// Whether the output regex has the `m` flag.
	'outputMultiline': false,
	get useUnicodeFlag() {
		return (this.flags.unicode || this.flags.unicodeSets) && !this.transform.unicodeFlag;
	},
	get isDotAllMode() {
		return (this.modifiersData.s !== undefined ? this.modifiersData.s : this.flags.dotAll);
	},
	get isIgnoreCaseMode() {
		return (this.modifiersData.i !== undefined ? this.modifiersData.i : this.flags.ignoreCase);
	},
	get isMultilineMode() {
		return (this.modifiersData.m !== undefined ? this.modifiersData.m : this.flags.multiline);
	}
};

const validateOptions = (options) => {
	if (!options) return;

	for (const key of Object.keys(options)) {
		const value = options[key];
		switch (key) {
			case 'dotAllFlag':
			case 'unicodeFlag':
			case 'unicodePropertyEscapes':
			case 'unicodeSetsFlag':
			case 'namedGroups':
				if (value != null && value !== false && value !== 'transform') {
					throw new Error(`.${key} must be false (default) or 'transform'.`);
				}
				break;
			// todo: remove modifiers: 'parse' in regexpu-core v7
			case 'modifiers':
			case 'bufferBoundaries':
				if (value != null && value !== false && value !== 'parse' && value !== 'transform') {
					throw new Error(`.${key} must be false (default), 'parse' or 'transform'.`);
				}
				break;
			case 'onNamedGroup':
			case 'onNewFlags':
				if (value != null && typeof value !== 'function') {
					throw new Error(`.${key} must be a function.`);
				}
				break;
			default:
				throw new Error(`.${key} is not a valid regexpu-core option.`);
		}
	}
};

const hasFlag = (flags, flag) => flags ? flags.includes(flag) : false;
const transform = (options, name) => options ? options[name] === 'transform' : false;

const rewritePattern = (pattern, flags, options) => {
	validateOptions(options);

	config.flags.unicode = hasFlag(flags, 'u');
	config.flags.unicodeSets = hasFlag(flags, 'v');
	config.flags.ignoreCase = hasFlag(flags, 'i');
	config.flags.dotAll = hasFlag(flags, 's');
	config.flags.multiline = hasFlag(flags, 'm');

	config.transform.dotAllFlag = config.flags.dotAll && transform(options, 'dotAllFlag');
	config.transform.unicodeFlag = (config.flags.unicode || config.flags.unicodeSets) && transform(options, 'unicodeFlag');
	config.transform.unicodeSetsFlag = config.flags.unicodeSets && transform(options, 'unicodeSetsFlag');

	// unicodeFlag: 'transform' implies unicodePropertyEscapes: 'transform'
	config.transform.unicodePropertyEscapes = (config.flags.unicode || config.flags.unicodeSets) && (
		transform(options, 'unicodeFlag') || transform(options, 'unicodePropertyEscapes')
	);
	config.transform.namedGroups = transform(options, 'namedGroups');
	config.transform.modifiers = transform(options, 'modifiers');

	config.modifiersData.i = undefined;
	config.modifiersData.s = undefined;
	config.modifiersData.m = undefined;

	const regjsparserFeatures = {
		'bufferBoundaries': Boolean(options && options.bufferBoundaries),

		// Enable every stable RegExp feature by default
		'modifiers': true,
		'unicodePropertyEscape': true,
		'unicodeSet': true,
		'namedGroups': true,
		'lookbehind': true,
	};

	// `\A`, `\z` and `\Z` are only assertions with the `u` or `v` flag, so
	// they must also be transformed whenever the `u` flag is transformed away.
	config.transform.bufferBoundaries = regjsparserFeatures.bufferBoundaries && (
		transform(options, 'bufferBoundaries') || config.transform.unicodeFlag
	);

	const regenerateOptions = {
		'hasUnicodeFlag': config.useUnicodeFlag,
		'bmpOnly': !config.flags.unicode && !config.flags.unicodeSets
	};

	const groups = {
		'onNamedGroup': options && options.onNamedGroup,
		'lastIndex': 0,
		'names': Object.create(null), // { [name]: Array<index> }
		'namesConflicts': Object.create(null), // { [name]: true }
		'unmatchedReferences': Object.create(null) // { [name]: true }
	};

	const tree = parse(pattern, flags, regjsparserFeatures);

	if (config.transform.modifiers) {
		if (/\(\?[a-z]*-[a-z]+:/.test(pattern)) {
			// the pattern _likely_ contain inline disabled modifiers
			// we need to traverse to make sure that they are actually modifiers and to collect them
			const allDisabledModifiers = Object.create(null)
			const itemStack = [tree];
			let node;
			while (node = itemStack.pop(), node != undefined) {
				if (Array.isArray(node)) {
					Array.prototype.push.apply(itemStack, node);
				} else if (typeof node == 'object' && node != null) {
					for (const key of Object.keys(node)) {
						const value = node[key];
						if (key == 'modifierFlags') {
							for (const flag of value.disabling) {
								allDisabledModifiers[flag] = true;
							}
						} else if (typeof value == 'object' && value != null) {
							itemStack.push(value);
						}
					}
				}
			}
			if (allDisabledModifiers.i) {
				config.modifiersData.i = config.flags.ignoreCase;
			}
			if (allDisabledModifiers.m) {
				config.modifiersData.m = config.flags.multiline;
			}
			if (allDisabledModifiers.s) {
				config.modifiersData.s = config.flags.dotAll;
			}
		}
	}

	// The `i` flag is removed from the output when the top-level case
	// sensitivity is handled by the transform (see `onNewFlags` below).
	config.outputIgnoreCase = config.flags.ignoreCase && !config.modifiersData.i;
	// Likewise for the `m` flag.
	config.outputMultiline = config.flags.multiline && !config.modifiersData.m;

	// Note: `processTerm` mutates `tree` and `groups`.
	processTerm(tree, regenerateOptions, groups);
	assertNoUnmatchedReferences(groups);

	const onNewFlags = options && options.onNewFlags;
	if (onNewFlags) {
		let newFlags = flags.split('').filter((flag) => !config.modifiersData[flag]).join('');
		if (config.transform.unicodeSetsFlag) {
			newFlags = newFlags.replace('v', 'u');
		}
		if (config.transform.unicodeFlag) {
			newFlags = newFlags.replace('u', '');
		}
		if (config.transform.dotAllFlag) {
			newFlags = newFlags.replace('s', '');
		}
		onNewFlags(newFlags);
	}

	return generate(tree);
};

module.exports = rewritePattern;
