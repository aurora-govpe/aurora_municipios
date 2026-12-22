// www/js/redes.js
// Módulo compartilhado "Pernambuco em Rede" (Abas Regiões e Mapas)

(function () {
  const CACHE = {
    municipios: null,
    municipiosMap: {},
    resumo: null,
    hospitaisGeoJSON: null,
    escolasGeoJSON: null,
    iesGeoJSON: null,
    recortes: {},
    comparadores: {},
    fichasRede: {}
  };

  const DIVISOES_OPCOES = [
    { key: 'rd', label: 'Região de Desenvolvimento (RD)', grupo: 'Estado de PE' },
    { key: 'r18i', label: 'Rede REGIC 2018 · Imediata', grupo: 'Redes Urbanas' },
    { key: 'r18r', label: 'Rede REGIC 2018 · Regional', grupo: 'Redes Urbanas' },
    { key: 'r11', label: 'Rede 2011 (REGIC 2007) · Imediata', grupo: 'Redes Urbanas' },
    { key: 'saude', label: 'Região de Saúde (GERES)', grupo: 'Estado de PE' },
    { key: 'macro', label: 'Macrorregião de Saúde', grupo: 'Estado de PE' },
    { key: 'gre', label: 'Gerência Regional de Educação (GRE)', grupo: 'Estado de PE' },
    { key: 'fiscal', label: 'Região Fiscal', grupo: 'Estado de PE' },
    { key: 'dro', label: 'Distrito Rodoviário (DRO)', grupo: 'Estado de PE' },
    { key: 'imediata', label: 'Região Geográfica Imediata (IBGE)', grupo: 'IBGE 2017' },
    { key: 'intermediaria', label: 'Região Geográfica Intermediária (IBGE)', grupo: 'IBGE 2017' },
    { key: 't_comercio_i', label: 'Temática Imediata · Comércio', grupo: 'Redes Temáticas' },
    { key: 't_saude_bm_i', label: 'Temática Imediata · Saúde Básica/Média', grupo: 'Redes Temáticas' },
    { key: 't_saude_alta_i', label: 'Temática Imediata · Saúde Alta Complex.', grupo: 'Redes Temáticas' },
    { key: 't_ensino_i', label: 'Temática Imediata · Ensino Superior', grupo: 'Redes Temáticas' },
    { key: 't_cultura_i', label: 'Temática Imediata · Cultura e Esporte', grupo: 'Redes Temáticas' },
    { key: 't_aeroporto_i', label: 'Temática Imediata · Aeroporto', grupo: 'Redes Temáticas' },
    { key: 't_transporte_i', label: 'Temática Imediata · Transporte Público', grupo: 'Redes Temáticas' },
    { key: 't_jornais_i', label: 'Temática Imediata · Jornais', grupo: 'Redes Temáticas' }
  ];

  const REDE_PALETTE = [
    '#ff5a26', '#2563eb', '#0d9488', '#d97706', '#7c3aed',
    '#db2777', '#059669', '#4f46e5', '#0284c7', '#b45309',
    '#9333ea', '#16a34a', '#dc2626', '#0891b2', '#65a30d',
    '#c026d3', '#ea580c', '#1d4ed8', '#0f766e', '#ca8a04',
    '#6d28d9', '#be185d', '#15803d', '#334155', '#475569'
  ];

  // Metadados didáticos completos para cada indicador das 6 lentes
  const INDICADORES_REDES_DEF = {
    // Lente 1: Redes & Hierarquia
    rede_imediata: {
      lente: 'redes',
      label: 'Redes Urbanas Imediatas (REGIC 2018)',
      tipo: 'categorico',
      unidade: '',
      o_que_mede: 'Agrupa os municípios conforme o polo imediato para onde a população se desloca para comércio, serviços e gestão.',
      como_ler: 'Cores iguais pertencem à mesma rede funcional (20 redes em PE + 5 polos externos). Compare com as 12 RDs administrativas.'
    },
    rede_regional: {
      lente: 'redes',
      label: 'Redes Urbanas Regionais (REGIC 2018)',
      tipo: 'categorico',
      unidade: '',
      o_que_mede: 'Subida na cadeia urbana até centros de nível Sub-Regional A ou superior em Pernambuco.',
      como_ler: 'Mostra grandes áreas de influência regional abaixo da Metrópole do Recife.'
    },
    hierarquia_2018: {
      lente: 'redes',
      label: 'Hierarquia Urbana REGIC (2018)',
      tipo: 'categorico',
      unidade: '',
      o_que_mede: 'Classificação oficial do IBGE do peso e comando de cada cidade na rede urbana brasileira.',
      como_ler: '1C (Metrópole), 2B/2C (Capitais Regionais), 3A/3B (Centros Sub-Regionais), 4A/4B (Centros de Zona) e 5 (Centros Locais).'
    },
    mudanca_2011_2018: {
      lente: 'redes',
      label: 'Mudanças de Rede (2011 → 2018)',
      tipo: 'booleano',
      unidade: '',
      o_que_mede: 'Compara a rede urbana imediata de 2018 (REGIC/IBGE) com a composição histórica de 2011.',
      como_ler: 'Laranja = município mudou de polo/rede entre 2011 e 2018; Azul = permaneceu na mesma rede.'
    },
    cgt: {
      lente: 'redes',
      label: 'Centralidade de Gestão (CGT · REGIC)',
      tipo: 'continuo',
      neg: false,
      unidade: 'pts',
      dec: 2,
      o_que_mede: 'Índice de Centralidade de Gestão do Território (REGIC/IBGE), medindo o poder de comando público e empresarial da cidade.',
      como_ler: 'Valores mais altos identificam os principais polos decisórios e de comando estadual e regional.'
    },
    indice_centralidade_interm_tempo: {
      lente: 'redes',
      label: 'Centralidade por Tempo (REGIC)',
      tipo: 'continuo',
      neg: false,
      unidade: '',
      dec: 3,
      o_que_mede: 'Centralidade de intermediação calculada pelo tempo rodoviário na rede urbana.',
      como_ler: 'Identifica entroncamentos e cidades-ponte estratégicas nos deslocamentos por tempo de viagem.'
    },
    indice_centralidade_interm_dist: {
      lente: 'redes',
      label: 'Centralidade por Distância (REGIC)',
      tipo: 'continuo',
      neg: false,
      unidade: '',
      dec: 3,
      o_que_mede: 'Centralidade de intermediação calculada pela distância rodoviária na rede urbana.',
      como_ler: 'Mostra os municípios que concentram rotas de passagem na malha viária estadual.'
    },

    // Lente 2: Acessibilidade & Isolamento
    dist_centro_3_mais_km: {
      lente: 'acessibilidade',
      label: 'Distância Rodoviária a Centro Nível 3+ (km)',
      tipo: 'continuo',
      neg: true,
      unidade: 'km',
      dec: 1,
      o_que_mede: 'Distância por rodovia da sede municipal até o centro urbano de nível Sub-Regional (3B) ou superior mais próximo.',
      como_ler: 'Tons mais escuros indicam maior distância. Municípios acima do limiar (60, 80 ou 100 km) são classificados como isolados. Fernando de Noronha não possui rota rodoviária.'
    },
    isolado_60km: {
      lente: 'acessibilidade',
      label: 'Municípios Isolados (>60 km de Centro 3+)',
      tipo: 'booleano',
      unidade: '',
      o_que_mede: 'Identifica municípios cuja população precisa percorrer mais de 60 km por rodovia para alcançar um polo estruturado (nível 3B+).',
      como_ler: 'Laranja = isolado (>60 km); Azul-claro = integrado (≤60 km); Creme = próprio centro 3+.'
    },
    bypass_centro_3_mais: {
      lente: 'acessibilidade',
      label: 'Passa por Centro Mais Próximo (Bypass)',
      tipo: 'booleano',
      unidade: '',
      o_que_mede: 'Identifica municípios que escolhem um centro nível 3+ mais distante, passando por outro centro do mesmo nível mais de 20 km mais perto.',
      como_ler: 'Âmbar = faz bypass (escolha pela oferta, não pela proximidade); Azul = vai ao polo mais próximo; Creme = próprio centro 3+.'
    },

    // Lente 3: Saúde & Equipamentos SUS
    leitos_sus_por_mil: {
      lente: 'saude',
      label: 'Leitos SUS por mil habitantes',
      tipo: 'continuo',
      neg: false,
      unidade: 'leitos/mil',
      dec: 2,
      o_que_mede: 'Oferta de leitos hospitalares vinculados ao SUS (CNES set/2026) por mil habitantes (Censo 2022).',
      como_ler: 'Concentração em polos regionais é esperada; zeros ou valores baixos em municípios distantes indicam dependência de deslocamento.'
    },
    taxa_icsap_10k: {
      lente: 'saude',
      label: 'Taxa ICSAP por 10 mil habitantes',
      tipo: 'continuo',
      neg: true,
      unidade: '/10k hab.',
      dec: 1,
      o_que_mede: 'Internações por Condições Sensíveis à Atenção Primária (SIH 2025) — hospitalizações que poderiam ser evitadas com atenção básica resolutiva.',
      como_ler: 'Valores maiores (vermelho/laranja) sinalizam maior pressão evitável sobre hospitais e possível fragilidade da atenção primária local.'
    },
    pct_icsap: {
      lente: 'saude',
      label: '% de Internações ICSAP no Total SUS',
      tipo: 'continuo',
      neg: true,
      unidade: '%',
      dec: 1,
      o_que_mede: 'Participação percentual das internações evitáveis (ICSAP) sobre o total de internações de residentes do município.',
      como_ler: 'Quanto menor o percentual, maior a resolutividade preventiva da atenção básica.'
    },
    retencao_local_pct: {
      lente: 'saude',
      label: '% Retenção Hospitalar Local (SIH 2025)',
      tipo: 'continuo',
      neg: false,
      unidade: '%',
      dec: 1,
      o_que_mede: 'Percentual das internações SUS de residentes atendidas em estabelecimentos dentro do próprio município (SIH/SUS 2025).',
      como_ler: 'Valores altos identificam polos resolutivos com oferta hospitalar local; valores baixos indicam deslocamento para polos.'
    },
    pct_parto_local: {
      lente: 'saude',
      label: '% Partos Realizados no Município (SUS)',
      tipo: 'continuo',
      neg: false,
      unidade: '%',
      dec: 1,
      o_que_mede: 'Percentual de partos SUS de residentes ocorridos em hospitais do próprio município (SIH 2025).',
      como_ler: 'Mostra onde há maternidade SUS resolutiva vs. dependência de deslocamento.'
    },
    pct_parto_ar_local: {
      lente: 'saude',
      label: '% Partos de Alto Risco Locais (SUS)',
      tipo: 'continuo',
      neg: false,
      unidade: '%',
      dec: 1,
      o_que_mede: 'Percentual de partos de alto risco de residentes atendidos no próprio município.',
      como_ler: 'Concentração nos polos com UTI neonatal/adulto é esperada; evidencia vazios obstétricos de alta complexidade.'
    },
    saude_m_tempo_med_min: {
      lente: 'saude',
      label: 'Tempo Médio até Internação — Média Complex. (min)',
      tipo: 'continuo',
      neg: true,
      unidade: 'min',
      dec: 0,
      o_que_mede: 'Tempo médio rodoviário percorrido pelos residentes até o hospital de internação em média complexidade (SIH 2025).',
      como_ler: 'Inclui 0 min para internações locais; Fernando de Noronha não se aplica (sem dado rodoviário).'
    },
    saude_a_tempo_med_min: {
      lente: 'saude',
      label: 'Tempo Médio até Internação — Alta Complex. (min)',
      tipo: 'continuo',
      neg: true,
      unidade: 'min',
      dec: 0,
      o_que_mede: 'Tempo médio rodoviário percorrido pelos residentes para internações de alta complexidade (SIH 2025).',
      como_ler: 'Evidencia os vazios assistenciais de alta complexidade no interior; Fernando de Noronha não se aplica.'
    },

    // Lente 5: Educação (Diferencial Aurora)
    mat_pres_por_10k_hab: {
      lente: 'educacao',
      label: 'Matrículas Ensino Superior Presencial / 10k hab.',
      tipo: 'continuo',
      neg: false,
      unidade: '/10k hab.',
      dec: 1,
      o_que_mede: 'Densidade de matrículas presenciais no Ensino Superior (Censo Superior 2024) por 10 mil habitantes (Censo 2022).',
      como_ler: 'Mede a capacidade real de retenção e formação presencial de talentos nos polos universitários.'
    },
    pct_sup_presencial: {
      lente: 'educacao',
      label: '% Ensino Superior Presencial (vs. EAD)',
      tipo: 'continuo',
      neg: false,
      unidade: '%',
      dec: 1,
      o_que_mede: 'Proporção das matrículas presenciais frente ao Ensino a Distância (EAD) no município.',
      como_ler: 'Municípios sem campus presencial tendem a depender quase 100% de polos EAD.'
    },
    n_ies_ofertantes: {
      lente: 'educacao',
      label: 'Nº de IES Ofertantes (Censo Superior 2024)',
      tipo: 'continuo',
      neg: false,
      unidade: 'IES',
      dec: 0,
      o_que_mede: 'Quantidade de Instituições de Ensino Superior com oferta ativa (presencial ou polo EAD) no município.',
      como_ler: 'Indica a capilaridade institucional do ensino superior.'
    },
    ideb_5ano: {
      lente: 'educacao',
      label: 'IDEB — Anos Iniciais (5º ano)',
      tipo: 'continuo',
      neg: false,
      unidade: 'nota',
      dec: 1,
      o_que_mede: 'Índice de Desenvolvimento da Educação Básica para o 5º ano do Ensino Fundamental.',
      como_ler: 'Notas mais altas (azul-marinho) indicam melhor combinação de fluxo escolar e aprendizado.'
    },
    ideb_9ano: {
      lente: 'educacao',
      label: 'IDEB — Anos Finais (9º ano)',
      tipo: 'continuo',
      neg: false,
      unidade: 'nota',
      dec: 1,
      o_que_mede: 'Índice de Desenvolvimento da Educação Básica para o 9º ano do Ensino Fundamental.',
      como_ler: 'Permite identificar gargalos de transição educacional dentro de cada rede urbana.'
    },

    // Lente 6: Economia & Infraestrutura (Diferencial Aurora)
    ibc_anatel: {
      lente: 'economia_infra',
      label: 'Índice Brasileiro de Conectividade (IBC Anatel)',
      tipo: 'continuo',
      neg: false,
      unidade: 'pts',
      dec: 1,
      o_que_mede: 'Indicador composto da Anatel (0 a 100) que mede cobertura 4G/5G, densidade de banda larga fixa, fibra óptica e estações.',
      como_ler: 'Valores baixos em municípios isolados (>60 km) sinalizam duplo gargalo: físico e digital.'
    },
    pct_agua_rede: {
      lente: 'economia_infra',
      label: '% Água na Rede — Famílias CadÚnico/MDS (08/2026)',
      tipo: 'continuo',
      neg: false,
      unidade: '%',
      dec: 1,
      o_que_mede: 'Proporção de famílias cadastradas no CadÚnico/MDS (competência 08/2026) com abastecimento de água via rede geral.',
      como_ler: 'Mede vulnerabilidade infraestrutural na base do CadÚnico (não confundir com cobertura universal do Censo 2022/SINISA).'
    },
    pct_esgoto_rede: {
      lente: 'economia_infra',
      label: '% Esgoto na Rede — Famílias CadÚnico/MDS (08/2026)',
      tipo: 'continuo',
      neg: false,
      unidade: '%',
      dec: 1,
      o_que_mede: 'Proporção de famílias cadastradas no CadÚnico/MDS (competência 08/2026) com esgotamento sanitário ligado à rede geral.',
      como_ler: 'Fonte: CadÚnico/MDS (08/2026). Valores mais altos indicam menor precariedade sanitária entre famílias vulneráveis.'
    },
    rais_empregos: {
      lente: 'economia_infra',
      label: 'Vínculos Formais (RAIS)',
      tipo: 'continuo',
      neg: false,
      unidade: 'vínculos',
      dec: 0,
      o_que_mede: 'Total de empregos formais ativos registrados na RAIS/MTE no município.',
      como_ler: 'Concentra-se nos polos econômicos e industriais/serviços de cada rede.'
    },
    rais_salario_medio: {
      lente: 'economia_infra',
      label: 'Salário Médio Formal (RAIS)',
      tipo: 'continuo',
      neg: false,
      unidade: 'R$',
      dec: 0,
      o_que_mede: 'Remuneração média mensal dos vínculos formais ativos (RAIS/MTE).',
      como_ler: 'Ajuda a distinguir polos de serviços qualificados/indústria de economias de menor remuneração.'
    },
    pct_dom_resp_mulher_2022: {
      lente: 'economia_infra',
      label: '% Domicílios com Responsável Mulher (2022)',
      tipo: 'continuo',
      neg: false,
      unidade: '%',
      dec: 1,
      o_que_mede: 'Participação de domicílios particulares permanentes cuja pessoa responsável é mulher (IBGE Censo 2022 / SIDRA 9880).',
      como_ler: 'Média estadual de 53,87%; apoia o desenho de políticas públicas com recorte de gênero.'
    },
    total_ativas: {
      lente: 'economia_infra',
      label: 'Empresas Ativas no Município',
      tipo: 'continuo',
      neg: false,
      unidade: 'empresas',
      dec: 0,
      o_que_mede: 'Estoque de CNPJs ativos (incluindo MEIs) sediados no município.',
      como_ler: 'Reflete a escala do tecido empresarial local.'
    },
    caged_saldo: {
      lente: 'economia_infra',
      label: 'Saldo de Empregos Formais (CAGED)',
      tipo: 'continuo',
      neg: false,
      unidade: 'vagas',
      dec: 0,
      o_que_mede: 'Diferença entre admissões e desligamentos no mercado de trabalho formal.',
      como_ler: 'Valores positivos indicam expansão recente de vagas formais.'
    }
  };

  function esc(str) {
    return String(str == null ? '' : str)
      .replace(/&/g, '&amp;')
      .replace(/</g, '&lt;')
      .replace(/>/g, '&gt;')
      .replace(/"/g, '&quot;')
      .replace(/'/g, '&#39;');
  }

  function fmtNum(v, dec = 0) {
    if (v === null || v === undefined || v === '' || isNaN(Number(v))) return 'n.d.';
    return Number(v).toLocaleString('pt-BR', { minimumFractionDigits: dec, maximumFractionDigits: dec });
  }

  async function fetchRedesJSON(path) {
    const bp = window.basePath || '';
    const urls = [
      `${bp}/api${path}`.replace(/\/+/g, '/'),
      `${bp}${path}`.replace(/\/+/g, '/')
    ];
    for (const u of urls) {
      try {
        const res = await window.fetchSeguro(u);
        if (res && res.ok) return await res.json();
      } catch (e) {
        console.warn('[Redes] Falha em', u, e);
      }
    }
    return null;
  }

  async function carregarMunicipiosRedes() {
    if (CACHE.municipios) return CACHE.municipios;
    const json = await fetchRedesJSON('/redes/municipios');
    if (json && Array.isArray(json.municipios)) {
      CACHE.municipios = json.municipios;
      CACHE.municipiosMap = {};
      json.municipios.forEach(m => {
        const ib = String(m.ibge6_clean || m.ibge6 || '').substring(0, 6);
        if (ib) CACHE.municipiosMap[ib] = m;
      });
    }
    return CACHE.municipios || [];
  }

  async function carregarResumoRedes() {
    if (CACHE.resumo) return CACHE.resumo;
    const json = await fetchRedesJSON('/redes/resumo');
    if (json?.redes?.length && !json.error) CACHE.resumo = json;
    return json;
  }

  async function carregarGeoJSONCamada(cacheKey, filename) {
    if (CACHE[cacheKey]) return CACHE[cacheKey];
    const bp = window.basePath || '';
    const urls = [
      `${bp}/api/data/geojson/${filename}`.replace(/\/+/g, '/'),
      `${bp}/data/geojson/${filename}`.replace(/\/+/g, '/')
    ];
    for (const u of urls) {
      try {
        const res = await window.fetchSeguro(u);
        if (res && res.ok) {
          const gj = await res.json();
          if (gj && Array.isArray(gj.features)) {
            CACHE[cacheKey] = gj;
            return gj;
          }
        }
      } catch (e) {
        console.warn(`[Redes] Falha ao carregar ${filename} em`, u, e);
      }
    }
    return { type: 'FeatureCollection', features: [] };
  }

  function carregarHospitaisSUSGeoJSON() {
    return carregarGeoJSONCamada('hospitaisGeoJSON', 'hospitais_sus_pe.geojson');
  }

  function carregarEscolasGeoJSON() {
    return carregarGeoJSONCamada('escolasGeoJSON', 'escolas_pe.geojson');
  }

  function carregarIESCampusGeoJSON() {
    return carregarGeoJSONCamada('iesGeoJSON', 'ies_campus_pe.geojson');
  }

  async function carregarComparadorDivisoes(a, b) {
    const key = `${a}|${b}`;
    if (CACHE.comparadores[key]) return CACHE.comparadores[key];
    const qs = new URLSearchParams({ a: a || 'rd', b: b || 'r18i' });
    const json = await fetchRedesJSON(`/redes/comparar-divisoes?${qs.toString()}`);
    if (json?.kpis && !json.error) CACHE.comparadores[key] = json;
    return json;
  }

  async function carregarFichaRede(rede) {
    if (CACHE.fichasRede[rede]) return CACHE.fichasRede[rede];
    const qs = new URLSearchParams({ rede: rede || 'Caruaru' });
    const json = await fetchRedesJSON(`/redes/ficha-rede?${qs.toString()}`);
    if (json?.resumo && !json.error) CACHE.fichasRede[rede] = json;
    return json;
  }

  async function carregarFluxosRedes(params) {
    const qs = new URLSearchParams();
    Object.keys(params || {}).forEach(k => {
      if (params[k] !== undefined && params[k] !== null && params[k] !== '') {
        qs.set(k, String(params[k]));
      }
    });
    return await fetchRedesJSON(`/redes/fluxos?${qs.toString()}`);
  }

  async function carregarRecorteRedes(tipo, valor) {
    const key = `${tipo}|${valor}`;
    if (CACHE.recortes[key]) return CACHE.recortes[key];
    const qs = new URLSearchParams({ tipo: tipo || 'rd', valor: valor || '' });
    const json = await fetchRedesJSON(`/redes/recorte?${qs.toString()}`);
    if (json) CACHE.recortes[key] = json;
    return json;
  }

  function gerarArcoCurvo(p1, p2, numPontos = 14) {
    const lon1 = Number(p1[0]), lat1 = Number(p1[1]);
    const lon2 = Number(p2[0]), lat2 = Number(p2[1]);
    const midLon = (lon1 + lon2) / 2;
    const midLat = (lat1 + lat2) / 2;
    const dLon = lon2 - lon1;
    const dLat = lat2 - lat1;
    const dist = Math.sqrt(dLon * dLon + dLat * dLat);
    if (!isFinite(dist) || dist < 0.001) return [[lon1, lat1], [lon2, lat2]];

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

  function construirCoresRedes(municipios, campo = 'rede_imediata') {
    const set = new Set();
    (municipios || []).forEach(m => {
      if (m[campo]) set.add(m[campo]);
    });
    const sorted = Array.from(set).sort((a, b) => String(a).localeCompare(String(b), 'pt-BR'));
    const map = {};
    sorted.forEach((r, idx) => {
      map[r] = REDE_PALETTE[idx % REDE_PALETTE.length];
    });
    return map;
  }

  window.AuroraRedes = {
    DIVISOES_OPCOES,
    INDICADORES_REDES_DEF,
    carregarMunicipiosRedes,
    carregarResumoRedes,
    carregarHospitaisSUSGeoJSON,
    carregarEscolasGeoJSON,
    carregarIESCampusGeoJSON,
    carregarFluxosRedes,
    carregarRecorteRedes,
    carregarComparadorDivisoes,
    carregarFichaRede,
    gerarArcoCurvo,
    construirCoresRedes,
    getMunicipioCache: (ibge6) => CACHE.municipiosMap[String(ibge6 || '').substring(0, 6)] || null,
    fmtNum,
    esc
  };
})();
