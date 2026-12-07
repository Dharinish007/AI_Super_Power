/**
 * Context Monitor - shared widget CSS (the STYLES string injected into each shadow root).
 * Moved out of overlay-ui.js so the side panel bundle reuses the same look.
 */

import { DESIGN_TOKENS } from './tokens.js';

export const STYLES = `
  :host { all: initial; display: block; width: 100%; }
  * { box-sizing: border-box; margin: 0; padding: 0; }
  ${DESIGN_TOKENS}
  button { all: unset; box-sizing: border-box; cursor: pointer; }
  :focus-visible { outline: 2px solid var(--accent); outline-offset: 2px; border-radius: 6px; }

  /* Pill (collapsed) */
  .pill { display: inline-flex; align-items: center; gap: 8px; height: 32px; padding: 0 12px; border-radius: 999px;
    background: var(--surface); border: 1px solid var(--border); box-shadow: var(--shadow); white-space: nowrap;
    font-weight: 600; cursor: grab; touch-action: none; user-select: none; }
  .pill .num { font-family: var(--mono); font-size: 12.5px; }
  .dot { width: 7px; height: 7px; border-radius: 50%; background: var(--muted); flex: none; }
  .dot.HIGH { background: var(--good); } .dot.MEDIUM { background: var(--warn); } .dot.LOW { background: var(--muted); }

  @supports ((backdrop-filter: blur(12px)) or (-webkit-backdrop-filter: blur(12px))) {
    .pill { background: var(--glass); backdrop-filter: blur(12px); -webkit-backdrop-filter: blur(12px); }
  }
  .ib { width: 28px; height: 28px; border-radius: 8px; display: grid; place-items: center; color: var(--muted); flex: none; }
  .ib:hover { background: var(--hover); color: var(--text); }
  .ib:disabled { opacity: .5; cursor: default; }
  .spin svg { animation: spin .8s linear infinite; }
  @keyframes spin { to { transform: rotate(360deg); } }

  .body { overflow: auto; overscroll-behavior: contain; scrollbar-width: thin; scrollbar-color: var(--border) transparent; }
  .body::-webkit-scrollbar { width: 6px; } .body::-webkit-scrollbar-thumb { background: var(--border); border-radius: 3px; }

  .hero { padding: 16px 16px 12px; }
  .hero .top { display: flex; align-items: baseline; gap: 8px; }
  .hero .big { font-family: var(--mono); font-size: 28px; font-weight: 600; letter-spacing: -.02em; line-height: 1; }
  .hero .unit { color: var(--muted); font-size: 11px; }
  .hero .pct { margin-left: auto; font-family: var(--mono); font-weight: 600; font-size: 13px; }
  .bar { height: 6px; border-radius: 999px; background: var(--track); overflow: hidden; margin: 12px 0 8px; position: relative; }
  .bar b { display: block; height: 100%; width: 0; border-radius: inherit; background: var(--good); transition: width .35s ease; }
  .bar.warn b { background: var(--warn); } .bar.bad b { background: var(--danger); }
  .bar.unknown b { width: 30% !important; background: var(--muted); opacity: .45; animation: slide 1.6s ease-in-out infinite; }
  @keyframes slide { from { transform: translateX(-100%); } to { transform: translateX(340%); } }
  .meta { display: flex; align-items: center; gap: 8px; color: var(--muted); font-size: 11.5px; min-width: 0; }
  .meta .model { margin-left: auto; overflow: hidden; text-overflow: ellipsis; white-space: nowrap; }
  .line { margin-top: 6px; font-size: 11.5px; color: var(--muted); }
  .line:empty { display: none; }
  .line.warn { color: var(--warn-text); }

  .approx { display: inline-grid; place-items: center; min-width: 16px; height: 16px; padding: 0 4px; border-radius: 4px;
    border: 1px solid var(--border); color: var(--muted); font-size: 10.5px; font-weight: 600; cursor: help; margin-left: 4px; }

  .stats { display: grid; grid-template-columns: repeat(3, 1fr); border-top: 1px solid var(--border); border-bottom: 1px solid var(--border); }
  .stat { padding: 8px 16px; min-width: 0; }
  .stat + .stat { border-left: 1px solid var(--border); }
  .stat .k { color: var(--muted); font-size: 10.5px; overflow: hidden; text-overflow: ellipsis; white-space: nowrap; }
  .stat .v { font-family: var(--mono); font-weight: 600; font-size: 13px; }

  .sec { border-bottom: 1px solid var(--border); }
  .sec-h { display: flex; align-items: center; width: 100%; padding: 10px 16px; font-size: 10.5px; font-weight: 700;
    letter-spacing: .08em; text-transform: uppercase; color: var(--muted); }
  .sec-h:hover { color: var(--text); background: var(--hover); }
  .sec-h svg { margin-left: auto; transition: transform .15s ease; }
  .sec-h[aria-expanded="true"] svg { transform: rotate(180deg); }
  .sec-b { padding: 0 16px 12px; }
  .sec-b[hidden] { display: none; }

  .row { display: flex; justify-content: space-between; align-items: baseline; gap: 12px; padding: 3px 0; }
  .row .k { color: var(--muted); white-space: nowrap; min-width: 0; overflow: hidden; text-overflow: ellipsis; }
  .row .v { text-align: right; min-width: 0; overflow-wrap: anywhere; font-weight: 500; }
  .divider { border-top: 1px dashed var(--border); margin: 6px 0; }

  .stack { display: flex; height: 10px; border-radius: 999px; overflow: hidden; background: var(--track); gap: 2px; margin: 4px 0 10px; }
  .stack i { display: block; min-width: 3px; }
  .leg { display: flex; align-items: center; gap: 8px; padding: 4px 6px; margin: 0 -6px; border-radius: 6px; width: calc(100% + 12px); }
  .leg:hover { background: var(--hover); }
  .leg .sw { width: 8px; height: 8px; border-radius: 2px; flex: none; }
  .leg .sw.off { background: transparent !important; border: 1px solid var(--muted); }
  .leg .l { flex: 1; min-width: 0; overflow: hidden; text-overflow: ellipsis; white-space: nowrap; }
  .leg .t { font-family: var(--mono); color: var(--muted); }
  pre { margin: 4px 0 8px; padding: 8px; max-height: 180px; overflow: auto; background: var(--bg); border: 1px solid var(--border);
    border-radius: 8px; font: 11px/1.5 var(--mono); white-space: pre-wrap; overflow-wrap: anywhere; scrollbar-width: thin; }
  pre[hidden] { display: none; }

  .evidence { list-style: none; display: flex; flex-direction: column; gap: 4px; margin-top: 8px; font-size: 11.5px; }
  .evidence li { display: flex; gap: 6px; }
  .evidence .y { color: var(--good); } .evidence .n { color: var(--warn-text); }
  .fine { color: var(--muted); font-size: 11px; margin-top: 8px; }

  .foot { display: flex; align-items: center; gap: 4px; padding: 6px 8px 6px 16px; border-top: 1px solid var(--border); }
  .foot .conf { flex: 1; display: flex; align-items: center; gap: 6px; color: var(--muted); font-size: 11.5px; }

  .toast { position: absolute; left: 50%; bottom: 48px; transform: translateX(-50%); padding: 6px 12px; border-radius: 8px;
    background: var(--text); color: var(--surface); font-size: 11.5px; font-weight: 600; pointer-events: none; opacity: 0; transition: opacity .15s ease; }
  .toast.show { opacity: 1; }
  .spark { display: block; width: 100%; height: 40px; }
  .spark polyline { fill: none; stroke: var(--accent); stroke-width: 1.5; vector-effect: non-scaling-stroke; stroke-linejoin: round; }

  /* Tabs (header) */
  .tabs { flex: 1; min-width: 0; display: flex; gap: 2px; margin-left: -8px; }
  .tab { padding: 4px 8px; border-radius: 6px; font-weight: 600; font-size: 12px; color: var(--muted); white-space: nowrap; }
  .tab:hover, .tab[aria-selected="true"] { background: var(--hover); color: var(--text); }

  /* Capsules */
  .caps { padding: 12px 16px 16px; display: flex; flex-direction: column; gap: 10px; }
  .caps > * { flex-shrink: 0; }
  .caps .fine { margin-top: 0; }
  .btns { display: flex; gap: 6px; flex-wrap: wrap; }
  .btn { display: inline-flex; align-items: center; justify-content: center; height: 26px; padding: 0 10px; border-radius: 7px;
    border: 1px solid var(--border); font-weight: 600; font-size: 11.5px; white-space: nowrap; }
  .btn:hover { background: var(--hover); }
  .btn.primary { width: 100%; height: 34px; font-size: 12.5px; background: var(--accent); border-color: var(--accent); color: var(--on-accent); }
  .btn.primary:hover { filter: brightness(1.08); }
  .btn.danger { color: var(--danger); }
  .field { display: block; width: 100%; padding: 6px 8px; border-radius: 8px; border: 1px solid var(--border); background: var(--bg);
    color: var(--text); font: inherit; outline: none; }
  .field:focus { border-color: var(--accent); }
  textarea.field { min-height: 220px; resize: vertical; font: 11px/1.5 var(--mono); scrollbar-width: thin; }
  .card { padding: 10px 12px; border: 1px solid var(--border); border-radius: 10px; display: flex; flex-direction: column; gap: 6px; }
  .card.wait { border-style: dashed; border-color: var(--accent); }
  .card.warn { border-color: var(--warn); }
  .card.warn .t { color: var(--warn-text); }
  .card .m.bad { color: var(--danger); }
  .hero .card { margin-top: 10px; }

  /* Library */
  .two { display: flex; gap: 6px; }
  .two .field { flex: 1; min-width: 0; }
  .two select.field { flex: 0 1 auto; max-width: 120px; }
  .card .th { display: flex; align-items: center; gap: 8px; }
  .card .th .t { flex: 1; min-width: 0; }
  .card input[type=checkbox] { width: 14px; height: 14px; flex: none; accent-color: var(--accent); cursor: pointer; }
  .card.on { border-color: var(--accent); }
  .pin { flex: none; width: 24px; height: 24px; display: grid; place-items: center; border-radius: 6px; opacity: .35; filter: grayscale(1); }
  .pin:hover { opacity: .8; background: var(--hover); }
  .pin.on { opacity: 1; filter: none; }
  .tags { display: flex; flex-wrap: wrap; gap: 4px; }
  .chip { font-size: 11px; color: var(--accent); padding: 0 4px; border-radius: 4px; }
  .chip:hover { background: var(--hover); }
  .pick { position: sticky; bottom: 0; z-index: 1; background: var(--surface); border-color: var(--accent); box-shadow: 0 -6px 16px rgba(0, 0, 0, .18); }
  .card .t { font-weight: 600; overflow-wrap: anywhere; }
  .card .m { color: var(--muted); font-size: 11px; }
  .caps-h { font-size: 10.5px; font-weight: 700; letter-spacing: .08em; text-transform: uppercase; color: var(--muted); margin-top: 4px; }

  /* Side panel page */
  .panelpage {
    --sp-radius: 10px;
    --sp-pad: 12px;
    --sp-fs-hero: 22px;
    --sp-fs-body: 13px;
    --sp-fs-label: 11px;
    display: flex; flex-direction: column; height: 100vh; width: 100%; max-width: 100%;
    overflow: hidden; background: var(--bg);
  }
  .panelpage > .sp-header {
    display: flex; align-items: center; justify-content: space-between; gap: 8px;
    padding: 10px var(--sp-pad); background: var(--surface); border-bottom: 1px solid var(--border);
    flex: none; min-width: 0;
  }
  .panelpage > .tabs,
  .panelpage > .sp-tab-nav {
    flex: none; margin: 0; padding: 6px var(--sp-pad) 0; gap: 4px;
    background: var(--bg); border-bottom: 1px solid var(--border);
    display: flex; align-items: center;
  }
  .panelpage > .tabs.sub { padding: 4px var(--sp-pad) 0; }
  .panelpage > .tabs .tab {
    padding: 6px 10px 8px; border-radius: 6px 6px 0 0;
    font-size: var(--sp-fs-body); font-weight: 600; color: var(--muted);
    border-bottom: 2px solid transparent; margin-bottom: -1px;
    transition: color 150ms ease, border-color 150ms ease, background 150ms ease;
  }
  .panelpage > .tabs .tab:hover { background: var(--hover); color: var(--text); }
  .panelpage > .tabs .tab[aria-selected="true"] {
    background: transparent; color: var(--text); border-bottom-color: var(--accent);
  }
  .panelpage > .body { flex: 1; min-height: 0; overflow-y: auto; overflow-x: hidden; }
  .panelpage > .foot {
    flex: none; padding: 8px var(--sp-pad); border-top: 1px solid var(--border);
    background: var(--surface); display: flex; align-items: center; gap: 6px;
  }
  .panelpage > .empty { margin: 24px var(--sp-pad); text-align: center; color: var(--muted); font-size: var(--sp-fs-body); }
  .settings { padding: 4px 16px 16px; }
  .settings .group { border: 0; margin-top: 12px; }
  .settings legend { margin-bottom: 4px; font-size: 10.5px; font-weight: 700; letter-spacing: .08em; text-transform: uppercase; color: var(--muted); }
  .settings .row { justify-content: flex-start; align-items: center; gap: 8px; cursor: pointer; }
  .settings input { flex: none; accent-color: var(--accent); }

  /* Glance Strip & Detail Drawer */
  .glance-container {
    display: flex; flex-direction: column; width: 100%; max-width: 100%;
    margin: 0; padding-bottom: 6px; box-sizing: border-box; position: relative; z-index: 25;
    background: var(--acm-composer-bg, var(--bg));
  }
  .glance-container::before {
    content: ""; position: absolute; left: 0; right: 0; bottom: 100%; height: 16px;
    background: linear-gradient(to top, var(--acm-composer-bg, var(--bg)), transparent);
    pointer-events: none;
  }

  .detail-drawer {
    width: 100%; background: var(--surface); border: 1px solid var(--border); border-radius: 10px;
    padding: 12px 14px; margin-bottom: 6px; box-sizing: border-box;
    display: flex; flex-direction: column; gap: 8px;
  }
  .detail-drawer[hidden] { display: none; }
  .drawer-header { display: flex; align-items: center; justify-content: space-between; gap: 8px; }
  .drawer-title { font-family: var(--mono); font-size: 13px; font-weight: 600; color: var(--text); }
  .model-caption { font-size: 11px; color: var(--muted); margin-left: 6px; }
  .drawer-gear { opacity: .7; } .drawer-gear:hover { opacity: 1; }

  /* Stacked Bar */
  .stack-bar { display: flex; height: 8px; border-radius: 999px; overflow: hidden; background: var(--track); width: 100%; margin: 4px 0 2px; }
  .stack-bar .seg { display: block; height: 100%; transition: width .3s ease; }
  .stack-bar .seg-user { background: var(--s2); }
  .stack-bar .seg-asst { background: var(--s1); }
  .stack-bar .seg-sys { background: var(--s3); }

  .drawer-legend { display: flex; align-items: center; gap: 6px; font-size: 11px; color: var(--muted); flex-wrap: wrap; margin-top: 2px; }
  .drawer-legend .sep { opacity: .4; }
  .drawer-legend span[data-tip] { cursor: help; border-bottom: 1px dotted var(--muted); }

  .drawer-row { display: flex; justify-content: space-between; align-items: baseline; font-size: 12px; padding: 2px 0; }
  .drawer-row .k { color: var(--muted); }
  .drawer-row .v { color: var(--text); font-weight: 500; font-family: var(--mono); }
  .biggest-row { border-top: 1px solid var(--border); padding-top: 6px; margin-top: 2px; }

  .drawer-usage { border-top: 1px solid var(--border); padding-top: 6px; margin-top: 2px; display: flex; flex-direction: column; gap: 4px; }
  .usage-row { font-size: 12px; color: var(--text); }

  .dev-view { border-top: 1px dashed var(--border); margin-top: 8px; padding-top: 8px; display: flex; flex-direction: column; gap: 6px; }
  .dev-view[hidden] { display: none; }
  .sec-title { font-size: 10.5px; font-weight: 700; letter-spacing: .08em; text-transform: uppercase; color: var(--muted); margin-bottom: 4px; }

  /* Compact single-row usage monitor (Claude & Gemini) */
  .strip-claude .strip-box,
  .strip-gemini .strip-box {
    min-height: 28px; padding: 4px 10px; gap: 6px; border-radius: 0;
  }
  .strip-claude .strip-main-row,
  .strip-gemini .strip-main-row { gap: 10px; }
  .strip-claude .strip-top,
  .strip-gemini .strip-top { gap: 10px; flex-wrap: nowrap; }
  .strip-claude .strip-rows,
  .strip-gemini .strip-rows { gap: 10px; flex-wrap: nowrap; }
  .strip-claude .strip-weekly-wrap,
  .strip-gemini .strip-weekly-wrap {
    margin-left: 0; padding-left: 10px; border-left: 1px solid var(--border);
  }
  .strip-claude .strip-bottom-right,
  .strip-gemini .strip-bottom-right {
    gap: 6px; padding-left: 10px; border-left: 1px solid var(--border); flex: none;
  }
  .strip-claude .u-row,
  .strip-gemini .u-row { gap: 6px; font-size: 11px; }
  .strip-claude .u-label,
  .strip-gemini .u-label { font-size: 10.5px; color: var(--muted); font-weight: 500; }
  .strip-claude .u-bar-track,
  .strip-gemini .u-bar-track { width: 46px; height: 4px; }
  .strip-claude .u-pct,
  .strip-gemini .u-pct { font-size: 11px; font-weight: 600; color: var(--text); }
  .strip-claude .u-pct.ok,
  .strip-gemini .u-pct.ok { color: var(--text); }
  .strip-claude .u-pct.warn,
  .strip-gemini .u-pct.warn { color: var(--warn-text); }
  .strip-claude .u-pct.danger,
  .strip-gemini .u-pct.danger { color: var(--danger); }
  .strip-claude .u-pct.neutral,
  .strip-gemini .u-pct.neutral { color: var(--muted); }
  .strip-claude .u-time-hr,
  .strip-gemini .u-time-hr { color: var(--text); font-weight: 600; }
  .strip-claude .u-time-min,
  .strip-gemini .u-time-min { color: var(--muted); font-weight: 400; }
  .strip-claude .u-time-clock,
  .strip-gemini .u-time-clock { color: var(--muted); font-size: 10.5px; }
  .strip-claude .ctx-msgs,
  .strip-gemini .ctx-msgs { font-size: 10.5px; color: var(--text); font-weight: 500; }
  .strip-claude .ctx-pct,
  .strip-gemini .ctx-pct { font-size: 11px; font-weight: 600; color: var(--text); }

  /* Strip Box (Usage Panel) - Opaque native platform background, flush with composer */
  .strip-box {
    display: flex; flex-direction: row; align-items: center; justify-content: space-between;
    width: 100%; min-height: 28px; padding: 4px 10px;
    background: var(--acm-composer-bg, var(--bg));
    border: none;
    border-top: 1px solid var(--border);
    border-radius: 0;
    box-shadow: none;
    user-select: none; box-sizing: border-box; color: var(--acm-composer-text, var(--text));
    gap: 10px; position: relative; z-index: 30;
  }
  .strip-weekly-wrap {
    display: inline-flex; align-items: center; gap: 8px; margin-left: 12px;
  }
  .strip-main-row {
    display: flex; flex-direction: row; align-items: center; justify-content: space-between;
    gap: 16px; width: 100%;
  }

  /* Two separate items (Session & Weekly) with clear spacing, never merged into one line */
  .strip-top {
    display: flex; align-items: center; gap: 16px; flex: 1; min-width: 0; flex-wrap: wrap;
  }
  .strip-rows {
    display: flex; align-items: center; gap: 16px; min-width: 0; flex-wrap: wrap;
  }
  .strip-sep {
    color: var(--border); font-size: 11px; opacity: 0.6; margin: 0 4px; user-select: none;
  }
  .strip-divider { display: none; }

  /* Breakdown row below Session & Weekly */
  .strip-breakdown-row {
    display: flex; align-items: center; gap: 16px; flex-wrap: wrap;
    font-size: 11px; color: var(--muted);
  }
  .strip-breakdown-item {
    display: inline-flex; align-items: center; gap: 6px; position: relative; cursor: default;
  }
  .strip-dot {
    width: 7px; height: 7px; border-radius: 50%; flex: none;
  }
  .strip-dot.seg-user { background: var(--s1); }
  .strip-dot.seg-asst { background: var(--s2); }
  .strip-dot.seg-sys { background: var(--s3); }
  .strip-fresh-note {
    font-size: 11.5px; color: var(--muted); line-height: 1.4;
    width: 100%; text-align: center; white-space: nowrap;
  }

  /* Bottom row / right elements */
  .strip-bottom {
    display: flex; align-items: center; gap: 8px; flex: none; position: relative;
  }
  .strip-bottom-left {
    display: flex; align-items: center; gap: 8px; position: relative;
  }
  .strip-bottom-right {
    display: flex; align-items: center; gap: 8px; position: relative;
  }
  .ctx-model {
    font-size: 11px; color: var(--muted); font-weight: 500; margin-right: 2px; white-space: nowrap;
  }

  /* Three-dot menu */
  .ext-menu-wrap { position: relative; display: inline-flex; align-items: center; }
  .ext-menu-trigger {
    width: 24px; height: 24px; border-radius: 6px; display: grid; place-items: center;
    color: var(--muted); font-size: 14px; line-height: 1;
  }
  .ext-menu-trigger:hover, .ext-menu-trigger[aria-expanded="true"] {
    background: var(--hover); color: var(--text);
  }
  .ext-menu {
    position: absolute; bottom: calc(100% + 8px); right: 0; min-width: 176px;
    background: var(--surface); border: 1px solid var(--border); border-radius: 8px;
    padding: 4px; box-shadow: var(--shadow); z-index: 2147483100;
  }
  .ext-menu.flip-below {
    bottom: auto;
    top: calc(100% + 8px);
  }
  .ext-menu-item {
    display: flex; align-items: center; gap: 8px; width: 100%; padding: 6px 8px;
    border-radius: 6px; font-size: 12px; color: var(--text); text-align: left;
  }
  .ext-menu-item:hover, .ext-menu-item:focus-visible { background: var(--hover); }
  .ext-menu-sep { height: 1px; background: var(--border); margin: 4px 0; }
  .ext-menu-item.destructive { color: var(--danger); }

  /* Progress bars: flat solid colors, 200ms ease transitions, no looping animations */
  .u-row { display: inline-flex; align-items: center; gap: 8px; font-size: 11.5px; white-space: nowrap; position: relative; }
  .u-label {
    font-weight: 600; font-size: 11px; color: var(--acm-composer-text, var(--text)); flex: none;
  }
  .u-bar-track {
    width: 68px; height: 6px; border-radius: 3px; background: var(--track);
    overflow: hidden; flex: none;
  }
  .u-bar-fill {
    height: 100%; border-radius: 3px;
    transition: width 200ms ease, background-color 200ms ease;
  }
  .u-bar-fill.solid-ok,
  .u-bar-fill.galaxy-ok { background: var(--good); }
  .u-bar-fill.solid-warn,
  .u-bar-fill.galaxy-warn { background: var(--warn); }
  .u-bar-fill.solid-danger,
  .u-bar-fill.galaxy-danger { background: var(--danger); }
  .u-bar-fill.hatched-ok { background: var(--good); opacity: 0.75; }
  .u-bar-fill.hatched-warn { background: var(--warn); opacity: 0.75; }
  .u-bar-fill.hatched-danger { background: var(--danger); opacity: 0.75; }
  .u-bar-fill.neutral { background: var(--muted); opacity: .4; }
  .u-pct { font-weight: 600; font-size: 11.5px; font-variant-numeric: tabular-nums; transition: color 200ms ease; }
  .u-pct.ok { color: var(--good); }
  .u-pct.warn { color: var(--warn-text); }
  .u-pct.danger { color: var(--danger); }
  .u-pct.neutral { color: var(--muted); }
  .u-reset { color: var(--acm-composer-text, var(--text)); opacity: 0.8; font-size: 11px; white-space: nowrap; font-variant-numeric: tabular-nums; }
  .u-exact { color: var(--acm-composer-text, var(--text)); opacity: 0.8; font-size: 11px; margin-left: 2px; }
  .u-note { color: var(--acm-composer-text, var(--text)); opacity: 0.8; font-size: 11px; }

  /* Context circle and msgs left */
  .ctx-msgs { font-family: var(--mono); font-size: 11px; color: var(--acm-composer-text, var(--text)); opacity: 0.85; font-weight: 500; white-space: nowrap; }
  .ctx-row { display: flex; align-items: center; gap: 6px; color: var(--text); }
  .ctx-ring-wrap { display: inline-flex; align-items: center; gap: 5px; cursor: pointer; }
  .ctx-ring-btn { display: inline-flex; align-items: center; cursor: pointer; border-radius: 50%; padding: 0; }
  .ctx-ring-btn:focus-visible { outline: 2px solid var(--accent); outline-offset: 2px; }
  .ctx-ring-svg { width: 18px; height: 18px; transform: rotate(-90deg); flex: none; }
  .ctx-ring-track { fill: none; stroke: var(--track); stroke-width: 2.5; }
  .ctx-ring-arc { fill: none; stroke-width: 2.5; stroke-linecap: round; transition: stroke-dashoffset .35s ease; }
  .ctx-ring-arc.ok { stroke: var(--good); }
  .ctx-ring-arc.warn { stroke: var(--warn); }
  .ctx-ring-arc.danger { stroke: var(--danger); }
  .ctx-ring-arc.hatched { stroke-opacity: 0.85; }
  .ctx-pct { font-family: var(--mono); font-weight: 600; font-size: 11.5px; }
  .ctx-pct.ok { color: var(--good); }
  .ctx-pct.warn { color: var(--warn-text); }
  .ctx-pct.danger { color: var(--danger); }
  .ctx-pct.neutral { color: var(--text); }

  .new-chat-suggestion { color: var(--warn-text); font-size: 11.5px; padding: 4px 0; border-top: 1px solid var(--border); margin-top: 2px; }
  .sparkline-row { display: flex; justify-content: space-between; align-items: center; border-top: 1px solid var(--border); padding-top: 4px; margin-top: 2px; }
  .drawer-sparkline { width: 120px; height: 24px; stroke: var(--accent); stroke-width: 1.5; fill: none; stroke-linecap: round; }
  .draft-estimate { display: inline-flex; align-items: center; font-size: 11px; color: var(--muted); padding: 2px 8px; border-radius: 4px; background: var(--surface); border: 1px solid var(--border); margin-bottom: 4px; width: fit-content; }
  .visible-only-badge { font-size: 10px; color: var(--muted); margin-left: 4px; font-weight: normal; }

  /* Context Monitor popover (Level 2) */
  .acm-popover {
    position: absolute;
    bottom: calc(100% + 8px);
    right: 0;
    width: min(336px, calc(100vw - 24px));
    max-height: min(460px, calc(100vh - 96px));
    overflow-y: auto;
    background: var(--surface);
    border: 1px solid var(--border);
    border-radius: 10px;
    padding: 12px;
    z-index: 2147483100;
    color: var(--text);
    font-size: 11.5px;
    box-sizing: border-box;
    pointer-events: auto;
    box-shadow: var(--shadow);
  }
  .acm-popover.flip-below {
    bottom: auto;
    top: calc(100% + 8px);
  }
  .ctx-mini-bar {
    width: 24px; height: 3px; border-radius: 999px; background: var(--track);
    overflow: hidden; flex: none; margin-left: 4px;
  }
  .ctx-mini-fill { display: block; height: 100%; width: 0%; border-radius: inherit; background: var(--good); transition: width 150ms ease; }
  .ctx-mini-fill.warn { background: var(--warn); }
  .ctx-mini-fill.danger { background: var(--danger); }
  .ctx-mini-fill.neutral { background: var(--muted); opacity: 0.5; }

  .cm-head { display: flex; align-items: center; justify-content: space-between; gap: 8px; margin-bottom: 10px; }
  .cm-title-wrap { display: flex; align-items: center; gap: 6px; min-width: 0; }
  .cm-title { font-weight: 700; font-size: 12px; color: var(--text); }
  .cm-badge {
    font-size: 10px; font-weight: 600; padding: 1px 6px; border-radius: 999px;
    border: 1px solid var(--border); color: var(--muted); white-space: nowrap;
  }
  .cm-badge.ok { color: var(--good); border-color: rgba(34, 197, 94, 0.35); }
  .cm-badge.warn { color: var(--warn-text); border-color: rgba(245, 158, 11, 0.4); }
  .cm-badge.danger { color: var(--danger); border-color: rgba(239, 68, 68, 0.45); }
  .cm-head-actions { display: inline-flex; align-items: center; gap: 4px; flex: none; }
  .cm-action-btn {
    padding: 2px 7px; border-radius: 5px; font-size: 10.5px; font-weight: 600;
    color: var(--muted); border: 1px solid var(--border); background: transparent;
  }
  .cm-action-btn:hover { color: var(--text); background: var(--hover); }
  .cm-close-btn { width: 22px; height: 22px; display: grid; place-items: center; border-radius: 5px; color: var(--muted); }
  .cm-close-btn:hover { color: var(--text); background: var(--hover); }

  .cm-overview {
    background: var(--bg); border: 1px solid var(--border); border-radius: 8px;
    padding: 10px; margin-bottom: 10px;
  }
  .cm-hero-row { display: flex; align-items: baseline; justify-content: space-between; gap: 8px; margin-bottom: 8px; }
  .cm-pct-big { font-size: 22px; font-weight: 700; font-variant-numeric: tabular-nums; line-height: 1; }
  .cm-pct-big.ok { color: var(--good); }
  .cm-pct-big.warn { color: var(--warn-text); }
  .cm-pct-big.danger { color: var(--danger); }
  .cm-pct-big.neutral { color: var(--muted); }
  .cm-stats-grid { display: grid; grid-template-columns: repeat(3, 1fr); gap: 6px; margin-bottom: 8px; }
  .cm-stat { display: flex; flex-direction: column; gap: 1px; }
  .cm-stat-label { font-size: 10px; color: var(--muted); }
  .cm-stat-val { font-size: 11px; font-weight: 600; color: var(--text); font-variant-numeric: tabular-nums; }
  .cm-seg-bar { display: flex; height: 7px; border-radius: 999px; overflow: hidden; background: var(--track); gap: 1px; }
  .cm-seg { height: 100%; min-width: 2px; transition: width 150ms ease; }
  .cm-seg-avail { height: 100%; background: var(--track); flex: 1; }

  .cm-cat-list { display: flex; flex-direction: column; gap: 4px; margin-bottom: 10px; }
  .cm-cat-item { border: 1px solid var(--border); border-radius: 7px; overflow: hidden; }
  .cm-cat-btn {
    width: 100%; display: flex; align-items: center; justify-content: space-between; gap: 8px;
    padding: 6px 8px; text-align: left; color: var(--text); font-size: 11px;
  }
  .cm-cat-btn:hover { background: var(--hover); }
  .cm-cat-left { display: inline-flex; align-items: center; gap: 6px; min-width: 0; }
  .cm-cat-dot { width: 8px; height: 8px; border-radius: 50%; flex: none; }
  .cm-cat-name { font-weight: 600; color: var(--text); }
  .cm-cat-right { display: inline-flex; align-items: center; gap: 8px; font-variant-numeric: tabular-nums; flex: none; }
  .cm-cat-tok { color: var(--muted); font-size: 10.5px; }
  .cm-cat-pct { font-weight: 600; color: var(--text); min-width: 28px; text-align: right; }
  .cm-cat-chev { color: var(--muted); font-size: 10px; }
  .cm-cat-detail { padding: 6px 8px 8px 22px; font-size: 10.5px; color: var(--muted); line-height: 1.4; border-top: 1px solid var(--border); }
  .cm-cat-meta { margin-top: 4px; color: var(--text); font-size: 10.5px; font-variant-numeric: tabular-nums; }

  .cm-rem-card {
    display: flex; align-items: center; justify-content: space-between; gap: 8px;
    padding: 7px 9px; border-radius: 7px; border: 1px solid var(--border); background: var(--bg);
    font-size: 11px;
  }
  .cm-rem-label { color: var(--muted); }
  .cm-rem-val { font-weight: 600; color: var(--text); font-variant-numeric: tabular-nums; }
  .cm-warn-banner {
    margin-top: 8px; padding: 7px 9px; border-radius: 7px; font-size: 11px; line-height: 1.35;
    border: 1px solid var(--border);
  }
  .cm-warn-banner.warn { color: var(--warn-text); border-color: rgba(245, 158, 11, 0.4); background: rgba(245, 158, 11, 0.08); }
  .cm-warn-banner.danger { color: var(--danger); border-color: rgba(239, 68, 68, 0.45); background: rgba(239, 68, 68, 0.08); }
  .cm-warn-banner.neutral { color: var(--muted); background: var(--bg); }
  .drawer-quotas { margin-top: 6px; padding-top: 6px; border-top: 1px solid var(--border); display: flex; flex-wrap: wrap; gap: 10px; font-size: 11px; color: var(--muted); }
  .drawer-history-empty { font-size: 11px; color: var(--muted); }
  .acm-popover-title {
    font-weight: 700;
    font-size: 11.5px;
    margin-bottom: 6px;
    color: var(--text);
  }
  .acm-popover-row {
    display: flex;
    justify-content: space-between;
    align-items: center;
    gap: 6px;
    padding: 2.5px 0;
  }
  .acm-popover-label { color: var(--muted); }
  .acm-popover-val { font-family: var(--mono); font-weight: 600; text-align: right; }
  .acm-popover-divider {
    height: 1px;
    background: var(--border);
    margin: 6px 0;
    opacity: 0.6;
  }
  .acm-popover-total .acm-popover-label { font-weight: 600; color: var(--text); }
  .acm-popover-total .acm-popover-val { font-weight: 700; color: var(--text); }

  /* ChatGPT Limit button and mini box */
  .acm-limit-btn {
    display: inline-flex;
    align-items: center;
    justify-content: center;
    padding: 1.5px 7px;
    border-radius: 4px;
    border: 1px solid var(--border);
    background: var(--track);
    color: var(--text);
    font-size: 10.5px;
    font-weight: 600;
    cursor: pointer;
    transition: background 0.15s, border-color 0.15s;
  }
  .acm-limit-btn:hover {
    background: var(--surface-hover);
    border-color: var(--border-hover);
  }
  .acm-limit-btn:focus-visible {
    outline: 2px solid var(--accent);
    outline-offset: 1px;
  }
  .acm-limit-box {
    position: absolute;
    bottom: calc(100% + 8px);
    left: 0;
    min-width: 200px;
    max-width: 280px;
    background: var(--surface);
    border: 1px solid var(--border);
    border-radius: 8px;
    padding: 10px 12px;
    z-index: 2147483100;
    color: var(--text);
    font-size: 11.5px;
    box-sizing: border-box;
    pointer-events: auto;
  }
  .acm-limit-box.flip-below {
    bottom: auto;
    top: calc(100% + 8px);
  }

  /* Side Panel Shell, Header, Hero Ring, Breakdown, Consumers, States */
  .sp-header {
    display: flex; align-items: center; justify-content: space-between;
    padding: 10px 12px; border-bottom: 1px solid var(--border); gap: 8px;
    background: var(--surface); min-width: 0;
  }
  .sp-header-left { display: flex; align-items: center; gap: 6px; min-width: 0; flex: 1; overflow: hidden; }
  .sp-header-title { font-size: var(--sp-fs-body, 13px); font-weight: 600; color: var(--text); }
  .sp-header-actions { display: flex; align-items: center; gap: 4px; flex: none; }
  .sp-header-actions .ib[aria-pressed="true"],
  .sp-header-actions .ib.active {
    background: var(--hover); color: var(--text); border: 1px solid var(--border);
  }
  .sp-model-chip {
    display: inline-flex; align-items: center; max-width: 100%;
    padding: 2px 8px; border-radius: 999px;
    background: var(--bg); border: 1px solid var(--border);
    font-size: var(--sp-fs-label, 11px); font-weight: 600; color: var(--text);
    white-space: nowrap; overflow: hidden; text-overflow: ellipsis; min-width: 0;
  }
  .sp-plan-badge {
    display: inline-flex; align-items: center; flex: none;
    padding: 2px 7px; border-radius: 999px;
    background: var(--bg); border: 1px solid var(--border);
    font-size: var(--sp-fs-label, 11px); font-weight: 600; color: var(--muted);
    white-space: nowrap;
  }

  .sp-ring-view {
    display: flex; flex-direction: column; align-items: center; justify-content: center;
    padding: 32px 16px; gap: 16px; text-align: center;
  }
  .sp-ring-btn {
    position: relative; width: 144px; height: 144px; border-radius: 50%;
    display: grid; place-items: center; cursor: pointer;
  }
  .sp-ring-btn:hover { background: var(--hover); }
  .sp-ring-wrap {
    position: relative; width: 140px; height: 140px; flex: none; margin: 0 auto;
    display: grid; place-items: center;
  }
  .sp-ring-svg { width: 140px; height: 140px; transform: rotate(-90deg); display: block; }
  .sp-ring-track { fill: none; stroke: var(--track); stroke-width: 10; }
  .sp-ring-arc {
    fill: none; stroke-width: 10; stroke-linecap: round;
    transition: stroke-dashoffset 200ms ease-out, stroke 200ms ease-out;
  }
  .sp-ring-arc.ok { stroke: var(--good); }
  .sp-ring-arc.warn { stroke: var(--warn); }
  .sp-ring-arc.danger { stroke: var(--danger); }
  .sp-ring-arc.muted { stroke: var(--muted); opacity: 0.55; }
  .sp-ring-center {
    position: absolute; inset: 0; display: flex; flex-direction: column;
    align-items: center; justify-content: center; text-align: center;
    padding: 14px; pointer-events: none;
    color: var(--text); font-variant-numeric: tabular-nums;
  }
  .sp-hero-status { display: flex; align-items: center; justify-content: center; }
  .sp-status-word {
    display: inline-flex; align-items: center;
    font-size: var(--sp-fs-body, 13px); font-weight: 600; color: var(--text);
  }
  .sp-status-word.ok { color: var(--good); }
  .sp-status-word.warn { color: var(--warn-text); }
  .sp-status-word.danger { color: var(--danger); }
  .sp-status-word.muted { color: var(--muted); }
  .sp-forecast {
    display: flex; align-items: center; justify-content: space-between; gap: 8px; flex-wrap: wrap;
    font-size: var(--sp-fs-body, 13px); color: var(--text); line-height: 1.4;
  }
  .sp-forecast-text { font-size: var(--sp-fs-body, 13px); color: var(--text); min-width: 0; }
  .sp-tag {
    display: inline-flex; align-items: center; flex: none;
    padding: 1px 6px; border-radius: 4px;
    border: 1px solid var(--border); background: var(--bg); color: var(--muted);
    font-size: var(--sp-fs-label, 11px); font-weight: 600; letter-spacing: 0.03em;
    white-space: nowrap;
  }

  .sp-ring-primary {
    font-size: var(--sp-fs-hero, 22px); font-weight: 700; line-height: 1.1;
    color: var(--text); font-variant-numeric: tabular-nums;
  }
  .sp-ring-secondary {
    font-size: var(--sp-fs-label, 11px); font-weight: 500; line-height: 1.2;
    color: var(--muted); margin-top: 4px;
  }
  .sp-breakdown-hero { display: flex; align-items: baseline; gap: 12px; margin-bottom: 8px; }
  .sp-breakdown-pct { font-size: var(--sp-fs-hero, 22px); font-weight: 600; color: var(--text); font-variant-numeric: tabular-nums; }
  .sp-breakdown-left { font-size: var(--sp-fs-body, 13px); color: var(--muted); }
  .sp-breakdown-list { display: flex; flex-direction: column; gap: 8px; margin: 12px 0; }
  .sp-breakdown-item { display: flex; align-items: center; justify-content: space-between; font-size: var(--sp-fs-body, 13px); gap: 8px; }
  .sp-breakdown-name { display: inline-flex; align-items: center; gap: 8px; color: var(--text); }
  .sp-breakdown-val { color: var(--muted); font-variant-numeric: tabular-nums; }
  .sp-footer-updated { font-size: var(--sp-fs-label, 11px); color: var(--muted); padding: 8px 12px; border-top: 1px solid var(--border); }

  /* Side Panel Card Dashboard Layout */
  .sp-cards { display: flex; flex-direction: column; gap: 10px; padding: var(--sp-pad, 12px); }
  .sp-card {
    background: var(--surface); border: 1px solid var(--border); border-radius: var(--sp-radius, 10px);
    padding: var(--sp-pad, 12px); display: flex; flex-direction: column; gap: 10px; min-width: 0;
  }
  .sp-card-head { display: flex; align-items: center; justify-content: space-between; gap: 8px; min-width: 0; }
  .sp-card-label { font-size: var(--sp-fs-label, 11px); font-weight: 600; color: var(--muted); }
  .sp-card-sub { font-size: var(--sp-fs-label, 11px); color: var(--muted); font-variant-numeric: tabular-nums; }
  .sp-hero-row { display: flex; align-items: center; justify-content: space-between; gap: 12px; min-width: 0; }
  .sp-hero-left {
    font-size: var(--sp-fs-hero, 22px); font-weight: 700; color: var(--text);
    letter-spacing: -0.02em; font-variant-numeric: tabular-nums; line-height: 1.15; min-width: 0;
  }
  .sp-pct-pill {
    font-size: var(--sp-fs-label, 11px); font-weight: 600; padding: 2px 8px; border-radius: 6px;
    font-variant-numeric: tabular-nums; white-space: nowrap;
    background: var(--bg); color: var(--good); border: 1px solid var(--border);
  }
  .sp-pct-pill.ok { color: var(--good); border-color: var(--good); }
  .sp-pct-pill.warn { color: var(--warn-text); border-color: var(--warn); }
  .sp-pct-pill.danger { color: var(--danger); border-color: var(--danger); }
  .sp-pct-pill.muted { color: var(--muted); border-color: var(--border); }
  .sp-chart-box {
    background: var(--bg); border: 1px solid var(--border); border-radius: 8px;
    padding: 8px 10px; min-height: 56px; display: flex; flex-direction: column; justify-content: center;
  }
  .sp-card-foot {
    display: flex; align-items: center; justify-content: space-between; gap: 8px;
    font-size: var(--sp-fs-label, 11px); color: var(--muted); font-variant-numeric: tabular-nums;
  }
  .sp-card-foot .ok { color: var(--good); font-weight: 600; }

  /* Top Compact Metadata Strip (Model, Plan, Turns) & Separate Usage/Weekly Sections */
  .sp-meta-strip {
    display: grid; grid-template-columns: minmax(0, 1.4fr) minmax(0, 1fr) minmax(0, 0.7fr); gap: 6px;
  }
  .sp-meta-cell {
    background: var(--surface); border: 1px solid var(--border); border-radius: 8px;
    padding: 6px 8px; min-width: 0;
  }
  .sp-meta-cell .k { font-size: var(--sp-fs-label, 11px); color: var(--muted); display: block; }
  .sp-meta-cell .v {
    font-size: var(--sp-fs-body, 13px); font-weight: 600; color: var(--text);
    overflow: hidden; text-overflow: ellipsis; white-space: nowrap; display: block;
  }
  .sp-usage-sec, .sp-weekly-sec {
    display: flex; flex-direction: column; gap: 4px; padding-top: 6px;
    border-top: 1px solid var(--border);
  }
  .sp-subsec-title {
    font-size: var(--sp-fs-label, 11px); font-weight: 600; color: var(--muted);
  }

  /* Segmented Breakdown Bar & Compact Flat Rows (no nested card boxes) */
  .sp-bd-sub { font-size: var(--sp-fs-label, 11px); color: var(--muted); }
  .sp-segbar {
    display: flex; width: 100%; height: 8px; border-radius: 999px;
    background: var(--track); overflow: hidden; gap: 2px;
  }
  .sp-segbar-seg {
    height: 100%; min-width: 3px; border-radius: 2px;
    transition: width 200ms ease-out, opacity 150ms ease;
  }
  .sp-segbar-seg:hover, .sp-segbar-seg.active { opacity: 0.85; }
  .sp-segbar-seg:focus-visible { outline: 2px solid var(--accent); outline-offset: 1px; }
  .sp-seg-list { display: flex; flex-direction: column; gap: 0; }
  .sp-seg-item {
    border-bottom: 1px solid var(--border);
  }
  .sp-seg-item:last-child { border-bottom: 0; }
  .sp-seg-row {
    width: 100%; display: flex; align-items: center; gap: 8px;
    padding: 6px 4px; text-align: left; font-size: var(--sp-fs-body, 13px); color: var(--text);
    border-radius: 6px; transition: background 150ms ease;
  }
  .sp-seg-row:hover, .sp-seg-row.active { background: var(--hover); }
  .sp-seg-row:focus-visible { outline: 2px solid var(--accent); outline-offset: -2px; }
  .sp-seg-swatch { width: 8px; height: 8px; border-radius: 2px; flex: none; }
  .sp-seg-label { flex: 1; min-width: 0; overflow: hidden; text-overflow: ellipsis; white-space: nowrap; }
  .sp-seg-tokens { font-variant-numeric: tabular-nums; font-size: var(--sp-fs-body, 13px); color: var(--text); flex: none; }
  .sp-seg-pct { font-variant-numeric: tabular-nums; font-size: var(--sp-fs-label, 11px); color: var(--muted); flex: none; }
  .sp-seg-detail {
    padding: 2px 4px 6px 16px;
    font-size: var(--sp-fs-label, 11px); color: var(--muted); line-height: 1.4;
  }

  /* Top Consumers (Clickable Jump Rows) */
  .sp-consumer-list { display: flex; flex-direction: column; gap: 4px; }
  .sp-consumer-row {
    display: flex; flex-direction: column; gap: 4px; font-size: var(--sp-fs-body, 13px); min-width: 0;
  }
  .sp-consumer-btn {
    width: 100%; padding: 5px 6px; border-radius: 6px; text-align: left;
    transition: background 150ms ease;
  }
  .sp-consumer-btn:hover { background: var(--hover); }
  .sp-consumer-btn:focus-visible { outline: 2px solid var(--accent); outline-offset: -2px; }
  .sp-consumer-head { display: flex; align-items: center; gap: 6px; min-width: 0; width: 100%; }
  .sp-consumer-rank { font-size: var(--sp-fs-label, 11px); font-weight: 600; color: var(--muted); min-width: 14px; flex: none; }
  .sp-consumer-label { flex: 1; min-width: 0; overflow: hidden; text-overflow: ellipsis; white-space: nowrap; color: var(--text); }
  .sp-consumer-tokens { font-variant-numeric: tabular-nums; font-size: var(--sp-fs-body, 13px); color: var(--text); flex: none; }
  .sp-consumer-jump { font-size: var(--sp-fs-label, 11px); color: var(--good); font-weight: 600; flex: none; }
  .sp-consumer-bar-track { width: 100%; height: 4px; border-radius: 999px; background: var(--track); overflow: hidden; }
  .sp-consumer-bar-fill {
    height: 100%; border-radius: 999px; background: var(--good);
    transition: width 200ms ease-out;
  }

  /* Legacy / Shared Bar Rows inside Side Panel */
  .sp-bar-list { display: flex; flex-direction: column; gap: 10px; }
  .sp-bar-item { display: flex; flex-direction: column; gap: 4px; }
  .sp-bar-head { display: flex; align-items: baseline; justify-content: space-between; gap: 8px; font-size: var(--sp-fs-body, 13px); }
  .sp-bar-name { color: var(--text); font-weight: 500; }
  .sp-bar-val { color: var(--muted); font-family: var(--ui); font-size: var(--sp-fs-label, 11px); }
  .sp-bar-track { height: 5px; border-radius: 999px; background: var(--track); overflow: hidden; }
  .sp-bar-fill { height: 100%; border-radius: 999px; transition: width 200ms ease-out; }
  .sp-bar-fill.seg-user { background: var(--s2); }
  .sp-bar-fill.seg-asst { background: var(--s1); }
  .sp-bar-fill.seg-sys { background: var(--s3); }
  .sp-info-grid { display: grid; grid-template-columns: repeat(2, 1fr); gap: 8px; }
  .sp-info-cell {
    background: var(--bg); border: 1px solid var(--border); border-radius: 8px;
    padding: 8px 10px; min-width: 0;
  }
  .sp-info-cell .k { font-size: var(--sp-fs-label, 11px); color: var(--muted); display: block; }
  .sp-info-cell .v {
    font-size: var(--sp-fs-body, 13px); font-weight: 600; color: var(--text);
    font-family: var(--ui); overflow: hidden; text-overflow: ellipsis; white-space: nowrap; display: block;
  }
  .panelpage .drawer-row { font-size: var(--sp-fs-body, 13px); }
  .panelpage .sp-card .sec-title,
  .panelpage .sp-card .fine { font-size: var(--sp-fs-label, 11px); }

  /* Action Bar, Footer, Diagnostics */
  .sp-actionbar { display: flex; flex-direction: column; gap: 8px; }
  .sp-actionbar .btn { width: 100%; height: 34px; font-size: var(--sp-fs-body, 13px); font-weight: 600; }
  .sp-diag-btn { color: var(--muted); opacity: 0.85; }
  .sp-diag-btn:hover { opacity: 1; color: var(--text); }
  .sp-updated {
    flex: 1; min-width: 0; margin-top: 0;
    font-size: var(--sp-fs-label, 11px); color: var(--muted);
    white-space: nowrap; overflow: hidden; text-overflow: ellipsis;
  }

  /* Loading Skeleton, Empty, Error States */
  @keyframes sp-shimmer {
    0% { background-position: 200% 0; }
    100% { background-position: -200% 0; }
  }
  .sp-loading { display: flex; flex-direction: column; gap: 10px; padding: var(--sp-pad, 12px); }
  .sp-skeleton {
    border-radius: var(--sp-radius, 10px); border: 1px solid var(--border);
    background: linear-gradient(90deg, var(--surface) 25%, var(--surface-hover) 50%, var(--surface) 75%);
    background-size: 200% 100%;
    animation: sp-shimmer 1.4s ease-in-out infinite;
  }
  .sp-skeleton-hero { min-height: 172px; }
  .sp-skeleton-bd { min-height: 184px; }
  .sp-empty {
    margin: 24px var(--sp-pad, 12px); padding: 20px 14px;
    border-radius: var(--sp-radius, 10px); border: 1px solid var(--border);
    background: var(--surface); text-align: center;
    font-size: var(--sp-fs-body, 13px); color: var(--muted); line-height: 1.45;
  }
  .sp-error {
    margin: 16px var(--sp-pad, 12px); padding: var(--sp-pad, 12px);
    border-radius: var(--sp-radius, 10px); border: 1px solid var(--danger);
    background: var(--surface); display: flex; align-items: center; justify-content: space-between; gap: 10px;
  }
  .sp-error-text {
    flex: 1; min-width: 0; font-size: var(--sp-fs-body, 13px); color: var(--text);
    white-space: nowrap; overflow: hidden; text-overflow: ellipsis;
  }
  .sp-error-retry { flex: none; height: 28px; padding: 0 10px; font-size: var(--sp-fs-label, 11px); }

  .hide { display: none !important; }
  @media (prefers-reduced-motion: reduce) { * { transition: none !important; animation: none !important; } }
`;
