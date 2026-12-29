// www/js/mapas.js
// Estúdio Cartográfico Aurora — Aba Mapas (Full-Viewport Split-Screen)

(function () {
  const PE_BOUNDS = [
    [-41.36, -9.49],
    [-34.79, -7.15]
  ];

  const BR_BOUNDS = [
    [-74.0, -33.8],
    [-32.4, 5.3]
  ];

  const RD_PALETTE = [
    '#2563eb', '#0d9488', '#d97706', '#7c3aed',
    '#db2777', '#059669', '#ea580c', '#4f46e5',
    '#0284c7', '#b45309', '#9333ea', '#16a34a'
  ];

  const ESTADO = {
    iniciado: false,
    mapa: null,
    popup: null,
    recorte: 'pe', // 'pe' | 'ufs'
    modoAba: 'geral', // 'geral' | 'indicadores' | 'economia' | 'redes'
    baseModo: 'municipios', // 'municipios' | 'regionalizacao'
    geralRegionalizacao: 'rd',
    cacheRegionalizacoes: {},
    regionalizacaoAtual: null,
    sidebarColapsada: false,
    rdFiltro: '',
    recorteCustom: null, // { tipo, nome, ibgesSet: Set<string> } quando vindo de Regiões (GERES, GRE, Consórcio, Rede)
    municipioSelecionado: '',
    geoJSONBase: null,
    geoJSONRegic: null,
    fluxosPE: null,
    municipiosIndex: [], // [{ nome, nomeNorm, ibge6, rd, meso, pop, bioma, semiarido, bounds }]
    rdCores: {},
    camadasAtivas: {
      indigena: false,
      rodovias: false,
      mananciais: false,
      biomas: false,
      quilombolas: false,
      semiarido: false,
      hospitais: false
    },
    redesIniciado: false,
    redesLente: 'redes',
    redesMunicipios: null,
    redesCores: {},
    redesCoropleticoCampo: 'rede_imediata',
    redesMinMax: null,
    redesFluxoTipo: 'regic',
    redesFluxosAtual: null,
    redesHospitaisAtivo: false,
    redesHospitaisCount: 0,
    redesAlcanceAtivo: false,
    redesEscolasAtivo: false,
    redesEscolasCount: 0,
    redesIESAtivo: false,
    redesIESCount: 0,
    municipioSelecionadoIBGE6: '',
    modoRodovias: 'tipo', // 'tipo' | 'situacao'
    indDimensao: 'demografia',
    indSubdimensao: 'estrutura_etaria',
    indSigla: 'rd_pop',
    cacheIndicadores: {},
    dadosIndicadorAtual: null,
    geoJSONUFs: null,
    ufsIndex: [], // [{ sg_uf, nome, nomeNorm, regiao, regiaoNorm, cod_uf, bounds }]
    ufsFiltros: null,
    ufsMetadados: null,
    ufsRankingAtual: null,
    ufsRegiaoFiltro: '',
    ufSelecionada: '',
    ufsIniciado: false,
    habCenario: 'ativo',
    habRecorte: 'PE',
    habApenasLacunasQ1: false,
    habMostrarPontos: true,
    habRequisicao: 0,
    habEventosRegistrados: false
  };

  window.ESTADO_ABA_MAPAS = ESTADO;

  function normTxt(s) {
    return String(s || '')
      .normalize('NFD')
      .replace(/[\u0300-\u036f]/g, '')
      .toUpperCase()
      .trim();
  }

  function esc(str) {
    return String(str == null ? '' : str)
      .replace(/&/g, '&amp;')
      .replace(/</g, '&lt;')
      .replace(/>/g, '&gt;')
      .replace(/"/g, '&quot;')
      .replace(/'/g, '&#39;');
  }

  function setSpinner(visivel) {
    const el = document.getElementById('mapas_spinner');
    if (el) el.classList.toggle('d-none', !visivel);
  }

  function calcularBoundsFeature(feature) {
    const geom = feature && feature.geometry;
    if (!geom || !geom.coordinates) return null;
    let minX = Infinity, minY = Infinity, maxX = -Infinity, maxY = -Infinity;
    const walk = (coords) => {
      if (!Array.isArray(coords)) return;
      if (typeof coords[0] === 'number' && typeof coords[1] === 'number') {
        if (coords[0] < minX) minX = coords[0];
        if (coords[1] < minY) minY = coords[1];
        if (coords[0] > maxX) maxX = coords[0];
        if (coords[1] > maxY) maxY = coords[1];
      } else {
        coords.forEach(walk);
      }
    };
    walk(geom.coordinates);
    if (!isFinite(minX)) return null;
    return [[minX, minY], [maxX, maxY]];
  }

  async function carregarGeoJSONBase() {
    if (ESTADO.geoJSONBase) return ESTADO.geoJSONBase;
    const bp = window.basePath || '';
    const urls = [
      `${bp}/api/ficha/mapa_indicador?sigla=pop_2026&com_geojson=1`.replace(/\/+/g, '/'),
      `${bp}/ficha/mapa_indicador?sigla=pop_2026&com_geojson=1`.replace(/\/+/g, '/')
    ];

    for (const url of urls) {
      try {
        const res = await window.fetchSeguro(url);
        if (!res || !res.ok) continue;
        const json = await res.json();
        if (json && json.geojson) {
          const fc = typeof json.geojson === 'string' ? JSON.parse(json.geojson) : json.geojson;
          const munsData = json.municipios || {};
          indexarMunicipios(fc, munsData);
          ESTADO.geoJSONBase = fc;
          return fc;
        }
      } catch (e) {
        console.warn('[Mapas] Falha ao carregar malha base em', url, e);
      }
    }
    return null;
  }

  function indexarMunicipios(fc, munsData) {
    const rdsSet = new Set();
    const lista = [];

    (fc.features || []).forEach(f => {
      const p = f.properties || {};
      const nome = p.municipio || p.name || p.nome || '-';
      const nomeNorm = normTxt(nome);
      const ibge6 = String(p.ibge6 || p.cod_ibge || '').substring(0, 6);
      const itemExtra = munsData[nomeNorm] || munsData[nome] || munsData[ibge6] || {};
      const rd = itemExtra.rd || p.regiao_de_desenvolvimento || p.rd || '-';

      p.nome_exibicao = nome;
      p.nome_norm = nomeNorm;
      p.ibge6_clean = ibge6;
      p.rd_nome = rd;
      p.rd_norm = normTxt(rd);
      p.is_selected = false;
      p.is_rd_match = true;

      if (rd && rd !== '-') rdsSet.add(rd);

      lista.push({
        nome,
        nomeNorm,
        ibge6,
        rd,
        rdNorm: normTxt(rd),
        meso: p.mesorregiao || p.nm_meso || '-',
        pop: itemExtra.valor_fmt || (itemExtra.valor ? Number(itemExtra.valor).toLocaleString('pt-BR') : '-'),
        bioma: p.bioma || p.nm_bioma || '-',
        semiarido: p.semiarido === true || String(p.semiarido || '').toLowerCase() === 'sim' ? 'Sim' : (p.semiarido === false ? 'Não' : (p.semiarido || '-')),
        bounds: calcularBoundsFeature(f)
      });
    });

    lista.sort((a, b) => a.nome.localeCompare(b.nome, 'pt-BR'));
    ESTADO.municipiosIndex = lista;

    const rdsOrdenadas = Array.from(rdsSet).sort((a, b) => a.localeCompare(b, 'pt-BR'));
    rdsOrdenadas.forEach((rd, idx) => {
      ESTADO.rdCores[rd] = RD_PALETTE[idx % RD_PALETTE.length];
    });

    const selRD = document.getElementById('mapas_filtro_rd');
    if (selRD) {
      selRD.innerHTML = '<option value="">Todas as RDs (PE)</option>' +
        rdsOrdenadas.map(rd => `<option value="${esc(rd)}">${esc(rd)}</option>`).join('');
    }
  }

  async function carregarFluxosRegic() {
    if (ESTADO.fluxosPE && ESTADO.fluxosPE.length > 0) return ESTADO.fluxosPE;
    const bp = window.basePath || '';
    const urls = [
      `${bp}/api/regioes/regic-fluxos`.replace(/\/+/g, '/'),
      `${bp}/regioes/regic-fluxos`.replace(/\/+/g, '/')
    ];
    for (const u of urls) {
      try {
        const res = await window.fetchSeguro(u);
        if (res && res.ok) {
          const json = await res.json();
          if (json && json.geojson_regic) {
            const gj = typeof json.geojson_regic === 'string' ? JSON.parse(json.geojson_regic) : json.geojson_regic;
            ESTADO.geoJSONRegic = gj;
            indexarCoordsRegic(gj);
          }
          if (json && Array.isArray(json.fluxos_pe) && json.fluxos_pe.length > 0) {
            ESTADO.fluxosPE = json.fluxos_pe;
            return ESTADO.fluxosPE;
          }
        }
      } catch (e) {
        console.warn('[Mapas] Falha ao carregar fluxos REGIC em', u, e);
      }
    }
    return [];
  }

  function indexarCoordsRegic(gj) {
    ESTADO.regicCoordsByNome = ESTADO.regicCoordsByNome || {};
    ESTADO.regicCoordsByIbge = ESTADO.regicCoordsByIbge || {};
    const addFromFC = (fc) => {
      (fc?.features || []).forEach(f => {
        const p = f.properties || {};
        const b = calcularBoundsFeature(f);
        if (!b) return;
        const lon = (b[0][0] + b[1][0]) / 2;
        const lat = (b[0][1] + b[1][1]) / 2;
        const ib = String(p.ibge6 || p.cod_ibge || p.ibge6_clean || '').slice(0, 6);
        const nm = normTxt(p.municipio || p.nome || p.name || '');
        const uf = normTxt(p.uf || p.sg_uf || '');
        if (ib) ESTADO.regicCoordsByIbge[ib] = [lon, lat];
        if (nm) {
          if (uf) ESTADO.regicCoordsByNome[`${nm}_${uf}`] = [lon, lat];
          if (!ESTADO.regicCoordsByNome[nm]) ESTADO.regicCoordsByNome[nm] = [lon, lat];
        }
      });
    };
    addFromFC(gj);
    addFromFC(ESTADO.geoJSONBase);
  }

  function gerarLinhaCurvaMapas(p1, p2, numPontos = 14) {
    const lon1 = p1[0], lat1 = p1[1];
    const lon2 = p2[0], lat2 = p2[1];
    const midLon = (lon1 + lon2) / 2;
    const midLat = (lat1 + lat2) / 2;
    const dLon = lon2 - lon1;
    const dLat = lat2 - lat1;
    const dist = Math.sqrt(dLon * dLon + dLat * dLat);
    if (dist < 0.001) return [p1, p2];

    const normalLon = -dLat / dist;
    const normalLat = dLon / dist;
    const curvatura = dist * 0.12;
    const ctrlLon = midLon + normalLon * curvatura;
    const ctrlLat = midLat + normalLat * curvatura;

    const coords = [];
    for (let i = 0; i <= numPontos; i++) {
      const t = i / numPontos;
      const x = (1 - t) * (1 - t) * lon1 + 2 * (1 - t) * t * ctrlLon + t * t * lon2;
      const y = (1 - t) * (1 - t) * lat1 + 2 * (1 - t) * t * ctrlLat + t * t * lat2;
      coords.push([x, y]);
    }
    return coords;
  }

  function construirGeoJSONRotasRegic(fluxos, modo) {
    const ufsFronteira = ['PE', 'PB', 'CE', 'PI', 'BA', 'AL'];
    const rdFiltroNorm = normTxt(ESTADO.rdFiltro);
    const rotasFeatures = [];
    const cidadesMap = {};

    (fluxos || []).forEach(f => {
      const oUf = String(f.origem_uf || '').toUpperCase().trim();
      const dUf = String(f.destino_uf || '').toUpperCase().trim();

      if (modo === 'regic_internas') {
        if ((oUf && oUf !== 'PE') || (dUf && dUf !== 'PE')) return;
      } else if (modo === 'regic_estaduais') {
        const oFront = ufsFronteira.includes(oUf);
        const dFront = ufsFronteira.includes(dUf);
        if (!((oUf === 'PE' || dUf === 'PE') && oFront && dFront)) return;
      }

      const valRaw = f.peso_geral ?? f.peso ?? 1;
      const val = parseFloat(String(valRaw).replace(',', '.'));
      if (isNaN(val) || val <= 0) return;

      const origLon = parseFloat(f.origem_lon), origLat = parseFloat(f.origem_lat);
      const destLon = parseFloat(f.destino_lon), destLat = parseFloat(f.destino_lat);
      if (isNaN(origLon) || isNaN(origLat) || isNaN(destLon) || isNaN(destLat)) return;

      const origRdNorm = normTxt(f.origem_rd);
      const destRdNorm = normTxt(f.destino_rd);
      const destaqueRD = !rdFiltroNorm || origRdNorm === rdFiltroNorm || destRdNorm === rdFiltroNorm;

      rotasFeatures.push({
        type: 'Feature',
        geometry: {
          type: 'LineString',
          coordinates: gerarLinhaCurvaMapas([origLon, origLat], [destLon, destLat], 14)
        },
        properties: {
          origem_nome: f.origem_nome || '-',
          destino_nome: f.destino_nome || '-',
          valor: val,
          destaque_rd: destaqueRD
        }
      });

      const dKey = `${normTxt(f.destino_nome)}_${dUf}`;
      if (!cidadesMap[dKey]) {
        cidadesMap[dKey] = {
          nome: f.destino_nome || '-',
          uf: dUf || 'PE',
          lon: destLon,
          lat: destLat,
          inflow: 0,
          outflow: 0
        };
      }
      cidadesMap[dKey].inflow += val;

      const oKey = `${normTxt(f.origem_nome)}_${oUf}`;
      if (!cidadesMap[oKey]) {
        cidadesMap[oKey] = {
          nome: f.origem_nome || '-',
          uf: oUf || 'PE',
          lon: origLon,
          lat: origLat,
          inflow: 0,
          outflow: 0
        };
      }
      cidadesMap[oKey].outflow += val;
    });

    const hubFeatures = Object.values(cidadesMap).map(c => ({
      type: 'Feature',
      geometry: { type: 'Point', coordinates: [c.lon, c.lat] },
      properties: {
        nome: c.nome,
        uf: c.uf,
        inflow: c.inflow,
        outflow: c.outflow
      }
    }));

    return {
      fcRotas: { type: 'FeatureCollection', features: rotasFeatures },
      fcHubs: { type: 'FeatureCollection', features: hubFeatures }
    };
  }

  function iniciarMapaInstance() {
    const container = document.getElementById('mapas_canvas_container');
    if (!container || typeof maplibregl === 'undefined') return;
    if (ESTADO.mapa) {
      ESTADO.mapa.resize();
      return;
    }

    const estiloBase = (typeof window.obterEstiloBaseMapa === 'function')
      ? window.obterEstiloBaseMapa()
      : { version: 8, sources: {}, layers: [{ id: 'bg', type: 'background', paint: { 'background-color': '#f8fafc' } }] };

    const mapa = new maplibregl.Map({
      container: 'mapas_canvas_container',
      style: estiloBase,
      bounds: PE_BOUNDS,
      fitBoundsOptions: { padding: 28 },
      preserveDrawingBuffer: true
    });

    ESTADO.mapa = mapa;
    ESTADO.popup = new maplibregl.Popup({ closeButton: false, closeOnClick: false, offset: 12 });

    mapa.on('load', async () => {
      setSpinner(true);
      await carregarGeoJSONBase();
      montarCamadasBase();
      if (ESTADO.recorte === 'ufs') {
        alternarVisibilidadeCamadasRecorte('ufs');
      } else if (ESTADO.modoAba === 'habitacao') {
        await inicializarModoHabitacao();
      } else if (ESTADO.modoAba === 'redes') {
        await window.mapasRedesSelecionarLente(ESTADO.redesLente || 'redes');
      } else {
        aplicarEstiloBaseModo();
        atualizarLegendaFlutuante();
      }
      setSpinner(false);
      mapa.resize();
    });
  }

  function montarCamadasBase() {
    const mapa = ESTADO.mapa;
    if (!mapa || !ESTADO.geoJSONBase) return;

    if (!mapa.getSource('mapas_pe_muns_src')) {
      mapa.addSource('mapas_pe_muns_src', {
        type: 'geojson',
        data: ESTADO.geoJSONBase
      });
    }

    if (!mapa.getLayer('mapas_mun_fill')) {
      mapa.addLayer({
        id: 'mapas_mun_fill',
        type: 'fill',
        source: 'mapas_pe_muns_src',
        paint: {
          'fill-color': '#e2e8f0',
          'fill-opacity': ['case', ['boolean', ['get', 'is_rd_match'], true], 0.55, 0.12]
        }
      });
    }

    if (!mapa.getLayer('mapas_mun_line')) {
      mapa.addLayer({
        id: 'mapas_mun_line',
        type: 'line',
        source: 'mapas_pe_muns_src',
        paint: {
          'line-color': '#475569',
          'line-width': ['case', ['boolean', ['get', 'is_rd_match'], true], 0.9, 0.35],
          'line-opacity': ['case', ['boolean', ['get', 'is_rd_match'], true], 0.85, 0.3]
        }
      });
    }

    if (!mapa.getLayer('mapas_mun_selected')) {
      mapa.addLayer({
        id: 'mapas_mun_selected',
        type: 'line',
        source: 'mapas_pe_muns_src',
        filter: ['==', ['get', 'is_selected'], true],
        paint: {
          'line-color': '#ff5a26',
          'line-width': 3.2,
          'line-opacity': 1
        }
      });
    }

    mapa.on('mousemove', 'mapas_mun_fill', (e) => {
      if (ESTADO.modoAba === 'habitacao') return;
      if (!e.features || !e.features.length) return;
      mapa.getCanvas().style.cursor = 'pointer';
      const p = e.features[0].properties || {};
      const nome = p.nome_exibicao || p.municipio || '-';
      const rd = p.rd_nome || '-';
      let extraHtml = `<div style="font-size:10px;color:#64748b;">${esc(rd)}</div>`;
      if (ESTADO.modoAba === 'geral' && ESTADO.baseModo === 'regionalizacao' && p.reg_cat) {
        const regLbl = ESTADO.regionalizacaoAtual?.label || 'Recorte';
        extraHtml = `<div style="font-weight:800;color:#c2410c;font-size:11px;">${esc(p.reg_cat)}</div>
                     <div style="font-size:10px;color:#64748b;">${esc(regLbl)}</div>`;
      } else if (ESTADO.modoAba === 'indicadores' && p.ind_val_fmt) {
        extraHtml = `<div style="font-weight:800;color:#ff5a26;font-size:12px;">${esc(p.ind_val_fmt)}</div>
                     <div style="font-size:10px;color:#64748b;">${esc(rd)}</div>`;
      } else if (ESTADO.modoAba === 'economia' && p.eco_val_fmt) {
        extraHtml = `<div style="font-weight:800;color:#c2410c;font-size:12px;">${esc(p.eco_val_fmt)}</div>
                     <div style="font-size:10px;color:#64748b;">${esc(rd)}</div>`;
      }
      if (ESTADO.popup) {
        ESTADO.popup.setLngLat(e.lngLat).setHTML(`
          <div style="font-family:inherit;font-size:11px;padding:3px 6px;min-width:110px;">
            <div style="font-weight:800;color:#0f172a;">${esc(nome)}</div>
            ${extraHtml}
          </div>
        `).addTo(mapa);
      }
    });

    mapa.on('mouseleave', 'mapas_mun_fill', () => {
      mapa.getCanvas().style.cursor = '';
      if (ESTADO.popup) ESTADO.popup.remove();
    });

    mapa.on('click', 'mapas_mun_fill', (e) => {
      if (window.AuroraHabitacaoH3?.alvoMapa(mapa, e.point)) return;
      if (!e.features || !e.features.length) return;
      const p = e.features[0].properties || {};
      const nome = p.nome_exibicao || p.municipio;
      if (nome) selecionarMunicipioNoMapa(nome, false);
    });
  }

  function atualizarSourceBase() {
    const mapa = ESTADO.mapa;
    if (!mapa || !ESTADO.geoJSONBase) return;
    const src = mapa.getSource('mapas_pe_muns_src');
    if (src) src.setData(ESTADO.geoJSONBase);
  }

  function aplicarEstiloBaseModo() {
    const mapa = ESTADO.mapa;
    if (!mapa || !mapa.getLayer('mapas_mun_fill')) return;

    if (ESTADO.modoAba === 'habitacao') {
      mapa.setPaintProperty('mapas_mun_fill', 'fill-color', '#f8fafc');
      mapa.setPaintProperty('mapas_mun_fill', 'fill-opacity', 0.04);
      return;
    }

    if (ESTADO.modoAba === 'redes') {
      aplicarCoresRedesMapa();
      return;
    }

    if (ESTADO.modoAba === 'economia' && ESTADO.ecoDadosAtual) {
      aplicarCoresEconomiaRD(ESTADO.ecoDadosAtual);
      return;
    }

    if (ESTADO.modoAba === 'indicadores' && ESTADO.dadosIndicadorAtual) {
      aplicarCoresIndicador(ESTADO.dadosIndicadorAtual);
      return;
    }

    if (ESTADO.baseModo === 'redes_pe') {
      aplicarCoresParticaoRedes();
      return;
    }

    if (ESTADO.baseModo === 'regionalizacao' && ESTADO.regionalizacaoAtual) {
      aplicarCoresRegionalizacaoGeral(ESTADO.regionalizacaoAtual);
      return;
    }

    if (ESTADO.baseModo === 'rds') {
      const expr = ['match', ['get', 'rd_nome']];
      Object.keys(ESTADO.rdCores).forEach(rd => {
        expr.push(rd, ESTADO.rdCores[rd]);
      });
      expr.push('#cbd5e1');
      mapa.setPaintProperty('mapas_mun_fill', 'fill-color', expr);
      mapa.setPaintProperty('mapas_mun_fill', 'fill-opacity', ['case', ['boolean', ['get', 'is_rd_match'], true], 0.68, 0.14]);
    } else {
      mapa.setPaintProperty('mapas_mun_fill', 'fill-color', '#e2e8f0');
      mapa.setPaintProperty('mapas_mun_fill', 'fill-opacity', ['case', ['boolean', ['get', 'is_rd_match'], true], 0.5, 0.1]);
    }
  }

  const REG_PALETTE = [
    '#2563eb', '#0d9488', '#d97706', '#7c3aed',
    '#db2777', '#059669', '#ea580c', '#4f46e5',
    '#0284c7', '#b45309', '#9333ea', '#16a34a',
    '#dc2626', '#0891b2', '#65a30d', '#c026d3',
    '#1d4ed8', '#0f766e', '#ca8a04', '#6d28d9',
    '#be185d', '#15803d', '#334155', '#475569'
  ];

  function aplicarCoresRegionalizacaoGeral(regData) {
    const mapa = ESTADO.mapa;
    if (!mapa || !ESTADO.geoJSONBase || !regData) return;

    const munMap = regData.municipios || {};
    const cats = Array.isArray(regData.categorias) ? regData.categorias : [];
    const cores = {};
    cats.forEach((c, idx) => {
      cores[c] = REG_PALETTE[idx % REG_PALETTE.length];
    });
    ESTADO.regCoresAtuais = cores;

    (ESTADO.geoJSONBase.features || []).forEach(f => {
      const p = f.properties || {};
      const val = munMap[p.ibge6_clean] || '';
      p.reg_cat = val || 'Não classificado';
      if (val && !cores[val]) {
        cores[val] = REG_PALETTE[Object.keys(cores).length % REG_PALETTE.length];
      }
    });
    atualizarSourceBase();

    const expr = ['match', ['get', 'reg_cat']];
    Object.keys(cores).forEach(cat => {
      expr.push(cat, cores[cat]);
    });
    expr.push('#cbd5e1');

    mapa.setPaintProperty('mapas_mun_fill', 'fill-color', expr);
    mapa.setPaintProperty('mapas_mun_fill', 'fill-opacity', ['case', ['boolean', ['get', 'is_rd_match'], true], 0.72, 0.14]);
  }

  window.selecionarRegionalizacaoMapaGeral = async function (tipo) {
    const t = tipo || 'rd';
    ESTADO.geralRegionalizacao = t;
    const sel = document.getElementById('mapas_geral_regionalizacao');
    if (sel && sel.value !== t) sel.value = t;
    await window.selecionarBaseMapaGeral('regionalizacao');
  };

  window.selecionarBaseMapaGeral = async function (modo) {
    ESTADO.baseModo = modo;
    document.querySelectorAll('.aurora-mapas-chip[data-base-modo]').forEach(btn => {
      btn.classList.toggle('active', btn.getAttribute('data-base-modo') === modo);
    });

    const mapa = ESTADO.mapa;
    if (!mapa) return;

    if (modo === 'regionalizacao') {
      const tipo = ESTADO.geralRegionalizacao || document.getElementById('mapas_geral_regionalizacao')?.value || 'rd';
      ESTADO.geralRegionalizacao = tipo;
      if (!ESTADO.cacheRegionalizacoes[tipo]) {
        setSpinner(true);
        try {
          const bp = window.basePath || '';
          let res = await window.fetchSeguro(`${bp}/api/regioes/mapa-regionalizacao?tipo=${encodeURIComponent(tipo)}`.replace(/\/+/g, '/'));
          if (!res || !res.ok) res = await window.fetchSeguro(`api/regioes/mapa-regionalizacao?tipo=${encodeURIComponent(tipo)}`);
          if (res && res.ok) {
            ESTADO.cacheRegionalizacoes[tipo] = await res.json();
          }
        } catch (e) {
          console.warn('[Mapas] Erro ao carregar regionalização:', tipo, e);
        } finally {
          setSpinner(false);
        }
      }
      if (ESTADO.cacheRegionalizacoes[tipo]) {
        ESTADO.regionalizacaoAtual = ESTADO.cacheRegionalizacoes[tipo];
      }
    }

    const isRegic = modo === 'regic_internas' || modo === 'regic_estaduais';
    if (isRegic) {
      setSpinner(true);
      const fluxos = await carregarFluxosRegic();
      setSpinner(false);

      const { fcRotas, fcHubs } = construirGeoJSONRotasRegic(fluxos, modo);

      if (!mapa.getSource('mapas_regic_rotas_src')) {
        mapa.addSource('mapas_regic_rotas_src', { type: 'geojson', data: fcRotas });
        mapa.addLayer({
          id: 'mapas_regic_lines',
          type: 'line',
          source: 'mapas_regic_rotas_src',
          paint: {
            'line-color': ['case', ['boolean', ['get', 'destaque_rd'], true], '#ff5a26', '#94a3b8'],
            'line-width': ['case', ['boolean', ['get', 'destaque_rd'], true], 1.7, 0.8],
            'line-opacity': ['case', ['boolean', ['get', 'destaque_rd'], true], 0.78, 0.25]
          }
        });
      } else {
        mapa.getSource('mapas_regic_rotas_src').setData(fcRotas);
      }

      if (!mapa.getSource('mapas_regic_hubs_src')) {
        mapa.addSource('mapas_regic_hubs_src', { type: 'geojson', data: fcHubs });
        mapa.addLayer({
          id: 'mapas_regic_points',
          type: 'circle',
          source: 'mapas_regic_hubs_src',
          paint: {
            'circle-radius': [
              'case',
              ['>', ['get', 'inflow'], 0],
              ['interpolate', ['linear'], ['get', 'inflow'], 1, 4.5, 20, 8, 80, 14, 250, 20],
              3.5
            ],
            'circle-color': ['case', ['>', ['get', 'inflow'], 0], '#7c3aed', '#0c2854'],
            'circle-stroke-width': 1.4,
            'circle-stroke-color': '#ffffff',
            'circle-opacity': 0.92
          }
        });

        mapa.on('mousemove', 'mapas_regic_points', (e) => {
          if (!e.features || !e.features.length) return;
          mapa.getCanvas().style.cursor = 'pointer';
          const p = e.features[0].properties || {};
          if (ESTADO.popup) {
            ESTADO.popup.setLngLat(e.lngLat).setHTML(`
              <div style="font-family:inherit;font-size:11px;padding:3px 6px;">
                <div style="font-weight:800;color:#0f172a;">${esc(p.nome)} (${esc(p.uf)})</div>
                <div style="font-size:10px;color:#7c3aed;font-weight:700;">Atração: ${Math.round(Number(p.inflow || 0)).toLocaleString('pt-BR')} | Saídas: ${Math.round(Number(p.outflow || 0)).toLocaleString('pt-BR')}</div>
              </div>
            `).addTo(mapa);
          }
        });

        mapa.on('mouseleave', 'mapas_regic_points', () => {
          mapa.getCanvas().style.cursor = '';
          if (ESTADO.popup) ESTADO.popup.remove();
        });
      } else {
        mapa.getSource('mapas_regic_hubs_src').setData(fcHubs);
      }

      if (mapa.getLayer('mapas_regic_lines')) mapa.setLayoutProperty('mapas_regic_lines', 'visibility', 'visible');
      if (mapa.getLayer('mapas_regic_points')) mapa.setLayoutProperty('mapas_regic_points', 'visibility', 'visible');

      if (modo === 'regic_estaduais' && fcHubs.features.length > 0) {
        const b = new maplibregl.LngLatBounds();
        fcHubs.features.forEach(f => b.extend(f.geometry.coordinates));
        if (!b.isEmpty()) mapa.fitBounds(b, { padding: 36, duration: 350 });
      } else if (modo === 'regic_internas' && !ESTADO.rdFiltro) {
        window.enquadrarMapaAbaMapas();
      }
    } else {
      if (mapa.getLayer('mapas_regic_lines')) mapa.setLayoutProperty('mapas_regic_lines', 'visibility', 'none');
      if (mapa.getLayer('mapas_regic_points')) mapa.setLayoutProperty('mapas_regic_points', 'visibility', 'none');
    }

    aplicarEstiloBaseModo();
    atualizarLegendaFlutuante();
  };

  window.toggleCamadaAbaMapas = async function (tipo, visivel) {
    ESTADO.camadasAtivas[tipo] = !!visivel;
    const mapa = ESTADO.mapa;
    if (!mapa) return;

    if (!mapa.isStyleLoaded()) {
      mapa.once('idle', () => window.toggleCamadaAbaMapas(tipo, ESTADO.camadasAtivas[tipo]));
      return;
    }

    const specs = {
      indigena: {
        loader: window.carregarTerrasIndigenasGeoJSON,
        src: 'mapas_terras_indigenas_src',
        layers: [
          { id: 'mapas_terras_indigenas_fill', type: 'fill', paint: { 'fill-color': '#d97706', 'fill-opacity': 0.38 } },
          { id: 'mapas_terras_indigenas_line', type: 'line', paint: { 'line-color': '#92400e', 'line-width': 1.5 } }
        ]
      },
      rodovias: {
        loader: window.carregarRodoviasGeoJSON,
        src: 'mapas_rodovias_src',
        layers: [
          { id: 'mapas_rodovias_line', type: 'line', paint: { 'line-color': '#2563eb', 'line-width': 1.8, 'line-opacity': 0.85 } }
        ]
      },
      mananciais: {
        loader: window.carregarMananciaisGeoJSON,
        src: 'mapas_mananciais_src',
        layers: [
          {
            id: 'mapas_mananciais_pulse',
            type: 'circle',
            paint: {
              'circle-radius': ['interpolate', ['linear'], ['zoom'], 6, 7, 10, 11, 14, 15],
              'circle-color': '#0284c7',
              'circle-opacity': 0.25
            }
          },
          {
            id: 'mapas_mananciais_circle',
            type: 'circle',
            paint: {
              'circle-radius': ['interpolate', ['linear'], ['zoom'], 6, 4.5, 10, 7.5, 14, 10.5],
              'circle-color': '#0ea5e9',
              'circle-stroke-width': 1.5,
              'circle-stroke-color': '#ffffff',
              'circle-opacity': 0.95
            }
          }
        ]
      },
      biomas: {
        loader: window.carregarBiomasGeoJSON,
        src: 'mapas_biomas_src',
        layers: [
          {
            id: 'mapas_biomas_fill',
            type: 'fill',
            paint: {
              'fill-color': [
                'match', ['get', 'name_biome'],
                'Caatinga', '#eab308',
                'Mata Atlântica', '#16a34a',
                'Sistema Costeiro', '#0d9488',
                '#94a3b8'
              ],
              'fill-opacity': 0.36
            }
          },
          {
            id: 'mapas_biomas_line',
            type: 'line',
            paint: { 'line-color': '#166534', 'line-width': 1.2, 'line-opacity': 0.7 }
          }
        ]
      },
      quilombolas: {
        loader: window.carregarQuilombolasGeoJSON,
        src: 'mapas_quilombolas_src',
        layers: [
          { id: 'mapas_quilombolas_fill', type: 'fill', paint: { 'fill-color': '#9333ea', 'fill-opacity': 0.38 } },
          { id: 'mapas_quilombolas_line', type: 'line', paint: { 'line-color': '#6b21a8', 'line-width': 1.5 } }
        ]
      },
      semiarido: {
        loader: window.carregarSemiaridoGeoJSON,
        src: 'mapas_semiarido_src',
        layers: [
          { id: 'mapas_semiarido_fill', type: 'fill', paint: { 'fill-color': '#ea580c', 'fill-opacity': 0.2 } },
          { id: 'mapas_semiarido_line', type: 'line', paint: { 'line-color': '#9a3412', 'line-width': 1.3, 'line-dasharray': [2, 2] } }
        ]
      },
      hospitais: {
        loader: () => window.AuroraRedes ? window.AuroraRedes.carregarHospitaisSUSGeoJSON() : Promise.resolve({ type: 'FeatureCollection', features: [] }),
        src: 'mapas_hospitais_sus_src',
        layers: [
          {
            id: 'mapas_hospitais_sus_circle',
            type: 'circle',
            paint: {
              'circle-radius': ['interpolate', ['linear'], ['coalesce', ['get', 'leitos_sus'], 1], 1, 4, 50, 7.5, 200, 12],
              'circle-color': ['case', ['>', ['coalesce', ['get', 'leitos_uti_sus'], 0], 0], '#dc2626', '#f97316'],
              'circle-stroke-width': 1.3,
              'circle-stroke-color': '#ffffff',
              'circle-opacity': 0.9
            }
          }
        ]
      }
    };

    const spec = specs[tipo];
    if (!spec) return;

    try {
      if (ESTADO.camadasAtivas[tipo] && !mapa.getSource(spec.src) && typeof spec.loader === 'function') {
        setSpinner(true);
        const fc = await spec.loader();
        setSpinner(false);
        if (fc && !mapa.getSource(spec.src)) {
          mapa.addSource(spec.src, { type: 'geojson', data: fc });
          spec.layers.forEach(l => {
            if (!mapa.getLayer(l.id)) {
              mapa.addLayer({ id: l.id, type: l.type, source: spec.src, paint: l.paint });
            }
          });
        }
      }
      const visStr = ESTADO.camadasAtivas[tipo] ? 'visible' : 'none';
      spec.layers.forEach(l => {
        if (mapa.getLayer(l.id)) {
          mapa.setLayoutProperty(l.id, 'visibility', visStr);
        }
      });
      if (tipo === 'rodovias' && ESTADO.camadasAtivas.rodovias) {
        aplicarEstiloRodoviasAbaMapas();
      }
      atualizarLegendaFlutuante();
    } catch (e) {
      setSpinner(false);
      console.warn(`[Mapas] Erro ao alternar camada ${tipo}:`, e);
    }
  };

  window.ativarTodasCamadasMapas = function (ativar) {
    const ids = {
      indigena: 'mapas_chk_indigena',
      rodovias: 'mapas_chk_rodovias',
      mananciais: 'mapas_chk_mananciais',
      biomas: 'mapas_chk_biomas',
      quilombolas: 'mapas_chk_quilombolas',
      semiarido: 'mapas_chk_semiarido'
    };
    Object.keys(ids).forEach(k => {
      const chk = document.getElementById(ids[k]);
      if (chk) chk.checked = !!ativar;
      window.toggleCamadaAbaMapas(k, !!ativar);
    });
  };

  window.alternarModoRodoviasMapas = function (modo) {
    ESTADO.modoRodovias = modo;
    aplicarEstiloRodoviasAbaMapas();
    atualizarLegendaFlutuante();
  };

  function aplicarEstiloRodoviasAbaMapas() {
    const mapa = ESTADO.mapa;
    if (!mapa || !mapa.getLayer('mapas_rodovias_line')) return;
    if (ESTADO.modoRodovias === 'situacao') {
      mapa.setPaintProperty('mapas_rodovias_line', 'line-color', [
        'match', ['coalesce', ['get', 'situacao'], ['get', 'ds_situacao'], ''],
        'Duplicada', '#1e3a8a',
        'Pavimentada', '#0284c7',
        'Em Obra', '#eab308',
        'Implantada', '#f97316',
        'Leito Natural', '#b45309',
        'Planejada', '#94a3b8',
        '#2563eb'
      ]);
    } else {
      mapa.setPaintProperty('mapas_rodovias_line', 'line-color', [
        'match', ['coalesce', ['get', 'jurisdicao'], ['get', 'tipo'], ''],
        'Federal', '#0f172a',
        'Estadual', '#0284c7',
        'Municipal', '#f97316',
        '#2563eb'
      ]);
    }
  }

  function atualizarLegendaFlutuante() {
    if (ESTADO.recorte === 'ufs') return;
    const titulo = document.getElementById('mapas_legenda_titulo');
    const badge = document.getElementById('mapas_legenda_badge');
    const cont = document.getElementById('mapas_legenda_conteudo');
    const btnRank = document.getElementById('mapas_btn_ranking');
    const podeRank = (ESTADO.recorte === 'ufs' && Boolean(ESTADO.ufsRankingAtual)) ||
      (ESTADO.recorte === 'pe' && (
        ESTADO.modoAba === 'indicadores' ||
        (ESTADO.modoAba === 'economia' && Boolean(ESTADO.ecoDadosAtual)) ||
        (ESTADO.modoAba === 'redes' && ESTADO.redesLente !== 'fluxos')
      ));
    if (btnRank) btnRank.classList.toggle('d-none', !podeRank);
    if (!podeRank) {
      const rp = document.getElementById('mapas_ranking_panel');
      if (rp) rp.classList.add('d-none');
    } else {
      const rp = document.getElementById('mapas_ranking_panel');
      if (rp && !rp.classList.contains('d-none')) renderizarRankingPanelMapas();
    }
    if (!cont) return;

    if (ESTADO.modoAba === 'habitacao') {
      if (titulo) {
        titulo.textContent = ESTADO.habApenasLacunasQ1
          ? 'Lacunas em Q1 — Habitação'
          : 'Renda do Entorno (Quintis) & Habitação';
      }
      if (badge) {
        badge.textContent = ESTADO.habCenario === 'carteira'
          ? 'Carteira completa'
          : 'Concluídas ou em execução';
      }
      cont.innerHTML = window.AuroraHabitacaoH3
        ? window.AuroraHabitacaoH3.montarLegendaHtml(ESTADO.habApenasLacunasQ1, ESTADO.mapa ? ESTADO.mapa.getZoom() : null)
        : '';
      return;
    }

    if (ESTADO.modoAba === 'redes') {
      const lente = ESTADO.redesLente || 'redes';
      if (lente === 'fluxos') {
        if (titulo) titulo.textContent = `Fluxos OD — ${(ESTADO.redesFluxoTipo || 'regic').toUpperCase()}`;
        if (badge) badge.textContent = `${(ESTADO.redesFluxosAtual || []).length} arcos`;
        cont.innerHTML = `
          <div class="d-flex flex-column gap-1 text-[11px] text-slate-700">
            <div><span class="inline-block w-3 h-0.5 me-1.5 align-middle" style="background:#ff5a26;height:2px;"></span><strong>Ligação Origem → Destino</strong></div>
            <div><span class="inline-block w-2.5 h-2.5 rounded-full me-1.5 align-middle" style="background:#7c3aed;"></span><strong>Polo de Destino</strong> (total e Top 5 no hover)</div>
            <div><span class="inline-block w-2.5 h-2.5 rounded-full me-1.5 align-middle" style="background:#0d9488;"></span><strong>Município de Origem</strong></div>
            <div class="text-[10px] text-slate-500">Passe o mouse nos círculos para ver o total e o Top 5 de origens.</div>
          </div>`;
        return;
      }

      const campo = ESTADO.redesCoropleticoCampo || 'rede_imediata';
      const def = (window.AuroraRedes && window.AuroraRedes.INDICADORES_REDES_DEF[campo]) || {};
      if (titulo) titulo.textContent = def.label || 'Pernambuco em Rede';
      const limiar = document.getElementById('mapas_redes_limiar_km')?.value || '60';
      if (badge) {
        badge.textContent = lente === 'saude' && ESTADO.redesHospitaisAtivo
          ? `${ESTADO.redesHospitaisCount} hospitais`
          : (campo === 'isolado_60km' ? `Limiar >${limiar} km` : 'Censo 2022');
      }

      if (campo === 'isolado_60km') {
        cont.innerHTML = `
          <div class="d-flex flex-wrap gap-2 text-[11px] text-slate-700">
            <span><span class="inline-block w-2.5 h-2.5 rounded-sm me-1" style="background:#ff5a26;"></span>Isolado (&gt;${esc(limiar)} km)</span>
            <span><span class="inline-block w-2.5 h-2.5 rounded-sm me-1" style="background:#93c5fd;"></span>Integrado (≤${esc(limiar)} km)</span>
            <span><span class="inline-block w-2.5 h-2.5 rounded-sm me-1" style="background:#fbf7e8;border:1px solid #cbd5e1;"></span>Polo 3+</span>
          </div>`;
        return;
      }

      if (campo === 'mudanca_2011_2018') {
        cont.innerHTML = `
          <div class="d-flex flex-wrap gap-2 text-[11px] text-slate-700">
            <span><span class="inline-block w-2.5 h-2.5 rounded-sm me-1" style="background:#ff5a26;"></span>Mudou de rede (2011→2018)</span>
            <span><span class="inline-block w-2.5 h-2.5 rounded-sm me-1" style="background:#60a5fa;"></span>Permaneceu na mesma rede</span>
          </div>`;
        return;
      }

      if (campo === 'bypass_centro_3_mais') {
        cont.innerHTML = `
          <div class="d-flex flex-wrap gap-2 text-[11px] text-slate-700">
            <span><span class="inline-block w-2.5 h-2.5 rounded-sm me-1" style="background:#f59e0b;"></span>Bypass (passa por centro mais próximo)</span>
            <span><span class="inline-block w-2.5 h-2.5 rounded-sm me-1" style="background:#93c5fd;"></span>Vai ao mais próximo</span>
            <span><span class="inline-block w-2.5 h-2.5 rounded-sm me-1" style="background:#fbf7e8;border:1px solid #cbd5e1;"></span>Polo 3+</span>
          </div>`;
        return;
      }

      if (def.tipo === 'categorico') {
        const qtdRedes = Object.keys(ESTADO.redesCores || {}).length;
        cont.innerHTML = `<div class="text-[11px] text-slate-700">Partição categórica por <strong>${esc(def.label || campo)}</strong> (${qtdRedes} classes). Passe o mouse ou clique para detalhes.</div>`;
        return;
      }

      const mm = ESTADO.redesMinMax || { min: 0, max: 1 };
      const fmt = window.AuroraRedes ? window.AuroraRedes.fmtNum : (v => String(v));
      const dec = def.dec != null ? def.dec : 1;
      const grad = def.neg
        ? 'linear-gradient(90deg, #16a34a 0%, #f59e0b 50%, #dc2626 100%)'
        : 'linear-gradient(90deg, #fef3c7 0%, #f97316 50%, #0c2854 100%)';
      const hospNote = (lente === 'saude' && ESTADO.redesHospitaisAtivo)
        ? `<div class="mt-1.5 pt-1.5 border-t border-slate-200 text-[10px] text-slate-700"><span class="inline-block w-2.5 h-2.5 rounded-full me-1 align-middle" style="background:#7c3aed;border:1.5px solid #fff;box-shadow:0 0 0 1px #7c3aed;"></span>Hospitais SUS filtrados (${ESTADO.redesHospitaisCount}) • clique/aproxime para expandir clusters</div>`
        : '';
      const eduNotes = (lente === 'educacao' && (ESTADO.redesEscolasAtivo || ESTADO.redesIESAtivo))
        ? `<div class="mt-1.5 pt-1.5 border-t border-slate-200 text-[10px] text-slate-700 d-flex flex-wrap gap-2">`
          + (ESTADO.redesEscolasAtivo ? `<span><span class="inline-block w-2.5 h-2.5 rounded-full me-1" style="background:#0d9488;"></span>Escolas (${ESTADO.redesEscolasCount})</span>` : '')
          + (ESTADO.redesIESAtivo ? `<span><span class="inline-block w-2.5 h-2.5 rounded-full me-1" style="background:#2563eb;"></span>IES/Campi (${ESTADO.redesIESCount})</span>` : '')
          + `</div>`
        : '';
      cont.innerHTML = `
        <div class="mb-1">
          <div style="height: 10px; border-radius: 999px; background: ${grad}; border: 1px solid #cbd5e1;"></div>
          <div class="d-flex justify-content-between text-[10px] font-bold text-slate-600 mt-1">
            <span>${esc(fmt(mm.min, dec))} ${esc(def.unidade || '')}</span>
            <span>${esc(fmt(mm.max, dec))} ${esc(def.unidade || '')}</span>
          </div>
        </div>
        ${hospNote}${eduNotes}`;
      return;
    }

    if (ESTADO.modoAba === 'economia' && ESTADO.ecoDadosAtual) {
      const d = ESTADO.ecoDadosAtual;
      if (titulo) titulo.textContent = d.titulo || 'Desenvolvimento Regional (12 RDs)';
      if (badge) badge.textContent = d.metrica === 'delta_total' || d.metrica === 'ef_competitivo' ? `Shift-Share ${d.janela}` : `Ano ${d.ano || '-'}`;
      const vals = (d.itens || []).map(i => i.valor).filter(v => v !== null && v !== undefined && isFinite(Number(v))).map(Number);
      const minV = vals.length ? formatarValorEcoMapa(Math.min(...vals), d.unidade) : '-';
      const maxV = vals.length ? formatarValorEcoMapa(Math.max(...vals), d.unidade) : '-';
      const grad = d.escala_divergente
        ? (d.metrica === 'ql'
            ? 'linear-gradient(90deg, #64748b 0%, #fbf7e8 45%, #ff5a26 100%)'
            : 'linear-gradient(90deg, #dc2626 0%, #f1f5f9 50%, #16a34a 100%)')
        : 'linear-gradient(90deg, #fef3c7 0%, #f59e0b 50%, #c2410c 100%)';
      const refHint = d.metrica === 'ql' ? '<span>QL = 1,00</span>' : (d.escala_divergente ? '<span>0</span>' : '');
      cont.innerHTML = `
        <div class="mb-2">
          <div style="height: 10px; border-radius: 999px; background: ${grad}; border: 1px solid #cbd5e1;"></div>
          <div class="d-flex justify-content-between text-[10px] font-bold text-slate-600 mt-1">
            <span>${esc(minV)}</span>
            ${refHint}
            <span>${esc(maxV)}</span>
          </div>
        </div>
        <div class="text-[10px] text-slate-500">Granularidade: 12 Regiões de Desenvolvimento (RAIS/MTE)</div>
      `;
      return;
    }

    if (ESTADO.modoAba === 'indicadores' && ESTADO.dadosIndicadorAtual) {
      const d = ESTADO.dadosIndicadorAtual;
      if (titulo) titulo.textContent = d.nm_indicador || d.sigla || 'Indicador';
      if (badge) badge.textContent = `Ano ${d.ano || '-'}`;
      const minV = d.min_pe != null ? Number(d.min_pe).toLocaleString('pt-BR', { maximumFractionDigits: 2 }) : '-';
      const maxV = d.max_pe != null ? Number(d.max_pe).toLocaleString('pt-BR', { maximumFractionDigits: 2 }) : '-';
      const neg = String(d.polaridade || '').toLowerCase() === 'negativa';
      const grad = neg
        ? 'linear-gradient(90deg, #16a34a 0%, #f59e0b 50%, #dc2626 100%)'
        : 'linear-gradient(90deg, #fef3c7 0%, #f59e0b 50%, #c2410c 100%)';

      cont.innerHTML = `
        <div class="mb-2">
          <div style="height: 10px; border-radius: 999px; background: ${grad}; border: 1px solid #cbd5e1;"></div>
          <div class="d-flex justify-content-between text-[10px] font-bold text-slate-600 mt-1">
            <span>Mín: ${esc(minV)}</span>
            <span>Máx: ${esc(maxV)}</span>
          </div>
        </div>
        <div class="d-flex align-items-center gap-1.5 text-[10px] text-slate-500">
          <span class="inline-block w-2.5 h-2.5 rounded" style="background:#e2e8f0; border:1px solid #94a3b8;"></span>
          <span>Sem dado</span>
        </div>
      `;
      return;
    }

    if (titulo) titulo.textContent = 'Camadas Ativas';
    if (badge) {
      badge.textContent = ESTADO.baseModo === 'regionalizacao'
        ? (ESTADO.regionalizacaoAtual?.label || 'Regionalização')
        : (ESTADO.baseModo === 'rds' ? '12 RDs' : (ESTADO.baseModo.startsWith('regic') ? 'Redes REGIC' : 'Mapa Geral'));
    }

    let html = `
      <div class="d-flex align-items-center gap-2 mb-1.5">
        <span class="w-3 h-3 rounded" style="background:#e2e8f0; border:1.5px solid #475569;"></span>
        <span class="font-semibold text-slate-700">Malha Municipal (PE)</span>
      </div>
    `;

    if (ESTADO.baseModo === 'regionalizacao' && ESTADO.regCoresAtuais) {
      const entries = Object.entries(ESTADO.regCoresAtuais).slice(0, 18);
      html += `<div class="pt-1.5 mt-1.5 border-t border-slate-100 d-flex flex-wrap gap-1">`;
      entries.forEach(([cat, cor]) => {
        html += `<span class="d-inline-flex align-items-center gap-1 text-[10px] bg-slate-50 border border-slate-200 rounded px-1.5 py-0.5">
          <span class="w-2 h-2 rounded-full flex-shrink-0" style="background:${cor};"></span>${esc(cat)}
        </span>`;
      });
      const totalCats = Object.keys(ESTADO.regCoresAtuais).length;
      if (totalCats > 18) {
        html += `<span class="text-[10px] text-slate-500">+${totalCats - 18} categorias</span>`;
      }
      html += `</div>`;
    }

    if (ESTADO.baseModo === 'rds') {
      html += `<div class="pt-1.5 mt-1.5 border-t border-slate-100 d-flex flex-wrap gap-1">`;
      Object.keys(ESTADO.rdCores).forEach(rd => {
        html += `<span class="d-inline-flex align-items-center gap-1 text-[10px] bg-slate-50 border border-slate-200 rounded px-1.5 py-0.5">
          <span class="w-2 h-2 rounded-full" style="background:${ESTADO.rdCores[rd]};"></span>${esc(rd)}
        </span>`;
      });
      html += `</div>`;
    }

    if (ESTADO.baseModo.startsWith('regic')) {
      html += `<div class="d-flex align-items-center gap-2 mt-1">
        <span class="inline-block" style="width:14px;height:2.5px;background:#ff5a26;"></span>
        <span class="font-semibold text-slate-700">Ligações REGIC (${ESTADO.baseModo === 'regic_internas' ? 'PE' : 'Interestadual'})</span>
      </div>`;
    }

    const itensCamada = [
      ['indigena', '#d97706', 'Terras Indígenas (FUNAI)'],
      ['mananciais', '#0ea5e9', 'Mananciais (APAC)'],
      ['quilombolas', '#9333ea', 'Quilombolas (INCRA)'],
      ['semiarido', '#ea580c', 'Semiárido (SUDENE/IBGE)']
    ];

    itensCamada.forEach(([k, cor, label]) => {
      if (ESTADO.camadasAtivas[k]) {
        html += `<div class="d-flex align-items-center gap-2 mt-1">
          <span class="w-3 h-3 rounded" style="background:${cor}; opacity:0.8;"></span>
          <span class="font-semibold text-slate-700">${label}</span>
        </div>`;
      }
    });

    if (ESTADO.camadasAtivas.biomas) {
      html += `<div class="pt-1.5 mt-1.5 border-t border-slate-100">
        <div class="font-bold text-[10px] text-slate-600 mb-1">Biomas (IBGE)</div>
        <div class="d-flex flex-wrap gap-2 text-[10px]">
          <span class="d-inline-flex align-items-center gap-1"><span class="w-2.5 h-2.5 rounded" style="background:#eab308;"></span>Caatinga</span>
          <span class="d-inline-flex align-items-center gap-1"><span class="w-2.5 h-2.5 rounded" style="background:#16a34a;"></span>Mata Atlântica</span>
          <span class="d-inline-flex align-items-center gap-1"><span class="w-2.5 h-2.5 rounded" style="background:#0d9488;"></span>Costeiro</span>
        </div>
      </div>`;
    }

    if (ESTADO.camadasAtivas.rodovias) {
      html += `<div class="pt-1.5 mt-1.5 border-t border-slate-100">
        <div class="d-flex align-items-center justify-content-between mb-1">
          <span class="font-bold text-[10px] text-slate-700">Rodovias</span>
          <div class="btn-group btn-group-xs">
            <button type="button" class="btn btn-xs px-1.5 py-0 text-[9px] font-bold ${ESTADO.modoRodovias === 'tipo' ? 'btn-primary' : 'btn-outline-secondary'}" onclick="window.alternarModoRodoviasMapas('tipo')">TIPO</button>
            <button type="button" class="btn btn-xs px-1.5 py-0 text-[9px] font-bold ${ESTADO.modoRodovias === 'situacao' ? 'btn-primary' : 'btn-outline-secondary'}" onclick="window.alternarModoRodoviasMapas('situacao')">SITUAÇÃO</button>
          </div>
        </div>
        <div class="d-flex flex-wrap gap-2 text-[10px]">
          <span class="d-inline-flex align-items-center gap-1"><span style="width:10px;height:2px;background:#0f172a;display:inline-block;"></span>Federal</span>
          <span class="d-inline-flex align-items-center gap-1"><span style="width:10px;height:2px;background:#0284c7;display:inline-block;"></span>Estadual</span>
          <span class="d-inline-flex align-items-center gap-1"><span style="width:10px;height:2px;background:#f97316;display:inline-block;"></span>Vicinal</span>
        </div>
      </div>`;
    }

    cont.innerHTML = html;
  }

  // =========================================================================
  // BUSCA, FILTRO DE RD/REGIÃO, ZOOM E DRAWER DE LOCALIDADE
  // =========================================================================
  document.addEventListener('keydown', event => {
    if (event.key !== 'Escape' || event.target.id !== 'mapas_busca_municipio') return;
    document.getElementById('mapas_busca_sugestoes')?.classList.add('d-none');
  });

  window.filtrarSugestoesAbaMapas = function (termo) {
    const box = document.getElementById('mapas_busca_sugestoes');
    if (!box) return;
    const q = normTxt(termo);
    if (!q) {
      box.classList.add('d-none');
      box.innerHTML = '';
      return;
    }

    if (ESTADO.recorte === 'ufs') {
      const matchesUF = ESTADO.ufsIndex.filter(u => u.nomeNorm.includes(q) || normTxt(u.sg_uf).includes(q)).slice(0, 10);
      if (!matchesUF.length) {
        box.classList.add('d-none');
        box.innerHTML = '';
        return;
      }
      box.innerHTML = matchesUF.map(u => `
        <button type="button" class="aurora-mapas-suggestion-item" onclick="window.selecionarUFBuscaAbaMapas('${esc(u.sg_uf)}')">
          <span>${esc(u.nome)} (${esc(u.sg_uf)})</span>
          <span class="text-[10px] text-slate-400">${esc(u.regiao)}</span>
        </button>
      `).join('');
      box.classList.remove('d-none');
      return;
    }

    const matches = ESTADO.municipiosIndex.filter(m => m.nomeNorm.includes(q)).slice(0, 10);
    if (!matches.length) {
      box.classList.add('d-none');
      box.innerHTML = '';
      return;
    }
    box.innerHTML = matches.map(m => `
      <button type="button" class="aurora-mapas-suggestion-item" onclick="window.selecionarMunicipioBuscaAbaMapas('${esc(m.nome)}')">
        <span>${esc(m.nome)}</span>
        <span class="text-[10px] text-slate-400">${esc(m.rd)}</span>
      </button>
    `).join('');
    box.classList.remove('d-none');
  };

  window.selecionarPrimeiroResultadoAbaMapas = function () {
    const input = document.getElementById('mapas_busca_municipio');
    if (!input) return;
    const q = normTxt(input.value);
    if (!q) return;
    if (ESTADO.recorte === 'ufs') {
      const hitUF = ESTADO.ufsIndex.find(u => u.nomeNorm.includes(q) || normTxt(u.sg_uf) === q);
      if (hitUF) window.selecionarUFBuscaAbaMapas(hitUF.sg_uf);
      return;
    }
    const hit = ESTADO.municipiosIndex.find(m => m.nomeNorm.includes(q));
    if (hit) window.selecionarMunicipioBuscaAbaMapas(hit.nome);
  };

  window.selecionarUFBuscaAbaMapas = function (sgUf) {
    const input = document.getElementById('mapas_busca_municipio');
    const box = document.getElementById('mapas_busca_sugestoes');
    const info = ESTADO.ufsIndex.find(u => normTxt(u.sg_uf) === normTxt(sgUf));
    if (input && info) input.value = `${info.nome} (${info.sg_uf})`;
    if (box) box.classList.add('d-none');
    selecionarUFNoMapa(sgUf, true);
  };

  window.selecionarMunicipioBuscaAbaMapas = function (nome) {
    const input = document.getElementById('mapas_busca_municipio');
    const box = document.getElementById('mapas_busca_sugestoes');
    if (input) input.value = nome;
    if (box) box.classList.add('d-none');
    selecionarMunicipioNoMapa(nome, true);
  };

  function selecionarMunicipioNoMapa(nome, darZoom) {
    if (typeof window.ohIgnorarCliqueMunicipio === 'function' && window.ohIgnorarCliqueMunicipio()) {
      return;
    }
    const munNorm = normTxt(nome);
    ESTADO.municipioSelecionado = nome;

    if (ESTADO.geoJSONBase && Array.isArray(ESTADO.geoJSONBase.features)) {
      ESTADO.geoJSONBase.features.forEach(f => {
        const p = f.properties || {};
        p.is_selected = p.nome_norm === munNorm;
      });
      atualizarSourceBase();
    }

    const info = ESTADO.municipiosIndex.find(m => m.nomeNorm === munNorm);
    if (info && darZoom && info.bounds && ESTADO.mapa) {
      ESTADO.mapa.fitBounds(info.bounds, { padding: 80, maxZoom: 10.5 });
    }
    abrirDrawerMunicipio(info || { nome });
  }

  function abrirDrawerMunicipio(info) {
    const drawer = document.getElementById('mapas_drawer_detalhe');
    if (!drawer || !info) return;

    const imgBand = document.getElementById('mapas_drawer_bandeira');
    if (imgBand) imgBand.classList.add('d-none');
    const benchUF = document.getElementById('mapas_drawer_benchmarks_uf');
    if (benchUF) benchUF.classList.add('d-none');
    const perfilPE = document.getElementById('mapas_drawer_perfil_pe');
    if (perfilPE) perfilPE.classList.remove('d-none');

    document.getElementById('mapas_drawer_rd').textContent = info.rd || 'Região de Desenvolvimento';
    document.getElementById('mapas_drawer_nome').textContent = info.nome || '-';
    document.getElementById('mapas_drawer_ibge').textContent = `IBGE: ${info.ibge6 || '-'}`;
    document.getElementById('mapas_drawer_meso').textContent = info.meso || '-';
    document.getElementById('mapas_drawer_pop').textContent = info.pop || '-';
    document.getElementById('mapas_drawer_bioma').textContent = info.bioma || '-';
    document.getElementById('mapas_drawer_semiarido').textContent = info.semiarido || '-';
    if (ESTADO.rdFiltro && info.rd && normTxt(info.rd) !== normTxt(ESTADO.rdFiltro)) {
      const selRD = document.getElementById('mapas_filtro_rd');
      if (selRD) selRD.value = '';
      ESTADO.rdFiltro = '';
      if (ESTADO.geoJSONBase && Array.isArray(ESTADO.geoJSONBase.features)) {
        ESTADO.geoJSONBase.features.forEach(f => {
          if (f.properties) f.properties.is_rd_match = true;
        });
        atualizarSourceBase();
        aplicarEstiloBaseModo();
      }
    }
    ESTADO.municipioSelecionadoIBGE6 = info.ibge6 || '';
    preencherDrawerRedesPE(info.ibge6);
    if (ESTADO.modoAba === 'redes' && ESTADO.redesLente === 'fluxos' && document.getElementById('mapas_redes_chk_selecionado')?.checked) {
      window.mapasRedesCarregarFluxos();
    }

    const cardInd = document.getElementById('mapas_drawer_indicador_card');
    if (cardInd) {
      if (ESTADO.modoAba === 'indicadores' && ESTADO.dadosIndicadorAtual && ESTADO.geoJSONBase) {
        const feat = (ESTADO.geoJSONBase.features || []).find(f => (f.properties || {}).nome_norm === info.nomeNorm);
        const p = feat ? feat.properties : {};
        document.getElementById('mapas_drawer_ind_nome').textContent = ESTADO.dadosIndicadorAtual.nm_indicador || ESTADO.indSigla;
        document.getElementById('mapas_drawer_ind_valor').textContent = p.ind_val_fmt || 'Sem dado';
        document.getElementById('mapas_drawer_ind_rank_pe').textContent = p.rank_pe ? `Rank PE: ${p.rank_pe}º` : 'Rank PE: -';
        document.getElementById('mapas_drawer_ind_rank_rd').textContent = p.rank_rd ? `Rank RD: ${p.rank_rd}º` : 'Rank RD: -';
        cardInd.classList.remove('d-none');
      } else if (ESTADO.modoAba === 'economia' && ESTADO.ecoDadosAtual) {
        const rdNorm = normTxt(info.rd);
        const itemRD = (ESTADO.ecoDadosAtual.itens || []).find(it => normTxt(it.rd) === rdNorm);
        if (itemRD) {
          document.getElementById('mapas_drawer_ind_nome').textContent = `${ESTADO.ecoDadosAtual.titulo || 'Economia RD'} (RD: ${itemRD.rd})`;
          document.getElementById('mapas_drawer_ind_valor').textContent = formatarValorEcoMapa(itemRD.valor, ESTADO.ecoDadosAtual.unidade);
          const top1 = (itemRD.top_ql && itemRD.top_ql[0]) ? `Top QL: ${itemRD.top_ql[0].setor} (${Number(itemRD.top_ql[0].ql).toLocaleString('pt-BR', { minimumFractionDigits: 2, maximumFractionDigits: 2 })})` : `Setores: ${itemRD.n_setores || '-'}`;
          document.getElementById('mapas_drawer_ind_rank_pe').textContent = `HHI: ${Number(itemRD.hhi_norm || 0).toLocaleString('pt-BR', { minimumFractionDigits: 3, maximumFractionDigits: 3 })}`;
          document.getElementById('mapas_drawer_ind_rank_rd').textContent = top1;
          cardInd.classList.remove('d-none');
        } else {
          cardInd.classList.add('d-none');
        }
      } else {
        cardInd.classList.add('d-none');
      }
    }

    const btnFicha = document.getElementById('mapas_drawer_btn_ficha');
    if (btnFicha) {
      const spanTxt = btnFicha.querySelector('span');
      if (ESTADO.modoAba === 'economia' && info.rd && info.rd !== '-') {
        if (spanTxt) spanTxt.textContent = `Ver Desenvolvimento Regional (${info.rd})`;
        btnFicha.onclick = () => {
          if (typeof window.abrirDesenvolvimentoRegionalRD === 'function') {
            window.abrirDesenvolvimentoRegionalRD(info.rd);
          }
        };
      } else {
        if (spanTxt) spanTxt.textContent = 'Abrir Ficha Completa';
        btnFicha.onclick = () => {
          if (typeof window.irParaMunicipio === 'function') {
            window.irParaMunicipio(info.nome);
          } else {
            window.municipioAlvoBusca = info.nome;
            window.mudarAbaAurora('Municípios', null);
          }
        };
      }
    }

    drawer.classList.remove('d-none');
  }

  window.fecharDrawerAbaMapas = function () {
    const drawer = document.getElementById('mapas_drawer_detalhe');
    if (drawer) drawer.classList.add('d-none');
  };

  function aplicarFiltroTerritorialAtual() {
    const rdNorm = normTxt(ESTADO.rdFiltro);
    const customSet = ESTADO.recorteCustom && ESTADO.recorteCustom.ibgesSet ? ESTADO.recorteCustom.ibgesSet : null;
    let minX = Infinity, minY = Infinity, maxX = -Infinity, maxY = -Infinity;

    if (ESTADO.geoJSONBase && Array.isArray(ESTADO.geoJSONBase.features)) {
      ESTADO.geoJSONBase.features.forEach(f => {
        const p = f.properties || {};
        const match = customSet
          ? customSet.has(String(p.ibge6_clean || ''))
          : (!rdNorm || p.rd_norm === rdNorm);
        p.is_rd_match = match;
        if (match && (rdNorm || customSet)) {
          const b = calcularBoundsFeature(f);
          if (b) {
            minX = Math.min(minX, b[0][0]);
            minY = Math.min(minY, b[0][1]);
            maxX = Math.max(maxX, b[1][0]);
            maxY = Math.max(maxY, b[1][1]);
          }
        }
      });
      atualizarSourceBase();
      aplicarEstiloBaseModo();
    }

    if (ESTADO.mapa) {
      if (ESTADO.baseModo.startsWith('regic') && ESTADO.fluxosPE) {
        const { fcRotas, fcHubs } = construirGeoJSONRotasRegic(ESTADO.fluxosPE, ESTADO.baseModo);
        if (ESTADO.mapa.getSource('mapas_regic_rotas_src')) {
          ESTADO.mapa.getSource('mapas_regic_rotas_src').setData(fcRotas);
        }
        if (ESTADO.mapa.getSource('mapas_regic_hubs_src')) {
          ESTADO.mapa.getSource('mapas_regic_hubs_src').setData(fcHubs);
        }
      }
      if ((rdNorm || customSet) && isFinite(minX)) {
        ESTADO.mapa.fitBounds([[minX, minY], [maxX, maxY]], { padding: 42 });
      } else {
        window.enquadrarMapaAbaMapas();
      }
    }
    const rp = document.getElementById('mapas_ranking_panel');
    if (rp && !rp.classList.contains('d-none')) renderizarRankingPanelMapas();
  }

  window.filtrarRDAbaMapas = function (rdValor) {
    ESTADO.recorteCustom = null;
    const pill = document.getElementById('mapas_recorte_custom_pill');
    if (pill) pill.classList.add('d-none');
    ESTADO.rdFiltro = rdValor || '';
    aplicarFiltroTerritorialAtual();
  };

  window.limparRecorteCustomAbaMapas = function () {
    ESTADO.recorteCustom = null;
    ESTADO.rdFiltro = '';
    const selRD = document.getElementById('mapas_filtro_rd');
    if (selRD) selRD.value = '';
    const pill = document.getElementById('mapas_recorte_custom_pill');
    if (pill) pill.classList.add('d-none');
    aplicarFiltroTerritorialAtual();
  };

  window.zoomAbaMapas = function (delta) {
    if (!ESTADO.mapa) return;
    const z = ESTADO.mapa.getZoom();
    ESTADO.mapa.easeTo({ zoom: z + delta, duration: 220 });
  };

  window.enquadrarMapaAbaMapas = function () {
    if (!ESTADO.mapa) return;
    const bounds = ESTADO.recorte === 'ufs' ? BR_BOUNDS : PE_BOUNDS;
    ESTADO.mapa.fitBounds(bounds, { padding: 28, duration: 350 });
  };

  window.toggleSidebarMapasMobile = function () {
    const body = document.getElementById('mapas_sidebar_body');
    const btn = document.getElementById('mapas_btn_toggle_sidebar');
    if (!body) return;
    const collapsed = body.classList.toggle('collapsed-mobile');
    if (btn) btn.setAttribute('aria-expanded', collapsed ? 'false' : 'true');
  };

  window.toggleSidebarMapasDesktop = function (colapsar) {
    const sidebar = document.getElementById('mapas_sidebar');
    const btnExpand = document.getElementById('mapas_btn_expand_sidebar');
    if (!sidebar) return;
    const vaiColapsar = typeof colapsar === 'boolean' ? colapsar : !sidebar.classList.contains('collapsed');
    ESTADO.sidebarColapsada = vaiColapsar;
    sidebar.classList.toggle('collapsed', vaiColapsar);
    if (btnExpand) btnExpand.classList.toggle('d-none', !vaiColapsar);
    setTimeout(() => {
      if (ESTADO.mapa && typeof ESTADO.mapa.resize === 'function') {
        ESTADO.mapa.resize();
      }
    }, 240);
  };

  // =========================================================================
  // MODO INDICADORES (CATÁLOGO MULTIDIMENSIONAL)
  // =========================================================================
  window.alternarModoAbaMapas = function (modo) {
    ESTADO.modoAba = modo;
    const tabGeral = document.getElementById('mapas_tab_geral');
    const tabInd = document.getElementById('mapas_tab_indicadores');
    const tabEco = document.getElementById('mapas_tab_economia');
    const tabRedes = document.getElementById('mapas_tab_redes');
    const tabHab = document.getElementById('mapas_tab_habitacao');
    const painelGeral = document.getElementById('mapas_painel_geral');
    const painelInd = document.getElementById('mapas_painel_indicadores');
    const painelEco = document.getElementById('mapas_painel_economia');
    const painelRedes = document.getElementById('mapas_painel_redes');
    const painelHab = document.getElementById('mapas_painel_habitacao');

    if (tabGeral) {
      tabGeral.classList.toggle('active', modo === 'geral');
      tabGeral.setAttribute('aria-selected', modo === 'geral' ? 'true' : 'false');
    }
    if (tabInd) {
      tabInd.classList.toggle('active', modo === 'indicadores');
      tabInd.setAttribute('aria-selected', modo === 'indicadores' ? 'true' : 'false');
    }
    if (tabEco) {
      tabEco.classList.toggle('active', modo === 'economia');
      tabEco.setAttribute('aria-selected', modo === 'economia' ? 'true' : 'false');
    }
    if (tabRedes) {
      tabRedes.classList.toggle('active', modo === 'redes');
      tabRedes.setAttribute('aria-selected', modo === 'redes' ? 'true' : 'false');
    }
    if (tabHab) {
      tabHab.classList.toggle('active', modo === 'habitacao');
      tabHab.setAttribute('aria-selected', modo === 'habitacao' ? 'true' : 'false');
    }
    if (painelGeral) painelGeral.classList.toggle('d-none', modo !== 'geral');
    if (painelInd) painelInd.classList.toggle('d-none', modo !== 'indicadores');
    if (painelEco) painelEco.classList.toggle('d-none', modo !== 'economia');
    if (painelRedes) painelRedes.classList.toggle('d-none', modo !== 'redes');
    if (painelHab) painelHab.classList.toggle('d-none', modo !== 'habitacao');

    if (ESTADO.mapa && modo !== 'redes') {
      esconderCamadasExclusivasRedes();
    }
    if (ESTADO.mapa && modo !== 'habitacao') {
      esconderCamadasExclusivasHabitacao();
      if (typeof window.esconderCamadasObrasHab === 'function') {
        window.esconderCamadasObrasHab();
      }
    }

    if (modo === 'indicadores') {
      inicializarSelectsIndicadores();
      window.mapasCarregarIndicador(ESTADO.indSigla);
    } else if (modo === 'economia') {
      inicializarSelectsEconomiaRD().then(() => window.mapasCarregarEconomiaRD());
    } else if (modo === 'redes') {
      inicializarModoRedes();
    } else if (modo === 'habitacao') {
      if (typeof window.mapasObrasHabAtualizar === 'function') {
        window.mapasObrasHabAtualizar().then((ok) => {
          if (!ok) inicializarModoHabitacao();
        });
      } else {
        inicializarModoHabitacao();
      }
    } else {
      aplicarEstiloBaseModo();
      atualizarLegendaFlutuante();
    }
  };

  function inicializarSelectsIndicadores() {
    const cat = window.CATALOGO_MAPA_MULTIDIMENSIONAL;
    const selDim = document.getElementById('mapas_ind_dimensao');
    if (!cat || !selDim || selDim.options.length > 0) return;

    selDim.innerHTML = Object.keys(cat).map(k => `<option value="${esc(k)}">${esc(cat[k].nome)}</option>`).join('');
    selDim.value = ESTADO.indDimensao;
    window.mapasMudarDimensao(ESTADO.indDimensao, false);
  }

  window.mapasMudarDimensao = function (dimKey, carregar = true) {
    const cat = window.CATALOGO_MAPA_MULTIDIMENSIONAL;
    if (!cat || !cat[dimKey]) return;
    ESTADO.indDimensao = dimKey;
    const subs = cat[dimKey].subdimensoes || {};
    const selSub = document.getElementById('mapas_ind_subdimensao');
    if (selSub) {
      selSub.innerHTML = Object.keys(subs).map(k => `<option value="${esc(k)}">${esc(subs[k].nome)}</option>`).join('');
      const primeira = Object.keys(subs)[0];
      if (primeira) {
        selSub.value = primeira;
        window.mapasMudarSubdimensao(primeira, carregar);
      }
    }
  };

  window.mapasMudarSubdimensao = function (subKey, carregar = true) {
    const cat = window.CATALOGO_MAPA_MULTIDIMENSIONAL;
    const sub = cat?.[ESTADO.indDimensao]?.subdimensoes?.[subKey];
    if (!sub) return;
    ESTADO.indSubdimensao = subKey;
    const selSigla = document.getElementById('mapas_ind_sigla');
    if (selSigla) {
      selSigla.innerHTML = (sub.indicadores || []).map(i => `<option value="${esc(i.sigla)}">${esc(i.nome)}</option>`).join('');
      const primeiro = sub.indicadores?.[0]?.sigla;
      if (primeiro) {
        selSigla.value = primeiro;
        ESTADO.indSigla = primeiro;
        if (carregar) window.mapasCarregarIndicador(primeiro);
      }
    }
  };

  window.mapasCarregarIndicador = async function (sigla) {
    if (!sigla) return;
    ESTADO.indSigla = sigla;
    try {
      setSpinner(true);
      let data = ESTADO.cacheIndicadores[sigla];
      if (!data) {
        const bp = window.basePath || '';
        const url = `${bp}/api/ficha/mapa_indicador?sigla=${encodeURIComponent(sigla)}&com_geojson=0`.replace(/\/+/g, '/');
        const res = await window.fetchSeguro(url);
        if (res && res.ok) {
          data = await res.json();
          ESTADO.cacheIndicadores[sigla] = data;
        }
      }
      if (data) {
        ESTADO.dadosIndicadorAtual = data;
        const metaBox = document.getElementById('mapas_ind_meta_box');
        if (metaBox) {
          const pol = String(data.polaridade || '').toLowerCase() === 'negativa' ? 'Menor é melhor' : 'Maior é melhor';
          metaBox.innerHTML = `<strong>${esc(data.nm_indicador || sigla)}</strong><br/>Ano: ${esc(data.ano || '-')} &bull; ${pol}`;
        }
        if (ESTADO.modoAba === 'indicadores') {
          aplicarCoresIndicador(data);
          atualizarLegendaFlutuante();
        }
      }
    } catch (e) {
      console.warn('[Mapas] Erro ao carregar indicador:', e);
    } finally {
      setSpinner(false);
    }
  };

  function aplicarCoresIndicador(data) {
    const mapa = ESTADO.mapa;
    if (!mapa || !ESTADO.geoJSONBase || !data) return;

    const muns = data.municipios || {};
    let minV = Infinity, maxV = -Infinity;

    (ESTADO.geoJSONBase.features || []).forEach(f => {
      const p = f.properties || {};
      const item = muns[p.nome_norm] || muns[p.nome_exibicao] || muns[p.ibge6_clean] || {};
      const v = (item.valor !== null && item.valor !== undefined && !isNaN(Number(item.valor))) ? Number(item.valor) : null;
      p.ind_val = v;
      p.ind_val_fmt = (v !== null && item.valor_fmt) ? item.valor_fmt : (v !== null ? v.toLocaleString('pt-BR') : 'Sem dado');
      p.rank_pe = item.rank_pe || null;
      p.rank_rd = item.rank_rd || null;
      if (v !== null) {
        if (v < minV) minV = v;
        if (v > maxV) maxV = v;
      }
    });

    if (!isFinite(minV) || minV === maxV) {
      minV = 0;
      maxV = 1;
    }
    const midV = (minV + maxV) / 2;
    const neg = String(data.polaridade || '').toLowerCase() === 'negativa';

    atualizarSourceBase();
    mapa.setPaintProperty('mapas_mun_fill', 'fill-color', [
      'case',
      ['==', ['get', 'ind_val'], null],
      '#e2e8f0',
      [
        'interpolate',
        ['linear'],
        ['get', 'ind_val'],
        minV, neg ? '#16a34a' : '#fef3c7',
        midV, '#f59e0b',
        maxV, neg ? '#dc2626' : '#c2410c'
      ]
    ]);
    mapa.setPaintProperty('mapas_mun_fill', 'fill-opacity', ['case', ['boolean', ['get', 'is_rd_match'], true], 0.82, 0.16]);
  }

  // =========================================================================
  // MODO 3: ECONOMIA REGIONAL (12 RDs — QL, HHI, SHIFT-SHARE)
  // =========================================================================
  function formatarValorEcoMapa(val, unidade) {
    if (val === null || val === undefined || isNaN(Number(val))) return 'Sem dado';
    const n = Number(val);
    if (unidade === 'indice') return n.toLocaleString('pt-BR', { minimumFractionDigits: 4, maximumFractionDigits: 4 });
    if (unidade === 'ql') return n.toLocaleString('pt-BR', { minimumFractionDigits: 2, maximumFractionDigits: 2 });
    if (unidade === 'inteiro') return Math.round(n).toLocaleString('pt-BR');
    if (unidade === 'vinculos') {
      const r = Math.round(n);
      return (r > 0 ? '+' : '') + r.toLocaleString('pt-BR');
    }
    return n.toLocaleString('pt-BR', { maximumFractionDigits: 2 });
  }

  async function inicializarSelectsEconomiaRD() {
    if (ESTADO.ecoFiltros) return ESTADO.ecoFiltros;
    ESTADO.cacheEcoMapa = ESTADO.cacheEcoMapa || {};
    const bp = window.basePath || '';
    const u1 = `${bp}/api/economia-regional/filtros`.replace(/\/+/g, '/');
    let res = await window.fetchSeguro(u1);
    if (!res || !res.ok) res = await window.fetchSeguro('api/economia-regional/filtros');
    if (res && res.ok) {
      const data = await res.json();
      ESTADO.ecoFiltros = data;
      const selAno = document.getElementById('mapas_eco_ano');
      if (selAno && Array.isArray(data.anos)) {
        selAno.innerHTML = data.anos.map(a => `<option value="${a}">${a}</option>`).join('');
        selAno.value = String((data.defaults && data.defaults.ano) || 2025);
      }
      const selSetor = document.getElementById('mapas_eco_setor');
      if (selSetor && Array.isArray(data.setores)) {
        selSetor.innerHTML = '<option value="">Todos os setores (consolidado RD)</option>' +
          data.setores.map(s => `<option value="${esc(s.setor)}">${esc(s.setor)} — ${esc(s.nm_setor)}</option>`).join('');
      }
      atualizarSelectAnoFimEcoMapa('5a');
      atualizarVisibilidadeFiltrosEcoMapa(document.getElementById('mapas_eco_metrica')?.value || 'hhi_norm');
    }
    return ESTADO.ecoFiltros;
  }

  function atualizarSelectAnoFimEcoMapa(janela) {
    const selFim = document.getElementById('mapas_eco_ano_fim');
    if (!selFim || !ESTADO.ecoFiltros || !Array.isArray(ESTADO.ecoFiltros.janelas)) return;
    const jObj = ESTADO.ecoFiltros.janelas.find(j => j.key === janela) || ESTADO.ecoFiltros.janelas[ESTADO.ecoFiltros.janelas.length - 1];
    if (!jObj || !Array.isArray(jObj.periodos)) return;
    selFim.innerHTML = jObj.periodos.map(p => `<option value="${p.ano_fim}">${esc(p.label)}</option>`).join('');
    selFim.value = String(jObj.periodos[0].ano_fim);
  }

  function atualizarVisibilidadeFiltrosEcoMapa(metrica) {
    const isQL = metrica === 'ql';
    const isSS = metrica === 'delta_total' || metrica === 'ef_competitivo';
    const wSetor = document.getElementById('mapas_eco_wrap_setor');
    const wRef = document.getElementById('mapas_eco_wrap_ref');
    const wAno = document.getElementById('mapas_eco_wrap_ano');
    const wJan = document.getElementById('mapas_eco_wrap_janela');
    if (wSetor) wSetor.classList.toggle('d-none', !(isQL || isSS));
    if (wRef) wRef.classList.toggle('d-none', !(isQL || isSS));
    if (wAno) wAno.classList.toggle('d-none', isSS);
    if (wJan) wJan.classList.toggle('d-none', !isSS);

    const selSetor = document.getElementById('mapas_eco_setor');
    if (selSetor && isQL && !selSetor.value) {
      selSetor.value = '47';
    }
  }

  window.mapasEcoMudarMetrica = function (metrica) {
    atualizarVisibilidadeFiltrosEcoMapa(metrica);
    window.mapasCarregarEconomiaRD();
  };

  window.mapasEcoMudarJanela = function (janela) {
    atualizarSelectAnoFimEcoMapa(janela);
    window.mapasCarregarEconomiaRD();
  };

  window.mapasCarregarEconomiaRD = async function () {
    const metrica = document.getElementById('mapas_eco_metrica')?.value || 'hhi_norm';
    const ano = document.getElementById('mapas_eco_ano')?.value || '2025';
    const ref = document.getElementById('mapas_eco_ref')?.value || 'PE';
    const setor = document.getElementById('mapas_eco_setor')?.value || (metrica === 'ql' ? '47' : '');
    const janela = document.getElementById('mapas_eco_janela')?.value || '5a';
    const anoFim = document.getElementById('mapas_eco_ano_fim')?.value || '2025';

    const qs = new URLSearchParams({ metrica, ano, referencia: ref, setor, janela, ano_fim: anoFim }).toString();
    ESTADO.cacheEcoMapa = ESTADO.cacheEcoMapa || {};

    try {
      setSpinner(true);
      let data = ESTADO.cacheEcoMapa[qs];
      if (!data) {
        const bp = window.basePath || '';
        const u1 = `${bp}/api/economia-regional/mapa?${qs}`.replace(/\/+/g, '/');
        let res = await window.fetchSeguro(u1);
        if (!res || !res.ok) res = await window.fetchSeguro(`api/economia-regional/mapa?${qs}`);
        if (res && res.ok) {
          data = await res.json();
          ESTADO.cacheEcoMapa[qs] = data;
        }
      }
      if (data && !data.error) {
        ESTADO.ecoDadosAtual = data;
        const metaBox = document.getElementById('mapas_eco_meta_box');
        if (metaBox) {
          metaBox.innerHTML = `<strong>${esc(data.titulo || '')}</strong><br/><span class="text-slate-300">RAIS/MTE (mercado formal, 31/12). Clique em uma RD para inspecionar e abrir Desenvolvimento Regional.</span>`;
        }
        if (ESTADO.modoAba === 'economia') {
          aplicarCoresEconomiaRD(data);
          atualizarLegendaFlutuante();
        }
      }
    } catch (e) {
      console.warn('[Mapas] Erro ao carregar Economia RD:', e);
    } finally {
      setSpinner(false);
    }
  };

  function aplicarCoresEconomiaRD(data) {
    const mapa = ESTADO.mapa;
    if (!mapa || !ESTADO.geoJSONBase || !data) return;

    const mapPorRD = {};
    let minV = Infinity, maxV = -Infinity;
    (data.itens || []).forEach(it => {
      mapPorRD[normTxt(it.rd)] = it;
      if (it.valor !== null && it.valor !== undefined && isFinite(Number(it.valor))) {
        const v = Number(it.valor);
        if (v < minV) minV = v;
        if (v > maxV) maxV = v;
      }
    });

    (ESTADO.geoJSONBase.features || []).forEach(f => {
      const p = f.properties || {};
      const item = mapPorRD[p.rd_norm];
      const v = (item && item.valor !== null && item.valor !== undefined && isFinite(Number(item.valor))) ? Number(item.valor) : null;
      p.eco_val = v;
      p.eco_val_fmt = formatarValorEcoMapa(v, data.unidade);
    });

    if (!isFinite(minV) || minV === maxV) {
      minV = 0;
      maxV = 1;
    }

    atualizarSourceBase();

    let expr;
    if (data.escala_divergente) {
      const pivot = Number(data.ponto_referencia || 0);
      const lo = Math.min(minV, pivot - 0.01);
      const hi = Math.max(maxV, pivot + 0.01);
      const corLo = data.metrica === 'ql' ? '#64748b' : '#dc2626';
      const corMid = data.metrica === 'ql' ? '#fbf7e8' : '#f1f5f9';
      const corHi = data.metrica === 'ql' ? '#ff5a26' : '#16a34a';
      expr = [
        'case',
        ['==', ['get', 'eco_val'], null],
        '#e2e8f0',
        ['interpolate', ['linear'], ['get', 'eco_val'], lo, corLo, pivot, corMid, hi, corHi]
      ];
    } else {
      const midV = (minV + maxV) / 2;
      expr = [
        'case',
        ['==', ['get', 'eco_val'], null],
        '#e2e8f0',
        ['interpolate', ['linear'], ['get', 'eco_val'], minV, '#fef3c7', midV, '#f59e0b', maxV, '#c2410c']
      ];
    }

    mapa.setPaintProperty('mapas_mun_fill', 'fill-color', expr);
    mapa.setPaintProperty('mapas_mun_fill', 'fill-opacity', ['case', ['boolean', ['get', 'is_rd_match'], true], 0.84, 0.16]);
  }

  // =========================================================================
  // RECORTE BRASIL (27 UFs)
  // =========================================================================
  const PE_LAYERS_IDS = [
    'mapas_mun_fill', 'mapas_mun_line', 'mapas_mun_selected',
    'mapas_regic_lines', 'mapas_regic_points',
    'mapas_terras_indigenas_fill', 'mapas_terras_indigenas_line',
    'mapas_rodovias_line',
    'mapas_mananciais_pulse', 'mapas_mananciais_circle',
    'mapas_biomas_fill', 'mapas_biomas_line',
    'mapas_quilombolas_fill', 'mapas_quilombolas_line',
    'mapas_semiarido_fill', 'mapas_semiarido_line'
  ];

  const UF_LAYERS_IDS = [
    'mapas_ufs_fill', 'mapas_ufs_line', 'mapas_ufs_pe_highlight', 'mapas_ufs_selected'
  ];

  function alternarVisibilidadeCamadasRecorte(recorte) {
    const mapa = ESTADO.mapa;
    if (!mapa) return;

    if (recorte === 'ufs') {
      PE_LAYERS_IDS.forEach(id => {
        if (mapa.getLayer(id)) mapa.setLayoutProperty(id, 'visibility', 'none');
      });
      UF_LAYERS_IDS.forEach(id => {
        if (mapa.getLayer(id)) mapa.setLayoutProperty(id, 'visibility', 'visible');
      });
    } else {
      UF_LAYERS_IDS.forEach(id => {
        if (mapa.getLayer(id)) mapa.setLayoutProperty(id, 'visibility', 'none');
      });
      ['mapas_mun_fill', 'mapas_mun_line', 'mapas_mun_selected'].forEach(id => {
        if (mapa.getLayer(id)) mapa.setLayoutProperty(id, 'visibility', 'visible');
      });
      const regicVis = ESTADO.baseModo.startsWith('regic') ? 'visible' : 'none';
      if (mapa.getLayer('mapas_regic_lines')) mapa.setLayoutProperty('mapas_regic_lines', 'visibility', regicVis);
      if (mapa.getLayer('mapas_regic_points')) mapa.setLayoutProperty('mapas_regic_points', 'visibility', regicVis);

      Object.keys(ESTADO.camadasAtivas).forEach(k => {
        if (ESTADO.camadasAtivas[k]) window.toggleCamadaAbaMapas(k, true);
      });
    }
  }

  window.selecionarRecorteAbaMapas = async function (recorte) {
    ESTADO.recorte = recorte === 'ufs' ? 'ufs' : 'pe';

    const btnPE = document.getElementById('mapas_recorte_pe');
    const btnUFs = document.getElementById('mapas_recorte_ufs');
    const modeSwitchPE = document.getElementById('mapas_mode_switch_pe');
    const sidePE = document.getElementById('mapas_sidebar_recorte_pe');
    const sideUFs = document.getElementById('mapas_sidebar_recorte_ufs');
    const filtroRD = document.getElementById('mapas_filtro_rd');
    const filtroRegiao = document.getElementById('mapas_ufs_filtro_regiao');
    const inputBusca = document.getElementById('mapas_busca_municipio');
    const btnEnq = document.getElementById('mapas_btn_enquadrar');
    const boxSug = document.getElementById('mapas_busca_sugestoes');

    if (btnPE) {
      btnPE.classList.toggle('active', ESTADO.recorte === 'pe');
      btnPE.setAttribute('aria-selected', ESTADO.recorte === 'pe' ? 'true' : 'false');
    }
    if (btnUFs) {
      btnUFs.classList.toggle('active', ESTADO.recorte === 'ufs');
      btnUFs.setAttribute('aria-selected', ESTADO.recorte === 'ufs' ? 'true' : 'false');
    }
    if (modeSwitchPE) modeSwitchPE.classList.toggle('d-none', ESTADO.recorte === 'ufs');
    if (sidePE) sidePE.classList.toggle('d-none', ESTADO.recorte === 'ufs');
    if (sideUFs) sideUFs.classList.toggle('d-none', ESTADO.recorte !== 'ufs');
    if (filtroRD) filtroRD.classList.toggle('d-none', ESTADO.recorte === 'ufs');
    if (filtroRegiao) filtroRegiao.classList.toggle('d-none', ESTADO.recorte !== 'ufs');
    if (inputBusca) {
      inputBusca.value = '';
      inputBusca.placeholder = ESTADO.recorte === 'ufs' ? 'Pesquisar estado (UF)...' : 'Pesquisar município...';
    }
    if (boxSug) boxSug.classList.add('d-none');
    if (btnEnq) btnEnq.textContent = ESTADO.recorte === 'ufs' ? 'BR' : 'PE';

    window.fecharDrawerAbaMapas();

    if (ESTADO.recorte === 'ufs') {
      esconderCamadasExclusivasHabitacao();
      await iniciarRecorteUFs();
      if (ESTADO.recorte !== 'ufs') return;
      alternarVisibilidadeCamadasRecorte('ufs');
      window.enquadrarMapaAbaMapas();
    } else {
      alternarVisibilidadeCamadasRecorte('pe');
      if (ESTADO.modoAba === 'habitacao') inicializarModoHabitacao();
      atualizarLegendaFlutuante();
      window.enquadrarMapaAbaMapas();
    }
  };

  async function carregarGeoJSONUFs() {
    if (ESTADO.geoJSONUFs) return ESTADO.geoJSONUFs;
    const bp = window.basePath || '';
    const urls = [
      `${bp}/api/data/geojson/ufs_brasil.geojson`.replace(/\/+/g, '/'),
      `${bp}/data/geojson/ufs_brasil.geojson`.replace(/\/+/g, '/'),
      `data/geojson/ufs_brasil.geojson`
    ];
    for (const u of urls) {
      try {
        const res = await fetch(u);
        if (res.ok) {
          const fc = await res.json();
          if (fc && Array.isArray(fc.features)) {
            indexarUFs(fc);
            ESTADO.geoJSONUFs = fc;
            return fc;
          }
        }
      } catch (e) {
        console.warn('[Mapas UFs] Falha ao carregar', u, e);
      }
    }
    return null;
  }

  function indexarUFs(fc) {
    const lista = [];
    (fc.features || []).forEach(f => {
      const p = f.properties || {};
      const sg = String(p.sg_uf || p.abbrev_state || p.UF || p.sigla || '').toUpperCase().trim();
      const nome = p.nm_uf || p.name_state || p.nome || sg;
      const regiao = p.nm_regiao || p.name_region || p.regiao || '-';
      const cod = String(p.cod_uf || p.code_state || '').trim();

      p.sg_uf_clean = sg;
      p.nm_uf_clean = nome;
      p.nm_regiao_clean = regiao;
      p.regiao_norm = normTxt(regiao);
      p.is_pe = sg === 'PE';
      p.is_selected = false;
      p.is_regiao_match = true;
      p.uf_val = null;
      p.uf_val_fmt = 'Sem dado';
      p.uf_pos = null;

      lista.push({
        sg_uf: sg,
        nome,
        nomeNorm: normTxt(nome),
        regiao,
        regiaoNorm: normTxt(regiao),
        cod_uf: cod,
        bounds: calcularBoundsFeature(f)
      });
    });
    lista.sort((a, b) => a.nome.localeCompare(b.nome, 'pt-BR'));
    ESTADO.ufsIndex = lista;
  }

  function montarCamadasUFs() {
    const mapa = ESTADO.mapa;
    if (!mapa || !ESTADO.geoJSONUFs) return;

    if (!mapa.getSource('mapas_ufs_src')) {
      mapa.addSource('mapas_ufs_src', {
        type: 'geojson',
        data: ESTADO.geoJSONUFs
      });
    }

    if (!mapa.getLayer('mapas_ufs_fill')) {
      mapa.addLayer({
        id: 'mapas_ufs_fill',
        type: 'fill',
        source: 'mapas_ufs_src',
        paint: {
          'fill-color': '#e2e8f0',
          'fill-opacity': ['case', ['boolean', ['get', 'is_regiao_match'], true], 0.8, 0.15]
        }
      });
    }

    if (!mapa.getLayer('mapas_ufs_line')) {
      mapa.addLayer({
        id: 'mapas_ufs_line',
        type: 'line',
        source: 'mapas_ufs_src',
        paint: {
          'line-color': '#475569',
          'line-width': 0.9,
          'line-opacity': 0.85
        }
      });
    }

    if (!mapa.getLayer('mapas_ufs_pe_highlight')) {
      mapa.addLayer({
        id: 'mapas_ufs_pe_highlight',
        type: 'line',
        source: 'mapas_ufs_src',
        filter: ['==', ['get', 'is_pe'], true],
        paint: {
          'line-color': '#0c2854',
          'line-width': 2.4,
          'line-opacity': 0.95
        }
      });
    }

    if (!mapa.getLayer('mapas_ufs_selected')) {
      mapa.addLayer({
        id: 'mapas_ufs_selected',
        type: 'line',
        source: 'mapas_ufs_src',
        filter: ['==', ['get', 'is_selected'], true],
        paint: {
          'line-color': '#ff5a26',
          'line-width': 3.2,
          'line-opacity': 1
        }
      });
    }

    if (!mapa._mapasUFsEventsBound) {
      mapa._mapasUFsEventsBound = true;

      mapa.on('mousemove', 'mapas_ufs_fill', (e) => {
        if (ESTADO.recorte !== 'ufs' || !e.features || !e.features.length) return;
        mapa.getCanvas().style.cursor = 'pointer';
        const p = e.features[0].properties || {};
        const posTxt = p.uf_pos ? ` &bull; ${p.uf_pos}º/27` : '';
        if (ESTADO.popup) {
          ESTADO.popup.setLngLat(e.lngLat).setHTML(`
            <div style="font-family:inherit;font-size:11px;padding:3px 6px;min-width:115px;">
              <div style="font-weight:800;color:#0f172a;">${esc(p.nm_uf_clean)} (${esc(p.sg_uf_clean)})</div>
              <div style="font-weight:800;color:${p.uf_val !== null ? '#ff5a26' : '#64748b'};font-size:12px;">${esc(p.uf_val_fmt || 'Sem dado')}</div>
              <div style="font-size:10px;color:#64748b;">${esc(p.nm_regiao_clean || '')}${posTxt}</div>
            </div>
          `).addTo(mapa);
        }
      });

      mapa.on('mouseleave', 'mapas_ufs_fill', () => {
        if (ESTADO.recorte !== 'ufs') return;
        mapa.getCanvas().style.cursor = '';
        if (ESTADO.popup) ESTADO.popup.remove();
      });

      mapa.on('click', 'mapas_ufs_fill', (e) => {
        if (ESTADO.recorte !== 'ufs' || !e.features || !e.features.length) return;
        const p = e.features[0].properties || {};
        if (p.sg_uf_clean) selecionarUFNoMapa(p.sg_uf_clean, false);
      });
    }
  }

  async function carregarFiltrosEMetadadosUFs() {
    if (ESTADO.ufsFiltros) return ESTADO.ufsFiltros;
    const bp = window.basePath || '';
    try {
      const [resF, resM] = await Promise.all([
        window.fetchSeguro(`${bp}/api/ufs/filtros`.replace(/\/+/g, '/')),
        window.fetchSeguro(`${bp}/api/ufs/metadados`.replace(/\/+/g, '/'))
      ]);
      if (resF && resF.ok) ESTADO.ufsFiltros = await resF.json();
      if (resM && resM.ok) ESTADO.ufsMetadados = await resM.json();
    } catch (e) {
      console.warn('[Mapas UFs] Erro ao carregar filtros/metadados UFs:', e);
    }
    return ESTADO.ufsFiltros;
  }

  function popularSelectsUFs() {
    const filtros = ESTADO.ufsFiltros;
    if (!filtros) return;
    const inds = filtros.indicadores || [];
    const anos = filtros.anos || [];

    const gruposSet = new Set();
    inds.forEach(i => {
      if (i.grupo && i.grupo !== '-') gruposSet.add(i.grupo);
    });
    const grupos = Array.from(gruposSet);

    const selGrupo = document.getElementById('mapas_ufs_grupo');
    if (selGrupo && selGrupo.options.length === 0) {
      selGrupo.innerHTML = grupos.map(g => `<option value="${esc(g)}">${esc(g)}</option>`).join('');
    }

    const selAno = document.getElementById('mapas_ufs_ano');
    if (selAno && selAno.options.length === 0) {
      selAno.innerHTML = '<option value="">Mais recente</option>' +
        anos.map(a => `<option value="${esc(a)}">${esc(a)}</option>`).join('');
    }

    if (grupos.length > 0 && selGrupo) {
      window.mapasUFsMudarGrupo(selGrupo.value || grupos[0]);
    }
  }

  window.mapasUFsMudarGrupo = function (grupo) {
    const filtros = ESTADO.ufsFiltros;
    const selInd = document.getElementById('mapas_ufs_indicador');
    if (!filtros || !selInd) return;

    const lista = (filtros.indicadores || []).filter(i => i.grupo === grupo);
    selInd.innerHTML = lista.map(i => `<option value="${esc(i.sigla_indicador)}">${esc(i.nm_indicador || i.sigla_indicador)}</option>`).join('');
    if (lista.length > 0) {
      selInd.value = lista[0].sigla_indicador;
      window.mapasUFsCarregarIndicador();
    }
  };

  function obterPolaridadeUF(sigla) {
    const meta = ESTADO.ufsMetadados;
    let pol = '';
    if (Array.isArray(meta)) {
      const m = meta.find(x => String(x.sigla_indicador || '').toLowerCase() === String(sigla).toLowerCase());
      pol = m?.polaridade || m?.direcao || '';
    } else if (meta && typeof meta === 'object') {
      const m = meta[sigla] || meta[String(sigla).toLowerCase()];
      pol = m?.polaridade || m?.direcao || '';
    }
    const pLow = String(pol).toLowerCase();
    if (pLow.includes('neg') || pLow.includes('menor')) return 'negativa';
    return 'positiva';
  }

  function formatarValorUF(val, tipo) {
    if (val === null || val === undefined || isNaN(Number(val))) return 'Sem dado';
    const v = Number(val);
    const t = String(tipo || '').toLowerCase();
    if (t.includes('percent') || t.includes('taxa_%') || t === '%') {
      return v.toLocaleString('pt-BR', { minimumFractionDigits: 1, maximumFractionDigits: 2 }) + '%';
    }
    if (t.includes('moeda') || t.includes('r$')) {
      if (Math.abs(v) >= 1e9) return 'R$ ' + (v / 1e9).toLocaleString('pt-BR', { maximumFractionDigits: 2 }) + ' Bi';
      if (Math.abs(v) >= 1e6) return 'R$ ' + (v / 1e6).toLocaleString('pt-BR', { maximumFractionDigits: 2 }) + ' Mi';
      return 'R$ ' + v.toLocaleString('pt-BR', { maximumFractionDigits: 2 });
    }
    return v.toLocaleString('pt-BR', { maximumFractionDigits: 2 });
  }

  window.mapasUFsCarregarIndicador = async function () {
    const selInd = document.getElementById('mapas_ufs_indicador');
    const selAno = document.getElementById('mapas_ufs_ano');
    const sigla = selInd ? selInd.value : '';
    const ano = selAno ? selAno.value : '';
    if (!sigla) return;

    setSpinner(true);
    try {
      const bp = window.basePath || '';
      let url = `${bp}/api/ufs/ranking?sigla_indicador=${encodeURIComponent(sigla)}`.replace(/\/+/g, '/');
      if (ano) url += `&ano=${encodeURIComponent(ano)}`;

      const res = await window.fetchSeguro(url);
      if (res && res.ok) {
        const data = await res.json();
        ESTADO.ufsRankingAtual = data;
        aplicarCoresMapaUFs(data);
        atualizarLegendaUFs(data);
        atualizarMetaBoxUFs(data);
      }
    } catch (e) {
      console.warn('[Mapas UFs] Erro ao consultar ranking UFs:', e);
    } finally {
      setSpinner(false);
    }
  };

  function aplicarCoresMapaUFs(data) {
    if (!data) return;
    const mapa = ESTADO.mapa;

    const ranking = data.ranking || [];
    const byUF = {};
    let minV = Infinity, maxV = -Infinity;
    let tipoInd = '';
    let nmInd = data.sigla_indicador;

    ranking.forEach(r => {
      const sg = String(r.sg_uf || '').toUpperCase().trim();
      byUF[sg] = r;
      if (r.tipo) tipoInd = r.tipo;
      if (r.nm_indicador) nmInd = r.nm_indicador;
      if (r.valor !== null && r.valor !== undefined && !isNaN(Number(r.valor))) {
        const v = Number(r.valor);
        if (v < minV) minV = v;
        if (v > maxV) maxV = v;
      }
    });

    if (!isFinite(minV) || minV === maxV) {
      minV = 0;
      maxV = 1;
    }
    const midV = (minV + maxV) / 2;
    const neg = obterPolaridadeUF(data.sigla_indicador) === 'negativa';

    data._minV = minV;
    data._maxV = maxV;
    data._tipo = tipoInd;
    data._nmInd = nmInd;
    data._neg = neg;

    if (!mapa || !ESTADO.geoJSONUFs) return;

    (ESTADO.geoJSONUFs.features || []).forEach(f => {
      const p = f.properties || {};
      const r = byUF[p.sg_uf_clean];
      if (r && r.valor !== null && r.valor !== undefined && !isNaN(Number(r.valor))) {
        p.uf_val = Number(r.valor);
        p.uf_val_fmt = formatarValorUF(r.valor, r.tipo || tipoInd);
        p.uf_pos = r.posicao || null;
      } else {
        p.uf_val = null;
        p.uf_val_fmt = 'Sem dado';
        p.uf_pos = null;
      }
    });

    const src = mapa.getSource('mapas_ufs_src');
    if (src) src.setData(ESTADO.geoJSONUFs);

    mapa.setPaintProperty('mapas_ufs_fill', 'fill-color', [
      'case',
      ['==', ['get', 'uf_val'], null],
      '#e2e8f0',
      [
        'interpolate',
        ['linear'],
        ['get', 'uf_val'],
        minV, neg ? '#16a34a' : '#fef3c7',
        midV, '#f59e0b',
        maxV, neg ? '#dc2626' : '#c2410c'
      ]
    ]);
  }

  function atualizarMetaBoxUFs(data) {
    const box = document.getElementById('mapas_ufs_meta_box');
    if (!box || !data) return;
    const polTxt = data._neg ? 'Menor é melhor' : 'Maior é melhor';
    const bNE = (data.benchmarks || []).find(b => b.sg_regiao === 'NE');
    const bBR = (data.benchmarks || []).find(b => b.sg_regiao === 'BR');
    const neStr = bNE && bNE.valor != null ? formatarValorUF(bNE.valor, data._tipo) : '-';
    const brStr = bBR && bBR.valor != null ? formatarValorUF(bBR.valor, data._tipo) : '-';

    box.innerHTML = `
      <strong>${esc(data._nmInd || data.sigla_indicador)}</strong><br/>
      Ano: ${esc(data.ano || '-')} &bull; ${polTxt}<br/>
      <span class="text-[#fdba74]">NE: ${esc(neStr)}</span> &bull; <span>BR: ${esc(brStr)}</span>
    `;
  }

  function atualizarLegendaUFs(data) {
    const titulo = document.getElementById('mapas_legenda_titulo');
    const badge = document.getElementById('mapas_legenda_badge');
    const cont = document.getElementById('mapas_legenda_conteudo');
    const btnRank = document.getElementById('mapas_btn_ranking');
    if (btnRank) btnRank.classList.remove('d-none');
    const rp = document.getElementById('mapas_ranking_panel');
    if (rp && !rp.classList.contains('d-none')) renderizarRankingPanelMapas();
    if (!cont || !data) return;

    if (titulo) titulo.textContent = data._nmInd || data.sigla_indicador || 'Brasil (UFs)';
    if (badge) badge.textContent = `Ano ${data.ano || '-'}`;

    const minStr = formatarValorUF(data._minV, data._tipo);
    const maxStr = formatarValorUF(data._maxV, data._tipo);
    const grad = data._neg
      ? 'linear-gradient(90deg, #16a34a 0%, #f59e0b 50%, #dc2626 100%)'
      : 'linear-gradient(90deg, #fef3c7 0%, #f59e0b 50%, #c2410c 100%)';

    cont.innerHTML = `
      <div class="mb-2">
        <div style="height: 10px; border-radius: 999px; background: ${grad}; border: 1px solid #cbd5e1;"></div>
        <div class="d-flex justify-content-between text-[10px] font-bold text-slate-600 mt-1">
          <span>Mín: ${esc(minStr)}</span>
          <span>Máx: ${esc(maxStr)}</span>
        </div>
      </div>
      <div class="d-flex align-items-center justify-content-between gap-2 text-[10px] text-slate-500">
        <span class="d-inline-flex align-items-center gap-1">
          <span class="inline-block w-2.5 h-2.5 rounded" style="background:#e2e8f0; border:1px solid #94a3b8;"></span>
          Sem dado
        </span>
        <span class="d-inline-flex align-items-center gap-1">
          <span class="inline-block w-3 h-0.5" style="background:#0c2854;"></span>
          Destaque PE
        </span>
      </div>
    `;
  }

  function selecionarUFNoMapa(sgUf, darZoom) {
    const sgNorm = normTxt(sgUf);
    ESTADO.ufSelecionada = sgNorm;

    if (ESTADO.geoJSONUFs && Array.isArray(ESTADO.geoJSONUFs.features)) {
      ESTADO.geoJSONUFs.features.forEach(f => {
        const p = f.properties || {};
        p.is_selected = normTxt(p.sg_uf_clean) === sgNorm;
      });
      const src = ESTADO.mapa?.getSource('mapas_ufs_src');
      if (src) src.setData(ESTADO.geoJSONUFs);
    }

    const info = ESTADO.ufsIndex.find(u => normTxt(u.sg_uf) === sgNorm);
    if (info && darZoom && info.bounds && ESTADO.mapa) {
      ESTADO.mapa.fitBounds(info.bounds, { padding: 60, maxZoom: 6.5 });
    }
    abrirDrawerUF(info || { sg_uf: sgNorm, nome: sgNorm, regiao: '-' });
  }

  function abrirDrawerUF(info) {
    const drawer = document.getElementById('mapas_drawer_detalhe');
    if (!drawer || !info) return;

    const imgBand = document.getElementById('mapas_drawer_bandeira');
    if (imgBand) {
      imgBand.src = `images/bandeiras/${info.sg_uf}.png`;
      imgBand.alt = `Bandeira ${info.nome}`;
      imgBand.classList.remove('d-none');
    }

    const perfilPE = document.getElementById('mapas_drawer_perfil_pe');
    if (perfilPE) perfilPE.classList.add('d-none');

    document.getElementById('mapas_drawer_rd').textContent = `Região ${info.regiao || '-'}`;
    document.getElementById('mapas_drawer_nome').textContent = `${info.nome} (${info.sg_uf})`;
    document.getElementById('mapas_drawer_ibge').textContent = info.cod_uf ? `Cód. UF: ${info.cod_uf}` : 'Unidade da Federação';

    const cardInd = document.getElementById('mapas_drawer_indicador_card');
    const benchUF = document.getElementById('mapas_drawer_benchmarks_uf');
    const data = ESTADO.ufsRankingAtual;

    if (cardInd && data) {
      const feat = (ESTADO.geoJSONUFs?.features || []).find(f => normTxt(f.properties?.sg_uf_clean) === normTxt(info.sg_uf));
      const p = feat ? feat.properties : {};
      document.getElementById('mapas_drawer_ind_nome').textContent = data._nmInd || data.sigla_indicador || 'Indicador';
      document.getElementById('mapas_drawer_ind_valor').textContent = p.uf_val_fmt || 'Sem dado';
      document.getElementById('mapas_drawer_ind_rank_pe').textContent = p.uf_pos ? `Ranking BR: ${p.uf_pos}º / 27` : 'Ranking BR: -';
      document.getElementById('mapas_drawer_ind_rank_rd').textContent = `Ano: ${data.ano || '-'}`;
      cardInd.classList.remove('d-none');
    }

    if (benchUF && data) {
      const bNE = (data.benchmarks || []).find(b => b.sg_regiao === 'NE');
      const bBR = (data.benchmarks || []).find(b => b.sg_regiao === 'BR');
      document.getElementById('mapas_drawer_uf_ne').textContent = bNE && bNE.valor != null ? formatarValorUF(bNE.valor, data._tipo) : '-';
      document.getElementById('mapas_drawer_uf_br').textContent = bBR && bBR.valor != null ? formatarValorUF(bBR.valor, data._tipo) : '-';
      benchUF.classList.remove('d-none');
    }

    const btnFicha = document.getElementById('mapas_drawer_btn_ficha');
    if (btnFicha) {
      const spanTxt = btnFicha.querySelector('span');
      if (spanTxt) spanTxt.textContent = 'Abrir Benchmarking da UF';
      btnFicha.onclick = () => {
        window.mudarAbaAurora('UFs', null);
        setTimeout(() => {
          const sel = document.getElementById('ufs_f_uf');
          if (sel) {
            sel.value = info.sg_uf;
            sel.dispatchEvent(new Event('change'));
          }
        }, 250);
      };
    }

    drawer.classList.remove('d-none');
  }

  window.filtrarRegiaoUFsAbaMapas = function (regiao) {
    ESTADO.ufsRegiaoFiltro = regiao || '';
    const regNorm = normTxt(regiao);
    let minX = Infinity, minY = Infinity, maxX = -Infinity, maxY = -Infinity;

    if (ESTADO.geoJSONUFs && Array.isArray(ESTADO.geoJSONUFs.features)) {
      ESTADO.geoJSONUFs.features.forEach(f => {
        const p = f.properties || {};
        const match = !regNorm || p.regiao_norm === regNorm;
        p.is_regiao_match = match;
        if (match && regNorm) {
          const b = calcularBoundsFeature(f);
          if (b) {
            minX = Math.min(minX, b[0][0]);
            minY = Math.min(minY, b[0][1]);
            maxX = Math.max(maxX, b[1][0]);
            maxY = Math.max(maxY, b[1][1]);
          }
        }
      });
      const src = ESTADO.mapa?.getSource('mapas_ufs_src');
      if (src) src.setData(ESTADO.geoJSONUFs);
    }

    if (ESTADO.mapa) {
      if (regNorm && isFinite(minX)) {
        ESTADO.mapa.fitBounds([[minX, minY], [maxX, maxY]], { padding: 42 });
      } else {
        window.enquadrarMapaAbaMapas();
      }
    }
  };

  async function iniciarRecorteUFs() {
    setSpinner(true);
    const fc = await carregarGeoJSONUFs();
    if (fc) {
      montarCamadasUFs();
    } else {
      const box = document.getElementById('mapas_ufs_meta_box');
      if (box) {
        box.innerHTML = `<span class="text-amber-300 font-bold"><svg class="aurora-icon me-1" aria-hidden="true"><use href="#icon-status-alerta-atencao"></use></svg>Malha das UFs não encontrada.</span><br/>Verifique se <code>ufs_brasil.geojson</code> está acessível em <code>data/geojson/</code> (ou defina <code>AURORA_DATA_DIR</code>).`;
      }
    }
    if (!ESTADO.ufsIniciado) {
      ESTADO.ufsIniciado = true;
      await carregarFiltrosEMetadadosUFs();
      popularSelectsUFs();
    } else if (ESTADO.ufsRankingAtual) {
      if (fc) aplicarCoresMapaUFs(ESTADO.ufsRankingAtual);
      atualizarLegendaUFs(ESTADO.ufsRankingAtual);
    }
    setSpinner(false);
  }

  // =========================================================================
  // MODO PERNAMBUCO EM REDE (6 LENTES MUTUAMENTE EXCLUSIVAS)
  // =========================================================================
  async function garantirDadosRedesMapa() {
    if (!window.AuroraRedes) return null;
    if (!ESTADO.redesMunicipios) {
      ESTADO.redesMunicipios = await window.AuroraRedes.carregarMunicipiosRedes();
      ESTADO.redesCores = window.AuroraRedes.construirCoresRedes(ESTADO.redesMunicipios, 'rede_imediata');

      // Enriquecer com métricas de centralidade REGIC (CGT e intermediação)
      try {
        const bp = window.basePath || '';
        let resBase = await window.fetchSeguro(`${bp}/api/regioes/regic-base`.replace(/\/+/g, '/'));
        if (!resBase || !resBase.ok) resBase = await window.fetchSeguro(`${bp}/regioes/regic-base`.replace(/\/+/g, '/'));
        if (resBase && resBase.ok) {
          const jBase = await resBase.json();
          (jBase?.regic_rd || []).forEach(r => {
            const ib = String(r.ibge6_clean || r.ibge6 || '').slice(0, 6);
            const m = window.AuroraRedes.getMunicipioCache(ib);
            if (m) {
              ['cgt', 'indice_centralidade_interm_tempo', 'indice_centralidade_interm_dist'].forEach(k => {
                const raw = r[k];
                if (raw !== undefined && raw !== null && raw !== '' && raw !== '-') {
                  const num = parseFloat(String(raw).replace(',', '.'));
                  if (!isNaN(num)) m[k] = num;
                }
              });
            }
          });
        }
      } catch (e) {
        console.warn('[Mapas] Aviso ao enriquecer CGT/centralidade:', e);
      }

      if (ESTADO.geoJSONBase && Array.isArray(ESTADO.geoJSONBase.features)) {
        ESTADO.geoJSONBase.features.forEach(f => {
          const p = f.properties || {};
          const m = window.AuroraRedes.getMunicipioCache(p.ibge6_clean);
          if (m) {
            p.rede_imediata = m.rede_imediata || '-';
            p.rede_regional = m.rede_regional || '-';
            p.hierarquia_2018 = m.hierarquia_2018 || '-';
          }
        });
        atualizarSourceBase();
      }
    }
    return ESTADO.redesMunicipios;
  }

  async function preencherDrawerRedesPE(ibge6) {
    const box = document.getElementById('mapas_drawer_redes_pe');
    if (!box || !window.AuroraRedes) return;
    await garantirDadosRedesMapa();
    const m = window.AuroraRedes.getMunicipioCache(ibge6);
    if (!m) {
      box.classList.add('d-none');
      return;
    }
    const fmt = window.AuroraRedes.fmtNum;
    const badgeIsol = document.getElementById('mapas_drawer_redes_isolado');
    if (badgeIsol) badgeIsol.classList.toggle('d-none', !m.isolado_60km);
    const badgeByp = document.getElementById('mapas_drawer_redes_bypass');
    if (badgeByp) badgeByp.classList.toggle('d-none', Number(m.bypass_centro_3_mais || 0) !== 1);
    const badgeMud = document.getElementById('mapas_drawer_redes_mudou');
    const mudou11 = m.rede_2011 && m.rede_imediata && m.rede_2011 !== m.rede_imediata;
    if (badgeMud) badgeMud.classList.toggle('d-none', !mudou11);

    document.getElementById('mapas_drawer_redes_imediata').textContent = m.rede_imediata || '-';
    document.getElementById('mapas_drawer_redes_dist').textContent = m.noronha ? 'Não se aplica' : (m.dist_centro_3_mais_km != null ? `${fmt(m.dist_centro_3_mais_km, 1)} km` : 'Sem dado');
    document.getElementById('mapas_drawer_redes_leitos').textContent = m.leitos_sus_por_mil != null ? fmt(m.leitos_sus_por_mil, 2) : 'Sem dado';
    const tempoSusEl = document.getElementById('mapas_drawer_redes_temposus');
    if (tempoSusEl) {
      tempoSusEl.textContent = m.noronha
        ? 'Não se aplica'
        : (m.saude_m_tempo_med_min != null ? `${fmt(m.saude_m_tempo_med_min, 0)} / ${fmt(m.saude_a_tempo_med_min, 0)} min` : 'Sem dado');
    }
    document.getElementById('mapas_drawer_redes_icsap').textContent = m.pct_icsap != null ? `${fmt(m.pct_icsap, 1)}% (${fmt(m.taxa_icsap_10k, 1)})` : 'Sem dado';
    document.getElementById('mapas_drawer_redes_sup').textContent = m.mat_pres_por_10k_hab != null ? fmt(m.mat_pres_por_10k_hab, 1) : 'Sem dado';
    document.getElementById('mapas_drawer_redes_ibc').textContent = m.ibc_anatel != null ? fmt(m.ibc_anatel, 1) : 'Sem dado';
    box.classList.remove('d-none');
  }

  async function aplicarCoresParticaoRedes(campo = 'rede_imediata') {
    await garantirDadosRedesMapa();
    const mapa = ESTADO.mapa;
    if (!mapa || !mapa.getLayer('mapas_mun_fill')) return;
    if (ESTADO.geoJSONBase && Array.isArray(ESTADO.geoJSONBase.features)) {
      ESTADO.geoJSONBase.features.forEach(f => {
        const p = f.properties || {};
        const m = window.AuroraRedes.getMunicipioCache(p.ibge6_clean);
        if (m && m[campo] !== undefined && m[campo] !== null) {
          p[campo] = m[campo];
        }
      });
      atualizarSourceBase();
    }
    const cores = window.AuroraRedes.construirCoresRedes(ESTADO.redesMunicipios, campo);
    ESTADO.redesCores = cores;
    const keys = Object.keys(cores);
    if (!keys.length) {
      mapa.setPaintProperty('mapas_mun_fill', 'fill-color', '#cbd5e1');
      return;
    }
    const expr = ['match', ['get', campo]];
    keys.forEach(r => {
      expr.push(r, cores[r]);
    });
    expr.push('#cbd5e1');
    mapa.setPaintProperty('mapas_mun_fill', 'fill-color', expr);
    mapa.setPaintProperty('mapas_mun_fill', 'fill-opacity', ['case', ['boolean', ['get', 'is_rd_match'], true], 0.72, 0.14]);
  }

  function atualizarCaixaDidaticaRedes() {
    const box = document.getElementById('mapas_redes_meta_box');
    if (!box || !window.AuroraRedes) return;
    const lente = ESTADO.redesLente || 'redes';
    if (lente === 'fluxos') {
      const desc = {
        regic: 'Ligações reais Origem-Destino do estudo REGIC/IBGE (Peso Geral, Saúde Alta/Baixa-Média Complexidade, Ensino Superior, Comércio, Cultura e Transportes).',
        sih: 'Deslocamentos reais de pacientes do SUS (SIH 2025) entre município de residência e hospital de internação.',
        tematica: 'Vínculos de destino para 8 temas específicos (REGIC), destacando desvios da rede geral.',
        cnpj: 'Relações reais de comando corporativo entre CNPJs Matriz (0001) e suas Filiais.',
        gestao: 'Ligações de Gestão Empresarial e Gestão Pública em 9 órgãos federais e estaduais (IBGE 2024).'
      };
      const t = ESTADO.redesFluxoTipo || 'regic';
      const qtd = Array.isArray(ESTADO.redesFluxosAtual) ? ESTADO.redesFluxosAtual.length : 0;
      const avisoVazio = qtd === 0 ? `<div class="mt-1 text-amber-300 font-bold">Nenhum arco encontrado para o filtro atual. Tente reduzir o volume mínimo ou limpar o filtro regional.</div>` : '';
      box.innerHTML = `<strong>O que mostra:</strong> ${esc(desc[t] || '')}<br/><span class="text-slate-300">Clique em qualquer município e marque "Isolar arcos" para ver apenas suas entradas e saídas.</span>${avisoVazio}`;
      return;
    }
    const campo = ESTADO.redesCoropleticoCampo || 'rede_imediata';
    const def = window.AuroraRedes.INDICADORES_REDES_DEF[campo] || {};
    box.innerHTML = `<strong>O que mede:</strong> ${esc(def.o_que_mede || '')}<br/><strong class="text-[#fdba74]">Como ler:</strong> ${esc(def.como_ler || '')}`;
  }

  async function aplicarCoresRedesMapa() {
    await garantirDadosRedesMapa();
    const mapa = ESTADO.mapa;
    if (!mapa || !mapa.getLayer('mapas_mun_fill') || !ESTADO.geoJSONBase) return;

    if (ESTADO.redesLente === 'fluxos') {
      mapa.setPaintProperty('mapas_mun_fill', 'fill-color', '#e2e8f0');
      mapa.setPaintProperty('mapas_mun_fill', 'fill-opacity', ['case', ['boolean', ['get', 'is_rd_match'], true], 0.45, 0.12]);
      return;
    }

    const campo = ESTADO.redesCoropleticoCampo || 'rede_imediata';
    const def = (window.AuroraRedes && window.AuroraRedes.INDICADORES_REDES_DEF[campo]) || {};

    if (def.tipo === 'categorico') {
      await aplicarCoresParticaoRedes(campo);
      return;
    }

    if (campo === 'mudanca_2011_2018') {
      ESTADO.geoJSONBase.features.forEach(f => {
        const p = f.properties || {};
        const m = window.AuroraRedes.getMunicipioCache(p.ibge6_clean);
        p.redes_mudou_cat = (m && m.rede_2011 && m.rede_imediata && m.rede_2011 !== m.rede_imediata) ? 'mudou' : 'manteve';
      });
      atualizarSourceBase();
      mapa.setPaintProperty('mapas_mun_fill', 'fill-color', [
        'match', ['get', 'redes_mudou_cat'],
        'mudou', '#ff5a26',
        'manteve', '#60a5fa',
        '#e2e8f0'
      ]);
      mapa.setPaintProperty('mapas_mun_fill', 'fill-opacity', ['case', ['boolean', ['get', 'is_rd_match'], true], 0.78, 0.16]);
      return;
    }

    if (campo === 'bypass_centro_3_mais') {
      ESTADO.geoJSONBase.features.forEach(f => {
        const p = f.properties || {};
        const m = window.AuroraRedes.getMunicipioCache(p.ibge6_clean);
        const dist = m && m.dist_centro_3_mais_km != null ? Number(m.dist_centro_3_mais_km) : null;
        if (m && m.noronha) p.redes_byp_cat = 'na';
        else if (dist === 0) p.redes_byp_cat = 'polo';
        else if (m && Number(m.bypass_centro_3_mais || 0) === 1) p.redes_byp_cat = 'bypass';
        else p.redes_byp_cat = 'proximo';
      });
      atualizarSourceBase();
      mapa.setPaintProperty('mapas_mun_fill', 'fill-color', [
        'match', ['get', 'redes_byp_cat'],
        'bypass', '#f59e0b',
        'proximo', '#93c5fd',
        'polo', '#fbf7e8',
        '#e2e8f0'
      ]);
      mapa.setPaintProperty('mapas_mun_fill', 'fill-opacity', ['case', ['boolean', ['get', 'is_rd_match'], true], 0.8, 0.16]);
      return;
    }

    if (campo === 'isolado_60km') {
      const limiar = Number(document.getElementById('mapas_redes_limiar_km')?.value || 60);
      ESTADO.geoJSONBase.features.forEach(f => {
        const p = f.properties || {};
        const m = window.AuroraRedes.getMunicipioCache(p.ibge6_clean);
        const dist = m && m.dist_centro_3_mais_km != null ? Number(m.dist_centro_3_mais_km) : null;
        if (m && m.noronha) p.redes_iso_cat = 'na';
        else if (dist === 0) p.redes_iso_cat = 'polo';
        else if (dist !== null && dist > limiar) p.redes_iso_cat = 'isolado';
        else if (dist !== null) p.redes_iso_cat = 'integrado';
        else p.redes_iso_cat = 'na';
      });
      atualizarSourceBase();
      mapa.setPaintProperty('mapas_mun_fill', 'fill-color', [
        'match', ['get', 'redes_iso_cat'],
        'isolado', '#ff5a26',
        'integrado', '#93c5fd',
        'polo', '#fbf7e8',
        '#e2e8f0'
      ]);
      mapa.setPaintProperty('mapas_mun_fill', 'fill-opacity', ['case', ['boolean', ['get', 'is_rd_match'], true], 0.8, 0.16]);
      return;
    }

    const vals = [];
    ESTADO.geoJSONBase.features.forEach(f => {
      const p = f.properties || {};
      const m = window.AuroraRedes.getMunicipioCache(p.ibge6_clean);
      const v = m ? m[campo] : null;
      p.redes_val = (v !== null && v !== undefined && isFinite(Number(v))) ? Number(v) : null;
      if (p.redes_val !== null) vals.push(p.redes_val);
    });
    atualizarSourceBase();

    const minV = vals.length ? Math.min(...vals) : 0;
    const maxV = vals.length ? Math.max(...vals) : 1;
    ESTADO.redesMinMax = { min: minV, max: maxV };
    const span = maxV > minV ? (maxV - minV) : 1;
    const cLow = def.neg ? '#16a34a' : '#fef3c7';
    const cMid = def.neg ? '#f59e0b' : '#f97316';
    const cHigh = def.neg ? '#dc2626' : '#0c2854';

    mapa.setPaintProperty('mapas_mun_fill', 'fill-color', [
      'case',
      ['==', ['get', 'redes_val'], null], '#e2e8f0',
      ['interpolate', ['linear'], ['get', 'redes_val'],
        minV, cLow,
        minV + span * 0.5, cMid,
        maxV, cHigh
      ]
    ]);
    mapa.setPaintProperty('mapas_mun_fill', 'fill-opacity', ['case', ['boolean', ['get', 'is_rd_match'], true], 0.78, 0.18]);
  }

  const SUBTIPOS_FLUXO_REDES = {
    regic: [
      { value: 'peso_geral', label: 'Ligação Geral (REGIC Total)' },
      { value: 'peso_saude_alta', label: 'Saúde — Alta Complexidade (REGIC)' },
      { value: 'peso_saude_baixa_media', label: 'Saúde — Baixa e Média Complex. (REGIC)' },
      { value: 'peso_ensino_superior', label: 'Ensino Superior (REGIC)' },
      { value: 'peso_vestuario_calcados', label: 'Vestuário e Calçados (REGIC)' },
      { value: 'peso_moveis_eletro', label: 'Móveis e Eletrodomésticos (REGIC)' },
      { value: 'peso_transporte_publico', label: 'Transporte Público (REGIC)' },
      { value: 'peso_aeroportos', label: 'Aeroportos (REGIC)' },
      { value: 'peso_ativ_culturais', label: 'Atividades Culturais (REGIC)' },
      { value: 'peso_ativ_esportivas', label: 'Atividades Esportivas (REGIC)' },
      { value: 'peso_jornais', label: 'Jornais e Periódicos (REGIC)' }
    ],
    sih: [
      { value: 'alta', label: 'Alta Complexidade (SIH)' },
      { value: 'media', label: 'Média Complexidade (SIH)' },
      { value: 'parto', label: 'Partos SUS' },
      { value: 'parto_ar', label: 'Partos de Alto Risco' },
      { value: 'todos', label: 'Todas as Internações' }
    ],
    tematica: [
      { value: 'saude_alta', label: 'Saúde — Alta Complexidade' },
      { value: 'saude_bm', label: 'Saúde — Básica e Média' },
      { value: 'comercio', label: 'Comércio' },
      { value: 'ensino', label: 'Ensino Superior' },
      { value: 'cultura', label: 'Cultura e Esporte' },
      { value: 'aeroporto', label: 'Aeroporto' },
      { value: 'transporte', label: 'Transporte Público' },
      { value: 'jornais', label: 'Jornais' }
    ],
    cnpj: [
      { value: 'todos', label: 'Todas as relações Matriz → Filial' }
    ],
    gestao: [
      { value: 'gestao_empresarial', label: 'Gestão Empresarial (IBGE 2024)' },
      { value: 'gestao_publica', label: 'Gestão Pública (9 órgãos)' },
      { value: 'todos', label: 'Todos os fluxos de Gestão' }
    ]
  };

  function popularSubtiposFluxoRedes(tipo) {
    const wrap = document.getElementById('mapas_redes_wrap_subtipo');
    const sel = document.getElementById('mapas_redes_fluxo_subtipo');
    if (!sel) return;
    const opts = SUBTIPOS_FLUXO_REDES[tipo] || [];
    if (wrap) wrap.classList.toggle('d-none', opts.length === 0);
    sel.innerHTML = opts.map(o => `<option value="${esc(o.value)}">${esc(o.label)}</option>`).join('');
  }

  function popularIndicadoresPorLente(lente) {
    const sel = document.getElementById('mapas_redes_coropletico');
    if (!sel || !window.AuroraRedes) return;
    const defs = window.AuroraRedes.INDICADORES_REDES_DEF;
    const keys = Object.keys(defs).filter(k => defs[k].lente === lente);
    sel.innerHTML = keys.map(k => `<option value="${esc(k)}">${esc(defs[k].label)}</option>`).join('');
    if (keys.length > 0) {
      ESTADO.redesCoropleticoCampo = keys[0];
      sel.value = keys[0];
    }
  }

  function esconderCamadasExclusivasHabitacao() {
    ESTADO.habRequisicao++;
    if (ESTADO.mapa && window.AuroraHabitacaoH3) {
      if (ESTADO.mapa._habH3Config?.visivel) ESTADO.popup?.remove();
      window.AuroraHabitacaoH3.atualizarCamadasMapLibre(ESTADO.mapa, null, { visivel: false });
    }
  }

  async function inicializarModoHabitacao() {
    await window.mapasHabAtualizar();
  }

  window.mapasHabFocarMunicipio = function (ibge7, nomeMun) {
    if (!ESTADO.mapa) return;
    const ibge6Alvo = ibge7 ? String(ibge7).substring(0, 6) : '';
    const nomeAlvo = normTxt(nomeMun);
    const mun = (ESTADO.municipiosIndex || []).find((m) =>
      (ibge6Alvo && m.ibge6 === ibge6Alvo) || (nomeAlvo && m.nomeNorm === nomeAlvo)
    );
    if (mun && mun.bounds) {
      if (window.matchMedia('(max-width: 991.98px)').matches &&
          !document.getElementById('mapas_sidebar_body')?.classList.contains('collapsed-mobile')) {
        window.toggleSidebarMapasMobile();
      }
      window.AuroraHabitacaoH3.focarMunicipio(ESTADO.mapa, mun.bounds);
    }
  };

  window.mapasHabAtualizar = async function () {
    const mapa = ESTADO.mapa;
    const h3 = window.AuroraHabitacaoH3;
    if (!mapa || !h3 || ESTADO.modoAba !== 'habitacao' || ESTADO.recorte !== 'pe') return;
    if (!mapa.getLayer('mapas_mun_fill')) return; // O evento load retomará a seleção.
    const requisicao = ++ESTADO.habRequisicao;
    const atual = () => ESTADO.mapa === mapa && ESTADO.habRequisicao === requisicao &&
      ESTADO.recorte === 'pe' && ESTADO.modoAba === 'habitacao';
    const cenEl = document.getElementById('mapas_hab_cenario');
    const recEl = document.getElementById('mapas_hab_recorte');
    const lacEl = document.getElementById('mapas_hab_lacunas');
    const ptsEl = document.getElementById('mapas_hab_pontos');

    ESTADO.habCenario = cenEl ? cenEl.value : 'ativo';
    ESTADO.habRecorte = recEl ? recEl.value : 'PE';
    ESTADO.habApenasLacunasQ1 = lacEl ? lacEl.checked : false;
    ESTADO.habMostrarPontos = ptsEl ? ptsEl.checked : true;

    aplicarEstiloBaseModo();
    ESTADO.popup?.remove();
    atualizarLegendaFlutuante();
    const box = document.getElementById('mapas_hab_resumo');
    h3.mostrarEstado(mapa, 'Carregando dados de habitação…');
    if (box) box.textContent = 'Carregando dados de habitação…';
    try {
      const dados = await h3.carregarDados();
      if (!atual()) return;
      h3.mostrarEstado(mapa);
      h3.garantirCamadasMapLibre(mapa, dados, {
        cenario: ESTADO.habCenario,
        beforeId: 'mapas_mun_line'
      });
      window.AuroraHabitacaoH3.atualizarCamadasMapLibre(ESTADO.mapa, dados, {
        visivel: ESTADO.modoAba === 'habitacao',
        cenario: ESTADO.habCenario,
        apenasLacunasQ1: ESTADO.habApenasLacunasQ1,
        mostrarPontos: ESTADO.habMostrarPontos
      });

      if (box) {
        box.innerHTML = window.AuroraHabitacaoH3.montarResumoHtml(dados, {
          comLocal: box.dataset.comLocal === 'true',
          cenario: ESTADO.habCenario,
          recorte: ESTADO.habRecorte,
          temaEscuro: true,
          onMunClick: 'window.mapasHabFocarMunicipio'
        });
        box.querySelector('.hab-ranking input').onchange = e => { box.dataset.comLocal = e.target.checked; };
      }

      if (!ESTADO.habEventosRegistrados) {
        ESTADO.habEventosRegistrados = true;
        mapa.on('zoomend', () => {
          if (ESTADO.modoAba === 'habitacao') atualizarLegendaFlutuante();
        });

      }

      atualizarLegendaFlutuante();
    } catch (err) {
      if (!atual()) return;
      h3.atualizarCamadasMapLibre(mapa, null, { visivel: false });
      h3.mostrarEstado(mapa, 'Dados de habitação indisponíveis.', window.mapasHabAtualizar, box);
      console.error('[Mapas Habitação H3] Erro:', err);
    }
  };

  function esconderCamadasExclusivasRedes() {
    const mapa = ESTADO.mapa;
    if (!mapa) return;
    [
      'mapas_redes_arcos_line', 'mapas_redes_arcos_pts',
      'mapas_redes_hosp_clusters', 'mapas_redes_hosp_cluster_count', 'mapas_redes_hosp_unclustered',
      'mapas_redes_alcance_circle',
      'mapas_redes_esc_clusters', 'mapas_redes_esc_cluster_count', 'mapas_redes_esc_unclustered',
      'mapas_redes_ies_clusters', 'mapas_redes_ies_cluster_count', 'mapas_redes_ies_unclustered'
    ].forEach(lid => {
      if (mapa.getLayer(lid)) mapa.setLayoutProperty(lid, 'visibility', 'none');
    });
  }

  window.mapasRedesSelecionarLente = async function (lente) {
    ESTADO.redesLente = lente || 'redes';
    document.querySelectorAll('[data-rede-lente]').forEach(btn => {
      btn.classList.toggle('active', btn.getAttribute('data-rede-lente') === ESTADO.redesLente);
    });

    const isFluxo = ESTADO.redesLente === 'fluxos';
    const isAcesso = ESTADO.redesLente === 'acessibilidade';
    const isSaude = ESTADO.redesLente === 'saude';
    const isEdu = ESTADO.redesLente === 'educacao';

    const wCor = document.getElementById('mapas_redes_wrap_coropletico');
    const wCon = document.getElementById('mapas_redes_wrap_conexoes');
    const wLim = document.getElementById('mapas_redes_wrap_limiar');
    const wSau = document.getElementById('mapas_redes_wrap_saude');
    const wEdu = document.getElementById('mapas_redes_wrap_educacao');
    const wFlu = document.getElementById('mapas_redes_wrap_fluxos');
    const wAbr = document.getElementById('mapas_redes_wrap_abrangencia');

    if (wCor) wCor.classList.toggle('d-none', isFluxo);
    if (wCon) wCon.classList.toggle('d-none', ESTADO.redesLente !== 'redes');
    if (wLim) wLim.classList.toggle('d-none', !isAcesso);
    if (wSau) wSau.classList.toggle('d-none', !isSaude);
    if (wEdu) wEdu.classList.toggle('d-none', !isEdu);
    if (wFlu) wFlu.classList.toggle('d-none', !isFluxo);
    if (wAbr) wAbr.classList.toggle('d-none', !(isFluxo && (ESTADO.redesFluxoTipo || 'regic') === 'regic'));

    esconderCamadasExclusivasRedes();

    if (!isFluxo) {
      popularIndicadoresPorLente(ESTADO.redesLente);
    }

    await aplicarCoresRedesMapa();
    atualizarCaixaDidaticaRedes();

    if (isFluxo) {
      await window.mapasRedesCarregarFluxos();
    } else if (ESTADO.redesLente === 'redes') {
      const escopo = document.getElementById('mapas_redes_escopo_conexoes')?.value || 'internas';
      await window.mapasRedesMudarEscopoConexoes(escopo);
    } else if (isSaude && ESTADO.redesHospitaisAtivo) {
      await window.mapasRedesFiltrarHospitais();
    } else if (isAcesso && ESTADO.redesAlcanceAtivo) {
      await window.mapasRedesToggleAlcance(true);
    } else if (isEdu) {
      if (ESTADO.redesEscolasAtivo) await window.mapasRedesFiltrarEscolas();
      if (ESTADO.redesIESAtivo) await window.mapasRedesFiltrarIES();
    }
    atualizarLegendaFlutuante();
  };

  window.mapasRedesMudarEscopoConexoes = async function (escopo) {
    ESTADO.redesEscopoConexoes = escopo || 'internas';
    const mapa = ESTADO.mapa;
    if (!mapa) return;
    if (ESTADO.redesEscopoConexoes === 'poligonos') {
      if (mapa.getLayer('mapas_redes_arcos_line')) mapa.setLayoutProperty('mapas_redes_arcos_line', 'visibility', 'none');
      if (mapa.getLayer('mapas_redes_arcos_pts')) mapa.setLayoutProperty('mapas_redes_arcos_pts', 'visibility', 'none');
      atualizarLegendaFlutuante();
      return;
    }
    await carregarConexoesRedePadrao(ESTADO.redesEscopoConexoes);
    atualizarLegendaFlutuante();
  };

  async function inicializarModoRedes() {
    if (!window.AuroraRedes) return;
    if (!ESTADO.redesIniciado) {
      ESTADO.redesIniciado = true;
      popularSubtiposFluxoRedes(ESTADO.redesFluxoTipo || 'regic');
    }
    await window.mapasRedesSelecionarLente(ESTADO.redesLente || 'redes');
  }

  window.mapasRedesAtualizarCoropletico = async function (campo) {
    ESTADO.redesCoropleticoCampo = campo || 'rede_imediata';
    await aplicarCoresRedesMapa();
    atualizarCaixaDidaticaRedes();
    atualizarLegendaFlutuante();
  };

  window.mapasRedesMudarTipoFluxo = async function (tipo) {
    ESTADO.redesFluxoTipo = tipo || 'regic';
    popularSubtiposFluxoRedes(ESTADO.redesFluxoTipo);
    const wAbr = document.getElementById('mapas_redes_wrap_abrangencia');
    if (wAbr) wAbr.classList.toggle('d-none', ESTADO.redesFluxoTipo !== 'regic');
    atualizarCaixaDidaticaRedes();
    await window.mapasRedesCarregarFluxos();
  };

  window.mapasRedesToggleHospitais = async function (ativo) {
    ESTADO.redesHospitaisAtivo = !!ativo;
    const wFiltros = document.getElementById('mapas_redes_wrap_filtros_hosp');
    if (wFiltros) wFiltros.classList.toggle('d-none', !ESTADO.redesHospitaisAtivo);
    if (!ESTADO.redesHospitaisAtivo) {
      ['mapas_redes_hosp_clusters', 'mapas_redes_hosp_cluster_count', 'mapas_redes_hosp_unclustered'].forEach(lid => {
        if (ESTADO.mapa && ESTADO.mapa.getLayer(lid)) ESTADO.mapa.setLayoutProperty(lid, 'visibility', 'none');
      });
      atualizarLegendaFlutuante();
      return;
    }
    await window.mapasRedesFiltrarHospitais();
  };

  window.mapasRedesFiltrarHospitais = async function () {
    const mapa = ESTADO.mapa;
    if (!mapa || !window.AuroraRedes || !ESTADO.redesHospitaisAtivo) return;
    setSpinner(true);
    const baseGJ = await window.AuroraRedes.carregarHospitaisSUSGeoJSON();
    setSpinner(false);

    const eqFiltro = document.getElementById('mapas_redes_eq_filtro')?.value || 'todos';
    const hcFiltro = document.getElementById('mapas_redes_hc_filtro')?.value || 'todas';

    const filtrados = (baseGJ.features || []).filter(f => {
      const p = f.properties || {};
      if (eqFiltro === 'uti' && !(Number(p.leitos_uti_sus || 0) > 0)) return false;
      if (['tomo', 'rm', 'mamo', 'hd', 'pet'].includes(eqFiltro)) {
        const eqs = String(p.equipamentos_sus || '').toLowerCase().split(';');
        if (!eqs.includes(eqFiltro)) return false;
      }
      if (hcFiltro !== 'todas') {
        const hcs = String(p.grupos_alta_complexidade || '').toLowerCase().split(';');
        if (!hcs.includes(hcFiltro)) return false;
      }
      return true;
    });

    ESTADO.redesHospitaisCount = filtrados.length;
    const fc = { type: 'FeatureCollection', features: filtrados };

    if (!mapa.getSource('mapas_redes_hosp_src')) {
      mapa.addSource('mapas_redes_hosp_src', {
        type: 'geojson',
        data: fc,
        cluster: true,
        clusterMaxZoom: 11,
        clusterRadius: 36
      });

      mapa.addLayer({
        id: 'mapas_redes_hosp_clusters',
        type: 'circle',
        source: 'mapas_redes_hosp_src',
        filter: ['has', 'point_count'],
        paint: {
          'circle-color': '#7c3aed',
          'circle-radius': ['step', ['get', 'point_count'], 13, 10, 17, 30, 22],
          'circle-stroke-width': 2,
          'circle-stroke-color': '#ffffff',
          'circle-opacity': 0.9
        }
      });

      mapa.addLayer({
        id: 'mapas_redes_hosp_cluster_count',
        type: 'symbol',
        source: 'mapas_redes_hosp_src',
        filter: ['has', 'point_count'],
        layout: {
          'text-field': '{point_count_abbreviated}',
          'text-size': 11,
          'text-font': ['Open Sans Bold', 'Arial Unicode MS Bold']
        },
        paint: { 'text-color': '#ffffff' }
      });

      mapa.addLayer({
        id: 'mapas_redes_hosp_unclustered',
        type: 'circle',
        source: 'mapas_redes_hosp_src',
        filter: ['!', ['has', 'point_count']],
        paint: {
          'circle-color': ['case', ['>', ['coalesce', ['get', 'leitos_uti_sus'], 0], 0], '#dc2626', '#7c3aed'],
          'circle-radius': ['interpolate', ['linear'], ['coalesce', ['get', 'leitos_sus'], 1], 1, 4.5, 80, 8, 250, 11],
          'circle-stroke-width': 1.5,
          'circle-stroke-color': '#ffffff',
          'circle-opacity': 0.95
        }
      });

      mapa.on('mousemove', 'mapas_redes_hosp_unclustered', (e) => {
        if (!e.features || !e.features.length) return;
        mapa.getCanvas().style.cursor = 'pointer';
        const p = e.features[0].properties || {};
        if (ESTADO.popup) {
          ESTADO.popup.setLngLat(e.lngLat).setHTML(`
            <div style="font-family:inherit;font-size:11px;padding:4px 6px;max-width:240px;">
              <div style="font-weight:800;color:#0f172a;">${esc(p.nome_hosp || 'Estabelecimento SUS')}</div>
              <div style="font-size:10px;color:#475569;">${esc(p.tipo_hosp || '')}</div>
              <div style="font-size:10px;color:#7c3aed;font-weight:700;margin-top:2px;">Leitos SUS: ${Math.round(Number(p.leitos_sus || 0))} • UTI: ${Math.round(Number(p.leitos_uti_sus || 0))}</div>
              ${p.equipamentos_sus ? `<div style="font-size:10px;color:#0f172a;">Equip.: ${esc(String(p.equipamentos_sus).toUpperCase().replace(/;/g, ', '))}</div>` : ''}
            </div>
          `).addTo(mapa);
        }
      });
      mapa.on('mouseleave', 'mapas_redes_hosp_unclustered', () => {
        mapa.getCanvas().style.cursor = '';
        if (ESTADO.popup) ESTADO.popup.remove();
      });
    } else {
      mapa.getSource('mapas_redes_hosp_src').setData(fc);
    }

    ['mapas_redes_hosp_clusters', 'mapas_redes_hosp_cluster_count', 'mapas_redes_hosp_unclustered'].forEach(lid => {
      if (mapa.getLayer(lid)) mapa.setLayoutProperty(lid, 'visibility', 'visible');
    });
    atualizarLegendaFlutuante();
  };

  function extrairArcosRegic(fluxos, campoPeso, opts = {}) {
    const rdFiltroNorm = normTxt(opts.rd || '');
    const customSet = opts.customSet || null;
    const ibgeSel = opts.ibge6 || '';
    const minVal = Number(opts.minValor || 0);
    const limit = Number(opts.limit || 250);
    const abrangencia = opts.abrangencia || 'internas';
    const ufsFronteira = ['PE', 'PB', 'CE', 'PI', 'BA', 'AL'];
    const munByNome = {};
    (ESTADO.municipiosIndex || []).forEach(m => {
      munByNome[m.nomeNorm] = m.ibge6;
    });
    if (!ESTADO.regicCoordsByNome) indexarCoordsRegic(ESTADO.geoJSONRegic);

    const cleanStr = (v) => {
      const s = String(v == null ? '' : v).trim();
      return (s === '-' || s === 'null' || s === 'undefined') ? '' : s;
    };

    const resolveCoord = (lonRaw, latRaw, ibge, nome, uf) => {
      const lon = parseFloat(String(lonRaw || '').replace(',', '.'));
      const lat = parseFloat(String(latRaw || '').replace(',', '.'));
      if (isFinite(lon) && isFinite(lat)) return [lon, lat];
      if (ibge && ESTADO.regicCoordsByIbge?.[ibge]) return ESTADO.regicCoordsByIbge[ibge];
      const nm = normTxt(nome);
      const u = normTxt(uf);
      if (nm && u && ESTADO.regicCoordsByNome?.[`${nm}_${u}`]) return ESTADO.regicCoordsByNome[`${nm}_${u}`];
      if (nm && ESTADO.regicCoordsByNome?.[nm]) return ESTADO.regicCoordsByNome[nm];
      return null;
    };

    const arcos = [];
    (fluxos || []).forEach(f => {
      const oUf = cleanStr(f.origem_uf).toUpperCase();
      const dUf = cleanStr(f.destino_uf).toUpperCase();

      if (abrangencia === 'internas') {
        if ((oUf && oUf !== 'PE') || (dUf && dUf !== 'PE')) return;
      } else if (abrangencia === 'estaduais') {
        const oFront = !oUf || ufsFronteira.includes(oUf);
        const dFront = !dUf || ufsFronteira.includes(dUf);
        if (!((oUf === 'PE' || dUf === 'PE' || (!oUf && !dUf)) && oFront && dFront)) return;
      }

      const oIbge = cleanStr(f.origem_ibge6 || f.origem || munByNome[normTxt(f.origem_nome)] || '').slice(0, 6);
      const dIbge = cleanStr(f.destino_ibge6 || f.destino || munByNome[normTxt(f.destino_nome)] || '').slice(0, 6);

      const cOrig = resolveCoord(f.origem_lon, f.origem_lat, oIbge, f.origem_nome, oUf);
      const cDest = resolveCoord(f.destino_lon, f.destino_lat, dIbge, f.destino_nome, dUf);
      if (!cOrig || !cDest) return;
      if (Math.abs(cOrig[0] - cDest[0]) < 0.0001 && Math.abs(cOrig[1] - cDest[1]) < 0.0001) return;

      const rawCampo = cleanStr(f[campoPeso]);
      const valRaw = rawCampo !== '' ? rawCampo : (campoPeso === 'peso_geral' ? cleanStr(f.peso) : '');
      const v = parseFloat(valRaw.replace(',', '.'));
      if (isNaN(v) || v <= 0 || (minVal > 0 && v < minVal)) return;

      if (ibgeSel) {
        if (oIbge !== ibgeSel && dIbge !== ibgeSel) return;
      } else if (customSet) {
        if (!customSet.has(oIbge) && !customSet.has(dIbge)) return;
      } else if (rdFiltroNorm) {
        if (normTxt(cleanStr(f.origem_rd)) !== rdFiltroNorm && normTxt(cleanStr(f.destino_rd)) !== rdFiltroNorm) return;
      }

      let direcao = 'neutro';
      if (ibgeSel) {
        direcao = dIbge === ibgeSel ? 'entrada' : (oIbge === ibgeSel ? 'saida' : 'neutro');
      }

      arcos.push({
        ibge6_orig: oIbge,
        ibge6_dest: dIbge || `${normTxt(f.destino_nome)}_${dUf}`,
        orig_nome: cleanStr(f.origem_nome) || oIbge || '-',
        orig_uf: oUf || 'PE',
        orig_lon: cOrig[0],
        orig_lat: cOrig[1],
        dest_nome: cleanStr(f.destino_nome) || dIbge || '-',
        dest_uf: dUf || 'PE',
        dest_lon: cDest[0],
        dest_lat: cDest[1],
        valor: v,
        direcao
      });
    });

    arcos.sort((a, b) => b.valor - a.valor);
    return arcos.slice(0, limit);
  }

  function desenharArcosFluxosNoMapa(arcos) {
    const mapa = ESTADO.mapa;
    if (!mapa || !window.AuroraRedes) return;
    ESTADO.redesFluxosAtual = arcos;
    const features = [];
    const ptsMap = {};

    const ensurePt = (key, nome, uf, lon, lat) => {
      if (!ptsMap[key]) {
        ptsMap[key] = { nome: nome || '-', uf: uf || '', lon, lat, inflow: 0, outflow: 0, origens: {} };
      }
      return ptsMap[key];
    };

    arcos.forEach(a => {
      const oLon = Number(a.orig_lon), oLat = Number(a.orig_lat);
      const dLon = Number(a.dest_lon), dLat = Number(a.dest_lat);
      if (!isFinite(oLon) || !isFinite(oLat) || !isFinite(dLon) || !isFinite(dLat)) return;
      const v = Number(a.valor || 1);

      features.push({
        type: 'Feature',
        properties: {
          orig_nome: a.orig_nome || '-',
          dest_nome: a.dest_nome || '-',
          valor: v
        },
        geometry: {
          type: 'LineString',
          coordinates: window.AuroraRedes.gerarArcoCurvo([oLon, oLat], [dLon, dLat])
        }
      });

      const oKey = a.ibge6_orig || `${normTxt(a.orig_nome)}_${a.orig_uf || ''}`;
      const dKey = a.ibge6_dest || `${normTxt(a.dest_nome)}_${a.dest_uf || ''}`;

      const ptOrig = ensurePt(oKey, a.orig_nome, a.orig_uf, oLon, oLat);
      ptOrig.outflow += v;

      const ptDest = ensurePt(dKey, a.dest_nome, a.dest_uf, dLon, dLat);
      ptDest.inflow += v;
      const origLabel = `${a.orig_nome || '-'}${a.orig_uf ? ' (' + a.orig_uf + ')' : ''}`;
      ptDest.origens[origLabel] = (ptDest.origens[origLabel] || 0) + v;
    });

    const fcArcos = { type: 'FeatureCollection', features };
    const fcPts = {
      type: 'FeatureCollection',
      features: Object.values(ptsMap).map(p => {
        const top5 = Object.entries(p.origens)
          .sort((x, y) => y[1] - x[1])
          .slice(0, 5)
          .map(([nome, val]) => ({ nome, val }));
        return {
          type: 'Feature',
          properties: {
            nome: p.nome,
            uf: p.uf,
            inflow: p.inflow,
            outflow: p.outflow,
            is_hub: p.inflow > 0,
            top5_json: JSON.stringify(top5)
          },
          geometry: { type: 'Point', coordinates: [p.lon, p.lat] }
        };
      })
    };

    if (!mapa.getSource('mapas_redes_arcos_src')) {
      mapa.addSource('mapas_redes_arcos_src', { type: 'geojson', data: fcArcos });
      mapa.addLayer({
        id: 'mapas_redes_arcos_line',
        type: 'line',
        source: 'mapas_redes_arcos_src',
        paint: {
          'line-color': '#ff5a26',
          'line-width': 1.6,
          'line-opacity': 0.62
        }
      });
    } else {
      mapa.getSource('mapas_redes_arcos_src').setData(fcArcos);
    }

    if (!mapa.getSource('mapas_redes_pts_src')) {
      mapa.addSource('mapas_redes_pts_src', { type: 'geojson', data: fcPts });
      mapa.addLayer({
        id: 'mapas_redes_arcos_pts',
        type: 'circle',
        source: 'mapas_redes_pts_src',
        paint: {
          'circle-radius': [
            'case',
            ['>', ['get', 'inflow'], 0],
            ['interpolate', ['linear'], ['get', 'inflow'], 1, 5.5, 100, 8.5, 1000, 12.5, 10000, 17],
            4.5
          ],
          'circle-color': ['case', ['>', ['get', 'inflow'], 0], '#7c3aed', '#0d9488'],
          'circle-stroke-width': 1.4,
          'circle-stroke-color': '#ffffff',
          'circle-opacity': 0.92
        }
      });

      mapa.on('mousemove', 'mapas_redes_arcos_pts', (e) => {
        if (!e.features || !e.features.length) return;
        mapa.getCanvas().style.cursor = 'pointer';
        const p = e.features[0].properties || {};
        const ufTxt = p.uf ? ` (${p.uf})` : '';
        const inflow = Number(p.inflow || 0);
        const outflow = Number(p.outflow || 0);
        let top5Html = '';
        if (inflow > 0 && p.top5_json) {
          try {
            const top5 = JSON.parse(p.top5_json);
            if (Array.isArray(top5) && top5.length > 0) {
              top5Html = `<div style="margin-top:6px;padding-top:5px;border-top:1px solid #e2e8f0;">
                <div style="font-size:10px;font-weight:800;color:#475569;text-transform:uppercase;margin-bottom:3px;">Top ${top5.length} origens</div>
                ${top5.map((it, idx) => `<div style="display:flex;justify-content:space-between;gap:10px;font-size:10px;color:#1e293b;">
                  <span>${idx + 1}. ${esc(it.nome)}</span>
                  <strong>${Math.round(Number(it.val || 0)).toLocaleString('pt-BR')}</strong>
                </div>`).join('')}
              </div>`;
            }
          } catch (err) {}
        }
        if (ESTADO.popup) {
          ESTADO.popup.setLngLat(e.lngLat).setHTML(`
            <div style="font-family:inherit;font-size:11px;padding:4px 6px;min-width:190px;max-width:260px;">
              <div style="font-weight:900;color:#0f172a;font-size:12px;">${esc(p.nome)}${esc(ufTxt)}</div>
              <div style="font-size:10px;color:#7c3aed;font-weight:700;margin-top:2px;">
                ${inflow > 0 ? `Recebidas: <strong>${Math.round(inflow).toLocaleString('pt-BR')}</strong>` : ''}
                ${inflow > 0 && outflow > 0 ? ' &bull; ' : ''}
                ${outflow > 0 ? `Emitidas: <strong>${Math.round(outflow).toLocaleString('pt-BR')}</strong>` : ''}
              </div>
              ${top5Html}
            </div>
          `).addTo(mapa);
        }
      });

      mapa.on('mouseleave', 'mapas_redes_arcos_pts', () => {
        mapa.getCanvas().style.cursor = '';
        if (ESTADO.popup) ESTADO.popup.remove();
      });
    } else {
      mapa.getSource('mapas_redes_pts_src').setData(fcPts);
    }

    if (mapa.getLayer('mapas_redes_arcos_line')) {
      mapa.setLayoutProperty('mapas_redes_arcos_line', 'visibility', 'visible');
      try { mapa.moveLayer('mapas_redes_arcos_line'); } catch (e) {}
    }
    if (mapa.getLayer('mapas_redes_arcos_pts')) {
      mapa.setLayoutProperty('mapas_redes_arcos_pts', 'visibility', 'visible');
      try { mapa.moveLayer('mapas_redes_arcos_pts'); } catch (e) {}
    }
  }

  async function carregarConexoesRedePadrao(escopo = 'internas') {
    const fluxos = await carregarFluxosRegic();
    const arcos = extrairArcosRegic(fluxos, 'peso_geral', {
      abrangencia: escopo,
      rd: ESTADO.rdFiltro || '',
      customSet: ESTADO.recorteCustom?.ibgesSet || null,
      limit: escopo === 'nacionais' ? 400 : 250
    });
    desenharArcosFluxosNoMapa(arcos);
  }

  window.mapasRedesCarregarFluxos = async function () {
    const mapa = ESTADO.mapa;
    if (!mapa || !window.AuroraRedes) return;

    const tipo = ESTADO.redesFluxoTipo || 'regic';
    const subtipo = document.getElementById('mapas_redes_fluxo_subtipo')?.value || (tipo === 'regic' ? 'peso_geral' : '');
    const abrangencia = document.getElementById('mapas_redes_fluxo_abrangencia')?.value || 'internas';
    const minValor = document.getElementById('mapas_redes_fluxo_min')?.value || '0';
    const filtrarSel = document.getElementById('mapas_redes_chk_selecionado')?.checked;
    const ibge6 = filtrarSel ? ESTADO.municipioSelecionadoIBGE6 : '';

    setSpinner(true);
    let arcos = [];
    if (tipo === 'regic') {
      const fluxos = await carregarFluxosRegic();
      arcos = extrairArcosRegic(fluxos, subtipo || 'peso_geral', {
        abrangencia,
        ibge6,
        rd: ibge6 ? '' : (ESTADO.rdFiltro || ''),
        customSet: ibge6 ? null : (ESTADO.recorteCustom?.ibgesSet || null),
        minValor,
        limit: ibge6 || ESTADO.rdFiltro ? 500 : (abrangencia === 'nacionais' ? 450 : 250)
      });
    } else {
      const json = await window.AuroraRedes.carregarFluxosRedes({
        tipo,
        subtipo,
        ibge6,
        rd: ibge6 ? '' : (ESTADO.rdFiltro || ''),
        min_valor: tipo === 'tematica' ? '0' : minValor,
        limit: ibge6 || ESTADO.rdFiltro ? 500 : 250
      });
      arcos = (json && json.arcos) || [];
    }
    setSpinner(false);

    desenharArcosFluxosNoMapa(arcos);
    atualizarCaixaDidaticaRedes();
    atualizarLegendaFlutuante();
  };

  window.mapasRedesToggleAlcance = async function (ativo) {
    ESTADO.redesAlcanceAtivo = !!ativo;
    const mapa = ESTADO.mapa;
    if (!mapa || !window.AuroraRedes) return;
    if (!ESTADO.redesAlcanceAtivo) {
      if (mapa.getLayer('mapas_redes_alcance_circle')) mapa.setLayoutProperty('mapas_redes_alcance_circle', 'visibility', 'none');
      return;
    }
    const res = await window.AuroraRedes.carregarResumoRedes();
    const feats = ((res && res.alcance) || [])
      .filter(a => a.longitude != null && a.latitude != null)
      .map(a => ({
        type: 'Feature',
        properties: {
          centro_urbano: a.centro_urbano,
          pop_50km: Number(a.pop_50km || 0),
          pop_100km: Number(a.pop_100km || 0),
          pop_150km: Number(a.pop_150km || 0)
        },
        geometry: { type: 'Point', coordinates: [Number(a.longitude), Number(a.latitude)] }
      }));
    const fc = { type: 'FeatureCollection', features: feats };
    if (!mapa.getSource('mapas_redes_alcance_src')) {
      mapa.addSource('mapas_redes_alcance_src', { type: 'geojson', data: fc });
      mapa.addLayer({
        id: 'mapas_redes_alcance_circle',
        type: 'circle',
        source: 'mapas_redes_alcance_src',
        paint: {
          'circle-radius': ['interpolate', ['linear'], ['get', 'pop_100km'], 300000, 7, 1500000, 14, 5000000, 24],
          'circle-color': '#2563eb',
          'circle-opacity': 0.28,
          'circle-stroke-width': 2,
          'circle-stroke-color': '#1d4ed8'
        }
      });
      mapa.on('mousemove', 'mapas_redes_alcance_circle', (e) => {
        if (!e.features || !e.features.length) return;
        mapa.getCanvas().style.cursor = 'pointer';
        const p = e.features[0].properties || {};
        if (ESTADO.popup) {
          const f = (v) => (Number(v || 0) / 1e6).toLocaleString('pt-BR', { minimumFractionDigits: 2, maximumFractionDigits: 2 });
          ESTADO.popup.setLngLat(e.lngLat).setHTML(`
            <div style="font-size:11px;padding:4px 6px;">
              <div style="font-weight:800;color:#0f172a;">Polo: ${esc(p.centro_urbano)}</div>
              <div style="font-size:10px;color:#334155;">Alcance 50 km: <strong>${f(p.pop_50km)} mi</strong></div>
              <div style="font-size:10px;color:#1d4ed8;">Alcance 100 km: <strong>${f(p.pop_100km)} mi</strong></div>
              <div style="font-size:10px;color:#334155;">Alcance 150 km: <strong>${f(p.pop_150km)} mi</strong></div>
            </div>`).addTo(mapa);
        }
      });
      mapa.on('mouseleave', 'mapas_redes_alcance_circle', () => {
        mapa.getCanvas().style.cursor = '';
        if (ESTADO.popup) ESTADO.popup.remove();
      });
    } else {
      mapa.getSource('mapas_redes_alcance_src').setData(fc);
    }
    if (mapa.getLayer('mapas_redes_alcance_circle')) mapa.setLayoutProperty('mapas_redes_alcance_circle', 'visibility', 'visible');
  };

  window.mapasRedesToggleEscolas = async function (ativo) {
    ESTADO.redesEscolasAtivo = !!ativo;
    const w = document.getElementById('mapas_redes_wrap_filtros_esc');
    if (w) w.classList.toggle('d-none', !ESTADO.redesEscolasAtivo);
    if (!ESTADO.redesEscolasAtivo) {
      ['mapas_redes_esc_clusters', 'mapas_redes_esc_cluster_count', 'mapas_redes_esc_unclustered'].forEach(lid => {
        if (ESTADO.mapa && ESTADO.mapa.getLayer(lid)) ESTADO.mapa.setLayoutProperty(lid, 'visibility', 'none');
      });
      atualizarLegendaFlutuante();
      return;
    }
    await window.mapasRedesFiltrarEscolas();
  };

  window.mapasRedesFiltrarEscolas = async function () {
    const mapa = ESTADO.mapa;
    if (!mapa || !window.AuroraRedes || !ESTADO.redesEscolasAtivo) return;
    setSpinner(true);
    const gj = await window.AuroraRedes.carregarEscolasGeoJSON();
    setSpinner(false);
    const filtro = document.getElementById('mapas_redes_esc_filtro')?.value || 'todas';
    const feats = (gj.features || []).filter(f => {
      const p = f.properties || {};
      if (filtro === 'ete') return p.is_ete === true;
      if (filtro === 'erem') return p.is_erem === true;
      if (filtro === 'federal') return String(p.rede || '') === 'Federal';
      return true;
    });
    ESTADO.redesEscolasCount = feats.length;
    const fc = { type: 'FeatureCollection', features: feats };
    if (!mapa.getSource('mapas_redes_esc_src')) {
      mapa.addSource('mapas_redes_esc_src', { type: 'geojson', data: fc, cluster: true, clusterMaxZoom: 11, clusterRadius: 34 });
      mapa.addLayer({
        id: 'mapas_redes_esc_clusters', type: 'circle', source: 'mapas_redes_esc_src', filter: ['has', 'point_count'],
        paint: { 'circle-color': '#0d9488', 'circle-radius': ['step', ['get', 'point_count'], 12, 15, 16, 50, 21], 'circle-stroke-width': 2, 'circle-stroke-color': '#ffffff', 'circle-opacity': 0.9 }
      });
      mapa.addLayer({
        id: 'mapas_redes_esc_cluster_count', type: 'symbol', source: 'mapas_redes_esc_src', filter: ['has', 'point_count'],
        layout: { 'text-field': '{point_count_abbreviated}', 'text-size': 11, 'text-font': ['Open Sans Bold', 'Arial Unicode MS Bold'] },
        paint: { 'text-color': '#ffffff' }
      });
      mapa.addLayer({
        id: 'mapas_redes_esc_unclustered', type: 'circle', source: 'mapas_redes_esc_src', filter: ['!', ['has', 'point_count']],
        paint: {
          'circle-color': ['case', ['boolean', ['get', 'is_ete'], false], '#f59e0b', ['==', ['get', 'rede'], 'Federal'], '#0c2854', '#0d9488'],
          'circle-radius': 4.8, 'circle-stroke-width': 1.3, 'circle-stroke-color': '#ffffff', 'circle-opacity': 0.92
        }
      });
      mapa.on('mousemove', 'mapas_redes_esc_unclustered', (e) => {
        if (!e.features || !e.features.length) return;
        mapa.getCanvas().style.cursor = 'pointer';
        const p = e.features[0].properties || {};
        const tags = [p.rede, p.is_ete ? 'ETE' : '', p.is_erem ? 'EREM' : '', p.localizacao].filter(Boolean).join(' • ');
        if (ESTADO.popup) {
          ESTADO.popup.setLngLat(e.lngLat).setHTML(`
            <div style="font-size:11px;padding:4px 6px;max-width:240px;">
              <div style="font-weight:800;color:#0f172a;">${esc(p.no_entidade || 'Escola')}</div>
              <div style="font-size:10px;color:#0d9488;font-weight:700;">${esc(tags)}</div>
              <div style="font-size:10px;color:#475569;">${esc(p.municipio || '')} (${esc(p.gerencia_regional_de_educacao || '')})</div>
            </div>`).addTo(mapa);
        }
      });
      mapa.on('mouseleave', 'mapas_redes_esc_unclustered', () => {
        mapa.getCanvas().style.cursor = '';
        if (ESTADO.popup) ESTADO.popup.remove();
      });
    } else {
      mapa.getSource('mapas_redes_esc_src').setData(fc);
    }
    ['mapas_redes_esc_clusters', 'mapas_redes_esc_cluster_count', 'mapas_redes_esc_unclustered'].forEach(lid => {
      if (mapa.getLayer(lid)) mapa.setLayoutProperty(lid, 'visibility', 'visible');
    });
    atualizarLegendaFlutuante();
  };

  window.mapasRedesToggleIES = async function (ativo) {
    ESTADO.redesIESAtivo = !!ativo;
    const w = document.getElementById('mapas_redes_wrap_filtros_ies');
    if (w) w.classList.toggle('d-none', !ESTADO.redesIESAtivo);
    if (!ESTADO.redesIESAtivo) {
      ['mapas_redes_ies_clusters', 'mapas_redes_ies_cluster_count', 'mapas_redes_ies_unclustered'].forEach(lid => {
        if (ESTADO.mapa && ESTADO.mapa.getLayer(lid)) ESTADO.mapa.setLayoutProperty(lid, 'visibility', 'none');
      });
      atualizarLegendaFlutuante();
      return;
    }
    await window.mapasRedesFiltrarIES();
  };

  window.mapasRedesFiltrarIES = async function () {
    const mapa = ESTADO.mapa;
    if (!mapa || !window.AuroraRedes || !ESTADO.redesIESAtivo) return;
    setSpinner(true);
    const gj = await window.AuroraRedes.carregarIESCampusGeoJSON();
    setSpinner(false);
    const filtro = document.getElementById('mapas_redes_ies_filtro')?.value || 'todas';
    const feats = (gj.features || []).filter(f => {
      const p = f.properties || {};
      if (filtro === 'publica') return String(p.rede || '') === 'Pública';
      if (filtro === 'privada') return String(p.rede || '') === 'Privada';
      if (filtro === 'fora_sede') return String(p.tipo_unidade || '') === 'campus_presencial_fora_sede';
      return true;
    });
    ESTADO.redesIESCount = feats.length;
    const fc = { type: 'FeatureCollection', features: feats };
    if (!mapa.getSource('mapas_redes_ies_src')) {
      mapa.addSource('mapas_redes_ies_src', { type: 'geojson', data: fc, cluster: true, clusterMaxZoom: 11, clusterRadius: 34 });
      mapa.addLayer({
        id: 'mapas_redes_ies_clusters', type: 'circle', source: 'mapas_redes_ies_src', filter: ['has', 'point_count'],
        paint: { 'circle-color': '#2563eb', 'circle-radius': ['step', ['get', 'point_count'], 12, 10, 16, 30, 21], 'circle-stroke-width': 2, 'circle-stroke-color': '#ffffff', 'circle-opacity': 0.9 }
      });
      mapa.addLayer({
        id: 'mapas_redes_ies_cluster_count', type: 'symbol', source: 'mapas_redes_ies_src', filter: ['has', 'point_count'],
        layout: { 'text-field': '{point_count_abbreviated}', 'text-size': 11, 'text-font': ['Open Sans Bold', 'Arial Unicode MS Bold'] },
        paint: { 'text-color': '#ffffff' }
      });
      mapa.addLayer({
        id: 'mapas_redes_ies_unclustered', type: 'circle', source: 'mapas_redes_ies_src', filter: ['!', ['has', 'point_count']],
        paint: {
          'circle-color': ['case', ['==', ['get', 'rede'], 'Pública'], '#0c2854', '#2563eb'],
          'circle-radius': ['interpolate', ['linear'], ['coalesce', ['get', 'matriculas_presenciais'], 50], 0, 4.5, 1000, 8, 10000, 13],
          'circle-stroke-width': 1.5, 'circle-stroke-color': '#ffffff', 'circle-opacity': 0.94
        }
      });
      mapa.on('mousemove', 'mapas_redes_ies_unclustered', (e) => {
        if (!e.features || !e.features.length) return;
        mapa.getCanvas().style.cursor = 'pointer';
        const p = e.features[0].properties || {};
        const avisoGeo = (p.precisao_geo === 'sede_municipal' || p.tipo_unidade === 'campus_presencial_fora_sede')
          ? `<div style="font-size:9px;color:#b45309;margin-top:2px;">* Coordenada aproximada na sede municipal</div>`
          : '';
        if (ESTADO.popup) {
          ESTADO.popup.setLngLat(e.lngLat).setHTML(`
            <div style="font-size:11px;padding:4px 6px;max-width:250px;">
              <div style="font-weight:800;color:#0f172a;">${esc(p.sg_ies ? p.sg_ies + ' — ' : '')}${esc(p.no_ies || 'IES')}</div>
              <div style="font-size:10px;color:#2563eb;font-weight:700;">${esc(p.rede || '')} • Cursos pres.: ${Math.round(Number(p.cursos_presenciais || 0))} • Matr.: ${Math.round(Number(p.matriculas_presenciais || 0)).toLocaleString('pt-BR')}</div>
              <div style="font-size:10px;color:#475569;">${esc(p.municipio || '')}</div>
              ${avisoGeo}
            </div>`).addTo(mapa);
        }
      });
      mapa.on('mouseleave', 'mapas_redes_ies_unclustered', () => {
        mapa.getCanvas().style.cursor = '';
        if (ESTADO.popup) ESTADO.popup.remove();
      });
    } else {
      mapa.getSource('mapas_redes_ies_src').setData(fc);
    }
    ['mapas_redes_ies_clusters', 'mapas_redes_ies_cluster_count', 'mapas_redes_ies_unclustered'].forEach(lid => {
      if (mapa.getLayer(lid)) mapa.setLayoutProperty(lid, 'visibility', 'visible');
    });
    atualizarLegendaFlutuante();
  };

  window.focarMunicipioAbaMapas = function (nome) {
    if (!nome) return;
    selecionarMunicipioNoMapa(nome, true);
  };

  window.focarItemRankingAbaMapas = function (tipo, valor) {
    if (tipo === 'uf') {
      selecionarUFNoMapa(valor, true);
    } else if (tipo === 'rd') {
      const selRD = document.getElementById('mapas_filtro_rd');
      if (selRD) selRD.value = valor;
      window.filtrarRDAbaMapas(valor);
    } else {
      selecionarMunicipioNoMapa(valor, true);
    }
  };

  function renderizarRankingPanelMapas() {
    const listaEl = document.getElementById('mapas_ranking_lista');
    const tituloEl = document.getElementById('mapas_ranking_titulo');
    const escopoEl = document.getElementById('mapas_ranking_escopo');
    if (!listaEl) return;

    if (ESTADO.recorte === 'ufs' && ESTADO.ufsRankingAtual) {
      const d = ESTADO.ufsRankingAtual;
      if (escopoEl) escopoEl.textContent = 'Brasil (27 UFs)';
      if (tituloEl) tituloEl.textContent = d._nmInd || d.sigla_indicador || 'Indicador Nacional';
      const rowsUF = (d.ranking || []).filter(r => r.valor !== null && r.valor !== undefined && isFinite(Number(r.valor))).map(r => ({
        nome: `${r.nm_uf || r.sg_uf} (${r.sg_uf})`,
        chave: r.sg_uf,
        tipoItem: 'uf',
        val: Number(r.valor),
        fmt: formatarValorUF(r.valor, r.tipo || d._tipo)
      }));
      rowsUF.sort((a, b) => d._neg ? (a.val - b.val) : (b.val - a.val));
      listaEl.innerHTML = rowsUF.map((r, i) => `
        <button type="button" onclick="window.focarItemRankingAbaMapas('uf', '${esc(r.chave)}')" class="w-100 d-flex align-items-center justify-content-between gap-2 px-2 py-1.5 rounded-lg border border-slate-100 hover:bg-orange-50/70 text-start transition-colors">
          <span class="d-flex align-items-center gap-2 min-w-0">
            <span class="text-[10px] font-black text-slate-400 w-5 text-end flex-shrink-0">${i + 1}º</span>
            <span class="font-bold text-slate-800 truncate">${esc(r.nome)}</span>
          </span>
          <span class="font-black text-[#c2410c] flex-shrink-0">${esc(r.fmt)}</span>
        </button>
      `).join('');
      return;
    }

    if (ESTADO.modoAba === 'economia' && ESTADO.ecoDadosAtual) {
      const d = ESTADO.ecoDadosAtual;
      if (escopoEl) escopoEl.textContent = '12 Regiões de Desenvolvimento';
      if (tituloEl) tituloEl.textContent = d.titulo || 'Desenvolvimento Regional';
      const rowsRD = (d.itens || []).filter(it => it.valor !== null && it.valor !== undefined && isFinite(Number(it.valor))).map(it => ({
        nome: it.rd,
        chave: it.rd,
        tipoItem: 'rd',
        val: Number(it.valor),
        fmt: formatarValorEcoMapa(it.valor, d.unidade)
      }));
      const menorMelhorEco = d.metrica === 'hhi_norm';
      rowsRD.sort((a, b) => menorMelhorEco ? (a.val - b.val) : (b.val - a.val));
      listaEl.innerHTML = rowsRD.map((r, i) => `
        <button type="button" onclick="window.focarItemRankingAbaMapas('rd', '${String(r.chave).replace(/'/g, "\\'")}')" class="w-100 d-flex align-items-center justify-content-between gap-2 px-2 py-1.5 rounded-lg border border-slate-100 hover:bg-orange-50/70 text-start transition-colors">
          <span class="d-flex align-items-center gap-2 min-w-0">
            <span class="text-[10px] font-black text-slate-400 w-5 text-end flex-shrink-0">${i + 1}º</span>
            <span class="font-bold text-slate-800 truncate">${esc(r.nome)}</span>
          </span>
          <span class="font-black text-[#c2410c] flex-shrink-0">${esc(r.fmt)}</span>
        </button>
      `).join('');
      return;
    }

    const escopoNome = ESTADO.recorteCustom
      ? `${ESTADO.recorteCustom.tipoLabel || 'Recorte'}: ${ESTADO.recorteCustom.nome}`
      : (ESTADO.rdFiltro ? `RD ${ESTADO.rdFiltro}` : 'Pernambuco (184 mun. + Noronha)');
    if (escopoEl) escopoEl.textContent = escopoNome;

    const features = (ESTADO.geoJSONBase && ESTADO.geoJSONBase.features) || [];
    const filtradas = features.filter(f => (f.properties || {}).is_rd_match !== false);
    const rows = [];

    if (ESTADO.modoAba === 'indicadores') {
      const data = ESTADO.dadosIndicadorAtual || {};
      if (tituloEl) tituloEl.textContent = data.nm_indicador || ESTADO.indSigla || 'Indicador';
      const neg = String(data.polaridade || '').toLowerCase() === 'negativa';
      filtradas.forEach(f => {
        const p = f.properties || {};
        if (p.ind_val !== null && p.ind_val !== undefined && !isNaN(Number(p.ind_val))) {
          rows.push({ nome: p.nome_exibicao, ibge6: p.ibge6_clean, val: Number(p.ind_val), fmt: p.ind_val_fmt || String(p.ind_val) });
        }
      });
      rows.sort((a, b) => neg ? (a.val - b.val) : (b.val - a.val));
    } else if (ESTADO.modoAba === 'redes') {
      const campo = ESTADO.redesCoropleticoCampo || 'rede_imediata';
      const def = (window.AuroraRedes && window.AuroraRedes.INDICADORES_REDES_DEF[campo]) || {};
      if (tituloEl) tituloEl.textContent = def.label || 'Pernambuco em Rede';
      const menorMelhor = Boolean(def.neg ?? def.menorMelhor);
      const dec = def.dec ?? def.decimais ?? 1;
      filtradas.forEach(f => {
        const p = f.properties || {};
        const rec = (window.AuroraRedes && window.AuroraRedes.getMunicipioCache(p.ibge6_clean)) || {};
        const raw = rec[campo];
        const num = (raw !== null && raw !== undefined && raw !== '' && !isNaN(Number(raw))) ? Number(raw) : null;
        if (num !== null && def.tipo === 'continuo') {
          rows.push({ nome: p.nome_exibicao, ibge6: p.ibge6_clean, val: num, fmt: num.toLocaleString('pt-BR', { minimumFractionDigits: dec, maximumFractionDigits: dec }) + (def.unidade ? ' ' + def.unidade : '') });
        } else if (raw !== null && raw !== undefined && raw !== '') {
          rows.push({ nome: p.nome_exibicao, ibge6: p.ibge6_clean, val: typeof raw === 'boolean' ? (raw ? 1 : 0) : 0, fmt: String(raw === true ? 'Sim' : (raw === false ? 'Não' : raw)) });
        }
      });
      if (def.tipo === 'continuo') {
        rows.sort((a, b) => menorMelhor ? (a.val - b.val) : (b.val - a.val));
      } else {
        rows.sort((a, b) => a.nome.localeCompare(b.nome, 'pt-BR'));
      }
    }

    if (!rows.length) {
      listaEl.innerHTML = `<div class="text-slate-500 text-center py-4">Sem dados numéricos para classificar neste recorte.</div>`;
      return;
    }

    listaEl.innerHTML = rows.slice(0, 60).map((r, i) => `
      <button type="button" onclick="window.focarMunicipioAbaMapas('${String(r.nome).replace(/'/g, "\\'")}')" class="w-100 d-flex align-items-center justify-content-between gap-2 px-2 py-1.5 rounded-lg border border-slate-100 hover:bg-orange-50/70 text-start transition-colors">
        <span class="d-flex align-items-center gap-2 min-w-0">
          <span class="text-[10px] font-black text-slate-400 w-5 text-end flex-shrink-0">${i + 1}º</span>
          <span class="font-bold text-slate-800 truncate">${esc(r.nome)}</span>
        </span>
        <span class="font-black text-[#c2410c] flex-shrink-0">${esc(r.fmt)}</span>
      </button>
    `).join('') + (rows.length > 60 ? `<div class="text-[10px] text-slate-400 text-center pt-1">Exibindo os 60 primeiros de ${rows.length} municípios</div>` : '');
  }

  window.mapasToggleRankingPanel = function (forcar) {
    const panel = document.getElementById('mapas_ranking_panel');
    if (!panel) return;
    const abrir = typeof forcar === 'boolean' ? forcar : panel.classList.contains('d-none');
    panel.classList.toggle('d-none', !abrir);
    if (abrir) renderizarRankingPanelMapas();
  };

  window.abrirAbaMapasComRecorte = function (opts = {}) {
    if (typeof window.navegarParaAba === 'function') {
      window.navegarParaAba('Mapas');
    }
    const aplicar = () => {
      if (ESTADO.recorte !== 'pe' && typeof window.selecionarRecorteAbaMapas === 'function') {
        window.selecionarRecorteAbaMapas('pe');
      }
      if (opts.modo === 'habitacao') {
        const selDom = document.getElementById('mapas_oh_dominio');
        if (selDom && opts.dominio) selDom.value = opts.dominio;
        const selQ = document.getElementById('mapas_oh_quintil');
        if (selQ && opts.quintil) selQ.value = opts.quintil;
        const selHabQ = document.getElementById('mapas_hab_quintil');
        if (selHabQ && opts.sehabQuintil) selHabQ.value = opts.sehabQuintil;
      }
      if (opts.modo && typeof window.alternarModoAbaMapas === 'function') {
        window.alternarModoAbaMapas(opts.modo);
      }
      if (opts.modo === 'geral' && opts.baseModo && typeof window.selecionarBaseMapaGeral === 'function') {
        window.selecionarBaseMapaGeral(opts.baseModo);
      }
      if (opts.modo === 'redes' && opts.lente && typeof window.mapasRedesSelecionarLente === 'function') {
        window.mapasRedesSelecionarLente(opts.lente);
      }
      if (opts.regTipo === 'rd' && opts.regNome) {
        const selRD = document.getElementById('mapas_filtro_rd');
        if (selRD) selRD.value = opts.regNome;
        window.filtrarRDAbaMapas(opts.regNome);
      } else if (Array.isArray(opts.ibges) && opts.ibges.length) {
        ESTADO.rdFiltro = '';
        const selRD = document.getElementById('mapas_filtro_rd');
        if (selRD) selRD.value = '';
        ESTADO.recorteCustom = {
          tipo: opts.regTipo || 'regiao',
          tipoLabel: opts.regTipoLabel || 'Recorte',
          nome: opts.regNome || 'Região selecionada',
          ibgesSet: new Set(opts.ibges.map(x => String(x)))
        };
        const pill = document.getElementById('mapas_recorte_custom_pill');
        const lbl = document.getElementById('mapas_recorte_custom_label');
        if (lbl) lbl.textContent = `${ESTADO.recorteCustom.tipoLabel}: ${ESTADO.recorteCustom.nome}`;
        if (pill) pill.classList.remove('d-none');
        aplicarFiltroTerritorialAtual();
      }
    };

    if (ESTADO.mapa && ESTADO.geoJSONBase) {
      setTimeout(aplicar, 120);
    } else {
      window.iniciarModuloMapas();
      let tentativas = 0;
      const timer = setInterval(() => {
        tentativas += 1;
        if ((ESTADO.mapa && ESTADO.geoJSONBase) || tentativas > 25) {
          clearInterval(timer);
          if (ESTADO.mapa && ESTADO.geoJSONBase) aplicar();
        }
      }, 200);
    }
  };

  window.iniciarModuloMapas = function () {
    if (!ESTADO.iniciado) {
      ESTADO.iniciado = true;
    }
    iniciarMapaInstance();
  };

  window.redimensionarMapaGeral = function () {
    if (ESTADO.mapa && typeof ESTADO.mapa.resize === 'function') {
      ESTADO.mapa.resize();
    }
  };
})();
