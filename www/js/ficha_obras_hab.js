// www/js/ficha_obras_hab.js
// Bloco resumido de Habitação, Construção Civil (CNO) e Obras Federais (ObrasGov) na Ficha Municipal.
// Padrão visual e estrutural idêntico ao de Gastos Estaduais (cards expansíveis + Nota de Escopo do Painel).

(function () {
  let reqSeq = 0;
  let ultimoIbge6 = '';
  let anoIni = '2023';
  let anoFim = '2026';

  function bp() {
    return window.basePath || '';
  }

  function esc(s) {
    return String(s == null ? '' : s)
      .replace(/&/g, '&amp;')
      .replace(/</g, '&lt;')
      .replace(/>/g, '&gt;')
      .replace(/"/g, '&quot;')
      .replace(/'/g, '&#39;');
  }

  function fmtInt(v) {
    if (v === null || v === undefined || isNaN(Number(v))) return '-';
    return Math.round(Number(v)).toLocaleString('pt-BR');
  }

  function fmtMoedaCurta(v) {
    const n = Number(v || 0);
    if (!isFinite(n) || n === 0) return 'R$ 0';
    if (Math.abs(n) >= 1e9) return 'R$ ' + (n / 1e9).toLocaleString('pt-BR', { maximumFractionDigits: 2 }) + ' bi';
    if (Math.abs(n) >= 1e6) return 'R$ ' + (n / 1e6).toLocaleString('pt-BR', { maximumFractionDigits: 2 }) + ' mi';
    if (Math.abs(n) >= 1e3) return 'R$ ' + (n / 1e3).toLocaleString('pt-BR', { maximumFractionDigits: 1 }) + ' mil';
    return 'R$ ' + n.toLocaleString('pt-BR', { maximumFractionDigits: 0 });
  }

  function fmtPct(v) {
    if (v === null || v === undefined || isNaN(Number(v))) return '-';
    return Number(v).toLocaleString('pt-BR', { minimumFractionDigits: 1, maximumFractionDigits: 1 }) + '%';
  }

  function icone(id) {
    return `<svg class="aurora-icon" aria-hidden="true"><use href="#${esc(id)}"></use></svg>`;
  }

  function injetarEstilosOH() {
    if (document.getElementById('oh_kpi_styles')) return;
    const style = document.createElement('style');
    style.id = 'oh_kpi_styles';
    style.textContent = `
      .oh-kpi-card .aurora-kpi-header { color: #475569; text-transform: none; letter-spacing: normal; font-size: .78rem; }
      .oh-kpi-expand-toggle {
        display: flex; align-items: center; justify-content: space-between; width: 100%;
        border: 0; background: transparent; padding: .5rem 0 0; margin-top: .5rem;
        border-top: 1px solid #f1f5f9; font-size: .75rem; font-weight: 700;
        color: var(--aurora-orange-dark, #c2410c); cursor: pointer; text-align: left;
      }
      .oh-kpi-expand-toggle svg { transition: transform .2s ease; }
      .oh-kpi-card.is-expanded .oh-kpi-expand-toggle svg { transform: rotate(180deg); }
      .oh-kpi-card:not(.is-expanded) .oh-kpi-extra { display: none !important; }
      .oh-kpi-extra { padding-top: .5rem; }
      .oh-kpi-back-list { display: flex; flex-direction: column; gap: .3rem; }
      .oh-kpi-back-row {
        display: flex; align-items: center; justify-content: space-between; gap: .5rem;
        font-size: .73rem; line-height: 1.25; border-bottom: 1px dashed #e2e8f0; padding-bottom: .2rem;
      }
      .oh-kpi-back-row:last-child { border-bottom: 0; padding-bottom: 0; }
      .oh-kpi-subhead { font-size: .68rem; font-weight: 800; text-transform: uppercase; letter-spacing: .04em; color: #64748b; margin-top: .45rem; margin-bottom: .15rem; }
    `;
    document.head.appendChild(style);
  }

  function rowKV(label, val, clsVal) {
    return `<div class="oh-kpi-back-row">
      <span class="text-slate-600 fw-semibold">${esc(label)}</span>
      <span class="${esc(clsVal || 'text-slate-900')} fw-bold text-end">${val}</span>
    </div>`;
  }

  function opcoesAnos(sel) {
    let html = `<option value="" ${sel === '' ? 'selected' : ''}>Todos</option>`;
    for (let y = 2026; y >= 2008; y--) {
      html += `<option value="${y}" ${String(sel) === String(y) ? 'selected' : ''}>${y}</option>`;
    }
    return html;
  }

  function cardOH(c, grupo) {
    return `
      <div class="aurora-kpi-card kpi-compact oh-kpi-card h-100" data-oh-grupo="${esc(grupo)}">
        <div class="aurora-kpi-header">
          <span class="text-slate-600 flex-1 pe-2">${esc(c.titulo)}</span>
          <div class="aurora-kpi-icon" style="background-color: ${c.cor}18 !important; color: ${c.cor} !important;">
            ${icone(c.icon)}
          </div>
        </div>
        <div class="aurora-kpi-body">
          <span class="aurora-kpi-number" title="${esc(c.titleValor || c.valor)}">${esc(c.valor)}</span>
          <span class="aurora-kpi-subtitle text-truncate w-100">${esc(c.subtitulo)}</span>
        </div>
        <div class="aurora-kpi-footer">
          <div class="d-flex align-items-baseline gap-1.5 flex-wrap" style="min-width: 0; flex: 1;">
            <span class="text-slate-600" style="font-size: 0.74rem;">${esc(c.footerLabel)}</span>
            <span class="fw-bold text-slate-700" style="font-size: 0.76rem;">${esc(c.footerVal)}</span>
          </div>
        </div>
        <div class="aurora-kpi-actions">
          <div class="d-flex align-items-center gap-1.5 flex-wrap">
            <span class="badge bg-slate-100 text-slate-700 rounded-pill text-[10px] font-bold px-2 py-1">${esc(c.badge1)}</span>
            ${c.badge2 ? `<span class="badge bg-orange-50 text-[#c2410c] rounded-pill text-[10px] font-bold px-2 py-1">${esc(c.badge2)}</span>` : ''}
          </div>
        </div>
        <button type="button" class="oh-kpi-expand-toggle d-print-none" aria-expanded="false" onclick="window.fichaOhToggleExpandir('${esc(grupo)}')">
          <span>Aprofundar análise</span>
          ${icone('icon-acao-expandir-dropdown')}
        </button>
        <div class="oh-kpi-extra">
          ${c.extraHtml}
        </div>
      </div>`;
  }

  function renderizarCorpo(d) {
    const body = document.getElementById('ficha_obras_hab_body');
    if (!body || !d) return;
    injetarEstilosOH();

    const mcmv = d.mcmv_projetos || {};
    const sehab = d.sehab || {};
    const perpart = d.perpart || {};
    const og = d.obrasgov || {};
    const h3 = d.contexto_h3 || {};
    const disp = d.disponibilidade || {};
    const cnoDet = d.cno_detalhe || {};
    const popDet = cnoDet.popular || {};
    const mercDet = cnoDet.mercado || {};
    const urbDet = cnoDet.urbanizacao || {};

    const cnoMap = {};
    (d.cno || []).forEach((r) => { cnoMap[r.segmento] = r; });

    const temMCMV = Boolean(disp.v_mcmv_projects);
    const temSEHAB = Boolean(disp.v_sehab_hab);
    const temCNO = Boolean(disp.v_cno_pe);
    const temOG = Boolean(disp.v_obrasgov_pe);
    const temH3 = Boolean(disp.v_painel_obras_h3);

    const cnoPop = popDet.total ?? (cnoMap.popular?.obras || 0);
    const cnoMerc = mercDet.total ?? ((cnoMap.mercado_unifam?.obras || 0) + (cnoMap.mercado_multifam?.obras || 0));
    const cnoUrb = urbDet.total ?? (cnoMap.urbanizacao_4213800?.obras || 0);
    const perpartTxt = !disp.v_perpart_pe ? 'n.d.' : (Number(perpart.registros || 0) > 0 ? fmtInt(perpart.titulos) : 'n.d.');
    const periodoTxt = (anoIni || anoFim) ? `${anoIni || 'início'}–${anoFim || 'atual'}` : 'série completa';
    const cnoPeriodoTxt = d.cno_filtro_ano_ativo === false ? 's/ filtro anual' : periodoTxt;

    const agRows = (mcmv.por_agente || []).map((a) =>
      rowKV(a.agente || 'Outros', `${fmtInt(a.uh_contratadas)} UH`)
    ).join('');
    const modRows = (mcmv.por_modalidade || []).map((m) =>
      rowKV(m.modalidade || 'Não inf.', `${fmtInt(m.uh_contratadas)} UH`)
    ).join('');

    const row1 = [
      {
        titulo: 'MCMV — UH Contratadas',
        icon: 'icon-nav-inicio',
        cor: '#ff5a26',
        valor: temMCMV ? fmtInt(mcmv.uh_contratadas) : 'n.d.',
        subtitulo: temMCMV ? 'Empreendimentos federais (dedup.)' : 'Base MCMV não disponível',
        footerLabel: 'Entregues:',
        footerVal: temMCMV ? `${fmtInt(mcmv.uh_entregues)} · ${fmtMoedaCurta(mcmv.valor_contratado)}` : '-',
        badge1: periodoTxt,
        badge2: temMCMV ? `${fmtInt(mcmv.projetos)} proj.` : '',
        extraHtml: `<div class="oh-kpi-back-list">
          ${rowKV('UH contratadas', fmtInt(mcmv.uh_contratadas))}
          ${rowKV('UH entregues', fmtInt(mcmv.uh_entregues), 'text-emerald-700')}
          ${rowKV('UH em andamento', fmtInt(mcmv.uh_pendentes), 'text-amber-700')}
          ${rowKV('UH canceladas', fmtInt(mcmv.uh_canceladas), 'text-rose-700')}
          ${rowKV('Valor contratado', esc(fmtMoedaCurta(mcmv.valor_contratado)))}
          ${rowKV('Valor desembolsado', esc(fmtMoedaCurta(mcmv.valor_desembolsado)))}
        </div>
        ${agRows ? `<div class="oh-kpi-subhead">Agente Financeiro</div><div class="oh-kpi-back-list">${agRows}</div>` : ''}
        ${modRows ? `<div class="oh-kpi-subhead">Modalidade</div><div class="oh-kpi-back-list">${modRows}</div>` : ''}`
      },
      {
        titulo: 'Morar Bem PE / SEHAB (UH)',
        icon: 'icon-dim-social-protecao',
        cor: '#0d9488',
        valor: temSEHAB ? fmtInt(sehab.uh) : 'n.d.',
        subtitulo: temSEHAB ? 'Carteira estadual de habitação' : 'Base SEHAB não disponível',
        footerLabel: 'Registros:',
        footerVal: temSEHAB ? fmtInt(sehab.projetos) : '-',
        badge1: 'Estadual',
        badge2: 'Inclui FAR/MCMV',
        extraHtml: `<div class="oh-kpi-back-list">
          ${rowKV('Unidades (UH)', fmtInt(sehab.uh))}
          ${rowKV('Projetos / registros', fmtInt(sehab.projetos))}
          ${rowKV('Sobreposição', 'Inclui parcerias MCMV')}
        </div>`
      },
      {
        titulo: 'REURB / PERPART (Títulos)',
        icon: 'icon-nav-localidade-pin',
        cor: '#64748b',
        valor: perpartTxt,
        subtitulo: disp.v_perpart_pe ? (Number(perpart.registros || 0) > 0 ? 'Titulação fundiária (não é obra)' : 'Sem registro mun. identificado') : 'Base PERPART não disponível',
        footerLabel: 'Registros:',
        footerVal: fmtInt(perpart.registros),
        badge1: 'REURB',
        badge2: 'Baixa completude',
        extraHtml: `<div class="oh-kpi-back-list">
          ${rowKV('Títulos', fmtInt(perpart.titulos))}
          ${rowKV('Mulheres tituladas', fmtInt(perpart.mulheres))}
          ${rowKV('Registros c/ município', fmtInt(perpart.registros))}
          ${rowKV('Natureza', 'Titulação (não obra nova)')}
        </div>`
      },
      {
        titulo: 'ObrasGov Infraestrutura',
        icon: 'icon-dim-infraestrutura-obras',
        cor: '#2563eb',
        valor: temOG ? fmtInt(og.total_infra) : 'n.d.',
        subtitulo: temOG ? 'Projetos federais (exc. habitação)' : 'Base ObrasGov não disponível',
        footerLabel: 'Previsto:',
        footerVal: temOG ? fmtMoedaCurta(og.valor_previsto) : '-',
        badge1: periodoTxt,
        badge2: 'R$ nominais',
        extraHtml: `<div class="oh-kpi-back-list">
          ${rowKV('Em execução', fmtInt(og.em_execucao), 'text-blue-700')}
          ${rowKV('Concluídas', fmtInt(og.concluidas), 'text-emerald-700')}
          ${rowKV('Paralisadas', fmtInt(og.paralisadas), 'text-rose-700')}
          ${rowKV('Valor previsto', esc(fmtMoedaCurta(og.valor_previsto)))}
          ${rowKV('Valor pago', esc(fmtMoedaCurta(og.valor_pago)))}
          ${rowKV('Exec. física média', esc(fmtPct(og.exec_fisica_media)))}
        </div>`
      }
    ];

    const row2 = [
      {
        titulo: 'CNO — Habitação Popular',
        icon: 'icon-nav-inicio',
        cor: '#ea580c',
        valor: temCNO ? fmtInt(cnoPop) : 'n.d.',
        subtitulo: temCNO ? 'Casa e conj. hab. popular' : 'Base CNO não disponível',
        footerLabel: 'Área wins.:',
        footerVal: `${fmtInt(popDet.area_m2_wins || cnoMap.popular?.area_m2_wins || 0)} m²`,
        badge1: cnoPeriodoTxt,
        badge2: '3 categorias',
        extraHtml: `<div class="oh-kpi-subhead">Destinação</div>
        <div class="oh-kpi-back-list">
          ${rowKV('Casa popular', fmtInt(popDet.casa_popular))}
          ${rowKV('Conj. hab. popular', fmtInt(popDet.conj_hab_popular))}
        </div>
        <div class="oh-kpi-subhead">Tipo de intervenção</div>
        <div class="oh-kpi-back-list">
          ${rowKV('Obra Nova', fmtInt(popDet.obra_nova))}
          ${rowKV('Existente', fmtInt(popDet.existente))}
          ${rowKV('Reforma', fmtInt(popDet.reforma))}
        </div>`
      },
      {
        titulo: 'CNO — Mercado Privado',
        icon: 'icon-dim-habitacao-empresas',
        cor: '#0284c7',
        valor: temCNO ? fmtInt(cnoMerc) : 'n.d.',
        subtitulo: temCNO ? 'Residencial uni e multifamiliar' : 'Base CNO não disponível',
        footerLabel: 'Área wins.:',
        footerVal: `${fmtInt(mercDet.area_m2_wins || 0)} m²`,
        badge1: cnoPeriodoTxt,
        badge2: '3 categorias',
        extraHtml: `<div class="oh-kpi-subhead">Destinação</div>
        <div class="oh-kpi-back-list">
          ${rowKV('Resid. unifamiliar', fmtInt(mercDet.unifamiliar ?? cnoMap.mercado_unifam?.obras))}
          ${rowKV('Resid. multifamiliar', fmtInt(mercDet.multifamiliar ?? cnoMap.mercado_multifam?.obras))}
        </div>
        <div class="oh-kpi-subhead">Tipo de intervenção</div>
        <div class="oh-kpi-back-list">
          ${rowKV('Obra Nova', fmtInt(mercDet.obra_nova))}
          ${rowKV('Existente', fmtInt(mercDet.existente))}
          ${rowKV('Reforma', fmtInt(mercDet.reforma))}
        </div>`
      },
      {
        titulo: 'CNO — Urbanização',
        icon: 'icon-nav-regioes',
        cor: '#4f46e5',
        valor: temCNO ? fmtInt(cnoUrb) : 'n.d.',
        subtitulo: temCNO ? 'CNAE 4213-8/00 (obras públicas)' : 'Base CNO não disponível',
        footerLabel: 'Recorte:',
        footerVal: cnoPeriodoTxt,
        badge1: '4213-8/00',
        badge2: '3 categorias',
        extraHtml: `<div class="oh-kpi-subhead">Tipo de intervenção (4213-8/00)</div>
        <div class="oh-kpi-back-list">
          ${rowKV('Obra Nova', fmtInt(urbDet.obra_nova))}
          ${rowKV('Existente', fmtInt(urbDet.existente))}
          ${rowKV('Reforma', fmtInt(urbDet.reforma))}
        </div>`
      },
      {
        titulo: 'Contexto H3 (FCU / Rural)',
        icon: 'icon-nav-localidade-pin',
        cor: '#9333ea',
        valor: temH3 ? `${fmtPct(h3.pct_pop_fcu)} / ${fmtPct(h3.pct_pop_rural)}` : 'n.d.',
        subtitulo: temH3 ? 'População estimada em FCU / rural' : 'Painel H3 não disponível',
        footerLabel: 'Descomp. RD:',
        footerVal: temH3 ? `${fmtInt(h3.n_hex_descompasso_rd)} hex Q1–Q2` : '-',
        badge1: 'Censo 2022',
        badge2: `${fmtInt(h3.n_hexagonos)} hex`,
        extraHtml: `<div class="oh-kpi-back-list">
          ${rowKV('Hexágonos H3', fmtInt(h3.n_hexagonos))}
          ${rowKV('População estimada', fmtInt(h3.pop_total_h3))}
          ${rowKV('Escolas no entorno', fmtInt(h3.n_escolas))}
          ${rowKV('Hospitais SUS', fmtInt(h3.n_hospitais_sus))}
          ${rowKV('Sistemas Compesa', fmtInt(h3.n_sistemas_compesa))}
        </div>`
      }
    ];

    body.innerHTML = `
      <div class="d-flex justify-content-between align-items-center flex-wrap gap-2 mb-3">
        <div class="d-flex align-items-center gap-1.5 flex-wrap bg-orange-50/70 rounded-pill px-2.5 py-1 border border-orange-200">
          <span class="text-xs fw-bold text-slate-600">Período:</span>
          <select id="ficha_oh_ano_ini" class="form-select form-select-sm w-auto border-0 bg-transparent py-0 text-xs font-bold" onchange="window.fichaOhMudarPeriodo(this.value, document.getElementById('ficha_oh_ano_fim').value)">
            ${opcoesAnos(anoIni)}
          </select>
          <span class="text-xs text-slate-500">a</span>
          <select id="ficha_oh_ano_fim" class="form-select form-select-sm w-auto border-0 bg-transparent py-0 text-xs font-bold" onchange="window.fichaOhMudarPeriodo(document.getElementById('ficha_oh_ano_ini').value, this.value)">
            ${opcoesAnos(anoFim)}
          </select>
        </div>
        <span class="badge bg-slate-100 text-slate-600 border border-slate-200 rounded-pill text-[10px]">${esc(periodoTxt)}</span>
      </div>
      <div class="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-3 mb-3">
        ${row1.map((c) => cardOH(c, 'ficha_r1')).join('')}
      </div>
      <div class="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-3">
        ${row2.map((c) => cardOH(c, 'ficha_r2')).join('')}
      </div>
      <div class="alert border border-amber-200 bg-amber-50/70 rounded-xl px-4 py-3 mt-3 mb-0 d-flex align-items-start gap-3" role="note">
        <span class="text-amber-700 mt-0.5 flex-shrink-0">${icone('icon-status-informacao')}</span>
        <div class="text-xs text-slate-700 leading-relaxed flex-1">
          <strong class="text-slate-900">Nota de Escopo do Painel:</strong> As fontes são exibidas <strong>separadamente para evitar dupla contagem</strong> (o CNO já captura ~79–89% de MCMV, SEHAB e CEHAB). Áreas do CNO são limitadas a 100.000 m²/obra e valores monetários estão em <strong>R$ nominais</strong>.
          <details class="mt-2">
            <summary class="fw-bold text-[#c2410c] cursor-pointer select-none">Ver Nota Metodológica completa (cortes, unidades e critérios)</summary>
            <div class="mt-2 pt-2 border-t border-amber-200/80 space-y-1.5 text-slate-700">
              <ul class="mb-1 ps-4 space-y-1">
                <li><strong>MCMV Projetos:</strong> o KPI principal usa <em>UH contratadas</em> (deduplicadas por operação). A expansão separa <em>entregues</em>, <em>em andamento</em> e <em>canceladas</em>, além de <strong>agente financeiro</strong> (CAIXA, CEHAB/PE e outros) e <strong>modalidade</strong>.</li>
                <li><strong>CNO Residencial:</strong> considera somente <em>Casa popular, Conjunto habitacional popular, Residencial unifamiliar e Residencial multifamiliar</em> em <em>Obra Nova, Existente e Reforma</em> (excluídos acréscimos, demolições e usos não residenciais).</li>
                <li><strong>CNO Urbanização (CNAE 4213-8/00):</strong> obras públicas de urbanização nas 3 categorias permitidas.</li>
                <li><strong>REURB / PERPART:</strong> regularização fundiária e titulação (não representa obra nova), com baixa completude espacial.</li>
                <li><strong>FCU / Descompasso RD:</strong> Favelas e Comunidades Urbanas (Censo 2022) e células Q1–Q2 em relação à renda da própria Região de Desenvolvimento.</li>
              </ul>
            </div>
          </details>
        </div>
      </div>`;
  }

  window.fichaOhToggleExpandir = function (grupo) {
    const cards = document.querySelectorAll(`.oh-kpi-card[data-oh-grupo="${grupo}"]`);
    if (!cards.length) return;
    const expandir = !cards[0].classList.contains('is-expanded');
    cards.forEach((card) => {
      card.classList.toggle('is-expanded', expandir);
      const btn = card.querySelector('.oh-kpi-expand-toggle');
      if (btn) {
        btn.setAttribute('aria-expanded', String(expandir));
        const lbl = btn.querySelector('span');
        if (lbl) lbl.textContent = expandir ? 'Recolher análise' : 'Aprofundar análise';
      }
    });
  };

  window.fichaOhMudarPeriodo = function (ini, fim) {
    anoIni = ini || '';
    anoFim = fim || '';
    if (ultimoIbge6) window.carregarObrasHabFicha(ultimoIbge6);
  };

  window.carregarObrasHabFicha = async function (ibge6) {
    const body = document.getElementById('ficha_obras_hab_body');
    if (!body) return;
    const cod = String(ibge6 || '').replace(/\D/g, '').slice(0, 6);
    if (cod.length !== 6) {
      body.innerHTML = '<div class="text-slate-500 py-2">Código municipal não identificado para consulta.</div>';
      return;
    }
    ultimoIbge6 = cod;

    const seq = ++reqSeq;
    body.innerHTML = '<div class="text-slate-500 py-2">Carregando resumo de Habitação, CNO e ObrasGov...</div>';
    try {
      const fn = typeof window.fetchSeguro === 'function' ? window.fetchSeguro : fetch;
      const qs = new URLSearchParams();
      if (anoIni) qs.set('ano_ini', anoIni);
      if (anoFim) qs.set('ano_fim', anoFim);
      const url = `${bp()}/api/obras-habitacao/municipio/${cod}${qs.toString() ? '?' + qs.toString() : ''}`.replace(/\/+/g, '/');
      const res = await fn(url);
      if (seq !== reqSeq) return;
      if (!res || !res.ok) throw new Error(`HTTP ${res ? res.status : 'erro'}`);
      const d = await res.json();
      if (seq !== reqSeq) return;

      renderizarCorpo(d);
    } catch (err) {
      if (seq !== reqSeq) return;
      body.innerHTML = '<div class="text-slate-500 py-2">Resumo expandido de Habitação, CNO e ObrasGov ainda não disponível neste ambiente.</div>';
    }
  };

  let mapaNomeIbge = null;
  function normNome(s) {
    return String(s || '').normalize('NFD').replace(/[\u0300-\u036f]/g, '').toUpperCase().trim();
  }

  async function resolverIbge6PorNome(nome) {
    const key = normNome(nome);
    if (!key) return '';
    if (!mapaNomeIbge) {
      mapaNomeIbge = {};
      try {
        const fn = typeof window.fetchSeguro === 'function' ? window.fetchSeguro : fetch;
        const res = await fn(`${bp()}/api/obras-habitacao/resumo?dominio=social`.replace(/\/+/g, '/'));
        if (res && res.ok) {
          const data = await res.json();
          (data.municipios || []).forEach((m) => {
            if (m.municipio && m.ibge6) mapaNomeIbge[normNome(m.municipio)] = String(m.ibge6).slice(0, 6);
          });
        }
      } catch (_) {
        mapaNomeIbge = {};
      }
    }
    return mapaNomeIbge[key] || '';
  }

  async function atualizarPorNomeMunicipio(nome) {
    const cod = await resolverIbge6PorNome(nome);
    if (cod) window.carregarObrasHabFicha(cod);
  }

  document.addEventListener('change', (ev) => {
    const t = ev.target;
    if (t && (t.id === 'ficha_f_municipio' || t.id === 'ficha_municipio_rapido')) {
      atualizarPorNomeMunicipio(t.value);
    }
  });

  document.addEventListener('DOMContentLoaded', () => {
    const sel = document.getElementById('ficha_f_municipio');
    if (sel && sel.value) atualizarPorNomeMunicipio(sel.value);
    const h1 = document.getElementById('ficha_nome_municipio');
    if (h1 && window.MutationObserver) {
      let ultimo = '';
      const obs = new MutationObserver(() => {
        const nm = (h1.textContent || '').trim();
        if (nm && nm !== ultimo) {
          ultimo = nm;
          atualizarPorNomeMunicipio(nm);
        }
      });
      obs.observe(h1, { childList: true, characterData: true, subtree: true });
    }
  });
})();
