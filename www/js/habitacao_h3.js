// www/js/habitacao_h3.js
// Camada territorial de Habitação (malha H3 de renda + locais georreferenciados)
// Compartilhada entre Programas (Habitação) e Mapas (modo Habitação).

(function () {
  const ZOOM_MIN_HEXAGONOS = 10;
  const SEM_POPULACAO = '#cbd5e1';
  const SEM_RENDA = '#6b21a8';

  const CORES_QUINTIL = {
    1: '#dc2626', // Q1 - menor renda
    2: '#ea580c', // Q2
    3: '#f59e0b', // Q3
    4: '#0d9488', // Q4
    5: '#1d4ed8'  // Q5 - maior renda
  };

  const ROTULOS_CENARIO = {
    ativo: 'Concluídas ou em execução',
    carteira: 'Carteira completa'
  };

  const CACHE = {
    promessa: null,
    dados: null,
    promessaGeo: null,
    geoHex: null
  };

  function esc(str) {
    return String(str == null ? '' : str)
      .replace(/&/g, '&amp;')
      .replace(/</g, '&lt;')
      .replace(/>/g, '&gt;')
      .replace(/"/g, '&quot;')
      .replace(/'/g, '&#39;');
  }

  function fmtInt(val) {
    if (val === null || val === undefined || isNaN(Number(val))) return '-';
    return Math.round(Number(val)).toLocaleString('pt-BR');
  }

  function fmtNum(val, dec = 2) {
    if (val === null || val === undefined || isNaN(Number(val))) return '-';
    return Number(val).toLocaleString('pt-BR', {
      minimumFractionDigits: dec,
      maximumFractionDigits: dec
    });
  }

  function fmtMoeda(val) {
    if (val === null || val === undefined || isNaN(Number(val))) return '-';
    return 'R$ ' + Number(val).toLocaleString('pt-BR', {
      minimumFractionDigits: 2,
      maximumFractionDigits: 2
    });
  }

  async function fetchJsonSeguro(url) {
    const fn = typeof window.fetchSeguro === 'function' ? window.fetchSeguro : fetch;
    const res = await fn(url);
    if (!res || !res.ok) {
      throw new Error(`Falha ao carregar ${url} (${res ? res.status : 'sem resposta'})`);
    }
    return res.json();
  }

  function mostrarEstado(map, mensagem, repetir, painel) {
    const container = map.getContainer();
    container.querySelector('.hab-h3-estado')?.remove();
    if (!mensagem) return;
    const aviso = document.createElement('div');
    aviso.className = 'hab-h3-estado';
    aviso.setAttribute('role', repetir ? 'alert' : 'status');
    aviso.textContent = mensagem;
    if (repetir) {
      const botao = document.createElement('button');
      botao.type = 'button';
      botao.className = 'btn btn-sm btn-outline-dark rounded-pill';
      botao.textContent = 'Tentar novamente';
      botao.onclick = repetir;
      aviso.append(botao);
    }
    container.append(aviso);
    if (painel) {
      const copia = aviso.cloneNode(true);
      copia.querySelector('button').onclick = repetir;
      painel.replaceChildren(copia);
    }
  }

  // Carga leve inicial: apenas dados tabulares e pontos (~sem GeoJSON pesado)
  async function carregarDados() {
    if (CACHE.dados) return CACHE.dados;
    if (CACHE.promessa) return CACHE.promessa;

    const bp = window.basePath || '';
    const urlApi = `${bp}/api/habitacao/h3`.replace(/\/+/g, '/');

    CACHE.promessa = fetchJsonSeguro(urlApi + '?parte=resumo')
      .then((apiData) => {
        if (!apiData ||
            !['pontos', 'municipios', 'quintis'].every(k => Array.isArray(apiData[k]) && apiData[k].length)) {
          throw new Error('Dados de habitação incompletos.');
        }
        CACHE.dados = {
          hexagonos: apiData.hexagonos,
          pontos: Array.isArray(apiData.pontos) ? apiData.pontos : [],
          municipios: Array.isArray(apiData.municipios) ? apiData.municipios : [],
          quintis: Array.isArray(apiData.quintis) ? apiData.quintis : [],
          fontes: Array.isArray(apiData.fontes) ? apiData.fontes : []
        };
        return CACHE.dados;
      })
      .catch((err) => {
        CACHE.promessa = null;
        throw err;
      });

    return CACHE.promessa;
  }

  function calcularBboxFeature(feat) {
    const ring = feat && feat.geometry && feat.geometry.coordinates && feat.geometry.coordinates[0];
    if (!Array.isArray(ring) || !ring.length) return null;
    let minX = Infinity, minY = Infinity, maxX = -Infinity, maxY = -Infinity;
    for (let i = 0; i < ring.length; i++) {
      const pt = ring[i];
      if (pt[0] < minX) minX = pt[0];
      if (pt[1] < minY) minY = pt[1];
      if (pt[0] > maxX) maxX = pt[0];
      if (pt[1] > maxY) maxY = pt[1];
    }
    return [minX, minY, maxX, maxY];
  }

  // Uma célula pode cruzar limites da grade. Deduplicar antes de enviar ao mapa.
  function percorrerGrade([oeste, sul, leste, norte], visitar) {
    for (let x = Math.floor(oeste * 10); x <= Math.floor(leste * 10); x++) {
      for (let y = Math.floor(sul * 10); y <= Math.floor(norte * 10); y++) {
        visitar(x + ':' + y);
      }
    }
  }

  async function carregarAtributos() {
    const dados = await carregarDados();
    if (dados.hexagonos) return dados.hexagonos;
    const url = ((window.basePath || '') + '/api/habitacao/h3?parte=hexagonos').replace(/\/+/g, '/');
    const { hexagonos } = await fetchJsonSeguro(url);
    if (!hexagonos) throw new Error('Atributos ausentes.');
    dados.hexagonos = hexagonos;
    return hexagonos;
  }

  // Carga sob demanda da malha H3 apenas quando o usuário aproxima o zoom (>= 10)
  async function carregarMalhaHexagonos() {
    if (CACHE.geoHex) return CACHE.geoHex;
    if (CACHE.promessaGeo) return CACHE.promessaGeo;

    const bp = window.basePath || '';
    const urlGeo = `${bp}/api/data/geojson/renda_h3_res8_pe.geojson`.replace(/\/+/g, '/');

    CACHE.promessaGeo = Promise.all([
      carregarAtributos(),
      fetchJsonSeguro(urlGeo)
    ])
      .then(([hexMap, geoData]) => {
        const indice = new Map();
        const features = (geoData && Array.isArray(geoData.features)) ? geoData.features : [];
        if (!features.length) throw new Error('Malha de renda vazia.');

        for (let i = 0; i < features.length; i++) {
          const feat = features[i];
          const props = feat.properties || {};
          const idHex = String(props.id_hex || '');
          const h = hexMap[idHex];
          if (!h) throw new Error('Malha de renda incompatível com a base habitacional.');
          props.id_hex = idHex;
          props.quintil = h.quintil != null ? Number(h.quintil) : 0;
          props.sem_renda = !props.quintil && Number(props.pop_ph) > 0;
          props.locais_ativo = Number(h.locais_ativo || 0);
          props.registros_ativo = Number(h.registros_ativo || 0);
          props.proximo_ativo = Boolean(h.proximo_ativo);
          props.lacuna_q1_ativo = Boolean(h.lacuna_q1_ativo);
          props.locais_carteira = Number(h.locais_carteira || 0);
          props.registros_carteira = Number(h.registros_carteira || 0);
          props.proximo_carteira = Boolean(h.proximo_carteira);
          props.lacuna_q1_carteira = Boolean(h.lacuna_q1_carteira);
          feat.properties = props;
          feat._bbox = calcularBboxFeature(feat);
          if (feat._bbox) percorrerGrade(feat._bbox, chave => {
            if (!indice.has(chave)) indice.set(chave, []);
            indice.get(chave).push(feat);
          });
        }

        CACHE.indice = indice;
        CACHE.geoHex = { type: 'FeatureCollection', features };
        return CACHE.geoHex;
      })
      .catch((err) => {
        CACHE.promessaGeo = null;
        throw err;
      });

    return CACHE.promessaGeo;
  }

  function agruparPontosLocais(pontos, cenario, hexagonosMap) {
    const apenasAtivos = cenario === 'ativo';
    const hexMap = hexagonosMap || (CACHE.dados && CACHE.dados.hexagonos) || {};
    const porLocal = new Map();

    (pontos || []).forEach((p) => {
      const ativo = p.ativo === true || p.ativo === 1 || String(p.ativo).toLowerCase() === 'true';
      if (apenasAtivos && !ativo) return;

      const lon = Number(p.longitude);
      const lat = Number(p.latitude);
      if (!isFinite(lon) || !isFinite(lat)) return;

      const idLocal = String(p.id_local || `${lat.toFixed(7)}_${lon.toFixed(7)}`);
      if (!porLocal.has(idLocal)) {
        const idHex = String(p.id_hex || '');
        const hexInfo = hexMap[idHex] || {};
        porLocal.set(idLocal, {
          id_local: idLocal,
          id_hex: idHex,
          quintil: Number(p.quintil ?? hexInfo.quintil ?? 0),
          municipio: p.municipio || '-',
          ibge7: String(p.ibge7 || ''),
          ibge7_hex: String(p.ibge7_hex || ''),
          lon,
          lat,
          registros: 0,
          ativos: 0,
          fontes: new Set(),
          iniciativas: new Set(),
          localidades: new Set(),
          statusSet: new Set()
        });
      }

      const item = porLocal.get(idLocal);
      item.registros += 1;
      if (ativo) item.ativos += 1;
      if (p.fonte) item.fontes.add(String(p.fonte));
      if (p.iniciativa) item.iniciativas.add(String(p.iniciativa));
      if (p.localidade) item.localidades.add(String(p.localidade));
      if (p.status) item.statusSet.add(String(p.status));
    });

    const features = [];
    porLocal.forEach((item) => {
      features.push({
        type: 'Feature',
        geometry: {
          type: 'Point',
          coordinates: [item.lon, item.lat]
        },
        properties: {
          id_local: item.id_local,
          id_hex: item.id_hex,
          quintil: item.quintil,
          municipio: item.municipio,
          ibge7: item.ibge7,
          ibge7_hex: item.ibge7_hex,
          registros: item.registros,
          ativos: item.ativos,
          fontes: Array.from(item.fontes).join(', ') || '-',
          iniciativas: Array.from(item.iniciativas).join(', ') || '-',
          localidades: Array.from(item.localidades).slice(0, 3).join(' | ') || 'Localidade não informada',
          status: Array.from(item.statusSet).join(', ') || 'Sem status'
        }
      });
    });

    return { type: 'FeatureCollection', features };
  }

  async function sincronizarHexagonosViewport(map) {
    if (!map || !map.getSource('hab_h3_hex_src')) return;
    const cfg = map._habH3Config || {};
    const layersHex = ['hab_h3_hex_fill', 'hab_h3_hex_line', 'hab_h3_hex_hover'];

    if (!cfg.visivel || map.getZoom() < ZOOM_MIN_HEXAGONOS) {
      mostrarEstado(map);
      cfg.falhaMalha = false;
      layersHex.forEach((id) => {
        if (map.getLayer(id)) map.setLayoutProperty(id, 'visibility', 'none');
      });
      const src = map.getSource('hab_h3_hex_src');
      if (src && map._habH3TemDados) {
        src.setData({ type: 'FeatureCollection', features: [] });
        map._habH3TemDados = false;
        map._habArea = null;
      }
      return;
    }

    if (cfg.falhaMalha || cfg.carregando) return;
    cfg.carregando = true;
    try {
      if (!CACHE.geoHex) mostrarEstado(map, 'Carregando a malha de renda…');
      await carregarMalhaHexagonos();
      if (cfg !== map._habH3Config || map.getZoom() < ZOOM_MIN_HEXAGONOS) return;
      mostrarEstado(map);

      const b = map.getBounds();
      const pad = 0.03;
      const west = b.getWest() - pad;
      const south = b.getSouth() - pad;
      const east = b.getEast() + pad;
      const north = b.getNorth() + pad;

      const area = map._habArea;
      const src = map.getSource('hab_h3_hex_src');
      if (src && !(area && area.src === src && area.west <= b.getWest() &&
          area.south <= b.getSouth() && area.east >= b.getEast() && area.north >= b.getNorth())) {
        const visiveis = new Set();
        percorrerGrade([west, south, east, north], chave => {
          for (const f of CACHE.indice.get(chave) || []) {
            const bb = f._bbox;
            if (bb[2] >= west && bb[0] <= east && bb[3] >= south && bb[1] <= north) visiveis.add(f);
          }
        });
        src.setData({ type: 'FeatureCollection', features: [...visiveis] });
        map._habArea = { src, west, south, east, north };
        map._habH3TemDados = true;
      }
      layersHex.forEach((id) => {
        if (map.getLayer(id)) map.setLayoutProperty(id, 'visibility', 'visible');
      });
    } catch (err) {
      if (cfg !== map._habH3Config || map.getZoom() < ZOOM_MIN_HEXAGONOS) return;
      cfg.falhaMalha = true;
      mostrarEstado(map, 'Não foi possível carregar a malha de renda.', () => {
        cfg.falhaMalha = false;
        sincronizarHexagonosViewport(map);
      });
      console.error('[Habitação H3] Erro ao carregar malha de hexágonos:', err);
    } finally {
      cfg.carregando = false;
    }
  }

  function focarMunicipio(map, bounds) {
    const camera = map.cameraForBounds(bounds, { padding: 40, maxZoom: 12 });
    if (!camera) return;
    map.getContainer().scrollIntoView({ block: 'center', behavior: 'smooth' });
    map.easeTo({ ...camera, zoom: Math.max(ZOOM_MIN_HEXAGONOS + 0.5, camera.zoom) });
  }

  function alvoMapa(map, ponto) {
    if (!map._habH3Config?.visivel) return null;
    const layers = ['hab_h3_pts_circle', 'hab_h3_hex_fill'].filter(id => map.getLayer(id));
    return layers.length ? map.queryRenderedFeatures(ponto, { layers })[0] : null;
  }

  function registrarDetalhes(map) {
    const hover = new maplibregl.Popup({ closeButton: false, closeOnClick: false, offset: 12, className: 'hab-previa' });
    const detalhe = new maplibregl.Popup({ closeOnClick: false, offset: 10, className: 'hab-detalhe' });
    let idAtual = '';
    function destacar(id) {
      if (id === idAtual) return;
      idAtual = id;
      if (map.getLayer('hab_h3_hex_hover')) map.setFilter('hab_h3_hex_hover', ['==', ['get', 'id_hex'], id]);
    }
    function limpar() {
      hover.remove();
      destacar('');
      map.getCanvas().style.cursor = '';
    }
    function exibir(e, fixar) {
      if (!map._habH3Config?.visivel || (!fixar && detalhe.isOpen())) return;
      const alvo = alvoMapa(map, e.point);
      if (fixar) detalhe.remove();
      if (!alvo) return limpar();
      const ponto = alvo.layer.id === 'hab_h3_pts_circle';
      const p = alvo.properties;
      if (fixar) hover.remove();
      destacar(ponto ? '' : p.id_hex);
      map.getCanvas().style.cursor = 'pointer';
      const html = ponto ? formatarTooltipPonto(p) : formatarTooltipHex(p, map._habH3Config.cenario);
      const popup = fixar ? detalhe : hover;
      popup.setMaxWidth(Math.min(290, map.getContainer().clientWidth - 16) + 'px')
        .setLngLat(e.lngLat).setHTML(html).addTo(map);
      if (fixar) {
        const fechar = popup.getElement().querySelector('button');
        fechar?.setAttribute('aria-label', 'Fechar detalhes');
        const largura = map.getContainer().clientWidth;
        const altura = map.getContainer().clientHeight;
        if (Math.min(e.point.x, largura - e.point.x) < 150 || Math.max(e.point.y, altura - e.point.y) < 220) {
          map.easeTo({ center: e.lngLat, offset: [0, altura * .18], duration: 250 });
        }
      }
    }
    detalhe.on('close', limpar);
    map._habLimpar = () => { detalhe.remove(); limpar(); };
    map.on('click', e => exibir(e, true));
    map.on('mousemove', e => exibir(e, false));
    map.on('mouseout', () => { if (map._habH3Config?.visivel && !detalhe.isOpen()) limpar(); });
    map.on('zoomstart', map._habLimpar);
  }

  function garantirCamadasMapLibre(map, dados, opts = {}) {
    if (!map || !dados) return;
    const cenario = opts.cenario === 'carteira' ? 'carteira' : 'ativo';
    const ptsFC = agruparPontosLocais(dados.pontos, cenario, dados.hexagonos);

    if (!map.getSource('hab_h3_hex_src')) {
      map.addSource('hab_h3_hex_src', {
        type: 'geojson',
        data: { type: 'FeatureCollection', features: [] }
      });
    }
    if (!map.getSource('hab_h3_pts_src')) {
      map.addSource('hab_h3_pts_src', {
        type: 'geojson',
        data: ptsFC
      });
    } else {
      map.getSource('hab_h3_pts_src').setData(ptsFC);
    }

    const beforeId = opts.beforeId && map.getLayer(opts.beforeId) ? opts.beforeId : undefined;

    if (!map.getLayer('hab_h3_hex_fill')) {
      map.addLayer({
        id: 'hab_h3_hex_fill',
        type: 'fill',
        source: 'hab_h3_hex_src',
        minzoom: ZOOM_MIN_HEXAGONOS,
        layout: { visibility: 'none' },
        paint: {
          'fill-color': '#e2e8f0',
          'fill-opacity': 0.72
        }
      }, beforeId);
    }

    if (!map.getLayer('hab_h3_hex_line')) {
      map.addLayer({
        id: 'hab_h3_hex_line',
        type: 'line',
        source: 'hab_h3_hex_src',
        minzoom: ZOOM_MIN_HEXAGONOS,
        layout: { visibility: 'none' },
        paint: {
          'line-color': '#94a3b8',
          'line-width': 0.35,
          'line-opacity': 0.45
        }
      }, beforeId);
    }

    if (!map.getLayer('hab_h3_hex_hover')) {
      map.addLayer({
        id: 'hab_h3_hex_hover',
        type: 'line',
        source: 'hab_h3_hex_src',
        minzoom: ZOOM_MIN_HEXAGONOS,
        layout: { visibility: 'none' },
        paint: {
          'line-color': '#0f172a',
          'line-width': 2
        },
        filter: ['==', ['get', 'id_hex'], '']
      });
    }

    if (!map.getLayer('hab_h3_pts_circle')) {
      map.addLayer({
        id: 'hab_h3_pts_circle',
        type: 'circle',
        source: 'hab_h3_pts_src',
        layout: { visibility: 'none' },
        paint: {
          'circle-radius': ['interpolate', ['linear'], ['zoom'], 6, 4.5, 10, 6.8, 13, 9],
          'circle-color': [
            'match',
            ['get', 'quintil'],
            1, CORES_QUINTIL[1],
            2, CORES_QUINTIL[2],
            3, CORES_QUINTIL[3],
            4, CORES_QUINTIL[4],
            5, CORES_QUINTIL[5],
            '#64748b'
          ],
          'circle-stroke-color': '#ffffff',
          'circle-stroke-width': 1.8,
          'circle-opacity': 0.95
        }
      });
    }

    if (!map._habH3MoveBound) {
      map._habH3MoveBound = true;
      registrarDetalhes(map);
      map.on('moveend', () => {
        if (map._habH3Config && map._habH3Config.visivel) {
          sincronizarHexagonosViewport(map);
        }
      });
    }
  }

  function atualizarCamadasMapLibre(map, dados, opts = {}) {
    if (!map) return;
    const visivel = opts.visivel !== false;
    const cenario = opts.cenario === 'carteira' ? 'carteira' : 'ativo';
    const apenasLacunasQ1 = Boolean(opts.apenasLacunasQ1);
    const mostrarPontos = opts.mostrarPontos !== false;

    map._habLimpar?.();
    map._habH3Config = { visivel, cenario, apenasLacunasQ1, mostrarPontos };

    if (!visivel) {
      mostrarEstado(map);
      ['hab_h3_hex_fill', 'hab_h3_hex_line', 'hab_h3_hex_hover', 'hab_h3_pts_circle'].forEach((id) => {
        if (map.getLayer(id)) map.setLayoutProperty(id, 'visibility', 'none');
      });
      return;
    }

    if (dados && map.getSource('hab_h3_pts_src')) {
      map.getSource('hab_h3_pts_src').setData(agruparPontosLocais(dados.pontos, cenario, dados.hexagonos));
    }

    if (map.getLayer('hab_h3_pts_circle')) {
      map.setLayoutProperty('hab_h3_pts_circle', 'visibility', mostrarPontos ? 'visible' : 'none');
    }

    const campoLacuna = cenario === 'carteira' ? 'lacuna_q1_carteira' : 'lacuna_q1_ativo';
    if (map.getLayer('hab_h3_hex_fill')) {
      if (apenasLacunasQ1) {
        map.setPaintProperty('hab_h3_hex_fill', 'fill-color', [
          'case',
          ['==', ['get', campoLacuna], true], '#be123c',
          ['get', 'sem_renda'], SEM_RENDA,
          ['==', ['get', 'quintil'], 0], SEM_POPULACAO,
          '#fff'
        ]);
        map.setPaintProperty('hab_h3_hex_fill', 'fill-opacity', [
          'case',
          ['==', ['get', campoLacuna], true], 0.85,
          ['get', 'sem_renda'], 0.8,
          ['==', ['get', 'quintil'], 0], 0.4,
          0.14
        ]);
      } else {
        map.setPaintProperty('hab_h3_hex_fill', 'fill-color', [
          'match',
          ['get', 'quintil'],
          1, CORES_QUINTIL[1],
          2, CORES_QUINTIL[2],
          3, CORES_QUINTIL[3],
          4, CORES_QUINTIL[4],
          5, CORES_QUINTIL[5],
          ['case', ['get', 'sem_renda'], SEM_RENDA, SEM_POPULACAO]
        ]);
        map.setPaintProperty('hab_h3_hex_fill', 'fill-opacity', [
          'case',
          ['>', ['get', 'quintil'], 0], 0.72,
          ['get', 'sem_renda'], 0.8,
          0.18
        ]);
      }
    }

    sincronizarHexagonosViewport(map);
  }

  function formatarTooltipHex(props, cenario) {
    const cen = cenario === 'carteira' ? 'carteira' : 'ativo';
    const q = Number(props.quintil || 0);
    const qLabel = q >= 1 && q <= 5 ? `Q${q}` : Number(props.pop_ph) > 0 ? 'Renda indisponível' : 'Sem população';
    const locais = cen === 'carteira' ? Number(props.locais_carteira || 0) : Number(props.locais_ativo || 0);
    const regs = cen === 'carteira' ? Number(props.registros_carteira || 0) : Number(props.registros_ativo || 0);
    const proximo = cen === 'carteira' ? Boolean(props.proximo_carteira) : Boolean(props.proximo_ativo);
    const lacuna = cen === 'carteira' ? Boolean(props.lacuna_q1_carteira) : Boolean(props.lacuna_q1_ativo);

    let proxTexto = 'Sem local próximo';
    if (locais > 0) proxTexto = 'Com local na célula';
    else if (proximo) proxTexto = 'Vizinho imediato com local';

    const rendaTxt = props.avg_inc_resp != null && props.avg_inc_resp !== ''
      ? fmtMoeda(props.avg_inc_resp)
      : 'Não informada';

    return `
      <div class="p-1 text-xs" style="min-width:225px;">
        <div class="d-flex justify-content-between align-items-center gap-2 mb-1">
          <strong class="text-slate-900">${esc(props.name_muni || '-')}</strong>
          <span class="badge ${q === 1 ? 'bg-danger' : 'bg-secondary'} text-[10px]">${esc(qLabel)}</span>
        </div>
        <div class="text-[11px] text-slate-500 mb-1.5">Célula ${esc(props.id_hex || '-')}</div>
        <div class="d-flex justify-content-between"><span>Renda média (entorno):</span><strong>${esc(rendaTxt)}</strong></div>
        <div class="d-flex justify-content-between"><span>Moradores estimados:</span><strong>${esc(fmtInt(props.pop_ph))}</strong></div>
        <div class="d-flex justify-content-between"><span>Locais / registros:</span><strong>${fmtInt(locais)} / ${fmtInt(regs)}</strong></div>
        <div class="d-flex justify-content-between"><span>Proximidade:</span><strong>${esc(proxTexto)}</strong></div>
        ${lacuna ? '<div class="mt-1.5 px-2 py-0.5 rounded bg-rose-50 text-rose-800 border border-rose-200 font-bold text-[10px] text-center">Lacuna em Q1 (sem local próximo)</div>' : ''}
      </div>
    `;
  }

  function formatarTooltipPonto(props) {
    const q = Number(props.quintil || 0);
    const qLabel = q >= 1 && q <= 5 ? `Q${q}` : 'Sem quintil';
    const qCor = CORES_QUINTIL[q] || '#64748b';
    return `
      <div class="p-1 text-xs" style="min-width:225px;">
        <div class="d-flex justify-content-between align-items-center gap-2 mb-1">
          <strong class="text-slate-900">${esc(props.municipio || '-')}</strong>
          <span class="badge text-white text-[10px]" style="background-color:${qCor};">${esc(qLabel)}</span>
        </div>
        <div class="fw-bold text-slate-700 mb-1">${esc(props.localidades || '-')}</div>
        <div class="text-[11px] text-slate-600 mb-1">${esc(props.iniciativas || '-')}</div>
        <div class="d-flex justify-content-between"><span>Fonte:</span><strong>${esc(props.fontes || '-')}</strong></div>
        <div class="d-flex justify-content-between"><span>Status:</span><strong>${esc(props.status || '-')}</strong></div>
        <div class="d-flex justify-content-between"><span>Registros no local:</span><strong>${fmtInt(props.registros)}</strong></div>
      </div>
    `;
  }

  function obterResumoQuintis(dados, cenario, recorte) {
    const cen = cenario === 'carteira' ? 'carteira' : 'ativo';
    const rec = recorte === 'municipios_com_local' ? 'municipios_com_local' : 'PE';
    return (dados.quintis || [])
      .filter((r) => String(r.cenario) === cen && String(r.recorte) === rec)
      .sort((a, b) => Number(a.quintil) - Number(b.quintil));
  }

  function obterTopLacunasMunicipios(dados, cenario, limite = 8, comLocal = false) {
    const campoPop = cenario === 'carteira' ? 'pop_lacuna_carteira' : 'pop_lacuna_ativo';
    const campoLocais = cenario === 'carteira' ? 'locais_carteira' : 'locais_ativo';
    return (dados.municipios || [])
      .filter(m => !comLocal || Number(m[campoLocais]) > 0)
      .sort((a, b) => Number(b[campoPop] || 0) - Number(a[campoPop] || 0))
      .slice(0, limite)
      .map((m) => {
        const popQ1 = Number(m.pop_q1 || 0);
        const popLac = Number(m[campoPop] || 0);
        const pct = popQ1 > 0 ? `${fmtNum((popLac / popQ1) * 100, 1)}%` : 'Indisponível';
        return {
          ibge7: String(m.ibge7 || ''),
          municipio: m.municipio || '-',
          popLacuna: popLac,
          pctQ1: pct,
          locais: Number(m[campoLocais] || 0)
        };
      });
  }

  function montarLegendaHtml(apenasLacunasQ1, zoomAtual) {
    const q1 = CACHE.dados?.quintis.find(q => q.recorte === 'PE' && Number(q.quintil) === 1);
    const limite = q1?.renda_max != null ? 'até ' + fmtMoeda(q1.renda_max) : 'menor renda';
    const semQuintil = `
      <span><span class="inline-block w-2.5 h-2.5 rounded-sm me-1" style="background:${SEM_POPULACAO}"></span>Sem população</span>
      <span><span class="inline-block w-2.5 h-2.5 rounded-sm me-1" style="background:${SEM_RENDA}"></span>Renda indisponível</span>`;
    const avisoZoom = (zoomAtual != null && zoomAtual < ZOOM_MIN_HEXAGONOS)
      ? `<div class="w-100 text-[10px] text-amber-700 font-semibold mt-1"><svg class="aurora-icon me-1" aria-hidden="true"><use href="#icon-acao-expandir-tela"></use></svg>Aproxime o mapa ou selecione um município no ranking para ver os hexágonos de renda.</div>`
      : '';

    if (apenasLacunasQ1) {
      return `
        <div class="d-flex flex-wrap gap-2 text-[11px] text-slate-700">
          <span><span class="inline-block w-2.5 h-2.5 rounded-sm me-1" style="background:#be123c;"></span>Lacuna em Q1 (zoom ≥ ${ZOOM_MIN_HEXAGONOS})</span>
          <span><span class="inline-block w-2.5 h-2.5 rounded-full me-1" style="background:${CORES_QUINTIL[1]};"></span>Locais por quintil</span>
          ${semQuintil}${avisoZoom}
        </div>
      `;
    }
    return `
      <div class="d-flex flex-wrap gap-2 text-[11px] text-slate-700">
        <span><span class="inline-block w-2.5 h-2.5 rounded-full me-1" style="background:${CORES_QUINTIL[1]};"></span>Q1 (${limite})</span>
        <span><span class="inline-block w-2.5 h-2.5 rounded-full me-1" style="background:${CORES_QUINTIL[2]};"></span>Q2</span>
        <span><span class="inline-block w-2.5 h-2.5 rounded-full me-1" style="background:${CORES_QUINTIL[3]};"></span>Q3</span>
        <span><span class="inline-block w-2.5 h-2.5 rounded-full me-1" style="background:${CORES_QUINTIL[4]};"></span>Q4</span>
        <span><span class="inline-block w-2.5 h-2.5 rounded-full me-1" style="background:${CORES_QUINTIL[5]};"></span>Q5 (maior)</span>
        ${semQuintil}${avisoZoom}
      </div>
    `;
  }

  function montarResumoHtml(dados, opts = {}) {
    const cenario = opts.cenario === 'carteira' ? 'carteira' : 'ativo';
    const recorte = opts.recorte === 'municipios_com_local' ? 'municipios_com_local' : 'PE';
    const temaEscuro = Boolean(opts.temaEscuro);
    const onMunClick = opts.onMunClick || '';

    const quintis = obterResumoQuintis(dados, cenario, recorte);
    const q1 = quintis.find((q) => Number(q.quintil) === 1);
    const indiceQ1 = q1 && q1.indice != null ? fmtNum(q1.indice, 2) : '-';
    const total = quintis.reduce((s, q) => s + Number(q.locais), 0);
    const semProximidade = q1?.populacao > 0 && q1.pop_sem_proximidade != null
      ? fmtNum(100 * q1.pop_sem_proximidade / q1.populacao) + '%' : 'Indisponível';
    const universo = recorte === 'municipios_com_local' ? 'Municípios com local' : 'Pernambuco';
    const barra = (fracao, cor) => fracao == null ? '–' :
      `<span class="hab-barra" style="--valor:${100 * Number(fracao)}%;--cor:${cor}">${fmtNum(100 * fracao, 1)}%</span>`;
    const cobertura = dados.fontes.map(({ fonte, total }) => {
      const n = dados.pontos.filter(p => p.fonte === fonte).length;
      return `${esc(fonte)} (${fmtInt(n)} de ${fmtInt(total)} registros)`;
    }).join(' e ');

    const cardCls = temaEscuro
      ? 'p-2.5 rounded-xl bg-white/10 border border-white/15 text-slate-100'
      : 'p-2.5 rounded-xl bg-white border border-slate-200 text-slate-800';
    const subTxt = temaEscuro ? 'text-slate-300' : 'text-slate-500';
    const thCls = temaEscuro ? 'text-slate-300 border-white/15' : 'text-slate-500 border-slate-200';
    const tdCls = temaEscuro ? 'border-white/10 text-slate-100' : 'border-slate-100 text-slate-800';

    const linhasQuintis = quintis.map((q) => {
      const n = Number(q.quintil);
      const cor = CORES_QUINTIL[n] || '#94a3b8';
      const idx = q.indice != null ? fmtNum(q.indice, 2) : '-';
      return `
        <tr class="border-b ${tdCls}">
          <td class="py-1 fw-bold"><span class="inline-block w-2 h-2 rounded-sm me-1" style="background:${cor};"></span>Q${n}</td>
          <td class="py-1 text-end">${barra(q.fracao_locais, temaEscuro ? '#ff976d' : '#c2410c')}</td>
          <td class="py-1 text-end">${barra(q.fracao_pop, temaEscuro ? '#93c5fd' : '#0c2854')}</td>
          <td class="py-1 text-end fw-bold">${idx}</td>
        </tr>
      `;
    }).join('');

    const linhasLacunas = comLocal => obterTopLacunasMunicipios(dados, cenario, 8, comLocal).map((m) => {
      return `
        <tr class="border-b ${tdCls}">
          <td class="py-1 fw-semibold">${onMunClick ? `<button type="button" data-ibge="${esc(m.ibge7)}" onclick="${onMunClick}(this.dataset.ibge, this.textContent)">${esc(m.municipio)}</button>` : esc(m.municipio)}</td>
          <td class="py-1 text-end">${fmtInt(m.popLacuna)}</td>
          <td class="py-1 text-end">${esc(m.pctQ1)}</td>
          <td class="py-1 text-end">${fmtInt(m.locais)}</td>
        </tr>
      `;
    }).join('');

    return `
      <div class="hab-analise d-flex flex-column gap-2.5">
        <div class="${cardCls}">
          <strong>Distribuição por renda · ${universo}</strong>
          <div class="${subTxt}">${esc(ROTULOS_CENARIO[cenario])}</div>
          <div class="hab-metricas">
            <span><b>${fmtInt(total)}</b>Locais</span>
            <span><b>${fmtInt(q1?.locais)}</b>Locais em Q1</span>
            <span><b>${indiceQ1}</b>Índice Q1</span>
            <span><b>${semProximidade}</b>População de Q1 sem local próximo</span>
          </div>
          <table class="w-100 hab-quintis">
            <thead>
              <tr class="border-b ${thCls}">
                <th class="py-1">Faixa</th>
                <th class="py-1 text-end">Locais</th>
                <th class="py-1 text-end">Pop.</th>
                <th class="py-1 text-end">Índice</th>
              </tr>
            </thead>
            <tbody>${linhasQuintis}</tbody>
          </table>
          <div class="mt-2">Q1 reúne as áreas de menor renda. O índice divide a participação dos locais pela da população. Em 1, as duas são iguais.</div>
        </div>

        <div class="${cardCls}">
          <strong>Maiores lacunas em Q1</strong>
          <label class="hab-ranking"><input type="checkbox" ${opts.comLocal ? 'checked' : ''}> Só municípios com local</label>
          <div class="${subTxt} mb-1">Ranking <span class="hab-todos">estadual</span><span class="hab-com-local">dos municípios com local</span> por moradores de Q1 sem local próximo. Selecione o município para aproximar.</div>
          <table class="w-100">
            <thead>
              <tr class="border-b ${thCls}">
                <th class="py-1">Município</th>
                <th class="py-1 text-end">Morad.</th>
                <th class="py-1 text-end">% Q1</th>
                <th class="py-1 text-end">Locais</th>
              </tr>
            </thead>
            <tbody class="hab-todos">${linhasLacunas(false)}</tbody>
            <tbody class="hab-com-local">${linhasLacunas(true)}</tbody>
          </table>
        </div>

        <div class="${cardCls} ${subTxt} text-[10px] leading-relaxed">
          <strong class="${temaEscuro ? 'text-amber-300' : 'text-amber-800'}">Nota metodológica:</strong>
          A renda descreve o entorno (Censo 2022), sem identificar a renda dos beneficiários. A proximidade considera a própria célula e as vizinhas, sem medir atendimento, distância ou tempo de viagem.
          A ausência de ponto próximo pode refletir cadastro incompleto. Há registros agregados ou sem localização.
          ${cobertura ? `A carteira inclui pontos de ${cobertura}.` : 'Cobertura por fonte indisponível.'}
          Um local pode reunir vários registros. A contagem não mede famílias, unidades ou investimento.
        </div>
      </div>
    `;
  }

  window.AuroraHabitacaoH3 = {
    focarMunicipio,
    alvoMapa,
    mostrarEstado,
    ZOOM_MIN_HEXAGONOS,
    CORES_QUINTIL,
    ROTULOS_CENARIO,
    carregarDados,
    carregarMalhaHexagonos,
    agruparPontosLocais,
    garantirCamadasMapLibre,
    atualizarCamadasMapLibre,
    formatarTooltipHex,
    formatarTooltipPonto,
    obterResumoQuintis,
    obterTopLacunasMunicipios,
    montarLegendaHtml,
    montarResumoHtml
  };
})();
