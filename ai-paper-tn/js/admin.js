import { supabase } from './supabase.js';
import { attachUploader } from './upload.js';

// -------------------- LISTE DES ADMINS --------------------
const ADMIN_EMAILS = [
  'super_adminaipaper.visionon.world@gmail.com',
  'super_adminaipaper.visionon.world2@gmail.com',
  'super_adminaipaper.visionon.world3@gmail.com',
];

let currentEditingAI = null;

// -------------------- mini écrans YouTube 🎥 --------------------
function getYoutubeThumb(url) {
  try {
    const u = new URL(url);
    if (u.hostname.includes("youtu.be")) {
      return `https://img.youtube.com/vi/${u.pathname.slice(1)}/hqdefault.jpg`;
    }
    if (u.searchParams.get("v")) {
      return `https://img.youtube.com/vi/${u.searchParams.get("v")}/hqdefault.jpg`;
    }
    if (u.pathname.includes("shorts")) {
      return `https://img.youtube.com/vi/${u.pathname.split("/").pop()}/hqdefault.jpg`;
    }
  } catch {}
  return null;
}


// -------------------- CHECK ADMIN ET PROTECTION API --------------------
async function checkAdminAccess() {
  try {
    const { data: { session }, error } = await supabase.auth.getSession();
    if (error) throw error;

    if (!session) {
      console.log('Pas de session active, redirection vers login');
      window.location.replace('login.html');
      return false;
    }

    const user = session.user;
    console.log('Utilisateur connecté:', user.email);

    if (!ADMIN_EMAILS.includes(user.email)) {
      console.log('Accès refusé : non admin');
      alert('Vous n\'avez pas les droits pour accéder à cette page.');
      window.location.replace('index.html');
      return false;
    }

    // Override de toutes les fonctions Supabase sensibles pour empêcher usage si non admin
    const safeSupabase = new Proxy(supabase, {
      get(target, prop) {
        if (['from', 'rpc', 'auth'].includes(prop)) {
          return target[prop].bind(target);
        }
        console.warn(`Accès bloqué à supabase.${prop} pour non-admin`);
        return () => { throw new Error('Accès API interdit'); };
      }
    });

    return true;

  } catch (err) {
    console.error('Erreur check admin:', err);
    window.location.replace('login.html');
    return false;
  }
}



// -------------------- FETCH IA + STAT CLICK --------------------
async function fetchAIs() {
  const ul = document.getElementById('ais');
  if (!ul) return console.error('Ul not found');

  const { data, error } = await supabase
    .from('ai_tools')
    .select('*');

  if (error) return console.error('Erreur fetch IA:', error);

  // Trier par clicks_count décroissant
  const sortedData = data.sort((a, b) => (b.clicks_count || 0) - (a.clicks_count || 0));

  ul.innerHTML = '';
  sortedData.forEach(ai => {
    const li = document.createElement('li');

    // Affichage avec clicks_count
    li.textContent = `${ai.name} [${ai.category}] - ${ai.status} - Clicks: ${ai.clicks_count || 0}`;

  const editBtn = document.createElement('button');
editBtn.textContent = 'Modifier';
editBtn.style.marginRight = '8px';

editBtn.addEventListener('click', () => {
  // ⚡ remonter en haut de la page
  window.scrollTo({ top: 0, behavior: 'smooth' });

  // 1️⃣ changement de texte pour montrer qu'on clique
  editBtn.textContent = "✏️ Editing...";
  editBtn.disabled = true;

  // 2️⃣ appel normal de ton édition
  editAI(ai);

  // 3️⃣ revenir à l’état normal après 1,2s
  setTimeout(() => {
    editBtn.textContent = "Modifier";
    editBtn.disabled = false;
  }, 1200);
});('click', () => editAI(ai));

    const deleteBtn = document.createElement('button');
    deleteBtn.textContent = 'Supprimer';
    deleteBtn.addEventListener('click', async () => {
  const confirmed = confirm(`⚠️ Voulez-vous vraiment supprimer "${ai.name}" ?`);
  if (!confirmed) return;

  deleteBtn.textContent = "🗑️ Suppression...";
  deleteBtn.disabled = true;

  await deleteAI(ai.id);

  // effet visuel pour disparition
  const li = deleteBtn.closest('li');
  li.style.transition = 'opacity 0.5s';
  li.style.opacity = 0;
  setTimeout(() => li.remove(), 500);
});('click', () => deleteAI(ai.id));

    li.appendChild(editBtn);
    li.appendChild(deleteBtn);
    ul.appendChild(li);
  });
}

// -------------------- SUPPRIMER IA --------------------
async function deleteAI(id) {
  const { error } = await supabase
    .from('ai_tools')
    .delete()
    .eq('id', id);

  if (error) return console.error('Erreur delete IA:', error);

  fetchAIs();
}

// -------------------- AJOUT / MODIF IA --------------------
async function handleAddOrEdit() {
  const addBtn = document.getElementById('add-ai-btn');
  addBtn.textContent = "⏳ En cours...";
  addBtn.disabled = true;

  const name = document.getElementById('ai-name').value;
  const description = document.getElementById('ai-description').value;
  const logo_url = document.getElementById('ai-logo').value;
  const category = document.getElementById('ai-category').value;
  const badges = document.getElementById('ai-badges').value.split(',').map(b => b.trim());
  const website_url = document.getElementById('ai-website').value;
  const punchline = document.getElementById("ai-punchline").value.trim();

const categori = Array.from(
  document.querySelectorAll('#ai-category-search-container input[type="checkbox"]:checked')
).map(cb => cb.value);

  const signals = document.getElementById("ai-signals").value.trim();
const story = document.getElementById("ai-story").value.trim();
const users = document.getElementById("ai-users")?.value.trim() || "";
const country = document.getElementById("ai-country")?.value.trim() || "";
const author = document.getElementById("ai-author")?.value.trim() || "Auteur inconnu";
const utility = document.getElementById("ai-utility")?.value.trim() || "";
const target = document.getElementById("ai-target")?.value.trim() || "";
const payment = document.getElementById("ai-payment")?.value.trim() || "";
const advantages = document.getElementById("ai-advantages")?.value.trim() || "";
const disadvantages = document.getElementById("ai-disadvantages")?.value.trim() || "";
const media_url = document.getElementById("ai-media")?.value.trim() || "";

const use_cases = document.getElementById("ai-use-cases").value.split(",").map(u => u.trim())
.filter(Boolean);

const youtube_videos = [...document.querySelectorAll(".yt-input")]
  .map(i => i.value.trim())
  .filter(Boolean)
  .slice(0, 5);

const footer_videos = [...document.querySelectorAll(".footer-video-input")]
  .map(i => i.value.trim())
  .filter(Boolean)
  .slice(0, 5);

if (youtube_videos.length >= 5) {
  document.querySelectorAll(".yt-input").forEach((i, idx) => {
    if (idx >= 5) i.disabled = true;
  });
}



  let error;

  if (currentEditingAI) {
    ({ error } = await supabase
      .from('ai_tools')
      .update({
        name, description, logo_url, category, categori,
        badges, signals, media_url, punchline,
        youtube_videos,
        footer_videos, use_cases,
        website_url, story, users, author, country, utility, target, payment, advantages, disadvantages
      })
      .eq('id', currentEditingAI.id));
  } else {
    ({ error } = await supabase
      .from('ai_tools')
      .insert([{
        name, description, logo_url, category, categori,
        badges, signals, media_url, punchline, youtube_videos, website_url, story,
        users, author, country, utility, target, payment, advantages, disadvantages, footer_videos, use_cases,
        status: 'published',
        created_by: null
      }]));
  }

  if (error) {
    console.error('Erreur publication IA:', error);
    addBtn.textContent = "❌ Erreur";
    setTimeout(() => {
      addBtn.textContent = "Ajouter l'IA";
      addBtn.disabled = false;
    }, 2000);
    return; // ⚠️ on s'arrête ici : pas de reset du formulaire, l'utilisateur garde ses données
  }

  alert(currentEditingAI ? 'IA modifiée avec succès !' : 'IA ajoutée avec succès !');
  currentEditingAI = null;
  addBtn.textContent = "✅ Terminé !";
  setTimeout(() => {
    addBtn.textContent = "Ajouter l'IA";
    addBtn.disabled = false;
  }, 1500);

  // Reset formulaire
document.getElementById('ai-name').value = '';
  document.getElementById('ai-description').value = '';
  document.getElementById('ai-logo').value = '';
  document.getElementById('ai-category').value = '';
  document.querySelectorAll('#ai-category-search-container input[type="checkbox"]')
  .forEach(cb => cb.checked = false);
  document.getElementById('ai-badges').value = '';
  document.getElementById('ai-website').value = '';
  document.getElementById('ai-media').value = '';
  document.getElementById('ai-punchline').value = '';
  document.getElementById('ai-signals').value = '';
  document.getElementById('ai-users').value = '';
  document.getElementById('ai-author').value = '';
  document.getElementById('ai-country').value = '';
  document.getElementById('ai-utility').value = '';
  document.getElementById('ai-target').value = '';
  document.getElementById('ai-payment').value = '';
  document.getElementById('ai-advantages').value = '';
  document.getElementById('ai-disadvantages').value = '';
  document.getElementById('ai-story').value = '';
  document.querySelectorAll(".yt-input, .footer-video-input")
  .forEach(i => i.value = "");

  // ← remet les previews à vide après reset
  updatePreview();
  updateDetailPreview();

  fetchAIs();
  fetchAIsCount();
}

async function fetchAIsCount() {
  const countEl = document.getElementById('ai-count');

  const { count, error } = await supabase
    .from('ai_tools')
    .select('*', { count: 'exact', head: true });

  if (error) {
    console.error('Erreur count IA:', error);
    return;
  }

  if (countEl) countEl.textContent = count;
}

// -------------------- EDIT IA --------------------
function editAI(ai) {
  currentEditingAI = ai;

   document.getElementById('ai-name').value = ai.name || '';
  document.getElementById('ai-description').value = ai.description || '';
  document.getElementById('ai-logo').value = ai.logo_url || '';
  document.getElementById('ai-category').value = ai.category || '';
  
 // récupérer toutes les checkboxes
const categoriCheckboxes = document.querySelectorAll('#ai-category-search-container input[type="checkbox"]');

// cocher celles qui correspondent à ai.categori
categoriCheckboxes.forEach(cb => {
  cb.checked = ai.categori?.includes(cb.value) || false;
});
  
  document.getElementById('ai-website').value = ai.website_url || '';
  document.getElementById('ai-media').value = ai.media_url || '';
  document.getElementById('ai-punchline').value = ai.punchline || '';

  document.getElementById('ai-badges').value = 
  Array.isArray(ai.badges) ? ai.badges.join(', ') : (ai.badges || '');

  document.getElementById('ai-signals').value = 
  Array.isArray(ai.signals) ? ai.signals.join(', ') : (ai.signals || '');

  document.getElementById('ai-users').value =
  Array.isArray(ai.users) ? ai.users.join(', ') : (ai.users || '');

  document.getElementById('ai-author').value = ai.author || '';
  document.getElementById('ai-country').value = ai.country || '';
  document.getElementById('ai-utility').value = ai.utility || '';
  document.getElementById('ai-target').value = ai.target || '';
  document.getElementById('ai-payment').value = ai.payment || '';

  document.getElementById('ai-advantages').value =
  Array.isArray(ai.advantages) ? ai.advantages.join(', ') : (ai.advantages || '');

  document.getElementById('ai-disadvantages').value =
  Array.isArray(ai.disadvantages) ? ai.disadvantages.join(', ') : (ai.disadvantages || '');

  document.getElementById('ai-story').value = ai.story || '';

  // sécuriser format tableau
const ytVideos = Array.isArray(ai.youtube_videos)
  ? ai.youtube_videos
  : (typeof ai.youtube_videos === "string"
      ? JSON.parse(ai.youtube_videos)
      : []);

const footerVideos = Array.isArray(ai.footer_videos)
  ? ai.footer_videos
  : (typeof ai.footer_videos === "string"
      ? JSON.parse(ai.footer_videos)
      : []);

// remplir inputs
  document.querySelectorAll(".yt-input").forEach((input, i) => {
  input.value = ytVideos[i] || "";
});

  document.querySelectorAll(".footer-video-input").forEach((input, i) => {
  input.value = footerVideos[i] || "";
});

  document.getElementById('add-ai-btn').textContent = 'Modifier IA';

  // ← rafraîchit les previews avec les données chargées
  updatePreview();
  updateDetailPreview();
}
//////////////////////   Voir en live CARTE   ////////////////////////////
const previewCard = document.getElementById("preview-card");

function updatePreview() {
  const name = document.getElementById("ai-name").value.trim() || "Nom de l'IA";
  const logo = document.getElementById("ai-logo").value.trim() || "assents/icons/...png";
 const media = document.getElementById("ai-media").value.trim();
  const category = document.getElementById("ai-category").value.trim() || "green";

  const signals = document.getElementById("ai-signals").value.trim() || "";
  const description = document.getElementById("ai-description").value.trim() || "Description de l'IA";


  // badges animés
  const badgesArray = signals.split(",").map(b => b.trim()).filter(b => b);

  previewCard.innerHTML = `
    <div class="ai-card">
      <div class="ai-top">
        <div class="ai-info">
          <div class="ai-header tag-${category}">${name}</div>
        </div>
        <div class="ai-logo">
          <img src="${logo}" alt="${name}" />
        </div>
      </div>
<div class="ai-vibe">${description}</div>
   <div class="ai-center">
      ${
        media
          ? `<img src="${media}" class="ai-main-image" alt="${name}" />`
          : `<div class="ai-placeholder">Image IA</div>`
      }
    </div>
  `;
}

// écoute sur tous les inputs pertinents
["ai-name","ai-logo","ai-category","ai-media","ai-signals","ai-description"].forEach(id => {
  document.getElementById(id).addEventListener("input", updatePreview);
});

// initialiser la preview au chargement
updatePreview();

///////////////////////   preview AI DETAILS   ////////////////

function formatUsers(count) {
  if (count >= 1_000_000_000) return (count / 1_000_000_000).toFixed(0) + "B";
  if (count >= 1_000_000) return (count / 1_000_000).toFixed(0) + "M";
  if (count >= 1_000) return (count / 1_000).toFixed(0) + "k";
  return count.toString();
}



const detailPreview = document.getElementById("detail-preview-card");

function updateDetailPreview() {
  const footerVideos = [...document.querySelectorAll(".footer-video-input")]
  .map(i => i.value.trim())
  .filter(Boolean);

  const name = document.getElementById("ai-name").value.trim() || "Nom de l'IA";
  const logo = document.getElementById("ai-logo").value.trim() || "assets/icons/default-profile.png";
  const media = document.getElementById("ai-media").value.trim();
  const punchline = document.getElementById("ai-punchline").value.trim() || "Ta punchline ici";
  const story = document.getElementById("ai-story").value.trim() || "Récit de l'IA...";
  const usersInput = document.getElementById("ai-users").value.trim();
const usersCount = usersInput ? parseInt(usersInput.replace(/\D/g, '')) : 0;
  const author = document.getElementById("ai-author").value.trim() || "Auteur inconnu";
  const countryInput = document.getElementById("ai-country");
const country = countryInput ? countryInput.value.trim() : "Pays inconnu";
const utility = document.getElementById("ai-utility").value.trim();
const target = document.getElementById("ai-target").value.trim();
const payment = document.getElementById("ai-payment").value.trim();
const advantages = document.getElementById("ai-advantages").value.trim();
const disadvantages = document.getElementById("ai-disadvantages").value.trim();

  const badges = document.getElementById("ai-signals").value.split(",").map(b => b.trim()).filter(b => b);
  const ytVideos = [...document.querySelectorAll(".yt-input")]
  .map(i => i.value.trim())
  .filter(Boolean);

const ytHTML = ytVideos.map(url => {
  const thumb = getYoutubeThumb(url);
  return thumb ? `
    <a href="${url}" target="_blank" class="yt-thumb">
      <img src="${thumb}" />
      <span>▶</span>
    </a>
  ` : "";
}).join("");


  detailPreview.innerHTML = `
    <div class="ai-detail-card" style="max-width:600px;">
      <div class="ai-top">
        <div class="ai-logo">
          <img src="${logo}" alt="${name}" />
        </div>
        <div class="ai-info">
          <h1>${name}</h1>
    <p class="ai-punchline">${punchline}</p>
          <p><strong>Utilisateurs:</strong> ${formatUsers(usersCount)}</p>
          <p><strong>Rédacteur:</strong> ${author}</p>
          <p><strong>Pays:</strong> ${country}</p>

          ${badges.length ? `<div class="ai-badges">${badges.map(b => `<div class="ai-badge">${b}</div>`).join('')}</div>` : ""}
        </div>
      </div>

      <div class="ai-story">
        <h2>Histoire / Explication</h2>
        <p>${story}</p>
      </div>

      ${(utility || target || payment || advantages || disadvantages) ? `
<div class="ai-features">
  <h2>💡 Fonctionnalités & Infos Clés</h2>
  ${utility ? `<p><strong>Utilité :</strong> ${utility}</p>` : ""}
  ${target ? `<p><strong>Cible :</strong> ${target}</p>` : ""}
  ${payment ? `<p><strong>Moyens de paiement :</strong> ${payment}</p>` : ""}
  ${advantages ? `<p><strong>Avantages :</strong> ${advantages}</p>` : ""}
  ${disadvantages ? `<p><strong>Désavantages :</strong> ${disadvantages}</p>` : ""}
</div>
` : ""}
<!-- Ligne séparatrice -->
<div class="divider"></div>

${footerVideos.length ? `
<div class="ai-footer-video">
  <h2>Vidéos courtes</h2>
  ${footerVideos.map(url => `
    <video
      src="${url}"
      controls
      preload="metadata"
      onloadedmetadata="this.duration > 30 && (this.currentTime = 0, this.pause())"
    ></video>
  `).join("")}
</div>` : ""}

<!-- Ligne séparatrice -->
<div class="divider"></div>

${ytHTML ? `
<div class="ai-youtube">
  <h2>Vidéos YouTube</h2>
  <div class="yt-grid">${ytHTML}</div>
</div>` : ""}

<!-- Ligne séparatrice -->
<div class="divider"></div>

    </div>
  `;
}

// Écoute sur tous les inputs pour mettre à jour la preview
[
  "ai-name","ai-logo","ai-punchline",
  "ai-story","ai-users","ai-author","ai-signals"
].forEach(id => {
  document.getElementById(id).addEventListener("input", updateDetailPreview);
});

document.querySelectorAll(".yt-input, .footer-video-input")
  .forEach(i => i.addEventListener("input", updateDetailPreview));


// Initialiser au chargement
updateDetailPreview();


// -------------------- FETCH USERS --------------------
async function fetchUsers() {
  const container = document.getElementById('users-list');
  if (!container) return console.error('Container users-list non trouvé');

  const { data: users, error } = await supabase
    .from('users')
    .select('id,email,pseudo,created_at,avatar,bio,badge_id');

  if (error) return console.error('Erreur fetch users:', error);

  container.innerHTML = '';

  users.forEach(user => {
    const div = document.createElement('div');
    div.classList.add('user-card');

    div.innerHTML = `
      <div class="user-avatar">
        <img src="${user.avatar || 'assets/icons/default-avatar.png'}" alt="${user.pseudo}" />
      </div>
      <div class="user-info">
        <p class="user-pseudo">${user.pseudo}</p>
        <p class="user-email">${user.email}</p>
        <p class="user-joined">Inscrit le: ${new Date(user.created_at).toLocaleDateString()}</p>
      </div>
    `;

    // 👉 Ici, on redirige vers profile.html avec l'ID du user
  div.querySelector('.user-avatar img').addEventListener('click', () => {
    window.location.href = `profile.html?id=${user.id}`;
  });
    container.appendChild(div);
  });
}


async function fetchUsersCount() {
  const countEl = document.getElementById('users-count');

  const { count, error } = await supabase
    .from('users')
    .select('*', { count: 'exact', head: true });

  if (error) {
    console.error('Erreur count users:', error);
    return;
  }

  countEl.textContent = count;
}


// -------------------- OUVRIR PROFIL UTILISATEUR --------------------
function openUserProfile(userId) {
  // pour l'instant, juste un console log, plus tard on ouvre le détail
  console.log('Ouvrir profil user ID:', userId);
}




//--------------POUR LES RECHERCHES FILTRES LISTE AI ---

const searchInput = document.getElementById("search-ai");

searchInput.addEventListener("input", (e) => {
  const value = e.target.value.toLowerCase();

  const items = document.querySelectorAll("#ais li");

  items.forEach(item => {
    const text = item.textContent.toLowerCase();

    if (text.includes(value)) {
      item.style.display = "flex"; // ou "flex" si tu préfères
    } else {
      item.style.display = "none";
    }
  });
});







// -------------------- BROUILLONS BOBY --------------------
async function publishAI(id) {
  const { error } = await supabase
    .from('ai_tools')
    .update({ status: 'published' })
    .eq('id', id);

  if (error) return console.error('Erreur publication IA:', error);

  fetchBobyDrafts();
  fetchAIs();
  fetchAIsCount();
}

async function markReviewOk(id) {
  const { error } = await supabase
    .from('ai_tools')
    .update({ needs_review: false })
    .eq('id', id);

  if (error) return console.error('Erreur marquage OK:', error);

  fetchBobyDrafts();
}

async function fetchBobyDrafts() {
  const draftList = document.getElementById('boby-draft-list');
  const reviewList = document.getElementById('boby-review-list');
  if (!draftList || !reviewList) return;

  // 1️⃣ Brouillons (status = draft)
  const { data: drafts, error: draftsError } = await supabase
    .from('ai_tools')
    .select('*')
    .eq('status', 'draft')
    .order('created_at', { ascending: false });

  if (draftsError) console.error('Erreur fetch brouillons BOBY:', draftsError);

  const draftCount = (drafts || []).length;
  const draftBadge = document.getElementById('boby-draft-count');
  const draftTotal = document.getElementById('boby-draft-total');
  if (draftBadge) draftBadge.textContent = draftCount;
  if (draftTotal) draftTotal.textContent = draftCount;

  draftList.innerHTML = '';
  (drafts || []).forEach(ai => {
    const li = document.createElement('li');
    li.innerHTML = `<span><strong>${ai.name}</strong> [${ai.category || '?'}] - ${ai.website_url || 'lien manquant'}</span>`;

    const actions = document.createElement('span');
    actions.className = 'boby-actions';

    const editBtn = document.createElement('button');
    editBtn.textContent = 'Éditer';
    editBtn.addEventListener('click', () => {
      window.scrollTo({ top: 0, behavior: 'smooth' });
      editAI(ai);
    });

    const publishBtn = document.createElement('button');
    publishBtn.textContent = 'Publier';
    publishBtn.addEventListener('click', async () => {
      publishBtn.disabled = true;
      publishBtn.textContent = '⏳ Publication...';
      await publishAI(ai.id);
    });

    const deleteBtn = document.createElement('button');
    deleteBtn.textContent = 'Supprimer';
    deleteBtn.addEventListener('click', async () => {
      const confirmed = confirm(`⚠️ Voulez-vous vraiment supprimer "${ai.name}" ?`);
      if (!confirmed) return;
      deleteBtn.disabled = true;
      deleteBtn.textContent = '🗑️ Suppression...';
      await deleteAI(ai.id);
      fetchBobyDrafts();
    });

    actions.appendChild(editBtn);
    actions.appendChild(publishBtn);
    actions.appendChild(deleteBtn);
    li.appendChild(actions);
    draftList.appendChild(li);
  });

  // 2️⃣ Fiches à vérifier (needs_review = true)
  const { data: review, error: reviewError } = await supabase
    .from('ai_tools')
    .select('*')
    .eq('needs_review', true)
    .order('last_verified_at', { ascending: false });

  if (reviewError) console.error('Erreur fetch needs_review:', reviewError);

  const reviewCount = (review || []).length;
  const reviewBadge = document.getElementById('boby-review-count');
  const reviewTotal = document.getElementById('boby-review-total');
  if (reviewBadge) reviewBadge.textContent = reviewCount;
  if (reviewTotal) reviewTotal.textContent = reviewCount;

  reviewList.innerHTML = '';
  (review || []).forEach(ai => {
    const li = document.createElement('li');
    const lastCheck = ai.last_verified_at ? new Date(ai.last_verified_at).toLocaleDateString() : 'jamais';
    li.innerHTML = `<span><strong>${ai.name}</strong> - ${ai.website_url || 'lien manquant'} (dernier check: ${lastCheck})</span>`;

    const okBtn = document.createElement('button');
    okBtn.textContent = 'Marquer OK';
    okBtn.addEventListener('click', async () => {
      okBtn.disabled = true;
      okBtn.textContent = '⏳ ...';
      await markReviewOk(ai.id);
    });

    li.appendChild(okBtn);
    reviewList.appendChild(li);
  });
}

async function fetchBobyRuns() {
  const tbody = document.querySelector('#boby-runs-table tbody');
  if (!tbody) return;

  const { data, error } = await supabase
    .from('boby_runs')
    .select('ran_at, status, added_count, checked_count, flagged_count')
    .order('ran_at', { ascending: false })
    .limit(5);

  tbody.innerHTML = '';

  if (error) {
    console.error('Erreur fetch boby_runs:', error);
    const tr = document.createElement('tr');
    tr.innerHTML = `<td colspan="5">Aucun historique disponible.</td>`;
    tbody.appendChild(tr);
    return;
  }

  (data || []).forEach(run => {
    const tr = document.createElement('tr');
    const date = run.ran_at ? new Date(run.ran_at).toLocaleString('fr-FR') : '-';
    tr.innerHTML = `
      <td>${date}</td>
      <td>${run.status || '-'}</td>
      <td>${run.added_count || 0}</td>
      <td>${run.checked_count || 0}</td>
      <td>${run.flagged_count || 0}</td>
    `;
    tbody.appendChild(tr);
  });
}

// -------------------- INIT --------------------
document.addEventListener('DOMContentLoaded', async () => {
  const hasAccess = await checkAdminAccess();
  if (!hasAccess) return;

  document.body.style.display = 'block';

  const addBtn = document.getElementById('add-ai-btn');
  addBtn.addEventListener('click', handleAddOrEdit);

  fetchAIs();
  fetchUsers();
  fetchUsersCount();
  fetchAIsCount();
  fetchBobyDrafts();
  fetchBobyRuns();

  // -------------------- UPLOADS FICHIERS --------------------
  attachUploader(
    document.getElementById('ai-logo'),
    document.getElementById('ai-logo-file'),
    document.getElementById('ai-logo-status'),
    'logos'
  );

  attachUploader(
    document.getElementById('ai-media'),
    document.getElementById('ai-media-file'),
    document.getElementById('ai-media-status'),
    'images'
  );

  document.querySelectorAll('#footer-video-inputs .upload-row').forEach(row => {
    attachUploader(
      row.querySelector('.footer-video-input'),
      row.querySelector('.footer-video-file'),
      row.querySelector('.upload-status'),
      'videos'
    );
  });
});
