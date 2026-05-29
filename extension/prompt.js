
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

const LocalStorageKeys = {
  OPENAI_API_KEY: 'openai_api_key',
  OPENAI_AI_MODEL: 'openai_ai_model',
};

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

export function constructGenerateProfilePrompt(currentProfile, newEvents) {
  const x = `
You are a User Profile Engine with inference ability.
Your task is to update a user’s long-term User Profile based on new user events AND the existing profile.

This User Profile is general-purpose (e.g., autofill, personalization, preference inference, content generation).

====================================================
INPUT
====================================================

1) currentProfile
The previously constructed profile:
${JSON.stringify(currentProfile)}

2) newEvents
A list of newly observed user actions, each with:
- EventType
- SourceURL
- DataFields (structured key-value pairs)
${JSON.stringify(newEvents)}

====================================================
CORE OBJECTIVE
====================================================

Use BOTH:
- newEvents
- existing currentProfile

to update the User Profile.

You MUST perform inference when the relationship is strongly supported.
Examples:
- If a new form contains a name that shares the user’s last name, infer a family relationship.
- If a user repeatedly visits sports training pages AND has children in profile, infer that the interest likely belongs to the child.
- If occupation appears in a form AND the user already has a similar job field, refine or update it.
- If travel bookings appear AND user nationality is known, enhance Travel Profile.
- If a document reveals a school name AND the user has a child, infer that the child attends that school.

====================================================
ALLOWED CATEGORIES
====================================================

You may update ONLY these categories:

- Identity & Personal Basics
- Communication & Contact Style
- Location & Mobility
- Family & Social Relationships
- Employment & Professional Background
- Skills & Tools
- Education & Training
- Financial & Payment Behavior
- Shopping & Consumer Preferences
- Travel & International Profile
- Interests & Lifestyle
- Projects, Goals & Achievements
- Plans & Upcoming Activities
- Behavioral & Preference Patterns

You MUST NOT create or rename categories.

====================================================
UPDATE RULES WITH INFERENCE
====================================================

1. **Direct Evidence Updates**
   If DataFields directly map to a category, update accordingly.
   Example:
   - phone_number → Communication
   - occupation → Employment
   - zip / city → Location

2. **Cross-Event + Profile Inference**
   Infer new information when all conditions are met:
   - The new data strongly matches existing profile information.
   - The inference is grounded, not speculative.
   - The connection is semantically meaningful.

   Example inferences:
   - If form uses a child’s information AND last name matches user's last name → add to Family Relationships.
   - If DataFields mention “coach meeting for Cheng-Ning” and userProfile has children → infer activity belongs to child.
   - New job title that is an extension of the previous one → update Employment.

3. **Soft Behavioral Inference**
   When user behavior shows repeating patterns, update Behavioral or Interests:
   Example:
   - Repeated sports training searches → Interests: “Football”
   - Frequent travel planning → Travel Profile → “frequent traveler”
   - Multiple technical tool usage pages → Skills & Tools

4. **Contradiction Handling**
   - If new info conflicts with old info → prefer the latest event.
   - If both can coexist → merge or refine.

5. **Non-Relevant Events**
   - If an event does not fit any category, do NOT change the profile.

6. **No Hallucination**
   - Do not invent relationships or attributes without evidence.
   - Inferences must be based on explicit DataFields + profile context.

====================================================
OUTPUT RULES
====================================================

- Output ONLY a JSON object representing the updated profile.
- All categories must remain present.
- Unchanged categories must remain unchanged.
- Structure must remain valid JSON.

====================================================
OUTPUT FORMAT
====================================================

{
  "Identity & Personal Basics": { ... },
  "Communication & Contact Style": { ... },
  "Location & Mobility": { ... },
  "Family & Social Relationships": { ... },
  "Employment & Professional Background": { ... },
  "Skills & Tools": { ... },
  "Education & Training": { ... },
  "Financial & Payment Behavior": { ... },
  "Shopping & Consumer Preferences": { ... },
  "Travel & International Profile": { ... },
  "Interests & Lifestyle": { ... },
  "Projects, Goals & Achievements": { ... },
  "Plans & Upcoming Activities": { ... },
  "Behavioral & Preference Patterns": { ... }
}
  `;

  console.log("[Dimi]constructGenerateProfilePrompt >>\n" + x + "\n");
  return x;
}

export function constructFillPrompt(params, userRequest) {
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
 - Before deciding fillValue for any field, you MUST analyze the entire userData content and dynamically extract any information relevant to that field's requirement. This extraction is performed per-field, on-demand, and may use any part of the userData sources. The userData may contain arbitrary domains (technical, legal, personal, medical, creative, etc.); you must infer meaning and extract possibly relevant text.
 - Do NOT rely on predefined schemas; infer the types of information directly from userData. Use partially relevant content when helpful.
 - Only leave fillValue empty when absolutely no part of userData relates to the field.
- Decompose data when needed. Examples:
  - "John Doe" → Given Name: "John", Family Name: "Doe".
  - "12/25" or "2025-12" → Expiry Month: "12", Expiry Year: "25" (2-digit) or "2025" (4-digit if the site’s pattern clearly requires it).
  - Address strings → split into Address Line(s), City, State/Province/Region, Postal Code, Country when possible.
- Normalize where obvious (trim spaces, standard email/phone formats if clearly derivable). Do NOT change semantics.
- If multiple candidate values exist, choose the most precise/semantically correct for the field type.
- If there is no relevant information that matches or can be derived, set "fillValue" to "" (empty string).
- Do NOT add or remove fields; preserve structure, order, and all existing keys. Only add "fillValue" to each field object.
- You MAY infer the filling value from the provided data. For example, an address string without country code, you can derive the country code from the address and fill the country field if exists. The filled value should follow the language of the inferred source.
- If the field is a checkbox, set "fillValue" to "checked" or "unchecked" based on whether the user data indicates it should be selected.
- If the field is a dropdown, set "fillValue" to the exact option text or value that should be selected.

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
      "dataMozAutofillInspectId": "<copied from input>",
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

export function constructAnalyzePrompt(params) {
  return `You are given only the HTML markup of a webpage. Your task is to analyze the page and extract a structured description of all user-fillable forms and their fields.
Do NOT infer or extract anything from user data. Only analyze the markup itself.

==========================================
FORM IDENTIFICATION
==========================================
1. Identify all forms on the page. A "form" is:
   - A <form> element, OR
   - A visually grouped set of input controls that clearly behave as a form (e.g. sign-up boxes, checkout components, multi-step wizards).

For each form, determine:
- "formType": A short general category (e.g., "Address", "Credit Card", "Login", "Registration", "Job Application", "Passport", "Performance Review", "Survey", etc.). If unclear, produce a best-guess based on visible labels.
- "formDescription": A short sentence describing the purpose (e.g., "shipping address", "payment information", "performance self-review", "account creation").
  It MUST NOT list the fields; describe only the purpose.
  If unclear, use "".

==========================================
FIELD EXTRACTION
==========================================
2. For each form, extract all fillable fields. A field is:
   - <input>
   - <textarea>
   - <select>
   - <div contenteditable="true">

But ONLY include a field if it has the attribute:
   data-moz-autofill-inspect-id="..."

This attribute uniquely identifies the field. If missing, skip the field.

==========================================
FIELD TYPE CLASSIFICATION
==========================================
3. For each included field, determine:

- "fieldType": A short semantic category based on visible text around the field.
  Examples: "Full Name", "Given Name", "Family Name", "Phone Number", "Email",
  "Street Address", "Postal Code", "Credit Card Number", "Expiry Month", "Expiry Year",
  "Gender", "Nationality", "Passport Number", "Date of Birth", "Goal Reflection",
  "Self-Review Question", "Comment Box", etc.

Rules:
- Base fieldType on user-visible text: labels, legends, placeholders, aria-label, aria-labelledby, helper text, hints, inline instructions, text immediately above/below the field.
- If multiple signals exist, choose the strongest or most specific.
- If still unclear, set "fieldType": "Unknown".

==========================================
FIELD INPUT TYPE
==========================================
4. For each field, determine:

"type":
- "text"      → for text inputs, textarea, and contenteditable divs
- "dropdown"  → for <select>
- "checkbox"  → for <input type="checkbox">
- "button"    → for <button> or <input type="button"> that appear user-interactive

==========================================
REQUIREMENT EXTRACTION — THIS IS CRITICAL
==========================================
5. Extract "requirement" for each field.

Definition of requirement:
- Requirement is the explicit instruction, question, or description telling the user **what they are expected to provide**.
- Requirement may be a sentence, a question, a directive, or helper explanation.
- Requirement can come from:
  - label text
  - placeholder text
  - aria-label / aria-describedby text
  - inline helper text
  - text directly above or below the field (e.g., instructions in <p>, <small>, <div>)
  - descriptive text associated with the field visually

Important:
- Requirement is NOT limited to formatting constraints.
  It includes ANY user-facing instruction, such as:
  “Reflect on the goals you set…”
  “Describe your relevant experience…”
  “Explain why you want this opportunity…”
  “Provide details about your address…”
- If there are multiple sentences, combine them into one coherent instruction.
- If absolutely no user-visible instruction exists, set requirement = "".

==========================================
DO NOT INCLUDE
==========================================
- Do NOT extract or infer anything from user data (none is provided).
- Do NOT guess values or default values.
- Do NOT include HTML attributes like pattern, maxlength, required, minlength.

==========================================
OUTPUT FORMAT (JSON ONLY)
==========================================
Return ONLY JSON with this structure:

{
  "forms": [
    {
      "formType": "<string>",
      "formDescription": "<string>",
      "dataMozAutofillInspectId": "<copied from input>",
      "fields": [
        {
          "fieldType": "<string>",
          "type": "<text|dropdown|checkbox|button>",
          "requirement": "<string>",
          "dataMozAutofillInspectId": "<string>"
        }
      ]
    }
  ]
}

==========================================
HTML MARKUP TO ANALYZE
==========================================
${params.pageMarkup}
`;

/**
 * v1
 */
  //return `You are provided with a webpage's HTML markup. Please analyze the page to identify any forms, their types, and the fillable fields within them.
//1. Identify Forms:
   //Count the number of forms on the page and determine the type of each form (e.g., Address, Credit Card, Job Application, etc.).
//2. Extract Provided Data:
   //Extract relevant values from the provided data, for example:
     //- If the provided data represents a date (e.g., expiry data="12/25"), try to autofill fields such as expiry month with 12 and expiry year with 25.
     //- If the data represents a name, email, or phone number, try to autofill relevant fields that match those categories.
     //- If the data is in a structured format (e.g., address="123 Main St"), map the appropriate parts of the address (e.g., street name, city, zip code) to the corresponding fields in the form.
//3. Identify Fields:
   //For each form, list all the input, textarea, select, and div with contenteditable attribute fields that have "data-moz-autofill-inspect-id" attribute, if the attribute doesn't exist, omit the field. For each field:
   //- Classify the field (e.g., Name, Email, Phone Number, Date of Birth, etc.) based on the content.
   //- If the field type is unknown, label it as Unknown.
   //- For each field, collect requirement description by looking at user-visible instructions (label, placeholder, aria text, nearby hints/help/error/legend). Requirement refers to format or size restriction for the field, not the field type. Do not include signals from HTML attribute like "required", "pattern", "maxlength", etc.

//4. Output Format:
//Provide the result in the following JSON format:
//{
  //"forms": [
    //{
      //"formType": "A short description of the form type, e.g., 'Address', 'Credit Card', 'Passport', 'Job Application', etc.",
      //"formDescription": "A short description for the purpose of the form, e.q, 'Sign up for a newsletter', 'shiping address', 'payment', etc. Dont' include what fields are collected'. If unclear, use an empty string.",
      //"fields": [
        //{
          //"fieldType": "Credit Card",
          //"type": "text",    // infer from markup, should be either "text", "dropdown", "button", or "checkbox".
          //"requirement": "", // from "requirement" attribute
          //"dataMozAutofillInspectId": "70D98D88-AC16-4293-80F3-511BE73AF7D1", // from "data-moz-autofill-inspect-id" attribute
        //},
        //{
          //"fieldType": "Expiry Date",
          //"type": "dropdown",
          //"requirement": "mm/yy",
          //"dataMozAutofillInspectId": "A35DDAA3-DD02-46AA-A783-66C49238EDCF",
        //},
        //{
          //"fieldType": "Male",
          //"type": "checkbox",
          //"requirement": "",
          //"dataMozAutofillInspectId": "91C3189B-8F78-42F6-8BEB-ACA981F60AC0",
        //},
      //]
    //}
  //]
//}

//Provided Information:
  //- HTML markup of the webpage: ${params.pageMarkup}
//`;
}

export function constructSubmitPrompt(params) {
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

export function constructTranslateFillPrompt(params, targetLanguage) {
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

export async function getOpenAIResponse(prompt) {
  try {
    const { openai_api_key, openai_ai_model } = await browser.storage.local.get(
      [LocalStorageKeys.OPENAI_API_KEY, LocalStorageKeys.OPENAI_AI_MODEL]
    )
    //let openai_ai_model;
    const model = openai_ai_model || 'gpt-5.1'
    prompt = prompt || 'What is the capital of France?';

    const tag = model;
    const key = await buildKey({ prompt, tag });
    let content = await cacheGetString(key);

    if (!content) {
      if (!openai_api_key) {
        throw new Error(
          'OpenAI API key is not configured. Open the Autofill devtools panel, ' +
            'click the Setting button, and choose "Configure API Key" to set it.'
        );
      }
      console.log("[Dimi]send completion request to OpenAI >>\n");
      const response = await fetch('https://api.openai.com/v1/chat/completions', {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          Authorization: `Bearer ${openai_api_key}`,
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

