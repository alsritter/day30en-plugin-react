// Configuration constants

export const HIGHLIGHT_CLASS_PREFIX = "day30en-highlight";
export const WORD_CACHE_KEY = "vocabularyWordsCache";
export const CACHE_TIMESTAMP_KEY = "vocabularyCacheTimestamp";
export const WORD_BOUNDARY = "\\b";
export const CACHE_DURATION = 1000 * 60 * 60 * 12; // 12 hours

// Text-related tags that should be highlighted
// Only process text in these tags to avoid interfering with interactive elements
export const TEXT_TAGS_WHITELIST = new Set([
  // Main content tags
  "p",
  "article",
  "section",
  "div",
  "span",
  "main",

  // Headings
  "h1",
  "h2",
  "h3",
  "h4",
  "h5",
  "h6",

  // Lists
  "li",
  "ul",
  "ol",
  "dl",
  "dd",
  "dt",

  // Text formatting
  "strong",
  "em",
  "b",
  "i",
  "mark",
  "small",
  "del",
  "ins",
  "sub",
  "sup",

  // Quotes and code
  "blockquote",
  "q",
  "pre",
  "code",

  // Table cells (for content in tables)
  "td",
  "th",

  // Captions
  "figcaption",
  "caption",

  // Other text containers
  "aside",
  "details",
  "summary"
])
