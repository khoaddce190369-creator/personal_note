/* ============================================
   SmartNote — Main Application Controller
   ============================================ */
(function () {
  'use strict';

  var appState = {
    view: 'list',          // 'list' | 'editor'
    filter: 'all',         // 'all' | 'pinned' | 'command' | 'knowledge' | 'folder'
    categoryId: '',
    sort: 'smart',         // 'smart' | 'recent' | 'name'
    searchQuery: '',
    searchOptions: {
      caseSensitive: false,
      isRegex: false,
      grepMode: false
    },
    editingFile: null,
    editorMode: 'read',    // 'read' | 'split' | 'edit'
    isDirty: false,
    filenameTouched: false,
    showExtraCode: false,
    aiOpen: false,
    aiMessages: [
      {
        role: 'bot',
        allowSave: false,
        text: 'Tôi là **AI Agent** tích hợp trong SmartNote. Bạn có thể:\n- Dùng `/note <nội dung>` để tạo nhanh một file ghi chú\n- Dùng `/find <từ khóa>` để tìm kiếm thông minh trong toàn bộ kho\n- Dùng `/analyze` hoặc dán câu lệnh để tôi giải thích cờ tham số'
      }
    ]
  };

  var undoStack = [];
  var redoStack = [];
  var lastUndoSnapshot = { text: '', selStart: 0, selEnd: 0 };

  function qs(id) { return document.getElementById(id); }

  /* ══════════════════════════════════════════
     RENDER PIPELINE
     ══════════════════════════════════════════ */
  function renderSidebar() {
    var el = qs('sidebarContent');
    if (el) Components.renderSidebar(el, appState);
  }

  function renderMain() {
    var el = qs('mainContent');
    if (!el) return;

    if (appState.view === 'editor' && appState.editingFile) {
      Components.renderFileEditor(el, appState);
      bindEditorEvents();
      return;
    }

    var filterParams = {};
    if (appState.filter === 'pinned') filterParams.pinnedOnly = true;
    else if (appState.filter === 'command') filterParams.type = 'command';
    else if (appState.filter === 'knowledge') filterParams.type = 'knowledge';
    else if (appState.filter === 'folder' && appState.categoryId) filterParams.categoryId = appState.categoryId;

    var baseFiles = Store.getAllFiles(filterParams);
    var searchPayload = SearchEngine.searchFiles(baseFiles, appState.searchQuery, appState.searchOptions);

    // Apply sort when user explicitly chooses recent or name (or when query is empty)
    if (appState.sort === 'recent') {
      searchPayload.results.sort(function (a, b) { return (b.file.updatedAt || 0) - (a.file.updatedAt || 0); });
    } else if (appState.sort === 'name') {
      searchPayload.results.sort(function (a, b) { return a.file.title.localeCompare(b.file.title, 'vi'); });
    }

    Components.renderFileList(el, appState, searchPayload);
    bindListEvents();
  }

  function renderAI() {
    var el = qs('aiPanelContent');
    if (!el) return;
    Components.renderAIPanel(el, appState);
    bindAIEvents();
    var box = qs('aiMessagesBox');
    if (box) box.scrollTop = box.scrollHeight;
  }

  function renderAll() {
    renderSidebar();
    renderMain();
    if (appState.aiOpen) renderAI();
    syncSearchButtons();
  }

  /* ══════════════════════════════════════════
     OMNIBOX & NAVIGATION HELPERS
     ══════════════════════════════════════════ */
  function syncSearchButtons() {
    var caseBtn = qs('toggleCaseBtn');
    var rxBtn = qs('toggleRegexBtn');
    var grepBtn = qs('toggleGrepBtn');
    var clearBtn = qs('searchClearBtn');
    var input = qs('globalSearchInput');

    if (caseBtn) caseBtn.classList.toggle('active', !!appState.searchOptions.caseSensitive);
    if (rxBtn) rxBtn.classList.toggle('active', !!appState.searchOptions.isRegex);
    if (grepBtn) grepBtn.classList.toggle('active', !!appState.searchOptions.grepMode);
    if (clearBtn) clearBtn.classList.toggle('hidden', !(input && input.value.length > 0));
  }

  function closeMobileDrawers() {
    var shell = qs('appShell');
    var backdrop = qs('sidebarBackdrop');
    if (shell) shell.classList.remove('sidebar-mobile-open');
    if (backdrop) backdrop.classList.add('hidden');
  }

  function toggleSidebar() {
    var shell = qs('appShell');
    var backdrop = qs('sidebarBackdrop');
    if (!shell) return;
    if (window.innerWidth <= 1024) {
      var isOpen = shell.classList.toggle('sidebar-mobile-open');
      if (backdrop) backdrop.classList.toggle('hidden', !isOpen);
    } else {
      shell.classList.toggle('sidebar-collapsed');
    }
  }

  function toggleAI(forceOpen) {
    var shell = qs('appShell');
    var btn = qs('aiToggleBtn');
    var backdrop = qs('sidebarBackdrop');
    if (!shell) return;

    appState.aiOpen = typeof forceOpen === 'boolean' ? forceOpen : !appState.aiOpen;
    shell.classList.toggle('ai-open', appState.aiOpen);
    if (btn) btn.classList.toggle('active', appState.aiOpen);

    if (window.innerWidth <= 1024 && backdrop) {
      backdrop.classList.toggle('hidden', !appState.aiOpen && !shell.classList.contains('sidebar-mobile-open'));
    }

    if (appState.aiOpen) {
      renderAI();
      setTimeout(function () {
        var inp = qs('aiPromptInput');
        if (inp) inp.focus();
      }, 100);
    }
  }

  /* ══════════════════════════════════════════
     FILE OPERATIONS
     ══════════════════════════════════════════ */
  function openFile(id, isDoc, startMode) {
    var file = Store.getFile(id, isDoc);
    if (!file) {
      Utils.showToast('Không tìm thấy file ghi chú.', 'danger');
      return;
    }
    appState.view = 'editor';
    appState.editingFile = Object.assign({}, file, { tags: (file.tags || []).slice() });
    appState.editorMode = startMode || 'read';
    appState.isDirty = false;
    appState.filenameTouched = true;
    appState.showExtraCode = !!(file.code && file.code.trim()) || !!(file.notes && file.notes.trim());
    undoStack = [];
    redoStack = [];
    var initContent = appState.editingFile.content || '';
    lastUndoSnapshot = { text: initContent, selStart: initContent.length, selEnd: initContent.length };

    closeMobileDrawers();
    renderAll();
    window.scrollTo(0, 0);
  }

  function createNewFile(prefill) {
    prefill = prefill || {};
    var categories = Store.getCategories();
    var defaultCat = prefill.categoryId || appState.categoryId || (categories[0] ? categories[0].id : 'default');
    var title = prefill.title || '';

    appState.view = 'editor';
    appState.editingFile = {
      id: '',
      isDoc: false,
      title: title,
      filename: prefill.filename || (title ? Utils.slugifyFilename(title, '.md') : 'untitled.md'),
      categoryId: defaultCat,
      type: prefill.type || 'knowledge',
      language: prefill.language || 'Markdown',
      content: prefill.content || '',
      code: prefill.code || '',
      notes: prefill.notes || '',
      tags: prefill.tags ? prefill.tags.slice() : [],
      pinned: !!prefill.pinned
    };
    appState.editorMode = 'split';
    if (window.innerWidth <= 900) appState.editorMode = 'edit';
    appState.isDirty = !!(prefill.title || prefill.content || prefill.code);
    appState.filenameTouched = false;
    appState.showExtraCode = !!(prefill.code || prefill.notes);
    undoStack = [];
    redoStack = [];
    var initContent = appState.editingFile.content || '';
    lastUndoSnapshot = { text: initContent, selStart: initContent.length, selEnd: initContent.length };

    closeMobileDrawers();
    renderAll();
    setTimeout(function () {
      var titleEl = qs('edTitle');
      if (titleEl && !titleEl.value) titleEl.focus();
      else if (qs('edContent')) qs('edContent').focus();
    }, 50);
  }

  function readEditorInputsIntoState() {
    if (!appState.editingFile) return;
    var titleEl = qs('edTitle');
    var fnEl = qs('edFilename');
    var catEl = qs('edCategory');
    var typeEl = qs('edType');
    var tagsEl = qs('edTags');
    var contentEl = qs('edContent');
    var codeEl = qs('edCode');
    var notesEl = qs('edNotes');

    if (titleEl) appState.editingFile.title = titleEl.value;
    if (fnEl) appState.editingFile.filename = fnEl.value;
    if (catEl) appState.editingFile.categoryId = catEl.value;
    if (typeEl) appState.editingFile.type = typeEl.value;
    if (tagsEl) {
      appState.editingFile.tags = tagsEl.value.split(',').map(function (t) { return t.trim(); }).filter(Boolean);
    }
    if (contentEl) appState.editingFile.content = contentEl.value;
    if (codeEl) appState.editingFile.code = codeEl.value;
    if (notesEl) appState.editingFile.notes = notesEl.value;
    appState.editingFile.categoryName = Store.getCategoryName(appState.editingFile.categoryId);
  }

  function saveCurrentEditorFile() {
    if (!appState.editingFile) return false;
    readEditorInputsIntoState();

    var f = appState.editingFile;
    if (!f.title || !f.title.trim()) {
      // Fallback: extract title from first non-empty line of content
      var firstLine = (f.content || '').split('\n').find(function (l) { return l.trim().length > 0; });
      if (firstLine) {
        f.title = firstLine.replace(/^#+\s*/, '').trim().slice(0, 80);
      }
    }

    if (!f.title || !f.title.trim()) {
      Utils.showToast('Vui lòng nhập tiêu đề hoặc nội dung ghi chú.', 'danger');
      var tEl = qs('edTitle');
      if (tEl) tEl.focus();
      return false;
    }

    if (!f.filename || f.filename === 'untitled.md') {
      f.filename = Utils.slugifyFilename(f.title, '.md');
    }

    var saved = Store.saveFile(f);
    if (!saved) {
      Utils.showToast('Không thể lưu file.', 'danger');
      return false;
    }

    appState.editingFile = Object.assign({}, saved, { tags: (saved.tags || []).slice() });
    appState.isDirty = false;

    var statusEl = qs('edSaveStatus');
    if (statusEl) {
      statusEl.textContent = 'Đã lưu';
      statusEl.className = 'save-status saved';
    }
    var fnBadge = qs('edFilenameBadge');
    if (fnBadge) fnBadge.textContent = saved.filename;
    var fnEl = qs('edFilename');
    if (fnEl) fnEl.value = saved.filename;
    var titleEl = qs('edTitle');
    if (titleEl && !titleEl.value) titleEl.value = saved.title;

    renderSidebar();
    if (appState.aiOpen) renderAI();
    Utils.showToast('Đã lưu file "' + saved.filename + '".', 'success');
    return true;
  }

  function downloadFileAsMarkdown(file) {
    if (!file) return;
    var md = Store.exportFileAsMarkdown(file);
    var blob = new Blob([md], { type: 'text/markdown;charset=utf-8' });
    var url = URL.createObjectURL(blob);
    var a = document.createElement('a');
    a.href = url;
    a.download = file.filename || Utils.slugifyFilename(file.title, '.md');
    document.body.appendChild(a);
    a.click();
    a.remove();
    URL.revokeObjectURL(url);
    Utils.showToast('Đã tải xuống ' + a.download);
  }

  /* ══════════════════════════════════════════
     LIST & QUICK NOTE EVENTS
     ══════════════════════════════════════════ */
  function handleQuickNoteSave() {
    var input = qs('quickNoteInput');
    if (!input) return;
    var raw = input.value.trim();
    if (!raw) {
      Utils.showToast('Hãy nhập nội dung ghi chú trước khi lưu.', 'danger');
      input.focus();
      return;
    }
    var lines = raw.split('\n');
    var title = lines[0].replace(/^#+\s*/, '').trim();
    var body = lines.slice(1).join('\n').trim();
    if (title.length > 85) {
      body = raw;
      title = title.slice(0, 72) + '...';
    } else if (!body) {
      body = raw;
    }

    var catId = qs('quickNoteFolder') ? qs('quickNoteFolder').value : '';
    var type = qs('quickNoteType') ? qs('quickNoteType').value : 'knowledge';

    var saved = Store.saveFile({
      type: type,
      title: title,
      filename: Utils.slugifyFilename(title, '.md'),
      categoryId: catId,
      language: type === 'command' ? 'Bash' : 'Markdown',
      content: type === 'command' ? '' : body,
      code: type === 'command' ? raw : '',
      tags: []
    });

    if (saved) {
      input.value = '';
      Utils.showToast('Đã tạo file "' + saved.filename + '".', 'success');
      renderAll();
    }
  }

  function bindListEvents() {
    var qInput = qs('quickNoteInput');
    if (qInput) {
      qInput.addEventListener('keydown', function (e) {
        if ((e.ctrlKey || e.metaKey) && e.key === 'Enter') {
          e.preventDefault();
          handleQuickNoteSave();
        }
      });
    }

    var sortSel = qs('listSortSelect');
    if (sortSel) {
      sortSel.addEventListener('change', function () {
        appState.sort = sortSel.value;
        renderMain();
      });
    }
  }

  /* ══════════════════════════════════════════
     FULL EDITOR TOOLBAR, UNDO/REDO & PREVIEW
     ══════════════════════════════════════════ */
  function pushUndo(val, selStart, selEnd) {
    var s = typeof selStart === 'number' ? selStart : val.length;
    var e = typeof selEnd === 'number' ? selEnd : s;
    if (val === lastUndoSnapshot.text) {
      lastUndoSnapshot.selStart = s;
      lastUndoSnapshot.selEnd = e;
      return;
    }
    undoStack.push(lastUndoSnapshot);
    if (undoStack.length > 80) undoStack.shift();
    lastUndoSnapshot = { text: val, selStart: s, selEnd: e };
    redoStack = [];
  }

  function performUndo() {
    var ta = qs('edContent');
    if (!ta || !undoStack.length) return;
    redoStack.push({ text: ta.value, selStart: ta.selectionStart, selEnd: ta.selectionEnd });
    var prev = undoStack.pop();
    ta.value = prev.text;
    lastUndoSnapshot = prev;
    ta.focus();
    ta.setSelectionRange(prev.selStart, prev.selEnd);
    onEditorInput();
  }

  function performRedo() {
    var ta = qs('edContent');
    if (!ta || !redoStack.length) return;
    undoStack.push({ text: ta.value, selStart: ta.selectionStart, selEnd: ta.selectionEnd });
    var next = redoStack.pop();
    ta.value = next.text;
    lastUndoSnapshot = next;
    ta.focus();
    ta.setSelectionRange(next.selStart, next.selEnd);
    onEditorInput();
  }

  function applyMarkdownFormat(fmt) {
    var ta = qs('edContent');
    if (!ta) return;
    pushUndo(ta.value, ta.selectionStart, ta.selectionEnd);

    var start = ta.selectionStart;
    var end = ta.selectionEnd;
    var val = ta.value;
    var sel = val.slice(start, end);
    var before = val.slice(0, start);
    var after = val.slice(end);

    var insert = '';
    var cursorStart = start;
    var cursorEnd = start;

    function wrap(prefix, suffix, placeholder) {
      var text = sel || placeholder;
      insert = prefix + text + suffix;
      cursorStart = start + prefix.length;
      cursorEnd = cursorStart + text.length;
    }

    function linePrefix(prefix, placeholder) {
      var needNl = before.length > 0 && !/\n$/.test(before) ? '\n' : '';
      var text = sel || placeholder;
      var lines = text.split('\n').map(function (l) { return prefix + l; }).join('\n');
      insert = needNl + lines;
      cursorStart = start + needNl.length + prefix.length;
      cursorEnd = start + insert.length;
    }

    switch (fmt) {
      case 'bold': wrap('**', '**', 'văn bản in đậm'); break;
      case 'italic': wrap('*', '*', 'văn bản in nghiêng'); break;
      case 'strike': wrap('~~', '~~', 'gạch ngang'); break;
      case 'inline-code': wrap('`', '`', 'code'); break;
      case 'h1': linePrefix('# ', 'Tiêu đề lớn'); break;
      case 'h2': linePrefix('## ', 'Tiêu đề mục'); break;
      case 'h3': linePrefix('### ', 'Tiêu đề nhỏ'); break;
      case 'ul': linePrefix('- ', 'Mục danh sách'); break;
      case 'ol': linePrefix('1. ', 'Mục đánh số'); break;
      case 'check': linePrefix('- [ ] ', 'Công việc cần làm'); break;
      case 'quote': linePrefix('> ', 'Trích dẫn'); break;
      case 'codeblock':
        var nl = before.length > 0 && !/\n$/.test(before) ? '\n' : '';
        var codeBody = sel || 'nhập code tại đây';
        insert = nl + '```bash\n' + codeBody + '\n```\n';
        cursorStart = start + nl.length + 8;
        cursorEnd = cursorStart + codeBody.length;
        break;
      case 'table':
        var tnl = before.length > 0 && !/\n$/.test(before) ? '\n' : '';
        insert = tnl + '| Cột 1 | Cột 2 | Cột 3 |\n| --- | --- | --- |\n| Dữ liệu | Dữ liệu | Dữ liệu |\n';
        cursorStart = start + insert.length;
        cursorEnd = cursorStart;
        break;
      case 'link':
        var linkText = sel || 'tên liên kết';
        insert = '[' + linkText + '](https://)';
        cursorStart = start + linkText.length + 3;
        cursorEnd = start + insert.length - 1;
        break;
      case 'hr':
        var hnl = before.length > 0 && !/\n$/.test(before) ? '\n' : '';
        insert = hnl + '---\n';
        cursorStart = start + insert.length;
        cursorEnd = cursorStart;
        break;
      default: return;
    }

    ta.value = before + insert + after;
    ta.focus();
    ta.setSelectionRange(cursorStart, cursorEnd);
    pushUndo(ta.value, cursorStart, cursorEnd);
    onEditorInput();
  }

  function onEditorInput() {
    readEditorInputsIntoState();
    appState.isDirty = true;

    var statusEl = qs('edSaveStatus');
    if (statusEl) {
      statusEl.textContent = 'Chưa lưu';
      statusEl.className = 'save-status dirty';
    }

    var preview = qs('edPreviewPane');
    if (preview && appState.editingFile) {
      preview.innerHTML = Components.renderFileReaderHtml(appState.editingFile, true);
    }

    var wordStatsEl = qs('edWordStats');
    if (wordStatsEl && appState.editingFile) {
      var st = Components.computeStats(appState.editingFile);
      wordStatsEl.textContent = st.lines + ' dòng · ' + st.words + ' từ · ' + st.chars + ' ký tự';
    }
  }

  var debouncedUndoPush = Utils.debounce(function (val, s, e) {
    pushUndo(val, s, e);
  }, 350);

  function bindEditorEvents() {
    var titleEl = qs('edTitle');
    var fnEl = qs('edFilename');
    var catEl = qs('edCategory');
    var typeEl = qs('edType');
    var tagsEl = qs('edTags');
    var contentEl = qs('edContent');
    var codeEl = qs('edCode');
    var notesEl = qs('edNotes');

    if (titleEl) {
      titleEl.addEventListener('input', function () {
        if (!appState.filenameTouched && fnEl) {
          var slug = Utils.slugifyFilename(titleEl.value, '.md');
          fnEl.value = slug;
          var badge = qs('edFilenameBadge');
          if (badge) badge.textContent = slug;
        }
        onEditorInput();
      });
    }

    if (fnEl) {
      fnEl.addEventListener('input', function () {
        appState.filenameTouched = true;
        var badge = qs('edFilenameBadge');
        if (badge) badge.textContent = fnEl.value || 'untitled.md';
        onEditorInput();
      });
    }

    [catEl, typeEl, tagsEl, codeEl, notesEl].forEach(function (el) {
      if (el) el.addEventListener('input', onEditorInput);
      if (el && el.tagName === 'SELECT') el.addEventListener('change', onEditorInput);
    });

    if (contentEl) {
      contentEl.addEventListener('input', function () {
        debouncedUndoPush(contentEl.value, contentEl.selectionStart, contentEl.selectionEnd);
        onEditorInput();
      });

      contentEl.addEventListener('keydown', function (e) {
        if (e.key === 'Tab') {
          e.preventDefault();
          pushUndo(contentEl.value, contentEl.selectionStart, contentEl.selectionEnd);
          var s = contentEl.selectionStart;
          var end = contentEl.selectionEnd;
          contentEl.value = contentEl.value.slice(0, s) + '  ' + contentEl.value.slice(end);
          contentEl.setSelectionRange(s + 2, s + 2);
          pushUndo(contentEl.value, s + 2, s + 2);
          onEditorInput();
          return;
        }
        if (e.ctrlKey || e.metaKey) {
          var k = e.key.toLowerCase();
          if (k === 'b') { e.preventDefault(); applyMarkdownFormat('bold'); }
          else if (k === 'i') { e.preventDefault(); applyMarkdownFormat('italic'); }
          else if (k === 'e') { e.preventDefault(); applyMarkdownFormat('inline-code'); }
          else if (k === 'z' && !e.shiftKey) { e.preventDefault(); performUndo(); }
          else if (k === 'y' || (k === 'z' && e.shiftKey)) { e.preventDefault(); performRedo(); }
        }
      });
    }
  }

  /* ══════════════════════════════════════════
     AI AGENT EVENTS
     ══════════════════════════════════════════ */
  function sendAIPrompt(overrideText) {
    var inp = qs('aiPromptInput');
    var prompt = overrideText !== undefined ? overrideText : (inp ? inp.value : '');
    prompt = String(prompt || '').trim();
    if (!prompt) return;

    if (inp && overrideText === undefined) inp.value = '';
    appState.aiMessages.push({ role: 'user', text: prompt });
    renderAI();

    var activeFile = appState.view === 'editor' && appState.editingFile ? appState.editingFile : null;
    AIAgent.ask(prompt, {
      files: Store.getAllFiles(),
      categories: Store.getCategories(),
      activeFile: activeFile
    }).then(function (res) {
      appState.aiMessages.push({
        role: 'bot',
        text: res.reply,
        references: res.references || [],
        draftFile: res.draftFile || null
      });
      renderAI();
    });
  }

  function bindAIEvents() {
    var inp = qs('aiPromptInput');
    if (inp) {
      inp.addEventListener('keydown', function (e) {
        if (e.key === 'Enter' && !e.shiftKey) {
          e.preventDefault();
          sendAIPrompt();
        }
      });
    }
  }

  /* ══════════════════════════════════════════
     MODALS
     ══════════════════════════════════════════ */
  function openModal(html) {
    var overlay = qs('modalOverlay');
    var card = qs('modalCard');
    if (!overlay || !card) return;
    card.innerHTML = html;
    overlay.classList.remove('hidden');
  }

  function closeModal() {
    var overlay = qs('modalOverlay');
    if (overlay) overlay.classList.add('hidden');
  }

  /* ══════════════════════════════════════════
     GLOBAL CLICK DELEGATION
     ══════════════════════════════════════════ */
  document.addEventListener('click', function (e) {
    var btn = e.target.closest('[data-action]');
    if (!btn) {
      // Close search help popover when clicking outside
      var pop = qs('searchHelpPopover');
      if (pop && !pop.classList.contains('hidden') && !e.target.closest('#omniboxWrap')) {
        pop.classList.add('hidden');
      }
      return;
    }

    var action = btn.getAttribute('data-action');
    var id = btn.getAttribute('data-id');
    var isDoc = btn.getAttribute('data-doc') === '1';

    switch (action) {
      case 'toggle-sidebar':
        toggleSidebar();
        break;

      case 'close-sidebars':
        closeMobileDrawers();
        if (window.innerWidth <= 1024 && appState.aiOpen) toggleAI(false);
        break;

      case 'go-home':
        appState.view = 'list';
        appState.filter = 'all';
        appState.categoryId = '';
        appState.searchQuery = '';
        if (qs('globalSearchInput')) qs('globalSearchInput').value = '';
        closeMobileDrawers();
        renderAll();
        break;

      case 'select-filter':
        appState.view = 'list';
        appState.filter = btn.getAttribute('data-filter') || 'all';
        appState.categoryId = '';
        closeMobileDrawers();
        renderAll();
        break;

      case 'select-folder':
        appState.view = 'list';
        appState.filter = 'folder';
        appState.categoryId = id;
        closeMobileDrawers();
        renderAll();
        break;

      case 'toggle-search-opt':
        var opt = btn.getAttribute('data-opt');
        appState.searchOptions[opt] = !appState.searchOptions[opt];
        if (appState.view !== 'list') appState.view = 'list';
        syncSearchButtons();
        renderMain();
        if (qs('globalSearchInput')) qs('globalSearchInput').focus();
        break;

      case 'clear-search':
        appState.searchQuery = '';
        if (qs('globalSearchInput')) {
          qs('globalSearchInput').value = '';
          qs('globalSearchInput').focus();
        }
        syncSearchButtons();
        if (appState.view === 'list') renderMain();
        break;

      case 'toggle-search-help':
        var pop = qs('searchHelpPopover');
        if (pop) pop.classList.toggle('hidden');
        break;

      case 'new-file':
        createNewFile();
        break;

      case 'save-quick-note':
        handleQuickNoteSave();
        break;

      case 'expand-quick-note':
        var qEl = qs('quickNoteInput');
        var qText = qEl ? qEl.value.trim() : '';
        var qLines = qText ? qText.split('\n') : [];
        var qTitle = qLines.length ? qLines[0].replace(/^#+\s*/, '').slice(0, 80) : '';
        var qContent = qLines.length > 1 ? qLines.slice(1).join('\n').trim() : qText;
        createNewFile({
          title: qTitle,
          content: qContent,
          categoryId: qs('quickNoteFolder') ? qs('quickNoteFolder').value : '',
          type: qs('quickNoteType') ? qs('quickNoteType').value : 'knowledge'
        });
        break;

      case 'ai-from-quick':
        var qRaw = qs('quickNoteInput') ? qs('quickNoteInput').value.trim() : '';
        if (!qRaw) {
          Utils.showToast('Nhập nội dung vào ô ghi chú nhanh để AI định dạng.', 'danger');
          return;
        }
        toggleAI(true);
        sendAIPrompt('/note ' + qRaw);
        break;

      case 'open-file':
        openFile(id, isDoc, 'read');
        break;

      case 'edit-file':
        openFile(id, isDoc, 'split');
        break;

      case 'pin-file':
        var pinned = Store.togglePin(id, isDoc);
        Utils.showToast(pinned ? 'Đã ghim file lên đầu.' : 'Đã bỏ ghim.');
        renderAll();
        break;

      case 'delete-file':
        var target = Store.getFile(id, isDoc);
        if (target && confirm('Xác nhận xóa file "' + target.title + '"?')) {
          Store.deleteFile(id, isDoc);
          Utils.showToast('Đã xóa file.');
          renderAll();
        }
        break;

      case 'download-md':
        downloadFileAsMarkdown(Store.getFile(id, isDoc));
        break;

      case 'back-to-list':
        if (appState.isDirty && !confirm('Bạn có thay đổi chưa lưu. Rời khỏi trình soạn?')) return;
        appState.view = 'list';
        appState.editingFile = null;
        appState.isDirty = false;
        renderAll();
        break;

      case 'set-editor-mode':
        var nextMode = btn.getAttribute('data-mode');
        readEditorInputsIntoState();
        appState.editorMode = nextMode;
        renderMain();
        break;

      case 'toggle-extra-code':
        readEditorInputsIntoState();
        appState.showExtraCode = true;
        renderMain();
        break;

      case 'ed-fmt':
        applyMarkdownFormat(btn.getAttribute('data-fmt'));
        break;

      case 'ed-undo':
        performUndo();
        break;

      case 'ed-redo':
        performRedo();
        break;

      case 'save-editor':
        saveCurrentEditorFile();
        break;

      case 'pin-active-file':
        if (!appState.editingFile) break;
        if (!appState.editingFile.id) {
          appState.editingFile.pinned = !appState.editingFile.pinned;
          appState.isDirty = true;
          renderMain();
        } else {
          var pState = Store.togglePin(appState.editingFile.id, appState.editingFile.isDoc);
          appState.editingFile.pinned = pState;
          Utils.showToast(pState ? 'Đã ghim file.' : 'Đã bỏ ghim.');
          renderAll();
        }
        break;

      case 'download-active-md':
        readEditorInputsIntoState();
        downloadFileAsMarkdown(appState.editingFile);
        break;

      case 'delete-active-file':
        if (appState.editingFile && appState.editingFile.id && confirm('Xác nhận xóa file "' + appState.editingFile.title + '"?')) {
          Store.deleteFile(appState.editingFile.id, appState.editingFile.isDoc);
          appState.view = 'list';
          appState.editingFile = null;
          appState.isDirty = false;
          Utils.showToast('Đã xóa file.');
          renderAll();
        }
        break;

      case 'ask-ai-active':
        readEditorInputsIntoState();
        toggleAI(true);
        sendAIPrompt('/analyze');
        break;

      case 'copy':
        var code = btn.getAttribute('data-code') || '';
        Utils.copyToClipboard(code).then(function () {
          var span = btn.querySelector('span');
          if (span) span.textContent = 'Đã chép';
          btn.classList.add('copied');
          setTimeout(function () {
            if (span) span.textContent = 'Sao chép';
            btn.classList.remove('copied');
          }, 1400);
          Utils.showToast('Đã sao chép vào clipboard.');
        });
        break;

      /* ─── Folders Modal ─── */
      case 'new-folder':
        openModal(Components.renderFolderModal(null));
        setTimeout(function () { if (qs('folderNameInput')) qs('folderNameInput').focus(); }, 40);
        break;

      case 'edit-folder':
        var cat = Store.getCategory(id);
        if (cat) openModal(Components.renderFolderModal(cat));
        break;

      case 'delete-folder':
        var delCat = Store.getCategory(id);
        if (delCat && confirm('Xóa thư mục "' + delCat.name + '"? Các ghi chú bên trong sẽ được chuyển sang thư mục khác.')) {
          Store.deleteCategory(id);
          if (appState.categoryId === id) {
            appState.filter = 'all';
            appState.categoryId = '';
          }
          Utils.showToast('Đã xóa thư mục.');
          renderAll();
        }
        break;

      /* ─── AI Agent Actions ─── */
      case 'toggle-ai':
        toggleAI();
        break;

      case 'send-ai':
        sendAIPrompt();
        break;

      case 'ai-chip':
        var chipPrompt = btn.getAttribute('data-prompt') || '';
        var auto = btn.getAttribute('data-auto') === '1';
        if (auto) {
          sendAIPrompt(chipPrompt);
        } else {
          var aiInput = qs('aiPromptInput');
          if (aiInput) {
            aiInput.value = chipPrompt;
            aiInput.focus();
          }
        }
        break;

      case 'ai-save-draft':
        var mIdx = parseInt(btn.getAttribute('data-msg-idx'), 10);
        var msgObj = appState.aiMessages[mIdx];
        if (msgObj && msgObj.draftFile) {
          var created = Store.saveFile(msgObj.draftFile);
          if (created) {
            Utils.showToast('Đã lưu file "' + created.filename + '".', 'success');
            renderAll();
          }
        }
        break;

      case 'ai-edit-draft':
        var eIdx = parseInt(btn.getAttribute('data-msg-idx'), 10);
        var eMsg = appState.aiMessages[eIdx];
        if (eMsg && eMsg.draftFile) {
          createNewFile(eMsg.draftFile);
        }
        break;

      case 'ai-save-reply':
        var rIdx = parseInt(btn.getAttribute('data-msg-idx'), 10);
        var rMsg = appState.aiMessages[rIdx];
        if (rMsg && rMsg.text) {
          var firstHeading = rMsg.text.split('\n').find(function (l) { return l.trim().length > 0; }) || 'Ghi chú từ AI';
          var cleanTitle = firstHeading.replace(/^#+\s*|\*\*/g, '').trim().slice(0, 70);
          var savedReply = Store.saveFile({
            type: 'knowledge',
            title: cleanTitle || 'Ghi chú từ AI',
            content: rMsg.text,
            tags: ['ai-note']
          });
          if (savedReply) {
            Utils.showToast('Đã lưu câu trả lời thành "' + savedReply.filename + '".', 'success');
            renderAll();
          }
        }
        break;

      case 'clear-ai-chat':
        appState.aiMessages = [appState.aiMessages[0]];
        renderAI();
        break;

      case 'open-ai-settings':
        openModal(Components.renderAISettingsModal());
        break;

      /* ─── Backup & Import Actions ─── */
      case 'open-backup-modal':
        openModal(Components.renderBackupModal());
        break;

      case 'close-modal':
        closeModal();
        break;

      case 'sync-turso':
        Utils.showToast('Đang đồng bộ từ Turso Cloud...');
        Store.syncFromTurso().then(function (ok) {
          Utils.showToast(ok ? 'Đồng bộ thành công!' : 'Không có dữ liệu mới hoặc đang offline.', ok ? 'success' : 'danger');
          if (ok) renderAll();
        });
        break;

      case 'export-json':
        var blob = new Blob([Store.exportData()], { type: 'application/json' });
        var url = URL.createObjectURL(blob);
        var a = document.createElement('a');
        a.href = url;
        a.download = 'smartnote_backup_' + new Date().toISOString().slice(0, 10) + '.json';
        document.body.appendChild(a); a.click(); a.remove();
        URL.revokeObjectURL(url);
        Utils.showToast('Đã tải xuống file sao lưu JSON.');
        break;

      case 'trigger-json-import':
        if (qs('jsonImportInput')) qs('jsonImportInput').click();
        break;

      case 'trigger-md-import':
        if (qs('mdFileInput')) qs('mdFileInput').click();
        break;

      case 'restore-seed':
        if (confirm('Khôi phục toàn bộ kho ghi chú về dữ liệu chuẩn hóa gốc?')) {
          Store.resetToStandardized();
          closeModal();
          appState.view = 'list';
          renderAll();
          Utils.showToast('Đã khôi phục dữ liệu chuẩn hóa!', 'success');
        }
        break;
    }
  });

  /* ══════════════════════════════════════════
     FORM SUBMISSIONS IN MODALS
     ══════════════════════════════════════════ */
  document.addEventListener('submit', function (e) {
    if (e.target.id === 'folderModalForm') {
      e.preventDefault();
      var editId = qs('folderEditId') ? qs('folderEditId').value : '';
      var name = qs('folderNameInput') ? qs('folderNameInput').value.trim() : '';
      var desc = qs('folderDescInput') ? qs('folderDescInput').value.trim() : '';
      if (!name) return;

      if (editId) {
        Store.updateCategory(editId, { name: name, desc: desc });
        Utils.showToast('Đã cập nhật thư mục.', 'success');
      } else {
        var created = Store.addCategory({ name: name, desc: desc });
        if (created) Utils.showToast('Đã tạo thư mục "' + created.name + '".', 'success');
      }
      closeModal();
      renderAll();
    }

    if (e.target.id === 'aiSettingsForm') {
      e.preventDefault();
      AIAgent.saveConfig({
        provider: qs('aiProviderSelect').value,
        apiKey: qs('aiApiKeyInput').value.trim(),
        model: qs('aiModelInput').value.trim(),
        baseUrl: qs('aiBaseUrlInput').value.trim()
      });
      closeModal();
      if (appState.aiOpen) renderAI();
      Utils.showToast('Đã lưu cấu hình AI Agent.', 'success');
    }
  });

  /* ══════════════════════════════════════════
     FILE IMPORTS (.md / .txt & .json)
     ══════════════════════════════════════════ */
  var mdInput = qs('mdFileInput');
  if (mdInput) {
    mdInput.addEventListener('change', function (e) {
      var files = Array.prototype.slice.call(e.target.files || []);
      if (!files.length) return;
      var targetCat = appState.categoryId || '';
      var count = 0;

      files.forEach(function (file) {
        var reader = new FileReader();
        reader.onload = function (ev) {
          Store.importMarkdownFile(file.name, ev.target.result, targetCat);
          count++;
          if (count === files.length) {
            closeModal();
            appState.view = 'list';
            renderAll();
            Utils.showToast('Đã nhập ' + count + ' file ghi chú.', 'success');
          }
        };
        reader.readAsText(file);
      });
      e.target.value = '';
    });
  }

  var jsonInput = qs('jsonImportInput');
  if (jsonInput) {
    jsonInput.addEventListener('change', function (e) {
      var file = e.target.files && e.target.files[0];
      if (!file) return;
      var reader = new FileReader();
      reader.onload = function (ev) {
        if (Store.importData(ev.target.result)) {
          closeModal();
          appState.view = 'list';
          renderAll();
          Utils.showToast('Nhập sao lưu JSON thành công!', 'success');
        } else {
          Utils.showToast('File JSON không hợp lệ.', 'danger');
        }
      };
      reader.readAsText(file);
      e.target.value = '';
    });
  }

  /* ══════════════════════════════════════════
     OMNIBOX LIVE SEARCH & KEYBOARD SHORTCUTS
     ══════════════════════════════════════════ */
  var searchEl = qs('globalSearchInput');
  if (searchEl) {
    searchEl.addEventListener('input', Utils.debounce(function () {
      appState.searchQuery = searchEl.value;
      if (appState.view !== 'list') {
        appState.view = 'list';
      }
      syncSearchButtons();
      renderMain();
    }, 120));

    searchEl.addEventListener('keydown', function (e) {
      if (e.key === 'Escape') {
        searchEl.value = '';
        appState.searchQuery = '';
        syncSearchButtons();
        if (appState.view === 'list') renderMain();
        searchEl.blur();
      }
    });
  }

  document.addEventListener('keydown', function (e) {
    // Ctrl+K or '/' (when not typing in an input) focuses Google+Grep Omnibox
    if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === 'k') {
      e.preventDefault();
      if (searchEl) {
        searchEl.focus();
        searchEl.select();
      }
      return;
    }

    if (e.key === '/' && !e.ctrlKey && !e.metaKey && !e.altKey) {
      var tag = (document.activeElement && document.activeElement.tagName || '').toLowerCase();
      if (tag !== 'input' && tag !== 'textarea' && tag !== 'select') {
        e.preventDefault();
        if (searchEl) searchEl.focus();
        return;
      }
    }

    // Ctrl+S saves current file in editor
    if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === 's') {
      if (appState.view === 'editor') {
        e.preventDefault();
        saveCurrentEditorFile();
      }
      return;
    }

    // Ctrl+M creates new file
    if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === 'm') {
      e.preventDefault();
      createNewFile();
      return;
    }

    // Escape closes modal
    if (e.key === 'Escape') {
      closeModal();
      var pop = qs('searchHelpPopover');
      if (pop) pop.classList.add('hidden');
    }
  });

  // Close modal when clicking overlay backdrop
  var modalOverlay = qs('modalOverlay');
  if (modalOverlay) {
    modalOverlay.addEventListener('click', function (e) {
      if (e.target === modalOverlay) closeModal();
    });
  }

  window.addEventListener('resize', Utils.debounce(function () {
    var shell = qs('appShell');
    var backdrop = qs('sidebarBackdrop');
    if (window.innerWidth > 1024 && shell) {
      shell.classList.remove('sidebar-mobile-open');
      if (backdrop) backdrop.classList.add('hidden');
    }
  }, 150));

  window.addEventListener('store:synced', function () {
    if (appState.view === 'list') renderAll();
    else renderSidebar();
  });

  /* ══════════════════════════════════════════
     INIT
     ══════════════════════════════════════════ */
  Store.init();
  renderAll();
})();
