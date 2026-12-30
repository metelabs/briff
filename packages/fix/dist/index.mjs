import { createRequire as __createRequire } from 'node:module';
const require = __createRequire(import.meta.url);
var __create = Object.create;
var __defProp = Object.defineProperty;
var __getOwnPropDesc = Object.getOwnPropertyDescriptor;
var __getOwnPropNames = Object.getOwnPropertyNames;
var __getProtoOf = Object.getPrototypeOf;
var __hasOwnProp = Object.prototype.hasOwnProperty;
var __commonJS = (cb, mod) => function __require() {
  try {
    return mod || (0, cb[__getOwnPropNames(cb)[0]])((mod = { exports: {} }).exports, mod), mod.exports;
  } catch (e) {
    throw mod = 0, e;
  }
};
var __copyProps = (to, from, except, desc) => {
  if (from && typeof from === "object" || typeof from === "function") {
    for (let key of __getOwnPropNames(from))
      if (!__hasOwnProp.call(to, key) && key !== except)
        __defProp(to, key, { get: () => from[key], enumerable: !(desc = __getOwnPropDesc(from, key)) || desc.enumerable });
  }
  return to;
};
var __toESM = (mod, isNodeMode, target) => (target = mod != null ? __create(__getProtoOf(mod)) : {}, __copyProps(
  // If the importer is in node compatibility mode or this is not an ESM
  // file that has been converted to a CommonJS file using a Babel-
  // compatible transform (i.e. "__esModule" has not been set), then set
  // "default" to the CommonJS "module.exports" for node compatibility.
  isNodeMode || !mod || !mod.__esModule ? __defProp(target, "default", { value: mod, enumerable: true }) : target,
  mod
));

// node_modules/semver/internal/constants.js
var require_constants = __commonJS({
  "node_modules/semver/internal/constants.js"(exports, module) {
    "use strict";
    var SEMVER_SPEC_VERSION = "2.0.0";
    var MAX_LENGTH = 256;
    var MAX_SAFE_INTEGER = Number.MAX_SAFE_INTEGER || /* istanbul ignore next */
    9007199254740991;
    var MAX_SAFE_COMPONENT_LENGTH = 16;
    var MAX_SAFE_BUILD_LENGTH = MAX_LENGTH - 6;
    var WHITESPACE_CHARACTERS = [
      "	",
      "\n",
      "\v",
      "\f",
      "\r",
      " ",
      "\xA0",
      "\u1680",
      "\u2000",
      "\u2001",
      "\u2002",
      "\u2003",
      "\u2004",
      "\u2005",
      "\u2006",
      "\u2007",
      "\u2008",
      "\u2009",
      "\u200A",
      "\u2028",
      "\u2029",
      "\u202F",
      "\u205F",
      "\u3000",
      "\uFEFF"
    ];
    var RELEASE_TYPES = [
      "major",
      "premajor",
      "minor",
      "preminor",
      "patch",
      "prepatch",
      "prerelease"
    ];
    module.exports = {
      MAX_LENGTH,
      MAX_SAFE_COMPONENT_LENGTH,
      MAX_SAFE_BUILD_LENGTH,
      MAX_SAFE_INTEGER,
      WHITESPACE_CHARACTERS,
      RELEASE_TYPES,
      SEMVER_SPEC_VERSION,
      FLAG_INCLUDE_PRERELEASE: 1,
      FLAG_LOOSE: 2
    };
  }
});

// node_modules/semver/internal/debug.js
var require_debug = __commonJS({
  "node_modules/semver/internal/debug.js"(exports, module) {
    "use strict";
    var debug = typeof process === "object" && process.env && process.env.NODE_DEBUG && /\bsemver\b/i.test(process.env.NODE_DEBUG) ? (...args) => console.error("SEMVER", ...args) : () => {
    };
    module.exports = debug;
  }
});

// node_modules/semver/internal/re.js
var require_re = __commonJS({
  "node_modules/semver/internal/re.js"(exports, module) {
    "use strict";
    var {
      MAX_SAFE_COMPONENT_LENGTH,
      MAX_SAFE_BUILD_LENGTH,
      MAX_LENGTH
    } = require_constants();
    var debug = require_debug();
    exports = module.exports = {};
    var re = exports.re = [];
    var safeRe = exports.safeRe = [];
    var src = exports.src = [];
    var safeSrc = exports.safeSrc = [];
    var t = exports.t = {};
    var R = 0;
    var LETTERDASHNUMBER = "[a-zA-Z0-9-]";
    var safeRegexReplacements = [
      ["\\s", 1],
      ["\\d", MAX_LENGTH],
      [LETTERDASHNUMBER, MAX_SAFE_BUILD_LENGTH]
    ];
    var makeSafeRegex = (value) => {
      for (const [token, max] of safeRegexReplacements) {
        value = value.split(`${token}*`).join(`${token}{0,${max}}`).split(`${token}+`).join(`${token}{1,${max}}`);
      }
      return value;
    };
    var createToken = (name, value, isGlobal) => {
      const safe = makeSafeRegex(value);
      const index = R++;
      debug(name, index, value);
      t[name] = index;
      src[index] = value;
      safeSrc[index] = safe;
      re[index] = new RegExp(value, isGlobal ? "g" : void 0);
      safeRe[index] = new RegExp(safe, isGlobal ? "g" : void 0);
    };
    createToken("NUMERICIDENTIFIER", "0|[1-9]\\d*");
    createToken("NUMERICIDENTIFIERLOOSE", "\\d+");
    createToken("NONNUMERICIDENTIFIER", `\\d*[a-zA-Z-]${LETTERDASHNUMBER}*`);
    createToken("MAINVERSION", `(${src[t.NUMERICIDENTIFIER]})\\.(${src[t.NUMERICIDENTIFIER]})\\.(${src[t.NUMERICIDENTIFIER]})`);
    createToken("MAINVERSIONLOOSE", `(${src[t.NUMERICIDENTIFIERLOOSE]})\\.(${src[t.NUMERICIDENTIFIERLOOSE]})\\.(${src[t.NUMERICIDENTIFIERLOOSE]})`);
    createToken("PRERELEASEIDENTIFIER", `(?:${src[t.NONNUMERICIDENTIFIER]}|${src[t.NUMERICIDENTIFIER]})`);
    createToken("PRERELEASEIDENTIFIERLOOSE", `(?:${src[t.NONNUMERICIDENTIFIER]}|${src[t.NUMERICIDENTIFIERLOOSE]})`);
    createToken("PRERELEASE", `(?:-(${src[t.PRERELEASEIDENTIFIER]}(?:\\.${src[t.PRERELEASEIDENTIFIER]})*))`);
    createToken("PRERELEASELOOSE", `(?:-?(${src[t.PRERELEASEIDENTIFIERLOOSE]}(?:\\.${src[t.PRERELEASEIDENTIFIERLOOSE]})*))`);
    createToken("BUILDIDENTIFIER", `${LETTERDASHNUMBER}+`);
    createToken("BUILD", `(?:\\+(${src[t.BUILDIDENTIFIER]}(?:\\.${src[t.BUILDIDENTIFIER]})*))`);
    createToken("FULLPLAIN", `v?${src[t.MAINVERSION]}${src[t.PRERELEASE]}?${src[t.BUILD]}?`);
    createToken("FULL", `^${src[t.FULLPLAIN]}$`);
    createToken("LOOSEPLAIN", `[v=\\s]*${src[t.MAINVERSIONLOOSE]}${src[t.PRERELEASELOOSE]}?${src[t.BUILD]}?`);
    createToken("LOOSE", `^${src[t.LOOSEPLAIN]}$`);
    createToken("GTLT", "((?:<|>)?=?)");
    createToken("XRANGEIDENTIFIERLOOSE", `${src[t.NUMERICIDENTIFIERLOOSE]}|x|X|\\*`);
    createToken("XRANGEIDENTIFIER", `${src[t.NUMERICIDENTIFIER]}|x|X|\\*`);
    createToken("XRANGEPLAIN", `[v=\\s]*(${src[t.XRANGEIDENTIFIER]})(?:\\.(${src[t.XRANGEIDENTIFIER]})(?:\\.(${src[t.XRANGEIDENTIFIER]})(?:${src[t.PRERELEASE]})?${src[t.BUILD]}?)?)?`);
    createToken("XRANGEPLAINLOOSE", `[v=\\s]*(${src[t.XRANGEIDENTIFIERLOOSE]})(?:\\.(${src[t.XRANGEIDENTIFIERLOOSE]})(?:\\.(${src[t.XRANGEIDENTIFIERLOOSE]})(?:${src[t.PRERELEASELOOSE]})?${src[t.BUILD]}?)?)?`);
    createToken("XRANGE", `^${src[t.GTLT]}\\s*${src[t.XRANGEPLAIN]}$`);
    createToken("XRANGELOOSE", `^${src[t.GTLT]}\\s*${src[t.XRANGEPLAINLOOSE]}$`);
    createToken("COERCEPLAIN", `${"(^|[^\\d])(\\d{1,"}${MAX_SAFE_COMPONENT_LENGTH}})(?:\\.(\\d{1,${MAX_SAFE_COMPONENT_LENGTH}}))?(?:\\.(\\d{1,${MAX_SAFE_COMPONENT_LENGTH}}))?`);
    createToken("COERCE", `${src[t.COERCEPLAIN]}(?:$|[^\\d])`);
    createToken("COERCEFULL", src[t.COERCEPLAIN] + `(?:${src[t.PRERELEASE]})?(?:${src[t.BUILD]})?(?:$|[^\\d])`);
    createToken("COERCERTL", src[t.COERCE], true);
    createToken("COERCERTLFULL", src[t.COERCEFULL], true);
    createToken("LONETILDE", "(?:~>?)");
    createToken("TILDETRIM", `(\\s*)${src[t.LONETILDE]}\\s+`, true);
    exports.tildeTrimReplace = "$1~";
    createToken("TILDE", `^${src[t.LONETILDE]}${src[t.XRANGEPLAIN]}$`);
    createToken("TILDELOOSE", `^${src[t.LONETILDE]}${src[t.XRANGEPLAINLOOSE]}$`);
    createToken("LONECARET", "(?:\\^)");
    createToken("CARETTRIM", `(\\s*)${src[t.LONECARET]}\\s+`, true);
    exports.caretTrimReplace = "$1^";
    createToken("CARET", `^${src[t.LONECARET]}${src[t.XRANGEPLAIN]}$`);
    createToken("CARETLOOSE", `^${src[t.LONECARET]}${src[t.XRANGEPLAINLOOSE]}$`);
    createToken("COMPARATORLOOSE", `^${src[t.GTLT]}\\s*(${src[t.LOOSEPLAIN]})$|^$`);
    createToken("COMPARATOR", `^${src[t.GTLT]}\\s*(${src[t.FULLPLAIN]})$|^$`);
    createToken("COMPARATORTRIM", `(\\s*)${src[t.GTLT]}\\s*(${src[t.LOOSEPLAIN]}|${src[t.XRANGEPLAIN]})`, true);
    exports.comparatorTrimReplace = "$1$2$3";
    createToken("HYPHENRANGE", `^\\s*(${src[t.XRANGEPLAIN]})\\s+-\\s+(${src[t.XRANGEPLAIN]})\\s*$`);
    createToken("HYPHENRANGELOOSE", `^\\s*(${src[t.XRANGEPLAINLOOSE]})\\s+-\\s+(${src[t.XRANGEPLAINLOOSE]})\\s*$`);
    createToken("STAR", "(<|>)?=?\\s*\\*");
    createToken("GTE0", "^\\s*>=\\s*0\\.0\\.0\\s*$");
    createToken("GTE0PRE", "^\\s*>=\\s*0\\.0\\.0-0\\s*$");
  }
});

// node_modules/semver/internal/parse-options.js
var require_parse_options = __commonJS({
  "node_modules/semver/internal/parse-options.js"(exports, module) {
    "use strict";
    var looseOption = Object.freeze({ loose: true });
    var emptyOpts = Object.freeze({});
    var parseOptions = (options) => {
      if (!options) {
        return emptyOpts;
      }
      if (typeof options !== "object") {
        return looseOption;
      }
      return options;
    };
    module.exports = parseOptions;
  }
});

// node_modules/semver/internal/identifiers.js
var require_identifiers = __commonJS({
  "node_modules/semver/internal/identifiers.js"(exports, module) {
    "use strict";
    var numeric = /^[0-9]+$/;
    var compareIdentifiers = (a, b) => {
      if (typeof a === "number" && typeof b === "number") {
        return a === b ? 0 : a < b ? -1 : 1;
      }
      const anum = numeric.test(a);
      const bnum = numeric.test(b);
      if (anum && bnum) {
        a = +a;
        b = +b;
      }
      return a === b ? 0 : anum && !bnum ? -1 : bnum && !anum ? 1 : a < b ? -1 : 1;
    };
    var rcompareIdentifiers = (a, b) => compareIdentifiers(b, a);
    module.exports = {
      compareIdentifiers,
      rcompareIdentifiers
    };
  }
});

// node_modules/semver/classes/semver.js
var require_semver = __commonJS({
  "node_modules/semver/classes/semver.js"(exports, module) {
    "use strict";
    var debug = require_debug();
    var { MAX_LENGTH, MAX_SAFE_INTEGER } = require_constants();
    var { safeRe: re, t } = require_re();
    var parseOptions = require_parse_options();
    var { compareIdentifiers } = require_identifiers();
    var isPrereleaseIdentifier = (prerelease, identifier) => {
      const identifiers = identifier.split(".");
      if (identifiers.length > prerelease.length) {
        return false;
      }
      for (let i = 0; i < identifiers.length; i++) {
        if (compareIdentifiers(prerelease[i], identifiers[i]) !== 0) {
          return false;
        }
      }
      return true;
    };
    var SemVer = class _SemVer {
      constructor(version2, options) {
        options = parseOptions(options);
        if (version2 instanceof _SemVer) {
          if (version2.loose === !!options.loose && version2.includePrerelease === !!options.includePrerelease) {
            return version2;
          } else {
            version2 = version2.version;
          }
        } else if (typeof version2 !== "string") {
          throw new TypeError(`Invalid version. Must be a string. Got type "${typeof version2}".`);
        }
        if (version2.length > MAX_LENGTH) {
          throw new TypeError(
            `version is longer than ${MAX_LENGTH} characters`
          );
        }
        debug("SemVer", version2, options);
        this.options = options;
        this.loose = !!options.loose;
        this.includePrerelease = !!options.includePrerelease;
        const m = version2.trim().match(options.loose ? re[t.LOOSE] : re[t.FULL]);
        if (!m) {
          throw new TypeError(`Invalid Version: ${version2}`);
        }
        this.raw = version2;
        this.major = +m[1];
        this.minor = +m[2];
        this.patch = +m[3];
        if (this.major > MAX_SAFE_INTEGER || this.major < 0) {
          throw new TypeError("Invalid major version");
        }
        if (this.minor > MAX_SAFE_INTEGER || this.minor < 0) {
          throw new TypeError("Invalid minor version");
        }
        if (this.patch > MAX_SAFE_INTEGER || this.patch < 0) {
          throw new TypeError("Invalid patch version");
        }
        if (!m[4]) {
          this.prerelease = [];
        } else {
          this.prerelease = m[4].split(".").map((id) => {
            if (/^[0-9]+$/.test(id)) {
              const num = +id;
              if (num >= 0 && num < MAX_SAFE_INTEGER) {
                return num;
              }
            }
            return id;
          });
        }
        this.build = m[5] ? m[5].split(".") : [];
        this.format();
      }
      format() {
        this.version = `${this.major}.${this.minor}.${this.patch}`;
        if (this.prerelease.length) {
          this.version += `-${this.prerelease.join(".")}`;
        }
        return this.version;
      }
      toString() {
        return this.version;
      }
      compare(other) {
        debug("SemVer.compare", this.version, this.options, other);
        if (!(other instanceof _SemVer)) {
          if (typeof other === "string" && other === this.version) {
            return 0;
          }
          other = new _SemVer(other, this.options);
        }
        if (other.version === this.version) {
          return 0;
        }
        return this.compareMain(other) || this.comparePre(other);
      }
      compareMain(other) {
        if (!(other instanceof _SemVer)) {
          other = new _SemVer(other, this.options);
        }
        if (this.major < other.major) {
          return -1;
        }
        if (this.major > other.major) {
          return 1;
        }
        if (this.minor < other.minor) {
          return -1;
        }
        if (this.minor > other.minor) {
          return 1;
        }
        if (this.patch < other.patch) {
          return -1;
        }
        if (this.patch > other.patch) {
          return 1;
        }
        return 0;
      }
      comparePre(other) {
        if (!(other instanceof _SemVer)) {
          other = new _SemVer(other, this.options);
        }
        if (this.prerelease.length && !other.prerelease.length) {
          return -1;
        } else if (!this.prerelease.length && other.prerelease.length) {
          return 1;
        } else if (!this.prerelease.length && !other.prerelease.length) {
          return 0;
        }
        let i = 0;
        do {
          const a = this.prerelease[i];
          const b = other.prerelease[i];
          debug("prerelease compare", i, a, b);
          if (a === void 0 && b === void 0) {
            return 0;
          } else if (b === void 0) {
            return 1;
          } else if (a === void 0) {
            return -1;
          } else if (a === b) {
            continue;
          } else {
            return compareIdentifiers(a, b);
          }
        } while (++i);
      }
      compareBuild(other) {
        if (!(other instanceof _SemVer)) {
          other = new _SemVer(other, this.options);
        }
        let i = 0;
        do {
          const a = this.build[i];
          const b = other.build[i];
          debug("build compare", i, a, b);
          if (a === void 0 && b === void 0) {
            return 0;
          } else if (b === void 0) {
            return 1;
          } else if (a === void 0) {
            return -1;
          } else if (a === b) {
            continue;
          } else {
            return compareIdentifiers(a, b);
          }
        } while (++i);
      }
      // preminor will bump the version up to the next minor release, and immediately
      // down to pre-release. premajor and prepatch work the same way.
      inc(release, identifier, identifierBase) {
        if (release.startsWith("pre")) {
          if (!identifier && identifierBase === false) {
            throw new Error("invalid increment argument: identifier is empty");
          }
          if (identifier) {
            const match = `-${identifier}`.match(this.options.loose ? re[t.PRERELEASELOOSE] : re[t.PRERELEASE]);
            if (!match || match[1] !== identifier) {
              throw new Error(`invalid identifier: ${identifier}`);
            }
          }
        }
        switch (release) {
          case "premajor":
            this.prerelease.length = 0;
            this.patch = 0;
            this.minor = 0;
            this.major++;
            this.inc("pre", identifier, identifierBase);
            break;
          case "preminor":
            this.prerelease.length = 0;
            this.patch = 0;
            this.minor++;
            this.inc("pre", identifier, identifierBase);
            break;
          case "prepatch":
            this.prerelease.length = 0;
            this.inc("patch", identifier, identifierBase);
            this.inc("pre", identifier, identifierBase);
            break;
          // If the input is a non-prerelease version, this acts the same as
          // prepatch.
          case "prerelease":
            if (this.prerelease.length === 0) {
              this.inc("patch", identifier, identifierBase);
            }
            this.inc("pre", identifier, identifierBase);
            break;
          case "release":
            if (this.prerelease.length === 0) {
              throw new Error(`version ${this.raw} is not a prerelease`);
            }
            this.prerelease.length = 0;
            break;
          case "major":
            if (this.minor !== 0 || this.patch !== 0 || this.prerelease.length === 0) {
              this.major++;
            }
            this.minor = 0;
            this.patch = 0;
            this.prerelease = [];
            break;
          case "minor":
            if (this.patch !== 0 || this.prerelease.length === 0) {
              this.minor++;
            }
            this.patch = 0;
            this.prerelease = [];
            break;
          case "patch":
            if (this.prerelease.length === 0) {
              this.patch++;
            }
            this.prerelease = [];
            break;
          // This probably shouldn't be used publicly.
          // 1.0.0 'pre' would become 1.0.0-0 which is the wrong direction.
          case "pre": {
            const base = Number(identifierBase) ? 1 : 0;
            if (this.prerelease.length === 0) {
              this.prerelease = [base];
            } else {
              let i = this.prerelease.length;
              while (--i >= 0) {
                if (typeof this.prerelease[i] === "number") {
                  this.prerelease[i]++;
                  i = -2;
                }
              }
              if (i === -1) {
                if (identifier === this.prerelease.join(".") && identifierBase === false) {
                  throw new Error("invalid increment argument: identifier already exists");
                }
                this.prerelease.push(base);
              }
            }
            if (identifier) {
              let prerelease = [identifier, base];
              if (identifierBase === false) {
                prerelease = [identifier];
              }
              if (isPrereleaseIdentifier(this.prerelease, identifier)) {
                const prereleaseBase = this.prerelease[identifier.split(".").length];
                if (isNaN(prereleaseBase)) {
                  this.prerelease = prerelease;
                }
              } else {
                this.prerelease = prerelease;
              }
            }
            break;
          }
          default:
            throw new Error(`invalid increment argument: ${release}`);
        }
        this.raw = this.format();
        if (this.build.length) {
          this.raw += `+${this.build.join(".")}`;
        }
        return this;
      }
    };
    module.exports = SemVer;
  }
});

// node_modules/semver/functions/parse.js
var require_parse = __commonJS({
  "node_modules/semver/functions/parse.js"(exports, module) {
    "use strict";
    var SemVer = require_semver();
    var parse = (version2, options, throwErrors = false) => {
      if (version2 instanceof SemVer) {
        return version2;
      }
      try {
        return new SemVer(version2, options);
      } catch (er) {
        if (!throwErrors) {
          return null;
        }
        throw er;
      }
    };
    module.exports = parse;
  }
});

// node_modules/semver/functions/valid.js
var require_valid = __commonJS({
  "node_modules/semver/functions/valid.js"(exports, module) {
    "use strict";
    var parse = require_parse();
    var valid = (version2, options) => {
      const v = parse(version2, options);
      return v ? v.version : null;
    };
    module.exports = valid;
  }
});

// node_modules/semver/functions/clean.js
var require_clean = __commonJS({
  "node_modules/semver/functions/clean.js"(exports, module) {
    "use strict";
    var parse = require_parse();
    var clean = (version2, options) => {
      const s = parse(version2.trim().replace(/^[=v]+/, ""), options);
      return s ? s.version : null;
    };
    module.exports = clean;
  }
});

// node_modules/semver/functions/inc.js
var require_inc = __commonJS({
  "node_modules/semver/functions/inc.js"(exports, module) {
    "use strict";
    var SemVer = require_semver();
    var inc = (version2, release, options, identifier, identifierBase) => {
      if (typeof options === "string") {
        identifierBase = identifier;
        identifier = options;
        options = void 0;
      }
      try {
        return new SemVer(
          version2 instanceof SemVer ? version2.version : version2,
          options
        ).inc(release, identifier, identifierBase).version;
      } catch (er) {
        return null;
      }
    };
    module.exports = inc;
  }
});

// node_modules/semver/functions/diff.js
var require_diff = __commonJS({
  "node_modules/semver/functions/diff.js"(exports, module) {
    "use strict";
    var parse = require_parse();
    var diff = (version1, version2) => {
      const v1 = parse(version1, null, true);
      const v2 = parse(version2, null, true);
      const comparison = v1.compare(v2);
      if (comparison === 0) {
        return null;
      }
      const v1Higher = comparison > 0;
      const highVersion = v1Higher ? v1 : v2;
      const lowVersion = v1Higher ? v2 : v1;
      const highHasPre = !!highVersion.prerelease.length;
      const lowHasPre = !!lowVersion.prerelease.length;
      if (lowHasPre && !highHasPre) {
        if (!lowVersion.patch && !lowVersion.minor) {
          return "major";
        }
        if (lowVersion.compareMain(highVersion) === 0) {
          if (lowVersion.minor && !lowVersion.patch) {
            return "minor";
          }
          return "patch";
        }
      }
      const prefix = highHasPre ? "pre" : "";
      if (v1.major !== v2.major) {
        return prefix + "major";
      }
      if (v1.minor !== v2.minor) {
        return prefix + "minor";
      }
      if (v1.patch !== v2.patch) {
        return prefix + "patch";
      }
      return "prerelease";
    };
    module.exports = diff;
  }
});

// node_modules/semver/functions/major.js
var require_major = __commonJS({
  "node_modules/semver/functions/major.js"(exports, module) {
    "use strict";
    var SemVer = require_semver();
    var major = (a, loose) => new SemVer(a, loose).major;
    module.exports = major;
  }
});

// node_modules/semver/functions/minor.js
var require_minor = __commonJS({
  "node_modules/semver/functions/minor.js"(exports, module) {
    "use strict";
    var SemVer = require_semver();
    var minor = (a, loose) => new SemVer(a, loose).minor;
    module.exports = minor;
  }
});

// node_modules/semver/functions/patch.js
var require_patch = __commonJS({
  "node_modules/semver/functions/patch.js"(exports, module) {
    "use strict";
    var SemVer = require_semver();
    var patch = (a, loose) => new SemVer(a, loose).patch;
    module.exports = patch;
  }
});

// node_modules/semver/functions/prerelease.js
var require_prerelease = __commonJS({
  "node_modules/semver/functions/prerelease.js"(exports, module) {
    "use strict";
    var parse = require_parse();
    var prerelease = (version2, options) => {
      const parsed = parse(version2, options);
      return parsed && parsed.prerelease.length ? parsed.prerelease : null;
    };
    module.exports = prerelease;
  }
});

// node_modules/semver/functions/compare.js
var require_compare = __commonJS({
  "node_modules/semver/functions/compare.js"(exports, module) {
    "use strict";
    var SemVer = require_semver();
    var compare = (a, b, loose) => new SemVer(a, loose).compare(new SemVer(b, loose));
    module.exports = compare;
  }
});

// node_modules/semver/functions/rcompare.js
var require_rcompare = __commonJS({
  "node_modules/semver/functions/rcompare.js"(exports, module) {
    "use strict";
    var compare = require_compare();
    var rcompare = (a, b, loose) => compare(b, a, loose);
    module.exports = rcompare;
  }
});

// node_modules/semver/functions/compare-loose.js
var require_compare_loose = __commonJS({
  "node_modules/semver/functions/compare-loose.js"(exports, module) {
    "use strict";
    var compare = require_compare();
    var compareLoose = (a, b) => compare(a, b, true);
    module.exports = compareLoose;
  }
});

// node_modules/semver/functions/compare-build.js
var require_compare_build = __commonJS({
  "node_modules/semver/functions/compare-build.js"(exports, module) {
    "use strict";
    var SemVer = require_semver();
    var compareBuild = (a, b, loose) => {
      const versionA = new SemVer(a, loose);
      const versionB = new SemVer(b, loose);
      return versionA.compare(versionB) || versionA.compareBuild(versionB);
    };
    module.exports = compareBuild;
  }
});

// node_modules/semver/functions/sort.js
var require_sort = __commonJS({
  "node_modules/semver/functions/sort.js"(exports, module) {
    "use strict";
    var compareBuild = require_compare_build();
    var sort = (list2, loose) => list2.sort((a, b) => compareBuild(a, b, loose));
    module.exports = sort;
  }
});

// node_modules/semver/functions/rsort.js
var require_rsort = __commonJS({
  "node_modules/semver/functions/rsort.js"(exports, module) {
    "use strict";
    var compareBuild = require_compare_build();
    var rsort = (list2, loose) => list2.sort((a, b) => compareBuild(b, a, loose));
    module.exports = rsort;
  }
});

// node_modules/semver/functions/gt.js
var require_gt = __commonJS({
  "node_modules/semver/functions/gt.js"(exports, module) {
    "use strict";
    var compare = require_compare();
    var gt = (a, b, loose) => compare(a, b, loose) > 0;
    module.exports = gt;
  }
});

// node_modules/semver/functions/lt.js
var require_lt = __commonJS({
  "node_modules/semver/functions/lt.js"(exports, module) {
    "use strict";
    var compare = require_compare();
    var lt = (a, b, loose) => compare(a, b, loose) < 0;
    module.exports = lt;
  }
});

// node_modules/semver/functions/eq.js
var require_eq = __commonJS({
  "node_modules/semver/functions/eq.js"(exports, module) {
    "use strict";
    var compare = require_compare();
    var eq = (a, b, loose) => compare(a, b, loose) === 0;
    module.exports = eq;
  }
});

// node_modules/semver/functions/neq.js
var require_neq = __commonJS({
  "node_modules/semver/functions/neq.js"(exports, module) {
    "use strict";
    var compare = require_compare();
    var neq = (a, b, loose) => compare(a, b, loose) !== 0;
    module.exports = neq;
  }
});

// node_modules/semver/functions/gte.js
var require_gte = __commonJS({
  "node_modules/semver/functions/gte.js"(exports, module) {
    "use strict";
    var compare = require_compare();
    var gte = (a, b, loose) => compare(a, b, loose) >= 0;
    module.exports = gte;
  }
});

// node_modules/semver/functions/lte.js
var require_lte = __commonJS({
  "node_modules/semver/functions/lte.js"(exports, module) {
    "use strict";
    var compare = require_compare();
    var lte = (a, b, loose) => compare(a, b, loose) <= 0;
    module.exports = lte;
  }
});

// node_modules/semver/functions/cmp.js
var require_cmp = __commonJS({
  "node_modules/semver/functions/cmp.js"(exports, module) {
    "use strict";
    var eq = require_eq();
    var neq = require_neq();
    var gt = require_gt();
    var gte = require_gte();
    var lt = require_lt();
    var lte = require_lte();
    var cmp = (a, op, b, loose) => {
      switch (op) {
        case "===":
          if (typeof a === "object") {
            a = a.version;
          }
          if (typeof b === "object") {
            b = b.version;
          }
          return a === b;
        case "!==":
          if (typeof a === "object") {
            a = a.version;
          }
          if (typeof b === "object") {
            b = b.version;
          }
          return a !== b;
        case "":
        case "=":
        case "==":
          return eq(a, b, loose);
        case "!=":
          return neq(a, b, loose);
        case ">":
          return gt(a, b, loose);
        case ">=":
          return gte(a, b, loose);
        case "<":
          return lt(a, b, loose);
        case "<=":
          return lte(a, b, loose);
        default:
          throw new TypeError(`Invalid operator: ${op}`);
      }
    };
    module.exports = cmp;
  }
});

// node_modules/semver/functions/coerce.js
var require_coerce = __commonJS({
  "node_modules/semver/functions/coerce.js"(exports, module) {
    "use strict";
    var SemVer = require_semver();
    var parse = require_parse();
    var { safeRe: re, t } = require_re();
    var coerce = (version2, options) => {
      if (version2 instanceof SemVer) {
        return version2;
      }
      if (typeof version2 === "number") {
        version2 = String(version2);
      }
      if (typeof version2 !== "string") {
        return null;
      }
      options = options || {};
      let match = null;
      if (!options.rtl) {
        match = version2.match(options.includePrerelease ? re[t.COERCEFULL] : re[t.COERCE]);
      } else {
        const coerceRtlRegex = options.includePrerelease ? re[t.COERCERTLFULL] : re[t.COERCERTL];
        let next;
        while ((next = coerceRtlRegex.exec(version2)) && (!match || match.index + match[0].length !== version2.length)) {
          if (!match || next.index + next[0].length !== match.index + match[0].length) {
            match = next;
          }
          coerceRtlRegex.lastIndex = next.index + next[1].length + next[2].length;
        }
        coerceRtlRegex.lastIndex = -1;
      }
      if (match === null) {
        return null;
      }
      const major = match[2];
      const minor = match[3] || "0";
      const patch = match[4] || "0";
      const prerelease = options.includePrerelease && match[5] ? `-${match[5]}` : "";
      const build = options.includePrerelease && match[6] ? `+${match[6]}` : "";
      return parse(`${major}.${minor}.${patch}${prerelease}${build}`, options);
    };
    module.exports = coerce;
  }
});

// node_modules/semver/functions/truncate.js
var require_truncate = __commonJS({
  "node_modules/semver/functions/truncate.js"(exports, module) {
    "use strict";
    var parse = require_parse();
    var constants = require_constants();
    var SemVer = require_semver();
    var truncate = (version2, truncation, options) => {
      if (!constants.RELEASE_TYPES.includes(truncation)) {
        return null;
      }
      const clonedVersion = cloneInputVersion(version2, options);
      return clonedVersion && doTruncation(clonedVersion, truncation);
    };
    var cloneInputVersion = (version2, options) => {
      const versionStringToParse = version2 instanceof SemVer ? version2.version : version2;
      return parse(versionStringToParse, options);
    };
    var doTruncation = (version2, truncation) => {
      if (isPrerelease(truncation)) {
        return version2.version;
      }
      version2.prerelease = [];
      switch (truncation) {
        case "major":
          version2.minor = 0;
          version2.patch = 0;
          break;
        case "minor":
          version2.patch = 0;
          break;
      }
      return version2.format();
    };
    var isPrerelease = (type) => {
      return type.startsWith("pre");
    };
    module.exports = truncate;
  }
});

// node_modules/semver/internal/lrucache.js
var require_lrucache = __commonJS({
  "node_modules/semver/internal/lrucache.js"(exports, module) {
    "use strict";
    var LRUCache = class {
      constructor() {
        this.max = 1e3;
        this.map = /* @__PURE__ */ new Map();
      }
      get(key) {
        const value = this.map.get(key);
        if (value === void 0) {
          return void 0;
        } else {
          this.map.delete(key);
          this.map.set(key, value);
          return value;
        }
      }
      delete(key) {
        return this.map.delete(key);
      }
      set(key, value) {
        const deleted = this.delete(key);
        if (!deleted && value !== void 0) {
          if (this.map.size >= this.max) {
            const firstKey = this.map.keys().next().value;
            this.delete(firstKey);
          }
          this.map.set(key, value);
        }
        return this;
      }
    };
    module.exports = LRUCache;
  }
});

// node_modules/semver/internal/trim-comparator-whitespace.js
var require_trim_comparator_whitespace = __commonJS({
  "node_modules/semver/internal/trim-comparator-whitespace.js"(exports, module) {
    "use strict";
    var {
      MAX_LENGTH,
      MAX_SAFE_BUILD_LENGTH,
      WHITESPACE_CHARACTERS
    } = require_constants();
    var whitespace = new Uint8Array(65536);
    for (const char of WHITESPACE_CHARACTERS) {
      whitespace[char.charCodeAt(0)] = 1;
    }
    var isWhitespace = (char) => char !== void 0 && whitespace[char.charCodeAt(0)] === 1;
    var isVersionPrefix = (char) => char === "v" || char === "=" || isWhitespace(char);
    var isDigit = (char) => char !== void 0 && char >= "0" && char <= "9";
    var isLetter = (char) => char !== void 0 && (char >= "a" && char <= "z" || char >= "A" && char <= "Z");
    var isIdentifierCharacter = (char) => isDigit(char) || isLetter(char) || char === "-";
    var isVersionStart = (char) => isDigit(char) || char === "x" || char === "X" || char === "*";
    var findDigitsEndIndex = (range, start, limit, digitRuns) => {
      if (!isDigit(range[start])) {
        return start;
      }
      if (start >= digitRuns.start && start < digitRuns.end) {
        return Math.min(start + limit, digitRuns.end);
      }
      if (start >= digitRuns.previousStart && start < digitRuns.previousEnd) {
        return Math.min(start + limit, digitRuns.previousEnd);
      }
      let end = start + 1;
      while (isDigit(range[end])) {
        end++;
      }
      digitRuns.previousStart = digitRuns.start;
      digitRuns.previousEnd = digitRuns.end;
      digitRuns.start = start;
      digitRuns.end = end;
      return Math.min(start + limit, end);
    };
    var findVersionNumberEndIndex = (range, start, loose, digitRuns) => {
      if (!loose && range[start] === "0") {
        return start + 1;
      }
      return findDigitsEndIndex(range, start, loose ? MAX_LENGTH : MAX_LENGTH + 1, digitRuns);
    };
    var findPrereleaseIdentifierEndIndex = (range, start, loose, digitRuns) => {
      const digitsEnd = findDigitsEndIndex(range, start, MAX_LENGTH, digitRuns);
      if (isLetter(range[digitsEnd]) || range[digitsEnd] === "-") {
        let end = digitsEnd + 1;
        const limit = end + MAX_SAFE_BUILD_LENGTH;
        while (end < limit && isIdentifierCharacter(range[end])) {
          end++;
        }
        return end;
      }
      return findVersionNumberEndIndex(range, start, loose, digitRuns);
    };
    var findPrereleaseEndIndex = (range, start, loose, digitRuns) => {
      const hyphen = range[start] === "-";
      if (!loose && !hyphen) {
        return start;
      }
      const identifierStart = start + (hyphen ? 1 : 0);
      let end = findPrereleaseIdentifierEndIndex(range, identifierStart, loose, digitRuns);
      if (end === identifierStart) {
        if (!loose || !hyphen) {
          return start;
        }
        end = findPrereleaseIdentifierEndIndex(range, start, loose, digitRuns);
      }
      while (range[end] === ".") {
        const next = findPrereleaseIdentifierEndIndex(range, end + 1, loose, digitRuns);
        if (next === end + 1) {
          break;
        }
        end = next;
      }
      return end;
    };
    var findBuildIdentifierEndIndex = (range, start) => {
      let end = start;
      while (end - start < MAX_SAFE_BUILD_LENGTH && isIdentifierCharacter(range[end])) {
        end++;
      }
      return end;
    };
    var findBuildEndIndex = (range, start) => {
      if (range[start] !== "+") {
        return start;
      }
      let end = findBuildIdentifierEndIndex(range, start + 1);
      if (end === start + 1) {
        return start;
      }
      while (range[end] === ".") {
        const next = findBuildIdentifierEndIndex(range, end + 1);
        if (next === end + 1) {
          break;
        }
        end = next;
      }
      return end;
    };
    var findLooseFullVersionEndIndex = (range, start, digitRuns) => {
      let end = start;
      for (let component = 0; component < 3; component++) {
        const next = findVersionNumberEndIndex(range, end, true, digitRuns);
        if (next === end) {
          return start;
        }
        end = next;
        if (component < 2) {
          if (range[end] !== ".") {
            return start;
          }
          end++;
        }
      }
      const prereleaseEnd = findPrereleaseEndIndex(range, end, true, digitRuns);
      return findBuildEndIndex(range, prereleaseEnd);
    };
    var findPartialVersionComponentEndIndex = (range, start, digitRuns) => {
      if (isDigit(range[start])) {
        return findVersionNumberEndIndex(range, start, false, digitRuns);
      }
      return isVersionStart(range[start]) ? start + 1 : start;
    };
    var findPartialVersionEndIndex = (range, start, digitRuns) => {
      let end = findPartialVersionComponentEndIndex(range, start, digitRuns);
      for (let component = 0; component < 2; component++) {
        if (range[end] !== ".") {
          return end;
        }
        const next = findPartialVersionComponentEndIndex(range, end + 1, digitRuns);
        if (next === end + 1) {
          return end;
        }
        end = next;
      }
      const prereleaseEnd = findPrereleaseEndIndex(range, end, false, digitRuns);
      return findBuildEndIndex(range, prereleaseEnd);
    };
    var findVersionEndIndex = (range, start, digitRuns) => {
      const fullVersionEnd = findLooseFullVersionEndIndex(range, start, digitRuns);
      return fullVersionEnd !== start ? fullVersionEnd : findPartialVersionEndIndex(range, start, digitRuns);
    };
    var findRemovableWhitespaceIndex = (range, matchStart) => {
      let position = matchStart;
      if (isWhitespace(range[position])) {
        position++;
      }
      if (range[position] === "<" || range[position] === ">") {
        position++;
      }
      if (range[position] === "=") {
        position++;
      }
      return isWhitespace(range[position]) ? position : -1;
    };
    var trimComparatorWhitespace = (range) => {
      let result = "";
      let copyFrom = 0;
      let cursor = 0;
      const digitRuns = { start: -1, end: -1, previousStart: -1, previousEnd: -1 };
      while (cursor < range.length) {
        const matchStart = cursor;
        if (range[cursor] === "<" || range[cursor] === ">") {
          cursor++;
        } else if (!isVersionPrefix(range[cursor]) && !isVersionStart(range[cursor])) {
          cursor++;
          continue;
        }
        while (cursor < range.length && isVersionPrefix(range[cursor])) {
          cursor++;
        }
        if (!isVersionStart(range[cursor])) {
          continue;
        }
        const whitespacePosition = findRemovableWhitespaceIndex(range, matchStart);
        if (whitespacePosition !== -1) {
          result += range.slice(copyFrom, whitespacePosition);
          copyFrom = whitespacePosition + 1;
        }
        cursor = findVersionEndIndex(range, cursor, digitRuns);
      }
      return result + range.slice(copyFrom);
    };
    module.exports = trimComparatorWhitespace;
  }
});

// node_modules/semver/classes/range.js
var require_range = __commonJS({
  "node_modules/semver/classes/range.js"(exports, module) {
    "use strict";
    var SPACE_CHARACTERS = /\s+/g;
    var Range = class _Range {
      constructor(range, options) {
        options = parseOptions(options);
        if (range instanceof _Range) {
          if (range.loose === !!options.loose && range.includePrerelease === !!options.includePrerelease) {
            return range;
          } else {
            return new _Range(range.raw, options);
          }
        }
        if (range instanceof Comparator) {
          this.raw = range.value;
          this.set = [[range]];
          this.formatted = void 0;
          return this;
        }
        this.options = options;
        this.loose = !!options.loose;
        this.includePrerelease = !!options.includePrerelease;
        this.raw = range.trim().replace(SPACE_CHARACTERS, " ");
        this.set = this.raw.split("||").map((r) => this.parseRange(r.trim())).filter((c) => c.length);
        if (!this.set.length) {
          throw new TypeError(`Invalid SemVer Range: ${this.raw}`);
        }
        if (this.set.length > 1) {
          const first = this.set[0];
          this.set = this.set.filter((c) => !isNullSet(c[0]));
          if (this.set.length === 0) {
            this.set = [first];
          } else if (this.set.length > 1) {
            for (const c of this.set) {
              if (c.length === 1 && isAny(c[0])) {
                this.set = [c];
                break;
              }
            }
          }
        }
        this.formatted = void 0;
      }
      get range() {
        if (this.formatted === void 0) {
          this.formatted = "";
          for (let i = 0; i < this.set.length; i++) {
            if (i > 0) {
              this.formatted += "||";
            }
            const comps = this.set[i];
            for (let k = 0; k < comps.length; k++) {
              if (k > 0) {
                this.formatted += " ";
              }
              this.formatted += comps[k].toString().trim();
            }
          }
        }
        return this.formatted;
      }
      format() {
        return this.range;
      }
      toString() {
        return this.range;
      }
      parseRange(range) {
        range = range.replace(BUILDSTRIPRE, "");
        const memoOpts = (this.options.includePrerelease && FLAG_INCLUDE_PRERELEASE) | (this.options.loose && FLAG_LOOSE);
        const memoKey = memoOpts + ":" + range;
        const cached = cache.get(memoKey);
        if (cached) {
          return cached;
        }
        const loose = this.options.loose;
        const hr = loose ? re[t.HYPHENRANGELOOSE] : re[t.HYPHENRANGE];
        range = range.replace(hr, hyphenReplace(this.options.includePrerelease));
        debug("hyphen replace", range);
        range = trimComparatorWhitespace(range);
        debug("comparator trim", range);
        range = range.replace(re[t.TILDETRIM], tildeTrimReplace);
        debug("tilde trim", range);
        range = range.replace(re[t.CARETTRIM], caretTrimReplace);
        debug("caret trim", range);
        let rangeList = range.split(" ").map((comp) => parseComparator(comp, this.options)).join(" ").split(/\s+/).map((comp) => replaceGTE0(comp, this.options));
        if (loose) {
          rangeList = rangeList.filter((comp) => {
            debug("loose invalid filter", comp, this.options);
            return !!comp.match(re[t.COMPARATORLOOSE]);
          });
        }
        debug("range list", rangeList);
        const rangeMap = /* @__PURE__ */ new Map();
        const comparators = rangeList.map((comp) => new Comparator(comp, this.options));
        for (const comp of comparators) {
          if (isNullSet(comp)) {
            return [comp];
          }
          rangeMap.set(comp.value, comp);
        }
        if (rangeMap.size > 1 && rangeMap.has("")) {
          rangeMap.delete("");
        }
        const result = [...rangeMap.values()];
        cache.set(memoKey, result);
        return result;
      }
      intersects(range, options) {
        if (!(range instanceof _Range)) {
          throw new TypeError("a Range is required");
        }
        return this.set.some((thisComparators) => {
          return isSatisfiable(thisComparators, options) && range.set.some((rangeComparators) => {
            return isSatisfiable(rangeComparators, options) && thisComparators.every((thisComparator) => {
              return rangeComparators.every((rangeComparator) => {
                return thisComparator.intersects(rangeComparator, options);
              });
            });
          });
        });
      }
      // if ANY of the sets match ALL of its comparators, then pass
      test(version2) {
        if (!version2) {
          return false;
        }
        if (typeof version2 === "string") {
          try {
            version2 = new SemVer(version2, this.options);
          } catch (er) {
            return false;
          }
        }
        for (let i = 0; i < this.set.length; i++) {
          if (testSet(this.set[i], version2, this.options)) {
            return true;
          }
        }
        return false;
      }
    };
    module.exports = Range;
    var LRU = require_lrucache();
    var cache = new LRU();
    var parseOptions = require_parse_options();
    var Comparator = require_comparator();
    var debug = require_debug();
    var SemVer = require_semver();
    var trimComparatorWhitespace = require_trim_comparator_whitespace();
    var {
      safeRe: re,
      src,
      t,
      tildeTrimReplace,
      caretTrimReplace
    } = require_re();
    var { FLAG_INCLUDE_PRERELEASE, FLAG_LOOSE } = require_constants();
    var BUILDSTRIPRE = new RegExp(src[t.BUILD], "g");
    var isNullSet = (c) => c.value === "<0.0.0-0";
    var isAny = (c) => c.value === "";
    var isSatisfiable = (comparators, options) => {
      let result = true;
      const remainingComparators = comparators.slice();
      let testComparator = remainingComparators.pop();
      while (result && remainingComparators.length) {
        result = remainingComparators.every((otherComparator) => {
          return testComparator.intersects(otherComparator, options);
        });
        testComparator = remainingComparators.pop();
      }
      return result;
    };
    var parseComparator = (comp, options) => {
      comp = comp.replace(re[t.BUILD], "");
      debug("comp", comp, options);
      comp = replaceCarets(comp, options);
      debug("caret", comp);
      comp = replaceTildes(comp, options);
      debug("tildes", comp);
      comp = replaceXRanges(comp, options);
      debug("xrange", comp);
      comp = replaceStars(comp, options);
      debug("stars", comp);
      return comp;
    };
    var isX = (id) => !id || id.toLowerCase() === "x" || id === "*";
    var invalidXRangeOrder = (M, m, p) => isX(M) && !isX(m) || isX(m) && p && !isX(p);
    var replaceTildes = (comp, options) => {
      return comp.trim().split(/\s+/).map((c) => replaceTilde(c, options)).join(" ");
    };
    var replaceTilde = (comp, options) => {
      const r = options.loose ? re[t.TILDELOOSE] : re[t.TILDE];
      const z = options.includePrerelease ? "-0" : "";
      return comp.replace(r, (_, M, m, p, pr) => {
        debug("tilde", comp, _, M, m, p, pr);
        let ret;
        if (isX(M)) {
          ret = "";
        } else if (isX(m)) {
          ret = `>=${M}.0.0${z} <${+M + 1}.0.0-0`;
        } else if (isX(p)) {
          ret = `>=${M}.${m}.0${z} <${M}.${+m + 1}.0-0`;
        } else if (pr) {
          debug("replaceTilde pr", pr);
          ret = `>=${M}.${m}.${p}-${pr} <${M}.${+m + 1}.0-0`;
        } else {
          ret = `>=${M}.${m}.${p} <${M}.${+m + 1}.0-0`;
        }
        debug("tilde return", ret);
        return ret;
      });
    };
    var replaceCarets = (comp, options) => {
      return comp.trim().split(/\s+/).map((c) => replaceCaret(c, options)).join(" ");
    };
    var replaceCaret = (comp, options) => {
      debug("caret", comp, options);
      const r = options.loose ? re[t.CARETLOOSE] : re[t.CARET];
      const z = options.includePrerelease ? "-0" : "";
      return comp.replace(r, (_, M, m, p, pr) => {
        debug("caret", comp, _, M, m, p, pr);
        let ret;
        if (isX(M)) {
          ret = "";
        } else if (isX(m)) {
          ret = `>=${M}.0.0${z} <${+M + 1}.0.0-0`;
        } else if (isX(p)) {
          if (M === "0") {
            ret = `>=${M}.${m}.0${z} <${M}.${+m + 1}.0-0`;
          } else {
            ret = `>=${M}.${m}.0${z} <${+M + 1}.0.0-0`;
          }
        } else if (pr) {
          debug("replaceCaret pr", pr);
          if (M === "0") {
            if (m === "0") {
              ret = `>=${M}.${m}.${p}-${pr} <${M}.${m}.${+p + 1}-0`;
            } else {
              ret = `>=${M}.${m}.${p}-${pr} <${M}.${+m + 1}.0-0`;
            }
          } else {
            ret = `>=${M}.${m}.${p}-${pr} <${+M + 1}.0.0-0`;
          }
        } else {
          debug("no pr");
          if (M === "0") {
            if (m === "0") {
              ret = `>=${M}.${m}.${p} <${M}.${m}.${+p + 1}-0`;
            } else {
              ret = `>=${M}.${m}.${p} <${M}.${+m + 1}.0-0`;
            }
          } else {
            ret = `>=${M}.${m}.${p} <${+M + 1}.0.0-0`;
          }
        }
        debug("caret return", ret);
        return ret;
      });
    };
    var replaceXRanges = (comp, options) => {
      debug("replaceXRanges", comp, options);
      return comp.split(/\s+/).map((c) => replaceXRange(c, options)).join(" ");
    };
    var replaceXRange = (comp, options) => {
      comp = comp.trim();
      const r = options.loose ? re[t.XRANGELOOSE] : re[t.XRANGE];
      return comp.replace(r, (ret, gtlt, M, m, p, pr) => {
        debug("xRange", comp, ret, gtlt, M, m, p, pr);
        if (invalidXRangeOrder(M, m, p)) {
          return comp;
        }
        const xM = isX(M);
        const xm = xM || isX(m);
        const xp = xm || isX(p);
        const anyX = xp;
        if (gtlt === "=" && anyX) {
          gtlt = "";
        }
        pr = options.includePrerelease ? "-0" : "";
        if (xM) {
          if (gtlt === ">" || gtlt === "<") {
            ret = "<0.0.0-0";
          } else {
            ret = "*";
          }
        } else if (gtlt && anyX) {
          if (xm) {
            m = 0;
          }
          p = 0;
          if (gtlt === ">") {
            gtlt = ">=";
            if (xm) {
              M = +M + 1;
              m = 0;
              p = 0;
            } else {
              m = +m + 1;
              p = 0;
            }
          } else if (gtlt === "<=") {
            gtlt = "<";
            if (xm) {
              M = +M + 1;
            } else {
              m = +m + 1;
            }
          }
          if (gtlt === "<") {
            pr = "-0";
          }
          ret = `${gtlt + M}.${m}.${p}${pr}`;
        } else if (xm) {
          ret = `>=${M}.0.0${pr} <${+M + 1}.0.0-0`;
        } else if (xp) {
          ret = `>=${M}.${m}.0${pr} <${M}.${+m + 1}.0-0`;
        }
        debug("xRange return", ret);
        return ret;
      });
    };
    var replaceStars = (comp, options) => {
      debug("replaceStars", comp, options);
      return comp.trim().replace(re[t.STAR], "");
    };
    var replaceGTE0 = (comp, options) => {
      debug("replaceGTE0", comp, options);
      return comp.trim().replace(re[options.includePrerelease ? t.GTE0PRE : t.GTE0], "");
    };
    var hyphenReplace = (incPr) => ($0, from, fM, fm, fp, fpr, fb, to, tM, tm, tp, tpr) => {
      if (isX(fM)) {
        from = "";
      } else if (isX(fm)) {
        from = `>=${fM}.0.0${incPr ? "-0" : ""}`;
      } else if (isX(fp)) {
        from = `>=${fM}.${fm}.0${incPr ? "-0" : ""}`;
      } else if (fpr) {
        from = `>=${from}`;
      } else {
        from = `>=${from}${incPr ? "-0" : ""}`;
      }
      if (isX(tM)) {
        to = "";
      } else if (isX(tm)) {
        to = `<${+tM + 1}.0.0-0`;
      } else if (isX(tp)) {
        to = `<${tM}.${+tm + 1}.0-0`;
      } else if (tpr) {
        to = `<=${tM}.${tm}.${tp}-${tpr}`;
      } else if (incPr) {
        to = `<${tM}.${tm}.${+tp + 1}-0`;
      } else {
        to = `<=${to}`;
      }
      return `${from} ${to}`.trim();
    };
    var testSet = (set, version2, options) => {
      for (let i = 0; i < set.length; i++) {
        if (!set[i].test(version2)) {
          return false;
        }
      }
      if (version2.prerelease.length && !options.includePrerelease) {
        for (let i = 0; i < set.length; i++) {
          debug(set[i].semver);
          if (set[i].semver === Comparator.ANY) {
            continue;
          }
          if (set[i].semver.prerelease.length > 0) {
            const allowed = set[i].semver;
            if (allowed.major === version2.major && allowed.minor === version2.minor && allowed.patch === version2.patch) {
              return true;
            }
          }
        }
        return false;
      }
      return true;
    };
  }
});

// node_modules/semver/classes/comparator.js
var require_comparator = __commonJS({
  "node_modules/semver/classes/comparator.js"(exports, module) {
    "use strict";
    var ANY = /* @__PURE__ */ Symbol("SemVer ANY");
    var Comparator = class _Comparator {
      static get ANY() {
        return ANY;
      }
      constructor(comp, options) {
        options = parseOptions(options);
        if (comp instanceof _Comparator) {
          if (comp.loose === !!options.loose) {
            return comp;
          } else {
            comp = comp.value;
          }
        }
        comp = comp.trim().split(/\s+/).join(" ");
        debug("comparator", comp, options);
        this.options = options;
        this.loose = !!options.loose;
        this.parse(comp);
        if (this.semver === ANY) {
          this.value = "";
        } else {
          this.value = this.operator + this.semver.version;
        }
        debug("comp", this);
      }
      parse(comp) {
        const r = this.options.loose ? re[t.COMPARATORLOOSE] : re[t.COMPARATOR];
        const m = comp.match(r);
        if (!m) {
          throw new TypeError(`Invalid comparator: ${comp}`);
        }
        this.operator = m[1] !== void 0 ? m[1] : "";
        if (this.operator === "=") {
          this.operator = "";
        }
        if (!m[2]) {
          this.semver = ANY;
        } else {
          this.semver = new SemVer(m[2], this.options.loose);
        }
      }
      toString() {
        return this.value;
      }
      test(version2) {
        debug("Comparator.test", version2, this.options.loose);
        if (this.semver === ANY || version2 === ANY) {
          return true;
        }
        if (typeof version2 === "string") {
          try {
            version2 = new SemVer(version2, this.options);
          } catch (er) {
            return false;
          }
        }
        return cmp(version2, this.operator, this.semver, this.options);
      }
      intersects(comp, options) {
        if (!(comp instanceof _Comparator)) {
          throw new TypeError("a Comparator is required");
        }
        if (this.operator === "") {
          if (this.value === "") {
            return true;
          }
          return new Range(comp.value, options).test(this.value);
        } else if (comp.operator === "") {
          if (comp.value === "") {
            return true;
          }
          return new Range(this.value, options).test(comp.semver);
        }
        options = parseOptions(options);
        if (options.includePrerelease && (this.value === "<0.0.0-0" || comp.value === "<0.0.0-0")) {
          return false;
        }
        if (!options.includePrerelease && (this.value.startsWith("<0.0.0") || comp.value.startsWith("<0.0.0"))) {
          return false;
        }
        if (this.operator.startsWith(">") && comp.operator.startsWith(">")) {
          return true;
        }
        if (this.operator.startsWith("<") && comp.operator.startsWith("<")) {
          return true;
        }
        if (this.semver.version === comp.semver.version && this.operator.includes("=") && comp.operator.includes("=")) {
          return true;
        }
        if (cmp(this.semver, "<", comp.semver, options) && this.operator.startsWith(">") && comp.operator.startsWith("<")) {
          return true;
        }
        if (cmp(this.semver, ">", comp.semver, options) && this.operator.startsWith("<") && comp.operator.startsWith(">")) {
          return true;
        }
        return false;
      }
    };
    module.exports = Comparator;
    var parseOptions = require_parse_options();
    var { safeRe: re, t } = require_re();
    var cmp = require_cmp();
    var debug = require_debug();
    var SemVer = require_semver();
    var Range = require_range();
  }
});

// node_modules/semver/functions/satisfies.js
var require_satisfies = __commonJS({
  "node_modules/semver/functions/satisfies.js"(exports, module) {
    "use strict";
    var Range = require_range();
    var satisfies = (version2, range, options) => {
      try {
        range = new Range(range, options);
      } catch (er) {
        return false;
      }
      return range.test(version2);
    };
    module.exports = satisfies;
  }
});

// node_modules/semver/ranges/to-comparators.js
var require_to_comparators = __commonJS({
  "node_modules/semver/ranges/to-comparators.js"(exports, module) {
    "use strict";
    var Range = require_range();
    var toComparators = (range, options) => new Range(range, options).set.map((comp) => comp.map((c) => c.value).join(" ").trim().split(" "));
    module.exports = toComparators;
  }
});

// node_modules/semver/ranges/max-satisfying.js
var require_max_satisfying = __commonJS({
  "node_modules/semver/ranges/max-satisfying.js"(exports, module) {
    "use strict";
    var SemVer = require_semver();
    var Range = require_range();
    var maxSatisfying = (versions, range, options) => {
      let max = null;
      let maxSV = null;
      let rangeObj = null;
      try {
        rangeObj = new Range(range, options);
      } catch (er) {
        return null;
      }
      versions.forEach((v) => {
        if (rangeObj.test(v)) {
          if (!max || maxSV.compare(v) === -1) {
            max = v;
            maxSV = new SemVer(max, options);
          }
        }
      });
      return max;
    };
    module.exports = maxSatisfying;
  }
});

// node_modules/semver/ranges/min-satisfying.js
var require_min_satisfying = __commonJS({
  "node_modules/semver/ranges/min-satisfying.js"(exports, module) {
    "use strict";
    var SemVer = require_semver();
    var Range = require_range();
    var minSatisfying = (versions, range, options) => {
      let min = null;
      let minSV = null;
      let rangeObj = null;
      try {
        rangeObj = new Range(range, options);
      } catch (er) {
        return null;
      }
      versions.forEach((v) => {
        if (rangeObj.test(v)) {
          if (!min || minSV.compare(v) === 1) {
            min = v;
            minSV = new SemVer(min, options);
          }
        }
      });
      return min;
    };
    module.exports = minSatisfying;
  }
});

// node_modules/semver/ranges/min-version.js
var require_min_version = __commonJS({
  "node_modules/semver/ranges/min-version.js"(exports, module) {
    "use strict";
    var SemVer = require_semver();
    var Range = require_range();
    var gt = require_gt();
    var minVersion = (range, loose) => {
      range = new Range(range, loose);
      let minver = new SemVer("0.0.0");
      if (range.test(minver)) {
        return minver;
      }
      minver = new SemVer("0.0.0-0");
      if (range.test(minver)) {
        return minver;
      }
      minver = null;
      for (let i = 0; i < range.set.length; ++i) {
        const comparators = range.set[i];
        let setMin = null;
        comparators.forEach((comparator) => {
          const compver = new SemVer(comparator.semver.version);
          switch (comparator.operator) {
            case ">":
              if (compver.prerelease.length === 0) {
                compver.patch++;
              } else {
                compver.prerelease.push(0);
              }
              compver.raw = compver.format();
            /* fallthrough */
            case "":
            case ">=":
              if (!setMin || gt(compver, setMin)) {
                setMin = compver;
              }
              break;
            case "<":
            case "<=":
              break;
            /* istanbul ignore next */
            default:
              throw new Error(`Unexpected operation: ${comparator.operator}`);
          }
        });
        if (setMin && (!minver || gt(minver, setMin))) {
          minver = setMin;
        }
      }
      if (minver && range.test(minver)) {
        return minver;
      }
      return null;
    };
    module.exports = minVersion;
  }
});

// node_modules/semver/ranges/valid.js
var require_valid2 = __commonJS({
  "node_modules/semver/ranges/valid.js"(exports, module) {
    "use strict";
    var Range = require_range();
    var validRange = (range, options) => {
      try {
        return new Range(range, options).range || "*";
      } catch (er) {
        return null;
      }
    };
    module.exports = validRange;
  }
});

// node_modules/semver/ranges/outside.js
var require_outside = __commonJS({
  "node_modules/semver/ranges/outside.js"(exports, module) {
    "use strict";
    var SemVer = require_semver();
    var Comparator = require_comparator();
    var { ANY } = Comparator;
    var Range = require_range();
    var satisfies = require_satisfies();
    var gt = require_gt();
    var lt = require_lt();
    var lte = require_lte();
    var gte = require_gte();
    var outside = (version2, range, hilo, options) => {
      version2 = new SemVer(version2, options);
      range = new Range(range, options);
      let gtfn, ltefn, ltfn, comp, ecomp;
      switch (hilo) {
        case ">":
          gtfn = gt;
          ltefn = lte;
          ltfn = lt;
          comp = ">";
          ecomp = ">=";
          break;
        case "<":
          gtfn = lt;
          ltefn = gte;
          ltfn = gt;
          comp = "<";
          ecomp = "<=";
          break;
        default:
          throw new TypeError('Must provide a hilo val of "<" or ">"');
      }
      if (satisfies(version2, range, options)) {
        return false;
      }
      for (let i = 0; i < range.set.length; ++i) {
        const comparators = range.set[i];
        let high = null;
        let low = null;
        comparators.forEach((comparator) => {
          if (comparator.semver === ANY) {
            comparator = new Comparator(">=0.0.0");
          }
          high = high || comparator;
          low = low || comparator;
          if (gtfn(comparator.semver, high.semver, options)) {
            high = comparator;
          } else if (ltfn(comparator.semver, low.semver, options)) {
            low = comparator;
          }
        });
        if (high.operator === comp || high.operator === ecomp) {
          return false;
        }
        if ((!low.operator || low.operator === comp) && ltefn(version2, low.semver)) {
          return false;
        } else if (low.operator === ecomp && ltfn(version2, low.semver)) {
          return false;
        }
      }
      return true;
    };
    module.exports = outside;
  }
});

// node_modules/semver/ranges/gtr.js
var require_gtr = __commonJS({
  "node_modules/semver/ranges/gtr.js"(exports, module) {
    "use strict";
    var outside = require_outside();
    var gtr = (version2, range, options) => outside(version2, range, ">", options);
    module.exports = gtr;
  }
});

// node_modules/semver/ranges/ltr.js
var require_ltr = __commonJS({
  "node_modules/semver/ranges/ltr.js"(exports, module) {
    "use strict";
    var outside = require_outside();
    var ltr = (version2, range, options) => outside(version2, range, "<", options);
    module.exports = ltr;
  }
});

// node_modules/semver/ranges/intersects.js
var require_intersects = __commonJS({
  "node_modules/semver/ranges/intersects.js"(exports, module) {
    "use strict";
    var Range = require_range();
    var intersects = (r1, r2, options) => {
      r1 = new Range(r1, options);
      r2 = new Range(r2, options);
      return r1.intersects(r2, options);
    };
    module.exports = intersects;
  }
});

// node_modules/semver/ranges/simplify.js
var require_simplify = __commonJS({
  "node_modules/semver/ranges/simplify.js"(exports, module) {
    "use strict";
    var satisfies = require_satisfies();
    var compare = require_compare();
    module.exports = (versions, range, options) => {
      const set = [];
      let first = null;
      let prev = null;
      const v = versions.sort((a, b) => compare(a, b, options));
      for (const version2 of v) {
        const included = satisfies(version2, range, options);
        if (included) {
          prev = version2;
          if (!first) {
            first = version2;
          }
        } else {
          if (prev) {
            set.push([first, prev]);
          }
          prev = null;
          first = null;
        }
      }
      if (first) {
        set.push([first, null]);
      }
      const ranges = [];
      for (const [min, max] of set) {
        if (min === max) {
          ranges.push(min);
        } else if (!max && min === v[0]) {
          ranges.push("*");
        } else if (!max) {
          ranges.push(`>=${min}`);
        } else if (min === v[0]) {
          ranges.push(`<=${max}`);
        } else {
          ranges.push(`${min} - ${max}`);
        }
      }
      const simplified = ranges.join(" || ");
      const original = typeof range.raw === "string" ? range.raw : String(range);
      return simplified.length < original.length ? simplified : range;
    };
  }
});

// node_modules/semver/ranges/subset.js
var require_subset = __commonJS({
  "node_modules/semver/ranges/subset.js"(exports, module) {
    "use strict";
    var Range = require_range();
    var Comparator = require_comparator();
    var { ANY } = Comparator;
    var satisfies = require_satisfies();
    var compare = require_compare();
    var subset = (sub, dom, options = {}) => {
      if (sub === dom) {
        return true;
      }
      sub = new Range(sub, options);
      dom = new Range(dom, options);
      let sawNonNull = false;
      OUTER: for (const simpleSub of sub.set) {
        for (const simpleDom of dom.set) {
          const isSub = simpleSubset(simpleSub, simpleDom, options);
          sawNonNull = sawNonNull || isSub !== null;
          if (isSub) {
            continue OUTER;
          }
        }
        if (sawNonNull) {
          return false;
        }
      }
      return true;
    };
    var minimumVersionWithPreRelease = [new Comparator(">=0.0.0-0")];
    var minimumVersion = [new Comparator(">=0.0.0")];
    var simpleSubset = (sub, dom, options) => {
      if (sub === dom) {
        return true;
      }
      if (sub.length === 1 && sub[0].semver === ANY) {
        if (dom.length === 1 && dom[0].semver === ANY) {
          return true;
        } else if (options.includePrerelease) {
          sub = minimumVersionWithPreRelease;
        } else {
          sub = minimumVersion;
        }
      }
      if (dom.length === 1 && dom[0].semver === ANY) {
        if (options.includePrerelease) {
          return true;
        } else {
          dom = minimumVersion;
        }
      }
      const eqSet = /* @__PURE__ */ new Set();
      let gt, lt;
      for (const c of sub) {
        if (c.operator === ">" || c.operator === ">=") {
          gt = higherGT(gt, c, options);
        } else if (c.operator === "<" || c.operator === "<=") {
          lt = lowerLT(lt, c, options);
        } else {
          eqSet.add(c.semver);
        }
      }
      if (eqSet.size > 1) {
        return null;
      }
      let gtltComp;
      if (gt && lt) {
        gtltComp = compare(gt.semver, lt.semver, options);
        if (gtltComp > 0) {
          return null;
        } else if (gtltComp === 0 && (gt.operator !== ">=" || lt.operator !== "<=")) {
          return null;
        }
      }
      for (const eq of eqSet) {
        if (gt && !satisfies(eq, String(gt), options)) {
          return null;
        }
        if (lt && !satisfies(eq, String(lt), options)) {
          return null;
        }
        for (const c of dom) {
          if (!satisfies(eq, String(c), options)) {
            return false;
          }
        }
        return true;
      }
      let higher, lower;
      let hasDomLT, hasDomGT;
      let needDomLTPre = lt && !options.includePrerelease && lt.semver.prerelease.length ? lt.semver : false;
      let needDomGTPre = gt && !options.includePrerelease && gt.semver.prerelease.length ? gt.semver : false;
      if (needDomLTPre && needDomLTPre.prerelease.length === 1 && lt.operator === "<" && needDomLTPre.prerelease[0] === 0) {
        needDomLTPre = false;
      }
      for (const c of dom) {
        hasDomGT = hasDomGT || c.operator === ">" || c.operator === ">=";
        hasDomLT = hasDomLT || c.operator === "<" || c.operator === "<=";
        if (gt) {
          if (needDomGTPre) {
            if (c.semver.prerelease && c.semver.prerelease.length && c.semver.major === needDomGTPre.major && c.semver.minor === needDomGTPre.minor && c.semver.patch === needDomGTPre.patch) {
              needDomGTPre = false;
            }
          }
          if (c.operator === ">" || c.operator === ">=") {
            higher = higherGT(gt, c, options);
            if (higher === c && higher !== gt) {
              return false;
            }
          } else if (gt.operator === ">=" && !c.test(gt.semver)) {
            return false;
          }
        }
        if (lt) {
          if (needDomLTPre) {
            if (c.semver.prerelease && c.semver.prerelease.length && c.semver.major === needDomLTPre.major && c.semver.minor === needDomLTPre.minor && c.semver.patch === needDomLTPre.patch) {
              needDomLTPre = false;
            }
          }
          if (c.operator === "<" || c.operator === "<=") {
            lower = lowerLT(lt, c, options);
            if (lower === c && lower !== lt) {
              return false;
            }
          } else if (lt.operator === "<=" && !c.test(lt.semver)) {
            return false;
          }
        }
        if (!c.operator && (lt || gt) && gtltComp !== 0) {
          return false;
        }
      }
      if (gt && hasDomLT && !lt && gtltComp !== 0) {
        return false;
      }
      if (lt && hasDomGT && !gt && gtltComp !== 0) {
        return false;
      }
      if (needDomGTPre || needDomLTPre) {
        return false;
      }
      return true;
    };
    var higherGT = (a, b, options) => {
      if (!a) {
        return b;
      }
      const comp = compare(a.semver, b.semver, options);
      return comp > 0 ? a : comp < 0 ? b : b.operator === ">" && a.operator === ">=" ? b : a;
    };
    var lowerLT = (a, b, options) => {
      if (!a) {
        return b;
      }
      const comp = compare(a.semver, b.semver, options);
      return comp < 0 ? a : comp > 0 ? b : b.operator === "<" && a.operator === "<=" ? b : a;
    };
    module.exports = subset;
  }
});

// node_modules/semver/index.js
var require_semver2 = __commonJS({
  "node_modules/semver/index.js"(exports, module) {
    "use strict";
    var internalRe = require_re();
    var constants = require_constants();
    var SemVer = require_semver();
    var identifiers = require_identifiers();
    var parse = require_parse();
    var valid = require_valid();
    var clean = require_clean();
    var inc = require_inc();
    var diff = require_diff();
    var major = require_major();
    var minor = require_minor();
    var patch = require_patch();
    var prerelease = require_prerelease();
    var compare = require_compare();
    var rcompare = require_rcompare();
    var compareLoose = require_compare_loose();
    var compareBuild = require_compare_build();
    var sort = require_sort();
    var rsort = require_rsort();
    var gt = require_gt();
    var lt = require_lt();
    var eq = require_eq();
    var neq = require_neq();
    var gte = require_gte();
    var lte = require_lte();
    var cmp = require_cmp();
    var coerce = require_coerce();
    var truncate = require_truncate();
    var Comparator = require_comparator();
    var Range = require_range();
    var satisfies = require_satisfies();
    var toComparators = require_to_comparators();
    var maxSatisfying = require_max_satisfying();
    var minSatisfying = require_min_satisfying();
    var minVersion = require_min_version();
    var validRange = require_valid2();
    var outside = require_outside();
    var gtr = require_gtr();
    var ltr = require_ltr();
    var intersects = require_intersects();
    var simplifyRange = require_simplify();
    var subset = require_subset();
    module.exports = {
      parse,
      valid,
      clean,
      inc,
      diff,
      major,
      minor,
      patch,
      prerelease,
      compare,
      rcompare,
      compareLoose,
      compareBuild,
      sort,
      rsort,
      gt,
      lt,
      eq,
      neq,
      gte,
      lte,
      cmp,
      coerce,
      truncate,
      Comparator,
      Range,
      satisfies,
      toComparators,
      maxSatisfying,
      minSatisfying,
      minVersion,
      validRange,
      outside,
      gtr,
      ltr,
      intersects,
      simplifyRange,
      subset,
      SemVer,
      re: internalRe.re,
      src: internalRe.src,
      tokens: internalRe.t,
      SEMVER_SPEC_VERSION: constants.SEMVER_SPEC_VERSION,
      RELEASE_TYPES: constants.RELEASE_TYPES,
      compareIdentifiers: identifiers.compareIdentifiers,
      rcompareIdentifiers: identifiers.rcompareIdentifiers
    };
  }
});

// packages/fix/src/main.ts
import { execFileSync } from "node:child_process";
import { appendFileSync, readFileSync, writeFileSync } from "node:fs";
import path from "node:path";

// packages/fix/src/github.ts
var GitHubError = class extends Error {
  constructor(status, message) {
    super(message);
    this.status = status;
  }
};
var TRIES = 3;
var PER_PAGE = 100;
var GitHub = class {
  constructor(api, graphql, repo, token, fetcher = fetch, pause = (ms) => new Promise((done) => setTimeout(done, ms))) {
    this.api = api;
    this.graphql = graphql;
    this.repo = repo;
    this.token = token;
    this.fetcher = fetcher;
    this.pause = pause;
  }
  headers() {
    return {
      accept: "application/vnd.github+json",
      authorization: `Bearer ${this.token}`,
      "user-agent": "briff-fix",
      "x-github-api-version": "2022-11-28"
    };
  }
  async call(method, path2, body) {
    for (let attempt = 1; ; attempt++) {
      const res = await this.fetcher(`${this.api}/repos/${this.repo}${path2}`, {
        method,
        headers: this.headers(),
        body: body === void 0 ? void 0 : JSON.stringify(body),
        signal: AbortSignal.timeout(3e4)
      });
      if (res.ok) return res.status === 204 ? void 0 : await res.json();
      if (method === "GET" && res.status >= 500 && attempt < TRIES) {
        await this.pause(attempt * 2e3);
        continue;
      }
      const { message } = await res.json().catch(() => ({}));
      throw new GitHubError(
        res.status,
        `GitHub answered ${res.status} to ${method} ${path2.split("?")[0]}: ${message ?? "no reason given"}`
      );
    }
  }
  async branchHead(branch) {
    try {
      const ref = await this.call("GET", `/git/ref/heads/${branch}`);
      return ref.object.sha;
    } catch (err) {
      if (err instanceof GitHubError && err.status === 404) return null;
      throw err;
    }
  }
  commit(sha) {
    return this.call("GET", `/git/commits/${sha}`);
  }
  /** The files a commit changed against its parent, with their new blob ids. */
  async changedFiles(commit) {
    const parent = await this.commit(commit.parents[0].sha);
    const [before, after] = await Promise.all([
      this.blobs(parent.tree.sha),
      this.blobs(commit.tree.sha)
    ]);
    return new Map([...after].filter(([path2, sha]) => before.get(path2) !== sha));
  }
  async blobs(tree) {
    const all = await this.call(
      "GET",
      `/git/trees/${tree}?recursive=1`
    );
    return new Map(all.tree.flatMap((t) => t.type === "blob" ? [[t.path, t.sha]] : []));
  }
  /** All of them: an update declined long ago is still declined. */
  async pulls(state, branch, base) {
    const found = [];
    for (let page = 1; ; page++) {
      const query = new URLSearchParams({
        state,
        base,
        head: `${this.repo.split("/")[0]}:${branch}`,
        per_page: String(PER_PAGE),
        page: String(page)
      });
      const pulls = await this.call("GET", `/pulls?${query}`);
      found.push(...pulls);
      if (pulls.length < PER_PAGE) return found;
    }
  }
  /** A commit on `parent` with the files changed. Without an author, GitHub signs it as the token's owner. */
  async createCommit(parent, files, message) {
    const base = await this.commit(parent);
    const tree = await this.call("POST", "/git/trees", {
      base_tree: base.tree.sha,
      tree: files.map((f) => ({ path: f.path, mode: "100644", type: "blob", content: f.text }))
    });
    const commit = await this.call("POST", "/git/commits", {
      message,
      tree: tree.sha,
      parents: [parent]
    });
    return commit.sha;
  }
  /**
   * Moves the branch from `from` to `to` (null: it does not exist), or fails when it is somewhere
   * else by now: a commit pushed in the meantime is never overwritten. REST has no such check.
   */
  async moveBranch(branch, from, to) {
    const { node_id: repositoryId } = await this.call("GET", "");
    const none = "0".repeat(40);
    const update = {
      name: `refs/heads/${branch}`,
      beforeOid: from ?? none,
      afterOid: to ?? none,
      force: true
    };
    const res = await this.fetcher(this.graphql, {
      method: "POST",
      headers: this.headers(),
      body: JSON.stringify({
        query: "mutation($input: UpdateRefsInput!) { updateRefs(input: $input) { clientMutationId } }",
        variables: { input: { repositoryId, refUpdates: [update] } }
      }),
      signal: AbortSignal.timeout(3e4)
    });
    const answer = await res.json().catch(() => ({}));
    const problem = answer.errors?.[0]?.message ?? (res.ok ? null : answer.message);
    if (!res.ok || problem)
      throw new GitHubError(
        res.status,
        `GitHub did not move the branch ${branch}: ${problem ?? "no reason given"}`
      );
  }
  openPull(title, body, head, base) {
    return this.call("POST", "/pulls", { title, body, head, base });
  }
  updatePull(number, change) {
    return this.call("PATCH", `/pulls/${number}`, change);
  }
  async comment(number, body) {
    await this.call("POST", `/issues/${number}/comments`, { body });
  }
};

// packages/fix/src/npm.ts
import { execFile } from "node:child_process";

// packages/fix/src/routine.ts
var import_semver4 = __toESM(require_semver2());

// packages/fix/src/lock.ts
var import_semver = __toESM(require_semver2());
var MODULES = "node_modules/";
function parseLock(text) {
  const data = JSON.parse(text);
  return data && typeof data.packages === "object" && data.packages !== null ? { packages: data.packages } : null;
}
function folderOf(path2) {
  const at = path2.lastIndexOf(MODULES);
  return at === -1 ? null : path2.slice(at + MODULES.length);
}
function installsOf(lock, name) {
  return Object.entries(lock.packages).flatMap(([path2, entry]) => {
    const folder = folderOf(path2);
    if (!folder || entry.link || !entry.version) return [];
    return (entry.name ?? folder) === name ? [{ path: path2, folder, version: entry.version }] : [];
  });
}
function resolveFrom(lock, from, folder) {
  let dir = from;
  for (; ; ) {
    const candidate = dir === "" ? `${MODULES}${folder}` : `${dir}/${MODULES}${folder}`;
    if (lock.packages[candidate]) return candidate;
    if (dir === "") return null;
    const at = dir.lastIndexOf(`/${MODULES}`);
    dir = at !== -1 ? dir.slice(0, at) : "";
  }
}
var SECTIONS = ["dependencies", "devDependencies", "optionalDependencies"];
var INSTALLED_SECTIONS = ["dependencies", "optionalDependencies", "peerDependencies"];
function dependentsOf(lock, target) {
  const wanted = folderOf(target);
  if (!wanted) return [];
  return Object.entries(lock.packages).flatMap(([path2, entry]) => {
    const folder = folderOf(path2);
    const sections = folder === null ? SECTIONS : INSTALLED_SECTIONS;
    return sections.flatMap((section) => {
      const spec = entry[section]?.[wanted];
      return spec !== void 0 && resolveFrom(lock, path2, wanted) === target ? [{ path: path2, folder, section, spec }] : [];
    });
  });
}
function accepts(spec, version2) {
  const range = /^npm:(?:@[^/]+\/)?[^@]+@(.+)$/.exec(spec)?.[1] ?? spec;
  return import_semver.default.validRange(range) !== null && import_semver.default.satisfies(version2, range);
}
function lineOf(version2) {
  const v = import_semver.default.parse(version2);
  if (!v) return version2;
  return v.major === 0 ? `0.${v.minor}` : String(v.major);
}
function peerConflicts(lock) {
  return Object.entries(lock.packages).flatMap(([path2, entry]) => {
    const folder = folderOf(path2);
    if (!folder) return [];
    return Object.entries(entry.peerDependencies ?? {}).flatMap(([peer, spec]) => {
      if (entry.peerDependenciesMeta?.[peer]?.optional) return [];
      const at = resolveFrom(lock, path2, peer);
      const version2 = at ? lock.packages[at].version : void 0;
      return import_semver.default.validRange(spec) && !(version2 && import_semver.default.satisfies(version2, spec)) ? [{ path: path2, name: entry.name ?? folder, peer, spec }] : [];
    });
  });
}
function directLines(lock) {
  const lines = /* @__PURE__ */ new Map();
  for (const [path2, entry] of Object.entries(lock.packages)) {
    if (folderOf(path2) !== null) continue;
    for (const name of SECTIONS.flatMap((s) => Object.keys(entry[s] ?? {}))) {
      const at = resolveFrom(lock, path2, name);
      const version2 = at ? lock.packages[at].version : void 0;
      if (version2) lines.set(`${path2}\0${name}`, { name, line: lineOf(version2) });
    }
  }
  return lines;
}

// packages/fix/src/manifest.ts
var import_semver2 = __toESM(require_semver2());
function raisedSpec(spec, version2) {
  const parts = /^(npm:(?:@[^/]+\/)?[^@]+@)?([\^~=]?)(.+)$/.exec(spec.trim());
  if (!parts || !import_semver2.default.valid(parts[3])) return null;
  return `${parts[1] ?? ""}${parts[2]}${version2}`;
}
var escaped = (text) => text.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
function replaceSpec(text, section, name, from, to) {
  const next = text.replace(
    new RegExp(`("${section}"\\s*:\\s*\\{)([^{}]*)(\\})`),
    (_, open, body, close) => open + body.replace(
      new RegExp(`("${escaped(name)}"\\s*:\\s*)"${escaped(from)}"`),
      (_match, key) => key + JSON.stringify(to)
    ) + close
  );
  try {
    const manifest = JSON.parse(next);
    return manifest[section]?.[name] === to ? next : null;
  } catch {
    return null;
  }
}

// packages/fix/src/plan.ts
var import_semver3 = __toESM(require_semver2());
var NPM_NAME = /^(?:@[a-z0-9~][a-z0-9._~-]*\/)?[a-z0-9~][a-z0-9._~-]*$/i;
var ADVISORY_ID = /^[A-Za-z0-9][A-Za-z0-9._:-]{0,99}$/;
var SEVERITY = /^[A-Z]{1,20}$/;
function record(value) {
  if (typeof value !== "object" || value === null || Array.isArray(value))
    throw new Error("Briff sent an answer this version of briff-fix does not understand.");
  return value;
}
function matching(value, pattern) {
  if (typeof value !== "string" || !pattern.test(value))
    throw new Error("Briff sent an answer this version of briff-fix does not understand.");
  return value;
}
function version(value) {
  const valid = typeof value === "string" ? import_semver3.default.valid(value) : null;
  if (!valid) throw new Error("Briff sent a version that is not one.");
  return valid;
}
var list = (value) => Array.isArray(value) ? value : [];
function advisories(value) {
  return list(value).map((entry) => {
    const a = record(entry);
    return {
      id: matching(a.id, ADVISORY_ID),
      severity: matching(a.severity, SEVERITY),
      exploited: a.exploited === true
    };
  });
}
function parsePlan(value) {
  const plan = record(value);
  if (plan.version !== 1) throw new Error("Update briff-fix: Briff answers in a newer format.");
  return {
    version: 1,
    repo: typeof plan.repo === "string" ? plan.repo : "",
    watched: plan.watched === true,
    fixes: list(plan.fixes).map((entry) => {
      const f = record(entry);
      return {
        package: matching(f.package, NPM_NAME),
        installed: version(f.installed),
        target: version(f.target),
        advisories: advisories(f.advisories)
      };
    }),
    manual: list(plan.manual).map((entry) => {
      const m = record(entry);
      return {
        package: matching(m.package, NPM_NAME),
        // Shown only, never installed: it may be a version npm would not accept.
        installed: matching(m.installed, /^[A-Za-z0-9.+_-]{1,100}$/),
        reason: m.reason === "malware" ? "malware" : "no_fix",
        advisories: advisories(m.advisories)
      };
    }),
    otherPackages: typeof plan.otherPackages === "number" ? plan.otherPackages : 0
  };
}

// packages/fix/src/routine.ts
var MIN_AGE_DAYS = 7;
var releasedBefore = (now) => new Date(now - MIN_AGE_DAYS * 864e5);
function parseReleases(value) {
  if (typeof value !== "object" || value === null) return null;
  const { versions, time, "dist-tags": tags } = value;
  const list2 = typeof versions === "string" ? [versions] : versions;
  if (!Array.isArray(list2) || typeof time !== "object" || time === null) return null;
  const latest = tags?.latest;
  return {
    versions: list2.filter((v) => typeof v === "string"),
    time,
    latest: typeof latest === "string" ? import_semver4.default.valid(latest) : null
  };
}
function newestOnLine(installed, releases, before, allowed = () => true) {
  const line = lineOf(installed);
  const { latest } = releases;
  const found = releases.versions.filter(
    (v) => import_semver4.default.valid(v) === v && import_semver4.default.prerelease(v) === null && lineOf(v) === line && import_semver4.default.gt(v, installed) && Date.parse(releases.time[v] ?? "") <= before.getTime() && // Published but not yet what `npm install` gives: a staged release.
    !(latest && lineOf(latest) === line && import_semver4.default.gt(v, latest)) && allowed(v)
  );
  return found.sort(import_semver4.default.rcompare)[0] ?? null;
}
function directInstalls(lock) {
  const found = /* @__PURE__ */ new Map();
  for (const [path2, entry] of Object.entries(lock.packages)) {
    if (folderOf(path2) !== null) continue;
    for (const [folder, spec] of SECTIONS.flatMap((s) => Object.entries(entry[s] ?? {}))) {
      const at = resolveFrom(lock, path2, folder);
      const install = at ? lock.packages[at] : void 0;
      if (!install?.version || install.link || import_semver4.default.valid(install.version) !== install.version)
        continue;
      if (import_semver4.default.prerelease(install.version) || !accepts(spec, install.version)) continue;
      const name = install.name ?? folder;
      if (!NPM_NAME.test(name)) continue;
      const key = `${name}\0${install.version}`;
      const known = found.get(key) ?? { package: name, installed: install.version, specs: [] };
      found.set(key, { ...known, specs: [...known.specs, spec] });
    }
  }
  return [...found.values()];
}
var PARALLEL = 8;
async function routineUpdates(lock, plan, releasesOf, before) {
  const vulnerable = new Set(
    [...plan.fixes, ...plan.manual].filter((f) => installsOf(lock, f.package).some((i) => i.version === f.installed)).map((f) => f.package)
  );
  const waiting = directInstalls(lock).filter((c) => !vulnerable.has(c.package)).sort((a, b) => a.package.localeCompare(b.package) || import_semver4.default.compare(a.installed, b.installed));
  const updates = [];
  const unknown = /* @__PURE__ */ new Set();
  let outage = false;
  const next = async (candidates) => {
    for (let c = candidates.shift(); c; c = candidates.shift()) {
      const releases = await releasesOf(c.package).catch((err) => {
        if (!/\bE40[134]\b/.test(String(err))) outage = true;
        return null;
      });
      if (!releases) unknown.add(c.package);
      const allowed = (v) => c.specs.every((s) => accepts(s, v) || raisedSpec(s, v));
      const target = releases && newestOnLine(c.installed, releases, before, allowed);
      if (!target) continue;
      updates.push({ package: c.package, installed: c.installed, target, advisories: [] });
    }
  };
  const queue = [...waiting];
  await Promise.all(Array.from({ length: PARALLEL }, () => next(queue)));
  const order = new Map(waiting.map((c, i) => [`${c.package}\0${c.installed}`, i]));
  const place = (u) => order.get(`${u.package}\0${u.installed}`) ?? 0;
  return {
    updates: updates.sort((a, b) => place(a) - place(b)),
    unknown: [...unknown].sort(),
    outage
  };
}

// packages/fix/src/npm.ts
var TIMEOUT_MS = 18e4;
function npmError(stderr) {
  const lines = stderr.split("\n").flatMap((line) => /^npm (?:error|ERR!) ?(.*)$/.exec(line.trim())?.[1]?.trim() ?? []).filter((line) => line && !/complete log|^A complete|\.log$/i.test(line));
  return lines.slice(0, 3).join(" ").slice(0, 300) || "npm failed";
}
function npmEnv(env) {
  const kept = Object.fromEntries(
    Object.entries(env).filter(([key]) => !/^(INPUT_|ACTIONS_|GITHUB_TOKEN$|GH_TOKEN$)/i.test(key))
  );
  return kept;
}
async function npmUpdate(cwd, names, before) {
  await npm(cwd, [
    "update",
    ...names,
    "--package-lock-only",
    "--ignore-scripts",
    "--no-save",
    "--no-audit",
    "--no-fund",
    ...before ? [`--before=${before.toISOString()}`] : []
  ]);
}
async function npmReleases(cwd, name) {
  return parseReleases(
    JSON.parse(await npm(cwd, ["view", name, "versions", "time", "dist-tags", "--json"]))
  );
}
function npm(cwd, args) {
  return new Promise((resolve, reject) => {
    execFile(
      process.platform === "win32" ? "npm.cmd" : "npm",
      args,
      { cwd, env: npmEnv(process.env), timeout: TIMEOUT_MS, maxBuffer: 64 * 1024 * 1024 },
      (err, stdout, stderr) => err ? reject(new Error(err.killed ? "npm took too long" : npmError(stderr))) : resolve(stdout)
    );
  });
}

// packages/fix/src/run.ts
import { createHash as createHash2 } from "node:crypto";

// packages/scan/src/dirs.ts
var MAX_DEPTH = 6;
var SKIP_DIRS = /* @__PURE__ */ new Set([
  "node_modules",
  "dist",
  "build",
  "out",
  "coverage",
  "vendor",
  "target",
  "Pods",
  "DerivedData",
  "deps",
  "_build",
  // Python virtualenvs and installed packages: their files describe what pip installed, not
  // what the project declares (`.venv` is already a dot-directory).
  "venv",
  "site-packages",
  "__pypackages__",
  // Test data: lockfiles, Dockerfiles and version files there describe nothing that runs.
  "__fixtures__",
  "fixtures",
  "testdata",
  "__mocks__"
]);
function isReached(dirs, maxDepth = MAX_DEPTH) {
  return dirs.length <= maxDepth && dirs.every((dir) => dir.length > 0 && !dir.startsWith(".") && !SKIP_DIRS.has(dir));
}

// packages/fix/src/report.ts
import { createHash } from "node:crypto";
var MAX_ROWS = 100;
var why = (advisories2) => {
  const shown = advisories2.slice(0, 5).map(
    (a) => `[${a.id}](https://osv.dev/vulnerability/${a.id}) (${a.severity.toLowerCase()}${a.exploited ? ", **used in attacks**" : ""})`
  );
  const more = advisories2.length - shown.length;
  return shown.join(", ") + (more > 0 ? ` and ${more} more` : "");
};
var code = (text) => `\`${text.replace(/[`\r\n|]/g, " ")}\``;
var where = (dir) => dir ? ` in ${code(dir)}` : "";
function reasonText(reason) {
  switch (reason.kind) {
    case "manifest":
      return `package.json asks for ${code(reason.spec)}; change it by hand`;
    case "held":
      return reason.by.length > 0 ? `held back by ${reason.by.slice(0, 3).map(code).join(", ")}, and no version npm may pick accepts the fix` : "npm kept the old version";
    case "major":
      return `npm would move ${code(reason.name)} to another major version`;
    case "peer":
      return `${code(reason.name)} would then need ${code(`${reason.peer}@${reason.spec}`)}; update them together by hand`;
    case "npm":
      return `npm could not do it: ${code(reason.message)}`;
    case "time":
      return "no time left in this run; the next one goes on";
  }
}
function fixKey(dir, fix) {
  return createHash("sha256").update(`${dir}\0${fix.package}\0${fix.installed}\0${fix.target}`).digest("hex").slice(0, 12);
}
var keysOf = (projects) => projects.flatMap((p) => p.applied.map((a) => fixKey(p.dir, a.fix))).sort();
var MARKER = /<!-- briff-fix ([0-9a-f,]*) -->/;
var markerOf = (keys) => `<!-- briff-fix ${keys.join(",")} -->`;
function markedKeys(body) {
  const found = MARKER.exec(body ?? "");
  return found ? found[1].split(",").filter(Boolean) : null;
}
function pullRequestBody(projects, manual, otherPackages, maxRows = MAX_ROWS, kind = "security") {
  const security = kind === "security";
  const updates = projects.flatMap(
    (p) => p.applied.map(
      ({ fix, to }) => [
        `| ${code(fix.package)}${where(p.dir)}`,
        fix.installed,
        to.join(", ") || "removed",
        ...security ? [why(fix.advisories)] : []
      ].join(" | ").concat(" |")
    )
  );
  const line = (dir, fix, text) => `- ${code(fix.package)} ${fix.installed}${where(dir)} ${security ? "needs" : "\u2192"} ${fix.target}: ${text}.${security ? ` ${why(fix.advisories)}` : ""}`;
  const byHand = [
    ...projects.flatMap(
      (p) => p.skipped.map(({ fix, reason }) => line(p.dir, fix, reasonText(reason)))
    ),
    ...projects.flatMap(
      (p) => p.declined.map((fix) => line(p.dir, fix, "its pull request was closed without merging"))
    ),
    ...manual.map(
      (m) => m.reason === "malware" ? `- ${code(m.package)} ${m.installed} is a **malicious release**: remove it and replace every secret it could read. ${why(m.advisories)}` : `- ${code(m.package)} ${m.installed} has no fix on its release line; read the advisory. ${why(m.advisories)}`
    )
  ];
  const moved = projects.flatMap(
    (p) => p.moved.map(
      (m) => `${code(m.name)}${where(p.dir)} ${m.from.join(", ") || "new"} \u2192 ${m.to.join(", ") || "removed"}`
    )
  );
  const listed = (rows) => [
    ...rows.slice(0, maxRows),
    ...rows.length > maxRows ? ["", `${rows.length - maxRows} more are in the job's summary.`] : []
  ];
  return [
    ...updates.length > 0 ? [
      security ? "These packages have known vulnerabilities in the installed version. The new versions stay on the same release line." : `Newer releases of the packages this project asks for, on the same release line and at least ${MIN_AGE_DAYS} days old. Packages with a known vulnerability get a pull request of their own.`,
      "",
      ...security ? ["| Package | From | To | Why |", "| --- | --- | --- | --- |"] : ["| Package | From | To |", "| --- | --- | --- |"],
      ...listed(updates)
    ] : ["Nothing could be updated automatically."],
    ...moved.length > 0 ? [
      "",
      "<details>",
      `<summary>${moved.length} other ${moved.length === 1 ? "package" : "packages"} moved with them, within the versions this project accepts</summary>`,
      "",
      ...listed(moved.map((m) => `- ${m}`)),
      "",
      "</details>"
    ] : [],
    ...byHand.length > 0 ? ["", "### Not in this pull request", "", ...listed(byHand)] : [],
    ...otherPackages > 0 ? [
      "",
      `${otherPackages} more ${otherPackages === 1 ? "package has" : "packages have"} open advisories outside npm; Briff lists them under Alerts.`
    ] : [],
    "",
    "---",
    "",
    "Opened by [briff-fix](https://github.com/metelabs/briff/tree/main/packages/fix), running in this repository's own workflow. It changed only `package.json` and `package-lock.json`, and ran no package's scripts. It updates this pull request while it is open; push a commit to it and briff-fix leaves it alone. Close it, and the same updates are not proposed again.",
    "",
    "If no checks started, approve them above or see [Checks do not start](https://github.com/metelabs/briff/tree/main/packages/fix#checks-do-not-start)."
  ].join("\n");
}

// packages/fix/src/update.ts
var import_semver5 = __toESM(require_semver2());
var LOCK = "package-lock.json";
var ROUNDS = 4;
var manifestOf = (path2) => path2 === "" ? "package.json" : `${path2}/package.json`;
function readLock(project) {
  const lock = parseLock(project.read(LOCK));
  if (!lock)
    throw new Error("package-lock.json has no packages list; update it with npm 7 or newer.");
  return lock;
}
var linesOf = (lock, name) => new Set(installsOf(lock, name).map((i) => lineOf(i.version)));
function versionsUsed(lock, name) {
  const used = /* @__PURE__ */ new Map();
  const byPath = (d, i) => `path\0${d.path}\0${i.folder}`;
  const byName = (d, i) => `name\0${d.folder}\0${i.folder}`;
  for (const install of installsOf(lock, name)) {
    for (const dependent of dependentsOf(lock, install.path)) {
      for (const key of [byPath(dependent, install), byName(dependent, install)])
        used.set(key, (used.get(key) ?? /* @__PURE__ */ new Set()).add(install.version));
    }
  }
  return (dependent, install) => used.get(byPath(dependent, install)) ?? (dependent.folder === null ? void 0 : used.get(byName(dependent, install))) ?? /* @__PURE__ */ new Set();
}
function crossedLine(before, after, name, targets) {
  const usedBefore = versionsUsed(before, name);
  return installsOf(after, name).some(
    (install) => dependentsOf(after, install.path).some((dependent) => {
      const old = [...usedBefore(dependent, install)];
      const line = lineOf(install.version);
      return old.length > 0 && !old.some((version2) => lineOf(version2) === line) && // An updated package that now asks for the other line made that choice itself.
      [...old, ...targets].some(
        (version2) => old.some((o) => lineOf(o) === lineOf(version2)) && accepts(dependent.spec, version2)
      );
    })
  );
}
function openFixes(lock, before, fixes) {
  return fixes.flatMap((fix) => {
    const known = new Set(installsOf(before, fix.package).map((i) => i.version));
    const used = versionsUsed(before, fix.package);
    const replaced = (install) => dependentsOf(lock, install.path).some((dependent) => {
      const old = used(dependent, install);
      return old.has(fix.installed) && !old.has(install.version);
    });
    return installsOf(lock, fix.package).filter(
      (i) => i.version === fix.installed || lineOf(i.version) === lineOf(fix.installed) && import_semver5.default.lt(i.version, fix.target) && (!known.has(i.version) || replaced(i))
    ).map((install) => ({ fix, install }));
  });
}
async function updatePackages(project, fixes) {
  const before = readLock(project);
  const lines = /* @__PURE__ */ new Map();
  const folders = /* @__PURE__ */ new Set();
  const holders = /* @__PURE__ */ new Set();
  const ask = (folder, name) => {
    folders.add(folder);
    if (!lines.has(name)) lines.set(name, linesOf(before, name));
  };
  let lock = before;
  for (let round = 0; round < ROUNDS; round++) {
    const open = openFixes(lock, before, fixes);
    if (open.length === 0) break;
    const size = folders.size;
    let edited = false;
    holders.clear();
    for (const { fix, install } of open) {
      ask(install.folder, fix.package);
      let level = [];
      for (const dependent of dependentsOf(lock, install.path)) {
        if (accepts(dependent.spec, fix.target)) continue;
        if (dependent.folder !== null) {
          level.push(dependent.path);
          const { name, version: version2 } = lock.packages[dependent.path];
          holders.add(`${name ?? dependent.folder}@${version2}`);
          continue;
        }
        if (dependent.section === "peerDependencies") continue;
        const file = manifestOf(dependent.path);
        const spec = raisedSpec(dependent.spec, fix.target);
        const next = spec && replaceSpec(project.read(file), dependent.section, install.folder, dependent.spec, spec);
        if (!next) return { kind: "manifest", spec: dependent.spec };
        project.write(file, next);
        edited = true;
      }
      const seen = /* @__PURE__ */ new Set();
      for (let depth = 0; depth <= round && level.length > 0; depth++) {
        for (const path2 of level) {
          seen.add(path2);
          const folder = folderOf(path2) ?? path2;
          ask(folder, lock.packages[path2].name ?? folder);
        }
        level = level.flatMap((path2) => dependentsOf(lock, path2)).flatMap((d) => d.folder !== null && !seen.has(d.path) ? [d.path] : []);
      }
    }
    if (round > 0 && folders.size === size && !edited) break;
    try {
      await project.npmUpdate([...folders]);
    } catch (err) {
      return { kind: "npm", message: err instanceof Error ? err.message : String(err) };
    }
    lock = readLock(project);
  }
  if (openFixes(lock, before, fixes).length > 0) return { kind: "held", by: [...holders].sort() };
  for (const [name, known2] of lines) {
    if ([...linesOf(lock, name)].some((line) => !known2.has(line))) return { kind: "major", name };
    const targets = fixes.filter((f) => f.package === name).map((f) => f.target);
    if (crossedLine(before, lock, name, targets)) return { kind: "major", name };
  }
  const direct = directLines(before);
  for (const [key, { name, line }] of directLines(lock)) {
    if ((direct.get(key)?.line ?? line) !== line) return { kind: "major", name };
  }
  const known = new Set(peerConflicts(before).map((c) => `${c.path}\0${c.peer}`));
  const conflict = peerConflicts(lock).find((c) => !known.has(`${c.path}\0${c.peer}`));
  if (conflict)
    return { kind: "peer", name: conflict.name, peer: conflict.peer, spec: conflict.spec };
  return null;
}
function byVersion(a, b) {
  return import_semver5.default.valid(a) && import_semver5.default.valid(b) ? import_semver5.default.compare(a, b) : a.localeCompare(b);
}
function versionsByName(lock) {
  const versions = /* @__PURE__ */ new Map();
  for (const [path2, { name, version: version2, link }] of Object.entries(lock.packages)) {
    const folder = folderOf(path2);
    if (!folder || link || !version2) continue;
    const real = name ?? folder;
    versions.set(real, (versions.get(real) ?? /* @__PURE__ */ new Set()).add(version2));
  }
  return new Map([...versions].map(([name, set]) => [name, [...set].sort(byVersion)]));
}
function movedPackages(before, after, fixed) {
  const from = versionsByName(before);
  const to = versionsByName(after);
  return [.../* @__PURE__ */ new Set([...from.keys(), ...to.keys()])].sort().map((name) => ({ name, from: from.get(name) ?? [], to: to.get(name) ?? [] })).filter((m) => !fixed.has(m.name) && m.from.join() !== m.to.join());
}
var needsAnother = (reason) => reason.kind === "peer" || reason.kind === "npm" && /\bERESOLVE\b/.test(reason.message);
async function applyFixes(project, planned, timeLeft = () => true, together = false) {
  const start = readLock(project);
  const present = planned.filter(
    (fix) => installsOf(start, fix.package).some((i) => i.version === fix.installed)
  );
  const manifests = Object.keys(start.packages).filter((path2) => !path2.includes("node_modules/")).map(manifestOf);
  const snapshot = () => new Map([LOCK, ...manifests].map((file) => [file, project.read(file)]));
  const attempt = async (names2) => {
    if (names2.length === 0) return [];
    const fixes = present.filter((f) => names2.includes(f.package));
    const saved = snapshot();
    const reason = timeLeft() ? await updatePackages(project, fixes) : { kind: "time" };
    if (!reason) return [];
    for (const [file, text] of saved) if (project.read(file) !== text) project.write(file, text);
    if (names2.length === 1 || reason.kind === "time") return fixes.map((fix) => ({ fix, reason }));
    const half = Math.ceil(names2.length / 2);
    return [...await attempt(names2.slice(0, half)), ...await attempt(names2.slice(half))];
  };
  const names = [...new Set(present.map((f) => f.package))];
  let skipped = [];
  if (together) {
    skipped = await attempt(names);
    const waiting = new Set(
      skipped.filter((s) => needsAnother(s.reason)).map((s) => s.fix.package)
    );
    if (waiting.size > 0)
      skipped = [
        ...skipped.filter((s) => !waiting.has(s.fix.package)),
        ...await attempt([...waiting])
      ];
  } else {
    for (const name of names) skipped.push(...await attempt([name]));
  }
  const end = readLock(project);
  const open = new Set(openFixes(end, start, present).map((o) => o.fix));
  const closed = present.filter((fix) => !open.has(fix));
  return {
    applied: closed.map((fix) => ({
      fix,
      to: [
        ...new Set(
          installsOf(end, fix.package).map((i) => i.version).filter((v) => lineOf(v) === lineOf(fix.installed) && import_semver5.default.gte(v, fix.target))
        )
      ].sort(import_semver5.default.compare)
    })),
    skipped: skipped.filter((s) => open.has(s.fix)),
    moved: movedPackages(start, end, new Set(closed.map((fix) => fix.package)))
  };
}

// packages/fix/src/run.ts
var KINDS = {
  security: {
    branch: "briff/security-updates",
    commit: "Security updates found by Briff",
    done: "These packages are no longer vulnerable here."
  },
  routine: {
    branch: "briff/routine-updates",
    commit: "Routine updates",
    done: "These packages are up to date here."
  }
};
var TRAILER = "Briff-Fix: true";
var UPDATE_MS = 10 * 6e4;
var lockDir = (path2) => {
  const dirs = path2.split("/");
  return dirs.pop() === "package-lock.json" && isReached(dirs) ? dirs.join("/") : null;
};
var within = (dir, path2) => dir ? `${dir}/${path2}` : path2;
var blobSha = (text) => {
  const bytes = Buffer.from(text, "utf8");
  return createHash2("sha1").update(`blob ${bytes.length}\0`).update(bytes).digest("hex");
};
async function updateProjects(workspace, plan, refused, kind, now) {
  const before = kind === "routine" ? releasedBefore(now()) : void 0;
  const unknown = /* @__PURE__ */ new Set();
  let outage = false;
  const until = now() + UPDATE_MS;
  const touched = /* @__PURE__ */ new Map();
  const read = (path2) => workspace.read(path2);
  const write = (path2, text) => {
    if (!touched.has(path2)) touched.set(path2, read(path2));
    workspace.write(path2, text);
  };
  const projects = [];
  const old = [];
  const manual = /* @__PURE__ */ new Set();
  for (const dir of workspace.files.flatMap((f) => lockDir(f) ?? [])) {
    const path2 = within(dir, "package-lock.json");
    const text = read(path2);
    const lock = parseLock(text);
    if (!lock) {
      old.push(path2);
      continue;
    }
    for (const m of kind === "security" ? plan.manual : []) {
      if (installsOf(lock, m.package).some((i) => i.version === m.installed)) manual.add(m);
    }
    touched.set(path2, text);
    const project = {
      read: (file) => read(within(dir, file)),
      write: (file, content) => write(within(dir, file), content),
      npmUpdate: (names) => workspace.npmUpdate(dir, names, before)
    };
    let planned = plan.fixes;
    if (before) {
      const found = await routineUpdates(lock, plan, (n) => workspace.releases(dir, n), before);
      planned = found.updates;
      for (const name of found.unknown) unknown.add(name);
      outage ||= found.outage;
    }
    const declined = planned.filter(
      (fix) => refused.has(fixKey(dir, fix)) && installsOf(lock, fix.package).some((i) => i.version === fix.installed)
    );
    const wanted = planned.filter((fix) => !refused.has(fixKey(dir, fix)));
    projects.push({
      dir,
      declined,
      ...await applyFixes(project, wanted, () => now() < until, kind === "routine")
    });
  }
  const files = [...touched].flatMap(([path2, before2]) => {
    const text = read(path2);
    return text === before2 ? [] : [{ path: path2, text }];
  });
  return { projects, manual: [...manual], files, old, unknown: [...unknown], outage };
}
async function run(plan, workspace, github, options, now = Date.now) {
  const say = (message, details2 = "", pullRequest = null) => ({
    message,
    details: details2,
    pullRequest
  });
  const { branch, commit: subject, done } = KINDS[options.kind];
  if (!plan.watched) return say(`Briff does not check ${plan.repo}: add it to a stream first.`);
  if (!workspace.files.some((f) => lockDir(f) !== null))
    return say("No package-lock.json here. briff-fix updates npm projects only.");
  const [open] = await github.pulls("open", branch, options.base);
  const head = await github.branchHead(branch);
  const last = head ? await github.commit(head) : null;
  if (last && !last.message.trimEnd().endsWith(TRAILER))
    return say(
      open ? `#${open.number} has a commit that is not from briff-fix, so it is left as it is.` : `The branch ${branch} has a commit that is not from briff-fix. Delete the branch to go on.`,
      "",
      open ?? null
    );
  const refused = new Set(
    (await github.pulls("closed", branch, options.base)).filter((p) => p.merged_at === null).flatMap((p) => markedKeys(p.body) ?? [])
  );
  const { projects, manual, files, old, unknown, outage } = await updateProjects(
    workspace,
    plan,
    refused,
    options.kind,
    now
  );
  const notes = [
    ...old.map(
      (path2) => `

\`${path2}\` was written by npm 6 or older; npm 7 or newer can update it.`
    ),
    ...unknown.length > 0 ? [
      `

The registry did not say which versions of these exist, or since when: ${unknown.map((n) => `\`${n}\``).join(", ")}.`
    ] : []
  ];
  const text = (rows) => pullRequestBody(
    projects,
    manual,
    options.kind === "security" ? plan.otherPackages : 0,
    rows,
    options.kind
  ) + notes.join("");
  const waiting = projects.some((p) => p.skipped.length + p.declined.length > 0) || manual.length > 0 || unknown.length > 0;
  const keys = keysOf(projects);
  const counted = `${keys.length} ${keys.length === 1 ? "update" : "updates"}`;
  const details = keys.length > 0 || waiting ? text(Infinity) : "";
  if (options.dryRun)
    return say(`Dry run: ${counted} would be proposed. Nothing was changed.`, details);
  if (open && outage)
    return say(
      `The registry did not answer for every package, so #${open.number} is left as it is.`,
      details,
      open
    );
  if (keys.length === 0 || files.length === 0) {
    const proposed = markedKeys(open?.body) ?? [];
    const failed = projects.flatMap((p) => p.skipped.map((s) => fixKey(p.dir, s.fix)));
    if (open ? failed.some((key) => proposed.includes(key)) : failed.length > 0)
      return say("No update could be made; see the reasons below.", details, open ?? null);
    if (!open)
      return say(
        projects.some((p) => p.declined.length > 0) ? "These updates were closed without merging, so they are not proposed again." : manual.length > 0 ? "Nothing to update automatically." : "Nothing to update.",
        details
      );
    await github.updatePull(open.number, { body: done });
    await github.comment(open.number, "Closed by briff-fix: nothing is left to update.");
    await github.updatePull(open.number, { state: "closed" });
    await github.moveBranch(branch, head, null);
    return say(`Closed #${open.number}: nothing is left to update.`, details);
  }
  const body = `${text()}

${markerOf(keys)}`;
  const current = open && last ? await github.changedFiles(last) : null;
  const same = current !== null && JSON.stringify(markedKeys(open?.body)) === JSON.stringify(keys) && // A file the default branch has caught up with must leave the pull request too.
  current.size === files.length && files.every((f) => current.get(f.path) === blobSha(f.text));
  if (!same) {
    const commit = await github.createCommit(
      workspace.head,
      files,
      `${options.title}

${subject}: ${keys.length}.

${TRAILER}`
    );
    await github.moveBranch(branch, head, commit);
  }
  if (!open) {
    const made = await github.openPull(options.title, body, branch, options.base);
    return say(`Opened #${made.number} with ${counted}.`, details, made);
  }
  if (open.body !== body) await github.updatePull(open.number, { body });
  return say(same ? `#${open.number} is up to date.` : `Updated #${open.number}.`, details, open);
}

// packages/fix/src/main.ts
var input = (name) => (process.env[`INPUT_${name.toUpperCase()}`] ?? "").trim();
var git = (cwd, ...args) => execFileSync("git", args, { cwd, encoding: "utf8", maxBuffer: 256 * 1024 * 1024 });
var command = (text) => text.replace(/%/g, "%25").replace(/\r/g, "%0D").replace(/\n/g, "%0A");
async function askBriff(url, token, repo) {
  const address = new URL("/api/fixes", url);
  address.searchParams.set("repo", repo);
  if (address.protocol !== "https:" && !["localhost", "127.0.0.1"].includes(address.hostname))
    throw new Error("briff-url must start with https://: the token goes there.");
  for (let attempt = 1; ; attempt++) {
    let failure;
    try {
      const res = await fetch(address, {
        headers: { authorization: `Bearer ${token}`, "user-agent": "briff-fix" },
        redirect: "error",
        signal: AbortSignal.timeout(3e4)
      });
      if (res.ok) return parsePlan(await res.json());
      if (res.status === 401)
        throw new Refused(
          "Briff refused the token. briff-token must be a read token (Settings \u2192 Coding agents) whose creator is still a member."
        );
      if (res.status === 404)
        throw new Refused(
          `Briff has no repo named ${repo}. Connect it, or give its name in Briff as the input "repo".`
        );
      failure = `Briff answered ${res.status}`;
      if (res.status < 500) throw new Refused(failure);
    } catch (err) {
      if (err instanceof Refused || attempt === 3) throw err;
      failure = err instanceof Error ? err.message : String(err);
    }
    if (attempt === 3) throw new Error(failure);
    await new Promise((done) => setTimeout(done, attempt * 5e3));
  }
}
var Refused = class extends Error {
};
function defaultBranch() {
  const event = JSON.parse(readFileSync(process.env.GITHUB_EVENT_PATH ?? "", "utf8"));
  const name = event.repository?.default_branch;
  if (!name) throw new Error("The workflow's event does not name the default branch.");
  if (process.env.GITHUB_REF !== `refs/heads/${name}`)
    throw new Error(
      `Run briff-fix on ${name} only (on: schedule or workflow_dispatch), not on ${process.env.GITHUB_REF}.`
    );
  return name;
}
var TITLES = {
  security: "fix(deps): update vulnerable packages",
  routine: "chore(deps): update packages"
};
async function main() {
  const token = input("briff-token");
  if (!token) throw new Error("briff-token is empty. Is the secret set for this repository?");
  const kind = input("updates") || "security";
  if (kind !== "security" && kind !== "routine")
    throw new Error(`updates must be "security" or "routine", not "${kind}".`);
  const base = defaultBranch();
  const root = process.env.GITHUB_WORKSPACE ?? process.cwd();
  let head;
  try {
    head = git(root, "rev-parse", "HEAD").trim();
  } catch {
    throw new Error("The repository is not checked out. Add actions/checkout before briff-fix.");
  }
  if (git(root, "status", "--porcelain", "--untracked-files=no").trim())
    throw new Error("Files were changed before briff-fix ran. Give it a job of its own.");
  const plan = await askBriff(input("briff-url"), token, input("repo"));
  const workspace = {
    head,
    files: git(root, "ls-files", "-z").split("\0").filter(Boolean),
    read: (file) => readFileSync(path.join(root, file), "utf8"),
    write: (file, text) => writeFileSync(path.join(root, file), text),
    npmUpdate: (dir, names, before) => npmUpdate(path.join(root, dir), names, before),
    releases: (dir, name) => npmReleases(path.join(root, dir), name)
  };
  const outcome = await run(
    plan,
    workspace,
    new GitHub(
      process.env.GITHUB_API_URL ?? "https://api.github.com",
      process.env.GITHUB_GRAPHQL_URL ?? "https://api.github.com/graphql",
      process.env.GITHUB_REPOSITORY ?? "",
      input("github-token")
    ),
    {
      base,
      kind,
      title: input("title").replace(/\s+/g, " ") || TITLES[kind],
      dryRun: input("dry-run") === "true"
    }
  );
  console.log(outcome.message);
  if (process.env.GITHUB_STEP_SUMMARY)
    appendFileSync(
      process.env.GITHUB_STEP_SUMMARY,
      `### briff-fix

${outcome.message}

${outcome.details}
`
    );
  if (process.env.GITHUB_OUTPUT)
    appendFileSync(
      process.env.GITHUB_OUTPUT,
      `pull-request-url=${outcome.pullRequest?.html_url ?? ""}
`
    );
}
function hint(message) {
  return /not permitted to create/i.test(message) ? `${message} Turn it on: the repository's Settings \u2192 Actions \u2192 General \u2192 Workflow permissions \u2192 Allow GitHub Actions to create and approve pull requests.` : message;
}
main().catch((err) => {
  console.log(
    `::error title=briff-fix::${command(hint(err instanceof Error ? err.message : String(err)))}`
  );
  process.exitCode = 1;
});
/*! Bundled dependency semver (ISC licence):
The ISC License

Copyright (c) Isaac Z. Schlueter and Contributors

Permission to use, copy, modify, and/or distribute this software for any
purpose with or without fee is hereby granted, provided that the above
copyright notice and this permission notice appear in all copies.

THE SOFTWARE IS PROVIDED "AS IS" AND THE AUTHOR DISCLAIMS ALL WARRANTIES
WITH REGARD TO THIS SOFTWARE INCLUDING ALL IMPLIED WARRANTIES OF
MERCHANTABILITY AND FITNESS. IN NO EVENT SHALL THE AUTHOR BE LIABLE FOR
ANY SPECIAL, DIRECT, INDIRECT, OR CONSEQUENTIAL DAMAGES OR ANY DAMAGES
WHATSOEVER RESULTING FROM LOSS OF USE, DATA OR PROFITS, WHETHER IN AN
ACTION OF CONTRACT, NEGLIGENCE OR OTHER TORTIOUS ACTION, ARISING OUT OF OR
IN CONNECTION WITH THE USE OR PERFORMANCE OF THIS SOFTWARE.
*/
