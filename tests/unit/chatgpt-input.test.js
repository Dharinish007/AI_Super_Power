import assert from 'node:assert/strict';
import { findChatGPTInput } from '../../src/providers/common/content-main.js';

function makeEl({ tag = 'div', id = '', role = '', contenteditable = '', classes = [], parent = null, rect = { width: 768, height: 52 } } = {}) {
  return {
    tagName: tag.toUpperCase(),
    id,
    className: classes.join(' '),
    parentElement: parent,
    getBoundingClientRect() {
      return rect;
    },
    getAttribute(name) {
      if (name === 'role') return role || null;
      if (name === 'contenteditable') return contenteditable || null;
      return null;
    },
    closest(selector) {
      const parts = selector.split(',').map((s) => s.trim());
      let cur = this;
      while (cur) {
        for (const p of parts) {
          if (p.startsWith('.') && cur.className.split(/\s+/).includes(p.slice(1))) return cur;
          if (p === 'form' && cur.tagName === 'FORM') return cur;
        }
        cur = cur.parentElement;
      }
      return null;
    }
  };
}

export function runChatGPTInputTests() {
  const writingBlock = makeEl({ tag: 'div', classes: ['writing-block-editor'] });
  const inlineEditor = makeEl({
    tag: 'div',
    role: 'textbox',
    contenteditable: 'true',
    parent: writingBlock
  });

  const composerForm = makeEl({ tag: 'form', classes: ['relative', 'flex'] });
  const composerInput = makeEl({
    tag: 'div',
    id: 'prompt-textarea',
    role: 'textbox',
    contenteditable: 'true',
    parent: composerForm
  });

  const mockDoc = {
    querySelectorAll(sel) {
      if (sel === 'div[contenteditable="true"][role="textbox"]') {
        return [inlineEditor, composerInput];
      }
      if (sel === '#prompt-textarea') {
        return [composerInput];
      }
      return [];
    },
    querySelector(sel) {
      return this.querySelectorAll(sel)[0] || null;
    }
  };

  // Simulate #prompt-textarea not matched yet, falling back to div[contenteditable="true"][role="textbox"]
  const fallbackDoc = {
    querySelectorAll(sel) {
      if (sel === 'div[contenteditable="true"][role="textbox"]') {
        return [inlineEditor, composerInput];
      }
      return [];
    },
    querySelector(sel) {
      return this.querySelectorAll(sel)[0] || null;
    }
  };

  assert.equal(findChatGPTInput(mockDoc), composerInput, 'Should select composer #prompt-textarea');
  assert.equal(
    findChatGPTInput(fallbackDoc),
    composerInput,
    'Should skip .writing-block-editor and select composer input'
  );

  // Hidden cached route input (0x0) followed by visible active route input
  const hiddenInput = makeEl({
    tag: 'div',
    id: 'prompt-textarea',
    role: 'textbox',
    contenteditable: 'true',
    parent: makeEl({ tag: 'form' }),
    rect: { width: 0, height: 0 }
  });
  const hiddenRouteDoc = {
    querySelectorAll(sel) {
      if (sel === '#prompt-textarea') return [hiddenInput, composerInput];
      return [];
    },
    querySelector(sel) {
      return this.querySelectorAll(sel)[0] || null;
    }
  };
  assert.equal(
    findChatGPTInput(hiddenRouteDoc),
    composerInput,
    'Should skip hidden (0x0) cached route input and select visible composer input'
  );
  console.log('chatgpt-input.test.js: all assertions passed');
}

runChatGPTInputTests();
