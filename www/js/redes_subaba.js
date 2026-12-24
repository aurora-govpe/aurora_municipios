// www/js/redes_subaba.js
// Subaba 3 de Regiões: Redes & Aderência (Panorama 25 Redes + Ficha 2011x2018 + Comparador 27x27)

(function () {
  const PE_BOUNDS = [
    [-41.36, -9.49],
    [-34.79, -7.15]
  ];

  const TEMAS_LABELS = {
    comercio: 'Comércio',
    saude_bm: 'Saúde Básica/Média',
    saude_alta: 'Saúde Alta Complex.',
    ensino: 'Ensino Superior',
    cultura: 'Cultura e Esporte',
    aeroporto: 'Aeroporto',
    transporte: 'Transporte Público',
    jornais: 'Jornais'
  };

  const ST = {
    iniciado: false,
    visao: 'panorama',
    resumoData: null,
    panBusca: '',
    panSortCol: 'pop_2022',
    panSortAsc: false,
    geoJSONPE: null,
    fichaRedeAtual: 'Caruaru',
    fichaModo: '2018', // '2018' | '2011' | 'mudancas'
    fichaData: null,
    fichaMapa: null,
    fichaPopup: null,
    compMapa: null,
    compPopup: null,
    compData: null,
    compUnidadeDestaque: ''
  };

  const esc = (s) => (window.AuroraRedes ? window.AuroraRedes.esc(s) : String(s || ''));
  const fmt = (v, d = 0) => (window.AuroraRedes ? window.AuroraRedes.fmtNum(v, d) : String(v || '-'));

  async function garantirGeoJSONPE() {
    if (ST.geoJSONPE) return ST.geoJSONPE;
    if (window.ESTADO_ABA_MAPAS && window.ESTADO_ABA_MAPAS.geoJSONBase) {
      ST.geoJSONPE = JSON.parse(JSON.stringify(window.ESTADO_ABA_MAPAS.geoJSONBase));
      return ST.geoJSONPE;
    }
    const bp = window.basePath || '';
    const urls = [
      `${bp}/api/ficha/mapa_indicador?sigla=pop_2026&com_geojson=1`.replace(/\/+/g, '/'),
      `${bp}/ficha/mapa_indicador?sigla=pop_2026&com_geojson=1`.replace(/\/+/g, '/')
    ];
    for (const u of urls) {
      try {
        const res = await window.fetchSeguro(u);
        if (!res || !res.ok) continue;
        const json = await res.json();
        if (json && json.geojson) {
          const fc = typeof json.geojson === 'string' ? JSON.parse(json.geojson) : json.geojson;
          (fc.features || []).forEach(f => {
            const p = f.properties || {};
            p.ibge6_clean = String(p.ibge6 || p.cod_ibge || '').substring(0, 6);
            p.nome_exibicao = p.municipio || p.name || p.nome || '-';
          });
          ST.geoJSONPE = fc;
          return fc;
        }
      } catch (e) {
        console.warn('[RedesSubaba] Falha ao carregar GeoJSON PE:', e);
      }
    }
    return null;
  }

  // =========================================================================
  // CONTROLE DE VISÕES
  // =========================================================================
  window.iniciarSubabaRedesRegioes = async function () {
    if (!ST.iniciado) {
      await window.consultarPainelRD('subaba_rd_redes', 'as redes urbanas', async () => {
        const dados = await window.AuroraRedes.carregarResumoRedes();
        if (!Array.isArray(dados?.redes) || dados.error) return null;
        return dados.redes.length ? dados : [];
      }, dados => {
        ST.resumoData = dados;
        renderizarTabelaPanorama();
        renderizarAlcancePolos();
        popularSelectsFichaEComparador();
        ST.iniciado = true;
      }, window.iniciarSubabaRedesRegioes);
    }
    if (ST.visao === 'ficha') {
      setTimeout(() => ST.fichaMapa && ST.fichaMapa.resize(), 80);
    } else if (ST.visao === 'comparador') {
      setTimeout(() => ST.compMapa && ST.compMapa.resize(), 80);
    }
  };

  window.rdRedesTrocarVisao = async function (visao) {
    ST.visao = visao || 'panorama';
    const vPan = document.getElementById('rd_redes_visao_panorama');
    const vFic = document.getElementById('rd_redes_visao_ficha');
    const vCom = document.getElementById('rd_redes_visao_comparador');
    if (vPan) vPan.classList.toggle('d-none', ST.visao !== 'panorama');
    if (vFic) vFic.classList.toggle('d-none', ST.visao !== 'ficha');
    if (vCom) vCom.classList.toggle('d-none', ST.visao !== 'comparador');

    const activeCls = 'btn btn-sm rounded-pill px-3 py-1 font-bold text-xs btn-primary text-white shadow-xs';
    const idleCls = 'btn btn-sm rounded-pill px-3 py-1 font-bold text-xs text-slate-600 bg-transparent border-0';
    ['panorama', 'ficha', 'comparador'].forEach(v => {
      const b = document.getElementById(`btn_rd_redes_visao_${v}`);
      if (b) {
        b.className = v === ST.visao ? activeCls : idleCls;
        b.setAttribute('aria-pressed', String(v === ST.visao));
      }
    });
    window.atualizarPdfRegioes();
    if (ST.visao === 'ficha') {
      await window.rdRedesCarregarFicha(ST.fichaRedeAtual);
      setTimeout(() => ST.fichaMapa && ST.fichaMapa.resize(), 80);
    } else if (ST.visao === 'comparador') {
      await window.rdRedesAtualizarComparador();
      setTimeout(() => ST.compMapa && ST.compMapa.resize(), 80);
    }
  };

  // =========================================================================
  // VISÃO 1: PANORAMA DAS 25 REDES + ALCANCE DOS POLOS
  // =========================================================================
  window.rdRedesFiltrarPanorama = function (txt) {
    ST.panBusca = String(txt || '').trim().toLowerCase();
    renderizarTabelaPanorama();
  };

  window.rdRedesOrdenarPanorama = function (col) {
    if (ST.panSortCol === col) ST.panSortAsc = !ST.panSortAsc;
    else {
      ST.panSortCol = col;
      ST.panSortAsc = col === 'rede_imediata' || col === 'hierarquia_2018';
    }
    renderizarTabelaPanorama();
  };

  function renderizarTabelaPanorama() {
    const tbody = document.getElementById('rd_redes_pan_tbody');
    if (!tbody || !ST.resumoData) return;
    let lista = (ST.resumoData.redes || []).slice();
    if (ST.panBusca) {
      lista = lista.filter(r => String(r.rede_imediata || '').toLowerCase().includes(ST.panBusca));
    }
    const col = ST.panSortCol;
    const asc = ST.panSortAsc ? 1 : -1;
    const campos = [...tbody.closest('table').querySelectorAll('th[data-coluna]')];
    const seletor = document.getElementById('rd_pan_coluna');
    const ordem = document.getElementById('rd_pan_ordem');
    if (seletor && !seletor.options.length) {
      campos.forEach(th => {
        seletor.add(new Option(th.dataset.rotulo, th.dataset.coluna));
        th.querySelector('button').onclick = () => window.rdRedesOrdenarPanorama(th.dataset.coluna);
      });
      seletor.onchange = () => window.rdRedesOrdenarPanorama(seletor.value);
      ordem.onclick = () => window.rdRedesOrdenarPanorama(ST.panSortCol);
    }
    if (seletor) {
      seletor.value = col;
      ordem.textContent = ST.panSortAsc ? '↑ Crescente' : '↓ Decrescente';
      campos.forEach(th => {
        if (th.dataset.coluna === col) th.setAttribute('aria-sort', ST.panSortAsc ? 'ascending' : 'descending');
        else th.removeAttribute('aria-sort');
      });
    }
    const valor = r => col === 'n_municipios' && r.rede_id != null && r.rede_id !== ''
      ? r.n_membros_2018 ?? r.n_municipios : r[col];
    lista.sort((a, b) => {
      const va = valor(a), vb = valor(b);
      if (va == null || vb == null) return Number(va == null) - Number(vb == null);
      if (col === 'rede_imediata' || col === 'hierarquia_2018') {
        return String(va).localeCompare(String(vb), 'pt-BR', { numeric: true }) * asc;
      }
      return (Number(va) - Number(vb)) * asc;
    });
    tbody.closest('.table-responsive').scrollTop = 0;
    if (!lista.length) {
      tbody.innerHTML = '<tr><td colspan="9" role="status">Nenhuma rede encontrada.</td></tr>';
      return;
    }

    tbody.innerHTML = lista.map(r => {
      const isPE = r.rede_id != null && r.rede_id !== '';
      const m11 = r.n_membros_2011 != null ? r.n_membros_2011 : '-';
      const m18 = r.n_membros_2018 != null ? r.n_membros_2018 : r.n_municipios;
      const badgeExt = isPE ? '' : '<span class="badge bg-slate-100 text-slate-600 border border-slate-200 rounded-pill text-[9px] ms-1">Polo externo</span>';
      const nome = esc(r.rede_imediata);
      return `
        <tr>
          <th scope="row" class="fw-bold">${isPE ? `<button type="button" class="rd-abrir-rede" aria-label="Abrir ficha da rede ${nome}">${nome}</button>` : nome + badgeExt}</th>
          <td class="text-center"><span class="badge bg-orange-50 text-[#c2410c] border border-orange-200 rounded-pill text-[10px]">${esc(r.hierarquia_2018 || '-')}</span></td>
          <td class="text-end"><span>${isPE ? `${fmt(m11)} → <strong>${fmt(m18)}</strong>` : fmt(r.n_municipios)}</span></td>
          <td class="text-end fw-semibold">${fmt(r.pop_2022)}</td>
          <td class="text-end">${fmt(r.leitos_sus_mil_rede, 2)}</td>
          <td class="text-end">${fmt(r.taxa_icsap_10k_rede, 1)}</td>
          <td class="text-end">${fmt(r.mat_pres_por_10k, 1)}</td>
          <td class="text-end">${fmt(r.ibc_anatel_pond, 1)}</td>
          <td class="text-end">${Number(r.n_mun_isolados_60km || 0) > 0 ? `<span class="badge bg-amber-50 text-amber-800 border border-amber-200 rounded-pill text-[10px]">${fmt(r.n_mun_isolados_60km)}</span>` : '0'}</td>
        </tr>`;
    }).join('');
    Array.from(tbody.rows).forEach((linha, i) => {
      Array.from(linha.cells).forEach((celula, j) => {
        if (campos[j]) celula.dataset.rotulo = campos[j].dataset.rotulo;
      });
      if (linha.querySelector('.rd-abrir-rede')) {
        linha.onclick = () => window.rdRedesAbrirFicha(lista[i].rede_imediata);
      }
    });
  }

  function renderizarAlcancePolos() {
    const grid = document.getElementById('rd_redes_alcance_grid');
    if (!grid || !ST.resumoData) return;
    const alcance = (ST.resumoData.alcance || []).slice(0, 12);
    grid.innerHTML = alcance.map(a => `
      <div class="p-3 rounded-2xl bg-slate-50 border border-slate-200/80">
        <div class="font-black text-xs text-slate-900 mb-1.5 text-truncate" title="${esc(a.centro_urbano)}">${esc(a.centro_urbano)}</div>
        <div class="d-flex justify-content-between text-[11px]"><span class="text-slate-600">Raio 50 km</span><strong>${fmt(Number(a.pop_50km || 0) / 1e6, 2)} mi</strong></div>
        <div class="d-flex justify-content-between text-[11px]"><span class="text-slate-600">Raio 100 km</span><strong class="text-[#c2410c]">${fmt(Number(a.pop_100km || 0) / 1e6, 2)} mi</strong></div>
        <div class="d-flex justify-content-between text-[11px]"><span class="text-slate-600">Raio 150 km</span><strong>${fmt(Number(a.pop_150km || 0) / 1e6, 2)} mi</strong></div>
      </div>`).join('');
  }

  function popularSelectsFichaEComparador() {
    const selFicha = document.getElementById('rd_redes_ficha_sel');
    if (selFicha && ST.resumoData) {
      const redesPE = (ST.resumoData.redes || []).filter(r => r.rede_id).sort((a, b) => String(a.rede_imediata).localeCompare(String(b.rede_imediata), 'pt-BR'));
      selFicha.innerHTML = redesPE.map(r => `<option value="${esc(r.rede_imediata)}">${esc(r.rede_imediata)} (${r.hierarquia_2018 || '-'})</option>`).join('');
      if (redesPE.some(r => r.rede_imediata === 'Caruaru')) selFicha.value = 'Caruaru';
      else if (redesPE[0]) ST.fichaRedeAtual = redesPE[0].rede_imediata;
    }

    const selA = document.getElementById('rd_redes_comp_a');
    const selB = document.getElementById('rd_redes_comp_b');
    const opts = (window.AuroraRedes && window.AuroraRedes.DIVISOES_OPCOES) || [];
    if (selA && selB && opts.length) {
      const htmlOpts = opts.map(o => `<option value="${esc(o.key)}">${esc(o.label)}</option>`).join('');
      selA.innerHTML = htmlOpts;
      selB.innerHTML = htmlOpts;
      selA.value = 'rd';
      selB.value = 'r18i';
    }
  }

  window.rdRedesAbrirFicha = async function (rede) {
    ST.fichaRedeAtual = rede;
    const sel = document.getElementById('rd_redes_ficha_sel');
    if (sel) sel.value = rede;
    await window.rdRedesTrocarVisao('ficha');
    document.getElementById('rd_redes_ficha_sel')?.focus();
  };

  // =========================================================================
  // VISÃO 2: FICHA DA REDE (2011 x 2018, MAPA, TEMAS, EQUIPAMENTOS & CINE)
  // =========================================================================
  window.rdRedesMudarModoFicha = function (modo) {
    ST.fichaModo = modo || '2018';
    ['2018', '2011', 'mudancas'].forEach(m => {
      const b = document.getElementById(`btn_ficha_rede_${m}`);
      if (!b) return;
      const ativo = m === ST.fichaModo;
      b.style.background = ativo ? '#ff5a26' : 'transparent';
      b.style.color = ativo ? '#ffffff' : '#334155';
    });
    renderizarMapaFichaRede();
  };

  window.rdRedesCarregarFicha = async function (rede) {
    if (rede) ST.fichaRedeAtual = rede;
    await window.consultarPainelRD('rd_redes_visao_ficha', 'a ficha da rede', async () => {
      const dados = await window.AuroraRedes.carregarFichaRede(ST.fichaRedeAtual);
      return dados?.resumo ? dados : null;
    }, async dados => {
      ST.fichaData = dados;
      renderizarFichaKpis(dados);
      renderizarFichaTemasEExtra(dados);
      renderizarFichaTabelaMuns(dados);
      await renderizarMapaFichaRede();
    }, () => window.rdRedesCarregarFicha(ST.fichaRedeAtual));
  };

  function renderizarFichaKpis(data) {
    const wrap = document.getElementById('rd_redes_ficha_kpis');
    if (!wrap) return;
    const r = data.resumo || {};
    const muns = data.municipios || [];
    const nEntrou = muns.filter(m => m.status_2011_2018 === 'Entrou').length;
    const nSaiu = muns.filter(m => m.status_2011_2018 === 'Saiu').length;
    wrap.innerHTML = `
      <div class="kpi-modern-card">
        <div class="kpi-modern-header"><span class="kpi-modern-title">MEMBROS (2011 → 2018)</span><div class="kpi-modern-icon" style="background:#fff7ed!important;color:#ff5a26!important;"><svg class="aurora-icon" aria-hidden="true"><use href="#icon-acao-mapa-redes"></use></svg></div></div>
        <div class="kpi-modern-body"><span class="kpi-modern-number">${fmt(r.n_membros_2011)} → ${fmt(r.n_membros_2018 || r.n_municipios)}</span><span class="kpi-modern-subtitle">+${nEntrou} entrou • -${nSaiu} saiu</span></div>
        <div class="kpi-modern-footer">Raio médio: ${fmt(r.km_medio_rede, 1)} km • Hier. ${esc(r.hierarquia_2018 || '-')}</div>
      </div>
      <div class="kpi-modern-card">
        <div class="kpi-modern-header"><span class="kpi-modern-title">POPULAÇÃO &amp; ALCANCE 100 KM</span><div class="kpi-modern-icon" style="background:#fffbeb!important;color:#d97706!important;"><svg class="aurora-icon" aria-hidden="true"><use href="#icon-nav-sobre-equipe"></use></svg></div></div>
        <div class="kpi-modern-body"><span class="kpi-modern-number">${fmt(r.pop_2022)}</span><span class="kpi-modern-subtitle">Pop. da rede (Censo 2022)</span></div>
        <div class="kpi-modern-footer">Alcance 100 km: ${r.pop_100km ? fmt(Number(r.pop_100km) / 1e6, 2) + ' mi hab.' : 'n.d.'}</div>
      </div>
      <div class="kpi-modern-card">
        <div class="kpi-modern-header"><span class="kpi-modern-title">SAÚDE SUS &amp; ISOLAMENTO</span><div class="kpi-modern-icon" style="background:#fef2f2!important;color:#dc2626!important;"><svg class="aurora-icon" aria-hidden="true"><use href="#icon-dim-saude-hospital"></use></svg></div></div>
        <div class="kpi-modern-body"><span class="kpi-modern-number">${fmt(r.leitos_sus_mil_rede, 2)}</span><span class="kpi-modern-subtitle">Leitos SUS / mil hab. (${fmt(r.leitos_uti_sus)} UTI)</span></div>
        <div class="kpi-modern-footer">${fmt(r.n_mun_isolados_60km)} isolados (&gt;60 km) • ICSAP ${fmt(r.taxa_icsap_10k_rede, 1)}/10k</div>
      </div>
      <div class="kpi-modern-card">
        <div class="kpi-modern-header"><span class="kpi-modern-title">ENSINO SUP. &amp; CONECTIVIDADE</span><div class="kpi-modern-icon" style="background:#eff6ff!important;color:#2563eb!important;"><svg class="aurora-icon" aria-hidden="true"><use href="#icon-dim-educacao"></use></svg></div></div>
        <div class="kpi-modern-body"><span class="kpi-modern-number">${fmt(r.mat_pres_por_10k, 1)}</span><span class="kpi-modern-subtitle">Matrículas pres. / 10k (${fmt(r.pct_sup_presencial, 1)}%)</span></div>
        <div class="kpi-modern-footer">IBC Anatel: ${fmt(r.ibc_anatel_pond, 1)} • ${fmt(r.n_gres_atendidas)} GRE(s)</div>
      </div>`;
  }

  function renderizarFichaTemasEExtra(data) {
    const temasEl = document.getElementById('rd_redes_ficha_temas');
    const extraEl = document.getElementById('rd_redes_ficha_extra');
    if (temasEl) {
      const lista = data.alcance_tematico || [];
      temasEl.innerHTML = lista.map(t => {
        const tot = Number(t.total_membros || 1);
        const at = Number(t.atendidos_pela_rede || 0);
        const pct = Math.min(100, Math.round((at / tot) * 100));
        return `
          <div>
            <div class="d-flex justify-content-between text-[11px] mb-0.5">
              <span class="fw-bold text-slate-700">${esc(TEMAS_LABELS[t.tema] || t.tema)}</span>
              <span class="text-slate-600"><strong>${at}</strong> / ${tot} muns (${pct}%)</span>
            </div>
            <div class="w-100 bg-slate-100 rounded-pill overflow-hidden" style="height:6px;">
              <div style="width:${pct}%;height:100%;background:${pct >= 75 ? '#2563eb' : (pct >= 40 ? '#f59e0b' : '#ff5a26')};"></div>
            </div>
          </div>`;
      }).join('');
    }
    if (extraEl) {
      const eq = data.equipamentos || {};
      const areas = (data.areas_cine || []).slice(0, 4);
      const campi = (data.campi_ies || []).length;
      extraEl.innerHTML = `
        <div class="mb-2">
          <strong class="text-slate-800">Equipamentos CNES na Rede:</strong>
          <span class="badge bg-slate-100 text-slate-800 border border-slate-200 rounded-pill text-[10px]">Tomógrafo: ${fmt(eq.tomo || 0)}</span>
          <span class="badge bg-slate-100 text-slate-800 border border-slate-200 rounded-pill text-[10px]">RM: ${fmt(eq.rm || 0)}</span>
          <span class="badge bg-slate-100 text-slate-800 border border-slate-200 rounded-pill text-[10px]">Mamógrafo: ${fmt(eq.mamo || 0)}</span>
          <span class="badge bg-slate-100 text-slate-800 border border-slate-200 rounded-pill text-[10px]">HD: ${fmt(eq.hd || 0)}</span>
          <span class="badge bg-slate-100 text-slate-800 border border-slate-200 rounded-pill text-[10px]">PET-CT: ${fmt(eq.pet || 0)}</span>
        </div>
        <div class="text-[11px] text-slate-600">
          <strong class="text-slate-800">Ensino Superior (${campi} sedes/campi):</strong>
          ${areas.length ? areas.map(a => `${esc(a.area_cine)} (${esc(a.modalidade)}: <b>${fmt(a.matriculas)}</b>)`).join(' • ') : 'Sem oferta presencial/EAD listada.'}
        </div>`;
    }
  }

  function renderizarFichaTabelaMuns(data) {
    const tbody = document.getElementById('rd_redes_ficha_tbody');
    if (!tbody) return;
    const statusBadge = (st) => {
      if (st === 'Permaneceu') return '<span class="badge bg-blue-50 text-blue-800 border border-blue-200 rounded-pill text-[10px]">Permaneceu</span>';
      if (st === 'Entrou') return '<span class="badge bg-emerald-50 text-emerald-800 border border-emerald-200 rounded-pill text-[10px]">Entrou (2018)</span>';
      return '<span class="badge bg-orange-50 text-[#c2410c] border border-orange-200 rounded-pill text-[10px]">Saiu (era 2011)</span>';
    };
    tbody.innerHTML = (data.municipios || []).map(m => {
      const alertas = [];
      if (m.isolado_60km) alertas.push('<span class="badge bg-red-50 text-red-700 border border-red-200 rounded-pill text-[9px]">Isolado &gt;60km</span>');
      if (Number(m.bypass_centro_3_mais || 0) === 1) alertas.push('<span class="badge bg-amber-50 text-amber-800 border border-amber-200 rounded-pill text-[9px]">Bypass</span>');
      const tMed = m.saude_m_tempo_med_min != null ? `${fmt(m.saude_m_tempo_med_min)} / ${fmt(m.saude_a_tempo_med_min)} min` : 'Sem dado';
      return `
        <tr>
          <td class="fw-bold text-slate-800">${esc(m.municipio)} <small class="text-slate-400">${esc(m.hierarquia_2018 || '')}</small></td>
          <td>${statusBadge(m.status_2011_2018)}</td>
          <td class="text-end">${fmt(m.pop_2022)}</td>
          <td class="text-end">${m.dist_centro_3_mais_km != null ? fmt(m.dist_centro_3_mais_km, 1) + ' km' : 'n.a.'}</td>
          <td class="text-center">${alertas.length ? alertas.join(' ') : '<span class="text-slate-400">-</span>'}</td>
          <td class="text-end">${tMed}</td>
          <td class="text-end">${fmt(m.leitos_sus_por_mil, 2)}</td>
          <td class="text-end">${fmt(m.mat_pres_por_10k_hab, 1)}</td>
        </tr>`;
    }).join('');
  }

  async function renderizarMapaFichaRede() {
    const dom = document.getElementById('rd_redes_ficha_mapa');
    const legEl = document.getElementById('rd_redes_ficha_mapa_legenda');
    if (!dom || !ST.fichaData || typeof maplibregl === 'undefined') return;
    const fcBase = await garantirGeoJSONPE();
    if (!fcBase) return;

    const statusMap = {};
    (ST.fichaData.municipios || []).forEach(m => {
      statusMap[String(m.ibge6 || '').substring(0, 6)] = m.status_2011_2018;
    });

    const modo = ST.fichaModo;
    const bounds = new maplibregl.LngLatBounds();
    const fc = JSON.parse(JSON.stringify(fcBase));
    fc.features.forEach(f => {
      const ib = f.properties.ibge6_clean;
      const st = statusMap[ib] || 'Fora';
      let cor = '#e2e8f0';
      if (modo === '2018') {
        cor = (st === 'Permaneceu' || st === 'Entrou') ? '#2563eb' : '#e2e8f0';
      } else if (modo === '2011') {
        cor = (st === 'Permaneceu' || st === 'Saiu') ? '#7c3aed' : '#e2e8f0';
      } else {
        if (st === 'Permaneceu') cor = '#2563eb';
        else if (st === 'Entrou') cor = '#16a34a';
        else if (st === 'Saiu') cor = '#ff5a26';
      }
      f.properties.ficha_cor = cor;
      f.properties.ficha_status = st;
      if (st !== 'Fora' && f.geometry && f.geometry.coordinates) {
        const walk = (c) => {
          if (!Array.isArray(c)) return;
          if (typeof c[0] === 'number' && typeof c[1] === 'number') bounds.extend(c);
          else c.forEach(walk);
        };
        walk(f.geometry.coordinates);
      }
    });

    if (legEl) {
      legEl.innerHTML = modo === 'mudancas'
        ? '<span class="text-[#2563eb] me-2">■ Permaneceu</span><span class="text-[#16a34a] me-2">■ Entrou</span><span class="text-[#ff5a26]">■ Saiu</span>'
        : (modo === '2011' ? '<span class="text-[#7c3aed]">■ Composição 2011</span>' : '<span class="text-[#2563eb]">■ Composição 2018</span>');
    }

    if (!ST.fichaMapa) {
      const estilo = typeof window.obterEstiloBaseMapa === 'function' ? window.obterEstiloBaseMapa() : { version: 8, sources: {}, layers: [] };
      ST.fichaMapa = new maplibregl.Map({ container: 'rd_redes_ficha_mapa', style: estilo, bounds: PE_BOUNDS, fitBoundsOptions: { padding: 18 } });
      ST.fichaPopup = new maplibregl.Popup({ closeButton: false, closeOnClick: false });
      ST.fichaMapa.on('load', () => {
        ST.fichaMapa.addSource('ficha_rede_src', { type: 'geojson', data: fc });
        ST.fichaMapa.addLayer({ id: 'ficha_rede_fill', type: 'fill', source: 'ficha_rede_src', paint: { 'fill-color': ['get', 'ficha_cor'], 'fill-opacity': 0.8 } });
        ST.fichaMapa.addLayer({ id: 'ficha_rede_line', type: 'line', source: 'ficha_rede_src', paint: { 'line-color': '#ffffff', 'line-width': 0.8 } });
        ST.fichaMapa.on('mousemove', 'ficha_rede_fill', (e) => {
          if (!e.features || !e.features.length) return;
          const p = e.features[0].properties || {};
          ST.fichaPopup.setLngLat(e.lngLat).setHTML(`<div style="font-size:11px;padding:2px 4px;"><strong>${esc(p.nome_exibicao)}</strong><br/>Status: ${esc(p.ficha_status)}</div>`).addTo(ST.fichaMapa);
        });
        ST.fichaMapa.on('mouseleave', 'ficha_rede_fill', () => ST.fichaPopup && ST.fichaPopup.remove());
        if (!bounds.isEmpty()) ST.fichaMapa.fitBounds(bounds, { padding: 28, duration: 300 });
      });
    } else if (ST.fichaMapa.getSource('ficha_rede_src')) {
      ST.fichaMapa.getSource('ficha_rede_src').setData(fc);
      if (!bounds.isEmpty()) ST.fichaMapa.fitBounds(bounds, { padding: 28, duration: 300 });
    }
  }

  // =========================================================================
  // VISÃO 3: COMPARADOR DE DIVISÕES 27x27 (COINCIDE vs. DIVERGE)
  // =========================================================================
  window.rdRedesTrocarAB = function () {
    const selA = document.getElementById('rd_redes_comp_a');
    const selB = document.getElementById('rd_redes_comp_b');
    if (!selA || !selB) return;
    const tmp = selA.value;
    selA.value = selB.value;
    selB.value = tmp;
    window.rdRedesAtualizarComparador();
  };

  window.rdRedesAtualizarComparador = async function () {
    const a = document.getElementById('rd_redes_comp_a')?.value || 'rd';
    const b = document.getElementById('rd_redes_comp_b')?.value || 'r18i';
    await window.consultarPainelRD('rd_redes_visao_comparador', 'a comparação das divisões', async () => {
      const dados = await window.AuroraRedes.carregarComparadorDivisoes(a, b);
      return dados?.kpis ? dados : null;
    }, renderizarComparador, window.rdRedesAtualizarComparador);
  };

  async function renderizarComparador(data) {
    ST.compData = data;
    ST.compUnidadeDestaque = '';
    const btnLimpar = document.getElementById('rd_redes_comp_limpar_dest');
    if (btnLimpar) btnLimpar.classList.add('d-none');

    const leituraEl = document.getElementById('rd_redes_comp_leitura');
    if (leituraEl) {
      leituraEl.innerHTML = `<svg class="aurora-icon text-[#ff5a26] me-1.5" aria-hidden="true"><use href="#icon-acao-metodologia-calculo"></use></svg><strong>Leitura:</strong> ${esc(data.leitura)} <span class="text-slate-600 ms-1">(Azul = município está na classe predominante de B para a sua unidade de A; Laranja = diverge/atravessa fronteira).</span>`;
    }

    const k = data.kpis;
    const kpisEl = document.getElementById('rd_redes_comp_kpis');
    if (kpisEl) {
      kpisEl.innerHTML = `
        <div class="kpi-modern-card">
          <div class="kpi-modern-header"><span class="kpi-modern-title">POPULAÇÃO COINCIDE</span><div class="kpi-modern-icon" style="background:#eff6ff!important;color:#2563eb!important;"><svg class="aurora-icon" aria-hidden="true"><use href="#icon-nav-sobre-equipe"></use></svg></div></div>
          <div class="kpi-modern-body"><span class="kpi-modern-number">${fmt(k.pct_pop_coincide, 1)}%</span><span class="kpi-modern-subtitle">Censo 2022 na classe modal</span></div>
          <div class="kpi-modern-footer">${esc(data.label_a)} × ${esc(data.label_b)}</div>
        </div>
        <div class="kpi-modern-card">
          <div class="kpi-modern-header"><span class="kpi-modern-title">MUNICÍPIOS COINCIDEM</span><div class="kpi-modern-icon" style="background:#ecfdf5!important;color:#16a34a!important;"><svg class="aurora-icon" aria-hidden="true"><use href="#icon-nav-municipios"></use></svg></div></div>
          <div class="kpi-modern-body"><span class="kpi-modern-number">${fmt(k.pct_mun_coincide, 1)}%</span><span class="kpi-modern-subtitle">${fmt(k.n_muns_coincide)} de ${fmt(k.total_muns)} muns</span></div>
          <div class="kpi-modern-footer">Sem Noronha (n/a rodoviário)</div>
        </div>
        <div class="kpi-modern-card">
          <div class="kpi-modern-header"><span class="kpi-modern-title">UNIDADES CORTADAS</span><div class="kpi-modern-icon" style="background:#fff7ed!important;color:#ff5a26!important;"><svg class="aurora-icon" aria-hidden="true"><use href="#icon-dim-economia-confeccao"></use></svg></div></div>
          <div class="kpi-modern-body"><span class="kpi-modern-number">${fmt(k.n_unidades_cortadas)} / ${fmt(k.total_unidades_a)}</span><span class="kpi-modern-subtitle">Unidades de A fragmentadas</span></div>
          <div class="kpi-modern-footer">Atravessam ≥2 classes de B</div>
        </div>
        <div class="kpi-modern-card">
          <div class="kpi-modern-header"><span class="kpi-modern-title">MENOR ADERÊNCIA</span><div class="kpi-modern-icon" style="background:#fef2f2!important;color:#dc2626!important;"><svg class="aurora-icon" aria-hidden="true"><use href="#icon-status-alerta-atencao"></use></svg></div></div>
          <div class="kpi-modern-body"><span class="kpi-modern-number">${data.unidades && data.unidades[0] ? fmt(data.unidades[0].pct_pop, 1) + '%' : '-'}</span><span class="kpi-modern-subtitle text-truncate">${data.unidades && data.unidades[0] ? esc(data.unidades[0].unidade) : '-'}</span></div>
          <div class="kpi-modern-footer">Maior fragmentação em A</div>
        </div>`;
    }

    const tbody = document.getElementById('rd_redes_comp_tbody');
    if (tbody) {
      tbody.innerHTML = (data.unidades || []).map(u => `
        <tr onclick="window.rdRedesDestacarUnidadeComp('${esc(u.unidade)}')" style="cursor:pointer;" title="Destacar ${esc(u.unidade)} no mapa">
          <td class="fw-bold text-slate-800">${esc(u.unidade)}</td>
          <td class="text-slate-600">${esc(u.classe_modal_b)}</td>
          <td class="text-end fw-black ${u.pct_pop < 60 ? 'text-[#c2410c]' : 'text-[#2563eb]'}">${fmt(u.pct_pop, 1)}%</td>
          <td class="text-end">${u.n_coincide}/${u.n_muns}</td>
          <td class="text-center">${u.n_classes_b > 1 ? `<span class="badge bg-orange-50 text-[#c2410c] border border-orange-200 rounded-pill text-[10px]">${u.n_classes_b}</span>` : '1'}</td>
        </tr>`).join('');
    }

    await renderizarMapaComparador();
  };

  window.rdRedesDestacarUnidadeComp = function (unidade) {
    ST.compUnidadeDestaque = unidade || '';
    const btnLimpar = document.getElementById('rd_redes_comp_limpar_dest');
    if (btnLimpar) btnLimpar.classList.toggle('d-none', !ST.compUnidadeDestaque);
    renderizarMapaComparador();
  };

  async function renderizarMapaComparador() {
    const dom = document.getElementById('rd_redes_comp_mapa');
    if (!dom || !ST.compData || typeof maplibregl === 'undefined') return;
    const fcBase = await garantirGeoJSONPE();
    if (!fcBase) return;

    const munMap = {};
    (ST.compData.municipios || []).forEach(m => {
      munMap[String(m.ibge6 || '').substring(0, 6)] = m;
    });

    const dest = ST.compUnidadeDestaque;
    const fc = JSON.parse(JSON.stringify(fcBase));
    fc.features.forEach(f => {
      const m = munMap[f.properties.ibge6_clean];
      if (!m) {
        f.properties.comp_cor = '#e2e8f0';
        f.properties.comp_op = 0.4;
        f.properties.comp_info = 'Sem dado';
      } else {
        const matchFocus = !dest || m.classe_a === dest;
        f.properties.comp_cor = m.coincide ? '#2563eb' : '#ff5a26';
        f.properties.comp_op = matchFocus ? 0.82 : 0.16;
        f.properties.comp_info = `${m.classe_a} → ${m.classe_b} (${m.coincide ? 'Coincide' : 'Diverge; modal: ' + m.classe_modal_b})`;
      }
    });

    if (!ST.compMapa) {
      const estilo = typeof window.obterEstiloBaseMapa === 'function' ? window.obterEstiloBaseMapa() : { version: 8, sources: {}, layers: [] };
      ST.compMapa = new maplibregl.Map({ container: 'rd_redes_comp_mapa', style: estilo, bounds: PE_BOUNDS, fitBoundsOptions: { padding: 18 } });
      ST.compPopup = new maplibregl.Popup({ closeButton: false, closeOnClick: false });
      ST.compMapa.on('load', () => {
        ST.compMapa.addSource('comp_div_src', { type: 'geojson', data: fc });
        ST.compMapa.addLayer({ id: 'comp_div_fill', type: 'fill', source: 'comp_div_src', paint: { 'fill-color': ['get', 'comp_cor'], 'fill-opacity': ['get', 'comp_op'] } });
        ST.compMapa.addLayer({ id: 'comp_div_line', type: 'line', source: 'comp_div_src', paint: { 'line-color': '#ffffff', 'line-width': 0.8 } });
        ST.compMapa.on('mousemove', 'comp_div_fill', (e) => {
          if (!e.features || !e.features.length) return;
          const p = e.features[0].properties || {};
          ST.compPopup.setLngLat(e.lngLat).setHTML(`<div style="font-size:11px;padding:2px 4px;max-width:240px;"><strong>${esc(p.nome_exibicao)}</strong><br/>${esc(p.comp_info)}</div>`).addTo(ST.compMapa);
        });
        ST.compMapa.on('mouseleave', 'comp_div_fill', () => ST.compPopup && ST.compPopup.remove());
      });
    } else if (ST.compMapa.getSource('comp_div_src')) {
      ST.compMapa.getSource('comp_div_src').setData(fc);
    }
  }
})();
