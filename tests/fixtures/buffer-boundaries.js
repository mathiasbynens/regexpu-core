const IS_NODE_6 = process.version.startsWith('v6.');

// https://tc39.es/proposal-regexp-buffer-boundaries/
// Unless specified otherwise, the fixtures use the `u` flag and the
// `{ bufferBoundaries: 'transform' }` options.
const bufferBoundariesFixtures = [
	// `\A`: start of input
	{
		'pattern': '\\Aa',
		'expected': '^a',
		'matches': ['a', 'ab'],
		'nonMatches': ['ba', '\na'],
	},
	!IS_NODE_6 && {
		'pattern': '\\Aa',
		'flags': 'um',
		'expected': '(?<![^])a',
		'expectedFlags': 'um',
		'matches': ['a', 'ab'],
		'nonMatches': ['ba', '\na', 'b\na'],
	},
	// `\z`: end of input
	{
		'pattern': 'a\\z',
		'expected': 'a$',
		'matches': ['a', 'ba'],
		'nonMatches': ['ab', 'a\n'],
	},
	{
		'pattern': 'a\\z',
		'flags': 'um',
		'expected': 'a(?![^])',
		'expectedFlags': 'um',
		'matches': ['a', 'ba'],
		'nonMatches': ['ab', 'a\n', 'a\nb'],
	},
	// `\Z`: end of input, optionally before a single trailing line terminator
	{
		'pattern': 'a\\Z',
		'expected': 'a(?=(?:\\r\\n|[\\n\\r\\u2028\\u2029])?$)',
		'matches': ['a', 'ba', 'a\n', 'a\r', 'a\r\n', 'a\u2028', 'a\u2029'],
		'nonMatches': ['ab', 'a\nb', 'a\n\n', 'a\r\r', 'a\n\r', 'a\r\n\n', 'a\u2028\u2028'],
	},
	{
		'pattern': 'a\\Z',
		'flags': 'um',
		'expected': 'a(?=(?:\\r\\n|[\\n\\r\\u2028\\u2029])?(?![^]))',
		'expectedFlags': 'um',
		'matches': ['a', 'ba', 'a\n', 'a\r', 'a\r\n', 'a\u2028', 'a\u2029'],
		'nonMatches': ['ab', 'a\nb', 'a\n\n', 'a\r\r', 'a\n\r', 'a\r\n\n', 'a\u2028\u2028'],
	},
	// `\Z` also matches between the <CR> and <LF> of a trailing <CR><LF>
	{
		'pattern': '\\r\\Z',
		'expected': '\\r(?=(?:\\r\\n|[\\n\\r\\u2028\\u2029])?$)',
		'matches': ['\r', '\r\n', 'a\r\n', '\r\r'],
		'nonMatches': ['\r\na', '\r\n\n', 'a\r\na'],
	},
	{
		'pattern': '\\r\\Z',
		'flags': 'um',
		'expected': '\\r(?=(?:\\r\\n|[\\n\\r\\u2028\\u2029])?(?![^]))',
		'expectedFlags': 'um',
		'matches': ['\r', '\r\n', 'a\r\n', '\r\r'],
		'nonMatches': ['\r\na', '\r\n\n', 'a\r\na'],
	},
	{
		'pattern': '\\r\\Z',
		'options': { bufferBoundaries: 'transform', unicodeFlag: 'transform' },
		'expected': '\\r(?=(?:\\r\\n|[\\n\\r\\u2028\\u2029])?$)',
		'expectedFlags': '',
		'matches': ['\r', '\r\n', 'a\r\n', '\r\r'],
		'nonMatches': ['\r\na', '\r\n\n', 'a\r\na'],
	},
	// `^` and `$` are left alone
	{
		'pattern': '^a$',
		'flags': 'um',
		'expected': '^a$',
		'expectedFlags': 'um',
	},
	// Inside lookarounds
	!IS_NODE_6 && {
		'pattern': '(?<=\\A)a(?=\\z)',
		'expected': '(?<=^)a(?=$)',
		'matches': ['a'],
		'nonMatches': ['ba', 'ab'],
	},
	// The `v` flag
	!IS_NODE_6 && {
		'pattern': '\\Aa\\z',
		'flags': 'v',
		'expected': '^a$',
		'expectedFlags': 'v',
		'matches': ['a'],
		'nonMatches': ['ab', 'ba'],
	},
	{
		'pattern': '\\Aa\\z',
		'flags': 'v',
		'options': { bufferBoundaries: 'transform', unicodeSetsFlag: 'transform' },
		'expected': '^a$',
		'expectedFlags': 'u',
		'matches': ['a'],
		'nonMatches': ['ab', 'ba'],
	},
	// Together with `unicodeFlag: 'transform'`
	{
		'pattern': '\\Aa\\z',
		'options': { bufferBoundaries: 'transform', unicodeFlag: 'transform' },
		'expected': '^a$',
		'expectedFlags': '',
		'matches': ['a'],
		'nonMatches': ['ab', 'ba'],
	},
	{
		'pattern': 'a\\Z',
		'flags': 'um',
		'options': { bufferBoundaries: 'transform', unicodeFlag: 'transform' },
		'expected': 'a(?=(?:\\r\\n|[\\n\\r\\u2028\\u2029])?(?![^]))',
		'expectedFlags': 'm',
		'matches': ['a', 'a\n', 'a\r\n'],
		'nonMatches': ['ab', 'a\n\n'],
	},
	// Inside a lookbehind, `\Z` still looks ahead
	!IS_NODE_6 && {
		'pattern': '(?<=a\\Z)[^]',
		'expected': '(?<=a(?=(?:\\r\\n|[\\n\\r\\u2028\\u2029])?$))[^]',
		'matches': ['a\n', 'a\r', 'a\u2028'],
		'nonMatches': ['a', 'ab', 'a\nb', 'a\n\n'],
	},
	// Together with modifiers
	// When the modifiers are transformed, the output has no `m` modifier, so
	// `^` and `$` are enough unless the output has the `m` flag.
	{
		'pattern': '(?m:\\Aa\\z)',
		'options': { bufferBoundaries: 'transform', modifiers: 'transform' },
		'expected': '(?:^a$)',
		'expectedFlags': 'u',
		'matches': ['a'],
		'nonMatches': ['ab', 'ba', '\na', 'a\n', 'b\na\nb'],
	},
	{
		'pattern': '(?m:a\\Z)',
		'options': { bufferBoundaries: 'transform', modifiers: 'transform' },
		'expected': '(?:a(?=(?:\\r\\n|[\\n\\r\\u2028\\u2029])?$))',
		'expectedFlags': 'u',
		'matches': ['a', 'a\n', 'a\r\n'],
		'nonMatches': ['ab', 'a\nb', 'a\n\n'],
	},
	{
		'pattern': '(?m:a\\Z)',
		'options': { bufferBoundaries: 'transform', modifiers: false },
		'expected': '(?m:a(?=(?:\\r\\n|[\\n\\r\\u2028\\u2029])?(?![^])))',
		'expectedFlags': 'u',
	},
	{
		'pattern': '(?-m:a\\Z)',
		'flags': 'um',
		'options': { bufferBoundaries: 'transform', modifiers: 'transform' },
		'expected': '(?:a(?=(?:\\r\\n|[\\n\\r\\u2028\\u2029])?$))',
		'expectedFlags': 'u',
		'matches': ['a', 'a\n', 'a\r\n'],
		'nonMatches': ['ab', 'a\nb', 'a\n\n'],
	},
	{
		'pattern': '(?-m:a\\Z)',
		'flags': 'um',
		'options': { bufferBoundaries: 'transform', modifiers: false },
		'expected': '(?-m:a(?=(?:\\r\\n|[\\n\\r\\u2028\\u2029])?$))',
		'expectedFlags': 'um',
	},
	// The `m` flag is still in the output, with and without an `m` modifier
	{
		'pattern': '(?m:\\Aa\\z)',
		'flags': 'um',
		'options': { bufferBoundaries: 'transform', modifiers: 'transform' },
		'expected': '(?:(?<![^])a(?![^]))',
		'expectedFlags': 'um',
	},
	{
		'pattern': '\\Aa\\z',
		'flags': 'um',
		'options': { bufferBoundaries: 'transform', modifiers: 'transform' },
		'expected': '(?<![^])a(?![^])',
		'expectedFlags': 'um',
	},
	// Outside of a modifier group, when another group disables `m`: the `m`
	// flag is removed from the output, so `^` and `$` are enough.
	{
		'pattern': '\\Aa(?-m:b)\\z',
		'flags': 'um',
		'options': { bufferBoundaries: 'transform', modifiers: 'transform' },
		'expected': '^a(?:b)$',
		'expectedFlags': 'u',
		'matches': ['ab'],
		'nonMatches': ['\nab', 'ab\n', 'c\nab\nc'],
	},
	{
		'pattern': '\\Aa(?-m:b)\\Z',
		'flags': 'um',
		'options': { bufferBoundaries: 'transform', modifiers: 'transform' },
		'expected': '^a(?:b)(?=(?:\\r\\n|[\\n\\r\\u2028\\u2029])?$)',
		'expectedFlags': 'u',
		'matches': ['ab', 'ab\n', 'ab\r\n'],
		'nonMatches': ['\nab', 'ab\n\n', 'c\nab\nc'],
	},
	{
		'pattern': '\\Aa(?-m:b)\\z',
		'flags': 'um',
		'options': { bufferBoundaries: 'transform', modifiers: false },
		'expected': '(?<![^])a(?-m:b)(?![^])',
		'expectedFlags': 'um',
	},
	// Next to a transformed multiline `^` and `$`
	!IS_NODE_6 && {
		'pattern': '(?m:^a$)\\n\\Ab\\z',
		'options': { bufferBoundaries: 'transform', modifiers: 'transform' },
		'expected': '(?:(?:^|(?<=[\\n\\r\\u2028\\u2029]))a(?:$|(?=[\\n\\r\\u2028\\u2029])))\\n^b$',
		'expectedFlags': 'u',
		'nonMatches': ['a\nb', 'b'],
	},
	!IS_NODE_6 && {
		'pattern': '(?m:^a\\z)',
		'options': { bufferBoundaries: 'transform', modifiers: 'transform' },
		'expected': '(?:(?:^|(?<=[\\n\\r\\u2028\\u2029]))a$)',
		'expectedFlags': 'u',
		'matches': ['a', 'b\na'],
		'nonMatches': ['a\n', 'a\nb'],
	},
	// `bufferBoundaries: 'parse'` together with `modifiers: 'transform'`
	{
		'pattern': '(?m:\\Aa\\z)',
		'options': { bufferBoundaries: 'parse', modifiers: 'transform' },
		'expected': '(?:\\Aa\\z)',
		'expectedFlags': 'u',
	},
	{
		'pattern': '(?m:^\\Aa\\Z$)',
		'options': { bufferBoundaries: 'parse', modifiers: 'transform' },
		'expected': '(?:(?:^|(?<=[\\n\\r\\u2028\\u2029]))\\Aa\\Z(?:$|(?=[\\n\\r\\u2028\\u2029])))',
		'expectedFlags': 'u',
	},
	{
		'pattern': '(?-m:\\Aa)\\z',
		'flags': 'um',
		'options': { bufferBoundaries: 'parse', modifiers: 'transform' },
		'expected': '(?:\\Aa)\\z',
		'expectedFlags': 'u',
	},
	{
		'pattern': '(?m:\\Aa\\z)',
		'options': { bufferBoundaries: 'transform', modifiers: false },
		'expected': '(?m:(?<![^])a(?![^]))',
		'expectedFlags': 'u',
	},
	{
		'pattern': '(?-m:\\Aa\\z)',
		'flags': 'um',
		'options': { bufferBoundaries: 'transform', modifiers: 'transform' },
		'expected': '(?:^a$)',
		'expectedFlags': 'u',
	},
	{
		'pattern': '(?-m:\\Aa\\z)',
		'flags': 'um',
		'options': { bufferBoundaries: 'transform', modifiers: false },
		'expected': '(?-m:^a$)',
		'expectedFlags': 'um',
	},
	// `bufferBoundaries: 'parse'` leaves the assertions as-is
	{
		'pattern': '\\Aa\\z',
		'options': { bufferBoundaries: 'parse' },
		'expected': '\\Aa\\z',
		'expectedFlags': 'u',
	},
	{
		'pattern': 'a\\Z',
		'flags': 'um',
		'options': { bufferBoundaries: 'parse' },
		'expected': 'a\\Z',
		'expectedFlags': 'um',
	},
	{
		'pattern': '\\Aa\\z',
		'flags': 'v',
		'options': { bufferBoundaries: 'parse', unicodeSetsFlag: 'transform' },
		'expected': '\\Aa\\z',
		'expectedFlags': 'u',
	},
	// ... unless the `u` flag is transformed away, in which case `\A` would
	// become an identity escape for `A`.
	{
		'pattern': '\\Aa\\z',
		'options': { bufferBoundaries: 'parse', unicodeFlag: 'transform' },
		'expected': '^a$',
		'expectedFlags': '',
		'matches': ['a'],
		'nonMatches': ['ab', 'ba'],
	},
	// Without the `u` or `v` flag they are identity escapes (Annex B)
	{
		'pattern': '\\Aa\\z\\Z',
		'flags': '',
		'expected': 'AazZ',
		'expectedFlags': '',
		'matches': ['AazZ'],
		'nonMatches': ['a'],
	},
	{
		'pattern': '\\Aa\\z\\Z',
		'flags': '',
		'options': { bufferBoundaries: 'parse' },
		'expected': 'AazZ',
		'matches': ['AazZ'],
		'nonMatches': ['a'],
	},
	// Disabled by default
	{
		'pattern': '\\Aa',
		'options': {},
		'throws': SyntaxError,
	},
	{
		'pattern': 'a\\z',
		'options': { bufferBoundaries: false },
		'throws': SyntaxError,
	},
	// Not allowed inside character classes, and not quantifiable
	{
		'pattern': '[\\A]',
		'throws': SyntaxError,
	},
	{
		'pattern': '[\\z]',
		'flags': 'v',
		'throws': SyntaxError,
	},
	{
		'pattern': '[\\q{\\A}]',
		'flags': 'v',
		'throws': SyntaxError,
	},
	{
		'pattern': '[a--\\Z]',
		'flags': 'v',
		'throws': SyntaxError,
	},
	{
		'pattern': '\\z*',
		'throws': SyntaxError,
	},
	{
		'pattern': '\\Z?',
		'throws': SyntaxError,
	},
	// Invalid option values
	{
		'pattern': 'a',
		'options': { bufferBoundaries: 'foo' },
		'throws': /\.bufferBoundaries must be false \(default\), 'parse' or 'transform'\./,
	},
].filter(Boolean);

exports.bufferBoundariesFixtures = bufferBoundariesFixtures;
