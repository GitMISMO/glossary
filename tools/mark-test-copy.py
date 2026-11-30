#!/usr/bin/env python3
"""Marks every page under a folder as the Glossary's test copy (CN-008: a test copy that never saves).

    python3 tools/mark-test-copy.py _site/test

Each page gets, before anything else runs, a guard that refuses any save to the relay (reading and signing in still
work), a yellow bar saying it is the test copy, and noindex. The Deploy workflow builds the test branch into /test/.
"""
import os, re, sys

GUARD = ('<meta name="robots" content="noindex">\n<script>/* The test copy (CN-008): nothing is saved. Any write to the save relay is refused here, '
         'before it leaves the browser; reading and signing in still work. */\nwindow.MISMO_TEST_COPY = true;\n(function () { var f = window.fetch;'
         ' window.fetch = function (u, o) { var m = String((o && o.method) || (u && u.method) || "GET").toUpperCase(), s = String((u && u.url) || u);'
         ' if (m !== "GET" && m !== "HEAD" && /lambda-url/.test(s) && !/\\/auth\\//.test(s)) return Promise.resolve(new Response(JSON.stringify({ error: "TEST_COPY",'
         ' message: "This is the test copy: nothing is saved here." }), { status: 403, headers: { "Content-Type": "application/json" } }));'
         ' return f.apply(this, arguments); }; })();</script>\n')
BAR = ('<div role="status" style="display:flex;flex-wrap:wrap;align-items:center;gap:6px 12px;padding:9px 22px;background:#fff4d6;color:#5c4a12;'
       'border-bottom:1px solid #f0dca0;font:500 13.5px \'IBM Plex Sans\',-apple-system,\'Segoe UI\',sans-serif;position:relative;z-index:100">'
       '<b>Test copy.</b><span>Nothing you do here is saved. Each change is checked here before it goes live.</span>'
       '<a href="/glossary/console/" style="margin-left:auto;color:#5c4a12;font-weight:600">Open the Live Console</a></div>\n')

n = 0
for root, _, files in os.walk(sys.argv[1]):
    for name in files:
        if not name.endswith('.html'):
            continue
        p = os.path.join(root, name)
        s = open(p, encoding='utf-8').read()
        m = re.search(r'<meta charset[^>]*>', s, re.I)
        if not m:
            raise SystemExit(f'{p}: no <meta charset>, so the test-copy guard has nowhere to go first')
        s = s[:m.end()] + '\n' + GUARD + s[m.end():]
        b = re.search(r'<body[^>]*>', s, re.I)
        if b:
            s = s[:b.end()] + '\n' + BAR + s[b.end():]
        open(p, 'w', encoding='utf-8').write(s)
        n += 1
print('test copy pages marked:', n)
