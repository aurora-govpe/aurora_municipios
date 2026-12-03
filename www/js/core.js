// ==========================================================================
// 1. NÚCLEO UNIVERSAL (BOILERPLATE) - DESACOPLADO (SEM AUTH)
// ==========================================================================

window.basePath = window.location.pathname.replace(/\/index\.html.*$/, "").replace(/\/$/, "");

window.fetchSeguro = async function(url, options = {}) {
    // Retiramos a obrigatoriedade de enviar credenciais/cookies
    const res = await fetch(url, options);
    
    if (!res.ok) {
        console.warn(`[FRONTEND] Erro na requisição para ${url}: ${res.status}`);
    }
    
    return res;
};

// ==========================================================================
// 2. FUNÇÕES GLOBAIS DE CARREGAMENTO (OVERLAY)
// ==========================================================================
window.mostrarCarregamento = function(msg) {
  let overlay = document.getElementById('loading-overlay');
  if (!overlay) {
    document.body.insertAdjacentHTML('beforeend', `
      <div id="loading-overlay">
        <div class="spinner-ring"></div>
        <div class="loading-title" id="loading-msg">${msg || 'CARREGANDO ANÁLISE...'}</div>
        <div class="loading-subtitle">Por favor, aguarde. Não feche a página.</div>
      </div>
    `);
    overlay = document.getElementById('loading-overlay');
  } else {
    const msgEl = document.getElementById('loading-msg');
    if (msgEl) msgEl.innerText = msg || 'CARREGANDO ANÁLISE...';
  }
  overlay.classList.add('show');
};

window.ocultarCarregamento = function() {
  const overlay = document.getElementById('loading-overlay');
  if (overlay) overlay.classList.remove('show');
};

// ==========================================================================
// 3. HELPERS GLOBAIS DE ESTADO DE ERRO E ESTADO VAZIO (UI/UX)
// ==========================================================================
window.limparAlertaAurora = function(containerSelector) {
  const container = typeof containerSelector === 'string'
    ? document.querySelector(containerSelector)
    : containerSelector;
  if (!container) return;
  container.querySelectorAll('.aurora-alert-erro').forEach(el => el.remove());
};

window.mostrarAlertaAurora = function(containerSelector, titulo, mensagem, onRetry) {
  const container = typeof containerSelector === 'string'
    ? document.querySelector(containerSelector)
    : containerSelector;
  if (!container) return;
  window.limparAlertaAurora(container);

  const alerta = document.createElement('div');
  alerta.className = 'aurora-alert-erro bg-rose-50 border border-rose-200 text-rose-900 rounded-2xl p-4 mb-4 d-flex align-items-center justify-content-between gap-3 flex-wrap shadow-xs';
  alerta.setAttribute('role', 'alert');

  const textoWrap = document.createElement('div');
  textoWrap.className = 'd-flex align-items-center gap-3';
  textoWrap.innerHTML = `<i class="fas fa-triangle-exclamation text-rose-600 text-lg flex-shrink-0" aria-hidden="true"></i>`;
  const msgDiv = document.createElement('div');
  const strong = document.createElement('strong');
  strong.className = 'd-block text-sm font-black';
  strong.textContent = titulo || 'Não foi possível carregar os dados';
  const span = document.createElement('span');
  span.className = 'text-xs text-rose-800';
  span.textContent = mensagem || 'Verifique sua conexão e tente novamente.';
  msgDiv.appendChild(strong);
  msgDiv.appendChild(span);
  textoWrap.appendChild(msgDiv);
  alerta.appendChild(textoWrap);

  if (typeof onRetry === 'function') {
    const btn = document.createElement('button');
    btn.type = 'button';
    btn.className = 'btn btn-sm btn-outline-danger rounded-pill px-3 py-1 font-bold text-xs';
    btn.innerHTML = '<i class="fas fa-rotate-right me-1" aria-hidden="true"></i>Tentar novamente';
    btn.addEventListener('click', () => {
      alerta.remove();
      onRetry();
    });
    alerta.appendChild(btn);
  }

  container.prepend(alerta);
};

window.renderizarEstadoVazioAurora = function(containerEl, titulo, subtitulo) {
  const el = typeof containerEl === 'string'
    ? document.querySelector(containerEl)
    : containerEl;
  if (!el) return;
  el.innerHTML = `
    <div class="d-flex flex-column align-items-center justify-content-center text-center p-4 text-slate-600 h-100">
      <i class="fas fa-inbox text-slate-400 text-2xl mb-2" aria-hidden="true"></i>
      <div class="text-xs font-black uppercase tracking-wider text-slate-700">${titulo || 'Sem dados disponíveis'}</div>
      ${subtitulo ? `<div class="text-xs text-slate-600 mt-1">${subtitulo}</div>` : ''}
    </div>`;
};