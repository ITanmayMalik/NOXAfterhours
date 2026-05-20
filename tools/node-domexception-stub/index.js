// Native globalThis.DOMException proxy to get rid of npm deprecation warnings
module.exports = globalThis.DOMException || Error;
