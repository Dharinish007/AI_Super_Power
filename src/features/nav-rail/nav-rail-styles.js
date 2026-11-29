/**
 * Message Navigation Rail - Design Tokens & Isolated Shadow DOM Styles
 *
 * All colors are defined via CSS custom properties in one tokens block.
 * Uses `.ext-rail-` class prefix inside Shadow DOM for full style isolation.
 */

export const NARROW_RAIL_BREAKPOINT = 900;

export const RAIL_TARGET_HIGHLIGHT_CSS = `
  @keyframes ext-rail-target-flash {
    0% { outline: 2px solid #64748B; outline-offset: 4px; background-color: rgba(100, 116, 139, 0.14); }
    100% { outline: 2px solid transparent; outline-offset: 4px; background-color: transparent; }
  }
  .ext-rail-target-highlight {
    border-radius: 8px;
    animation: ext-rail-target-flash 1s ease-out forwards;
  }
  @media (prefers-reduced-motion: reduce) {
    .ext-rail-target-highlight {
      animation: none;
      outline: 2px solid #64748B;
      outline-offset: 4px;
    }
  }
`;

export const RAIL_STYLES = `
  :host {
    all: initial;
    position: fixed;
    right: 16px;
    top: 50%;
    transform: translateY(-50%);
    z-index: 2147482900;
    font-family: Inter, ui-sans-serif, system-ui, -apple-system, "Segoe UI", Roboto, sans-serif;
  }

  * {
    box-sizing: border-box;
    margin: 0;
    padding: 0;
  }

  /* Design Tokens (Dark default, Light override via .ext-rail-light) */
  .ext-rail-root {
    --ext-rail-bg: rgba(31, 31, 30, 0.92);
    --ext-rail-surface: #2B2B29;
    --ext-rail-border: rgba(255, 255, 255, 0.12);
    --ext-rail-text: #ECECEB;
    --ext-rail-muted: #A6A6A4;
    --ext-rail-bar-muted: rgba(166, 166, 164, 0.48);
    --ext-rail-accent: #ECECEB;
    --ext-rail-current: #22C55E;
    --ext-rail-dot: rgba(166, 166, 164, 0.45);
    --ext-rail-hover-bg: rgba(255, 255, 255, 0.08);
    --ext-rail-shadow: 0 4px 14px rgba(0, 0, 0, 0.28);
    --ext-rail-space: 8px;

    display: flex;
    flex-direction: column;
    align-items: flex-end;
    gap: var(--ext-rail-space);
    padding: var(--ext-rail-space);
    border-radius: 10px;
    color: var(--ext-rail-text);
    font-size: 12px;
    line-height: 1.4;
    user-select: none;
    position: relative;
  }

  .ext-rail-root.ext-rail-light {
    --ext-rail-bg: rgba(255, 255, 255, 0.94);
    --ext-rail-surface: #FFFFFF;
    --ext-rail-border: rgba(20, 20, 19, 0.14);
    --ext-rail-text: #141413;
    --ext-rail-muted: #5C5C5A;
    --ext-rail-bar-muted: rgba(92, 92, 90, 0.42);
    --ext-rail-accent: #141413;
    --ext-rail-current: #16A34A;
    --ext-rail-dot: rgba(92, 92, 90, 0.45);
    --ext-rail-hover-bg: rgba(20, 20, 19, 0.05);
    --ext-rail-shadow: 0 4px 14px rgba(20, 20, 19, 0.10);
  }

  .ext-rail-overflow {
    display: flex;
    align-items: center;
    justify-content: flex-end;
    gap: 4px;
    padding-right: 6px;
    height: 8px;
    opacity: 0;
    pointer-events: none;
  }
  .ext-rail-overflow.ext-rail-visible {
    opacity: 1;
  }
  .ext-rail-overflow-dot {
    width: 4px;
    height: 4px;
    border-radius: 50%;
    background: var(--ext-rail-dot);
  }

  .ext-rail-list {
    list-style: none;
    display: flex;
    flex-direction: column;
    align-items: flex-end;
    gap: var(--ext-rail-space);
    width: 100%;
  }

  .ext-rail-item {
    position: relative;
    display: flex;
    align-items: center;
    justify-content: flex-end;
  }

  .ext-rail-btn {
    all: unset;
    box-sizing: border-box;
    display: flex;
    align-items: center;
    gap: var(--ext-rail-space);
    padding: 4px 6px;
    border-radius: 6px;
    cursor: pointer;
    color: var(--ext-rail-muted);
    max-width: 192px;
  }

  .ext-rail-btn:hover {
    background: var(--ext-rail-hover-bg);
    color: var(--ext-rail-text);
  }

  .ext-rail-btn:focus-visible {
    outline: 2px solid var(--ext-rail-accent);
    outline-offset: 2px;
  }

  .ext-rail-num {
    font-size: 11px;
    font-variant-numeric: tabular-nums;
    min-width: 16px;
    text-align: right;
    flex: none;
    color: var(--ext-rail-muted);
  }

  .ext-rail-bar {
    display: block;
    width: 16px;
    height: 3px;
    border-radius: 2px;
    background: var(--ext-rail-text);
    opacity: 0.35;
    flex: none;
  }

  .ext-rail-btn:hover .ext-rail-bar {
    opacity: 0.72;
    width: 22px;
  }

  .ext-rail-btn.ext-rail-active .ext-rail-bar {
    width: 34px;
    height: 3.5px;
    background: var(--ext-rail-text);
    opacity: 1;
    transform: translateX(-2px);
  }

  .ext-rail-btn.ext-rail-current .ext-rail-bar {
    width: 34px;
    height: 3.5px;
    background: var(--ext-rail-current);
    opacity: 1;
  }

  @keyframes ext-rail-shift-down {
    from { opacity: 0.55; transform: translateY(6px); }
    to { opacity: 1; transform: translateY(0); }
  }
  @keyframes ext-rail-shift-up {
    from { opacity: 0.55; transform: translateY(-6px); }
    to { opacity: 1; transform: translateY(0); }
  }

  @media (prefers-reduced-motion: no-preference) {
    .ext-rail-bar,
    .ext-rail-btn {
      transition: width 220ms cubic-bezier(0.22, 1, 0.36, 1), opacity 180ms ease, background-color 180ms ease, transform 220ms cubic-bezier(0.22, 1, 0.36, 1);
    }
    .ext-rail-list.ext-rail-anim-down {
      animation: ext-rail-shift-down 180ms ease-out;
    }
    .ext-rail-list.ext-rail-anim-up {
      animation: ext-rail-shift-up 180ms ease-out;
    }
  }

  .ext-rail-status {
    font-size: 11px;
    color: var(--ext-rail-muted);
    padding-right: 6px;
    text-align: right;
    font-variant-numeric: tabular-nums;
  }

  .ext-rail-fallback {
    font-size: 11.5px;
    color: var(--ext-rail-muted);
    background: var(--ext-rail-surface);
    border: 1px solid var(--ext-rail-border);
    border-radius: 8px;
    padding: 8px 10px;
    max-width: 176px;
  }

  /* Hover / Long-press Preview Card (opens to the left of the right-edge rail) */
  .ext-rail-preview {
    position: absolute;
    right: calc(100% + 8px);
    left: auto;
    top: 0;
    width: 224px;
    background: var(--ext-rail-surface);
    border: 1px solid var(--ext-rail-border);
    border-radius: 8px;
    padding: 8px 10px;
    box-shadow: var(--ext-rail-shadow);
    color: var(--ext-rail-text);
    pointer-events: none;
    z-index: 10;
    display: none;
  }
  .ext-rail-preview.ext-rail-preview-open {
    display: block;
  }
  .ext-rail-preview-text {
    font-size: 12px;
    font-weight: 500;
    color: var(--ext-rail-text);
    display: -webkit-box;
    -webkit-line-clamp: 2;
    -webkit-box-orient: vertical;
    overflow: hidden;
    word-break: break-word;
  }
  .ext-rail-preview-time {
    margin-top: 4px;
    font-size: 10.5px;
    color: var(--ext-rail-muted);
    white-space: nowrap;
  }

  /* Narrow viewport collapse (< 900px): dots only, no labels */
  .ext-rail-root.ext-rail-narrow .ext-rail-label,
  .ext-rail-root.ext-rail-narrow .ext-rail-num,
  .ext-rail-root.ext-rail-narrow .ext-rail-status {
    display: none;
  }
  .ext-rail-root.ext-rail-narrow .ext-rail-btn {
    padding: 4px;
  }
  .ext-rail-root.ext-rail-narrow .ext-rail-bar {
    width: 8px;
    height: 8px;
    border-radius: 50%;
  }
  .ext-rail-root.ext-rail-narrow .ext-rail-btn.ext-rail-active .ext-rail-bar {
    width: 10px;
    height: 10px;
  }
  .ext-rail-root.ext-rail-narrow .ext-rail-overflow {
    padding-left: 2px;
  }
`;
