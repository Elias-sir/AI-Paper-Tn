import { createClient } from '@supabase/supabase-js';
import { Resend } from 'resend';

const supabaseUrl = process.env.SUPABASE_URL || process.env.NEXT_PUBLIC_SUPABASE_URL || 'https://ilbfvzihnmamxusdqizd.supabase.co';
const supabaseServiceKey = process.env.SUPABASE_SERVICE_ROLE_KEY;
const supabase = createClient(supabaseUrl, supabaseServiceKey);
const resendApiKey = process.env.RESEND_API_KEY;
const resend = new Resend(resendApiKey);

function stripHtml(text = '') {
  return text.replace(/<!\[CDATA\[|\]\]>/g, '').replace(/<[^>]*>/g, ' ').replace(/\s+/g, ' ').trim();
}

function extractTag(block, tagNames) {
  for (const tag of tagNames) {
    const match = block.match(new RegExp(`<${tag}(?:\\s[^>]*)?>([\\s\\S]*?)<\\/${tag}>`, 'i'));
    if (match && match[1]) {
      const cleaned = stripHtml(match[1]);
      if (cleaned) return cleaned;
    }
  }
  return '';
}

function extractLink(block) {
  const atomLink = block.match(/<link[^>]*href=["']([^"']+)["'][^>]*\/?>/i);
  if (atomLink && atomLink[1]) return atomLink[1].trim();
  const rssLink = block.match(/<link[^>]*>([\s\S]*?)<\/link>/i);
  if (rssLink && rssLink[1]) return stripHtml(rssLink[1]);
  return '';
}

async function fetchRSSFeed(url) {
  const c = new AbortController();
  const t = setTimeout(() => c.abort(), 5000);
  try { return await (await fetch(url, { signal: c.signal })).text(); } finally { clearTimeout(t); }
}

function parseProductHuntFeed(xmlText) {
  const tools = [];
  const blockRegex = /<(?:item|entry)>([\s\S]*?)<\/(?:item|entry)>/gi;
  let m;
  while ((m = blockRegex.exec(xmlText)) !== null) {
    const block = m[1];
    const name = extractTag(block, ['title']);
    const websiteUrl = extractLink(block);
    const description = extractTag(block, ['description', 'content', 'summary']);
    if (name && websiteUrl) {
      tools.push({ name, website_url: websiteUrl, description });
    }
  }
  return tools;
}

async function checkToolExists(name, websiteUrl) {
  try {
    const h = new URL(websiteUrl).hostname;
    const { data } = await supabase.from('ai_tools').select('id')
      .or(`name.ilike.%${name}%,website_url.ilike.%${h}%`).limit(1);
    return data && data.length > 0;
  } catch { return false; }
}

async function generateToolCard(tool) {
  const prompt = `Tu es un expert en veille IA. Génère une fiche complète en français pour l'outil :
Nom: ${tool.name}
URL: ${tool.website_url}
Description: ${tool.description || 'Non fournie'}

Retourne UNIQUEMENT un JSON valide avec ces champs :
{"name":"str","punchline":"str","description":"str","story":"str","category":"une seule catégorie (Assistant AI, AI Polyvalent, Image, Video, Audio, Music, Code, Business, Marketing, Mode, Fitness, Education, Médicale, Texte, Voyage, Ladies, AI tunisien, Fun)","categori":["str"],"country":"str","utility":"str","target":"str","payment":"str","advantages":"str","disadvantages":"str","use_cases":["str","str","str"]}`;

  const c = new AbortController();
  const t = setTimeout(() => c.abort(), 25000);
  try {
    const r = await fetch('https://api.deepseek.com/chat/completions', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', 'Authorization': `Bearer ${process.env.DEEPSEEK_API_KEY}` },
      body: JSON.stringify({
        model: 'deepseek-chat',
        messages: [
          { role: 'system', content: 'Réponds UNIQUEMENT avec un JSON strict.' },
          { role: 'user', content: prompt }
        ],
        temperature: 0.3,
        response_format: { type: 'json_object' }
      }),
      signal: c.signal
    });
    const d = await r.json();
    const ct = d.choices?.[0]?.message?.content;
    if (!ct) throw new Error('Réponse DeepSeek vide');
    return JSON.parse(ct);
  } finally { clearTimeout(t); }
}

async function verifyWebsite(url) {
  const c = new AbortController();
  const t = setTimeout(() => c.abort(), 5000);
  try { return (await fetch(url, { method: 'HEAD', signal: c.signal, redirect: 'follow' })).ok; }
  catch { return false; } finally { clearTimeout(t); }
}

export default async function handler(req, res) {
  if (req.method !== 'POST') {
    return res.status(405).json({ error: 'Méthode non autorisée' });
  }

  const secret = req.headers['x-boby-secret'];
  if (secret !== process.env.BOBY_SECRET) {
    return res.status(401).json({ error: 'Non autorisé' });
  }

  let runId = crypto.randomUUID();
  const startedAt = new Date().toISOString();
  let addedCount = 0;
  let checkedCount = 0;
  let flaggedCount = 0;
  let errors = [];
  let newTools = [];
  let flaggedTools = [];

  const { data: runRow, error: runInsertError } = await supabase.from('boby_runs').insert({
    ran_at: startedAt,
    status: 'running',
    added_count: 0,
    checked_count: 0,
    flagged_count: 0,
    notes: 'Démarrage exécution'
  }).select('id').single();

  if (runInsertError) {
    console.error('Erreur insert boby_runs:', runInsertError);
    errors.push(`boby_runs insert: ${runInsertError.message}`);
  } else if (runRow?.id) {
    runId = runRow.id;
  }

  try {
    const feedUrl = 'https://www.producthunt.com/feed?category=artificial-intelligence';
    const feedText = await fetchRSSFeed(feedUrl);
    const candidateTools = parseProductHuntFeed(feedText);
    console.log('Candidats RSS trouvés:', candidateTools.length);

    for (const tool of candidateTools.slice(0, 10)) {
      if (addedCount >= 2) break;
      if (await checkToolExists(tool.name, tool.website_url)) continue;

      try {
        const generated = await generateToolCard(tool);
        const { error } = await supabase.from('ai_tools').insert({
          name: generated.name,
          punchline: generated.punchline,
          description: generated.description,
          story: generated.story,
          category: generated.category,
          categori: generated.categori || [generated.category],
          website_url: tool.website_url,
          status: 'draft',
          needs_review: false,
          last_verified_at: new Date().toISOString(),
          country: generated.country,
          utility: generated.utility,
          target: generated.target,
          payment: generated.payment,
          advantages: generated.advantages,
          disadvantages: generated.disadvantages,
          use_cases: generated.use_cases || []
        });
        if (error) throw error;
        addedCount++;
        newTools.push({ name: generated.name, url: tool.website_url });
      } catch (err) {
        errors.push(`Échec insertion ${tool.name}: ${err.message}`);
      }
    }

    const { data: oldTools } = await supabase.from('ai_tools').select('id, name, website_url, last_verified_at').order('last_verified_at', { ascending: true, nullsFirst: true }).limit(5);

    if (oldTools) {
      for (const tool of oldTools) {
        checkedCount++;
        const isAlive = await verifyWebsite(tool.website_url);
        const { error } = await supabase.from('ai_tools').update({ last_verified_at: new Date().toISOString(), needs_review: !isAlive }).eq('id', tool.id);
        if (error) errors.push(`Échec mise à jour ${tool.name}: ${error.message}`);
        else if (!isAlive) {
          flaggedCount++;
          flaggedTools.push({ name: tool.name, url: tool.website_url });
        }
      }
    }

    const status = errors.length > 0 && addedCount === 0 && checkedCount === 0 ? 'error' : 'success';
    const notes = [
      `Candidats: ${candidateTools.length}`,
      `Ajoutés: ${addedCount}`,
      `Vérifiés: ${checkedCount}`,
      `Signalés: ${flaggedCount}`,
      ...errors
    ].join(' | ');

    const { error: runUpdateError } = await supabase.from('boby_runs').update({
      status,
      added_count: addedCount,
      checked_count: checkedCount,
      flagged_count: flaggedCount,
      notes
    }).eq('id', runId);

    if (runUpdateError) {
      console.error('Erreur update boby_runs:', runUpdateError);
    }

    const adminEmail = process.env.ADMIN_EMAIL || 'kbeyaelias@gmail.com';
    const summary = `BOBY: ${addedCount} nouvelles fiches (brouillon), ${checkedCount} vérifiées, ${flaggedCount} signalées.`;

    try {
      const { data: adminUser } = await supabase.from('users').select('id').eq('email', 'super_adminaipaper.visionon.world@gmail.com').single();
      if (adminUser) {
        await supabase.from('notifications').insert({ user_id: adminUser.id, content: summary, type: 'boby_report', seen: false });
      }
    } catch { /* notification best effort */ }

    try {
      await resend.emails.send({
        from: 'noreply@theais.tn',
        to: [adminEmail],
        subject: `[BOBY] Rapport d'exécution - ${status === 'success' ? '✅ Succès' : '❌ Erreur'} ${new Date().toLocaleDateString('fr-FR')}`,
        html: `<h1>📋 Rapport d'exécution BOBY</h1><p><strong>Statut:</strong> ${status === 'success' ? '✅ Succès' : '❌ Erreur'}</p><p><strong>Heure:</strong> ${new Date(startedAt).toLocaleString('fr-FR')}</p><h2>📥 Nouvelles fiches en brouillon (${addedCount})</h2>${newTools.length>0?'<ul>'+newTools.map(t=>`<li><strong>${t.name}</strong> - <a href="${t.url}">${t.url}</a></li>`).join('')+'</ul>':'<p>Aucune nouvelle fiche.</p>'}<h2>🔍 Vérifications (${checkedCount})</h2><p>${flaggedCount} fiche(s) signalée(s) pour lien mort.</p>${flaggedTools.length>0?`<h3>⚠️ Fiches à revoir (${flaggedTools.length})</h3><ul>`+flaggedTools.map(t=>`<li><strong>${t.name}</strong> - <a href="${t.url}">${t.url}</a></li>`).join('')+'</ul>':''}<hr><p style="color:#666;font-size:.85em;">Rapport automatique généré par BOBY (cron Supabase → Vercel)</p>`
      });
    } catch (emailErr) { console.error('Erreur email Resend:', emailErr); }

    return res.status(200).json({
      success: true,
      runId,
      runInsertError: runInsertError?.message || null,
      runUpdateError: runUpdateError?.message || null,
      candidates: candidateTools.length,
      added: addedCount,
      checked: checkedCount,
      flagged: flaggedCount,
      errors: errors.length
    });

  } catch (err) {
    console.error('Erreur BOBY:', err);
    await supabase.from('boby_runs').update({
      status: 'error',
      added_count: addedCount,
      checked_count: checkedCount,
      flagged_count: flaggedCount,
      notes: `Erreur fatale: ${err.message}`
    }).eq('id', runId);
    return res.status(500).json({ error: err.message });
  }
}