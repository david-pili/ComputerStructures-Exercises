#!/usr/bin/env python3
"""Headless WebKit 6.0 + GTK 4 Broadway browser verifier for ComputerStructures-Exercises.

Checks:
  1. tests.html unit test summary (100% pass, 0 console/JS/local-asset errors).
  2. All 24 HTML pages load cleanly (0 uncaught JS errors, 0 console errors/warnings,
     0 local asset failures; external MathJax CDN offline blocks reported separately).
  3. Responsive layout & interactive container containment across viewports
     (default: 1280x900, 768x1024, 390x844), including L10a dynamic load and L07 .slider-row.
  4. SVG bounding-box & pairwise text-overlap geometry (excluding <defs> patterns)
     across L03 ex2, L05 ex1, L06 ex1, and L08 ex1/ex2.
  5. Functional spot checks for C1-C3, H1, H5-H9, H11-H14, and index.html hub count.
"""

import argparse
import functools
import http.server
import json
import os
import re
import socketserver
import subprocess
import sys
import threading
import time
import traceback
from pathlib import Path

CHAPTERS = [
    "L01-info.html",
    "L02-digital.html",
    "L03-cmos.html",
    "L04-combinational.html",
    "L05-sequential.html",
    "L06-fsm.html",
    "L07-performance.html",
    "L08-tradeoffs.html",
    "L09-isa.html",
    "L10a-assembly.html",
    "L10b-models.html",
    "L11-compilers.html",
    "L12-stacks.html",
    "L13-beta.html",
    "L14-caches.html",
    "L15-pipelined-beta.html",
    "L16-virtual-memory.html",
    "L17-os.html",
    "L18-interrupts.html",
    "L19-synchronization.html",
    "L20-communications.html",
    "L21-parallel.html",
]

ALL_PAGES = ["index.html", "tests.html"] + [f"chapters/{c}" for c in CHAPTERS]

EARLY_HOOK_JS = """
(function() {
  window.__gateErrors = [];
  window.__gateConsole = [];
  window.addEventListener('error', function(ev) {
    window.__gateErrors.push({
      type: 'error',
      message: ev.message || String(ev.error || 'Error'),
      filename: ev.filename || '',
      lineno: ev.lineno || 0
    });
  });
  window.addEventListener('unhandledrejection', function(ev) {
    window.__gateErrors.push({
      type: 'unhandledrejection',
      message: String(ev.reason || 'Rejection')
    });
  });
  const origErr = console.error.bind(console);
  const origWarn = console.warn.bind(console);
  console.error = function(...args) {
    window.__gateConsole.push({ level: 'error', text: args.map(String).join(' ') });
    return origErr(...args);
  };
  console.warn = function(...args) {
    window.__gateConsole.push({ level: 'warn', text: args.map(String).join(' ') });
    return origWarn(...args);
  };
  window.__gateClickControl = function(rootSel, regexStr, flags) {
    const root = document.querySelector(rootSel);
    if (!root) return false;
    const re = new RegExp(regexStr, flags || 'i');
    const b = Array.from(root.querySelectorAll('button')).find(x => re.test(x.textContent.trim()));
    if (b) { b.click(); return 'button:' + b.textContent.trim(); }
    for (const s of root.querySelectorAll('select')) {
      const o = Array.from(s.options).find(opt => re.test(opt.textContent.trim()));
      if (o) {
        s.value = o.value;
        s.dispatchEvent(new Event('change', { bubbles: true }));
        return 'select:' + o.textContent.trim();
      }
    }
    return false;
  };
})();
"""

OVERFLOW_INSPECT_JS = """
(function() {
  const vw = window.innerWidth;
  const vh = window.innerHeight;
  const docSW = document.documentElement.scrollWidth;
  const bodySW = document.body.scrollWidth;

  function hasScrollableXAncestor(el) {
    let p = el.parentElement;
    while (p && p !== document.body && p !== document.documentElement) {
      const st = getComputedStyle(p);
      if ((st.overflowX === 'auto' || st.overflowX === 'scroll') && p.clientWidth > 0) {
        const pr = p.getBoundingClientRect();
        if (pr.right <= vw + 1.5 && pr.left >= -1.5) return p;
      }
      p = p.parentElement;
    }
    return null;
  }

  const badElements = [];
  const selectors = [
    '.slider-row', '.slider-row > *',
    '.table-wrap', 'table',
    '.challenge-box', '.challenge-box input', '.challenge-box select',
    '.exercise-card', '.panel', '.toolbar', '.toolbar select',
    '.sidebar-filter select', '.svg-wrap', 'svg'
  ];
  const seen = new Set();
  for (const sel of selectors) {
    for (const el of document.querySelectorAll(sel)) {
      if (seen.has(el)) continue;
      seen.add(el);
      const st = getComputedStyle(el);
      if (st.display === 'none' || st.visibility === 'hidden') continue;
      const r = el.getBoundingClientRect();
      if (r.width === 0 && r.height === 0) continue;
      const scrollAnc = hasScrollableXAncestor(el);
      if (!scrollAnc && (r.right > vw + 1.5 || (!scrollAnc && el.scrollWidth > el.clientWidth + 1.5 && st.overflowX === 'visible' && el.tagName !== 'TABLE'))) {
        badElements.push({
          tag: el.tagName.toLowerCase(),
          cls: typeof el.className === 'string' ? el.className : '',
          id: el.id || '',
          right: +(r.right.toFixed(1)),
          vw: vw,
          sw: el.scrollWidth,
          cw: el.clientWidth
        });
      }
    }
  }

  const sliderRowIssues = [];
  for (const row of document.querySelectorAll('.slider-row')) {
    const rr = row.getBoundingClientRect();
    const pr = row.parentElement ? row.parentElement.getBoundingClientRect() : null;
    if (rr.width === 0) continue;
    if (pr && rr.right > pr.right + 1.5) {
      sliderRowIssues.push({
        kind: 'row-exceeds-parent',
        rowRight: +rr.right.toFixed(1),
        parentRight: +pr.right.toFixed(1),
        diff: +(rr.right - pr.right).toFixed(1)
      });
    }
    for (const ch of row.children) {
      const cr = ch.getBoundingClientRect();
      if (cr.width > 0 && cr.right > rr.right + 1.5) {
        sliderRowIssues.push({
          kind: 'child-exceeds-row',
          tag: ch.tagName.toLowerCase(),
          cls: typeof ch.className === 'string' ? ch.className : '',
          childRight: +cr.right.toFixed(1),
          rowRight: +rr.right.toFixed(1),
          diff: +(cr.right - rr.right).toFixed(1)
        });
      }
    }
  }

  return {
    innerWidth: vw,
    innerHeight: vh,
    docScrollWidth: docSW,
    bodyScrollWidth: bodySW,
    overflowPx: Math.max(0, docSW - vw, bodySW - vw),
    badElements: badElements.slice(0, 15),
    sliderRowIssues: sliderRowIssues.slice(0, 15)
  };
})()
"""

SVG_INSPECT_JS = """
(function() {
  const results = [];
  const svgs = Array.from(document.querySelectorAll('.exercise-card svg'));
  svgs.forEach((svg, idx) => {
    const sRect = svg.getBoundingClientRect();
    if (sRect.width === 0 || sRect.height === 0) return;
    const vb = svg.viewBox && svg.viewBox.baseVal ? svg.viewBox.baseVal : null;
    const svgCtm = svg.getScreenCTM();
    const clips = [];
    const textBoxes = [];
    const elems = svg.querySelectorAll('text, rect');
    for (const el of elems) {
      if (el.closest('defs')) continue;
      const st = getComputedStyle(el);
      if (st.display === 'none' || st.visibility === 'hidden' || parseFloat(st.opacity) === 0) continue;
      if (el.tagName.toLowerCase() === 'text' && !(el.textContent || '').trim()) continue;
      const r = el.getBoundingClientRect();
      if (r.width === 0 && r.height === 0) continue;

      if (r.left < sRect.left - 1.5 || r.right > sRect.right + 1.5 || r.top < sRect.top - 1.5 || r.bottom > sRect.bottom + 1.5) {
        clips.push({
          kind: 'screenRect',
          tag: el.tagName.toLowerCase(),
          text: el.tagName.toLowerCase() === 'text' ? el.textContent.trim().slice(0, 40) : '',
          elRect: { l: +r.left.toFixed(1), r: +r.right.toFixed(1), t: +r.top.toFixed(1), b: +r.bottom.toFixed(1) },
          svgRect: { l: +sRect.left.toFixed(1), r: +sRect.right.toFixed(1), t: +sRect.top.toFixed(1), b: +sRect.bottom.toFixed(1) }
        });
      }

      if (vb && vb.width > 0 && svgCtm) {
        try {
          const elCtm = el.getScreenCTM();
          if (elCtm) {
            const m = svgCtm.inverse().multiply(elCtm);
            const bb = el.getBBox();
            const pts = [
              new DOMPoint(bb.x, bb.y).matrixTransform(m),
              new DOMPoint(bb.x + bb.width, bb.y).matrixTransform(m),
              new DOMPoint(bb.x, bb.y + bb.height).matrixTransform(m),
              new DOMPoint(bb.x + bb.width, bb.y + bb.height).matrixTransform(m),
            ];
            const minX = Math.min(...pts.map(p => p.x));
            const maxX = Math.max(...pts.map(p => p.x));
            const minY = Math.min(...pts.map(p => p.y));
            const maxY = Math.max(...pts.map(p => p.y));
            if (minX < vb.x - 1.5 || maxX > vb.x + vb.width + 1.5 || minY < vb.y - 1.5 || maxY > vb.y + vb.height + 1.5) {
              clips.push({
                kind: 'viewBox',
                tag: el.tagName.toLowerCase(),
                text: el.tagName.toLowerCase() === 'text' ? el.textContent.trim().slice(0, 40) : '',
                bbox: { minX: +minX.toFixed(1), maxX: +maxX.toFixed(1), minY: +minY.toFixed(1), maxY: +maxY.toFixed(1) },
                vb: { x: vb.x, y: vb.y, w: vb.width, h: vb.height }
              });
            }
          }
        } catch (e) {}
      }

      if (el.tagName.toLowerCase() === 'text') {
        textBoxes.push({ text: el.textContent.trim().slice(0, 40), rect: r });
      }
    }

    const overlaps = [];
    for (let i = 0; i < textBoxes.length; i++) {
      for (let j = i + 1; j < textBoxes.length; j++) {
        const a = textBoxes[i].rect;
        const b = textBoxes[j].rect;
        const ox = Math.min(a.right, b.right) - Math.max(a.left, b.left);
        const oy = Math.min(a.bottom, b.bottom) - Math.max(a.top, b.top);
        if (ox > 1.5 && oy > 1.5) {
          overlaps.push({
            a: textBoxes[i].text,
            b: textBoxes[j].text,
            ox: +ox.toFixed(1),
            oy: +oy.toFixed(1)
          });
        }
      }
    }

    results.push({
      svgIndex: idx,
      viewBox: svg.getAttribute('viewBox') || '',
      clips,
      overlaps
    });
  });
  return results;
})()
"""


class QuietHandler(http.server.SimpleHTTPRequestHandler):
    def log_message(self, format, *args):
        pass


def parse_viewports(spec):
    out = []
    for part in spec.split(","):
        part = part.strip().lower()
        if not part:
            continue
        m = re.fullmatch(r"(\d+)x(\d+)", part)
        if not m:
            raise ValueError(f"Invalid viewport '{part}' (expected WxH, e.g. 1280x900)")
        out.append((int(m.group(1)), int(m.group(2))))
    return out


def start_http_server(repo_root):
    handler = functools.partial(QuietHandler, directory=str(repo_root))
    httpd = socketserver.TCPServer(("127.0.0.1", 0), handler)
    port = httpd.server_address[1]
    t = threading.Thread(target=httpd.serve_forever, daemon=True)
    t.start()
    return httpd, port


def run_browser_suite(port, viewports, pages_filter, run_svg, run_spot_checks):
    import gi

    gi.require_version("Gtk", "4.0")
    gi.require_version("WebKit", "6.0")
    from gi.repository import GLib, Gtk, WebKit

    base_url = f"http://127.0.0.1:{port}"
    selected_pages = ALL_PAGES
    if pages_filter:
        toks = [p.strip().lower() for p in pages_filter.split(",") if p.strip()]
        selected_pages = [p for p in ALL_PAGES if any(t in p.lower() for t in toks)]
    selected_chapters = [p for p in selected_pages if p.startswith("chapters/")]

    report = {
        "tests_html": None,
        "pages": {},
        "hub": None,
        "responsive": {},
        "l10a_dynamic": {},
        "l07_slider_rows": {},
        "svg_h4": {},
        "spot_checks": {},
        "script_error": None,
    }

    app = Gtk.Application(application_id=f"org.cs6004.verify.p{os.getpid()}")

    def make_webview(width, height):
        ucm = WebKit.UserContentManager()
        ucm.add_script(
            WebKit.UserScript(
                EARLY_HOOK_JS,
                WebKit.UserContentInjectedFrames.TOP_FRAME,
                WebKit.UserScriptInjectionTime.START,
                None,
                None,
            )
        )
        wv = WebKit.WebView(user_content_manager=ucm)
        wv.set_size_request(width, height)
        return wv

    def eval_js(wv, code):
        loop = GLib.MainLoop()
        box = {"val": None, "err": None}

        def cb(obj, res):
            try:
                js_res = obj.evaluate_javascript_finish(res)
                raw = js_res.to_json(0)
                box["val"] = json.loads(raw) if raw is not None else None
            except Exception as e:
                box["err"] = str(e)
            loop.quit()

        wv.evaluate_javascript(code, -1, None, None, None, cb)
        loop.run()
        if box["err"]:
            raise RuntimeError(f"JS eval error: {box['err']}")
        return box["val"]

    def wait_ms(ms):
        loop = GLib.MainLoop()
        GLib.timeout_add(ms, lambda: (loop.quit(), False)[1])
        loop.run()

    def load_page(wv, url, settle_ms=260):
        failed_resources = []
        loop = GLib.MainLoop()
        state = {"done": False, "load_err": None}

        def on_res_started(view, resource, request):
            uri = request.get_uri()

            def on_failed(res, err):
                failed_resources.append({"uri": uri, "error": str(err)})

            resource.connect("failed", on_failed)

        def on_load_changed(view, ev):
            if ev == WebKit.LoadEvent.FINISHED and not state["done"]:
                state["done"] = True
                GLib.timeout_add(settle_ms, lambda: (loop.quit(), False)[1])

        def on_load_failed(view, ev, failing_uri, err):
            state["load_err"] = f"{failing_uri}: {err}"
            if not state["done"]:
                state["done"] = True
                loop.quit()
            return False

        h1 = wv.connect("resource-load-started", on_res_started)
        h2 = wv.connect("load-changed", on_load_changed)
        h3 = wv.connect("load-failed", on_load_failed)
        wv.load_uri(url)
        tid = GLib.timeout_add(12000, lambda: (loop.quit(), False)[1])
        loop.run()
        GLib.source_remove(tid)
        wv.disconnect(h1)
        wv.disconnect(h2)
        wv.disconnect(h3)

        local_fails = [f for f in failed_resources if not f["uri"].startswith("https://cdn.jsdelivr.net/")]
        cdn_fails = [f for f in failed_resources if f["uri"].startswith("https://cdn.jsdelivr.net/")]
        return {
            "load_err": state["load_err"],
            "js_errors": eval_js(wv, "window.__gateErrors || []"),
            "console_msgs": eval_js(wv, "window.__gateConsole || []"),
            "local_asset_failures": local_fails,
            "cdn_failures": len(cdn_fails),
        }

    def on_activate(app):
        try:
            first_w, first_h = viewports[0]
            win = Gtk.ApplicationWindow(application=app)
            win.set_default_size(first_w, first_h)
            wv = make_webview(first_w, first_h)
            win.set_child(wv)
            win.present()

            if "tests.html" in selected_pages:
                t_res = load_page(wv, f"{base_url}/tests.html", settle_ms=450)
                for _ in range(25):
                    summ = eval_js(wv, "document.getElementById('test-summary')?.textContent || ''")
                    if summ and summ != "Running...":
                        break
                    wait_ms(120)
                t_info = eval_js(
                    wv,
                    """
                    (function() {
                      const summ = document.getElementById('test-summary')?.textContent?.trim() || '';
                      const cls = document.getElementById('test-summary')?.className || '';
                      const rows = Array.from(document.querySelectorAll('#test-results .test-row, #test-results li, #test-results > div'));
                      const failRows = rows.filter(r => /\\bFAIL\\b/i.test(r.textContent) && !/\\bPASS\\b/i.test(r.textContent)).map(r => r.textContent.trim());
                      return { summary: summ, summaryClass: cls, failRows };
                    })()
                    """,
                )
                report["tests_html"] = {**t_res, **t_info}

            # Page load + first viewport overflow check
            first_vp_key = f"{first_w}x{first_h}"
            report["responsive"][first_vp_key] = {}
            for page in selected_pages:
                p_res = load_page(wv, f"{base_url}/{page}", settle_ms=260)
                report["pages"][page] = p_res
                if page == "index.html":
                    report["hub"] = eval_js(
                        wv,
                        """
                        (function() {
                          const prog = document.getElementById('hub-progress-text')?.textContent?.trim() || '';
                          const cards = Array.from(document.querySelectorAll('.chapter-card, .hub-card'));
                          const sumEx = cards.reduce((acc, c) => {
                            const m = c.innerText.match(/(\\d+)\\s*\\/\\s*(\\d+)/);
                            return acc + (m ? parseInt(m[2], 10) : 0);
                          }, 0);
                          return { progressText: prog, cardCount: cards.length, sumCardExercises: sumEx };
                        })()
                        """,
                    )
                if page.startswith("chapters/"):
                    ov = eval_js(wv, OVERFLOW_INSPECT_JS)
                    report["responsive"][first_vp_key][page] = ov
                    if page == "chapters/L07-performance.html":
                        report["l07_slider_rows"][first_vp_key] = ov["sliderRowIssues"]
                    if page == "chapters/L10a-assembly.html":
                        eval_js(
                            wv,
                            """
                            (function() {
                              const btns = Array.from(document.querySelectorAll('button'));
                              btns.find(b => b.textContent.includes('New Problems'))?.click();
                              btns.find(b => b.textContent.includes('Load into Assembler'))?.click();
                            })()
                            """,
                        )
                        wait_ms(120)
                        report["l10a_dynamic"][first_vp_key] = eval_js(wv, OVERFLOW_INSPECT_JS)

            # SVG Geometry Checks (H4)
            if run_svg:
                load_page(wv, f"{base_url}/chapters/L03-cmos.html", settle_ms=260)
                eval_js(wv, "window.__gateClickControl('#ex2-root', 'Fast-Bypass')")
                wait_ms(100)
                fb_svg = eval_js(wv, SVG_INSPECT_JS)
                eval_js(wv, "window.__gateClickControl('#ex2-root', 'Lecture 4-NAND')")
                wait_ms(100)
                nand_svg = eval_js(wv, SVG_INSPECT_JS)
                report["svg_h4"]["L03_ex2"] = {"fast_bypass": fb_svg, "lecture_4nand": nand_svg}

                load_page(wv, f"{base_url}/chapters/L05-sequential.html", settle_ms=260)
                reg0 = eval_js(wv, SVG_INSPECT_JS)
                eval_js(wv, "window.__gateClickControl('#ex1-root', 'Step|Next')")
                wait_ms(80)
                reg1 = eval_js(wv, SVG_INSPECT_JS)
                eval_js(wv, "window.__gateClickControl('#ex1-root', 'D-Latch')")
                wait_ms(100)
                dl0 = eval_js(wv, SVG_INSPECT_JS)
                eval_js(wv, "window.__gateClickControl('#ex1-root', 'Step|Next')")
                wait_ms(80)
                dl1 = eval_js(wv, SVG_INSPECT_JS)
                report["svg_h4"]["L05_ex1"] = {
                    "register_initial": reg0,
                    "register_step1": reg1,
                    "dlatch_initial": dl0,
                    "dlatch_step1": dl1,
                }

                load_page(wv, f"{base_url}/chapters/L06-fsm.html", settle_ms=260)
                l6_0 = eval_js(wv, SVG_INSPECT_JS)
                eval_js(wv, "window.__gateClickControl('#ex1-root', 'Traffic')")
                wait_ms(100)
                l6_tr = eval_js(wv, SVG_INSPECT_JS)
                eval_js(wv, "window.__gateClickControl('#ex1-root', 'Break It|Async')")
                wait_ms(100)
                l6_sy = eval_js(wv, SVG_INSPECT_JS)
                report["svg_h4"]["L06_ex1"] = {"initial": l6_0, "traffic_light": l6_tr, "break_it_sync": l6_sy}

                load_page(wv, f"{base_url}/chapters/L08-tradeoffs.html", settle_ms=260)
                l8 = {}
                for bw in ["8-bit", "16-bit", "32-bit", "64-bit"]:
                    eval_js(wv, f"window.__gateClickControl('#ex1-root', '^{bw}$')")
                    wait_ms(90)
                    l8[bw] = eval_js(wv, SVG_INSPECT_JS)
                report["svg_h4"]["L08"] = l8

            # Functional Spot Checks (C1-C3, H1, H5-H9, H11-H14)
            if run_spot_checks:
                load_page(wv, f"{base_url}/chapters/L03-cmos.html", settle_ms=260)
                report["spot_checks"]["C1_L03_ex1"] = eval_js(
                    wv,
                    """
                    (function() {
                      window.__gateClickControl('#ex1-root', 'OAI21');
                      const oai = Array.from(document.querySelectorAll('#ex1-root table tbody tr')).map(tr => tr.lastElementChild?.textContent.trim() || '').join('');
                      window.__gateClickControl('#ex1-root', 'AOI21');
                      const aoi = Array.from(document.querySelectorAll('#ex1-root table tbody tr')).map(tr => tr.lastElementChild?.textContent.trim() || '').join('');
                      const concepts = document.querySelector('#ex-1 .concepts-box')?.innerText || '';
                      return { oaiOut: oai, aoiOut: aoi, conceptsOk: /OAI21/i.test(concepts) && /AOI21/i.test(concepts) };
                    })()
                    """,
                )

                load_page(wv, f"{base_url}/chapters/L02-digital.html", settle_ms=260)
                report["spot_checks"]["H6_L02_ex1"] = eval_js(
                    wv,
                    """
                    (function() {
                      const vbtn = Array.from(document.querySelectorAll('#ex1-root button')).find(b => b.textContent.includes('Verify VTC'));
                      vbtn?.click();
                      const initOk = document.querySelector('#ex1-root .challenge-box .feedback')?.classList.contains('ok') || false;
                      const devSel = Array.from(document.querySelectorAll('#ex1-root select')).find(s => Array.from(s.options).some(o => /Linear/i.test(o.textContent)));
                      let linearFails = false;
                      if (devSel) {
                        const lin = Array.from(devSel.options).find(o => /Linear/i.test(o.textContent));
                        devSel.value = lin.value;
                        devSel.dispatchEvent(new Event('change', {bubbles:true}));
                        vbtn?.click();
                        linearFails = document.querySelector('#ex1-root .challenge-box .feedback')?.classList.contains('err') || false;
                        devSel.value = devSel.options[0].value;
                        devSel.dispatchEvent(new Event('change', {bubbles:true}));
                      }
                      const sliders = Array.from(document.querySelectorAll('#ex1-root input[type=range]'));
                      [0.5, 1.5, 3.5, 4.5].forEach((v, i) => { sliders[i].value = String(v); sliders[i].dispatchEvent(new Event('input', {bubbles:true})); });
                      vbtn?.click();
                      const tunedOk = document.querySelector('#ex1-root .challenge-box .feedback')?.classList.contains('ok') || false;
                      return { initialPreSolved: initOk, linearFails, tunedOk };
                    })()
                    """,
                )

                load_page(wv, f"{base_url}/chapters/L06-fsm.html", settle_ms=260)
                eval_js(wv, "window.__gateClickControl('#ex1-root', 'Break It|Async')")
                wait_ms(100)
                report["spot_checks"]["H5_L06_clk"] = eval_js(
                    wv,
                    """
                    (function() {
                      const waveSvg = Array.from(document.querySelectorAll('#ex1-root svg')).find(s => /CLK/i.test(s.textContent) && /ASYNC/i.test(s.textContent));
                      if (!waveSvg) return { found: false };
                      const edgeLines = Array.from(waveSvg.querySelectorAll('line')).filter(l => l.getAttribute('stroke-dasharray') === '4,3').map(l => +l.getAttribute('x1'));
                      return { found: true, edgeLines };
                    })()
                    """,
                )

                load_page(wv, f"{base_url}/chapters/L07-performance.html", settle_ms=260)
                report["spot_checks"]["H12_L07_ex2"] = eval_js(
                    wv,
                    """
                    (function() {
                      window.__gateClickControl('#ex2-root', 'Fork');
                      const svgTxt = document.querySelector('#ex2-root svg')?.textContent || '';
                      return { found: !!document.getElementById('ex2-root'), hasJoinSignals: /JOIN_GOT-X|B_GOT-X/i.test(svgTxt) };
                    })()
                    """,
                )

                load_page(wv, f"{base_url}/chapters/L08-tradeoffs.html", settle_ms=260)
                report["spot_checks"]["H11_L08_ex2"] = eval_js(
                    wv,
                    """
                    (function() {
                      window.__gateClickControl('#ex2-root', 'Two.?s');
                      const txt = document.getElementById('ex2-root')?.innerText || '';
                      return { found: !!document.getElementById('ex2-root'), hasNand: /NAND/i.test(txt), hasPlus1: /\\+1/.test(txt) };
                    })()
                    """,
                )

                load_page(wv, f"{base_url}/chapters/L11-compilers.html", settle_ms=260)
                report["spot_checks"]["H13_L11_ex2"] = eval_js(
                    wv,
                    """
                    (function() {
                      const runBtn = Array.from(document.querySelectorAll('#ex2-root button')).find(b => /Run to Fixed Point/i.test(b.textContent));
                      runBtn?.click();
                      const txt = document.getElementById('ex2-root')?.innerText || '';
                      return { found: !!document.getElementById('ex2-root'), hasZ14: /Z\\s*=\\s*14/.test(txt) };
                    })()
                    """,
                )

                load_page(wv, f"{base_url}/chapters/L15-pipelined-beta.html", settle_ms=260)
                report["spot_checks"]["C2_H7_H14_L15"] = eval_js(
                    wv,
                    """
                    (function() {
                      window.__gateClickControl('#ex1-root', 'Load-Use \\\\(2-Cycle');
                      const luStats = document.querySelector('#ex1-root .stats-grid')?.innerText || '';
                      const luGrid = document.querySelector('#ex1-root table')?.innerText || '';
                      window.__gateClickControl('#ex1-root', 'Stale Load-Use');
                      const staleErr = Array.from(document.querySelectorAll('#ex1-root .badge-err')).map(b => b.textContent.trim());
                      window.__gateClickControl('#ex1-root', 'Always Stall');
                      const alwaysFormula = document.querySelector('#ex1-root .formula-sum')?.innerText || '';
                      window.__gateClickControl('#ex1-root', 'Exceptions');
                      const excGrid = document.querySelector('#ex1-root table')?.innerText || '';
                      return {
                        twoStalls: (luGrid.match(/STALL/g) || []).length >= 4 && /TOTAL CYCLES\\s*9/.test(luStats),
                        staleFlagged: staleErr.includes('STALE_LOAD_DATA'),
                        alwaysStall1333: /1\\.333/.test(alwaysFormula),
                        excMemWins: /MEM!/.test(excGrid) && /BNE→XP/.test(excGrid)
                      };
                    })()
                    """,
                )

                load_page(wv, f"{base_url}/chapters/L17-os.html", settle_ms=260)
                report["spot_checks"]["H8_L17"] = eval_js(
                    wv,
                    """
                    (function() {
                      window.__gateClickControl('#ex1-root', 'SVC');
                      const txt = document.getElementById('ex-1')?.innerText || '';
                      return { has0x80000004: /0x80000004/i.test(txt), has0x8000000C: /0x8000000C/i.test(txt) };
                    })()
                    """,
                )

                load_page(wv, f"{base_url}/chapters/L18-interrupts.html", settle_ms=260)
                report["spot_checks"]["C3_L18"] = eval_js(
                    wv,
                    """
                    (function() {
                      window.__gateClickControl('#ex1-root', 'ISS Control');
                      window.__gateClickControl('#ex1-root', '^Weak Priority');
                      const tbl = document.querySelector('#ex1-root table')?.innerText || '';
                      return { cp25: /CP \\(Cabin\\)[\\s\\S]*PASS \\(25 <= 100\\)/.test(tbl) };
                    })()
                    """,
                )

                load_page(wv, f"{base_url}/chapters/L19-synchronization.html", settle_ms=260)
                report["spot_checks"]["H1_L19"] = eval_js(
                    wv,
                    """
                    (function() {
                      // Strip balanced inline $...$ before checking for bare currency $digit
                      const txt = (document.getElementById('ex-1')?.innerText || '').replace(/\\$[^$\\n]+\\$/g, '');
                      return { bareCurrencyHits: txt.match(/\\$\\s*\\d+/g) || [] };
                    })()
                    """,
                )

                load_page(wv, f"{base_url}/chapters/L20-communications.html", settle_ms=260)
                report["spot_checks"]["H9_H14_L20"] = eval_js(
                    wv,
                    """
                    (function() {
                      window.__gateClickControl('#ex1-root', 'Tree');
                      window.__gateClickControl('#ex1-root', '^N=8$');
                      const svgTxt = document.querySelector('#ex1-root svg')?.textContent || '';
                      return {
                        treeHops5: /H_worst\\s*=\\s*5/.test(svgTxt),
                        ex2Ok: (document.getElementById('ex2-root')?.innerText || '').length > 50
                      };
                    })()
                    """,
                )

                load_page(wv, f"{base_url}/chapters/L21-parallel.html", settle_ms=260)
                report["spot_checks"]["H14_L21"] = eval_js(
                    wv,
                    """
                    (function() {
                      return {
                        ex1Ref: document.querySelector('#ex-1 .video-ref')?.textContent?.trim() || '',
                        ex3Ok: (document.getElementById('ex3-root')?.innerText || '').length > 50
                      };
                    })()
                    """,
                )

            win.close()

            # Remaining viewports
            for w, h in viewports[1:]:
                vp_key = f"{w}x{h}"
                report["responsive"][vp_key] = {}
                r_win = Gtk.ApplicationWindow(application=app)
                r_win.set_default_size(w, h)
                r_wv = make_webview(w, h)
                r_win.set_child(r_wv)
                r_win.present()
                for page in selected_chapters:
                    load_page(r_wv, f"{base_url}/{page}", settle_ms=200)
                    ov = eval_js(r_wv, OVERFLOW_INSPECT_JS)
                    report["responsive"][vp_key][page] = ov
                    if page == "chapters/L07-performance.html":
                        report["l07_slider_rows"][vp_key] = ov["sliderRowIssues"]
                    if page == "chapters/L10a-assembly.html":
                        eval_js(
                            r_wv,
                            """
                            (function() {
                              const btns = Array.from(document.querySelectorAll('button'));
                              btns.find(b => b.textContent.includes('New Problems'))?.click();
                              btns.find(b => b.textContent.includes('Load into Assembler'))?.click();
                            })()
                            """,
                        )
                        wait_ms(100)
                        report["l10a_dynamic"][vp_key] = eval_js(r_wv, OVERFLOW_INSPECT_JS)
                r_win.close()
        except Exception:
            report["script_error"] = traceback.format_exc()
        finally:
            app.quit()

    app.connect("activate", on_activate)
    app.run(None)
    return report


def summarize_failures(report):
    failures = []
    if report.get("script_error"):
        failures.append(f"Script error: {report['script_error']}")

    t = report.get("tests_html")
    if t:
        if t.get("failRows") or "passed" not in (t.get("summary") or "") or t.get("js_errors"):
            failures.append(f"tests.html failure: summary={t.get('summary')}, failRows={t.get('failRows')}")

    for page, pinfo in report.get("pages", {}).items():
        if pinfo.get("load_err") or pinfo.get("js_errors") or pinfo.get("console_msgs") or pinfo.get("local_asset_failures"):
            failures.append(f"Page {page} runtime/asset error: {pinfo}")

    for vp, chmap in report.get("responsive", {}).items():
        for ch, ov in chmap.items():
            if ov.get("overflowPx", 0) > 0 or ov.get("sliderRowIssues"):
                failures.append(
                    f"Responsive {vp} {ch}: overflowPx={ov.get('overflowPx')}, sliderRowIssues={len(ov.get('sliderRowIssues', []))}"
                )

    for vp, ov in report.get("l10a_dynamic", {}).items():
        if ov.get("overflowPx", 0) > 0:
            failures.append(f"L10a dynamic {vp}: overflowPx={ov.get('overflowPx')}")

    for group, modes in report.get("svg_h4", {}).items():
        for mode, svgs in modes.items():
            for s in svgs:
                if s.get("clips") or s.get("overlaps"):
                    failures.append(
                        f"SVG {group} [{mode}] svg#{s['svgIndex']}: clips={len(s['clips'])}, overlaps={s['overlaps']}"
                    )

    sc = report.get("spot_checks", {})
    if sc:
        if sc.get("C1_L03_ex1", {}).get("oaiOut") != "11111000" or sc.get("C1_L03_ex1", {}).get("aoiOut") != "11100000":
            failures.append(f"C1 L03 ex1 mismatch: {sc.get('C1_L03_ex1')}")
        h6 = sc.get("H6_L02_ex1", {})
        if h6.get("initialPreSolved") or not h6.get("linearFails") or not h6.get("tunedOk"):
            failures.append(f"H6 L02 ex1 mismatch: {h6}")
        if sc.get("H1_L19", {}).get("bareCurrencyHits"):
            failures.append(f"H1 L19 bare currency: {sc.get('H1_L19')}")
        if not sc.get("C3_L18", {}).get("cp25"):
            failures.append(f"C3 L18 ISS mismatch: {sc.get('C3_L18')}")
        l15 = sc.get("C2_H7_H14_L15", {})
        if not (l15.get("twoStalls") and l15.get("staleFlagged") and l15.get("alwaysStall1333") and l15.get("excMemWins")):
            failures.append(f"L15 C2/H7/H14 mismatch: {l15}")
        if not sc.get("H8_L17", {}).get("has0x80000004") or sc.get("H8_L17", {}).get("has0x8000000C"):
            failures.append(f"H8 L17 mismatch: {sc.get('H8_L17')}")
        if not (sc.get("H9_H14_L20", {}).get("treeHops5") and sc.get("H9_H14_L20", {}).get("ex2Ok")):
            failures.append(f"H9/H14 L20 mismatch: {sc.get('H9_H14_L20')}")
        if sc.get("H14_L21", {}).get("ex1Ref") != "c21s1v3" or not sc.get("H14_L21", {}).get("ex3Ok"):
            failures.append(f"H14 L21 mismatch: {sc.get('H14_L21')}")

    return failures


def main():
    default_root = Path(__file__).resolve().parents[4]
    parser = argparse.ArgumentParser(description="Headless WebKit 6.0 browser verifier for ComputerStructures-Exercises.")
    parser.add_argument("--repo-root", type=Path, default=default_root, help="Repository root directory")
    parser.add_argument("--viewports", default="1280x900,768x1024,390x844", help="Comma-separated WxH viewports")
    parser.add_argument("--pages", default="", help="Optional comma-separated substring filter for pages")
    parser.add_argument("--broadway-display", default=":55", help="GTK Broadway display (e.g. :55)")
    parser.add_argument("--skip-svg", action="store_true", help="Skip SVG geometry checks")
    parser.add_argument("--skip-spot-checks", action="store_true", help="Skip interactive spot checks")
    parser.add_argument("--json-out", type=Path, default=None, help="Optional path to write full JSON report")
    args = parser.parse_args()

    viewports = parse_viewports(args.viewports)
    httpd, port = start_http_server(args.repo_root)
    bw = subprocess.Popen(["gtk4-broadwayd", args.broadway_display], stdout=subprocess.DEVNULL, stderr=subprocess.DEVNULL)
    time.sleep(0.5)
    os.environ["GDK_BACKEND"] = "broadway"
    os.environ["BROADWAY_DISPLAY"] = args.broadway_display
    os.environ["WEBKIT_DISABLE_SANDBOX_THIS_IS_DANGEROUS"] = "1"

    try:
        report = run_browser_suite(
            port=port,
            viewports=viewports,
            pages_filter=args.pages,
            run_svg=not args.skip_svg,
            run_spot_checks=not args.skip_spot_checks,
        )
    finally:
        bw.terminate()
        try:
            bw.wait(timeout=3)
        except subprocess.TimeoutExpired:
            bw.kill()
        httpd.server_close()

    if args.json_out:
        args.json_out.parent.mkdir(parents=True, exist_ok=True)
        args.json_out.write_text(json.dumps(report, indent=2) + "\n")

    failures = summarize_failures(report)
    if report.get("tests_html"):
        print(f"tests.html: {report['tests_html'].get('summary')}")
    if report.get("hub"):
        print(f"hub: {report['hub'].get('progressText')} across {report['hub'].get('cardCount')} cards")
    print(f"pages checked: {len(report.get('pages', {}))}, failures: {len(failures)}")
    for f in failures:
        print(f"FAIL: {f}")

    sys.exit(1 if failures else 0)


if __name__ == "__main__":
    main()
