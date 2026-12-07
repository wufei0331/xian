/**
 * 物理拆分基线与回归校验脚本 (verify_split.js)
 * 对比基准：d:\antigravity\xiuxian\preview_ink_bak
 * 检查目标：d:\antigravity\xiuxian\preview_ink
 *
 * 运行：node preview_ink/verify_split.js
 */
'use strict';

const fs = require('fs');
const path = require('path');
const vm = require('vm');

const TARGET_DIR = path.resolve(__dirname);
const BAK_DIR = path.resolve(__dirname, '..', 'preview_ink_bak');

function assert(cond, msg) {
  if (!cond) throw new Error(msg);
}

// =========================================================================
// 1. 轻量 HTML 解析：按序提取 <link rel="stylesheet">、<script src> 与内联 <script>
// =========================================================================
function parseHtmlAssets(htmlPath) {
  const html = fs.readFileSync(htmlPath, 'utf8');
  const stylesheets = [];
  const scripts = [];

  const linkRe = /<link\b([^>]*)>/gi;
  let m;
  while ((m = linkRe.exec(html)) !== null) {
    const attrs = m[1];
    if (/rel\s*=\s*["']stylesheet["']/i.test(attrs)) {
      const hrefM = attrs.match(/href\s*=\s*["']([^"']+)["']/i);
      if (hrefM) stylesheets.push(hrefM[1]);
    }
  }

  const scriptRe = /<script\b([^>]*)>([\s\S]*?)<\/script>/gi;
  while ((m = scriptRe.exec(html)) !== null) {
    const attrs = m[1];
    const body = m[2];
    const srcM = attrs.match(/src\s*=\s*["']([^"']+)["']/i);
    if (srcM) {
      scripts.push({ type: 'external', src: srcM[1], isModule: /type\s*=\s*["']module["']/i.test(attrs) });
    } else {
      scripts.push({ type: 'inline', code: body, isModule: /type\s*=\s*["']module["']/i.test(attrs) });
    }
  }

  // 统计 inline line offset 以便报错定位
  const onclickRefs = [];
  const onRe = /\bon(?:click|change|input|submit)\s*=\s*"([^"]+)"/gi;
  while ((m = onRe.exec(html)) !== null) {
    const callRe = /\bGameUI\.([A-Za-z_$][\w$]*)\s*\(/g;
    let cm;
    while ((cm = callRe.exec(m[1])) !== null) {
      onclickRefs.push(cm[1]);
    }
  }

  return { html, stylesheets, scripts, onclickRefs };
}

// =========================================================================
// 2. 浏览器最小 Mock（用于在 Node VM 中无头加载 GameConfig/GameUtils/GameEngine/GameArt/GameUI）
// =========================================================================
function createMockBrowserEnv(options = {}) {
  const store = Object.create(null);
  const makeEl = (tag = 'div', id = '') => {
    const attrs = Object.create(null);
    const cssProps = Object.create(null);
    const style = {
      setProperty: (k, v) => { cssProps[k] = String(v); },
      getPropertyValue: (k) => (Object.prototype.hasOwnProperty.call(cssProps, k) ? cssProps[k] : ''),
      removeProperty: (k) => { delete cssProps[k]; }
    };
    const classSet = new Set();
    const el = {
      tagName: String(tag).toUpperCase(),
      id,
      style,
      value: '',
      textContent: '',
      innerHTML: '',
      dataset: {},
      className: '',
      classList: {
        add: (...cs) => cs.forEach(c => classSet.add(c)),
        remove: (...cs) => cs.forEach(c => classSet.delete(c)),
        toggle: (c, f) => (f === undefined ? (classSet.has(c) ? classSet.delete(c) : classSet.add(c)) : (f ? classSet.add(c) : classSet.delete(c))),
        contains: c => classSet.has(c),
      },
      width: 0,
      height: 0,
      setAttribute: (k, v) => { attrs[k] = String(v); },
      getAttribute: k => (k in attrs ? attrs[k] : null),
      removeAttribute: k => { delete attrs[k]; },
      addEventListener: () => {},
      removeEventListener: () => {},
      querySelector: () => null,
      querySelectorAll: () => [],
      closest: () => null,
      appendChild: child => child,
      focus: () => {},
      click: () => {},
      scrollIntoView: () => {},
      getContext: (kind) => {
        if (kind !== '2d') return null;
        const grad = { addColorStop: () => {} };
        return {
          fillStyle: '', strokeStyle: '', lineWidth: 1, globalAlpha: 1, font: '',
          fillRect: () => {}, clearRect: () => {}, strokeRect: () => {}, rect: () => {},
          beginPath: () => {}, closePath: () => {}, clip: () => {},
          moveTo: () => {}, lineTo: () => {},
          quadraticCurveTo: () => {}, bezierCurveTo: () => {}, arc: () => {}, ellipse: () => {},
          fill: () => {}, stroke: () => {}, save: () => {}, restore: () => {},
          translate: () => {}, scale: () => {}, rotate: () => {}, setTransform: () => {},
          setLineDash: () => {}, fillText: () => {}, strokeText: () => {},
          measureText: () => ({ width: 0 }),
          createRadialGradient: () => grad, createLinearGradient: () => grad,
          getImageData: (x, y, w, h) => ({ data: new Uint8ClampedArray(w * h * 4) }),
          putImageData: () => {},
        };
      },
      toDataURL: () => 'data:image/png;base64,',
    };
    return el;
  };

  const docEl = makeEl('html', '');
  const bodyEl = makeEl('body', '');
  const elMap = Object.create(null);
  const getEl = (id) => {
    if (!elMap[id]) elMap[id] = makeEl('div', id);
    return elMap[id];
  };

  const doc = {
    documentElement: docEl,
    body: bodyEl,
    createElement: (tag) => makeEl(tag),
    getElementById: (id) => getEl(id),
    querySelector: () => null,
    querySelectorAll: () => [],
    addEventListener: () => {},
  };

  const win = {
    console,
    Math, Date, JSON, Number, String, Array, Object, Set, Map, RegExp, Error, TypeError,
    parseInt, parseFloat, isNaN, isFinite, encodeURIComponent, decodeURIComponent,
    setTimeout: () => 0,
    clearTimeout: () => {},
    setInterval: () => 0,
    clearInterval: () => {},
    requestAnimationFrame: () => 0,
    cancelAnimationFrame: () => {},
    innerWidth: 1280,
    innerHeight: 800,
    document: doc,
    localStorage: {
      getItem: (k) => (Object.prototype.hasOwnProperty.call(store, k) ? store[k] : null),
      setItem: (k, v) => { store[k] = String(v); },
      removeItem: (k) => { delete store[k]; },
    },
    alert: () => {},
    confirm: () => true,
    Blob: function () {},
    URL: { createObjectURL: () => '', revokeObjectURL: () => {} },
    FileReader: function () { this.readAsText = () => {}; },
  };
  win.window = win;
  win.self = win;
  win.globalThis = win;
  if (options.headlessEngineOnly) {
    delete win.document;
  }
  return { win, store };
}

function loadProjectIntoVM(baseDir, options = {}) {
  const htmlPath = path.join(baseDir, 'index.html');
  const parsed = parseHtmlAssets(htmlPath);
  const { win, store } = createMockBrowserEnv(options);

  for (const s of parsed.scripts) {
    assert(!s.isModule, `严禁使用 ES Module (<script type="module">) in ${baseDir}`);
    if (s.type === 'external') {
      const fullPath = path.resolve(baseDir, s.src);
      assert(fs.existsSync(fullPath), `引用的脚本不存在: ${fullPath}`);
      if (options.skipUI && /(^|[\\/])js[\\/](art|ui[\\/].*)\.js$/i.test(s.src)) continue;
      const code = fs.readFileSync(fullPath, 'utf8');
      vm.runInNewContext(code, win, { filename: fullPath });
    } else if (!options.skipUI) {
      vm.runInNewContext(s.code, win, { filename: `${htmlPath}:inline` });
    }
  }

  return { win, store, parsed };
}

// =========================================================================
// 3. JS 词法 + 作用域扫描器（跨文件裸引用扫描）
// =========================================================================
const JS_KEYWORDS = new Set([
  'break', 'case', 'catch', 'class', 'const', 'continue', 'debugger', 'default', 'delete',
  'do', 'else', 'export', 'extends', 'false', 'finally', 'for', 'function', 'if', 'import',
  'in', 'instanceof', 'let', 'new', 'null', 'return', 'super', 'switch', 'this', 'throw',
  'true', 'try', 'typeof', 'var', 'void', 'while', 'with', 'yield', 'async', 'await', 'of',
  'undefined', 'NaN', 'Infinity'
]);

const REGEX_PRECEDERS = new Set([
  '(', '[', '{', '${', ',', ';', ':', '=', '+=', '-=', '*=', '/=', '%=', '&&', '||', '??',
  '!', '~', '?', '+', '-', '*', '/', '%', '<', '>', '<=', '>=', '==', '!=', '===', '!==',
  '=>', 'return', 'throw', 'case', 'typeof', 'void', 'delete', 'in', 'instanceof', 'await', 'yield'
]);

function tokenizeJS(code) {
  const tokens = [];
  let i = 0;
  let line = 1;
  const n = code.length;
  const tplBraceStack = []; // tracks ${ ... } nesting inside template literals

  const lastSignificant = () => {
    for (let k = tokens.length - 1; k >= 0; k--) {
      if (tokens[k].type !== 'comment') return tokens[k];
    }
    return null;
  };

  while (i < n) {
    const ch = code[i];

    // Whitespace
    if (ch === ' ' || ch === '\t' || ch === '\r') { i++; continue; }
    if (ch === '\n') { line++; i++; continue; }

    // Line comment
    if (ch === '/' && code[i + 1] === '/') {
      i += 2;
      while (i < n && code[i] !== '\n') i++;
      continue;
    }

    // Block comment
    if (ch === '/' && code[i + 1] === '*') {
      i += 2;
      while (i < n && !(code[i] === '*' && code[i + 1] === '/')) {
        if (code[i] === '\n') line++;
        i++;
      }
      i += 2;
      continue;
    }

    // String literals
    if (ch === '\'' || ch === '"') {
      const q = ch;
      const startLine = line;
      i++;
      while (i < n && code[i] !== q) {
        if (code[i] === '\\') { i++; if (code[i] === '\n') line++; i++; continue; }
        if (code[i] === '\n') line++;
        i++;
      }
      i++;
      tokens.push({ type: 'string', value: q, line: startLine });
      continue;
    }

    // Template literal start or continuation after }
    const scanTemplateChunk = (startLine) => {
      while (i < n) {
        if (code[i] === '\\') { i++; if (code[i] === '\n') line++; i++; continue; }
        if (code[i] === '`') { i++; tokens.push({ type: 'string', value: '`', line: startLine }); return; }
        if (code[i] === '$' && code[i + 1] === '{') {
          i += 2;
          tplBraceStack.push(0);
          tokens.push({ type: 'punct', value: '${', line });
          return;
        }
        if (code[i] === '\n') line++;
        i++;
      }
    };

    if (ch === '`') {
      const sl = line;
      i++;
      scanTemplateChunk(sl);
      continue;
    }

    // Regex vs division
    if (ch === '/') {
      const prev = lastSignificant();
      const canBeRegex = !prev || (
        (prev.type === 'punct' && REGEX_PRECEDERS.has(prev.value)) ||
        (prev.type === 'keyword' && REGEX_PRECEDERS.has(prev.value))
      );
      if (canBeRegex) {
        const sl = line;
        i++;
        let inClass = false;
        while (i < n) {
          if (code[i] === '\\') { i += 2; continue; }
          if (code[i] === '[') inClass = true;
          else if (code[i] === ']') inClass = false;
          else if (code[i] === '/' && !inClass) { i++; break; }
          else if (code[i] === '\n') { line++; break; }
          i++;
        }
        while (i < n && /[a-z]/i.test(code[i])) i++;
        tokens.push({ type: 'regex', value: '/.../', line: sl });
        continue;
      }
    }

    // Numbers
    if (/[0-9]/.test(ch) || (ch === '.' && /[0-9]/.test(code[i + 1] || ''))) {
      const sl = line;
      i++;
      while (i < n && /[\w.]/.test(code[i])) i++;
      tokens.push({ type: 'number', value: '0', line: sl });
      continue;
    }

    // Identifiers / keywords
    if (/[A-Za-z_$]/.test(ch)) {
      const sl = line;
      let start = i;
      i++;
      while (i < n && /[A-Za-z0-9_$]/.test(code[i])) i++;
      const val = code.slice(start, i);
      tokens.push({ type: JS_KEYWORDS.has(val) ? 'keyword' : 'ident', value: val, line: sl });
      continue;
    }

    // Template closing brace }
    if (ch === '}' && tplBraceStack.length > 0 && tplBraceStack[tplBraceStack.length - 1] === 0) {
      tplBraceStack.pop();
      i++;
      tokens.push({ type: 'punct', value: '}', line });
      scanTemplateChunk(line);
      continue;
    }

    if (ch === '{' && tplBraceStack.length > 0) {
      tplBraceStack[tplBraceStack.length - 1]++;
    } else if (ch === '}' && tplBraceStack.length > 0) {
      tplBraceStack[tplBraceStack.length - 1]--;
    }

    // Multi-char punctuators
    const two = code.slice(i, i + 2);
    const three = code.slice(i, i + 3);
    if (three === '...' || three === '===' || three === '!==' || three === '>>>') {
      tokens.push({ type: 'punct', value: three, line });
      i += 3;
      continue;
    }
    if (['=>', '?.', '++', '--', '+=', '-=', '*=', '/=', '%=', '&&', '||', '??', '<=', '>=', '==', '!=', '<<', '>>'].includes(two)) {
      tokens.push({ type: 'punct', value: two, line });
      i += 2;
      continue;
    }

    tokens.push({ type: 'punct', value: ch, line });
    i++;
  }
  return tokens;
}

/**
 * 在单个文件的 token 流上做两遍（变量提升 + 词法作用域）扫描，找出：
 * 1) 未在当前文件任何包含作用域中声明，却直接裸调用/引用的目标符号集合中的标识符
 * 2) 在模块顶层或 IIFE 顶层重新声明的禁止拷贝的共享状态变量（如 let state = ctx.state）
 */
function scanBareReferences(code, fileLabel, forbiddenBareSet, forbiddenRedeclareSet) {
  const tokens = tokenizeJS(code);
  const issues = [];

  // Scope tree nodes: { parent, isFunc, decls: Set, blockStackDepth }
  // 简化而稳健的策略：逐语句/逐花括号构建作用域栈；在同一作用域先收集 var/function 提升声明，再检查裸引用
  const scopes = [{ isFunc: true, decls: new Set(), depth: 0 }];
  const pushScope = (isFunc, depth) => { scopes.push({ isFunc, decls: new Set(), depth }); };
  const currentFuncScope = () => {
    for (let s = scopes.length - 1; s >= 0; s--) if (scopes[s].isFunc) return scopes[s];
    return scopes[0];
  };
  const currentBlockScope = () => scopes[scopes.length - 1];
  const isDeclared = (name) => {
    for (let s = scopes.length - 1; s >= 0; s--) {
      if (scopes[s].decls.has(name)) return true;
    }
    return false;
  };

  // Pre-collect function declarations at top-level of each brace depth? Better: pre-pass per brace-pair!
  // Map '{' token index -> set of hoisted function/var names in that block
  const bracePairHoisted = new Map();
  const braceStack = [];
  for (let i = 0; i < tokens.length; i++) {
    const t = tokens[i];
    if (t.type === 'punct' && (t.value === '{' || t.value === '${')) {
      braceStack.push({ idx: i, fnDecls: new Set(), varDecls: new Set() });
    } else if (t.type === 'punct' && t.value === '}' && braceStack.length > 0) {
      const closed = braceStack.pop();
      bracePairHoisted.set(closed.idx, closed);
    } else if (t.type === 'keyword' && t.value === 'function' && tokens[i + 1] && tokens[i + 1].type === 'ident') {
      const prev = tokens[i - 1];
      // function declaration (not obj method / expression assigned after = or ( unless named)
      if (!prev || prev.value === ';' || prev.value === '}' || prev.value === '{' || prev.value === 'async') {
        const target = braceStack[braceStack.length - 1];
        if (target) target.fnDecls.add(tokens[i + 1].value);
      }
    }
  }
  // Also collect top-level (depth 0) function declarations
  const topHoisted = new Set();
  let d0 = 0;
  for (let i = 0; i < tokens.length; i++) {
    const t = tokens[i];
    if (t.type === 'punct' && (t.value === '{' || t.value === '${')) d0++;
    else if (t.type === 'punct' && t.value === '}') d0--;
    else if (d0 === 0 && t.type === 'keyword' && t.value === 'function' && tokens[i + 1] && tokens[i + 1].type === 'ident') {
      topHoisted.add(tokens[i + 1].value);
    }
  }
  topHoisted.forEach(n => scopes[0].decls.add(n));

  // Helper: parse parameter list starting after '(' at idx, returning declared names and closing ')' idx
  function collectPatternBindings(startIdx, endLimit, targetSet) {
    let k = startIdx;
    let pDepth = 0;
    let bDepth = 0;
    let cDepth = 0;
    let expectingDefault = false;
    while (k < endLimit) {
      const tk = tokens[k];
      if (tk.type === 'punct') {
        if (tk.value === '(') pDepth++;
        else if (tk.value === ')') {
          if (pDepth === 0 && bDepth === 0 && cDepth === 0) break;
          pDepth--;
        } else if (tk.value === '[') bDepth++;
        else if (tk.value === ']') bDepth--;
        else if (tk.value === '{' || tk.value === '${') cDepth++;
        else if (tk.value === '}') cDepth--;
        else if (tk.value === '=' && pDepth === 0) expectingDefault = true;
        else if (tk.value === ',' && pDepth === 0 && bDepth === 0 && cDepth === 0) expectingDefault = false;
        else if (tk.value === ',' && cDepth > 0 && pDepth === 0) expectingDefault = false;
      } else if (tk.type === 'ident' && !expectingDefault && pDepth === 0) {
        const next = tokens[k + 1];
        const prev = tokens[k - 1];
        // In `{ a: b }`, `a` is property name, `b` is binding!
        const isPropKeyBeforeColon = cDepth > 0 && next && next.type === 'punct' && next.value === ':';
        const isAfterDot = prev && prev.type === 'punct' && (prev.value === '.' || prev.value === '?.');
        if (!isPropKeyBeforeColon && !isAfterDot) {
          targetSet.add(tk.value);
        }
      }
      k++;
    }
    return k;
  }

  let braceDepth = 0;
  // Track contexts where `{` opens a function body vs plain block vs object literal
  const braceKindStack = []; // 'func' | 'block' | 'obj'
  let pendingFuncParams = null; // Set of param names for upcoming '{'
  let pendingCatchParam = null;
  let pendingForDecls = null;

  for (let i = 0; i < tokens.length; i++) {
    const t = tokens[i];
    const prev = tokens[i - 1];
    const next = tokens[i + 1];

    // 1. Detect function(...) or (...) =>
    if (t.type === 'keyword' && t.value === 'function') {
      let j = i + 1;
      let fnName = null;
      if (tokens[j] && tokens[j].type === 'ident') {
        fnName = tokens[j].value;
        // Hoist/declare into enclosing block/func
        currentBlockScope().decls.add(fnName);
        j++;
      }
      if (tokens[j] && tokens[j].type === 'punct' && tokens[j].value === '(') {
        const pSet = new Set();
        if (fnName) pSet.add(fnName);
        const closeIdx = collectPatternBindings(j + 1, tokens.length, pSet);
        // Only treat next '{' as func body if it immediately follows ')'
        if (tokens[closeIdx + 1] && tokens[closeIdx + 1].type === 'punct' && tokens[closeIdx + 1].value === '{') {
          pendingFuncParams = pSet;
        }
      }
      continue;
    }

    // Object method shorthand: ident(...) { ... }
    if (t.type === 'ident' && next && next.type === 'punct' && next.value === '(' &&
      prev && prev.type === 'punct' && (prev.value === '{' || prev.value === ',' || prev.value === ';') &&
      braceKindStack[braceKindStack.length - 1] === 'obj') {
      const pSet = new Set();
      const closeIdx = collectPatternBindings(i + 2, tokens.length, pSet);
      if (tokens[closeIdx + 1] && tokens[closeIdx + 1].type === 'punct' && tokens[closeIdx + 1].value === '{') {
        pendingFuncParams = pSet;
        continue;
      }
    }

    // Arrow function: ident => or (...) =>
    if (t.type === 'punct' && t.value === '=>') {
      const pSet = new Set();
      if (prev && prev.type === 'ident') {
        pSet.add(prev.value);
      } else if (prev && prev.type === 'punct' && prev.value === ')') {
        // Walk backwards to matching '('
        let d = 0, k = i - 1;
        for (; k >= 0; k--) {
          if (tokens[k].value === ')') d++;
          else if (tokens[k].value === '(') { d--; if (d === 0) break; }
        }
        if (k >= 0) collectPatternBindings(k + 1, i - 1, pSet);
      }
      if (next && next.type === 'punct' && next.value === '{') {
        pendingFuncParams = pSet;
      } else {
        // Expression arrow: push temporary scope until statement end? For simplicity add to current scope?
        // Better: handle single-expression arrow by ignoring param names inside next expression?
        // Actually most arrow params are short (x, s, n, p, a, b) and won't collide, but let's avoid false positives
        // if an arrow param happens to match a symbol name:
        pSet.forEach(p => {
          if (forbiddenBareSet.has(p)) currentBlockScope().decls.add(p);
        });
      }
      continue;
    }

    // catch (err) { ... }
    if (t.type === 'keyword' && t.value === 'catch' && next && next.value === '(') {
      const cSet = new Set();
      const closeIdx = collectPatternBindings(i + 2, tokens.length, cSet);
      if (tokens[closeIdx + 1] && tokens[closeIdx + 1].value === '{') {
        pendingCatchParam = cSet;
      }
      continue;
    }

    // for (const/let/var ...)
    if (t.type === 'keyword' && t.value === 'for' && next && next.value === '(') {
      const fSet = new Set();
      let k = i + 2, d = 0;
      while (k < tokens.length) {
        if (tokens[k].value === '(') d++;
        else if (tokens[k].value === ')') { if (d === 0) break; d--; }
        else if (d === 0 && tokens[k].type === 'keyword' && ['const', 'let', 'var'].includes(tokens[k].value)) {
          // collect until ; or in/of or )
          let m = k + 1;
          let cd = 0, bd = 0, pd = 0, inInit = false;
          while (m < tokens.length) {
            const mt = tokens[m];
            if (mt.type === 'punct') {
              if (mt.value === '(') pd++;
              else if (mt.value === ')') { if (pd === 0 && cd === 0 && bd === 0) break; pd--; }
              else if (mt.value === '{' || mt.value === '${') cd++;
              else if (mt.value === '}') cd--;
              else if (mt.value === '[') bd++;
              else if (mt.value === ']') bd--;
              else if (mt.value === '=' && pd === 0) inInit = true;
              else if (mt.value === ',' && pd === 0 && cd === 0 && bd === 0) inInit = false;
              else if (mt.value === ';' && pd === 0) break;
            } else if (mt.type === 'keyword' && (mt.value === 'in' || mt.value === 'of') && pd === 0) {
              break;
            } else if (mt.type === 'ident' && !inInit && pd === 0) {
              const mn = tokens[m + 1];
              const mp = tokens[m - 1];
              if (!(cd > 0 && mn && mn.value === ':') && !(mp && (mp.value === '.' || mp.value === '?.'))) {
                fSet.add(mt.value);
              }
            }
            m++;
          }
          break;
        }
        k++;
      }
      if (fSet.size > 0) {
        pendingForDecls = fSet;
      }
      continue;
    }

    // Variable declarations: const / let / var (outside `for (` already handled or hoisted)
    if (t.type === 'keyword' && ['const', 'let', 'var'].includes(t.value)) {
      const targetScope = t.value === 'var' ? currentFuncScope() : currentBlockScope();
      let m = i + 1;
      let cd = 0, bd = 0, pd = 0, inInit = false, inPatDefault = false;
      while (m < tokens.length) {
        const mt = tokens[m];
        if (mt.type === 'punct') {
          if (mt.value === '(') pd++;
          else if (mt.value === ')') { if (pd === 0) break; pd--; }
          else if (mt.value === '{' || mt.value === '${') cd++;
          else if (mt.value === '}') { if (cd === 0) break; cd--; if (!inInit && cd === 0) inPatDefault = false; }
          else if (mt.value === '[') bd++;
          else if (mt.value === ']') { bd--; if (!inInit && bd === 0) inPatDefault = false; }
          else if (mt.value === '=' && pd === 0) {
            if (cd === 0 && bd === 0) inInit = true;
            else if (!inInit) inPatDefault = true;
          } else if (mt.value === ',' && pd === 0) {
            if (cd === 0 && bd === 0) { inInit = false; inPatDefault = false; }
            else if (!inInit) inPatDefault = false;
          } else if (mt.value === ';' && pd === 0 && cd === 0 && bd === 0) break;
        } else if (mt.type === 'keyword' && (mt.value === 'in' || mt.value === 'of') && pd === 0 && cd === 0 && bd === 0) {
          break;
        } else if (mt.type === 'ident' && !inInit && !inPatDefault && pd === 0) {
          const mn = tokens[m + 1];
          const mp = tokens[m - 1];
          const isKey = cd > 0 && mn && mn.value === ':';
          const isMember = mp && (mp.value === '.' || mp.value === '?.');
          if (!isKey && !isMember) {
            targetScope.decls.add(mt.value);
            // Check forbidden top/IIFE-level redeclaration of shared mutable state!
            if (scopes.length <= 2 && forbiddenRedeclareSet.has(mt.value)) {
              issues.push({
                kind: 'redeclare_shared_state',
                line: mt.line,
                name: mt.value,
                msg: `${fileLabel}:${mt.line} 顶层/模块级重新声明了共享状态变量 \`${mt.value}\`，这会导致读档/回溯时引用分裂！`
              });
            }
          }
        }
        if (mt.line > t.line && !inInit && !inPatDefault && pd === 0 && cd === 0 && bd === 0 &&
          (mt.type === 'keyword' || mt.type === 'ident') &&
          tokens[m - 1] && tokens[m - 1].type === 'ident') {
          // ASI end of declaration
          break;
        }
        m++;
      }
      continue;
    }

    // Open brace '{'
    if (t.type === 'punct' && t.value === '{') {
      braceDepth++;
      const hoisted = bracePairHoisted.get(i);
      if (pendingFuncParams) {
        braceKindStack.push('func');
        pushScope(true, braceDepth);
        pendingFuncParams.forEach(p => currentBlockScope().decls.add(p));
        if (hoisted) hoisted.fnDecls.forEach(fn => currentBlockScope().decls.add(fn));
        pendingFuncParams = null;
      } else {
        // Distinguish block vs object literal
        const isObjLiteral = prev && prev.type === 'punct' &&
          ['=', '(', '[', ',', ':', '?', 'return', '=>', '&&', '||', '??', '${'].includes(prev.value);
        const isObjAfterKw = prev && prev.type === 'keyword' && ['return', 'throw', 'case'].includes(prev.value);
        braceKindStack.push((isObjLiteral || isObjAfterKw) ? 'obj' : 'block');
        pushScope(false, braceDepth);
        if (pendingCatchParam) {
          pendingCatchParam.forEach(p => currentBlockScope().decls.add(p));
          pendingCatchParam = null;
        }
        if (pendingForDecls) {
          pendingForDecls.forEach(p => currentBlockScope().decls.add(p));
          pendingForDecls = null;
        }
        if (hoisted) hoisted.fnDecls.forEach(fn => currentBlockScope().decls.add(fn));
      }
      continue;
    }

    if (t.type === 'punct' && t.value === '${') {
      braceDepth++;
      braceKindStack.push('tpl');
      pushScope(false, braceDepth);
      continue;
    }

    if (t.type === 'punct' && t.value === '}') {
      braceDepth = Math.max(0, braceDepth - 1);
      braceKindStack.pop();
      if (scopes.length > 1) scopes.pop();
      continue;
    }

    // Check bare identifier reference!
    if (t.type === 'ident' && forbiddenBareSet.has(t.value)) {
      const isAfterDot = prev && prev.type === 'punct' && (prev.value === '.' || prev.value === '?.');
      const isObjKey = next && next.type === 'punct' && next.value === ':' &&
        braceKindStack[braceKindStack.length - 1] === 'obj';
      // Also check `case X:` vs `{ k: v }`: in `switch` block, `braceKindStack` is 'block', not 'obj'.
      // Also check label `foo: for (...)` at start of statement: not used in our code, safe.
      if (!isAfterDot && !isObjKey && !isDeclared(t.value)) {
        issues.push({
          kind: 'bare_ref',
          line: t.line,
          name: t.value,
          msg: `${fileLabel}:${t.line} 发现未声明的裸引用 \`${t.value}\`（缺少 ctx. / ui. / fn. / GE. / GameArt. 前缀）`
        });
      }
    }
  }

  return issues;
}

// =========================================================================
// 4. 从基准目录提取全部符号（公开 + 私有 + 共享状态变量）
// =========================================================================
function extractBaselineSymbols() {
  const bakEngine = fs.readFileSync(path.join(BAK_DIR, 'engine.js'), 'utf8').split(/\r?\n/);
  const engineFuncs = new Set();
  for (let i = 92; i < 10839; i++) {
    const m = bakEngine[i].match(/^  (?:async )?function\s+([A-Za-z_]\w*)\s*\(/);
    if (m) engineFuncs.add(m[1]);
  }
  const engineSharedVars = new Set([
    'state', 'spatialIndex', 'lastStorageError', 'historySnapshots',
    'MAX_HISTORY_SNAPSHOTS', 'hooks', 'TILE_ARRAY_TYPES'
  ]);

  const bakHtml = fs.readFileSync(path.join(BAK_DIR, 'index.html'), 'utf8').split(/\r?\n/);
  const uiFuncs = new Set();
  const uiSharedVars = new Set();
  for (let i = 1536; i < 6526; i++) {
    const fm = bakHtml[i].match(/^      (?:async )?function\s+([A-Za-z_]\w*)\s*\(/);
    if (fm) uiFuncs.add(fm[1]);
    const vmMatch = bakHtml[i].match(/^      (?:const|let|var)\s+([A-Za-z_]\w*)\s*=/);
    if (vmMatch) uiSharedVars.add(vmMatch[1]);
  }

  const artFuncs = new Set(['buildXuanPaperTextures', 'buildShanshuiBackdrop']);
  return { engineFuncs, engineSharedVars, uiFuncs, uiSharedVars, artFuncs };
}

// =========================================================================
// 5. 主校验流程
// =========================================================================
function main() {
  assert(fs.existsSync(BAK_DIR), `备份基准目录不存在: ${BAK_DIR}`);
  console.log('1) 从隔离备份加载基准 (preview_ink_bak)...');
  const bakFull = loadProjectIntoVM(BAK_DIR);
  const bakConfigKeys = Object.keys(bakFull.win.GameConfig).sort();
  const bakUtilsKeys = Object.keys(bakFull.win.GameUtils).sort();
  const bakEngineKeys = Object.keys(bakFull.win.GameEngine).sort();
  const bakUiKeys = Object.keys(bakFull.win.GameUI).sort();
  console.log(`   基准键数: GameConfig=${bakConfigKeys.length}, GameUtils=${bakUtilsKeys.length}, GameEngine=${bakEngineKeys.length}, GameUI=${bakUiKeys.length}`);

  console.log('2) 静态检查当前目录资产与语法...');
  const curParsed = parseHtmlAssets(path.join(TARGET_DIR, 'index.html'));
  for (const href of curParsed.stylesheets) {
    const p = path.resolve(TARGET_DIR, href);
    assert(fs.existsSync(p), `样式表不存在: ${p}`);
  }
  let jsFilesChecked = 0;
  for (const s of curParsed.scripts) {
    assert(!s.isModule, '检测到禁止的 ES Module！');
    if (s.type === 'external') {
      const p = path.resolve(TARGET_DIR, s.src);
      assert(fs.existsSync(p), `脚本不存在: ${p}`);
      new vm.Script(fs.readFileSync(p, 'utf8'), { filename: p });
      jsFilesChecked++;
    } else {
      new vm.Script(s.code, { filename: 'index.html:inline' });
      jsFilesChecked++;
    }
  }
  console.log(`   语法与资源路径校验通过（共校验 ${curParsed.stylesheets.length} 个 CSS，${jsFilesChecked} 个 JS 单元，无 ES Module）。`);

  console.log('3) 加载当前项目到模拟浏览器 VM 并做 4 组 Object.keys 100% 奇偶校验...');
  const curFull = loadProjectIntoVM(TARGET_DIR);
  const ALLOWED_EXTRA_ENGINE_KEYS = [
    'dispatchGarrisonTransfer',
    'exchangeContributionToStones',
    'getContribCashoutInfo',
    'getExpeditionPoolForDispatch',
    'getMarketPojingList',
    'getMarketStockForRegion',
    'getSecretLayerPreview',
    'getSectRankings',
    'popNextPendingWarReport',
    'pushWarReport',
    'recallExpedition',
    'resolveGateDefenseChoice'
  ];
  const ALLOWED_EXTRA_UI_KEYS = [
    'forceClearPendingEvent',
    'onChooseGateDefense',
    'onCloseWarReportModal',
    'onConfirmGarrisonTransfer',
    'onExchangeContributionToStones',
    'onRecallExpedition',
    'onReplayBattleLog',
    'onSectMemberSearch',
    'onShowWarReportByIdx',
    'onUpdateDispatchSelection',
    'openBattleHistoryModal',
    'openGarrisonTransferModal',
    'openRegionRankings',
    'openSettingsModal',
    'openWarHistoryModal',
    'openWarReportArchiveModal',
    'setBagFilter',
    'setFontScale',
    'setMarketSubTab',
    'setRankingRegion',
    'setRankingSort',
    'setSectMemberFilter',
    'setSectMemberSort',
    'setSectSubTab',
    'switchWarHistoryTab',
    'startNewReincarnation'
  ];
  const pairs = [
    ['GameConfig', bakConfigKeys, Object.keys(curFull.win.GameConfig || {}).sort(), []],
    ['GameUtils', bakUtilsKeys, Object.keys(curFull.win.GameUtils || {}).sort(), []],
    ['GameEngine', bakEngineKeys, Object.keys(curFull.win.GameEngine || {}).sort(), ALLOWED_EXTRA_ENGINE_KEYS],
    ['GameUI', bakUiKeys, Object.keys(curFull.win.GameUI || {}).sort(), ALLOWED_EXTRA_UI_KEYS],
  ];
  for (const [label, expected, actual, allowedExtra] of pairs) {
    const missing = expected.filter(k => !actual.includes(k));
    const missingAllowed = allowedExtra.filter(k => !actual.includes(k));
    const unexpectedExtra = actual.filter(k => !expected.includes(k) && !allowedExtra.includes(k));
    assert(missing.length === 0 && missingAllowed.length === 0 && unexpectedExtra.length === 0,
      `${label} Object.keys 不一致！缺少: [${[...missing, ...missingAllowed].join(', ')}]，意外多余: [${unexpectedExtra.join(', ')}]`);
    console.log(`   [PASS] ${label}: ${actual.length} 键校验通过（基线 ${expected.length} + 允许新增 ${allowedExtra.length}）`);
  }

  // 检查 HTML 与全部 js/ui/*.js 中所有 GameUI.xxx(...) 调用是否全部存在
  const allGameUiRefs = new Set(curParsed.onclickRefs);
  const uiJsDir = path.join(TARGET_DIR, 'js', 'ui');
  if (fs.existsSync(uiJsDir)) {
    for (const f of fs.readdirSync(uiJsDir).filter(x => x.endsWith('.js'))) {
      const txt = fs.readFileSync(path.join(uiJsDir, f), 'utf8');
      const re = /\bGameUI\.([A-Za-z_$][\w$]*)\s*\(/g;
      let m;
      while ((m = re.exec(txt)) !== null) allGameUiRefs.add(m[1]);
    }
  }
  const missingHandlers = [...allGameUiRefs].filter(fn => typeof curFull.win.GameUI[fn] !== 'function');
  assert(missingHandlers.length === 0, `HTML/UI 内存在缺失的 GameUI 事件处理函数: ${missingHandlers.join(', ')}`);
  console.log(`   [PASS] 全量 GameUI.* 调用校验通过（共 ${allGameUiRefs.size} 个唯一 GameUI 方法全部存在于 window.GameUI）`);

  console.log('4) 无头引擎 50 年推演 + 存取档 + 回溯 + 导入导出校验...');
  const engVM = loadProjectIntoVM(TARGET_DIR, { skipUI: true, headlessEngineOnly: true });
  const GE = engVM.win.GameEngine;
  GE.initWorld({ name: '韩立', gender: 'male' });
  for (let y = 0; y < 50; y++) {
    GE.stepOneYear();
  }
  const st50 = GE.getState();
  assert(st50 && st50.year >= 50, `推演 50 年后年份异常: ${st50 && st50.year}`);
  const saveRes = GE.saveToStorage();
  assert(saveRes === true || (saveRes && saveRes.ok), `saveToStorage 失败: ${GE.getLastStorageError()}`);

  const exported = GE.exportSaveJson();
  assert(exported && exported.length > 100, 'exportSaveJson 返回为空');

  const rewindAvail = GE.getAvailableRewindCount();
  assert(rewindAvail > 0, '50 年推演后 historySnapshots 不应为空');
  const rw = GE.rewindYears(Math.min(5, rewindAvail));
  assert(rw && rw.ok && GE.getState().year < st50.year, `rewindYears 失败: ${rw && rw.msg}`);

  // 恢复到 50 年状态再测 loadFromStorage + importSaveJson
  const imp = GE.importSaveJson(exported);
  assert(imp && imp.ok, `importSaveJson 失败: ${imp && imp.msg}`);
  assert(GE.getState().year === st50.year, 'importSaveJson 后年份与导出前不一致');
  const loadRes = GE.loadFromStorage();
  assert(loadRes === true || (loadRes && loadRes.ok), 'loadFromStorage 失败');
  assert(GE.getState().year === st50.year, 'loadFromStorage 后年份与存档前不一致');
  console.log(`   [PASS] 50 年推演完成（第 ${st50.year} 年，宗门 ${st50.sects.length}，修士 ${st50.npcs.length}），存取档/回溯/导入导出零报错`);

  console.log('5) 跨文件裸引用、前缀调用与业务 font-size: *px 静态门禁...');
  const syms = extractBaselineSymbols();
  const allIssues = [];

  const curEnginePublicKeys = Object.keys(curFull.win.GameEngine || {});
  const curEngineFnKeys = Object.keys((curFull.win.GameEngine && curFull.win.GameEngine._fn) || {});
  const curEngineCtxKeys = Object.keys((curFull.win.GameEngine && curFull.win.GameEngine._ctx) || {});
  const curUiPublicKeys = Object.keys(curFull.win.GameUI || {});
  const curUiFnKeys = Object.keys((curFull.win.GameUI && curFull.win.GameUI._fn) || {});
  const curUiStateKeys = Object.keys((curFull.win.GameUI && curFull.win.GameUI._ui) || {});

  // 5a) 始终扫描全部脚本对 GameArt 函数的裸引用
  for (const s of curParsed.scripts) {
    const code = s.type === 'external' ? fs.readFileSync(path.resolve(TARGET_DIR, s.src), 'utf8') : s.code;
    const label = s.type === 'external' ? s.src : 'index.html:inline';
    if (!/(^|[\\/])js[\\/]art\.js$/i.test(label)) {
      allIssues.push(...scanBareReferences(code, label, syms.artFuncs, syms.artFuncs));
    }
  }

  // 5b) 扫描 js/engine/*.js 的运行时全量裸引用 & 共享状态重声明 & 前缀调用存在性
  const engDir = path.join(TARGET_DIR, 'js', 'engine');
  if (fs.existsSync(engDir)) {
    const engFiles = fs.readdirSync(engDir).filter(f => f.endsWith('.js')).sort();
    const engForbidden = new Set([...syms.engineFuncs, ...syms.engineSharedVars, ...curEnginePublicKeys, ...curEngineFnKeys, ...curEngineCtxKeys]);
    const engRedeclare = new Set(curEngineCtxKeys);
    const geKeySet = new Set(curEnginePublicKeys);
    const engFnKeySet = new Set(curEngineFnKeys);
    for (const f of engFiles) {
      const code = fs.readFileSync(path.join(engDir, f), 'utf8');
      allIssues.push(...scanBareReferences(code, `js/engine/${f}`, engForbidden, engRedeclare));
      for (const m of code.matchAll(/\b(GE|fn)\.([A-Za-z_$][\w$]*)\s*\(/g)) {
        const [, ns, key] = m;
        const set = ns === 'GE' ? geKeySet : engFnKeySet;
        if (!set.has(key)) {
          allIssues.push({ kind: 'missing_member', line: 0, name: key, msg: `js/engine/${f} 调用了不存在的 ${ns}.${key}()` });
        }
      }
    }
    console.log(`   已扫描引擎子模块 ${engFiles.length} 个（动态目标符号 ${engForbidden.size} 个）`);
  }

  // 5c) 扫描 js/ui/*.js 的运行时全量裸引用 & 共享状态重声明 & 前缀调用存在性
  const uiDir = path.join(TARGET_DIR, 'js', 'ui');
  if (fs.existsSync(uiDir)) {
    const uiFiles = fs.readdirSync(uiDir).filter(f => f.endsWith('.js')).sort();
    const uiForbidden = new Set([...syms.uiFuncs, ...syms.uiSharedVars, ...curUiPublicKeys, ...curUiFnKeys, ...curUiStateKeys]);
    const uiRedeclare = new Set(curUiStateKeys);
    const uiKeySet = new Set(curUiPublicKeys);
    const uiFnKeySet = new Set(curUiFnKeys);
    for (const f of uiFiles) {
      const code = fs.readFileSync(path.join(uiDir, f), 'utf8');
      allIssues.push(...scanBareReferences(code, `js/ui/${f}`, uiForbidden, uiRedeclare));
      for (const m of code.matchAll(/\b(UI|fn)\.([A-Za-z_$][\w$]*)\s*\(/g)) {
        const [, ns, key] = m;
        const set = ns === 'UI' ? uiKeySet : uiFnKeySet;
        if (!set.has(key)) {
          allIssues.push({ kind: 'missing_member', line: 0, name: key, msg: `js/ui/${f} 调用了不存在的 ${ns}.${key}()` });
        }
      }
    }
    console.log(`   已扫描 UI 子模块 ${uiFiles.length} 个（动态目标符号 ${uiForbidden.size} 个）`);
  }

  // 5d) 静态门禁：拦截 css/style.css、index.html 与 js/ui/*.js 中残留的业务 font-size: *px，并确保 html 根字号唯一
  const rawCss = fs.readFileSync(path.join(TARGET_DIR, 'css/style.css'), 'utf8').replace(/\/\*[\s\S]*?\*\//g, '');
  const htmlFontRules = [];
  for (const ruleMatch of rawCss.matchAll(/([^{}@]+)\{([^{}]*)\}/g)) {
    const selectorList = ruleMatch[1].split(',').map(s => s.trim());
    const body = ruleMatch[2];
    if (/font-size\s*:/i.test(body) && selectorList.some(sel => /^html(?:\[.*\]|:root)?$/i.test(sel))) {
      htmlFontRules.push(`${ruleMatch[1].trim()} { ${body.trim()} }`);
    }
  }
  assert(
    htmlFontRules.length === 1 && /calc\(\s*13px\s*\*\s*var\(--ui-scale\s*,\s*1\)\s*\)/.test(htmlFontRules[0]),
    `css/style.css 中作用于 html 根节点的 font-size 规则必须唯一为 calc(13px * var(--ui-scale, 1))，实际命中 ${htmlFontRules.length} 条: ${htmlFontRules.join(' | ')}`
  );

  const pxAuditTargets = [
    'css/style.css',
    'index.html',
    ...fs.readdirSync(uiDir).filter(f => f.endsWith('.js')).sort().map(f => `js/ui/${f}`)
  ];
  for (const rel of pxAuditTargets) {
    let txt = fs.readFileSync(path.join(TARGET_DIR, rel), 'utf8');
    if (rel === 'css/style.css') {
      txt = txt.replace(/\/\*[\s\S]*?\*\//g, '').replace('html { font-size: calc(13px * var(--ui-scale, 1)); }', '');
    }
    const pxHits = [...txt.matchAll(/font-size\s*:\s*[^;}"'`]*\b\d+(?:\.\d+)?px\b/gi)];
    for (const hit of pxHits) {
      allIssues.push({ kind: 'px_font_size', line: 0, name: hit[0], msg: `${rel} 残留业务固定像素字号: ${hit[0]}` });
    }
  }

  if (allIssues.length > 0) {
    console.error(`   [FAIL] 发现 ${allIssues.length} 处静态门禁问题：`);
    for (const iss of allIssues.slice(0, 30)) console.error('    - ' + iss.msg);
    process.exit(1);
  }
  console.log('   [PASS] 静态裸引用、成员调用与 rem 字号门禁 0 问题');

  console.log('6) 各拆分模块核心/冷门分支冒烟调用校验...');
  const smokeVM = loadProjectIntoVM(TARGET_DIR, { skipUI: true, headlessEngineOnly: true });
  const SGE = smokeVM.win.GameEngine;
  SGE.initWorld({ name: '韩立', gender: 'male', spiritStones: 50000 });
  const sst = SGE.getState();
  const sp = sst.player;
  const snpc = sst.npcs.find(n => n.alive !== false && !n.isDead);
  const ssect = sst.sects[0];
  const sother = sst.sects[1];
  const cpVal = SGE.calcCombatPower(sp);
  assert(Number.isFinite(cpVal) && cpVal > 0, 'calcCombatPower 异常');
  assert(SGE.getCombatBreakdown(sp), 'getCombatBreakdown 异常');
  assert(Number.isFinite(SGE.getBreakthroughRate(sp, false).rate ?? SGE.getBreakthroughRate(sp, false)), 'getBreakthroughRate 异常');
  if (snpc) {
    SGE.estimateCombatThreat(sp, snpc);
    SGE.playerEngageNpc(snpc.id, false, true);
    SGE.getNpcVisibility(snpc);
    SGE.getNpcBond(snpc.id);
    SGE.giftNpc(snpc.id);
    SGE.talkWithNpc(snpc.id);
    SGE.sparWithNpc(snpc.id);
  }
  const econRes = SGE.getSectEconomyBreakdown(ssect.id);
  assert(econRes && Number.isFinite(econRes.netOutput), 'getSectEconomyBreakdown 异常');
  SGE.getSectEntryCheck(ssect.id);
  SGE.joinSect(ssect.id);
  SGE.refreshSectTasks(true);
  if (sother) {
    SGE.proposeSectPeace(sother.id, 'stones');
    assert(SGE.evaluateWarPlan(ssect.id, sother.regionId, sother.homeTile, 'attack'), 'evaluateWarPlan 异常');
    SGE.getExpeditionCostBreakdown(ssect.id, sother.regionId, 'attack');
    SGE.findWarPath(ssect.id, sother.regionId, ssect.homeTile, sother.homeTile);
  }
  SGE.buyPill('juling');
  const wildRes = SGE.exploreWilderness(sp.regionId, sp.tileIndex);
  if (wildRes && wildRes.adventure) SGE.resolveAdventureChoice(wildRes.adventure, 0);
  SGE.playerExploreSecretLayer(0, { trainOnly: true });
  SGE.playerNaturalBreakthrough();
  SGE.refreshRogueTasks(true);
  SGE.resolveWealthAmbush({ stonesDemand: 100, attackerPower: 10 }, 1);
  SGE.resolveMinorTribulation({ realmIndex: 1, title: 'test' }, 0);
  SGE.resolveBountyHunter({ reward: 100, hunterPower: 10, hunterName: '测试杀手' }, true);
  SGE.travelPlayer(sp.regionId, (sp.tileIndex + 1) % 25, true);
  SGE.runSeclusion(2);
  SGE.runSmartSeclusion(3);
  console.log(`   [PASS] 核心与冷门分支冒烟调用全部通过（战力=${Math.round(cpVal)}，宗门净产=${Math.round(econRes.netOutput)}，推进至第 ${SGE.getState().year} 年）`);

  console.log('7) UI 无头冒烟渲染校验（boot / initWorld / renderAll / 切页签 / 储物袋 / NPC 弹窗）...');
  const uiVM = curFull.win;
  uiVM.GameUI.boot();
  uiVM.GameEngine.initWorld({ name: '韩立', gender: 'male', spiritStones: 20000 });
  uiVM.GameUI.renderAll();
  uiVM.GameUI.switchLeftTab('status');
  uiVM.GameUI.switchLeftTab('clan');
  uiVM.GameUI.switchLeftTab('main');
  uiVM.GameUI.switchRightTab('npcs');
  uiVM.GameUI.switchRightTab('sect');
  uiVM.GameUI.switchRightTab('facility');
  uiVM.GameUI.switchCenterTab('rogue');
  uiVM.GameUI.switchCenterTab('chronicle');
  uiVM.GameUI.switchCenterTab('ranking');
  uiVM.GameUI.setRankingSort('members');
  uiVM.GameUI.openRegionRankings(uiVM.GameEngine.getRegionConfigs()[0].id);
  uiVM.GameUI.switchCenterTab('map');
  uiVM.GameUI.openWarHistoryModal('wars');
  uiVM.GameUI.switchWarHistoryTab('battles');
  uiVM.GameUI.closeModal('event-modal');
  uiVM.GameUI.openBagModal();
  uiVM.GameUI.openClanFamilyModal();
  uiVM.GameUI.openPlayerBioModal();
  const uiNpc = uiVM.GameEngine.getState().npcs.find(n => n.alive !== false && !n.isDead);
  if (uiNpc) {
    uiVM.GameUI.openNpcModal(uiNpc.id);
    uiVM.GameUI.setNpcModalTab('bio');
    uiVM.GameUI.setNpcModalTab('info');
  }
  console.log('   [PASS] UI 无头冒烟渲染全部零异常通过');

  console.log('8) 专项回归校验（5档升阶/存档迁移/秘境拉伸/贡献兑现/破境全买/社交落盘）...');
  const regVM = loadProjectIntoVM(TARGET_DIR, { skipUI: true, headlessEngineOnly: true });
  const RGE = regVM.win.GameEngine;
  RGE.initWorld({ name: '测试主角', gender: 'male', spiritStones: 500000 });
  const rState = RGE.getState();
  const rp = rState.player;

  // 8a. 5档存档迁移：version < 7 旧 tier=2 升档为 tier=4 仙品，且幂等；marketStockByRegion 分洲档位合规
  const oldEquip = RGE.createFabao(2, '金');
  oldEquip.tier = 2; oldEquip.gradeName = '宝品';
  rp.fabao = oldEquip;
  rp.bag = [{ kind: 'gongfa', id: 'old_gf', name: '旧残卷', tier: 2, gradeName: '极品', element: '火', cultBonus: 0.5, combatBonus: 0.5, price: 30000 }];
  rState.version = 6;
  const legacyExport = RGE.exportSaveJson();
  const impRes = RGE.importSaveJson(legacyExport);
  assert(impRes && impRes.ok, `importSaveJson 失败: ${impRes && impRes.msg}`);
  assert(RGE.getState().version === 8, `迁移后 version 应为 8，实际 ${RGE.getState().version}`);
  assert(RGE.getState().player.fabao.tier === 4 && RGE.getState().player.fabao.gradeName === '仙品', '旧 tier=2 装备应迁移为 tier=4 仙品');
  assert(RGE.getState().player.bag[0].tier === 4, '旧背包 tier=2 功法应迁移为 tier=4');
  // 幂等性校验：再次导入 version=7 不应二次改写 tier=2 宝品
  const v7State = RGE.getState();
  v7State.player.bag.push(RGE.createGongfa(2, '水'));
  const v7Json = RGE.exportSaveJson();
  RGE.importSaveJson(v7Json);
  assert(RGE.getState().player.bag[RGE.getState().player.bag.length - 1].tier === 2, 'version=7 迁移必须幂等，不得二次重映射 tier=2');
  for (const regId of Object.keys(RGE.getState().regions)) {
    const mList = RGE.getMarketStockForRegion(regId);
    assert(Array.isArray(mList) && mList.length >= 3, `${regId} 珍宝阁库存数量异常`);
    assert(mList.every(it => it.tier < 4), `${regId} 珍宝阁绝不可刷出仙品`);
  }

  // 8b. 无词条法宝空值安全（战斗 + UI 渲染）
  const noAffixFb = RGE.createFabao(0, '木');
  noAffixFb.affix = null;
  RGE.getState().player.fabao = noAffixFb;
  const duelNpc = RGE.getState().npcs.find(n => n.alive !== false && !n.isDead);
  duelNpc.regionId = RGE.getState().player.regionId;
  duelNpc.tileIndex = RGE.getState().player.tileIndex;
  duelNpc.fabao = Object.assign({}, noAffixFb, { id: 'npc_no_affix', affix: null });
  const duelOut = RGE.playerEngageNpc(duelNpc.id, false, true);
  assert(duelOut && duelOut.ok && duelOut.res && Number.isFinite(duelOut.res.atkFinal), '无词条法宝 playerEngageNpc 空指针回归失败');
  uiVM.GameEngine.getState().player.bag.push(Object.assign({}, noAffixFb, { id: 'ui_no_affix' }));
  uiVM.GameUI.openBagModal();
  uiVM.GameUI.switchCenterTab('map');

  // 8c. 破境门槛（r=2 无门槛，r=3~7 递进校验）+ 全 4 档破境丹可买
  const pCheck = RGE.getState().player;
  const tier3Reg = RGE.getState().regionConfigs.find(r => r.regionTier === 3);
  const tier3MarketTile = RGE.getState().regions[tier3Reg.id].findIndex(t => t.type === 'market');
  pCheck.regionId = tier3Reg.id;
  pCheck.tileIndex = tier3MarketTile >= 0 ? tier3MarketTile : 12;
  pCheck.combatInsight = 100; pCheck.physique = 1.50; pCheck.daoMarks = 5;
  pCheck.gongfa = null; pCheck.fabao = null;
  pCheck.realmIndex = 2; pCheck.subStage = 2;
  assert(RGE.getBreakthroughGateCheck(pCheck).ok === true, '结丹->元婴不应设装备门槛');
  pCheck.realmIndex = 3;
  assert(RGE.getBreakthroughGateCheck(pCheck).ok === false, '元婴->化神缺少灵品功法应拦截');
  pCheck.gongfa = RGE.createGongfa(1, '金');
  const g3 = RGE.getBreakthroughGateCheck(pCheck);
  assert(g3.ok === true, `元婴->化神持有灵品功法应放行: ${(g3.missing || []).join(';')}`);
  pCheck.realmIndex = 4;
  assert(RGE.getBreakthroughGateCheck(pCheck).ok === false, '化神->炼虚缺少宝品应拦截');
  pCheck.fabao = RGE.createFabao(2, '金');
  assert(RGE.getBreakthroughGateCheck(pCheck).ok === true, '化神->炼虚有1件宝品应放行');
  pCheck.realmIndex = 5;
  assert(RGE.getBreakthroughGateCheck(pCheck).ok === false, '炼虚->合体需双宝品应拦截');
  pCheck.gongfa = RGE.createGongfa(2, '金');
  assert(RGE.getBreakthroughGateCheck(pCheck).ok === true, '炼虚->合体双宝品应放行');
  pCheck.realmIndex = 6;
  assert(RGE.getBreakthroughGateCheck(pCheck).ok === false, '合体->大乘需双玄品应拦截');
  pCheck.gongfa = RGE.createGongfa(3, '金'); pCheck.fabao = RGE.createFabao(3, '金');
  assert(RGE.getBreakthroughGateCheck(pCheck).ok === true, '合体->大乘双玄品应放行');
  const pjList = RGE.getMarketPojingList();
  assert(pjList.length === 4 && pjList.filter(x => x.isCurrentRealm).length === 1, 'getMarketPojingList 应返回 4 档且高亮 1 档');
  const mktIdx = RGE.getState().regions[pCheck.regionId].findIndex(t => t.type === 'market');
  RGE.travelPlayer(pCheck.regionId, mktIdx, true);
  assert(RGE.buyPill('pojing_low').ok === true, '高阶应可购买低阶破境丹');

  // 8d. 宗门贡献兑现（1:30 汇率、正整数校验、安全线/赤字/灭门战/年度上限）
  const cSect = RGE.getState().sects.find(s => s.alive && s.tier === 2) || RGE.getState().sects.find(s => s.alive);
  const cEnemy = RGE.getState().sects.find(s => s.alive && s.id !== cSect.id);
  pCheck.sectId = cSect.id; pCheck.role = '弟子';
  pCheck.sectContribution = 5000;
  cSect.fiscalDeficit = false; cSect.annihilationWarWith = null; cEnemy.annihilationWarWith = null;
  cSect.treasury = 500000;
  pCheck.regionId = cSect.regionId; pCheck.tileIndex = cSect.homeTileIndex;
  const safeBefore = RGE.getSectSafeLine(cSect);
  assert(RGE.exchangeContributionToStones(1.5).ok === false, '非整数贡献应被拒绝');
  assert(RGE.exchangeContributionToStones(-10).ok === false, '负数贡献应被拒绝');
  const s0 = pCheck.spiritStones; const t0 = cSect.treasury;
  const exOk = RGE.exchangeContributionToStones(10);
  assert(exOk.ok && exOk.stonesGained === 300 && pCheck.spiritStones === s0 + 300 && cSect.treasury === t0 - 300, `贡献兑现 1:30 及国库实扣失败: ${exOk.msg}`);
  cSect.treasury = safeBefore + 10;
  assert(RGE.exchangeContributionToStones(1).ok === false, '触及国库安全线应拦截');
  cSect.treasury = 500000;
  cSect.fiscalDeficit = true;
  assert(RGE.exchangeContributionToStones(1).ok === false, '财政赤字应拦截');
  cSect.fiscalDeficit = false;
  cEnemy.annihilationWarWith = cSect.id;
  assert(RGE.exchangeContributionToStones(1).ok === false, '双向灭门大战应拦截');
  cEnemy.annihilationWarWith = null;

  // 8e. 秘境多年度耗时、状态恢复与外围淬体上限
  const pSec = RGE.getState().player;
  pSec.realmIndex = 3; pSec.subStage = 0; pSec.age = 50; pSec.lifespan = 600;
  pSec.spiritStones = 200000; pSec.physique = 1.0; pSec.injuredYears = 0; pSec.secretFatigue = 2;
  const secTile = RGE.getState().regions[pSec.regionId].findIndex(t => t.type === 'secret');
  pSec.tileIndex = secTile;
  RGE.clearPendingEvent(false);
  assert(RGE.playerExploreSecretLayer(2, { trainOnly: true }).ok === false, '第 3 层应禁用外围安全锻炼');
  const trainRes = RGE.playerExploreSecretLayer(0, { trainOnly: true });
  assert(trainRes.ok && pSec.status === '正常' && pSec.physique <= 1.1001, `一层安全锻炼耗时恢复与 1.10x 上限校验失败: ok=${trainRes.ok}, status=${pSec.status}, phy=${pSec.physique}, int=${trainRes.interrupted}, msg=${trainRes.msg}`);
  assert(pSec.secretFatigue === 2, `秘境期间 secretFatigue 应冻结不衰减，实际=${pSec.secretFatigue}`);
  pSec.physique = 1.18;
  RGE.playerExploreSecretLayer(1, { trainOnly: true });
  assert(pSec.physique <= 1.2001, '二层安全锻炼 1.20x 上限校验失败');
  const prev2 = RGE.getSecretLayerPreview(2);
  assert(prev2 && prev2.highRealmReduced === false && prev2.trainAvailable === false, 'getSecretLayerPreview SSOT 字段异常');

  // 8f. 社交即时存档 & 满额净增量 + 5档赠礼
  const socNpc = RGE.getState().npcs.find(n => n.alive !== false && !n.isDead);
  socNpc.regionId = pSec.regionId; socNpc.tileIndex = pSec.tileIndex;
  socNpc.realmIndex = pSec.realmIndex; socNpc.morality = pSec.morality;
  socNpc.sectId = pSec.sectId;
  pSec.npcBonds[socNpc.id] = 100;
  socNpc.lastTalkYear = -10; socNpc.lastGiftYear = -10;
  const talkCapped = RGE.talkWithNpc(socNpc.id);
  assert(talkCapped.ok && talkCapped.msg.includes('已达好感上限'), `满好感谈话应如实报告上限，实际: ${talkCapped.msg}`);
  pSec.realmIndex = 4; socNpc.realmIndex = 6;
  pSec.pills.xisui = 1; pSec.pills.pojing_low = 1;
  assert(RGE.giftItemToNpc(socNpc.id, 'pojing_low').ok === false, '合体/大乘 NPC 应拒收低阶破境丹');
  assert(RGE.giftItemToNpc(socNpc.id, 'xisui').ok === true, '合体/大乘 NPC 不应拒收洗髓灵液');
  pSec.pills.xisui = 99;
  assert(RGE.loadFromStorage() === true && RGE.getState().player.pills.xisui === 0, '社交赠礼必须即时落盘（loadFromStorage 后应读回 xisui=0）');

  // 8g. 异洲外派补贴资金守恒（先从 gross 扣 covered，再将 shortfall 计入 fixedMaintenance）
  const WVM = loadProjectIntoVM(TARGET_DIR, { skipUI: true, headlessEngineOnly: true });
  const WGE = WVM.win.GameEngine;
  WGE.initWorld({ name: '战报测试', gender: 'male', spiritStones: 200000 });
  const ws = WGE.getState();
  const wPlayer = ws.player;
  const wSect = ws.sects.find(s => s.alive && s.tier >= 2) || ws.sects.find(s => s.alive);
  const wEnemy = ws.sects.find(s => s.alive && s.id !== wSect.id && s.regionId === wSect.regionId) || ws.sects.find(s => s.alive && s.id !== wSect.id);
  const otherReg = ws.regionConfigs.find(r => r.id !== wSect.regionId);
  const otherTiles = ws.regions[otherReg.id];
  const foreignVeinIdx = otherTiles.findIndex(t => t.type === 'vein' && !t.owner);
  const foreignVein = otherTiles[foreignVeinIdx >= 0 ? foreignVeinIdx : 0];
  foreignVein.owner = wSect.id;
  const econNoGuard = WGE.getSectEconomyBreakdown(wSect.id);
  const foreignNpc = ws.npcs.find(n => n.sectId === wSect.id && !n.isSecludedAncestor && n.role !== '掌门');
  foreignNpc.regionId = otherReg.id;
  foreignNpc.tileIndex = foreignVeinIdx >= 0 ? foreignVeinIdx : 0;
  foreignNpc.homeAnchor = { regionId: otherReg.id, tileIndex: foreignNpc.tileIndex };
  foreignNpc.realmIndex = 3; // priceMult = 15 => allow = 720
  const econWithGuard = WGE.getSectEconomyBreakdown(wSect.id);
  assert(econWithGuard.foreignAllowanceTotal === 720, `异洲补贴应为 720，实际=${econWithGuard.foreignAllowanceTotal}`);
  assert(econWithGuard.foreignCovered + econWithGuard.foreignShortfall === 720, '异洲 covered + shortfall 必须恒等于总补贴');
  assert(econWithGuard.rawGross - econWithGuard.gross === econWithGuard.foreignCovered, '异洲 covered 必须先从总毛产实扣，防止既冲抵又分红');
  foreignVein.owner = null; // 恢复测试地块
  foreignNpc.regionId = wSect.regionId; foreignNpc.tileIndex = wSect.homeTileIndex;
  foreignNpc.homeAnchor = { regionId: wSect.regionId, tileIndex: wSect.homeTileIndex };

  // 8h. 取消邻格虚空支援 + 推迟宣战 + 围城读条 + 同回合援军先于破城触发野战解围 + 胜者就地留守
  const wRegTiles = ws.regions[wSect.regionId];
  // 找一个离 wSect.homeTileIndex 距离 >= 2 的 wEnemy 领地并清空其守军，置零大阵
  let testTargetIdx = wRegTiles.findIndex((t, idx) => t.owner === wEnemy.id && WGE.getManhattanDistance(wSect.homeTileIndex, idx) >= 2 && WGE.findWarPath(wSect.id, wSect.regionId, wSect.homeTileIndex, idx));
  if (testTargetIdx < 0) {
    // 若无现成，借一块邻格作为测试目标并制造中间跳板
    testTargetIdx = wRegTiles.findIndex((t, idx) => !t.fixedNeutral && !t.owner && idx !== wSect.homeTileIndex);
    if (testTargetIdx >= 0) wRegTiles[testTargetIdx].owner = wEnemy.id;
  }
  assert(testTargetIdx >= 0, '未找到用于测试攻城的敌宗领地');
  const testTile = wRegTiles[testTargetIdx];
  testTile.type = 'wild'; testTile.arrayLevel = 0;
  // 把敌宗驻扎在该格的 NPC 先移到邻格并刷新空间索引，验证取消邻格 50% 虚空支援（estDefPow 应为 0）
  wEnemy.intelUnlocked = true;
  const testNbIdx = WGE.getNeighborIndices(testTargetIdx)[0];
  for (const n of ws.npcs) {
    if (n.sectId === wEnemy.id && n.tileIndex === testTargetIdx && n.regionId === wSect.regionId) {
      n.tileIndex = testNbIdx;
      n.homeAnchor = { regionId: wEnemy.regionId, tileIndex: testNbIdx };
    }
  }
  WGE.rebuildSpatialIndex();
  const zeroPlan = WGE.evaluateWarPlan(wSect.id, wSect.regionId, testTargetIdx, 'attack');
  assert(zeroPlan && zeroPlan.estDefPow === 0, `无防守无阵地块不应计入邻格虚空支援，实际 estDefPow=${zeroPlan && zeroPlan.estDefPow}`);
  wSect.treasury = 500000;
  WGE.setSectRelation(wSect.id, wEnemy.id, '中立');
  wPlayer.sectId = wSect.id; wPlayer.role = '掌门';
  const idleS = WGE.getIdleSectLeaders(wSect.id);
  const atkSquad = idleS.slice(0, Math.min(3, idleS.length));
  atkSquad.forEach(m => { m.realmIndex = 4; m.injuredYears = 0; });
  const launchRes = WGE.launchExpedition({ sectId: wSect.id, targetSectId: wEnemy.id, regionId: wSect.regionId, targetTile: testTargetIdx, mission: 'attack', selectedNpcIds: atkSquad.map(m => m.id) });
  assert(launchRes && launchRes.ok, `出征失败: ${launchRes && launchRes.msg}`);
  if (WGE.getManhattanDistance(wSect.homeTileIndex, testTargetIdx) >= 2) {
    // 刚出城未邻接敌格时不立刻转为血仇
    assert(WGE.getSectRelation(wSect.id, wEnemy.id) !== '血仇', '刚出征未接敌前不应立刻转为血仇');
  }
  const atkExp = launchRes.expedition;
  atkExp.currentTile = testTargetIdx;
  atkExp.siege = { regionId: wSect.regionId, targetTile: testTargetIdx, totalYears: 2, yearsLeft: 1, startedYear: ws.year };
  WGE.setSectRelation(wSect.id, wEnemy.id, '血仇');
  // 派守军极强援军同格/抵城验证阶段 2 在阶段 4 破城之前触发城下解围野战
  const defIdle = WGE.getIdleSectLeaders(wEnemy.id);
  if (defIdle.length > 0) {
    defIdle[0].realmIndex = 7; // 大乘强援必定击溃攻城军
    const defLaunch = WGE.launchExpedition({ sectId: wEnemy.id, targetSectId: wSect.id, regionId: wSect.regionId, targetTile: testTargetIdx, mission: 'defend', selectedNpcIds: [defIdle[0].id] });
    if (defLaunch && defLaunch.ok) {
      defLaunch.expedition.currentTile = testTargetIdx;
    }
  }
  const wrCountBefore = (ws.recentWarReports || []).length;
  WGE.stepOneYear({ skipSeclusionChecks: true, skipSnapshot: true });
  assert((ws.recentWarReports || []).length > wrCountBefore, '城下解围野战必须生成详实军报入库');
  assert(ws.recentWarReports[0].reportType === 'field_clash', '野战遭遇军报 reportType 应为 field_clash');
  assert(testTile.owner === wEnemy.id, '援军解围胜出后地盘不得被阶段4错误攻占');
  assert(!atkExp.siege, '被击溃军团必须清除 siege 围城状态');
  const survivingAtk = atkSquad.filter(m => ws.npcs.some(x => x.id === m.id));
  if (survivingAtk.length > 0) {
    assert(survivingAtk.some(m => (m.injuredYears || 0) >= 2), '战败溃退至己方边境必须挂 2 年重伤休整');
  }

  // 8i. 跨洲拟真外派：炼气/筑基禁跨洲、阶梯票价 1.0x/1.2x、transit 锁、主角跨洲退回无 transit 死锁
  const poolCross = WGE.getExpeditionPoolForDispatch(wSect.id, otherReg.id);
  const lowNpc = ws.npcs.find(n => n.sectId === wSect.id && !n.isSecludedAncestor && !n.transit && n.role === '弟子');
  if (lowNpc) {
    lowNpc.realmIndex = 0; lowNpc.injuredYears = 0;
    const crossBad = WGE.launchExpedition({ sectId: wSect.id, targetSectId: wEnemy.id, regionId: otherReg.id, targetTile: 0, mission: 'attack', selectedNpcIds: [lowNpc.id] });
    assert(crossBad.ok === false, '炼气期弟子应禁止跨洲参战');
  }
  const highPool = WGE.getIdleSectLeaders(wSect.id).filter(n => n.id !== (lowNpc && lowNpc.id)).slice(0, 4);
  highPool.forEach(m => { m.realmIndex = 4; m.injuredYears = 0; m.status = '正常'; m.regionId = wSect.regionId; });
  if (highPool.length === 4) {
    const bd4 = WGE.getExpeditionCostBreakdown(wSect.id, otherReg.id, 'attack', { selectedNpcIds: highPool.map(m => m.id), includePlayer: false });
    const unit4 = bd4.unitTpCost;
    const expectedTp4 = unit4 * 3 + Math.round(unit4 * 1.2);
    assert(bd4.crossTpCost === expectedTp4, `第 4 人跨洲机票 1.2× 计费错误: 期望 ${expectedTp4}, 实际 ${bd4.crossTpCost}`);
    // 测试 dispatchGarrisonTransfer 跨洲调防锁
    foreignVein.owner = wSect.id;
    wPlayer.sectId = wSect.id; wPlayer.role = '掌门';
    const trRes = WGE.dispatchGarrisonTransfer([highPool[0].id], otherReg.id, foreignVeinIdx >= 0 ? foreignVeinIdx : 0);
    assert(trRes.ok && highPool[0].transit && highPool[0].status === '跨洲调防中', `跨洲调防应挂 transit 并锁死为跨洲调防中: ${trRes && trRes.msg}`);
    assert(!WGE.getIdleSectLeaders(wSect.id).some(x => x.id === highPool[0].id), 'transit 期间不可被点将');
    foreignVein.owner = null;
  }

  // 8j. 山门单挑落败触发二阶段大阵抢救（不碎替身符、不误记死亡）+ 30/20 往期战报回看渲染
  wPlayer.regionId = wSect.regionId; wPlayer.tileIndex = wSect.homeTileIndex;
  wPlayer.realmIndex = 1; wPlayer.alive = true; wPlayer.injuredYears = 0;
  wPlayer.fabao = WGE.createFabao(2, '金');
  wPlayer.fabao.affix = { id: 'substitute', name: '替身符', desc: '免死替身' };
  const rescueBoss = ws.npcs.find(n => n.sectId === wEnemy.id && !n.isSecludedAncestor);
  rescueBoss.realmIndex = 7; rescueBoss.injuredYears = 0;
  wSect.arrayShattered = false; wSect.arrayLevel = 5;
  // 确保山门还有清醒守军
  const guardAlly = ws.npcs.find(n => n.sectId === wSect.id && !n.isSecludedAncestor && !n.transit && n.id !== highPool[0].id);
  if (guardAlly) {
    guardAlly.regionId = wSect.regionId; guardAlly.tileIndex = wSect.homeTileIndex;
    guardAlly.status = '正常'; guardAlly.injuredYears = 0; guardAlly.realmIndex = 6;
  }
  const gdRes = WGE.resolveGateDefenseChoice({
    ownSectId: wSect.id, hostileSectId: wEnemy.id, pursuerId: rescueBoss.id,
    regionId: wSect.regionId, tileIndex: wSect.homeTileIndex, fineAmount: 500, isHomeGate: true
  }, 'solo');
  assert(gdRes && gdRes.fought && wPlayer.alive === true, '山门单挑落败应由大阵光幕抢救保命');
  assert(wPlayer.fabao && wPlayer.fabao.affix && wPlayer.fabao.affix.id === 'substitute', '触发大阵抢救时绝不可白白消耗替身符法宝！');
  assert((wPlayer.injuredYears || 0) === 3, `大阵抢救后主角应挂 3 年重伤，实际=${wPlayer.injuredYears}`);
  assert((ws.recentBattleLogs || []).length >= 1, '个人战斗后应写入 recentBattleLogs');

  // 校验 UI 军报档案馆与个人战绩弹窗渲染无异常
  uiVM.GameEngine.pushWarReport(ws.recentWarReports[0], false);
  uiVM.GameUI.openWarHistoryModal('wars');
  uiVM.GameUI.switchWarHistoryTab('battles');
  uiVM.GameUI.openWarReportArchiveModal();
  uiVM.GameUI.onShowWarReportByIdx(0);
  uiVM.GameUI.openBattleHistoryModal();
  uiVM.GameUI.openDispatchExpeditionModal(wSect.regionId, testTargetIdx, 'attack');
  uiVM.GameUI.openGarrisonTransferModal(wSect.regionId, wSect.homeTileIndex);

  // 8k. 战报方位 attackerIsPlayer / battleLogId 精准回填 + 九州势力排行分洲过滤与迷雾防侧信道排序
  const bPlayer = RGE.getState().player;
  bPlayer.alive = true; bPlayer.realmIndex = 7; bPlayer.isPlayer = true;
  const bNpcs = RGE.getState().npcs.filter(n => n.alive !== false && !n.isDead && !n.isSecludedAncestor);
  const bNpc = bNpcs[0];
  const bHunter = bNpcs[1];
  bNpc.regionId = bPlayer.regionId; bNpc.tileIndex = bPlayer.tileIndex; bNpc.realmIndex = 0;
  bHunter.regionId = bPlayer.regionId; bHunter.tileIndex = bPlayer.tileIndex; bHunter.realmIndex = 0;
  const bResPlayerFirst = RGE.playerEngageNpc(bNpc.id, false, true);
  assert(bResPlayerFirst && bResPlayerFirst.res && bResPlayerFirst.res.attackerIsPlayer === true && bResPlayerFirst.res.defenderIsPlayer === false && bResPlayerFirst.res.battleLogId,
    '玩家先手战斗必须记录 attackerIsPlayer=true 与 battleLogId');
  // 再次写入敌方先手袭击模拟：让 hunter 发起且调用 enrichLatestBattleLog 传入错误 enemyFirst 检验自动校正与按 battleLogId 精准回填
  const bResEnemyFirst = RGE.resolveBountyHunter({ reward: 100, doubleCost: 99999999, hunterId: bHunter.id }, false);
  assert(bResEnemyFirst && bResEnemyFirst.battleRes && bResEnemyFirst.battleRes.attackerIsPlayer === false && bResEnemyFirst.battleRes.defenderIsPlayer === true,
    '敌方先手战斗必须记录 attackerIsPlayer=false 与 defenderIsPlayer=true');
  const latestLog0 = RGE.getState().recentBattleLogs[0];
  const olderLog1 = RGE.getState().recentBattleLogs[1];
  assert(latestLog0.id === bResEnemyFirst.battleRes.battleLogId && latestLog0.enemyFirst === true, '敌方先手最新战报 enemyFirst 必须为 true');
  assert(olderLog1.id === bResPlayerFirst.res.battleLogId && olderLog1.enemyFirst === false, '上一条玩家先手战报 enemyFirst 必须为 false');
  RGE._fn.enrichLatestBattleLog('按ID精准回填标题', bResPlayerFirst.res, true);
  assert(olderLog1.title === '按ID精准回填标题' && olderLog1.enemyFirst === false,
    'enrichLatestBattleLog 必须按 battleLogId 精准命中旧战报并以 attackerIsPlayer 自动纠正 enemyFirst=false');
  assert(latestLog0.title !== '按ID精准回填标题' && latestLog0.enemyFirst === true,
    'enrichLatestBattleLog 命中旧 battleLogId 时不得误改最新[0]战报');
  // 校验 showBattleModal 在 uiVM 复盘与传入相反 enemyFirst 时仍以 attackerIsPlayer 强制纠偏
  const uiState = uiVM.GameEngine.getState();
  uiState.player.alive = true; uiState.player.realmIndex = 7; uiState.player.isPlayer = true;
  const uiNpcDuel = uiState.npcs.find(n => n.alive !== false && !n.isDead && !n.isSecludedAncestor);
  uiNpcDuel.regionId = uiState.player.regionId; uiNpcDuel.tileIndex = uiState.player.tileIndex; uiNpcDuel.realmIndex = 0;
  uiVM.GameEngine.playerEngageNpc(uiNpcDuel.id, false, true);
  uiVM.GameUI.openWarHistoryModal('battles');
  uiVM.GameUI.onReplayBattleLog(0);
  const bHeaderHtml = uiVM.document.getElementById('event-modal-body').innerHTML;
  assert(typeof bHeaderHtml === 'string' && bHeaderHtml.includes(uiState.player.name), '战报弹窗复盘渲染正常');
  // 测试 showBattleModal 直接传入与 attackerIsPlayer 相反的 enemyFirst 参数时，左栏标签必须归属真攻方
  const revTitle = '方位纠偏验证';
  uiVM.GameUI._fn.showBattleModal(revTitle, uiNpcDuel, {
    attackerIsPlayer: true, defenderIsPlayer: false,
    atkBase: 100, defBase: 50, atkRoll: '1.00', defRoll: '1.00',
    atkFinal: 11111, defFinal: 22222, summary: 'test'
  }, true);
  const leftFirstIdx = uiVM.document.getElementById('event-modal-body').innerHTML.indexOf(uiState.player.name);
  const rightFirstIdx = uiVM.document.getElementById('event-modal-body').innerHTML.indexOf(uiNpcDuel.name);
  assert(leftFirstIdx >= 0 && rightFirstIdx > leftFirstIdx, 'attackerIsPlayer=true 时即使调用方误传 enemyFirst=true，左侧也必须显示主角名');

  // 九州势力排行回归校验
  const rkState = RGE.getState();
  rkState.player.sectId = null; rkState.player.role = '散修';
  const rkRegs = rkState.regionConfigs;
  const regA = rkRegs[0];
  const regB = rkRegs[1];
  const sameTierSects = rkState.sects.filter(s => s.alive && s.tier === rkState.sects[0].tier);
  if (sameTierSects.length >= 2) {
    const sx = sameTierSects[0], sy = sameTierSects[1];
    sx.intelUnlocked = false; sy.intelUnlocked = false;
    // 令 sx 仅保留在 regA 的 1 格且 1 名高战力成员，sy 在 regA 有 2 格且 2 名低战力成员，校验不按隐藏战力泄露排序
    for (const r of rkRegs) {
      for (const t of rkState.regions[r.id]) {
        if (t.owner === sx.id && !(t.regionId === sx.regionId && t.index === sx.homeTileIndex)) t.owner = null;
        if (t.owner === sy.id && !(t.regionId === sy.regionId && t.index === sy.homeTileIndex)) t.owner = null;
      }
    }
    const extraTileSy = rkState.regions[sy.regionId].find(t => !t.owner && !t.fixedNeutral);
    if (extraTileSy) extraTileSy.owner = sy.id;
    const sxMembers = rkState.npcs.filter(n => n.sectId === sx.id);
    const syMembers = rkState.npcs.filter(n => n.sectId === sy.id);
    if (sxMembers[0]) sxMembers[0].realmIndex = 7;
    if (syMembers[0]) syMembers[0].realmIndex = 0;
    const fogRanks = RGE.getSectRankings({ regionId: 'all', sortBy: 'power' });
    const fx = fogRanks.find(x => x.sectId === sx.id);
    const fy = fogRanks.find(x => x.sectId === sy.id);
    assert(fx && fy && fx.exactVisible === false && fy.exactVisible === false, '未解锁宗门排行必须标记 exactVisible=false');
    assert(!('powerValue' in fx) && !('_powerSortKey' in fx) && fx.powerDisplay.includes('???'), '未解锁宗门排行不得泄露精确数值');
    assert(fogRanks.indexOf(fy) < fogRanks.indexOf(fx), '未解锁同阶宗门在战力排行中应按公开领地/人数破平，禁止通过精确战力侧信道把高战力但领地更少的 sx 排在 sy 之前');
  }
  // 分洲过滤 + 外洲驻军跨洲入榜校验
  const outsiderSect = rkState.sects.find(s => s.alive && s.regionId === regB.id);
  const outsiderNpc = rkState.npcs.find(n => n.sectId === outsiderSect.id && !n.isSecludedAncestor);
  for (const n of rkState.npcs) {
    if (n.sectId === outsiderSect.id && n.regionId === regA.id) n.regionId = regB.id;
  }
  for (const t of rkState.regions[regA.id]) {
    if (t.owner === outsiderSect.id) t.owner = null;
  }
  const beforeOutRegA = RGE.getSectRankings({ regionId: regA.id, sortBy: 'members' });
  assert(!beforeOutRegA.some(x => x.sectId === outsiderSect.id), '在目标洲无山门、领地且无驻军的外洲宗门不得出现在分洲排行中');
  if (outsiderNpc) {
    outsiderNpc.regionId = regA.id;
    const afterOutRegA = RGE.getSectRankings({ regionId: regA.id, sortBy: 'members' });
    const hitOut = afterOutRegA.find(x => x.sectId === outsiderSect.id);
    assert(hitOut && hitOut.regionMembers >= 1, '有跨洲驻军的外洲宗门必须出现在该洲排行且正确统计 regionMembers');
    for (let i = 1; i < afterOutRegA.length; i++) {
      assert(afterOutRegA[i - 1].regionMembers >= afterOutRegA[i].regionMembers, '分洲按门人排序必须按 regionMembers 降序');
    }
  }

  // 8l. 死亡后「重新轮回 / 兵解传功」闭环与「宗门征召拒召 / 僵尸 pendingEvent」自愈回归
  const dVM = loadProjectIntoVM(TARGET_DIR);
  const DGE = dVM.win.GameEngine;
  const DUI = dVM.win.GameUI;
  DUI.boot();
  DGE.initWorld({ name: '轮回前世', gender: 'male', spiritStones: 50000 });
  DUI._fn.enterGameView();

  // 8l-1. 模拟死亡 -> 点击「重新轮回（新世界）」
  const dst1 = DGE.getState();
  const sOne = dst1.sects.find(s => s.alive);
  const sTwo = dst1.sects.find(s => s.alive && s.id !== sOne.id);
  const vgNpc = dst1.npcs.find(n => n.sectId === sTwo.id && !n.isSecludedAncestor);
  dst1.player.alive = false;
  dst1.player.deathReason = '测试渡劫坐化';
  dst1.pendingEvent = { type: 'adventure', payload: { adv: { title: 'x', choices: [] } } };
  dst1.pendingWarReport = { header: { atkName: 'a', defName: 'b' } };
  dst1.pendingWarReportQueue = [{ header: { atkName: 'a', defName: 'b' } }];
  DUI.showGameOverModal();
  const goModalEl = dVM.win.document.getElementById('gameover-modal');
  assert(goModalEl.classList.contains('open'), '死亡后必须打开 gameover-modal');
  // 校验普通 closeModal('gameover-modal') 在死亡态保持拦截，防 Esc/误点遮罩关弹窗
  DUI.closeModal('gameover-modal');
  assert(goModalEl.classList.contains('open'), '死亡态普通 closeModal 仍须阻止误关 gameover-modal');
  // 触发重新轮回 -> 创角确认
  DUI.startNewReincarnation();
  assert(!goModalEl.classList.contains('open'), '点击重新轮回必须立刻关闭 gameover-modal');
  DUI.confirmCreateChar();
  const dstNew = DGE.getState();
  assert(!goModalEl.classList.contains('open'), '重新轮回进入主界面后 gameover-modal 不得残留打开');
  assert(dstNew.player.alive === true && dstNew.pendingEvent === null && dstNew.pendingWarReport === null && dstNew.pendingWarReportQueue.length === 0,
    '重新轮回后新主角必须存活且旧 pending 状态彻底清零');
  DGE.stepOneYear({ skipSeclusionChecks: true });
  DUI.renderAll();

  // 8l-2. 模拟死亡 -> 兵解传功（传道）
  const dst2 = DGE.getState();
  const heirNpc = dst2.npcs.find(n => n.alive !== false && !n.isDead && !n.isSecludedAncestor);
  heirNpc.age = 24; heirNpc.realmIndex = Math.max(1, heirNpc.realmIndex);
  dst2.player.relations.apprenticeIds.push(heirNpc.id);
  dst2.player.alive = false;
  dst2.player.deathReason = '测试战死';
  dst2.pendingWarReport = { header: { atkName: 'x', defName: 'y' } };
  dst2.pendingWarReportQueue = [{ header: { atkName: 'x', defName: 'y' } }];
  DUI.showGameOverModal();
  assert(goModalEl.classList.contains('open'), '二周目死亡应打开 gameover-modal');
  DUI.openHeirSelectionModal();
  assert(!goModalEl.classList.contains('open'), '进入传功选人界面必须已关闭 gameover-modal');
  DUI.onConfirmHeir(heirNpc.id);
  const dstHeir = DGE.getState();
  assert(!goModalEl.classList.contains('open'), '兵解传功确认后 gameover-modal 严禁残留');
  assert(dstHeir.player.alive === true && dstHeir.player.name === heirNpc.name, '兵解传功必须切换为新主角并置 alive=true');
  assert(dstHeir.pendingEvent === null && dstHeir.pendingWarReport === null && dstHeir.pendingWarReportQueue.length === 0 && dstHeir.lastDeathReport === null,
    '兵解传功后必须彻底清空旧 pendingEvent / pendingWarReport / lastDeathReport');
  DUI.closeModal('event-modal');
  assert(!goModalEl.classList.contains('open'), '关闭传功捷报弹窗后不得重新弹出死亡弹窗');
  DGE.stepOneYear({ skipSeclusionChecks: true });
  DUI.renderAll();

  // 8l-3. 宗门征召拒召被逐出 + 僵尸 pendingEvent 自愈不死锁
  const draftState = DGE.getState();
  const dp = draftState.player;
  const dSect1 = draftState.sects.find(s => s.alive);
  const dSect2 = draftState.sects.find(s => s.alive && s.id !== dSect1.id);
  const dVg = draftState.npcs.find(n => n.sectId === dSect2.id && !n.isSecludedAncestor);
  dp.sectId = dSect1.id; dp.role = '弟子';
  DUI._fn.showSectDraftModal({ atkSect: dSect1, defSect: dSect2, enemySect: dSect2, vanguard: dVg, tileIdx: 0, inSeclusion: false });
  assert(DGE.getPendingEvent() && DGE.getPendingEvent().type === 'draft', '征召弹窗打开后必须写入 draft pendingEvent');
  DUI.onChooseDraft(false);
  assert(dp.sectId === null && dp.role === '散修', '弟子拒召应被逐出宗门沦为散修');
  assert(DGE.getPendingEvent() === null && !DUI._fn.hasPendingEvent(), '拒召被逐出后 pendingEvent 必须已彻底清理');

  // 构造缺失 ev.sectId 的旧档征召事件且当前无宗门
  DGE.setPendingEvent('draft', { atkSectId: dSect1.id, defSectId: dSect2.id, enemySectId: dSect2.id, vanguardId: dVg ? dVg.id : null, tileIdx: 0, inSeclusion: false });
  DUI.reopenPendingEvent();
  assert(DGE.getPendingEvent() === null && !DUI._fn.gatePendingEvent(), '面对缺失 sectId 的旧档僵尸 draft 事件，reopenPendingEvent/gatePendingEvent 必须自动自愈清空，严禁死锁');

  // 构造 !p.sectId 下的僵尸 desperate_siege / tourney / ultimatum / gate_defense
  DGE.setPendingEvent('desperate_siege', { atkSectId: dSect2.id, defSectId: dSect1.id, regionId: dSect1.regionId, targetTile: 0 });
  DUI.reopenPendingEvent();
  assert(DGE.getPendingEvent() === null, '无宗门状态下 desperate_siege 必须判定失效并自动清理');

  // 构造指向已不存在 NPC 与已故 NPC 的僵尸 npc_visit 事件
  DGE.setPendingEvent('npc_visit', { npcId: 'npc_ghost_missing_999', visitType: 'gift_talk' });
  DUI.reopenPendingEvent();
  assert(DGE.getPendingEvent() === null && !DUI._fn.gatePendingEvent(), '面对无效 NPC 的僵尸 npc_visit 事件必须自动自愈清空');
  const deadVisitNpc = draftState.npcs.find(n => n.alive !== false && !n.isDead);
  const origDeadFlag = deadVisitNpc.alive;
  deadVisitNpc.alive = false;
  DGE.setPendingEvent('npc_visit', { npcId: deadVisitNpc.id, visitType: 'outing', foeId: null });
  DUI.reopenPendingEvent();
  assert(DGE.getPendingEvent() === null, '面对已故 NPC 的 npc_visit 事件必须自动自愈清空');
  deadVisitNpc.alive = origDeadFlag;

  // 构造未知类型坏事件 & handleStepOutcome 异常/未能弹出后置自愈断言
  DGE.setPendingEvent('unknown_corrupt_event', { foo: 'bar' });
  DUI.reopenPendingEvent();
  assert(DGE.getPendingEvent() === null && !DUI._fn.gatePendingEvent(), '面对未知类型坏事件必须自动自愈清空');
  DGE.setPendingEvent('npc_visit', { npcId: deadVisitNpc.id, visitType: 'outing', foeId: null });
  DUI.handleStepOutcome({ interrupted: true, reason: 'npc_visit', npcVisitEvent: { npcId: 'npc_ghost_missing_999', visitType: 'outing', foeId: null } });
  assert(DGE.getPendingEvent() === null, 'handleStepOutcome 未能实际打开弹窗时必须触发后置自愈清空 pendingEvent');

  // 校验读档自动清洗（死亡态残留 pendingEvent 与脏宗门事件）
  draftState.player.alive = false;
  DGE.setPendingEvent('npc_visit', { npcId: deadVisitNpc.id, visitType: 'outing', foeId: null });
  DGE.saveToStorage();
  assert(DGE.loadFromStorage() === true && DGE.getPendingEvent() === null, '读档检测到死亡态残留 pendingEvent 时必须自动清洗');
  draftState.player.alive = true;
  dp.sectId = null; dp.role = '散修';
  DGE.setPendingEvent('sect_draft', { atkSectId: dSect1.id, defSectId: dSect2.id });
  DGE.saveToStorage();
  assert(DGE.loadFromStorage() === true && DGE.getPendingEvent() === null, '读档检测到无宗门残留宗门事件时必须自动清洗');

  // 8m. 全量 show*Modal 最小真实载荷冒烟断言 + 根字号挂载 + 应急清理按钮
  const evModalEl = dVM.win.document.getElementById('event-modal');
  const evBodyEl = dVM.win.document.getElementById('event-modal-body');
  const mState = DGE.getState();
  const mp = mState.player;
  mp.alive = true; mp.sectId = dSect1.id; mp.role = '弟子';
  const liveNpc1 = mState.npcs.find(n => n.alive !== false && !n.isDead && n.id !== deadVisitNpc.id) || deadVisitNpc;
  const liveNpc2 = mState.npcs.find(n => n.alive !== false && !n.isDead && n.id !== liveNpc1.id) || liveNpc1;
  const dummyBattleRes = {
    attackerIsPlayer: true, defenderIsPlayer: false,
    atkBase: 100, defBase: 80, atkRoll: '1.00', defRoll: '1.00',
    atkFinal: 120, defFinal: 80, summary: '冒烟切磋胜出'
  };
  const assertModalOpens = (label, fnCall) => {
    DUI.closeModal('event-modal', true);
    evBodyEl.innerHTML = '';
    fnCall();
    assert(evModalEl.classList.contains('open') && evBodyEl.innerHTML.trim().length > 0, `${label} 未能成功打开 #event-modal`);
  };
  assertModalOpens('showAdventureModal', () => DUI._fn.showAdventureModal({ title: '秘谷灵泉', desc: '发现灵泉', choices: [{ label: '汲取灵气' }] }));
  assertModalOpens('showSecretConflictModal', () => DUI._fn.showSecretConflictModal({ layerIdx: 0, visitor: liveNpc1, regionId: mp.regionId, tileIndex: 0 }));
  assertModalOpens('showConfrontationModal', () => DUI._fn.showConfrontationModal({ hostileSectName: dSect2.name, pursuer: liveNpc1, desc: '讨仇', battleRes: dummyBattleRes }));
  assertModalOpens('showBattleModal', () => DUI._fn.showBattleModal('冒烟战报', liveNpc1, dummyBattleRes, false));
  assertModalOpens('showWealthAmbushModal', () => DUI._fn.showWealthAmbushModal({ robber: liveNpc1, greed: 30 }));
  assertModalOpens('showSectDraftModal', () => DUI._fn.showSectDraftModal({ atkSect: dSect1, defSect: dSect2, enemySect: dSect2, vanguard: liveNpc1, tileIdx: 0, inSeclusion: false }));
  assertModalOpens('showSectTournamentModal(fighter)', () => DUI._fn.showSectTournamentModal({ mode: 'fighter', opponent: liveNpc1 }));
  assertModalOpens('showSectTournamentModal(host)', () => DUI._fn.showSectTournamentModal({ mode: 'host', sectName: dSect1.name, candidates: [liveNpc1], seedCost: 100 }));
  assertModalOpens('showMinorTribulationModal', () => DUI._fn.showMinorTribulationModal({ realmIndex: 4, isGreat: false, year: mState.year, costStones: 500 }));
  assertModalOpens('showBountyModal', () => DUI._fn.showBountyModal({ hunter: liveNpc1, sectName: dSect2.name, doubleCost: 200 }));
  assertModalOpens('showHaremJealousyModal', () => DUI._fn.showHaremJealousyModal({ spouseA: liveNpc1, spouseB: liveNpc2, pacifyCost: 100 }));
  assertModalOpens('showAiSurrenderModal', () => DUI._fn.showAiSurrenderModal({ sect: dSect2, npcId: liveNpc1.id, playerPow: 999, jointPower: 100, defenderCount: 2 }));
  assertModalOpens('showDesperateSiegeModal', () => DUI._fn.showDesperateSiegeModal({ atkSect: dSect2, defSect: dSect1, regionId: dSect1.regionId, targetTile: 0, atkPow: 500, defPow: 100 }));
  assertModalOpens('showSectUltimatumModal', () => DUI._fn.showSectUltimatumModal({ killerSectId: dSect1.id, victimSectId: dSect2.id, victimSectName: dSect2.name, killerId: liveNpc1.id, killerName: liveNpc1.name, victimName: liveNpc2.name, victimRole: '长老' }));
  assertModalOpens('showGateDefenseModal', () => DUI._fn.showGateDefenseModal({ ownSectId: dSect1.id, hostileSectId: dSect2.id, pursuerId: liveNpc1.id, regionId: dSect1.regionId, tileIndex: dSect1.homeTileIndex, fineAmount: 200, isHomeGate: true }));
  assertModalOpens('showProactiveMasterModal', () => DUI._fn.showProactiveMasterModal({ master: liveNpc1 }));
  assertModalOpens('showProactiveApprenticeModal', () => DUI._fn.showProactiveApprenticeModal({ candidate: liveNpc1 }));
  assertModalOpens('showNpcVisitModal(outing,foeId=null)', () => {
    DGE.setPendingEvent('npc_visit', { npcId: liveNpc1.id, visitType: 'outing', foeId: null });
    DUI.reopenPendingEvent();
  });
  assertModalOpens('showNpcVisitModal(rescue)', () => DUI._fn.showNpcVisitModal({ npc: liveNpc1, visitType: 'rescue', foe: liveNpc2 }));
  DUI.forceClearPendingEvent();
  assert(DGE.getPendingEvent() === null, 'forceClearPendingEvent 必须清空 pendingEvent');

  // 根字号挂载与桌面/手机缩放校验
  const rootEl = dVM.win.document.documentElement;
  dVM.win.innerWidth = 1280;
  DUI.setFontScale('md');
  assert(rootEl.getAttribute('data-font') === 'md' && rootEl.style.getPropertyValue('--ui-scale') === '1.0' && rootEl.style.fontSize === '13.00px', '桌面 md 字号挂载异常');
  DUI.setFontScale('lg');
  assert(rootEl.getAttribute('data-font') === 'lg' && rootEl.style.getPropertyValue('--ui-scale') === '1.16' && rootEl.style.fontSize === '15.08px', '桌面 lg 字号挂载异常');
  DUI.setFontScale('xl');
  assert(rootEl.getAttribute('data-font') === 'xl' && rootEl.style.getPropertyValue('--ui-scale') === '1.32' && rootEl.style.fontSize === '17.16px', '桌面 xl 字号挂载异常');
  dVM.win.innerWidth = 375;
  DUI.setFontScale('md');
  assert(rootEl.style.getPropertyValue('--ui-scale') === '1.04' && rootEl.style.fontSize === '13.52px', '手机 md 字号挂载异常');
  DUI.setFontScale('lg');
  assert(rootEl.style.getPropertyValue('--ui-scale') === '1.12' && rootEl.style.fontSize === '14.56px', '手机 lg 字号挂载异常');
  DUI.setFontScale('xl');
  assert(rootEl.style.getPropertyValue('--ui-scale') === '1.20' && rootEl.style.fontSize === '15.60px', '手机 xl 字号挂载异常');
  dVM.win.innerWidth = 1280;
  DUI.setFontScale('md');

  // 测试 UI 新弹窗/二级页签在无头 VM 下全数零异常渲染
  DUI.openSettingsModal();
  assert(dVM.win.document.getElementById('settings-modal-body').innerHTML.includes('forceClearPendingEvent'), '设置弹窗必须包含应急清理按钮');
  DUI.setFontScale('lg');
  DUI.setFontScale('md');
  DUI.openBagModal();
  DUI.setBagFilter('gongfa');
  DUI.setBagFilter('all');
  DUI.setMarketSubTab('treasure');
  DUI.setMarketSubTab('tasks');
  DUI.setMarketSubTab('pills');
  DUI.setSectSubTab('members');
  DUI.setSectMemberSort('power');
  DUI.setSectMemberFilter('elite_root');
  DUI.onSectMemberSearch('李');
  DUI.setSectSubTab('war_garrison');
  DUI.setSectSubTab('overview');
  const dNpcCard = DGE.getState().npcs.find(n => n.alive !== false && !n.isDead);
  if (dNpcCard) DUI.openNpcModal(dNpcCard.id);

  console.log('   [PASS] 专项回归校验全部通过');

  console.log('\nALL CHECKS PASSED!');
}

main();
