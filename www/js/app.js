// www/js/app.js

window.onload = function() { 
  window.iniciarApp(); 
};

window.aplicarHashRota = function(hashRaw) {
  const clean = (hashRaw || '').replace(/^#\/?/, '').trim();
  if (!clean) {
    window.mudarAbaAurora('Início', null, true);
    return;
  }
  const parts = clean.split('?');
  const slug = parts[0];
  const params = new URLSearchParams(parts[1] || '');
  const mun = params.get('m');
  const rd = params.get('rd');
  const pauta = params.get('p');
  if (mun) window.municipioAlvoBusca = mun;
  if (rd) window.rdAlvoBusca = rd;
  if (pauta) window.pautaResumoAtiva = pauta;
  window.mudarAbaAurora(slug, null, true);
  if (mun && window.moduloFichaIniciado && typeof window.carregarDadosFicha === 'function') {
    window.carregarDadosFicha(mun);
  }
  if (rd && window.moduloRegioesIniciado && typeof window.carregarDadosRegioes === 'function') {
    const $sel = $('#regioes_f_rd');
    if ($sel.length && $sel.val() !== rd) {
      $sel.val(rd).trigger('change');
    }
  }
};

window.AURORA_PODE_VER_NTS = false;
window.AURORA_WHOAMI_CARREGADO = false;

window.verificarPermissaoNTs = async function() {
  if (window.AURORA_WHOAMI_CARREGADO) return window.AURORA_PODE_VER_NTS;
  const bp = window.basePath || '';
  try {
    let res = await window.fetchSeguro(`${bp}/api/whoami`.replace(/\/+/g, '/'));
    if (!res || !res.ok) res = await window.fetchSeguro(`${bp}/whoami`.replace(/\/+/g, '/'));
    if (res && res.ok) {
      const data = await res.json();
      window.AURORA_USUARIO = data;
      window.AURORA_PODE_VER_NTS = Boolean(data && data.pode_ver_nts);
    } else {
      window.AURORA_PODE_VER_NTS = false;
    }
  } catch (e) {
    console.warn('[Auth] Erro ao verificar permissões do usuário:', e);
    window.AURORA_PODE_VER_NTS = false;
  }
  window.AURORA_WHOAMI_CARREGADO = true;
  const navNts = document.getElementById('nav_item_nts');
  if (navNts) {
    navNts.classList.toggle('d-none', !window.AURORA_PODE_VER_NTS);
  }
  return window.AURORA_PODE_VER_NTS;
};

window.iniciarApp = async function() {
  console.log("[MASTER] Iniciando App Aurora...");
  document.body.classList.add('logado');
  const hashInicial = (window.location.hash || '').replace(/^#\/?/, '').trim();
  const normHash = normalizarAba(hashInicial.split('?')[0]);
  const isRotaNT = normHash.includes('nt') || normHash.includes('nota');

  if (isRotaNT) {
    await window.verificarPermissaoNTs();
  } else {
    window.verificarPermissaoNTs();
  }

  if (hashInicial) {
    window.aplicarHashRota(hashInicial);
  } else if (typeof window.carregarDadosLanding === 'function') {
    window.carregarDadosLanding();
  }
};

window.addEventListener('hashchange', function() {
  window.aplicarHashRota(window.location.hash);
});

// ==========================================
// LÓGICA DO CHAT AURORA
// ==========================================

window.limparChatAurora = function() {
  const msgArea = document.getElementById("aurora-chat-messages");
  const sugestoesEl = document.getElementById("aurora-chat-sugestoes");
  if (msgArea) {
    msgArea.innerHTML = `
      <div class="self-start bg-white border border-slate-200 text-slate-700 p-3 rounded-2xl rounded-tl-none max-w-[90%] shadow-sm">
        <p class="font-bold text-slate-900 mb-1">Olá! Eu sou a Aurora.</p>
        <p class="text-xs text-slate-600 mb-0 leading-relaxed">Pergunte sobre indicadores municipais, Regiões de Desenvolvimento, rankings ou comparações em Pernambuco — ou escolha uma sugestão abaixo.</p>
      </div>`;
  }
  if (sugestoesEl) sugestoesEl.classList.remove("d-none");
  document.getElementById("aurora-chat-input")?.focus();
};

function escapeHtmlAurora(str) {
  return String(str || '')
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&#39;');
}

window.toggleAuroraChat = function(devolverFoco = true) {
  const container = document.getElementById("aurora-chat-container");
  const toggleBtn = document.getElementById("aurora-chat-toggle-btn");
  if (!container) return;
  const abrir = container.inert;
  if (abrir && document.querySelector('.modal.show')) return;
  container.inert = !abrir;
  container.classList.toggle("scale-0", !abrir);
  container.classList.toggle("scale-100", abrir);
  toggleBtn?.setAttribute("aria-expanded", String(abrir));
  toggleBtn?.setAttribute("aria-label", (abrir ? "Fechar" : "Abrir") + " Assistente de Dados Aurora");
  if (abrir) document.getElementById("aurora-chat-input")?.focus({ preventScroll: true });
  else if (devolverFoco) toggleBtn?.focus({ preventScroll: true });
};

window.enviarMensagemAurora = async function() {
  const inputEl = document.getElementById("aurora-chat-input");
  const msgArea = document.getElementById("aurora-chat-messages");
  const mensagem = inputEl.value.trim();
  
  if (!mensagem) return;

  const sugestoesEl = document.getElementById("aurora-chat-sugestoes");
  if (sugestoesEl) sugestoesEl.classList.add("d-none");

  msgArea.insertAdjacentHTML('beforeend', `
    <div class="self-end bg-[#ff5a26] text-stone-900 p-3 rounded-2xl rounded-tr-none shadow-sm max-w-[85%]">
      ${escapeHtmlAurora(mensagem)}
    </div>
  `);
  inputEl.value = "";
  msgArea.scrollTop = msgArea.scrollHeight;

  const typingId = "typing-" + Date.now();
  msgArea.insertAdjacentHTML('beforeend', `
    <div id="${typingId}" class="self-start bg-white border border-slate-200 text-slate-500 p-3 rounded-2xl rounded-tl-none max-w-[85%] shadow-sm flex items-center gap-2">
      <svg class="aurora-icon aurora-icon-spin" aria-hidden="true"><use href="#icon-status-carregando"></use></svg> Aurora está pensando...
    </div>
  `);
  msgArea.scrollTop = msgArea.scrollHeight;

  try {
    const res = await window.fetchSeguro(`${window.basePath || ''}/api/aurora/perguntar`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ mensagem: mensagem })
    });
    
    if (!res.ok) throw new Error(`Erro na API (Status ${res.status})`);
    
    const data = await res.json();
    
    const typEl = document.getElementById(typingId);
    if (typEl) typEl.remove();

    const htmlResposta = (typeof marked !== 'undefined' && marked.parse)
      ? marked.parse(data.resposta || "")
      : (data.resposta || "").replace(/\n/g, '<br>');

    const resposta = document.createElement('template');
    resposta.innerHTML = `
      <div class="aurora-markdown self-start bg-white border border-slate-200 text-slate-800 p-3 rounded-2xl rounded-tl-none max-w-[85%] shadow-sm" style="font-size: 0.9rem;">
        ${htmlResposta}
      </div>
    `;
    resposta.content.querySelectorAll('pre').forEach(bloco => { bloco.tabIndex = 0; });
    resposta.content.querySelectorAll('table').forEach(tabela => {
      const area = document.createElement('div');
      area.className = 'aurora-chat-tabela';
      area.tabIndex = 0;
      area.setAttribute('role', 'region');
      area.setAttribute('aria-label', 'Tabela da resposta');
      tabela.replaceWith(area);
      area.append(tabela);
    });
    msgArea.append(resposta.content);
    msgArea.scrollTop = msgArea.scrollHeight;
    
  } catch (e) {
    const typEl = document.getElementById(typingId);
    if (typEl) typEl.remove();
    
    msgArea.insertAdjacentHTML('beforeend', `
      <div class="self-start bg-red-100 text-red-800 p-3 rounded-2xl rounded-tl-none max-w-[85%] shadow-sm">
        Ocorreu um erro ao comunicar com a Aurora: ${e.message || e}.
      </div>
    `);
    msgArea.scrollTop = msgArea.scrollHeight;
  }
};

document.addEventListener("DOMContentLoaded", function() {
  document.addEventListener('show.bs.modal', event => {
    const modal = event.target;
    const origem = event.relatedTarget || document.activeElement;
    if (document.querySelector('#aurora-chat-container:not([inert])')) {
      window.toggleAuroraChat(false);
    }
    if (!modal.matches('#modalMetadado, #modal_ufs_kpi_serie, #modal_ficha_kpi_serie')) return;
    modal.addEventListener('hidden.bs.modal', () => {
      const destino = origem && origem !== document.body && origem.isConnected && origem.getClientRects().length
        ? origem : document.getElementById('btn_aurora_nav_dropdown');
      destino?.focus({ preventScroll: true });
    }, { once: true });
  });
  document.getElementById("btn_aurora_nav_dropdown")?.addEventListener("show.bs.dropdown", () => {
    const painel = document.getElementById("aurora-chat-container");
    if (painel && !painel.inert && window.matchMedia("(max-width: 991.98px)").matches) {
      window.toggleAuroraChat(false);
    }
  });
  document.getElementById("aurora-chat-input")?.addEventListener("keypress", function(e) {
    if (e.key === "Enter") window.enviarMensagemAurora();
  });
  document.addEventListener("keydown", function(e) {
    if (e.key === "Escape") {
      const container = document.getElementById("aurora-chat-container");
      if (container && container.classList.contains("scale-100")) {
        window.toggleAuroraChat();
      }
    }
  });
  const contentArea = document.querySelector(".aurora-content-area");
  const btnTop = document.getElementById("btn-back-to-top");
  if (contentArea && btnTop) {
    contentArea.addEventListener("scroll", function() {
      btnTop.classList.toggle("show", contentArea.scrollTop > 350);
    }, { passive: true });
    btnTop.addEventListener("click", function() {
      contentArea.scrollTo({ top: 0, behavior: "smooth" });
    });
  }
});

window.usarPerguntaPronta = function(texto) {
    const inputEl = document.getElementById("aurora-chat-input");
    if (!inputEl) return;
    
    const container = document.getElementById("aurora-chat-container");
    if (container && container.classList.contains("scale-0")) {
        window.toggleAuroraChat();
    }
    
    inputEl.value = texto;
    inputEl.focus({ preventScroll: true });
    window.enviarMensagemAurora();
};

window.moduloFichaIniciado = false;
window.moduloRegioesIniciado = false;
window.moduloGastosIniciado = false;
window.moduloMapasIniciado = false;

window.scrollToSection = function (id) {
  if (id === 'aba_inicio' || id === 'aba_ficha' || id === 'aba_regioes' || id === 'aba_ufs' || id === 'aba_tematicas' || id === 'aba_gastos_estaduais' || id === 'aba_mapas' || id === 'topo') {
    const container = document.querySelector('.aurora-content-area');
    if (container) {
      container.scrollTo({ top: 0, behavior: 'smooth' });
      return;
    }
  }
  const el = document.getElementById(id);
  if (el) el.scrollIntoView({ behavior: 'smooth', block: 'start' });
};

function normalizarAba(str) {
  if (!str) return "";
  return String(str).trim().toLowerCase().normalize("NFD").replace(/[\u0300-\u036f]/g, "");
}

// COLOQUE NO TOPO DO app.js (LINHA 1)
window.normalizarAba = window.normalizarAba || function (str) {
  return String(str || '').trim().toLowerCase().normalize("NFD").replace(/[\u0300-\u036f]/g, "");
};

window.AURORA_ENABLE_PROGRAMAS = true;

window.mudarAbaAurora = function(nomeAba, elemento, skipHash) {
  let norm = normalizarAba(nomeAba);
  if (!window.AURORA_ENABLE_PROGRAMAS && (norm.includes('programa') || norm.includes('temat') || norm.includes('pauta'))) {
    norm = 'inicio';
  }
  if (!window.AURORA_PODE_VER_NTS && (norm.includes('nt') || norm.includes('nota'))) {
    norm = 'inicio';
    skipHash = false;
  }
  console.log("[Navegação] Mudando para aba:", nomeAba, "-> normalizado:", norm);

  // 1. Oculta todos os tab-panes
  document.querySelectorAll('.tab-pane').forEach(function(el) { 
    el.classList.remove('active', 'show'); 
  });

  // 2. Determina qual o ID alvo e o slug da URL
  let alvo = null;
  let slugHash = 'inicio';
  if (norm.includes('inicio')) {
    alvo = document.getElementById('aba_inicio');
    slugHash = 'inicio';
  } else if (norm.includes('regio')) {
    alvo = document.getElementById('aba_regioes');
    slugHash = 'regioes';
  } else if (norm.includes('programa') || norm.includes('temat') || norm.includes('pauta')) {
    alvo = document.getElementById('aba_tematicas');
    slugHash = 'programas';
  } else if (norm.includes('municip') || norm.includes('ficha')) {
    alvo = document.getElementById('aba_ficha');
    slugHash = 'municipios';
  } else if (norm.includes('uf') || norm.includes('comparativ') || norm.includes('bench')) {
    alvo = document.getElementById('aba_ufs');
    slugHash = 'ufs';
  } else if (norm.includes('gasto') || norm.includes('convenio') || norm.includes('estad')) {
    alvo = document.getElementById('aba_gastos_estaduais');
    slugHash = 'gastos-estaduais';
  } else if (norm.includes('mapa')) {
    alvo = document.getElementById('aba_mapas');
    slugHash = 'mapas';
  } else if (norm.includes('meta')) {
    alvo = document.getElementById('aba_metadados');
    slugHash = 'metadados';
  } else if (norm.includes('nt') || norm.includes('nota')) {
    alvo = document.getElementById('aba_nts');
    slugHash = 'nts';
  } else if (norm.includes('sobre') || norm.includes('time')) {
    alvo = document.getElementById('aba_sobre');
    slugHash = 'sobre';
  }

  // Fallback por data-value
  if (!alvo) {
    document.querySelectorAll('.tab-pane').forEach(function(pane) {
      if (normalizarAba(pane.getAttribute('data-value')) === norm) {
        alvo = pane;
      }
    });
  }

  if (alvo) {
    alvo.classList.add('active', 'show');
  }

  if (!skipHash && window.location.hash !== '#' + slugHash) {
    try {
      history.pushState(null, '', '#' + slugHash);
    } catch (e) {
      window.location.hash = slugHash;
    }
  }

  // 3. Rola o container para o topo
  const mainContent = document.querySelector('.aurora-content-area');
  if (mainContent) mainContent.scrollTo({ top: 0, behavior: 'smooth' });

  // 4. Sincroniza estilo ativo no botão/dropdown do Topbar
  const itensMenu = document.querySelectorAll('.aurora-topbar-tabs .dropdown-menu button');
  const origemMenu = elemento?.closest('.aurora-topbar-tabs .dropdown-item');
  const botaoAtivar = origemMenu || Array.from(itensMenu).find(btn =>
    normalizarAba(btn.textContent).replace(/\s+/g, '-') === slugHash
  );

  if (botaoAtivar) {
    itensMenu.forEach(btn => {
      const atual = btn === botaoAtivar;
      btn.classList.toggle('btn-primary', atual);
      btn.classList.toggle('shadow-sm', atual);
      btn.classList.toggle('btn-light', !atual);
      btn.classList.toggle('text-slate-700', !atual);
      if (atual) btn.setAttribute('aria-current', 'page');
      else btn.removeAttribute('aria-current');
    });
    if (origemMenu) document.getElementById('btn_aurora_nav_dropdown')?.focus({ preventScroll: true });

    const labelEl = document.getElementById('aurora_nav_ativa_label');
    if (labelEl) {
      labelEl.textContent = botaoAtivar.textContent.trim();
    }
    const iconEl = document.getElementById('aurora_nav_ativa_icon');
    const srcUse = botaoAtivar.querySelector('svg use');
    const dstUse = iconEl ? iconEl.querySelector('use') : null;
    if (dstUse && srcUse) {
      dstUse.setAttribute('href', srcUse.getAttribute('href'));
    }
  }

  // 5. Exibição estrita dos Filtros contextuais na Topbar
  const controlesRegional = document.getElementById('controles_regioes');
  const controlesUFs = document.getElementById('controles_ufs');

  const isAbaInicio = norm.includes('inicio');
  const isAbaRegioes = norm.includes('regio');
  const isAbaProgramas = norm.includes('programa') || norm.includes('temat') || norm.includes('pauta');
  const isAbaMunicipios = norm.includes('municip') || norm.includes('ficha');
  const isAbaUFs = norm.includes('uf') || norm.includes('comparativ') || norm.includes('bench');
  const isAbaGastos = norm.includes('gasto') || norm.includes('convenio') || norm.includes('estad');
  const isAbaMapas = norm.includes('mapa');
  const isAbaMetadados = norm.includes('meta');
  const isAbaNTs = slugHash === 'nts';
  const isAbaSobre = slugHash === 'sobre';

  if (controlesRegional) {
    if (isAbaRegioes) {
      controlesRegional.classList.remove('d-none');
      controlesRegional.classList.add('d-flex');
    } else {
      controlesRegional.classList.remove('d-flex');
      controlesRegional.classList.add('d-none');
    }
  }

  const topbarMunBadge = document.getElementById('topbar_mun_badge');
  if (topbarMunBadge) {
    if (isAbaMunicipios) {
      topbarMunBadge.classList.remove('d-none');
      topbarMunBadge.classList.add('d-flex');
    } else {
      topbarMunBadge.classList.remove('d-flex');
      topbarMunBadge.classList.add('d-none');
    }
  }

  if (controlesUFs) {
    if (isAbaUFs) {
      controlesUFs.classList.remove('d-none');
      controlesUFs.classList.add('d-flex');
    } else {
      controlesUFs.classList.remove('d-flex');
      controlesUFs.classList.add('d-none');
    }
  }

  // 6. Inicialização de Ciclo de Vida e Resize
  if (isAbaInicio) {
    if (typeof window.carregarDadosLanding === 'function') {
      window.carregarDadosLanding();
    }
  } else if (isAbaRegioes) {
    if (!window.moduloRegioesIniciado) {
      window.moduloRegioesIniciado = true;
      if (typeof window.iniciarModuloRegioes === 'function') {
        window.iniciarModuloRegioes();
      }
    }
    setTimeout(function() {
      if (typeof mapasRD === 'object' && mapasRD) {
        Object.values(mapasRD).forEach(function(m) { if (m && typeof m.resize === 'function') m.resize(); });
      }
      if (typeof chartsRD === 'object' && chartsRD) {
        Object.values(chartsRD).forEach(function(c) { if (c && typeof c.resize === 'function') c.resize(); });
      }
      if (typeof histChartsRD === 'object' && histChartsRD) {
        Object.values(histChartsRD).forEach(function(h) { if (h && typeof h.resize === 'function') h.resize(); });
      }
      window.dispatchEvent(new Event('resize'));
    }, 120);
  } else if (isAbaProgramas) {
    setTimeout(function() {
      if (typeof window.carregarResumoExecutivoProgramas === 'function') {
        window.carregarResumoExecutivoProgramas();
      }
      if (typeof window.alternarPautaResumos === 'function') {
        window.alternarPautaResumos(window.pautaResumoAtiva || 'cozinhas');
      }
      window.dispatchEvent(new Event('resize'));
    }, 100);
  } else if (isAbaMunicipios) {
    if (!window.moduloFichaIniciado) {
      window.moduloFichaIniciado = true;
      if (typeof window.iniciarModuloMunicipios === 'function') {
        window.iniciarModuloMunicipios();
      } else if (typeof window.iniciarModuloFicha === 'function') {
        window.iniciarModuloFicha();
      }
    } else if (window.municipioAlvoBusca) {
      const munAlvo = window.municipioAlvoBusca;
      window.municipioAlvoBusca = null;
      if (typeof window.carregarDadosFicha === 'function') {
        window.carregarDadosFicha(munAlvo);
      }
      if (typeof window.sincronizarBotaoFiltroMunicipio === 'function') {
        window.sincronizarBotaoFiltroMunicipio(munAlvo);
      }
    }
    setTimeout(function() {
      if (typeof window.redimensionarMapasFicha === 'function') {
        window.redimensionarMapasFicha();
      }
      window.dispatchEvent(new Event('resize'));
    }, 120);
  } else if (isAbaUFs) {
    if (typeof window.iniciarModuloUFs === 'function') {
      window.iniciarModuloUFs();
    }
    setTimeout(function() {
      if (typeof window.redimensionarGraficosUFs === 'function') {
        window.redimensionarGraficosUFs();
      }
      window.dispatchEvent(new Event('resize'));
    }, 150);
  } else if (isAbaGastos) {
    if (!window.moduloGastosIniciado) {
      window.moduloGastosIniciado = true;
      if (typeof window.iniciarModuloGastosEstaduais === 'function') {
        window.iniciarModuloGastosEstaduais();
      }
    }
    setTimeout(function() {
      if (typeof window.redimensionarGastosEstaduais === 'function') {
        window.redimensionarGastosEstaduais();
      }
      window.dispatchEvent(new Event('resize'));
    }, 150);
  } else if (isAbaMapas) {
    if (!window.moduloMapasIniciado) {
      window.moduloMapasIniciado = true;
      if (typeof window.iniciarModuloMapas === 'function') {
        window.iniciarModuloMapas();
      }
    }
    setTimeout(function() {
      if (typeof window.redimensionarMapaGeral === 'function') {
        window.redimensionarMapaGeral();
      }
      window.dispatchEvent(new Event('resize'));
    }, 150);
  } else if (isAbaNTs) {
    if (window.AURORA_PODE_VER_NTS && typeof window.carregarCatalogoNTs === 'function') {
      window.carregarCatalogoNTs();
    }
  } else if (isAbaSobre) {
    if (typeof window.carregarEquipeSobre === 'function') {
      window.carregarEquipeSobre();
    }
  } else if (isAbaMetadados) {
    if (typeof window.renderizarAbaMetadados === 'function') {
      window.renderizarAbaMetadados();
    }
  }
};

window.toggleSidebar = function() {
  const sidebar = document.getElementById('aurora-sidebar');
  if(!sidebar) return;
  if(window.innerWidth > 768) sidebar.classList.toggle('collapsed');
  else sidebar.classList.toggle('mobile-open');
};

// A rota inicial é aplicada apenas por iniciarApp, preservando o hash e seus parâmetros.
const iconeAurora = document.createElement('link');
iconeAurora.rel = 'icon';
iconeAurora.type = 'image/svg+xml';
iconeAurora.href = 'images/aurora_simbolo.svg';
document.head.append(iconeAurora);


/* ==========================================================================
   PAINEL EXECUTIVO INTEGRADO DE PROGRAMAS PRIORITÁRIOS (TODAS AS PAUTAS)
   ========================================================================== */
window.carregarResumoExecutivoProgramas = async function () {
    const $container = $('#tematicas_container_resumo_executivo');
    if (!$container.length) return;

    const basePath = window.basePath || '';
    
    try {
        const fetchEndpoint = async (rota) => {
            try {
                let res = await window.fetchSeguro(`${basePath}/${rota}`.replace(/\/+/g, '/'));
                if (!res || !res.ok) {
                    res = await window.fetchSeguro(`${basePath}/api/${rota}`.replace(/\/+/g, '/'));
                }
                if (res && res.ok) {
                    return await res.json();
                }
            } catch(e) {}
            return null;
        };

        const fetchCozinhas = async () => {
            if (window.cacheResumoCozinhas) return window.cacheResumoCozinhas;
            const data = await fetchEndpoint('municipios/resumo/cozinhas');
            if (data) window.cacheResumoCozinhas = data;
            return data;
        };

        const fetchAguas = async () => {
            if (window.cacheResumoAguas) return window.cacheResumoAguas;
            const data = await fetchEndpoint('municipios/resumo/aguas');
            if (data) window.cacheResumoAguas = data;
            return data;
        };

        const fetchEstradas = async () => {
            if (window.cacheResumoEstradas) return window.cacheResumoEstradas;
            const data = await fetchEndpoint('municipios/resumo/estradas');
            if (data) window.cacheResumoEstradas = data;
            return data;
        };

        const fetchCapag = async () => {
            if (window.cacheResumoCapag) return window.cacheResumoCapag;
            const data = await fetchEndpoint('municipios/resumo/capag');
            if (data) window.cacheResumoCapag = data;
            return data;
        };

        const fetchHabitacao = async () => {
            if (window.cacheResumoHabitacao) return window.cacheResumoHabitacao;
            const data = await fetchEndpoint('municipios/resumo/habitacao');
            if (data) window.cacheResumoHabitacao = data;
            return data;
        };

        const fetchObras = async () => {
            if (window.cacheResumoObras) return window.cacheResumoObras;
            const data = await fetchEndpoint('municipios/resumo/obras');
            if (data) window.cacheResumoObras = data;
            return data;
        };

        const [coz, agu, est, cap, hab, obr] = await Promise.all([
            fetchCozinhas(),
            fetchAguas(),
            fetchEstradas(),
            fetchCapag(),
            fetchHabitacao(),
            fetchObras()
        ]);

        renderizarCardsExecutivosProgramas(coz, agu, est, cap, hab, obr);

    } catch (err) {
        console.error("[Programas] Erro ao carregar painel integrado:", err);
    }
};

function renderizarCardsExecutivosProgramas(coz, agu, est, cap, hab, obr) {
    try {
        const $container = $('#tematicas_container_resumo_executivo');
        if (!$container.length) return;
        $container.empty();

        const safeNum = (v, fallback = 0) => {
            if (v === null || v === undefined) return fallback;
            const n = parseFloat(String(v).replace(',', '.'));
            return isNaN(n) ? fallback : n;
        };

        const formataMoedaCompacta = (v) => {
            const num = safeNum(v, 0);
            if (num === 0) return 'R$ 0';
            const abs = Math.abs(num);
            const sinal = num < 0 ? '-' : '';
            if (abs >= 1e9) return `${sinal}R$ ${(abs / 1e9).toLocaleString('pt-BR', { minimumFractionDigits: 1, maximumFractionDigits: 2 })} Bi`;
            if (abs >= 1e6) return `${sinal}R$ ${(abs / 1e6).toLocaleString('pt-BR', { minimumFractionDigits: 1, maximumFractionDigits: 1 })} Mi`;
            if (abs >= 1e3) return `${sinal}R$ ${(abs / 1e3).toLocaleString('pt-BR', { maximumFractionDigits: 0 })} mil`;
            return `${sinal}R$ ${abs.toLocaleString('pt-BR')}`;
        };

        // 1. Pernambuco sem Fome (Cozinhas, Mães e Chapéu de Palha)
        const totalCoz = coz?.kpis?.total || (coz?.cozinhas ? coz.cozinhas.length : 0);
        const funcCoz = coz?.kpis?.funcionamento || coz?.kpis?.em_funcionamento || 0;
        const totalMaes = coz?.kpis_maes?.total_beneficiarias ? Number(coz.kpis_maes.total_beneficiarias).toLocaleString('pt-BR') : '-';
        const totalPcp = coz?.kpis_pcp?.total_beneficiarios ? Number(coz.kpis_pcp.total_beneficiarios).toLocaleString('pt-BR') : '-';
        const valCofinPago = coz?.kpis_cofinanciamento?.total_pago || 0;

        // 2. Obras Públicas e Equipamentos Estruturadores
        const totalObras = obr?.kpis?.total_obras || (obr?.obras ? obr.obras.length : 0);
        const obrasExec = obr?.kpis?.em_execucao || 0;
        const obrasConcl = obr?.kpis?.concluidas || 0;
        const invObras = obr?.kpis?.investimento_total || 0;

        // 3. Creches e Pré-Escola (Regra idêntica ao aurora_iniciativas: iniciativa_estrategica contendo "creche")
        const norm = (s) => String(s || '').normalize("NFD").replace(/[\u0300-\u036f]/g, "").toLowerCase().trim();
        const crechesList = (obr?.obras || []).filter(o => {
            const ini = norm(o.iniciativa_estrategica || o.iniciativa_resumida || '');
            return ini.includes('creche');
        });
        const totalCreches = crechesList.length;
        const crechesExec = crechesList.filter(o => {
            const s = norm(o.status);
            return s.includes('execu') || s.includes('andamento');
        }).length;
        const crechesConcl = crechesList.filter(o => {
            const s = norm(o.status);
            return s.includes('conclu') || s.includes('entreg');
        }).length;
        let invCreches = 0;
        crechesList.forEach(c => { invCreches += Number(c.valor_total) || 0; });

        // 4. Educação (Transporte Escolar)
        const totalVeiculosTransp = coz?.kpis_transporte?.total_veiculos || (coz?.transporte ? coz.transporte.reduce((acc, t) => acc + (Number(t.qtd_onibus)||0) + (Number(t.qtd_vans)||0), 0) : 0);
        const totalOnibusTransp = coz?.kpis_transporte?.total_onibus || (coz?.transporte ? coz.transporte.reduce((acc, t) => acc + (Number(t.qtd_onibus)||0), 0) : 0);
        const totalVansTransp = coz?.kpis_transporte?.total_vans || (coz?.transporte ? coz.transporte.reduce((acc, t) => acc + (Number(t.qtd_vans)||0), 0) : 0);
        let invTransp = coz?.kpis_transporte?.valor_investido || 0;
        if (!invTransp && coz?.transporte) {
            coz.transporte.forEach(t => {
                invTransp += parseFloat(String(t.valor_total || '0').replace(',', '.')) || 0;
            });
        }

        // 5. Habitação e Regularização Fundiária (Morar Bem & REURB)
        const totalUh = hab?.kpis?.total_uh || 0;
        const uhConstrucao = hab?.kpis?.construcao_uh || 0;
        const uhEntregues = hab?.kpis?.entregues_uh || 0;
        const titulosReurb = hab?.kpis_reurb?.titulos_entregues || 0;
        const invHab = hab?.kpis?.investimento_total || 0;

        // 6. Eficiência Energética e Sustentabilidade (Ilumina PE)
        const pontosIluminaExec = coz?.kpis_iluminacao?.pontos_executados || (coz?.iluminacao ? coz.iluminacao.reduce((acc, i) => acc + (Number(i.indicador)||0), 0) : 0);
        const pontosIluminaPrev = coz?.kpis_iluminacao?.pontos_previstos || (coz?.iluminacao ? coz.iluminacao.reduce((acc, i) => acc + (Number(i.indicador_secundario)||0), 0) : 0);
        const contratosIlumina = coz?.kpis_iluminacao?.total_contratos || (coz?.iluminacao ? coz.iluminacao.length : 0);
        let invIlumina = coz?.kpis_iluminacao?.valor_total || 0;
        if (!invIlumina && coz?.iluminacao) {
            coz.iluminacao.forEach(i => {
                invIlumina += parseFloat(String(i.valor_total || '0').replace(',', '.')) || 0;
            });
        }

        // 7. Águas de Pernambuco (usa o mesmo valor de Investimento Total da pauta Águas: soma de valor_total_m dos projetos)
        const projetosAgua = agu?.projetos || (agu?.plano && agu.plano.portfolio_projetos) || [];
        const totalObrasAgua = projetosAgua.length || (agu?.kpis?.total_obras || 0);
        const somaProjAguaM = projetosAgua.reduce((acc, p) => acc + (Number(p.valor_total_m || p['Valor LOA (R$ M)']) || 0), 0);
        const invAgua = somaProjAguaM > 0
            ? somaProjAguaM * 1e6
            : ((agu?.desembolso || []).reduce((acc, d) => acc + (Number(d.valor_desembolso_m) || 0) * 1e6, 0) || (agu?.kpis?.investimento_total || 0));
        const popAgua = "9,5 Mi";

        // 8. Estradas de Pernambuco
        const totalObrasEstradas = est?.kpis?.total_obras || (est?.obras ? est.obras.length : 0);
        const rodoviasEstradas = est?.kpis?.total_rodovias || (est?.rodovias_unicas ? est.rodovias_unicas.length : 0);
        const invEstradas = est?.kpis?.valor_total_bi ? est.kpis.valor_total_bi * 1e9 : 0;
        const concluidasEstradas = est?.kpis?.concluidas || 0;

        // 9. CAPAG / Sustentabilidade Fiscal
        const c = cap?.contagens || {};
        const munsAptos = (Number(c['A']) || 0) + (Number(c['A+']) || 0) + (Number(c['B']) || 0) + (Number(c['B+']) || 0);
        const munsRestritos = (Number(c['C']) || 0) + (Number(c['D']) || 0);

        const htmlResumo = `
            <div class="resumo-exec-banner mb-4">
                <div class="d-flex flex-wrap align-items-center justify-content-between gap-3 mb-2">
                    <div class="d-flex flex-wrap align-items-center gap-2 min-w-0">
                        <span class="badge text-wrap bg-white text-orange-950 font-black px-3 py-1.5 rounded-pill uppercase tracking-wider text-xs shadow-xs">
                            <svg class="aurora-icon me-1 text-[#ff5a26]" aria-hidden="true"><use href="#icon-nav-mapas"></use></svg> Painel Integrado de Programas
                        </span>
                        <span class="text-orange-100 font-semibold text-xs">Governo de Pernambuco &bull; Visão Transversal das Entregas Estruturadoras</span>
                    </div>
                    <div class="d-flex align-items-center gap-2 flex-wrap">
                        <span class="badge bg-black/25 text-white border border-white/20 rounded-pill px-3 py-1 text-xs">
                            <svg class="aurora-icon me-1 text-amber-300" aria-hidden="true"><use href="#icon-dim-seguranca-alimentar"></use></svg> ${funcCoz} Cozinhas Ativas
                        </span>
                        <span class="badge bg-black/25 text-white border border-white/20 rounded-pill px-3 py-1 text-xs">
                            <svg class="aurora-icon me-1 text-orange-300" aria-hidden="true"><use href="#icon-acao-editar-obras"></use></svg> ${totalObras} Obras Públicas
                        </span>
                        <span class="badge bg-black/25 text-white border border-white/20 rounded-pill px-3 py-1 text-xs">
                            <svg class="aurora-icon me-1 text-rose-300" aria-hidden="true"><use href="#icon-dim-diversidade-setorial"></use></svg> ${totalCreches} Creches
                        </span>
                        <span class="badge bg-black/25 text-white border border-white/20 rounded-pill px-3 py-1 text-xs">
                            <svg class="aurora-icon me-1 text-yellow-300" aria-hidden="true"><use href="#icon-dim-infraestrutura-obras"></use></svg> ${totalVeiculosTransp} Ônibus/Vans
                        </span>
                        <span class="badge bg-black/25 text-white border border-white/20 rounded-pill px-3 py-1 text-xs">
                            <svg class="aurora-icon me-1 text-teal-300" aria-hidden="true"><use href="#icon-nav-inicio"></use></svg> ${totalUh.toLocaleString('pt-BR')} Moradias
                        </span>
                        <span class="badge bg-black/25 text-white border border-white/20 rounded-pill px-3 py-1 text-xs">
                            <svg class="aurora-icon me-1 text-emerald-300" aria-hidden="true"><use href="#icon-dim-conhecimento-inovacao"></use></svg> ${pontosIluminaExec.toLocaleString('pt-BR')} Pontos LED
                        </span>
                        <span class="badge bg-black/25 text-white border border-white/20 rounded-pill px-3 py-1 text-xs">
                            <svg class="aurora-icon me-1 text-cyan-300" aria-hidden="true"><use href="#icon-dim-saneamento-agua"></use></svg> ${formataMoedaCompacta(invAgua)} em Águas
                        </span>
                        <span class="badge bg-black/25 text-white border border-white/20 rounded-pill px-3 py-1 text-xs">
                            <svg class="aurora-icon me-1 text-indigo-300" aria-hidden="true"><use href="#icon-dim-infraestrutura-obras"></use></svg> ${concluidasEstradas} Rodovias Entregues
                        </span>
                        <span class="badge bg-black/25 text-white border border-white/20 rounded-pill px-3 py-1 text-xs">
                            <svg class="aurora-icon me-1 text-purple-300" aria-hidden="true"><use href="#icon-dim-fiscal-institucional"></use></svg> ${munsAptos} Muns CAPAG A/B
                        </span>
                    </div>
                </div>
                <p class="text-sm text-white leading-relaxed mb-0 font-medium" style="text-align: justify;">
                    O plano estruturador do Governo de Pernambuco atua de ponta a ponta no território estadual: na <strong>Assistência e Segurança Alimentar</strong> com ${funcCoz} cozinhas em funcionamento, ${totalMaes} mães e ${totalPcp} beneficiários do Chapéu de Palha; na <strong>Infraestrutura e Equipamentos</strong> com ${totalObras} obras públicas ativas sob ${formataMoedaCompacta(invObras)}; na <strong>Educação e Primeira Infância</strong> com ${totalCreches} novas creches e entrega de ${totalVeiculosTransp} ônibus e vans escolares; na <strong>Habitação e Regularização Fundiária</strong> com ${totalUh.toLocaleString('pt-BR')} unidades habitacionais e ${titulosReurb.toLocaleString('pt-BR')} títulos REURB; na <strong>Sustentabilidade Energética</strong> modernizando ${pontosIluminaExec.toLocaleString('pt-BR')} pontos de LED; em <strong>Saneamento e Rodovias</strong> assegurando ${formataMoedaCompacta(invAgua)} para segurança hídrica e ${totalObrasEstradas} intervenções viárias; e na <strong>Gestão Fiscal</strong> com ${munsAptos} municípios aptos com notas A e B na CAPAG STN.
                </p>
            </div>

            <!-- GRID COMPLETO COM TODOS OS PROGRAMAS -->
            <div class="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 xl:grid-cols-3 gap-3">
                
                <!-- 1. SUPERAÇÃO DA POBREZA E SEGURANÇA ALIMENTAR -->
                <div class="resumo-dim-card cursor-pointer hover:shadow-md transition-all" style="border-top: 4px solid #D97706;" onclick="window.alternarPautaResumos('cozinhas', document.getElementById('btn_pauta_resumo_cozinhas'))">
                    <div class="d-flex align-items-center justify-content-between mb-2">
                        <span class="font-black text-slate-800 text-xs uppercase tracking-wider"><svg class="aurora-icon text-amber-600 me-1.5" aria-hidden="true"><use href="#icon-dim-seguranca-alimentar"></use></svg> Superação da Pobreza</span>
                        <span class="badge bg-amber-50 text-amber-700 border border-amber-200 text-[10px] font-bold rounded-pill px-2">${funcCoz} Cozinhas</span>
                    </div>
                    <div class="space-y-1 mb-2.5 text-xs">
                        <div class="d-flex justify-content-between"><span class="text-slate-500">Cozinhas em Operação:</span> <strong class="text-amber-700 font-bold">${funcCoz} (${totalCoz} total)</strong></div>
                        <div class="d-flex justify-content-between"><span class="text-slate-500">Mães de Pernambuco:</span> <strong class="text-pink-600 font-bold">${totalMaes} mães</strong></div>
                        <div class="d-flex justify-content-between"><span class="text-slate-500">Chapéu de Palha:</span> <strong class="text-amber-800 font-bold">${totalPcp} atendidos</strong></div>
                        <div class="d-flex justify-content-between"><span class="text-slate-500">Cofinanciamento SAS:</span> <strong class="text-blue-700 font-bold">${formataMoedaCompacta(valCofinPago)}</strong></div>
                    </div>
                    <div class="mt-auto pt-2 border-t border-slate-100 text-[11px] text-slate-600 leading-normal">
                        Rede de segurança alimentar e combate à fome integrada a transferências diretas de renda e cofinanciamento estadual da assistência social.
                    </div>
                </div>

                <!-- 2. OBRAS PÚBLICAS E EQUIPAMENTOS -->
                <div class="resumo-dim-card cursor-pointer hover:shadow-md transition-all" style="border-top: 4px solid #EA580C;" onclick="window.alternarPautaResumos('obras', document.getElementById('btn_pauta_resumo_obras'))">
                    <div class="d-flex align-items-center justify-content-between mb-2">
                        <span class="font-black text-slate-800 text-xs uppercase tracking-wider"><svg class="aurora-icon text-[#ea580c] me-1.5" aria-hidden="true"><use href="#icon-acao-editar-obras"></use></svg> Obras Públicas</span>
                        <span class="badge bg-orange-50 text-[#c2410c] border border-orange-200 text-[10px] font-bold rounded-pill px-2">${totalObras} Obras</span>
                    </div>
                    <div class="space-y-1 mb-2.5 text-xs">
                        <div class="d-flex justify-content-between"><span class="text-slate-500">Total de Contratos:</span> <strong class="text-slate-800 font-bold">${totalObras}</strong></div>
                        <div class="d-flex justify-content-between"><span class="text-slate-500">Em Execução:</span> <strong class="text-amber-600 font-bold">${obrasExec} canteiros</strong></div>
                        <div class="d-flex justify-content-between"><span class="text-slate-500">Obras Entregues:</span> <strong class="text-emerald-600 font-bold">${obrasConcl}</strong></div>
                        <div class="d-flex justify-content-between"><span class="text-slate-500">Investimento Global:</span> <strong class="text-blue-600 font-bold">${formataMoedaCompacta(invObras)}</strong></div>
                    </div>
                    <div class="mt-auto pt-2 border-t border-slate-100 text-[11px] text-slate-600 leading-normal">
                        Construção, requalificação e entrega de equipamentos comunitários e estruturadores da SEDUH e CEHAB em todo o território estadual.
                    </div>
                </div>

                <!-- 3. CRECHES E EDUCAÇÃO INFANTIL -->
                <div class="resumo-dim-card cursor-pointer hover:shadow-md transition-all" style="border-top: 4px solid #F43F5E;" onclick="window.alternarPautaResumos('creches', document.getElementById('btn_pauta_resumo_creches'))">
                    <div class="d-flex align-items-center justify-content-between mb-2">
                        <span class="font-black text-slate-800 text-xs uppercase tracking-wider"><svg class="aurora-icon text-rose-500 me-1.5" aria-hidden="true"><use href="#icon-dim-diversidade-setorial"></use></svg> Creches &amp; Pré-Escola</span>
                        <span class="badge bg-rose-50 text-rose-700 border border-rose-200 text-[10px] font-bold rounded-pill px-2">${totalCreches} Creches</span>
                    </div>
                    <div class="space-y-1 mb-2.5 text-xs">
                        <div class="d-flex justify-content-between"><span class="text-slate-500">Total de Unidades:</span> <strong class="text-slate-800 font-bold">${totalCreches}</strong></div>
                        <div class="d-flex justify-content-between"><span class="text-slate-500">Em Obras / Construção:</span> <strong class="text-amber-600 font-bold">${crechesExec} ativas</strong></div>
                        <div class="d-flex justify-content-between"><span class="text-slate-500">Creches Entregues:</span> <strong class="text-emerald-600 font-bold">${crechesConcl}</strong></div>
                        <div class="d-flex justify-content-between"><span class="text-slate-500">Investimento Previsto:</span> <strong class="text-rose-700 font-bold">${formataMoedaCompacta(invCreches)}</strong></div>
                    </div>
                    <div class="mt-auto pt-2 border-t border-slate-100 text-[11px] text-slate-600 leading-normal">
                        Meta prioritária do Governo de Pernambuco com abertura de 60 mil vagas em creches para ampliação do atendimento infantil e apoio às famílias.
                    </div>
                </div>

                <!-- 4. EDUCAÇÃO / TRANSPORTE ESCOLAR -->
                <div class="resumo-dim-card cursor-pointer hover:shadow-md transition-all" style="border-top: 4px solid #EAB308;" onclick="window.alternarPautaResumos('educacao', document.getElementById('btn_pauta_resumo_educacao'))">
                    <div class="d-flex align-items-center justify-content-between mb-2">
                        <span class="font-black text-slate-800 text-xs uppercase tracking-wider"><svg class="aurora-icon text-yellow-500 me-1.5" aria-hidden="true"><use href="#icon-dim-infraestrutura-obras"></use></svg> Transporte Escolar</span>
                        <span class="badge bg-yellow-50 text-yellow-800 border border-yellow-200 text-[10px] font-bold rounded-pill px-2">${totalVeiculosTransp} Veículos</span>
                    </div>
                    <div class="space-y-1 mb-2.5 text-xs">
                        <div class="d-flex justify-content-between"><span class="text-slate-500">Frota Total Entregue:</span> <strong class="text-amber-700 font-bold">${totalVeiculosTransp}</strong></div>
                        <div class="d-flex justify-content-between"><span class="text-slate-500">Ônibus Escolares:</span> <strong class="text-yellow-700 font-bold">${totalOnibusTransp}</strong></div>
                        <div class="d-flex justify-content-between"><span class="text-slate-500">Vans Escolares:</span> <strong class="text-sky-700 font-bold">${totalVansTransp}</strong></div>
                        <div class="d-flex justify-content-between"><span class="text-slate-500">Investimento Total:</span> <strong class="text-emerald-700 font-bold">${formataMoedaCompacta(invTransp)}</strong></div>
                    </div>
                    <div class="mt-auto pt-2 border-t border-slate-100 text-[11px] text-slate-600 leading-normal">
                        Renovação e expansão da frota própria escolar municipal garantindo segurança, acessibilidade e combate à evasão em todos os 185 municípios.
                    </div>
                </div>

                <!-- 5. HABITAÇÃO E REGULARIZAÇÃO FUNDIÁRIA -->
                <div class="resumo-dim-card cursor-pointer hover:shadow-md transition-all" style="border-top: 4px solid #0D9488;" onclick="window.alternarPautaResumos('habitacao', document.getElementById('btn_pauta_resumo_habitacao'))">
                    <div class="d-flex align-items-center justify-content-between mb-2">
                        <span class="font-black text-slate-800 text-xs uppercase tracking-wider"><svg class="aurora-icon text-teal-600 me-1.5" aria-hidden="true"><use href="#icon-nav-inicio"></use></svg> Habitação &amp; REURB</span>
                        <span class="badge bg-teal-50 text-teal-700 border border-teal-200 text-[10px] font-bold rounded-pill px-2">${totalUh.toLocaleString('pt-BR')} UH</span>
                    </div>
                    <div class="space-y-1 mb-2.5 text-xs">
                        <div class="d-flex justify-content-between"><span class="text-slate-500">Total Morar Bem PE:</span> <strong class="text-teal-700 font-bold">${totalUh.toLocaleString('pt-BR')} UH</strong></div>
                        <div class="d-flex justify-content-between"><span class="text-slate-500">Em Construção:</span> <strong class="text-amber-600 font-bold">${uhConstrucao.toLocaleString('pt-BR')} UH</strong></div>
                        <div class="d-flex justify-content-between"><span class="text-slate-500">Entregues / Concluídas:</span> <strong class="text-emerald-600 font-bold">${uhEntregues.toLocaleString('pt-BR')} UH</strong></div>
                        <div class="d-flex justify-content-between"><span class="text-slate-500">Títulos REURB Entregues:</span> <strong class="text-blue-700 font-bold">${titulosReurb.toLocaleString('pt-BR')}</strong></div>
                    </div>
                    <div class="mt-auto pt-2 border-t border-slate-100 text-[11px] text-slate-600 leading-normal">
                        Programa Morar Bem integrado com modalidades FAR, FDS, Entrada Garantida e Reforma no Lar junto à segurança jurídica da regularização fundiária.
                    </div>
                </div>

                <!-- 6. EFICIÊNCIA ENERGÉTICA (ILUMINA PE) -->
                <div class="resumo-dim-card cursor-pointer hover:shadow-md transition-all" style="border-top: 4px solid #10B981;" onclick="window.alternarPautaResumos('iluminacao', document.getElementById('btn_pauta_resumo_iluminacao'))">
                    <div class="d-flex align-items-center justify-content-between mb-2">
                        <span class="font-black text-slate-800 text-xs uppercase tracking-wider"><svg class="aurora-icon text-emerald-500 me-1.5" aria-hidden="true"><use href="#icon-dim-conhecimento-inovacao"></use></svg> Eficiência Energética</span>
                        <span class="badge bg-emerald-50 text-emerald-700 border border-emerald-200 text-[10px] font-bold rounded-pill px-2">${pontosIluminaExec.toLocaleString('pt-BR')} LED</span>
                    </div>
                    <div class="space-y-1 mb-2.5 text-xs">
                        <div class="d-flex justify-content-between"><span class="text-slate-500">Pontos LED Executados:</span> <strong class="text-emerald-700 font-bold">${pontosIluminaExec.toLocaleString('pt-BR')}</strong></div>
                        <div class="d-flex justify-content-between"><span class="text-slate-500">Meta Prevista:</span> <strong class="text-slate-800 font-bold">${pontosIluminaPrev.toLocaleString('pt-BR')}</strong></div>
                        <div class="d-flex justify-content-between"><span class="text-slate-500">Contratos / Etapas:</span> <strong class="text-slate-800 font-bold">${contratosIlumina}</strong></div>
                        <div class="d-flex justify-content-between"><span class="text-slate-500">Investimento Ilumina PE:</span> <strong class="text-blue-700 font-bold">${formataMoedaCompacta(invIlumina)}</strong></div>
                    </div>
                    <div class="mt-auto pt-2 border-t border-slate-100 text-[11px] text-slate-600 leading-normal">
                        Modernização de parques de iluminação pública com luminárias de LED de alta eficiência, reduzindo consumo de energia e custos operacionais municipais.
                    </div>
                </div>

                <!-- 7. ÁGUAS DE PERNAMBUCO -->
                <div class="resumo-dim-card cursor-pointer hover:shadow-md transition-all" style="border-top: 4px solid #0284C7;" onclick="window.alternarPautaResumos('aguas', document.getElementById('btn_pauta_resumo_aguas'))">
                    <div class="d-flex align-items-center justify-content-between mb-2">
                        <span class="font-black text-slate-800 text-xs uppercase tracking-wider"><svg class="aurora-icon text-sky-600 me-1.5" aria-hidden="true"><use href="#icon-dim-saneamento-agua"></use></svg> Segurança Hídrica</span>
                        <span class="badge bg-sky-50 text-sky-700 border border-sky-200 text-[10px] font-bold rounded-pill px-2">${formataMoedaCompacta(invAgua)}</span>
                    </div>
                    <div class="space-y-1 mb-2.5 text-xs">
                        <div class="d-flex justify-content-between"><span class="text-slate-500">Total de Obras Hídricas:</span> <strong class="text-slate-800 font-bold">${totalObrasAgua}</strong></div>
                        <div class="d-flex justify-content-between"><span class="text-slate-500">População Alcançada:</span> <strong class="text-slate-800 font-bold">${popAgua} hab.</strong></div>
                        <div class="d-flex justify-content-between"><span class="text-slate-500">Rede de Adutoras:</span> <strong class="text-blue-600 font-bold">100% Mapeada</strong></div>
                        <div class="d-flex justify-content-between"><span class="text-slate-500">Investimento Plurianual:</span> <strong class="text-sky-700 font-bold">${formataMoedaCompacta(invAgua)}</strong></div>
                    </div>
                    <div class="mt-auto pt-2 border-t border-slate-100 text-[11px] text-slate-600 leading-normal">
                        Intervenções estruturantes de adutoras, barragens e saneamento da COMPESA/SRHS garantindo segurança hídrica e universalização do abastecimento.
                    </div>
                </div>

                <!-- 8. ESTRADAS DE PERNAMBUCO -->
                <div class="resumo-dim-card cursor-pointer hover:shadow-md transition-all" style="border-top: 4px solid #4F46E5;" onclick="window.alternarPautaResumos('estradas', document.getElementById('btn_pauta_resumo_estradas'))">
                    <div class="d-flex align-items-center justify-content-between mb-2">
                        <span class="font-black text-slate-800 text-xs uppercase tracking-wider"><svg class="aurora-icon text-indigo-600 me-1.5" aria-hidden="true"><use href="#icon-dim-infraestrutura-obras"></use></svg> Conectividade Logística</span>
                        <span class="badge bg-indigo-50 text-indigo-700 border border-indigo-200 text-[10px] font-bold rounded-pill px-2">${totalObrasEstradas} Obras</span>
                    </div>
                    <div class="space-y-1 mb-2.5 text-xs">
                        <div class="d-flex justify-content-between"><span class="text-slate-500">Contratos DER-PE:</span> <strong class="text-slate-800 font-bold">${totalObrasEstradas}</strong></div>
                        <div class="d-flex justify-content-between"><span class="text-slate-500">Rodovias Mapeadas:</span> <strong class="text-indigo-700 font-bold">${rodoviasEstradas}</strong></div>
                        <div class="d-flex justify-content-between"><span class="text-slate-500">Obras Concluídas:</span> <strong class="text-emerald-700 font-bold">${concluidasEstradas}</strong></div>
                        <div class="d-flex justify-content-between"><span class="text-slate-500">Investimento Global:</span> <strong class="text-slate-800 font-bold">${formataMoedaCompacta(invEstradas)}</strong></div>
                    </div>
                    <div class="mt-auto pt-2 border-t border-slate-100 text-[11px] text-slate-600 leading-normal">
                        Programa rodoviário de restauração, duplicação e manutenção das rodovias estaduais dinamizando eixos logísticos e conectividade regional.
                    </div>
                </div>

                <!-- 9. CAPACIDADE FISCAL DOS MUNICÍPIOS -->
                <div class="resumo-dim-card cursor-pointer hover:shadow-md transition-all" style="border-top: 4px solid #9333EA;" onclick="window.alternarPautaResumos('capag', document.getElementById('btn_pauta_resumo_capag'))">
                    <div class="d-flex align-items-center justify-content-between mb-2">
                        <span class="font-black text-slate-800 text-xs uppercase tracking-wider"><svg class="aurora-icon text-purple-600 me-1.5" aria-hidden="true"><use href="#icon-dim-fiscal-institucional"></use></svg> Sustentabilidade Fiscal</span>
                        <span class="badge bg-purple-50 text-purple-700 border border-purple-200 text-[10px] font-bold rounded-pill px-2">${munsAptos} Aptos</span>
                    </div>
                    <div class="space-y-1 mb-2.5 text-xs">
                        <div class="d-flex justify-content-between"><span class="text-slate-500">CAPAG A/B (Aptos STN):</span> <strong class="text-emerald-700 font-bold">${munsAptos} municípios</strong></div>
                        <div class="d-flex justify-content-between"><span class="text-slate-500">CAPAG C/D (Restritos):</span> <strong class="text-rose-700 font-bold">${munsRestritos} municípios</strong></div>
                        <div class="d-flex justify-content-between"><span class="text-slate-500">Apoio aos Municípios:</span> <strong class="text-purple-700 font-bold">185 Prefeituras</strong></div>
                        <div class="d-flex justify-content-between"><span class="text-slate-500">Parcerias e Convênios:</span> <strong class="text-slate-800 font-bold">SEPLAG / STN</strong></div>
                    </div>
                    <div class="mt-auto pt-2 border-t border-slate-100 text-[11px] text-slate-600 leading-normal">
                        Classificação da capacidade de pagamento dos entes municipais balizando captação de créditos com garantia da União e convênios estruturadores.
                    </div>
                </div>

            </div>
        `;

        $container.html(htmlResumo);
        window.dispatchEvent(new Event('resize'));
    } catch (errCards) {
        console.error("[Programas] Erro ao renderizar cards executivos:", errCards);
    }
}



window.togglePainelExecutivoProgramas = function() {
  const $cont = $('#tematicas_container_resumo_executivo');
  const $icon = $('#icon_toggle_painel_programas');
  const $txt = $('#txt_toggle_painel_programas');
  if ($cont.is(':visible')) {
    $cont.slideUp(200);
    $icon.find('use').attr('href', '#icon-acao-expandir-dropdown');
    $txt.text('Expandir Painel');
  } else {
    $cont.slideDown(200);
    $icon.find('use').attr('href', '#icon-acao-recolher-dropdown');
    $txt.text('Recolher Painel');
  }
};

/* ==========================================================================
   MÓDULO: NOTAS TÉCNICAS (NTs) — CATÁLOGO DINÂMICO & VISUALIZADOR
   ========================================================================== */
window.NT_CATALOGO = [];
window.NT_TITULOS = {};
window.NT_CATEGORIA_ATIVA = 'todas';

const NT_CORES_MAP = {
  amber: { iconBg: 'bg-amber-100', iconText: 'text-amber-700', badgeBg: 'bg-amber-50', badgeText: 'text-amber-800', badgeBorder: 'border-amber-200' },
  purple: { iconBg: 'bg-purple-100', iconText: 'text-purple-700', badgeBg: 'bg-purple-50', badgeText: 'text-purple-800', badgeBorder: 'border-purple-200' },
  emerald: { iconBg: 'bg-emerald-100', iconText: 'text-emerald-700', badgeBg: 'bg-emerald-50', badgeText: 'text-emerald-800', badgeBorder: 'border-emerald-200' },
  blue: { iconBg: 'bg-blue-100', iconText: 'text-blue-700', badgeBg: 'bg-blue-50', badgeText: 'text-blue-800', badgeBorder: 'border-blue-200' },
  rose: { iconBg: 'bg-rose-100', iconText: 'text-rose-700', badgeBg: 'bg-rose-50', badgeText: 'text-rose-800', badgeBorder: 'border-rose-200' },
  orange: { iconBg: 'bg-orange-100', iconText: 'text-[#ff5a26]', badgeBg: 'bg-orange-50', badgeText: 'text-[#c2410c]', badgeBorder: 'border-orange-200' },
  cyan: { iconBg: 'bg-cyan-100', iconText: 'text-cyan-700', badgeBg: 'bg-cyan-50', badgeText: 'text-cyan-800', badgeBorder: 'border-cyan-200' },
  indigo: { iconBg: 'bg-indigo-100', iconText: 'text-indigo-700', badgeBg: 'bg-indigo-50', badgeText: 'text-indigo-800', badgeBorder: 'border-indigo-200' },
  slate: { iconBg: 'bg-slate-100', iconText: 'text-slate-700', badgeBg: 'bg-slate-50', badgeText: 'text-slate-700', badgeBorder: 'border-slate-200' }
};

window.carregarCatalogoNTs = async function() {
  if (window.NT_CATALOGO.length > 0) {
    window.filtrarCatalogoNTs();
    return;
  }
  const bp = window.basePath || '';
  try {
    let res = await window.fetchSeguro(`${bp}/api/nts/catalogo`.replace(/\/+/g, '/'));
    if (!res || !res.ok) res = await window.fetchSeguro(`${bp}/nts/catalogo`.replace(/\/+/g, '/'));
    if (res && res.ok) {
      const json = await res.json();
      window.NT_CATALOGO = Array.isArray(json.nts) ? json.nts : [];
      window.NT_RESUMO = json.resumo || null;
      window.NT_EIXOS = Array.isArray(json.eixos) ? json.eixos : [];
      window.NT_TEMAS = Array.isArray(json.temas) ? json.temas : [];
    }
  } catch (e) {
    console.warn('[NTs] Erro ao carregar catálogo:', e);
  }

  window.NT_TITULOS = {};
  window.NT_CATALOGO.forEach(nt => {
    window.NT_TITULOS[nt.arquivo] = `${nt.codigo ? nt.codigo + ' — ' : ''}${nt.titulo}`;
  });

  const badgeTotal = document.getElementById('nts_total_badge');
  if (badgeTotal) badgeTotal.textContent = `${window.NT_CATALOGO.length} Publicações`;

  const resumoEl = document.getElementById('nts_resumo_kpis');
  const r = window.NT_RESUMO;
  if (resumoEl && r) {
    const pctTemas = r.temas_total > 0 ? ((r.temas_respondidos / r.temas_total) * 100).toLocaleString('pt-BR', { minimumFractionDigits: 1, maximumFractionDigits: 1 }) : '0,0';
    const cards = [
      {
        titulo: 'Eixos da Matriz (Seminário)',
        valor: r.matriz_eixos || 0,
        sub: `${r.eixos_concluidos || 0} concl. · ${r.eixos_parciais || 0} parc. · ${r.eixos_em_aberto || 0} aberto`,
        icon: 'icon-nav-mapas',
        cor: '#0c2854',
        badges: [`${r.eixos_concluidos || 0} Concluídos`, `${r.eixos_parciais || 0} Parciais`]
      },
      {
        titulo: 'Temas Respondidos',
        valor: `${r.temas_respondidos || 0}/${r.temas_total || 0}`,
        sub: `${pctTemas}% dos pontos atendidos`,
        icon: 'icon-status-sucesso',
        cor: '#059669',
        badges: r.temas_restritos ? [`${r.temas_restritos} restrito(s)`, `${r.temas_nao_respondidos || 0} pendente(s)`] : [`${r.temas_nao_respondidos || 0} pendente(s)`]
      },
      {
        titulo: 'Publicações no Aurora',
        valor: r.publicacoes_aurora || window.NT_CATALOGO.length,
        sub: `${r.nts_regulares || 0} regulares · ${r.nts_ad_hoc || 0} ad hoc · ${r.relatorios || 0} rel.`,
        icon: 'icon-acao-metodologia-calculo',
        cor: '#ff5a26',
        badges: [`${r.nts_ad_hoc || 0} Ad Hoc`, `${r.relatorios || 0} Relatório`]
      },
      {
        titulo: 'Temas Não Respondidos',
        valor: r.temas_nao_respondidos || 0,
        sub: 'Aguardando dados, validação ou ofício',
        icon: 'icon-status-pendente-tempo',
        cor: '#d97706',
        badges: [`${r.eixos_em_aberto || 0} eixo(s) em aberto`]
      }
    ];
    resumoEl.innerHTML = cards.map(c => `
      <div class="aurora-kpi-card kpi-compact h-100">
        <div class="aurora-kpi-header">
          <span class="text-slate-600 flex-1 pe-2">${escapeHtmlAurora(c.titulo)}</span>
          <div class="aurora-kpi-icon" style="background-color: ${c.cor}18 !important; color: ${c.cor} !important;">
            ${window.auroraIcon(c.icon)}
          </div>
        </div>
        <div class="aurora-kpi-body">
          <span class="aurora-kpi-number">${escapeHtmlAurora(String(c.valor))}</span>
          <span class="aurora-kpi-subtitle text-truncate w-100">${escapeHtmlAurora(c.sub)}</span>
        </div>
        <div class="d-flex flex-wrap gap-1.5 pt-2 mt-auto border-t border-slate-100">
          ${c.badges.map(b => `<span class="badge bg-slate-100 text-slate-700 rounded-pill text-[10px] font-bold px-2 py-1">${escapeHtmlAurora(b)}</span>`).join('')}
        </div>
      </div>`).join('');
    resumoEl.classList.remove('d-none');
  }

  const matrizPanel = document.getElementById('nts_matriz_panel');
  const tbodyEixos = document.getElementById('nts_tbody_eixos');
  if (matrizPanel && tbodyEixos && Array.isArray(window.NT_EIXOS) && window.NT_EIXOS.length > 0) {
    const corStatusEixo = {
      'Concluído': 'bg-emerald-50 text-emerald-800 border-emerald-200',
      'Parcial': 'bg-amber-50 text-amber-800 border-amber-200',
      'Em aberto': 'bg-rose-50 text-rose-800 border-rose-200'
    };
    tbodyEixos.innerHTML = window.NT_EIXOS.map(ex => {
      const cls = corStatusEixo[ex.status_eixo] || 'bg-slate-100 text-slate-700 border-slate-200';
      const obsTxt = (ex.observacoes || []).length
        ? ex.observacoes.join(' · ')
        : (ex.status_eixo === 'Concluído' ? 'Todos os temas concluídos' : '—');
      return `
        <tr>
          <td><strong>${escapeHtmlAurora(ex.eixo)}</strong><div class="text-[11px] text-slate-500">${escapeHtmlAurora(ex.eixo_nome)}</div></td>
          <td class="text-center fw-bold">${ex.temas_respondidos}/${ex.temas_total}</td>
          <td class="text-center"><span class="badge ${cls} border rounded-pill px-2 py-0.5 text-[10px] font-bold">${escapeHtmlAurora(ex.status_eixo)}</span></td>
          <td class="text-slate-700">${escapeHtmlAurora((ex.responsaveis || []).join('; ') || '—')}</td>
          <td class="text-slate-600 text-[11px]">${escapeHtmlAurora(obsTxt)}</td>
        </tr>`;
    }).join('');

    const selEixo = document.getElementById('nts_temas_filtro_eixo');
    if (selEixo) {
      selEixo.innerHTML = '<option value="todos">Todos os eixos</option>' +
        window.NT_EIXOS.map(ex => `<option value="${escapeHtmlAurora(ex.eixo)}">${escapeHtmlAurora(ex.eixo)}</option>`).join('');
    }
    window.NT_TEMA_STATUS_ATIVO = 'todos';
    window.renderizarTemasMatrizNT();
    matrizPanel.classList.remove('d-none');
  }

  const sel = document.getElementById('select_nt_ativa');
  if (sel) {
    sel.innerHTML = window.NT_CATALOGO.map(nt =>
      `<option value="${escapeHtmlAurora(nt.arquivo)}">${escapeHtmlAurora(window.NT_TITULOS[nt.arquivo])}</option>`
    ).join('');
  }

  const pillsEl = document.getElementById('nts_categorias_pills');
  if (pillsEl) {
    const cats = ['todas', ...Array.from(new Set(window.NT_CATALOGO.map(nt => nt.categoria).filter(Boolean)))];
    const seletor = document.getElementById('nts_categoria_mobile');
    if (seletor) {
      seletor.replaceChildren(...cats.map(c => new Option(c === 'todas' ? 'Todas as categorias' : c, c)));
      seletor.value = window.NT_CATEGORIA_ATIVA;
    }
    pillsEl.innerHTML = cats.map(c => {
      const ativo = c === window.NT_CATEGORIA_ATIVA;
      const lbl = c === 'todas' ? 'Todas' : c;
      return `<button type="button" data-nt-cat="${escapeHtmlAurora(c)}" aria-pressed="${ativo}" onclick="window.selecionarCategoriaNT(this.dataset.ntCat)" class="btn btn-xs rounded-pill px-3 py-1 font-bold text-xs ${ativo ? 'btn-primary text-white shadow-xs' : 'bg-slate-100 text-slate-700 border border-slate-200 hover:bg-slate-200'}">${escapeHtmlAurora(lbl)}</button>`;
    }).join('');
  }

  window.filtrarCatalogoNTs();
};

window.filtrarTemasMatrizNT = function(status) {
  window.NT_TEMA_STATUS_ATIVO = status || 'todos';
  document.querySelectorAll('[data-nt-tema-status]').forEach(btn => {
    const on = btn.getAttribute('data-nt-tema-status') === window.NT_TEMA_STATUS_ATIVO;
    btn.classList.toggle('btn-primary', on);
    btn.classList.toggle('btn-outline-secondary', !on);
  });
  window.renderizarTemasMatrizNT();
};

window.renderizarTemasMatrizNT = function() {
  const tbody = document.getElementById('nts_tbody_temas');
  if (!tbody) return;
  const stFiltro = window.NT_TEMA_STATUS_ATIVO || 'todos';
  const eixoFiltro = document.getElementById('nts_temas_filtro_eixo')?.value || 'todos';

  const rows = (window.NT_TEMAS || []).filter(t => {
    if (eixoFiltro !== 'todos' && t.eixo !== eixoFiltro) return false;
    if (stFiltro === 'sim' && !t.respondido) return false;
    if (stFiltro === 'nao' && t.respondido) return false;
    return true;
  });

  if (!rows.length) {
    tbody.innerHTML = '<tr><td colspan="6" class="text-center text-slate-500 py-3">Nenhum tema encontrado para este filtro.</td></tr>';
    return;
  }

  tbody.innerHTML = rows.map(t => {
    const badge = t.respondido
      ? '<span class="badge bg-emerald-50 text-emerald-800 border border-emerald-200 rounded-pill px-2 py-0.5 text-[10px] font-bold">Respondido</span>'
      : `<span class="badge bg-amber-50 text-amber-800 border border-amber-200 rounded-pill px-2 py-0.5 text-[10px] font-bold">${escapeHtmlAurora(t.status || 'Pendente')}</span>`;
    return `
      <tr>
        <td class="fw-bold text-slate-700">${escapeHtmlAurora(t.eixo)}</td>
        <td class="text-slate-800"><span class="text-slate-400 me-1">${escapeHtmlAurora(t.id_ponto)}</span>${escapeHtmlAurora(t.tema)}</td>
        <td class="text-center">${badge}</td>
        <td class="text-slate-600 font-semibold">${escapeHtmlAurora(t.codigo_nt || '—')}</td>
        <td class="text-slate-700">${escapeHtmlAurora(t.responsavel || '—')}</td>
        <td class="text-slate-600 text-[11px]">${escapeHtmlAurora(t.observacao || '—')}</td>
      </tr>`;
  }).join('');
};

window.exportarControleNTsPDF = function(escopo = 'completo') {
  const eixos = Array.isArray(window.NT_EIXOS) ? window.NT_EIXOS : [];
  const temasTodos = Array.isArray(window.NT_TEMAS) ? window.NT_TEMAS : [];
  const catalogo = Array.isArray(window.NT_CATALOGO) ? window.NT_CATALOGO : [];
  const r = window.NT_RESUMO || {};

  if (!eixos.length && !temasTodos.length && !catalogo.length) {
    alert('Aguarde o carregamento dos dados de controle das NTs antes de exportar o PDF.');
    return;
  }

  const stFiltro = window.NT_TEMA_STATUS_ATIVO || 'todos';
  const eixoFiltro = document.getElementById('nts_temas_filtro_eixo')?.value || 'todos';
  const temasFiltrados = temasTodos.filter(t => {
    if (eixoFiltro !== 'todos' && t.eixo !== eixoFiltro) return false;
    if (stFiltro === 'sim' && !t.respondido) return false;
    if (stFiltro === 'nao' && t.respondido) return false;
    return true;
  });

  const labelStatus = stFiltro === 'sim' ? 'Respondidos' : (stFiltro === 'nao' ? 'Não respondidos' : 'Todos');
  const labelEixo = eixoFiltro === 'todos' ? 'Todos os eixos' : eixoFiltro;
  const dataHora = new Date().toLocaleString('pt-BR', { dateStyle: 'short', timeStyle: 'short' });
  const logoAurora = new URL('logos/aurora-symbol-color.svg', window.location.href).href;
  const logoSeplag = new URL('logos/seplag-nome-positivo.svg', window.location.href).href;
  const logoCondepe = new URL('logos/logo_condepe_colorida.svg', window.location.href).href;
  const logoGovPE = new URL('logos/governo-pe-colorido-cmyk.svg', window.location.href).href;

  const pctTemas = (r.temas_total || 0) > 0
    ? (((r.temas_respondidos || 0) / r.temas_total) * 100).toLocaleString('pt-BR', { minimumFractionDigits: 1, maximumFractionDigits: 1 })
    : '0,0';

  const titulosEscopo = {
    completo: 'Relatório de Controle — Notas Técnicas e Matriz do Seminário PE',
    eixos: 'Resumo por Eixo — Matriz do Seminário PE',
    temas: 'Lista de Temas — Matriz do Seminário PE'
  };
  const docTitle = titulosEscopo[escopo] || titulosEscopo.completo;

  const blocoKPIs = (escopo === 'completo' || escopo === 'eixos') ? `
    <div class="kpi-grid">
      <div class="kpi-card">
        <div class="kpi-label">Eixos da Matriz (Seminário)</div>
        <div class="kpi-val" style="color:#0c2854">${r.matriz_eixos || eixos.length}</div>
        <div class="kpi-sub">${r.eixos_concluidos || 0} concl. · ${r.eixos_parciais || 0} parc. · ${r.eixos_em_aberto || 0} aberto</div>
      </div>
      <div class="kpi-card">
        <div class="kpi-label">Temas Respondidos</div>
        <div class="kpi-val" style="color:#059669">${r.temas_respondidos || 0}/${r.temas_total || temasTodos.length}</div>
        <div class="kpi-sub">${pctTemas}% dos pontos atendidos${r.temas_restritos ? ` · ${r.temas_restritos} restrito(s)` : ''}</div>
      </div>
      <div class="kpi-card">
        <div class="kpi-label">Publicações no Aurora</div>
        <div class="kpi-val" style="color:#ff5a26">${r.publicacoes_aurora || catalogo.length}</div>
        <div class="kpi-sub">${r.nts_regulares || 0} regulares · ${r.nts_ad_hoc || 0} ad hoc · ${r.relatorios || 0} rel.</div>
      </div>
      <div class="kpi-card">
        <div class="kpi-label">Temas Não Respondidos</div>
        <div class="kpi-val" style="color:#d97706">${r.temas_nao_respondidos || 0}</div>
        <div class="kpi-sub">${r.eixos_em_aberto || 0} eixo(s) em aberto</div>
      </div>
    </div>` : '';

  const badgeStatusEixo = (st) => {
    if (st === 'Concluído') return '<span class="pill pill-ok">Concluído</span>';
    if (st === 'Parcial') return '<span class="pill pill-warn">Parcial</span>';
    return '<span class="pill pill-err">' + escapeHtmlAurora(st || 'Em aberto') + '</span>';
  };

  const blocoEixos = (escopo === 'completo' || escopo === 'eixos') ? `
    <section class="sec-block">
      <h3>${escopo === 'completo' ? '1. ' : ''}Tabela Resumo por Eixo (${eixos.length} eixos)</h3>
      <table>
        <thead>
          <tr>
            <th style="width:20%">Eixo</th>
            <th style="width:7%; text-align:center">Temas</th>
            <th style="width:10%; text-align:center">Status</th>
            <th style="width:23%">Responsáveis</th>
            <th style="width:40%">Observações / Encaminhamentos</th>
          </tr>
        </thead>
        <tbody>
          ${eixos.map(ex => {
            const obsTxt = (ex.observacoes || []).length
              ? ex.observacoes.join(' · ')
              : (ex.status_eixo === 'Concluído' ? 'Todos os temas concluídos' : '—');
            return `
              <tr>
                <td><strong>${escapeHtmlAurora(ex.eixo)}</strong><div class="muted">${escapeHtmlAurora(ex.eixo_nome)}</div></td>
                <td style="text-align:center; font-weight:700">${ex.temas_respondidos}/${ex.temas_total}</td>
                <td style="text-align:center">${badgeStatusEixo(ex.status_eixo)}</td>
                <td>${escapeHtmlAurora((ex.responsaveis || []).join('; ') || '—')}</td>
                <td class="obs">${escapeHtmlAurora(obsTxt)}</td>
              </tr>`;
          }).join('')}
        </tbody>
      </table>
    </section>` : '';

  const blocoTemas = (escopo === 'completo' || escopo === 'temas') ? `
    <section class="sec-block ${escopo === 'completo' ? 'page-break' : ''}">
      <h3>${escopo === 'completo' ? '2. ' : ''}Lista de Temas — Filtro: ${escapeHtmlAurora(labelStatus)} · ${escapeHtmlAurora(labelEixo)} (${temasFiltrados.length} registros)</h3>
      <table>
        <thead>
          <tr>
            <th style="width:9%">Eixo</th>
            <th style="width:25%">Tema / Ponto</th>
            <th style="width:12%; text-align:center">Situação</th>
            <th style="width:9%">NT</th>
            <th style="width:18%">Responsável</th>
            <th style="width:27%">Observações</th>
          </tr>
        </thead>
        <tbody>
          ${temasFiltrados.length ? temasFiltrados.map(t => {
            const pill = t.respondido
              ? '<span class="pill pill-ok">Respondido</span>'
              : `<span class="pill pill-warn">${escapeHtmlAurora(t.status || 'Pendente')}</span>`;
            return `
              <tr>
                <td><strong>${escapeHtmlAurora(t.eixo)}</strong></td>
                <td><span class="muted-id">${escapeHtmlAurora(t.id_ponto)}</span> ${escapeHtmlAurora(t.tema)}</td>
                <td style="text-align:center">${pill}</td>
                <td>${escapeHtmlAurora(t.codigo_nt || '—')}</td>
                <td>${escapeHtmlAurora(t.responsavel || '—')}</td>
                <td class="obs">${escapeHtmlAurora(t.observacao || '—')}</td>
              </tr>`;
          }).join('') : '<tr><td colspan="6" style="text-align:center; padding:12px; color:#64748b">Nenhum tema encontrado para o filtro selecionado.</td></tr>'}
        </tbody>
      </table>
    </section>` : '';

  const blocoCatalogo = (escopo === 'completo' && catalogo.length) ? `
    <section class="sec-block page-break">
      <h3>3. Catálogo de Publicações Disponíveis no Aurora (${catalogo.length} publicações)</h3>
      <table>
        <thead>
          <tr>
            <th style="width:11%">Código</th>
            <th style="width:31%">Título</th>
            <th style="width:16%">Categoria</th>
            <th style="width:11%">Eixo</th>
            <th style="width:14%">Responsável</th>
            <th style="width:17%">Observações</th>
          </tr>
        </thead>
        <tbody>
          ${catalogo.map(nt => `
            <tr>
              <td><strong>${escapeHtmlAurora(nt.codigo || 'NT')}</strong></td>
              <td>${escapeHtmlAurora(nt.titulo || '')}</td>
              <td>${escapeHtmlAurora(nt.categoria || '—')}</td>
              <td>${escapeHtmlAurora(nt.eixo_matriz || '—')}</td>
              <td>${escapeHtmlAurora(nt.responsavel || '—')}</td>
              <td class="obs">${escapeHtmlAurora(nt.observacoes || '—')}</td>
            </tr>`).join('')}
        </tbody>
      </table>
    </section>` : '';

  const html = `<!DOCTYPE html>
<html lang="pt-br">
<head>
  <meta charset="utf-8"/>
  <title>${escapeHtmlAurora(docTitle)}</title>
  <style>
    @page { size: A4 landscape; margin: 10mm 12mm; }
    * { box-sizing: border-box; }
    body {
      font-family: 'Segoe UI', system-ui, -apple-system, sans-serif;
      color: #0f172a;
      margin: 0;
      padding: 16px 20px 28px;
      background: #ffffff;
      -webkit-print-color-adjust: exact;
      print-color-adjust: exact;
    }
    .no-print {
      display: flex;
      justify-content: space-between;
      align-items: center;
      background: #f8fafc;
      border: 1px solid #e2e8f0;
      border-radius: 10px;
      padding: 10px 14px;
      margin-bottom: 14px;
      font-size: 12px;
      color: #334155;
    }
    .no-print button {
      border: none;
      border-radius: 8px;
      padding: 7px 14px;
      font-weight: 700;
      font-size: 12px;
      cursor: pointer;
    }
    .btn-print { background: #ff5a26; color: #fff; margin-right: 6px; }
    .btn-close { background: #e2e8f0; color: #1e293b; }
    .doc-header {
      display: flex;
      justify-content: space-between;
      align-items: center;
      border-bottom: 2px solid #ff5a26;
      padding-bottom: 10px;
      margin-bottom: 14px;
      gap: 16px;
    }
    .brand-left { display: flex; align-items: center; gap: 10px; }
    .brand-left img { width: 34px; height: 34px; }
    .doc-kicker { font-size: 9px; font-weight: 800; letter-spacing: 0.08em; text-transform: uppercase; color: #ff5a26; }
    .doc-title { font-size: 16px; font-weight: 800; margin: 2px 0; color: #0f172a; }
    .doc-meta { font-size: 10px; color: #64748b; }
    .brands-right { display: flex; align-items: center; gap: 10px; flex-shrink: 0; }
    .brands-right img { height: 28px; width: auto; object-fit: contain; }
    .kpi-grid {
      display: grid;
      grid-template-columns: repeat(4, 1fr);
      gap: 10px;
      margin-bottom: 14px;
    }
    .kpi-card {
      border: 1px solid #cbd5e1;
      border-radius: 10px;
      padding: 9px 12px;
      background: #f8fafc;
      break-inside: avoid;
    }
    .kpi-label { font-size: 9.5px; font-weight: 700; text-transform: uppercase; color: #475569; letter-spacing: 0.03em; }
    .kpi-val { font-size: 20px; font-weight: 900; margin: 2px 0; line-height: 1.1; }
    .kpi-sub { font-size: 9.5px; color: #64748b; }
    .sec-block { margin-bottom: 14px; }
    .sec-block h3 {
      font-size: 11px;
      font-weight: 800;
      text-transform: uppercase;
      letter-spacing: 0.04em;
      color: #0c2854;
      margin: 0 0 6px;
      padding-bottom: 3px;
      border-bottom: 1px solid #cbd5e1;
    }
    table { width: 100%; border-collapse: collapse; font-size: 9px; line-height: 1.32; }
    thead { display: table-header-group; }
    tr { break-inside: avoid; page-break-inside: avoid; }
    th {
      background: #f1f5f9;
      color: #1e293b;
      font-weight: 800;
      text-align: left;
      padding: 6px 7px;
      border: 1px solid #cbd5e1;
      font-size: 8.5px;
      text-transform: uppercase;
      letter-spacing: 0.02em;
    }
    td { padding: 5px 7px; border: 1px solid #e2e8f0; vertical-align: top; color: #1e293b; }
    tbody tr:nth-child(even) td { background: #fafbfd; }
    .muted { font-size: 8px; color: #64748b; margin-top: 2px; }
    .muted-id { color: #64748b; font-weight: 700; margin-right: 3px; }
    .obs { font-size: 8.2px; color: #334155; }
    .pill {
      display: inline-block;
      padding: 2px 7px;
      border-radius: 999px;
      font-size: 8px;
      font-weight: 800;
      white-space: nowrap;
      border: 1px solid transparent;
    }
    .pill-ok { background: #ecfdf5; color: #065f46; border-color: #a7f3d0; }
    .pill-warn { background: #fffbeb; color: #92400e; border-color: #fde68a; }
    .pill-err { background: #fff1f2; color: #9f1239; border-color: #fecdd3; }
    .doc-footer {
      margin-top: 12px;
      padding-top: 6px;
      border-top: 1px solid #e2e8f0;
      display: flex;
      justify-content: space-between;
      font-size: 8.5px;
      color: #64748b;
    }
    .page-break { break-before: page; page-break-before: always; }
    @media print {
      body { padding: 0; }
      .no-print { display: none !important; }
    }
  </style>
</head>
<body>
  <div class="no-print">
    <span>Para gerar o arquivo PDF, clique em <strong>Imprimir / Salvar PDF</strong> e selecione o destino <strong>"Salvar como PDF"</strong> (formato A4 paisagem).</span>
    <div>
      <button type="button" class="btn-print" onclick="window.print()">Imprimir / Salvar PDF</button>
      <button type="button" class="btn-close" onclick="window.close()">Fechar</button>
    </div>
  </div>
  <header class="doc-header">
    <div class="brand-left">
      <img src="${logoAurora}" alt="Aurora"/>
      <div>
        <div class="doc-kicker">Plataforma Aurora · Controle de Notas Técnicas</div>
        <div class="doc-title">${escapeHtmlAurora(docTitle)}</div>
        <div class="doc-meta">Gerado em ${escapeHtmlAurora(dataHora)} · Escopo: ${escapeHtmlAurora(escopo === 'temas' ? `${labelStatus} / ${labelEixo}` : escopo === 'eixos' ? '14 Eixos Consolidados' : 'KPIs, 14 Eixos, Temas e Catálogo')}</div>
      </div>
    </div>
    <div class="brands-right">
      <img src="${logoCondepe}" alt="CONDEPE/FIDEM"/>
      <img src="${logoSeplag}" alt="SEPLAG-PE"/>
      <img src="${logoGovPE}" alt="Governo de Pernambuco" style="height:34px"/>
    </div>
  </header>
  ${blocoKPIs}
  ${blocoEixos}
  ${blocoTemas}
  ${blocoCatalogo}
  <footer class="doc-footer">
    <span>Fonte: Plataforma Aurora — Matriz do Seminário PE &amp; Catálogo de Publicações (SEPLAG-PE / CONDEPE-FIDEM)</span>
    <span>Emitido em ${escapeHtmlAurora(dataHora)}</span>
  </footer>
  <script>
    window.addEventListener('load', function() {
      setTimeout(function() { window.print(); }, 250);
    });
  <\/script>
</body>
</html>`;

  const win = window.open('', '_blank', 'width=1200,height=800');
  if (!win) {
    alert('O navegador bloqueou a abertura da janela de impressão/PDF. Permita pop-ups para este site e tente novamente.');
    return;
  }
  win.document.open();
  win.document.write(html);
  win.document.close();
};

window.selecionarCategoriaNT = function(cat) {
  window.NT_CATEGORIA_ATIVA = cat || 'todas';
  const seletor = document.getElementById('nts_categoria_mobile');
  if (seletor) seletor.value = window.NT_CATEGORIA_ATIVA;
  document.querySelectorAll('[data-nt-cat]').forEach(btn => {
    const ativo = btn.getAttribute('data-nt-cat') === window.NT_CATEGORIA_ATIVA;
    btn.setAttribute('aria-pressed', String(ativo));
    btn.className = `btn btn-xs rounded-pill px-3 py-1 font-bold text-xs ${ativo ? 'btn-primary text-white shadow-xs' : 'bg-slate-100 text-slate-700 border border-slate-200 hover:bg-slate-200'}`;
  });
  window.filtrarCatalogoNTs();
};

window.filtrarCatalogoNTs = function() {
  const grid = document.getElementById('nts_cards_grid');
  if (!grid) return;

  const q = normalizarAba(document.getElementById('nts_busca_input')?.value || '');
  const cat = window.NT_CATEGORIA_ATIVA || 'todas';

  const filtradas = (window.NT_CATALOGO || []).filter(nt => {
    if (cat !== 'todas' && nt.categoria !== cat) return false;
    if (!q) return true;
    const texto = normalizarAba([
      nt.codigo,
      nt.titulo,
      nt.categoria,
      nt.preview,
      ...(nt.palavras_chave || [])
    ].join(' '));
    return texto.includes(q);
  });

  if (!filtradas.length) {
    grid.innerHTML = `
      <div class="col-span-full bg-white rounded-3xl border border-slate-200 p-5 text-center text-slate-500">
        <svg class="aurora-icon text-2xl text-slate-300 mb-2" aria-hidden="true"><use href="#icon-nav-busca"></use></svg>
        <div class="text-sm font-bold text-slate-700">Nenhuma Nota Técnica encontrada</div>
        <div class="text-xs mt-1">Tente limpar os filtros ou buscar por outro termo.</div>
      </div>`;
    return;
  }

  const bp = window.basePath || '';
  grid.innerHTML = filtradas.map(nt => {
    const c = NT_CORES_MAP[nt.cor] || NT_CORES_MAP.orange;
    const kws = (nt.palavras_chave || []).slice(0, 4).map(kw =>
      `<span class="badge bg-slate-100 text-slate-600 border border-slate-200 rounded-pill text-[10px] font-semibold px-2 py-0.5">${escapeHtmlAurora(kw)}</span>`
    ).join('');
    const hrefUrl = `${bp}/nts/${encodeURIComponent(nt.arquivo)}`.replace(/\/+/g, '/');
    const arqEsc = String(nt.arquivo).replace(/'/g, "\\'");

    return `
      <div class="bg-white rounded-3xl border border-slate-200 p-5 shadow-sm hover:shadow-lg hover:-translate-y-1 transition-all duration-200 flex flex-col justify-between">
        <div>
          <div class="d-flex align-items-center justify-content-between gap-2 mb-3">
            <div class="w-12 h-12 rounded-2xl ${c.iconBg} ${c.iconText} flex items-center justify-center text-xl flex-shrink-0">
              ${window.auroraIcon(nt.icone || 'icon-nav-notas-tecnicas')}
            </div>
            <span class="badge bg-slate-900 text-white rounded-pill text-[10px] font-black px-2.5 py-1 tracking-wider">${escapeHtmlAurora(nt.codigo || 'NT')}</span>
          </div>
          <div class="d-flex flex-wrap align-items-center gap-1.5 mb-2">
            <span class="badge ${c.badgeBg} ${c.badgeText} border ${c.badgeBorder} rounded-pill text-[10px] font-bold uppercase px-2.5 py-1">${escapeHtmlAurora(nt.categoria || 'Nota Técnica')}</span>
            ${nt.eixo_matriz ? `<span class="badge bg-slate-100 text-slate-700 border border-slate-200 rounded-pill text-[10px] font-bold px-2 py-1">${escapeHtmlAurora(nt.eixo_matriz)}</span>` : ''}
          </div>
          <h4 class="font-black text-slate-800 text-base mb-2 leading-snug">${escapeHtmlAurora(nt.titulo)}</h4>
          <p class="text-slate-600 text-xs leading-relaxed mb-3">${escapeHtmlAurora(nt.preview || '')}</p>
          <div class="d-flex flex-wrap gap-1 mb-3">${kws}</div>
          ${(nt.responsavel || nt.observacoes) ? `
            <div class="bg-slate-50 border border-slate-100 rounded-xl px-2.5 py-2 mb-3 text-[11px] text-slate-600 space-y-1">
              ${nt.responsavel ? `<div><strong class="text-slate-700">Responsável:</strong> ${escapeHtmlAurora(nt.responsavel)}</div>` : ''}
              ${nt.observacoes ? `<div><strong class="text-slate-700">Obs.:</strong> ${escapeHtmlAurora(nt.observacoes)}</div>` : ''}
            </div>` : ''}
        </div>
        <div class="d-flex align-items-center gap-2 pt-2 border-t border-slate-100">
          <button type="button" class="btn btn-primary rounded-xl font-bold text-xs py-2 px-3 flex-grow-1 d-flex align-items-center justify-content-center gap-2 shadow-sm" onclick="window.trocarNT('${arqEsc}')">
            <svg class="aurora-icon" aria-hidden="true"><use href="#icon-acao-metodologia-calculo"></use></svg>
            <span>Ler Nota Técnica</span>
          </button>
          <a href="${hrefUrl}" target="_blank" rel="noopener noreferrer" class="btn btn-outline-secondary rounded-xl font-bold text-xs py-2 px-3 d-inline-flex align-items-center justify-content-center" aria-label="Abrir ${escapeHtmlAurora(nt.titulo)} em nova aba" title="Abrir em nova aba">
            <svg class="aurora-icon" aria-hidden="true"><use href="#icon-nav-link-externo"></use></svg>
          </a>
        </div>
      </div>`;
  }).join('');
};

window.voltarCatalogoNTs = function() {
  if (document.fullscreenElement || document.getElementById('nts_viewer_container')?.dataset.fullscreenFallback === '1') {
    window.alternarTelaCheiaNT(false);
  }
  const catView = document.getElementById('nts_catalogo_view');
  const viewerView = document.getElementById('nts_viewer_view');
  if (viewerView) viewerView.classList.add('d-none');
  if (catView) catView.classList.remove('d-none');
};

function atualizarEstadoTelaCheiaNT(ativo) {
  const container = document.getElementById('nts_viewer_container');
  const btnToolbar = document.getElementById('btn_tela_cheia_nt');
  const btnSair = document.getElementById('btn_sair_tela_cheia_nt');
  if (container) {
    container.style.height = ativo ? '100vh' : 'calc(100vh - 220px)';
    if (ativo && container.dataset.fullscreenFallback === '1') {
      container.style.position = 'fixed';
      container.style.inset = '0';
      container.style.width = '100vw';
      container.style.zIndex = '9999';
      container.classList.remove('rounded-3xl');
    } else {
      container.style.position = '';
      container.style.inset = '';
      container.style.width = '';
      container.style.zIndex = '';
      container.classList.add('rounded-3xl');
    }
  }
  if (btnSair) btnSair.classList.toggle('d-none', !ativo);
  if (btnToolbar) {
    btnToolbar.innerHTML = ativo
      ? '<svg class="aurora-icon" aria-hidden="true"><use href="#icon-acao-recolher-tela"></use></svg><span>Sair da Tela Cheia</span>'
      : '<svg class="aurora-icon" aria-hidden="true"><use href="#icon-acao-expandir-tela"></use></svg><span>Tela Cheia</span>';
  }
}

document.addEventListener('fullscreenchange', () => {
  const container = document.getElementById('nts_viewer_container');
  if (!container) return;
  const ativo = document.fullscreenElement === container;
  if (!ativo) delete container.dataset.fullscreenFallback;
  atualizarEstadoTelaCheiaNT(ativo);
});

window.alternarTelaCheiaNT = function(forcarEstado) {
  const container = document.getElementById('nts_viewer_container');
  if (!container) return;

  const emTelaCheia = document.fullscreenElement === container || container.dataset.fullscreenFallback === '1';
  const ativar = typeof forcarEstado === 'boolean' ? forcarEstado : !emTelaCheia;

  if (ativar) {
    const reqFs = container.requestFullscreen || container.webkitRequestFullscreen || container.msRequestFullscreen;
    if (typeof reqFs === 'function') {
      try {
        const res = reqFs.call(container);
        if (res && typeof res.catch === 'function') {
          res.catch(() => {
            container.dataset.fullscreenFallback = '1';
            atualizarEstadoTelaCheiaNT(true);
          });
        }
        return;
      } catch (_) {
        // fallback CSS abaixo
      }
    }
    container.dataset.fullscreenFallback = '1';
    atualizarEstadoTelaCheiaNT(true);
  } else {
    delete container.dataset.fullscreenFallback;
    if (document.fullscreenElement) {
      const exitFs = document.exitFullscreen || document.webkitExitFullscreen || document.msExitFullscreen;
      if (typeof exitFs === 'function') {
        try { exitFs.call(document); } catch (_) {}
      }
    }
    atualizarEstadoTelaCheiaNT(false);
  }
};

window.trocarNT = function(nomeArquivo) {
  if (!nomeArquivo) return;
  const bp = window.basePath || '';
  const caminho = `${bp}/nts/${encodeURIComponent(nomeArquivo)}`.replace(/\/+/g, '/');
  const catView = document.getElementById('nts_catalogo_view');
  const viewerView = document.getElementById('nts_viewer_view');
  const iframe = document.getElementById('iframe_nt_viewer');
  const spinner = document.getElementById('nt_iframe_spinner');
  const btnNovaAba = document.getElementById('btn_abrir_nt_nova_aba');
  const selectNT = document.getElementById('select_nt_ativa');
  const statusIndicador = document.getElementById('nt_status_indicador');

  if (catView) catView.classList.add('d-none');
  if (viewerView) viewerView.classList.remove('d-none');

  if (iframe) {
    if (spinner) spinner.classList.remove('d-none');
    iframe.onload = function() {
      if (spinner) spinner.classList.add('d-none');
    };
    iframe.src = caminho;
  }
  if (btnNovaAba) {
    btnNovaAba.href = caminho;
  }
  if (selectNT && selectNT.value !== nomeArquivo) {
    selectNT.value = nomeArquivo;
  }
  if (statusIndicador) {
    const titulo = window.NT_TITULOS[nomeArquivo] || nomeArquivo;
    statusIndicador.textContent = titulo;
    if (iframe) iframe.title = titulo;
  }
};

window.recarregarIframeNT = function() {
  const iframe = document.getElementById('iframe_nt_viewer');
  const spinner = document.getElementById('nt_iframe_spinner');
  if (iframe) {
    if (spinner) spinner.classList.remove('d-none');
    iframe.onload = function() {
      if (spinner) spinner.classList.add('d-none');
    };
    const srcAtual = iframe.src;
    iframe.src = '';
    setTimeout(() => { iframe.src = srcAtual; }, 50);
  }
};

/* ==========================================================================
   MÓDULO: EQUIPE AURORA (ABA SOBRE DINÂMICA)
   ========================================================================== */
window.carregarEquipeSobre = async function() {
  const grid = document.getElementById('sobre_equipe_grid');
  if (!grid || grid.dataset.loaded === '1') return;

  const bp = window.basePath || '';
  let equipe = [];
  try {
    let res = await window.fetchSeguro(`${bp}/api/sobre/equipe`.replace(/\/+/g, '/'));
    if (!res || !res.ok) res = await window.fetchSeguro(`${bp}/sobre/equipe`.replace(/\/+/g, '/'));
    if (res && res.ok) {
      const json = await res.json();
      equipe = Array.isArray(json.equipe) ? json.equipe : [];
    }
  } catch (e) {
    console.warn('[Sobre] Erro ao carregar equipe:', e);
  }

  if (!equipe.length) {
    grid.innerHTML = `<div class="col-span-full text-center py-5 text-slate-500 text-sm">Nenhum integrante cadastrado no arquivo de equipe.</div>`;
    return;
  }

  grid.dataset.loaded = '1';
  grid.innerHTML = equipe.map(m => {
    const corVar = m.cor_borda === 'amarelo' ? 'var(--amarelo)' : 'var(--azul-claro)';
    const fotoPath = String(m.foto || 'fotos/user_default.png').startsWith('images/') ? m.foto : `images/${m.foto}`;
    return `
      <div class="bg-white rounded-2xl border border-slate-100 shadow-sm p-6 flex flex-col items-center text-center hover:-translate-y-1 hover:shadow-md transition-all duration-200 h-full" style="border-bottom: 4px solid ${corVar} !important;">
        <div class="relative mb-4">
          <img src="${escapeHtmlAurora(fotoPath)}" onerror="this.src='images/fotos/user_default.png'" class="w-24 h-24 rounded-full object-cover border-4 border-slate-50 shadow-sm" alt="${escapeHtmlAurora(m.nome)}"/>
          <span class="absolute bottom-1 right-1 w-4 h-4 rounded-full border-2 border-white" style="background-color: ${corVar};"></span>
        </div>
        <h3 class="font-bold text-slate-800 text-lg mb-1">${escapeHtmlAurora(m.nome)}</h3>
        <p class="text-slate-500 text-xs font-medium leading-relaxed mb-4 flex-grow">${escapeHtmlAurora(m.cargo)}</p>
        ${m.email ? `<a href="mailto:${escapeHtmlAurora(m.email)}" class="inline-flex items-center gap-1.5 text-xs font-semibold text-slate-700 bg-slate-100 hover:bg-slate-800 hover:text-white px-3.5 py-1.5 rounded-full border border-slate-200 transition-colors duration-200 mt-auto">
          <svg class="aurora-icon text-blue-500" aria-hidden="true"><use href="#icon-acao-contato-email"></use></svg>
          ${escapeHtmlAurora(m.email)}
        </a>` : ''}
      </div>`;
  }).join('');
};

/* ==========================================================================
   ABA METADADOS (DICIONÁRIO DE INDICADORES)
   ========================================================================== */
window.dtMetadados = window.dtMetadados || null;

window.renderizarAbaMetadados = async function () {
  if (!window.dadosMetadados || !Array.isArray(window.dadosMetadados) || window.dadosMetadados.length === 0) {
    try {
      const resMeta = await window.fetchSeguro(`${window.basePath || ''}/api/ficha/metadados`.replace(/\/+/g, '/'));
      if (resMeta && resMeta.ok) {
        const j = await resMeta.json();
        window.dadosMetadados = j.indicadores_dicionario || (Array.isArray(j) ? j : []);
      }
    } catch (e) {
      console.warn("Erro ao buscar metadados para a aba:", e);
    }
  }
  if (!window.dadosMetadados || !Array.isArray(window.dadosMetadados)) {
    window.dadosMetadados = [];
  }

  if (document.getElementById('metadados_contador_badge')) {
    document.getElementById('metadados_contador_badge').innerText = `${window.dadosMetadados.length} Indicadores Cadastrados`;
  }

  if ($.fn.DataTable.isDataTable('#tabela_metadados') && dtMetadados) {
    dtMetadados.clear().rows.add(window.dadosMetadados).draw(false);
  } else {
    const tabela = document.getElementById('tabela_metadados');
    tabela.addEventListener('click', event => {
      const botao = event.target.closest('button[data-indicador]');
      if (!botao) return;
      botao.focus({ preventScroll: true });
      window.abrirModalMetadado(botao.dataset.indicador);
    });

    dtMetadados = $(tabela).DataTable({
      data: window.dadosMetadados,
      language: { url: "https://cdn.datatables.net/plug-ins/1.13.6/i18n/pt-BR.json" },
      pageLength: 15,
      lengthMenu: [10, 15, 25, 50, 100],
      dom: "<'metadados-filtros'lf><'table-responsive metadados-scroll't><'metadados-rodape'ip>",
      autoWidth: false,
      order: [[1, 'asc'], [0, 'asc']],
      initComplete: function () {
        const area = tabela.closest('.metadados-scroll');
        const dica = document.getElementById('metadados_dica');
        const filtros = tabela.closest('.dataTables_wrapper').querySelector('.metadados-filtros');
        const busca = filtros.querySelector('input[type="search"]');
        busca.placeholder = 'Buscar indicador';
        busca.setAttribute('aria-label', 'Buscar no dicionário de indicadores');
        filtros.querySelector('select').setAttribute('aria-label', 'Indicadores por página');
        area.setAttribute('role', 'region');
        area.setAttribute('aria-label', 'Indicadores e referências');
        area.setAttribute('aria-describedby', dica.id);
        area.before(dica);
        const ajustarRolagem = () => {
          const rolavel = area.scrollWidth > area.clientWidth + 1;
          dica.hidden = !rolavel;
          area.tabIndex = rolavel ? 0 : -1;
        };
        const observer = new ResizeObserver(ajustarRolagem);
        observer.observe(area);
        observer.observe(tabela);
        ajustarRolagem();
        $(tabela).one('destroy.dt', () => observer.disconnect());
      },
      columns: [
        {
          title: "Indicador",
          data: "nm_indicador",
          className: "align-middle",
          defaultContent: "-",
          render: (nome, tipo, item) => {
            if (tipo !== 'display') return nome || '';
            const codigo = item.cd_indicador || nome || '';
            return `<button type="button" data-indicador="${escapeHtmlAurora(codigo)}" aria-haspopup="dialog" aria-controls="modalMetadado" class="metadados-indicador">
              ${escapeHtmlAurora(nome || codigo)} <svg class="aurora-icon" aria-hidden="true"><use href="#icon-status-informacao"></use></svg>
            </button>`;
          }
        },
        {
          title: "Subdimensão",
          data: "subdimensao",
          className: "align-middle",
          defaultContent: "-",
          render: d => `<span class="badge rounded-pill bg-slate-100 text-slate-700 font-bold px-2.5 py-1 text-xs border border-slate-200">${escapeHtmlAurora(d || '-')}</span>`
        },
        {
          title: "Sigla",
          data: "cd_indicador",
          className: "align-middle",
          defaultContent: "-",
          render: d => `<span class="badge rounded-md bg-orange-50 text-[#c2410c] border border-orange-200 font-mono text-xs px-2 py-0.5">${d || '-'}</span>`
        },
        {
          title: "Natureza",
          data: "natureza",
          className: "align-middle",
          defaultContent: "-",
          render: d => {
            const norm = String(d || '').toLowerCase();
            let bg = 'bg-slate-100 text-slate-700 border-slate-200';
            if (norm.includes('percentual') || norm.includes('taxa')) bg = 'bg-blue-50 text-blue-700 border-blue-200';
            else if (norm.includes('moeda') || norm.includes('brl') || norm.includes('usd')) bg = 'bg-emerald-50 text-emerald-700 border-emerald-200';
            else if (norm.includes('indice')) bg = 'bg-purple-50 text-purple-700 border-purple-200';
            else if (norm.includes('absoluto')) bg = 'bg-amber-50 text-amber-700 border-amber-200';
            return `<span class="badge rounded-pill ${bg} border px-2.5 py-1 text-xs font-semibold">${d || '-'}</span>`;
          }
        },
        {
          title: "Fonte",
          data: "fonte",
          className: "align-middle text-xs",
          defaultContent: "-",
          render: (d, t, r) => {
            const txt = d || '-';
            if (r.hiperlink) {
              return `<a href="${r.hiperlink}" target="_blank" rel="noopener noreferrer" class="text-blue-600 hover:underline font-semibold" title="Abrir fonte oficial">${txt} <svg class="aurora-icon text-[10px] ms-0.5" aria-hidden="true"><use href="#icon-nav-link-externo"></use></svg></a>`;
            }
            return `<span class="text-slate-600 font-medium">${txt}</span>`;
          }
        },
        {
          title: "Limiar / Corte",
          data: "referencia_analise.limiar_corte",
          className: "align-middle text-sm",
          defaultContent: "-",
          render: d => `<span class="text-xs text-slate-600 font-medium">${d == null || String(d).trim() === '' ? '<em>Não especificado</em>' : escapeHtmlAurora(String(d))}</span>`
        }
      ]
    });
  }
};
