/* tests/helpers/harness.js — 浏览器测试统一断言与结果汇总。
   兼容两种既有协议：
   1) checks 模式：#result = "PASS n checks\nok   ..."（mobile / table / tabs）。
   2) list 模式：逐条写入 #log，并在 #result 输出 "PASS passed/total (Xs)"（history / edit-ops / p1n）。
   另提供 runCases 原子用例运行器，支持 URL ?case= 过滤单个用例。 */
(function (global) {
  'use strict';
  const NS = global.METest = global.METest || {};

  function queryParam(name) {
    try { return new URLSearchParams(global.location.search).get(name); } catch (e) { return null; }
  }
  function sleep(ms) { return new Promise((r) => setTimeout(r, ms)); }
  function json(value) {
    try { return JSON.stringify(value); } catch (e) { return String(value); }
  }
  function formatFailure(ctx) {
    ctx = ctx || {};
    const parts = [];
    if (ctx.name) parts.push('用例: ' + ctx.name);
    if (ctx.markdown != null) parts.push('输入Markdown: ' + String(ctx.markdown).slice(0, 500));
    if (ctx.expected !== undefined) parts.push('期望: ' + (typeof ctx.expected === 'string' ? ctx.expected : json(ctx.expected)));
    if (ctx.actual !== undefined) parts.push('实际: ' + (typeof ctx.actual === 'string' ? ctx.actual : json(ctx.actual)));
    if (ctx.dom != null) parts.push('DOM/状态: ' + String(ctx.dom).slice(0, 500));
    return parts.join('\n');
  }

  function createHarness(options) {
    options = options || {};
    const mode = options.mode || 'checks';
    const listMode = mode === 'list';
    const results = [];
    const logs = [];
    const startedAt = (global.performance && global.performance.now) ? global.performance.now() : Date.now();
    let fails = 0;

    function resultElement() {
      return document.getElementById(options.resultId || 'result') ||
        document.getElementById('summary');
    }
    function logElement() {
      return document.getElementById(options.logId || 'log');
    }
    function record(pass, name, detail) {
      const entry = {
        ok: !!pass,
        name: String(name == null ? '' : name),
        detail: detail == null ? '' : String(detail),
      };
      results.push(entry);
      if (listMode) {
        const log = logElement();
        if (log) {
          const li = document.createElement('li');
          li.className = entry.ok ? 'ok' : 'fail';
          li.textContent = (entry.ok ? '✔ ' : '✘ ') + entry.name +
            (entry.detail ? ' — ' + entry.detail : '');
          log.appendChild(li);
        }
      } else {
        if (!entry.ok) fails++;
        logs.push((entry.ok ? 'ok   ' : 'FAIL ') + entry.name +
          (entry.detail ? '  | ' + entry.detail : ''));
      }
      return entry;
    }
    function ok(name, cond, extra) {
      if (listMode) return record(!!cond, name, cond ? '' : (extra == null ? '' : String(extra)));
      return record(!!cond, name, extra == null ? '' : String(extra));
    }
    function assert(cond, name, detail) {
      return record(!!cond, name, cond ? '' : (detail == null ? '' : String(detail)));
    }
    function eq(actual, expected, name, extra) {
      const same = actual === expected;
      if (same) {
        return record(true, name, listMode ? '' : (extra == null ? '' : String(extra)));
      }
      return record(false, name, 'expected ' + json(expected) + ' got ' + json(actual) +
        (extra ? ' (' + extra + ')' : ''));
    }
    function summary() {
      const failed = results.filter((r) => !r.ok);
      const passed = results.length - failed.length;
      return { total: results.length, passed, failed: failed.length, fails: failed };
    }
    function finish(extra) {
      extra = extra || {};
      const s = summary();
      const out = resultElement();
      let text;
      if (listMode) {
        const elapsedMs = (extra.elapsedMs != null) ? extra.elapsedMs :
          (((global.performance && global.performance.now) ? global.performance.now() : Date.now()) - startedAt);
        const elapsed = (elapsedMs / 1000).toFixed(extra.elapsedDigits == null ? 2 : extra.elapsedDigits);
        text = (s.failed ? 'FAIL ' : 'PASS ') + s.passed + '/' + s.total + ' (' + elapsed + 's)';
        if (out) out.textContent = text;
        if (document && document.title !== undefined) document.title = text;
        const label = extra.testName || options.testName || 'test';
        if (global.console) console.log('[' + label + '] ' + text);
        s.fails.forEach((f) => {
          if (global.console) console.log('[' + label + '] FAIL ' + f.name + ' — ' + f.detail);
        });
      } else {
        text = (s.failed ? 'FAIL ' : 'PASS ') + logs.length + ' checks\n' + logs.join('\n');
        if (out) out.textContent = text;
        if (options.setTitle && document) document.title = s.failed ? 'FAIL' : 'PASS';
      }
      return text;
    }

    /* 原子用例运行器：每个用例执行前后各自准备/清理状态。
       cases: [{name, fn}]。支持 ?case=<名称或子串> 独立运行单个用例。 */
    async function runCases(cases, opts) {
      opts = opts || {};
      const filter = opts.caseName || queryParam(opts.caseParam || 'case') || '';
      const progress = opts.progress || function (name) {
        const el = resultElement();
        if (el) el.textContent = 'RUNNING: ' + name;
      };
      const chosen = cases.filter((c) => !filter || c.name === filter || c.name.indexOf(filter) >= 0);
      for (const c of chosen) {
        progress(c.name);
        const before = results.length;
        try {
          if (opts.beforeEach) await opts.beforeEach(c);
          await c.fn();
        } catch (e) {
          let ctx = '';
          try {
            ctx = opts.failureContext ? formatFailure(Object.assign({ name: c.name }, opts.failureContext(c))) : '';
          } catch (ignored) {}
          record(false, c.name, '异常: ' + (e && (e.stack || e.message) || String(e)) + (ctx ? '\n' + ctx : ''));
        } finally {
          try { if (opts.afterEach) await opts.afterEach(c); } catch (ignored) {}
        }
        if (opts.requireAssertion !== false && results.length === before) {
          record(false, c.name, '未产生断言');
        }
      }
      return chosen.length;
    }

    return {
      mode, results, logs,
      get fails() { return fails; },
      record, ok, assert, eq, summary, finish, runCases,
      progress(name) {
        const el = resultElement();
        if (el) el.textContent = 'RUNNING: ' + name;
      },
    };
  }

  NS.createHarness = createHarness;
  NS.formatFailure = formatFailure;
  NS.queryParam = queryParam;
  NS.sleep = sleep;
})(typeof window !== 'undefined' ? window : globalThis);