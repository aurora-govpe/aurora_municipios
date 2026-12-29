// www/js/obras_hab_mapas.js
// Cenário 1 refinado para Mapas -> Obras & Habitação:
// - zoom < 10: coroplético municipal limpo + pinos clusterizados estratégicos (sem H3)
// - zoom >= 10: polígono municipal quase transparente (só contorno) + H3 res 8 abaixo dos pinos
// - Troca real de quintil (PE / RD / Município), hover rico, legenda flutuante atualizada e clique próprio.

(function () {
  const ZOOM_MIN_H3 = 10;
  const CORES_QUINTIL = {
    1: '#dc2626',
    2: '#ea580c',
    3: '#f59e0b',
    4: '#0d9488',
    5: '#1d4ed8'
  };
  const CORES_FONTE = {
    MCMV: '#ff5a26',
    SEHAB: '#0d9488',
    ObrasGov: '#2563eb',
    PERPART: '#0d9488',
    CNO: '#9333ea'
  };
  const ROTULOS_QUINTIL = {
    pe: 'Estadual (PE)',
    rd: 'Por RD',
    mun: 'Dentro do Município'
  };

  const CACHE = {
    resumos: {},
    pontos: {},
    quintisResumo: {},
    geoHexById: null,
    promessaGeo: null,
    debounceTimer: null,
    ultimoBboxKey: '',
    reqSeq: 0,
    ptsReqSeq: 0,
    ultimoCliqueAtivo: 0
  };

  function bp() {
    return window.basePath || '';
  }

  function urlApi(path) {
    return `${bp()}/api${path}`.replace(/\/+/g, '/');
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
    if (v === null || v === undefined || v === '' || isNaN(Number(v))) return '-';
    return Math.round(Number(v)).toLocaleString('pt-BR');
  }

  function fmtMoeda(v) {
    const n = Number(v || 0);
    if (!isFinite(n) || n <= 0) return '-';
    if (n >= 1e9) return 'R$ ' + (n / 1e9).toLocaleString('pt-BR', { maximumFractionDigits: 2 }) + ' Bi';
    if (n >= 1e6) return 'R$ ' + (n / 1e6).toLocaleString('pt-BR', { maximumFractionDigits: 2 }) + ' Mi';
    if (n >= 1e3) return 'R$ ' + (n / 1e3).toLocaleString('pt-BR', { maximumFractionDigits: 1 }) + ' mil';
    return 'R$ ' + n.toLocaleString('pt-BR', { maximumFractionDigits: 0 });
  }

  function fmtPct(v) {
    if (v === null || v === undefined || isNaN(Number(v))) return '-';
    return Number(v).toLocaleString('pt-BR', { minimumFractionDigits: 1, maximumFractionDigits: 1 }) + '%';
  }

  function fmtFaixaRenda(q, modo) {
    if (!q) return '';
    const rMin = q.renda_min != null && !isNaN(Number(q.renda_min)) ? Number(q.renda_min) : null;
    const rMax = q.renda_max != null && !isNaN(Number(q.renda_max)) ? Number(q.renda_max) : null;
    if (rMin === null && rMax === null) return '';
    const f = (v) => 'R$ ' + Math.round(v).toLocaleString('pt-BR');
    const qi = Number(q.quintil);
    if (modo === 'pe') {
      if (qi === 1 && rMax !== null) return `≤ ${f(rMax)}`;
      if (qi === 5 && rMin !== null) return `> ${f(rMin)}`;
    }
    if (rMin !== null && rMax !== null) return `${f(rMin)}–${f(rMax)}`;
    return rMax !== null ? `≤ ${f(rMax)}` : `≥ ${f(rMin)}`;
  }

  function lerControles() {
    const rawDominio = document.getElementById('mapas_oh_dominio')?.value || 'social';
    const sehabQuintil = document.getElementById('mapas_hab_quintil')?.value || 'pe_padrao';
    const usaSehabH3 = rawDominio === 'sehab_estadual' && sehabQuintil !== 'pe_padrao';
    const dominio = usaSehabH3 ? 'sehab' : rawDominio;
    const quintil = usaSehabH3
      ? sehabQuintil
      : (document.getElementById('mapas_oh_quintil')?.value || 'pe');
    const rd = document.getElementById('mapas_filtro_rd')?.value || '';
    return {
      rawDominio,
      sehabQuintil,
      usaSehabH3,
      dominio,
      quintil,
      rd,
      rural: document.getElementById('mapas_oh_rural')?.value || 'todos',
      fcu: document.getElementById('mapas_oh_fcu')?.checked ? '1' : '0',
      descompasso: document.getElementById('mapas_oh_descompasso')?.checked ? '1' : '0',
      mostrarPontos: document.getElementById('mapas_oh_pontos')?.checked !== false
    };
  }

  function metricaMunicipal(mun, dominio) {
    if (!mun) return 0;
    switch (dominio) {
      case 'sehab':
        return Number(mun.sehab_uh || 0);
      case 'mercado':
        return Number(mun.cno_unifam || 0) + Number(mun.cno_multifam || 0);
      case 'infra':
        return Number(mun.obrasgov_n || 0) + Number(mun.cehab_nao_hab || 0);
      case 'reurb':
        return Number(mun.perpart_titulos || 0);
      case 'fontes':
        return Number(mun.n_fontes_obras_ativas || 0);
      case 'social':
      default:
        return Number(mun.mcmv_uh_contratadas || 0);
    }
  }

  function rotuloMetricaMunicipal(dominio) {
    return {
      sehab: 'SEHAB / Morar Bem — UH',
      social: 'MCMV — UH contratadas',
      mercado: 'CNO — Resid. uni/multifamiliar',
      infra: 'ObrasGov + CEHAB não hab.',
      reurb: 'PERPART/REURB — Títulos',
      fontes: 'Fontes de obras ativas (0–5)'
    }[dominio] || 'MCMV — UH contratadas';
  }

  async function fetchJSON(url) {
    const fn = typeof window.fetchSeguro === 'function' ? window.fetchSeguro : fetch;
    const res = await fn(url);
    if (!res || !res.ok) throw new Error(`HTTP ${res ? res.status : 'erro'} em ${url}`);
    return res.json();
  }

  async function garantirResumo(dominio) {
    const key = dominio || 'social';
    if (CACHE.resumos[key]) return CACHE.resumos[key];
    const data = await fetchJSON(urlApi(`/obras-habitacao/resumo?dominio=${encodeURIComponent(key)}`));
    CACHE.resumos[key] = data;
    return data;
  }

  async function garantirGeoHex() {
    if (CACHE.geoHexById) return CACHE.geoHexById;
    if (CACHE.promessaGeo) return CACHE.promessaGeo;
    const u = `${bp()}/api/data/geojson/renda_h3_res8_pe.geojson`.replace(/\/+/g, '/');
    CACHE.promessaGeo = fetchJSON(u)
      .then((fc) => {
        const mapa = new Map();
        (fc?.features || []).forEach((f) => {
          const id = String(f?.properties?.id_hex || '');
          if (id) mapa.set(id, f.geometry);
        });
        CACHE.geoHexById = mapa;
        return mapa;
      })
      .catch((err) => {
        CACHE.promessaGeo = null;
        throw err;
      });
    return CACHE.promessaGeo;
  }

  function construirExpressaoStep(maxVal) {
    const mv = Number(maxVal || 0);
    if (!isFinite(mv) || mv <= 0) return '#e2e8f0';
    const candidatos = [
      { v: 1, cor: '#fed7aa' },
      { v: Math.round(mv * 0.15), cor: '#fb923c' },
      { v: Math.round(mv * 0.45), cor: '#ea580c' },
      { v: Math.round(mv * 0.8), cor: '#9a3412' }
    ];
    const stops = [];
    let ultimo = 0;
    for (const c of candidatos) {
      if (c.v > ultimo && c.v <= mv) {
        stops.push(c.v, c.cor);
        ultimo = c.v;
      }
    }
    if (!stops.length) {
      return ['case', ['>', ['coalesce', ['get', 'oh_val'], 0], 0], '#fb923c', '#f1f5f9'];
    }
    return ['step', ['coalesce', ['get', 'oh_val'], 0], '#f1f5f9', ...stops];
  }

  function ajustarOpacidadeMunicipal(map, h3Ativo) {
    if (!map || !map.getLayer('mapas_mun_fill')) return;
    if (h3Ativo) {
      // Quando H3 está visível, deixa o polígono quase transparente para não poluir/competir com os hexágonos
      map.setPaintProperty('mapas_mun_fill', 'fill-opacity', 0.04);
      if (map.getLayer('mapas_mun_line')) {
        map.setPaintProperty('mapas_mun_line', 'line-width', 1.1);
        map.setPaintProperty('mapas_mun_line', 'line-color', '#1e293b');
      }
    } else {
      map.setPaintProperty('mapas_mun_fill', 'fill-opacity', [
        'case', ['boolean', ['get', 'is_rd_match'], true], 0.8, 0.15
      ]);
      if (map.getLayer('mapas_mun_line')) {
        map.setPaintProperty('mapas_mun_line', 'line-width', 0.8);
        map.setPaintProperty('mapas_mun_line', 'line-color', '#475569');
      }
    }
  }

  function aplicarCoropleticoMunicipal(map, dados, dominio) {
    const est = window.ESTADO_ABA_MAPAS;
    if (!map || !est || !est.geoJSONBase || !dados) return { maxVal: 0 };
    const porIbge = new Map();
    let maxVal = 0;
    (dados.municipios || []).forEach((m) => {
      const i6 = String(m.ibge6 || '').slice(0, 6);
      const val = metricaMunicipal(m, dominio);
      porIbge.set(i6, { m, val });
      if (val > maxVal) maxVal = val;
    });
    (est.geoJSONBase.features || []).forEach((f) => {
      const p = f.properties || {};
      const entry = porIbge.get(String(p.ibge6_clean || '').slice(0, 6));
      p.oh_val = entry ? entry.val : 0;
      p.oh_fcu = entry ? entry.m.pct_pop_fcu : 0;
      p.oh_rur = entry ? entry.m.pct_pop_rural : 0;
      p.oh_fontes = entry ? entry.m.n_fontes_obras_ativas : 0;
    });
    const src = map.getSource('mapas_pe_muns_src');
    if (src) src.setData(est.geoJSONBase);
    if (map.getLayer('mapas_mun_fill')) {
      map.setPaintProperty('mapas_mun_fill', 'fill-color', construirExpressaoStep(maxVal));
      ajustarOpacidadeMunicipal(map, map.getZoom() >= ZOOM_MIN_H3);
    }
    return { maxVal };
  }

  function htmlDetalhesDominioHex(p, dominio) {
    const linhas = [];
    if (dominio === 'social') {
      linhas.push(['MCMV (proj. / UH contr.)', `${fmtInt(p.mcmv_proj_n || 0)} / ${fmtInt(p.mcmv_uh_contratadas || 0)}`]);
      linhas.push(['SEHAB (proj. / UH)', `${fmtInt(p.sehab_n || 0)} / ${fmtInt(p.sehab_uh || 0)}`]);
      linhas.push(['CEHAB Hab. / CNO pop.', `${fmtInt(p.cehab_habitacao || 0)} / ${fmtInt(p.cno_resid_pop || 0)}`]);
    } else if (dominio === 'sehab') {
      linhas.push(['SEHAB (proj. / UH)', `${fmtInt(p.sehab_n || 0)} / ${fmtInt(p.sehab_uh || 0)}`]);
    } else if (dominio === 'mercado') {
      linhas.push(['CNO Unifamiliar', fmtInt(p.cno_resid_unifam || 0)]);
      linhas.push(['CNO Multifamiliar', fmtInt(p.cno_resid_multifam || 0)]);
    } else if (dominio === 'infra') {
      const cehabNaoHab = Math.max(0, Number(p.cehab_obras || 0) - Number(p.cehab_habitacao || 0));
      linhas.push(['ObrasGov (total / exec.)', `${fmtInt(p.obrasgov_n || 0)} / ${fmtInt(p.obrasgov_em_exec || 0)}`]);
      linhas.push(['ObrasGov (concl. / paral.)', `${fmtInt(p.obrasgov_concluidas || 0)} / ${fmtInt(p.obrasgov_paralisadas || 0)}`]);
      linhas.push(['CEHAB não hab.', fmtInt(cehabNaoHab)]);
    } else if (dominio === 'reurb') {
      linhas.push(['PERPART registros', fmtInt(p.perpart_n || 0)]);
      linhas.push(['Títulos (concl.)', `${fmtInt(p.perpart_titulos || 0)} (${fmtInt(p.perpart_concluidas || 0)})`]);
    } else {
      linhas.push(['Fontes de obras ativas', fmtInt(p.n_fontes_obras_ativas || 0)]);
    }
    return linhas.map(([k, v]) => `<div class="d-flex justify-content-between gap-2"><span class="text-slate-600">${esc(k)}:</span><strong>${esc(v)}</strong></div>`).join('');
  }

  function montarTooltipHex(p, ctrl) {
    const q = Number(p.q || 0);
    const qLabel = q >= 1 && q <= 5 ? `Q${q}` : 'Sem renda';
    const qCor = CORES_QUINTIL[q] || '#64748b';
    const mun = p.name_muni || p.municipio || '-';
    const badges = [];
    if (Number(p.flag_fcu) === 1 || String(p.flag_fcu).toLowerCase() === 'true') {
      badges.push(`<span class="badge bg-purple-700 text-white me-1">FCU${p.n_fcus ? ' (' + fmtInt(p.n_fcus) + ')' : ''}</span>`);
    }
    if (Number(p.flag_rural) === 1 || String(p.flag_rural).toLowerCase() === 'true') {
      badges.push('<span class="badge bg-emerald-700 text-white me-1">Rural</span>');
    } else {
      badges.push('<span class="badge bg-slate-600 text-white me-1">Urbano</span>');
    }
    if (Number(p.flag_descompasso_rd_q12) === 1 || String(p.flag_descompasso_rd_q12).toLowerCase() === 'true') {
      badges.push('<span class="badge bg-rose-700 text-white">Descomp. RD</span>');
    }
    const renda = p.avg_inc_resp != null && p.avg_inc_resp !== '' ? fmtMoeda(p.avg_inc_resp) : 'n.d.';
    return `
      <div style="font-size:11px;min-width:235px;padding:4px;">
        <div class="d-flex justify-content-between align-items-center gap-2 mb-1">
          <strong class="text-slate-900">${esc(mun)}</strong>
          <span class="badge text-white" style="background:${qCor};">${esc(qLabel)} · ${esc(ROTULOS_QUINTIL[ctrl.quintil] || 'PE')}</span>
        </div>
        <div class="mb-1.5">${badges.join('')}</div>
        <div class="border-top border-bottom py-1 my-1">
          ${htmlDetalhesDominioHex(p, ctrl.dominio)}
        </div>
        <div class="d-flex justify-content-between"><span class="text-slate-600">Renda média (entorno):</span><strong>${esc(renda)}</strong></div>
        <div class="d-flex justify-content-between"><span class="text-slate-600">Moradores (est.):</span><strong>${fmtInt(p.pop_ph)}</strong></div>
        <div class="d-flex justify-content-between"><span class="text-slate-600">Escolas / Hosp. / Compesa:</span><strong>${fmtInt(p.n_escolas || 0)} / ${fmtInt(p.n_hospitais_sus || 0)} / ${fmtInt(p.n_sistemas_compesa || 0)}</strong></div>
        ${p.via_prop_problema != null ? `<div class="d-flex justify-content-between"><span class="text-slate-600">Vias c/ problema:</span><strong>${fmtPct(Number(p.via_prop_problema) * 100)}</strong></div>` : ''}
      </div>`;
  }

  function montarTooltipPonto(p) {
    const fonte = p.fonte || '-';
    const cor = CORES_FONTE[fonte] || '#334155';
    const valNum = Number(p.valor || 0);
    const valLabel = fonte === 'MCMV'
      ? (valNum > 0 ? `${fmtInt(valNum)} UH contratadas` : '-')
      : fonte === 'PERPART'
        ? (valNum > 0 ? `${fmtInt(valNum)} títulos` : '-')
        : (valNum > 0 ? `${fmtMoeda(valNum)} (previsto, R$ nom.)` : '-');
    return `
      <div style="font-size:11px;min-width:215px;padding:4px;">
        <div class="d-flex align-items-center justify-content-between gap-2 mb-1">
          <span class="badge text-white" style="background:${cor};">${esc(fonte)}</span>
          <span class="text-[10px] text-slate-500">${esc(p.status || '-')}</span>
        </div>
        <div class="fw-bold text-slate-900 mb-1">${esc(p.nome || fonte)}</div>
        ${p.modalidade ? `<div class="text-[10px] text-slate-600 mb-0.5">Tipo / Modalidade: <strong>${esc(p.modalidade)}</strong></div>` : ''}
        <div class="text-[10px] text-slate-600">Valor / Porte: <strong>${esc(valLabel)}</strong></div>
      </div>`;
  }

  function abrirDrawerItemOH(titulo, subtitulo, htmlBody) {
    const drawer = document.getElementById('mapas_drawer_detalhe');
    if (!drawer) return;
    const imgBand = document.getElementById('mapas_drawer_bandeira');
    if (imgBand) imgBand.classList.add('d-none');
    const benchUF = document.getElementById('mapas_drawer_benchmarks_uf');
    if (benchUF) benchUF.classList.add('d-none');
    const perfilPE = document.getElementById('mapas_drawer_perfil_pe');
    if (perfilPE) perfilPE.classList.add('d-none');
    const redesBox = document.getElementById('mapas_drawer_redes_pe');
    if (redesBox) redesBox.classList.add('d-none');
    const cardInd = document.getElementById('mapas_drawer_indicador_card');
    if (cardInd) {
      cardInd.classList.remove('d-none');
      const elN = document.getElementById('mapas_drawer_ind_nome');
      const elV = document.getElementById('mapas_drawer_ind_valor');
      const elR1 = document.getElementById('mapas_drawer_ind_rank_pe');
      const elR2 = document.getElementById('mapas_drawer_ind_rank_rd');
      if (elN) elN.textContent = subtitulo;
      if (elV) elV.innerHTML = htmlBody;
      if (elR1) elR1.textContent = '';
      if (elR2) elR2.textContent = '';
    }
    const rd = document.getElementById('mapas_drawer_rd');
    const nm = document.getElementById('mapas_drawer_nome');
    const ib = document.getElementById('mapas_drawer_ibge');
    if (rd) rd.textContent = 'Obras & Habitação';
    if (nm) nm.textContent = titulo;
    if (ib) ib.textContent = subtitulo;
    drawer.classList.remove('d-none');
  }

  function garantirLayersObrasHab(map) {
    if (!map.getSource('oh_h3_src')) {
      map.addSource('oh_h3_src', {
        type: 'geojson',
        data: { type: 'FeatureCollection', features: [] }
      });
    }
    if (!map.getSource('oh_pts_src')) {
      map.addSource('oh_pts_src', {
        type: 'geojson',
        data: { type: 'FeatureCollection', features: [] },
        cluster: true,
        clusterMaxZoom: 12,
        clusterRadius: 38
      });
    }

    // H3 SEMPRE abaixo dos pontos e clusters!
    if (!map.getLayer('oh_h3_fill')) {
      map.addLayer({
        id: 'oh_h3_fill',
        type: 'fill',
        source: 'oh_h3_src',
        minzoom: ZOOM_MIN_H3,
        layout: { visibility: 'none' },
        paint: {
          'fill-color': [
            'match', ['get', 'q'],
            1, CORES_QUINTIL[1],
            2, CORES_QUINTIL[2],
            3, CORES_QUINTIL[3],
            4, CORES_QUINTIL[4],
            5, CORES_QUINTIL[5],
            '#cbd5e1'
          ],
          'fill-opacity': ['case', ['==', ['get', 'has_obra'], 1], 0.85, 0.55]
        }
      });
    }
    if (!map.getLayer('oh_h3_line')) {
      map.addLayer({
        id: 'oh_h3_line',
        type: 'line',
        source: 'oh_h3_src',
        minzoom: ZOOM_MIN_H3,
        layout: { visibility: 'none' },
        paint: { 'line-color': '#334155', 'line-width': 0.4, 'line-opacity': 0.55 }
      });
    }
    if (!map.getLayer('oh_pts_clusters')) {
      map.addLayer({
        id: 'oh_pts_clusters',
        type: 'circle',
        source: 'oh_pts_src',
        filter: ['has', 'point_count'],
        layout: { visibility: 'none' },
        paint: {
          'circle-color': '#ff5a26',
          'circle-radius': ['step', ['get', 'point_count'], 13, 20, 17, 80, 22],
          'circle-stroke-width': 2,
          'circle-stroke-color': '#ffffff',
          'circle-opacity': 0.94
        }
      });
    }
    if (!map.getLayer('oh_pts_count')) {
      map.addLayer({
        id: 'oh_pts_count',
        type: 'symbol',
        source: 'oh_pts_src',
        filter: ['has', 'point_count'],
        layout: {
          visibility: 'none',
          'text-field': '{point_count_abbreviated}',
          'text-size': 11,
          'text-font': ['Open Sans Bold', 'Arial Unicode MS Bold']
        },
        paint: { 'text-color': '#ffffff' }
      });
    }
    if (!map.getLayer('oh_pts_circle')) {
      map.addLayer({
        id: 'oh_pts_circle',
        type: 'circle',
        source: 'oh_pts_src',
        filter: ['!', ['has', 'point_count']],
        layout: { visibility: 'none' },
        paint: {
          'circle-color': [
            'match', ['get', 'fonte'],
            'MCMV', CORES_FONTE.MCMV,
            'SEHAB', CORES_FONTE.SEHAB,
            'ObrasGov', CORES_FONTE.ObrasGov,
            'PERPART', CORES_FONTE.PERPART,
            'CNO', CORES_FONTE.CNO,
            '#334155'
          ],
          'circle-radius': ['interpolate', ['linear'], ['zoom'], 6, 4.5, 10, 6.8, 13, 9],
          'circle-stroke-width': 1.8,
          'circle-stroke-color': '#ffffff',
          'circle-opacity': 0.96
        }
      });
    }

    // Garante ordem final: mun_fill -> mun_line -> oh_h3_fill -> oh_h3_line -> oh_pts_*
    ['oh_pts_clusters', 'oh_pts_count', 'oh_pts_circle'].forEach((id) => {
      if (map.getLayer(id)) map.moveLayer(id);
    });

    if (!map._ohEventosBound) {
      map._ohEventosBound = true;
      const popup = new maplibregl.Popup({ closeButton: false, closeOnClick: false, offset: 12 });

      map.on('mousemove', 'oh_pts_circle', (e) => {
        if (window.ESTADO_ABA_MAPAS?.modoAba !== 'habitacao' || !e.features?.length) return;
        map.getCanvas().style.cursor = 'pointer';
        popup.setLngLat(e.lngLat).setHTML(montarTooltipPonto(e.features[0].properties || {})).addTo(map);
      });
      map.on('mouseleave', 'oh_pts_circle', () => {
        map.getCanvas().style.cursor = '';
        popup.remove();
      });

      map.on('mousemove', 'oh_h3_fill', (e) => {
        if (window.ESTADO_ABA_MAPAS?.modoAba !== 'habitacao' || !e.features?.length) return;
        // Evita sobrepor hover se o ponteiro estiver sobre um ponto
        const pts = map.queryRenderedFeatures(e.point, { layers: ['oh_pts_circle', 'oh_pts_clusters'] });
        if (pts && pts.length) return;
        map.getCanvas().style.cursor = 'pointer';
        popup.setLngLat(e.lngLat).setHTML(montarTooltipHex(e.features[0].properties || {}, lerControles())).addTo(map);
      });
      map.on('mouseleave', 'oh_h3_fill', () => {
        map.getCanvas().style.cursor = '';
        popup.remove();
      });

      map.on('click', 'oh_pts_circle', (e) => {
        if (window.ESTADO_ABA_MAPAS?.modoAba !== 'habitacao' || !e.features?.length) return;
        CACHE.ultimoCliqueAtivo = Date.now();
        const p = e.features[0].properties || {};
        abrirDrawerItemOH(p.nome || p.fonte, `${p.fonte || ''} · ${p.status || ''}`, `<div class="text-xs fw-normal text-slate-100 mt-1">${montarTooltipPonto(p)}</div>`);
      });

      map.on('click', 'oh_pts_clusters', (e) => {
        if (window.ESTADO_ABA_MAPAS?.modoAba !== 'habitacao' || !e.features?.length) return;
        CACHE.ultimoCliqueAtivo = Date.now();
        const f = e.features[0];
        const cid = f.properties.cluster_id;
        map.getSource('oh_pts_src').getClusterExpansionZoom(cid, (err, zoom) => {
          if (!err) map.easeTo({ center: f.geometry.coordinates, zoom: Math.max(zoom, ZOOM_MIN_H3) });
        });
      });

      map.on('click', 'oh_h3_fill', (e) => {
        if (window.ESTADO_ABA_MAPAS?.modoAba !== 'habitacao' || !e.features?.length) return;
        const pts = map.queryRenderedFeatures(e.point, { layers: ['oh_pts_circle', 'oh_pts_clusters'] });
        if (pts && pts.length) return;
        CACHE.ultimoCliqueAtivo = Date.now();
        const p = e.features[0].properties || {};
        const ctrl = lerControles();
        abrirDrawerItemOH(
          p.name_muni || p.municipio || 'Célula H3',
          `Hexágono H3 · Q${p.q || '-'} (${ROTULOS_QUINTIL[ctrl.quintil] || 'PE'})`,
          `<div class="text-xs fw-normal text-slate-100 mt-1 bg-white rounded-lg p-1 text-slate-900">${montarTooltipHex(p, ctrl)}</div>`
        );
      });

      map.on('moveend', () => {
        if (window.ESTADO_ABA_MAPAS?.modoAba === 'habitacao') {
          const ctrlAtual = lerControles();
          if (ctrlAtual.rawDominio === 'sehab_estadual' && !ctrlAtual.usaSehabH3) return;
          clearTimeout(CACHE.debounceTimer);
          CACHE.debounceTimer = setTimeout(() => {
            const c = lerControles();
            sincronizarZoomH3(map);
            atualizarPontos(map, c);
            atualizarLegendaFlutuanteOH(c, map.getZoom());
          }, 160);
        }
      });
    }
  }

  function setVisibilidadeCamadas(map, mostrarH3, mostrarPts) {
    const vH3 = mostrarH3 ? 'visible' : 'none';
    const vPts = mostrarPts ? 'visible' : 'none';
    ['oh_h3_fill', 'oh_h3_line'].forEach((id) => {
      if (map.getLayer(id)) map.setLayoutProperty(id, 'visibility', vH3);
    });
    ['oh_pts_clusters', 'oh_pts_count', 'oh_pts_circle'].forEach((id) => {
      if (map.getLayer(id)) map.setLayoutProperty(id, 'visibility', vPts);
    });
    ajustarOpacidadeMunicipal(map, mostrarH3);
  }

  function atualizarLegendaFlutuanteOH(ctrl, zoom) {
    const tit = document.getElementById('mapas_legenda_titulo');
    const bad = document.getElementById('mapas_legenda_badge');
    const cont = document.getElementById('mapas_legenda_conteudo');
    const btnRank = document.getElementById('mapas_btn_ranking');
    if (btnRank) btnRank.classList.add('d-none');
    if (!cont) return;

    const h3Ativo = zoom >= ZOOM_MIN_H3;
    if (tit) tit.textContent = h3Ativo ? `Quintis H3 · ${ROTULOS_QUINTIL[ctrl.quintil] || 'PE'}` : rotuloMetricaMunicipal(ctrl.dominio);
    if (bad) bad.textContent = h3Ativo ? 'Malha H3 res 8' : `Municípios (zoom ${zoom.toFixed(1)})`;

    const filtrosAtivos = [];
    if (ctrl.fcu === '1') filtrosAtivos.push('FCU');
    if (ctrl.rural !== 'todos') filtrosAtivos.push(ctrl.rural === 'rural' ? 'Rural' : 'Urbano');
    if (ctrl.descompasso === '1') filtrosAtivos.push('Descomp. RD');

    if (h3Ativo) {
      const qsKey = `${ctrl.dominio}|${ctrl.quintil}|${ctrl.rd}|${ctrl.rural}|${ctrl.fcu}|${ctrl.descompasso}`;
      const rq = CACHE.quintisResumo[qsKey];
      const byQ = new Map();
      ((rq && rq.quintis) || []).forEach((item) => byQ.set(Number(item.quintil), item));
      cont.innerHTML = `
        <div class="d-flex flex-wrap gap-2 mb-1">
          ${[1, 2, 3, 4, 5].map((q) => {
            const faixa = fmtFaixaRenda(byQ.get(q), ctrl.quintil);
            return `<span class="d-inline-flex align-items-center gap-1"><span class="inline-block w-2.5 h-2.5 rounded-sm" style="background:${CORES_QUINTIL[q]};"></span><strong>Q${q}</strong>${faixa ? ` <span class="text-[10px] text-slate-500">(${esc(faixa)})</span>` : ''}</span>`;
          }).join('')}
          <span class="d-inline-flex align-items-center gap-1"><span class="inline-block w-2.5 h-2.5 rounded-sm" style="background:#cbd5e1;"></span>Sem renda</span>
        </div>
        ${filtrosAtivos.length ? `<div class="text-[10px] fw-bold text-rose-700">Filtros: ${esc(filtrosAtivos.join(' · '))}</div>` : ''}
        <div class="text-[10px] text-slate-500 mt-1">Pinos: <span style="color:${CORES_FONTE.MCMV};">●</span> MCMV · <span style="color:${CORES_FONTE.SEHAB};">●</span> SEHAB · <span style="color:${CORES_FONTE.ObrasGov};">●</span> ObrasGov · <span style="color:${CORES_FONTE.CNO};">●</span> CNO</div>`;
    } else {
      cont.innerHTML = `
        <div class="d-flex align-items-center gap-1.5 mb-1">
          <span class="inline-block w-3 h-2.5 rounded-sm" style="background:#f1f5f9;border:1px solid #cbd5e1;"></span><span>0</span>
          <span class="inline-block w-3 h-2.5 rounded-sm" style="background:#fed7aa;"></span>
          <span class="inline-block w-3 h-2.5 rounded-sm" style="background:#fb923c;"></span>
          <span class="inline-block w-3 h-2.5 rounded-sm" style="background:#ea580c;"></span>
          <span class="inline-block w-3 h-2.5 rounded-sm" style="background:#9a3412;"></span><span>Maior</span>
        </div>
        <div class="text-[10px] text-amber-800 fw-semibold">Aproxime (zoom ≥ ${ZOOM_MIN_H3}) ou clique num município para ativar hexágonos H3.</div>`;
    }
  }

  async function atualizarPontos(map, ctrl) {
    if (!ctrl.mostrarPontos) {
      setVisibilidadeCamadas(map, map.getZoom() >= ZOOM_MIN_H3, false);
      return;
    }
    const zoom = map.getZoom();
    // Atualiza cor do cluster conforme domínio (roxo CNO, teal SEHAB, laranja demais)
    if (map.getLayer('oh_pts_clusters')) {
      const corCluster = ctrl.dominio === 'mercado' ? CORES_FONTE.CNO : (ctrl.dominio === 'sehab' ? CORES_FONTE.SEHAB : CORES_FONTE.MCMV);
      map.setPaintProperty('oh_pts_clusters', 'circle-color', corCluster);
    }
    // CNO (~47k obras) só busca pinos quando o usuário aproxima o zoom (>= 10), recortado pelo bbox atual
    if (ctrl.dominio === 'mercado' && zoom < ZOOM_MIN_H3) {
      setVisibilidadeCamadas(map, false, false);
      return;
    }
    if (zoom >= ZOOM_MIN_H3 && (ctrl.dominio === 'mercado' || ctrl.dominio === 'social' || ctrl.dominio === 'infra' || ctrl.dominio === 'sehab')) {
      const seq = ++CACHE.ptsReqSeq;
      const b = map.getBounds();
      const bbox = [b.getWest(), b.getSouth(), b.getEast(), b.getNorth()].map((n) => n.toFixed(3)).join(',');
      const fc = await fetchJSON(urlApi(`/obras-habitacao/pontos?dominio=${encodeURIComponent(ctrl.dominio)}&bbox=${encodeURIComponent(bbox)}`));
      if (seq !== CACHE.ptsReqSeq || map.getZoom() < ZOOM_MIN_H3) return;
      const src = map.getSource('oh_pts_src');
      if (src) src.setData(fc);
      setVisibilidadeCamadas(map, true, true);
      return;
    }
    const key = ctrl.dominio;
    if (!CACHE.pontos[key]) {
      CACHE.pontos[key] = await fetchJSON(urlApi(`/obras-habitacao/pontos?dominio=${encodeURIComponent(ctrl.dominio)}`));
    }
    const src = map.getSource('oh_pts_src');
    if (src) src.setData(CACHE.pontos[key]);
    setVisibilidadeCamadas(map, map.getZoom() >= ZOOM_MIN_H3, true);
  }

  async function sincronizarZoomH3(map) {
    const ctrl = lerControles();
    if (map.getZoom() < ZOOM_MIN_H3) {
      setVisibilidadeCamadas(map, false, ctrl.mostrarPontos && ctrl.dominio !== 'mercado');
      return;
    }
    const b = map.getBounds();
    const bbox = [b.getWest(), b.getSouth(), b.getEast(), b.getNorth()].map((n) => n.toFixed(3)).join(',');
    const reqKey = [bbox, ctrl.dominio, ctrl.quintil, ctrl.rural, ctrl.fcu, ctrl.descompasso].join('|');
    if (reqKey === CACHE.ultimoBboxKey) {
      setVisibilidadeCamadas(map, true, ctrl.mostrarPontos);
      return;
    }
    const seq = ++CACHE.reqSeq;
    try {
      const [geomMap, resp] = await Promise.all([
        garantirGeoHex(),
        fetchJSON(urlApi(`/obras-habitacao/h3?bbox=${encodeURIComponent(bbox)}&dominio=${encodeURIComponent(ctrl.dominio)}&quintil=${encodeURIComponent(ctrl.quintil)}&rural=${encodeURIComponent(ctrl.rural)}&fcu=${ctrl.fcu}&descompasso=${ctrl.descompasso}`))
      ]);
      if (seq !== CACHE.reqSeq || map.getZoom() < ZOOM_MIN_H3) return;

      const feats = [];
      const hexMap = resp?.hexagonos || {};
      Object.keys(hexMap).forEach((id) => {
        const geom = geomMap.get(id);
        if (!geom) return;
        const attrs = hexMap[id];
        const hasObra = Number(attrs.n_fontes_obras_ativas || 0) > 0 ? 1 : 0;
        const qVal = Number(attrs.q || 0);
        feats.push({
          type: 'Feature',
          geometry: geom,
          properties: { id_hex: id, has_obra: hasObra, ...attrs, q: isFinite(qVal) ? qVal : 0 }
        });
      });

      const src = map.getSource('oh_h3_src');
      if (src) src.setData({ type: 'FeatureCollection', features: feats });
      CACHE.ultimoBboxKey = reqKey;
      setVisibilidadeCamadas(map, true, ctrl.mostrarPontos);
    } catch (err) {
      console.warn('[Obras & Hab. H3] Erro ao carregar viewport H3:', err);
    }
  }

  async function renderizarResumoLateral(ctrl, dadosResumo) {
    const el = document.getElementById('mapas_oh_resumo');
    if (!el) return;
    const zoom = window.ESTADO_ABA_MAPAS?.mapa?.getZoom?.() || 7;
    const tot = dadosResumo?.totais_por_fonte || {};
    const disp = dadosResumo?.disponibilidade || {};
    const ausentes = Object.keys(disp).filter((k) => !disp[k]);
    const avisoAusentes = ausentes.length
      ? `<div class="p-2 rounded-lg bg-rose-900/60 border border-rose-400/40 text-[10px] text-rose-100 mb-2"><strong>Bases ausentes (${ausentes.length}):</strong> ${esc(ausentes.join(', '))}</div>`
      : '';
    const avisoPerpart = ctrl.dominio === 'reurb'
      ? `<div class="p-2 rounded-lg bg-amber-900/50 border border-amber-400/40 text-[10px] text-amber-100 mb-2">PERPART/REURB tem baixa completude espacial (${fmtInt(tot.perpart?.registros_com_municipio)} de ${fmtInt(tot.perpart?.total_registros)} com município).</div>`
      : '';

    let tabelaQ = '';
    try {
      const rdParam = ctrl.rd ? `&rd=${encodeURIComponent(ctrl.rd)}` : '';
      const qs = `dominio=${encodeURIComponent(ctrl.dominio)}&quintil=${encodeURIComponent(ctrl.quintil)}&rural=${encodeURIComponent(ctrl.rural)}&fcu=${ctrl.fcu}&descompasso=${ctrl.descompasso}${rdParam}`;
      const qsKey = `${ctrl.dominio}|${ctrl.quintil}|${ctrl.rd}|${ctrl.rural}|${ctrl.fcu}|${ctrl.descompasso}`;
      const rq = await fetchJSON(urlApi(`/obras-habitacao/h3/resumo?${qs}`));
      CACHE.quintisResumo[qsKey] = rq;
      atualizarLegendaFlutuanteOH(ctrl, zoom);
      const recl = rq?.reclassificacao || null;
      const reclRot = recl?.comparado_com === 'mun' ? 'PE → Mun.' : 'PE → RD';
      const reclHtml = recl
        ? `<div class="mt-1.5 pt-1.5 border-t border-white/10 text-[10px] text-slate-200 leading-snug">
            <strong>Reclassificação (${reclRot}):</strong>
            <span class="text-emerald-300">+${fmtInt(recl.hex_entram_q12)} hex</span> entram em Q1–Q2 (${fmtInt(recl.reg_entram_q12)} reg.) ·
            <span class="text-amber-300">−${fmtInt(recl.hex_saem_q12)} hex</span> saem (${fmtInt(recl.reg_saem_q12)} reg.)
          </div>`
        : '';
      const rows = (rq?.quintis || []).map((q) => {
        const reg = Number(q.registros_dominio || 0);
        const pfcu = reg > 0 ? fmtPct((Number(q.registros_fcu || 0) / reg) * 100) : '-';
        const prup = reg > 0 ? fmtPct((Number(q.registros_rural || 0) / reg) * 100) : '-';
        const faixa = fmtFaixaRenda(q, ctrl.quintil);
        return `<tr class="border-b border-white/10">
          <td class="py-1 fw-bold"><span class="inline-block w-2 h-2 rounded-sm me-1" style="background:${CORES_QUINTIL[q.quintil] || '#94a3b8'};"></span>Q${esc(q.quintil)}${faixa ? `<div class="text-[9px] text-slate-300 fw-normal">${esc(faixa)}</div>` : ''}</td>
          <td class="py-1 text-end align-top">${fmtInt(reg)}</td>
          <td class="py-1 text-end align-top">${pfcu}</td>
          <td class="py-1 text-end align-top">${prup}</td>
        </tr>`;
      }).join('');
      if (rows) {
        tabelaQ = `
          <div class="p-2 rounded-xl bg-white/10 border border-white/15 text-[11px] text-slate-100 mb-2">
            <div class="fw-bold mb-1">Quintis H3 (${esc(ROTULOS_QUINTIL[ctrl.quintil] || 'PE')}${ctrl.rd ? ' · ' + esc(ctrl.rd) : ''})</div>
            <table class="w-100">
              <thead><tr class="text-slate-300 border-b border-white/15">
                <th class="py-1">Faixa (R$/resp.)</th><th class="py-1 text-end">Reg.</th><th class="py-1 text-end">FCU</th><th class="py-1 text-end">Rural</th>
              </tr></thead>
              <tbody>${rows}</tbody>
            </table>
            ${reclHtml}
            <details class="mt-1.5 text-[10px] text-slate-300">
              <summary class="cursor-pointer text-amber-300 fw-semibold">Nota dos quintis</summary>
              <div class="mt-1 leading-snug">Base: rendimento médio nominal dos responsáveis por domicílio (Censo 2022) por hexágono H3 res 8. Q1 = 20% menor renda; Q5 = 20% maior renda. Descreve o entorno territorial, não beneficiários individuais.</div>
            </details>
          </div>`;
      }
    } catch (_) { /* painel H3 ainda não disponível */ }

    const btnZoom = zoom < ZOOM_MIN_H3
      ? `<button type="button" class="btn btn-sm btn-warning rounded-pill w-100 fw-bold text-[11px] mt-1.5" onclick="window.ESTADO_ABA_MAPAS?.mapa?.easeTo({ zoom: 10.6, duration: 350 })">Aproximar para ver hexágonos H3</button>`
      : '';

    el.innerHTML = `
      ${avisoAusentes}
      ${avisoPerpart}
      <div class="p-2 rounded-xl bg-white/10 border border-white/15 text-[10px] text-slate-200 mb-2 leading-relaxed">
        <strong>Modo ativo:</strong> ${esc(rotuloMetricaMunicipal(ctrl.dominio))}<br/>
        <span class="text-amber-300">${zoom < ZOOM_MIN_H3 ? `Visão municipal (zoom ${zoom.toFixed(1)}).` : `Camada H3 res 8 ativa por recorte da tela.`}</span>
        ${btnZoom}
      </div>
      ${tabelaQ}
      <div class="text-[10px] text-slate-300 leading-relaxed">
        Fontes não são somadas entre si (CNO sobrepõe ~79–89% das bases públicas). Valores em <strong>R$ nominais</strong>.
      </div>`;
  }

  window.mapasObrasHabSelecionarFonte = async function (fonte) {
    if (fonte === 'sehab_estadual') {
      const ok = await window.mapasObrasHabAtualizar();
      if (!ok && typeof window.mapasHabAtualizar === 'function') {
        window.mapasHabAtualizar();
      }
      return;
    }
    await window.mapasObrasHabAtualizar();
  };

  window.mapasObrasHabSelecionarQuintilSehab = async function (val) {
    if (val === 'pe' || val === 'rd' || val === 'mun') {
      const selQ = document.getElementById('mapas_oh_quintil');
      if (selQ) selQ.value = val;
    }
    const ok = await window.mapasObrasHabAtualizar();
    if (!ok && val === 'pe_padrao' && typeof window.mapasHabAtualizar === 'function') {
      window.mapasHabAtualizar();
    }
  };

  window.ohIgnorarCliqueMunicipio = function () {
    return window.ESTADO_ABA_MAPAS?.modoAba === 'habitacao' && (Date.now() - CACHE.ultimoCliqueAtivo) < 400;
  };

  window.esconderCamadasObrasHab = function () {
    const map = window.ESTADO_ABA_MAPAS?.mapa;
    if (!map) return;
    setVisibilidadeCamadas(map, false, false);
  };

  window.mapasObrasHabAtualizar = async function () {
    const map = window.ESTADO_ABA_MAPAS?.mapa;
    if (!map || window.ESTADO_ABA_MAPAS.modoAba !== 'habitacao') return false;
    const ctrl = lerControles();
    const isSehab = ctrl.rawDominio === 'sehab_estadual';
    const isSehabPadrao = isSehab && !ctrl.usaSehabH3;
    const wSehab = document.getElementById('mapas_oh_wrap_sehab');
    const wSehabPadrao = document.getElementById('mapas_hab_wrap_padrao');
    const wMulti = document.getElementById('mapas_oh_wrap_multi');
    if (wSehab) wSehab.classList.toggle('d-none', !isSehab);
    if (wSehabPadrao) wSehabPadrao.classList.toggle('d-none', !isSehabPadrao);
    if (wMulti) wMulti.classList.toggle('d-none', isSehabPadrao);

    // Sincroniza o seletor de quintil quando SEHAB usa malha H3 multi-escala
    if (ctrl.usaSehabH3) {
      const selHabQ = document.getElementById('mapas_hab_quintil');
      const selQ = document.getElementById('mapas_oh_quintil');
      if (selQ && selHabQ && selQ.value !== selHabQ.value) {
        // Quando usuário altera o seletor interno #mapas_oh_quintil, reflete em #mapas_hab_quintil
        selHabQ.value = selQ.value;
        ctrl.sehabQuintil = selQ.value;
        ctrl.quintil = selQ.value;
      }
    }

    // Exclusividade mútua: nunca desenha duas camadas H3 ou duas legendas ao mesmo tempo!
    if (isSehabPadrao) {
      setVisibilidadeCamadas(map, false, false);
      return false; // delega para inicializarModoHabitacao() (SEHAB / Morar Bem PE visão padrão)
    }

    // Esconde camada estadual SEHAB padrão quando usa malha H3 multi-escala ou outro domínio
    ['hab_h3_hex_fill', 'hab_h3_hex_line', 'hab_h3_hex_hover', 'hab_h3_pts_circle'].forEach((id) => {
      if (map.getLayer(id)) map.setLayoutProperty(id, 'visibility', 'none');
    });

    try {
      const dados = await garantirResumo(ctrl.dominio);
      garantirLayersObrasHab(map);
      aplicarCoropleticoMunicipal(map, dados, ctrl.dominio);
      atualizarLegendaFlutuanteOH(ctrl, map.getZoom());
      CACHE.ultimoBboxKey = '';
      await Promise.all([
        atualizarPontos(map, ctrl),
        sincronizarZoomH3(map),
        renderizarResumoLateral(ctrl, dados)
      ]);
      return true;
    } catch (err) {
      console.warn('[Obras & Hab.] Erro ao atualizar camada:', err);
      const el = document.getElementById('mapas_oh_resumo');
      if (el) el.innerHTML = '<div class="text-[10px] text-amber-200">Não foi possível atualizar a camada selecionada.</div>';
      return false;
    }
  };

  // Atualiza tabela lateral e faixas de renda quando o filtro de RD do topo de Mapas muda
  document.addEventListener('change', (ev) => {
    if (ev.target && ev.target.id === 'mapas_filtro_rd' && window.ESTADO_ABA_MAPAS?.modoAba === 'habitacao') {
      const ctrl = lerControles();
      if (!(ctrl.rawDominio === 'sehab_estadual' && !ctrl.usaSehabH3)) {
        window.mapasObrasHabAtualizar();
      }
    }
  });
})();
