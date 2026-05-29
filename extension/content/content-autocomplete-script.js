/* This Source Code Form is subject to the terms of the Mozilla Public
 * License, v. 2.0. If a copy of the MPL was not distributed with this file,
 * You can obtain one at http://mozilla.org/MPL/2.0/. */

"use strict";

// Tags used for layout-only wrappers.
const LAYOUT_TAGS = ["div", "span", "p"];

// Tags whose content we want to unwrap (keep text, drop tag).
const UNWRAP_TAGS = [
  "em", "i", "b", "strong", "u", "small", "big",
  "mark", "abbr", "cite", "dfn", "s", "strike", "tt",
  "q", "var", "samp", "kbd", "bdi", "bdo", "font",
];

// Attribute allowlists.
const COMMON_ATTRS = new Set([
  "name",
  "autocomplete",
  "placeholder",
  "title",
  "aria-label",
  "aria-labelledby",
  "aria-describedby",
  "data-moz-autofill-inspect-id",
  "contenteditable",
]);

const FIELD_ATTRS = new Set([
  "type",
  "value",
  "inputmode",
  "required",
  "pattern",
  "minlength",
  "maxlength",
  "min",
  "max",
  "step",
]);

const OPTION_ATTRS = new Set([
  "value",
  "label"
]);

const BUTTON_ATTRS = new Set([
  "type",
  "value"
]);

const LABEL_ATTRS = new Set([
  "for",
]);

const TAGS_KEEP_ID = new Set([
  "form",
  "label",
  "input",
  "select",
  "textarea",
  "button",
  "legend",
  "fieldset",
  "datalist"
]);

// Tags we should never auto-remove in the generic empty-element cleaner.
const NEVER_AUTO_REMOVE_TAGS = new Set([
  "form",
  "label",
  "input",
  "textarea",
  "select",
  "option",
  "button",
  "fieldset",
  "legend",
  "table",
  "tbody",
  "thead",
  "tfoot",
  "tr",
  "th",
  "td",
  "datalist",
]);

function simplifySingleForm(form) {
  const clone = form.cloneNode(true);

  removeComments(clone);
  removeNonSemanticTags(clone);
  unwrapFormattingTags(clone);
  cleanTextNodes(clone);
  removeEmptyLayoutContainers(clone);
  cleanAttributesByTag(clone);
  flattenLayoutContainers(clone);
  cleanEmptyElementsBottomUp(clone);

  // Final normalization to merge adjacent text nodes.
  clone.normalize();

  return clone.outerHTML;
}

/**
 * Step 1: Remove all comment nodes inside the cloned subtree.
 */
function removeComments(root) {
  const walker = root.ownerDocument.createTreeWalker(
    root,
    NodeFilter.SHOW_COMMENT
  );
  const comments = [];
  for (let n; (n = walker.nextNode()); ) {
    comments.push(n);
  }
  comments.forEach(n => n.remove());
}

/**
 * Step 2: Remove tags that do not contribute to form semantics:
 * media, scripts, styles, metadata, etc.
 */
function removeNonSemanticTags(root) {
  const mediaTags = [
    "img",
    "picture",
    "video",
    "audio",
    "svg",
    "canvas",
    "object",
    "embed",
  ];
  const scriptTags = ["script", "noscript"];
  const metaTags = ["meta"];
  const styleTags = ["style", "link"];

  root
    .querySelectorAll(
      [...mediaTags, ...metaTags, ...styleTags, ...scriptTags].join(",")
    )
    .forEach(n => n.remove());
}

/**
 * Step 3: Unwrap purely formatting tags.
 * Keep their children (text/inline content) and remove the tag itself.
 */
function unwrapFormattingTags(root) {
  UNWRAP_TAGS.forEach(tag => {
    root.querySelectorAll(tag).forEach(el => {
      const fragment = root.ownerDocument.createDocumentFragment();
      while (el.firstChild) {
        fragment.appendChild(el.firstChild);
      }
      el.replaceWith(fragment);
    });
  });
}

/**
 * Step 4: Clean text nodes globally:
 * - Remove Unicode format-control characters (\p{Cf})
 * - Remove text nodes that are empty or whitespace-only after cleaning
 */
function cleanTextNodes(root) {
  const walker = root.ownerDocument.createTreeWalker(
    root,
    NodeFilter.SHOW_TEXT
  );

  const toRemove = [];
  let node;

  while ((node = walker.nextNode())) {
    const original = node.textContent;

    // Fast path: if no Cf chars and contains non-whitespace, keep as-is.
    if (!/\p{Cf}/u.test(original) && original.trim()) {
      continue;
    }

    // Remove format-control chars (zero-width spaces, bidi marks, etc.).
    const cleaned = original.replace(/\p{Cf}/gu, "");

    // If the result is empty or whitespace-only, mark for removal.
    if (!cleaned.trim()) {
      toRemove.push(node);
    } else if (cleaned !== original) {
      node.textContent = cleaned;
    }
  }

  toRemove.forEach(n => n.remove());
}

/**
 * Step 5: Remove empty layout containers for div/span/p
 * that have no text, no children, and are not contenteditable.
 */
function removeEmptyLayoutContainers(root) {
  let removed;
  do {
    removed = false;
    root.querySelectorAll(LAYOUT_TAGS.join(",")).forEach(el => {
      if (
        !el.textContent &&
        el.children.length === 0 &&
        !el.hasAttribute("contenteditable")
      ) {
        el.remove();
        removed = true;
      }
    });
  } while (removed);
}

/**
 * Step 6: Clean up attributes with a per-tag allowlist.
 * Only keep attributes that are useful for form semantics or analysis.
 */
function allowedAttrsForElement(el) {
  const tag = el.tagName.toLowerCase();
  const allowed = new Set(COMMON_ATTRS);

  // Field-like controls
  if (tag === "input" || tag === "textarea" || tag === "select") {
    FIELD_ATTRS.forEach(a => allowed.add(a));
  } else if (tag === "option") {
    OPTION_ATTRS.forEach(a => allowed.add(a));
  } else if (tag === "button") {
    BUTTON_ATTRS.forEach(a => allowed.add(a));
  } else if (tag === "label") {
    // Preserve association between label and control
    LABEL_ATTRS.forEach(a => allowed.add(a));
  }

  if (TAGS_KEEP_ID.has(tag)) {
    allowed.add("id");
  }
  // If needed, form attributes can be explicitly allowed here:
  // else if (tag === "form") {
  //   allowed.add("method");
  //   allowed.add("action");
  // }

  return allowed;
}

function cleanAttributesByTag(root) {
  [root, ...root.querySelectorAll("*")].forEach(el => {
    const allowed = allowedAttrsForElement(el);

    for (const attr of Array.from(el.attributes)) {
      const name = attr.name.toLowerCase();
      if (!allowed.has(name)) {
        el.removeAttribute(attr.name);
      }
    }
  });
}

/**
 * Step 7: Flatten layout containers:
 * - Remove redundant div/span/p wrappers
 * - Promote single children up where safe
 * - Unwrap pure containers with no meaningful siblings
 */
function flattenLayoutContainers(root) {
  let changed;
  do {
    changed = false;

    root.querySelectorAll(LAYOUT_TAGS.join(",")).forEach(el => {
      const parent = el.parentNode;
      if (!parent) {
        return;
      }

      // Compute "meaningful" children: ignore whitespace-only text nodes
      const meaningfulChildren = Array.from(el.childNodes).filter(node => {
        return !(
          node.nodeType === Node.TEXT_NODE && !node.textContent.trim()
        );
      });

      const child =
        meaningfulChildren.length === 1 ? meaningfulChildren[0] : null;

      // RULE 1 — flatten same-tag pure wrappers
      // <span><span>text</span></span> → <span>text</span>
      if (
        child &&
        child.nodeType === Node.ELEMENT_NODE &&
        el.attributes.length === 0 &&
        child.tagName === el.tagName &&
        child.attributes.length === 0
      ) {
        while (child.firstChild) {
          el.appendChild(child.firstChild);
        }
        child.remove();
        changed = true;
        return;
      }

      // RULE 2 — parent is a pure wrapper with a single meaningful child
      // <span><span id="label">Text</span></span> → <span id="label">Text</span>
      // <div><span id="label">…</span></div>   → <span id="label">…</span>
      if (
        child &&
        child.nodeType === Node.ELEMENT_NODE &&
        el.attributes.length === 0 &&
        meaningfulChildren.length === 1
      ) {
        el.replaceWith(child);
        changed = true;
        return;
      }

      // RULE 3 — unwrap pure containers with no meaningful siblings
      // <form>
      //   <div>   ← pure container, only child → unwrap
      //     <span>...</span>
      //   </div>
      // </form>
      if (el.attributes.length === 0) {
        const meaningfulSiblings = Array.from(parent.childNodes).filter(
          node => {
            if (node === el) {
              return false;
            }
            if (
              node.nodeType === Node.TEXT_NODE &&
              !node.textContent.trim()
            ) {
              return false;
            }
            return true;
          }
        );

        // No meaningful siblings → unwrap
        if (meaningfulSiblings.length === 0) {
          const frag = root.ownerDocument.createDocumentFragment();
          while (el.firstChild) {
            frag.appendChild(el.firstChild);
          }
          el.replaceWith(frag);
          changed = true;
          return;
        }
      }

      // Dimi: not sure if we should add this rule
      // RULE 4 — unwrap <div> with only one TextNode child:
      if (
        el.tagName === "DIV" &&
        el.attributes.length === 0 &&
        el.childNodes.length === 1 &&
        el.firstChild.nodeType === Node.TEXT_NODE
      ) {
        // <div>Text</div> → "Text"
        //el.replaceWith(el.firstChild);
        el.replaceWith(
          document.createTextNode(el.firstChild.textContent + "\n")
        );
        changed = true;
        return;
      }
    });
  } while (changed);
}

/**
 * Step 8: Bottom-up generic empty-element cleaner.
 * Remove elements that have no non-whitespace children,
 * except for a small set of structural/form-related tags.
 */
function hasMeaningfulChildren(el) {
  return Array.from(el.childNodes).some(node => {
    if (node.nodeType === Node.TEXT_NODE) {
      return !!node.textContent.trim();
    }
    if (node.nodeType === Node.ELEMENT_NODE) {
      return true;
    }
    return false;
  });
}

function cleanEmptyElementsBottomUp(root) {
  // Process deepest nodes first so that parents can be removed
  // once their children are gone.
  const nodes = Array.from(root.querySelectorAll("*")).reverse();

  for (const el of nodes) {
    const tag = el.tagName.toLowerCase();
    if (NEVER_AUTO_REMOVE_TAGS.has(tag)) {
      continue;
    }
    if (!hasMeaningfulChildren(el) &&
        el.attributes.length === 0) {
      el.remove();
    }
  }
}

let gAnalyzedJson;
const gGuidToFillResult = {};
let gUserInputText = "";
/**
 * Open a native file picker and resolve with an array of File objects.
 * Must be called from a user gesture (e.g., click) to work in all browsers.
 */
function pickFiles({ accept = '', multiple = true } = {}) {
  return new Promise((resolve) => {
    const input = document.createElement('input');
    input.type = 'file';
    input.accept = accept;     // e.g. ".pdf,.png,.jpg,.jpeg,.json"
    input.multiple = multiple; // true = allow multiple files
    input.style.position = 'fixed';
    input.style.left = '-9999px';
    input.style.top = '-9999px';

    // Clean up and resolve
    const done = () => {
      const files = input.files ? Array.from(input.files) : [];
      input.remove();
      resolve(files);
    };

    // If user cancels, "change" still fires with empty list in most browsers
    input.addEventListener('change', done, { once: true });

    // Append to DOM to satisfy some engines that block detached inputs
    document.documentElement.appendChild(input);
    input.click(); // triggers native picker
  });
}

function readFile(file) {
  return new Promise((resolve, reject) => {
    const fr = new FileReader();
    fr.onerror = () => reject(fr.error);
    fr.onload = () => resolve({
      name: file.name,
      type: file.type,
      size: file.size,
      lastModified: file.lastModified,
      data: fr.result  // ArrayBuffer
    });
    fr.readAsArrayBuffer(file);
    //fr.readAsDataURL(file);
  });
}


// ==== Two-panel autocomplete：>>> ====
function makeTwoLevelAutocomplete(anchorEl, groups, {
  onPick = (item, category) => console.log('picked:', item, category),
  // Inject your analysis/upload call; should resolve when analysis is ready.
  onAnalyzeItem = async (item, category) => { await new Promise(r => setTimeout(r, 600)); return {}; },
  widthLeft = 180,
  widthRight = 380,
  gap = 8,
  overlapPx = 8,
  maxHeight = 280,
  zIndex = 2147483647,
  flipWhenOverflow = true,
  anchorOffsetX = 8,   // horizontal offset (px) to the right; use 0 to disable
  anchorOffsetY = 0,   // extra vertical offset (px)
} = {}) {
  let _anchor = anchorEl;

  // Hosts (two independent floating panels, each with its own Shadow DOM)
  const hostL = document.createElement('div');
  const hostR = document.createElement('div');
  Object.assign(hostL.style, { position:'fixed', left:'-9999px', top:'-9999px', zIndex });
  Object.assign(hostR.style, { position:'fixed', left:'-9999px', top:'-9999px', zIndex: zIndex + 1 });
  const shL = hostL.attachShadow({ mode:'open' });
  const shR = hostR.attachShadow({ mode:'open' });


  // Dimi Doesn't work'
  //const swallow = e => {
    //console.log('[AC] swallowed', e.type);
    //e.stopPropagation();
  //};

  //// These *must* be on hostL and hostR, in capture phase.
  //['pointerdown','mousedown','click','touchstart','pointerup','mouseup','touchend'].forEach(ev => {
    //hostL.addEventListener(ev, swallow, true);
    //hostR.addEventListener(ev, swallow, true);
  //});

  //['focusin','focusout'].forEach(ev => {
    //hostL.addEventListener(ev, swallow, true);
    //hostR.addEventListener(ev, swallow, true);
  //});

  //hostR.addEventListener('pointerdown', () => {
    //gFocusedElement?.focus();  // 保持原 input 不失焦
  //}, true);

  //hostL.addEventListener('pointerdown', () => {
    //gFocusedElement?.focus();
  //}, true);

  // Left panel (categories)
  shL.innerHTML = `
    <style>
      :host { all: initial; }
      .panel {
        width:${widthLeft}px; max-height:${maxHeight}px;
        background:#fff; color:#111;
        border:1px solid #e5e7eb; border-radius:10px;
        box-shadow:0 10px 30px rgba(0,0,0,.12);
        overflow:auto;
        font:13px/1.4 system-ui, -apple-system, Segoe UI, Roboto, "PingFang TC", Arial, sans-serif;
      }
      ul{list-style:none;margin:0;padding:6px 0;}
      li{
        display:flex; align-items:center; gap:10px;
        padding:8px 10px; border-radius:8px; margin:2px 6px; cursor:default;
      }
      li.kb-focus, li:hover{ background:#f2f6ff; }
      .label{ flex:1 1 auto; min-width:0; white-space:nowrap; overflow:hidden; text-overflow:ellipsis; }
      .meta{ flex:0 0 auto; font-size:11px; color:#666; }
      .meta:empty{ display:none; }
    </style>
    <div class="panel" role="listbox" aria-label="categories">
      <ul id="catList"></ul>
    </div>
  `;

  // Right panel (items) — Scheme B icons + subtle background differences
  shR.innerHTML = `
    <style>
      :host { all: initial; }
      .panel-right {
        /* Color tokens live on the panel to guarantee availability in this shadow root */
        --ai-blue: #1d4ed8;   --ai-blue-bg:#eef4ff;
        --ai-red:  #b91c1c;   --ai-red-soft: rgba(185, 28, 28, .18);
        --ai-green:#16a34a;
        --ai-gray: #9ca3af;
        /* Darker gray for NOT uploaded */
        --ai-locked-bg: #e9edf2; /* tweak to taste: #eceff3 / #eef1f5 */
        --ai-loading-bg:#f3f7ff;
        --ai-text:#111; --ai-muted:#666;

        width:/* injected */ ${widthRight}px;
        background:#fff; color:var(--ai-text);
        border:1px solid #e5e7eb; border-radius:10px;
        box-shadow:0 10px 30px rgba(0,0,0,.12);
        font:13px/1.4 system-ui, -apple-system, Segoe UI, Roboto, "PingFang TC", Arial, sans-serif;

        overflow: visible;      /* Never show scrollbars; let content expand naturally */
        max-height: none;       /* Allow the panel to grow based on its content */
        box-sizing: border-box; /* Include borders in total width to avoid horizontal overflow */

      }
      .panel-right.seamless { border-left: none; }

      ul{list-style:none;margin:0;padding:6px 0;}

      /* Per-entry layout */
      .ai-entry {
        display:grid;
        grid-template-columns: 18px 1fr auto;
        gap:10px; align-items:center;
        padding:8px 10px; border-radius:10px; margin:2px 6px;
        user-select:none;
      }
      .ai-entry.kb-focus, .ai-entry:hover { box-shadow: inset 0 0 0 1px rgba(0,0,0,.05); }

      .ai-icon { width:18px; height:18px; display:inline-grid; place-items:center; color: inherit; }
      .ai-icon svg { width:16px; height:16px; display:block; stroke: currentColor; fill: none; }
      .ai-primary { white-space:nowrap; overflow:hidden; text-overflow:ellipsis; }
      .ai-meta { font-size:11px; color: var(--ai-muted); }

      /* Backgrounds by state — with fallbacks to ensure color even if vars fail */
      /* NOT uploaded yet → darker gray */
      .ai-entry[data-state="locked"]   { background: var(--ai-locked-bg, #e9edf2); cursor: pointer; }
      .ai-entry[data-state="locked"]   .ai-icon { color: var(--ai-gray); }

      /* Processing → white + spinning processing icon (icon spin is handled by your .ai-entry[data-state="loading"] .ai-icon svg { animation: ... }) */
      .ai-entry[data-state="loading"]  { background: #fff; }
      .ai-entry[data-state="loading"]  .ai-icon { color: var(--ai-blue); }

      /* Analyzed & ready → white */
      .ai-entry[data-state="unlocked"] { background: #fff; cursor: default; }
      .ai-entry[data-state="unlocked"] .ai-icon { color: var(--ai-blue); }

      /* Applied (short feedback) → keep white; you still have the green check icon */
      .ai-entry[data-state="applied"]  { background: #fff; }
      .ai-entry[data-state="applied"]  .ai-icon { color: var(--ai-green); }

      /* Icon color per state */
      .ai-entry[data-state="locked"]   .ai-icon { color: var(--ai-gray); }
      .ai-entry[data-state="loading"]  .ai-icon { color: var(--ai-blue); }
      .ai-entry[data-state="unlocked"] .ai-icon { color: var(--ai-blue); }
      .ai-entry[data-state="error"]    .ai-icon { color: var(--ai-red); }
      .ai-entry[data-state="applied"]  .ai-icon { color: var(--ai-green); }

      /* Spinner animation (applied to the WHOLE icon SVG in loading) */
      @keyframes ai-spin { to { transform: rotate(360deg); } }
      .ai-entry[data-state="loading"] .ai-icon svg { animation: ai-spin .9s linear infinite; }

      /* Inline upload progress (Option A): status sub-line + thin bar inside the row */
      .ai-entry.tall { grid-template-rows: auto auto; row-gap: 6px; }
      .ai-entry.tall .ai-primary { grid-column: 2; }
      .ai-entry.tall .ai-meta    { grid-column: 3; }
      .ai-substep {
        grid-column: 2 / 4; font-size: 11px; font-weight: 500; color: var(--ai-blue);
        white-space: nowrap; overflow: hidden; text-overflow: ellipsis;
      }
      .ai-substep.done { color: var(--ai-green); }
      .ai-substep.err  { color: var(--ai-red); }
      .ai-progress {
        grid-column: 2 / 4; height: 4px; border-radius: 999px;
        background: #e7ebf1; overflow: hidden;
      }
      .ai-progress > i {
        display: block; height: 100%; width: 0%; border-radius: 999px;
        background: var(--ai-blue); transition: width .35s ease;
      }
      .ai-progress.indet > i { width: 40%; animation: ai-indet 1.1s ease-in-out infinite; }
      @keyframes ai-indet { 0% { margin-left: -40%; } 100% { margin-left: 100%; } }

      .empty{ padding:18px; text-align:center; color:#666; }

      /* Same hover tint as left panel */
      .panel-right { --hover-bg: #f2f6ff; }

      /* Hover/Focus only for entries that have been uploaded at least once */
      .ai-entry[data-state="unlocked"]:hover,
      .ai-entry[data-state="unlocked"].kb-focus,
      .ai-entry[data-state="applied"]:hover,
      .ai-entry[data-state="applied"].kb-focus,
      .ai-entry[data-state="error"]:hover,
      .ai-entry[data-state="error"].kb-focus {
        background: var(--hover-bg) !important;
      }

      /* Keep 'loading' stable (no hover tint) */
      .ai-entry[data-state="loading"]:hover,
      .ai-entry[data-state="loading"].kb-focus {
        background: #fff !important;
      }
    </style>
    <div class="panel-right seamless" role="listbox" aria-label="items">
      <ul id="itemList"></ul>
    </div>
  `;

  const catList  = shL.getElementById('catList');
  const itemList = shR.getElementById('itemList');
  const panelL   = shL.querySelector('.panel');
  const panelR   = shR.querySelector('.panel-right');

  // Normalize incoming items to carry per-entry state + analysis payload
  const state = { open:false, groups: (groups || []).map(g => ({
    ...g,
    items: (g.items||[]).map(it => {
      let s;
      if (gLastFilledGuid && gLastFilledGuid == it.guid) {
        s = 'applied';
      } else if (gGuidToFillResult[it.guid]) {
        s = 'unlocked';
      } else {
        s = 'locked';
      }
      return ({
        ...it,
        state: s,
      });
    })
  })), catIndex:0, itemIndex:0, side:'right' };

  // --- Icon SVGs (Heroicons-like, stroke=currentColor) ---
  // SVGs (stroke=currentColor)
  function svgCloudArrowUp() {
    return `
    <svg viewBox="0 0 24 24" stroke-width="1.5" aria-hidden="true">
      <path stroke-linecap="round" stroke-linejoin="round"
        d="M12 16.5v-6m0 0-3 3m3-3 3 3M6.75 19.5a4.5 4.5 0 0 1 0-9
           5.25 5.25 0 0 1 10.1-1.5 3.75 3.75 0 1 1 1.4 7.5H6.75z"/>
    </svg>`;
  }
  function svgArrowPath() {
    // processing / syncing
    return `
    <svg viewBox="0 0 24 24" stroke-width="1.5" aria-hidden="true">
      <path stroke-linecap="round" stroke-linejoin="round"
        d="M16.5 7.5V3m0 0h-4.5M16.5 3l-6 6m-3 7.5V21m0 0h4.5M7.5 21l6-6"/>
    </svg>`;
    // feel free to swap for a circular arrow if you prefer
  }
  function svgCheckCircle() {
    return `
    <svg viewBox="0 0 24 24" stroke-width="1.5" aria-hidden="true">
      <path stroke-linecap="round" stroke-linejoin="round"
        d="M9 12.75l2.25 2.25L15 10.5M21 12a9 9 0 11-18 0 9 9 0 0118 0z"/>
    </svg>`;
  }
  function svgAlertCircle() {
    return `
    <svg viewBox="0 0 24 24" stroke-width="1.5" aria-hidden="true">
      <path stroke-linecap="round" stroke-linejoin="round"
        d="M12 9v3.75M12 15.75h.008M21 12a9 9 0 11-18 0 9 9 0 0118 0z"/>
    </svg>`;
  }

  function setIconForState(iconEl, st) {
    if (!iconEl) return;
    if (st === 'locked')        { iconEl.innerHTML = svgCloudArrowUp(); return; }  // not uploaded
    if (st === 'loading')       { iconEl.innerHTML = svgArrowPath();    return; }  // processing (spins via CSS)
    if (st === 'unlocked' ||
        st === 'applied')       {
      iconEl.innerHTML = svgCheckCircle();
      return;
    }  // ready/applied
    if (st === 'error')         { iconEl.innerHTML = svgAlertCircle();  return; }  // failed
    iconEl.innerHTML = svgCloudArrowUp();
  }

  // --- Positioning: left anchored to input; right aligned to active left item (with overlap) ---
  function positionLeft() {
    const r = _anchor.getBoundingClientRect();
    const vw = document.documentElement.clientWidth;
    const vh = document.documentElement.clientHeight;

    // Apply horizontal offset; auto flip for RTL inputs
    const dir = (getComputedStyle(_anchor).direction || 'ltr').toLowerCase();
    const dx  = dir === 'rtl' ? -anchorOffsetX : anchorOffsetX;

    // Reserve space for the right panel (same as before)
    const reservedRight = widthRight + gap - overlapPx;

    // Horizontal: clamp into viewport with offset applied
    let left;
    if (state.side === 'right') {
      left = r.left + dx;
      left = Math.min(Math.max(8, left), vw - (widthLeft + reservedRight) - 8);
    } else {
      left = r.left + dx;
      left = Math.min(Math.max(8 + reservedRight, left), vw - widthLeft - 8);
    }

    // Vertical: drop below the input with extra Y offset; flip above if needed
    const ph = panelL.getBoundingClientRect().height || maxHeight;
    let top  = r.bottom + 6 + anchorOffsetY;
    if (top + ph > vh - 8) top = Math.max(8, r.top - ph - 6 - anchorOffsetY);

    hostL.style.left = `${Math.round(left)}px`;
    hostL.style.top  = `${Math.round(top)}px`;
  }

  function positionRightAlignToActive() {
    const vw = document.documentElement.clientWidth;
    const vh = document.documentElement.clientHeight;
    const li = shL.querySelector(`li[data-index="${state.catIndex}"]`);
    if (!li) return;

    const liRect   = li.getBoundingClientRect();
    const hostLRect= hostL.getBoundingClientRect();
    const rh = panelR.getBoundingClientRect().height || maxHeight;

    let left = hostLRect.left + widthLeft + gap - overlapPx;
    let side = 'right';
    if (flipWhenOverflow && (left + widthRight + 8 > vw)) {
      left = hostLRect.left - gap + overlapPx - widthRight;
      side = 'left';
    }
    left = Math.min(Math.max(8, left), vw - widthRight - 8);

    let top = liRect.top;
    top = Math.min(Math.max(8, top), vh - rh - 8);

    hostR.style.left = `${Math.round(left)}px`;
    hostR.style.top  = `${Math.round(top)}px`;
    state.side = side;
  }

  // Utility: set per-entry state attribute AND refresh icon
  function setItemState(li, newState) {
    if (!li) return;
    li.setAttribute('data-state', newState);
    const icon = li.querySelector('.ai-icon');
    setIconForState(icon, newState);
  }

  // Utility: show/update inline progress on an entry (Option A).
  // Pass null to clear it. opts: { sub, subClass, pct, indet }
  function setItemProgress(li, opts) {
    if (!li) return;
    let sub = li.querySelector('.ai-substep');
    let bar = li.querySelector('.ai-progress');
    if (!opts) {
      li.classList.remove('tall');
      sub?.remove();
      bar?.remove();
      return;
    }
    li.classList.add('tall');
    if (!sub) {
      sub = document.createElement('span');
      sub.className = 'ai-substep';
      li.appendChild(sub);
    }
    sub.className = 'ai-substep' + (opts.subClass ? ' ' + opts.subClass : '');
    sub.textContent = opts.sub || '';
    if (opts.pct == null && !opts.indet) {
      bar?.remove();
    } else {
      if (!bar) {
        bar = document.createElement('div');
        bar.className = 'ai-progress';
        bar.innerHTML = '<i></i>';
        li.appendChild(bar);
      }
      bar.classList.toggle('indet', !!opts.indet);
      bar.querySelector('i').style.width = opts.indet ? '' : (opts.pct || 0) + '%';
    }
  }

  // Left column (categories)
  function renderCats() {
    catList.innerHTML = '';
    state.groups.forEach((g, idx) => {
      if (g.items?.length === 0 && g.type !== 'action') {
        return; // skip empty categories
      }

      // Has already analyzed, don't need to offer this option
      if (['analyze-form', 'analyze-page', 'show-profile'].includes(g.subtype)) {
        if (gAnalyzedJson) {
          return;
        }
      } else if (!gAnalyzedJson) {
        return;
      } else if (g.subtype == 'clear-autofill' && !gLastFilledGuid) {
        return;
      }

      const li = document.createElement('li');
      li.setAttribute('role','option');
      li.dataset.index = idx;
      if (idx === state.catIndex) li.classList.add('kb-focus');

      const label = document.createElement('span');
      label.className = 'label';
      label.textContent = g.label ?? ('Group ' + (idx+1));
      label.title = label.textContent;
      li.appendChild(label);

      if (g.subtype == 'clear-autofill') {
        li.addEventListener('click', async () => {
          // Dimi: temporarily disable preview clearing on clear-autofill
          displayPreview(gFocusedElement, gGuidToFillResult[gLastFilledGuid], { preview: false, clear: true});
          gLastFilledGuid = null;
          g.items.forEach(it => {
            if (it.state == 'applied') {
              it.state = 'unlocked';
            }
          });
        });
      } else if (g.subtype == 'analyze-form') {
        li.addEventListener('click', async () => {
          // This is used for cases where the input doesn't have an associated form
          let targetId = form.getAttribute("data-moz-autofill-inspect-id");
          if (!targetId) {
            await browser.runtime.sendMessage({ msg: 'set-inspect-id' });
            targetId = form.getAttribute("data-moz-autofill-inspect-id");
          }

          browser.runtime.sendMessage({ msg: 'inspect', aimode: true, targetId })
            .then(response => {
              console.log("inspect response:", response);
              gAnalyzedJson = response;
            });
        });
      } else if (g.subtype == 'analyze-page') {
        li.addEventListener('click', async () => {
          browser.runtime.sendMessage({ msg: 'inspect', aimode: true })
            .then(response => {
              console.log("inspect response:", response);
              gAnalyzedJson = response;
            });
        });
      } else if (g.subtype == 'show-profile') {
        li.addEventListener('click', async () => {
          browser.runtime.sendMessage({ msg: 'show-profile' })
        });
      }

      const count = (g.items?.length ?? 0);
      if (count > 0) {
        const meta = document.createElement('span');
        meta.className = 'meta';
        meta.textContent = String(count);
        li.appendChild(meta);
      }

      li.addEventListener('mouseenter', () => {
        state.catIndex = idx;
        state.itemIndex = 0;
        renderItems();
        highlight('mouse');
        positionRightAlignToActive();
      });
      li.addEventListener('mousedown', e => e.preventDefault());
      catList.appendChild(li);
    });
  }

  // Right column (items)
  function renderItems() {
    itemList.innerHTML = '';
    const g = state.groups[state.catIndex] || { items: [] };
    if (g.subtype === "text") {
      ignoreBlur = true;
      itemList.parentElement.hidden = false;
      const wrapper = document.createElement('div');
      wrapper.style.padding = '12px';
      wrapper.style.display = 'flex';
      wrapper.style.flexDirection = 'column';
      wrapper.style.gap = '8px';

      const textarea = document.createElement('textarea');
      Object.assign(textarea.style, {
        display: 'block',
        width: '100%',
        height: '140px',
        boxSizing: 'border-box',
        overflowX: 'hidden',
        margin: '0',
        padding: '8px',
        border: '1px solid #ccc',
        borderRadius: '6px',
        resize: 'vertical',
        font: '13px/1.4 system-ui, -apple-system, Segoe UI, Roboto, "PingFang TC", Arial, sans-serif',
      });
      textarea.id = "moz-ai-user-input-textarea";
      textarea.placeholder = g.placeholder || 'Enter text here...';
      textarea.value = gUserInputText || '';

      textarea.addEventListener('input', () => {
        gUserInputText = textarea.value;
      });
      textarea.addEventListener('blur', () => {
        console.log("text area is blurred");
      });

      let _hoverHandlersAttached = false;

      function attachHoverHandlersOnce() {
        if (_hoverHandlersAttached || !gGuidToFillResult?.["userinput"]) {
          return
        }
        _hoverHandlersAttached = true;

        textarea.addEventListener('mouseenter', () => {
          textarea.style.boxShadow = '0 0 0 2px rgba(29,78,216,.3)';
          try {
            displayPreview(gFocusedElement, gGuidToFillResult["userinput"], { preview: true, clear: false });
          } catch (err) {
            console.warn('preview failed:', err);
          }
        });

        textarea.addEventListener('mouseleave', () => {
          textarea.style.boxShadow = 'none';
          try {
            displayPreview(gFocusedElement, gGuidToFillResult["userinput"], { preview: true, clear: true });
          } catch (err) {
            console.warn('clear preview failed:', err);
          }
        });
      }

      // --- Buttons container ---
      const btnRow = document.createElement('div');
      btnRow.style.display = 'flex';
      btnRow.style.justifyContent = 'flex-end';
      btnRow.style.gap = '8px';

      // --- Apply Button ---
      const btnApply = document.createElement('button');
      btnApply.textContent = 'Apply';
      Object.assign(btnApply.style, {
        padding: '6px 14px',
        fontSize: '13px',
        border: '1px solid #1d4ed8',
        borderRadius: '6px',
        background: '#1d4ed8',
        color: '#fff',
        cursor: 'pointer',
      });

      attachHoverHandlersOnce();
      btnApply.addEventListener('click', async () => {
        const val = textarea.value.trim();
        if (!val) return;
        try {
          const item = { payload: { type: 'user-input', text: val } };
          const res = await browser.runtime.sendMessage({ msg: 'ai-analyze-item', item, analyzedJson: gAnalyzedJson });
          gGuidToFillResult["userinput"] = res || {};
          attachHoverHandlersOnce();
        } catch (err) {
          console.error('onTextApply failed:', err);
        }
      });

      // --- Fill Button ---
      const btnFill = document.createElement('button');
      btnFill.textContent = 'Fill';
      Object.assign(btnFill.style, {
        padding: '6px 14px',
        fontSize: '13px',
        border: '1px solid #16a34a',
        borderRadius: '6px',
        background: '#1d4ed8',
        color: '#fff',
        cursor: 'pointer',
      });

      btnFill.addEventListener('click', async () => {
        ignoreBlur = false;
        const val = textarea.value.trim();
        if (!val) {
          return;
        };
        try {
          const result = gGuidToFillResult?.["userinput"];
          displayPreview(gFocusedElement, result ?? { text: val }, { preview: false, clear: false });
          onPick({ guid: "userinput" });
        } catch (err) {
          console.error('onTextFill failed:', err);
        }
      });

      btnRow.appendChild(btnFill);
      btnRow.appendChild(btnApply);

      wrapper.appendChild(textarea);
      wrapper.appendChild(btnRow);
      itemList.appendChild(wrapper);
      return;
    } else {
      ignoreBlur = false;
    }

    if (!g.items || !g.items.length) {
      itemList.parentElement.hidden = true;
      return;
    } else {
      itemList.parentElement.hidden = false;
    }

    g.items.forEach((it, idx) => {
      const li = document.createElement('li');
      li.className = 'ai-entry';
      li.setAttribute('role','option');
      li.dataset.index = idx;
      li.setAttribute('data-state', it.state || 'locked');
      if (idx === state.itemIndex) li.classList.add('kb-focus');

      // Icon (SVG injected by state)
      const icon = document.createElement('span');
      icon.className = 'ai-icon';
      li.appendChild(icon);
      setIconForState(icon, it.state || 'locked');

      // Primary text
      const label = document.createElement('span');
      label.className = 'ai-primary';
      label.textContent = it.primary ?? '';
      label.title = label.textContent;
      li.appendChild(label);

      // Meta (optional)
      const mt = (it.meta ?? '').toString().trim();
      const meta = document.createElement('span');
      meta.className = 'ai-meta';
      meta.textContent = mt;
      if (!mt) meta.style.display = 'none';
      li.appendChild(meta);

      // Hover: ready-only previews (hook your preview here if desired)
      li.addEventListener('mouseenter', (e) => {
        state.itemIndex = idx; highlight();
        console.log('hover item:', it.guid);
        // if (it.state === 'unlocked' && typeof showPreview === 'function') showPreview(it, g, li);
        if (it.state === 'unlocked') {
          console.log('display ' + gGuidToFillResult[it.guid]);
          displayPreview(gFocusedElement, gGuidToFillResult[it.guid], { preview: true, clear: false});
        }
      });
      li.addEventListener('mouseleave', (e) => {
        if (it.state === 'unlocked') {
          displayPreview(gFocusedElement, gGuidToFillResult[it.guid], { preview: true, clear: true});
        }
      });

      // Prevent text selection on mousedown
      li.addEventListener('mousedown', e => e.preventDefault());

      // Click behavior per state (no buttons needed)
      li.addEventListener('click', async () => {
        const cur = it.state;
        if (cur === 'loading') return;
        if (cur === 'locked' || cur === 'error') {
          // Start analysis/upload
          it.state = 'loading'; setItemState(li, 'loading');
          setItemProgress(li, null);
          const setProgress = (opts) => setItemProgress(li, opts);
          try {
            const result = await onAnalyzeItem(it, g, { setProgress });
            // Dimi: We should use 'action sub-type' to distinguish action vs. analyze
            if (it.payload.subtype === 'action') {
              // Upload action: onAnalyzeItem drove the inline progress sub-line.
              // Reset the reusable row to 'locked', leaving any terminal message
              // (e.g. "Added — ready to use") visible briefly before clearing.
              it.state = 'locked'; setItemState(li, 'locked');
              setTimeout(() => setItemProgress(li, null), 1400);
            } else {
              console.log('analyze result:', result);
              gGuidToFillResult[it.guid] = result || {};
              it.state = 'unlocked'; setItemState(li, 'unlocked');
              setItemProgress(li, null);
              if (li.matches(":hover")) {
                displayPreview(gFocusedElement, gGuidToFillResult[it.guid], { preview: true, clear: false});
              }
            }
          } catch {
            it.state = 'error'; setItemState(li, 'error');
            // Leave the error sub-line (set by onAnalyzeItem) so the failure is visible.
          }
          return;
        }
        if (cur === 'unlocked') {
          // Apply autofill
          try {
            onPick(it, g);
            it.state = 'applied';
            setItemState(li, 'applied');
            setTimeout(() => { it.state = 'unlocked'; setItemState(li, 'unlocked'); }, 1600);
          } finally {}
        }
        if (cur === 'applied') {
          return;
        }
      });

      itemList.appendChild(li);
    });
  }

  // Keyboard focus & scrolling
  function highlight(reason = 'kb') {
    // clear all previous kb-focus
    shL.querySelectorAll('.kb-focus').forEach(el => el.classList.remove('kb-focus'));
    shR.querySelectorAll('.kb-focus').forEach(el => el.classList.remove('kb-focus'));

    if (reason === 'kb') {
      // apply visual focus only for keyboard navigation
      shL.querySelector(`li[data-index="${state.catIndex}"]`)?.classList.add('kb-focus');
      const itEl = shR.querySelector(`.ai-entry[data-index="${state.itemIndex}"]`);
      itEl?.classList.add('kb-focus');
      // scroll only for keyboard
      itEl?.scrollIntoView({ block: 'nearest' });
    }
  }

  // Enter key behavior: analyze or apply depending on state
  function selectCurrent() {
    const g  = state.groups[state.catIndex];
    const it = g?.items?.[state.itemIndex];
    if (!it) return;
    if (it.state === 'unlocked') {
      onPick(it, g);
      const li = shR.querySelector(`.ai-entry[data-index="${state.itemIndex}"]`);
      it.state = 'applied';
      setItemState(li, 'applied');
      setTimeout(() => { it.state = 'unlocked'; setItemState(li, 'unlocked'); }, 1600);
      return;
    }
    if (it.state === 'locked' || it.state === 'error') {
      const li = shR.querySelector(`.ai-entry[data-index="${state.itemIndex}"]`);
      (async () => {
        it.state = 'loading'; setItemState(li, 'loading');
        try {
          const result = await analyzeItem(it, g);
          it.analysis = result || {};
          it.state = 'unlocked'; setItemState(li, 'unlocked');
        } catch {
          it.state = 'error'; setItemState(li, 'error');
        }
      })();
    }
  }

  // Keyboard navigation
  function onKeyDown(e) {
    if (!state.open) return;
    const g = state.groups[state.catIndex] || { items: [] };
    const maxItem = (g.items?.length ?? 0) - 1;
    const maxCat  = state.groups.length - 1;

    switch (e.key) {
      case 'ArrowDown':
        state.itemIndex = Math.min(maxItem, state.itemIndex + 1);
        highlight(); e.preventDefault(); break;
      case 'ArrowUp':
        state.itemIndex = Math.max(0, state.itemIndex - 1);
        highlight(); e.preventDefault(); break;
      case 'ArrowRight':
        state.catIndex = Math.min(maxCat, state.catIndex + 1);
        state.itemIndex = 0; renderItems(); highlight(); positionRightAlignToActive();
        e.preventDefault(); break;
      case 'ArrowLeft':
        state.catIndex = Math.max(0, state.catIndex - 1);
        state.itemIndex = 0; renderItems(); highlight(); positionRightAlignToActive();
        e.preventDefault(); break;
      case 'PageDown':
        state.itemIndex = Math.min(maxItem, state.itemIndex + 5);
        highlight(); e.preventDefault(); break;
      case 'PageUp':
        state.itemIndex = Math.max(0, state.itemIndex - 5);
        highlight(); e.preventDefault(); break;
      case 'Enter':
        selectCurrent(); e.preventDefault(); break;
      case 'Escape':
        api.close(); e.preventDefault(); break;
    }
  }

  // Keep panels positioned on scroll/resize
  function onScrollOrResize() {
    if (!state.open) return;
    positionLeft();
    positionRightAlignToActive();
  }
  shL.querySelector('.panel').addEventListener('scroll', () => positionRightAlignToActive());

  // Close when clicking outside
  function onDocPointerDown(e) {
    if (!state.open) return;
    const inLeft  = e.composedPath().includes(hostL) || e.composedPath().includes(shL.host);
    const inRight = e.composedPath().includes(hostR) || e.composedPath().includes(shR.host);
    if (!inLeft && !inRight && e.target !== _anchor) api.close();
  }

  // Initial render
  function render() {
    renderCats();
    renderItems();
    highlight();
    positionLeft();
    positionRightAlignToActive();
  }

  const api = {
    open() {
      if (state.open) return;
      state.open = true;
      document.body.appendChild(hostL);
      document.body.appendChild(hostR);
      render();
      window.addEventListener('keydown', onKeyDown, true);
      window.addEventListener('scroll', onScrollOrResize, true);
      window.addEventListener('resize', onScrollOrResize, true);
      document.addEventListener('pointerdown', onDocPointerDown, true);
    },
    close() {
      console.log("AC closed");
      if (!state.open) {
        return;
      };
      state.open = false;
      hostL.remove(); hostR.remove();
      window.removeEventListener('keydown', onKeyDown, true);
      window.removeEventListener('scroll', onScrollOrResize, true);
      window.removeEventListener('resize', onScrollOrResize, true);
      document.removeEventListener('pointerdown', onDocPointerDown, true);
    },
    toggle(){ state.open ? api.close() : api.open(); },
    update(newGroups){
      state.groups = (newGroups || []).map(g => ({
        ...g,
        items: (g.items||[]).map(it => ({ ...it, state: it.state || 'locked', analysis: it.analysis || null }))
      }));
      state.catIndex = 0; state.itemIndex = 0;
      if (state.open) render();
    },

    /**
     * Re-render the open dropdown from freshly fetched entries while keeping the
     * user on their current category (e.g. after an upload adds a file to the
     * "Upload File" group). Per-item state is recomputed the same way the
     * constructor does so already-analyzed items stay unlocked/applied.
     */
    refreshEntries(newGroups){
      const mapState = (it) => {
        if (gLastFilledGuid && gLastFilledGuid == it.guid) return 'applied';
        if (gGuidToFillResult[it.guid]) return 'unlocked';
        return 'locked';
      };
      state.groups = (newGroups || []).map(g => ({
        ...g,
        items: (g.items||[]).map(it => ({ ...it, state: mapState(it) }))
      }));
      // Clamp the current category into range; don't reset to the top.
      state.catIndex = Math.min(state.catIndex, Math.max(0, state.groups.length - 1));
      state.itemIndex = 0;
      if (state.open) render();
    },

    /** Change anchor element at runtime */
    reanchor(newEl) {
      _anchor = newEl || null;
      if (state.open && _anchor) {
        positionLeft();
        positionRightAlignToActive();
      }
    },
    setAnchorOffset(x = 0, y = 0) {
      anchorOffsetX = x; anchorOffsetY = y;
      if (state.open) { positionLeft(); positionRightAlignToActive(); }
    },

    isOpen(){ return state.open; },
    setOverlap(px = 6){ overlapPx = px; if (state.open) positionRightAlignToActive(); },
    setGap(px = 8){ gap = px; if (state.open) { positionLeft(); positionRightAlignToActive(); } }
  };

  return api;
}

// ==== Two-panel autocomplete：<<< ====

let mlAutofillSuggestions = null;

let popup = document.getElementById('autocomplete-popup');
if (!popup) {
  popup = document.createElement('div');
  popup.id = 'autocomplete-popup';
  popup.style.position = 'absolute';
  popup.style.display = 'none';
  popup.style.border = '1px solid #ccc';
  popup.style.backgroundColor = 'white';
  popup.style.maxHeight = '150px';
  popup.style.overflowY = 'auto';
  popup.style.zIndex = '9999';
  document.body.appendChild(popup);
}

let preview = document.createElement('div');
preview.id = 'autocomplete-preview';
document.body.appendChild(preview);

let gFocusedElement = null;
let ignoreBlur = false;

let gFormToAutocomplete = {};
let gLastFilledGuid = null;

let gShouldShowACByForm = new Map();

const ELIGIBLE_ELEMENT_TYPES = ["input", "select", "textarea", "div[contenteditable=\"true\"]"];

document.addEventListener('focus', async (event) => {
  console.log("Focused element:", event.target);
  const inputElement = event.target;

  // Hot-fix to Workaround for now: skip our own text area
  if (inputElement.id == "moz-ai-user-input-textarea") {
    return;
  }

  const tag = inputElement?.tagName?.toLowerCase();
  if (!["input", "select", "textarea"].includes(tag) &&
      !inputElement.isContentEditable) {
    return;
  }

  // Set a limitation when we trigger the autocomplete popup
  const form = inputElement.form ?? inputElement.ownerDocument?.documentElement;
  if (!form) {
    console.log("No form");
    return;
  }

  if (gFocusedElement === inputElement && gFormToAutocomplete[form]?.isOpen()) {
    console.log("autocomplete popup is already opened");
    return;
  }

  if (!gShouldShowACByForm.has(form)) {
    let elements;
    if (HTMLFormElement.isInstance(form)) {
      elements = Array.from(form.elements);
    } else {
      const selector = ELIGIBLE_ELEMENT_TYPES.join(",");
      console.log("selector:", selector);
      elements = Array.from(form.querySelectorAll(selector));
    }

    let shouldShow = elements.length >= 2;
    console.log("Show show?  this form has " + elements.length + " total eligible inputs.\n");
    gShouldShowACByForm.set(form, shouldShow);
    if (!shouldShow) {
      console.log("autocomplete popup is not shown for this form because it has less than 2 eligible inputs");
      return;
    }
  } else if (gShouldShowACByForm.get(form) === false) {
    return;
  }

  console.log("Eligible element focused:", inputElement);
  const text = await navigator.clipboard.readText();

  // Dimi: I forgot why we need to send the event here
  //browser.runtime.sendMessage({ msg: 'clipboard-changed', text });

  let ac = gFormToAutocomplete[form];
  const { version, entries } = await requestAutocompleteEntries();
  console.log("Version: " + version + " vs ac version: " + ac?.version);
  if (version != ac?.version) {
    ac = makeTwoLevelAutocomplete(inputElement, entries, {
      anchorOffsetX: 50, anchorOffsetY: 0,
      onPick(item, cat) {
        displayPreview(gFocusedElement, gGuidToFillResult[item.guid], { preview: false, clear: false});
        gLastFilledGuid = item.guid;
      },
      async onAnalyzeItem(item, cat, ctx) {
        console.log("onAnalyzeItem");
        if (item.payload.type === 'file' && item.payload.subtype === 'action') {
          try {
            ignoreBlur = true;
            const files = await pickFiles({ accept: '.pdf', multiple: false });
            if (!files || files.length === 0) {
              ctx?.setProgress?.(null); // picker cancelled — nothing to report
              return;
            }
            gFocusedElement?.focus();
            ctx?.setProgress?.({ sub: `Uploading ${files[0].name}…`, pct: 35 });
            const file = await readFile(files[0]);
            // Background reads the PDF (runPdfJS) and rebuilds the entries; await it
            // so "ready" only shows once parsing actually finishes.
            ctx?.setProgress?.({ sub: 'Reading PDF…', indet: true });
            await browser.runtime.sendMessage({ msg: 'file-uploaded', file });
            ctx?.setProgress?.({ sub: 'Added — ready to use', subClass: 'done' });
            // The background rebuilt its entries (new version), but this open
            // dropdown is still showing the old snapshot. Re-fetch and refresh
            // so the uploaded file actually appears and is usable. Brief pause
            // lets the success line register before the list re-renders.
            await new Promise(r => setTimeout(r, 600));
            const { entries } = await requestAutocompleteEntries();
            ac?.refreshEntries?.(entries);
          } catch (e) {
            console.error('File selection or upload failed:', e);
            ctx?.setProgress?.({ sub: 'Upload failed — try another file', subClass: 'err' });
            throw e;
          } finally {
            ignoreBlur = false;
          }
          return;
        } else if (item.payload.type === 'translate') {
          console.log("last fill:" + gGuidToFillResult[gLastFilledGuid]);
          const target = item.guid.split("translate-")[1];
          const res = browser.runtime.sendMessage({ msg: 'translate', item: gGuidToFillResult[gLastFilledGuid], target });
          return res;
        }

        const res = await browser.runtime.sendMessage({ msg: 'ai-analyze-item', item, category: cat, analyzedJson: gAnalyzedJson });
        return res;
      },
    });
    ac.version = version;
    gFormToAutocomplete[form] = ac;
    ac.open();
  } else {
    ac.reanchor(inputElement);
    ac.open();
  }

  gFocusedElement = inputElement;
  // Hide the popup when the input loses focus (blur event)
  inputElement.addEventListener('blur', function() {
    console.log("blur event fired for input");
    if (ignoreBlur) {
      console.log("ignore blur event");
      return;
    }
    setTimeout(function() {
      console.log("blur event timeout !!!")
      if (gFocusedElement != inputElement) {
        return;
      }
      ac?.close();
      gFocusedElement = null;
      // Add a delay to allow for click on the popup list items
      const popup = document.getElementById('autocomplete-popup');
      if (popup) {
        popup.style.display = 'none'; // Hide the popup when input loses focus
      }
    }, 150); // Slight delay to avoid popup closing when clicking on list items
  }, { once: true });
}, true);


// Step 1: Function to find the form containing the specified autofillId
function findFormByAutofillId(data, targetAutofillId) {
  // Iterate through all forms to find the form containing the target autofillId
  for (let form of data.forms) {
    for (let field of form.fields) {
      if (field.dataMozAutofillInspectId === targetAutofillId) {
        return form;  // Return the form containing the target field
      }
    }
  }
  return null;  // Return null if no matching form is found
}

// Function to display preview text (either on the input or a dedicated preview area)
function displayPreview(inputElement, suggestion, { preview = true, clear = false } = {}) {
  //console.log("suggestion: " + JSON.stringify(suggestion) + "\n");
  //const form = findFormByAutofillId(suggestion, inputElement.getAttribute('data-moz-autofill-inspect-id'));
  //if (!form) {
    //return; // If no form is found, do nothing
  //}

  for (const form of suggestion.forms) {
    form.fields.forEach(field => {
      const element = document.querySelector(`[data-moz-autofill-inspect-id="${field.dataMozAutofillInspectId}"]`);
      if  (!element) {
        return; // Skip if the element is not found
      }

      const isContentEditable = element.isContentEditable;
      const isInputLike = element instanceof HTMLInputElement ||
                          element instanceof HTMLTextAreaElement ||
                          element instanceof HTMLSelectElement;

      if (clear) {
        if ((preview && element.dataset.mozAutofillState === 'preview') ||
           (!preview && element.dataset.mozAutofillState === 'autofilled')) {

          // restore original value
          if (isInputLike) {
            element.value = element.dataset.mozDefaultValue || '';
          } else if (isContentEditable) {
            element.textContent = element.dataset.mozDefaultValue || '';
          }

          element.style.backgroundColor = element.dataset.mozDefaultBGValue || '';

          element.removeAttribute('data-moz-default-value');
          element.removeAttribute('data-moz-default-b-g-value');
          element.removeAttribute('data-moz-autofill-state');
        }
        return;
      } else if (preview && element.dataset.mozAutofillState === 'autofilled') {
        return;
      }

      const fillValue = field.fillValue || '';
      if (!fillValue) {
        return; // Skip if no suggestion is available
      }

      element.dataset.mozAutofillState = preview ? 'preview' : 'autofilled';
      if (!element.hasAttribute("data-moz-default-value")) {
        if (isInputLike) {
          element.dataset.mozDefaultValue = element.value;
        } else if (isContentEditable) {
          element.dataset.mozDefaultValue = element.textContent;
        }
        element.dataset.mozDefaultBGValue = element.style.backgroundColor;
      }

      if (isInputLike) {
        element.value = `${fillValue}`;
      } else if (isContentEditable) {
        // safest way to set content in contenteditable
        element.textContent = `${fillValue}`;
      }
      element.style.backgroundColor = '#e0f7fa'; // Change input background color
    });
  }
}

browser.runtime.onMessage.addListener((request, sender) => {
  if (request.msg === "ai-autofill-fields") {
    mlAutofillSuggestions = request.data;
  }
});

async function requestAutocompleteEntries() {
  const res = await browser.runtime.sendMessage({ msg: 'request-autocomplete-entries' });
  return res;
}

/**
 * Monitor clipboard changes on copy/cut events.
 */
// Read clipboard AFTER the system clipboard has been populated by the copy/cut
function readClipboardAfterTick(kind) {
  setTimeout(async () => {
    const text = await navigator.clipboard.readText();
    console.log('Clipboard changed:', kind, text);
    browser.runtime.sendMessage({ msg: 'clipboard-changed', text });
  }, 0);
}

document.addEventListener('copy', (e) => {
  readClipboardAfterTick('copy');
}, true);

document.addEventListener('cut', (e) => {
  readClipboardAfterTick('cut');
}, true);

async function captureFormSubmit(form, cause = { type: "unknown" }) {
  console.log("Form submitted:", form, cause);

  // Ensure we have the identifiers on all relevant elements
  document.querySelectorAll("input, select, iframe, textarea, div[contenteditable=\"true\"]").forEach((element) => {
    const INSPECT_ATTRIBUTE = "data-moz-autofill-inspect-id";
    let uuid = element.getAttribute(INSPECT_ATTRIBUTE);
    if (!uuid) {
      uuid = crypto.randomUUID();
      element.setAttribute(INSPECT_ATTRIBUTE, uuid);
    }
  });

  const fillValue = {};
  document.querySelectorAll("input").forEach(input => {
    fillValue[input.getAttribute("data-moz-autofill-inspect-id")] = input.value;
  });

  const url = location.href;          // or window.location.href
  const time = new Date().toISOString();  // ISO 8601 format
  browser.runtime.sendMessage({ msg: 'form-submitted', url, time, markup: simplifySingleForm(form), fillValue });
};

// 1. Capture normal submit events
document.addEventListener(
  "submit",
  async (ev) => {
    try {
      const form = ev.target;
      captureFormSubmit(form, { type: "submit_event", trusted: ev.isTrusted });
    } catch {}
  },
  true
);


// 2. Capture clicks on submit buttons
//document.addEventListener(
  //"click",
  //(ev) => {
    //try {
      //const btn = ev.target.closest?.("button, input[type='submit'], input[type='image']");
      //if (!btn) {
        //return;
      //}

      //const form = btn.form ?? btn.ownerDocument?.documentElement;
      //if (!form) {
        //return;
      //}
      //captureFormSubmit(form, {
        //type: "click",
        //buttonName: btn.name || null,
        //buttonValue: btn.value || null,
        //trusted: ev.isTrusted,
      //});
    //} catch {}
  //},
  //true
//);

browser.runtime.sendMessage({ msg: 'tab-changed' });
window.addEventListener("unload", () => {
  browser.runtime.sendMessage({ msg: 'tab-changed' });
});
