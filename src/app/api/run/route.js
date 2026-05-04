import { runPipeline, createLogger } from "@/lib/pipeline";

export const dynamic = "force-dynamic";
export const maxDuration = 300;

const getConfig = () => ({
  APIFY_API_TOKEN:    process.env.APIFY_API_TOKEN,
  GMAIL_USER:         process.env.GMAIL_USER,
  GMAIL_APP_PASSWORD: process.env.GMAIL_APP_PASSWORD,
  YOUR_NAME:          process.env.YOUR_NAME,
  YOUR_PHONE:         process.env.YOUR_PHONE,
  NOTION_API_KEY:     process.env.NOTION_API_KEY,
  NOTION_DATABASE_ID: process.env.NOTION_DATABASE_ID,
  NOTION_PHONE_PROPERTY: process.env.NOTION_PHONE_PROPERTY,
  NOTION_CITY_PROPERTY: process.env.NOTION_CITY_PROPERTY,
  NOTION_CATEGORY_PROPERTY: process.env.NOTION_CATEGORY_PROPERTY,
});

export async function POST(request) {
  const body = await request.json().catch(() => ({}));
  const { niche, city } = body;

  if (!niche || !city) {
    return Response.json({ error: "niche and city are required" }, { status: 400 });
  }

  const config = getConfig();

  // Validate all env vars are set (optional keys may be unset)
  const optionalEnv = new Set(["NOTION_PHONE_PROPERTY", "NOTION_CITY_PROPERTY", "NOTION_CATEGORY_PROPERTY"]);
  const missing = Object.entries(config)
    .filter(([k, v]) => !v && !optionalEnv.has(k))
    .map(([k]) => k);
  if (missing.length) {
    console.error(`[LEADPRO] Missing env vars: ${missing.join(", ")}`);
    return Response.json({
      error: `Missing environment variables: ${missing.join(", ")}. Check your .env.local file.`
    }, { status: 500 });
  }

  const { log, logs } = createLogger();

  try {
    const result = await runPipeline({ niche, city, config, log });
    return Response.json({ success: true, result, logs });
  } catch (e) {
    console.error(`[LEADPRO FATAL] ${e.message}`);
    return Response.json({ success: false, error: e.message, logs }, { status: 500 });
  }
}
