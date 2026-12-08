/* ============================================
   UI Components — SmartNote Blue & White Workspace
   Pure SVG Icons, Zero Emoji, Zero Gradient
   ============================================ */
(function (root) {
  'use strict';

  var UtilsRef = root.Utils || (typeof require === 'function' ? require('./utils.js') : null);
  var SearchRef = root.SearchEngine || (typeof require === 'function' ? require('./search.js') : null);
  var MarkdownRef = root.Markdown || (typeof require === 'function' ? require('./markdown.js') : null);

  var Components = {};
  var esc = function (s) { return UtilsRef.escapeHtml(s); };
  var icon = function (name, size) { return UtilsRef.icon(name, size || 16); };

  /* ══════════════════════════════════════════
     1. LEFT SIDEBAR (Explorer & Folders)
     ══════════════════════════════════════════ */
  Components.renderSidebar = function (container, appState) {
    var allFiles = Store.getAllFiles();
    var categories = Store.getCategories();
    var pinnedCount = allFiles.filter(function (f) { return f.pinned; }).length;
    var cmdCount = allFiles.filter(function (f) { return f.type === 'command'; }).length;
    var docCount = allFiles.filter(function (f) { return f.type === 'knowledge' || f.type === 'file' || f.isDoc; }).length;

    var f = appState.filter || 'all';
    var catFilter = appState.categoryId || '';

    var catCountMap = {};
    allFiles.forEach(function (file) {
      catCountMap[file.categoryId] = (catCountMap[file.categoryId] || 0) + 1;
    });

    var folderHtml = categories.map(function (c) {
      var active = f === 'folder' && catFilter === c.id ? ' active' : '';
      var count = catCountMap[c.id] || 0;
      return '<div class="folder-row">'
        + '<button type="button" class="nav-item' + active + '" data-action="select-folder" data-id="' + esc(c.id) + '">'
          + '<span class="nav-item-main">' + icon('folder', 15) + '<span class="nav-item-text">' + esc(c.name) + '</span></span>'
          + '<span class="nav-count">' + count + '</span>'
        + '</button>'
        + '<div class="folder-row-actions">'
          + '<button type="button" class="tiny-icon-btn" data-action="edit-folder" data-id="' + esc(c.id) + '" title="Đổi tên thư mục">' + icon('edit', 13) + '</button>'
          + (categories.length > 1 ? '<button type="button" class="tiny-icon-btn danger" data-action="delete-folder" data-id="' + esc(c.id) + '" title="Xóa thư mục">' + icon('trash', 13) + '</button>' : '')
        + '</div>'
      + '</div>';
    }).join('');

    container.innerHTML = ''
      + '<div class="sidebar-inner">'
        + '<div>'
          + '<div class="sidebar-section-head"><span class="sidebar-label">Truy cập nhanh</span></div>'
          + '<button type="button" class="nav-item' + (f === 'all' ? ' active' : '') + '" data-action="select-filter" data-filter="all">'
            + '<span class="nav-item-main">' + icon('file-text', 15) + '<span class="nav-item-text">Tất cả file</span></span>'
            + '<span class="nav-count">' + allFiles.length + '</span>'
          + '</button>'
          + '<button type="button" class="nav-item' + (f === 'pinned' ? ' active' : '') + '" data-action="select-filter" data-filter="pinned">'
            + '<span class="nav-item-main">' + icon('pin', 15) + '<span class="nav-item-text">Đã ghim</span></span>'
            + '<span class="nav-count">' + pinnedCount + '</span>'
          + '</button>'
          + '<button type="button" class="nav-item' + (f === 'command' ? ' active' : '') + '" data-action="select-filter" data-filter="command">'
            + '<span class="nav-item-main">' + icon('terminal', 15) + '<span class="nav-item-text">Lệnh &amp; Payload</span></span>'
            + '<span class="nav-count">' + cmdCount + '</span>'
          + '</button>'
          + '<button type="button" class="nav-item' + (f === 'knowledge' ? ' active' : '') + '" data-action="select-filter" data-filter="knowledge">'
            + '<span class="nav-item-main">' + icon('file', 15) + '<span class="nav-item-text">Tài liệu &amp; Ghi chú</span></span>'
            + '<span class="nav-count">' + docCount + '</span>'
          + '</button>'
        + '</div>'

        + '<div>'
          + '<div class="sidebar-section-head">'
            + '<span class="sidebar-label">Thư mục</span>'
            + '<button type="button" class="tiny-icon-btn" data-action="new-folder" title="Tạo thư mục mới">' + icon('folder-plus', 15) + '</button>'
          + '</div>'
          + '<div class="folder-list">' + folderHtml + '</div>'
        + '</div>'

        + '<div class="sidebar-footer">'
          + '<button type="button" class="btn btn-soft btn-sm" data-action="trigger-md-import">' + icon('upload', 14) + '<span>Nhập file .md / .txt</span></button>'
          + '<button type="button" class="btn btn-sm" data-action="open-backup-modal">' + icon('database', 14) + '<span>Sao lưu &amp; Đồng bộ</span></button>'
        + '</div>'
      + '</div>';
  };

  /* ══════════════════════════════════════════
     2. FILE LIST + QUICK NOTE + GREP RESULTS
     ══════════════════════════════════════════ */
  Components.renderFileList = function (container, appState, searchPayload) {
    var categories = Store.getCategories();
    var results = searchPayload.results || [];
    var searchError = searchPayload.error;
    var hasQuery = !!(appState.searchQuery && appState.searchQuery.trim());

    // View heading
    var heading = 'Tất cả ghi chú';
    if (hasQuery) heading = 'Kết quả tìm kiếm';
    else if (appState.filter === 'pinned') heading = 'Ghi chú đã ghim';
    else if (appState.filter === 'command') heading = 'Lệnh & Payload';
    else if (appState.filter === 'knowledge') heading = 'Tài liệu & Ghi chú';
    else if (appState.filter === 'folder' && appState.categoryId) {
      heading = Store.getCategoryName(appState.categoryId);
    }

    var totalLineHits = 0;
    results.forEach(function (r) { totalLineHits += (r.totalLineHits || 0); });

    var defaultCat = appState.categoryId || (categories[0] ? categories[0].id : 'default');
    var catOpts = categories.map(function (c) {
      var sel = c.id === defaultCat ? ' selected' : '';
      return '<option value="' + esc(c.id) + '"' + sel + '>' + esc(c.name) + '</option>';
    }).join('');

    var quickNoteHtml = ''
      + '<div class="quick-note-box">'
        + '<div class="quick-note-head">'
          + '<span class="quick-note-label">' + icon('edit', 14) + '<span>Ghi chú nhanh (lưu thành file)</span></span>'
          + '<button type="button" class="btn btn-ghost btn-sm" data-action="expand-quick-note">' + icon('columns', 13) + '<span>Mở trình soạn đầy đủ</span></button>'
        + '</div>'
        + '<textarea id="quickNoteInput" class="quick-note-textarea" placeholder="Nhập nhanh nội dung, dòng đầu tiên sẽ là tên file... (Ctrl+Enter để lưu ngay)"></textarea>'
        + '<div class="quick-note-foot">'
          + '<div class="quick-note-meta">'
            + '<select id="quickNoteFolder" class="compact-select" aria-label="Chọn thư mục">' + catOpts + '</select>'
            + '<select id="quickNoteType" class="compact-select" aria-label="Loại ghi chú">'
              + '<option value="knowledge">Tài liệu / Ghi chú</option>'
              + '<option value="command">Lệnh / Payload</option>'
              + '<option value="file">File cấu hình</option>'
            + '</select>'
          + '</div>'
          + '<div class="quick-note-actions">'
            + '<button type="button" class="btn btn-soft btn-sm" data-action="ai-from-quick">' + icon('sparkles', 13) + '<span>AI định dạng</span></button>'
            + '<button type="button" class="btn btn-primary btn-sm" data-action="save-quick-note">' + icon('save', 13) + '<span>Lưu thành file</span></button>'
          + '</div>'
        + '</div>'
      + '</div>';

    var errorHtml = searchError
      ? '<div class="regex-error-banner">' + icon('zap', 15) + '<span>' + esc(searchError) + '</span></div>'
      : '';

    var cardsHtml = '';
    if (!results.length && !searchError) {
      cardsHtml = '<div class="empty-box">'
        + icon('search', 28)
        + '<p>' + (hasQuery ? 'Không tìm thấy file nào khớp với "' + esc(appState.searchQuery) + '".' : 'Chưa có file ghi chú nào trong mục này.') + '</p>'
        + '<button type="button" class="btn btn-primary btn-sm" data-action="new-file">' + icon('plus', 14) + '<span>Tạo file mới</span></button>'
        + '</div>';
    } else {
      cardsHtml = results.map(function (hit) {
        var file = hit.file;
        var titleHtml = hit.titleRanges && hit.titleRanges.length
          ? SearchRef.highlightRanges(file.title, hit.titleRanges)
          : esc(file.title);

        var fileIconName = file.type === 'command' ? 'terminal' : (file.isDoc ? 'file-text' : 'file');
        var excerptRaw = file.content || file.code || file.notes || '';
        var excerpt = excerptRaw.replace(/[#`>*_\-|]/g, ' ').replace(/\s+/g, ' ').trim().slice(0, 170);

        var grepHtml = '';
        if (hasQuery && hit.lineMatches && hit.lineMatches.length) {
          var linesHtml = hit.lineMatches.map(function (lm) {
            var secLabel = lm.section === 'code' ? 'CODE' : (lm.section === 'notes' ? 'NOTE' : 'TEXT');
            return '<button type="button" class="grep-line-btn" data-action="open-file" data-id="' + esc(file.id) + '" data-doc="' + (file.isDoc ? '1' : '0') + '">'
              + '<span class="grep-ln">L' + lm.lineNum + '</span>'
              + '<span class="grep-sec">' + secLabel + '</span>'
              + '<span class="grep-text">' + SearchRef.formatLineSnippet(lm.text, lm.ranges, 150) + '</span>'
            + '</button>';
          }).join('');
          var extraCount = (hit.totalLineHits || 0) - hit.lineMatches.length;
          var moreNote = extraCount > 0 ? '<div class="grep-more-note">+ ' + extraCount + ' vị trí khớp khác trong file</div>' : '';
          grepHtml = '<div class="grep-matches">' + linesHtml + moreNote + '</div>';
        }

        var tagsHtml = (file.tags || []).slice(0, 4).map(function (t) {
          return '<span class="badge-tag">' + esc(t) + '</span>';
        }).join('');

        return '<article class="file-card' + (file.pinned ? ' is-pinned' : '') + '">'
          + '<div class="file-card-top">'
            + '<div class="file-card-main" data-action="open-file" data-id="' + esc(file.id) + '" data-doc="' + (file.isDoc ? '1' : '0') + '">'
              + '<div class="file-title-row">'
                + '<span class="file-type-icon">' + icon(fileIconName, 16) + '</span>'
                + '<span class="file-title">' + titleHtml + '</span>'
                + '<span class="file-ext-name">' + esc(file.filename) + '</span>'
                + (hit.isFuzzy ? '<span class="badge-tag">Gần đúng</span>' : '')
              + '</div>'
              + (!grepHtml && excerpt ? '<p class="file-excerpt">' + esc(excerpt) + '</p>' : '')
            + '</div>'
            + '<div class="file-card-actions">'
              + '<button type="button" class="tiny-icon-btn' + (file.pinned ? ' active' : '') + '" data-action="pin-file" data-id="' + esc(file.id) + '" data-doc="' + (file.isDoc ? '1' : '0') + '" title="' + (file.pinned ? 'Bỏ ghim' : 'Ghim') + '">' + icon('pin', 14) + '</button>'
              + '<button type="button" class="tiny-icon-btn" data-action="edit-file" data-id="' + esc(file.id) + '" data-doc="' + (file.isDoc ? '1' : '0') + '" title="Sửa file">' + icon('edit', 14) + '</button>'
              + '<button type="button" class="tiny-icon-btn" data-action="download-md" data-id="' + esc(file.id) + '" data-doc="' + (file.isDoc ? '1' : '0') + '" title="Tải xuống .md">' + icon('download', 14) + '</button>'
              + '<button type="button" class="tiny-icon-btn danger" data-action="delete-file" data-id="' + esc(file.id) + '" data-doc="' + (file.isDoc ? '1' : '0') + '" title="Xóa file">' + icon('trash', 14) + '</button>'
            + '</div>'
          + '</div>'
          + grepHtml
          + '<div class="file-card-foot">'
            + '<div class="tag-row">'
              + (file.pinned ? '<span class="badge-pin">Ghim</span>' : '')
              + '<span class="badge-folder">' + esc(file.categoryName) + '</span>'
              + tagsHtml
            + '</div>'
            + '<span class="file-date">' + UtilsRef.formatRelativeTime(file.updatedAt) + '</span>'
          + '</div>'
        + '</article>';
      }).join('');
    }

    var metaText = hasQuery
      ? results.length + ' file' + (totalLineHits ? ' · ' + totalLineHits + ' dòng khớp' : '')
      : results.length + ' file';

    container.innerHTML = ''
      + '<div class="stage-wrap">'
        + quickNoteHtml
        + '<div class="list-header-bar">'
          + '<div class="list-title-group">'
            + '<h1 class="view-heading">' + esc(heading) + '</h1>'
            + '<span class="result-meta">' + metaText + '</span>'
          + '</div>'
          + '<div class="list-controls">'
            + '<select id="listSortSelect" class="compact-select" aria-label="Sắp xếp">'
              + '<option value="smart"' + (appState.sort === 'smart' ? ' selected' : '') + '>Liên quan / Ghim</option>'
              + '<option value="recent"' + (appState.sort === 'recent' ? ' selected' : '') + '>Mới cập nhật</option>'
              + '<option value="name"' + (appState.sort === 'name' ? ' selected' : '') + '>Tên file A-Z</option>'
            + '</select>'
          + '</div>'
        + '</div>'
        + errorHtml
        + '<div class="file-list">' + cardsHtml + '</div>'
      + '</div>';
  };

  /* ══════════════════════════════════════════
     3. COMPLETE FILE EDITOR & READER
     ══════════════════════════════════════════ */
  Components.renderFileEditor = function (container, appState) {
    var file = appState.editingFile;
    if (!file) return;

    var mode = appState.editorMode || 'read'; // 'read' | 'split' | 'edit'
    var categories = Store.getCategories();
    var catOpts = categories.map(function (c) {
      var sel = c.id === file.categoryId ? ' selected' : '';
      return '<option value="' + esc(c.id) + '"' + sel + '>' + esc(c.name) + '</option>';
    }).join('');

    var tagsStr = (file.tags || []).join(', ');
    var isEditing = mode === 'edit' || mode === 'split';
    var hasExtraCode = !!(file.code && file.code.trim()) || !!(file.notes && file.notes.trim()) || appState.showExtraCode;

    var headerHtml = ''
      + '<div class="editor-header-bar">'
        + '<div class="editor-nav-left">'
          + '<button type="button" class="btn btn-ghost btn-sm" data-action="back-to-list">' + icon('arrow-left', 15) + '<span>Danh sách</span></button>'
          + '<span class="editor-filename-pill" id="edFilenameBadge">' + esc(file.filename || 'untitled.md') + '</span>'
        + '</div>'

        + '<div class="mode-segmented" role="tablist">'
          + '<button type="button" class="mode-seg-btn' + (mode === 'read' ? ' active' : '') + '" data-action="set-editor-mode" data-mode="read">' + icon('eye', 14) + '<span>Đọc</span></button>'
          + '<button type="button" class="mode-seg-btn' + (mode === 'split' ? ' active' : '') + '" data-action="set-editor-mode" data-mode="split">' + icon('columns', 14) + '<span>Chia đôi</span></button>'
          + '<button type="button" class="mode-seg-btn' + (mode === 'edit' ? ' active' : '') + '" data-action="set-editor-mode" data-mode="edit">' + icon('edit', 14) + '<span>Soạn</span></button>'
        + '</div>'

        + '<div class="editor-header-actions">'
          + (isEditing ? '<span class="save-status' + (appState.isDirty ? ' dirty' : ' saved') + '" id="edSaveStatus">' + (appState.isDirty ? 'Chưa lưu' : 'Đã lưu') + '</span>' : '')
          + (isEditing ? '<button type="button" class="btn btn-primary btn-sm" data-action="save-editor">' + icon('save', 14) + '<span>Lưu</span></button>' : '')
          + '<button type="button" class="icon-btn' + (file.pinned ? ' active' : '') + '" data-action="pin-active-file" title="' + (file.pinned ? 'Bỏ ghim' : 'Ghim') + '">' + icon('pin', 15) + '</button>'
          + '<button type="button" class="icon-btn" data-action="download-active-md" title="Tải xuống file .md">' + icon('download', 15) + '</button>'
          + '<button type="button" class="btn btn-soft btn-sm" data-action="ask-ai-active">' + icon('sparkles', 14) + '<span>Phân tích AI</span></button>'
          + (file.id ? '<button type="button" class="icon-btn btn-danger-ghost" data-action="delete-active-file" title="Xóa file">' + icon('trash', 15) + '</button>' : '')
        + '</div>'
      + '</div>';

    var metaBarHtml = '';
    var toolbarHtml = '';
    if (isEditing) {
      metaBarHtml = ''
        + '<div class="editor-meta-bar">'
          + '<input type="text" id="edTitle" class="editor-title-input" placeholder="Tiêu đề file ghi chú..." value="' + esc(file.title) + '">'
          + '<div class="editor-meta-grid">'
            + '<label class="meta-field"><span>File:</span><input type="text" id="edFilename" class="input-inline" style="width:170px;font-family:var(--font-mono);" value="' + esc(file.filename || '') + '" placeholder="ten-file.md"></label>'
            + '<label class="meta-field"><span>Thư mục:</span><select id="edCategory" class="input-inline">' + catOpts + '</select></label>'
            + '<label class="meta-field"><span>Loại:</span><select id="edType" class="input-inline">'
              + '<option value="knowledge"' + (file.type === 'knowledge' || file.isDoc ? ' selected' : '') + '>Tài liệu / Ghi chú</option>'
              + '<option value="command"' + (file.type === 'command' ? ' selected' : '') + '>Lệnh / Payload</option>'
              + '<option value="file"' + (file.type === 'file' ? ' selected' : '') + '>File cấu hình</option>'
            + '</select></label>'
            + '<label class="meta-field" style="flex:1;min-width:180px;"><span>Tags:</span><input type="text" id="edTags" class="input-inline" style="flex:1;min-width:120px;" value="' + esc(tagsStr) + '" placeholder="linux, nmap, note..."></label>'
            + (!hasExtraCode ? '<button type="button" class="btn btn-ghost btn-sm" data-action="toggle-extra-code">' + icon('code', 14) + '<span>+ Khối code riêng</span></button>' : '')
          + '</div>'
        + '</div>';

      toolbarHtml = ''
        + '<div class="editor-toolbar" role="toolbar" aria-label="Công cụ định dạng">'
          + '<button type="button" class="tb-btn" data-action="ed-undo" title="Hoàn tác (Ctrl+Z)">' + icon('undo', 14) + '</button>'
          + '<button type="button" class="tb-btn" data-action="ed-redo" title="Làm lại (Ctrl+Y)">' + icon('redo', 14) + '</button>'
          + '<span class="tb-sep"></span>'
          + '<button type="button" class="tb-btn" data-action="ed-fmt" data-fmt="bold" title="In đậm (Ctrl+B)">' + icon('bold', 14) + '</button>'
          + '<button type="button" class="tb-btn" data-action="ed-fmt" data-fmt="italic" title="In nghiêng (Ctrl+I)">' + icon('italic', 14) + '</button>'
          + '<button type="button" class="tb-btn" data-action="ed-fmt" data-fmt="strike" title="Gạch ngang">' + icon('strikethrough', 14) + '</button>'
          + '<button type="button" class="tb-btn" data-action="ed-fmt" data-fmt="inline-code" title="Mã nội dòng (Ctrl+E)">' + icon('code', 14) + '</button>'
          + '<span class="tb-sep"></span>'
          + '<button type="button" class="tb-btn" data-action="ed-fmt" data-fmt="h1" title="Tiêu đề 1">H1</button>'
          + '<button type="button" class="tb-btn" data-action="ed-fmt" data-fmt="h2" title="Tiêu đề 2">H2</button>'
          + '<button type="button" class="tb-btn" data-action="ed-fmt" data-fmt="h3" title="Tiêu đề 3">H3</button>'
          + '<span class="tb-sep"></span>'
          + '<button type="button" class="tb-btn" data-action="ed-fmt" data-fmt="ul" title="Danh sách chấm">' + icon('list', 14) + '</button>'
          + '<button type="button" class="tb-btn" data-action="ed-fmt" data-fmt="ol" title="Danh sách số">' + icon('list-ordered', 14) + '</button>'
          + '<button type="button" class="tb-btn" data-action="ed-fmt" data-fmt="check" title="Danh sách công việc">' + icon('check-square', 14) + '</button>'
          + '<button type="button" class="tb-btn" data-action="ed-fmt" data-fmt="quote" title="Trích dẫn">' + icon('quote', 14) + '</button>'
          + '<span class="tb-sep"></span>'
          + '<button type="button" class="tb-btn" data-action="ed-fmt" data-fmt="codeblock" title="Khối code">' + icon('terminal', 14) + '</button>'
          + '<button type="button" class="tb-btn" data-action="ed-fmt" data-fmt="table" title="Chèn bảng">' + icon('table', 14) + '</button>'
          + '<button type="button" class="tb-btn" data-action="ed-fmt" data-fmt="link" title="Chèn liên kết">' + icon('link', 14) + '</button>'
          + '<button type="button" class="tb-btn" data-action="ed-fmt" data-fmt="hr" title="Đường kẻ ngang">' + icon('minus', 14) + '</button>'
        + '</div>';
    }

    var workspaceHtml = '';
    if (mode === 'read') {
      workspaceHtml = '<div class="editor-workspace mode-read">'
        + '<div class="editor-preview-pane reader-standalone">'
          + Components.renderFileReaderHtml(file)
        + '</div>'
      + '</div>';
    } else if (mode === 'edit') {
      workspaceHtml = '<div class="editor-workspace mode-edit">'
        + renderInputPaneHtml(file, hasExtraCode)
      + '</div>';
    } else {
      workspaceHtml = '<div class="editor-workspace mode-split">'
        + renderInputPaneHtml(file, hasExtraCode)
        + '<div class="editor-preview-pane" id="edPreviewPane">' + Components.renderFileReaderHtml(file, true) + '</div>'
      + '</div>';
    }

    var textStats = computeStats(file);
    var statusBarHtml = isEditing
      ? '<div class="editor-statusbar" id="edStatusBar">'
          + '<span id="edWordStats">' + textStats.lines + ' dòng · ' + textStats.words + ' từ · ' + textStats.chars + ' ký tự</span>'
          + '<span>Tab thụt lề · Ctrl+S lưu file · Markdown</span>'
        + '</div>'
      : '';

    container.innerHTML = '<div class="editor-shell">'
      + headerHtml
      + metaBarHtml
      + toolbarHtml
      + workspaceHtml
      + statusBarHtml
    + '</div>';
  };

  function renderInputPaneHtml(file, hasExtraCode) {
    var extraHtml = hasExtraCode
      ? '<div class="editor-extra-fields">'
          + '<div>'
            + '<label class="extra-field-label" for="edCode">Khối lệnh / Code đính kèm (' + esc(file.language || 'Code') + ')</label>'
            + '<textarea id="edCode" class="code-input-area" placeholder="Nhập câu lệnh, payload hoặc snippet code...">' + esc(file.code || '') + '</textarea>'
          + '</div>'
          + '<div>'
            + '<label class="extra-field-label" for="edNotes">Ghi chú bổ sung / Cờ tham số</label>'
            + '<textarea id="edNotes" class="notes-input-area" placeholder="Giải thích tham số hoặc lưu ý...">' + esc(file.notes || '') + '</textarea>'
          + '</div>'
        + '</div>'
      : '';

    return '<div class="editor-input-pane">'
      + '<textarea id="edContent" class="md-editor-textarea" placeholder="Bắt đầu viết ghi chú bằng Markdown...">' + esc(file.content || '') + '</textarea>'
      + extraHtml
    + '</div>';
  }

  Components.renderFileReaderHtml = function (file, isPreview) {
    var catName = file.categoryName || Store.getCategoryName(file.categoryId);
    var tagsHtml = (file.tags || []).map(function (t) {
      return '<span class="badge-tag">' + esc(t) + '</span>';
    }).join('');

    var header = isPreview ? '' : (
      '<h1 class="reader-section-title">' + esc(file.title || 'Chưa đặt tiêu đề') + '</h1>'
      + '<div class="reader-meta-strip">'
        + '<span class="badge-folder">' + esc(catName) + '</span>'
        + tagsHtml
        + (file.updatedAt ? '<span class="file-date">Cập nhật: ' + UtilsRef.formatDate(file.updatedAt) + '</span>' : '')
      + '</div>'
    );

    var mdHtml = file.content ? '<div class="md-body">' + MarkdownRef.render(file.content) + '</div>' : '';

    var codeHtml = '';
    if (file.code && file.code.trim()) {
      codeHtml = '<div class="reader-code-card">'
        + '<div class="reader-code-head">'
          + '<span>' + esc(file.language || 'Code') + '</span>'
          + '<button type="button" class="md-copy-btn" data-action="copy" data-code="' + esc(file.code) + '">' + icon('copy', 13) + '<span>Sao chép</span></button>'
        + '</div>'
        + '<pre class="reader-code-pre"><code>' + esc(file.code) + '</code></pre>'
      + '</div>';
    }

    var notesHtml = '';
    if (file.notes && file.notes.trim() && !file.isDoc) {
      notesHtml = '<div class="reader-notes-box"><strong>Ghi chú:</strong> ' + esc(file.notes) + '</div>';
    }

    if (!mdHtml && !codeHtml && !notesHtml) {
      mdHtml = '<p style="color:var(--text-muted);font-style:italic;">File hiện đang trống. Chuyển sang chế độ Soạn để thêm nội dung.</p>';
    }

    return header + mdHtml + codeHtml + notesHtml;
  };

  function computeStats(file) {
    var all = [file.content || '', file.code || '', file.notes || ''].filter(Boolean).join('\n');
    var lines = all ? all.split('\n').length : 0;
    var words = all.trim() ? all.trim().split(/\s+/).length : 0;
    var chars = all.length;
    return { lines: lines, words: words, chars: chars };
  }
  Components.computeStats = computeStats;

  /* ══════════════════════════════════════════
     4. AI AGENT PANEL
     ══════════════════════════════════════════ */
  Components.renderAIPanel = function (container, appState) {
    var cfg = AIAgent.getConfig();
    var modeLabel = cfg.provider === 'gemini' && cfg.apiKey ? 'Gemini' : (cfg.provider === 'openai' && cfg.apiKey ? 'OpenAI' : 'Local Smart');
    var activeFile = appState.editingFile && appState.view === 'editor' ? appState.editingFile : null;

    var contextHtml = activeFile
      ? '<div class="ai-context-bar">'
          + '<span style="overflow:hidden;text-overflow:ellipsis;white-space:nowrap;">' + icon('file-text', 13) + ' Đang gắn: <strong>' + esc(activeFile.filename) + '</strong></span>'
        + '</div>'
      : '';

    var msgs = appState.aiMessages || [];
    var msgsHtml = msgs.map(function (m, idx) {
      if (m.role === 'user') {
        return '<div class="ai-msg ai-msg-user"><div class="ai-bubble">' + esc(m.text) + '</div></div>';
      }

      var draftHtml = '';
      if (m.draftFile) {
        draftHtml = '<div class="ai-draft-card">'
          + '<div class="ai-draft-head">' + icon('file-plus', 14) + ' ' + esc(m.draftFile.filename) + '</div>'
          + '<div style="font-size:.8rem;color:var(--text-secondary);">' + esc(m.draftFile.title) + '</div>'
          + '<div class="ai-msg-actions">'
            + '<button type="button" class="btn btn-primary btn-sm" data-action="ai-save-draft" data-msg-idx="' + idx + '">' + icon('save', 13) + '<span>Lưu thành file</span></button>'
            + '<button type="button" class="btn btn-soft btn-sm" data-action="ai-edit-draft" data-msg-idx="' + idx + '">' + icon('edit', 13) + '<span>Mở trình soạn</span></button>'
          + '</div>'
        + '</div>';
      }

      var refsHtml = '';
      if (m.references && m.references.length) {
        refsHtml = '<div class="ai-ref-list">' + m.references.map(function (r) {
          var f = r.file;
          return '<button type="button" class="ai-ref-btn" data-action="open-file" data-id="' + esc(f.id) + '" data-doc="' + (f.isDoc ? '1' : '0') + '">'
            + icon('file', 12) + '<span>' + esc(f.title.slice(0, 32)) + (f.title.length > 32 ? '...' : '') + '</span>'
          + '</button>';
        }).join('') + '</div>';
      }

      var saveAsNoteBtn = !m.draftFile && m.allowSave !== false
        ? '<div class="ai-msg-actions"><button type="button" class="btn btn-ghost btn-sm" data-action="ai-save-reply" data-msg-idx="' + idx + '">' + icon('file-plus', 13) + '<span>Lưu câu trả lời thành file</span></button></div>'
        : '';

      return '<div class="ai-msg ai-msg-bot">'
        + '<div class="ai-bubble"><div class="md-body">' + MarkdownRef.render(m.text) + '</div>' + draftHtml + refsHtml + saveAsNoteBtn + '</div>'
      + '</div>';
    }).join('');

    container.innerHTML = ''
      + '<div class="ai-panel">'
        + '<div class="ai-panel-head">'
          + '<div class="ai-title-wrap">'
            + icon('sparkles', 16)
            + '<span class="ai-title">AI Agent</span>'
            + '<span class="ai-mode-pill">' + esc(modeLabel) + '</span>'
          + '</div>'
          + '<div style="display:flex;gap:.25rem;">'
            + '<button type="button" class="tiny-icon-btn" data-action="open-ai-settings" title="Cấu hình AI API">' + icon('settings', 15) + '</button>'
            + '<button type="button" class="tiny-icon-btn" data-action="clear-ai-chat" title="Xóa hội thoại">' + icon('trash', 14) + '</button>'
            + '<button type="button" class="tiny-icon-btn" data-action="toggle-ai" title="Đóng AI Agent">' + icon('x', 15) + '</button>'
          + '</div>'
        + '</div>'
        + contextHtml
        + '<div class="ai-quick-chips">'
          + '<button type="button" class="ai-chip" data-action="ai-chip" data-prompt="/note ">Tạo note nhanh</button>'
          + '<button type="button" class="ai-chip" data-action="ai-chip" data-prompt="/find ">Tìm thông minh</button>'
          + '<button type="button" class="ai-chip" data-action="ai-chip" data-prompt="/analyze" data-auto="1">Phân tích file này</button>'
          + '<button type="button" class="ai-chip" data-action="ai-chip" data-prompt="nmap -sS -sV -p- 10.10.10.1">Giải thích lệnh</button>'
        + '</div>'
        + '<div class="ai-messages" id="aiMessagesBox">' + msgsHtml + '</div>'
        + '<div class="ai-input-wrap">'
          + '<textarea id="aiPromptInput" class="ai-textarea" rows="1" placeholder="Hỏi AI, dán lệnh, hoặc /note ..."></textarea>'
          + '<button type="button" class="btn btn-primary btn-sm" style="height:40px;" data-action="send-ai" title="Gửi">' + icon('send', 15) + '</button>'
        + '</div>'
      + '</div>';
  };

  /* ══════════════════════════════════════════
     5. MODALS
     ══════════════════════════════════════════ */
  Components.renderFolderModal = function (folder) {
    var isEdit = !!folder;
    return ''
      + '<div class="modal-head">'
        + '<h3 class="modal-title">' + (isEdit ? 'Sửa thư mục' : 'Tạo thư mục mới') + '</h3>'
        + '<button type="button" class="tiny-icon-btn" data-action="close-modal">' + icon('x', 16) + '</button>'
      + '</div>'
      + '<form id="folderModalForm" class="modal-body">'
        + '<input type="hidden" id="folderEditId" value="' + esc(isEdit ? folder.id : '') + '">'
        + '<div class="modal-field">'
          + '<label for="folderNameInput">Tên thư mục</label>'
          + '<input type="text" id="folderNameInput" class="input-full" value="' + esc(isEdit ? folder.name : '') + '" placeholder="Ví dụ: Ghi chú công việc, Script Python..." required>'
        + '</div>'
        + '<div class="modal-field">'
          + '<label for="folderDescInput">Mô tả ngắn</label>'
          + '<input type="text" id="folderDescInput" class="input-full" value="' + esc(isEdit ? folder.desc : '') + '" placeholder="Mô tả nội dung thư mục...">'
        + '</div>'
        + '<div class="modal-actions">'
          + '<button type="button" class="btn btn-ghost" data-action="close-modal">Hủy</button>'
          + '<button type="submit" class="btn btn-primary">' + (isEdit ? 'Cập nhật' : 'Tạo thư mục') + '</button>'
        + '</div>'
      + '</form>';
  };

  Components.renderBackupModal = function () {
    var stats = Store.getStats();
    return ''
      + '<div class="modal-head">'
        + '<h3 class="modal-title">Sao lưu &amp; Đồng bộ Dữ liệu</h3>'
        + '<button type="button" class="tiny-icon-btn" data-action="close-modal">' + icon('x', 16) + '</button>'
      + '</div>'
      + '<div class="modal-body">'
        + '<div style="font-size:.84rem;color:var(--text-secondary);">Hiện có <strong>' + stats.total + '</strong> file ghi chú trong <strong>' + stats.categories + '</strong> thư mục.</div>'
        + '<div class="backup-action-card">'
          + '<div class="backup-action-info"><h4>Đồng bộ từ Turso Cloud</h4><p>Kéo dữ liệu mới nhất từ cơ sở dữ liệu đám mây.</p></div>'
          + '<button type="button" class="btn btn-soft btn-sm" data-action="sync-turso">' + icon('cloud', 14) + '<span>Đồng bộ</span></button>'
        + '</div>'
        + '<div class="backup-action-card">'
          + '<div class="backup-action-info"><h4>Xuất toàn bộ dữ liệu (JSON)</h4><p>Tải xuống bản sao lưu đầy đủ tất cả file và thư mục.</p></div>'
          + '<button type="button" class="btn btn-primary btn-sm" data-action="export-json">' + icon('download', 14) + '<span>Xuất JSON</span></button>'
        + '</div>'
        + '<div class="backup-action-card">'
          + '<div class="backup-action-info"><h4>Nhập từ file JSON / Markdown (.md)</h4><p>Khôi phục từ file JSON hoặc nhập trực tiếp các file .md, .txt.</p></div>'
          + '<div style="display:flex;gap:.4rem;">'
            + '<button type="button" class="btn btn-sm" data-action="trigger-json-import">' + icon('upload', 14) + '<span>Nhập JSON</span></button>'
            + '<button type="button" class="btn btn-sm" data-action="trigger-md-import">' + icon('file-plus', 14) + '<span>Nhập .md</span></button>'
          + '</div>'
        + '</div>'
        + '<div class="backup-action-card">'
          + '<div class="backup-action-info"><h4>Khôi phục dữ liệu chuẩn hóa gốc</h4><p>Đưa kho ghi chú về dữ liệu mặc định ban đầu.</p></div>'
          + '<button type="button" class="btn btn-danger-ghost btn-sm" data-action="restore-seed">' + icon('refresh', 14) + '<span>Khôi phục gốc</span></button>'
        + '</div>'
      + '</div>';
  };

  Components.renderAISettingsModal = function () {
    var cfg = AIAgent.getConfig();
    return ''
      + '<div class="modal-head">'
        + '<h3 class="modal-title">Cài đặt AI Agent</h3>'
        + '<button type="button" class="tiny-icon-btn" data-action="close-modal">' + icon('x', 16) + '</button>'
      + '</div>'
      + '<form id="aiSettingsForm" class="modal-body">'
        + '<div class="modal-field">'
          + '<label for="aiProviderSelect">Chế độ xử lý</label>'
          + '<select id="aiProviderSelect" class="input-full">'
            + '<option value="local"' + (cfg.provider === 'local' ? ' selected' : '') + '>Local Smart Engine (Miễn phí, Offline, Không cần Key)</option>'
            + '<option value="gemini"' + (cfg.provider === 'gemini' ? ' selected' : '') + '>Google Gemini API (Hỗ trợ RAG kho ghi chú)</option>'
            + '<option value="openai"' + (cfg.provider === 'openai' ? ' selected' : '') + '>OpenAI-Compatible API</option>'
          + '</select>'
        + '</div>'
        + '<div class="modal-field">'
          + '<label for="aiApiKeyInput">API Key (chỉ lưu cục bộ trong trình duyệt)</label>'
          + '<input type="password" id="aiApiKeyInput" class="input-full" value="' + esc(cfg.apiKey) + '" placeholder="AIza... hoặc sk-... (bỏ trống nếu dùng Local)">'
        + '</div>'
        + '<div class="modal-field">'
          + '<label for="aiModelInput">Model</label>'
          + '<input type="text" id="aiModelInput" class="input-full" value="' + esc(cfg.model) + '" placeholder="gemini-2.5-flash hoặc gpt-4o-mini">'
        + '</div>'
        + '<div class="modal-field">'
          + '<label for="aiBaseUrlInput">Base URL (dành cho OpenAI-compatible)</label>'
          + '<input type="text" id="aiBaseUrlInput" class="input-full" value="' + esc(cfg.baseUrl) + '" placeholder="https://api.openai.com/v1">'
        + '</div>'
        + '<div class="modal-actions">'
          + '<button type="button" class="btn btn-ghost" data-action="close-modal">Đóng</button>'
          + '<button type="submit" class="btn btn-primary">Lưu cài đặt</button>'
        + '</div>'
      + '</form>';
  };

  root.Components = Components;
  if (typeof module !== 'undefined' && module.exports) {
    module.exports = Components;
  }
})(typeof window !== 'undefined' ? window : globalThis);
