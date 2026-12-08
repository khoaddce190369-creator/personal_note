/* ============================================
   Markdown Renderer — Fast, Safe, Zero-Dependency
   Supports: headings, bold, italic, strikethrough,
   links (XSS-safe), checklists, lists, code blocks
   with copy button, blockquotes, tables, hr
   ============================================ */
(function (root) {
  'use strict';

  var UtilsRef = root.Utils || (typeof require === 'function' ? require('./utils.js') : null);
  var Markdown = {};

  function esc(str) {
    return String(str)
      .replace(/&/g, '&amp;')
      .replace(/</g, '&lt;')
      .replace(/>/g, '&gt;')
      .replace(/"/g, '&quot;');
  }

  function sanitizeUrl(url) {
    var trimmed = String(url || '').trim();
    if (/^(https?:\/\/|\/|#)/i.test(trimmed)) {
      return trimmed.replace(/"/g, '&quot;');
    }
    return '';
  }

  /* Inline formatting — runs AFTER esc() */
  function inline(text) {
    var codes = [];
    var protectedText = text.replace(/`([^`]+)`/g, function (match, codeContent) {
      codes.push('<code class="md-inline-code">' + codeContent + '</code>');
      return '\u0001' + (codes.length - 1) + '\u0002';
    });

    /* Protect links before bold/italic */
    var links = [];
    protectedText = protectedText.replace(/\[([^\]]+)\]\(([^)]+)\)/g, function (match, label, rawUrl) {
      var safe = sanitizeUrl(rawUrl);
      if (!safe) return label;
      var target = /^https?:\/\//i.test(safe) ? ' target="_blank" rel="noopener noreferrer"' : '';
      links.push('<a class="md-link" href="' + safe + '"' + target + '>' + label + '</a>');
      return '\u0003' + (links.length - 1) + '\u0004';
    });

    var rendered = protectedText
      .replace(/\*\*\*([^*]+)\*\*\*/g, '<strong><em>$1</em></strong>')
      .replace(/\*\*([^*]+)\*\*/g, '<strong>$1</strong>')
      .replace(/(^|[^a-zA-Z0-9])__([^_]+)__(?=$|[^a-zA-Z0-9])/g, '$1<strong>$2</strong>')
      .replace(/~~([^~]+)~~/g, '<del>$1</del>')
      .replace(/\*([^*\n]+)\*/g, '<em>$1</em>')
      .replace(/(^|[^a-zA-Z0-9])_([^_]+)_(?=$|[^a-zA-Z0-9])/g, '$1<em>$2</em>');

    rendered = rendered.replace(/\u0003(\d+)\u0004/g, function (match, idx) {
      return links[parseInt(idx, 10)];
    });
    rendered = rendered.replace(/\u0001(\d+)\u0002/g, function (match, idx) {
      return codes[parseInt(idx, 10)];
    });

    return rendered;
  }

  function isTableSep(line) {
    return /^\|[\s\-:|]+\|/.test(line);
  }

  var slugCounts = {};
  function slugify(text) {
    var s = (text || '').toLowerCase()
      .replace(/đ/g, 'd')
      .normalize('NFD')
      .replace(/[\u0300-\u036f]/g, '')
      .replace(/[^a-z0-9\s-]/g, '')
      .replace(/[\s-]+/g, '-')
      .replace(/^-+|-+$/g, '');
    if (!slugCounts[s]) slugCounts[s] = 0;
    var count = slugCounts[s]++;
    return count === 0 ? s : s + '-' + count;
  }

  Markdown.render = function (text) {
    if (!text) return '';
    slugCounts = {};

    var lines = String(text).replace(/\r\n/g, '\n').split('\n');
    var html = '';
    var i = 0;
    var inUl = false, inOl = false, inBq = false, inTable = false, tableBodyOpen = false;

    function closeUl()    { if (inUl) { html += '</ul>'; inUl = false; } }
    function closeOl()    { if (inOl) { html += '</ol>'; inOl = false; } }
    function closeBq()    { if (inBq) { html += '</blockquote>'; inBq = false; } }
    function closeTable() {
      if (inTable) {
        if (tableBodyOpen) html += '</tbody>';
        html += '</table></div>';
        inTable = false; tableBodyOpen = false;
      }
    }
    function closeLists() { closeUl(); closeOl(); }
    function closeAll()   { closeLists(); closeBq(); closeTable(); }

    var copyIcon = UtilsRef && UtilsRef.icon ? UtilsRef.icon('copy', 13) : '';

    while (i < lines.length) {
      var line = lines[i];

      /* ---- Fenced Code Block ---- */
      if (/^```/.test(line)) {
        closeAll();
        var lang = line.slice(3).trim();
        var rawCodeLines = [];
        var escCodeLines = [];
        i++;
        while (i < lines.length && !/^```/.test(lines[i])) {
          rawCodeLines.push(lines[i]);
          escCodeLines.push(esc(lines[i]));
          i++;
        }
        var rawCode = rawCodeLines.join('\n');
        var attrCode = UtilsRef ? UtilsRef.escapeHtml(rawCode) : esc(rawCode);
        html += '<div class="md-code-block">'
          + '<div class="md-code-header">'
            + '<span class="md-code-lang">' + esc(lang || 'code') + '</span>'
            + '<button type="button" class="md-copy-btn" data-action="copy" data-code="' + attrCode + '">' + copyIcon + '<span>Sao chép</span></button>'
          + '</div>'
          + '<pre class="md-code-content"><code>' + escCodeLines.join('\n') + '</code></pre>'
          + '</div>';
        i++; continue;
      }

      /* ---- Heading ---- */
      var hm = line.match(/^(#{1,6})\s+(.+)/);
      if (hm) {
        closeAll();
        var lv = hm[1].length;
        var headingId = slugify(hm[2].replace(/\*\*|__/g, ''));
        html += '<h' + lv + ' id="' + headingId + '" class="md-h md-h' + lv + '">' + inline(esc(hm[2])) + '</h' + lv + '>';
        i++; continue;
      }

      /* ---- Horizontal Rule ---- */
      if (/^(\-{3,}|\*{3,}|_{3,})$/.test(line.trim())) {
        closeAll();
        html += '<hr class="md-hr">';
        i++; continue;
      }

      /* ---- Blockquote ---- */
      if (/^>\s?/.test(line)) {
        closeLists(); closeTable();
        if (!inBq) { html += '<blockquote class="md-blockquote">'; inBq = true; }
        html += '<p>' + inline(esc(line.replace(/^>\s?/, ''))) + '</p>';
        i++; continue;
      } else {
        closeBq();
      }

      /* ---- Table ---- */
      if (/^\|/.test(line)) {
        closeLists();
        if (isTableSep(line)) {
          if (inTable && !tableBodyOpen) {
            html += '</thead><tbody>';
            tableBodyOpen = true;
          }
          i++; continue;
        }
        var safeLine = line.replace(/\\\|/g, '\u0000');
        var cells = safeLine.split('|');
        if (cells[0].trim() === '') cells.shift();
        if (cells.length && cells[cells.length - 1].trim() === '') cells.pop();

        if (!inTable) {
          html += '<div class="md-table-wrap"><table class="md-table"><thead><tr>';
          cells.forEach(function (c) {
            html += '<th>' + inline(esc(c.trim().replace(/\u0000/g, '|'))) + '</th>';
          });
          html += '</tr>';
          inTable = true; tableBodyOpen = false;
        } else if (tableBodyOpen) {
          html += '<tr>';
          cells.forEach(function (c) {
            html += '<td>' + inline(esc(c.trim().replace(/\u0000/g, '|'))) + '</td>';
          });
          html += '</tr>';
        }
        i++; continue;
      } else {
        closeTable();
      }

      /* ---- Task Checklist ---- */
      var tkm = line.match(/^[-*+]\s+\[([ xX])\]\s+(.+)/);
      if (tkm) {
        closeOl(); closeBq();
        if (!inUl) { html += '<ul class="md-ul md-checklist">'; inUl = true; }
        var checked = tkm[1].toLowerCase() === 'x';
        html += '<li class="md-task-item' + (checked ? ' checked' : '') + '">'
          + '<span class="md-checkbox' + (checked ? ' is-checked' : '') + '" aria-hidden="true">'
          + (checked && UtilsRef && UtilsRef.icon ? UtilsRef.icon('check', 12) : '')
          + '</span>'
          + '<span>' + inline(esc(tkm[2])) + '</span></li>';
        i++; continue;
      }

      /* ---- Unordered list ---- */
      var ulm = line.match(/^[-*+]\s+(.+)/);
      if (ulm) {
        closeOl(); closeBq();
        if (!inUl) { html += '<ul class="md-ul">'; inUl = true; }
        html += '<li>' + inline(esc(ulm[1])) + '</li>';
        i++; continue;
      }

      /* ---- Ordered list ---- */
      var olm = line.match(/^\d+\.\s+(.+)/);
      if (olm) {
        closeUl(); closeBq();
        if (!inOl) { html += '<ol class="md-ol">'; inOl = true; }
        html += '<li>' + inline(esc(olm[1])) + '</li>';
        i++; continue;
      }

      /* ---- Empty line ---- */
      if (line.trim() === '') {
        closeAll();
        i++; continue;
      }

      /* ---- Paragraph ---- */
      closeAll();
      html += '<p class="md-p">' + inline(esc(line)) + '</p>';
      i++;
    }

    closeAll();
    return html;
  };

  root.Markdown = Markdown;
  if (typeof module !== 'undefined' && module.exports) {
    module.exports = Markdown;
  }
})(typeof window !== 'undefined' ? window : globalThis);
