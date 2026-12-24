// www/js/gastos_estaduais.js

(function () {
  const ESTADO_GASTOS = {
    anos: [],
    modalidades: [],
    sg_ugcs: [],
    fontes_agregadas: [],
    fontes: [],
    todasFontes: [],
    temaSelecionado: '',
    modoMapa: 'total',        // 'total' | 'per_capita'
    metricaSerie: 'valor', // 'valor'
    periodoSerie: 'anual',    // 'anual' | 'mensal'
    resumoAtual: null,
    chartSerie: null,
    chartEmendasMod: null,
    chartsExtra: {},
    mapaGastos: null,
    scrollspyAtivo: false,
    atualizacaoPendente: false,
    carregando: false
  };

  window.ESTADO_GASTOS_ESTADUAIS = ESTADO_GASTOS;

  const MOD_META = {
    '40': { label: 'Transf. a Municípios', badge: 'MOD 40', icon: 'icon-nav-gastos-estaduais', cor: '#4f46e5', bg: '#eef2ff' },
    '41': { label: 'Transf. Municípios (Fundo a Fundo)', badge: 'MOD 41', icon: 'icon-dim-fiscal-institucional', cor: '#0d9488', bg: '#f0fdfa' },
    '50': { label: 'Inst. Privadas s/ Fins Lucr.', badge: 'MOD 50', icon: 'icon-dim-vulnerabilidade-social', cor: '#d97706', bg: '#fffbeb' },
    '70': { label: 'Consórcios Públicos', badge: 'MOD 70', icon: 'icon-dim-fiscal-parcerias', cor: '#7c3aed', bg: '#f5f3ff' },
    '90': { label: 'Aplicações Diretas', badge: 'MOD 90', icon: 'icon-dim-fiscal-transferencias', cor: '#ff5a26', bg: '#fff7ed' }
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

  function labelAnosAtivos() {
    if (!ESTADO_GASTOS.anos.length) return '-';
    if (ESTADO_GASTOS.anos.length === 1) return String(ESTADO_GASTOS.anos[0]);
    return ESTADO_GASTOS.anos.join(', ');
  }

  function atualizarRecorteSticky() {
    const el = document.getElementById('gastos_sticky_recorte');
    const capaEl = document.getElementById('capa_gastos_exercicio');
    const btnLimpar = document.getElementById('gastos_btn_limpar');

    const anosTxt = labelAnosAtivos();
    const { modalidades, sg_ugcs, fontes_agregadas, fontes } = ESTADO_GASTOS;
    const quantidade = modalidades.length + sg_ugcs.length + fontes_agregadas.length + fontes.length;
    const contagem = document.getElementById('gastos_contagem');
    if (contagem) contagem.textContent = quantidade ? ` (${quantidade})` : '';
    const partes = [`Exercício ${anosTxt}`, modalidades.length ? `Mod. ${modalidades.join(', ')}` : 'Todas as modalidades'];
    if (sg_ugcs.length) partes.push(`UGs: ${sg_ugcs.length}`);
    if (fontes_agregadas.length) partes.push(`Origens: ${fontes_agregadas.length}`);
    if (fontes.length) partes.push(`Fontes: ${fontes.length}`);
    if (el) el.textContent = partes.join(' / ');
    if (capaEl) capaEl.textContent = `EXERCÍCIO ${anosTxt}`;

    if (btnLimpar) btnLimpar.classList.toggle('d-none', !quantidade);
  }

  function iniciarScrollspyGastos() {
    if (ESTADO_GASTOS.scrollspyAtivo) return;
    ESTADO_GASTOS.scrollspyAtivo = true;
    const container = document.querySelector('.aurora-content-area');
    if (!container) return;

    const abrir = document.getElementById('gastos_abrir_filtros');
    abrir.addEventListener('click', () => {
      abrir.setAttribute('aria-expanded', String(abrir.getAttribute('aria-expanded') !== 'true'));
    });
    const atalhos = document.querySelectorAll('#gastos_scrollspy_nav [data-gastos-spy]');
    const ids = Array.from(atalhos, btn => btn.dataset.gastosSpy);
    const seletor = document.getElementById('gastos_ir_secao');
    atalhos.forEach(btn => seletor.add(new Option(btn.textContent.trim(), btn.dataset.gastosSpy)));
    seletor.addEventListener('change', () => {
      if (seletor.value) window.rolarParaSecaoGastos(seletor.value);
      seletor.value = '';
    });
    observarTabelaGastos(document.getElementById('gastos_tabela_detalhamento'));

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
      atalhos.forEach(btn => {
        const isOn = btn.getAttribute('data-gastos-spy') === ativa;
        btn.classList.toggle('gastos-ativa', isOn);
        if (isOn) btn.setAttribute('aria-current', 'location');
        else btn.removeAttribute('aria-current');
        btn.classList.toggle('border-transparent', !isOn);
        btn.classList.toggle('text-slate-600', !isOn);
      });
    }, { passive: true });
  }

  window.rolarParaSecaoGastos = function (id) {
    const container = document.querySelector('.aurora-content-area');
    const el = document.getElementById(id);
    if (!container || !el) return;
    const offset = el.getBoundingClientRect().top - container.getBoundingClientRect().top + container.scrollTop - document.querySelector('#aba_gastos_estaduais .gastos-guia').offsetHeight - 12;
    container.scrollTo({ top: Math.max(0, offset), behavior: window.matchMedia('(prefers-reduced-motion: reduce)').matches ? 'instant' : 'smooth' });
  };

  function syncSelectPickerVal(id, vals) {
    if (typeof $ !== 'undefined' && $.fn && $.fn.selectpicker) {
      const $el = $('#' + id);
      if ($el.length) {
        $el.selectpicker('val', vals.map(String));
        return;
      }
    }
    const el = document.getElementById(id);
    if (el) {
      const set = new Set(vals.map(String));
      Array.from(el.options).forEach(o => { o.selected = set.has(o.value); });
    }
  }

  function getSelectPickerVals(id) {
    if (typeof $ !== 'undefined' && $.fn && $.fn.selectpicker) {
      const val = $('#' + id).val();
      if (Array.isArray(val)) return val.filter(Boolean);
      return val ? [val] : [];
    }
    const el = document.getElementById(id);
    if (!el) return [];
    return Array.from(el.selectedOptions || []).map(o => o.value).filter(Boolean);
  }

  function atualizarOpcoesFontePorAgregada() {
    const selFonte = document.getElementById('gastos_f_fonte');
    if (!selFonte) return;
    const fas = new Set(ESTADO_GASTOS.fontes_agregadas);
    const filtradas = fas.size === 0
      ? ESTADO_GASTOS.todasFontes
      : ESTADO_GASTOS.todasFontes.filter(f => fas.has(f.fonte_agregada));

    const codigosValidos = new Set(filtradas.map(f => f.codigo));
    ESTADO_GASTOS.fontes = ESTADO_GASTOS.fontes.filter(c => codigosValidos.has(c));

    selFonte.innerHTML = filtradas.map(f =>
      `<option value="${esc(f.codigo)}" data-subtext="${esc(f.fonte_agregada || '')}">${esc(f.codigo)} - ${esc(f.nome)}</option>`
    ).join('');

    if (typeof $ !== 'undefined' && $.fn && $.fn.selectpicker) {
      const $f = $('#gastos_f_fonte');
      $f.selectpicker('refresh');
      $f.selectpicker('val', ESTADO_GASTOS.fontes);
    } else {
      syncSelectPickerVal('gastos_f_fonte', ESTADO_GASTOS.fontes);
    }
  }

  window.limparFiltrosGastosEstaduais = function () {
    ESTADO_GASTOS.modalidades = [];
    ESTADO_GASTOS.sg_ugcs = [];
    ESTADO_GASTOS.fontes_agregadas = [];
    ESTADO_GASTOS.fontes = [];
    syncSelectPickerVal('gastos_f_modalidade', []);
    syncSelectPickerVal('gastos_f_ug', []);
    syncSelectPickerVal('gastos_f_fonte_agregada', []);
    atualizarOpcoesFontePorAgregada();
    window.carregarDadosGastosEstaduais();
  };

  window.filtrarPorModalidadeGastos = function (cod) {
    const idx = ESTADO_GASTOS.modalidades.indexOf(cod);
    if (idx >= 0) {
      ESTADO_GASTOS.modalidades.splice(idx, 1);
    } else {
      ESTADO_GASTOS.modalidades.push(cod);
    }
    syncSelectPickerVal('gastos_f_modalidade', ESTADO_GASTOS.modalidades);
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

    const anosTxt = labelAnosAtivos();
    const modLabel = ESTADO_GASTOS.modalidades.length
      ? `Modalidade(s) ${ESTADO_GASTOS.modalidades.join(', ')}`
      : 'todas as modalidades (40, 41, 50, 70 e 90)';

    cont.innerHTML = `
      <div class="grid grid-cols-1 lg:grid-cols-12 gap-5">
        <div class="lg:col-span-8 aurora-bento-narrative d-flex flex-column justify-content-center">
          <div class="d-flex align-items-center gap-2 mb-2.5">
            <span class="w-2 h-2 rounded-full bg-[#ff5a26]"></span>
            <span class="text-[11px] font-black uppercase tracking-wider text-[#c2410c]">Panorama Geral &middot; Exercício ${esc(anosTxt)}</span>
          </div>
          <p class="text-sm md:text-base text-slate-700 leading-relaxed mb-0 max-w-3xl text-start">
            No recorte de <strong>${esc(anosTxt)}</strong>, considerando ${esc(modLabel)}, o Estado liquidou <strong>${esc(fmtMoedaCompacta(kpis.valor_total))}</strong> (${esc(fmtMoeda(kpis.valor_total))}) junto a <strong>${esc(fmtInt(kpis.qtd_credores))} credores</strong>, alcançando <strong>${esc(fmtPct(kpis.pct_regionalizado, 1))}</strong> de regionalização municipal (${esc(fmtPct(kpis.pct_nao_regionalizado, 1))} não regionalizável). As transferências e parcerias (modalidades 40, 41, 50 e 70) somam <strong>${esc(fmtMoedaCompacta(transf.valor_liquidado))}</strong> (${esc(fmtPct(transf.pct_valor))}), enquanto a maior participação financeira está na <strong>${esc(topMod ? 'Mod. ' + topMod.codigo + ' (' + topMod.nome + ')' : '-')}</strong>${emendas.pct_valor ? `, com emendas parlamentares respondendo por <strong>${esc(fmtPct(emendas.pct_valor))}</strong> do valor liquidado` : ''}.
          </p>
        </div>
        <div class="lg:col-span-4 aurora-bento-highlights d-flex flex-column justify-content-center">
          <div class="text-[11px] font-black uppercase tracking-wider text-slate-600 mb-3">Destaques do Exercício</div>
          <div class="grid grid-cols-2 gap-4">
            <div>
              <div class="text-[11px] font-semibold text-slate-600">Exercício(s)</div>
              <div class="text-base font-black text-[#c2410c] mt-0.5">${esc(anosTxt)}</div>
            </div>
            <div>
              <div class="text-[11px] font-semibold text-slate-600">Total Liquidado</div>
              <div class="text-sm font-black text-slate-900 mt-0.5" title="${esc(fmtMoeda(kpis.valor_total))}">${esc(fmtMoedaCompacta(kpis.valor_total))}</div>
            </div>
            <div>
              <div class="text-[11px] font-semibold text-slate-600">Regionalizado (Mun.)</div>
              <div class="text-sm font-black text-slate-900 mt-0.5">${esc(fmtPct(kpis.pct_regionalizado, 1))}</div>
            </div>
            <div>
              <div class="text-[11px] font-semibold text-slate-600">Municípios Alcançados</div>
              <div class="text-sm font-black text-slate-900 mt-0.5">${esc(fmtInt(kpis.qtd_municipios))} entes</div>
            </div>
          </div>
        </div>
      </div>`;
  }

  window.toggleExpandirKPIsGastos = function () {
    const cards = document.querySelectorAll('.gastos-kpi-card');
    if (!cards.length) return;
    const expandido = !cards[0].classList.contains('is-expanded');
    cards.forEach(card => {
      card.classList.toggle('is-expanded', expandido);
      const btn = card.querySelector('.gastos-kpi-expand-toggle');
      if (btn) {
        btn.setAttribute('aria-expanded', String(expandido));
        const lbl = btn.querySelector('span');
        if (lbl) lbl.textContent = expandido ? 'Recolher análise' : 'Aprofundar análise';
      }
    });
  };

  function renderizarKPIsGastos(data) {
    const cont = document.getElementById('gastos_kpis_container');
    if (!cont) return;
    const k = data.kpis || {};
    const regMods = k.regionalizacao_por_modalidade || [];
    const credOrig = k.credores_por_origem || {};
    const dea = k.dea_breakdown || {};

    const formatVar = (pct) => {
      const v = Number(pct || 0);
      if (v > 0) return { txt: `+${fmtPct(v, 1)}`, cor: '#137440', badge: '↑ Crescimento' };
      if (v < 0) return { txt: `${fmtPct(v, 1)}`, cor: '#dc2626', badge: '↓ Redução' };
      return { txt: '0,0%', cor: '#64748b', badge: '↔ Estável' };
    };

    const vVal = formatVar(k.var_valor_pct);

    const anoUnico = ESTADO_GASTOS.anos.length === 1 ? ESTADO_GASTOS.anos[0] : 0;
    const antSuffix = anoUnico > 0 ? `Ant. (${anoUnico - 1}):` : 'Recorte:';

    const extraKPI1 = dea.disponivel
      ? `<div class="gastos-kpi-back-list">
          <div class="gastos-kpi-back-row">
            <span class="text-slate-600 fw-semibold">Despesa Regular</span>
            <span class="text-slate-900 fw-bold">${esc(fmtMoedaCompacta(dea.regular_valor))} <span class="text-slate-500 fw-normal">(${esc(fmtPct(dea.regular_pct, 1))})</span></span>
          </div>
          <div class="gastos-kpi-back-row">
            <span class="text-slate-600 fw-semibold">DEA (Exerc. Ant.)</span>
            <span class="text-[#c2410c] fw-bold">${esc(fmtMoedaCompacta(dea.dea_valor))} <span class="text-slate-500 fw-normal">(${esc(fmtPct(dea.dea_pct, 1))})</span></span>
          </div>
        </div>`
      : '<div class="text-xs text-slate-500">Sem abertura DEA disponível no recorte.</div>';

    const extraKPI2 = regMods.length
      ? `<div class="gastos-kpi-back-list">${regMods.map(m => `
          <div class="gastos-kpi-back-row">
            <span class="text-slate-600 fw-semibold">Mod. ${esc(m.codigo)}</span>
            <span class="text-slate-900 fw-bold">${esc(fmtPct(m.pct_regionalizado, 1))}</span>
          </div>`).join('')}</div>`
      : '<div class="text-xs text-slate-500">Sem dados por modalidade.</div>';

    const extraKPI3 = `
      <div class="gastos-kpi-back-list">
        <div class="gastos-kpi-back-row">
          <span class="text-slate-600 fw-semibold">Em PE</span>
          <span class="text-[#c2410c] fw-bold">${esc(fmtPct(credOrig.pe_pct, 1))} <span class="text-slate-500 fw-normal">(${esc(fmtInt(credOrig.pe_qtd))})</span></span>
        </div>
        <div class="gastos-kpi-back-row">
          <span class="text-slate-600 fw-semibold">Fora de PE</span>
          <span class="text-indigo-700 fw-bold">${esc(fmtPct(credOrig.fora_pe_pct, 1))} <span class="text-slate-500 fw-normal">(${esc(fmtInt(credOrig.fora_pe_qtd))})</span></span>
        </div>
        <div class="gastos-kpi-back-row">
          <span class="text-slate-600 fw-semibold">Não ident. / CPF</span>
          <span class="text-slate-700 fw-bold">${esc(fmtPct(credOrig.nao_ident_pct, 1))} <span class="text-slate-500 fw-normal">(${esc(fmtInt(credOrig.nao_ident_qtd))})</span></span>
        </div>
      </div>`;

    const extraKPI4 = regMods.length
      ? `<div class="gastos-kpi-back-list">${regMods.map(m => `
          <div class="gastos-kpi-back-row">
            <span class="text-slate-600 fw-semibold">Mod. ${esc(m.codigo)}</span>
            <span class="text-slate-900 fw-bold">${esc(fmtPct(m.pct_municipios, 1))} <span class="text-slate-500 fw-normal">(${esc(fmtInt(m.qtd_municipios))}/185)</span></span>
          </div>`).join('')}</div>`
      : '<div class="text-xs text-slate-500">Sem dados por modalidade.</div>';

    const cards = [
      {
        titulo: 'Valor Total Liquidado',
        icon: 'icon-dim-economia-recursos',
        cor: '#ff5a26',
        valor: fmtMoedaCompacta(k.valor_total),
        titleValor: fmtMoeda(k.valor_total),
        subtitulo: 'Liquidações no recorte ativo',
        antLabel: antSuffix,
        antVal: anoUnico > 0 ? fmtMoedaCompacta(k.valor_anterior) : `${ESTADO_GASTOS.anos.length} anos`,
        varTxt: anoUnico > 0 ? vVal.txt : '',
        varCor: vVal.cor,
        badge1: `PE · ${labelAnosAtivos()}`,
        badge2: anoUnico > 0 ? vVal.badge : 'Consolidado',
        alvo: 'sec_gastos_serie',
        extraHtml: extraKPI1
      },
      {
        titulo: 'Regionalização no Painel',
        icon: 'icon-nav-localidade-pin',
        cor: '#4f46e5',
        valor: fmtPct(k.pct_regionalizado, 1),
        titleValor: `${fmtMoeda(k.valor_regionalizado)} regionalizados aos municípios`,
        subtitulo: `Não regionalizável: ${fmtPct(k.pct_nao_regionalizado, 1)}`,
        antLabel: 'Valor Reg.:',
        antVal: fmtMoedaCompacta(k.valor_regionalizado),
        varTxt: '',
        varCor: '#64748b',
        badge1: `Reg.: ${fmtPct(k.pct_regionalizado, 1)}`,
        badge2: `N/Reg.: ${fmtPct(k.pct_nao_regionalizado, 1)}`,
        alvo: 'sec_gastos_mapa',
        extraHtml: extraKPI2
      },
      {
        titulo: 'Credores Atendidos',
        icon: 'icon-dim-habitacao-empresas',
        cor: '#0d9488',
        valor: fmtInt(k.qtd_credores),
        titleValor: `${fmtInt(k.qtd_credores)} credores únicos`,
        subtitulo: 'CNPJ / CPF liquidados no recorte',
        antLabel: 'Fonte:',
        antVal: 'Base Oficial',
        varTxt: '',
        varCor: '#64748b',
        badge1: '100% dos credores',
        badge2: 'CNPJ / CPF',
        alvo: 'sec_gastos_tabela',
        extraHtml: extraKPI3
      },
      {
        titulo: 'Municípios Beneficiados',
        icon: 'icon-nav-municipios',
        cor: '#d97706',
        valor: fmtInt(k.qtd_municipios),
        titleValor: `${fmtInt(k.qtd_municipios)} municípios`,
        subtitulo: 'Prefeituras, Fundos e Entidades',
        antLabel: 'Escopo:',
        antVal: 'Mod. 40, 41, 50, 70 e 90*',
        varTxt: '',
        varCor: '#64748b',
        badge1: 'Gastos nos Municípios',
        badge2: 'IBGE Municipal',
        alvo: 'sec_gastos_mapa',
        extraHtml: extraKPI4
      }
    ];

    cont.innerHTML = cards.map((c, idx) => `
      <div class="aurora-kpi-card kpi-compact gastos-kpi-card h-100" data-gastos-kpi-card="${idx}">
        <div class="aurora-kpi-header">
          <span class="text-slate-600 flex-1 pe-2">${esc(c.titulo)}</span>
          <div class="aurora-kpi-icon" style="background-color: ${c.cor}18 !important; color: ${c.cor} !important;">
            ${window.auroraIcon(c.icon)}
          </div>
        </div>
        <div class="aurora-kpi-body">
          <span class="aurora-kpi-number" title="${esc(c.titleValor)}">${esc(c.valor)}</span>
          <span class="aurora-kpi-subtitle text-truncate w-100">${esc(c.subtitulo)}</span>
        </div>
        <div class="aurora-kpi-footer">
          <div class="d-flex align-items-baseline gap-1.5 flex-wrap" style="min-width: 0; flex: 1;">
            <span class="text-slate-600" style="font-size: 0.75rem;">${esc(c.antLabel)}</span>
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
              <svg class="aurora-icon" style="color: #0c2854;" aria-hidden="true"><use href="#icon-nav-ir-para"></use></svg>
            </button>
          </div>
        </div>
        <button type="button" class="gastos-kpi-expand-toggle d-print-none" aria-expanded="false" onclick="window.toggleExpandirKPIsGastos()">
          <span>Aprofundar análise</span>
          <svg class="aurora-icon" aria-hidden="true"><use href="#icon-acao-expandir-dropdown"></use></svg>
        </button>
        <div class="gastos-kpi-extra">
          ${c.extraHtml}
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
      const meta = MOD_META[m.codigo] || { label: m.nome, badge: `MOD ${m.codigo}`, icon: 'icon-status-ponto-marcador', cor: '#ff5a26', bg: '#fff7ed' };
      const ativo = ESTADO_GASTOS.modalidades.includes(m.codigo);
      const corTexto = ({ '41': '#0f766e', '50': '#92400e', '90': '#9a3412' })[m.codigo] || meta.cor;
      const borderStyle = ativo ? 'border-color: #ff5a26 !important; box-shadow: 0 0 0 2px rgba(255,90,38,0.2) !important;' : '';

      return `
        <div class="aurora-combo-card cursor-pointer" style="${borderStyle}" onclick="window.filtrarPorModalidadeGastos('${esc(m.codigo)}')" title="Clique para filtrar pela Modalidade ${esc(m.codigo)}">
          <div>
            <div class="d-flex justify-content-between align-items-center gap-2 mb-2">
              <span class="badge rounded-pill text-[10px] font-black px-2.5 py-1 uppercase" style="background: ${meta.bg}; color: ${corTexto};">${esc(meta.badge)}</span>
              <div class="d-flex align-items-center gap-1.5">
                <span class="text-xs font-black" style="color: ${corTexto};">${esc(fmtPct(m.pct_valor))}</span>
                <div class="w-7 h-7 rounded-lg d-flex align-items-center justify-content-center" style="background: ${meta.bg}; color: ${meta.cor};">
                  ${window.auroraIcon(meta.icon, 'text-xs')}
                </div>
              </div>
            </div>
            <h4 class="font-black text-slate-900 text-sm mb-2">${esc(meta.label)}</h4>
            <div class="w-full bg-slate-100 rounded-full h-1.5 mb-3 overflow-hidden">
              <div class="h-1.5 rounded-full transition-colors" style="width: ${Math.min(100, Math.max(0, Number(m.pct_valor || 0)))}%; background-color: ${meta.cor};"></div>
            </div>
          </div>
          <div class="grid grid-cols-2 gap-2">
            <div class="aurora-combo-subkpi">
              <span class="aurora-combo-subkpi-label">Liquidado</span>
              <span class="aurora-combo-subkpi-value" title="${esc(fmtMoeda(m.valor_liquidado))}">${esc(fmtMoedaCompacta(m.valor_liquidado))}</span>
            </div>
            <div class="aurora-combo-subkpi">
              <span class="aurora-combo-subkpi-label">Participação</span>
              <span class="aurora-combo-subkpi-value">${esc(fmtPct(m.pct_valor))}</span>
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
            <span class="aurora-combo-subkpi-label">Total Liquidado</span>
            <span class="aurora-combo-subkpi-value" title="${esc(fmtMoeda(transf.valor_liquidado))}">${esc(fmtMoedaCompacta(transf.valor_liquidado))}</span>
          </div>
          <div class="aurora-combo-subkpi">
            <span class="aurora-combo-subkpi-label">Credores</span>
            <span class="aurora-combo-subkpi-value">${esc(fmtInt(transf.qtd_credores))}</span>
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

  function renderizarEmendasEFontes(data) {
    // 1. Seção Emendas Parlamentares (universo total, todas as modalidades inclusive Mod. 90)
    const emCont = document.getElementById('gastos_emendas_container');
    if (emCont) {
      const em = data.emendas || {};
      const emMods = em.por_modalidade || [];
      const pctEmVal = Number(em.pct_valor || 0);

      const cardResumoEmendas = `
        <div class="aurora-info-card">
          <div>
            <div class="d-flex justify-content-between align-items-center gap-2 mb-3">
              <div>
                <span class="text-[11px] font-black uppercase tracking-wider text-amber-700 d-block">01 &middot; Emendas Parlamentares</span>
                <h4 class="font-black text-slate-900 text-base mb-0">Total do Recorte (Todas as Modalidades)</h4>
              </div>
              <span class="badge bg-amber-100 text-amber-900 rounded-pill px-3 py-1.5 text-xs font-black">${esc(fmtPct(pctEmVal))}</span>
            </div>
            <div class="grid grid-cols-2 gap-3 mb-3">
              <div class="bg-slate-50 rounded-2xl p-3 border border-slate-100">
                <div class="text-[11px] font-bold uppercase text-slate-500">Valor em Emendas</div>
                <div class="text-xl font-black text-slate-900 mt-0.5" title="${esc(fmtMoeda(em.valor_emendas))}">${esc(fmtMoedaCompacta(em.valor_emendas))}</div>
                <div class="text-xs text-slate-500">${esc(fmtMoeda(em.valor_emendas))}</div>
              </div>
              <div class="bg-slate-50 rounded-2xl p-3 border border-slate-100">
                <div class="text-[11px] font-bold uppercase text-slate-500">Universo Total do Gasto</div>
                <div class="text-xl font-black text-slate-900 mt-0.5" title="${esc(fmtMoeda(em.universo_valor))}">${esc(fmtMoedaCompacta(em.universo_valor))}</div>
                <div class="text-xs text-slate-500">${esc(fmtMoeda(em.universo_valor))}</div>
              </div>
            </div>
            <div class="mb-3">
              <div class="d-flex justify-content-between text-xs font-bold text-slate-600 mb-1">
                <span>Participação das Emendas no Valor Liquidado</span>
                <span>${esc(fmtPct(pctEmVal))} do universo</span>
              </div>
              <div class="w-full bg-slate-100 rounded-full h-2 overflow-hidden">
                <div class="h-2 rounded-full bg-[#f59e0b]" style="width: ${Math.min(100, Math.max(0, pctEmVal))}%;"></div>
              </div>
            </div>
          </div>
          <div class="mt-2 border-t border-slate-100 pt-2 space-y-1.5">
            ${emMods.length ? emMods.map(item => `
              <div class="d-flex justify-content-between align-items-center text-xs py-1 border-b border-slate-100">
                <span class="font-bold text-slate-700">Modalidade ${esc(item.modalidade)}</span>
                <span class="text-slate-600"><strong>${esc(fmtMoedaCompacta(item.emenda_valor))}</strong> de ${esc(fmtMoedaCompacta(item.univ_valor))} (${esc(fmtPct(item.pct_valor))})</span>
              </div>
            `).join('') : '<div class="text-xs text-slate-500">Sem registros de emendas no recorte atual.</div>'}
          </div>
        </div>
      `;

      const cardChartEmendas = `
        <div class="aurora-info-card">
          <div>
            <div class="d-flex justify-content-between align-items-center gap-2 mb-2">
              <div>
                <span class="text-[11px] font-black uppercase tracking-wider text-[#c2410c] d-block">02 &middot; Comparativo por Modalidade</span>
                <h4 class="font-black text-slate-900 text-base mb-0">Emendas vs. Demais Despesas (R$)</h4>
              </div>
              <span class="badge bg-slate-100 text-slate-700 rounded-pill px-2.5 py-1 text-[11px] font-bold">40, 41, 50, 70 e 90</span>
            </div>
            <div id="gastos_chart_emendas_mod" style="width: 100%; height: 290px;"></div>
          </div>
        </div>
      `;

      emCont.innerHTML = cardResumoEmendas + cardChartEmendas;

      const domEm = document.getElementById('gastos_chart_emendas_mod');
      if (domEm && typeof echarts !== 'undefined') {
        if (!ESTADO_GASTOS.chartEmendasMod || ESTADO_GASTOS.chartEmendasMod.getDom() !== domEm) {
          ESTADO_GASTOS.chartEmendasMod = echarts.init(domEm);
        }
        if (!emMods.length) {
          window.renderizarEstadoVazioAurora(domEm, 'Sem dados de emendas', 'Nenhum registro no recorte atual.');
        } else {
          ESTADO_GASTOS.chartEmendasMod.setOption({
            tooltip: { trigger: 'axis', axisPointer: { type: 'shadow' }, valueFormatter: v => fmtMoeda(v) },
            legend: { top: 0, textStyle: { fontFamily: 'Jost, sans-serif', fontSize: 11 } },
            grid: { left: 60, right: 16, top: 36, bottom: 28 },
            xAxis: { type: 'category', data: emMods.map(m => `Mod. ${m.modalidade}`), axisLabel: { fontFamily: 'Jost, sans-serif', fontWeight: 700 } },
            yAxis: { type: 'value', axisLabel: { formatter: v => fmtMoedaCompacta(v), fontFamily: 'Jost, sans-serif' } },
            series: [
              { name: 'Emendas', type: 'bar', stack: 'tot', itemStyle: { color: '#f59e0b' }, data: emMods.map(m => Number(m.emenda_valor || 0)) },
              { name: 'Demais Despesas', type: 'bar', stack: 'tot', itemStyle: { color: '#cbd5e1' }, data: emMods.map(m => Math.max(0, Number(m.univ_valor || 0) - Number(m.emenda_valor || 0))) }
            ]
          }, true);
        }
      }
    }

    // 2. Seção Fontes de Recursos (todas as modalidades, agrupadas por fonte_agregada)
    const fCont = document.getElementById('gastos_fontes_container');
    if (fCont) {
      const fr = data.fontes_resumo || {};
      const grupos = fr.grupos || [];
      const topFontes = fr.top_fontes || [];

      const cardAgregadas = `
        <div class="aurora-info-card">
          <div>
            <div class="d-flex justify-content-between align-items-center gap-2 mb-3">
              <div>
                <span class="text-[11px] font-black uppercase tracking-wider text-[#c2410c] d-block">01 &middot; Origem Agregada</span>
                <h4 class="font-black text-slate-900 text-base mb-0">Composição por Fonte Agregada</h4>
              </div>
              <span class="badge bg-slate-100 text-slate-800 rounded-pill px-3 py-1 text-xs font-black">TOTAL: ${esc(fmtMoedaCompacta(fr.total_valor))}</span>
            </div>
            <div class="space-y-2.5">
              ${grupos.length ? grupos.map(g => `
                <div class="bg-slate-50 rounded-2xl px-3 py-2.5 border border-slate-100">
                  <div class="d-flex justify-content-between align-items-center gap-2 mb-1">
                    <div class="text-xs font-black text-slate-800 text-truncate">${esc(g.label)}</div>
                    <span class="badge bg-white border border-slate-200 text-slate-800 rounded-pill px-2.5 py-0.5 text-xs font-black flex-shrink-0">${esc(fmtPct(g.pct_valor))}</span>
                  </div>
                  <div class="d-flex justify-content-between text-[11px] text-slate-500 mb-1.5">
                    <span>Participação no recorte</span>
                    <strong class="text-slate-800">${esc(fmtMoedaCompacta(g.valor_liquidado))}</strong>
                  </div>
                  <div class="w-full bg-slate-200/70 rounded-full h-1.5 overflow-hidden">
                    <div class="h-1.5 rounded-full bg-[#ff5a26]" style="width: ${Math.min(100, Math.max(0, Number(g.pct_valor || 0)))}%;"></div>
                  </div>
                </div>
              `).join('') : '<div class="text-xs text-slate-500">Sem grupos de fontes no recorte atual.</div>'}
            </div>
          </div>
        </div>
      `;

      const cardTopFontes = `
        <div class="aurora-info-card">
          <div>
            <div class="d-flex justify-content-between align-items-center gap-2 mb-3">
              <div>
                <span class="text-[11px] font-black uppercase tracking-wider text-indigo-700 d-block">02 &middot; Fontes Detalhadas</span>
                <h4 class="font-black text-slate-900 text-base mb-0">Principais Fontes Individuais (Top 12)</h4>
              </div>
              <span class="badge bg-indigo-50 text-indigo-800 rounded-pill px-2.5 py-1 text-[11px] font-bold">${esc(fmtMoedaCompacta(fr.total_valor))}</span>
            </div>
            <div class="space-y-1.5" style="max-height: 320px; overflow-y: auto;">
              ${topFontes.length ? topFontes.map(f => `
                <div class="d-flex justify-content-between align-items-center text-xs py-1.5 border-b border-slate-100 gap-2">
                  <div style="min-width: 0;">
                    <div class="font-semibold text-slate-800 text-truncate" title="${esc(f.codigo + ' - ' + f.nome)}"><code class="text-[11px] text-slate-500">${esc(f.codigo)}</code> ${esc(f.nome)}</div>
                    <div class="text-[10px] text-slate-500">${esc(f.fonte_agregada || 'Outras')}</div>
                  </div>
                  <span class="font-black text-slate-900 flex-shrink-0">${esc(fmtMoedaCompacta(f.valor_liquidado))} (${esc(fmtPct(f.pct_valor, 1))})</span>
                </div>
              `).join('') : '<div class="text-xs text-slate-500">Sem fontes detalhadas no recorte.</div>'}
            </div>
          </div>
        </div>
      `;

      fCont.innerHTML = cardAgregadas + cardTopFontes;
    }
  }

  window.selecionarTemaRepassesGastos = function (chave) {
    ESTADO_GASTOS.temaSelecionado = ESTADO_GASTOS.temaSelecionado === chave ? '' : (chave || '');
    if (ESTADO_GASTOS.resumoAtual) {
      renderizarTematicoSecretarias(ESTADO_GASTOS.resumoAtual);
    }
  };

  function observarTabelaGastos(tabela) {
    const area = tabela?.closest('.gastos-rolagem');
    if (!area) return;
    const dica = area.previousElementSibling;
    const observador = new ResizeObserver(() => {
      dica.hidden = area.scrollWidth <= area.clientWidth;
    });
    observador.observe(area);
    observador.observe(tabela);
    return observador;
  }

  let observadorTematico;
  function renderizarTematicoSecretarias(data) {
    const cont = document.getElementById('gastos_tematico_container');
    if (!cont) return;
    const tem = data.tematico_secretarias || {};
    const secretarias = tem.secretarias || [];
    const topMunsConsolidado = tem.top_municipios || [];
    const topMunsPorTema = tem.top_municipios_por_tema || {};
    const modsOrdem = ['40', '41', '50', '70', '90'];

    const temaAtivo = ESTADO_GASTOS.temaSelecionado || '';
    const temaObjAtivo = secretarias.find(s => s.chave === temaAtivo) || null;
    const topMuns = temaAtivo && Array.isArray(topMunsPorTema[temaAtivo])
      ? topMunsPorTema[temaAtivo]
      : topMunsConsolidado;

    const totalTem = secretarias.reduce((acc, s) => acc + Number(s.valor_total || 0), 0);

    const cardSecretarias = `
      <div class="lg:col-span-7 aurora-info-card">
        <div class="d-flex justify-content-between align-items-center gap-2 mb-3 flex-wrap">
          <div>
            <span class="text-[11px] font-black uppercase tracking-wider text-[#c2410c] d-block">01 &middot; Liquidação por Tema e Modalidade</span>
            <h4 class="font-black text-slate-900 text-base mb-0">Secretarias Estratégicas &amp; Demais Temas</h4>
          </div>
          <span class="badge bg-orange-50 text-[#c2410c] rounded-pill px-3 py-1 text-xs font-black">TOTAL: ${esc(fmtMoedaCompacta(totalTem))}</span>
        </div>
        <p class="gastos-dica text-xs text-slate-600 d-print-none mb-2" hidden>Deslize para consultar as demais colunas.</p>
        <div class="table-responsive gastos-rolagem" tabindex="0" role="region" aria-label="Temas por modalidade">
          <table class="table table-sm table-hover align-middle text-xs mb-0">
            <thead class="table-light">
              <tr>
                <th style="min-width: 155px;">Tema</th>
                ${modsOrdem.map(m => `<th class="text-end" style="min-width: 78px;"><span class="inline-block w-2 h-2 rounded-full me-1" style="background:${MOD_META[m].cor};"></span>Mod. ${m}</th>`).join('')}
                <th class="text-end" style="min-width: 90px;">Total</th>
              </tr>
            </thead>
            <tbody>
              ${secretarias.map(s => {
                const isSel = temaAtivo === s.chave;
                const rowStyle = isSel ? 'background-color: #fff7ed; box-shadow: inset 3px 0 0 #ff5a26;' : '';
                const stackedSegs = modsOrdem.map(m => {
                  const pct = Number((s.pct_modalidade || {})[m] || 0);
                  if (pct <= 0) return '';
                  return `<div title="Mod. ${m}: ${fmtPct(pct, 1)}" style="width: ${pct}%; background-color: ${MOD_META[m].cor}; height: 100%;"></div>`;
                }).join('');

                return `
                  <tr class="cursor-pointer transition-colors" aria-selected="${isSel}" style="${rowStyle}" onclick="window.selecionarTemaRepassesGastos('${esc(s.chave)}')" title="Clique para filtrar Repasses Municipalizados por ${esc(s.sg_ugc)}">
                    <td>
                      <div class="d-flex align-items-center gap-1.5">
                        <span class="fw-bold text-slate-900">${esc(s.sg_ugc)}</span>
                        ${isSel ? '<span class="badge bg-[#ff5a26] text-white rounded-pill text-[9px] px-1.5 py-0.5">Ativo</span>' : ''}
                      </div>
                      <div class="text-[10px] text-slate-500 text-truncate" style="max-width: 175px;" title="${esc(s.subtitulo || '')}">${esc(s.subtitulo || '')}</div>
                      <div class="w-full bg-slate-100 rounded-full overflow-hidden d-flex mt-1" style="height: 4px; max-width: 150px;">
                        ${stackedSegs}
                      </div>
                    </td>
                    ${modsOrdem.map(m => {
                      const v = Number((s.por_modalidade || {})[m] || 0);
                      const pct = Number((s.pct_modalidade || {})[m] || 0);
                      return `
                        <td class="text-end ${v > 0 ? 'text-slate-700' : 'text-slate-300'}" title="${esc(fmtMoeda(v))} (${esc(fmtPct(pct, 1))})">
                          ${v > 0 ? `
                            <div class="fw-semibold">${esc(fmtMoedaCompacta(v))}</div>
                            <div class="text-[10px] text-slate-500">${esc(fmtPct(pct, 1))}</div>
                            <div class="w-full bg-slate-100 rounded-full overflow-hidden mt-0.5" style="height: 3px;">
                              <div style="width: ${Math.min(100, Math.max(2, pct))}%; background-color: ${MOD_META[m].cor}; height: 100%;"></div>
                            </div>
                          ` : '-'}
                        </td>
                      `;
                    }).join('')}
                    <td class="text-end fw-bold text-[#c2410c]" title="${esc(fmtMoeda(s.valor_total))}">${esc(fmtMoedaCompacta(s.valor_total))}</td>
                  </tr>
                `;
              }).join('')}
            </tbody>
          </table>
        </div>
        <div class="mt-3 pt-2 border-t border-slate-100 text-[11px] text-slate-500 d-flex justify-content-between align-items-center flex-wrap gap-2">
          <span>Clique em qualquer linha acima para filtrar os Repasses Municipalizados ao lado.</span>
          <span class="text-slate-400">Barras coloridas indicam % por modalidade em cada tema.</span>
        </div>
      </div>
    `;

    const badgeTema = temaObjAtivo ? temaObjAtivo.sg_ugc : '6 Secretarias';
    const cardTopMuns = `
      <div class="lg:col-span-5 aurora-info-card">
        <div class="d-flex justify-content-between align-items-center gap-2 mb-3 flex-wrap">
          <div>
            <span class="text-[11px] font-black uppercase tracking-wider text-indigo-700 d-block">02 &middot; Repasses Municipalizados</span>
            <h4 class="font-black text-slate-900 text-base mb-0">Top 10 Municípios Beneficiados</h4>
          </div>
          <div class="d-flex align-items-center gap-1.5">
            <span class="badge ${temaObjAtivo ? 'bg-orange-100 text-[#c2410c]' : 'bg-indigo-50 text-indigo-800'} rounded-pill px-2.5 py-1 text-[11px] font-bold">${esc(badgeTema)}</span>
            ${temaObjAtivo ? `<button type="button" class="btn btn-xs btn-outline-secondary rounded-pill px-2 py-0.5 text-[10px] fw-bold" onclick="window.selecionarTemaRepassesGastos('')" title="Voltar para visão consolidada">Ver todos</button>` : ''}
          </div>
        </div>
        ${topMuns.length ? `
          <div class="space-y-2">
            ${topMuns.map((m, idx) => {
              const ugTags = ['SECULT', 'SETUR', 'SECTI', 'SEDUH', 'SEE', 'SES']
                .filter(ug => Number((m.por_ug || {})[ug] || 0) > 0)
                .map(ug => `${ug}: ${fmtMoedaCompacta(m.por_ug[ug])}`)
                .join(' · ');
              return `
                <div class="d-flex justify-content-between align-items-center text-xs py-1.5 border-b border-slate-100 gap-2 cursor-pointer hover:bg-slate-50 rounded px-1" onclick="window.carregarDetalheMunicipioGastos && window.carregarDetalheMunicipioGastos('${esc(m.ibge6)}')" title="Clique para abrir o detalhamento de ${esc(m.municipio)} no mapa abaixo">
                  <div style="min-width: 0;">
                    <div class="fw-bold text-slate-800 text-truncate">
                      <span class="badge bg-slate-100 text-slate-600 rounded-pill me-1">${idx + 1}º</span>
                      ${esc(m.municipio)}
                    </div>
                    ${ugTags ? `<div class="text-[10px] text-slate-500 text-truncate" title="${esc(ugTags)}">${esc(ugTags)}</div>` : `<div class="text-[10px] text-slate-400">Filtro rápido: ${esc(badgeTema)}</div>`}
                  </div>
                  <span class="fw-bold text-slate-900 flex-shrink-0" title="${esc(fmtMoeda(m.valor_total))}">${esc(fmtMoedaCompacta(m.valor_total))}</span>
                </div>
              `;
            }).join('')}
          </div>
        ` : `<div class="text-xs text-slate-500">Sem repasses municipalizados identificados para ${esc(badgeTema)} no recorte ativo.</div>`}
      </div>
    `;

    cont.innerHTML = cardSecretarias + cardTopMuns;
    observadorTematico?.disconnect();
    observadorTematico = observarTabelaGastos(cont.querySelector('.gastos-rolagem table'));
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
        ? `Evolução mensal no recorte ${labelAnosAtivos()} por modalidade de despesa`
        : 'Evolução anual consolidada dos valores liquidados (R$) por modalidade';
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

    const series = modsOrder.map(cod => {
      const meta = MOD_META[cod];
      const mapPer = {};
      dados.filter(d => d.modalidade === cod).forEach(d => {
        mapPer[d.periodo] = Number(d.valor_liquidado || 0);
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
        valueFormatter: val => fmtMoeda(val)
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
          formatter: val => fmtMoedaCompacta(val)
        },
        splitLine: { lineStyle: { color: '#f1f5f9' } }
      },
      series: series
    }, true);
  }

  window.trocarMetricaSerieGastos = function () {
    ESTADO_GASTOS.metricaSerie = 'valor';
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

  function construirPayloadGastos() {
    return {
      anos: ESTADO_GASTOS.anos.map(Number),
      modalidades: ESTADO_GASTOS.modalidades,
      sg_ugcs: ESTADO_GASTOS.sg_ugcs,
      fontes_agregadas: ESTADO_GASTOS.fontes_agregadas,
      fontes: ESTADO_GASTOS.fontes
    };
  }

  window.carregarDadosGastosEstaduais = async function () {
    atualizarRecorteSticky();
    if (ESTADO_GASTOS.carregando) {
      ESTADO_GASTOS.atualizacaoPendente = true;
      return;
    }
    ESTADO_GASTOS.carregando = true;
    window.limparAlertaAurora('#gastos_alert_container');

    try {
      const payload = construirPayloadGastos();
      const resumo = await apiGastos('resumo', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(payload)
      });

      if (ESTADO_GASTOS.atualizacaoPendente) return;
      if (!resumo || !resumo.disponivel) {
        window.mostrarAlertaAurora('#gastos_alert_container', 'Base e-Fisco indisponível', resumo?.erro || 'Os dados de Gastos Estaduais não foram encontrados no ambiente.', window.carregarDadosGastosEstaduais);
        return;
      }

      ESTADO_GASTOS.resumoAtual = resumo;
      renderizarBentoGastos(resumo);
      renderizarKPIsGastos(resumo);
      renderizarModalidadesCombo(resumo);
      renderizarEmendasEFontes(resumo);
      renderizarTematicoSecretarias(resumo);
      renderizarSerieHistorica();

      // Hooks para Mapa, Efeito Econômico e Tabela Analítica
      if (typeof window.carregarMapaGastosEstaduais === 'function') window.carregarMapaGastosEstaduais(payload);
      if (typeof window.carregarEfeitoEconomicoGastosEstaduais === 'function') window.carregarEfeitoEconomicoGastosEstaduais(payload);
      if (typeof window.carregarDetalhamentoGastosEstaduais === 'function') window.carregarDetalhamentoGastosEstaduais(payload);
    } catch (e) {
      window.mostrarAlertaAurora('#gastos_alert_container', 'Erro ao carregar Gastos Estaduais', e.message || 'Falha de comunicação com o backend.', window.carregarDadosGastosEstaduais);
    } finally {
      ESTADO_GASTOS.carregando = false;
      if (ESTADO_GASTOS.atualizacaoPendente) {
        ESTADO_GASTOS.atualizacaoPendente = false;
        window.carregarDadosGastosEstaduais();
      }
    }
  };

  window.iniciarModuloGastosEstaduais = async function () {
    iniciarScrollspyGastos();
    window.limparAlertaAurora('#gastos_alert_container');

    try {
      const filtros = await apiGastos('filtros');
      if (!filtros || !filtros.disponivel) {
        window.mostrarAlertaAurora('#gastos_alert_container', 'Base e-Fisco não carregada', filtros?.mensagem || 'Verifique a disponibilidade da base de dados.');
        return;
      }

      ESTADO_GASTOS.todasFontes = filtros.fontes || [];

      const selAno = document.getElementById('gastos_f_ano');
      const selMod = document.getElementById('gastos_f_modalidade');
      const selUG = document.getElementById('gastos_f_ug');
      const selFA = document.getElementById('gastos_f_fonte_agregada');
      const selFonte = document.getElementById('gastos_f_fonte');

      if (selAno) {
        selAno.innerHTML = (filtros.anos || []).map(a => `<option value="${a}">${a}</option>`).join('');
        const anoDef = filtros.ano_padrao || (filtros.anos && filtros.anos[0]) || 0;
        ESTADO_GASTOS.anos = anoDef ? [Number(anoDef)] : [];
      }

      if (selMod) {
        selMod.innerHTML = (filtros.modalidades || []).map(m => `<option value="${esc(m.codigo)}">${esc(m.codigo)} - ${esc(m.nome)}</option>`).join('');
      }

      if (selUG) {
        selUG.innerHTML = (filtros.ugs || []).map(u => `<option value="${esc(u)}">${esc(u)}</option>`).join('');
      }

      if (selFA) {
        selFA.innerHTML = (filtros.fontes_agregadas || []).map(fa => `<option value="${esc(fa)}">${esc(fa)}</option>`).join('');
      }

      if (selFonte) {
        selFonte.innerHTML = ESTADO_GASTOS.todasFontes.map(f =>
          `<option value="${esc(f.codigo)}" data-subtext="${esc(f.fonte_agregada || '')}">${esc(f.codigo)} - ${esc(f.nome)}</option>`
        ).join('');
      }

      // Inicializar bootstrap-select exatamente uma vez após popular as opções (sem auto-init prévio)
      if (typeof $ !== 'undefined' && $.fn && $.fn.selectpicker) {
        const $pickers = $('#controles_gastos_estaduais .gastos-multi-select');
        $pickers.each(function () {
          const $p = $(this);
          if ($p.data('selectpicker')) {
            try { $p.selectpicker('destroy'); } catch (e) {}
          }
        });
        $pickers.selectpicker({ size: 8 });
        syncSelectPickerVal('gastos_f_ano', ESTADO_GASTOS.anos);

        $('#gastos_f_ano').off('changed.bs.select').on('changed.bs.select', function () {
          ESTADO_GASTOS.anos = getSelectPickerVals('gastos_f_ano').map(Number).filter(n => n > 0);
          window.carregarDadosGastosEstaduais();
        });
        $('#gastos_f_modalidade').off('changed.bs.select').on('changed.bs.select', function () {
          ESTADO_GASTOS.modalidades = getSelectPickerVals('gastos_f_modalidade');
          window.carregarDadosGastosEstaduais();
        });
        $('#gastos_f_ug').off('changed.bs.select').on('changed.bs.select', function () {
          ESTADO_GASTOS.sg_ugcs = getSelectPickerVals('gastos_f_ug');
          window.carregarDadosGastosEstaduais();
        });
        $('#gastos_f_fonte_agregada').off('changed.bs.select').on('changed.bs.select', function () {
          ESTADO_GASTOS.fontes_agregadas = getSelectPickerVals('gastos_f_fonte_agregada');
          atualizarOpcoesFontePorAgregada();
          window.carregarDadosGastosEstaduais();
        });
        $('#gastos_f_fonte').off('changed.bs.select').on('changed.bs.select', function () {
          ESTADO_GASTOS.fontes = getSelectPickerVals('gastos_f_fonte');
          window.carregarDadosGastosEstaduais();
        });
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
    if (ESTADO_GASTOS.chartEmendasMod && typeof ESTADO_GASTOS.chartEmendasMod.resize === 'function') {
      ESTADO_GASTOS.chartEmendasMod.resize();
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

  function labelModCurto(cod) {
    const c = String(cod == null ? '' : cod).trim();
    const resumos = {
      '40': 'Transf. a Municípios',
      '41': 'Fundo a Fundo',
      '50': 'Inst. Privadas s/ Fins Lucr.',
      '70': 'Consórcios Públicos',
      '90': 'Aplicações Diretas'
    };
    return resumos[c] ? `Mod. ${c} - ${resumos[c]}` : `Mod. ${c}`;
  }

  window.carregarDetalheMunicipioGastos = async function (ibge6) {
    const painel = document.getElementById('gastos_mapa_painel_municipio');
    if (!painel || !ibge6) return;
    ibge6Selecionado = ibge6;

    const selBusca = document.getElementById('gastos_mapa_busca_mun');
    if (selBusca && selBusca.value !== ibge6) selBusca.value = ibge6;

    painel.innerHTML = `<div class="d-flex align-items-center justify-content-center h-100 text-xs text-slate-500 gap-2 py-5"><svg class="aurora-icon aurora-icon-spin text-[#ff5a26]" aria-hidden="true"><use href="#icon-status-carregando"></use></svg>Carregando abertura de ${esc(ibge6)}...</div>`;

    const qs = new URLSearchParams({
      anos: (st.anos || []).join(','),
      modalidades: (st.modalidades || []).join(','),
      sg_ugcs: (st.sg_ugcs || []).join(','),
      fontes_agregadas: (st.fontes_agregadas || []).join(','),
      fontes: (st.fontes || []).join(',')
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
        <span class="font-bold text-slate-700">${esc(labelModCurto(m.modalidade))}</span>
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
            <div class="text-[11px] text-slate-500">
              ${esc(cr.categoria_ente)} &bull; ${esc(cr.natureza_juridica || '-')}
              ${Number(cr.valor_emendas || 0) > 0 ? `<span class="badge bg-amber-100 text-amber-900 rounded-pill ms-1 px-1.5 py-0.5 text-[10px] font-bold">Emenda: ${esc(fmtMoedaCompacta(cr.valor_emendas))}</span>` : ''}
            </div>
          </div>
          <div class="text-end flex-shrink-0">
            <div class="text-xs font-black text-slate-900">${esc(fmtMoedaCompacta(cr.valor_liquidado))}</div>
            <div class="text-[10px] font-bold text-slate-500">${esc(fmtPct(cr.pct_municipio))} &bull; ${esc((cr.modalidades || []).map(labelModCurto).join(' · '))}</div>
          </div>
        </div>
      </div>
    `).join('') : '<div class="text-xs text-slate-500">Sem credores detalhados.</div>';

    const temEmendaMun = Number(det.valor_emendas || 0) > 0;

    const popTxt = Number(det.populacao || 0) > 0
      ? `${fmtMoeda(det.valor_per_capita)}/hab. (${fmtInt(det.populacao)} hab.)`
      : '';

    painel.innerHTML = `
      <div>
        <div class="d-flex justify-content-between align-items-start gap-2 pb-2 mb-3 border-b border-slate-200">
          <div>
            <span class="text-[10px] font-black uppercase tracking-wider text-[#c2410c]">Detalhamento Municipal &middot; IBGE ${esc(det.ibge6)}</span>
            <h4 class="font-black text-slate-900 text-lg mb-0">${esc(det.municipio || ibge6)}</h4>
            ${popTxt ? `<div class="text-[11px] font-bold text-slate-500 mt-0.5">${esc(popTxt)}</div>` : ''}
          </div>
          <div class="text-end">
            <div class="text-base font-black text-orange-800" title="${esc(fmtMoeda(det.valor_total))}">${esc(fmtMoedaCompacta(det.valor_total))}</div>
            <div class="text-[11px] font-bold text-slate-500">${esc(fmtInt(credores.length))} recebedor(es)</div>
          </div>
        </div>

        ${temEmendaMun ? `
          <div class="d-flex justify-content-between align-items-center bg-amber-50 border border-amber-200 rounded-xl px-3 py-2 mb-3">
            <span class="text-xs font-bold text-amber-900"><svg class="aurora-icon me-1.5" aria-hidden="true"><use href="#icon-dim-fiscal-emendas"></use></svg>Emendas Parlamentares</span>
            <span class="text-xs font-black text-amber-900" title="${esc(fmtMoeda(det.valor_emendas))}">${esc(fmtMoedaCompacta(det.valor_emendas))} (${esc(fmtPct(det.pct_emendas))})</span>
          </div>
        ` : ''}

        <div class="mb-3">
          <div class="text-[11px] font-black uppercase tracking-wider text-slate-600 mb-1.5">1. Gastos por Modalidade</div>
          <div class="space-y-1">${modsHtml}</div>
        </div>

        <div class="mb-3">
          <div class="text-[11px] font-black uppercase tracking-wider text-slate-600 mb-1.5">2. Composição por Natureza do Recebedor</div>
          <div class="grid grid-cols-1 sm:grid-cols-2 gap-2">${catsHtml}</div>
        </div>

        <div>
          <div class="text-[11px] font-black uppercase tracking-wider text-slate-600 mb-1">Recebedores Sediados no Município (${esc(credores.length)})</div>
          <div>${credHtml}</div>
        </div>
      </div>
    `;
  };

  let ultimoGeoRaw = null;
  let ultimoMapaResp = null;

  function renderizarMapaGastosComModo() {
    if (!ultimoGeoRaw || !ultimoMapaResp || !ultimoMapaResp.disponivel) return;
    const mapaDom = document.getElementById('gastos_mapa_pe');
    const resumoBadge = document.getElementById('gastos_mapa_resumo_badge');
    const legendaEl = document.getElementById('gastos_mapa_legenda');
    const selBusca = document.getElementById('gastos_mapa_busca_mun');
    if (!mapaDom || typeof maplibregl === 'undefined') return;

    const lista = ultimoMapaResp.municipios || [];
    const tot = ultimoMapaResp.totais_mapa || {};
    const isPerCapita = st.modoMapa === 'per_capita';

    if (resumoBadge) {
      resumoBadge.innerHTML = `<svg class="aurora-icon text-[#ff5a26] me-1" aria-hidden="true"><use href="#icon-nav-municipios"></use></svg>${esc(fmtInt(tot.qtd_municipios))} municípios alcançados &bull; <span class="text-[#c2410c]">${esc(fmtMoedaCompacta(tot.valor_total))}</span>${isPerCapita ? ' <span class="text-slate-500">(exibindo R$/hab.)</span>' : ''}`;
    }

    if (selBusca) {
      const valAtual = selBusca.value || ibge6Selecionado;
      const ordNome = [...lista].sort((a, b) => (a.municipio || '').localeCompare(b.municipio || '', 'pt-BR'));
      selBusca.innerHTML = '<option value="">Selecionar município...</option>' +
        ordNome.map(m => {
          const valLabel = isPerCapita ? `${fmtMoeda(m.valor_per_capita)}/hab.` : fmtMoedaCompacta(m.valor_total);
          return `<option value="${esc(m.ibge6)}">${esc(m.municipio || m.ibge6)} (${esc(valLabel)})</option>`;
        }).join('');
      if (valAtual) selBusca.value = valAtual;
      selBusca.onchange = function () {
        if (this.value) window.carregarDetalheMunicipioGastos(this.value);
      };
    }

    const maxVal = (isPerCapita ? Number(tot.max_valor_per_capita || 1) : Number(tot.max_valor || 1)) || 1;
    const fmtLim = (v) => isPerCapita ? `${fmtMoeda(v)}/hab.` : fmtMoedaCompacta(v);

    const geo = {
      type: 'FeatureCollection',
      features: (ultimoGeoRaw.features || []).map(f => {
        const p = f.properties || {};
        const ibge6 = String(p.ibge6 || p.cod_ibge || '').trim().slice(0, 6);
        const m = munDadosByIBGE6[ibge6];
        const metricVal = m ? Number((isPerCapita ? m.valor_per_capita : m.valor_total) || 0) : 0;
        return {
          type: 'Feature',
          geometry: f.geometry,
          properties: {
            ...p,
            ibge6_clean: ibge6,
            mun_nome: (m && m.municipio) || p.municipio || p.nome || ibge6,
            metric_val: metricVal
          }
        };
      })
    };

    const q1 = maxVal * 0.1, q2 = maxVal * 0.3, q3 = maxVal * 0.6;
    if (legendaEl) {
      legendaEl.innerHTML = `
        <span><svg class="aurora-icon" style="color:#fff7ed;border:1px solid #cbd5e1;" aria-hidden="true"><use href="#icon-status-quadrado-marcador"></use></svg> Sem gasto</span>
        <span><svg class="aurora-icon" style="color:#fed7aa;" aria-hidden="true"><use href="#icon-status-quadrado-marcador"></use></svg> Até ${esc(fmtLim(q1))}</span>
        <span><svg class="aurora-icon" style="color:#fb923c;" aria-hidden="true"><use href="#icon-status-quadrado-marcador"></use></svg> Até ${esc(fmtLim(q2))}</span>
        <span><svg class="aurora-icon" style="color:#ea580c;" aria-hidden="true"><use href="#icon-status-quadrado-marcador"></use></svg> Até ${esc(fmtLim(q3))}</span>
        <span><svg class="aurora-icon" style="color:#9a3412;" aria-hidden="true"><use href="#icon-status-quadrado-marcador"></use></svg> &gt; ${esc(fmtLim(q3))}</span>
      `;
    }

    const fillExpr = [
      'case',
      ['<=', ['get', 'metric_val'], 0], '#f8fafc',
      ['<=', ['get', 'metric_val'], q1], '#fed7aa',
      ['<=', ['get', 'metric_val'], q2], '#fb923c',
      ['<=', ['get', 'metric_val'], q3], '#ea580c',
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
            popup.setLngLat(e.lngLat).setHTML(`<div class="p-1 text-xs"><strong>${esc(p.mun_nome)}</strong><br/><span class="text-slate-500">Sem gastos regionalizados no recorte</span></div>`).addTo(mapa);
            return;
          }
          const modChips = Object.entries(m.por_modalidade || {})
            .filter(([, v]) => Number(v) > 0)
            .map(([k, v]) => `${esc(labelModCurto(k))}: <strong>${esc(fmtMoedaCompacta(v))}</strong>`).join(' &bull; ');
          const topEntes = (m.top_entes || []).slice(0, 3)
            .map(te => `<div class="text-[10px] text-slate-600 text-truncate">&bull; ${esc(te.razao_social)}: <strong>${esc(fmtMoedaCompacta(te.valor_liquidado))}</strong></div>`).join('');

          const emendaMunHtml = Number(m.valor_emendas || 0) > 0
            ? `<div class="text-[10px] font-bold text-amber-800 bg-amber-50 border border-amber-200 rounded px-1.5 py-0.5 mb-1 d-inline-block"><svg class="aurora-icon me-1" aria-hidden="true"><use href="#icon-dim-fiscal-emendas"></use></svg>Emendas: ${esc(fmtMoedaCompacta(m.valor_emendas))} (${esc(fmtPct(m.pct_emendas))})</div>`
            : '';

          const perCapitaHtml = Number(m.populacao || 0) > 0
            ? `<div class="text-[11px] font-bold text-slate-700 mb-1">${esc(fmtMoeda(m.valor_per_capita))}/hab. <span class="text-slate-400 font-normal">(${esc(fmtInt(m.populacao))} hab.)</span></div>`
            : '';

          popup.setLngLat(e.lngLat).setHTML(`
            <div class="p-1.5" style="min-width: 225px; max-width: 290px;">
              <div class="text-xs font-black text-slate-900">${esc(m.municipio || p.mun_nome)}</div>
              <div class="text-sm font-black text-[#ff5a26]">${esc(fmtMoeda(m.valor_total))}</div>
              ${perCapitaHtml}
              ${emendaMunHtml}
              ${modChips ? `<div class="text-[10px] text-slate-600 mb-1">${modChips}</div>` : ''}
              ${topEntes ? `<div class="border-t border-slate-100 pt-1 mt-1">${topEntes}</div>` : ''}
              <div class="text-[10px] text-[#c2410c] font-bold mt-1">Clique para abrir o detalhamento</div>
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
  }

  window.trocarModoMapaGastos = function (modo) {
    st.modoMapa = modo === 'per_capita' ? 'per_capita' : 'total';
    document.getElementById('gastos_btn_mapa_total')?.classList.toggle('btn-primary', st.modoMapa === 'total');
    document.getElementById('gastos_btn_mapa_total')?.classList.toggle('btn-outline-secondary', st.modoMapa !== 'total');
    document.getElementById('gastos_btn_mapa_percapita')?.classList.toggle('btn-primary', st.modoMapa === 'per_capita');
    document.getElementById('gastos_btn_mapa_percapita')?.classList.toggle('btn-outline-secondary', st.modoMapa !== 'per_capita');
    renderizarMapaGastosComModo();
  };

  window.carregarMapaGastosEstaduais = async function (payload) {
    const mapaDom = document.getElementById('gastos_mapa_pe');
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

    ultimoGeoRaw = geoRaw;
    ultimoMapaResp = mapaResp;
    const lista = mapaResp.municipios || [];
    munDadosByIBGE6 = {};
    lista.forEach(m => { munDadosByIBGE6[m.ibge6] = m; });

    renderizarMapaGastosComModo();

    // Auto-seleciona o município selecionado anteriormente ou o 1º do ranking
    const alvo = (ibge6Selecionado && munDadosByIBGE6[ibge6Selecionado]) ? ibge6Selecionado : (lista[0] ? lista[0].ibge6 : '');
    if (alvo) {
      window.carregarDetalheMunicipioGastos(alvo);
    } else {
      const painel = document.getElementById('gastos_mapa_painel_municipio');
      if (painel) window.renderizarEstadoVazioAurora(painel, 'Sem gastos regionalizados', 'Nenhum município recebeu gasto regionalizado no recorte atual.');
    }
  };
})();

// ==========================================================================
// TABELA ANALÍTICA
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
  function fmtMoeda(n) { return Number(n || 0).toLocaleString('pt-BR', { style: 'currency', currency: 'BRL', minimumFractionDigits: 2, maximumFractionDigits: 2 }); }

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

    tbody.innerHTML = ultimosItensTabela.map(it => {
      const mesNum = parseInt(String(it.mes_liquidacao || '').replace(/\D/g, ''), 10) || 0;
      const modNum = parseInt(String(it.modalidade_despesa_cod || '').replace(/\D/g, ''), 10) || 0;
      const valNum = Number(it.valor_liquidado || 0);
      return `
      <tr>
        <td class="font-bold text-slate-700">${esc(it.chave_convenio)}</td>
        <td data-order="${mesNum}">${esc(it.mes_liquidacao)}</td>
        <td><span class="badge bg-slate-100 text-slate-700">${esc(it.sg_ugc)}</span></td>
        <td data-order="${modNum}"><span class="badge bg-orange-50 text-[#c2410c]">${esc(it.modalidade_despesa_cod)}</span></td>
        <td style="max-width: 240px;" class="text-truncate" title="${esc(it.gpoacaocad_nm + ' / ' + it.gposubcad_nm)}">${esc(it.gposubcad_nm || it.gpoacaocad_nm)}</td>
        <td style="max-width: 180px;" class="text-truncate" title="${esc(it.fonterecur_cd + ' - ' + it.fonterecur_nm)}">${esc(it.fonterecur_nm || it.fonterecur_cd)}</td>
        <td style="max-width: 220px;" class="text-truncate font-semibold" title="${esc(it.pessoa_nm_razao_social)}">${esc(it.pessoa_nm_razao_social)}</td>
        <td>${esc(it.uf_credor || '-')}</td>
        <td class="text-end font-black text-slate-900" data-order="${valNum}">${esc(fmtMoeda(valNum))}</td>
      </tr>
    `;
    }).join('');

    if (typeof $ !== 'undefined' && $.fn && $.fn.DataTable) {
      dataTableInst = $('#gastos_tabela_detalhamento').DataTable({
        paging: true,
        pageLength: 15,
        ordering: true,
        searching: false,
        order: [[8, 'desc']],
        language: { url: 'https://cdn.datatables.net/plug-ins/1.13.6/i18n/pt-BR.json' }
      });
    }
  };

  window.buscarDetalhamentoGastos = function () {
    window.carregarDetalhamentoGastosEstaduais({
      anos: (st.anos || []).map(Number),
      modalidades: st.modalidades || [],
      sg_ugcs: st.sg_ugcs || [],
      fontes_agregadas: st.fontes_agregadas || [],
      fontes: st.fontes || []
    });
  };

  window.exportarDetalhamentoCSVGastos = function () {
    if (!ultimosItensTabela.length) return;
    const cols = ['chave_convenio', 'ano', 'mes_liquidacao', 'sg_ugc', 'modalidade_despesa_cod', 'gpoacaocad_nm', 'gposubcad_nm', 'fonterecur_cd', 'fonterecur_nm', 'nu_documento_credor', 'pessoa_nm_razao_social', 'uf_credor', 'valor_liquidado'];
    const csvEscape = (v) => `"${String(v == null ? '' : v).replace(/"/g, '""')}"`;
    const formatValPtBR = (v) => Number(v || 0).toLocaleString('pt-BR', { minimumFractionDigits: 2, maximumFractionDigits: 2 });
    const linhas = [cols.join(';')].concat(
      ultimosItensTabela.map(r => cols.map(c => csvEscape(c === 'valor_liquidado' ? formatValPtBR(r[c]) : r[c])).join(';'))
    );
    const blob = new Blob(['\uFEFF' + linhas.join('\n')], { type: 'text/csv;charset=utf-8;' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = `gastos_estaduais_${(st.anos || []).join('_') || 'recorte'}.csv`;
    a.click();
    URL.revokeObjectURL(url);
  };
})();

// ==========================================================================
// MVP EFEITO ECONÔMICO: RETENÇÃO EM PE VS. VAZAMENTO INTERESTADUAL
// ==========================================================================
(function () {
  const st = window.ESTADO_GASTOS_ESTADUAIS;

  function esc(str) {
    return String(str == null ? '' : str)
      .replace(/&/g, '&amp;').replace(/</g, '&lt;')
      .replace(/>/g, '&gt;').replace(/"/g, '&quot;').replace(/'/g, '&#39;');
  }
  function fmtInt(n) { return Math.round(Number(n || 0)).toLocaleString('pt-BR'); }
  function fmtPct(n, dec = 1) { return Number(n || 0).toLocaleString('pt-BR', { minimumFractionDigits: dec, maximumFractionDigits: dec }) + '%'; }
  function fmtMoeda(n) { return Number(n || 0).toLocaleString('pt-BR', { style: 'currency', currency: 'BRL', minimumFractionDigits: 2, maximumFractionDigits: 2 }); }
  function fmtMoedaCompacta(n) {
    const v = Number(n || 0), abs = Math.abs(v);
    if (abs >= 1e9) return 'R$ ' + (v / 1e9).toLocaleString('pt-BR', { minimumFractionDigits: 2, maximumFractionDigits: 2 }) + ' bi';
    if (abs >= 1e6) return 'R$ ' + (v / 1e6).toLocaleString('pt-BR', { minimumFractionDigits: 2, maximumFractionDigits: 2 }) + ' mi';
    if (abs >= 1e3) return 'R$ ' + (v / 1e3).toLocaleString('pt-BR', { minimumFractionDigits: 1, maximumFractionDigits: 1 }) + ' mil';
    return 'R$ ' + v.toLocaleString('pt-BR', { minimumFractionDigits: 0, maximumFractionDigits: 0 });
  }

  async function apiEfeitoEcon(payload) {
    const bp = window.basePath || '';
    for (const u of [
      `${bp}/api/gastos-estaduais/efeito-economico`.replace(/\/+/g, '/'),
      `${bp}/gastos-estaduais/efeito-economico`.replace(/\/+/g, '/')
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

  window.carregarEfeitoEconomicoGastosEstaduais = async function (payload) {
    const cardsEl = document.getElementById('gastos_econ_cards');
    const domMod = document.getElementById('gastos_chart_econ_mod');
    const domUF = document.getElementById('gastos_chart_econ_uf');
    const critEl = document.getElementById('gastos_econ_criterio');
    if (!cardsEl) return;

    const data = await apiEfeitoEcon(payload);
    if (!data || !data.disponivel) return;

    const resumo = data.resumo_origem || [];
    const porMod = data.por_modalidade || [];
    const topUFs = data.top_ufs_fora || [];
    const topMunPE = data.top_municipios_pe || [];
    const porCrit = data.por_criterio || [];

    const estiloOrig = {
      'PE': { tag: '01 · Retenção Estadual (PE)', titulo: 'Estabelecimentos em PE', badge: 'bg-orange-100 text-[#c2410c]', bar: '#ff5a26' },
      'Fora de PE': { tag: '02 · Vazamento Interestadual', titulo: 'Estabelecimentos Fora de PE', badge: 'bg-indigo-100 text-indigo-800', bar: '#4f46e5' },
      'Não identificado': { tag: '03 · Sem UF Cadastrada', titulo: 'CPFs / Não Identificados', badge: 'bg-slate-100 text-slate-700', bar: '#94a3b8' }
    };

    cardsEl.innerHTML = resumo.map(r => {
      const est = estiloOrig[r.origem] || estiloOrig['Não identificado'];
      const detHtml = r.origem === 'PE'
        ? topMunPE.slice(0, 5).map(m => `<div class="d-flex justify-content-between text-xs py-1 border-b border-slate-100"><span class="font-semibold text-slate-700">${esc(m.municipio)}</span><span class="font-black text-slate-900">${esc(fmtMoedaCompacta(m.valor_liquidado))} (${esc(fmtPct(m.pct_valor))})</span></div>`).join('')
        : (r.origem === 'Fora de PE'
          ? topUFs.slice(0, 5).map(u => `<div class="d-flex justify-content-between text-xs py-1 border-b border-slate-100"><span class="font-semibold text-slate-700">${esc(u.uf)} (${esc(fmtInt(u.qtd_credores))} cred.)</span><span class="font-black text-slate-900">${esc(fmtMoedaCompacta(u.valor_liquidado))} (${esc(fmtPct(u.pct_valor))})</span></div>`).join('')
          : '<div class="text-xs text-slate-500">Inclui pessoas físicas ou registros sem UF na base cadastral.</div>');

      return `
        <div class="aurora-info-card">
          <div>
            <div class="d-flex justify-content-between align-items-center gap-2 mb-2">
              <span class="badge rounded-pill text-[10px] font-black px-2.5 py-1 uppercase ${est.badge}">${esc(est.tag)}</span>
              <span class="text-sm font-black text-slate-900">${esc(fmtPct(r.pct_valor))}</span>
            </div>
            <h4 class="font-black text-slate-900 text-base mb-1">${esc(est.titulo)}</h4>
            <div class="text-2xl font-black text-slate-900 mb-1" title="${esc(fmtMoeda(r.valor_liquidado))}">${esc(fmtMoedaCompacta(r.valor_liquidado))}</div>
            <div class="text-xs text-slate-500 mb-3">${esc(fmtInt(r.qtd_credores))} credores &bull; ${esc(fmtInt(r.qtd_subacoes))} subações</div>
            <div class="w-full bg-slate-100 rounded-full h-1.5 mb-3 overflow-hidden">
              <div class="h-1.5 rounded-full" style="width: ${Math.min(100, Math.max(0, Number(r.pct_valor || 0)))}%; background: ${est.bar};"></div>
            </div>
          </div>
          <details class="border-t border-slate-100 pt-2">
            <summary class="text-xs font-black text-[#c2410c] cursor-pointer select-none">Ver principais destaques</summary>
            <div class="mt-2">${detHtml || '<div class="text-xs text-slate-500">Sem registros.</div>'}</div>
          </details>
        </div>
      `;
    }).join('');

    if (domMod && typeof echarts !== 'undefined') {
      if (!st.chartsExtra.econMod || st.chartsExtra.econMod.getDom() !== domMod) {
        st.chartsExtra.econMod = echarts.init(domMod);
      }
      if (!porMod.length) {
        window.renderizarEstadoVazioAurora(domMod, 'Sem dados por modalidade', 'Nenhum registro encontrado no recorte.');
      } else {
        st.chartsExtra.econMod.setOption({
          tooltip: { trigger: 'axis', axisPointer: { type: 'shadow' }, valueFormatter: v => fmtMoeda(v) },
          legend: { top: 0, textStyle: { fontFamily: 'Jost, sans-serif', fontSize: 11 } },
          grid: { left: 16, right: 16, top: 36, bottom: 28, containLabel: true },
          xAxis: { type: 'category', data: porMod.map(m => `Mod. ${m.modalidade}`), axisLabel: { fontFamily: 'Jost, sans-serif', fontWeight: 700 } },
          yAxis: { type: 'value', axisLabel: { formatter: v => fmtMoedaCompacta(v), fontFamily: 'Jost, sans-serif' } },
          series: [
            { name: 'Pernambuco (PE)', type: 'bar', stack: 'tot', itemStyle: { color: '#ff5a26' }, data: porMod.map(m => m.valor_pe) },
            { name: 'Fora de PE', type: 'bar', stack: 'tot', itemStyle: { color: '#4f46e5' }, data: porMod.map(m => m.valor_fora_pe) },
            { name: 'Não identificado', type: 'bar', stack: 'tot', itemStyle: { color: '#cbd5e1' }, data: porMod.map(m => m.valor_nao_ident) }
          ]
        }, true);
      }
    }

    if (domUF && typeof echarts !== 'undefined') {
      if (!st.chartsExtra.econUF || st.chartsExtra.econUF.getDom() !== domUF) {
        st.chartsExtra.econUF = echarts.init(domUF);
      }
      if (!topUFs.length) {
        window.renderizarEstadoVazioAurora(domUF, 'Sem pagamentos fora de PE', 'Nenhum fornecedor sediado fora de PE neste recorte.');
      } else {
        const ord = [...topUFs].reverse();
        st.chartsExtra.econUF.setOption({
          tooltip: { trigger: 'axis', axisPointer: { type: 'shadow' }, valueFormatter: v => fmtMoeda(v) },
          grid: { left: 16, right: 24, top: 12, bottom: 28, containLabel: true },
          xAxis: { type: 'value', axisLabel: { formatter: v => fmtMoedaCompacta(v), fontFamily: 'Jost, sans-serif' } },
          yAxis: { type: 'category', data: ord.map(u => u.uf), axisLabel: { fontFamily: 'Jost, sans-serif', fontWeight: 700 } },
          series: [{
            type: 'bar',
            data: ord.map(u => ({
              value: u.valor_liquidado,
              itemStyle: { color: '#4f46e5', borderRadius: [0, 6, 6, 0] }
            }))
          }]
        }, true);
      }
    }

    if (critEl) {
      critEl.innerHTML = `
        <div class="d-flex justify-content-between align-items-center mb-3 flex-wrap gap-2">
          <div>
            <h4 class="font-black text-slate-800 text-sm uppercase tracking-tight mb-0">Cruzamento: Execução Regionalizada &times; Origem do Fornecedor</h4>
            <p class="text-xs text-slate-500 mb-0">Como cada critério de alocação territorial se distribui entre estabelecimentos sediados em PE e fora de PE</p>
          </div>
          <span class="badge bg-orange-50 text-[#c2410c] rounded-pill px-3 py-1 text-xs font-black">Total: ${esc(fmtMoedaCompacta(data.valor_total))}</span>
        </div>
        <div class="table-responsive">
          <table class="table table-sm table-hover align-middle text-xs mb-0">
            <thead class="table-light">
              <tr>
                <th>Critério de Regionalização</th>
                <th class="text-end">PE (Retenção)</th>
                <th class="text-end">Fora de PE</th>
                <th class="text-end">Não Identificado</th>
                <th class="text-end">Total</th>
                <th class="text-end">% Retenção PE</th>
              </tr>
            </thead>
            <tbody>
              ${porCrit.length ? porCrit.map(c => `
                <tr>
                  <td class="fw-bold text-slate-800">${esc(c.criterio)}</td>
                  <td class="text-end fw-semibold text-[#c2410c]" title="${esc(fmtMoeda(c.valor_pe))}">${esc(fmtMoedaCompacta(c.valor_pe))}</td>
                  <td class="text-end fw-semibold text-indigo-700" title="${esc(fmtMoeda(c.valor_fora_pe))}">${esc(fmtMoedaCompacta(c.valor_fora_pe))}</td>
                  <td class="text-end text-slate-500" title="${esc(fmtMoeda(c.valor_nao_ident))}">${esc(fmtMoedaCompacta(c.valor_nao_ident))}</td>
                  <td class="text-end fw-bold text-slate-900" title="${esc(fmtMoeda(c.valor_total))}">${esc(fmtMoedaCompacta(c.valor_total))}</td>
                  <td class="text-end">
                    <span class="badge bg-orange-50 text-[#c2410c] rounded-pill px-2 py-0.5 font-black">${esc(fmtPct(c.pct_pe))}</span>
                  </td>
                </tr>
              `).join('') : '<tr><td colspan="6" class="text-center text-slate-500 py-3">Sem dados no recorte atual.</td></tr>'}
            </tbody>
          </table>
        </div>
      `;
    }
  };
})();
