const IS_NODE_6 = process.version.startsWith('v6.');

const modifiersFixtures = [
	// +i
	{
		'pattern': '(?i:a)',
		'expected': '(?:[Aa])',
	},
	{
		'pattern': '(?i:[a-z])',
		'expected': '(?:[A-Za-z])',
	},
	{
		'pattern': '(?i:[ab])',
		'expected': '(?:[ABab])',
	},
	{
		'pattern': '(?i:\\u212A)',
		'matches': ['\u212A'],
		'nonMatches': ['K', 'k'],
		'expected': '(?:\\u212A)',
	},
	{
		'pattern': '(?i:\\u212A)',
		'flags': 'u',
		'matches': ['K', 'k', '\u212A'],
		'expected': '(?:[Kk\\u212A])',
	},
	{
		'pattern': '(?i:k)',
		'flags': 'u',
		'expected': '(?:[Kk\\u212A])',
	},
	{
		'pattern': '(?i:\\u2C2F)',
		'matches': ['\u2C2F', '\u2C5F'],
		'expected': '(?:[\\u2C2F\\u2C5F])'
	},
	{
		'pattern': '(?i:\\u0392)',
		'matches': ['\u0392', '\u03B2', '\u03D0'],
		'nonMatches': ['B', 'b'],
		'expected': '(?:[\\u0392\\u03B2\\u03D0])'
	},
	{
		'pattern': '(?i:[\\xB5])',
		'matches': ['\xB5', '\u039C', '\u03BC'],
		'nonMatches': ['M', 'm'],
		'expected': '(?:[\\xB5\\u039C\\u03BC])'
	},
	{
		'pattern': '(?i:\\u0345)',
		'matches': ['\u0345', '\u0399', '\u03B9', '\u1FBE'],
		'nonMatches': ['I', 'i'],
		'expected': '(?:[\\u0345\\u0399\\u03B9\\u1FBE])'
	},
	{
		'pattern': '(?i:\\u0345)',
		'flags': 'u',
		'matches': ['\u0345', '\u0399', '\u03B9', '\u1FBE'],
		'nonMatches': ['I', 'i'],
		'expected': '(?:[\\u0345\\u0399\\u03B9\\u1FBE])'
	},
	{
		'pattern': '(?i:[a-z])',
		'flags': 'u',
		'options':  { unicodeFlag: 'transform', modifiers: 'transform' },
		'expected': '(?:[A-Za-z\\u017F\\u212A])',
		'expectedFlags': '',
	},
	{
		'pattern': '(?i:[ks])',
		'flags': 'u',
		'options':  { modifiers: 'transform' },
		'expected': '(?:[KSks\\u017F\\u212A])',
		'expectedFlags': 'u',
	},
	{
		'pattern': '(?i:[\\q{ab|cd|abc}--\\q{abc}--\\q{cd}])',
		'flags': 'v',
		'options':  { unicodeSetsFlag: 'transform', modifiers: 'transform' },
		'expected': '(?:(?:[Aa][Bb]))',
		'expectedFlags': 'u',
	},
	{
		'pattern': '(?i:[\\q{ab|cd|abc}--\\q{abc}--\\q{cd}])',
		'flags': 'v',
		'options':  { unicodeSetsFlag: 'transform', modifiers: false },
		'expected': '(?i:(?:ab))',
		'expectedFlags': 'u',
	},	{
		'pattern': '(?i:[\\q{ab|cd|abc}--\\q{abc}--\\q{cd}])',
		'flags': 'v',
		'options':  { unicodeSetsFlag: 'transform', unicodeFlag: 'transform', modifiers: 'transform' },
		'expected': '(?:(?:[Aa][Bb]))',
		'expectedFlags': '',
	},
	{
		'pattern': '(?i:є)',
		'options': { modifiers: 'transform' },
		'expected': '(?:[\\u0404\\u0454])',
	},
	{
		'pattern': '(?i:[є-ґ])',
		'options': { modifiers: 'transform' },
		'matches': ['\u0462', '\u0463', '\u1C87'],
		'expected': '(?:[\\u0404-\\u040F\\u0454-\\u0491\\u1C87])',
	},
	{
		'pattern': '(?i:[Жщ])',
		'options': { modifiers: 'transform' },
		'expected': '(?:[\\u0416\\u0429\\u0436\\u0449])',
	},
	{
		'pattern': '(?i:\\u{10570})',
		'flags': 'u',
		'options': { modifiers: 'transform' },
		'expected': '(?:[\\u{10570}\\u{10597}])'
	},
	{
		'pattern': '(?i:a.)',
		'flags': 's',
		'expected': '(?:[Aa].)',
		'expectedFlags': 's'
	},
	{
		'pattern': '(?i:a.)',
		'flags': 's',
		'options': { modifiers: 'transform', dotAllFlag: 'transform' },
		'expected': '(?:[Aa][^])',
		'expectedFlags': ''
	},
	!IS_NODE_6 && {
		'pattern': '(?i:\\p{Lowercase_Letter})k',
		'flags': 'u',
		'options': { modifiers: 'transform' },
		'matches': ['ck', 'Ck', 'δk', 'Δk', '\u{118A8}k', '\u{118C8}k'],
		'nonMatches': ['cK', 'CK', 'δK', 'ΔK', '\u{118A8}K', '\u{118C8}K', 'c\u212A', 'C\u212A'],
		'expectedFlags': 'u'
	},
	!IS_NODE_6 && {
		'pattern': '(?i:\\p{Lowercase_Letter})k',
		'flags': 'u',
		'options': { unicodePropertyEscapes: 'transform', modifiers: 'transform' },
		'matches': ['ck', 'Ck', 'δk', 'Δk', '\u{118A8}k', '\u{118C8}k'],
		'nonMatches': ['cK', 'CK', 'δK', 'ΔK', '\u{118A8}K', '\u{118C8}K', 'c\u212A', 'C\u212A'],
		'expectedFlags': 'u'
	},
	{
		'pattern': '(?i:[\\p{Lowercase_Letter}&&\\p{ASCII}])a',
		'flags': 'v',
		'options': { unicodeSetsFlag: 'transform', modifiers: 'transform' },
		'expected': '(?:[A-Za-z\\u017F\\u212A])a',
		'expectedFlags': 'u'
	},
	{
		'pattern': '(?i:[\\p{Lowercase_Letter}&&\\p{ASCII}])a',
		'flags': 'v',
		'options': { unicodeSetsFlag: 'transform', unicodePropertyEscapes: 'transform', modifiers: 'transform' },
		'expected': '(?:[A-Za-z\\u017F\\u212A])a',
		'expectedFlags': 'u'
	},
	{
		'pattern': '(?i:[^\\P{Lowercase_Letter}])',
		'flags': 'u',
		'options': { unicodePropertyEscapes: 'transform', modifiers: 'transform' },
		'matches': ['\u{0131}'],
		'nonMatches': ['0', ',', 'k', 'K', '\u{212A}']
	},
	{
		'pattern': '(?i:[^\\P{Lowercase_Letter}])',
		'flags': 'v',
		'options': { unicodeSetsFlag: 'transform', modifiers: 'transform' },
		'matches': ['k', 'K', '\u{212A}', '\u{0131}'],
		'nonMatches': ['0', ',']
	},
	{
		'pattern': '(?i:[^\\P{Lowercase_Letter}])',
		'flags': 'v',
		'options': { unicodeSetsFlag: 'transform', unicodePropertyEscapes: 'transform', modifiers: 'transform' },
		'matches': ['k', 'K', '\u{212A}', '\u{0131}'],
		'nonMatches': ['0', ',']
	},
	{
		// Unicode 16
		'pattern': '(?i:\u1C89)',
		'expected': '(?:[\\u1C89\\u1C8A])'
	},
	// +m
	{
		'pattern': '(?m:^[a-z])',
		'expected': '(?:(?:^|(?<=[\\n\\r\\u2028\\u2029]))[a-z])',
	},
	{
		'pattern': '(?m:^[a-z])',
		'options': { modifiers: false },
		'expected': '(?m:^[a-z])',
	},
	{
		'pattern': '(?m:[a-z]$)',
		'expected': '(?:[a-z](?:$|(?=[\\n\\r\\u2028\\u2029])))',
	},
	{
		'pattern': '(?m:[a-z]$)',
		'options': { modifiers: false },
		'expected': '(?m:[a-z]$)',
	},
	// +s
	{
		'pattern': '(?s:.)',
		'expected': '(?:[^])',
	},
	{
		'pattern': '(?s:.)',
		'options': { modifiers: false },
		'expected': '(?s:.)',
	},
	// -i
	{
		'pattern': '(?-i:a)(a)',
		'flags': 'i',
		'expected': '(?:a)([Aa])',
		'expectedFlags': '',
	},
	{
		'pattern': '(?-i:[a-z])([a-z])',
		'flags': 'i',
		'expected': '(?:[a-z])([A-Za-z])',
		'expectedFlags': '',
	},
	{
		'pattern': '(?-i:[a-z])([a-z])',
		'flags': 'iu',
		'options':  { unicodeFlag: 'transform', modifiers: 'transform' },
		'expected': '(?:[a-z])([A-Za-z\\u017F\\u212A])',
		'expectedFlags': '',
	},
	{
		'pattern': '(?-i:[\\q{ab|cd|abc}--\\q{abc}--\\q{cd}])',
		'flags': 'iv',
		'options':  { unicodeSetsFlag: 'transform', modifiers: 'transform' },
		'expected': '(?:(?:ab))',
		'expectedFlags': 'u',
	},
	{
		'pattern': '(?-i:[\\q{ab|cd|abc}--\\q{abc}--\\q{cd}])',
		'flags': 'iv',
		'options':  { unicodeSetsFlag: 'transform', modifiers: false },
		'expected': '(?-i:(?:ab))',
		'expectedFlags': 'iu',
	},	{
		'pattern': '(?-i:[\\q{ab|cd|abc}--\\q{abc}--\\q{cd}])',
		'flags': 'iv',
		'options':  { unicodeSetsFlag: 'transform', unicodeFlag: 'transform', modifiers: 'transform' },
		'expected': '(?:(?:ab))',
		'expectedFlags': '',
	},
	{
		'pattern': '(a(?-i:a))',
		'expected': '(a(?:a))'
	},
	{
		'pattern': '(a(?-i:a))',
		'flags': 'i',
		'expected': '([Aa](?:a))',
		'expectedFlags': ''
	},
	{
		'pattern': '\\p{Lowercase_Letter}(?-i:k)',
		'flags': 'iu',
		'options': { modifiers: 'transform' },
		'matches': ['ck', 'Ck', 'δk', 'Δk', '\u{118A8}k', '\u{118C8}k'],
		'nonMatches': ['cK', 'CK', 'δK', 'ΔK', '\u{118A8}K', '\u{118C8}K', 'c\u212A', 'C\u212A'],
		'expectedFlags': 'u'
	},
	{
		'pattern': '\\p{Lowercase_Letter}(?-i:k)',
		'flags': 'iu',
		'options': { unicodePropertyEscapes: 'transform', modifiers: 'transform' },
		'matches': ['ck', 'Ck', 'δk', 'Δk', '\u{118A8}k', '\u{118C8}k'],
		'nonMatches': ['cK', 'CK', 'δK', 'ΔK', '\u{118A8}K', '\u{118C8}K', 'c\u212A', 'C\u212A'],
		'expectedFlags': 'u'
	},
	{
		'pattern': '[\\p{Lowercase_Letter}&&\\p{ASCII}](?-i:a)',
		'flags': 'iv',
		'options': { unicodeSetsFlag: 'transform', modifiers: 'transform' },
		'expected': '[A-Za-z\\u017F\\u212A](?:a)',
		'expectedFlags': 'u'
	},
	{
		'pattern': '[\\p{Lowercase_Letter}&&\\p{ASCII}](?-i:a)',
		'flags': 'iv',
		'options': { unicodeSetsFlag: 'transform', unicodePropertyEscapes: 'transform', modifiers: 'transform' },
		'expected': '[A-Za-z\\u017F\\u212A](?:a)',
		'expectedFlags': 'u'
	},
	{
		'pattern': '(?i:[[AB]&&B])',
		'options': { unicodeSetsFlag: 'transform', modifiers: 'transform' },
		'flags': 'v',
		'expected': '(?:[Bb])'
	},
	{
		'pattern': '(?i:[[AB]&&B])',
		'options': { modifiers: 'transform' },
		'flags': 'v',
		'expected': '(?:[Bb])'
	},
	{
		'pattern': '(?i:[K&&k])',
		'flags': 'v',
		'expected': '(?:[Kk\\u212A])',
		'expectedFlags': 'v'
	},
	{
		'pattern': '(?i:[K--k])',
		'flags': 'v',
		'expected': '(?:[])',
		'expectedFlags': 'v'
	},
	{
		pattern: '(?i:[\\q{KK}&&\\q{kk}])',
		flags: 'v',
		expected: '(?:(?:[Kk\\u212A][Kk\\u212A]))',
		expectedFlags: 'v',
	},
	{
		pattern: '(?i:[\\q{KK}--\\q{k\\u212A}])',
		flags: 'v',
		expected: '(?:[])',
		expectedFlags: 'v'
	},
	{
		pattern: '(?i:[[J-Lj-l]--\\u212A])',
		flags: 'v',
		expected: '(?:[JLjl])',
		expectedFlags: 'v'
	},
	// -m
	{
		'pattern': '(?-m:^[a-z])(^[a-z])',
		'flags': 'm',
		'expected': '(?:^[a-z])((?:^|(?<=[\\n\\r\\u2028\\u2029]))[a-z])',
		'expectedFlags': '',
	},
	{
		'pattern': '(?-m:[a-z]$)([a-z]$)',
		'flags': 'm',
		'expected': '(?:[a-z]$)([a-z](?:$|(?=[\\n\\r\\u2028\\u2029])))',
		'expectedFlags': '',
	},
	{
		'pattern': '(^a|(?-m:^b))',
		'expected': '(^a|(?:^b))'
	},
	{
		'pattern': '(^a|(?-m:^b))',
		'flags': 'm',
		'expected': '((?:^|(?<=[\\n\\r\\u2028\\u2029]))a|(?:^b))',
		'expectedFlags': ''
	},
	// -s
	{
		'pattern': '(.(?-s:.))',
		'expected': '(.(?:.))'
	},
	{
		'pattern': '(.(?-s:.))',
		'flags': 's',
		'expected': '([^](?:.))',
		'expectedFlags': ''
	},
	{
		'pattern': '(.(?-s:.))',
		'flags': 's',
		'options': { dotAllFlag: 'transform', modifiers: 'transform' },
		'expected': '([^](?:.))',
		'expectedFlags': ''
	},
	{
		'pattern': '(.(?-s:.))',
		'flags': 'su',
		'options': { dotAllFlag: 'transform', modifiers: 'transform' },
		'expected': '([^](?:.))',
		'expectedFlags': 'u'
	},
	{
		'pattern': '(.(?-s:.))',
		'flags': 'su',
		'options': { dotAllFlag: 'transform', modifiers: 'transform', unicodeFlag: 'transform' },
		'expected': '((?:[\\0-\\uD7FF\\uE000-\\uFFFF]|[\\uD800-\\uDBFF][\\uDC00-\\uDFFF]|[\\uD800-\\uDBFF](?![\\uDC00-\\uDFFF])|(?:[^\\uD800-\\uDBFF]|^)[\\uDC00-\\uDFFF])(?:(?:[\\0-\\t\\x0B\\f\\x0E-\\u2027\\u202A-\\uD7FF\\uE000-\\uFFFF]|[\\uD800-\\uDBFF][\\uDC00-\\uDFFF]|[\\uD800-\\uDBFF](?![\\uDC00-\\uDFFF])|(?:[^\\uD800-\\uDBFF]|^)[\\uDC00-\\uDFFF])))',
		'expectedFlags': '',
		'matches': ['\na'],
		'nonMatches': ['a\n']
	},
	// +ims
	{
		'pattern': '(?ims:^[a-z])',
		'flags': '',
		'expected': '(?:(?:^|(?<=[\\n\\r\\u2028\\u2029]))[A-Za-z])',
		'expectedFlags': '',
	},
	{
		'pattern': '(?ims:^[a-z])',
		'flags': '',
		'expected': '(?ims:^[a-z])',
		'expectedFlags': '',
		'options': { 'modifiers': false }
	},
	// -ims
	{
		'pattern': '(?-ims:^[a-z].)(^[a-z].)',
		'flags': 'ims',
		'expected': '(?:^[a-z].)((?:^|(?<=[\\n\\r\\u2028\\u2029]))[A-Za-z][^])',
		'expectedFlags': '',
	},
	{
		'pattern': '(?-ims:^[a-z].)(^[a-z].)',
		'expected': '(?:^[a-z].)(^[a-z].)',
		'expectedFlags': '',
	},
	{
		'pattern': '(?-ims:^[a-z].)(^[a-z].)',
		'expected': '(?-ims:^[a-z].)(^[a-z].)',
		'expectedFlags': '',
		'options': { 'modifiers': false }
	},
	// `\w`, `\W`, `\b` and `\B` with `iu` also treat U+017F and U+212A as word
	// characters.
	{
		'pattern': '(?i:\\w)',
		'flags': 'u',
		'expected': '(?:[0-9A-Z_a-z\\u017F\\u212A])',
		'expectedFlags': 'u',
		'matches': ['a', 'A', '\u017F', '\u212A'],
		'nonMatches': ['!'],
	},
	// Node.js 6 doesn't support the `v` flag.
	!IS_NODE_6 && {
		'pattern': '(?i:\\w)',
		'flags': 'v',
		'expected': '(?:[0-9A-Z_a-z\\u017F\\u212A])',
		'expectedFlags': 'v',
		'matches': ['\u017F', '\u212A'],
	},
	{
		'pattern': '(?i:\\W)',
		'flags': 'u',
		'expected': '(?:[\\0-\\/:-@\\[-\\^`\\{-\\u017E\\u0180-\\u2129\\u212B-\\u{10FFFF}])',
		'expectedFlags': 'u',
		'matches': ['!'],
		'nonMatches': ['a', '\u017F', '\u212A'],
	},
	{
		'pattern': '(?i:[\\w])',
		'flags': 'u',
		'expected': '(?:[0-9A-Z_a-z\\u017F\\u212A])',
		'expectedFlags': 'u',
		'matches': ['\u017F', '\u212A'],
	},
	{
		'pattern': '(?i:[^\\W])',
		'flags': 'u',
		'expectedFlags': 'u',
		'matches': ['a', '\u017F', '\u212A'],
		'nonMatches': ['!'],
	},
	{
		// Known limitation: `\b` and `\B` would need lookbehinds to also treat
		// U+017F and U+212A as word characters, so they are left as is.
		'pattern': '(?i:\\b\\B)',
		'flags': 'u',
		'expected': '(?:\\b\\B)',
		'expectedFlags': 'u',
	},
	{
		// The `i` flag is removed, so `\w` outside of the group is rewritten too.
		'pattern': '^\\w(?-i:a)',
		'flags': 'iu',
		'expected': '^[0-9A-Z_a-z\\u017F\\u212A](?:a)',
		'expectedFlags': 'u',
		'matches': ['\u017Fa', '\u212Aa'],
		'nonMatches': ['\u017FA'],
	},
	{
		'pattern': '(?-i:\\w)',
		'flags': 'iu',
		'expected': '(?:\\w)',
		'expectedFlags': 'u',
		'nonMatches': ['\u017F', '\u212A'],
	},
	{
		'pattern': '(?-i:\\w)',
		'flags': 'iu',
		'options': { unicodeFlag: 'transform', modifiers: 'transform' },
		'expected': '(?:[0-9A-Z_a-z])',
		'expectedFlags': '',
		'nonMatches': ['\u017F', '\u212A'],
	},
	{
		'pattern': '(?-i:\\W)',
		'flags': 'iu',
		'options': { unicodeFlag: 'transform', modifiers: 'transform' },
		'expectedFlags': '',
		'matches': ['\u017F', '\u212A'],
		'nonMatches': ['a'],
	},
	{
		'pattern': '(?i:\\w)',
		'flags': 'u',
		'options': { unicodeFlag: 'transform', modifiers: 'transform' },
		'expected': '(?:[0-9A-Z_a-z\\u017F\\u212A])',
		'expectedFlags': '',
		'matches': ['\u017F', '\u212A'],
	},
	{
		// The `i` flag is kept, so nothing needs to change.
		'pattern': '(?i:\\w\\b)',
		'flags': 'iu',
		'expected': '(?:\\w\\b)',
		'expectedFlags': 'iu',
	},
	{
		'pattern': '(?i:\\d)',
		'flags': 'u',
		'expected': '(?:\\d)',
		'expectedFlags': 'u',
	},
	{
		// Classes are only rewritten when the meaning of `\w` or `\W` changes.
		'pattern': '(?i:[\\d\\s])',
		'flags': 'u',
		'expected': '(?:[\\d\\s])',
		'expectedFlags': 'u',
	},
	{
		'pattern': '(?i:[^\\w])',
		'expected': '(?:[^\\w])',
		'expectedFlags': '',
	},
].filter(Boolean);

exports.modifiersFixtures = modifiersFixtures;
