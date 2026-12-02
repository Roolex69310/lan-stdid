// Données passées dans l'URL (?d=...) par main.js : { message, from }
const data = (() => { try { return JSON.parse(new URLSearchParams(location.search).get('d')) || {}; } catch { return {}; } })();
document.getElementById('msg').textContent = data.message || '';
document.getElementById('from').textContent = data.from ? `Message de ${data.from}` : '';
