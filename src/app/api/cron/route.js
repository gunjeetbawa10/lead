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

export async function GET(request) {
  // Verify cron secret
  const auth = request.headers.get("authorization");
  const secret = process.env.CRON_SECRET;
  if (secret && auth !== `Bearer ${secret}`) {
    console.warn("[LEADPRO CRON] Unauthorized request blocked");
    return Response.json({ error: "Unauthorized" }, { status: 401 });
  }

  // Skip weekends
  const day = new Date().getDay();
  if (day === 0 || day === 6) {
    console.log("[LEADPRO CRON] Weekend — skipping run");
    return Response.json({ message: "Weekend — skipping", day });
  }

  // Only run 9am-5pm UTC
  const hour = new Date().getUTCHours();
  if (hour < 9 || hour >= 17) {
    console.log(`[LEADPRO CRON] Outside business hours (${hour}:00 UTC) — skipping`);
    return Response.json({ message: `Outside business hours (${hour}:00 UTC)` });
  }

  console.log(`[LEADPRO CRON] ✅ Starting automatic run — ${new Date().toUTCString()}`);

  const config = getConfig();
  const optionalEnv = new Set(["NOTION_PHONE_PROPERTY", "NOTION_CITY_PROPERTY", "NOTION_CATEGORY_PROPERTY"]);
  const missing = Object.entries(config)
    .filter(([k, v]) => !v && !optionalEnv.has(k))
    .map(([k]) => k);
  if (missing.length) {
    console.error(`[LEADPRO CRON] Missing env vars: ${missing.join(", ")}`);
    return Response.json({ error: `Missing: ${missing.join(", ")}` }, { status: 500 });
  }

  // Get targets from env
  const cities  = (process.env.TARGET_CITIES  || "London").split(",").map(c => c.trim()).filter(Boolean);
  const niches  = (process.env.TARGET_NICHES  || "yoga studio").split(",").map(n => n.trim()).filter(Boolean);

  console.log(`[LEADPRO CRON] Cities: ${cities.join(", ")}`);
  console.log(`[LEADPRO CRON] Niches: ${niches.join(", ")}`);

  const allLogs = [];
  const results = [];

  for (const city of cities) {
    for (const niche of niches) {
      const { log, logs } = createLogger();
      try {
        console.log(`[LEADPRO CRON] Running: "${niche}" in "${city}"`);
        const result = await runPipeline({ niche, city, config, log });
        results.push({ city, niche, ...result });
        allLogs.push(...logs);
      } catch (e) {
        console.error(`[LEADPRO CRON ERROR] ${city}/${niche}: ${e.message}`);
        allLogs.push({ msg: `Failed ${city}/${niche}: ${e.message}`, type: "error" });
      }
      // Pause between runs
      await new Promise(r => setTimeout(r, 2000));
    }
  }

  console.log(`[LEADPRO CRON] ✅ All done. Results:`, JSON.stringify(results));
  return Response.json({ success: true, results, logs: allLogs });
}
