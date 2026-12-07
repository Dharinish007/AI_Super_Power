import assert from 'node:assert/strict';
import { Widgets } from '../../src/ui/widget/widgets.js';
import { STYLES } from '../../src/ui/shared/styles.js';

function makeEl(tag, { id = '', classes = [], style = {}, parent = null } = {}) {
  const children = [];
  const el = {
    tagName: tag.toUpperCase(),
    id,
    className: classes.join(' '),
    style: { ...style },
    parentElement: parent,
    children,
    isConnected: true,
    get firstChild() {
      return children[0] || null;
    },
    get firstElementChild() {
      return children[0] || null;
    },
    get previousElementSibling() {
      if (!this.parentElement) return null;
      const idx = this.parentElement.children.indexOf(this);
      return idx > 0 ? this.parentElement.children[idx - 1] : null;
    },
    get nextElementSibling() {
      if (!this.parentElement) return null;
      const idx = this.parentElement.children.indexOf(this);
      return idx >= 0 && idx < this.parentElement.children.length - 1 ? this.parentElement.children[idx + 1] : null;
    },
    get nextSibling() {
      return this.nextElementSibling;
    },
    insertBefore(node, ref) {
      if (node.parentElement) {
        const oldIdx = node.parentElement.children.indexOf(node);
        if (oldIdx !== -1) node.parentElement.children.splice(oldIdx, 1);
      }
      node.parentElement = this;
      if (!ref) {
        children.push(node);
      } else {
        const idx = children.indexOf(ref);
        if (idx === -1) children.push(node);
        else children.splice(idx, 0, node);
      }
      return node;
    },
    appendChild(node) {
      return this.insertBefore(node, null);
    },
    remove() {
      if (this.parentElement) {
        const idx = this.parentElement.children.indexOf(this);
        if (idx !== -1) this.parentElement.children.splice(idx, 1);
        this.parentElement = null;
      }
    },
    closest(sel) {
      const parts = sel.split(',').map((s) => s.trim());
      let cur = this;
      while (cur) {
        for (const p of parts) {
          if (p === 'form' && cur.tagName === 'FORM') return cur;
          if (p === 'fieldset' && cur.tagName === 'FIELDSET') return cur;
          if (p === 'input-area-v2' && cur.tagName === 'INPUT-AREA-V2') return cur;
          if (p.startsWith('.') && cur.className.split(/\s+/).includes(p.slice(1))) return cur;
        }
        cur = cur.parentElement;
      }
      return null;
    },
    matches() {
      return false;
    },
    querySelectorAll() {
      return [];
    },
    getBoundingClientRect() {
      return { top: 500, bottom: 600, left: 0, right: 768, width: 768, height: 100 };
    }
  };
  if (parent) parent.appendChild(el);
  return el;
}

export function runWidgetMountTests() {
  const scrollContainer = makeEl('div', { classes: ['_lvj0g'] });
  const dock = makeEl('div', { id: 'dock', style: { position: 'sticky', bottom: '0px' }, parent: scrollContainer });
  const form = makeEl('form', { parent: dock });
  const fieldset = makeEl('fieldset', { parent: form });
  const input = makeEl('div', { parent: fieldset });

  const host = makeEl('div', { id: 'chatgpt-context-monitor-glance' });
  const fakeWidgets = Object.create(Widgets.prototype);
  fakeWidgets.adapter = {
    provider: 'Claude',
    findInput: () => input
  };
  fakeWidgets.settings = { features: {} };
  fakeWidgets.preSendEstimator = { attach() {}, detach() {} };
  fakeWidgets.glance = { host };
  fakeWidgets._lastMountCheckAt = 0;
  fakeWidgets._lastThemeSyncAt = Date.now();
  fakeWidgets._findComposerAnchor = Widgets.prototype._findComposerAnchor;

  const prevWindow = globalThis.window;
  const prevDoc = globalThis.document;
  globalThis.window = {
    getComputedStyle: (el) => ({
      display: el === scrollContainer ? 'flex' : 'block',
      flexDirection: 'column',
      position: el?.style?.position || 'static',
      borderRadius: '0px'
    })
  };
  globalThis.document = {
    body: scrollContainer,
    documentElement: scrollContainer,
    querySelector: () => null
  };

  try {
    fakeWidgets._ensureGlanceMounted();
    assert.notEqual(
      host.style.position,
      'sticky',
      'Context strip host must not use position: sticky (it slides independently over #dock)'
    );
    assert.equal(
      host.parentElement,
      form,
      'Claude context strip should mount inside form (before fieldset) so it moves as one unit with #dock'
    );
    assert.equal(host.nextElementSibling, fieldset);

    // Gemini: anchor should stay on input-area-v2 (not step up to input-area-container)
    const inputContainer = makeEl('input-container', { parent: scrollContainer });
    const zeroStateWrap = makeEl('div', { classes: ['input-area-container', 'is-zero-state'], parent: inputContainer });
    const inputAreaV2 = makeEl('input-area-v2', { parent: zeroStateWrap });
    const geminiInput = makeEl('div', { parent: inputAreaV2 });
    fakeWidgets.adapter = { provider: 'Gemini', findInput: () => geminiInput };
    const geminiAnchor = fakeWidgets._findComposerAnchor(globalThis.document, geminiInput);
    assert.equal(
      geminiAnchor,
      inputAreaV2,
      'Gemini anchor should stay on input-area-v2 inside is-zero-state rather than stepping up to input-container'
    );

    // ChatGPT: if host is inside a 0x0 hidden route subtree, _ensureGlanceMounted should remount to visible form
    const hiddenForm = makeEl('form', { parent: scrollContainer });
    const activeForm = makeEl('form', { parent: scrollContainer });
    const activeInput = makeEl('div', { parent: activeForm });
    hiddenForm.insertBefore(host, null);
    host.getBoundingClientRect = () =>
      host.parentElement === hiddenForm
        ? { top: 0, bottom: 0, left: 0, right: 0, width: 0, height: 0 }
        : { top: 550, bottom: 580, left: 0, right: 768, width: 768, height: 30 };
    fakeWidgets.adapter = { provider: 'ChatGPT', findInput: () => activeInput };
    fakeWidgets._lastMountCheckAt = Date.now(); // Even within throttle window, hidden host must remount
    fakeWidgets._ensureGlanceMounted();
    assert.equal(
      host.parentElement,
      scrollContainer,
      'Hidden (0x0) host should remount to the visible active composer'
    );
    assert.equal(host.nextElementSibling, activeForm);

    // Strip CSS must use native background (--acm-composer-bg) instead of transparent
    assert.ok(
      STYLES.includes('background: var(--acm-composer-bg, var(--bg))') && !/\.strip-box\s*\{[^}]*background:\s*transparent/.test(STYLES),
      '.strip-box must use opaque native platform background instead of transparent'
    );
    assert.ok(
      STYLES.includes('.glance-container::before'),
      '.glance-container::before should provide top fade separation above the context strip'
    );

    // _syncComposerTheme should normalize semi-transparent rgba() to solid rgb() and prefer ancestor dock bg
    const cssProps = new Map();
    host.style.setProperty = (k, v) => cssProps.set(k, v);
    host.style.removeProperty = (k) => cssProps.delete(k);
    const dockWrap = makeEl('div', { style: { backgroundColor: 'rgba(19, 19, 20, 0.88)' }, parent: scrollContainer });
    const pill = makeEl('input-area-v2', { style: { backgroundColor: 'rgb(30, 31, 32)' }, parent: dockWrap });
    const innerInput = makeEl('div', { parent: pill });
    globalThis.window.getComputedStyle = (el) => ({
      display: 'block',
      flexDirection: 'column',
      position: el?.style?.position || 'static',
      borderRadius: '0px',
      backgroundColor: el?.style?.backgroundColor || 'transparent',
      color: 'rgb(227, 227, 227)'
    });
    fakeWidgets._syncComposerTheme = Widgets.prototype._syncComposerTheme;
    fakeWidgets._syncComposerTheme(pill, innerInput);
    assert.equal(
      cssProps.get('--acm-composer-bg'),
      'rgb(19, 19, 20)',
      '_syncComposerTheme should resolve nearest ancestor background and normalize rgba() to opaque rgb()'
    );
  } finally {
    globalThis.window = prevWindow;
    globalThis.document = prevDoc;
  }

  console.log('widget-mount.test.js: all assertions passed');
}

runWidgetMountTests();
