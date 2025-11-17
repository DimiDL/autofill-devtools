/* This Source Code Form is subject to the terms of the Mozilla Public
 * License, v. 2.0. If a copy of the MPL was not distributed with this file,
 * You can obtain one at http://mozilla.org/MPL/2.0/. */

"use strict";

async function runPdfJS(arrayBuffer) {
  const url = browser.runtime.getURL("/libs/pdf.mjs");

  // eslint-disable-next-line no-unsanitized/method
  await import(url);
  pdfjsLib.GlobalWorkerOptions.workerSrc = "./libs/pdf.worker.mjs";

  const pdf = await pdfjsLib.getDocument({ data: arrayBuffer }).promise;

  const pageTexts = await Promise.all(
    Array.from({ length: pdf.numPages }, async (_, idx) => {
      const page = await pdf.getPage(idx + 1);
      const { items } = await page.getTextContent();
      return items.map(it => it.str).join(" ");
    })
  );

  const textContent = pageTexts.join(" ");
  console.log("Text extracted:", textContent);
  return textContent;
}

// --- SHA-256 (hex) of a string ---
async function sha256Hex(str) {
  const enc = new TextEncoder().encode(str);
  const buf = await crypto.subtle.digest('SHA-256', enc);
  return [...new Uint8Array(buf)].map(b => b.toString(16).padStart(2, '0')).join('');
}

// --- IndexedDB boilerplate ---
function openDB() {
  return new Promise((res, rej) => {
    const req = indexedDB.open('openai-string-cache', 1);
    req.onupgradeneeded = () => {
      const db = req.result;
      const store = db.createObjectStore('texts', { keyPath: 'key' });
      store.createIndex('expiresAt', 'expiresAt');
      store.createIndex('lastAccess', 'lastAccess');
    };
    req.onsuccess = () => res(req.result);
    req.onerror = () => rej(req.error);
  });
}

async function idbGet(key) {
  const db = await openDB();
  return new Promise((res, rej) => {
    const tx = db.transaction('texts', 'readonly');
    const req = tx.objectStore('texts').get(key);
    req.onsuccess = () => res(req.result || null);
    req.onerror = () => rej(req.error);
  });
}

async function idbPut(rec) {
  const db = await openDB();
  return new Promise((res, rej) => {
    const tx = db.transaction('texts', 'readwrite');
    tx.objectStore('texts').put(rec);
    tx.oncomplete = () => res();
    tx.onerror = () => rej(tx.error);
  });
}

// --- Public helpers (STRING IN / STRING OUT) ---

// Build a cache key from prompt + optional model/options tag
async function buildKey({ prompt, tag = '' }) {
  const composite = `${tag}::${prompt}`;
  return sha256Hex(composite);
}

// Get cached string (returns string or null)
async function cacheGetString(key) {
  const row = await idbGet(key);
  const now = Date.now();
  if (row && (!row.expiresAt || row.expiresAt > now)) {
    row.lastAccess = now;
    idbPut(row).catch(()=>{});
    return row.text; // string
  }
  return null;
}

// Put string into cache
async function cachePutString(key, text, { ttlMs = 0 } = {}) {
  const now = Date.now();
  const rec = {
    key,
    text,                 // string payload
    createdAt: now,
    lastAccess: now,
    expiresAt: ttlMs > 0 ? now + ttlMs : 0
  };
  await idbPut(rec);
  return rec;
}

/* global JSZip */
let gCopiedTextArray = [];
let gTabs = [];
let gUploadedFileArray = [];
let gFormHistory = [];

function buildUserData(data) {
  const userData = { sources: [] };
  if (data.clipboardText) {
    userData.sources.push({
      sourceType: "clipboard",
      data: data.clipboardText,
    });
    return userData;
  }

  if (data.files && data.files.length > 0) {
    for (const file of data.files) {
      userData.sources.push({
        sourceType: "user upload pdf file",
        data: file.text,
      });
    }
    return userData;
  }

  if (data.tabData) {
    userData.sources.push({
      sourceType: "user opened tab",
      data: JSON.stringify({
        url: data.tabData.url,
        title: data.tabData.title,
        innerText: data.tabData.innerText,
      }),
    })
    return userData;
  }

  if (data.history) {
    data.history.forEach((historyItem) => {
      userData.sources.push({
        sourceType: "user submitted forms",
        data: historyItem,
      })
    });
    return userData;
  }

  userData.sources.push({
    sourceType: "user stored addreseses",
    data: {
      "name": "John Doe",
      "birthday": "1990-03-03",
      organization: "World Wide Web Consortium",
      "street-address": "32 Vassar Street\nMIT Room 32-G524",
      "address-level2": "Cambridge",
      "address-level1": "MA",
      "postal-code": "02139",
      country: "US",
      tel: "+16172535702",
      email: "timbl@w3.org",
    },
  });
  userData.sources.push({
    sourceType: "user stored addreseses",
    data: {
      "name": "Alice Doe",
      "birthday": "2016-01-01",
    },
  });
  userData.sources.push({
    sourceType: "user stored addreseses",
    data: {
      "name": "Ben Doe",
      "birthday": "2018-06-06",
    },
  });
  userData.sources.push({
    sourceType: "user stored addreseses",
    data: {
      "name": "Emily Miller",
      "birthday": "1991-03-03",
    },
  });
  userData.sources.push({
    sourceType: "user stored credit cards",
    data: {
      "cc-number": "4111111111111111",
      "cc-exp": "12/25",
      "cc-csc": "123",
      "cc-name": "John Doe"
    },
  });

  return userData;
}

function constructFillPrompt(params, userRequest) {
  return `
You are given:
1) An analyzed JSON object describing forms and fields (from a previous step) in the following line:
analyzedJson: ${JSON.stringify(params.analyzedJson)}

2) userData: a structured, multi-source object with an array "sources", each containing:
   - sourceType (clipboard|upload|history|persistent|opened tab|other), and data (arbitrary text/JSON). the data is in the following line:
userData: ${JSON.stringify(params.userData)}

3) userRequest: A conversational sentence or question written by the user. Treat userRequest as a chat-style message expressing what the user wants to say. Use this to guide your filling decisions. the userRequest is in the following line:
userRequest: ${userRequest}

Your task:
For each field in the analyzed JSON object, add "fillValue" according to the provided user data. Output JSON only, no explanations.

Filling rules:
- Decompose data when needed. Examples:
  - "John Doe" → Given Name: "John", Family Name: "Doe".
  - "12/25" or "2025-12" → Expiry Month: "12", Expiry Year: "25" (2-digit) or "2025" (4-digit if the site’s pattern clearly requires it).
  - Address strings → split into Address Line(s), City, State/Province/Region, Postal Code, Country when possible.
- Normalize where obvious (trim spaces, standard email/phone formats if clearly derivable). Do NOT change semantics.
- If multiple candidate values exist, choose the most precise/semantically correct for the field type.
- If there is no relevant information that matches or can be derived, set "fillValue" to "" (empty string).
- Do NOT add or remove fields; preserve structure, order, and all existing keys. Only add "fillValue" to each field object.
- You MAY infer the filling value from the provided data. For example, an address string without country code, you can derive the country code from the address and fill the country field if exists. The filled value should follow the language of the inferred source.

Notes:
- Prefer explicit matches (labels, names, surrounding context if provided in analysis). If ambiguous, leave "fillValue" = "".
- Do NOT hallucinate values (e.g., do not generate a phone number).
- Keep all "dataMozAutofillInspectId" values unchanged.
- The language of output data should be based on the language of the user data.

Output format (JSON only):
{
  "forms": [
    {
      "formType": "<copied from input>",
      "fields": [
        {
          "fieldType": "<copied from input>",
          "requirement": "<copied from input>",
          "dataMozAutofillInspectId": "<copied from input>",
          "fillValue": "<derived string or empty string>"
          "fillSource": "<sourceType from userData.sources>"
        }
      ]
    }
  ]
}
`;
}

function constructAnalyzePrompt(params) {
  return `You are provided with a webpage's HTML markup. Please analyze the page to identify any forms, their types, and the fillable fields within them.
1. Identify Forms:
   Count the number of forms on the page and determine the type of each form (e.g., Address, Credit Card, Job Application, etc.).
2. Extract Provided Data:
   Extract relevant values from the provided data, for example:
     - If the provided data represents a date (e.g., expiry data="12/25"), try to autofill fields such as expiry month with 12 and expiry year with 25.
     - If the data represents a name, email, or phone number, try to autofill relevant fields that match those categories.
     - If the data is in a structured format (e.g., address="123 Main St"), map the appropriate parts of the address (e.g., street name, city, zip code) to the corresponding fields in the form.
3. Identify Fields:
   For each form, list all the input, textarea, select, and div with contenteditable attribute fields that have "data-moz-autofill-inspect-id" attribute, if the attribute doesn't exist, omit the field. For each field:
   - Classify the field (e.g., Name, Email, Phone Number, Date of Birth, etc.) based on the content.
   - If the field type is unknown, label it as Unknown.
   - For each field, collect requirement description by looking at user-visible instructions (label, placeholder, aria text, nearby hints/help/error/legend). Requirement refers to format or size restriction for the field, not the field type. Do not include signals from HTML attribute like "required", "pattern", "maxlength", etc.

4. Output Format:
Provide the result in the following JSON format:
{
  "forms": [
    {
      "formType": "A short description of the form type, e.g., 'Address', 'Credit Card', 'Passport', 'Job Application', etc.",
      "formDescription": "A short description for the purpose of the form, e.q, 'Sign up for a newsletter', 'shiping address', 'payment', etc. Dont' include what fields are collected'. If unclear, use an empty string.",
      "fields": [
        {
          "fieldType": "Credit Card",
          "requirement": "", // from "requirement" attribute
          "dataMozAutofillInspectId": "70D98D88-AC16-4293-80F3-511BE73AF7D1", // from "data-moz-autofill-inspect-id" attribute
        },
        {
          "fieldType": "Expiry Date",
          "requirement": ["mm/yy"], // from "requirement" attribute
          "dataMozAutofillInspectId": "A35DDAA3-DD02-46AA-A783-66C49238EDCF",
        },
      ]
    }
  ]
}

Provided Information:
  - HTML markup of the webpage: ${params.pageMarkup}
`;
}

function constructSubmitPrompt(params) {
  return `You are provided with information related to a form user submitted . Please analyze the data and return a json object.
1. Input Data contains markup of the form users submitted. value filled by the user is in 'value', 'checked', or 'selected' attribute

2. Output Format:
Provide the result in the following JSON format:
{
  "forms": [
    {
      "formType": "A short description of the form type, e.g., 'Address', 'Credit Card', 'Passport', 'Job Application', etc.",
      "formDescription": "A short description of the intention of this form, e.g. 'Book a flight to Berlin', 'Book a snowboarding course for John Doe', 'Sign-up a news letter form', etc.",
      "fields": [
        {
          "fieldType": "Credit Card",
          "value": "", // User filled value
        },
        {
          "fieldType": "Expiry Date",
          "value": "", // User filled value
        },
      ]
    }
  ]
}

Provided Information:
  - HTML markup of the form: ${params.markup}
`;
}

function constructTranslateFillPrompt(params, targetLanguage) {
  return `
You are given an analyzed JSON object describing forms and fields in the following line:
analyzedJson: ${JSON.stringify(params)}

Your task is to translate the 'fillValue' fields into ${targetLanguage}.
The output format should be the same JSON structure, but with 'fillValue' fields translated.
`;
}

let conversationHistory = [
  {
    "role": 'system',
    "content": `You are a field autofill assistant. Follow the user instructions exactly.
    Return output as JSON only. No explanations, no extra text, no Markdown. If a value is unknown, use an empty string (""). Do not echo or summarize the HTML. The response should be a valid JSON object`
    //"content": `You are a field autofill assistant. Follow the user instructions exactly.
    //Return output as JSON only and the explanations why a field is filled or not filled`
  }
];

async function getOpenAIResponse(prompt) {
  try {
    //const { openai_api_key, openai_ai_model } = await browser.storage.local.get(
      //[LocalStorageKeys.OPENAI_API_KEY, LocalStorageKeys.OPENAI_AI_MODEL]
    //)
    let openai_ai_model;
    const model = openai_ai_model || 'gpt-4o';
    prompt = prompt || 'What is the capital of France?';

    const tag = model;
    const key = await buildKey({ prompt, tag });
    let content = await cacheGetString(key);

    if (!content) {
      const openai_api_key = "REDACTED_OPENAI_KEY";
      console.log("[Dimi]send completion request to OpenAI >>\n");
      const response = await fetch('https://api.openai.com/v1/chat/completions', {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          Authorization: `Bearer ${openai_api_key || ''}`,
        },
        body: JSON.stringify({
          model,
          messages: [
            {
              role: 'system',
              content: `${conversationHistory[0].content}`
            },
            { role: 'user', content: prompt },
          ],
          temperature: 0.7,
        }),
      })
      console.log("[Dimi]send completion request to OpenAI <<\n");

      const data = await response.json()
      content = data.choices[0].message.content
      console.log("[Dimi]getOPenAIResponse usage is " + JSON.stringify(data.usage) + "\n");

      const ttlMs = Number(60 * 60 * 1000); // default 1h
      await cachePutString(key, content, { ttlMs });
    } else {
      console.log("[Dimi]getOPenAIResponse cache hit\n");
    }

    content = content.replace(/^`+|`+$/g, '');
    content = content.replace(/^json|^`+|`+$/g, '');

    console.log("[Dimi]getOPenAIResponse response is " + content + "\n");
    return JSON.parse(content);
  } catch (error) {
    console.log("[Dimi]getOPenAIResponse error " + error + "\n");
    console.error('Error fetching OpenAI response:', error)
  }
}

/**
 * Sends a progress notification message to the inspector panel.
 *
 * @param {number} tabId
 *        The ID of the inspected tab where progress is being notified.
 * @param {String} progress
 *        The current progress string.
 */
async function notifyProgress(tabId, progress) {
  try {
    await browser.runtime.sendMessage({
      msg: "notify-progress",
      tabId,
      progress,
    });
  } catch {

  }
}

/**
 * Retrieves the hostname of a tab based on its ID.
 *
 * @param {number} tabId
 *        The ID of the tab to retrieve the hostname for.
 * @returns {Promise<string>}
 *          A promise that resolves to the hostname of the tab's URL.
 */
async function getHostNameByTabId(tabId) {
  const tab = await browser.tabs.get(tabId);
  const urlObj = new URL(tab.url);
  return urlObj.hostname;
}

/**
 * Loads a file from the extension's directory and parses it based on its type or extension.
 *
 * @param {string} filename
 *        The name or path of the file to load.
 * @param {string|null} [type=null]
 *        The expected return type ('blob', or inferred from file extension like 'json' or 'text').
 * @returns {Promise<string|Object|Blob>}
 *        A promise that resolves to the file content (text, JSON object, or Blob).
 */
async function loadFile(filename, type = null) {
  let data;
  try {
    const url = browser.runtime.getURL(filename);
    const response = await fetch(url);

    if (!response.ok) {
      throw new Error("Network response was not ok " + response.statusText);
    }

    const extension = url.split(".").pop().toLowerCase();
    if (type == "blob") {
      data = await response.blob();
    } else if (extension === "json") {
      data = await response.json();
    } else {
      data = await response.text();
    }
  } catch (error) {
    console.error("Failed to load JSON data:", error);
  }

  return data;
}

/**
 * Converts a data URL to a Blob object.
 *
 * @param {string} url
 *        The data URL to convert (e.g., "data:image/png;base64,...").
 * @returns {Blob}
 *        A Blob object representing the binary data.
 */
function dataURLToBlob(url) {
  const binary = atob(url.split(",", 2)[1]); // Decode base64 data
  let contentType = url.split(",", 1)[0]; // Extract the content type
  contentType = contentType.split(";", 1)[0].split(":", 2)[1];

  // Default to "image/png" if the content type is not supported
  if (contentType !== "image/png" && contentType !== "image/jpeg") {
    contentType = "image/png";
  }

  // Convert binary string to Uint8Array
  const data = Uint8Array.from(binary, (char) => char.charCodeAt(0));

  // Create and return a Blob
  return new Blob([data], { type: contentType });
}

/**
 * Downloads a file using the browser's downloads API.
 *
 * @param {string} filename
 *        The name to save the downloaded file as.
 * @param {Blob} blob
 *        The Blob object representing the file content.
 * @param {boolean} [saveAs=true]
 *        Whether to prompt the "Save As" dialog.
 */
async function download(filename, blob, saveAs = true) {
  // Trigger download with a save-as dialog
  const url = URL.createObjectURL(blob);
  try {
    await browser.downloads.download({ url, filename, saveAs });
  } finally {
    // Clean up the Blob URL after download
    URL.revokeObjectURL(url);
  }
}

/**
 * Compresses a list of files into a ZIP archive and triggers a download.
 *
 * @param {Array<{ filename: string, blob: Blob }>} files
 *        Array of file objects to include in the ZIP archive.
 *        Each object must have a `filename` and a `blob` property.
 * @param {string} host
 *        The host name to include in the ZIP file's name.
 * @param {string} prefix
 *        A prefix to include in the ZIP file's name.
 */
async function zipAndDownload(files, host, prefix) {
  const url = browser.runtime.getURL("/libs/jszip.js");

  // eslint-disable-next-line no-unsanitized/method
  await import(url);
  const zip = JSZip();
  for (const file of files) {
    zip.file(file.filename, file.blob);
  }
  const blob = await zip.generateAsync({ type: "blob" });
  download(`${prefix}-${host}.zip`, blob);
}

class HighlightFeature {
  /**
   * Scrolls an element into view.
   *
   * @param {number} tabId
   *        The ID of the tab where the element is in.
   * @param {Object} fieldDetail
   *        The details of the field to scroll into view.
   */
  static scrollIntoView(tabId, fieldDetail) {
    const { inspectId, frameId } = fieldDetail;
    browser.scripting.executeScript({
      target: {
        tabId,
        frameIds: [frameId],
      },
      func: (aInspectId) => {
        const selector = `[data-moz-autofill-inspect-id="${aInspectId}"]`;
        const element = document.querySelector(selector);
        if (!element) {
          return;
        }
        const rect = element.getBoundingClientRect();
        const isInViewport =
          rect.top >= 0 &&
          rect.left >= 0 &&
          rect.bottom <=
            (window.innerHeight || document.documentElement.clientHeight) &&
          rect.right <=
            (window.innerWidth || document.documentElement.clientWidth);

        if (!isInViewport) {
          element.scrollIntoView({
            behavior: "smooth",
            block: "center",
            inline: "nearest",
          });
        }
      },
      args: [inspectId],
    });
  }

  /**
   * Adds highlight overlays to elements.
   *
   * @param {number} tabId
   *        The ID of the tab where the element is in.
   * @param {string} type
   *        The type of highlight. Either `select` or `hover`.
   * @param {Array<Object>} fieldDetails
   *        An array of field details of elements to highlight.
   */
  static async addHighlightOverlay(tabId, type, fieldDetails) {
    const frames = await browser.webNavigation.getAllFrames({ tabId });
    for (const frame of frames) {
      const inspectIds = fieldDetails
        .filter((fd) => fd.frameId == frame.frameId)
        .map((fd) => fd.inspectId);
      browser.scripting.executeScript({
        target: {
          tabId,
          frameIds: [frame.frameId],
        },
        func: (aType, aInspectIds) => {
          aInspectIds.forEach((inspectId) => {
            const color = aType == "select" ? "blue" : "red";
            const bgColor =
              aType == "select"
                ? "rgba(0, 0, 255, 0.2)"
                : "rgba(255, 0, 0, 0.2)";
            const zIndex = aType == "select" ? 9999 : 9998;

            const selector = `[data-moz-autofill-inspect-id="${inspectId}"]`;
            const element = document.querySelector(selector);
            if (!element) {
              return;
            }

            const id = `moz-${aType}-highlight-overlay-${inspectId}`;
            if (document.getElementById(id)) {
              // The overlay already exists
              return;
            }
            const highlightOverlay = document.createElement("div");
            highlightOverlay.classList.add("moz-autofill-overlay");
            highlightOverlay.id = id;
            document.body.appendChild(highlightOverlay);

            const BORDER = 2;
            Object.assign(highlightOverlay.style, {
              position: "absolute",
              backgroundColor: `${bgColor}`,
              border: `${BORDER}px solid ${color}`,
              zIndex,
              pointerEvents: "none",
            });

            const rect = element.getBoundingClientRect();
            highlightOverlay.style.top =
              rect.top + window.scrollY - BORDER + "px";
            highlightOverlay.style.left =
              rect.left + window.scrollX - BORDER + "px";
            highlightOverlay.style.width = rect.width + "px";
            highlightOverlay.style.height = rect.height + "px";
          });
        },
        args: [type, inspectIds],
      });
    }
  }

  /**
   * Removes all highlights in the given tab.
   *
   * @param {number} tabId
   *        The ID of the tab to remove highlight from.
   */
  static async removeAllHighlightOverlay(tabId) {
    const frames = await browser.webNavigation.getAllFrames({ tabId });
    browser.scripting.executeScript({
      target: {
        tabId,
        frameIds: [...frames.map((frame) => frame.frameId)],
      },
      func: () => {
        document
          .querySelectorAll("div.moz-autofill-overlay")
          .forEach((element) => element.remove());
      },
    });
  }

  /**
   * Removes highlight overlays from elements.
   *
   * @param {number} tabId
   *        The ID of the tab where the element is in.
   * @param {string} type
   *        The type of highlight. Either `select` or `hover`.
   * @param {Array<Object>} fieldDetails
   *        An array of field details of elements to highlight.
   */
  static async removeHighlightOverlay(tabId, type, fieldDetails) {
    const frames = await browser.webNavigation.getAllFrames({ tabId });
    for (const frame of frames) {
      const inspectIds = fieldDetails
        .filter((fd) => fd.frameId == frame.frameId)
        .map((fd) => fd.inspectId);
      browser.scripting.executeScript({
        target: {
          tabId,
          frameIds: [frame.frameId],
        },
        func: (aType, aInspectIds) => {
          aInspectIds.forEach((inspectId) => {
            const overlay = document.getElementById(
              `moz-${aType}-highlight-overlay-${inspectId}`,
            );
            overlay?.remove();
          });
        },
        args: [type, inspectIds],
      });
    }
  }
}

class DownloadPageFeature {
  /**
   * We will save additional attribte - `data-moz-autofill-type` so we can use this
   * for ML training
   */
  static async #beforeFreeze(tabId, fieldDetails) {
    const frames = await browser.webNavigation.getAllFrames({ tabId });
    for (const frame of frames) {
      const inspectedFields = fieldDetails
        .filter((fd) => fd.frameId == frame.frameId)
        .map((fd) => [fd.inspectId, fd.fieldName]);
      if (!inspectedFields.length) {
        continue;
      }

      await browser.scripting.executeScript({
        target: {
          tabId,
          frameIds: [frame.frameId],
        },
        func: (aInspectedFields) => {
          for (const [inspectId, fieldName] of aInspectedFields) {
            const selector = `[data-moz-autofill-inspect-id="${inspectId}"]`;
            const element = document.querySelector(selector);
            element?.setAttribute("data-moz-autofill-type", fieldName);
          }
        },
        args: [inspectedFields],
      });
    }
  }

  static async #runFreeze(tabId, frame) {
    const freezePromise = new Promise((resolve) => {
      function waitForFreeze(request) {
        if (request.msg === "content-freeze-complete") {
          resolve(request.html);
          browser.runtime.onMessage.removeListener(waitForFreeze);
        }
      }
      browser.runtime.onMessage.addListener(waitForFreeze);
    });

    browser.scripting
      .executeScript({
        target: { tabId, frameIds: [frame.frameId] },
        files: ["/content/content-script.js"],
      })
      .then(() => {
        browser.tabs.sendMessage(
          tabId,
          { message: "content-freeze-page" },
          { frameId: frame.frameId },
        );
      });

    return await freezePromise;
  }

  static #postProcessingMainFrameHTML(html, mozIdToPath) {

    // Process all <iframe data-moz-autofill-inspect-id="...">
    html = html.replace(/<iframe\b[^>]*data-moz-autofill-inspect-id="([^"]+)"[^>]*>/gi, (match, id) => {
      const path = mozIdToPath.get(id);
      if (!path) {
        return match; // If no mapping, leave unchanged
      }

      // Remove any existing src="..." from the tag
      let updated = match.replace(/\s+src=(["'])(.*?)\1/, "");

      // Add new src at the end of opening tag, before '>'
      updated = updated.replace(/<iframe\b/, `<iframe src="${path}"`);

      return updated;
    });

    // Add `self` to frame-src  Content Script PolicyEnsure to ensure we can load
    // iframe with local file
    html = html.replace(`frame-src`, `frame-src 'self'`);

    // Remove attributes that are used by inspector
    const regex = /data-moz-autofill-inspect-id="\{[^}]*\}"/g;
    html = html.replace(regex, "");
    return html;
  }

  static async freezePage(tabId, fieldDetails, includeIframe = true) {
    let frames = await browser.webNavigation.getAllFrames({ tabId });
    const mainFrame = frames.find((frame) => frame.parentFrameId == -1);
    const iframes = frames.filter(
      (frame) =>
        includeIframe &&
        frame.parentFrameId == mainFrame.frameId &&
        !frame.url.startsWith("about:"),
    );

    // Put the main-frame to the last one because we want to freeze the sub-frames first.
    frames = [...iframes, mainFrame];

    notifyProgress(tabId, "freezing page - setting data attributes");
    await DownloadPageFeature.#beforeFreeze(tabId, fieldDetails);

    const info = await DownloadPageFeature.#getIframesInfo(tabId);

    const pages = [];
    const mozIdToPath = new Map();
    for (let idx = 0; idx < frames.length; idx++) {
      const frame = frames[idx];
      notifyProgress(
        tabId,
        `freezing frame (${idx + 1}/${frames.length}) - ${frame.url}`,
      );
      let html;
      try {
        html = await DownloadPageFeature.#runFreeze(tabId, frame);
      } catch (error) {
        notifyProgress(
          tabId,
          `Error freezing frame (${idx + 1}/${frames.length}) - ${frame.url} : ${error}`,
        );
      }

      let filename;
      if (idx != frames.length - 1) {
        filename = `${new URL(frame.url).host}/${idx}.html`;
        const iframeInfo = info.find(iframe => iframe[0] == frame.url);
        info.splice(info.indexOf(iframeInfo), 1);
        mozIdToPath.set(iframeInfo[1], filename);
      } else {
        filename = `${new URL(frame.url).host}.html`;
        html = DownloadPageFeature.#postProcessingMainFrameHTML(html, mozIdToPath);
      }
      pages.push({
        filename,
        blob: new Blob([html], { type: "text/html" }),
      });
    }

    return pages;
  }

  static async screenshot(tabId) {
    notifyProgress(tabId, "screenshoting page");

    const host = await getHostNameByTabId(tabId);

    const [{ result }] = await browser.scripting.executeScript({
      target: { tabId },
      func: () => ({
        width: document.documentElement.scrollWidth,
        height: document.documentElement.scrollHeight,
      }),
    });

    const dataUrl = await browser.experiments.autofill.captureTab(
      tabId,
      0,
      0,
      result.width,
      result.height,
    );
    return {
      filename: `screenshot-${host}.png`,
      blob: dataURLToBlob(dataUrl),
    };
  }

  static async exportInspect(tabId, panelDataUrl) {
    notifyProgress(tabId, "exporting inspect result");

    const host = await getHostNameByTabId(tabId);
    return {
      filename: `inspect-${host}.png`,
      blob: dataURLToBlob(panelDataUrl),
    };
  }

  static async #getIframesInfo(tabId) {
    // 1. Get all frames for the given tab
    const frames = await browser.webNavigation.getAllFrames({ tabId });
    const iframes = frames.filter(f => f.frameId !== 0 && f.parentFrameId === 0);

    // 2. Inject a listener into each iframe that listens for "assign-id"
    //    and posts back its location to the parent window
    for (const frame of iframes) {
      await browser.scripting.executeScript({
        target: { tabId, frameIds: [frame.frameId] },
        func: () => {
          window.addEventListener("message", (e) => {
            if (e.data?.type === "assign-id") {
              const id = e.data.id;
              const url = location.href;
              window.parent.postMessage({ type: "report-origin", id, url }, "*");
            }
          });
        }
      });
    }

    // 3. In the main frame: listen for iframe reports and dispatch "assign-id"
    //    messages to all iframes with a data-moz-autofill-inspect-id attribute
    const [{ result: expectedCount }] = await browser.scripting.executeScript({
      target: { tabId, frameIds: [0] },
      func: () => {
        window.addEventListener("message", (e) => {
          if (e.data?.type === "report-origin") {
            browser.runtime.sendMessage({
              type: "iframe-mapping",
              id: e.data.id,
              url: e.data.url,
            });
          }
        });

        let count = 0;
        document.querySelectorAll("iframe[data-moz-autofill-inspect-id]").forEach((iframe) => {
          const id = iframe.dataset.mozAutofillInspectId;
          try {
            iframe.contentWindow?.postMessage({ type: "assign-id", id }, "*");
            count++;
          } catch (_) {
            // ignore inaccessible or sandboxed iframes
          }
        });
        return count;
      }
    });

    if (expectedCount == 0) {
      return [];
    }

    // 4. Listen for messages from main frame (relayed from iframes)
    const results = [];
    await new Promise((resolve) => {
      function onMessage(msg) {
        if (msg?.type === "iframe-mapping") {
          results.push([msg.url, msg.id]);
          if (results.length === expectedCount) {
            browser.runtime.onMessage.removeListener(onMessage);
            resolve();
          }
        }
      }
      browser.runtime.onMessage.addListener(onMessage);
    });

    return results;
  }
}

class GenerateTestFeature {
  /**
   * Converts field details into a structured format for generating test results.
   *
   * @param {Array<Object>} fieldDetails
   *        Array of field detail objects.
   * @returns {Array<Object>}
   *          Array of sections with structured field data.
   */
  static #fieldDetailsToTestExpectedResult(fieldDetails) {
    let expectedSection;
    const sections = [];
    let formIndex;
    let sectionIndex;
    for (const fieldDetail of fieldDetails) {
      // Skip fields that are invisible or lack a field name
      if (
        !fieldDetail.fieldName ||
        (!fieldDetail.isVisible && fieldDetail.localName == "input")
      ) {
        continue;
      }

      if (
        fieldDetail.formIndex != formIndex ||
        fieldDetail.sectionIndex != sectionIndex
      ) {
        formIndex = fieldDetail.formIndex;
        sectionIndex = fieldDetail.sectionIndex;

        expectedSection = {
          fields: [],
        };
        sections.push(expectedSection);
      }
      let expectedField = {
        fieldName: fieldDetail.fieldName,
        reason: fieldDetail.reason,
        "data-moz-autofill-inspect-id": fieldDetail.inspectId,
      };
      if (fieldDetail.part) {
        expectedField.part = fieldDetail.part;
      }
      expectedSection.fields.push(expectedField);
    }
    return sections;
  }

  static async create(host, fieldDetails) {
    const inspectResult =
      GenerateTestFeature.#fieldDetailsToTestExpectedResult(fieldDetails);
    const filename = `${host}.json`;
    const text = JSON.stringify(inspectResult, null, 2);

    const scriptBlob = await loadFile("data/gen-test.py", "blob");
    return [
      { filename, blob: text },
      { filename: `gen-test.py`, blob: scriptBlob },
    ];
  }
}

class AutofillFeature {
  /**
   * Loads the test addresses from a JSON file.
   *
   * @returns {Promise<Object[]>}
   *          A promise that resolves to an array of test addresses.
   */
  static async #getTestAddresses() {
    return await loadFile("data/test-addresses.json");
  }

  /**
   * Loads the test credit cards from a JSON file.
   *
   * @returns {Promise<Object[]>}
   *           A promise that resolves to an array of test credit cards.
   */
  static async #getTestCreditCards() {
    return await loadFile("data/test-credit-cards.json");
  }

  static async #setInspectId(tabId) {
    const frames = await browser.webNavigation.getAllFrames({ tabId });
    await browser.scripting.executeScript({
      target: {
        tabId,
        frameIds: [...frames.map((frame) => frame.frameId)],
      },
      func: () => {
        document
          .querySelectorAll("input, select, iframe, textarea, div[contenteditable=\"true\"]")
          .forEach((element) => {
            const INSPECT_ATTRIBUTE = "data-moz-autofill-inspect-id";
            let uuid = element.getAttribute(INSPECT_ATTRIBUTE);
            if (!uuid) {
              uuid = crypto.randomUUID();
              element.setAttribute(INSPECT_ATTRIBUTE, uuid);
            }
          });
      },
    });
  }

  /**
   * Executes an autofill inspection on a specific tab and sends the result via a message.
   *
   * @param {number} tabId
   *        The ID of the tab to inspect.
   * @param {Object} changes
   *        The changes to apply during inspection.
   */
  static async inspect(tabId, changes) {
    try {
      await AutofillFeature.#setInspectId(tabId);
      const result = await browser.experiments.autofill.inspect(tabId, changes);
      await browser.runtime.sendMessage({
        msg: "inspect-complete",
        tabId,
        data: result,
      });
    } catch (error) {
      console.warn("Failed to send inspect-complete message:", error);
    }
  }

  /**
   * Sets test records (addresses and/or credit cards) in a specific tab.
   *
   * @param {number} tabId
   *        The ID of the tab to set the test records in.
   * @param {boolean} address
   *        Whether to include test addresses.
   * @param {boolean} creditcard
   *        Whether to include test credit cards.
   */
  static async setTemporaryRecordsForTab(tabId, address, creditcard) {
    const records = [];

    if (address) {
      const addresses = await AutofillFeature.#getTestAddresses();
      records.push(...addresses);
    }

    if (creditcard) {
      const creditcards = await AutofillFeature.#getTestCreditCards();
      records.push(...creditcards);
    }

    try {
      await browser.experiments.autofill.setTemporaryRecordsForTab(
        tabId,
        records,
      );
    } catch (error) {
      console.error("Failed to set test records:", error);
    }
  }
}

class AIModeFeature {
  static async #openDebugTabWithMarkup(pageMarkup) {
    const tab = await browser.tabs.create({ url: "about:blank", active: true });

    await new Promise(resolve => {
      function listener(tabId, changeInfo) {
        if (tabId === tab.id && changeInfo.status === "complete") {
          browser.tabs.onUpdated.removeListener(listener);
          resolve();
        }
      }
      browser.tabs.onUpdated.addListener(listener);
    });

    await browser.scripting.executeScript({
      target: { tabId: tab.id },
      func: htmlFragment => {
        console.log("update ineer");
        document.body.innerHTML = htmlFragment;
      },
      args: [pageMarkup],
    });
  }

  static async #setInspectId(tabId) {
    const frames = await browser.webNavigation.getAllFrames({ tabId });
    await browser.scripting.executeScript({
      target: {
        tabId,
        frameIds: [...frames.map((frame) => frame.frameId)],
      },
      func: () => {
        document
          .querySelectorAll("input, select, iframe, textarea, div[contenteditable=\"true\"]")
          .forEach((element, idx) => {
            const INSPECT_ATTRIBUTE = "data-moz-autofill-inspect-id";
            element.setAttribute(INSPECT_ATTRIBUTE, String(idx));
          });
      },
    });
  }

  static convertResponseToFieldDetails(content) {
    const fieldDetails = [];
    if (!content.forms || !Array.isArray(content.forms)) {
      return fieldDetails;
    }

    let formIndex = 0;
    let sectionIndex = 0;
    content.forms.forEach((form) => {
      form.fields.forEach((field) => {
        fieldDetails.push({
          formIndex,
          sectionIndex,
          frameId: 0, // Assuming all fields are in the main frame
          isVisible: true,
          inspectId: field.dataMozAutofillInspectId,
          fieldName: field.fieldType,
          requirement: field.requirement,
          formType: form.formType,
          formDescription: form.formDescription,
          reason: "AI inferred",
          fillValue: field.fillValue,
          fillSource: field.fillSource,
        });
      });
      formIndex++;
      sectionIndex++;
    });

    return fieldDetails;
  }

  static async inspect(tabId, markup) {
    let content;
    try {
      let pageMarkup = markup;
      if (!markup) {
        await AIModeFeature.#setInspectId(tabId);
        await browser.scripting.executeScript({
          target: { tabId },
          func: () => {
            let forms = Array.from(document.querySelectorAll('form'));
            if (!forms.length) {
              console.log("No Form");
              forms = [document.documentElement];
            }
            return forms.map(form => {
              if (!form.checkVisibility({
                visibilityProperty: true,
                  opacityProperty: true,
                  contentVisibilityAuto: true,
              })) {
                console.log("This form is invisible");
                return ''; // Skip invisible forms
              }

              const clone = form.cloneNode(true);

              const walker = document.createTreeWalker(clone, NodeFilter.SHOW_COMMENT);
              const comments = [];
              for (let n; (n = walker.nextNode()); ) {
                comments.push(n);
              }
              comments.forEach(n => n.remove());

              const mediaTags = ['img', 'picture', 'video', 'audio', 'svg', 'canvas', 'object', 'embed'];
              const scriptTags = ["script", "noscript"];
              const metaTags = ['meta'];
              const styleTags = ["style", "link"];
              clone.querySelectorAll([...mediaTags, ...metaTags, ...styleTags, ...scriptTags]
                .join(','))
                .forEach(n => n.remove());

              const UNWRAP_TAGS = [
                "em", "i", "b", "strong", "u", "small", "big",
                "mark", "abbr", "cite", "dfn", "s", "strike", "tt",
                "q", "var", "samp", "kbd", "bdi", "bdo", "font"
              ];
              UNWRAP_TAGS.forEach(tag => {
                clone.querySelectorAll(tag).forEach(el => {
                  const fragment = document.createDocumentFragment();
                  while (el.firstChild) fragment.appendChild(el.firstChild);
                  el.replaceWith(fragment);
                });
              });

              const layoutTags = ['div', 'span'];

              // Remove whitespace-only text nodes inside layout containers (div/span).
              // This is slightly aggressive but safe for layout-only elements.
              // It reduces noise and helps wrapper-flattening logic.
              clone.querySelectorAll(layoutTags.join(",")).forEach(el => {
                Array.from(el.childNodes).forEach(node => {
                  if (
                    node.nodeType === Node.TEXT_NODE &&
                    !node.textContent.trim() // text is only whitespace
                  ) {
                    node.remove();
                  }
                });
              });

              // Remove empty layout containers (no text, no children, no contenteditable)
              let removed;
              do {
                removed = false;
                clone.querySelectorAll(layoutTags.join(',')).forEach(el => {
                  if (!el.textContent &&
                      el.children.length === 0 &&
                      !el.hasAttribute("contenteditable")) {
                    el.remove();
                    removed = true;
                  }
                });
              } while (removed);

              // We should use attribute that we want to keep instead
              const KEEP_ATTRS = new Set([
                "id","name","type","autocomplete","inputmode","required","pattern",
                "minlength","maxlength","min","max","step","placeholder","title",
                "aria-label","aria-labelledby","aria-describedby", "data-moz-autofill-inspect-id", "contenteditable"]);

              [clone, ...clone.querySelectorAll('*')].forEach(el => {
                for (const attr of Array.from(el.attributes)) {
                  const name = attr.name.toLowerCase();
                  //const isData = name.startsWith('data-');
                  //if (KEEP_ATTRS.has(name) || isData) {
                  if (KEEP_ATTRS.has(name)) {
                    continue;
                  }
                  el.removeAttribute(attr.name);
                }
              });

              let changed;
              do {
                changed = false;

                clone.querySelectorAll(layoutTags.join(",")).forEach(el => {
                  const parent = el.parentNode;
                  if (!parent) {
                    return;
                  }

                  // Ignore whitespace-only text nodes inside this container
                  const meaningfulChildren = Array.from(el.childNodes).filter(node => {
                    return !(
                      node.nodeType === Node.TEXT_NODE &&
                      !node.textContent.trim()
                    );
                  });

                  const child = meaningfulChildren.length === 1 ? meaningfulChildren[0] : null;

                  // ────────────────────────────────────────────────
                  // RULE 1 — same-tag pure wrapper flatten
                  // <span><span>text</span></span> → <span>text</span>
                  // ────────────────────────────────────────────────
                  if (
                    child &&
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

                  // ────────────────────────────────────────────────
                  // RULE 2 — parent pure wrapper, child has attributes OR different tag
                  // <span><span id="label">Text</span></span> → <span id="label">Text</span>
                  // <div><span id="label">…</span></div> → <span id="label">…</span>
                  // ────────────────────────────────────────────────
                  if (
                    child &&
                    el.attributes.length === 0 &&
                    meaningfulChildren.length === 1
                  ) {
                    el.replaceWith(child);
                    changed = true;
                    return;
                  }

                  // ────────────────────────────────────────────────
                  // RULE 3 — unwrap pure container with no meaningful siblings
                  // <form>
                  //   <div>   ← pure container, only child → unwrap
                  //     <span>...</span>
                  //   </div>
                  // </form>
                  // ────────────────────────────────────────────────
                  if (el.attributes.length === 0) {
                    // Count meaningful siblings in parent
                    const meaningfulSiblings = Array.from(parent.childNodes).filter(node => {
                      if (node === el) return false;
                      if (
                        node.nodeType === Node.TEXT_NODE &&
                        !node.textContent.trim()
                      ) return false;
                      return true;
                    });

                    // no sibling → unwrap
                    if (meaningfulSiblings.length === 0) {
                      const frag = document.createDocumentFragment();
                      while (el.firstChild) {
                        frag.appendChild(el.firstChild);
                      }
                      el.replaceWith(frag);
                      changed = true;
                      return;
                    }
                  }
                });

              } while (changed);

              // 7) Generic empty-element cleaner (for a/ul/li/section/header/etc.)
              const NEVER_AUTO_REMOVE_TAGS = new Set([
                "form", "label", "input", "textarea", "select", "option", "button", "fieldset",
                "legend", "table", "tbody", "thead", "tfoot", "tr", "th", "td", "datalist",
              ]);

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

              clone.querySelectorAll("*").forEach(el => {
                const tag = el.tagName.toLowerCase();
                if (NEVER_AUTO_REMOVE_TAGS.has(tag)) {
                  return;
                }
                if (!hasMeaningfulChildren(el)) {
                  el.remove();
                }
              });

              return clone.outerHTML;
            }).join('\n');
          },
        })
        .then((result) => {
          pageMarkup = result[0].result;
          pageMarkup = pageMarkup.replace(/>\s+</g, '><');
        });
      }

      console.log("[Dimi]pageMarkup is " + pageMarkup + "\n");

      await AIModeFeature.#openDebugTabWithMarkup(pageMarkup);

      notifyProgress(tabId, "AI processing...");

      content = await getOpenAIResponse(constructAnalyzePrompt({pageMarkup}));
      notifyProgress(tabId, "AI processing complete");

      console.log("[Dimi]AI response content is " + JSON.stringify(content) + "\n");
      await browser.runtime.sendMessage({
        msg: "inspect-complete",
        tabId,
        data: AIModeFeature.convertResponseToFieldDetails(content),
      });
      console.log("[Dimi]send inspect-complete message complete\n");
    } catch (error) {
      notifyProgress(tabId, "AI processing failed with error " + error);
    }
    return content;
  }

  static async generateFill(tabId, data, analyzedJson) {
    let content;
    try {
      notifyProgress(tabId, "AI processing...");

      const userData = buildUserData(data);
      console.log("[Dimi]userData is " + JSON.stringify(userData) + "\n");
      content = await getOpenAIResponse(constructFillPrompt({
        analyzedJson,
        userData,
      }, data.userInput));
      notifyProgress(tabId, "AI processing complete");

      console.log("[Dimi]AI response content is " + JSON.stringify(content) + "\n");
      //await browser.tabs.sendMessage(tabId, {
        //msg: "ai-autofill-fields",
        //data: content,
      //});
      await browser.runtime.sendMessage({
        msg: "inspect-complete",
        tabId,
        data: AIModeFeature.convertResponseToFieldDetails(content),
        });
      } catch (error) {
      notifyProgress(tabId, "AI processing failed with error " + error);
      console.warn("Failed to send inspect-complete message:", error);
    }
    return content;
  }

  static async generateSubmittedHistory(data) {
    let content;
    try {
      content = await getOpenAIResponse(constructSubmitPrompt(data));
      console.log("[Dimi]AI response content is " + JSON.stringify(content) + "\n");
      gFormHistory.push({
        url: data.url,
        time: data.time,
        formData: content.forms[0],
      })
    } catch (error) {
    }
  }

  static async queryTabs() {
    const results = [];
    const tabs = await browser.tabs.query(
      {
        status: "complete",
        discarded: false,
        currentWindow: true,
      }
    );
    console.log("Query tabs");
    for (const tab of tabs) {
      const { id, title, url } = tab;
      console.log(`Tab: id=${id}, title=${title}, url=${url}`);

      const foundTab = gTabs.find(tab => tab.id == id && tab.url == url);
      if (foundTab) {
        results.push(foundTab);
        continue;
      }

      let innerText = "";
      if (!url || !url.startsWith("http")) {
        continue;
      }

      const [{ result }] = await browser.scripting.executeScript({
        target: { tabId: id },
        func: () => {
          return document.body.innerText;
        },
        args: [{ maxLen: 200000 }]
      });
      innerText = result ?? "";

      results.push({ id, title, url, innerText, guid: crypto.randomUUID() });
    }
    gTabs = results;
    return gTabs;
  }

  static acData = {};
  static async buildAutoCompleteEntries() {
    AIModeFeature.acData = {
      version: AIModeFeature.acData.version ? AIModeFeature.acData.version + 1 : 1,
      entries: [
        //{
          //label: 'FormHistory',
          //items: gFormHistory.map((item, idx) => (
            //{
              //primary: `[${new URL(item.url).hostname}]${item.formData.formDescription}`,
              //guid: item.guid,
              //payload: { type: 'formHistory', idx }
            //}))
        //},
        {
          label: 'Clipboard',
          items: gCopiedTextArray.map(item => ({ primary: item.text, guid: item.guid, payload: { type: 'clipboard' } }))
        },
        {
          label: 'Tabs',
          items: (await AIModeFeature.queryTabs()).map(tab => ({
            primary: tab.title || tab.url,
            secondary: tab.url,
            guid: tab.guid,
            payload: { type: 'tab', tabId: tab.id, url: tab.url, text: tab.innerText }
          }))
        },
        {
          label: 'Upload File',
          items: [
            { primary: 'Click to upload', payload: { type: 'file', subtype: 'action' } },
            ...gUploadedFileArray.map((file, idx) => ({ primary: file.name, guid: file.guid, payload: { type: 'file', idx } }))
          ]
        },
        {
          label: 'User Input',
          items: [{}], // dummy
          subtype: 'text',
        },
        {
          label: 'Saved Address',
          items: [
            { primary: 'All addresses', payload: { type: 'saved' }, guid: 'saved-addresses' },
          ],
          subtype: 'translate-autofill',
        },
        {
          label: 'Clear Autofill',
          type: 'action',
          subtype: 'clear-autofill',
        },
        {
          label: 'Translate Autofill',
          items: [
            { primary: 'English', payload: { type: 'translate'}, guid: 'translate-english' },
            { primary: 'German', payload: { type: 'translate'}, guid: 'translate-german'   },
            { primary: 'Chinese', payload: { type: 'translate'}, guid: 'translate-chinese' }],
          subtype: 'translate-autofill',
        },
        {
          label: 'Analyze Page',
          type: 'action',
          subtype: 'analyze-page',
        },
        {
          label: 'Analyze Form',
          type: 'action',
          subtype: 'analyze-form',
        }
      ]
    };
  }
}

async function handleMessage(request, sender) {
  const tabId = request.tabId || sender?.tab?.id;
  //if (!tabId) {
    //return;
  //}

  switch (request.msg) {
    // Run autofill fields inspection
    case "inspect": {
      const { changes } = request;
      HighlightFeature.removeAllHighlightOverlay(tabId);
      if (request.aimode) {
        const res = await AIModeFeature.inspect(tabId, request.markup);
        console.log("[Dimi]inspect result is " + JSON.stringify(res) + "\n");
        return res;
      } else {
        AutofillFeature.inspect(tabId, changes);
      }
      break;
    }
    case "set-test-records": {
      const { address, creditcard } = request;
      AutofillFeature.setTemporaryRecordsForTab(tabId, address, creditcard);
      break;
    }
    // Download the page markup
    case "download-page": {
      const { fieldDetails, includeIframe } = request;
      const host = await getHostNameByTabId(tabId);

      const pages = await DownloadPageFeature.freezePage(
        tabId,
        fieldDetails,
        includeIframe,
      );
      zipAndDownload(pages, host, "page");
      break;
    }
    // Generate a report with everything
    case "generate-report": {
      const { panelDataUrl, fieldDetails, includeIframe } = request;
      const host = await getHostNameByTabId(tabId);

      const screenshot = await DownloadPageFeature.screenshot(tabId);
      const inspect = await DownloadPageFeature.exportInspect(
        tabId,
        panelDataUrl,
      );
      const pages = await DownloadPageFeature.freezePage(
        tabId,
        fieldDetails,
        includeIframe,
      );
      pages.forEach((page) => (page.filename = `page/${page.filename}`));

      const tests = await GenerateTestFeature.create(host, fieldDetails);
      tests.forEach((test) => (test.filename = `test/${test.filename}`));

      zipAndDownload([screenshot, inspect, ...pages, ...tests], host, "report");
      break;
    }
    case "export-inspect": {
      const { panelDataUrl } = request;

      const files = await Promise.all([
        DownloadPageFeature.screenshot(tabId),
        DownloadPageFeature.exportInspect(tabId, panelDataUrl),
      ]);
      files.forEach((file) => download(file.filename, file.blob, false));
      break;
    }
    case "scroll-to": {
      const { fieldDetail } = request;
      HighlightFeature.scrollIntoView(tabId, fieldDetail);
      break;
    }
    case "highlight": {
      const { type, fieldDetails } = request;
      HighlightFeature.addHighlightOverlay(tabId, type, fieldDetails);
      break;
    }
    case "remove-highlight": {
      const { type, fieldDetails } = request;
      HighlightFeature.removeHighlightOverlay(tabId, type, fieldDetails);
      break;
    }
    case "queryTabs": {
      const results = [];
      const tabs = await browser.tabs.query(
        {
          currentWindow: true,
        }
      );
      for (const tab of tabs) {
        const { id, title, url } = tab;

        let innerText = "";
        if (!url || !url.startsWith("http")) {
          continue;
        }

        const [{ result }] = await browser.scripting.executeScript({
          target: { tabId: id },
          func: () => {
            console.log("[Dimi]body is :" + document.body.innerText);
            return document.body.innerText;
          },
          args: [{ maxLen: 200000 }]
        });
        innerText = result ?? "";
        results.push({ id, title, url, innerText });

        //console.log(`[Dimi]queryTabs: ${id} - ${title} - ${url} - ${innerText.slice(0, 1000)}`);
      }

      // TODO: get page const text = document.body.innerText;
      // should we include iframe?
      browser.runtime.sendMessage({
        msg: "query-tabs-complete",
        tabId,
        results,
      });
      break;
    }
    case "ai-response": {
      const { content } = request;
      dump("[Dimi]background script reveice " + content + "\n");
      browser.runtime.sendMessage({
        msg: "ai-response-complete",
        tabId,
        content,
      });
      break;
    }
    case "request-autocomplete-entries": {
      // Currently there is an issue when an opened tab is priviledged, it crashes
      if (!AIModeFeature.acData.version) {
        await AIModeFeature.buildAutoCompleteEntries();
      }

      return AIModeFeature.acData;
    }
    case "clipboard-changed": {
      const MAX_COPIED_ITEM = 3;
      const text = (request.text || '').trim();
      if (text) {
        const i = gCopiedTextArray.map(item => item.text).indexOf(text);
        if (i === 0) {
          return; // already the most recent
        }
        let guid;
        if (i > 0) {
          const obj = gCopiedTextArray.splice(i, 1); // remove existing
          guid = obj.guid;
        } else {
          guid = crypto.randomUUID();
        }
        if (i !== 0) {
          gCopiedTextArray.unshift({text, guid}); // add/move to front
        }
        if (gCopiedTextArray.length > MAX_COPIED_ITEM) {
          gCopiedTextArray.length = MAX_COPIED_ITEM;
        }
      }
      console.log("clipboard change");
      await AIModeFeature.buildAutoCompleteEntries();
      break;
    }
    case "file-uploaded": {
      const { name, type, data } = request.file;
      const text = await runPdfJS(data);
      const guid = crypto.randomUUID();
      gUploadedFileArray.push({ name, type, text, guid });
      console.log("file upload");
      await AIModeFeature.buildAutoCompleteEntries();
      break;
    }
    /* the content asks background script to analyze what to fill based on the clicked entry */
    case "ai-analyze-item": {
      const { primary, payload } = request.item;
      const analyzedJson = request.analyzedJson;
      if (payload.type === 'clipboard' && primary) {
        const res = await AIModeFeature.generateFill(tabId, { clipboardText: primary }, analyzedJson);
        return res;
      } else if (payload.type === 'tab') {
        const tabData = {
          title: primary,
          url: payload.url,
          innerText: payload.text,
        }
        const res = await AIModeFeature.generateFill(tabId, { tabData }, analyzedJson);
        return res;
      } else if (payload.type === 'file' && payload.subtype != 'action') {
        const files = [gUploadedFileArray[payload.idx]];
        const res = await AIModeFeature.generateFill(tabId, { files }, analyzedJson);
        return res;
      } else if (payload.type === 'formHistory' && payload.subtype != 'action') {
        let history = [];
        if (payload.idx) {
          history = [gFormHistory[payload.idx]];
        } else {
          history = gFormHistory;
        }
        const res = await AIModeFeature.generateFill(tabId, { history }, analyzedJson);
        return res;
      } else if (payload.type == 'user-input' && payload.text) {
        const res = await AIModeFeature.generateFill(tabId, { userInput: payload.text }, analyzedJson);
        return res;
      } else if (payload.type == 'saved') {
        const res = await AIModeFeature.generateFill(tabId, {}, analyzedJson);
        return res;
      }
    }
    case "form-submitted": {
      const { url, time, markup } = request;
      console.log("[Dimi]url is " + url + "\n");
      console.log("[Dimi]time is " + time + "\n");
      console.log("[Dimi]makrup is " + markup + "\n");

      await AIModeFeature.generateSubmittedHistory({ url, time, markup });
      console.log("form submitted");
      await AIModeFeature.buildAutoCompleteEntries();
      break;
    }
    case "tab-changed": {
      await AIModeFeature.buildAutoCompleteEntries();
      break;
    }
    case "translate": {
      console.log("transalte " + JSON.stringify(request.item));
      const res = await getOpenAIResponse(constructTranslateFillPrompt(request.item, request.target));
      return res;
    }
  }
}

/**
 * Listen for messages from our devtools panel.
 */
browser.runtime.onMessage.addListener(handleMessage);
