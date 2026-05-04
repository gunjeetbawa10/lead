
const DAILY_EMAIL_LIMIT = 50;

// ─── DEBUG LOGGER ─────────────────────────────────────────────────────────────
export function createLogger() {
  const logs = [];
  const log = (msg, type = "info") => {
    const entry = { msg, type, time: new Date().toLocaleTimeString() };
    logs.push(entry);
    const prefix = { info: "ℹ️", success: "✅", warn: "⚠️", error: "❌" }[type] || "ℹ️";
    console.log(`[LEADPRO ${type.toUpperCase()}] ${prefix} ${msg}`);
  };
  return { log, logs };
}

// ─── APIFY: Scrape Google Maps ────────────────────────────────────────────────
export async function scrapeBusinesses(niche, city, apiKey) {
  console.log(`[LEADPRO SCRAPE] Starting scrape: "${niche}" in "${city}"`);

  const input = {
    searchStringsArray: [`${niche} in ${city}`],
    maxCrawledPlacesPerSearch: 20,
    language: "en",
    exportPlaceUrls: false,
    includeHistogram: false,
    includeOpeningHours: false,
    includePeopleAlsoSearch: false,
  };

  const url = `https://api.apify.com/v2/acts/compass~crawler-google-places/run-sync-get-dataset-items?token=${apiKey}&timeout=120`;

  console.log(`[LEADPRO SCRAPE] Calling Apify API...`);
  const res = await fetch(url, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify(input),
  });

  if (!res.ok) {
    const err = await res.json().catch(() => ({}));
    const msg = err.error?.message || `Apify returned ${res.status}`;
    console.error(`[LEADPRO SCRAPE ERROR] ${msg}`);
    throw new Error(msg);
  }

  const results = await res.json();
  console.log(`[LEADPRO SCRAPE] Raw results from Apify: ${results.length}`);

  const mapped = results.map(r => ({
    name:    r.title || "Unknown",
    phone:   r.phone || r.phoneUnformatted || "",
    email:   r.email || r.emails?.[0] || "",
    website: r.website || "",
    address: r.address || "",
    rating:  String(r.totalScore || ""),
    city,
    niche,
  }));

  for (const biz of mapped) {
    if (!biz.email && biz.website) {
      console.log(`[LEADPRO] Checking website for email: ${biz.website}`);
      biz.email = await extractEmailFromWebsite(biz.website);
      if (biz.email) {
        console.log(`[LEADPRO] Found email: ${biz.email}`);
      }
      await new Promise(r => setTimeout(r, 500)); // polite delay
    }
  }

  console.log(`[LEADPRO SCRAPE] Mapped ${mapped.length} businesses`);
  return mapped;
}

async function extractEmailFromWebsite(url) {
  if (!url) return "";
  try {
    const res = await fetch(url, {
      signal: AbortSignal.timeout(5000),
      headers: { "User-Agent": "Mozilla/5.0" }
    });
    const html = await res.text();
    const matches = html.match(
      /[a-zA-Z0-9._%+\-]+@[a-zA-Z0-9.\-]+\.[a-zA-Z]{2,}/g
    ) || [];
    // Filter out common false positives
    const filtered = matches.filter(e =>
      !e.includes("example.com") &&
      !e.includes("sentry.io") &&
      !e.includes("wix.com") &&
      !e.endsWith(".png") &&
      !e.endsWith(".jpg")
    );
    return filtered[0] || "";
  } catch {
    return "";
  }
}

const NOTION_VERSION = "2022-06-28";

function notionDbHeaders(config) {
  return {
    Authorization: `Bearer ${config.NOTION_API_KEY}`,
    "Notion-Version": NOTION_VERSION,
  };
}

function normalizeWebsiteForNotion(url) {
  const u = (url || "").trim();
  if (!u) return "";
  if (/^https?:\/\//i.test(u)) return u;
  if (/^www\./i.test(u)) return `https://${u}`;
  if (u.includes(".") && !/\s/.test(u)) return `https://${u}`;
  return u;
}

function formatNotionError(body) {
  if (body == null || typeof body !== "object") return String(body ?? "empty response");
  const m = body.message || body.code;
  if (m) return String(m);
  try {
    return JSON.stringify(body).slice(0, 800);
  } catch {
    return "Unknown Notion error";
  }
}

/** Load database property names + types so writes match your board (e.g. "Phone number" vs "City"). */
export async function fetchNotionDatabaseSchema(config) {
  const res = await fetch(`https://api.notion.com/v1/databases/${config.NOTION_DATABASE_ID}`, {
    headers: { ...notionDbHeaders(config) },
  });
  const body = await res.json().catch(() => ({}));
  if (!res.ok) {
    throw new Error(formatNotionError(body) || `Notion database ${res.status}`);
  }
  return body.properties || {};
}

function firstKeyWhere(properties, predicate) {
  for (const [key, meta] of Object.entries(properties)) {
    if (predicate(key, meta)) return key;
  }
  return null;
}

function keyMatchesAny(key, patterns) {
  const k = key.trim();
  return patterns.some((re) => re.test(k));
}

/**
 * Map logical fields → { key, type } using Notion schema + optional env overrides.
 */
export function resolveNotionBindings(properties, config) {
  const titleKey =
    firstKeyWhere(properties, (_, m) => m.type === "title") || "Name";

  const phoneOverride = config.NOTION_PHONE_PROPERTY?.trim();
  const cityOverride = config.NOTION_CITY_PROPERTY?.trim();

  let phoneKey = phoneOverride && properties[phoneOverride] ? phoneOverride : null;
  let phoneType = phoneKey ? properties[phoneKey].type : null;
  // Prefer canonical column name "Phone" (Notion UI: Phone → API phone_number or Text → rich_text)
  if (!phoneKey && properties.Phone) {
    const t = properties.Phone.type;
    if (t === "phone_number" || t === "rich_text") {
      phoneKey = "Phone";
      phoneType = t;
    }
  }
  if (!phoneKey) {
    phoneKey = firstKeyWhere(properties, (_, m) => m.type === "phone_number");
    phoneType = phoneKey ? "phone_number" : null;
  }
  if (!phoneKey) {
    phoneKey = firstKeyWhere(
      properties,
      (k, m) =>
        m.type === "rich_text" &&
        keyMatchesAny(k, [/^phone$/i, /phone\s*number/i, /phone\s*#?$/i, /^tel$/i, /telephone/i])
    );
    phoneType = phoneKey ? "rich_text" : null;
  }

  let cityKey = cityOverride && properties[cityOverride] ? cityOverride : null;
  let cityType = cityKey ? properties[cityKey].type : null;
  // Prefer "City" with Notion Text (API: rich_text) or Select
  if (!cityKey && properties.City) {
    const t = properties.City.type;
    if (t === "rich_text" || t === "select") {
      cityKey = "City";
      cityType = t;
    }
  }
  if (!cityKey) {
    cityKey = firstKeyWhere(
      properties,
      (k, m) =>
        (m.type === "rich_text" || m.type === "select") &&
        (k.toLowerCase() === "city" ||
          keyMatchesAny(k, [/^town$/i, /location/i, /city\s*name/i, /^area$/i, /region/i]))
    );
    cityType = cityKey ? properties[cityKey].type : null;
  }
  if (!cityKey) {
    cityKey = firstKeyWhere(
      properties,
      (k, m) =>
        (m.type === "rich_text" || m.type === "select") &&
        /city/i.test(k) &&
        k !== titleKey
    );
    cityType = cityKey ? properties[cityKey].type : null;
  }
  if (!cityKey) {
    cityKey = firstKeyWhere(
      properties,
      (k, m) =>
        m.type === "rich_text" &&
        k !== titleKey &&
        !/^phone/i.test(k) &&
        !keyMatchesAny(k, [/niche/i, /email/i, /website/i, /address/i, /rating/i, /status/i])
    );
  }
  if (cityKey && !cityType) cityType = properties[cityKey]?.type;

  // Prefer "Email" (Notion UI: Email → API type email)
  let emailKey = properties.Email?.type === "email" ? "Email" : null;
  if (!emailKey) emailKey = firstKeyWhere(properties, (_, m) => m.type === "email");
  const websiteKey = firstKeyWhere(
    properties,
    (k, m) => m.type === "url" && keyMatchesAny(k, [/website/i, /^url$/i, /site$/i])
  ) || firstKeyWhere(properties, (_, m) => m.type === "url");

  // Business category = search niche (e.g. "accountant", "plumber"). Prefer "Category" or "Niche" (Text or Select).
  const categoryOverride = config.NOTION_CATEGORY_PROPERTY?.trim();
  let nicheKey = null;
  if (categoryOverride && properties[categoryOverride]) {
    const t = properties[categoryOverride].type;
    if (t === "rich_text" || t === "select") nicheKey = categoryOverride;
  }
  if (!nicheKey && properties.Category) {
    const t = properties.Category.type;
    if (t === "rich_text" || t === "select") nicheKey = "Category";
  }
  if (!nicheKey && properties.Niche) {
    const t = properties.Niche.type;
    if (t === "rich_text" || t === "select") nicheKey = "Niche";
  }
  if (!nicheKey) {
    nicheKey = firstKeyWhere(
      properties,
      (k, m) =>
        (m.type === "rich_text" || m.type === "select") &&
        keyMatchesAny(k, [/niche/i, /category/i, /business\s*type/i, /industry/i, /^type$/i]) &&
        k !== cityKey
    );
  }

  const nicheType = nicheKey ? properties[nicheKey].type : null;

  const addressKey = firstKeyWhere(
    properties,
    (k, m) =>
      m.type === "rich_text" && keyMatchesAny(k, [/address/i, /street/i]) && k !== cityKey
  );

  const ratingKey = firstKeyWhere(
    properties,
    (k, m) =>
      (m.type === "rich_text" || m.type === "number") &&
      keyMatchesAny(k, [/rating/i, /score/i, /stars?/i])
  );

  const statusKey = firstKeyWhere(
    properties,
    (k, m) => m.type === "select" && keyMatchesAny(k, [/^status$/i, /stage/i])
  ) || firstKeyWhere(properties, (_, m) => m.type === "select");

  return {
    titleKey,
    phone: phoneKey ? { key: phoneKey, type: phoneType } : null,
    city: cityKey
      ? { key: cityKey, type: cityType, schema: cityType === "select" ? properties[cityKey] : null }
      : null,
    email: emailKey ? { key: emailKey, type: "email" } : null,
    website: websiteKey ? { key: websiteKey, type: "url" } : null,
    niche: nicheKey
      ? { key: nicheKey, type: nicheType, schema: nicheType === "select" ? properties[nicheKey] : null }
      : null,
    address: addressKey ? { key: addressKey, type: "rich_text" } : null,
    rating: ratingKey ? { key: ratingKey, type: properties[ratingKey].type } : null,
    status: statusKey ? { key: statusKey, type: "select" } : null,
  };
}

function selectPayloadFromSchema(propSchema, raw) {
  if (!raw || !propSchema || propSchema.type !== "select") return null;
  const opts = propSchema.select?.options || [];
  if (!opts.length) return null;
  const v = String(raw).trim();
  if (opts.some((o) => o.name === v)) return { select: { name: v } };
  const hit = opts.find((o) => o.name.toLowerCase() === v.toLowerCase());
  if (hit) return { select: { name: hit.name } };
  return null;
}

function buildPayloadValue(binding, business, websiteUrl, part) {
  if (!binding) return null;
  const { type } = binding;
  switch (part) {
    case "phone":
      if (!business.phone) return null;
      if (type === "phone_number") return { phone_number: String(business.phone).trim() };
      if (type === "rich_text") {
        return { rich_text: [{ text: { content: String(business.phone).trim() } }] };
      }
      return null;
    case "email":
      if (!business.email) return null;
      return { email: business.email };
    case "city":
      if (!business.city) return null;
      if (type === "rich_text") return { rich_text: [{ text: { content: business.city } }] };
      if (type === "select" && binding.schema) return selectPayloadFromSchema(binding.schema, business.city);
      return null;
    case "niche":
      if (!business.niche) return null;
      if (type === "rich_text") return { rich_text: [{ text: { content: business.niche } }] };
      if (type === "select" && binding.schema) return selectPayloadFromSchema(binding.schema, business.niche);
      return null;
    case "address":
      if (!business.address) return null;
      return { rich_text: [{ text: { content: business.address } }] };
    case "website":
      if (!websiteUrl) return null;
      return { url: websiteUrl };
    case "rating":
      if (!business.rating) return null;
      if (type === "number") {
        const n = Number(business.rating);
        return Number.isFinite(n) ? { number: n } : null;
      }
      return { rich_text: [{ text: { content: business.rating } }] };
    default:
      return null;
  }
}

function assembleBusinessProperties(bindings, business, websiteUrl, statusName, opts = {}) {
  const { withStatus = true, includeWebsite = true } = opts;
  const web = includeWebsite ? websiteUrl : "";
  const out = {};
  out[bindings.titleKey] = { title: [{ text: { content: business.name || "Unknown" } }] };

  const phoneVal = bindings.phone && buildPayloadValue(bindings.phone, business, web, "phone");
  if (phoneVal) out[bindings.phone.key] = phoneVal;

  const emailVal = bindings.email && buildPayloadValue(bindings.email, business, web, "email");
  if (emailVal) out[bindings.email.key] = emailVal;

  if (bindings.city) {
    const v = buildPayloadValue(bindings.city, business, web, "city");
    if (v) out[bindings.city.key] = v;
  }

  if (bindings.niche) {
    const v = buildPayloadValue(bindings.niche, business, web, "niche");
    if (v) out[bindings.niche.key] = v;
  }

  const addrVal = bindings.address && buildPayloadValue(bindings.address, business, web, "address");
  if (addrVal) out[bindings.address.key] = addrVal;

  const webVal = bindings.website && buildPayloadValue(bindings.website, business, web, "website");
  if (webVal) out[bindings.website.key] = webVal;

  const rateVal = bindings.rating && buildPayloadValue(bindings.rating, business, web, "rating");
  if (rateVal) out[bindings.rating.key] = rateVal;

  if (withStatus && bindings.status && statusName) {
    out[bindings.status.key] = { select: { name: statusName } };
  }

  return out;
}

// ─── NOTION: Get already saved businesses (avoid duplicates) ─────────────────
export async function getSavedBusinessNames(config, bindings) {
  const titleKey = bindings?.titleKey || "Name";
  console.log(`[LEADPRO NOTION] Fetching existing records to skip duplicates...`);
  try {
    const res = await fetch(`https://api.notion.com/v1/databases/${config.NOTION_DATABASE_ID}/query`, {
      method: "POST",
      headers: {
        ...notionDbHeaders(config),
        "Content-Type": "application/json",
      },
      body: JSON.stringify({ page_size: 100 }),
    });
    if (!res.ok) {
      console.warn(`[LEADPRO NOTION WARN] Could not fetch existing records: ${res.status}`);
      return [];
    }
    const data = await res.json();
    const names = data.results
      .map((r) => r.properties?.[titleKey]?.title?.[0]?.plain_text || "")
      .filter(Boolean);
    console.log(`[LEADPRO NOTION] Found ${names.length} existing records`);
    return names;
  } catch (e) {
    console.warn(`[LEADPRO NOTION WARN] getSavedBusinessNames failed: ${e.message}`);
    return [];
  }
}

// ─── NOTION: Save a business ──────────────────────────────────────────────────
export async function saveToNotion(business, status, config, bindings) {
  if (!bindings?.titleKey) {
    throw new Error("Notion bindings missing — run pipeline must load the database schema first");
  }
  console.log(`[LEADPRO NOTION] Saving: ${business.name}`);

  const websiteUrl = normalizeWebsiteForNotion(business.website);

  const tiers = [
    { label: "full+status", props: () => assembleBusinessProperties(bindings, business, websiteUrl, status, { withStatus: true, includeWebsite: true }) },
    { label: "no status", props: () => assembleBusinessProperties(bindings, business, websiteUrl, status, { withStatus: false, includeWebsite: true }) },
    { label: "no website", props: () => assembleBusinessProperties(bindings, business, websiteUrl, status, { withStatus: false, includeWebsite: false }) },
    {
      label: "title+phone+city",
      props: () => {
        const o = {
          [bindings.titleKey]: { title: [{ text: { content: business.name || "Unknown" } }] },
        };
        const p = bindings.phone && buildPayloadValue(bindings.phone, business, "", "phone");
        if (p) o[bindings.phone.key] = p;
        const c = bindings.city && buildPayloadValue(bindings.city, business, "", "city");
        if (c) o[bindings.city.key] = c;
        return o;
      },
    },
    { label: "title only", props: () => ({ [bindings.titleKey]: { title: [{ text: { content: business.name || "Unknown" } }] } }) },
  ];

  const doSave = async (props) => {
    return fetch("https://api.notion.com/v1/pages", {
      method: "POST",
      headers: {
        ...notionDbHeaders(config),
        "Content-Type": "application/json",
      },
      body: JSON.stringify({
        parent: { database_id: config.NOTION_DATABASE_ID },
        properties: props,
      }),
    });
  };

  let lastBody = {};
  for (let i = 0; i < tiers.length; i++) {
    const { label, props } = tiers[i];
    const res = await doSave(props());
    if (res.ok) {
      const page = await res.json();
      if (i > 0) {
        console.warn(`[LEADPRO NOTION WARN] Saved "${business.name}" via fallback "${label}" (tier ${i + 1}/${tiers.length})`);
      } else {
        console.log(`[LEADPRO NOTION] ✅ Saved: ${business.name}`);
      }
      return page.id;
    }
    lastBody = await res.json().catch(() => ({}));
    console.warn(`[LEADPRO NOTION WARN] Attempt "${label}" failed: ${formatNotionError(lastBody)}`);
  }

  throw new Error(`Notion save failed: ${formatNotionError(lastBody)}`);
}

// ─── NOTION: Update status ────────────────────────────────────────────────────
export async function updateNotionStatus(pageId, status, config, bindings) {
  if (!pageId) return;
  const statusKey = bindings?.status?.key || "Status";
  try {
    const res = await fetch(`https://api.notion.com/v1/pages/${pageId}`, {
      method: "PATCH",
      headers: {
        ...notionDbHeaders(config),
        "Content-Type": "application/json",
      },
      body: JSON.stringify({
        properties: { [statusKey]: { select: { name: status } } },
      }),
    });
    if (!res.ok) {
      const err = await res.json().catch(() => ({}));
      console.warn(`[LEADPRO NOTION WARN] Status PATCH failed: ${formatNotionError(err)}`);
      return;
    }
    console.log(`[LEADPRO NOTION] Updated status to "${status}" for page ${pageId}`);
  } catch (e) {
    console.warn(`[LEADPRO NOTION WARN] Could not update status: ${e.message}`);
  }
}

// ─── GMAIL: Send email ────────────────────────────────────────────────────────
const SUBJECTS = [
  (n) => `Quick question about ${n}`,
  (n) => `${n} — I noticed something`,
  (n) => `Found your business on Google`,
  (n) => `One thing missing from ${n}`,
  (n) => `Is ${n} looking for more customers?`,
];

const OPENINGS = [
  (niche, city) => `I was searching for a ${niche} in ${city} today and came across your business.`,
  (niche, city) => `I found your listing on Google Maps while looking for ${niche} services in ${city}.`,
  (niche, city) => `I spotted your business while browsing Google for ${niche} in ${city}.`,
  (niche, city) => `Quick one — I searched for ${niche} in ${city} and your business came up.`,
];

function pick(arr, seed) {
  const idx = seed.split("").reduce((a, c) => a + c.charCodeAt(0), 0) % arr.length;
  return arr[idx];
}

export function buildEmail(business, config) {
  const seed = business.name + business.city;
  const subject = pick(SUBJECTS, seed)(business.name);
  const opening = pick(OPENINGS, seed + "o")(business.niche, business.city);
  const firstName = config.YOUR_NAME?.split(" ")[0] || config.YOUR_NAME || "there";

  const text = `Hi,

${opening}

I noticed you don't have a website — which means potential customers are probably going to your competitors instead.

I build clean, fast websites for local businesses. I'll send you a free preview of what yours could look like — no commitment, no payment upfront.

If you like it, I can have it live in 7 days for €500.

Worth a look?

${config.YOUR_NAME}
${config.YOUR_PHONE}`;

  const html = `<!DOCTYPE html>
<html><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"></head>
<body style="font-family:Arial,sans-serif;font-size:15px;color:#1a1a1a;line-height:1.8;max-width:480px;margin:0 auto;padding:24px;background:#ffffff;">
  <p>Hi,</p>
  <p>${opening}</p>
  <p>I noticed you don't have a website — which means potential customers are probably going to your competitors instead.</p>
  <p>I build clean, fast websites for local businesses. I'll send you a <strong>free preview</strong> of what yours could look like — no commitment, no payment upfront.</p>
  <p>If you like it, I can have it live in <strong>7 days</strong>.</p>
  <p>Worth a look?</p>
  <p style="margin-top:32px;color:#333;">${config.YOUR_NAME}<br/>${config.YOUR_PHONE}</p>
</body></html>`;

  return { subject, text, html };
}

export async function sendViaGmail(to, business, config) {
  if (!to?.includes("@")) throw new Error(`Invalid email: ${to}`);

  const { subject, text, html } = buildEmail(business, config);
  const firstName = config.YOUR_NAME?.split(" ")[0] || config.YOUR_NAME;

  console.log(`[LEADPRO GMAIL] Sending to ${to} — Subject: "${subject}"`);

  // Use Gmail SMTP via nodemailer
  const nodemailer = await import("nodemailer");

  const transporter = nodemailer.default.createTransport({
    service: "gmail",
    auth: {
      user: config.GMAIL_USER,
      pass: config.GMAIL_APP_PASSWORD, // App Password (not your Gmail password)
    },
  });

  await transporter.sendMail({
    from: `${firstName} <${config.GMAIL_USER}>`,
    to,
    subject,
    text,
    html,
    headers: {
      "X-Priority": "3",
      "X-Mailer": "Outlook 16.0",
    },
  });

  console.log(`[LEADPRO GMAIL] ✅ Email sent to ${to}`);
}

// ─── MAIN PIPELINE RUNNER ─────────────────────────────────────────────────────
export async function runPipeline({ niche, city, config, log }) {
  let emailsSentToday = 0;
  let saved = 0;
  let sent = 0;

  // Step 1: Scrape
  log(`🔍 Scraping "${niche}" businesses in ${city}...`);
  let businesses;
  try {
    businesses = await scrapeBusinesses(niche, city, config.APIFY_API_TOKEN);
    log(`Found ${businesses.length} businesses`, "success");
  } catch (e) {
    log(`Scrape failed: ${e.message}`, "error");
    throw e;
  }

  if (businesses.length === 0) {
    log("No businesses found — try a different niche or city", "warn");
    return { found: 0, saved: 0, sent: 0 };
  }

  // Step 2: Load Notion schema (real column names + types) then check duplicates
  log(`Checking Notion for duplicates...`);
  let notionBindings;
  try {
    const schemaProps = await fetchNotionDatabaseSchema(config);
    notionBindings = resolveNotionBindings(schemaProps, config);
    const phoneInfo = notionBindings.phone
      ? `${notionBindings.phone.key} (${notionBindings.phone.type})`
      : "—";
    const cityInfo = notionBindings.city
      ? `${notionBindings.city.key} (${notionBindings.city.type})`
      : "—";
    const nicheInfo = notionBindings.niche
      ? `${notionBindings.niche.key} (${notionBindings.niche.type})`
      : "—";
    log(`Notion columns → title: "${notionBindings.titleKey}" | phone: ${phoneInfo} | city: ${cityInfo} | category: ${nicheInfo}`, "info");
  } catch (e) {
    log(`Cannot read Notion database (fix integration + sharing): ${e.message}`, "error");
    throw e;
  }

  const existing = await getSavedBusinessNames(config, notionBindings);
  const newBusinesses = businesses.filter(b => !existing.includes(b.name));
  const skipped = businesses.length - newBusinesses.length;
  if (skipped > 0) log(`Skipped ${skipped} already in Notion`, "warn");
  log(`${newBusinesses.length} new businesses to process`, "success");

  // Step 3: Save + Email each one
  for (const business of newBusinesses) {
    if (emailsSentToday >= DAILY_EMAIL_LIMIT) {
      log(`Daily email limit of ${DAILY_EMAIL_LIMIT} reached — stopping`, "warn");
      break;
    }

    // Save to Notion
    let pageId = null;
    try {
      pageId = await saveToNotion(business, "Saved", config, notionBindings);
      saved++;
      log(`Saved → ${business.name} (${business.phone || "no phone"})`, "success");
    } catch (e) {
      log(`Failed to save ${business.name}: ${e.message}`, "error");
    }

    // Send email if available
    if (business.email) {
      // Human-like delay: 30-90 seconds between emails
      const delay = 30000 + Math.random() * 60000;
      log(`Waiting ${Math.round(delay / 1000)}s before next email (anti-spam)...`);
      await new Promise(r => setTimeout(r, Math.min(delay, 3000))); // capped at 3s in UI mode

      try {
        await sendViaGmail(business.email, business, config);
        await updateNotionStatus(pageId, "Sent", config, notionBindings);
        emailsSentToday++;
        sent++;
        log(`✉️ Email sent → ${business.name} (${business.email})`, "success");
      } catch (e) {
        await updateNotionStatus(pageId, "Failed", config, notionBindings);
        log(`Email failed → ${business.name}: ${e.message}`, "error");
      }
    } else {
      await updateNotionStatus(pageId, "No Email", config, notionBindings);
      log(`No email → ${business.name} (saved to Notion only)`, "warn");
    }

    // Small pause between saves
    await new Promise(r => setTimeout(r, 500));
  }

  log(`✅ Done! Found: ${businesses.length} | Saved: ${saved} | Emails sent: ${sent}`, "success");
  return { found: businesses.length, saved, sent };
}
