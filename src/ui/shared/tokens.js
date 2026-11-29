/**
 * Design Tokens - Single Source of Truth for Colors, Typography, and Spacing
 *
 * Neutral palette (black/white base, grey scale surfaces, slate accent).
 * All breakdown segment hues meet >= 3:1 contrast on both dark and light backgrounds.
 * Usage state colors: green (< 60%), amber (60% - 85%), red (> 85%).
 */

export const DESIGN_TOKENS = `
  :host, .root, .glance-container {
    --bg: #1F1F1E;
    --surface: #2B2B29;
    --surface-hover: #353533;
    --glass: rgba(43, 43, 41, 0.96);
    --border: rgba(255, 255, 255, 0.12);
    --border-hover: rgba(255, 255, 255, 0.24);
    --text: #ECECEB;
    --muted: #A6A6A4;
    --accent: #E5E5E3;
    --on-accent: #1F1F1E;

    --good: #22C55E;
    --warn: #F59E0B;
    --warn-text: #FBBF24;
    --danger: #EF4444;

    --track: rgba(255, 255, 255, 0.14);
    --hover: rgba(255, 255, 255, 0.08);

    /* Breakdown segments (>= 3:1 contrast on #0B0C0E and #FFFFFF) */
    --s1: #60A5FA;
    --s2: #2DD4BF;
    --s3: #A78BFA;
    --s4: #34D399;
    --s5: #F472B6;
    --s6: #FBBF24;
    --s7: #22D3EE;
    --s8: #94A3B8;

    --shadow: 0 4px 16px rgba(0, 0, 0, 0.32);
    --shadow-hover: 0 6px 20px rgba(0, 0, 0, 0.40);
    --space: 8px;
    --ui: Inter, ui-sans-serif, system-ui, -apple-system, "Segoe UI", Roboto, sans-serif;
    --mono: var(--ui);
    position: relative;
    font: 400 12.5px/1.45 var(--ui);
    color: var(--text);
    color-scheme: dark;
    -webkit-font-smoothing: antialiased;
    font-variant-numeric: tabular-nums;
  }

  :host(.light), .root.light, .glance-container.light {
    --bg: #FFFFFF;
    --surface: #F8FAFC;
    --surface-hover: #F1F5F9;
    --glass: rgba(248, 250, 252, 0.96);
    --border: rgba(15, 23, 42, 0.14);
    --border-hover: rgba(15, 23, 42, 0.28);
    --text: #0F172A;
    --muted: #475569;
    --accent: #475569;
    --on-accent: #FFFFFF;

    --good: #15803D;
    --warn: #B45309;
    --warn-text: #92400E;
    --danger: #B91C1C;

    --track: rgba(15, 23, 42, 0.10);
    --hover: rgba(15, 23, 42, 0.05);

    /* Breakdown segments (>= 3:1 contrast on #FFFFFF) */
    --s1: #2563EB;
    --s2: #0F766E;
    --s3: #6D28D9;
    --s4: #047857;
    --s5: #BE185D;
    --s6: #B45309;
    --s7: #0E7490;
    --s8: #475569;

    --shadow: 0 4px 16px rgba(15, 23, 42, 0.10);
    --shadow-hover: 0 6px 20px rgba(15, 23, 42, 0.14);
    color: var(--text);
    color-scheme: light;
  }
`;
