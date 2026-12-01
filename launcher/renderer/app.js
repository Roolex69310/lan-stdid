// Écran de connexion du launcher : trouve le serveur, puis le launcher affiche le site de la LAN.
const $ = (s) => document.querySelector(s);
const esc = (s) => String(s ?? '').replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
const params = new URLSearchParams(location.search);

function setStatus(html, bar = '') {
  $('#status').innerHTML = html;
  $('.bar').className = `bar ${bar}`;
}

function showForm(message) {
  setStatus(`<em>&gt; ${esc(message)}</em>`, 'fail');
  $('#form').hidden = false;
  $('#url').focus();
}

async function connect(url) {
  $('#form').hidden = true;
  setStatus(url ? `&gt; connexion à ${esc(url)}…` : '&gt; recherche du serveur de la LAN…');
  const r = await window.lan.connect(url);
  if (r.ok) setStatus(`&gt; serveur <b>${esc(r.lanName)}</b> trouvé — chargement…`, 'done');
  else showForm(r.error);
}

$('#form').addEventListener('submit', (e) => { e.preventDefault(); connect($('#url').value); });
$('#retry').addEventListener('click', () => connect());

if (params.get('manual')) showForm("Entre l'adresse du serveur");
else if (params.get('error')) { showForm(params.get('error')); setTimeout(() => { if (!$('#form').hidden && !$('#url').value) connect(); }, 5000); }
else connect();
