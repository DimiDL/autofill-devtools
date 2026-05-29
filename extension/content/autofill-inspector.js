/* This Source Code Form is subject to the terms of the Mozilla Public
 * License, v. 2.0. If a copy of the MPL was not distributed with this file,
 * You can obtain one at http://mozilla.org/MPL/2.0/. */

"use strict";

/* global html2canvas */

//import './libs/tesseract/tesseract.min.js';

//async function assertReachable(url) {
  //try {
    //const r = await fetch(url);
    //console.log('[CHECK]', r.status, url);
    //if (!r.ok) throw new Error(`HTTP ${r.status}`);
  //} catch (e) {
    //console.error('[CHECK FAIL]', url, e);
    //throw e;
  //}
//}

//(async () => {
  //const base = browser.runtime.getURL('libs/tesseract/');
  //await assertReachable(`${base}worker.min.js`);
  //await assertReachable(`${base}tesseract-core.wasm.js`);
  //await assertReachable(`${base}tesseract-core.wasm`);
  //await assertReachable(`${base}lang/eng.traineddata`);
  //const worker = await Tesseract.createWorker("eng", 1, {
    //workerPath: `${base}worker.min.js`,
    //corePath:   `${base}tesseract-core.wasm.js`,
    ////langPath:   `${base}lang/`,
    //workerBlobURL: false,
  //});
//})();


const CREDIT_CARD_TYPES = [
  "cc-name",
  "cc-given-name",
  "cc-additional-name",
  "cc-family-name",
  "cc-number",
  "cc-exp-month",
  "cc-exp-year",
  "cc-exp",
  "cc-type",
  "cc-csc",
];

const ADDRESS_TYPES = [
  "name",
  "given-name",
  "additional-name",
  "family-name",
  "organization",
  "email",
  "street-address",
  "address-line1",
  "address-line2",
  "address-line3",
  "address-level1",
  "address-level2",
  "address-level3",
  "address-streetname",
  "address-housenumber",
  "postal-code",
  "country",
  "country-name",
  "tel",
  "tel-country-code",
  "tel-national",
  "tel-area-code",
  "tel-local",
  "tel-local-prefix",
  "tel-local-suffix",
  "tel-extension",
];

/**
 * Finds the next index in an array that satisfies a given condition.
 *
 * @param {Array} array
 *        The array to search through.
 * @param {Integer} start
 *        The start index to start searching from.
 * @param {Integer} end
 *        The end of index to search
 * @param {compareFunc} condition
 *        A callback function to find the element.
 * @returns {Integer}
 *        The index of the next element that satisfies the condition, or the array length if none is found.
 */
function findNextIndex(array, start, end, compareFunc) {
  for (let i = start + 1; i < end; i++) {
    if (compareFunc(array[i])) {
      return i;
    }
  }
  return end;
}

/**
 * Finds a `td` element in the same row as a given `td`, identified by its ID.
 *
 * @param {HTMLTableCellElement} td
 *        The reference table cell element.
 * @param {string} id
 *        The ID of the target `td` element to find.
 * @returns {HTMLTableCellElement|null}
 *       The found `td` element, or `null` if not found.
 */
function findTdInSameRowById(td, id) {
  return td.closest("tr")?.querySelector(`td#${id}`);
}

/**
 * Retrieves all rows spanned by a given `td` element, based on its `rowSpan` attribute.
 *
 * @param {HTMLTableCellElement} td
 *        The reference table cell element.
 * @returns {HTMLTableRowElement[]}
 *        An array of rows spanned by the `td` element.
 */
function getSpannedRows(td) {
  const rowSpan = td.rowSpan;
  const currentRow = td.parentElement;
  const table = currentRow.parentElement;

  const rowIndex = Array.from(table.children).indexOf(currentRow);

  const spannedRows = [];
  for (let i = 0; i < rowSpan; i++) {
    const nextRow = table.children[rowIndex + i];
    if (nextRow) {
      spannedRows.push(nextRow);
    }
  }
  return spannedRows;
}

/**
 * Sends a message to the background script, including the current inspected tab's ID.
 *
 * @param {string} msg
 *        The message type or identifier.
 * @param {Object} request
 *        Additional data to send along with the message.
 */
function sendMessage(msg, request) {
  browser.runtime.sendMessage({
    msg,
    tabId: browser.devtools.inspectedWindow.tabId,
    ...request,
  });
}

// Keys used in browser.storage.local. These must match the keys read by
// prompt.js (LocalStorageKeys) in the background script.
const LocalStorageKeys = {
  OPENAI_API_KEY: "openai_api_key",
  OPENAI_AI_MODEL: "openai_ai_model",
};

class AutofillInspector {
  /**
   * Map that stores field names manually updated by their inspection IDs.
   * Key: inspection ID (string)
   * Value: updated field name (string)
   */
  #updateFieldDetailByInspectId = new Map();
  #originFieldNameByInspectId = new Map();
  #hasEverEdited = false;

  #settings = {
    // Setting to control whether we scroll the view to the hovered field.
    scrollHover: false,

    // Setting to control whether we include iframe when downloading the web page.
    includeIframe: true,
  };

  /**
   * Array contains the list of all inspected elements. This value
   * is set after calling `inspect` experiment API.
   */
  #inspectedFieldDetails = null;

  /**
   * Map that maintains a mapping between table row (`<tr>`) elements
   * and their corresponding field details.
   */
  #rowToFieldDetail = new Map();

  #buttonClickHandlers = [
    ["autofill-inspect-start-button", () => this.inspect()],
    ["autofill-inspect-element-button", () => this.onInspectElement()],
    ["autofill-screenshot-button", () => this.onScreenshot()],
    ["autofill-download-button", () => this.onDownloadPage()],
    ["autofill-edit-field-button", (event) => this.onEditFields(event)],
    ["autofill-generate-test-button", () => this.onGenerateReport()],
    ["autofill-ai-mode-open-tab-button", () => this.onAIModeQueryTabs()],
  ];

  #checkboxChangeHandlers = [
    ["autofill-enable-ai-mode-button", () => this.onAIModeEnable()],
    ["autofill-show-invisible-button", () => this.onFilterFields()],
    ["autofill-show-unknown-button", () => this.onFilterFields()],
    ["autofill-add-address-button", () => this.onAddOrRemoveTestRecord()],
    ["autofill-add-credit-card-button", () => this.onAddOrRemoveTestRecord()],
    ["autofill-ai-mode-upload-button", () => this.onAIModeUploadFile(event)],
    ["autofill-ai-mode-clipboard-checkbox", () => this.onAIModeClipboard()],
  ];

  #menuItemClickHandlers = [
    [
      "menuitem-scroll-hover",
      (event) => this.onSelectScrollWhenHover(event.target),
    ],
    [
      "menuitem-download-iframe",
      (event) => this.onSelectIncludeIframeWhenDownload(event.target),
    ],
    ["menuitem-configure-api", () => this.onConfigureApiKey()],
  ];

  /**
   * Array of <th> configuration of the header of inspect result table.
   */
  #tableHeaders = [
    { id: "col-form", text: "Form" },
    { id: "col-section", text: "Section" },
    { id: "col-frame", text: "Frame" },
    { id: "col-fieldName", text: "FieldName" },
    { id: "col-type", text: "Type" },
    { id: "col-reason", text: "Reason" },
    { id: "col-identifier", text: "Id/Name" },
    { id: "col-isVisible", text: "Visible" },
    { id: "col-part", text: "Part" },
    { id: "col-confidence", text: "Confidence" },
    { id: "col-requirement", text: "Requirement" },
    { id: "col-fillValue", text: "Fill Value" },
    { id: "col-fillSource", text: "Inferred Source" },
  ];

  constructor() {
    document.addEventListener("DOMContentLoaded", () => this.init(), {
      once: true,
    });
    // Handle requests from background script.
    browser.runtime.onMessage.addListener((request) => this.onMessage(request));
  }

  init() {
    // Helper to attach event listeners
    const addEventListeners = (root, handlers, eventType) => {
      for (const [id, handler] of handlers) {
        const element = root.getElementById(id);
        element?.addEventListener(eventType, (event) => handler(event));
      }
    };

    // Setup toolbar button and checkbox change handlers
    addEventListeners(document, this.#buttonClickHandlers, "click");
    addEventListeners(document, this.#checkboxChangeHandlers, "change");

    const setting = document.getElementById("autofill-setting-button");
    addEventListeners(setting.shadowRoot, this.#menuItemClickHandlers, "click");

    // Wire up the API configuration dialog.
    document
      .getElementById("api-config-form")
      .addEventListener("submit", (event) => this.onSaveApiConfig(event));
    document
      .getElementById("api-config-cancel")
      .addEventListener("click", () =>
        document.getElementById("api-config-dialog").close(),
      );

    // Setup inspect result table
    const headerRow = document.getElementById("form-analysis-head-row");
    headerRow.append(
      ...this.#tableHeaders.map((header) => {
        const th = document.createElement("th");
        th.id = header.id;
        th.className = "field-list-column";

        // eslint-disable-next-line no-unsanitized/property
        th.innerHTML = `<div>${header.text}</div>`;
        return th;
      }),
    );

    this.initSettingMenuItems();

    // Dimi: Tmp
    this.onAIModeEnable();
  }

  initSettingMenuItems() {
    const setting = document.getElementById("autofill-setting-button");

    let element = setting.shadowRoot.getElementById("menuitem-scroll-hover");
    this.onSelectScrollWhenHover(element, true);
    element = setting.shadowRoot.getElementById("menuitem-download-iframe");
    this.onSelectIncludeIframeWhenDownload(element, true);
  }

  /**
   * Process message from the background script
   */
  onMessage(request) {
    if (request.tabId != browser.devtools.inspectedWindow.tabId) {
      return;
    }

    switch (request.msg) {
      case "inspect-complete": {
        // Clone the field detail array
        this.#inspectedFieldDetails = Array.from(request.data, (item) => ({
          ...item,
        }));

        this.#inspectedFieldDetails.forEach((fd) =>
          this.#originFieldNameByInspectId.set(fd.inspectId, fd.fieldName),
        );
        this.#updateFieldsInfo(this.#inspectedFieldDetails);

        // Unblock those waiting for inspect results
        this.onInspectCompleteResolver?.();
        this.onInspectCompleteResolver = null;
        break;
      }
      case "notify-progress": {
        this.#updateProgress(request.progress);
        break;
      }
      case "query-tabs-complete": {
        this.#onAIModeOpenTabResult(request.results);
        break;
      }
      case "ai-response-complete": {
        const content = request.content;
        document.getElementById("text-output").textContent = content;
        dump("[Dimi]inspector see " + content + "\n");
      }
    }
  }

  inspect(triggerManually = true) {
    this.#inspectedFieldDetails = null;

    if (triggerManually) {
      this.#updateFieldDetailByInspectId.clear();
      this.#originFieldNameByInspectId.clear();
    }

    const aimode = document.getElementById("autofill-enable-ai-mode-button").checked;

    sendMessage("inspect", {
      changes: Array.from(this.#updateFieldDetailByInspectId.values()),
      aimode,
    });
  }

  async generateFill() {
    const files = [];
    this.#filelist.filter(file => file.checkbox.checked).forEach((file) => {
      files.push({type: file.type, text: file.result});
    });

    let clipboardText;
    if (document.getElementById("autofill-ai-mode-clipboard-checkbox").checked) {
      clipboardText = await navigator.clipboard.readText();
      console.log("Clipboard content:", clipboardText);
    }

    // Dimi
    let tabData;
    for (const tab of this.#tablist) {
      if (tab.checkbox.checked) {
        tabData = {
          title: tab.title,
          url: tab.url,
          innerText: tab.innerText,
        }
        break;
      }
    }
  }

  /**
   * Call devtools inspector API to inspect the selected element
   */
  onInspectElement() {
    // There might be multiple selected elements, we always inspect the first one.
    const row = document.querySelector("tr.selected");
    const fieldDetail = this.#rowToFieldDetail.get(row);
    const js = `
      (function() {
        const selector = '[data-moz-autofill-inspect-id="${fieldDetail.inspectId}"]'
        inspect(document.querySelector(selector));
      })();
    `;
    browser.devtools.inspectedWindow.eval(js).catch((e) => console.error(e));
  }

  async waitForInspect() {
    if (!this.#inspectedFieldDetails) {
      const waitForInspect = new Promise(
        (resolve) => (this.onInspectCompleteResolver = resolve),
      );
      this.inspect();
      await waitForInspect;
    }
  }

  async onScreenshot() {
    this.#updateProgress("exporting inspect result");
    await this.waitForInspect();

    const panelDataUrl = await this.#captureInspectorPanel();
    sendMessage("export-inspect", { panelDataUrl, saveAs: false });
  }

  async onDownloadPage() {
    this.#updateProgress("downloading page");
    await this.waitForInspect();
    await new Promise((resolve) => { setTimeout(resolve, 1000); });

    sendMessage("download-page", {
      fieldDetails: this.#inspectedFieldDetails,
      includeIframe: this.#settings.includeIframe,
    });
  }

  async onGenerateReport() {
    this.#updateProgress("generating report");
    await this.waitForInspect();
    await new Promise((resolve) => { setTimeout(resolve, 1000); });

    const panelDataUrl = await this.#captureInspectorPanel();
    sendMessage("generate-report", {
      panelDataUrl,
      fieldDetails: this.#inspectedFieldDetails,
      includeIframe: this.#settings.includeIframe,
    });
  }

  // - Different button icon so we know we need to apply
  // - Do not change FieldName size in edit mode
  async onEditFields(event) {
    await this.waitForInspect();

    const isEditing = event.target.classList.contains("editing");

    document.querySelectorAll("td#col-fieldName").forEach((tdFieldName) => {
      const tdReason = findTdInSameRowById(tdFieldName, `col-reason`);
      const tr = tdFieldName.closest("tr");
      const fieldDetail = this.#rowToFieldDetail.get(tr);

      if (isEditing) {
        const selectFieldName = tdFieldName.querySelector("select");
        const selectReason = tdReason.querySelector("select");

        // Apply the <select> value to <td>
        if (selectFieldName) {
          tdFieldName.textContent = selectFieldName.value;
          selectFieldName.remove();
        }
        if (selectReason) {
          tdReason.textContent = selectReason.value;
          selectReason.remove();
        }

        if (this.#hasEverEdited) {
          this.#hasEverEdited = false;
          this.inspect(false);
        }
      } else {
        // Clear the <td> state
        tdFieldName.classList.remove("changed");

        const select = this.#createSelectAndOptions(
          [...ADDRESS_TYPES, ...CREDIT_CARD_TYPES],
          tdFieldName.textContent,
        );

        this.#updateFieldNameSelect(select, fieldDetail);
        select.addEventListener("change", () => {
          this.#hasEverEdited = true;
          this.#updateFieldNameSelect(select, fieldDetail);
        });

        tdFieldName.innerHTML = "";
        tdFieldName.appendChild(select);
      }
    });

    event.target.classList.toggle("editing");
  }

  onSelectScrollWhenHover(target, init = false) {
    if (!init) {
      this.#settings.scrollHover = !this.#settings.scrollHover;
    }
    if (this.#settings.scrollHover) {
      target.classList.add("menuitem-selected");
    } else {
      target.classList.remove("menuitem-selected");
    }
  }

  onSelectIncludeIframeWhenDownload(target, init = false) {
    if (!init) {
      this.#settings.includeIframe = !this.#settings.includeIframe;
    }
    if (this.#settings.includeIframe) {
      target.classList.add("menuitem-selected");
    } else {
      target.classList.remove("menuitem-selected");
    }
  }

  /**
   * Opens the API configuration dialog, pre-filling the current values
   * stored in browser.storage.local.
   */
  async onConfigureApiKey() {
    const stored = await browser.storage.local.get([
      LocalStorageKeys.OPENAI_API_KEY,
      LocalStorageKeys.OPENAI_AI_MODEL,
    ]);

    document.getElementById("api-config-key").value =
      stored[LocalStorageKeys.OPENAI_API_KEY] || "";
    document.getElementById("api-config-model").value =
      stored[LocalStorageKeys.OPENAI_AI_MODEL] || "";

    const status = document.getElementById("api-config-status");
    status.hidden = true;
    status.textContent = "";

    document.getElementById("api-config-dialog").showModal();
  }

  /**
   * Persists the API key and model from the dialog into
   * browser.storage.local, where prompt.js reads them.
   */
  async onSaveApiConfig(event) {
    event.preventDefault();

    const key = document.getElementById("api-config-key").value.trim();
    const model = document.getElementById("api-config-model").value.trim();
    const status = document.getElementById("api-config-status");

    if (!key) {
      status.textContent = "API key cannot be empty.";
      status.hidden = false;
      return;
    }

    await browser.storage.local.set({
      [LocalStorageKeys.OPENAI_API_KEY]: key,
      [LocalStorageKeys.OPENAI_AI_MODEL]: model,
    });

    document.getElementById("api-config-dialog").close();
  }

  onAIModeEnable() {
    const checked = document.getElementById("autofill-enable-ai-mode-button").checked;
    const aiModePanel = document.getElementById("ai-mode-panel");
    const panel = document.querySelector('.field-list-container');
    if (checked) {
      aiModePanel.style.display = "block";
      panel.setAttribute('data-mode', "ai");
      //inspectPanel.style.display = "none";
    } else {
      aiModePanel.style.display = "none";
      panel.setAttribute('data-mode', "normal");
      //inspectPanel.style.display = "block";
    }
  }

  onFilterFields() {
    this.#updateFieldsInfo(this.#inspectedFieldDetails);
  }

  onAddOrRemoveTestRecord() {
    sendMessage("set-test-records", {
      address: document.getElementById("autofill-add-address-button").checked,
      creditcard: document.getElementById("autofill-add-credit-card-button")
        .checked,
    });
  }

  #addItemToList(obj) {
    const listContainer = document.getElementById("tab-list-container");

    // Create a list item
    const listItem = document.createElement("li");

    // Create checkbox element
    const checkbox = document.createElement("input");
    checkbox.type = "checkbox";
    checkbox.id = `item-checkbox-${obj.title}`;
    checkbox.classList.add("item-checkbox");

    // Create title element
    const title = document.createElement("span");
    title.classList.add("item-title");
    title.textContent = obj.title;
    title.title = obj.innerText || ''

    // Create URL element
    const url = document.createElement("a");
    url.classList.add("item-url");
    url.href = obj.url;
    url.title = obj.title;
    url.textContent = `(${obj.url})`;
    url.target = "_blank"; // Open link in a new tab

    // Append checkbox, title, and URL to list item
    const label = document.createElement("label");
    label.setAttribute("for", checkbox.id);

    // Append elements to list item
    listItem.appendChild(checkbox);
    listItem.appendChild(label);
    listItem.appendChild(title);
    listItem.appendChild(url);

    // Append list item to list container
    listContainer.appendChild(listItem);
    return checkbox;
  }

  #filelist = [];
  #tablist = [];

  #addFileToList(file, result) {
    const listContainer = document.getElementById("file-list-container");

    // Create a list item
    const listItem = document.createElement("li");

    // Create checkbox element
    const checkbox = document.createElement("input");
    checkbox.type = "checkbox";
    checkbox.id = `file-checkbox-${file.name}`;
    checkbox.classList.add("file-checkbox");

    // Create file name element
    const fileName = document.createElement("span");
    fileName.classList.add("file-item");
    fileName.textContent = file.name;

    // Append checkbox and file name to list item
    const label = document.createElement("label");
    label.setAttribute("for", checkbox.id);

    // Append elements to list item
    listItem.appendChild(checkbox);
    listItem.appendChild(label);
    listItem.appendChild(fileName);

    // Append list item to file list container
    listContainer.appendChild(listItem);

    return checkbox;
  }

  onAIModeQueryTabs() {
    const listContainer = document.getElementById("tab-list-container");
    listContainer.innerText = ""; // Clear the list before querying
    sendMessage("queryTabs");
  }

  #onAIModeOpenTabResult(resuts) {
    this.#tablist = [];
    resuts.forEach((tab) => {
      const data = {
        title: tab.title,
        url: tab.url,
        innerText: tab.innerText,
      };
      const checkbox = this.#addItemToList(data);
      this.#tablist.push({...data, checkbox});
    });
  }

  onAIModeUploadFile(event) {
    const file = event.target.files[0]; // Get the selected file

    if (!file) {
      alert("Please select a file.");
      return;
    }

    this.#updateProgress("Reading file: 0%")

    // Create a FileReader instance
    const reader = new FileReader();

    // Handle progress event during file reading
    reader.onprogress = (event) => {
      if (event.lengthComputable) {
        const percent = (event.loaded / event.total) * 100;
        this.#updateProgress(`Reading file: ${percent}%`);
      }
    };

    // When file reading is completed
    reader.onloadend = async (e) => {
      if (!file) {
        return;
      }
      if (file.type === 'application/pdf') {
        pdfjsLib.GlobalWorkerOptions.workerSrc = "./libs/pdf.worker.mjs";

        const arrayBuffer = e.target.result;
        const loadingTask = pdfjsLib.getDocument({ data: arrayBuffer });

        let textContent = '';
        loadingTask.promise.then((pdf) => {
          const totalPages = pdf.numPages;

          let pagePromises = [];
          for (let i = 1; i <= totalPages; i++) {
            pagePromises.push(pdf.getPage(i).then(page => {
              return page.getTextContent().then(text => {
                text.items.forEach(item => {
                  textContent += item.str + ' ';
                });
              });
            }));
          }

          Promise.all(pagePromises).then(() => {
            console.log('Text extracted:', textContent);

            // Add the file to the list with checkbox and file name
            const checkbox = this.#addFileToList(file, textContent);

            this.#filelist.push({
              checkbox,
              textContent
            });

            this.#updateProgress("File loaded successfully: " + file.name);
          });
        }, function(error) {
          this.#updateProgress("Error loading PDF: " + error.message);
        });
      }
    };

    // Handle file reading errors
    reader.onerror = () =>{
      this.#updateProgress(`Error reading file: ${reader.error.message}`);
    };

    // Read the file as Data URL (for images or other files)
    reader.readAsArrayBuffer(file);
    //reader.readAsDataURL(file);
  }

  async onAIModeClipboard() {
    const element = document.getElementById("autofill-ai-mode-clipboard-checkbox");
    if (element.checked) {
      const text = await navigator.clipboard.readText();
      document.getElementById("autofill-ai-mode-clipboard-label").textContent =
        `Clipboard Text:${text}`;
    }
  }
  /**
   * Private Functions
   */
  async #captureInspectorPanel() {
    // TODO: Can we move this to the background script?
    // Use html2Canvas to screenshot
    const element = document.querySelector(".autofill-panel");
    const width = element.scrollWidth;
    const height =
      document.querySelector(".devtools-toolbar").scrollHeight +
      document.querySelector(".field-list-scroll").scrollHeight;

    const canvas = await html2canvas(element, {
      allowTaint: true,
      useCORS: true,
      x: 0,
      y: 0,
      width,
      height,
      windowHeight: height,
    });

    return canvas.toDataURL("image/png");
  }

  #updateProgress(progressText) {
    const element = document.querySelector(".autofill-progress-status");
    element.textContent = progressText;
  }

  #fieldDetailToColumnValue(columnId, fieldDetail) {
    const regex = /^col-(.*)$/;
    const fieldName = columnId.match(regex)[1];
    return fieldDetail[fieldName];
  }

  #scrollIntoView(fieldDetail) {
    if (this.#settings.scrollHover) {
      sendMessage("scroll-to", { fieldDetail });
    }
  }

  #addHighlightOverlay(type, fieldDetails) {
    sendMessage("highlight", { type, fieldDetails });
  }

  // Type should be either `select` or `hover`
  #removeHighlightOverlay(type, fieldDetails) {
    sendMessage("remove-highlight", { type, fieldDetails });
  }

  #createRowFromFieldDetail(fieldDetail) {
    const tr = document.createElement("tr");
    tr.classList.add("field-list-item");
    if (!fieldDetail.isVisible) {
      tr.classList.add("invisible");
    }
    if (!fieldDetail.fieldName) {
      tr.classList.add("unknown");
    }

    // Setup the mouse over handler for this row
    this.#rowToFieldDetail.set(tr, fieldDetail);
    this.#setupRowMouseOver(tr, fieldDetail);
    return tr;
  }

  #setupRowMouseOver(tr, fieldDetail) {
    tr.addEventListener("mouseover", (event) => {
      event.preventDefault();
      let rows;
      if (event.target.hasAttribute("rowspan")) {
        tr.classList.add("className", "autofill-hide-highlight");
        rows = getSpannedRows(event.target);
      } else {
        rows = [tr];
      }

      this.#scrollIntoView(fieldDetail);
      this.#addHighlightOverlay(
        "hover",
        rows.map((r) => this.#rowToFieldDetail.get(r)),
      );
    });

    tr.addEventListener("mouseout", (event) => {
      event.preventDefault();
      let rows;
      if (event.target.hasAttribute("rowspan")) {
        tr.classList.remove("className", "autofill-hide-highlight");
        rows = getSpannedRows(event.target);
      } else {
        rows = [tr];
      }

      this.#removeHighlightOverlay(
        "hover",
        rows.map((r) => this.#rowToFieldDetail.get(r)),
      );
    });
  }

  #getDisplayedFields(fieldDetails) {
    if (!fieldDetails) {
      return [];
    }

    const showInvisible = document.getElementById(
      "autofill-show-invisible-button",
    ).checked;
    const showUnknown = document.getElementById(
      "autofill-show-unknown-button",
    ).checked;
    return fieldDetails.filter((fieldDetail) => {
      if (!fieldDetail.isVisible && !showInvisible) {
        return false;
      }
      if (!fieldDetail.fieldName && !showUnknown) {
        return false;
      }
      return true;
    });
  }

  /**
   * Update the inpsected result table
   *
   * @param <Array> fieldDetails
   *        The inspected result
   */
  #updateFieldsInfo(fieldDetails) {
    // Clear the previous result before updating.
    this.#rowToFieldDetail.clear();
    const tbody = document.getElementById("form-analysis-table-body");
    while (tbody.firstChild) {
      tbody.firstChild.remove();
    }

    const columns = document.getElementById(
      "form-analysis-head-row",
    ).childNodes;

    // Use row span for fields that belong to the same form, section, or frame
    // We need to calculate the span count for each case.
    let formSpanBoundary;
    let sectionSpanBoundary;
    let frameSpanBoundary;

    let nthSection = -1;

    fieldDetails = this.#getDisplayedFields(fieldDetails);
    fieldDetails.forEach((fieldDetail, index) => {
      const tr = this.#createRowFromFieldDetail(fieldDetail);

      for (const column of columns) {
        if (!column.id) {
          continue;
        }
        const td = document.createElement("td");
        td.id = column.id;
        td.className = "field-list-column";

        // Handle Columns that might span rows.
        if (column.id == "col-form") {
          if (formSpanBoundary && index < formSpanBoundary) {
            continue;
          }
          formSpanBoundary = findNextIndex(
            fieldDetails,
            index,
            fieldDetails.length,
            (compare) => fieldDetail.formIndex != compare.formIndex,
          );
          td.rowSpan = formSpanBoundary - index;
        } else if (column.id == "col-section") {
          if (sectionSpanBoundary && index < sectionSpanBoundary) {
            continue;
          }
          sectionSpanBoundary = findNextIndex(
            fieldDetails,
            index,
            formSpanBoundary,
            (compare) => fieldDetail.sectionIndex != compare.sectionIndex,
          );
          td.rowSpan = sectionSpanBoundary - index;
          nthSection++;
        } else if (column.id == "col-frame") {
          if (frameSpanBoundary && index < frameSpanBoundary) {
            continue;
          }
          frameSpanBoundary = findNextIndex(
            fieldDetails,
            index,
            sectionSpanBoundary,
            (compare) =>
              fieldDetail.browsingContextId != compare.browsingContextId,
          );
          td.rowSpan = frameSpanBoundary - index;
        } else {
          // For non-spanned rows, changes its style when the field is invisible
          if (!fieldDetail.isVisible) {
            td.classList.add("autofill-invisible-field");
          }
          if (nthSection % 2) {
            tr.classList.add("autofill-section-even");
          }
        }

        // Set Style.
        if (column.id == "col-section") {
          if (fieldDetail.formType) {
            td.appendChild(document.createTextNode(`${fieldDetail.formType}(${fieldDetail.formDescription})`));
          } else {
            fieldDetail.fieldName.startsWith("cc-")
              ? td.classList.add("field-credit-card-icon")
              : td.classList.add("field-address-icon");
          }
        } else if (column.id == "col-fieldName") {
          // Show different style for fields that we have edited its field name manually.
          this.#originFieldNameByInspectId.get(fieldDetail.inspectId) !=
          fieldDetail.fieldName
            ? td.classList.add("changed")
            : td.classList.remove("changed");
        }

        // Set Text for non-icon fields.
        if (!["col-form", "col-section"].includes(column.id)) {
          const text = this.#fieldDetailToColumnValue(column.id, fieldDetail);
          td.appendChild(document.createTextNode(text));
        }
        tr.appendChild(td);
      }
      tbody.appendChild(tr);
    });

    document.querySelectorAll(".field-list-table tr").forEach((tr) => {
      tr.addEventListener("click", (event) => {
        const rows = event.target.hasAttribute("rowspan")
          ? getSpannedRows(event.target)
          : [tr];

        let remove = [];
        let add = [];
        for (const row of rows) {
          row.classList.contains("selected")
            ? remove.push(this.#rowToFieldDetail.get(row))
            : add.push(this.#rowToFieldDetail.get(row));
          row.classList.toggle("selected");
        }
        this.#removeHighlightOverlay("select", remove);
        this.#addHighlightOverlay("select", add);
      });
    });
  }

  #createSelectAndOptions(options, defaultValue) {
    const select = document.createElement("select");
    select.addEventListener("click", (event) => event.stopPropagation());

    options.forEach((option) => {
      const element = document.createElement("option");
      element.value = option;
      element.textContent = option;
      if (defaultValue === option) {
        // Move the matched <select> to the first one
        select.insertBefore(element, select.firstChild);
        element.selected = true;
      } else {
        select.appendChild(element);
      }
    });
    return select;
  }

  #updateFieldNameSelect(element, fieldDetail) {
    const originFieldName = this.#originFieldNameByInspectId.get(
      fieldDetail.inspectId,
    );

    if (element.value != originFieldName) {
      this.#updateFieldDetailByInspectId.set(fieldDetail.inspectId, {
        inspectId: fieldDetail.inspectId,
        fieldName: element.value,
      });
      element.classList.add("changed");
    } else {
      this.#updateFieldDetailByInspectId.delete(fieldDetail.inspectId);
      element.classList.remove("changed");
    }
  }
}

new AutofillInspector();
