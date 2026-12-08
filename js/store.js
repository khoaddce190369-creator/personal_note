/* ============================================
   Data Store — Unified File Storage + Turso Cloud Sync
   Preserves backward compatibility with v4 schema
   ============================================ */
(function (root) {
  'use strict';

  var UtilsRef = root.Utils || (typeof require === 'function' ? require('./utils.js') : null);
  var STORAGE_KEY = 'cyber_notes_v4';
  var DEFAULT_CAT_ID = 'default';

  // Turso Cloud Database Configuration
  var TURSO_CONFIG = {
    url: 'https://cyber-note-khoadd.aws-ap-northeast-1.turso.io',
    token: 'eyJhbGciOiJFZERTQSIsInR5cCI6IkpXVCJ9.eyJhIjoicnciLCJpYXQiOjE3OTA1MDA3NTksImlkIjoiMDFhMGUyMjktNGUwMS03NWE5LWFhNWQtMmYzYWQ0MzBmYTg3Iiwia2lkIjoiWXJESXFHeGFDSkRRVHdNMDdmcVgxU25SV1lPblQ5QUhQRmt6SVFoYy1QayIsInJpZCI6IjZlMDY1YjI2LTRlNTgtNDQ2ZC1iMmZjLWJlYjQwMjc4YTIyZSJ9.xMG5RPJoxZ0t0JO6ZjsCUD2JqHFRlibeExBYMEJ_reeRNv31nXp09XTPMW5VV47Wncn5FhKwm9AAc-vt3KbOBw',
    enabled: true
  };

  var state = { version: 4, categories: [], entries: [], documents: [] };
  var Store = {};
  Store.DEFAULT_CAT_ID = DEFAULT_CAT_ID;
  Store.tursoConfig = TURSO_CONFIG;

  function getLocalStorage() {
    try {
      if (typeof localStorage !== 'undefined') return localStorage;
    } catch (e) {}
    return null;
  }

  /* ---------- Turso HTTP Client ---------- */
  function queryTurso(statements) {
    if (!TURSO_CONFIG.enabled || !TURSO_CONFIG.url || typeof fetch === 'undefined') {
      return Promise.resolve(null);
    }
    var endpoint = TURSO_CONFIG.url.replace(/\/$/, '') + '/v2/pipeline';
    var requests = statements.map(function (s) {
      if (typeof s === 'string') return { type: 'execute', stmt: { sql: s } };
      return { type: 'execute', stmt: s };
    });
    requests.push({ type: 'close' });

    return fetch(endpoint, {
      method: 'POST',
      headers: {
        'Authorization': 'Bearer ' + TURSO_CONFIG.token,
        'Content-Type': 'application/json'
      },
      body: JSON.stringify({ requests: requests })
    }).then(function (res) {
      if (!res.ok) throw new Error('Turso HTTP ' + res.status);
      return res.json();
    });
  }

  function parseResultSet(result) {
    if (!result || !result.cols || !result.rows) return [];
    var colNames = result.cols.map(function (c) { return c.name; });
    return result.rows.map(function (row) {
      var obj = {};
      row.forEach(function (cell, idx) {
        var key = colNames[idx];
        obj[key] = cell ? cell.value : null;
      });
      return obj;
    });
  }

  /* ---------- Normalize Data ---------- */
  function normalize(data) {
    var now = Date.now();

    var categories = (data.categories || []).map(function (c) {
      return {
        id: String(c.id || UtilsRef.generateId()),
        name: String(c.name || '').trim(),
        desc: String(c.desc || '').trim()
      };
    }).filter(function (c) { return c.name; });

    if (!categories.length) {
      categories.push({ id: DEFAULT_CAT_ID, name: 'Ghi chú chung', desc: 'Thư mục mặc định' });
    }

    var catIds = {};
    categories.forEach(function (c) { catIds[c.id] = true; });
    var fallbackCatId = categories[0].id;

    var entries = (data.entries || []).map(function (e) {
      var isKnow = !!e.isKnowledge || e.type === 'knowledge';
      var title = String(e.title || '').trim();
      return {
        id: String(e.id || UtilsRef.generateId()),
        type: ['command', 'file', 'folder', 'knowledge'].indexOf(e.type) >= 0 ? e.type : (isKnow ? 'knowledge' : 'command'),
        title: title,
        filename: String(e.filename || UtilsRef.slugifyFilename(title, '.md')).trim(),
        categoryId: catIds[e.categoryId] ? e.categoryId : fallbackCatId,
        language: String(e.language || 'Markdown').trim(),
        content: String(e.content || '').trim(),
        code: String(e.code || '').trim(),
        notes: String(e.notes || '').trim(),
        tags: Array.isArray(e.tags) ? e.tags.map(function (t) { return String(t).trim(); }).filter(Boolean) : [],
        pinned: !!e.pinned,
        isKnowledge: isKnow,
        createdAt: Number(e.createdAt) || now,
        updatedAt: Number(e.updatedAt) || now
      };
    }).filter(function (e) { return e.title; });

    var documents = (data.documents || []).map(function (d) {
      var title = String(d.title || '').trim();
      return {
        id: String(d.id || UtilsRef.generateId()),
        title: title,
        filename: String(d.filename || UtilsRef.slugifyFilename(title, '.md')).trim(),
        categoryId: catIds[d.categoryId] ? d.categoryId : (catIds['pentest'] ? 'pentest' : fallbackCatId),
        description: String(d.description || '').trim(),
        tags: Array.isArray(d.tags) ? d.tags.map(function (t) { return String(t).trim(); }).filter(Boolean) : [],
        content: String(d.content || '').trim(),
        pinned: !!d.pinned,
        createdAt: Number(d.createdAt) || now,
        updatedAt: Number(d.updatedAt) || now
      };
    }).filter(function (d) { return d.title; });

    return {
      version: 4,
      categories: categories,
      entries: entries,
      documents: documents
    };
  }

  function save() {
    var ls = getLocalStorage();
    if (!ls) return;
    try {
      ls.setItem(STORAGE_KEY, JSON.stringify(state));
    } catch (e) {
      console.error('LocalStorage save error:', e);
    }
  }

  /* ---------- Sync From Turso Cloud ---------- */
  Store.syncFromTurso = function () {
    if (!TURSO_CONFIG.enabled || !TURSO_CONFIG.url) return Promise.resolve(false);

    return queryTurso([
      { sql: 'SELECT * FROM categories;' },
      { sql: 'SELECT * FROM entries ORDER BY pinned DESC, updated_at DESC;' },
      { sql: 'SELECT * FROM documents;' }
    ]).then(function (res) {
      if (!res || !res.results || res.results.length < 3) return false;
      var catsRaw = parseResultSet(res.results[0].response && res.results[0].response.result);
      var entriesRaw = parseResultSet(res.results[1].response && res.results[1].response.result);
      var docsRaw = parseResultSet(res.results[2].response && res.results[2].response.result);

      if (!catsRaw.length && !entriesRaw.length && !docsRaw.length) return false;

      var categories = catsRaw.map(function (c) {
        return {
          id: String(c.id),
          name: String(c.name || '').trim(),
          desc: String(c.desc || '').trim()
        };
      });

      var entries = entriesRaw.map(function (e) {
        var tags = [];
        try { tags = JSON.parse(e.tags || '[]'); } catch (err) { tags = []; }
        var isKnow = e.is_knowledge === 1 || e.is_knowledge === '1' || e.type === 'knowledge';
        var title = String(e.title || '').trim();
        return {
          id: String(e.id),
          type: e.type || (isKnow ? 'knowledge' : 'command'),
          title: title,
          filename: UtilsRef.slugifyFilename(title, '.md'),
          categoryId: e.category_id || DEFAULT_CAT_ID,
          language: String(e.language || 'Linux'),
          content: String(e.content || ''),
          code: String(e.code || ''),
          notes: String(e.notes || ''),
          tags: Array.isArray(tags) ? tags : [],
          pinned: e.pinned === 1 || e.pinned === '1',
          isKnowledge: isKnow,
          createdAt: Number(e.created_at) || Date.now(),
          updatedAt: Number(e.updated_at) || Date.now()
        };
      });

      var documents = docsRaw.map(function (d) {
        var tags = [];
        try { tags = JSON.parse(d.tags || '[]'); } catch (err) { tags = []; }
        var title = String(d.title || '').trim();
        return {
          id: String(d.id),
          title: title,
          filename: UtilsRef.slugifyFilename(title, '.md'),
          categoryId: 'pentest',
          description: String(d.description || '').trim(),
          tags: Array.isArray(tags) ? tags : [],
          content: String(d.content || ''),
          pinned: false,
          createdAt: Number(d.created_at) || Date.now(),
          updatedAt: Number(d.updated_at) || Date.now()
        };
      });

      state = normalize({
        categories: categories,
        entries: entries,
        documents: documents
      });
      save();

      if (typeof window !== 'undefined' && typeof window.dispatchEvent === 'function') {
        window.dispatchEvent(new CustomEvent('store:synced', { detail: { count: entries.length + documents.length } }));
      }
      return true;
    }).catch(function (err) {
      console.warn('Turso sync offline or error, using local cached data:', err);
      return false;
    });
  };

  /* ---------- Init Store ---------- */
  Store.init = function (options) {
    options = options || {};
    var ls = getLocalStorage();
    var seed = root.SEED_DATA || options.seedData || null;
    try {
      var raw = ls ? ls.getItem(STORAGE_KEY) : null;
      if (raw) {
        var parsed = JSON.parse(raw);
        if (parsed && (Array.isArray(parsed.entries) || Array.isArray(parsed.documents))) {
          state = normalize(parsed);
        } else if (seed) {
          state = normalize(seed);
        } else {
          state = normalize({});
        }
      } else if (seed) {
        state = normalize(seed);
      } else {
        state = normalize({});
      }
      save();
    } catch (e) {
      console.error('Store init error:', e);
      state = seed ? normalize(seed) : normalize({});
      save();
    }

    if (!options.skipSync) {
      Store.syncFromTurso();
    }
  };

  /* ---------- Categories (Folders) ---------- */
  Store.getCategories = function () { return state.categories.slice(); };

  Store.getCategory = function (id) {
    return state.categories.find(function (c) { return c.id === id; }) || null;
  };

  Store.getCategoryName = function (id) {
    var c = Store.getCategory(id);
    return c ? c.name : 'Chưa phân loại';
  };

  Store.addCategory = function (data) {
    var cat = {
      id: UtilsRef.slugifyFilename(data.name || '', '').replace(/^-+|-+$/g, '') || UtilsRef.generateId(),
      name: String(data.name || '').trim(),
      desc: String(data.desc || '').trim()
    };
    if (!cat.name) return null;
    // Ensure unique id
    if (Store.getCategory(cat.id)) {
      cat.id = cat.id + '-' + Math.random().toString(36).slice(2, 6);
    }
    state.categories.push(cat);
    save();

    queryTurso([{
      sql: 'INSERT INTO categories (id, name, desc) VALUES (?, ?, ?);',
      args: [
        { type: 'text', value: cat.id },
        { type: 'text', value: cat.name },
        { type: 'text', value: cat.desc }
      ]
    }]).catch(function (e) { console.error('Turso addCategory error:', e); });

    return cat;
  };

  Store.updateCategory = function (id, data) {
    var idx = state.categories.findIndex(function (c) { return c.id === id; });
    if (idx < 0) return false;

    var newName = String(data.name || '').trim();
    var newDesc = String(data.desc || '').trim();
    if (!newName) return false;

    state.categories[idx].name = newName;
    state.categories[idx].desc = newDesc;
    save();

    queryTurso([{
      sql: 'UPDATE categories SET name = ?, desc = ? WHERE id = ?;',
      args: [
        { type: 'text', value: newName },
        { type: 'text', value: newDesc },
        { type: 'text', value: id }
      ]
    }]).catch(function (e) { console.error('Turso updateCategory error:', e); });

    return true;
  };

  Store.deleteCategory = function (id) {
    if (state.categories.length <= 1) return false;
    var idx = state.categories.findIndex(function (c) { return c.id === id; });
    if (idx < 0) return false;

    var fallbackObj = state.categories.find(function (c) { return c.id !== id; });
    var fallbackId = fallbackObj ? fallbackObj.id : DEFAULT_CAT_ID;

    state.entries.forEach(function (e) {
      if (e.categoryId === id) e.categoryId = fallbackId;
    });
    state.documents.forEach(function (d) {
      if (d.categoryId === id) d.categoryId = fallbackId;
    });

    state.categories.splice(idx, 1);
    save();

    queryTurso([
      {
        sql: 'UPDATE entries SET category_id = ? WHERE category_id = ?;',
        args: [{ type: 'text', value: fallbackId }, { type: 'text', value: id }]
      },
      {
        sql: 'DELETE FROM categories WHERE id = ?;',
        args: [{ type: 'text', value: id }]
      }
    ]).catch(function (e) { console.error('Turso deleteCategory error:', e); });

    return true;
  };

  /* ---------- Unified File Model ---------- */
  function mapEntryToFile(e) {
    return {
      id: e.id,
      isDoc: false,
      sourceType: 'entry',
      filename: e.filename || UtilsRef.slugifyFilename(e.title, '.md'),
      title: e.title,
      categoryId: e.categoryId,
      categoryName: Store.getCategoryName(e.categoryId),
      type: e.type || 'command',
      language: e.language || 'Markdown',
      content: e.content || '',
      code: e.code || '',
      notes: e.notes || '',
      tags: (e.tags || []).slice(),
      pinned: !!e.pinned,
      createdAt: e.createdAt,
      updatedAt: e.updatedAt
    };
  }

  function mapDocToFile(d) {
    return {
      id: d.id,
      isDoc: true,
      sourceType: 'doc',
      filename: d.filename || UtilsRef.slugifyFilename(d.title, '.md'),
      title: d.title,
      categoryId: d.categoryId || (Store.getCategory('pentest') ? 'pentest' : (state.categories[0] ? state.categories[0].id : DEFAULT_CAT_ID)),
      categoryName: Store.getCategoryName(d.categoryId || 'pentest'),
      type: 'knowledge',
      language: 'Markdown',
      content: d.content || '',
      code: '',
      notes: d.description || '',
      tags: (d.tags || []).slice(),
      pinned: !!d.pinned,
      createdAt: d.createdAt,
      updatedAt: d.updatedAt
    };
  }

  Store.getAllFiles = function (filters) {
    filters = filters || {};
    var files = [];

    state.documents.forEach(function (d) { files.push(mapDocToFile(d)); });
    state.entries.forEach(function (e) { files.push(mapEntryToFile(e)); });

    if (filters.categoryId) {
      files = files.filter(function (f) { return f.categoryId === filters.categoryId; });
    }
    if (filters.pinnedOnly) {
      files = files.filter(function (f) { return f.pinned; });
    }
    if (filters.type) {
      if (filters.type === 'knowledge') {
        files = files.filter(function (f) { return f.type === 'knowledge' || f.isDoc; });
      } else {
        files = files.filter(function (f) { return f.type === filters.type; });
      }
    }

    files.sort(function (a, b) {
      if (a.pinned !== b.pinned) return a.pinned ? -1 : 1;
      return (b.updatedAt || 0) - (a.updatedAt || 0);
    });

    return files;
  };

  Store.getFile = function (id, isDoc) {
    if (isDoc === true) {
      var d = Store.getDocument(id);
      return d ? mapDocToFile(d) : null;
    }
    if (isDoc === false) {
      var e = Store.getEntry(id);
      return e ? mapEntryToFile(e) : null;
    }
    // Auto-detect
    var doc = Store.getDocument(id);
    if (doc) return mapDocToFile(doc);
    var entry = Store.getEntry(id);
    if (entry) return mapEntryToFile(entry);
    return null;
  };

  /* ---------- Entries ---------- */
  Store.getEntries = function (filters) {
    filters = filters || {};
    var list = state.entries.slice();

    if (filters.categoryId) {
      list = list.filter(function (e) { return e.categoryId === filters.categoryId; });
    }
    if (filters.type) {
      list = list.filter(function (e) { return e.type === filters.type; });
    }
    if (filters.search) {
      var query = filters.search.trim();
      list = list.filter(function (e) {
        return UtilsRef.fuzzyMatch(query, e.title)
          || UtilsRef.fuzzyMatch(query, e.content)
          || UtilsRef.fuzzyMatch(query, e.code)
          || UtilsRef.fuzzyMatch(query, e.notes)
          || e.tags.some(function (t) { return UtilsRef.fuzzyMatch(query, t); });
      });
    }

    list.sort(function (a, b) {
      if (a.pinned !== b.pinned) return a.pinned ? -1 : 1;
      return (b.updatedAt || 0) - (a.updatedAt || 0);
    });

    return list;
  };

  Store.getEntry = function (id) {
    return state.entries.find(function (e) { return e.id === id; }) || null;
  };

  Store.addEntry = function (data) {
    var now = Date.now();
    var isKnow = data.type === 'knowledge';
    var title = String(data.title || '').trim();
    if (!title) return null;

    var entry = {
      id: UtilsRef.generateId(),
      type: ['command', 'file', 'folder', 'knowledge'].indexOf(data.type) >= 0 ? data.type : (isKnow ? 'knowledge' : 'file'),
      title: title,
      filename: String(data.filename || UtilsRef.slugifyFilename(title, '.md')).trim(),
      categoryId: data.categoryId || (state.categories[0] ? state.categories[0].id : DEFAULT_CAT_ID),
      language: String(data.language || 'Markdown').trim(),
      content: String(data.content || '').trim(),
      code: String(data.code || '').trim(),
      notes: String(data.notes || '').trim(),
      tags: Array.isArray(data.tags) ? data.tags.map(function (t) { return String(t).trim(); }).filter(Boolean) : [],
      pinned: !!data.pinned,
      isKnowledge: isKnow,
      createdAt: now,
      updatedAt: now
    };
    state.entries.unshift(entry);
    save();

    queryTurso([{
      sql: 'INSERT INTO entries (id, type, title, category_id, language, content, code, notes, tags, pinned, is_knowledge, created_at, updated_at) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?);',
      args: [
        { type: 'text', value: entry.id },
        { type: 'text', value: entry.type },
        { type: 'text', value: entry.title },
        { type: 'text', value: entry.categoryId },
        { type: 'text', value: entry.language },
        { type: 'text', value: entry.content },
        { type: 'text', value: entry.code },
        { type: 'text', value: entry.notes },
        { type: 'text', value: JSON.stringify(entry.tags) },
        { type: 'integer', value: entry.pinned ? '1' : '0' },
        { type: 'integer', value: entry.isKnowledge ? '1' : '0' },
        { type: 'integer', value: String(entry.createdAt) },
        { type: 'integer', value: String(entry.updatedAt) }
      ]
    }]).catch(function (e) { console.error('Turso addEntry error:', e); });

    return entry;
  };

  Store.updateEntry = function (id, data) {
    var entry = Store.getEntry(id);
    if (!entry) return false;

    if (data.type) {
      entry.type = data.type;
      entry.isKnowledge = data.type === 'knowledge';
    }
    if (data.title !== undefined) {
      var trimmed = String(data.title).trim();
      if (!trimmed) return false;
      entry.title = trimmed;
    }
    if (data.filename !== undefined) {
      entry.filename = String(data.filename).trim() || UtilsRef.slugifyFilename(entry.title, '.md');
    }
    if (data.categoryId !== undefined) entry.categoryId = data.categoryId;
    if (data.language !== undefined) entry.language = String(data.language).trim();
    if (data.content !== undefined) entry.content = String(data.content).trim();
    if (data.code !== undefined) entry.code = String(data.code).trim();
    if (data.notes !== undefined) entry.notes = String(data.notes).trim();
    if (Array.isArray(data.tags)) entry.tags = data.tags.map(function (t) { return String(t).trim(); }).filter(Boolean);
    if (data.pinned !== undefined) entry.pinned = !!data.pinned;
    entry.updatedAt = Date.now();

    save();

    queryTurso([{
      sql: 'UPDATE entries SET type=?, title=?, category_id=?, language=?, content=?, code=?, notes=?, tags=?, pinned=?, is_knowledge=?, updated_at=? WHERE id=?;',
      args: [
        { type: 'text', value: entry.type },
        { type: 'text', value: entry.title },
        { type: 'text', value: entry.categoryId },
        { type: 'text', value: entry.language },
        { type: 'text', value: entry.content },
        { type: 'text', value: entry.code },
        { type: 'text', value: entry.notes },
        { type: 'text', value: JSON.stringify(entry.tags) },
        { type: 'integer', value: entry.pinned ? '1' : '0' },
        { type: 'integer', value: entry.isKnowledge ? '1' : '0' },
        { type: 'integer', value: String(entry.updatedAt) },
        { type: 'text', value: id }
      ]
    }]).catch(function (e) { console.error('Turso updateEntry error:', e); });

    return true;
  };

  Store.deleteEntry = function (id) {
    var idx = state.entries.findIndex(function (e) { return e.id === id; });
    if (idx < 0) return false;
    state.entries.splice(idx, 1);
    save();

    queryTurso([{
      sql: 'DELETE FROM entries WHERE id = ?;',
      args: [{ type: 'text', value: id }]
    }]).catch(function (e) { console.error('Turso deleteEntry error:', e); });

    return true;
  };

  /* ---------- Documents ---------- */
  Store.getDocuments = function () { return state.documents.slice(); };

  Store.getDocument = function (id) {
    return state.documents.find(function (d) { return d.id === id; }) || null;
  };

  Store.updateDocument = function (id, data) {
    var doc = Store.getDocument(id);
    if (!doc) return false;

    if (data.title !== undefined) {
      var trimmed = String(data.title).trim();
      if (!trimmed) return false;
      doc.title = trimmed;
    }
    if (data.filename !== undefined) {
      doc.filename = String(data.filename).trim() || UtilsRef.slugifyFilename(doc.title, '.md');
    }
    if (data.categoryId !== undefined) doc.categoryId = data.categoryId;
    if (data.notes !== undefined) doc.description = String(data.notes).trim();
    if (data.description !== undefined) doc.description = String(data.description).trim();
    if (data.content !== undefined) doc.content = String(data.content).trim();
    if (Array.isArray(data.tags)) doc.tags = data.tags.map(function (t) { return String(t).trim(); }).filter(Boolean);
    if (data.pinned !== undefined) doc.pinned = !!data.pinned;
    doc.updatedAt = Date.now();

    save();

    queryTurso([{
      sql: 'UPDATE documents SET title=?, description=?, tags=?, content=?, updated_at=? WHERE id=?;',
      args: [
        { type: 'text', value: doc.title },
        { type: 'text', value: doc.description || '' },
        { type: 'text', value: JSON.stringify(doc.tags) },
        { type: 'text', value: doc.content },
        { type: 'integer', value: String(doc.updatedAt) },
        { type: 'text', value: id }
      ]
    }]).catch(function (e) { console.error('Turso updateDocument error:', e); });

    return true;
  };

  Store.deleteDocument = function (id) {
    var idx = state.documents.findIndex(function (d) { return d.id === id; });
    if (idx < 0) return false;
    state.documents.splice(idx, 1);
    save();

    queryTurso([{
      sql: 'DELETE FROM documents WHERE id = ?;',
      args: [{ type: 'text', value: id }]
    }]).catch(function (e) { console.error('Turso deleteDocument error:', e); });

    return true;
  };

  /* ---------- Unified File Save / Pin / Delete / Import / Export ---------- */
  Store.saveFile = function (data) {
    if (data.id) {
      if (data.isDoc || Store.getDocument(data.id)) {
        return Store.updateDocument(data.id, data) ? Store.getFile(data.id, true) : null;
      }
      return Store.updateEntry(data.id, data) ? Store.getFile(data.id, false) : null;
    }
    var entry = Store.addEntry(data);
    return entry ? mapEntryToFile(entry) : null;
  };

  Store.deleteFile = function (id, isDoc) {
    if (isDoc || Store.getDocument(id)) {
      return Store.deleteDocument(id);
    }
    return Store.deleteEntry(id);
  };

  Store.togglePin = function (id, isDoc) {
    if (isDoc || Store.getDocument(id)) {
      var doc = Store.getDocument(id);
      if (!doc) return false;
      doc.pinned = !doc.pinned;
      doc.updatedAt = Date.now();
      save();
      return doc.pinned;
    }
    var entry = Store.getEntry(id);
    if (!entry) return false;
    entry.pinned = !entry.pinned;
    entry.updatedAt = Date.now();
    save();

    queryTurso([{
      sql: 'UPDATE entries SET pinned = ?, updated_at = ? WHERE id = ?;',
      args: [
        { type: 'integer', value: entry.pinned ? '1' : '0' },
        { type: 'integer', value: String(entry.updatedAt) },
        { type: 'text', value: id }
      ]
    }]).catch(function (e) { console.error('Turso togglePin error:', e); });

    return entry.pinned;
  };

  Store.exportFileAsMarkdown = function (file) {
    if (!file) return '';
    var parts = ['# ' + file.title];
    var meta = [];
    if (file.categoryName) meta.push('Thư mục: ' + file.categoryName);
    if (file.tags && file.tags.length) meta.push('Tags: ' + file.tags.join(', '));
    if (meta.length) parts.push('> ' + meta.join(' | '));
    if (file.content) parts.push(file.content);
    if (file.code) {
      var lang = (file.language || '').toLowerCase().replace(/[^a-z0-9]/g, '');
      parts.push('```' + lang + '\n' + file.code + '\n```');
    }
    if (file.notes && !file.isDoc) {
      parts.push('## Ghi chú\n' + file.notes);
    }
    return parts.join('\n\n') + '\n';
  };

  Store.importMarkdownFile = function (filename, rawText, categoryId) {
    var text = String(rawText || '').replace(/\r\n/g, '\n').trim();
    var lines = text.split('\n');
    var title = String(filename || 'Untitled').replace(/\.(md|txt|markdown)$/i, '').trim();
    var content = text;

    if (lines.length && /^#\s+(.+)/.test(lines[0])) {
      title = lines[0].replace(/^#\s+/, '').trim();
      content = lines.slice(1).join('\n').trim();
    }

    return Store.saveFile({
      type: 'knowledge',
      title: title || 'Ghi chú nhập từ file',
      filename: UtilsRef.slugifyFilename(filename || title, '.md'),
      categoryId: categoryId || (state.categories[0] ? state.categories[0].id : DEFAULT_CAT_ID),
      language: 'Markdown',
      content: content,
      code: '',
      notes: '',
      tags: ['imported']
    });
  };

  /* ---------- Legacy Compat Getters ---------- */
  Store.getKnowledgeItems = function (filters) {
    filters = filters || {};
    var results = state.documents.map(mapDocToFile);
    if (filters.category) {
      results = results.filter(function (item) { return item.categoryId === filters.category; });
    }
    if (filters.search) {
      var q = filters.search.trim();
      results = results.filter(function (item) {
        return UtilsRef.fuzzyMatch(q, item.title)
          || UtilsRef.fuzzyMatch(q, item.notes)
          || UtilsRef.fuzzyMatch(q, item.content)
          || (item.tags || []).some(function (t) { return UtilsRef.fuzzyMatch(q, t); });
      });
    }
    return results;
  };

  Store.getCheatSheets = function (filters) {
    filters = filters || {};
    var list = state.entries.filter(function (e) {
      return e.code && e.code.trim().length > 0 && !e.isKnowledge;
    });
    if (filters.search) {
      var q = filters.search.trim();
      list = list.filter(function (e) {
        return UtilsRef.fuzzyMatch(q, e.title)
          || UtilsRef.fuzzyMatch(q, e.code)
          || UtilsRef.fuzzyMatch(q, e.content)
          || e.tags.some(function (tag) { return UtilsRef.fuzzyMatch(q, tag); });
      });
    }
    return list;
  };

  /* ---------- Stats & Export/Reset ---------- */
  Store.getStats = function () {
    var allFiles = Store.getAllFiles();
    return {
      total: allFiles.length,
      entries: state.entries.length,
      documents: state.documents.length,
      categories: state.categories.length,
      pinned: allFiles.filter(function (f) { return f.pinned; }).length
    };
  };

  Store.exportData = function () {
    return JSON.stringify(state, null, 2);
  };

  Store.importData = function (jsonStr) {
    try {
      var data = JSON.parse(jsonStr);
      if (!data || typeof data !== 'object') return false;
      state = normalize(data);
      save();
      return true;
    } catch (e) {
      console.error('Import error:', e);
      return false;
    }
  };

  Store.resetToStandardized = function () {
    if (root.SEED_DATA) {
      state = normalize(root.SEED_DATA);
      save();
      return true;
    }
    return false;
  };

  Store.resetData = function () {
    var ls = getLocalStorage();
    if (ls) ls.removeItem(STORAGE_KEY);
    Store.init({ skipSync: true });
  };

  root.Store = Store;
  if (typeof module !== 'undefined' && module.exports) {
    module.exports = Store;
  }
})(typeof window !== 'undefined' ? window : globalThis);
