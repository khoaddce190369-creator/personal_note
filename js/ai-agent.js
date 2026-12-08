/* ============================================
   AI Agent — Hybrid Local Smart Engine + Optional BYOK LLM
   Capabilities:
   1. Quick Note structuring -> Save directly as a File
   2. Smart Semantic + Grep Search across all notes
   3. Analyze open file / Explain commands, flags & concepts
   4. Optional Gemini / OpenAI-compatible RAG mode
   ============================================ */
(function (root) {
  'use strict';

  var UtilsRef = root.Utils || (typeof require === 'function' ? require('./utils.js') : null);
  var SearchRef = root.SearchEngine || (typeof require === 'function' ? require('./search.js') : null);

  var AI_CONFIG_KEY = 'smartnote_ai_config_v1';
  var AIAgent = {};

  function getLS() {
    try { if (typeof localStorage !== 'undefined') return localStorage; } catch (e) {}
    return null;
  }

  AIAgent.getConfig = function () {
    var defaults = {
      provider: 'local', // 'local' | 'gemini' | 'openai'
      apiKey: '',
      model: 'gemini-2.5-flash',
      baseUrl: 'https://api.openai.com/v1'
    };
    var ls = getLS();
    if (!ls) return defaults;
    try {
      var raw = ls.getItem(AI_CONFIG_KEY);
      if (!raw) return defaults;
      var parsed = JSON.parse(raw);
      return Object.assign({}, defaults, parsed);
    } catch (e) {
      return defaults;
    }
  };

  AIAgent.saveConfig = function (cfg) {
    var ls = getLS();
    if (!ls) return;
    var current = AIAgent.getConfig();
    var next = Object.assign({}, current, cfg || {});
    ls.setItem(AI_CONFIG_KEY, JSON.stringify(next));
    return next;
  };

  /* ─── Knowledge Dictionary for Offline Command & Flag Analysis ─── */
  var COMMAND_KNOWLEDGE = {
    nmap: {
      summary: 'Nmap (Network Mapper) — Công cụ quét mạng, phát hiện cổng mở, dịch vụ và hệ điều hành.',
      flags: {
        '-sS': 'TCP SYN Stealth Scan (quét nửa mở, nhanh và ít bị ghi log kết nối đầy đủ)',
        '-sT': 'TCP Connect Scan (dùng khi không có quyền root)',
        '-sU': 'UDP Scan (quét các dịch vụ chạy UDP như DNS 53, SNMP 161)',
        '-sV': 'Service Version Detection (dò phiên bản chính xác của dịch vụ trên cổng mở)',
        '-sC': 'Chạy tập script NSE mặc định để kiểm tra thông tin và lỗ hổng cơ bản',
        '-O': 'OS Detection (nhận diện hệ điều hành đích)',
        '-p-': 'Quét toàn bộ 65,535 cổng TCP',
        '-T4': 'Tăng tốc độ quét (Aggressive timing)',
        '-oA': 'Lưu kết quả ra cả 3 định dạng (.nmap, .gnmap, .xml)',
        '-oN': 'Lưu kết quả ra file văn bản thường',
        '-Pn': 'Bỏ qua bước kiểm tra host sống bằng ping (hữu ích khi target chặn ICMP)',
        '--min-rate': 'Đặt tốc độ gửi gói tối thiểu mỗi giây',
        '--script': 'Chạy script NSE cụ thể (vd: vuln, smb-vuln*)'
      }
    },
    ffuf: {
      summary: 'ffuf (Fuzz Faster U Fool) — Công cụ web fuzzer tốc độ cao viết bằng Go.',
      flags: {
        '-u': 'URL mục tiêu có chứa từ khóa FUZZ tại vị trí cần thay thế',
        '-w': 'Đường dẫn tới file wordlist',
        '-H': 'Thêm HTTP Header tùy chỉnh (vd: Host, Cookie, Authorization)',
        '-mc': 'Chỉ giữ lại các HTTP status code khớp điều kiện (Match Code)',
        '-fc': 'Loại bỏ các HTTP status code chỉ định (Filter Code)',
        '-fs': 'Loại bỏ phản hồi có kích thước byte cố định (Filter Size — rất quan trọng để lọc trang lỗi giả)',
        '-fw': 'Loại bỏ phản hồi theo số lượng từ (Filter Words)',
        '-t': 'Số luồng (threads) chạy song song',
        '-x': 'Chỉ định Proxy (vd: http://127.0.0.1:8080 cho Burp Suite)'
      }
    },
    gobuster: {
      summary: 'Gobuster — Công cụ brute-force thư mục web, DNS subdomain và virtual host.',
      flags: {
        'dir': 'Chế độ dò tìm thư mục và tập tin trên web',
        '-u': 'URL mục tiêu',
        '-w': 'File wordlist',
        '-x': 'Danh sách phần mở rộng file cần dò (vd: php,txt,html,bak)',
        '-t': 'Số luồng đồng thời',
        '-k': 'Bỏ qua xác thực chứng chỉ SSL/TLS không hợp lệ'
      }
    },
    hydra: {
      summary: 'THC-Hydra — Công cụ dò mật khẩu trực tuyến cho SSH, FTP, HTTP Form, RDP...',
      flags: {
        '-l': 'Chỉ định một tên đăng nhập duy nhất',
        '-L': 'Chỉ định danh sách tên đăng nhập từ file',
        '-p': 'Chỉ định một mật khẩu duy nhất',
        '-P': 'Chỉ định file wordlist mật khẩu',
        '-t': 'Số kết nối song song',
        '-f': 'Dừng ngay khi tìm thấy cặp username/password hợp lệ đầu tiên'
      }
    },
    hashcat: {
      summary: 'Hashcat — Công cụ khôi phục mật khẩu từ mã băm (hash) tận dụng GPU.',
      flags: {
        '-m': 'Loại hash mode (0: MD5, 1000: NTLM, 1400: SHA256, 3200: bcrypt)',
        '-a': 'Chế độ tấn công (0: Straight/Wordlist, 3: Brute-force/Mask)',
        '-r': 'Áp dụng file quy tắc biến đổi từ (Rules)',
        '--show': 'Hiển thị các hash đã bẻ khóa thành công từ potfile'
      }
    },
    curl: {
      summary: 'cURL — Công cụ gửi/nhận dữ liệu qua HTTP, HTTPS, FTP từ dòng lệnh.',
      flags: {
        '-X': 'Chỉ định HTTP Method (GET, POST, PUT, DELETE)',
        '-H': 'Truyền HTTP Header',
        '-d': 'Gửi dữ liệu body (thường dùng cho POST)',
        '-i': 'Hiển thị cả HTTP Response Headers cùng nội dung trả về',
        '-I': 'Chỉ gửi request HEAD để xem headers',
        '-L': 'Tự động đi theo chuyển hướng (Follow redirects 301/302)',
        '-k': 'Cho phép kết nối HTTPS không kiểm tra chứng chỉ',
        '-s': 'Chế độ im lặng (Silent), ẩn thanh tiến trình',
        '-o': 'Ghi kết quả ra file'
      }
    },
    grep: {
      summary: 'grep — Tìm kiếm chuỗi hoặc biểu thức chính quy (Regex) trong file hoặc luồng dữ liệu.',
      flags: {
        '-i': 'Không phân biệt chữ hoa/thường (Case-insensitive)',
        '-r': 'Tìm kiếm đệ quy trong toàn bộ thư mục con',
        '-n': 'Hiển thị số thứ tự dòng tìm thấy',
        '-v': 'Đảo ngược kết quả (hiển thị các dòng KHÔNG khớp)',
        '-E': 'Sử dụng Extended Regular Expressions (egrep)',
        '-o': 'Chỉ in ra phần chuỗi khớp thay vì cả dòng',
        '-C': 'Hiển thị N dòng ngữ cảnh trước và sau dòng khớp'
      }
    },
    find: {
      summary: 'find — Tìm kiếm tập tin và thư mục theo tên, quyền, kích thước, thời gian.',
      flags: {
        '-name': 'Tìm theo tên file (có phân biệt hoa/thường)',
        '-iname': 'Tìm theo tên file (không phân biệt hoa/thường)',
        '-type': 'Loại đối tượng (f: file, d: thư mục, l: symlink)',
        '-perm': 'Tìm theo quyền truy cập (vd: -u=s cho SUID binaries)',
        '-exec': 'Thực thi lệnh lên mỗi kết quả tìm được'
      }
    },
    tail: {
      summary: 'tail — Xem phần cuối của file, cực kỳ hữu ích khi theo dõi log realtime.',
      flags: {
        '-f': 'Theo dõi dữ liệu mới ghi thêm vào file theo thời gian thực (Follow)',
        '-n': 'Số dòng cuối muốn hiển thị (vd: -n 100)'
      }
    },
    systemctl: {
      summary: 'systemctl — Trình quản lý dịch vụ hệ thống (systemd) trên Linux.',
      flags: {
        'status': 'Kiểm tra trạng thái hoạt động và log gần nhất của dịch vụ',
        'restart': 'Khởi động lại dịch vụ (áp dụng cấu hình mới)',
        'reload': 'Nạp lại cấu hình mà không ngắt kết nối hiện tại',
        'enable': 'Cho phép dịch vụ tự khởi động cùng hệ thống'
      }
    },
    ss: {
      summary: 'ss (Socket Statistics) — Kiểm tra các cổng mạng và kết nối TCP/UDP đang mở trên Linux.',
      flags: {
        '-t': 'Hiển thị socket TCP',
        '-u': 'Hiển thị socket UDP',
        '-l': 'Chỉ hiển thị các cổng đang lắng nghe (Listening)',
        '-p': 'Hiển thị tiến trình/PID đang giữ cổng (cần quyền sudo)',
        '-n': 'Hiển thị số cổng thay vì phân giải tên dịch vụ'
      }
    },
    nc: {
      summary: 'Netcat (nc) — Công cụ đọc/ghi dữ liệu qua kết nối TCP/UDP, thường dùng để lắng nghe hoặc mở shell.',
      flags: {
        '-l': 'Chế độ lắng nghe kết nối đến (Listen)',
        '-v': 'Hiển thị thông tin chi tiết (Verbose)',
        '-n': 'Không phân giải tên miền DNS',
        '-p': 'Chỉ định cổng lắng nghe',
        '-e': 'Thực thi chương trình sau khi kết nối (vd: /bin/bash)'
      }
    },
    chmod: {
      summary: 'chmod — Thay đổi quyền truy cập (Read=4, Write=2, Execute=1) cho Owner, Group, Others.',
      flags: {
        '+x': 'Cấp quyền thực thi (Execute) cho file hoặc script',
        '-R': 'Áp dụng đệ quy cho toàn bộ thư mục con',
        '755': 'Owner toàn quyền (rwx), Group & Others chỉ đọc/thực thi (r-x)',
        '600': 'Chỉ Owner đọc/ghi (rw-), bảo mật cho SSH key'
      }
    },
    tcpdump: {
      summary: 'tcpdump — Bắt và phân tích gói tin mạng trực tiếp từ giao diện mạng.',
      flags: {
        '-i': 'Chọn card mạng cần bắt (vd: eth0, tun0, any)',
        '-n': 'Không phân giải IP thành tên miền',
        '-nn': 'Không phân giải cả IP lẫn số cổng',
        '-w': 'Ghi gói tin ra file .pcap để mở bằng Wireshark',
        '-c': 'Dừng sau khi bắt đủ N gói tin'
      }
    }
  };

  var SEMANTIC_EXPANSIONS = [
    { patterns: ['quet cong', 'quet port', 'mo cong', 'port scan', 'kiem tra port', 'listening'], query: 'nmap OR ss' },
    { patterns: ['leo thang', 'dac quyen', 'suid', 'privilege', 'root'], query: 'privilege-escalation OR suid OR sudo' },
    { patterns: ['vuot tuong lua', 'tuong lua', 'waf', 'evasion', 'ne tranh'], query: 'waf OR bypass OR evasion' },
    { patterns: ['tai file', 'upload', 'shell anh', 'file upload'], query: 'upload OR htaccess' },
    { patterns: ['doc file', 'duyet thu muc', 'lfi', 'traversal'], query: 'traversal OR lfi OR passwd' },
    { patterns: ['mat khau', 'be khoa', 'crack', 'brute'], query: 'hydra OR hashcat OR john' },
    { patterns: ['sql', 'sqli', 'dang nhap', 'union'], query: 'sqli OR sql' },
    { patterns: ['xss', 'cookie', 'script'], query: 'xss' },
    { patterns: ['ssrf', 'metadata', 'aws', 'localhost'], query: 'ssrf' },
    { patterns: ['reverse shell', 'ket noi nguoc', 'shell'], query: 'reverse-shell OR bash' },
    { patterns: ['do thu muc', 'fuzz', 'subdomain', 'vhost'], query: 'ffuf OR gobuster' },
    { patterns: ['giam sat', 'siem', 'soc', 'wazuh'], query: 'wazuh' },
    { patterns: ['log', 'theo doi', 'nhat ky'], query: 'tail OR grep OR log' },
    { patterns: ['nginx', 'web server', 'reverse proxy'], query: 'nginx OR systemctl' },
    { patterns: ['css', 'bo cuc', 'giao dien', 'margin', 'padding'], query: 'css' },
    { patterns: ['html', 'the', 'dom'], query: 'html' }
  ];

  /* ─── Helper: Detect best folder and tags for text ─── */
  function detectCategoryAndTags(text, categories) {
    var norm = UtilsRef.normalizeText(text);
    var tags = [];
    var language = 'Markdown';
    var categoryId = categories && categories.length ? categories[0].id : 'default';

    function hasCat(id) {
      return categories && categories.some(function (c) { return c.id === id; });
    }

    var tagRules = [
      { kw: ['nmap', '-ss', '-sv'], tag: 'nmap', cat: 'pentest', lang: 'Bash' },
      { kw: ['sql', 'sqli', 'union select', 'or 1=1'], tag: 'sqli', cat: 'pentest', lang: 'SQL' },
      { kw: ['xss', '<script', 'onerror='], tag: 'xss', cat: 'pentest', lang: 'JavaScript' },
      { kw: ['ffuf', 'gobuster', 'fuzz'], tag: 'fuzzing', cat: 'pentest', lang: 'Bash' },
      { kw: ['hydra', 'hashcat', 'john'], tag: 'cracking', cat: 'pentest', lang: 'Bash' },
      { kw: ['upload', 'htaccess', 'webshell'], tag: 'file-upload', cat: 'pentest', lang: 'HTTP' },
      { kw: ['../', 'lfi', 'etc/passwd', 'traversal'], tag: 'lfi', cat: 'pentest', lang: 'HTTP' },
      { kw: ['ssrf', '169.254.169.254'], tag: 'ssrf', cat: 'pentest', lang: 'HTTP' },
      { kw: ['reverse shell', '/dev/tcp', 'nc -lvnp'], tag: 'reverse-shell', cat: 'pentest', lang: 'Bash' },
      { kw: ['wazuh', 'ossec', 'agent_control'], tag: 'wazuh', cat: 'wazuh', lang: 'Bash' },
      { kw: ['systemctl', 'nginx', 'iptables', 'ss ', 'tcpdump', 'curl'], tag: 'linux', cat: 'linux-system', lang: 'Bash' },
      { kw: ['tail', 'grep', 'chmod', 'chown', 'find ', 'tar '], tag: 'cli', cat: 'linux-file', lang: 'Bash' },
      { kw: ['html', '<div', '<form'], tag: 'html', cat: 'html', lang: 'HTML' },
      { kw: ['css', 'flexbox', 'grid', 'padding', 'margin'], tag: 'css', cat: 'css', lang: 'CSS' },
      { kw: ['python', 'def ', 'import '], tag: 'python', cat: '', lang: 'Python' },
      { kw: ['docker', 'kubectl', 'git '], tag: 'devops', cat: 'linux-system', lang: 'Bash' }
    ];

    for (var i = 0; i < tagRules.length; i++) {
      var rule = tagRules[i];
      var matched = rule.kw.some(function (k) { return norm.indexOf(k) >= 0; });
      if (matched) {
        if (tags.indexOf(rule.tag) < 0) tags.push(rule.tag);
        if (rule.cat && hasCat(rule.cat)) categoryId = rule.cat;
        if (rule.lang) language = rule.lang;
      }
    }

    if (!tags.length) tags.push('note');
    return { categoryId: categoryId, tags: tags.slice(0, 5), language: language };
  }

  /* ─── 1. Quick Note Structurer ─── */
  AIAgent.structureQuickNote = function (rawInput, categories) {
    var text = String(rawInput || '').trim();
    text = text.replace(/^\/note\s+/i, '')
      .replace(/^(ghi\s*ch[uú]\s*(nhanh)?|note\s*(l[aạ]i)?|l[uư]u\s*(l[aạ]i)?)\s*:?\s*/i, '')
      .trim();

    if (!text) return null;

    var lines = text.split('\n').map(function (l) { return l.trimRight(); }).filter(function (l, idx, arr) {
      return l.trim() !== '' || (idx > 0 && arr[idx - 1].trim() !== '');
    });

    // Detect fenced code blocks or single CLI lines
    var codeLines = [];
    var proseLines = [];
    var inFence = false;
    var cliRegex = /^(sudo\s+|nmap\s+|ffuf\s+|gobuster\s+|hydra\s+|hashcat\s+|curl\s+|wget\s+|grep\s+|tail\s+|find\s+|chmod\s+|chown\s+|systemctl\s+|iptables\s+|tcpdump\s+|ss\s+|nc\s+|ssh\s+|docker\s+|git\s+|python3?\s+|php\s+|select\s+|union\s+|<\?php|<script|\$\(|\/bin\/)/i;

    lines.forEach(function (line) {
      if (/^```/.test(line.trim())) {
        inFence = !inFence;
        return;
      }
      if (inFence || cliRegex.test(line.trim())) {
        codeLines.push(line);
      } else {
        proseLines.push(line);
      }
    });

    var title = '';
    if (proseLines.length) {
      var firstProse = proseLines[0].replace(/^#+\s*/, '').trim();
      if (firstProse.length <= 80 && proseLines.length > 1) {
        title = firstProse;
        proseLines.shift();
      } else if (firstProse.length <= 70) {
        title = firstProse;
      } else {
        title = firstProse.slice(0, 64).trim() + '...';
      }
    } else if (codeLines.length) {
      var cmdHead = codeLines[0].trim().split(/\s+/).slice(0, 3).join(' ');
      title = 'Ghi chú lệnh: ' + cmdHead;
    } else {
      title = 'Ghi chú nhanh';
    }

    var detected = detectCategoryAndTags(text, categories);
    var isCommand = codeLines.length > 0 && proseLines.length <= 2;

    var finalContent = proseLines.join('\n').trim();
    if (!finalContent && codeLines.length) {
      finalContent = 'Ghi chú nhanh được tạo tự động từ AI Agent.';
    }

    return {
      type: isCommand ? 'command' : 'knowledge',
      title: title,
      filename: UtilsRef.slugifyFilename(title, '.md'),
      categoryId: detected.categoryId,
      language: detected.language,
      content: finalContent,
      code: codeLines.join('\n').trim(),
      notes: '',
      tags: detected.tags,
      pinned: false
    };
  };

  /* ─── 2. Smart Search (Semantic expansion + SearchEngine) ─── */
  AIAgent.smartSearch = function (query, files) {
    var raw = String(query || '').replace(/^\/(find|search|grep)\s+/i, '').trim();
    if (!raw) {
      return { hits: [], effectiveQuery: '', expanded: false };
    }

    // First try direct Google+Grep search
    var direct = SearchRef.searchFiles(files, raw, {});
    var norm = UtilsRef.normalizeText(raw);
    var expandedQuery = null;

    for (var i = 0; i < SEMANTIC_EXPANSIONS.length; i++) {
      var exp = SEMANTIC_EXPANSIONS[i];
      if (exp.patterns.some(function (p) { return norm.indexOf(p) >= 0; })) {
        expandedQuery = exp.query;
        break;
      }
    }

    if (direct.results.length >= 1 && !direct.results[0].isFuzzy) {
      return { hits: direct.results.slice(0, 8), effectiveQuery: raw, expanded: false };
    }

    if (expandedQuery) {
      var semanticRes = SearchRef.searchFiles(files, expandedQuery, {});
      if (semanticRes.results.length) {
        return { hits: semanticRes.results.slice(0, 8), effectiveQuery: expandedQuery, expanded: true };
      }
    }

    // Broaden by OR-ing individual meaningful words (> 2 chars)
    var words = norm.split(/\s+/).filter(function (w) { return w.length > 2 && ['tim', 'kiem', 'cho', 'toi', 'lenh', 'cach', 'la', 'gi', 'nao', 'o', 'dau'].indexOf(w) < 0; });
    if (words.length > 1) {
      var orQ = words.join(' OR ');
      var broadRes = SearchRef.searchFiles(files, orQ, {});
      if (broadRes.results.length) {
        return { hits: broadRes.results.slice(0, 8), effectiveQuery: orQ, expanded: true };
      }
    }

    return { hits: direct.results.slice(0, 8), effectiveQuery: raw, expanded: false };
  };

  /* ─── 3. Command & File Analyzer ─── */
  AIAgent.analyzeCommandOrText = function (text) {
    var src = String(text || '').trim();
    if (!src) return null;

    var findings = [];
    var tokens = src.split(/\s+/);
    var matchedTools = [];

    Object.keys(COMMAND_KNOWLEDGE).forEach(function (tool) {
      var rx = new RegExp('(^|[\\s;|&/])' + tool + '(\\s|$)', 'i');
      if (rx.test(src)) {
        matchedTools.push(tool);
        var info = COMMAND_KNOWLEDGE[tool];
        var flagNotes = [];
        Object.keys(info.flags).forEach(function (flag) {
          if (src.indexOf(flag) >= 0) {
            flagNotes.push('- `' + flag + '`: ' + info.flags[flag]);
          }
        });
        findings.push('### Công cụ `' + tool + '`\n' + info.summary + (flagNotes.length ? '\n\n**Tham số / Cờ xuất hiện:**\n' + flagNotes.join('\n') : ''));
      }
    });

    // Security payload checks
    if (/(\bunion\s+select\b|'\s*or\s+1\s*=\s*1|sleep\(|waitfor\s+delay|extractvalue\()/i.test(src)) {
      findings.push('### Phân tích Payload SQL Injection\n- Chuỗi chứa cấu trúc thao tác truy vấn SQL (`UNION`, `OR 1=1`, hàm tạo trễ hoặc trích xuất lỗi).\n- Dùng để kiểm thử khả năng nối chuỗi thiếu Prepared Statement trên backend.');
    }
    if (/(<script|onerror\s*=|onload\s*=|javascript:)/i.test(src)) {
      findings.push('### Phân tích Payload XSS\n- Phát hiện thẻ/sự kiện thực thi JavaScript phía trình duyệt (`<script>`, `onerror`, `onload`).\n- Cần mã hóa HTML entities (escape) khi render dữ liệu người dùng.');
    }
    if (/(\.\.\/|\.\.\\|%2e%2e|\/etc\/passwd|php:\/\/filter)/i.test(src)) {
      findings.push('### Phân tích Path Traversal / LFI\n- Sử dụng chuỗi nhảy thư mục (`../` hoặc URL-encoded `%2e%2e`) hoặc PHP Stream Wrapper (`php://filter`) để đọc file ngoài thư mục gốc web.');
    }
    if (tokens.length > 0 && !findings.length) {
      return null;
    }
    return findings.join('\n\n');
  };

  AIAgent.analyzeFile = function (file) {
    if (!file) {
      return 'Hiện chưa có file nào được mở. Hãy chọn một ghi chú bất kỳ hoặc dán câu lệnh cần phân tích vào ô chat.';
    }

    var body = [file.content, file.code, file.notes].filter(Boolean).join('\n');
    var lines = body ? body.split('\n') : [];
    var words = body.trim() ? body.trim().split(/\s+/).length : 0;
    var headings = lines.filter(function (l) { return /^#{1,3}\s+/.test(l); }).map(function (l) { return l.replace(/^#+\s+/, '').trim(); });

    var sections = [];
    sections.push('### Tổng quan file `' + file.filename + '`');
    sections.push(
      '- **Tiêu đề:** ' + file.title + '\n'
      + '- **Thư mục:** ' + (file.categoryName || 'Chưa phân loại') + '\n'
      + '- **Thống kê:** ' + lines.length + ' dòng · ' + words + ' từ'
      + (file.tags && file.tags.length ? '\n- **Tags:** ' + file.tags.map(function (t) { return '`' + t + '`'; }).join(', ') : '')
    );

    if (headings.length) {
      sections.push('### Cấu trúc mục chính (' + headings.length + ')\n' + headings.slice(0, 8).map(function (h) { return '- ' + h; }).join('\n'));
    }

    var cmdAnalysis = AIAgent.analyzeCommandOrText((file.code || '') + '\n' + (file.content || ''));
    if (cmdAnalysis) {
      sections.push(cmdAnalysis);
    } else if (file.content) {
      var preview = file.content.replace(/[#`*]/g, '').trim().slice(0, 260);
      sections.push('### Tóm tắt nội dung\n' + preview + (file.content.length > 260 ? '...' : ''));
    }

    return sections.join('\n\n');
  };

  /* ─── 4. Optional Cloud LLM Call (Gemini / OpenAI) with RAG ─── */
  function callCloudLLM(cfg, prompt, contextFiles, activeFile) {
    var contextText = '';
    if (activeFile) {
      contextText += '--- FILE ĐANG MỞ ---\nTiêu đề: ' + activeFile.title + '\nNội dung:\n' + (activeFile.content || '').slice(0, 2500) + '\nCode:\n' + (activeFile.code || '').slice(0, 1500) + '\n\n';
    }
    if (contextFiles && contextFiles.length) {
      contextText += '--- TÀI LIỆU LIÊN QUAN TRONG KHO ---\n';
      contextFiles.slice(0, 4).forEach(function (hit, idx) {
        var f = hit.file;
        contextText += '[' + (idx + 1) + '] ' + f.title + ' (' + f.filename + ')\n'
          + (f.content || '').slice(0, 600) + '\n'
          + (f.code ? '```\n' + f.code.slice(0, 500) + '\n```\n' : '') + '\n';
      });
    }

    var systemPrompt = 'Bạn là trợ lý ghi chú thông minh (AI Agent) tích hợp trong ứng dụng SmartNote. '
      + 'Trả lời ngắn gọn, chính xác, súc tích bằng tiếng Việt (dùng Markdown sạch, không dùng emoji). '
      + 'Ưu tiên tham chiếu dữ liệu từ kho ghi chú bên dưới nếu có liên quan.';

    var fullPrompt = contextText + 'Yêu cầu của người dùng: ' + prompt;

    if (cfg.provider === 'gemini') {
      var model = cfg.model || 'gemini-2.5-flash';
      var url = 'https://generativelanguage.googleapis.com/v1beta/models/' + encodeURIComponent(model) + ':generateContent?key=' + encodeURIComponent(cfg.apiKey);
      return fetch(url, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          systemInstruction: { parts: [{ text: systemPrompt }] },
          contents: [{ role: 'user', parts: [{ text: fullPrompt }] }]
        })
      }).then(function (r) {
        if (!r.ok) throw new Error('Gemini API HTTP ' + r.status);
        return r.json();
      }).then(function (data) {
        var text = data && data.candidates && data.candidates[0] && data.candidates[0].content && data.candidates[0].content.parts
          ? data.candidates[0].content.parts.map(function (p) { return p.text || ''; }).join('')
          : '';
        if (!text) throw new Error('Không nhận được phản hồi từ Gemini.');
        return text;
      });
    }

    if (cfg.provider === 'openai') {
      var base = (cfg.baseUrl || 'https://api.openai.com/v1').replace(/\/$/, '');
      var oaModel = cfg.model || 'gpt-4o-mini';
      return fetch(base + '/chat/completions', {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          'Authorization': 'Bearer ' + cfg.apiKey
        },
        body: JSON.stringify({
          model: oaModel,
          messages: [
            { role: 'system', content: systemPrompt },
            { role: 'user', content: fullPrompt }
          ]
        })
      }).then(function (r) {
        if (!r.ok) throw new Error('LLM API HTTP ' + r.status);
        return r.json();
      }).then(function (data) {
        var text = data && data.choices && data.choices[0] && data.choices[0].message && data.choices[0].message.content;
        if (!text) throw new Error('Không nhận được phản hồi từ API.');
        return text;
      });
    }

    return Promise.reject(new Error('No cloud provider'));
  }

  /* ─── Unified Ask Entry Point ─── */
  AIAgent.ask = function (userMessage, context) {
    context = context || {};
    var msg = String(userMessage || '').trim();
    var files = context.files || [];
    var categories = context.categories || [];
    var activeFile = context.activeFile || null;

    if (!msg) {
      return Promise.resolve({
        mode: 'help',
        reply: 'Nhập câu hỏi, dán câu lệnh cần giải thích, hoặc dùng lệnh nhanh:\n- `/note <nội dung>` để tạo nhanh thành file ghi chú\n- `/find <từ khóa>` để tìm kiếm thông minh trong toàn bộ kho\n- `/analyze` để phân tích file đang mở',
        references: [],
        draftFile: null
      });
    }

    // 1. Explicit Quick Note command or natural intent
    if (/^\/note\b/i.test(msg) || /^(tạo\s*note|note\s*lại|ghi\s*chú\s*nhanh|lưu\s*lại)\s+/i.test(msg)) {
      var draft = AIAgent.structureQuickNote(msg, categories);
      if (draft) {
        return Promise.resolve({
          mode: 'note',
          reply: 'Đã cấu trúc ghi chú thành file **`' + draft.filename + '`**.\n- **Tiêu đề:** ' + draft.title + '\n- **Tags:** ' + draft.tags.join(', '),
          draftFile: draft,
          references: []
        });
      }
    }

    // 2. Explicit Analyze active file
    if (/^\/analyze\b/i.test(msg) || /^(phân tích|tóm tắt)\s*(file|bài|ghi chú)?\s*(này|hiện tại)?$/i.test(msg)) {
      return Promise.resolve({
        mode: 'analyze',
        reply: AIAgent.analyzeFile(activeFile),
        references: activeFile ? [{ file: activeFile, score: 100 }] : [],
        draftFile: null
      });
    }

    // 3. Explicit Search command
    var isSearchIntent = /^\/(find|search|grep)\b/i.test(msg)
      || /^(tìm|tra cứu|kiếm|có file nào|payload nào|lệnh nào|ở đâu)\b/i.test(msg);

    var searchRes = AIAgent.smartSearch(msg, files);

    // 4. If Cloud LLM is configured and user isn't purely asking for /note or /find
    var cfg = AIAgent.getConfig();
    if (cfg.provider !== 'local' && cfg.apiKey && !/^\/(note|find|grep)\b/i.test(msg)) {
      return callCloudLLM(cfg, msg, searchRes.hits, activeFile)
        .then(function (aiReply) {
          return {
            mode: 'cloud',
            reply: aiReply,
            references: searchRes.hits.slice(0, 4),
            draftFile: null
          };
        })
        .catch(function (err) {
          // Graceful fallback to local smart engine
          var localFallback = buildLocalAnswer(msg, activeFile, searchRes);
          localFallback.reply = '> **Chế độ Offline (Cloud API lỗi: ' + err.message + ')**\n\n' + localFallback.reply;
          return localFallback;
        });
    }

    if (isSearchIntent) {
      return Promise.resolve(buildSearchReply(msg, searchRes));
    }

    return Promise.resolve(buildLocalAnswer(msg, activeFile, searchRes));
  };

  function buildSearchReply(rawMsg, searchRes) {
    if (!searchRes.hits.length) {
      return {
        mode: 'search',
        reply: 'Không tìm thấy file nào khớp với `' + rawMsg + '`. Bạn có thể thử cú pháp Grep (vd: `/nmap|masscan/`) hoặc dùng `/note` để tạo ghi chú mới.',
        references: [],
        draftFile: null
      };
    }
    var lines = ['Tìm thấy **' + searchRes.hits.length + '** file liên quan' + (searchRes.expanded ? ' (đã mở rộng theo ngữ nghĩa: `' + searchRes.effectiveQuery + '`)' : '') + ':'];
    searchRes.hits.slice(0, 5).forEach(function (hit) {
      var f = hit.file;
      var snippet = hit.lineMatches && hit.lineMatches.length
        ? ' — `L' + hit.lineMatches[0].lineNum + ': ' + hit.lineMatches[0].text.trim().slice(0, 70) + '`'
        : '';
      lines.push('- **' + f.title + '** (`' + f.filename + '`)' + snippet);
    });
    return {
      mode: 'search',
      reply: lines.join('\n'),
      references: searchRes.hits.slice(0, 5),
      draftFile: null
    };
  }

  function buildLocalAnswer(msg, activeFile, searchRes) {
    var cmdExplain = AIAgent.analyzeCommandOrText(msg);
    if (cmdExplain) {
      return {
        mode: 'explain',
        reply: cmdExplain,
        references: searchRes.hits.slice(0, 3),
        draftFile: null
      };
    }

    // If question refers to currently open file
    if (activeFile && /(file này|bài này|đoạn này|giải thích|ý nghĩa|tại sao|làm sao|cách dùng)/i.test(msg)) {
      var activeAnalysis = AIAgent.analyzeFile(activeFile);
      return {
        mode: 'analyze',
        reply: activeAnalysis,
        references: [{ file: activeFile, score: 100 }],
        draftFile: null
      };
    }

    // Otherwise, combine relevant files from local knowledge base
    if (searchRes.hits.length) {
      var top = searchRes.hits[0].file;
      var parts = ['Dựa trên kho ghi chú của bạn, tài liệu phù hợp nhất là **' + top.title + '** (`' + top.filename + '`):'];
      if (top.content) parts.push(top.content.slice(0, 350) + (top.content.length > 350 ? '...' : ''));
      if (top.code) parts.push('```\n' + top.code.slice(0, 400) + (top.code.length > 400 ? '\n...' : '') + '\n```');
      if (top.notes) parts.push('> **Ghi chú:** ' + top.notes);
      return {
        mode: 'search',
        reply: parts.join('\n\n'),
        references: searchRes.hits.slice(0, 4),
        draftFile: null
      };
    }

    return {
      mode: 'fallback',
      reply: 'Chưa có thông tin khớp trực tiếp trong kho offline cho câu hỏi này.\n\nGợi ý:\n- Dán trực tiếp câu lệnh/payload để tôi phân tích cờ tham số.\n- Dùng `/note <nội dung>` để lưu nhanh thành file mới.\n- Hoặc cấu hình **Gemini / OpenAI API Key** trong phần Cài đặt AI để hỏi đáp tổng quát kết hợp RAG kho ghi chú.',
      references: [],
      draftFile: null
    };
  }

  root.AIAgent = AIAgent;
  if (typeof module !== 'undefined' && module.exports) {
    module.exports = AIAgent;
  }
})(typeof window !== 'undefined' ? window : globalThis);
