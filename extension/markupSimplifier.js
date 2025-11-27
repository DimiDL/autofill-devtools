/**
 * This file is wrapped in `if (!window.__simplifyMarkup)` because content-script
 * injections in the same tab share the same JS world. Injecting this file more
 * than once would re-declare all top-level `const` and `function` definitions,
 * causing errors like "redeclaration of const …".
 *
 * By guarding the initialization, the script becomes safe to inject multiple
 * times: the helpers are defined only once and `window.__simplifyMarkup` acts as
 * a stable singleton API for later executeScript calls.
 */
if (!window.__simplifyMarkup) {
  (function () {
    // Minimal DOM -> JSON (no options, no trimming, no shortening, no comment)

    const HANDLERS = {
      [Node.ELEMENT_NODE]: serializeElement,
      [Node.TEXT_NODE]: serializeText,
      // Comment intentionally not handled (ignored)
    };

    function serializeElement(el, serialize) {
      const attrs = {};
      for (const a of el.attributes) {
        attrs[a.name] = a.value;
      }

      const children = [];
      for (const child of el.childNodes) {
        const out = serialize(child);
        if (out !== null) children.push(out);
      }

      const node = {
        k: "e",
        n: el.tagName.toLowerCase(),
      };

      if (Object.keys(attrs).length > 0) {
        node.a = attrs;
      }
      if (children.length > 0) {
        node.c = children;
      }

      return node;
    }

    function serializeText(node) {
      const text = node.textContent || "";

      // Keep *all* text nodes, even whitespace-only
      return { k: "t", v: text };
    }

    function serializeNode(node) {
      const handler = HANDLERS[node.nodeType];
      return handler ? handler(node, serializeNode) : null;
    }

    /**
     * Convert a DOM node to JSON.
     * No options, no filtering, no trimming.
     */
    function domNodeToJson(root) {
      const base =
        root.nodeType === Node.DOCUMENT_NODE
          ? root.documentElement
          : root;

      return serializeNode(base);
    }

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

    function simplifyMarkup(element) {
      console.log("calling simplifyMarkup");
      let forms = HTMLFormElement.isInstance(element)
        ? [element]
        : Array.from(document.querySelectorAll("form"));
      forms = forms.filter(form => {
        // Skip forms that are not actually visible on the page.
        return form.checkVisibility({
            visibilityProperty: true,
            opacityProperty: true,
            contentVisibilityAuto: true,
          });
      })
      if (!forms.length) {
        console.log("No Form");
        forms = [document.documentElement];
      }
      console.log("calling simplifyMarkup: " + forms.length + " forms found");

      //const res = {
        //k: "e",
        //n: "document",
        //c: forms.map(form => simplifySingleForm(form)).filter(s => s), // drop empty forms
      //};
      //const ret = JSON.stringify(res);
      //console.log("Simplified markup JSON:", ret);
      //return ret;
      const html = forms
        .map(form => simplifySingleForm(form))
        .filter(s => s) // drop empty strings from invisible forms
        .join("\n");

      return html;
    }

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

      //const json = domNodeToJson(clone);
      //return json;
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

    window.__simplifyMarkup = simplifyMarkup;
  })();
}
