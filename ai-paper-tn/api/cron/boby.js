import { createClient } from "@supabase/supabase-js";

const SUPABASE_URL = process.env.NEXT_PUBLIC_SUPABASE_URL || process.env.SUPABASE_URL;
const SUPABASE_SERVICE_ROLE_KEY = process.env.SUPABASE_SERVICE_ROLE_KEY;
const DEEPSEEK_API_KEY = process.env.DEEPSEEK_API_KEY;
const RESEND_API_KEY = process.env.RESEND_API_KEY;
const ADMIN_NOTIFY_EMAIL =
  process.env.ADMIN_NOTIFY_EMAIL || "super_adminaipaper.visionon.world@gmail.com";

const FEED_URL = "https://www.producthunt.com/feed?category=artificial-intelligence";

function getSupabaseAdmin() {
  if (!SUPABASE_URL || !SUPABASE_SERVICE_ROLE_KEY) {
    throw new Error("Missing SUPABASE_URL or SUPABASE_SERVICE_ROLE_KEY");
  }
  return createClient(SUPABASE_URL, SUPABASE_SERVICE_ROLE_KEY, {
    auth: { persistSession: false },
  });
}

function extractDomain(rawUrl) {
  try {
    const u = new URL(rawUrl);
    return u.hostname.replace(/^www\./i, "");
  } catch {
    return null;
  }
}

function buildFaviconUrl(websiteUrl, fallbackUrl) {
  const domain = extractDomain(websiteUrl) || extractDomain(fallbackUrl);
  if (!domain) return null;
  return `https://www.google.com/s2/favicons?domain=${encodeURIComponent(domain)}&sz=128`;
}

function parseFeedCandidates(xmlText) {
  const blocks = [...xmlText.matchAll(/<(?:item|entry)\b[\s\S]*?<\/(?:item|entry)>/gi)].map(
    (m) => m[0]
  );

  return blocks
    .map((block) => {
      const titleMatch = block.match(/<title[^>]*>(?:<!\[CDATA\[)?([\s\S]*?)(?:\]\]>)?<\/title>/i);
      const linkMatch =
        block.match(/<link[^>]*href=["']([^"']+)["'][^>]*\/?>/i) ||
        block.match(/<link[^>]*>(?:<!\[CDATA\[)?([\s\S]*?)(?:\]\]>)?<\/link>/i);
      const descMatch =
        block.match(/<(?:description|summary|content:encoded)[^>]*>(?:<!\[CDATA\[)?([\s\S]*?)(?:\]\]>)?<\/(?:description|summary|content:encoded)>/i);

      const title = (titleMatch?.[1] || "").replace(/<[^>]+>/g, " ").replace(/\s+/g, " ").trim();
      const link = (linkMatch?.[1] || "").trim();
      const rawDesc = (descMatch?.[1] || "").replace(/<[^>]+>/g, " ").replace(/\s+/g, " ").trim();

      return { title, link, rawDesc };
    })
    .filter((item) => item.title && item.link);
}

async function checkUrlReachable(url) {
  try {
    const controller = new AbortController();
    const timer = setTimeout(() => controller.abort(), 7000);
    const res = await fetch(url, { method: "HEAD", signal: controller.signal });
    clearTimeout(timer);
    return res.ok || (res.status >= 300 && res.status < 400);
  } catch {
    return false;
  }
}

async function generateToolProfile(candidate) {
  const prompt = `Tu es un éditeur IA pour theais.tn. Réponds UNIQUEMENT en JSON valide (sans markdown).
Outil candidat :
- Nom : ${candidate.title}
- Lien : ${candidate.link}
- Résumé : ${candidate.rawDesc.slice(0, 800)}

Retourne exactement :
{
  "name": "string",
  "description": "string (1-2 phrases)",
  "punchline": "string (accroche courte)",
  "story": "string (contexte et origine)",
  "category": "string (ex: Code, Mixte, Productivité, Image, Audio, Vidéo)",
  "categori": ["string"],
  "badges": ["Nouveau"],
  "website_url": "string (URL officielle si connue, sinon ${candidate.link})",
  "country": "string (ou Non précisé)",
  "utility": "string",
  "target": "string",
  "payment": "string",
  "advantages": "string",
  "disadvantages": "string",
  "use_cases": ["string", "string", "string"]
}`;

  const res = await fetch("https://api.deepseek.com/chat/completions", {
    method: "POST",
    headers: {
      "Content-Type": "application/json",
      Authorization: `Bearer ${DEEPSEEK_API_KEY}`,
    },
    body: JSON.stringify({
      model: "deepseek-chat",
      temperature: 0.4,
      response_format: { type: "json_object" },
      messages: [{ role: "user", content: prompt }],
    }),
  });

  if (!res.ok) {
    throw new Error(`DeepSeek HTTP ${res.status}`);
  }

  const data = await res.json();
  const content = data?.choices?.[0]?.message?.content || "{}";
  return JSON.parse(content);
}

async function sendReportEmail(summary) {
  if (!RESEND_API_KEY || !ADMIN_NOTIFY_EMAIL) return;
  await fetch("https://api.resend.com/emails", {
    method: "POST",
    headers: {
      "Content-Type": "application/json",
      Authorization: `Bearer ${RESEND_API_KEY}`,
    },
    body: JSON.stringify({
      from: "BOBY <onboarding@resend.dev>",
      to: [ADMIN_NOTIFY_EMAIL],
      subject: `Rapport BOBY — ${summary.status} (${summary.addedCount} ajoutés)`,
      text: JSON.stringify(summary, null, 2),
    }),
  });
}

export default async function handler(req, res) {
  if (req.method !== "POST" && req.method !== "GET") {
    return res.status(405).json({ error: "Method not allowed" });
  }

  const supabase = getSupabaseAdmin();
  let checkedCount = 0;
  let flaggedCount = 0;
  let addedCount = 0;
  let candidatesCount = 0;

  try {
    const feedRes = await fetch(FEED_URL);
    if (!feedRes.ok) throw new Error(`RSS HTTP ${feedRes.status}`);
    const xmlText = await feedRes.text();

    const candidates = parseFeedCandidates(xmlText);
    candidatesCount = candidates.length;
    console.log(`Candidats RSS trouvés: ${candidatesCount}`);

    const { data: existingRows } = await supabase
      .from("ai_tools")
      .select("name, website_url");

    const existingNames = new Set(
      (existingRows || []).map((r) => (r.name || "").trim().toLowerCase())
    );
    const existingUrls = new Set(
      (existingRows || []).map((r) => (r.website_url || "").trim().toLowerCase())
    );

    for (const cand of candidates.slice(0, 5)) {
      checkedCount += 1;
      const ok = await checkUrlReachable(cand.link);
      if (!ok) flaggedCount += 1;
    }

    for (const cand of candidates) {
      if (addedCount >= 2) break;
      const normName = cand.title.toLowerCase();
      const normLink = cand.link.toLowerCase();
      if (existingNames.has(normName) || existingUrls.has(normLink)) continue;

      const ai = await generateToolProfile(cand);
      const finalName = (ai.name || cand.title).trim();
      if (existingNames.has(finalName.toLowerCase())) continue;

      const websiteUrl = (ai.website_url || cand.link).trim();
      const logoUrl = buildFaviconUrl(websiteUrl, cand.link);

      const cleanBadges = Array.isArray(ai.badges)
        ? ai.badges.map((b) => String(b).trim()).filter(Boolean)
        : ["Nouveau"];

      const cleanCategories = Array.isArray(ai.categori)
        ? ai.categori.map((c) => String(c).trim()).filter(Boolean)
        : ai.category
          ? [String(ai.category).trim()]
          : ["Assistant AI"];

      const cleanUseCases = Array.isArray(ai.use_cases)
        ? ai.use_cases.map((u) => String(u).trim()).filter(Boolean)
        : [];

      const rowToInsert = {
        name: finalName,
        description: ai.description || cand.rawDesc || null,
        punchline: ai.punchline || null,
        story: ai.story || null,
        category: ai.category || cleanCategories[0] || "Mixte",
        categori: cleanCategories,
        badges: cleanBadges.length ? cleanBadges : ["Nouveau"],
        author: "BOBY",
        country: ai.country || "Non précisé",
        utility: ai.utility || null,
        target: ai.target || null,
        payment: ai.payment || null,
        advantages: ai.advantages || null,
        disadvantages: ai.disadvantages || null,
        use_cases: cleanUseCases,
        website_url: websiteUrl,
        logo_url: logoUrl,
        status: "draft",
        needs_review: true,
        last_verified_at: new Date().toISOString(),
      };

      const { error: insertErr } = await supabase.from("ai_tools").insert(rowToInsert);
      if (insertErr) {
        console.error("Erreur insert ai_tools:", insertErr);
        continue;
      }

      existingNames.add(finalName.toLowerCase());
      existingUrls.add(websiteUrl.toLowerCase());
      addedCount += 1;
    }

    const notes = `Candidats: ${candidatesCount} | Ajoutés: ${addedCount} | Vérifiés: ${checkedCount} | Signalés: ${flaggedCount}`;

    const { error: runErr } = await supabase.from("boby_runs").insert({
      status: "success",
      added_count: addedCount,
      checked_count: checkedCount,
      flagged_count: flaggedCount,
      notes,
    });
    if (runErr) console.error("Erreur insert boby_runs:", runErr);

    await sendReportEmail({
      status: "success",
      candidatesCount,
      addedCount,
      checkedCount,
      flaggedCount,
      notes,
    });

    return res.status(200).json({ ok: true, notes });
  } catch (err) {
    const message = err instanceof Error ? err.message : String(err);
    await supabase.from("boby_runs").insert({
      status: "error",
      added_count: addedCount,
      checked_count: checkedCount,
      flagged_count: flaggedCount,
      notes: message.slice(0, 500),
    });
    return res.status(500).json({ ok: false, error: message });
  }
}