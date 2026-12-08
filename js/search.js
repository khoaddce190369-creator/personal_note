/* ============================================
   Smart Search Engine — Google + Grep Hybrid
   Supports:
   - Full-text + line-by-line Grep snippets with line numbers
   - Google operators: "exact phrase", -exclude, OR,
     tag:, folder:/cat:, type:, title:, code:, is:pinned
   - Regex mode (/pattern/flags or toggle) & Case-sensitive
   - Vietnamese accent-insensitive highlighting with exact offsets
   ============================================ */
(function (root) {
  'use strict';

  var UtilsRef = root.Utils || (typeof require === 'function' ? require('./utils.js') : null);
  var SearchEngine = {};

  /* Map each character of original string to accent-stripped lowercase string + index map */
  function buildNormalizedMap(str, caseSensitive) {
    var src = String(str || '');
    var norm = '';
    var origStart = [];
    var origEnd = [];

    for (var i = 0; i < src.length; i++) {
      var ch = src[i];
      var mapped = ch;
      if (!caseSensitive) {
        mapped = ch.replace(/đ/g, 'd').replace(/Đ/g, 'D').normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLowerCase();
      }
      if (mapped.length === 0) {
        // Combining mark attached to previous character: extend previous origEnd
        if (origEnd.length > 0) {
          origEnd[origEnd.length - 1] = i + 1;
        }
        continue;
      }
      for (var j = 0; j < mapped.length; j++) {
        norm += mapped[j];
        origStart.push(i);
        origEnd.push(i + 1);
      }
    }
    return { norm: norm, origStart: origStart, origEnd: origEnd };
  }

  function normalizeTerm(term, caseSensitive) {
    if (caseSensitive) return String(term || '');
    return String(term || '')
      .replace(/đ/g, 'd')
      .replace(/Đ/g, 'D')
      .normalize('NFD')
      .replace(/[\u0300-\u036f]/g, '')
      .toLowerCase();
  }

  /* Find all non-overlapping [start, end] ranges in original text */
  function findMatchRanges(text, matcher, caseSensitive) {
    var src = String(text || '');
    if (!src) return [];
    var ranges = [];

    if (matcher.regex) {
      var flags = matcher.regex.flags.indexOf('g') >= 0 ? matcher.regex.flags : matcher.regex.flags + 'g';
      var rx = new RegExp(matcher.regex.source, flags);
      var m;
      var guard = 0;
      while ((m = rx.exec(src)) !== null && guard < 200) {
        guard++;
        if (m[0].length === 0) {
          rx.lastIndex++;
          continue;
        }
        ranges.push([m.index, m.index + m[0].length]);
      }
      return ranges;
    }

    var needle = normalizeTerm(matcher.term, caseSensitive);
    if (!needle) return [];

    var map = buildNormalizedMap(src, caseSensitive);
    var pos = 0;
    while (pos <= map.norm.length - needle.length) {
      var idx = map.norm.indexOf(needle, pos);
      if (idx < 0) break;
      var s = map.origStart[idx];
      var e = map.origEnd[idx + needle.length - 1];
      ranges.push([s, e]);
      pos = idx + needle.length;
    }
    return ranges;
  }

  /* Merge overlapping ranges */
  function mergeRanges(ranges) {
    if (!ranges.length) return [];
    var sorted = ranges.slice().sort(function (a, b) {
      return a[0] - b[0] || a[1] - b[1];
    });
    var merged = [sorted[0].slice()];
    for (var i = 1; i < sorted.length; i++) {
      var prev = merged[merged.length - 1];
      var curr = sorted[i];
      if (curr[0] <= prev[1]) {
        prev[1] = Math.max(prev[1], curr[1]);
      } else {
        merged.push(curr.slice());
      }
    }
    return merged;
  }

  /* Render safe HTML with <mark class="search-hl"> around matched ranges */
  SearchEngine.highlightRanges = function (text, ranges) {
    var src = String(text || '');
    if (!ranges || !ranges.length) return UtilsRef.escapeHtml(src);
    var merged = mergeRanges(ranges);
    var out = '';
    var cursor = 0;
    for (var i = 0; i < merged.length; i++) {
      var r = merged[i];
      if (r[0] > cursor) {
        out += UtilsRef.escapeHtml(src.slice(cursor, r[0]));
      }
      out += '<mark class="search-hl">' + UtilsRef.escapeHtml(src.slice(r[0], r[1])) + '</mark>';
      cursor = r[1];
    }
    if (cursor < src.length) {
      out += UtilsRef.escapeHtml(src.slice(cursor));
    }
    return out;
  };

  /* Build centered snippet around first match if line is long */
  SearchEngine.formatLineSnippet = function (lineText, ranges, maxLen) {
    maxLen = maxLen || 160;
    var src = String(lineText || '');
    if (src.length <= maxLen) {
      return SearchEngine.highlightRanges(src, ranges);
    }
    var firstStart = ranges && ranges.length ? ranges[0][0] : 0;
    var winStart = Math.max(0, firstStart - Math.floor(maxLen * 0.35));
    var winEnd = Math.min(src.length, winStart + maxLen);
    if (winEnd - winStart < maxLen && winStart > 0) {
      winStart = Math.max(0, winEnd - maxLen);
    }
    var slice = src.slice(winStart, winEnd);
    var shiftedRanges = (ranges || [])
      .map(function (r) { return [r[0] - winStart, r[1] - winStart]; })
      .filter(function (r) { return r[1] > 0 && r[0] < slice.length; })
      .map(function (r) { return [Math.max(0, r[0]), Math.min(slice.length, r[1])]; });

    var prefix = winStart > 0 ? '...' : '';
    var suffix = winEnd < src.length ? '...' : '';
    return prefix + SearchEngine.highlightRanges(slice, shiftedRanges) + suffix;
  };

  /* Tokenize query supporting quotes, -negation, field:val, and OR */
  function tokenize(raw) {
    var tokens = [];
    var i = 0;
    var len = raw.length;

    while (i < len) {
      while (i < len && /\s/.test(raw[i])) i++;
      if (i >= len) break;

      var neg = false;
      if (raw[i] === '-' && i + 1 < len && !/\s/.test(raw[i + 1])) {
        neg = true;
        i++;
      }

      if (raw[i] === '"') {
        i++;
        var phrase = '';
        while (i < len && raw[i] !== '"') {
          phrase += raw[i++];
        }
        if (i < len && raw[i] === '"') i++;
        if (phrase) tokens.push({ type: 'phrase', value: phrase, neg: neg });
        continue;
      }

      var word = '';
      while (i < len && !/\s/.test(raw[i])) {
        if (raw[i] === '"') {
          i++;
          while (i < len && raw[i] !== '"') word += raw[i++];
          if (i < len && raw[i] === '"') i++;
        } else {
          word += raw[i++];
        }
      }

      if (!neg && word === 'OR') {
        tokens.push({ type: 'or' });
        continue;
      }

      var colonIdx = word.indexOf(':');
      if (colonIdx > 0 && colonIdx < word.length - 1) {
        var field = word.slice(0, colonIdx).toLowerCase();
        var val = word.slice(colonIdx + 1);
        if (['tag', 'cat', 'folder', 'type', 'title', 'code', 'is', 'ext'].indexOf(field) >= 0) {
          tokens.push({ type: 'field', field: field, value: val, neg: neg });
          continue;
        }
      }

      if (word.length > 1 && word[0] === '#' && !neg) {
        tokens.push({ type: 'field', field: 'tag', value: word.slice(1), neg: false });
        continue;
      }

      if (word) {
        tokens.push({ type: 'term', value: word, neg: neg });
      }
    }
    return tokens;
  }

  SearchEngine.parseQuery = function (rawQuery, options) {
    options = options || {};
    var q = String(rawQuery || '').trim();
    var caseSensitive = !!options.caseSensitive;
    var isRegex = !!options.isRegex;
    var grepMode = !!options.grepMode;

    if (!q) {
      return { empty: true, raw: '', error: null, orBranches: [], excludes: [], filters: [] };
    }

    // Auto-detect /pattern/flags syntax
    if (!isRegex && q.length >= 2 && q[0] === '/') {
      var lastSlash = q.lastIndexOf('/');
      if (lastSlash > 0) {
        var pattern = q.slice(1, lastSlash);
        var flags = q.slice(lastSlash + 1);
        if (/^[gimsuy]*$/.test(flags)) {
          isRegex = true;
          q = pattern;
          if (flags.indexOf('i') >= 0) caseSensitive = false;
          else if (pattern) caseSensitive = caseSensitive || false;
          // Respect explicit 'i' or default caseSensitive
          var rxFlags = flags.replace(/g/g, '');
          if (!caseSensitive && rxFlags.indexOf('i') < 0 && flags.length === 0) {
            rxFlags += 'i';
          }
          try {
            var autoRx = new RegExp(q, rxFlags);
            return {
              empty: false,
              raw: rawQuery,
              isRegex: true,
              caseSensitive: caseSensitive,
              grepMode: true,
              error: null,
              orBranches: [[{ regex: autoRx, term: q }]],
              excludes: [],
              filters: []
            };
          } catch (err) {
            return { empty: false, raw: rawQuery, isRegex: true, error: 'Regex không hợp lệ: ' + err.message, orBranches: [], excludes: [], filters: [] };
          }
        }
      }
    }

    if (isRegex) {
      try {
        var rx = new RegExp(q, caseSensitive ? '' : 'i');
        return {
          empty: false,
          raw: rawQuery,
          isRegex: true,
          caseSensitive: caseSensitive,
          grepMode: true,
          error: null,
          orBranches: [[{ regex: rx, term: q }]],
          excludes: [],
          filters: []
        };
      } catch (err) {
        return { empty: false, raw: rawQuery, isRegex: true, error: 'Regex không hợp lệ: ' + err.message, orBranches: [], excludes: [], filters: [] };
      }
    }

    if (grepMode) {
      return {
        empty: false,
        raw: rawQuery,
        isRegex: false,
        caseSensitive: caseSensitive,
        grepMode: true,
        error: null,
        orBranches: [[{ term: q }]],
        excludes: [],
        filters: []
      };
    }

    var tokens = tokenize(q);
    var orBranches = [[]];
    var excludes = [];
    var filters = [];

    tokens.forEach(function (tok) {
      if (tok.type === 'or') {
        if (orBranches[orBranches.length - 1].length > 0) {
          orBranches.push([]);
        }
        return;
      }
      if (tok.type === 'field') {
        filters.push(tok);
        return;
      }
      if (tok.neg) {
        excludes.push({ term: tok.value });
        return;
      }
      orBranches[orBranches.length - 1].push({ term: tok.value });
    });

    // Clean empty trailing OR branches
    orBranches = orBranches.filter(function (b) { return b.length > 0; });

    return {
      empty: false,
      raw: rawQuery,
      isRegex: false,
      caseSensitive: caseSensitive,
      grepMode: false,
      error: null,
      orBranches: orBranches,
      excludes: excludes,
      filters: filters,
      hasOperators: tokens.some(function (t) { return t.neg || t.type === 'or' || t.type === 'field' || t.type === 'phrase'; })
    };
  };

  function matchFieldFilter(file, f) {
    var val = normalizeTerm(f.value, false);
    var hit = false;
    switch (f.field) {
      case 'tag':
        hit = (file.tags || []).some(function (t) { return normalizeTerm(t, false).indexOf(val) >= 0; });
        break;
      case 'cat':
      case 'folder':
        hit = normalizeTerm(file.categoryId, false).indexOf(val) >= 0
          || normalizeTerm(file.categoryName, false).indexOf(val) >= 0;
        break;
      case 'type':
        var fileType = normalizeTerm(file.type, false);
        if (val === 'doc' || val === 'note') hit = fileType === 'knowledge' || file.isDoc;
        else hit = fileType.indexOf(val) >= 0;
        break;
      case 'title':
        hit = normalizeTerm(file.title, false).indexOf(val) >= 0
          || normalizeTerm(file.filename, false).indexOf(val) >= 0;
        break;
      case 'code':
        hit = normalizeTerm(file.code, false).indexOf(val) >= 0;
        break;
      case 'is':
        if (val === 'pinned' || val === 'pin') hit = !!file.pinned;
        break;
      case 'ext':
        hit = normalizeTerm(file.filename, false).endsWith('.' + val.replace(/^\./, ''));
        break;
    }
    return f.neg ? !hit : hit;
  }

  function fileContainsMatcher(file, matcher, caseSensitive) {
    var fields = [file.title, file.filename, file.categoryName, (file.tags || []).join(' '), file.content, file.code, file.notes];
    for (var i = 0; i < fields.length; i++) {
      if (findMatchRanges(fields[i], matcher, caseSensitive).length > 0) return true;
    }
    return false;
  }

  function collectLineMatches(file, matchers, caseSensitive) {
    var lineMatches = [];
    var totalHits = 0;

    function scanBlock(text, section) {
      if (!text) return;
      var lines = String(text).split('\n');
      for (var ln = 0; ln < lines.length; ln++) {
        var line = lines[ln];
        if (!line.trim()) continue;
        var allRanges = [];
        for (var m = 0; m < matchers.length; m++) {
          var r = findMatchRanges(line, matchers[m], caseSensitive);
          if (r.length) allRanges = allRanges.concat(r);
        }
        if (allRanges.length) {
          totalHits += allRanges.length;
          if (lineMatches.length < 6) {
            lineMatches.push({
              section: section,
              lineNum: ln + 1,
              text: line,
              ranges: mergeRanges(allRanges)
            });
          }
        }
      }
    }

    scanBlock(file.code, 'code');
    scanBlock(file.content, 'content');
    scanBlock(file.notes, 'notes');

    return { lineMatches: lineMatches, totalHits: totalHits };
  }

  SearchEngine.searchFiles = function (files, rawQuery, options) {
    options = options || {};
    var parsed = SearchEngine.parseQuery(rawQuery, options);

    if (parsed.error) {
      return { results: [], error: parsed.error, query: parsed };
    }

    if (parsed.empty) {
      return {
        results: files.map(function (f) {
          return { file: f, score: f.pinned ? 10 : 0, titleRanges: [], lineMatches: [], totalLineHits: 0, isFuzzy: false };
        }),
        error: null,
        query: parsed
      };
    }

    var caseSensitive = parsed.caseSensitive;
    var results = [];

    files.forEach(function (file) {
      // 1. Check all field filters (AND)
      for (var fi = 0; fi < parsed.filters.length; fi++) {
        if (!matchFieldFilter(file, parsed.filters[fi])) return;
      }

      // 2. Check all excludes
      for (var ei = 0; ei < parsed.excludes.length; ei++) {
        if (fileContainsMatcher(file, parsed.excludes[ei], caseSensitive)) return;
      }

      // 3. If no positive text branches (e.g. only tag:nmap), pass!
      if (!parsed.orBranches.length) {
        results.push({
          file: file,
          score: file.pinned ? 10 : 1,
          titleRanges: [],
          lineMatches: [],
          totalLineHits: 0,
          isFuzzy: false
        });
        return;
      }

      // 4. Match at least one OR branch (each branch is AND of matchers)
      var matchedBranch = null;
      for (var bi = 0; bi < parsed.orBranches.length; bi++) {
        var branch = parsed.orBranches[bi];
        var allHit = true;
        for (var mi = 0; mi < branch.length; mi++) {
          if (!fileContainsMatcher(file, branch[mi], caseSensitive)) {
            allHit = false;
            break;
          }
        }
        if (allHit) {
          matchedBranch = branch;
          break;
        }
      }

      if (!matchedBranch) return;

      // Collect all matchers from satisfied branches for highlighting & scoring
      var activeMatchers = [];
      parsed.orBranches.forEach(function (b) {
        b.forEach(function (m) { activeMatchers.push(m); });
      });

      var titleRanges = [];
      var score = file.pinned ? 5 : 0;

      activeMatchers.forEach(function (m) {
        var tr = findMatchRanges(file.title, m, caseSensitive);
        if (tr.length) {
          titleRanges = titleRanges.concat(tr);
          score += 60;
          if (!m.regex && normalizeTerm(file.title, caseSensitive) === normalizeTerm(m.term, caseSensitive)) {
            score += 80;
          }
        }
        if (findMatchRanges(file.filename, m, caseSensitive).length) score += 45;
        if ((file.tags || []).some(function (t) { return findMatchRanges(t, m, caseSensitive).length > 0; })) score += 40;
        if (findMatchRanges(file.categoryName, m, caseSensitive).length) score += 20;
      });

      var scanned = collectLineMatches(file, activeMatchers, caseSensitive);
      score += Math.min(scanned.totalHits * 12, 80);

      results.push({
        file: file,
        score: score,
        titleRanges: mergeRanges(titleRanges),
        lineMatches: scanned.lineMatches,
        totalLineHits: scanned.totalHits,
        isFuzzy: false
      });
    });

    // 5. Optional fuzzy fallback if 0 strict matches and plain short query
    if (!results.length && !parsed.isRegex && !parsed.grepMode && !parsed.hasOperators && parsed.raw.trim().length >= 3) {
      var qRaw = parsed.raw.trim();
      files.forEach(function (file) {
        var hitTitle = UtilsRef.fuzzyMatch(qRaw, file.title);
        var hitTags = (file.tags || []).some(function (t) { return UtilsRef.fuzzyMatch(qRaw, t); });
        var hitCode = UtilsRef.fuzzyMatch(qRaw, file.code);
        if (hitTitle || hitTags || hitCode) {
          results.push({
            file: file,
            score: (hitTitle ? 20 : 5) + (hitTags ? 10 : 0),
            titleRanges: [],
            lineMatches: [],
            totalLineHits: 0,
            isFuzzy: true
          });
        }
      });
    }

    results.sort(function (a, b) {
      if (b.score !== a.score) return b.score - a.score;
      return (b.file.updatedAt || 0) - (a.file.updatedAt || 0);
    });

    return { results: results, error: null, query: parsed };
  };

  root.SearchEngine = SearchEngine;
  if (typeof module !== 'undefined' && module.exports) {
    module.exports = SearchEngine;
  }
})(typeof window !== 'undefined' ? window : globalThis);
