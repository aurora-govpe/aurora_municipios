// www/js/gastos_estaduais.js

(function () {
  const ESTADO_GASTOS = {
    ano: 0,
    modalidade: '',
    sg_ugc: '',
    fonte: '',
    metricaSerie: 'subacoes', // 'subacoes' | 'valor'
    periodoSerie: 'anual',    // 'anual' | 'mensal'
    resumoAtual: null,
    chartSerie: null,
    chartsExtra: {},
    mapaGastos: null,
    scrollspyAtivo: false,
    carregando: false
  };

  window.ESTADO_GASTOS_ESTADUAIS = ESTADO_GASTOS;

  const MOD_META = {
    '40': { label: 'Transf. a Municípios', badge: 'MOD 40', icon: 'fas fa-landmark', cor: '#4f46e5', bg: '#eef2ff' },
    '41': { label: 'Transf. Municípios (Fundo a Fundo)', badge: 'MOD 41', icon: 'fas fa-building-columns', cor: '#0d9488', bg: '#f0fdfa' },
    '50': { label: 'Inst. Privadas s/ Fins Lucr.', badge: 'MOD 50', icon: 'fas fa-hand-holding-heart', cor: '#d97706', bg: '#fffbeb' },
    '70': { label: 'Consórcios Públicos', badge: 'MOD 70', icon: 'fas fa-handshake', cor: '#7c3aed', bg: '#f5f3ff' },
    '90': { label: 'Aplicações Diretas', badge: 'MOD 90', icon: 'fas fa-diagram-project', cor: '#ff5a26', bg: '#fff7ed' }
  };

  function esc(str) {
    return String(str == null ? '' : str)
      .replace(/&/g, '&amp;')
      .replace(/</g, '&lt;')
      .replace(/>/g, '&gt;')
      .replace(/"/g, '&quot;')
      .replace(/'/g, '&#39;');
  }

  function fmtInt(n) {
    const v = Number(n || 0);
    return Math.round(v).toLocaleString('pt-BR');
  }

  function fmtPct(n, dec = 2) {
    const v = Number(n || 0);
    return v.toLocaleString('pt-BR', { minimumFractionDigits: dec, maximumFractionDigits: dec }) + '%';
  }

  function fmtMoeda(n) {
    const v = Number(n || 0);
    return v.toLocaleString('pt-BR', { style: 'currency', currency: 'BRL', minimumFractionDigits: 2, maximumFractionDigits: 2 });
  }

  function fmtMoedaCompacta(n) {
    const v = Number(n || 0);
    const abs = Math.abs(v);
    if (abs >= 1e9) return 'R$ ' + (v / 1e9).toLocaleString('pt-BR', { minimumFractionDigits: 2, maximumFractionDigits: 2 }) + ' bi';
    if (abs >= 1e6) return 'R$ ' + (v / 1e6).toLocaleString('pt-BR', { minimumFractionDigits: 2, maximumFractionDigits: 2 }) + ' mi';
    if (abs >= 1e3) return 'R$ ' + (v / 1e3).toLocaleString('pt-BR', { minimumFractionDigits: 1, maximumFractionDigits: 1 }) + ' mil';
    return 'R$ ' + v.toLocaleString('pt-BR', { minimumFractionDigits: 0, maximumFractionDigits: 0 });
  }

  async function apiGastos(rota, options = {}) {
    const bp = window.basePath || '';
    const urls = [
      `${bp}/api/gastos-estaduais/${rota}`.replace(/\/+/g, '/'),
      `${bp}/gastos-estaduais/${rota}`.replace(/\/+/g, '/')
    ];
    for (const u of urls) {
      try {
        const res = await window.fetchSeguro(u, options);
        if (res && res.ok) return await res.json();
      } catch (e) {
        console.warn('[Gastos Estaduais] Falha em', u, e);
      }
    }
    throw new Error(`Não foi possível consultar /gastos-estaduais/${rota}`);
  }

  function atualizarRecorteSticky() {
    const el = document.getElementById('gastos_sticky_recorte');
    const capaEl = document.getElementById('capa_gastos_exercicio');
    const btnLimpar = document.getElementById('gastos_btn_limpar');

    const partes = [`EXERCÍCIO ${ESTADO_GASTOS.ano || '-'}`];
    if (ESTADO_GASTOS.modalidade) {
      partes.push(`MOD. ${ESTADO_GASTOS.modalidade}`);
    } else {
      partes.push('TODAS AS MODALIDADES');
    }
    if (ESTADO_GASTOS.sg_ugc) partes.push(`UG: ${ESTADO_GASTOS.sg_ugc}`);
    if (ESTADO_GASTOS.fonte) partes.push(`FONTE: ${ESTADO_GASTOS.fonte}`);

    if (el) el.innerHTML = partes.map(esc).join(' &middot; ');
    if (capaEl) capaEl.textContent = `EXERCÍCIO ${ESTADO_GASTOS.ano || '-'}`;

    if (btnLimpar) {
      const temFiltroSecundario = Boolean(ESTADO_GASTOS.modalidade || ESTADO_GASTOS.sg_ugc || ESTADO_GASTOS.fonte);
      btnLimpar.classList.toggle('d-none', !temFiltroSecundario);
    }
  }

  function iniciarScrollspyGastos() {
    if (ESTADO_GASTOS.scrollspyAtivo) return;
    ESTADO_GASTOS.scrollspyAtivo = true;
    const container = document.querySelector('.aurora-content-area');
    if (!container) return;

    const ids = [
      'sec_gastos_panorama',
      'sec_gastos_fontes',
      'sec_gastos_serie',
      'sec_gastos_mapa',
      'sec_gastos_sede_credor',
      'sec_gastos_tabela'
    ];

    container.addEventListener('scroll', function () {
      const pane = document.getElementById('aba_gastos_estaduais');
      if (!pane || !pane.classList.contains('active')) return;
      const topRef = container.getBoundingClientRect().top + 110;
      let ativa = ids[0];
      for (const id of ids) {
        const sec = document.getElementById(id);
        if (sec && sec.getBoundingClientRect().top <= topRef) {
          ativa = id;
        }
      }
      document.querySelectorAll('.gastos-spy-btn').forEach(btn => {
        const isOn = btn.getAttribute('data-gastos-spy') === ativa;
        btn.classList.toggle('border-[#ff5a26]', isOn);
        btn.classList.toggle('text-[#c2410c]', isOn);
        btn.classList.toggle('border-transparent', !isOn);
        btn.classList.toggle('text-slate-600', !isOn);
      });
    }, { passive: true });
  }

  window.rolarParaSecaoGastos = function (id) {
    const container = document.querySelector('.aurora-content-area');
    const el = document.getElementById(id);
    if (!container || !el) return;
    const offset = el.getBoundingClientRect().top - container.getBoundingClientRect().top + container.scrollTop - 64;
    container.scrollTo({ top: Math.max(0, offset), behavior: 'smooth' });
  };

  window.limparFiltrosGastosEstaduais = function () {
    ESTADO_GASTOS.modalidade = '';
    ESTADO_GASTOS.sg_ugc = '';
    ESTADO_GASTOS.fonte = '';
    const selMod = document.getElementById('gastos_f_modalidade');
    const selUG = document.getElementById('gastos_f_ug');
    const selFonte = document.getElementById('gastos_f_fonte');
    if (selMod) selMod.value = '';
    if (selUG) selUG.value = '';
    if (selFonte) selFonte.value = '';
    window.carregarDadosGastosEstaduais();
  };

  window.filtrarPorModalidadeGastos = function (cod) {
    const novo = ESTADO_GASTOS.modalidade === cod ? '' : cod;
    ESTADO_GASTOS.modalidade = novo;
    const selMod = document.getElementById('gastos_f_modalidade');
    if (selMod) selMod.value = novo;
    window.carregarDadosGastosEstaduais();
  };

  function renderizarBentoGastos(data) {
    const cont = document.getElementById('gastos_bento_container');
    if (!cont) return;
    const kpis = data.kpis || {};
    const transf = kpis.consolidado_transf || {};
    const mods = data.modalidades || [];
    const topMod = [...mods].sort((a, b) => (b.valor_liquidado || 0) - (a.valor_liquidado || 0))[0];
    const emendas = data.emendas || {};

    const modLabel = ESTADO_GASTOS.modalidade
      ? `Modalidade ${ESTADO_GASTOS.modalidade} (${(MOD_META[ESTADO_GASTOS.modalidade] || {}).label || ''})`
      : 'todas as modalidades (40, 41, 50, 70 e 90)';

    cont.innerHTML = `
      <div class="grid grid-cols-1 lg:grid-cols-12 gap-5">
        <div class="lg:col-span-8 aurora-bento-narrative d-flex flex-column justify-content-center">
          <div class="d-flex align-items-center gap-2 mb-2.5">
            <span class="w-2 h-2 rounded-full bg-[#ff5a26]"></span>
            <span class="text-[11px] font-black uppercase tracking-wider text-[#c2410c]">Panorama Geral &middot; Exercício ${esc(ESTADO_GASTOS.ano)}</span>
          </div>
          <p class="text-sm md:text-base text-slate-700 leading-relaxed mb-0 max-w-3xl text-start">
            No exercício de <strong>${esc(ESTADO_GASTOS.ano)}</strong>, considerando ${esc(modLabel)}, o Estado liquidou <strong>${esc(fmtMoedaCompacta(kpis.valor_total))}</strong> (${esc(fmtMoeda(kpis.valor_total))}) distribuídos em <strong>${esc(fmtInt(kpis.qtd_subacoes))} subações</strong> distintas e <strong>${esc(fmtInt(kpis.qtd_credores))} credores</strong>. As transferências e parcerias (modalidades 40, 41, 50 e 70) somam <strong>${esc(fmtMoedaCompacta(transf.valor_liquidado))}</strong> (${esc(fmtPct(transf.pct_valor))}), enquanto a maior participação financeira está na <strong>${esc(topMod ? 'Mod. ' + topMod.codigo + ' (' + topMod.nome + ')' : '-')}</strong>${emendas.pct_subacoes ? `, com emendas parlamentares presentes em <strong>${esc(fmtPct(emendas.pct_subacoes))}</strong> das subações de transferência` : ''}.
          </p>
        </div>
        <div class="lg:col-span-4 aurora-bento-highlights d-flex flex-column justify-content-center">
          <div class="text-[11px] font-black uppercase tracking-wider text-slate-600 mb-3">Destaques do Exercício</div>
          <div class="grid grid-cols-2 gap-4">
            <div>
              <div class="text-[11px] font-semibold text-slate-600">Ano de Referência</div>
              <div class="text-lg font-black text-[#c2410c] mt-0.5">${esc(ESTADO_GASTOS.ano)}</div>
            </div>
            <div>
              <div class="text-[11px] font-semibold text-slate-600">Total Liquidado</div>
              <div class="text-sm font-black text-slate-900 mt-0.5" title="${esc(fmtMoeda(kpis.valor_total))}">${esc(fmtMoedaCompacta(kpis.valor_total))}</div>
            </div>
            <div>
              <div class="text-[11px] font-semibold text-slate-600">Subações Únicas</div>
              <div class="text-sm font-black text-slate-900 mt-0.5">${esc(fmtInt(kpis.qtd_subacoes))}</div>
            </div>
            <div>
              <div class="text-[11px] font-semibold text-slate-600">Municípios Alcançados</div>
              <div class="text-sm font-black text-slate-900 mt-0.5">${esc(fmtInt(kpis.qtd_municipios))} entes</div>
            </div>
          </div>
        </div>
      </div>`;
  }

  function renderizarKPIsGastos(data) {
    const cont = document.getElementById('gastos_kpis_container');
    if (!cont) return;
    const k = data.kpis || {};

    const formatVar = (pct) => {
      const v = Number(pct || 0);
      if (v > 0) return { txt: `+${fmtPct(v, 1)}`, cor: '#16a34a', badge: '↑ Crescimento' };
      if (v < 0) return { txt: `${fmtPct(v, 1)}`, cor: '#dc2626', badge: '↓ Redução' };
      return { txt: '0,0%', cor: '#64748b', badge: '↔ Estável' };
    };

    const vVal = formatVar(k.var_valor_pct);
    const vSub = formatVar(k.var_subacoes_pct);

    const cards = [
      {
        titulo: 'Valor Total Liquidado',
        icon: 'fas fa-sack-dollar',
        cor: '#ff5a26',
        valor: fmtMoedaCompacta(k.valor_total),
        titleValor: fmtMoeda(k.valor_total),
        subtitulo: 'Liquidações no recorte ativo',
        antLabel: `Ant. (${(ESTADO_GASTOS.ano || 1) - 1}):`,
        antVal: fmtMoedaCompacta(k.valor_anterior),
        varTxt: vVal.txt,
        varCor: vVal.cor,
        badge1: `PE · ${ESTADO_GASTOS.ano}`,
        badge2: vVal.badge,
        alvo: 'sec_gastos_serie'
      },
      {
        titulo: 'Total de Subações',
        icon: 'fas fa-layer-group',
        cor: '#4f46e5',
        valor: fmtInt(k.qtd_subacoes),
        titleValor: `${fmtInt(k.qtd_subacoes)} subações distintas`,
        subtitulo: 'Chaves únicas de convênio/subação',
        antLabel: `Ant. (${(ESTADO_GASTOS.ano || 1) - 1}):`,
        antVal: fmtInt(k.subacoes_anterior),
        varTxt: vSub.txt,
        varCor: vSub.cor,
        badge1: 'Sem duplicação N:N',
        badge2: vSub.badge,
        alvo: 'sec_gastos_panorama'
      },
      {
        titulo: 'Credores Atendidos',
        icon: 'fas fa-building',
        cor: '#0d9488',
        valor: fmtInt(k.qtd_credores),
        titleValor: `${fmtInt(k.qtd_credores)} credores únicos`,
        subtitulo: 'CNPJ / CPF liquidados no recorte',
        antLabel: 'Base:',
        antVal: 'e-Fisco + RFB',
        varTxt: '',
        varCor: '#64748b',
        badge1: '100% dos credores',
        badge2: 'PE & Fora de PE',
        alvo: 'sec_gastos_sede_credor'
      },
      {
        titulo: 'Municípios Beneficiados',
        icon: 'fas fa-city',
        cor: '#d97706',
        valor: fmtInt(k.qtd_municipios),
        titleValor: `${fmtInt(k.qtd_municipios)} municípios`,
        subtitulo: 'Prefeituras, Fundos e Autarquias',
        antLabel: 'Critério:',
        antVal: 'is_credor_municipal',
        varTxt: '',
        varCor: '#64748b',
        badge1: 'Mapa Coroplético',
        badge2: 'IBGE Municipal',
        alvo: 'sec_gastos_mapa'
      }
    ];

    cont.innerHTML = cards.map(c => `
      <div class="aurora-kpi-card kpi-compact h-100">
        <div class="aurora-kpi-header">
          <span class="text-slate-600 flex-1 pe-2">${esc(c.titulo)}</span>
          <div class="aurora-kpi-icon" style="background-color: ${c.cor}18 !important; color: ${c.cor} !important;">
            <i class="${c.icon}" aria-hidden="true"></i>
          </div>
        </div>
        <div class="aurora-kpi-body">
          <span class="aurora-kpi-number" title="${esc(c.titleValor)}">${esc(c.valor)}</span>
          <span class="aurora-kpi-subtitle text-truncate w-100">${esc(c.subtitulo)}</span>
        </div>
        <div class="aurora-kpi-footer">
          <div class="d-flex align-items-baseline gap-1.5 flex-wrap" style="min-width: 0; flex: 1;">
            <span class="text-slate-400" style="font-size: 0.68rem;">${esc(c.antLabel)}</span>
            <span class="fw-bold text-slate-700" style="font-size: 0.78rem;">${esc(c.antVal)}</span>
            ${c.varTxt ? `<span class="fw-bold" style="font-size: 0.74rem; color: ${c.varCor};">${esc(c.varTxt)}</span>` : ''}
          </div>
        </div>
        <div class="aurora-kpi-actions">
          <div class="d-flex align-items-center gap-1.5 flex-wrap">
            <span class="badge bg-slate-100 text-slate-700 rounded-pill text-[10px] font-bold px-2 py-1">${esc(c.badge1)}</span>
            <span class="badge bg-orange-50 text-[#c2410c] rounded-pill text-[10px] font-bold px-2 py-1">${esc(c.badge2)}</span>
          </div>
          <div class="d-flex align-items-center gap-1 flex-shrink-0 d-print-none">
            <button type="button" class="aurora-kpi-action-btn" onclick="window.rolarParaSecaoGastos('${c.alvo}')" title="Ir para seção correspondente">
              <i class="fas fa-arrow-right" style="color: #0c2854;" aria-hidden="true"></i>
            </button>
          </div>
        </div>
      </div>
    `).join('');
  }

  function renderizarModalidadesCombo(data) {
    const cont = document.getElementById('gastos_modalidades_container');
    if (!cont) return;
    const mods = data.modalidades || [];
    const transf = (data.kpis || {}).consolidado_transf || {};

    const cardsHtml = mods.map(m => {
      const meta = MOD_META[m.codigo] || { label: m.nome, badge: `MOD ${m.codigo}`, icon: 'fas fa-circle', cor: '#ff5a26', bg: '#fff7ed' };
      const ativo = ESTADO_GASTOS.modalidade === m.codigo;
      const borderStyle = ativo ? 'border-color: #ff5a26 !important; box-shadow: 0 0 0 2px rgba(255,90,38,0.2) !important;' : '';

      return `
        <div class="aurora-combo-card cursor-pointer" style="${borderStyle}" onclick="window.filtrarPorModalidadeGastos('${esc(m.codigo)}')" title="Clique para filtrar pela Modalidade ${esc(m.codigo)}">
          <div>
            <div class="d-flex justify-content-between align-items-center gap-2 mb-2">
              <span class="badge rounded-pill text-[10px] font-black px-2.5 py-1 uppercase" style="background: ${meta.bg}; color: ${meta.cor};">${esc(meta.badge)}</span>
              <div class="d-flex align-items-center gap-1.5">
                <span class="text-xs font-black" style="color: ${meta.cor};">${esc(fmtPct(m.pct_valor))}</span>
                <div class="w-7 h-7 rounded-lg d-flex align-items-center justify-content-center" style="background: ${meta.bg}; color: ${meta.cor};">
                  <i class="${meta.icon} text-xs" aria-hidden="true"></i>
                </div>
              </div>
            </div>
            <h4 class="font-black text-slate-900 text-sm mb-2">${esc(meta.label)}</h4>
            <div class="w-full bg-slate-100 rounded-full h-1.5 mb-3 overflow-hidden">
              <div class="h-1.5 rounded-full transition-all" style="width: ${Math.min(100, Math.max(0, Number(m.pct_valor || 0)))}%; background-color: ${meta.cor};"></div>
            </div>
          </div>
          <div class="grid grid-cols-2 gap-2">
            <div class="aurora-combo-subkpi">
              <span class="aurora-combo-subkpi-label">Subações</span>
              <span class="aurora-combo-subkpi-value">${esc(fmtInt(m.qtd_subacoes))}</span>
            </div>
            <div class="aurora-combo-subkpi">
              <span class="aurora-combo-subkpi-label">Liquidado</span>
              <span class="aurora-combo-subkpi-value" title="${esc(fmtMoeda(m.valor_liquidado))}">${esc(fmtMoedaCompacta(m.valor_liquidado))}</span>
            </div>
            <div class="aurora-combo-subkpi">
              <span class="aurora-combo-subkpi-label">Credores</span>
              <span class="aurora-combo-subkpi-value">${esc(fmtInt(m.qtd_credores))}</span>
            </div>
            <div class="aurora-combo-subkpi">
              <span class="aurora-combo-subkpi-label">Ticket Médio</span>
              <span class="aurora-combo-subkpi-value">${esc(fmtMoedaCompacta(m.ticket_medio))}</span>
            </div>
          </div>
        </div>
      `;
    });

    // 6º card para fechar simetricamente o grid 3x2 (Transferências 40+41+50+70)
    const pctTransf = Number(transf.pct_valor || 0);
    const cardConsolidado = `
      <div class="aurora-combo-card" style="background: linear-gradient(180deg, #fffaf5 0%, #ffffff 100%); border-color: #fed7aa;">
        <div>
          <div class="d-flex justify-content-between align-items-center gap-2 mb-2">
            <span class="badge rounded-pill text-[10px] font-black px-2.5 py-1 uppercase bg-orange-100 text-[#c2410c]">TRANSFERÊNCIAS</span>
            <span class="text-xs font-black text-[#c2410c]">${esc(fmtPct(pctTransf))}</span>
          </div>
          <h4 class="font-black text-slate-900 text-sm mb-2">Consolidado 40 + 41 + 50 + 70</h4>
          <div class="w-full bg-orange-100 rounded-full h-1.5 mb-3 overflow-hidden">
            <div class="h-1.5 rounded-full bg-[#ff5a26]" style="width: ${Math.min(100, Math.max(0, pctTransf))}%;"></div>
          </div>
        </div>
        <div class="grid grid-cols-2 gap-2">
          <div class="aurora-combo-subkpi">
            <span class="aurora-combo-subkpi-label">Subações (soma)</span>
            <span class="aurora-combo-subkpi-value">${esc(fmtInt(transf.qtd_subacoes))}</span>
          </div>
          <div class="aurora-combo-subkpi">
            <span class="aurora-combo-subkpi-label">Total Liquidado</span>
            <span class="aurora-combo-subkpi-value" title="${esc(fmtMoeda(transf.valor_liquidado))}">${esc(fmtMoedaCompacta(transf.valor_liquidado))}</span>
          </div>
          <div class="aurora-combo-subkpi col-span-2">
            <span class="aurora-combo-subkpi-label">Escopo</span>
            <span class="aurora-combo-subkpi-value text-xs font-bold text-slate-600">Municípios, OSs/Privadas e Consórcios</span>
          </div>
        </div>
      </div>
    `;

    cont.innerHTML = cardsHtml.join('') + cardConsolidado;
  }

  function renderizarFontesEEmendas(data) {
    const cont = document.getElementById('gastos_fontes_container');
    if (!cont) return;

    const em = data.emendas || {};
    const m90 = data.mod90_fontes || {};
    const grupos = m90.grupos || [];
    const topFontes = m90.top_fontes || [];
    const emMods = em.por_modalidade || [];

    const pctEmSub = Number(em.pct_subacoes || 0);

    const cardEmendas = `
      <div class="aurora-info-card">
        <div>
          <div class="d-flex justify-content-between align-items-center gap-2 mb-3">
            <div>
              <span class="text-[11px] font-black uppercase tracking-wider text-amber-700 d-block">01 &middot; Emendas Parlamentares</span>
              <h4 class="font-black text-slate-900 text-base mb-0">Modalidades 40, 41, 50 e 70</h4>
            </div>
            <span class="badge bg-amber-100 text-amber-900 rounded-pill px-3 py-1.5 text-xs font-black">${esc(fmtPct(pctEmSub))}</span>
          </div>
          <div class="grid grid-cols-2 gap-3 mb-3">
            <div class="bg-slate-50 rounded-2xl p-3 border border-slate-100">
              <div class="text-[11px] font-bold uppercase text-slate-500">Subações de Emendas</div>
              <div class="text-2xl font-black text-slate-900 mt-0.5">${esc(fmtInt(em.subacoes_emendas))}</div>
              <div class="text-xs text-slate-500">${esc(fmtMoedaCompacta(em.valor_emendas))} liquidados</div>
            </div>
            <div class="bg-slate-50 rounded-2xl p-3 border border-slate-100">
              <div class="text-[11px] font-bold uppercase text-slate-500">Universo (40, 41, 50, 70)</div>
              <div class="text-2xl font-black text-slate-900 mt-0.5">${esc(fmtInt(em.universo_subacoes))}</div>
              <div class="text-xs text-slate-500">${esc(fmtMoedaCompacta(em.universo_valor))} liquidados</div>
            </div>
          </div>
          <div class="mb-3">
            <div class="d-flex justify-content-between text-xs font-bold text-slate-600 mb-1">
              <span>Concentração de Emendas (Subações)</span>
              <span>${esc(fmtPct(pctEmSub))} do universo (${esc(fmtPct(em.pct_valor))} do valor)</span>
            </div>
            <div class="w-full bg-slate-100 rounded-full h-2 overflow-hidden">
              <div class="h-2 rounded-full bg-[#f59e0b]" style="width: ${Math.min(100, Math.max(0, pctEmSub))}%;"></div>
            </div>
          </div>
        </div>
        <details class="mt-2 border-t border-slate-100 pt-2">
          <summary class="text-xs font-black text-[#c2410c] cursor-pointer select-none">Ver abertura por modalidade (40, 41, 50, 70)</summary>
          <div class="mt-2 space-y-1.5">
            ${emMods.length ? emMods.map(item => `
              <div class="d-flex justify-content-between align-items-center text-xs py-1 border-b border-slate-100">
                <span class="font-bold text-slate-700">Modalidade ${esc(item.modalidade)}</span>
                <span class="text-slate-600">${esc(fmtInt(item.emenda_sub))} / ${esc(fmtInt(item.univ_sub))} (${esc(fmtPct(item.pct_subacoes))}) &bull; <strong>${esc(fmtMoedaCompacta(item.emenda_valor))}</strong></span>
              </div>
            `).join('') : '<div class="text-xs text-slate-500">Sem registros de emendas no recorte atual.</div>'}
          </div>
        </details>
      </div>
    `;

    const cardMod90 = `
      <div class="aurora-info-card">
        <div>
          <div class="d-flex justify-content-between align-items-center gap-2 mb-3">
            <div>
              <span class="text-[11px] font-black uppercase tracking-wider text-[#c2410c] d-block">02 &middot; Modalidade 90 (Aplicações Diretas)</span>
              <h4 class="font-black text-slate-900 text-base mb-0">Fontes Externas &amp; Governo Federal</h4>
            </div>
            <span class="badge bg-slate-100 text-slate-800 rounded-pill px-3 py-1 text-xs font-black">TOTAL 90: ${esc(fmtInt(m90.total_subacoes))} subações</span>
          </div>
          <div class="space-y-2.5 mb-3">
            ${grupos.map(g => `
              <div class="d-flex justify-content-between align-items-center bg-slate-50 rounded-2xl px-3 py-2.5 border border-slate-100 gap-2">
                <div style="min-width: 0;">
                  <div class="text-xs font-black text-slate-800 text-truncate">${esc(g.label)}</div>
                  <div class="text-[11px] text-slate-500">${esc(fmtInt(g.qtd_subacoes))} subações &bull; ${esc(fmtMoedaCompacta(g.valor_liquidado))}</div>
                </div>
                <span class="badge bg-white border border-slate-200 text-slate-800 rounded-pill px-2.5 py-1 text-xs font-black flex-shrink-0">${esc(fmtPct(g.pct_valor))}</span>
              </div>
            `).join('')}
          </div>
        </div>
        <details class="mt-2 border-t border-slate-100 pt-2">
          <summary class="text-xs font-black text-[#c2410c] cursor-pointer select-none">Ver principais fontes individuais da Modalidade 90</summary>
          <div class="mt-2 space-y-1.5">
            ${topFontes.length ? topFontes.map(f => `
              <div class="d-flex justify-content-between align-items-center text-xs py-1 border-b border-slate-100 gap-2">
                <span class="font-semibold text-slate-700 text-truncate" title="${esc(f.codigo + ' - ' + f.nome)}"><code class="text-[11px] text-slate-500">${esc(f.codigo)}</code> ${esc(f.nome)}</span>
                <span class="font-black text-slate-900 flex-shrink-0">${esc(fmtMoedaCompacta(f.valor_liquidado))} (${esc(fmtPct(f.pct_valor, 1))})</span>
              </div>
            `).join('') : '<div class="text-xs text-slate-500">Sem fontes detalhadas no recorte.</div>'}
          </div>
        </details>
      </div>
    `;

    cont.innerHTML = cardEmendas + cardMod90;
  }

  function renderizarSerieHistorica() {
    const dom = document.getElementById('gastos_chart_serie');
    if (!dom || typeof echarts === 'undefined' || !ESTADO_GASTOS.resumoAtual) return;

    const dados = ESTADO_GASTOS.periodoSerie === 'mensal'
      ? (ESTADO_GASTOS.resumoAtual.serie_mensal || [])
      : (ESTADO_GASTOS.resumoAtual.serie_anual || []);

    const subtituloEl = document.getElementById('gastos_serie_subtitulo');
    if (subtituloEl) {
      subtituloEl.textContent = ESTADO_GASTOS.periodoSerie === 'mensal'
        ? `Evolução mensal no exercício ${ESTADO_GASTOS.ano} por modalidade de despesa`
        : 'Evolução anual consolidada de subações e valores liquidados por modalidade';
    }

    if (!dados.length) {
      if (ESTADO_GASTOS.chartSerie) {
        ESTADO_GASTOS.chartSerie.dispose();
        ESTADO_GASTOS.chartSerie = null;
      }
      window.renderizarEstadoVazioAurora(dom, 'Sem série disponível', 'Não há registros temporais para o recorte selecionado.');
      return;
    }

    const periodos = [...new Set(dados.map(d => d.periodo))].sort();
    const modsOrder = ['40', '41', '50', '70', '90'];
    const isValor = ESTADO_GASTOS.metricaSerie === 'valor';

    const series = modsOrder.map(cod => {
      const meta = MOD_META[cod];
      const mapPer = {};
      dados.filter(d => d.modalidade === cod).forEach(d => {
        mapPer[d.periodo] = isValor ? Number(d.valor_liquidado || 0) : Number(d.qtd_subacoes || 0);
      });
      return {
        name: `${cod} - ${meta.label}`,
        type: 'line',
        smooth: true,
        symbol: 'circle',
        symbolSize: 7,
        lineStyle: { width: 3, color: meta.cor },
        itemStyle: { color: meta.cor },
        data: periodos.map(p => mapPer[p] || 0)
      };
    });

    if (!ESTADO_GASTOS.chartSerie || ESTADO_GASTOS.chartSerie.getDom() !== dom) {
      ESTADO_GASTOS.chartSerie = echarts.init(dom);
    }

    const mesNomes = { '01': 'Jan', '02': 'Fev', '03': 'Mar', '04': 'Abr', '05': 'Mai', '06': 'Jun', '07': 'Jul', '08': 'Ago', '09': 'Set', '10': 'Out', '11': 'Nov', '12': 'Dez' };
    const xLabels = periodos.map(p => ESTADO_GASTOS.periodoSerie === 'mensal' ? (mesNomes[p] || p) : p);

    ESTADO_GASTOS.chartSerie.setOption({
      tooltip: {
        trigger: 'axis',
        valueFormatter: val => isValor ? fmtMoeda(val) : `${fmtInt(val)} subações`
      },
      legend: {
        top: 0,
        type: 'scroll',
        textStyle: { fontFamily: 'Jost, sans-serif', fontSize: 12 }
      },
      grid: { left: 65, right: 24, top: 48, bottom: 32 },
      xAxis: {
        type: 'category',
        data: xLabels,
        axisLabel: { fontFamily: 'Jost, sans-serif', fontWeight: 700, color: '#475569' }
      },
      yAxis: {
        type: 'value',
        axisLabel: {
          fontFamily: 'Jost, sans-serif',
          color: '#64748b',
          formatter: val => isValor ? fmtMoedaCompacta(val) : fmtInt(val)
        },
        splitLine: { lineStyle: { color: '#f1f5f9' } }
      },
      series: series
    }, true);
  }

  window.trocarMetricaSerieGastos = function (metrica) {
    ESTADO_GASTOS.metricaSerie = metrica;
    document.getElementById('gastos_btn_metrica_sub')?.classList.toggle('btn-primary', metrica === 'subacoes');
    document.getElementById('gastos_btn_metrica_sub')?.classList.toggle('btn-outline-secondary', metrica !== 'subacoes');
    document.getElementById('gastos_btn_metrica_val')?.classList.toggle('btn-primary', metrica === 'valor');
    document.getElementById('gastos_btn_metrica_val')?.classList.toggle('btn-outline-secondary', metrica !== 'valor');
    renderizarSerieHistorica();
  };

  window.trocarPeriodoSerieGastos = function (periodo) {
    ESTADO_GASTOS.periodoSerie = periodo;
    document.getElementById('gastos_btn_periodo_anual')?.classList.toggle('btn-primary', periodo === 'anual');
    document.getElementById('gastos_btn_periodo_anual')?.classList.toggle('btn-outline-secondary', periodo !== 'anual');
    document.getElementById('gastos_btn_periodo_mensal')?.classList.toggle('btn-primary', periodo === 'mensal');
    document.getElementById('gastos_btn_periodo_mensal')?.classList.toggle('btn-outline-secondary', periodo !== 'mensal');
    renderizarSerieHistorica();
  };

  window.carregarDadosGastosEstaduais = async function () {
    if (ESTADO_GASTOS.carregando) return;
    ESTADO_GASTOS.carregando = true;
    atualizarRecorteSticky();
    window.limparAlertaAurora('#gastos_alert_container');

    try {
      const payload = {
        ano: Number(ESTADO_GASTOS.ano || 0),
        modalidade: ESTADO_GASTOS.modalidade || '',
        sg_ugc: ESTADO_GASTOS.sg_ugc || '',
        fonte: ESTADO_GASTOS.fonte || ''
      };
      const resumo = await apiGastos('resumo', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(payload)
      });

      if (!resumo || !resumo.disponivel) {
        window.mostrarAlertaAurora('#gastos_alert_container', 'Base e-Fisco indisponível', resumo?.erro || 'Os arquivos Parquet de Gastos Estaduais não foram encontrados no ambiente.', window.carregarDadosGastosEstaduais);
        return;
      }

      ESTADO_GASTOS.resumoAtual = resumo;
      renderizarBentoGastos(resumo);
      renderizarKPIsGastos(resumo);
      renderizarModalidadesCombo(resumo);
      renderizarFontesEEmendas(resumo);
      renderizarSerieHistorica();

      // Hooks para Fatias 5 e 6
      if (typeof window.carregarMapaGastosEstaduais === 'function') window.carregarMapaGastosEstaduais(payload);
      if (typeof window.carregarSedeCredorGastosEstaduais === 'function') window.carregarSedeCredorGastosEstaduais(payload);
      if (typeof window.carregarDetalhamentoGastosEstaduais === 'function') window.carregarDetalhamentoGastosEstaduais(payload);
    } catch (e) {
      window.mostrarAlertaAurora('#gastos_alert_container', 'Erro ao carregar Gastos Estaduais', e.message || 'Falha de comunicação com o backend.', window.carregarDadosGastosEstaduais);
    } finally {
      ESTADO_GASTOS.carregando = false;
    }
  };

  window.iniciarModuloGastosEstaduais = async function () {
    iniciarScrollspyGastos();
    window.limparAlertaAurora('#gastos_alert_container');

    try {
      const filtros = await apiGastos('filtros');
      if (!filtros || !filtros.disponivel) {
        window.mostrarAlertaAurora('#gastos_alert_container', 'Base e-Fisco não carregada', filtros?.mensagem || 'Verifique a disponibilidade dos arquivos Parquet.');
        return;
      }

      const selAno = document.getElementById('gastos_f_ano');
      const selMod = document.getElementById('gastos_f_modalidade');
      const selUG = document.getElementById('gastos_f_ug');
      const selFonte = document.getElementById('gastos_f_fonte');

      if (selAno) {
        selAno.innerHTML = (filtros.anos || []).map(a => `<option value="${a}">${a}</option>`).join('');
        ESTADO_GASTOS.ano = filtros.ano_padrao || (filtros.anos && filtros.anos[0]) || 0;
        selAno.value = String(ESTADO_GASTOS.ano);
        selAno.onchange = function () {
          ESTADO_GASTOS.ano = Number(this.value || 0);
          window.carregarDadosGastosEstaduais();
        };
      }

      if (selMod) {
        selMod.innerHTML = '<option value="">Todas as Modalidades</option>' +
          (filtros.modalidades || []).map(m => `<option value="${esc(m.codigo)}">${esc(m.codigo)} - ${esc(m.nome)}</option>`).join('');
        selMod.onchange = function () {
          ESTADO_GASTOS.modalidade = this.value || '';
          window.carregarDadosGastosEstaduais();
        };
      }

      if (selUG) {
        selUG.innerHTML = '<option value="">Todas as UGs</option>' +
          (filtros.ugs || []).map(u => `<option value="${esc(u)}">${esc(u)}</option>`).join('');
        selUG.onchange = function () {
          ESTADO_GASTOS.sg_ugc = this.value || '';
          window.carregarDadosGastosEstaduais();
        };
      }

      if (selFonte) {
        selFonte.innerHTML = '<option value="">Todas as Fontes</option>' +
          (filtros.fontes || []).map(f => `<option value="${esc(f.codigo)}">${esc(f.codigo)} - ${esc(f.nome)}</option>`).join('');
        selFonte.onchange = function () {
          ESTADO_GASTOS.fonte = this.value || '';
          window.carregarDadosGastosEstaduais();
        };
      }

      await window.carregarDadosGastosEstaduais();
    } catch (e) {
      window.mostrarAlertaAurora('#gastos_alert_container', 'Erro ao inicializar filtros', e.message || 'Falha ao carregar filtros de Gastos Estaduais.', window.iniciarModuloGastosEstaduais);
    }
  };

  window.redimensionarGastosEstaduais = function () {
    if (ESTADO_GASTOS.chartSerie && typeof ESTADO_GASTOS.chartSerie.resize === 'function') {
      ESTADO_GASTOS.chartSerie.resize();
    }
    Object.values(ESTADO_GASTOS.chartsExtra || {}).forEach(c => {
      if (c && typeof c.resize === 'function') c.resize();
    });
    if (ESTADO_GASTOS.mapaGastos && typeof ESTADO_GASTOS.mapaGastos.resize === 'function') {
      ESTADO_GASTOS.mapaGastos.resize();
    }
  };
})();

// ==========================================================================
// FATIA 5: MAPA COROPLÉTICO MUNICIPAL + PAINEL PREFEITURA VS. FUNDOS
// ==========================================================================
(function () {
  const st = window.ESTADO_GASTOS_ESTADUAIS;
  let geojsonPECache = null;
  let munDadosByIBGE6 = {};
  let ibge6Selecionado = '';

  function esc(str) {
    return String(str == null ? '' : str)
      .replace(/&/g, '&amp;').replace(/</g, '&lt;')
      .replace(/>/g, '&gt;').replace(/"/g, '&quot;').replace(/'/g, '&#39;');
  }
  function fmtInt(n) { return Math.round(Number(n || 0)).toLocaleString('pt-BR'); }
  function fmtPct(n) { return Number(n || 0).toLocaleString('pt-BR', { minimumFractionDigits: 1, maximumFractionDigits: 1 }) + '%'; }
  function fmtMoeda(n) { return Number(n || 0).toLocaleString('pt-BR', { style: 'currency', currency: 'BRL', minimumFractionDigits: 2, maximumFractionDigits: 2 }); }
  function fmtMoedaCompacta(n) {
    const v = Number(n || 0), abs = Math.abs(v);
    if (abs >= 1e9) return 'R$ ' + (v / 1e9).toLocaleString('pt-BR', { minimumFractionDigits: 2, maximumFractionDigits: 2 }) + ' bi';
    if (abs >= 1e6) return 'R$ ' + (v / 1e6).toLocaleString('pt-BR', { minimumFractionDigits: 2, maximumFractionDigits: 2 }) + ' mi';
    if (abs >= 1e3) return 'R$ ' + (v / 1e3).toLocaleString('pt-BR', { minimumFractionDigits: 1, maximumFractionDigits: 1 }) + ' mil';
    return 'R$ ' + v.toLocaleString('pt-BR', { minimumFractionDigits: 0, maximumFractionDigits: 0 });
  }

  async function obterGeoJSONPE() {
    if (geojsonPECache) return geojsonPECache;
    const bp = window.basePath || '';
    for (const u of [
      `${bp}/data/geojson/empresas_municipios_pe.geojson`.replace(/\/+/g, '/'),
      `${bp}/api/data/geojson/empresas_municipios_pe.geojson`.replace(/\/+/g, '/')
    ]) {
      try {
        const res = await window.fetchSeguro(u);
        if (res && res.ok) {
          geojsonPECache = await res.json();
          return geojsonPECache;
        }
      } catch (e) {}
    }
    return null;
  }

  async function apiGastosMapa(rota, options = {}) {
    const bp = window.basePath || '';
    for (const u of [
      `${bp}/api/gastos-estaduais/${rota}`.replace(/\/+/g, '/'),
      `${bp}/gastos-estaduais/${rota}`.replace(/\/+/g, '/')
    ]) {
      try {
        const res = await window.fetchSeguro(u, options);
        if (res && res.ok) return await res.json();
      } catch (e) {}
    }
    return null;
  }

  window.carregarDetalheMunicipioGastos = async function (ibge6) {
    const painel = document.getElementById('gastos_mapa_painel_municipio');
    if (!painel || !ibge6) return;
    ibge6Selecionado = ibge6;

    const selBusca = document.getElementById('gastos_mapa_busca_mun');
    if (selBusca && selBusca.value !== ibge6) selBusca.value = ibge6;

    painel.innerHTML = `<div class="d-flex align-items-center justify-content-center h-100 text-xs text-slate-500 gap-2 py-5"><i class="fas fa-circle-notch fa-spin text-[#ff5a26]"></i>Carregando abertura de ${esc(ibge6)}...</div>`;

    const qs = new URLSearchParams({
      ano: String(st.ano || 0),
      modalidade: st.modalidade || '',
      sg_ugc: st.sg_ugc || '',
      fonte: st.fonte || ''
    }).toString();

    const det = await apiGastosMapa(`municipio/${encodeURIComponent(ibge6)}?${qs}`);
    if (!det || !det.disponivel) {
      window.renderizarEstadoVazioAurora(painel, 'Sem repasses no recorte', 'Este município não possui liquidações municipais para os filtros atuais.');
      return;
    }

    const mods = det.por_modalidade || [];
    const cats = det.resumo_categorias || [];
    const credores = det.credores || [];

    const modsHtml = mods.length ? mods.map(m => `
      <div class="d-flex justify-content-between align-items-center text-xs py-1 border-b border-slate-100">
        <span class="font-bold text-slate-700">Modalidade ${esc(m.modalidade)} <span class="text-slate-400">(${esc(fmtInt(m.qtd_subacoes))} sub.)</span></span>
        <span class="font-black text-slate-900">${esc(fmtMoedaCompacta(m.valor_liquidado))} <span class="text-[11px] font-semibold text-slate-500">(${esc(fmtPct(m.pct_municipio))})</span></span>
      </div>
    `).join('') : '<div class="text-xs text-slate-500">Sem repasses por modalidade.</div>';

    const catsHtml = cats.length ? cats.map(c => `
      <div class="d-flex justify-content-between align-items-center bg-slate-50 rounded-xl px-2.5 py-2 border border-slate-100">
        <div>
          <div class="text-xs font-black text-slate-800">${esc(c.categoria)}</div>
          <div class="text-[11px] text-slate-500">${esc(fmtInt(c.qtd_entes))} ente(s)</div>
        </div>
        <div class="text-end">
          <div class="text-xs font-black text-[#c2410c]">${esc(fmtMoedaCompacta(c.valor_liquidado))}</div>
          <div class="text-[11px] font-bold text-slate-500">${esc(fmtPct(c.pct_municipio))}</div>
        </div>
      </div>
    `).join('') : '<div class="text-xs text-slate-500">Sem entes classificados.</div>';

    const credHtml = credores.length ? credores.map(cr => `
      <div class="py-2 border-b border-slate-100">
        <div class="d-flex justify-content-between align-items-start gap-2">
          <div style="min-width: 0;">
            <div class="text-xs font-black text-slate-800 text-truncate" title="${esc(cr.razao_social)}">${esc(cr.razao_social)}</div>
            <div class="text-[11px] text-slate-500">${esc(cr.categoria_ente)} &bull; ${esc(cr.natureza_juridica || '-')}</div>
          </div>
          <div class="text-end flex-shrink-0">
            <div class="text-xs font-black text-slate-900">${esc(fmtMoedaCompacta(cr.valor_liquidado))}</div>
            <div class="text-[10px] font-bold text-slate-500">${esc(fmtPct(cr.pct_municipio))} &bull; Mod. ${esc((cr.modalidades || []).join(', '))}</div>
          </div>
        </div>
      </div>
    `).join('') : '<div class="text-xs text-slate-500">Sem credores detalhados.</div>';

    painel.innerHTML = `
      <div>
        <div class="d-flex justify-content-between align-items-start gap-2 pb-2 mb-3 border-b border-slate-200">
          <div>
            <span class="text-[10px] font-black uppercase tracking-wider text-[#c2410c]">Detalhamento Municipal &middot; IBGE ${esc(det.ibge6)}</span>
            <h4 class="font-black text-slate-900 text-lg mb-0">${esc(det.municipio || ibge6)}</h4>
          </div>
          <div class="text-end">
            <div class="text-base font-black text-[#ff5a26]" title="${esc(fmtMoeda(det.valor_total))}">${esc(fmtMoedaCompacta(det.valor_total))}</div>
            <div class="text-[11px] font-bold text-slate-500">${esc(fmtInt(det.qtd_subacoes))} subações</div>
          </div>
        </div>

        <div class="mb-3">
          <div class="text-[11px] font-black uppercase tracking-wider text-slate-600 mb-1.5">1. Repasses por Modalidade</div>
          <div class="space-y-1">${modsHtml}</div>
        </div>

        <div class="mb-3">
          <div class="text-[11px] font-black uppercase tracking-wider text-slate-600 mb-1.5">2. Prefeitura vs. Fundos &amp; Autarquias</div>
          <div class="grid grid-cols-1 sm:grid-cols-2 gap-2">${catsHtml}</div>
        </div>

        <div>
          <div class="text-[11px] font-black uppercase tracking-wider text-slate-600 mb-1">Entes &amp; Fundos Beneficiados (${esc(credores.length)})</div>
          <div>${credHtml}</div>
        </div>
      </div>
    `;
  };

  window.carregarMapaGastosEstaduais = async function (payload) {
    const mapaDom = document.getElementById('gastos_mapa_pe');
    const resumoBadge = document.getElementById('gastos_mapa_resumo_badge');
    const legendaEl = document.getElementById('gastos_mapa_legenda');
    const selBusca = document.getElementById('gastos_mapa_busca_mun');
    if (!mapaDom || typeof maplibregl === 'undefined') return;

    const [geoRaw, mapaResp] = await Promise.all([
      obterGeoJSONPE(),
      apiGastosMapa('mapa', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(payload)
      })
    ]);

    if (!geoRaw || !mapaResp || !mapaResp.disponivel) return;

    const lista = mapaResp.municipios || [];
    const tot = mapaResp.totais_mapa || {};
    munDadosByIBGE6 = {};
    lista.forEach(m => { munDadosByIBGE6[m.ibge6] = m; });

    if (resumoBadge) {
      resumoBadge.innerHTML = `<i class="fas fa-city text-[#ff5a26] me-1"></i>${esc(fmtInt(tot.qtd_municipios))} municípios alcançados &bull; <span class="text-[#c2410c]">${esc(fmtMoedaCompacta(tot.valor_total))}</span>`;
    }

    if (selBusca) {
      const ordNome = [...lista].sort((a, b) => (a.municipio || '').localeCompare(b.municipio || '', 'pt-BR'));
      selBusca.innerHTML = '<option value="">Selecionar município...</option>' +
        ordNome.map(m => `<option value="${esc(m.ibge6)}">${esc(m.municipio || m.ibge6)} (${esc(fmtMoedaCompacta(m.valor_total))})</option>`).join('');
      selBusca.onchange = function () {
        if (this.value) window.carregarDetalheMunicipioGastos(this.value);
      };
    }

    // Clonar GeoJSON injetando valor_total
    const maxVal = Number(tot.max_valor || 1) || 1;
    const geo = {
      type: 'FeatureCollection',
      features: (geoRaw.features || []).map(f => {
        const p = f.properties || {};
        const ibge6 = String(p.ibge6 || p.cod_ibge || '').trim().slice(0, 6);
        const m = munDadosByIBGE6[ibge6];
        return {
          type: 'Feature',
          geometry: f.geometry,
          properties: {
            ...p,
            ibge6_clean: ibge6,
            mun_nome: (m && m.municipio) || p.municipio || p.nome || ibge6,
            valor_total: m ? Number(m.valor_total || 0) : 0
          }
        };
      })
    };

    const q1 = maxVal * 0.1, q2 = maxVal * 0.3, q3 = maxVal * 0.6;
    if (legendaEl) {
      legendaEl.innerHTML = `
        <span><i class="fas fa-square" style="color:#fff7ed;border:1px solid #cbd5e1;"></i> Sem repasse</span>
        <span><i class="fas fa-square" style="color:#fed7aa;"></i> Até ${esc(fmtMoedaCompacta(q1))}</span>
        <span><i class="fas fa-square" style="color:#fb923c;"></i> Até ${esc(fmtMoedaCompacta(q2))}</span>
        <span><i class="fas fa-square" style="color:#ea580c;"></i> Até ${esc(fmtMoedaCompacta(q3))}</span>
        <span><i class="fas fa-square" style="color:#9a3412;"></i> &gt; ${esc(fmtMoedaCompacta(q3))}</span>
      `;
    }

    const fillExpr = [
      'case',
      ['<=', ['get', 'valor_total'], 0], '#f8fafc',
      ['<=', ['get', 'valor_total'], q1], '#fed7aa',
      ['<=', ['get', 'valor_total'], q2], '#fb923c',
      ['<=', ['get', 'valor_total'], q3], '#ea580c',
      '#9a3412'
    ];

    if (!st.mapaGastos) {
      const styleBase = typeof window.obterEstiloBaseMapa === 'function'
        ? window.obterEstiloBaseMapa()
        : { version: 8, sources: {}, layers: [{ id: 'bg', type: 'background', paint: { 'background-color': '#f8fafc' } }] };

      const mapa = new maplibregl.Map({
        container: 'gastos_mapa_pe',
        style: styleBase,
        center: [-37.9, -8.35],
        zoom: 6.5,
        preserveDrawingBuffer: true
      });
      mapa.addControl(new maplibregl.NavigationControl({ showCompass: false }), 'top-right');

      mapa.on('load', () => {
        mapa.resize();
        mapa.addSource('gastos_mun_src', { type: 'geojson', data: geo });
        mapa.addLayer({
          id: 'gastos_mun_fill',
          type: 'fill',
          source: 'gastos_mun_src',
          paint: { 'fill-color': fillExpr, 'fill-opacity': 0.85 }
        });
        mapa.addLayer({
          id: 'gastos_mun_line',
          type: 'line',
          source: 'gastos_mun_src',
          paint: { 'line-color': '#475569', 'line-width': 0.7 }
        });

        const popup = new maplibregl.Popup({ closeButton: false, closeOnClick: false, className: 'hover-popup-aurora' });
        mapa.on('mousemove', 'gastos_mun_fill', (e) => {
          mapa.getCanvas().style.cursor = 'pointer';
          if (!e.features.length) return;
          const p = e.features[0].properties;
          const m = munDadosByIBGE6[p.ibge6_clean];
          if (!m) {
            popup.setLngLat(e.lngLat).setHTML(`<div class="p-1 text-xs"><strong>${esc(p.mun_nome)}</strong><br/><span class="text-slate-500">Sem repasses no recorte</span></div>`).addTo(mapa);
            return;
          }
          const modChips = Object.entries(m.por_modalidade || {})
            .filter(([, v]) => Number(v) > 0)
            .map(([k, v]) => `Mod ${k}: <strong>${esc(fmtMoedaCompacta(v))}</strong>`).join(' &bull; ');
          const topEntes = (m.top_entes || []).slice(0, 3)
            .map(te => `<div class="text-[10px] text-slate-600 text-truncate">&bull; ${esc(te.razao_social)}: <strong>${esc(fmtMoedaCompacta(te.valor_liquidado))}</strong></div>`).join('');

          popup.setLngLat(e.lngLat).setHTML(`
            <div class="p-1.5" style="min-width: 220px; max-width: 280px;">
              <div class="text-xs font-black text-slate-900">${esc(m.municipio || p.mun_nome)}</div>
              <div class="text-sm font-black text-[#ff5a26] mb-1">${esc(fmtMoeda(m.valor_total))}</div>
              ${modChips ? `<div class="text-[10px] text-slate-600 mb-1">${modChips}</div>` : ''}
              ${topEntes ? `<div class="border-t border-slate-100 pt-1 mt-1">${topEntes}</div>` : ''}
              <div class="text-[10px] text-[#c2410c] font-bold mt-1">Clique para abrir Prefeitura vs. Fundos</div>
            </div>
          `).addTo(mapa);
        });
        mapa.on('mouseleave', 'gastos_mun_fill', () => {
          mapa.getCanvas().style.cursor = '';
          popup.remove();
        });
        mapa.on('click', 'gastos_mun_fill', (e) => {
          if (!e.features.length) return;
          const ibge6 = e.features[0].properties.ibge6_clean;
          if (ibge6) window.carregarDetalheMunicipioGastos(ibge6);
        });
      });

      st.mapaGastos = mapa;
    } else {
      const src = st.mapaGastos.getSource('gastos_mun_src');
      if (src) {
        src.setData(geo);
        st.mapaGastos.setPaintProperty('gastos_mun_fill', 'fill-color', fillExpr);
      }
      st.mapaGastos.resize();
    }

    // Auto-seleciona o município selecionado anteriormente ou o 1º do ranking
    const alvo = (ibge6Selecionado && munDadosByIBGE6[ibge6Selecionado]) ? ibge6Selecionado : (lista[0] ? lista[0].ibge6 : '');
    if (alvo) {
      window.carregarDetalheMunicipioGastos(alvo);
    } else {
      const painel = document.getElementById('gastos_mapa_painel_municipio');
      if (painel) window.renderizarEstadoVazioAurora(painel, 'Sem repasses municipais', 'Nenhum município recebeu repasse no recorte atual.');
    }
  };
})();

// ==========================================================================
// FATIA 6: SEDE DO CREDOR (PE vs. FORA DE PE) + TABELA ANALÍTICA
// ==========================================================================
(function () {
  const st = window.ESTADO_GASTOS_ESTADUAIS;
  let ultimosItensTabela = [];
  let dataTableInst = null;

  function esc(str) {
    return String(str == null ? '' : str)
      .replace(/&/g, '&amp;').replace(/</g, '&lt;')
      .replace(/>/g, '&gt;').replace(/"/g, '&quot;').replace(/'/g, '&#39;');
  }
  function fmtInt(n) { return Math.round(Number(n || 0)).toLocaleString('pt-BR'); }
  function fmtPct(n) { return Number(n || 0).toLocaleString('pt-BR', { minimumFractionDigits: 1, maximumFractionDigits: 1 }) + '%'; }
  function fmtMoeda(n) { return Number(n || 0).toLocaleString('pt-BR', { style: 'currency', currency: 'BRL', minimumFractionDigits: 2, maximumFractionDigits: 2 }); }
  function fmtMoedaCompacta(n) {
    const v = Number(n || 0), abs = Math.abs(v);
    if (abs >= 1e9) return 'R$ ' + (v / 1e9).toLocaleString('pt-BR', { minimumFractionDigits: 2, maximumFractionDigits: 2 }) + ' bi';
    if (abs >= 1e6) return 'R$ ' + (v / 1e6).toLocaleString('pt-BR', { minimumFractionDigits: 2, maximumFractionDigits: 2 }) + ' mi';
    if (abs >= 1e3) return 'R$ ' + (v / 1e3).toLocaleString('pt-BR', { minimumFractionDigits: 1, maximumFractionDigits: 1 }) + ' mil';
    return 'R$ ' + v.toLocaleString('pt-BR', { minimumFractionDigits: 0, maximumFractionDigits: 0 });
  }

  async function apiGastosExtra(rota, payload) {
    const bp = window.basePath || '';
    for (const u of [
      `${bp}/api/gastos-estaduais/${rota}`.replace(/\/+/g, '/'),
      `${bp}/gastos-estaduais/${rota}`.replace(/\/+/g, '/')
    ]) {
      try {
        const res = await window.fetchSeguro(u, {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify(payload)
        });
        if (res && res.ok) return await res.json();
      } catch (e) {}
    }
    return null;
  }

  window.carregarSedeCredorGastosEstaduais = async function (payload) {
    const cardsEl = document.getElementById('gastos_sede_cards');
    const rankEl = document.getElementById('gastos_sede_rankings');
    const domUF = document.getElementById('gastos_chart_sede_uf');
    const domMod = document.getElementById('gastos_chart_sede_mod');
    if (!cardsEl) return;

    const data = await apiGastosExtra('sede-credor', payload);
    if (!data || !data.disponivel) return;

    const resumo = data.resumo_pe_vs_fora || [];
    const topMunPE = data.top_municipios_pe || [];
    const porUF = data.por_uf || [];
    const porModOrig = data.por_modalidade_origem || [];

    const estiloOrigem = {
      PE: { tag: '01 · Pernambuco', badgeBg: 'bg-orange-100 text-[#c2410c]', bar: '#ff5a26' },
      FORA_PE: { tag: '02 · Fora de PE', badgeBg: 'bg-indigo-100 text-indigo-800', bar: '#4f46e5' },
      NAO_IDENTIFICADO: { tag: '03 · Sem UF / PF', badgeBg: 'bg-slate-100 text-slate-700', bar: '#64748b' }
    };

    cardsEl.innerHTML = resumo.map(r => {
      const est = estiloOrigem[r.origem] || estiloOrigem.NAO_IDENTIFICADO;
      const detalheLista = r.origem === 'PE'
        ? topMunPE.slice(0, 5).map(m => `<div class="d-flex justify-content-between text-xs py-1 border-b border-slate-100"><span class="font-semibold text-slate-700">${esc(m.municipio)}</span><span class="font-black text-slate-900">${esc(fmtMoedaCompacta(m.valor_liquidado))}</span></div>`).join('')
        : (r.origem === 'FORA_PE'
          ? porUF.filter(u => u.origem === 'FORA_PE').slice(0, 5).map(u => `<div class="d-flex justify-content-between text-xs py-1 border-b border-slate-100"><span class="font-semibold text-slate-700">${esc(u.uf)} (${esc(fmtInt(u.qtd_credores))} cred.)</span><span class="font-black text-slate-900">${esc(fmtMoedaCompacta(u.valor_liquidado))}</span></div>`).join('')
          : '<div class="text-xs text-slate-500">Credores sem UF cadastrada na dimensão (ex.: Pessoa Física).</div>');

      return `
        <div class="aurora-info-card">
          <div>
            <div class="d-flex justify-content-between align-items-center gap-2 mb-2">
              <span class="badge rounded-pill text-[10px] font-black px-2.5 py-1 uppercase ${est.badgeBg}">${esc(est.tag)}</span>
              <span class="text-sm font-black text-slate-900">${esc(fmtPct(r.pct_valor))}</span>
            </div>
            <h4 class="font-black text-slate-900 text-base mb-1">${esc(r.label)}</h4>
            <div class="text-2xl font-black text-slate-900 mb-1" title="${esc(fmtMoeda(r.valor_liquidado))}">${esc(fmtMoedaCompacta(r.valor_liquidado))}</div>
            <div class="text-xs text-slate-500 mb-3">${esc(fmtInt(r.qtd_credores))} credores &bull; ${esc(fmtInt(r.qtd_subacoes))} subações</div>
            <div class="w-full bg-slate-100 rounded-full h-1.5 mb-3 overflow-hidden">
              <div class="h-1.5 rounded-full" style="width: ${Math.min(100, Math.max(0, Number(r.pct_valor || 0)))}%; background: ${est.bar};"></div>
            </div>
          </div>
          <details class="border-t border-slate-100 pt-2">
            <summary class="text-xs font-black text-[#c2410c] cursor-pointer select-none">Ver principais destaques</summary>
            <div class="mt-2">${detalheLista || '<div class="text-xs text-slate-500">Sem registros.</div>'}</div>
          </details>
        </div>
      `;
    }).join('');

    // Gráfico 1: Top UFs
    if (domUF && typeof echarts !== 'undefined') {
      if (!st.chartsExtra.sedeUF) st.chartsExtra.sedeUF = echarts.init(domUF);
      if (!porUF.length) {
        window.renderizarEstadoVazioAurora(domUF, 'Sem dados por UF', 'Nenhum credor encontrado no recorte.');
      } else {
        const ord = [...porUF].reverse();
        st.chartsExtra.sedeUF.setOption({
          tooltip: { trigger: 'axis', axisPointer: { type: 'shadow' }, valueFormatter: v => fmtMoeda(v) },
          grid: { left: 48, right: 24, top: 12, bottom: 28 },
          xAxis: { type: 'value', axisLabel: { formatter: v => fmtMoedaCompacta(v), fontFamily: 'Jost, sans-serif' } },
          yAxis: { type: 'category', data: ord.map(u => u.uf), axisLabel: { fontFamily: 'Jost, sans-serif', fontWeight: 700 } },
          series: [{
            type: 'bar',
            data: ord.map(u => ({
              value: u.valor_liquidado,
              itemStyle: { color: u.uf === 'PE' ? '#ff5a26' : (u.uf === 'N/I' ? '#94a3b8' : '#4f46e5'), borderRadius: [0, 6, 6, 0] }
            }))
          }]
        }, true);
      }
    }

    // Gráfico 2: PE vs Fora por Modalidade
    if (domMod && typeof echarts !== 'undefined') {
      if (!st.chartsExtra.sedeMod) st.chartsExtra.sedeMod = echarts.init(domMod);
      if (!porModOrig.length) {
        window.renderizarEstadoVazioAurora(domMod, 'Sem dados por modalidade', 'Nenhum registro encontrado no recorte.');
      } else {
        st.chartsExtra.sedeMod.setOption({
          tooltip: { trigger: 'axis', axisPointer: { type: 'shadow' }, valueFormatter: v => fmtMoeda(v) },
          legend: { top: 0, textStyle: { fontFamily: 'Jost, sans-serif', fontSize: 11 } },
          grid: { left: 60, right: 20, top: 36, bottom: 28 },
          xAxis: { type: 'category', data: porModOrig.map(m => `Mod. ${m.modalidade}`), axisLabel: { fontFamily: 'Jost, sans-serif', fontWeight: 700 } },
          yAxis: { type: 'value', axisLabel: { formatter: v => fmtMoedaCompacta(v), fontFamily: 'Jost, sans-serif' } },
          series: [
            { name: 'Pernambuco (PE)', type: 'bar', stack: 'tot', itemStyle: { color: '#ff5a26' }, data: porModOrig.map(m => m.valor_pe) },
            { name: 'Fora de PE', type: 'bar', stack: 'tot', itemStyle: { color: '#4f46e5' }, data: porModOrig.map(m => m.valor_fora_pe) },
            { name: 'Sem UF / PF', type: 'bar', stack: 'tot', itemStyle: { color: '#cbd5e1' }, data: porModOrig.map(m => m.valor_nao_ident) }
          ]
        }, true);
      }
    }

    // Rankings Top Credores PE e Fora de PE
    if (rankEl) {
      const renderRankCard = (titulo, badge, lista) => `
        <div class="bg-white rounded-2xl border border-slate-200 shadow-sm p-4">
          <div class="d-flex justify-content-between align-items-center mb-3">
            <h4 class="font-black text-slate-800 text-sm uppercase tracking-tight mb-0">${esc(titulo)}</h4>
            <span class="badge bg-slate-100 text-slate-700 rounded-pill text-[11px] font-bold px-2.5 py-1">${esc(badge)}</span>
          </div>
          <div class="space-y-1.5">
            ${(lista && lista.length) ? lista.map((c, idx) => `
              <div class="d-flex justify-content-between align-items-center text-xs py-1.5 border-b border-slate-100 gap-2">
                <div style="min-width: 0;">
                  <div class="font-bold text-slate-800 text-truncate" title="${esc(c.nome)}">${idx + 1}. ${esc(c.nome)}</div>
                  <div class="text-[11px] text-slate-500">${esc(c.municipio || '-')} / ${esc(c.uf || '-')} &bull; ${esc(fmtInt(c.qtd_subacoes))} subações</div>
                </div>
                <span class="font-black text-slate-900 flex-shrink-0">${esc(fmtMoedaCompacta(c.valor_liquidado))}</span>
              </div>
            `).join('') : '<div class="text-xs text-slate-500">Sem credores neste recorte.</div>'}
          </div>
        </div>
      `;
      rankEl.innerHTML =
        renderRankCard('Top 10 Credores Sediados em PE', 'UF = PE', data.top_credores_pe) +
        renderRankCard('Top 10 Credores Sediados Fora de PE', 'Outras UFs', data.top_credores_fora);
    }
  };

  window.carregarDetalhamentoGastosEstaduais = async function (payload) {
    const tbody = document.getElementById('gastos_tabela_tbody');
    const totalTxt = document.getElementById('gastos_tabela_total_txt');
    const buscaEl = document.getElementById('gastos_tabela_busca');
    if (!tbody) return;

    const reqPayload = {
      ...payload,
      busca: buscaEl ? buscaEl.value.trim() : '',
      limite: 200,
      offset: 0
    };

    const data = await apiGastosExtra('detalhamento', reqPayload);
    if (!data || !data.disponivel) return;

    ultimosItensTabela = data.itens || [];
    if (totalTxt) totalTxt.textContent = `${fmtInt(data.total_registros)} registros (exibindo até ${ultimosItensTabela.length})`;

    if (dataTableInst && typeof $.fn !== 'undefined' && $.fn.DataTable && $.fn.DataTable.isDataTable('#gastos_tabela_detalhamento')) {
      dataTableInst.destroy();
      dataTableInst = null;
    }

    tbody.innerHTML = ultimosItensTabela.map(it => `
      <tr>
        <td class="font-bold text-slate-700">${esc(it.chave_convenio)}</td>
        <td>${esc(it.mes_liquidacao)}</td>
        <td><span class="badge bg-slate-100 text-slate-700">${esc(it.sg_ugc)}</span></td>
        <td><span class="badge bg-orange-50 text-[#c2410c]">${esc(it.modalidade_despesa_cod)}</span></td>
        <td style="max-width: 240px;" class="text-truncate" title="${esc(it.gpoacaocad_nm + ' / ' + it.gposubcad_nm)}">${esc(it.gposubcad_nm || it.gpoacaocad_nm)}</td>
        <td style="max-width: 180px;" class="text-truncate" title="${esc(it.fonterecur_cd + ' - ' + it.fonterecur_nm)}">${esc(it.fonterecur_nm || it.fonterecur_cd)}</td>
        <td style="max-width: 220px;" class="text-truncate font-semibold" title="${esc(it.pessoa_nm_razao_social)}">${esc(it.pessoa_nm_razao_social)}</td>
        <td>${esc(it.uf_credor || '-')}</td>
        <td class="text-end font-black text-slate-900">${esc(fmtMoeda(it.valor_liquidado))}</td>
      </tr>
    `).join('');

    if (typeof $ !== 'undefined' && $.fn && $.fn.DataTable) {
      dataTableInst = $('#gastos_tabela_detalhamento').DataTable({
        paging: true,
        pageLength: 15,
        searching: false,
        order: [[8, 'desc']],
        language: { url: 'https://cdn.datatables.net/plug-ins/1.13.6/i18n/pt-BR.json' }
      });
    }
  };

  window.buscarDetalhamentoGastos = function () {
    window.carregarDetalhamentoGastosEstaduais({
      ano: Number(st.ano || 0),
      modalidade: st.modalidade || '',
      sg_ugc: st.sg_ugc || '',
      fonte: st.fonte || ''
    });
  };

  window.exportarDetalhamentoCSVGastos = function () {
    if (!ultimosItensTabela.length) return;
    const cols = ['chave_convenio', 'ano', 'mes_liquidacao', 'sg_ugc', 'modalidade_despesa_cod', 'gpoacaocad_nm', 'gposubcad_nm', 'fonterecur_cd', 'fonterecur_nm', 'nu_documento_credor', 'pessoa_nm_razao_social', 'uf_credor', 'valor_liquidado'];
    const csvEscape = (v) => `"${String(v == null ? '' : v).replace(/"/g, '""')}"`;
    const linhas = [cols.join(';')].concat(
      ultimosItensTabela.map(r => cols.map(c => csvEscape(r[c])).join(';'))
    );
    const blob = new Blob(['\uFEFF' + linhas.join('\n')], { type: 'text/csv;charset=utf-8;' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = `gastos_estaduais_${st.ano || 'recorte'}.csv`;
    a.click();
    URL.revokeObjectURL(url);
  };
})();
