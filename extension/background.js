/* This Source Code Form is subject to the terms of the Mozilla Public
 * License, v. 2.0. If a copy of the MPL was not distributed with this file,
 * You can obtain one at http://mozilla.org/MPL/2.0/. */

"use strict";

const DATA_URL = "data:image/png;base64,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";

/* global JSZip */
let mlSuggestions = {};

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
        data: file.content,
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

  userData.sources.push({
    sourceType: "user stored addreseses",
    data: {
      "name": "John Doe",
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

function constructFillPrompt(params) {
  return `
You are given:
1) An analyzed JSON object describing forms and fields (from a previous step).
2) userData: a structured, multi-source object with an array "sources", each containing:
   - sourceType (clipboard|upload|history|persistent|opened tab|other), and data (arbitrary text/JSON).

Your task: For each field in the JSON, add "fillValue" according to the provided data. Output JSON only, no explanations.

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

Input:
- analyzedJson: ${JSON.stringify(params.analyzedJson)}
- userData: ${JSON.stringify(params.userData)}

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
  return `You are provided with personal information and a webpage's HTML markup. Please analyze the page to identify any forms, their types, and the fillable fields within them.
1. Identify Forms:
   Count the number of forms on the page and determine the type of each form (e.g., Address, Credit Card, Job Application, etc.).
2. Extract Provided Data:
   Extract relevant values from the provided data, for example:
     - If the provided data represents a date (e.g., expiry data="12/25"), try to autofill fields such as expiry month with 12 and expiry year with 25.
     - If the data represents a name, email, or phone number, try to autofill relevant fields that match those categories.
     - If the data is in a structured format (e.g., address="123 Main St"), map the appropriate parts of the address (e.g., street name, city, zip code) to the corresponding fields in the form.
3. Identify Fields:
   For each form, list all the input, textarea, and select fields that with "data-moz-autofill-inspect-id" attribute, if the attribute doesn't exist, omit the field. For each field:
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

let conversationHistory = [
  {
    "role": 'system',
    "content": `You are a field autofill assistant. Follow the user instructions exactly.
    Return output as JSON only. No explanations, no extra text, no Markdown. If a value is unknown, use an empty string (""). Do not echo or summarize the HTML. The response should be a valid JSON object`
    //"content": `You are a field autofill assistant. Follow the user instructions exactly.
    //Return output as JSON only and the explanations why a field is filled or not filled`
  }
];

async function getOpenAIResponse2(dataUrl) {
  try {
    //const { openai_api_key, openai_ai_model } = await browser.storage.local.get(
      //[LocalStorageKeys.OPENAI_API_KEY, LocalStorageKeys.OPENAI_AI_MODEL]
    //)
    prompt = prompt || 'What is the capital of France?';
    const openai_api_key = "REDACTED_OPENAI_KEY";
    let openai_ai_model;
    console.log("[Dimi]send completion request to OpenAI >>\n");
    const response = await fetch('https://api.openai.com/v1/chat/completions', {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        Authorization: `Bearer ${openai_api_key || ''}`,
      },
      body: JSON.stringify({
        model: openai_ai_model || 'gpt-4o',
        messages: [
          {
            role: 'user',
            content: [
              {type: 'text', text: 'Extract all the text from this image. Return plain text only. If you cannot assist, explain why as well'},
              {type: 'image_url', image_url: { url: dataUrl }},
            ]
          },
        ],
        temperature: 0.7,
      }),
    })
    console.log("[Dimi]send completion request to OpenAI <<\n");

    const data = await response.json()
    let content = data.choices[0].message.content

    console.log("[Dimi]getOPenAIResponse usage is " + JSON.stringify(data.usage) + "\n");
    console.log("[Dimi]getOPenAIResponse response is " + content + "\n");
    return JSON.parse(content);
  } catch (error) {
    console.log("[Dimi]getOPenAIResponse error " + error + "\n");
    console.error('Error fetching OpenAI response:', error)
  }
}
async function getOpenAIResponse(prompt) {
  try {
    //const { openai_api_key, openai_ai_model } = await browser.storage.local.get(
      //[LocalStorageKeys.OPENAI_API_KEY, LocalStorageKeys.OPENAI_AI_MODEL]
    //)
    prompt = prompt || 'What is the capital of France?';
    const openai_api_key = "REDACTED_OPENAI_KEY";
    let openai_ai_model;
    console.log("[Dimi]send completion request to OpenAI >>\n");
    const response = await fetch('https://api.openai.com/v1/chat/completions', {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        Authorization: `Bearer ${openai_api_key || ''}`,
      },
      body: JSON.stringify({
        model: openai_ai_model || 'gpt-4o',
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
    let content = data.choices[0].message.content
    content = content.replace(/^`+|`+$/g, '');
    content = content.replace(/^json|^`+|`+$/g, '');

    console.log("[Dimi]getOPenAIResponse usage is " + JSON.stringify(data.usage) + "\n");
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
function notifyProgress(tabId, progress) {
  browser.runtime.sendMessage({
    msg: "notify-progress",
    tabId,
    progress,
  });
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
          .querySelectorAll("input, select, iframe")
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

  static async #setInspectId(tabId) {
    const frames = await browser.webNavigation.getAllFrames({ tabId });
    await browser.scripting.executeScript({
      target: {
        tabId,
        frameIds: [...frames.map((frame) => frame.frameId)],
      },
      func: () => {
        document
          .querySelectorAll("input, select, textarea")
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

  static async inspect(tabId) {
    try {
      let pageMarkup;
      await AIModeFeature.#setInspectId(tabId);
      await browser.scripting.executeScript({
        target: { tabId },
        func: () => {
          return Array.from(document.querySelectorAll('form')).map(form => {
            if (!form.checkVisibility({
              visibilityProperty: true,
                opacityProperty: true,
                contentVisibilityAuto: true,
            })) {
              return ''; // Skip invisible forms
            }

            const clone = form.cloneNode(true);

            const mediaTags = ['img', 'picture', 'video', 'audio', 'svg', 'canvas', 'object', 'embed'];
            clone.querySelectorAll(mediaTags.join(',')).forEach(n => n.remove());

            const layoutTags = ['div', 'span'];
            let removed;
            do {
              removed = false;
              clone.querySelectorAll(layoutTags.join(',')).forEach(el => {
                if (!el.textContent &&
                    el.children.length === 0) {
                  el.remove();
                  removed = true;
                }
              });
            } while (removed);

            // We should use attribute that we want to keep instead
            const KEEP_ATTRS = new Set([
              "id","name","type","autocomplete","inputmode","required","pattern",
              "minlength","maxlength","min","max","step","placeholder","title",
              "aria-label","aria-labelledby","aria-describedby"]);

            clone.querySelectorAll('*').forEach(el => {
              for (const attr of Array.from(el.attributes)) {
                const name = attr.name.toLowerCase();
                const isData = name.startsWith('data-');
                if (KEEP_ATTRS.has(name) || isData) {
                  continue;
                }
                el.removeAttribute(attr.name);
              }
            });

            return clone.outerHTML;
          }).join('\n');
        },
      })
      .then((result) => {
        pageMarkup = result[0].result;
      });
      console.log("[Dimi]pageMarkup is " + pageMarkup + "\n");
      notifyProgress(tabId, "AI processing...");

      const content = await getOpenAIResponse(constructAnalyzePrompt({pageMarkup}));
      notifyProgress(tabId, "AI processing complete");

      mlSuggestions[tabId] = content;
      console.log("[Dimi]AI response content is " + JSON.stringify(content) + "\n");
      await browser.runtime.sendMessage({
        msg: "inspect-complete",
        tabId,
        data: AIModeFeature.convertResponseToFieldDetails(content),
        });
      } catch (error) {
      notifyProgress(tabId, "AI processing failed with error " + error);
      console.warn("Failed to send inspect-complete message:", error);
    }
  }

  static async generateFill(tabId, data) {
    try {
      notifyProgress(tabId, "AI processing...");

      const userData = buildUserData(data);
      console.log("[Dimi]userData is " + JSON.stringify(userData) + "\n");
      const content = await getOpenAIResponse(constructFillPrompt({
        analyzedJson: mlSuggestions[tabId],
        userData,
      }));
      notifyProgress(tabId, "AI processing complete");

      console.log("[Dimi]AI response content is " + JSON.stringify(content) + "\n");
      await browser.tabs.sendMessage(tabId, {
        msg: "ai-autofill-fields",
        data: content,
      });
      await browser.runtime.sendMessage({
        msg: "inspect-complete",
        tabId,
        data: AIModeFeature.convertResponseToFieldDetails(content),
        });
      } catch (error) {
      notifyProgress(tabId, "AI processing failed with error " + error);
      console.warn("Failed to send inspect-complete message:", error);
    }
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
        AIModeFeature.inspect(tabId);
      } else {
        AutofillFeature.inspect(tabId, changes);
      }
      break;
    }
    case "generate-fill": {
      const { files, clipboardText, tabData } = request;
      AIModeFeature.generateFill(tabId, { files, clipboardText, tabData });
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

        console.log(`[Dimi]queryTabs: ${id} - ${title} - ${url} - ${innerText.slice(0, 1000)}`);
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
    case "ai-upload-file": {
      await getOpenAIResponse2(request.png)
    }
  }
}

/**
 * Listen for messages from our devtools panel.
 */
browser.runtime.onMessage.addListener(handleMessage);
