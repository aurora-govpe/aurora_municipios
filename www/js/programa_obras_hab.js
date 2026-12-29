// www/js/programa_obras_hab.js
// Painéis aditivos em Programas -> Habitação e Programas -> Obras usando /api/obras-habitacao/resumo.
// Padrão visual e estrutural idêntico ao de Gastos Estaduais:
// - Cards KPI com ícone colorido, subtítulo, rodapé, badges e botão "Aprofundar análise" / "Recolher análise" por card
// - Nota de Escopo do Painel + Nota Metodológica completa (recolhível) abaixo dos cards.

(function () {
  const ESTADO = {
    anoIni: '2023',
    anoFim: '2026',
    modalidade: '',
    agente: '',
    quintil: 'pe',
    rd: '',
    ibge6: ''
  };

  const CORES_QUINTIL = {
    1: '#dc2626',
    2: '#ea580c',
    3: '#f59e0b',
    4: '#0d9488',
    5: '#1d4ed8'
  };

  function fmtFaixaRenda(q, modo) {
    const rMin = q.renda_min != null && !isNaN(Number(q.renda_min)) ? Number(q.renda_min) : null;
    const rMax = q.renda_max != null && !isNaN(Number(q.renda_max)) ? Number(q.renda_max) : null;
    if (rMin === null && rMax === null) return '-';
    const f = (v) => 'R$ ' + Math.round(v).toLocaleString('pt-BR');
    const qi = Number(q.quintil);
    if (modo === 'pe') {
      if (qi === 1 && rMax !== null) return `Até ${f(rMax)}`;
      if (qi === 5 && rMin !== null) return `Acima de ${f(rMin)}`;
    }
    if (rMin !== null && rMax !== null) return `${f(rMin)} – ${f(rMax)}`;
    return rMax !== null ? `Até ${f(rMax)}` : `A partir de ${f(rMin)}`;
  }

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

  function fmtMoeda(v) {
    const n = Number(v || 0);
    if (!isFinite(n) || n === 0) return 'R$ 0';
    if (Math.abs(n) >= 1e9) return 'R$ ' + (n / 1e9).toLocaleString('pt-BR', { maximumFractionDigits: 2 }) + ' bi';
    if (Math.abs(n) >= 1e6) return 'R$ ' + (n / 1e6).toLocaleString('pt-BR', { maximumFractionDigits: 2 }) + ' mi';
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
          ${c.onNav ? `<div class="d-flex align-items-center gap-1 flex-shrink-0 d-print-none">
            <button type="button" class="aurora-kpi-action-btn" onclick="${c.onNav}" title="${esc(c.navTitle || 'Abrir no Estúdio de Mapas')}">
              <svg class="aurora-icon" style="color: #0c2854;" aria-hidden="true"><use href="#icon-nav-ir-para"></use></svg>
            </button>
          </div>` : ''}
        </div>
        <button type="button" class="oh-kpi-expand-toggle d-print-none" aria-expanded="false" onclick="window.ohToggleExpandirKPIs('${esc(grupo)}')">
          <span>Aprofundar análise</span>
          ${icone('icon-acao-expandir-dropdown')}
        </button>
        <div class="oh-kpi-extra">
          ${c.extraHtml}
        </div>
      </div>`;
  }

  function notaEscopoHTML(resumoTexto, itensHTML) {
    return `
      <div class="alert border border-amber-200 bg-amber-50/70 rounded-xl px-4 py-3 mt-3 mb-0 d-flex align-items-start gap-3" role="note">
        <span class="text-amber-700 mt-0.5 flex-shrink-0">${icone('icon-status-informacao')}</span>
        <div class="text-xs text-slate-700 leading-relaxed flex-1">
          <strong class="text-slate-900">Nota de Escopo do Painel:</strong> ${resumoTexto}
          <details class="mt-2">
            <summary class="fw-bold text-[#c2410c] cursor-pointer select-none">Ver Nota Metodológica completa (cortes, unidades e critérios)</summary>
            <div class="mt-2 pt-2 border-t border-amber-200/80 space-y-1.5 text-slate-700">
              ${itensHTML}
            </div>
          </details>
        </div>
      </div>`;
  }

  function opcoesAnos(sel, incluirTodos) {
    let html = incluirTodos ? `<option value="" ${sel === '' ? 'selected' : ''}>Todos</option>` : '';
    for (let y = 2026; y >= 2008; y--) {
      html += `<option value="${y}" ${String(sel) === String(y) ? 'selected' : ''}>${y}</option>`;
    }
    return html;
  }

  async function carregarResumo() {
    const p = new URLSearchParams({ dominio: 'social' });
    if (ESTADO.modalidade) p.set('modalidade', ESTADO.modalidade);
    if (ESTADO.agente) p.set('agente', ESTADO.agente);
    if (ESTADO.anoIni) p.set('ano_ini', ESTADO.anoIni);
    if (ESTADO.anoFim) p.set('ano_fim', ESTADO.anoFim);
    const fn = typeof window.fetchSeguro === 'function' ? window.fetchSeguro : fetch;
    const res = await fn(`${bp()}/api/obras-habitacao/resumo?${p.toString()}`.replace(/\/+/g, '/'));
    if (!res || !res.ok) throw new Error('API indisponível');
    return res.json();
  }

  async function carregarQuintisH3(quintil) {
    try {
      const p = new URLSearchParams({ dominio: 'social', quintil: quintil || 'pe' });
      if (ESTADO.ibge6) p.set('ibge6', ESTADO.ibge6);
      else if (ESTADO.rd) p.set('rd', ESTADO.rd);
      const fn = typeof window.fetchSeguro === 'function' ? window.fetchSeguro : fetch;
      const res = await fn(`${bp()}/api/obras-habitacao/h3/resumo?${p.toString()}`.replace(/\/+/g, '/'));
      if (!res || !res.ok) return null;
      return res.json();
    } catch (_) {
      return null;
    }
  }

  function barraPeriodoHTML(prefixo) {
    return `
      <div class="d-flex align-items-center gap-1.5 flex-wrap bg-orange-50/70 rounded-pill px-2.5 py-1 border border-orange-200">
        <span class="text-[11px] font-bold text-slate-600">Período:</span>
        <select id="${prefixo}_ano_ini" class="form-select form-select-sm w-auto border-0 bg-transparent py-0 text-xs font-bold" onchange="window.ohProgMudarPeriodo(this.value, document.getElementById('${prefixo}_ano_fim').value)">
          ${opcoesAnos(ESTADO.anoIni, true)}
        </select>
        <span class="text-[11px] text-slate-500">a</span>
        <select id="${prefixo}_ano_fim" class="form-select form-select-sm w-auto border-0 bg-transparent py-0 text-xs font-bold" onchange="window.ohProgMudarPeriodo(document.getElementById('${prefixo}_ano_ini').value, this.value)">
          ${opcoesAnos(ESTADO.anoFim, true)}
        </select>
      </div>`;
  }

  async function renderizarHab(data) {
    const el = document.getElementById('prog_hab_expandido_wrap');
    if (!el || !data || !data.totais_por_fonte) return;
    injetarEstilosOH();
    const t = data.totais_por_fonte;
    const mcmv = t.mcmv || {};
    const mfin = t.mcmv_financiamento || {};
    const cno = t.cno || {};
    const popCat = cno.pop_categorias || {};
    const mercCat = cno.mercado_categorias || {};

    const mods = (data.modalidades_mcmv || []).map((m) =>
      `<option value="${esc(m)}" ${String(ESTADO.modalidade) === String(m) ? 'selected' : ''}>${esc(m)}</option>`
    ).join('');
    const periodoTxt = (ESTADO.anoIni || ESTADO.anoFim)
      ? `${ESTADO.anoIni || 'início'}–${ESTADO.anoFim || 'atual'}`
      : 'série completa';
    const cnoPeriodoTxt = data.cno_filtro_ano_ativo === false ? 's/ filtro anual' : periodoTxt;

    const agRows = (mcmv.por_agente || []).map((a) =>
      rowKV(a.agente || 'Outros', `${fmtInt(a.uh_contratadas)} UH <span class="text-slate-500 fw-normal">(${fmtInt(a.projetos)})</span>`)
    ).join('');
    const modRows = (mcmv.por_modalidade || []).slice(0, 6).map((m) =>
      rowKV(m.modalidade || 'Não inf.', `${fmtInt(m.uh_contratadas)} UH <span class="text-slate-500 fw-normal">(${fmtInt(m.projetos)})</span>`)
    ).join('');

    const extraMCMV = `
      <div class="oh-kpi-back-list">
        ${rowKV('UH contratadas', fmtInt(mcmv.uh_contratadas))}
        ${rowKV('UH entregues', fmtInt(mcmv.uh_entregues), 'text-emerald-700')}
        ${rowKV('UH em andamento', fmtInt(mcmv.uh_pendentes), 'text-amber-700')}
        ${rowKV('UH canceladas', fmtInt(mcmv.uh_canceladas), 'text-rose-700')}
        ${rowKV('Valor contratado', esc(fmtMoeda(mcmv.valor_contratado)))}
        ${rowKV('Valor desembolsado', esc(fmtMoeda(mcmv.valor_desembolsado)))}
      </div>
      ${agRows ? `<div class="oh-kpi-subhead">Agente Financeiro</div><div class="oh-kpi-back-list">${agRows}</div>` : ''}
      ${modRows ? `<div class="oh-kpi-subhead">Modalidade (UH contr.)</div><div class="oh-kpi-back-list">${modRows}</div>` : ''}`;

    const extraFin = `
      <div class="oh-kpi-back-list">
        ${rowKV('Unidades financiadas', fmtInt(mfin.unidades))}
        ${rowKV('Valor financiado', esc(fmtMoeda(mfin.valor_financiado)))}
        ${rowKV('Subsídio total', esc(fmtMoeda(mfin.subsidio_total)), 'text-[#c2410c]')}
        ${rowKV('Moeda / base', 'R$ nominais')}
      </div>`;

    const extraCNOPop = `
      <div class="oh-kpi-subhead">Destinação residencial popular</div>
      <div class="oh-kpi-back-list">
        ${rowKV('Casa popular', fmtInt(cno.casa_popular))}
        ${rowKV('Conj. hab. popular', fmtInt(cno.conj_hab_popular))}
      </div>
      <div class="oh-kpi-subhead">Tipo de intervenção</div>
      <div class="oh-kpi-back-list">
        ${rowKV('Obra Nova', fmtInt(popCat.obra_nova))}
        ${rowKV('Existente', fmtInt(popCat.existente))}
        ${rowKV('Reforma', fmtInt(popCat.reforma))}
      </div>`;

    const extraCNOMerc = `
      <div class="oh-kpi-subhead">Destinação residencial privada</div>
      <div class="oh-kpi-back-list">
        ${rowKV('Resid. unifamiliar', fmtInt(cno.unifamiliar))}
        ${rowKV('Resid. multifamiliar', fmtInt(cno.multifamiliar))}
      </div>
      <div class="oh-kpi-subhead">Tipo de intervenção</div>
      <div class="oh-kpi-back-list">
        ${rowKV('Obra Nova', fmtInt(mercCat.obra_nova))}
        ${rowKV('Existente', fmtInt(mercCat.existente))}
        ${rowKV('Reforma', fmtInt(mercCat.reforma))}
      </div>`;

    const cards = [
      {
        titulo: 'MCMV — UH Contratadas',
        icon: 'icon-nav-inicio',
        cor: '#ff5a26',
        valor: fmtInt(mcmv.uh_contratadas),
        subtitulo: 'Empreendimentos federais (dedup.)',
        footerLabel: 'Entregues:',
        footerVal: `${fmtInt(mcmv.uh_entregues)} · ${fmtMoeda(mcmv.valor_contratado)}`,
        badge1: `PE · ${periodoTxt}`,
        badge2: `${fmtInt(mcmv.projetos)} proj.`,
        onNav: "window.abrirAbaMapasComRecorte && window.abrirAbaMapasComRecorte({ modo: 'habitacao' })",
        navTitle: 'Abrir no Estúdio de Mapas',
        extraHtml: extraMCMV
      },
      {
        titulo: 'MCMV Financiamento',
        icon: 'icon-dim-fiscal-transferencias',
        cor: '#ea580c',
        valor: fmtInt(mfin.unidades),
        subtitulo: 'Contratos individuais FGTS',
        footerLabel: 'Subsídio:',
        footerVal: fmtMoeda(mfin.subsidio_total),
        badge1: 'R$ nominais',
        badge2: periodoTxt,
        extraHtml: extraFin
      },
      {
        titulo: 'CNO — Habitação Popular',
        icon: 'icon-dim-social-protecao',
        cor: '#0d9488',
        valor: fmtInt(cno.popular),
        subtitulo: 'Casa e conjunto hab. popular',
        footerLabel: 'Municípios:',
        footerVal: fmtInt(cno.municipios_popular),
        badge1: cnoPeriodoTxt,
        badge2: '3 categorias',
        onNav: "window.abrirAbaMapasComRecorte && window.abrirAbaMapasComRecorte({ modo: 'habitacao' })",
        extraHtml: extraCNOPop
      },
      {
        titulo: 'CNO — Mercado Privado',
        icon: 'icon-dim-habitacao-empresas',
        cor: '#0284c7',
        valor: fmtInt((cno.unifamiliar || 0) + (cno.multifamiliar || 0)),
        subtitulo: 'Residencial uni e multifamiliar',
        footerLabel: 'Municípios:',
        footerVal: fmtInt(cno.municipios_mercado),
        badge1: cnoPeriodoTxt,
        badge2: '3 categorias',
        onNav: "window.abrirAbaMapasComRecorte && window.abrirAbaMapasComRecorte({ modo: 'habitacao' })",
        extraHtml: extraCNOMerc
      }
    ];

    const nota = notaEscopoHTML(
      `Os indicadores são exibidos <strong>por fonte, sem soma cruzada</strong> (o CNO já captura ~79–89% das obras de MCMV, SEHAB e CEHAB). No CNO habitacional entram apenas 4 destinações residenciais e 3 tipos de intervenção (<em>Obra Nova, Existente e Reforma</em>; excluídos acréscimos, demolições e usos não residenciais). Todos os valores estão em <strong>R$ nominais</strong>.`,
      `<ul class="mb-1 ps-4 space-y-1">
        <li><strong>MCMV Projetos (Unidades):</strong> o card principal exibe <em>UH contratadas</em> (deduplicadas por código de operação), detalhando no expandir as <em>entregues</em>, <em>em andamento</em> e <em>canceladas</em>, além da quebra por <strong>agente financeiro</strong> (CAIXA, CEHAB/PE e outros) e <strong>modalidade</strong> (FAR, Rural, Oferta Pública, Entidades, FNHIS Sub 50).</li>
        <li><strong>MCMV Financiamento (FGTS):</strong> série agregada de contratos individuais financiados com desconto/subsídio federal.</li>
        <li><strong>CNO (Receita Federal):</strong> considera apenas <em>Casa popular, Conjunto habitacional popular, Residencial unifamiliar e Residencial multifamiliar</em> nas categorias <em>Obra Nova, Existente e Reforma</em> (excluídos <em>Acréscimo</em>, <em>Demolição</em>, comercial, industrial e garagens).</li>
        <li><strong>SEHAB / Morar Bem PE:</strong> carteira estadual exibida no mapa abaixo (inclui parcerias com FAR/MCMV).</li>
        <li><strong>PERPART / REURB:</strong> regularização fundiária e titulação (não é obra nova), com baixa completude espacial (${fmtInt(t.perpart?.registros_com_municipio)} de ${fmtInt(t.perpart?.total_registros)} registros com município).</li>
      </ul>`
    );

    const rq = await carregarQuintisH3(ESTADO.quintil);
    let blocoQuintil = '';
    if (rq && Array.isArray(rq.quintis) && rq.quintis.length) {
      const allMuns = Array.isArray(data.municipios) ? data.municipios : [];
      const rds = Array.from(new Set(allMuns.map((m) => m.rd).filter(Boolean))).sort((a, b) => a.localeCompare(b, 'pt-BR'));
      const munsFiltrados = (ESTADO.rd ? allMuns.filter((m) => m.rd === ESTADO.rd) : allMuns)
        .slice()
        .sort((a, b) => String(a.municipio || '').localeCompare(String(b.municipio || ''), 'pt-BR'));
      const optsRD = rds.map((r) => `<option value="${esc(r)}" ${ESTADO.rd === r ? 'selected' : ''}>${esc(r)}</option>`).join('');
      const optsMun = munsFiltrados.map((m) => `<option value="${esc(m.ibge6)}" ${ESTADO.ibge6 === m.ibge6 ? 'selected' : ''}>${esc(m.municipio)}</option>`).join('');

      const colFaixaTitulo = ESTADO.quintil === 'pe'
        ? 'Faixa de renda (R$/resp.)'
        : ((ESTADO.ibge6 && ESTADO.quintil === 'mun') || (ESTADO.rd && !ESTADO.ibge6 && ESTADO.quintil === 'rd')
          ? 'Faixa real do recorte (R$/resp.)'
          : 'Amplitude no recorte (R$/resp.)');
      const linhas = rq.quintis.map((q) => {
        const reg = Number(q.registros_dominio || 0);
        const fcu = reg > 0 ? fmtPct((Number(q.registros_fcu || 0) / reg) * 100) : '-';
        const rur = reg > 0 ? fmtPct((Number(q.registros_rural || 0) / reg) * 100) : '-';
        const cor = CORES_QUINTIL[Number(q.quintil)] || '#64748b';
        const faixa = fmtFaixaRenda(q, ESTADO.quintil);
        return `<tr class="border-b border-slate-100">
          <td class="py-1.5 fw-bold text-nowrap">
            <span class="d-inline-flex align-items-center gap-1.5">
              <span class="rounded-sm d-inline-block" style="width:10px;height:10px;background:${cor};"></span>
              <span>Q${esc(q.quintil)}</span>
            </span>
          </td>
          <td class="py-1.5 text-slate-700 text-nowrap">${esc(faixa)}</td>
          <td class="py-1.5 text-end">${fmtInt(reg)}</td>
          <td class="py-1.5 text-end">${fcu}</td>
          <td class="py-1.5 text-end">${rur}</td>
        </tr>`;
      }).join('');

      const recl = rq.reclassificacao || null;
      const reclRotulo = recl?.comparado_com === 'mun' ? 'PE → Município' : 'PE → RD';
      const blocoRecl = recl
        ? `<div class="grid grid-cols-1 sm:grid-cols-3 gap-2 mb-2.5">
            <div class="p-2 rounded-xl bg-slate-50 border border-slate-200 text-xs">
              <div class="text-[10px] fw-bold text-slate-500 uppercase">Q1–Q2 (${reclRotulo})</div>
              <div class="fw-black text-slate-900">${fmtInt(recl.reg_q12_pe)} → ${fmtInt(recl.reg_q12_local)} reg.</div>
              <div class="text-[10px] text-slate-500">${fmtInt(recl.hex_q12_pe)} → ${fmtInt(recl.hex_q12_local)} hexágonos</div>
            </div>
            <div class="p-2 rounded-xl bg-emerald-50/70 border border-emerald-200 text-xs">
              <div class="text-[10px] fw-bold text-emerald-800 uppercase">Entram em Q1–Q2</div>
              <div class="fw-black text-emerald-900">+${fmtInt(recl.hex_entram_q12)} hex · ${fmtInt(recl.reg_entram_q12)} reg.</div>
              <div class="text-[10px] text-emerald-700">Eram Q3–Q5 em PE (mascarados)</div>
            </div>
            <div class="p-2 rounded-xl bg-amber-50/70 border border-amber-200 text-xs">
              <div class="text-[10px] fw-bold text-amber-800 uppercase">Saem de Q1–Q2</div>
              <div class="fw-black text-amber-900">−${fmtInt(recl.hex_saem_q12)} hex · ${fmtInt(recl.reg_saem_q12)} reg.</div>
              <div class="text-[10px] text-amber-700">Eram Q1–Q2 em PE (renda local maior)</div>
            </div>
          </div>`
        : '';

      const notaQ = ESTADO.quintil === 'pe'
        ? 'No recorte <strong>Estadual (PE)</strong>, os cortes de Q1 a Q5 são únicos para todo o estado.'
        : (ESTADO.quintil === 'rd'
          ? (ESTADO.rd && !ESTADO.ibge6
            ? `Exibindo os cortes reais da RD <strong>${esc(ESTADO.rd)}</strong>.`
            : 'No recorte <strong>por RD</strong>, os cortes variam dentro de cada Região de Desenvolvimento; selecione uma RD acima para ver sua faixa exata.')
          : (ESTADO.ibge6
            ? 'Exibindo os cortes reais do município selecionado.'
            : 'No recorte <strong>no Município</strong>, os cortes variam dentro de cada município; selecione um município acima para ver sua faixa exata.'));
      const mapArgs = ESTADO.rd
        ? `{ modo: 'habitacao', dominio: 'social', quintil: '${esc(ESTADO.quintil)}', regTipo: 'rd', regNome: '${esc(ESTADO.rd).replace(/'/g, "\\'")}' }`
        : `{ modo: 'habitacao', dominio: 'social', quintil: '${esc(ESTADO.quintil)}' }`;
      blocoQuintil = `
        <div class="mt-3 p-3 rounded-2xl bg-white border border-slate-200">
          <div class="d-flex justify-content-between align-items-center flex-wrap gap-2 mb-2.5">
            <div class="text-xs fw-bold text-slate-800">Distribuição territorial (H3) por quintil de renda</div>
            <div class="d-flex align-items-center gap-2 flex-wrap">
              <select class="form-select form-select-sm w-auto rounded-pill text-xs font-bold" onchange="window.ohProgMudarQuintil(this.value)">
                <option value="pe" ${ESTADO.quintil === 'pe' ? 'selected' : ''}>Quintil Estadual (PE)</option>
                <option value="rd" ${ESTADO.quintil === 'rd' ? 'selected' : ''}>Quintil por RD</option>
                <option value="mun" ${ESTADO.quintil === 'mun' ? 'selected' : ''}>Quintil no Município</option>
              </select>
              <select class="form-select form-select-sm w-auto rounded-pill text-xs font-bold" onchange="window.ohProgMudarRD(this.value)">
                <option value="">Todas as RDs</option>
                ${optsRD}
              </select>
              <select class="form-select form-select-sm w-auto rounded-pill text-xs font-bold" style="max-width:210px;" onchange="window.ohProgMudarMun(this.value)">
                <option value="">Todos os municípios</option>
                ${optsMun}
              </select>
              <button type="button" class="btn btn-sm btn-outline-primary rounded-pill text-xs font-bold" onclick="window.abrirAbaMapasComRecorte && window.abrirAbaMapasComRecorte(${mapArgs})">Abrir no Estúdio de Mapas</button>
            </div>
          </div>
          ${blocoRecl}
          <div class="table-responsive">
            <table class="table table-sm mb-0 text-xs align-middle">
              <thead>
                <tr class="text-slate-500">
                  <th>Quintil</th>
                  <th>${colFaixaTitulo}</th>
                  <th class="text-end">Registros (Hab. Social)</th>
                  <th class="text-end">% em FCU (Favela)</th>
                  <th class="text-end">% Zona Rural</th>
                </tr>
              </thead>
              <tbody>${linhas}</tbody>
            </table>
          </div>
          <div class="alert border border-slate-200 bg-slate-50/80 rounded-xl px-3 py-2 mt-2.5 mb-0 text-[11px] text-slate-600 leading-relaxed" role="note">
            <strong class="text-slate-800">Nota metodológica dos quintis:</strong> cada hexágono H3 (resolução 8) é classificado em 5 faixas de mesmo tamanho populacional/celular com base no rendimento médio nominal dos responsáveis por domicílio (<strong>Censo Demográfico 2022</strong>), onde <strong>Q1</strong> reúne os 20% de menor renda e <strong>Q5</strong> os 20% de maior renda. ${notaQ} A faixa de renda descreve o <strong>entorno territorial</strong>, não a renda individual dos beneficiários.
          </div>
        </div>`;
    }

    el.innerHTML = `
      <div class="d-flex justify-content-between align-items-center flex-wrap gap-2 mb-3">
        <div>
          <span class="badge bg-orange-50 text-[#c2410c] border border-orange-200 rounded-pill px-2.5 py-0.5 text-[11px] font-bold">PANORAMA POR FONTE · ${esc(periodoTxt.toUpperCase())}</span>
          <h6 class="font-black text-slate-800 text-sm mb-0 mt-1">Habitação Social, Mercado Imobiliário (CNO) e Financiamento</h6>
        </div>
        <div class="d-flex align-items-center gap-2 flex-wrap">
          ${barraPeriodoHTML('prog_hab')}
          <select id="prog_hab_filtro_mod" class="form-select form-select-sm w-auto rounded-pill text-xs font-bold" onchange="window.ohProgMudarModalidade(this.value)">
            <option value="">Todas as modalidades MCMV</option>
            ${mods}
          </select>
          <select id="prog_hab_filtro_agente" class="form-select form-select-sm w-auto rounded-pill text-xs font-bold" onchange="window.ohProgMudarAgente(this.value)">
            <option value="" ${ESTADO.agente === '' ? 'selected' : ''}>Todos os agentes</option>
            <option value="CAIXA" ${ESTADO.agente === 'CAIXA' ? 'selected' : ''}>CAIXA</option>
            <option value="CEHAB/PE" ${ESTADO.agente === 'CEHAB/PE' ? 'selected' : ''}>CEHAB/PE</option>
            <option value="Outros" ${ESTADO.agente === 'Outros' ? 'selected' : ''}>Outros</option>
          </select>
        </div>
      </div>
      <div class="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-3">
        ${cards.map((c) => cardOH(c, 'prog_hab')).join('')}
      </div>
      ${nota}
      ${blocoQuintil}`;
    el.classList.remove('d-none');
  }

  function renderizarObras(data) {
    const el = document.getElementById('prog_obras_expandido_wrap');
    if (!el || !data || !data.totais_por_fonte) return;
    injetarEstilosOH();
    const t = data.totais_por_fonte;
    const og = t.obrasgov || {};
    const cno = t.cno || {};
    const cehab = t.cehab || {};
    const urbCat = cno.urbanizacao_categorias || {};

    const periodoTxt = (ESTADO.anoIni || ESTADO.anoFim)
      ? `${ESTADO.anoIni || 'início'}–${ESTADO.anoFim || 'atual'}`
      : 'série completa';
    const cnoPeriodoTxt = data.cno_filtro_ano_ativo === false ? 's/ filtro anual' : periodoTxt;
    const mediaPrev = Number(og.infra_nao_hab || 0) > 0 ? Number(og.valor_previsto || 0) / Number(og.infra_nao_hab) : 0;

    const cards = [
      {
        titulo: 'ObrasGov (Infraestrutura)',
        icon: 'icon-dim-infraestrutura-obras',
        cor: '#2563eb',
        valor: fmtInt(og.infra_nao_hab),
        subtitulo: 'Projetos federais (exc. habitação)',
        footerLabel: 'Municípios:',
        footerVal: fmtInt(og.municipios),
        badge1: periodoTxt,
        badge2: 'Federal',
        onNav: "window.abrirAbaMapasComRecorte && window.abrirAbaMapasComRecorte({ modo: 'habitacao' })",
        extraHtml: `<div class="oh-kpi-back-list">
          ${rowKV('Em execução', fmtInt(og.em_execucao), 'text-blue-700')}
          ${rowKV('Concluídas', fmtInt(og.concluidas), 'text-emerald-700')}
          ${rowKV('Paralisadas', fmtInt(og.paralisadas), 'text-rose-700')}
          ${rowKV('Habitação (em outra pauta)', fmtInt(og.habitacao), 'text-slate-500')}
        </div>`
      },
      {
        titulo: 'Previsto ObrasGov',
        icon: 'icon-dim-fiscal-despesas',
        cor: '#1d4ed8',
        valor: fmtMoeda(og.valor_previsto),
        subtitulo: 'Investimento previsto (R$ nom.)',
        footerLabel: 'Média / proj.:',
        footerVal: fmtMoeda(mediaPrev),
        badge1: 'R$ nominais',
        badge2: periodoTxt,
        extraHtml: `<div class="oh-kpi-back-list">
          ${rowKV('Total previsto', esc(fmtMoeda(og.valor_previsto)))}
          ${rowKV('Média por projeto', esc(fmtMoeda(mediaPrev)))}
          ${rowKV('Base monetária', 'R$ nominais')}
          ${rowKV('Escopo', 'Exc. habitação')}
        </div>`
      },
      {
        titulo: 'CNO — Urbanização',
        icon: 'icon-nav-regioes',
        cor: '#0d9488',
        valor: fmtInt(cno.urbanizacao_4213800),
        subtitulo: 'CNAE 4213-8/00 (obras públicas)',
        footerLabel: 'Municípios:',
        footerVal: fmtInt(cno.municipios_urbaniz),
        badge1: cnoPeriodoTxt,
        badge2: '3 categorias',
        onNav: "window.abrirAbaMapasComRecorte && window.abrirAbaMapasComRecorte({ modo: 'habitacao' })",
        extraHtml: `<div class="oh-kpi-subhead">Tipo de intervenção (4213-8/00)</div>
        <div class="oh-kpi-back-list">
          ${rowKV('Obra Nova', fmtInt(urbCat.obra_nova))}
          ${rowKV('Existente', fmtInt(urbCat.existente))}
          ${rowKV('Reforma', fmtInt(urbCat.reforma))}
        </div>`
      },
      {
        titulo: 'CEHAB (Não Habitacional)',
        icon: 'icon-dim-habitacao-empresas',
        cor: '#4f46e5',
        valor: fmtInt(cehab.nao_habitacao),
        subtitulo: 'Carteira estadual (exc. habitação)',
        footerLabel: 'Habitação (separada):',
        footerVal: fmtInt(cehab.habitacao),
        badge1: 'Estadual',
        badge2: 'SEDUH/CEHAB',
        extraHtml: `<div class="oh-kpi-back-list">
          ${rowKV('Não habitacionais', fmtInt(cehab.nao_habitacao))}
          ${rowKV('Habitacionais (separadas)', fmtInt(cehab.habitacao), 'text-slate-500')}
          ${rowKV('Regra de soma', 'Não somar com CNO/ObrasGov')}
        </div>`
      }
    ];

    const nota = notaEscopoHTML(
      `Na pauta de obras, o <strong>CNO</strong> exibe exclusivamente o recorte de <strong>obras de urbanização (CNAE 4213-8/00)</strong> nas categorias <em>Obra Nova, Existente e Reforma</em> (excluídos acréscimo e demolição). Fontes não são somadas entre si; valores monetários em <strong>R$ nominais</strong>.`,
      `<ul class="mb-1 ps-4 space-y-1">
        <li><strong>ObrasGov (Infraestrutura Federal):</strong> projetos federais de investimento não habitacionais (Infra Hídrica/Portos, Saúde, Mobilidade, Educação, Esporte, Rodovia). Exclui projetos de habitação para evitar sobreposição com MCMV.</li>
        <li><strong>CNO Urbanização (CNAE 4213-8/00):</strong> recorte voltado a obras públicas de urbanização, ruas, praças e calçadas, filtrado apenas para <em>Obra Nova, Existente e Reforma</em>.</li>
        <li><strong>CEHAB (Estadual não habitacional):</strong> carteira estadual de obras públicas não residenciais (exibida também no mapa interno abaixo).</li>
      </ul>`
    );

    el.innerHTML = `
      <div class="d-flex justify-content-between align-items-center flex-wrap gap-2 mb-3">
        <div>
          <span class="badge bg-blue-50 text-blue-700 border border-blue-200 rounded-pill px-2.5 py-0.5 text-[11px] font-bold">OBRAS FEDERAIS, ESTADUAIS &amp; URBANIZAÇÃO · ${esc(periodoTxt.toUpperCase())}</span>
          <h6 class="font-black text-slate-800 text-sm mb-0 mt-1">ObrasGov, CEHAB Não Habitacional e CNO Urbanização (4213-8/00)</h6>
        </div>
        <div class="d-flex align-items-center gap-2 flex-wrap">
          ${barraPeriodoHTML('prog_obras')}
        </div>
      </div>
      <div class="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-3">
        ${cards.map((c) => cardOH(c, 'prog_obras')).join('')}
      </div>
      ${nota}`;
    el.classList.remove('d-none');
  }

  window.ohToggleExpandirKPIs = function (grupo) {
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

  window.ohProgMudarPeriodo = function (ini, fim) {
    ESTADO.anoIni = ini || '';
    ESTADO.anoFim = fim || '';
    window.carregarPaineisExpandidosProgramas(ESTADO.modalidade);
  };

  window.ohProgMudarModalidade = function (mod) {
    ESTADO.modalidade = mod || '';
    window.carregarPaineisExpandidosProgramas(ESTADO.modalidade);
  };

  window.ohProgMudarAgente = function (ag) {
    ESTADO.agente = ag || '';
    window.carregarPaineisExpandidosProgramas(ESTADO.modalidade);
  };

  window.ohProgMudarQuintil = function (q) {
    ESTADO.quintil = q || 'pe';
    window.carregarPaineisExpandidosProgramas(ESTADO.modalidade);
  };

  window.ohProgMudarRD = function (rd) {
    ESTADO.rd = rd || '';
    ESTADO.ibge6 = '';
    window.carregarPaineisExpandidosProgramas(ESTADO.modalidade);
  };

  window.ohProgMudarMun = function (ibge6) {
    ESTADO.ibge6 = ibge6 || '';
    window.carregarPaineisExpandidosProgramas(ESTADO.modalidade);
  };

  window.carregarPaineisExpandidosProgramas = async function (modalidade) {
    if (typeof modalidade === 'string') ESTADO.modalidade = modalidade;
    const elHab = document.getElementById('prog_hab_expandido_wrap');
    const elObras = document.getElementById('prog_obras_expandido_wrap');
    try {
      const data = await carregarResumo();
      const disp = data?.disponibilidade || {};
      if (!Object.values(disp).some(Boolean)) {
        const msg = '<div class="text-xs text-amber-800 bg-amber-50 border border-amber-200 rounded-xl px-3 py-2"><strong>Bases novas ausentes no servidor.</strong></div>';
        if (elHab) { elHab.innerHTML = msg; elHab.classList.remove('d-none'); }
        if (elObras) { elObras.innerHTML = msg; elObras.classList.remove('d-none'); }
        return;
      }
      await renderizarHab(data);
      renderizarObras(data);
    } catch (err) {
      const msg = '<div class="text-xs text-amber-800 bg-amber-50 border border-amber-200 rounded-xl px-3 py-2">Painel expandido indisponível no momento.</div>';
      if (elHab) { elHab.innerHTML = msg; elHab.classList.remove('d-none'); }
      if (elObras) { elObras.innerHTML = msg; elObras.classList.remove('d-none'); }
    }
  };

  let carregado = false;
  function garantirCarga() {
    if (!carregado) {
      carregado = true;
      window.carregarPaineisExpandidosProgramas('');
    }
  }
  document.addEventListener('DOMContentLoaded', () => garantirCarga());
  document.addEventListener('click', (ev) => {
    const btn = ev.target && ev.target.closest ? ev.target.closest('#btn_pauta_resumo_habitacao, #btn_pauta_resumo_obras') : null;
    if (btn) garantirCarga();
  });
})();
