// www/js/regioes.js

if (typeof window.obterEstiloBaseMapa !== 'function') {
    window.obterEstiloBaseMapa = function () {
        return {
            version: 8,
            sources: {
                'esri-gray': {
                    type: 'raster',
                    tiles: [
                        'https://services.arcgisonline.com/ArcGIS/rest/services/Canvas/World_Light_Gray_Base/MapServer/tile/{z}/{y}/{x}'
                    ],
                    tileSize: 256,
                    attribution: '&copy; Esri'
                }
            },
            layers: [
                {
                    id: 'background',
                    type: 'background',
                    paint: { 'background-color': '#f8fafc' }
                },
                {
                    id: 'esri-gray-layer',
                    type: 'raster',
                    source: 'esri-gray',
                    minzoom: 0,
                    maxzoom: 18
                }
            ]
        };
    };
}

var mapasRD = { 0: null, 1: null, 2: null, 3: null, 4: null, 5: null };
var chartsRD = { 0: null, 1: null, 2: null, 3: null, 4: null, 5: null };
var histChartsRD = { 1: null, 2: null, 3: null, 4: null, 5: null }; // A Dimensão 0 (REGIC) não possui evolução temporal
var varAtivaCluster = { 0: 'cgt', 1: 'pop_2026', 2: 'cob_fibra', 3: 'pibpc', 4: 'ivcad', 5: 'fisc_rcl' };
var dtMatrizRD = null;
var dadosBrutosRD = null;
var clusterRenderizado = { 0: false, 1: false, 2: false, 3: false, 4: false, 5: false };
var matrizRenderizada = false;
var regioesObserver = null;
var modoRotasCluster0 = false;
window.modoRegicCluster0 = 'poligonos'; // 'poligonos' | 'internas' | 'estaduais' | 'nacionais'
window.cacheRedeRegicGeoJSON = null;
window._cacheRegioesRegicBase = null;
window._cacheRegioesRegicFluxos = null;
let cargaEconomicaRD = null;
var _mapaIndCarregados = {};
const UFS_FRONTEIRA_PE = ['PE', 'PB', 'CE', 'PI', 'BA', 'AL'];

async function fetchRegioesApi(path, options) {
    const u1 = `${window.basePath || ''}/api${path}`.replace(/\/+/g, '/');
    const u2 = `api${path}`.replace(/\/+/g, '/');
    let res = await window.fetchSeguro(u1, options);
    if ((!res || !res.ok) && new URL(u1, document.baseURI).href !== new URL(u2, document.baseURI).href) {
        res = await window.fetchSeguro(u2, options);
    }
    if (res && res.ok) return await res.json();
    return null;
}

async function garantirRegicBase() {
    if (window._cacheRegioesRegicBase) return window._cacheRegioesRegicBase;
    const data = await fetchRegioesApi('/regioes/regic-base');
    if (data && data.geojson_pe) {
        if (typeof data.geojson_pe === 'string') {
            try { data.geojson_pe = JSON.parse(data.geojson_pe); } catch (e) {}
        }
        window._cacheRegioesRegicBase = data;
    }
    return window._cacheRegioesRegicBase;
}

async function garantirRegicFluxos() {
    if (window._cacheRegioesRegicFluxos) return window._cacheRegioesRegicFluxos;
    const data = await fetchRegioesApi('/regioes/regic-fluxos');
    if (data) {
        if (typeof data.geojson_regic === 'string') {
            try { data.geojson_regic = JSON.parse(data.geojson_regic); } catch (e) {}
        }
        if (data.geojson_regic) window.cacheRedeRegicGeoJSON = data.geojson_regic;
        window._cacheRegioesRegicFluxos = data;
    }
    return window._cacheRegioesRegicFluxos;
}

function construirGeoJSONRDLocal(geojsonPE, ibges) {
    if (!geojsonPE || !Array.isArray(geojsonPE.features) || !Array.isArray(ibges) || !ibges.length) return null;
    const setIbge = new Set(ibges.map(c => String(c || '').trim().slice(0, 6)));
    const feats = geojsonPE.features.filter(f => {
        const p = f.properties || {};
        const cod = String(p.ibge6 || p.cod_ibge || '').trim().slice(0, 6);
        return setIbge.has(cod);
    });
    return { type: 'FeatureCollection', features: feats };
}

async function garantirIndicadorMapaRD(sigla, incluirHistorico = false) {
    if (!dadosBrutosRD || !sigla) return;
    const sigClean = String(sigla).toLowerCase().trim();
    if (sigClean === 'pop_2026' || sigClean === 'capag') return;
    const chave = `${dadosBrutosRD.tipo || 'rd'}:${dadosBrutosRD.rd}:${sigClean}:${incluirHistorico ? 'hist' : 'ult'}`;
    if (_mapaIndCarregados[chave]) return;

    const payload = JSON.stringify({
        rd: dadosBrutosRD.rd,
        tipo: dadosBrutosRD.tipo || window.tipoAgrupamentoRegioes || 'rd',
        consorcio: dadosBrutosRD.rd,
        valor: dadosBrutosRD.rd,
        sigla: sigClean,
        incluir_historico: !!incluirHistorico
    });
    const res = await fetchRegioesApi('/regioes/mapa-indicador', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: payload
    });
    if (res) {
        if (Array.isArray(res.indicadores_rd) && res.indicadores_rd.length) {
            const existentes = (dadosBrutosRD.indicadores_rd || []).filter(
                i => String(i.sigla_indicador || '').toLowerCase().trim() !== sigClean
            );
            dadosBrutosRD.indicadores_rd = existentes.concat(res.indicadores_rd);
        }
        if (Array.isArray(res.fiscais_rd) && res.fiscais_rd.length) {
            dadosBrutosRD.fiscais_rd = res.fiscais_rd;
        }
        _mapaIndCarregados[chave] = true;
    }
}

async function garantirMatrizRD() {
    if (!dadosBrutosRD || matrizRenderizada) return;
    mostrarSpinnerRD('rd_spinner_matriz');
    try {
        const payload = JSON.stringify({
            rd: dadosBrutosRD.rd,
            tipo: dadosBrutosRD.tipo || window.tipoAgrupamentoRegioes || 'rd',
            consorcio: dadosBrutosRD.rd,
            valor: dadosBrutosRD.rd
        });
        const res = await fetchRegioesApi('/regioes/matriz', {
            method: 'POST',
            headers: { 'Content-Type': 'application/json' },
            body: payload
        });
        const indMatriz = (res && Array.isArray(res.indicadores_rd)) ? res.indicadores_rd : (dadosBrutosRD.indicadores_rd || []);
        renderizarMatrizMunicipiosRD(dadosBrutosRD.demografia_rd || [], indMatriz);
        matrizRenderizada = true;
    } finally {
        ocultarSpinnerRD('rd_spinner_matriz');
    }
}

async function hidratarSecaoRegioes(secaoId) {
    if (!dadosBrutosRD) return;
    if (secaoId === 'sec_desenvolvimento_regional') {
        cargaEconomicaRD ??= window.carregarDesenvolvimentoRegionalRD?.(
            dadosBrutosRD.rd, dadosBrutosRD.tipo || window.tipoAgrupamentoRegioes || 'rd'
        );
        return cargaEconomicaRD;
    }
}

async function obterGeoJSONRedeRegic() {
    if (window.cacheRedeRegicGeoJSON) return window.cacheRedeRegicGeoJSON;
    const fluxosData = await garantirRegicFluxos();
    if (fluxosData && fluxosData.geojson_regic) {
        return fluxosData.geojson_regic;
    }
    if (dadosBrutosRD && dadosBrutosRD.geojson_regic) {
        window.cacheRedeRegicGeoJSON = (typeof dadosBrutosRD.geojson_regic === 'string')
            ? JSON.parse(dadosBrutosRD.geojson_regic)
            : dadosBrutosRD.geojson_regic;
        return window.cacheRedeRegicGeoJSON;
    }
    try {
        const url = `${window.basePath || ''}/data/rede_regic_municipios.geojson`.replace(/\/+/g, '/');
        const res = await fetch(url);
        if (res.ok) {
            const data = await res.json();
            window.cacheRedeRegicGeoJSON = data;
            return data;
        }
    } catch(e) {
        console.warn("[REGIC] Erro ao carregar rede_regic_municipios.geojson:", e);
    }
    return dadosBrutosRD?.geojson_pe || null;
}

function ocultarSpinnerRD(id) {
    const el = document.getElementById(id);
    if (el) el.classList.add('d-none');
}

function mostrarSpinnerRD(id) {
    const el = document.getElementById(id);
    if (el) el.classList.remove('d-none');
}

function mostrarTodosSpinnersRD() {
    $('.rd-cluster-spinner').removeClass('d-none');
}

function ocultarTodosSpinnersRD() {
    $('.rd-cluster-spinner').addClass('d-none');
}
window.ocultarTodosSpinnersRD = ocultarTodosSpinnersRD;

const INDICADORES_CLUSTER0_PADRAO = [
    'indice_acessibilidade_from', 'indice_acessibilidade_to', 'cgt', 'indice_centralidade_interm_tempo', 'indice_centralidade_interm_dist',
    'dist_centro_3_mais_km', 'leitos_sus_por_mil', 'taxa_icsap_10k', 'retencao_local_pct', 'saude_m_tempo_med_min', 'saude_a_tempo_med_min', 'mat_pres_por_10k_hab', 'ibc_anatel'
];

const INDICADORES_CLUSTER0_FLUXOS = [
    'peso_geral', 'peso_saude_alta', 'peso_saude_baixa_media', 'peso_ensino_superior',
    'peso_vestuario_calcados', 'peso_moveis_eletro', 'peso_transporte_publico',
    'peso_aeroportos', 'peso_ativ_culturais', 'peso_ativ_esportivas', 'peso_jornais',
    'pct_peso_geral', 'pct_intensidade_geral', 'pct_peso_saude_alta', 'pct_peso_saude_baixa_media',
    'pct_peso_ensino_superior', 'pct_peso_vestuario_calcados', 'pct_peso_moveis_eletro',
    'pct_peso_transporte_publico', 'pct_peso_aeroportos', 'pct_peso_ativ_culturais',
    'pct_peso_ativ_esportivas', 'pct_peso_jornais',
    'rede_sih_alta', 'rede_sih_media', 'rede_sih_parto_ar', 'rede_cnpj', 'rede_gestao_emp', 'rede_gestao_pub'
];

const DICIONARIO_INDICADORES = {
    // Cluster 0 (REGIC - Redes Urbanas e Atração Estadual)
    'cgt': { nome: 'Centralidade de Gestão (CGT)', tipo: 'indice', sufixo: '' },
    'ia': { nome: 'Índice de Atração (IA)', tipo: 'absoluto', sufixo: '' },
    'indice_acessibilidade_from': { nome: 'Acessibilidade (Busca/Escoamento)', tipo: 'indice', sufixo: '' },
    'indice_acessibilidade_to': { nome: 'Acessibilidade (Atração/Chegada)', tipo: 'indice', sufixo: '' },
    'indice_centralidade_interm_tempo': { nome: 'Centralidade por Tempo', tipo: 'indice', sufixo: '' },
    'indice_centralidade_interm_dist': { nome: 'Centralidade por Distância', tipo: 'indice', sufixo: '' },
    'dist_centro_3_mais_km': { nome: 'Distância a Centro 3+ (km)', tipo: 'absoluto', sufixo: 'km' },
    'leitos_sus_por_mil': { nome: 'Leitos SUS / mil hab.', tipo: 'indice', sufixo: 'leitos/mil' },
    'taxa_icsap_10k': { nome: 'Taxa ICSAP / 10k hab.', tipo: 'indice', sufixo: '/10k' },
    'retencao_local_pct': { nome: '% Retenção Hospitalar Local (SIH)', tipo: 'percentual', sufixo: '%' },
    'saude_m_tempo_med_min': { nome: 'Tempo Médio Saúde — Média Complex. (min)', tipo: 'absoluto', sufixo: 'min' },
    'saude_a_tempo_med_min': { nome: 'Tempo Médio Saúde — Alta Complex. (min)', tipo: 'absoluto', sufixo: 'min' },
    'mat_pres_por_10k_hab': { nome: 'Superior Presencial / 10k hab.', tipo: 'indice', sufixo: '/10k' },
    'ibc_anatel': { nome: 'Conectividade (IBC Anatel)', tipo: 'indice', sufixo: 'pts' },
    'rede_sih_alta': { nome: 'SUS SIH 2025 — Alta Complexidade', tipo: 'absoluto', sufixo: 'internações' },
    'rede_sih_media': { nome: 'SUS SIH 2025 — Média Complexidade', tipo: 'absoluto', sufixo: 'internações' },
    'rede_sih_parto_ar': { nome: 'SUS SIH 2025 — Partos Alto Risco', tipo: 'absoluto', sufixo: 'partos' },
    'rede_cnpj': { nome: 'Rede Corporativa — CNPJ Matriz → Filial', tipo: 'absoluto', sufixo: 'filiais' },
    'rede_gestao_emp': { nome: 'Gestão Empresarial (IBGE 2024)', tipo: 'absoluto', sufixo: 'intensidade' },
    'rede_gestao_pub': { nome: 'Gestão Pública (IBGE 2024)', tipo: 'absoluto', sufixo: 'intensidade' },

    // Cluster 0 - Rotas de Atração e Fluxos (REGIC Fluxos)
    'peso_geral': { nome: 'Peso Geral (Atração Total)', tipo: 'absoluto', sufixo: 'ligações' },
    'peso_saude_alta': { nome: 'Saúde (Alta Complexidade)', tipo: 'absoluto', sufixo: 'ligações' },
    'peso_saude_baixa_media': { nome: 'Saúde (Baixa e Média Complexidade)', tipo: 'absoluto', sufixo: 'ligações' },
    'peso_ensino_superior': { nome: 'Ensino Superior', tipo: 'absoluto', sufixo: 'ligações' },
    'peso_vestuario_calcados': { nome: 'Vestuário e Calçados', tipo: 'absoluto', sufixo: 'ligações' },
    'peso_moveis_eletro': { nome: 'Móveis e Eletrodomésticos', tipo: 'absoluto', sufixo: 'ligações' },
    'peso_transporte_publico': { nome: 'Transporte Público', tipo: 'absoluto', sufixo: 'ligações' },
    'peso_aeroportos': { nome: 'Aeroportos', tipo: 'absoluto', sufixo: 'ligações' },
    'peso_ativ_culturais': { nome: 'Atividades Culturais', tipo: 'absoluto', sufixo: 'ligações' },
    'peso_ativ_esportivas': { nome: 'Atividades Esportivas', tipo: 'absoluto', sufixo: 'ligações' },
    'peso_jornais': { nome: 'Jornais e Periódicos', tipo: 'absoluto', sufixo: 'ligações' },
    'pct_peso_geral': { nome: '% Peso Geral (Abrangência Temática)', tipo: 'percentual', sufixo: '%' },
    'pct_intensidade_geral': { nome: '% Intensidade Geral (Força Combinada)', tipo: 'percentual', sufixo: '%' },
    'pct_peso_saude_alta': { nome: '% Saúde (Alta Complexidade)', tipo: 'percentual', sufixo: '%' },
    'pct_peso_saude_baixa_media': { nome: '% Saúde (Baixa e Média Complexidade)', tipo: 'percentual', sufixo: '%' },
    'pct_peso_ensino_superior': { nome: '% Ensino Superior', tipo: 'percentual', sufixo: '%' },
    'pct_peso_vestuario_calcados': { nome: '% Vestuário e Calçados', tipo: 'percentual', sufixo: '%' },
    'pct_peso_moveis_eletro': { nome: '% Móveis e Eletrodomésticos', tipo: 'percentual', sufixo: '%' },
    'pct_peso_transporte_publico': { nome: '% Transporte Público', tipo: 'percentual', sufixo: '%' },
    'pct_peso_aeroportos': { nome: '% Aeroportos', tipo: 'percentual', sufixo: '%' },
    'pct_peso_ativ_culturais': { nome: '% Atividades Culturais', tipo: 'percentual', sufixo: '%' },
    'pct_peso_ativ_esportivas': { nome: '% Atividades Esportivas', tipo: 'percentual', sufixo: '%' },
    'pct_peso_jornais': { nome: '% Jornais e Periódicos', tipo: 'percentual', sufixo: '%' },

    // Cluster 1
    'pop_2026': { nome: 'População Estimada (2026)', tipo: 'absoluto', sufixo: 'hab.' },
    'perc_pop_urb': { nome: 'População Urbana', tipo: 'percentual', sufixo: '%' },
    'perc_pop_rur': { nome: 'População Rural', tipo: 'percentual', sufixo: '%' },
    'rd_pop': { nome: 'Razão de Dependência Total', tipo: 'indice', sufixo: '' },
    'rd_jovem': { nome: 'Razão de Dependência Jovem', tipo: 'indice', sufixo: '' },
    'rd_idosa': { nome: 'Razão de Dependência Idosa', tipo: 'indice', sufixo: '' },
    'ind_envelhecimento': { nome: 'Índice de Envelhecimento', tipo: 'indice', sufixo: '' },
    'pct_longevidade': { nome: 'Taxa de Superlongevidade (80+)', tipo: 'percentual', sufixo: '%' },
    'pct_pia': { nome: 'Peso da População em Idade Ativa (PIA)', tipo: 'percentual', sufixo: '%' },
    'ind_ir_pia': { nome: 'Índice de Renovação da PIA', tipo: 'indice', sufixo: '' },
    'ind_renov_trabalho': { nome: 'Razão de Renovação do Trabalho', tipo: 'indice', sufixo: '' },
    'pct_jovem': { nome: 'Peso Relativo da Juventude', tipo: 'percentual', sufixo: '%' },

    // Cluster 2
    'ibc_anatel': { nome: 'Índice de Conectividade (IBC)', tipo: 'indice', sufixo: '' },
    'cob_fibra': { nome: 'Cobertura de Fibra Óptica', tipo: 'percentual', sufixo: '%' },
    'pct_estab_alta_tec': { nome: '% Estab. de Alta Tecnologia', tipo: 'percentual', sufixo: '%' },
    'pct_estab_infocom': { nome: '% Estab. em INFOCOM', tipo: 'percentual', sufixo: '%' },
    'pct_estab_ind_criativas': { nome: '% Estab. em Ind. Criativas', tipo: 'percentual', sufixo: '%' },
    'exp_alta_tec': { nome: 'Exportações de Alta Tecnologia', tipo: 'moeda_usd', sufixo: 'US$' },
    'imp_alta_tec': { nome: 'Importações de Alta Tecnologia', tipo: 'moeda_usd', sufixo: 'US$' },
    'sal_avg_alta_tec': { nome: 'Média Salarial (Alta Tech)', tipo: 'moeda_brl', sufixo: 'R$' },
    'sal_avg_infocom': { nome: 'Média Salarial (INFOCOM)', tipo: 'moeda_brl', sufixo: 'R$' },
    'pct_emp_me_do_alta_tec': { nome: '% Mestres e Doutores na Alta Tech', tipo: 'percentual', sufixo: '%' },

    // Cluster 3
    'pibpc': { nome: 'PIB per Capita', tipo: 'moeda_brl', sufixo: 'R$' },
    'vab_agro': { nome: 'VAB Agropecuária', tipo: 'moeda_brl_k', sufixo: 'R$' },
    'vab_ind': { nome: 'VAB Indústria', tipo: 'moeda_brl_k', sufixo: 'R$' },
    'vab_serv': { nome: 'VAB Serviços', tipo: 'moeda_brl_k', sufixo: 'R$' },
    'vab_adm': { nome: 'VAB Administração Pública', tipo: 'moeda_brl_k', sufixo: 'R$' },
    'estab_agro': { nome: 'Estabelecimentos Agro', tipo: 'absoluto', sufixo: '' },
    'estab_ind': { nome: 'Estabelecimentos Industriais', tipo: 'absoluto', sufixo: '' },
    'estab_serv': { nome: 'Estabelecimentos Serviços', tipo: 'absoluto', sufixo: '' },
    'emp_agro': { nome: 'Empregos em Agro', tipo: 'absoluto', sufixo: '' },
    'emp_ind': { nome: 'Empregos na Indústria', tipo: 'absoluto', sufixo: '' },
    'emp_serv': { nome: 'Empregos em Serviços', tipo: 'absoluto', sufixo: '' },
    'sal_avg_agro': { nome: 'Média Salarial (Agro)', tipo: 'moeda_brl', sufixo: 'R$' },
    'sal_avg_ind': { nome: 'Média Salarial (Indústria)', tipo: 'moeda_brl', sufixo: 'R$' },
    'sal_avg_serv': { nome: 'Média Salarial (Serviços)', tipo: 'moeda_brl', sufixo: 'R$' },
    'cob_area_agric': { nome: 'Cobertura Sinal Área Agrícola', tipo: 'percentual', sufixo: '%' },
    'cob_pop_4g5g': { nome: 'Cobertura 4G/5G', tipo: 'percentual', sufixo: '%' },

    // Cluster 4
    'ivcad': { nome: 'Índice de Vulnerabilidade Social (IVCAD)', tipo: 'indice', sufixo: '' },
    'ivcad_nc': { nome: 'Necessidade de Cuidados (NC)', tipo: 'indice', sufixo: '' },
    'ivcad_dpi': { nome: 'Desenv. Primeira Infância (DPI)', tipo: 'indice', sufixo: '' },
    'ivcad_dca': { nome: 'Desenv. Crianças/Adolescentes (DCA)', tipo: 'indice', sufixo: '' },
    'ivcad_tqa': { nome: 'Trabalho e Qualificação (TQA)', tipo: 'indice', sufixo: '' },
    'ivcad_dr': { nome: 'Disponibilidade de Recursos (DR)', tipo: 'indice', sufixo: '' },
    'ivcad_ch': { nome: 'Condições Habitacionais (CH)', tipo: 'indice', sufixo: '' },
    'cad_pessoas': { nome: 'Pessoas no CadÚnico', tipo: 'absoluto', sufixo: 'pessoas' },
    'tx_cad_pessoas': { nome: '% Pessoas no CadÚnico', tipo: 'percentual', sufixo: '%' },
    'pct_agua_rede': { nome: '% Água de Rede', tipo: 'percentual', sufixo: '%' },
    'pct_esgoto_rede': { nome: '% Esgoto de Rede', tipo: 'percentual', sufixo: '%' },
    'ideb_5ano': { nome: 'IDEB (Anos Iniciais)', tipo: 'indice', sufixo: '' },
    'ideb_9ano': { nome: 'IDEB (Anos Finais)', tipo: 'indice', sufixo: '' },
    'atliq_creche': { nome: 'Atendimento em Creche (Líquido)', tipo: 'percentual', sufixo: '%' },
    'pre_natal': { nome: 'Cobertura Pré-Natal', tipo: 'percentual', sufixo: '%' },
    'razao_mm': { nome: 'Mortalidade Materna', tipo: 'indice', sufixo: '' },
    'mvi': { nome: 'Mortes Violentas Intencionais (MVI)', tipo: 'absoluto', sufixo: 'casos' },
    'cvp': { nome: 'Crimes Contra Patrimônio (CVP)', tipo: 'absoluto', sufixo: 'casos' },
    'vcm_ameaca': { nome: 'VCM - Ameaças', tipo: 'absoluto', sufixo: 'casos' },
    'vcm_lesao': { nome: 'VCM - Lesões', tipo: 'absoluto', sufixo: 'casos' },
    'vcm_vs': { nome: 'VCM - Sexual', tipo: 'absoluto', sufixo: 'casos' },
    'rfv': { nome: 'Roubos e Furtos de Veículos (RFV)', tipo: 'absoluto', sufixo: 'casos' },
    'feminicidio': { nome: 'Feminicídio', tipo: 'absoluto', sufixo: 'casos' },
    
    // Cluster 5 (Capacidade e Gestão Fiscal)
    'fisc_rcl': { nome: 'Receita Corrente Líquida (RCL)', tipo: 'moeda_brl', sufixo: 'R$' },
    'fisc_rec_total': { nome: 'Receitas Realizadas Totais', tipo: 'moeda_brl', sufixo: 'R$' },
    'fisc_rec_impostos': { nome: 'Receitas de Impostos (Arrecadação Própria)', tipo: 'moeda_brl', sufixo: 'R$' },
    'fisc_transf_uniao_corr': { nome: 'Transferências da União (Correntes)', tipo: 'moeda_brl', sufixo: 'R$' },
    'fisc_transf_uniao_cap': { nome: 'Transferências da União (Capital)', tipo: 'moeda_brl', sufixo: 'R$' },
    'fisc_investimentos': { nome: 'Despesas com Investimentos (Liq.)', tipo: 'moeda_brl', sufixo: 'R$' },
    'fisc_desp_correntes': { nome: 'Despesas Correntes (Liq.)', tipo: 'moeda_brl', sufixo: 'R$' },
    'fisc_desp_pessoal': { nome: 'Despesas com Pessoal (Liq.)', tipo: 'moeda_brl', sufixo: 'R$' },
    'fisc_dtp_rcl': { nome: 'Despesa com Pessoal (% RCL)', tipo: 'percentual', sufixo: '%' },
    'fisc_resultado_orcamentario': { nome: 'Resultado Orçamentário', tipo: 'moeda_brl', sufixo: 'R$' },
    'fisc_resultado_primario': { nome: 'Resultado Primário', tipo: 'moeda_brl', sufixo: 'R$' },
    'fisc_divida_liq': { nome: 'Dívida Consolidada Líquida', tipo: 'moeda_brl', sufixo: 'R$' },
    'capag': { nome: 'Classificação CAPAG (STN)', tipo: 'texto', sufixo: '' },
    'pib_pct': { nome: 'Participação no PIB Estadual', tipo: 'percentual', sufixo: '%' },
    'pib_1000': { nome: 'PIB Total (R$ 1.000)', tipo: 'moeda_brl_k', sufixo: 'R$' }
};

const GRUPOS_CLUSTER_SELECT = {
    0: ['indice_acessibilidade_from', 'indice_acessibilidade_to', 'cgt', 'indice_centralidade_interm_tempo', 'indice_centralidade_interm_dist'],
    1: ['pop_2026', 'perc_pop_urb', 'perc_pop_rur', 'rd_pop', 'rd_jovem', 'rd_idosa', 'ind_envelhecimento', 'pct_longevidade', 'pct_pia', 'ind_ir_pia', 'ind_renov_trabalho', 'pct_jovem'],
    2: ['ibc_anatel', 'cob_fibra', 'pct_estab_alta_tec', 'pct_estab_infocom', 'pct_estab_ind_criativas', 'exp_alta_tec', 'imp_alta_tec', 'sal_avg_alta_tec', 'sal_avg_infocom', 'pct_emp_me_do_alta_tec'],
    3: ['pibpc', 'vab_agro', 'vab_ind', 'vab_serv', 'vab_adm', 'estab_agro', 'estab_ind', 'estab_serv', 'emp_agro', 'emp_ind', 'emp_serv', 'sal_avg_agro', 'sal_avg_ind', 'sal_avg_serv', 'cob_area_agric', 'cob_pop_4g5g'],
    4: ['ivcad', 'ivcad_nc', 'ivcad_dpi', 'ivcad_dca', 'ivcad_tqa', 'ivcad_dr', 'ivcad_ch', 'cad_pessoas', 'tx_cad_pessoas', 'pct_agua_rede', 'pct_esgoto_rede', 'ideb_5ano', 'ideb_9ano', 'atliq_creche', 'pre_natal', 'razao_mm', 'mvi', 'cvp', 'vcm_ameaca', 'vcm_lesao', 'vcm_vs', 'rfv', 'feminicidio'],
    5: [
        'fisc_rcl',
        'fisc_rec_total',
        'fisc_rec_impostos',
        'fisc_transf_uniao_corr',
        'fisc_transf_uniao_cap',
        'fisc_investimentos',
        'fisc_desp_correntes',
        'fisc_desp_pessoal',
        'fisc_dtp_rcl',
        'fisc_resultado_orcamentario',
        'fisc_resultado_primario',
        'fisc_divida_liq',
        'capag'
    ]
};

// HELPER MATEMÁTICO: Percentis para Histórico
function getPercentile(arr, p) {
    if (arr.length === 0) return 0;
    if (arr.length === 1) return arr[0];
    const index = (arr.length - 1) * p;
    const lower = Math.floor(index);
    const upper = lower + 1;
    const weight = index % 1;
    if (upper >= arr.length) return arr[lower];
    return arr[lower] * (1 - weight) + arr[upper] * weight;
}

function getQuartiles(arr) {
    arr.sort((a, b) => a - b);
    return {
        min: arr[0],
        q1: getPercentile(arr, 0.25),
        median: getPercentile(arr, 0.5),
        q3: getPercentile(arr, 0.75),
        max: arr[arr.length - 1]
    };
}

// HELPER FISCAL: Extração padronizada de indicadores a partir de fiscais_rd
function obterAnoFiscalReferencia(fiscais) {
    if (!fiscais || !fiscais.length) return 2024;
    const anos = fiscais.map(f => parseFloat(f.exercicio)).filter(a => !isNaN(a) && a >= 2019 && a <= 2025);
    if (!anos.length) return 2024;
    const contagemPorAno = {};
    anos.forEach(a => { contagemPorAno[a] = (contagemPorAno[a] || 0) + 1; });
    const anosValidos = Object.keys(contagemPorAno).map(Number).filter(a => contagemPorAno[a] >= 5).sort((a,b) => b-a);
    return anosValidos.length ? anosValidos[0] : 2024;
}

function extrairValorFiscal(normMun, sigla, anoAlvo, fiscais, codIbge) {
    if (!fiscais || !fiscais.length) return null;
    const normText = (str) => String(str || '').normalize("NFD").replace(/[\u0300-\u036f]/g, "").toUpperCase().trim();
    
    const itensMun = fiscais.filter(f => {
        if (codIbge && f.ibge6 && String(f.ibge6).slice(0, 6) === String(codIbge).slice(0, 6)) return true;
        const m = normText(f.municipio || f.ente || '');
        return m === normMun;
    });
    if (!itensMun.length) return null;

    let itensAno = itensMun;
    if (anoAlvo) {
        itensAno = itensMun.filter(f => parseFloat(f.exercicio) === parseFloat(anoAlvo));
    }
    if (!itensAno.length) {
        const anosMun = itensMun.map(f => parseFloat(f.exercicio)).filter(a => !isNaN(a) && a >= 2019 && a <= 2025);
        if (anosMun.length) {
            const maxAno = Math.max(...anosMun);
            itensAno = itensMun.filter(f => parseFloat(f.exercicio) === maxAno);
        }
    }
    if (!itensAno.length) return null;

    const matchNome = (itemInd, sig) => {
        const ind = normText(itemInd);
        if (sig === 'fisc_rcl') return ind === 'RECEITA CORRENTE LIQUIDA' || ind.includes('RCL');
        if (sig === 'fisc_rec_total') return ind === 'RECEITAS REALIZADAS';
        if (sig === 'fisc_rec_impostos') return ind.includes('RECEITAS DE IMPOSTOS') || ind === 'IMPOSTOS';
        if (sig === 'fisc_transf_uniao_corr') return ind.includes('TRANSF. UNIAO (CORRENTE)') || (ind.includes('UNIAO') && ind.includes('CORRENTE'));
        if (sig === 'fisc_transf_uniao_cap') return ind.includes('TRANSF. UNIAO (CAPITAL)') || (ind.includes('UNIAO') && ind.includes('CAPITAL'));
        if (sig === 'fisc_investimentos') return ind.includes('INVESTIMENTOS - LIQ') || ind === 'INVESTIMENTOS';
        if (sig === 'fisc_desp_correntes') return ind.includes('DESPESAS CORRENTES - LIQ') || ind === 'DESPESAS CORRENTES';
        if (sig === 'fisc_desp_pessoal') return (ind.includes('DESPESAS DE PESSOAL') || ind === 'DESPESAS DE PESSOAL - LIQ') && !ind.includes('RCL');
        if (sig === 'fisc_dtp_rcl') return ind.includes('DTP/RCL') || (ind.includes('PESSOAL') && ind.includes('RCL'));
        if (sig === 'fisc_resultado_orcamentario') return ind === 'RESULTADO ORCAMENTARIO';
        if (sig === 'fisc_resultado_primario') return ind === 'RESULTADO PRIMARIO';
        if (sig === 'fisc_divida_liq') return ind.includes('DIVIDA CONSOLIDADA LIQUIDA');
        return false;
    };

    const candidatos = itensAno.filter(i => matchNome(i.indicador, sigla));
    if (!candidatos.length) return null;

    candidatos.sort((a, b) => (parseFloat(b.mes_referencia) || parseFloat(b.periodo) || 0) - (parseFloat(a.mes_referencia) || parseFloat(a.periodo) || 0));
    
    let vRaw = candidatos[0].valor;
    if (vRaw === undefined || vRaw === null || vRaw === '' || vRaw === '-') return null;
    let vNum = parseFloat(String(vRaw).replace(',', '.'));
    return isNaN(vNum) ? null : vNum;
}

function formatarValorAmigavel(valorRaw, sigla) {
    if (valorRaw === undefined || valorRaw === null || valorRaw === '-' || valorRaw === '') return '-';
    
    const info = DICIONARIO_INDICADORES[sigla] || { tipo: 'absoluto', sufixo: '' };
    
    if (sigla === 'capag') {
        const mapCapagText = { 4: 'A', 3: 'B', 2: 'C', 1: 'D' };
        return mapCapagText[valorRaw] || String(valorRaw).trim().toUpperCase();
    }
    if (info.tipo === 'texto') return String(valorRaw).trim().toUpperCase();

    let val = parseFloat(String(valorRaw).replace(',', '.'));
    if (isNaN(val)) return valorRaw;

    if (info.tipo === 'percentual') {
        let pct = (val <= 1 && val > 0) ? val * 100 : val;
        return pct.toLocaleString('pt-BR', { minimumFractionDigits: 1, maximumFractionDigits: 1 }) + '%';
    } else if (info.tipo === 'moeda_brl') {
        const absVal = Math.abs(val);
        if (absVal >= 1e9) return 'R$ ' + (val / 1e9).toLocaleString('pt-BR', { minimumFractionDigits: 2, maximumFractionDigits: 2 }) + ' Bi';
        if (absVal >= 1e6) return 'R$ ' + (val / 1e6).toLocaleString('pt-BR', { minimumFractionDigits: 2, maximumFractionDigits: 2 }) + ' Mi';
        return 'R$ ' + val.toLocaleString('pt-BR', { minimumFractionDigits: 2, maximumFractionDigits: 2 });
    } else if (info.tipo === 'moeda_brl_k') {
        let vReal = val * 1000;
        if (vReal >= 1e9) return 'R$ ' + (vReal / 1e9).toLocaleString('pt-BR', { minimumFractionDigits: 2, maximumFractionDigits: 2 }) + ' Bi';
        if (vReal >= 1e6) return 'R$ ' + (vReal / 1e6).toLocaleString('pt-BR', { minimumFractionDigits: 2, maximumFractionDigits: 2 }) + ' Mi';
        return 'R$ ' + vReal.toLocaleString('pt-BR', { maximumFractionDigits: 0 });
    } else if (info.tipo === 'moeda_usd') {
        return 'US$ ' + val.toLocaleString('pt-BR', { minimumFractionDigits: 0, maximumFractionDigits: 2 });
    } else if (info.tipo === 'indice') {
        return val.toLocaleString('pt-BR', { minimumFractionDigits: 2, maximumFractionDigits: 3 });
    } else if (info.tipo === 'absoluto') {
        return val.toLocaleString('pt-BR', { maximumFractionDigits: 0 });
    }
    return val.toLocaleString('pt-BR');
}

function obterNomeAmigavel(sigla) {
    return DICIONARIO_INDICADORES[sigla]?.nome || String(sigla).toUpperCase();
}

// A disponibilidade do relatório acompanha somente a subaba e a visão ativas.
window.atualizarPdfRegioes = function () {
    const aba = document.querySelector('#aba_regioes [id^="subaba_rd_"]:not(.d-none)');
    const botao = document.getElementById('rd_pdf');
    if (!botao) return;
    const pendente = aba?.querySelector('[id^="rd_redes_visao_"][data-estado]:not(.d-none), #eco_rd_conteudo[data-estado]:not(.d-none)');
    botao.disabled = !aba || aba.hasAttribute('data-estado') || !!pendente || aba.hasAttribute('data-incompleto');
    botao.title = botao.disabled ? 'Relatório indisponível sem os dados necessários' : 'Relatórios e PDF';
};

window.estadoPainelRD = function (id, estado, mensagem, repetir) {
    const painel = document.getElementById(id);
    painel.querySelector(':scope > .rd-aviso')?.remove();
    painel.setAttribute('aria-busy', String(estado === 'carregando'));
    if (estado) {
        painel.dataset.estado = estado;
        const aviso = document.createElement('div');
        aviso.className = 'rd-aviso';
        aviso.setAttribute('role', estado === 'erro' ? 'alert' : 'status');
        aviso.textContent = mensagem;
        if (repetir) {
            const botao = document.createElement('button');
            botao.type = 'button';
            botao.className = 'btn btn-sm btn-outline-dark rounded-pill px-3';
            botao.textContent = 'Tentar novamente';
            botao.onclick = repetir;
            aviso.append(botao);
        }
        painel.append(aviso);
    } else {
        delete painel.dataset.estado;
    }
    window.atualizarPdfRegioes();
};

// Uma resposta atrasada não deve substituir a seleção mais recente.
const consultasRD = new Map();
window.consultarPainelRD = async function (id, nome, consultar, renderizar, repetir) {
    const chave = Symbol();
    consultasRD.set(id, chave);
    window.estadoPainelRD(id, 'carregando', 'Carregando ' + nome + '…');
    try {
        const dados = await consultar();
        if (consultasRD.get(id) !== chave) return;
        if (!dados || dados.error) throw new Error('Resposta indisponível');
        if (Array.isArray(dados) && !dados.length) {
            window.estadoPainelRD(id, 'vazio', 'Não há dados para esta seleção.', repetir);
            return;
        }
        // Os gráficos precisam de dimensões visíveis durante a renderização.
        window.estadoPainelRD(id);
        await renderizar(dados);
    } catch (erro) {
        if (consultasRD.get(id) !== chave) return;
        console.warn('[Regiões]', nome, erro);
        window.estadoPainelRD(id, 'erro', 'Não foi possível carregar ' + nome + '.', repetir);
    }
};

window.iniciarModuloRegioes = async function () {
    try {
        window.estadoPainelRD('subaba_rd_diagnostico', 'carregando', 'Carregando regiões…');
        const controles = document.getElementById('controles_regioes_individual');
        controles.setAttribute('inert', '');
        const jsonFiltros = await fetchRegioesApi('/regioes/filtros');
        if (!Array.isArray(jsonFiltros?.regioes) || !jsonFiltros.regioes.length) {
            window.estadoPainelRD('subaba_rd_diagnostico', jsonFiltros?.regioes ? 'vazio' : 'erro',
                'Nenhuma região disponível para consulta.', window.iniciarModuloRegioes);
            return;
        }
        controles.removeAttribute('inert');
        window.tipoAgrupamentoRegioes = 'rd';
        window.listaRDsCache = jsonFiltros.regioes;
        window.listaConsorciosCache = jsonFiltros.consorcios || [];
        window.categoriasRegionalizacoesCache = (jsonFiltros && jsonFiltros.categorias) ? jsonFiltros.categorias : {
            rd: window.listaRDsCache,
            consorcio: window.listaConsorciosCache
        };
        window.tiposRegionalizacaoCache = (jsonFiltros && jsonFiltros.tipos) ? jsonFiltros.tipos : [];

        const $tipoSel = $('#regioes_tipo_agrupamento');
        if ($tipoSel.length && window.tiposRegionalizacaoCache.length > 0) {
            $tipoSel.empty().html(window.tiposRegionalizacaoCache.map(t => `<option value="${t.key}">${t.label}</option>`).join(''));
            $tipoSel.val('rd');
        }

        const $select = $('#regioes_f_rd');
        if ($select.length) {
            $select.empty().html(window.listaRDsCache.map(r => `<option value="${r}">${r}</option>`).join(''));
            $select.off('change').on('change', function () { window.carregarDadosRegioes(); });
            let rdInicial = window.listaRDsCache.includes("Agreste Central") ? "Agreste Central" : window.listaRDsCache[0];
            if (window.rdAlvoBusca) {
                const alvoNorm = String(window.rdAlvoBusca).trim().toLowerCase().normalize("NFD").replace(/[\u0300-\u036f]/g, "");
                const encontrado = window.listaRDsCache.find(r => String(r).trim().toLowerCase().normalize("NFD").replace(/[\u0300-\u036f]/g, "").includes(alvoNorm));
                if (encontrado) rdInicial = encontrado;
                window.rdAlvoBusca = null;
            }
            $select.val(rdInicial);
        }

        await window.carregarDadosRegioes();
    } catch (e) {
        console.error('[Regiões] Erro na inicialização:', e);
        window.estadoPainelRD('subaba_rd_diagnostico', 'erro', 'Não foi possível carregar as regiões.', window.iniciarModuloRegioes);
    }
};

window.trocarTipoAgrupamentoRegioes = function (tipo) {
    window.tipoAgrupamentoRegioes = tipo || 'rd';
    const icone = document.getElementById('regioes_filtro_icone');
    const $select = $('#regioes_f_rd');
    const $tipoSel = $('#regioes_tipo_agrupamento');
    if ($tipoSel.length && $tipoSel.val() !== window.tipoAgrupamentoRegioes) {
        $tipoSel.val(window.tipoAgrupamentoRegioes);
    }

    const tipoDef = (window.tiposRegionalizacaoCache || []).find(t => t.key === window.tipoAgrupamentoRegioes);
    if (icone) {
        const useEl = icone.querySelector('use');
        const nextHref = (tipoDef && tipoDef.icon && String(tipoDef.icon).startsWith('icon-'))
            ? `#${tipoDef.icon}`
            : (window.tipoAgrupamentoRegioes === 'consorcio' ? '#icon-dim-fiscal-parcerias' : '#icon-nav-localidade-pin');
        if (useEl) useEl.setAttribute('href', nextHref);
    }

    let lista = [];
    if (window.categoriasRegionalizacoesCache && Array.isArray(window.categoriasRegionalizacoesCache[window.tipoAgrupamentoRegioes])) {
        lista = window.categoriasRegionalizacoesCache[window.tipoAgrupamentoRegioes];
    } else if (window.tipoAgrupamentoRegioes === 'consorcio') {
        lista = window.listaConsorciosCache || [];
    } else if (window.tipoAgrupamentoRegioes === 'rd') {
        lista = window.listaRDsCache || [];
    }

    if ($select.length) {
        $select.empty().html(lista.map(item => `<option value="${item}">${item}</option>`).join(''));
        if (window.tipoAgrupamentoRegioes === 'rd') {
            let rdInicial = lista.includes("Agreste Central") ? "Agreste Central" : (lista[0] || "");
            if (window.rdAlvoBusca) {
                const alvoNorm = String(window.rdAlvoBusca).trim().toLowerCase().normalize("NFD").replace(/[\u0300-\u036f]/g, "");
                const encontrado = lista.find(r => String(r).trim().toLowerCase().normalize("NFD").replace(/[\u0300-\u036f]/g, "").includes(alvoNorm));
                if (encontrado) rdInicial = encontrado;
                window.rdAlvoBusca = null;
            }
            if (rdInicial) $select.val(rdInicial);
        } else if (lista.length > 0) {
            $select.val(lista[0]);
        }
    }
    window.carregarDadosRegioes();
};

window.carregarDadosRegioes = async function () {
    const agrupamento = $('#regioes_f_rd').val();
    const tipo = window.tipoAgrupamentoRegioes || 'rd';
    dadosBrutosRD = null;
    consultasRD.delete('subaba_rd_diagnostico');
    consultasRD.delete('eco_rd_conteudo');
    regioesObserver?.disconnect();
    window._rdResumoRedesReqKey = null;
    $('#regional_titulo_rd').text(agrupamento || 'Regiões');
    $('#rd_tipo_atual').text($('#regioes_tipo_agrupamento option:selected').text());
    if (!agrupamento) {
        window.estadoPainelRD('subaba_rd_diagnostico', 'vazio', 'Nenhum território disponível para esta regionalização.', window.iniciarModuloRegioes);
        return;
    }

    if (window.location.hash.startsWith('#regioes')) {
        try {
            history.replaceState(null, '', '#regioes?rd=' + encodeURIComponent(agrupamento));
        } catch (e) {}
    }

    await window.consultarPainelRD('subaba_rd_diagnostico', 'o diagnóstico de ' + agrupamento, async () => {
        const json = await fetchRegioesApi('/regioes/resumo', {
            method: 'POST',
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify({ rd: agrupamento, tipo, consorcio: agrupamento, valor: agrupamento })
        });
        if (json?.error || !Array.isArray(json?.demografia_rd)) return null;
        if (!window.dadosSocioAmbientaisUFs?.PE?.length) {
            const estado = await fetchRegioesApi('/ufs/data?uf=PE').catch(() => null);
            if (estado?.indicadores?.length) {
                window.dadosSocioAmbientaisUFs ??= {};
                window.dadosSocioAmbientaisUFs.PE = estado.indicadores;
            }
        }
        return json.demografia_rd.length && json.indicadores_rd?.length ? json : [];
    }, json => {
        dadosBrutosRD = json;
        window.estadoPainelRD('eco_rd_conteudo');
        _mapaIndCarregados = {};
        populaSelectsClusters();
        renderizarModuloRegional(json);
        window.atualizarPdfRegioes();
        window.redimensionarMapasRegioes?.();
    }, window.carregarDadosRegioes);
};

window.clusterMultiAtivoRD = 1;

function obterIndicadoresCluster0Validos() {
    const regic = dadosBrutosRD?.regic_rd || [];
    if (!regic.length) return INDICADORES_CLUSTER0_PADRAO;
    const validos = INDICADORES_CLUSTER0_PADRAO.filter(sig =>
        regic.some(r => {
            const v = r[sig];
            if (v === undefined || v === null || v === '' || v === '-') return false;
            const n = parseFloat(String(v).replace(',', '.'));
            return !isNaN(n);
        })
    );
    return validos.length ? validos : INDICADORES_CLUSTER0_PADRAO;
}

function populaSelectsClusters() {
    // 1. Mapa 1 (REGIC)
    const $sel0 = $('#rd_select_cluster0');
    if ($sel0.length) {
        $sel0.empty();
        const lista0 = modoRotasCluster0 ? INDICADORES_CLUSTER0_FLUXOS : obterIndicadoresCluster0Validos();
        if (!lista0.includes(varAtivaCluster[0]) && lista0.length > 0) {
            varAtivaCluster[0] = lista0[0];
        }
        lista0.forEach(sig => {
            $sel0.append(`<option value="${sig}" ${sig === varAtivaCluster[0] ? 'selected' : ''}>${obterNomeAmigavel(sig)}</option>`);
        });
    }

    // 2. Mapa 2 (Multidimensional: Clusters 1 a 5)
    const cAtivo = Number(window.clusterMultiAtivoRD) || 1;
    const $selMulti = $('#rd_select_cluster1');
    if ($selMulti.length) {
        $selMulti.empty();
        const lista = GRUPOS_CLUSTER_SELECT[cAtivo] || [];
        if (!lista.includes(varAtivaCluster[cAtivo]) && lista.length > 0) {
            varAtivaCluster[cAtivo] = lista[0];
        }
        lista.forEach(sig => {
            $selMulti.append(`<option value="${sig}" ${sig === varAtivaCluster[cAtivo] ? 'selected' : ''}>${obterNomeAmigavel(sig)}</option>`);
        });
    }
}

window.trocarClusterMultiRD = function (novoCluster) {
    const c = parseInt(novoCluster, 10) || 1;
    window.clusterMultiAtivoRD = c;
    populaSelectsClusters();
    window.atualizarIndicadorMultiRD(varAtivaCluster[c]);
};

window.atualizarIndicadorMultiRD = function (novaSigla) {
    const c = Number(window.clusterMultiAtivoRD) || 1;
    if (novaSigla) varAtivaCluster[c] = novaSigla;
    mostrarSpinnerRD('rd_spinner_map_cluster1');
    mostrarSpinnerRD('rd_spinner_chart_cluster1');
    mostrarSpinnerRD('rd_spinner_hist_cluster1');
    if (dadosBrutosRD) {
        renderizarClusterEspecifico(c);
    }
};

window.selecionarModoRegicCluster0 = function (modo) {
    window.modoRegicCluster0 = modo || 'poligonos';
    modoRotasCluster0 = (modo !== 'poligonos');

    // Atualiza o estado visual dos 4 botões de seleção
    ['poligonos', 'internas', 'estaduais', 'nacionais'].forEach(m => {
        const $b = $(`#rd_btn_regic_${m}`);
        if (m === window.modoRegicCluster0) {
            $b.removeClass('text-slate-700 bg-transparent')
              .addClass('active text-white shadow-xs')
              .css({ 'background': '#ff5a26', 'color': '#ffffff', 'border': 'none' });
        } else {
            $b.removeClass('active text-white shadow-xs')
              .addClass('text-slate-700 bg-transparent')
              .css({ 'background': 'transparent', 'color': '#334155', 'border': 'none' });
        }
    });

    if (modo === 'poligonos') {
        const validos0 = obterIndicadoresCluster0Validos();
        if (!validos0.includes(varAtivaCluster[0])) {
            varAtivaCluster[0] = validos0[0] || 'cgt';
        }
    } else {
        if (!INDICADORES_CLUSTER0_FLUXOS.includes(varAtivaCluster[0])) {
            varAtivaCluster[0] = 'peso_geral';
        }
    }

    populaSelectsClusters();
    mostrarSpinnerRD('rd_spinner_map_cluster0');
    mostrarSpinnerRD('rd_spinner_chart_cluster0');
    renderizarClusterEspecifico(0);
};

window.toggleModoRotasCluster0 = function () {
    const proximo = modoRotasCluster0 ? 'poligonos' : 'internas';
    window.selecionarModoRegicCluster0(proximo);
};

async function renderizarClusterEspecifico(cNum) {
    if (!dadosBrutosRD) return;
    const data = dadosBrutosRD;
    const nomeRD = data.rd || "Região de Desenvolvimento";
    const muns = data.demografia_rd || [];
    const sig = varAtivaCluster[cNum];
    const slot = (cNum === 0) ? 0 : 1;
    $(`#rd_map_cluster${slot}_var_label`).text(obterNomeAmigavel(sig));

    if (slot === 1) {
        const metaInd = DICIONARIO_INDICADORES[sig] || {};
        const $badgeAbs = $('#rd_badge_tipo_valor_multi');
        if ($badgeAbs.length) {
            $badgeAbs.toggleClass('d-none', metaInd.tipo !== 'absoluto');
        }
    }

    mostrarSpinnerRD(`rd_spinner_map_cluster${slot}`);

    // Carrega GeoJSON estadual + REGIC base sob demanda (1x por sessão)
    if (!data.geojson_pe || (cNum === 0 && (!data.regic_rd || data.regic_rd.length < 180))) {
        const baseRegic = await garantirRegicBase();
        if (baseRegic) {
            data.geojson_pe = baseRegic.geojson_pe;
            if (Array.isArray(baseRegic.regic_rd) && baseRegic.regic_rd.length) {
                data.regic_rd = baseRegic.regic_rd;
            }
        }
    }
    if (cNum === 0 && Array.isArray(data.regic_rd) && window.AuroraRedes && !data._regicRedesMerged) {
        const munsRedes = await window.AuroraRedes.carregarMunicipiosRedes();
        if (Array.isArray(munsRedes) && munsRedes.length) {
            const camposRedes = ['dist_centro_3_mais_km', 'leitos_sus_por_mil', 'taxa_icsap_10k', 'retencao_local_pct', 'saude_m_tempo_med_min', 'saude_a_tempo_med_min', 'mat_pres_por_10k_hab', 'ibc_anatel'];
            data.regic_rd.forEach(r => {
                const ib = String(r.ibge6_clean || r.ibge6 || '').slice(0, 6);
                const m = window.AuroraRedes.getMunicipioCache(ib);
                if (m) {
                    camposRedes.forEach(k => {
                        if (m[k] !== undefined && m[k] !== null) r[k] = m[k];
                    });
                }
            });
            data._regicRedesMerged = true;
            if (!modoRotasCluster0) populaSelectsClusters();
        }
    }
    if (!data.geojson_rd && data.geojson_pe) {
        const ibges = data.ibges_rd || muns.map(m => m.ibge6 || m.ibge6_clean).filter(Boolean);
        data.geojson_rd = construirGeoJSONRDLocal(data.geojson_pe, ibges);
    }

    // Para Mapa 2, busca sob demanda apenas o indicador ativo (série histórica somente se o painel estiver aberto)
    if (cNum > 0) {
        const histAberto = !document.getElementById('rd_hist1_collapse')?.classList.contains('d-none');
        await garantirIndicadorMapaRD(sig, histAberto);
    }

    const ind = data.indicadores_rd || [];
    const geoJsonTarget = cNum === 0 ? (data.geojson_pe || data.geojson_rd) : data.geojson_rd;

    if (cNum === 0 && modoRotasCluster0) {
        let fluxosParaMapa0 = [];
        if (sig.startsWith('rede_') && window.AuroraRedes) {
            const mapaCfg = {
                rede_sih_alta: { tipo: 'sih', subtipo: 'alta' },
                rede_sih_media: { tipo: 'sih', subtipo: 'media' },
                rede_sih_parto_ar: { tipo: 'sih', subtipo: 'parto_ar' },
                rede_cnpj: { tipo: 'cnpj', subtipo: 'todos' },
                rede_gestao_emp: { tipo: 'gestao', subtipo: 'gestao_empresarial' },
                rede_gestao_pub: { tipo: 'gestao', subtipo: 'gestao_publica' }
            };
            const cfg = mapaCfg[sig] || { tipo: 'sih', subtipo: 'alta' };
            const resFluxos = await window.AuroraRedes.carregarFluxosRedes({
                tipo: cfg.tipo,
                subtipo: cfg.subtipo,
                min_valor: 5,
                limit: 600
            });
            fluxosParaMapa0 = ((resFluxos && resFluxos.arcos) || []).map(a => ({
                origem_nome: a.orig_nome,
                origem_uf: a.orig_uf,
                origem_lon: a.orig_lon,
                origem_lat: a.orig_lat,
                destino_nome: a.dest_nome,
                destino_uf: a.dest_uf,
                destino_lon: a.dest_lon,
                destino_lat: a.dest_lat,
                [sig]: a.valor
            }));
        } else {
            const fluxosData = await garantirRegicFluxos();
            if (fluxosData && fluxosData.fluxos_pe) data.fluxos_pe = fluxosData.fluxos_pe;
            fluxosParaMapa0 = data.fluxos_pe || [];
        }
        const geoJsonRegic = await obterGeoJSONRedeRegic();
        renderizarMapaRotasCluster0(
            `rd_map_cluster0`,
            `rd_legenda_cluster0`,
            sig,
            geoJsonRegic || geoJsonTarget,
            fluxosParaMapa0,
            mapasRD[0],
            (m) => { mapasRD[0] = m; window.reaplicarCamadasTerritoriaisRegioes(); },
            nomeRD
        );
        if (!document.getElementById('rd_chart0_collapse')?.classList.contains('d-none')) {
            renderizarChartCluster0RD(sig, data.regic_rd, nomeRD, fluxosParaMapa0);
        }
    } else {
        renderizarMapaClusterRD(
            cNum,
            `rd_map_cluster${slot}`,
            `rd_legenda_cluster${slot}`,
            sig,
            geoJsonTarget,
            ind,
            muns,
            mapasRD[slot],
            (m) => {
                mapasRD[slot] = m;
                if (slot === 0) window.reaplicarCamadasTerritoriaisRegioes();
            },
            GRUPOS_CLUSTER_SELECT[cNum]
        );

        if (cNum === 0) {
            if (!document.getElementById('rd_chart0_collapse')?.classList.contains('d-none')) {
                renderizarChartCluster0RD(sig, data.regic_rd, nomeRD);
            }
        } else {
            if (!document.getElementById('rd_chart1_collapse')?.classList.contains('d-none')) {
                renderizarChartClusterRD(cNum, sig, ind, muns);
            }
            if (!document.getElementById('rd_hist1_collapse')?.classList.contains('d-none')) {
                renderizarChartEvolucaoRD(cNum, sig, ind);
            }
        }
    }
    clusterRenderizado[cNum] = true;
    ocultarSpinnerRD(`rd_spinner_map_cluster${slot}`);
    ocultarSpinnerRD(`rd_spinner_chart_cluster${slot}`);
    if (slot > 0) ocultarSpinnerRD(`rd_spinner_hist_cluster${slot}`);
}

window.atualizarVariavelCluster = function (clusterNum, novaSigla) {
    const slot = (clusterNum === 0) ? 0 : 1;
    varAtivaCluster[clusterNum] = novaSigla;
    mostrarSpinnerRD(`rd_spinner_map_cluster${slot}`);
    mostrarSpinnerRD(`rd_spinner_chart_cluster${slot}`);
    if (slot > 0) {
        mostrarSpinnerRD(`rd_spinner_hist_cluster${slot}`);
    }
    if (dadosBrutosRD) {
        renderizarClusterEspecifico(clusterNum);
    }
};

function gerarSinteseCluster(numCluster, muns, ind, nomeRD) {
    if (numCluster === 0) {
        return `Dimensão panorâmica (Visão Estadual - Pernambuco) dedicada às dinâmicas de integração territorial: Acessibilidade de busca e escoamento, índices de atração e centralidade das redes urbanas. Contextualiza o papel estratégico da RD <b>${nomeRD}</b> no sistema de cidades do Estado.`;
    }
    
    // Motor inteligente: Calcula a mediana da região para um indicador específico
    const getMed = (sigla) => {
        let vals = [];
        muns.forEach(m => {
            const normName = String(m.municipio || '').normalize("NFD").replace(/[\u0300-\u036f]/g, "").toUpperCase().trim();
            const items = (ind || []).filter(i => String(i.nm_municipio).normalize("NFD").replace(/[\u0300-\u036f]/g, "").toUpperCase().trim().includes(normName) && String(i.sigla_indicador).toLowerCase() === sigla.toLowerCase()).sort((a, b) => b.ano - a.ano);
            if(items.length){
                let v = parseFloat(String(items[0].indicador).replace(',', '.'));
                if(!isNaN(v)) vals.push(v);
            }
        });
        if(!vals.length) return null;
        vals.sort((a,b)=>a-b);
        let mid = Math.floor(vals.length / 2);
        return vals.length % 2 !== 0 ? vals[mid] : (vals[mid - 1] + vals[mid]) / 2;
    };

    if (numCluster === 1) {
        // Demográfico e de Capital Humano
        let rdPop = getMed('rd_pop') || 0;
        let indEnv = getMed('ind_envelhecimento') || 0;
        let ideb9 = getMed('ideb_9ano') || 0;
        let tdi9 = getMed('tdi_9ano') || 0;
        
        let txtBonus = (rdPop > 50 || indEnv > 60) 
            ? `Valores elevados na região (Razão de Dependência mediana de <b>${numeroRegional(rdPop, 1)}</b> e Índice de Envelhecimento de <b>${numeroRegional(indEnv, 1)}</b>) indicam esgotamento do bônus demográfico, exigindo readequação na oferta de leitos, atenção primária (icsap) e controle de DCNT.`
            : `Com Razão de Dependência mediana em <b>${numeroRegional(rdPop, 1)}</b> e Índice de Envelhecimento em <b>${numeroRegional(indEnv, 1)}</b>, a região usufrui do bônus demográfico, oportunidade que demanda políticas focadas na absorção dessa força de trabalho.`;
        
        let txtEdu = `Na educação, a mediana regional do IDEB (Anos Finais) é <b>${numeroRegional(ideb9, 1)}</b> com distorção idade-série de <b>${numeroRegional(tdi9, 1)}%</b>. ${(tdi9 > 20 || ideb9 < 4.5) ? 'Taxas altas de distorção e baixo IDEB sinalizam represamento no fluxo escolar, comprometendo a qualificação e a produtividade futura da População em Idade Ativa.' : 'Indicadores evidenciam um fluxo escolar estruturado, impulsionando a qualificação e produtividade futura do capital humano local.'}`;

        return `A dimensão avalia a transição demográfica e a qualidade da formação do capital humano na RD <b>${nomeRD}</b>. ${txtBonus} ${txtEdu}`;
        
    } else if (numCluster === 2) {
        // Infraestrutura, C&T e Conectividade
        let cobFibra = getMed('cob_fibra') || 0;
        if(cobFibra <= 1 && cobFibra > 0) cobFibra *= 100;
        let estabTec = getMed('pct_estab_alta_tec') || 0;
        if(estabTec <= 1 && estabTec > 0) estabTec *= 100;

        let txtConect = (cobFibra < 50) 
            ? `Baixos valores de acesso à fibra óptica (mediana de <b>${numeroRegional(cobFibra, 1)}%</b>) revelam gargalos de isolamento digital, travando a atração de empresas, a inovação e o suporte tecnológico à produção no campo.`
            : `A região apresenta boa infraestrutura de fibra óptica (mediana de <b>${numeroRegional(cobFibra, 1)}%</b>), essencial para integrar o território às redes globais de informação e cadeias logísticas.`;
            
        let txtCti = `A especialização do ecossistema mede uma proporção mediana de <b>${numeroRegional(estabTec, 2)}%</b> de estabelecimentos de alta tecnologia. O indicador direciona investimentos em conectividade para expandir redes.`;

        return `A dimensão avalia o adensamento digital, a infraestrutura de telecomunicações e a integração territorial da RD <b>${nomeRD}</b>. ${txtConect} ${txtCti}`;
        
    } else if (numCluster === 3) {
        // Econômico Regional e Vocações
        let pibpc = getMed('pibpc') || 0;
        let vAgro = getMed('vab_agro') || 0;
        let vInd = getMed('vab_ind') || 0;
        let vServ = getMed('vab_serv') || 0;
        let vAdm = getMed('vab_adm') || 0;
        let totalVab = vAgro + vInd + vServ + vAdm;
        let pctAdm = totalVab > 0 ? (vAdm / totalVab) * 100 : 0;

        let txtEcon = `A dimensão mapeia a dinâmica produtiva, a densidade tecnológica e a inserção externa da RD <b>${nomeRD}</b>. Analisa-se o PIB per capita, cuja mediana atual é de <b>R$ ${pibpc.toLocaleString('pt-BR', {maximumFractionDigits:0})}</b>.`;
        
        let txtVab = (pctAdm > 40) 
            ? `A alta participação do VAB da Administração Pública (mediana de <b>${numeroRegional(pctAdm, 1)}%</b> da economia) expõe dependência fiscal e fragilidade da iniciativa privada local.`
            : `A participação da Administração Pública (<b>${numeroRegional(pctAdm, 1)}%</b>) atesta maior diversificação e pujança da iniciativa privada (Agro, Indústria e Serviços) na composição econômica da região.`;

        return `${txtEcon} ${txtVab}`;
        
    } else if (numCluster === 4) {
        // Vulnerabilidade, Saneamento e Segurança
        let ivcad = getMed('ivcad') || 0;
        let txCad = getMed('tx_cad_pessoas') || 0;
        if(txCad <= 1 && txCad > 0) txCad *= 100;
        let agua = getMed('pct_agua_rede') || 0;
        if(agua <= 1 && agua > 0) agua *= 100;
        let mvi = getMed('mvi') || 0;

        let txtVul = `A dimensão mensura a extensão da pobreza, os déficits de infraestrutura sanitária e a violência urbana. O Índice de Vulnerabilidade (IVCAD) mediano de <b>${numeroRegional(ivcad, 3)}</b> e a proporção de <b>${numeroRegional(txCad, 1)}%</b> da população no CadÚnico mapeiam a carência socioeconômica.`;
        
        let txtSan = (agua < 70) 
            ? `No saneamento, os baixos percentuais de cobertura de água (mediana de <b>${numeroRegional(agua, 1)}%</b>) agravam as condições habitacionais e elevam internações por causas evitáveis.`
            : `O saneamento apresenta uma cobertura mediana de água de <b>${numeroRegional(agua, 1)}%</b>, auxiliando no controle de causas evitáveis de adoecimento.`;
            
        let txtSeg = `Na segurança pública, valores medianos de <b>${numeroRegional(mvi, 0)}</b> Mortes Violentas Intencionais (MVI) deterioram o bem-estar social e afugentam investimentos locais. O diagnóstico orienta a alocação de recursos em áreas críticas de proteção social.`;

        return `${txtVul} ${txtSan} ${txtSeg}`;

    } else if (numCluster === 5) {
        // Dimensão 5: Capacidade e Gestão Fiscal
        const fiscais = dadosBrutosRD?.fiscais_rd || [];
        const anoRef = obterAnoFiscalReferencia(fiscais);
        const normText = (str) => String(str || '').normalize("NFD").replace(/[\u0300-\u036f]/g, "").toUpperCase().trim();
        
        let totalRCL = 0, totalInvest = 0, totalRec = 0, totalTransf = 0, totalImpostos = 0;
        let totalResOrc = 0, totalResPrim = 0;
        let contagemCapag = { 'A': 0, 'B': 0, 'C': 0, 'D': 0 };
        let listaInvestMuns = [];

        muns.forEach(m => {
            const normName = normText(m.municipio || '');
            let rcl = extrairValorFiscal(normName, 'fisc_rcl', anoRef, fiscais) || 0;
            let inv = extrairValorFiscal(normName, 'fisc_investimentos', anoRef, fiscais) || 0;
            let rec = extrairValorFiscal(normName, 'fisc_rec_total', anoRef, fiscais) || 0;
            let tu = extrairValorFiscal(normName, 'fisc_transf_uniao_corr', anoRef, fiscais) || 0;
            let imp = extrairValorFiscal(normName, 'fisc_rec_impostos', anoRef, fiscais) || 0;
            let resO = extrairValorFiscal(normName, 'fisc_resultado_orcamentario', anoRef, fiscais) || 0;
            let resP = extrairValorFiscal(normName, 'fisc_resultado_primario', anoRef, fiscais) || 0;

            totalRCL += rcl;
            totalInvest += inv;
            totalRec += rec;
            totalTransf += tu;
            totalImpostos += imp;
            totalResOrc += resO;
            totalResPrim += resP;

            if (inv > 0) listaInvestMuns.push({ nome: m.municipio, inv: inv, taxa: rcl > 0 ? (inv / rcl) * 100 : 0 });

            let cLetter = String(m.capag || m.CAPAG || '').trim().toUpperCase();
            if (!cLetter || cLetter === 'N.D.' || cLetter === 'UNDEFINED' || cLetter === '-') {
                const itemC = (ind || []).find(i => {
                    const matchMun = (m.ibge6 && i.ibge6 && String(i.ibge6).slice(0, 6) === String(m.ibge6).slice(0, 6)) || normText(i.nm_municipio) === normName;
                    return matchMun && (String(i.nm_indicador || '').toLowerCase().trim() === 'capag' || String(i.sigla_indicador || '').toLowerCase().trim() === 'capag');
                });
                if (itemC && itemC.indicador) cLetter = String(itemC.indicador).trim().toUpperCase();
            }
            if (contagemCapag[cLetter] !== undefined) contagemCapag[cLetter]++;
        });

        listaInvestMuns.sort((a, b) => b.inv - a.inv);
        const topInvestMun = listaInvestMuns.length ? listaInvestMuns[0] : null;

        const fmtValBi = (v) => (Math.abs(v) >= 1e9) ? "R$ " + (v / 1e9).toFixed(2).replace('.', ',') + " Bi" : (Math.abs(v) >= 1e6) ? "R$ " + (v / 1e6).toFixed(1).replace('.', ',') + " Mi" : "R$ " + v.toLocaleString('pt-BR', { maximumFractionDigits: 0 });

        let pctTransf = totalRec > 0 ? (totalTransf / totalRec) * 100 : 0;
        let pctImpostos = totalRec > 0 ? (totalImpostos / totalRec) * 100 : 0;
        let taxaInvestRegional = totalRCL > 0 ? (totalInvest / totalRCL) * 100 : 0;

        let txtReceitas = `A análise das receitas consolidadas registra uma Receita Corrente Líquida (RCL) regional de <b>${fmtValBi(totalRCL)}</b> e Receitas Realizadas de <b>${fmtValBi(totalRec)}</b> (exercício ${anoRef}). As transferências correntes da União representam <b>${numeroRegional(pctTransf, 1)}%</b> das receitas, enquanto a arrecadação própria de tributos responde por <b>${numeroRegional(pctImpostos, 1)}%</b> (${fmtValBi(totalImpostos)}), ${pctTransf > 70 ? 'evidenciando elevada dependência de repasses constitucionais e demanda por fortalecimento da base tributária local' : 'demonstrando razoável autonomia de receitas próprias frente às despesas de custeio'}.`;

        let txtInvest = `Na despesa de capital, a região empenhou/liquidou <b>${fmtValBi(totalInvest)}</b> em investimentos públicos, o que corresponde a <b>${numeroRegional(taxaInvestRegional, 1)}%</b> da RCL regional. ${topInvestMun ? `O município com maior volume de investimentos no exercício foi <b>${topInvestMun.nome}</b> (${fmtValBi(topInvestMun.inv)}).` : ''} ${taxaInvestRegional >= 8 ? 'O índice reflete um ritmo ativo de expansão da infraestrutura urbana e serviços públicos locais.' : 'A proporção moderada de investimentos sobre a receita aponta que os orçamentos municipais estão predominantemente absorvidos por despesas correntes de manutenção e folha de pessoal.'}`;

        let txtResultados = `Quanto aos resultados fiscais e solvência, a RD totalizou um Resultado Orçamentário de <b>${fmtValBi(totalResOrc)}</b> e Resultado Primário de <b>${fmtValBi(totalResPrim)}</b> (${totalResOrc >= 0 ? 'equilíbrio/superávit orçamentário consolidado' : 'déficit orçamentário agregado'}). Na classificação de Capacidade de Pagamento da STN (CAPAG), <b>${contagemCapag.A || 0}</b> município(s) possuem nota A, <b>${contagemCapag.B || 0}</b> possuem nota B e <b>${(contagemCapag.C || 0) + (contagemCapag.D || 0)}</b> apresentam nota C/D, balizando a aptidão da região para captar operações de crédito com garantia da União.`;

        return `A dimensão examina a saúde fiscal, a dependência de transferências e a capacidade de investimento dos municípios da RD <b>${nomeRD}</b>.<br/><br/>${txtReceitas}<br/><br/>${txtInvest}<br/><br/>${txtResultados}`;
    }
    return "";
}

function numeroRegional(valor, casas = 0) {
    if (valor == null || valor === '' || !Number.isFinite(Number(valor))) return '—';
    return Number(valor).toLocaleString('pt-BR', { minimumFractionDigits: casas, maximumFractionDigits: casas });
}

function participacaoRegionalPE(total, ano, siglas) {
    const indicadores = window.dadosSocioAmbientaisUFs?.PE || [];
    for (const sigla of siglas) {
        const referencia = indicadores.find(i => i.sigla_indicador === sigla && Number(i.ano) === ano && Number(i.valor) > 0);
        if (referencia && total != null) return numeroRegional(total / referencia.valor * 100, 1) + '%';
    }
    return null;
}

function renderizarModuloRegional(data) {
    const tipoAtivo = data.tipo || window.tipoAgrupamentoRegioes || 'rd';
    const isCons = data.is_consorcio || tipoAtivo === 'consorcio';
    const nomeRD = data.rd || (isCons ? "Consórcio Intermunicipal" : "Recorte Regional");
    const tipoLabel = data.tipo_label || ((window.tiposRegionalizacaoCache || []).find(t => t.key === tipoAtivo)?.label) || '';
    $('#regional_titulo_rd, #rd_sticky_nome_atual').text(nomeRD);
    $('#rd_tipo_atual').text(tipoLabel || $('#regioes_tipo_agrupamento option:selected').text());
    $('#rd_scrollspy_nav .rd-so-economia').toggleClass('d-none', tipoAtivo !== 'rd');

    // Atualiza cabeçalhos e rodapés dos KPIs
    const $kpiCardMun = $('#rd_kpi_qtd_muns').closest('.kpi-modern-card');
    const $kpiCardInv = $('#rd_kpi_investimento_total').closest('.kpi-modern-card');
    if ($kpiCardInv.length) {
        const qtdAcoes = data.iniciativas_resumo?.qtd ?? data.iniciativas_rd?.length;
        $kpiCardInv.find('.kpi-modern-footer').text(qtdAcoes == null ? 'Sem informação' : `${numeroRegional(qtdAcoes)} ${Number(qtdAcoes) === 1 ? 'iniciativa' : 'iniciativas'}`);
    }

    const muns = data.demografia_rd || [];
    const ind = data.indicadores_rd || [];
    const inis = data.iniciativas_rd || [];
    const normText = (str) => String(str || '').normalize("NFD").replace(/[\u0300-\u036f]/g, "").toUpperCase().trim();

    $('#rd_kpi_qtd_muns').text(muns.length);
    if ($kpiCardMun.length) {
        const baseMuns = muns.length > 184 ? 185 : 184;
        const pctMuns = Math.min(100, (muns.length / baseMuns) * 100).toFixed(1).replace('.', ',');
        $kpiCardMun.find('.kpi-modern-footer').text(`${pctMuns}% dos municípios de PE`);
    }

    const numeros = valores => valores.map(v => parseFloat(String(v).replace(',', '.'))).filter(Number.isFinite);
    const soma = valores => valores.reduce((total, valor) => total + valor, 0);
    const populacoes = numeros(muns.map(m => m.pop_2026));
    const popTotal = soma(populacoes);
    $('#rd_kpi_pop_total').text(populacoes.length ? popTotal.toLocaleString('pt-BR') : 'Sem dado');

    const seriePib = ind.filter(i => String(i.sigla_indicador).toLowerCase() === 'pib_1000');
    const anoPib = seriePib.reduce((ano, i) => Math.max(ano, Number(i.ano) || 0), 0);
    const pibs = numeros(seriePib.filter(i => !anoPib || Number(i.ano) === anoPib).map(i => i.indicador));
    const pibTotal = soma(pibs) * 1000;
    
    const formataBi = (v) => (v >= 1e9) ? "R$ " + (v / 1e9).toFixed(2).replace('.', ',') + " Bi" : "R$ " + (v / 1e6).toFixed(2).replace('.', ',') + " Mi";
    $('#rd_kpi_pib_total').text(!pibs.length ? 'Sem dado' : pibTotal ? formataBi(pibTotal) : 'R$ 0');
    const participacaoPop = participacaoRegionalPE(populacoes.length ? popTotal : null, 2026, ['populacao_total', 'populacao']);
    const participacaoPib = participacaoRegionalPE(pibs.length ? pibTotal : null, anoPib, ['pib_total_reais', 'pib_total', 'pib']);
    const referencia = { popTotal, pibTotal, participacaoPop, participacaoPib, anoPib };
    const cardPib = $('#rd_kpi_pib_total').closest('.kpi-modern-card');
    cardPib.find('.kpi-modern-title').text(anoPib ? `PIB regional (${anoPib})` : 'PIB regional');
    cardPib.find('.kpi-modern-footer').text(participacaoPib ? `${participacaoPib} do PIB estadual` : 'Sem comparação estadual');
    $('#rd_kpi_pop_total').closest('.kpi-modern-card').find('.kpi-modern-footer')
        .text(participacaoPop ? `${participacaoPop} da população de PE` : 'Sem comparação estadual');

    const investimentos = numeros(inis.map(i => i.valor_total));
    const invTotal = data.iniciativas_resumo?.valor_total ?? (investimentos.length ? soma(investimentos) : null);
    $('#rd_kpi_investimento_total').text(!Number.isFinite(invTotal) ? 'Sem dado' : invTotal ? formataBi(invTotal) : 'R$ 0');
    document.getElementById('subaba_rd_diagnostico').toggleAttribute('data-incompleto',
        !populacoes.length || !pibs.length || !Number.isFinite(invTotal));

    // Micro-KPIs Fiscais da RD (Dimensão 5)
    if (data.fiscais_rd && data.fiscais_rd.length) {
        const anoRef = obterAnoFiscalReferencia(data.fiscais_rd);
        let totalRCL = 0, totalInvest = 0, totalRec = 0, totalTransf = 0;
        let contagemCapag = { 'A': 0, 'B': 0, 'C': 0, 'D': 0 };

        muns.forEach(m => {
            const normName = normText(m.municipio || '');
            let rcl = extrairValorFiscal(normName, 'fisc_rcl', anoRef, data.fiscais_rd) || 0;
            let inv = extrairValorFiscal(normName, 'fisc_investimentos', anoRef, data.fiscais_rd) || 0;
            let rec = extrairValorFiscal(normName, 'fisc_rec_total', anoRef, data.fiscais_rd) || 0;
            let tu = extrairValorFiscal(normName, 'fisc_transf_uniao_corr', anoRef, data.fiscais_rd) || 0;
            
            totalRCL += rcl;
            totalInvest += inv;
            totalRec += rec;
            totalTransf += tu;

            let cLetter = String(m.capag || m.CAPAG || '').trim().toUpperCase();
            if (!cLetter || cLetter === 'N.D.' || cLetter === 'UNDEFINED' || cLetter === '-') {
                const itemC = (ind || []).find(i => {
                    const matchMun = (m.ibge6 && i.ibge6 && String(i.ibge6).slice(0, 6) === String(m.ibge6).slice(0, 6)) || normText(i.nm_municipio) === normName;
                    return matchMun && (String(i.nm_indicador || '').toLowerCase().trim() === 'capag' || String(i.sigla_indicador || '').toLowerCase().trim() === 'capag');
                });
                if (itemC && itemC.indicador) cLetter = String(itemC.indicador).trim().toUpperCase();
            }
            if (contagemCapag[cLetter] !== undefined) contagemCapag[cLetter]++;
        });

        $('#rd_fisc_kpi_rcl').text(totalRCL > 0 ? formataBi(totalRCL) : "R$ -");
        $('#rd_fisc_kpi_invest').text(totalInvest > 0 ? formataBi(totalInvest) : "R$ -");
        
        let pctDep = totalRec > 0 ? (totalTransf / totalRec) * 100 : 0;
        $('#rd_fisc_kpi_dep').text(pctDep > 0 ? pctDep.toFixed(1).replace('.', ',') + "%" : "-%");

        let modaCapag = 'B';
        let maxCount = -1;
        Object.keys(contagemCapag).forEach(k => {
            if (contagemCapag[k] > maxCount && contagemCapag[k] > 0) {
                maxCount = contagemCapag[k];
                modaCapag = k;
            }
        });
        $('#rd_fisc_kpi_capag').text(`Grau ${modaCapag} (${contagemCapag[modaCapag] || 0} muns)`);
    }

    // Renderiza a Análise Dimensional Integrada da RD (6 Dimensões) e enriquece assincronamente com Pernambuco em Rede
    try {
        window._redesRecorteAtual = null;
        renderizarResumoExecutivoRegional(data, nomeRD, referencia);
        if (window.AuroraRedes && typeof window.AuroraRedes.carregarRecorteRedes === 'function') {
            const reqKey = `${tipoAtivo}|${nomeRD}`;
            window._rdResumoRedesReqKey = reqKey;
            window.AuroraRedes.carregarRecorteRedes(tipoAtivo, nomeRD).then(redesRecorte => {
                if (window._rdResumoRedesReqKey === reqKey && redesRecorte && redesRecorte.resumo) {
                    window._redesRecorteAtual = redesRecorte;
                    renderizarResumoExecutivoRegional(data, nomeRD, referencia, redesRecorte);
                }
            }).catch(() => {});
        }
    } catch (errResumo) {
        console.error("[Regioes] Erro nao fatal no resumo executivo:", errResumo);
    }

    // Reset dos estados de hidratação sob demanda (Desenvolvimento Regional + 2 mapas + matriz)
    clusterRenderizado = { 0: false, 1: false, 2: false, 3: false, 4: false, 5: false };
    matrizRenderizada = false;
    cargaEconomicaRD = null;

    if (regioesObserver) {
        regioesObserver.disconnect();
        regioesObserver = null;
    }

    // CARGA PROGRAMÁTICA (ON-DEMAND): a 1ª dobra carrega apenas textos/KPIs/Resumo Executivo;
    // Desenvolvimento Regional, Mapas e Matriz são hidratados apenas quando solicitados ou visíveis na viewport.
    if ('IntersectionObserver' in window) {
        regioesObserver = new IntersectionObserver((entries) => {
            entries.forEach(entry => {
                if (entry.isIntersecting) {
                    const targetId = entry.target.id;
                    hidratarSecaoRegioes(targetId);
                    regioesObserver.unobserve(entry.target);
                }
            });
        }, {
            root: document.querySelector('.aurora-content-area') || null,
            rootMargin: '220px 0px',
            threshold: 0.01
        });

        ['sec_desenvolvimento_regional'].forEach(id => {
            const el = document.getElementById(id);
            if (el) regioesObserver.observe(el);
        });
    } else {
        setTimeout(() => {
            hidratarSecaoRegioes('sec_desenvolvimento_regional');
        }, 200);
    }

    // Se houve navegação direta para uma seção específica (ex.: vindo de Municípios ou Mapas)
    if (window.secaoAlvoRegioes) {
        const alvo = window.secaoAlvoRegioes;
        window.secaoAlvoRegioes = null;
        hidratarSecaoRegioes(alvo);
        setTimeout(() => window.rolarParaSecaoRegioes(alvo), 120);
    }
}

window.imprimirRegioes = async function (modo = 'completo') {
    const botao = document.getElementById('rd_pdf');
    const aba = document.querySelector('#aba_regioes.active [id^="subaba_rd_"]:not(.d-none)');
    if (!aba || botao.disabled) return;
    const dados = dadosBrutosRD;
    const diagnostico = aba.id === 'subaba_rd_diagnostico';
    if (!diagnostico) modo = 'atual';
    if (diagnostico && modo !== 'resumo') {
        await hidratarSecaoRegioes('sec_desenvolvimento_regional');
        if (dados !== dadosBrutosRD || !aba.offsetWidth || botao.disabled) {
            aba.querySelector('#eco_rd_conteudo .rd-aviso button')?.focus();
            return;
        }
    }
    const comparativo = aba.id === 'subaba_rd_comparacao';
    const selecoes = [...aba.querySelectorAll('select')].filter(s => s.offsetWidth && s.value);
    $('#rd_capa_titulo').text(diagnostico ? 'Diagnóstico regional' : comparativo ? 'Comparativo regional' : 'Redes e aderência');
    $('#capa_nome_rd').text(diagnostico
        ? $('#regional_titulo_rd').text() + ' — ' + $('#rd_tipo_atual').text()
        : selecoes.map(s => s.selectedOptions[0].text).join(' · ') || 'Pernambuco');
    $('#rd_capa_modo').text({ resumo: 'Resumo executivo', completo: 'Relatório completo', atual: 'Visualização atual' }[modo]);
    aba.dataset.relatorio = modo;
    window.print();
};

let detalhesFechadosRD = [];
window.addEventListener('beforeprint', () => {
    const painel = document.querySelector('#aba_regioes.active #subaba_rd_diagnostico:not(.d-none)');
    if (!painel || painel.dataset.relatorio !== 'completo') return;
    detalhesFechadosRD = [...painel.querySelectorAll('.rd-card-details:not([open])')];
    detalhesFechadosRD.forEach(d => { d.open = true; });
});

window.addEventListener('afterprint', () => {
    detalhesFechadosRD.forEach(d => { d.open = false; });
    detalhesFechadosRD = [];
    document.querySelectorAll('#aba_regioes [data-relatorio]').forEach(el => delete el.dataset.relatorio);
});

// -------------------------------------------------------------
// HELPER: GRID DE CARDS DE RANKING (ESTILO TABELA DE CARDS)
// -------------------------------------------------------------
function renderizarCardsRankingRD(dom, itens, opts) {
    if (!dom) return;
    const oldChart = (typeof echarts !== 'undefined') ? echarts.getInstanceByDom(dom) : null;
    if (oldChart) {
        try { oldChart.dispose(); } catch (e) {}
    }

    if (!itens || itens.length === 0) {
        dom.innerHTML = `
            <div class="d-flex flex-column align-items-center justify-content-center text-center py-5 text-slate-600">
                <svg class="aurora-icon text-slate-400 text-2xl mb-2" aria-hidden="true"><use href="#icon-status-vazio"></use></svg>
                <div class="text-xs font-black uppercase tracking-wider text-slate-700">Sem dados disponíveis para ranking</div>
            </div>`;
        return;
    }

    const titulo = opts?.titulo || 'Ranking';
    const subtitulo = opts?.subtitulo || '';
    const cardsHtml = itens.map((item, idx) => {
        const pos = idx + 1;
        const borderCls = item.isDestaque
            ? 'border-2 border-[#ff5a26] shadow-sm bg-orange-50/20'
            : 'border border-slate-200/90 shadow-2xs bg-white';
        const badgePosCls = item.isDestaque ? 'bg-[#ff5a26] text-white' : 'bg-slate-600 text-white';
        const clickAttr = item.clickable
            ? `onclick="window.irParaMunicipio && window.irParaMunicipio('${String(item.name).replace(/'/g, "\\'")}')" title="Abrir Ficha Municipal de ${item.name}"`
            : '';
        const cursorCls = item.clickable ? 'cursor-pointer hover:shadow-md hover:border-slate-300' : '';

        let histHtml = '';
        if (item.valorAnteriorFmt) {
            let varBadge = `<span class="badge bg-slate-100 text-slate-700 rounded-md px-2 py-0.5 text-[11px] font-bold">0,00%</span>`;
            if (item.variacaoPct !== null && item.variacaoPct !== undefined && !isNaN(item.variacaoPct)) {
                const v = item.variacaoPct;
                const vStr = Math.abs(v).toLocaleString('pt-BR', { minimumFractionDigits: 2, maximumFractionDigits: 2 }) + '%';
                if (v > 0.005) {
                    varBadge = `<span class="badge bg-emerald-50 text-emerald-700 border border-emerald-200 rounded-md px-2 py-0.5 text-[11px] font-bold"><svg class="aurora-icon me-1" aria-hidden="true"><use href="#icon-acao-recolher-dropdown"></use></svg>${vStr}</span>`;
                } else if (v < -0.005) {
                    varBadge = `<span class="badge bg-rose-50 text-rose-700 border border-rose-200 rounded-md px-2 py-0.5 text-[11px] font-bold"><svg class="aurora-icon me-1" aria-hidden="true"><use href="#icon-acao-expandir-dropdown"></use></svg>${vStr}</span>`;
                }
            }
            histHtml = `
                <div class="d-flex justify-content-between align-items-center text-xs mt-1">
                    <span class="text-slate-600 font-medium">${item.anoAnterior ? `Anterior (${item.anoAnterior}):` : 'Anterior:'}</span>
                    <span class="font-bold text-slate-700">${item.valorAnteriorFmt}</span>
                </div>
                <div class="d-flex justify-content-between align-items-center text-xs mt-1.5">
                    <span class="text-slate-600 font-medium">Variação:</span>
                    ${varBadge}
                </div>`;
        }

        return `
            <div class="rounded-2xl p-3.5 transition-all flex flex-col justify-between ${borderCls} ${cursorCls}" ${clickAttr}>
                <div class="d-flex align-items-center gap-2 mb-2.5 pb-2 border-b border-slate-100">
                    <span class="w-6 h-6 rounded-full d-inline-flex align-items-center justify-content-center text-[11px] font-black flex-shrink-0 ${badgePosCls}">${pos}º</span>
                    <span class="text-xs font-black text-slate-900 leading-snug break-words" title="${item.name}">${item.name}</span>
                </div>
                <div>
                    <div class="d-flex justify-content-between align-items-baseline text-xs">
                        <span class="text-slate-600 font-medium">${item.anoAtual ? `Atual (${item.anoAtual}):` : 'Atual:'}</span>
                        <strong class="text-sm font-black text-slate-900">${item.valorFmt}</strong>
                    </div>
                    ${histHtml}
                </div>
            </div>`;
    }).join('');

    dom.innerHTML = `
        <div class="d-flex align-items-center justify-content-between flex-wrap gap-2 mb-3">
            <div>
                <h6 class="text-xs font-black text-slate-800 uppercase tracking-wider mb-0">${titulo}</h6>
                ${subtitulo ? `<span class="text-[11px] text-slate-600 font-medium">${subtitulo}</span>` : ''}
            </div>
            <span class="badge bg-white text-slate-700 border border-slate-200 rounded-pill px-2.5 py-1 text-[11px] font-bold">${itens.length} registros</span>
        </div>
        <div class="grid grid-cols-1 sm:grid-cols-2 md:grid-cols-3 lg:grid-cols-4 xl:grid-cols-6 gap-3">
            ${cardsHtml}
        </div>`;
}

// -------------------------------------------------------------
// RANKING CLUSTER 0 (REGIC ESTADUAL COMPLETO - CARDS)
// -------------------------------------------------------------
function renderizarChartCluster0RD(siglaChave, dadosRegicEstadual, nomeRD, fluxosCustom) {
    const dom = document.getElementById('rd_chart_cluster0');
    if (!dom) return;

    const normText = (str) => String(str || '').normalize("NFD").replace(/[\u0300-\u036f]/g, "").toUpperCase().trim();
    const rdNorm = normText(nomeRD);
    const isCons = Boolean(dadosBrutosRD && (dadosBrutosRD.is_consorcio || window.tipoAgrupamentoRegioes === 'consorcio'));
    const usarMunsRecorte = isCons || (window.tipoAgrupamentoRegioes && window.tipoAgrupamentoRegioes !== 'rd');

    if (modoRotasCluster0) {
        const modo = window.modoRegicCluster0 || 'internas';
        const ufsFronteira = ['PE', 'PB', 'CE', 'PI', 'BA', 'AL'];
        let fluxosBase = (fluxosCustom || dadosBrutosRD?.fluxos_pe || []).filter(f => {
            const oUf = String(f.origem_uf || '').toUpperCase().trim();
            const dUf = String(f.destino_uf || '').toUpperCase().trim();
            if (modo === 'internas') return (oUf === 'PE' || !oUf) && (dUf === 'PE' || !dUf);
            if (modo === 'estaduais') return (oUf === 'PE' || dUf === 'PE') && ufsFronteira.includes(oUf) && ufsFronteira.includes(dUf);
            return true;
        });

        let destinosAgregados = {};
        fluxosBase.forEach(f => {
            let dest = f.destino_nome && f.destino_nome !== '-' ? f.destino_nome : f.destino;
            if (!dest) return;
            let valRaw = f[siglaChave];
            if (valRaw !== null && valRaw !== undefined && valRaw !== "-") {
                let val = parseFloat(String(valRaw).replace(',', '.'));
                if (!isNaN(val) && val > 0) {
                    let pertenceRD = usarMunsRecorte
                        ? (dadosBrutosRD?.demografia_rd || []).some(m => normText(m.municipio) === normText(dest))
                        : normText(f.destino_rd) === rdNorm;
                    if (!destinosAgregados[dest]) {
                        destinosAgregados[dest] = { name: dest, value: 0, isDestaque: pertenceRD, clickable: false };
                    }
                    destinosAgregados[dest].value += val;
                    if (pertenceRD) destinosAgregados[dest].isDestaque = true;
                }
            }
        });

        const itens = Object.values(destinosAgregados)
            .sort((a, b) => b.value - a.value)
            .map(d => ({ ...d, valorFmt: d.value.toLocaleString('pt-BR') + ' lig.' }));

        const tituloModo = modo === 'internas' ? 'Destinos em PE' : (modo === 'estaduais' ? 'Destinos Interestaduais' : 'Destinos Nacionais');
        renderizarCardsRankingRD(dom, itens, {
            titulo: `${tituloModo} (${obterNomeAmigavel(siglaChave)})`,
            subtitulo: `Em laranja: polos pertencentes a ${nomeRD}`
        });
        ocultarSpinnerRD('rd_spinner_chart_cluster0');
        return;
    }

    let polosUnicos = {};
    (dadosRegicEstadual || []).forEach(d => {
        let nomePolo = d.nome_arranjo && d.nome_arranjo !== "-" ? d.nome_arranjo : (d.nome_cidade && d.nome_cidade !== "-" ? d.nome_cidade : d.municipio);
        if (!nomePolo) return;
        let valRaw = d[siglaChave];
        if (valRaw !== null && valRaw !== undefined && valRaw !== "-") {
            let val = parseFloat(String(valRaw).replace(',', '.'));
            if (!isNaN(val)) {
                let pertenceRD = usarMunsRecorte
                    ? (dadosBrutosRD?.demografia_rd || []).some(m => normText(m.municipio) === normText(d.municipio))
                    : normText(d.regiao_de_desenvolvimento) === rdNorm;
                if (!polosUnicos[nomePolo]) {
                    polosUnicos[nomePolo] = { name: nomePolo, value: val, isDestaque: pertenceRD, clickable: false };
                } else if (pertenceRD) {
                    polosUnicos[nomePolo].isDestaque = true;
                }
            }
        }
    });

    const labelFmt = (val) => {
        let tipo = DICIONARIO_INDICADORES[siglaChave]?.tipo || 'absoluto';
        if (tipo === 'percentual') return val.toLocaleString('pt-BR', { minimumFractionDigits: 1, maximumFractionDigits: 1 }) + '%';
        if (tipo.includes('moeda')) return 'R$ ' + val.toLocaleString('pt-BR', { maximumFractionDigits: 0 });
        if (tipo === 'indice') return val.toLocaleString('pt-BR', { minimumFractionDigits: 2, maximumFractionDigits: 2 });
        return val.toLocaleString('pt-BR', { maximumFractionDigits: 2 });
    };

    const itens = Object.values(polosUnicos)
        .sort((a, b) => b.value - a.value)
        .map(d => ({ ...d, valorFmt: labelFmt(d.value) }));

    renderizarCardsRankingRD(dom, itens, {
        titulo: `Polos Estaduais de Pernambuco — ${obterNomeAmigavel(siglaChave)}`,
        subtitulo: `Em laranja: polos pertencentes a ${nomeRD}`
    });
    ocultarSpinnerRD('rd_spinner_chart_cluster0');
}

// -------------------------------------------------------------
// RANKING DE MUNICÍPIOS NO MAPA 2 (CARDS COM ATUAL, ANTERIOR E VARIAÇÃO)
// -------------------------------------------------------------
function renderizarChartClusterRD(cNum, siglaChave, indicadores, muns) {
    const slot = (cNum === 0) ? 0 : 1;
    const dom = document.getElementById(`rd_chart_cluster${slot}`);
    if (!dom) return;

    const normText = (str) => String(str || '').normalize("NFD").replace(/[\u0300-\u036f]/g, "").toUpperCase().trim();
    const anoRefFisc = (cNum === 5) ? obterAnoFiscalReferencia(dadosBrutosRD?.fiscais_rd) : null;

    const labelFmt = (val) => {
        if (siglaChave === 'capag') {
            const mapCapagText = { 4: 'A', 3: 'B', 2: 'C', 1: 'D' };
            return mapCapagText[val] || '-';
        }
        let tipo = DICIONARIO_INDICADORES[siglaChave]?.tipo || 'absoluto';
        if (tipo === 'percentual') return val.toLocaleString('pt-BR', { minimumFractionDigits: 1, maximumFractionDigits: 1 }) + '%';
        if (tipo.includes('moeda')) {
            const abs = Math.abs(val);
            if (abs >= 1e9) return 'R$ ' + (val / 1e9).toLocaleString('pt-BR', { minimumFractionDigits: 2, maximumFractionDigits: 2 }) + ' bi';
            if (abs >= 1e6) return 'R$ ' + (val / 1e6).toLocaleString('pt-BR', { minimumFractionDigits: 2, maximumFractionDigits: 2 }) + ' mi';
            return 'R$ ' + val.toLocaleString('pt-BR', { maximumFractionDigits: 0 });
        }
        if (tipo === 'indice') return val.toLocaleString('pt-BR', { minimumFractionDigits: 2, maximumFractionDigits: 2 });
        return val.toLocaleString('pt-BR', { maximumFractionDigits: 1 });
    };

    const normPct = (v) => (DICIONARIO_INDICADORES[siglaChave]?.tipo === 'percentual' && v <= 1 && v > 0) ? v * 100 : v;

    let dataList = [];
    muns.forEach(m => {
        let valFloat = null;
        let valPrev = null;
        let anoAtual = null;
        let anoAnterior = null;
        const normName = normText(m.municipio || '');

        if (cNum === 5) {
            if (siglaChave === 'capag') {
                let cLet = String(m.capag || m.CAPAG || '').trim().toUpperCase();
                if (!cLet || cLet === 'N.D.' || cLet === 'UNDEFINED' || cLet === '-') {
                    const itemC = (indicadores || []).find(i => {
                        const matchMun = (m.ibge6 && i.ibge6 && String(i.ibge6).slice(0, 6) === String(m.ibge6).slice(0, 6)) || normText(i.nm_municipio) === normName;
                        return matchMun && (String(i.nm_indicador || '').toLowerCase().trim() === 'capag' || String(i.sigla_indicador || '').toLowerCase().trim() === 'capag');
                    });
                    if (itemC && itemC.indicador) cLet = String(itemC.indicador).trim().toUpperCase();
                }
                const mapC = { 'A': 4, 'B': 3, 'C': 2, 'D': 1 };
                valFloat = mapC[cLet] || 0;
            } else {
                valFloat = extrairValorFiscal(normName, siglaChave, anoRefFisc, dadosBrutosRD?.fiscais_rd, m.ibge6);
                anoAtual = anoRefFisc;
                if (anoRefFisc) {
                    const prev = extrairValorFiscal(normName, siglaChave, anoRefFisc - 1, dadosBrutosRD?.fiscais_rd, m.ibge6);
                    if (prev !== null && !isNaN(prev)) {
                        valPrev = prev;
                        anoAnterior = anoRefFisc - 1;
                    }
                }
            }
        } else if (siglaChave === 'pop_2026') {
            valFloat = parseFloat(m.pop_2026);
            anoAtual = 2026;
        } else {
            const items = (indicadores || []).filter(i => {
                const matchMun = (m.ibge6 && i.ibge6 && String(i.ibge6).slice(0, 6) === String(m.ibge6).slice(0, 6)) || normText(i.nm_municipio) === normName;
                return matchMun && String(i.sigla_indicador || '').toLowerCase().trim() === siglaChave.toLowerCase();
            }).sort((a, b) => b.ano - a.ano);

            if (items.length) {
                const v0 = parseFloat(String(items[0].indicador).replace(',', '.'));
                if (!isNaN(v0)) {
                    valFloat = normPct(v0);
                    anoAtual = items[0].ano || null;
                }
                if (items.length >= 2) {
                    const v1 = parseFloat(String(items[1].indicador).replace(',', '.'));
                    if (!isNaN(v1)) {
                        valPrev = normPct(v1);
                        anoAnterior = items[1].ano || null;
                    }
                }
            }
        }

        if (valFloat !== null && !isNaN(valFloat)) {
            let variacaoPct = null;
            if (valPrev !== null && !isNaN(valPrev) && Math.abs(valPrev) > 0.0001) {
                variacaoPct = ((valFloat - valPrev) / Math.abs(valPrev)) * 100;
            }
            dataList.push({
                name: m.municipio,
                value: valFloat,
                valorFmt: labelFmt(valFloat),
                anoAtual: anoAtual,
                valorAnteriorFmt: (valPrev !== null && !isNaN(valPrev)) ? labelFmt(valPrev) : null,
                anoAnterior: anoAnterior,
                variacaoPct: variacaoPct,
                isDestaque: false,
                clickable: true
            });
        }
    });

    dataList.sort((a, b) => b.value - a.value);
    renderizarCardsRankingRD(dom, dataList, {
        titulo: `Ranking dos Municípios — ${obterNomeAmigavel(siglaChave)}`,
        subtitulo: 'Clique em um município para abrir sua Ficha Municipal'
    });
    ocultarSpinnerRD(`rd_spinner_chart_cluster${slot}`);
}

// -------------------------------------------------------------
// GRAFICO HISTÓRICO: DISTRIBUIÇÃO INTERQUARTIL (Q1 - MEDIANA - Q3)
// -------------------------------------------------------------
function renderizarChartEvolucaoRD(cNum, siglaChave, indicadores) {
    const slot = (cNum === 0) ? 0 : 1;
    const dom = document.getElementById(`rd_chart_hist_cluster${slot}`);
    if (!dom) return;
    
    let chart = echarts.getInstanceByDom(dom) || echarts.init(dom);
    chart.clear();

    // Se for o dado estático populacional que não possui histórico via banco
    if (siglaChave === 'pop_2026') {
        chart.setOption({
            title: { text: 'Série Histórica Indisponível para Projeção Pontual do IBGE', textStyle: { fontSize: 12, color: '#64748B', fontFamily: 'Jost' }, left: 'center', top: 'center' }
        }, true);
        ocultarSpinnerRD(`rd_spinner_hist_cluster${slot}`);
        return;
    }

    let dadosPorAno = {};

    if (cNum === 5) {
        if (siglaChave === 'capag') {
            chart.setOption({
                title: { text: 'Classificação Qualitativa - Sem Série Histórica Contínua', textStyle: { fontSize: 12, color: '#94A3B8', fontFamily: 'Jost' }, left: 'center', top: 'center' }
            }, true);
            ocultarSpinnerRD(`rd_spinner_hist_cluster${cNum}`);
            return;
        }

        const fiscais = dadosBrutosRD?.fiscais_rd || [];
        const normText = (str) => String(str || '').normalize("NFD").replace(/[\u0300-\u036f]/g, "").toUpperCase().trim();
        const anosDisponiveis = [...new Set(fiscais.map(f => parseFloat(f.exercicio)).filter(a => !isNaN(a) && a >= 2019 && a <= 2025))].sort((a,b) => a-b);
        const muns = dadosBrutosRD?.demografia_rd || [];

        anosDisponiveis.forEach(ano => {
            let valoresAno = [];
            muns.forEach(m => {
                const normName = normText(m.municipio || '');
                let v = extrairValorFiscal(normName, siglaChave, ano, fiscais);
                if (v !== null && !isNaN(v)) valoresAno.push(v);
            });
            if (valoresAno.length > 0) {
                dadosPorAno[ano] = valoresAno;
            }
        });
    } else {
        const indFilter = (indicadores || []).filter(i => String(i.sigla_indicador).toLowerCase() === siglaChave.toLowerCase());
        
        if (!indFilter.length) {
            chart.setOption({
                title: { text: 'Série Histórica Indisponível', textStyle: { fontSize: 12, color: '#94A3B8', fontFamily: 'Jost' }, left: 'center', top: 'center' }
            }, true);
            ocultarSpinnerRD(`rd_spinner_hist_cluster${cNum}`);
            return;
        }

        indFilter.forEach(i => {
            const ano = parseInt(i.ano);
            if (isNaN(ano)) return;
            let valFloat = parseFloat(String(i.indicador).replace(',', '.'));
            if (!isNaN(valFloat)) {
                if (DICIONARIO_INDICADORES[siglaChave]?.tipo === 'percentual' && valFloat <= 1 && valFloat > 0) {
                    valFloat = valFloat * 100;
                }
                if (!dadosPorAno[ano]) dadosPorAno[ano] = [];
                dadosPorAno[ano].push(valFloat);
            }
        });
    }

    const anos = Object.keys(dadosPorAno).map(Number).sort((a,b) => a-b);
    
    if (anos.length < 2) {
        chart.setOption({
            title: { text: 'Série Histórica Indisponível (Apenas 1 ano registrado)', textStyle: { fontSize: 12, color: '#94A3B8', fontFamily: 'Jost' }, left: 'center', top: 'center' }
        }, true);
        ocultarSpinnerRD(`rd_spinner_hist_cluster${cNum}`);
        return;
    }

    let q1Data = [];
    let q3DiffData = []; // Diferença Q3 - Q1 para o Stack Band
    let medianData = [];

    anos.forEach(ano => {
        const stats = getQuartiles(dadosPorAno[ano]);
        q1Data.push(stats.q1);
        q3DiffData.push(stats.q3 - stats.q1);
        medianData.push(stats.median);
    });

    const labelFmt = (val) => {
        let tipo = DICIONARIO_INDICADORES[siglaChave]?.tipo || 'absoluto';
        if (tipo === 'percentual') return val.toLocaleString('pt-BR', {minimumFractionDigits: 1, maximumFractionDigits:1}) + '%';
        if (tipo.includes('moeda')) {
            const abs = Math.abs(val);
            if (abs >= 1e9) return 'R$ ' + (val / 1e9).toLocaleString('pt-BR', {minimumFractionDigits: 2, maximumFractionDigits: 2}) + ' Bi';
            if (abs >= 1e6) return 'R$ ' + (val / 1e6).toLocaleString('pt-BR', {minimumFractionDigits: 2, maximumFractionDigits: 2}) + ' Mi';
            return 'R$ ' + val.toLocaleString('pt-BR', {maximumFractionDigits:0});
        }
        if (tipo === 'indice') return val.toLocaleString('pt-BR', {minimumFractionDigits:2, maximumFractionDigits:2});
        return val.toLocaleString('pt-BR');
    };

    let option = {
        title: { text: 'Evolução da Distribuição Interquartil', textStyle: { fontSize: 13, color: '#475569', fontFamily: 'Jost' }, left: 'left', top: 0 },
        tooltip: { 
            trigger: 'axis', 
            formatter: function (params) {
                let ano = params[0].axisValue;
                let q1 = params[0].data;
                let q3 = q1 + params[1].data;
                let med = params[2].data;
                return `<div style="font-family: Jost;">
                            <div style="font-weight: 800; color: #ff5a26; border-bottom: 1px solid #eee; padding-bottom: 2px; margin-bottom: 4px;">Série de ${ano}</div>
                            <span style="color:#64748b; font-size: 11px;">75º Percentil (Q3):</span> <b>${labelFmt(q3)}</b><br/>
                            <span style="color:#0C2856; font-size: 12px; font-weight:800;">Mediana: ${labelFmt(med)}</span><br/>
                            <span style="color:#64748b; font-size: 11px;">25º Percentil (Q1):</span> <b>${labelFmt(q1)}</b>
                        </div>`;
            } 
        },
        legend: { data: ['Banda de Quartis (Q1-Q3)', 'Mediana'], top: 0, right: 10, itemStyle: {opacity: 1} },
        grid: { left: '2%', right: '4%', bottom: '5%', top: '25%', containLabel: true },
        xAxis: { 
            type: 'category', 
            data: anos, 
            boundaryGap: false, 
            axisLine: { lineStyle: { color: '#cbd5e1' } }, 
            axisLabel: {fontFamily:'Jost', color: '#64748b', fontWeight: 'bold'} 
        },
        yAxis: { 
            type: 'value', 
            splitLine: { lineStyle: { type: 'dashed', color: '#f1f5f9' } }, 
            axisLabel: {
                fontFamily:'Jost', 
                color: '#64748b', 
                formatter: (v) => {
                    let tipo = DICIONARIO_INDICADORES[siglaChave]?.tipo || 'absoluto';
                    if (tipo.includes('moeda') && Math.abs(v) >= 1e9) return numeroRegional(v / 1e9, 1) + ' Bi';
                    if (tipo.includes('moeda') && Math.abs(v) >= 1e6) return (v/1e6).toFixed(0) + 'Mi';
                    if (tipo.includes('moeda') && Math.abs(v) >= 1000) return (v/1000).toFixed(0) + 'k';
                    if (tipo === 'absoluto' && Math.abs(v) >= 1000) return (v/1000) + 'k';
                    return v;
                }
            } 
        },
        series: [
            {
                name: 'Limite Inferior (Q1)',
                type: 'line',
                data: q1Data,
                stack: 'band',
                symbol: 'none',
                lineStyle: { opacity: 0 }
            },
            {
                name: 'Banda de Quartis (Q1-Q3)',
                type: 'line',
                data: q3DiffData,
                stack: 'band',
                symbol: 'none',
                lineStyle: { opacity: 0 },
                areaStyle: { color: cNum === 5 ? 'rgba(17, 120, 100, 0.2)' : 'rgba(52, 152, 219, 0.2)' }
            },
            {
                name: 'Mediana',
                type: 'line',
                data: medianData,
                symbol: 'circle',
                symbolSize: 6,
                itemStyle: { color: cNum === 5 ? '#117864' : '#0C2856' },
                lineStyle: { width: 3, color: cNum === 5 ? '#117864' : '#0C2856' }
            }
        ]
    };
    chart.setOption(option, true);
    window.addEventListener('resize', () => chart.resize());
    histChartsRD[slot] = chart;
    ocultarSpinnerRD(`rd_spinner_hist_cluster${slot}`);
}

// -------------------------------------------------------------
// HELPER: GERAÇÃO DE ARCOS / LINHAS CURVAS DIRECIONADAS
// -------------------------------------------------------------
function gerarLinhaCurva(p1, p2, numPontos = 16) {
    const lon1 = p1[0], lat1 = p1[1];
    const lon2 = p2[0], lat2 = p2[1];
    
    const midLon = (lon1 + lon2) / 2;
    const midLat = (lat1 + lat2) / 2;
    
    const dLon = lon2 - lon1;
    const dLat = lat2 - lat1;
    const dist = Math.sqrt(dLon * dLon + dLat * dLat);
    
    if (dist < 0.001) return [p1, p2];
    
    // Curvatura suave perpendicular (12% da distância euclidiana)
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

// -------------------------------------------------------------
// MAPA DINÂMICO DE ROTAS E FLUXOS REGIC (DIMENSÃO 0)
// -------------------------------------------------------------
function renderizarMapaRotasCluster0(containerId, legendaId, siglaChave, geojsonEstadual, fluxos, instMapa, setInst, nomeRD) {
    const dom = document.getElementById(containerId);
    if (!dom || !geojsonEstadual) {
        ocultarSpinnerRD('rd_spinner_map_cluster0');
        return;
    }

    const modo = window.modoRegicCluster0 || 'internas';
    const isCons = Boolean(dadosBrutosRD && (dadosBrutosRD.is_consorcio || window.tipoAgrupamentoRegioes === 'consorcio'));
    let rawGeo = typeof geojsonEstadual === 'string' ? JSON.parse(geojsonEstadual) : JSON.parse(JSON.stringify(geojsonEstadual));
    const normText = (str) => String(str || '').normalize("NFD").replace(/[\u0300-\u036f]/g, "").toUpperCase().trim();
    const rdNorm = normText(nomeRD);
    const ufsFronteira = ['PE', 'PB', 'CE', 'PI', 'BA', 'AL'];

    // Filtrar a malha GeoJSON de acordo com o modo
    let featuresFiltradas = (rawGeo.features || []).filter(ft => {
        const uf = String(ft.properties.uf || ft.properties.UF || (ft.properties.cod_ibge && String(ft.properties.cod_ibge).startsWith('26') ? 'PE' : '')).toUpperCase().trim();
        const isPE = (uf === 'PE' || ft.properties.pertence_pe === true || (ft.properties.cod_ibge && String(ft.properties.cod_ibge).startsWith('26')));
        if (modo === 'internas') {
            return isPE;
        } else if (modo === 'estaduais') {
            return ufsFronteira.includes(uf) || isPE;
        }
        return true; // Nacionais: toda a malha conectada
    });

    const geoData = {
        type: "FeatureCollection",
        features: featuresFiltradas
    };

    // Mapa base de todas as cidades para garantir que NENHUMA cidade fique sem sua bolinha de referência
    let cidadesMap = {};

    // 1. Inicializar todas as cidades presentes na malha visível
    geoData.features.forEach(ft => {
        const nome = ft.properties.nome_mun || ft.properties.municipio || ft.properties.Município || ft.properties.name || '';
        const uf = String(ft.properties.uf || ft.properties.UF || (ft.properties.cod_ibge && String(ft.properties.cod_ibge).startsWith('26') ? 'PE' : '')).toUpperCase().trim();
        const isPE = (uf === 'PE' || ft.properties.pertence_pe === true || (ft.properties.cod_ibge && String(ft.properties.cod_ibge).startsWith('26')));
        const normName = normText(nome);
        const pertenceRD = isPE && (dadosBrutosRD?.demografia_rd || []).some(m => normText(m.municipio) === normName);
        ft.properties.pertence_rd = pertenceRD;
        ft.properties.is_pe = isPE;

        let lon = parseFloat(ft.properties.longitude);
        let lat = parseFloat(ft.properties.latitude);

        // Se a feature não tiver lon/lat direto nas propriedades, calcula centróide da geometria
        if (isNaN(lon) || isNaN(lat)) {
            const coords = ft.geometry.coordinates;
            let sumX = 0, sumY = 0, count = 0;
            const proc = (c) => {
                if (Array.isArray(c) && typeof c[0] === 'number' && typeof c[1] === 'number') {
                    sumX += c[0]; sumY += c[1]; count++;
                }
            };
            if (ft.geometry.type === 'Polygon') coords[0].forEach(proc);
            else if (ft.geometry.type === 'MultiPolygon') coords.forEach(p => p[0].forEach(proc));
            if (count > 0) {
                lon = sumX / count;
                lat = sumY / count;
            }
        }

        if (!isNaN(lon) && !isNaN(lat) && nome) {
            const key = (normName + '_' + (uf || '')).trim();
            cidadesMap[key] = {
                nome: nome,
                uf: uf,
                lon: lon,
                lat: lat,
                pertence_rd: pertenceRD,
                is_pe: isPE,
                total_inflow: 0,
                total_outflow: 0,
                conexoes_total: 0
            };
        }
    });

    // Filtrar fluxos de acordo com o modo selecionado
    const fluxosFiltrados = (fluxos || []).filter(f => {
        const oUf = String(f.origem_uf || '').toUpperCase().trim();
        const dUf = String(f.destino_uf || '').toUpperCase().trim();
        if (modo === 'internas') {
            return (oUf === 'PE' || !oUf) && (dUf === 'PE' || !dUf);
        } else if (modo === 'estaduais') {
            const oFronteira = ufsFronteira.includes(oUf);
            const dFronteira = ufsFronteira.includes(dUf);
            return (oUf === 'PE' || dUf === 'PE') && oFronteira && dFronteira;
        } else if (modo === 'nacionais') {
            return true;
        }
        return true;
    });

    // 2. Montagem das Rotas (LineStrings com Curvatura)
    let rotasFeatures = [];

    fluxosFiltrados.forEach(f => {
        let valRaw = f[siglaChave];
        if (valRaw === undefined || valRaw === null || valRaw === "" || valRaw === "-") return;
        let val = parseFloat(String(valRaw).replace(',', '.'));
        if (isNaN(val) || val <= 0) return;

        let origLon = parseFloat(f.origem_lon), origLat = parseFloat(f.origem_lat);
        let destLon = parseFloat(f.destino_lon), destLat = parseFloat(f.destino_lat);
        if (isNaN(origLon) || isNaN(origLat) || isNaN(destLon) || isNaN(destLat)) return;

        let pertenceRDOrig = false;
        let pertenceRDDest = false;
        if (isCons || (window.tipoAgrupamentoRegioes && window.tipoAgrupamentoRegioes !== 'rd')) {
            pertenceRDOrig = (dadosBrutosRD?.demografia_rd || []).some(m => normText(m.municipio) === normText(f.origem_nome));
            pertenceRDDest = (dadosBrutosRD?.demografia_rd || []).some(m => normText(m.municipio) === normText(f.destino_nome));
        } else {
            pertenceRDOrig = normText(f.origem_rd) === rdNorm;
            pertenceRDDest = normText(f.destino_rd) === rdNorm;
        }

        let curva = gerarLinhaCurva([origLon, origLat], [destLon, destLat], 16);

        rotasFeatures.push({
            type: "Feature",
            geometry: { type: "LineString", coordinates: curva },
            properties: {
                origem_nome: f.origem_nome,
                origem_uf: f.origem_uf || '',
                origem_rd: f.origem_rd,
                destino_nome: f.destino_nome,
                destino_uf: f.destino_uf || '',
                destino_rd: f.destino_rd,
                valor: val,
                pertence_rd_origem: pertenceRDOrig,
                pertence_rd_destino: pertenceRDDest,
                pertence_rd_qualquer: pertenceRDOrig || pertenceRDDest
            }
        });

        // Contabilizar destino (inflow)
        const dNorm = normText(f.destino_nome);
        const dUf = String(f.destino_uf || '').toUpperCase().trim();
        const dKey = (dNorm + '_' + dUf).trim();
        if (!cidadesMap[dKey]) {
            cidadesMap[dKey] = {
                nome: f.destino_nome && f.destino_nome !== '-' ? f.destino_nome : f.destino,
                uf: dUf,
                lon: destLon,
                lat: destLat,
                pertence_rd: pertenceRDDest,
                is_pe: (dUf === 'PE'),
                total_inflow: 0,
                total_outflow: 0,
                conexoes_total: 0
            };
        }
        cidadesMap[dKey].total_inflow += val;
        cidadesMap[dKey].conexoes_total += val;
        if (pertenceRDDest) cidadesMap[dKey].pertence_rd = true;

        // Contabilizar origem (outflow)
        const oNorm = normText(f.origem_nome);
        const oUf = String(f.origem_uf || '').toUpperCase().trim();
        const oKey = (oNorm + '_' + oUf).trim();
        if (!cidadesMap[oKey]) {
            cidadesMap[oKey] = {
                nome: f.origem_nome && f.origem_nome !== '-' ? f.origem_nome : f.origem,
                uf: oUf,
                lon: origLon,
                lat: origLat,
                pertence_rd: pertenceRDOrig,
                is_pe: (oUf === 'PE'),
                total_inflow: 0,
                total_outflow: 0,
                conexoes_total: 0
            };
        }
        cidadesMap[oKey].total_outflow += val;
        cidadesMap[oKey].conexoes_total += val;
        if (pertenceRDOrig) cidadesMap[oKey].pertence_rd = true;
    });

    // Ordena as rotas para que as linhas da RD fiquem renderizadas no topo
    rotasFeatures.sort((a, b) => {
        if (a.properties.pertence_rd_qualquer && !b.properties.pertence_rd_qualquer) return 1;
        if (!a.properties.pertence_rd_qualquer && b.properties.pertence_rd_qualquer) return -1;
        return a.properties.valor - b.properties.valor;
    });

    const fcRotas = { type: "FeatureCollection", features: rotasFeatures };

    // 3. Montagem dos Pontos de Cidades (Bolinhas sempre presentes para todas as cidades)
    let hubFeatures = Object.values(cidadesMap).map(c => ({
        type: "Feature",
        geometry: { type: "Point", coordinates: [c.lon, c.lat] },
        properties: {
            destino_nome: c.nome,
            destino_uf: c.uf,
            total_inflow: c.total_inflow,
            total_outflow: c.total_outflow,
            conexoes_total: c.conexoes_total,
            pertence_rd: c.pertence_rd,
            is_pe: c.is_pe,
            tem_inflow: c.total_inflow > 0,
            tem_outflow: c.total_outflow > 0,
            tem_conexao: c.conexoes_total > 0
        }
    }));

    // Ordenar para que nós sem fluxo fiquem por baixo, depois emissoras, e polos de atração no topo
    hubFeatures.sort((a, b) => {
        if (a.properties.total_inflow !== b.properties.total_inflow) {
            return a.properties.total_inflow - b.properties.total_inflow;
        }
        return a.properties.conexoes_total - b.properties.conexoes_total;
    });

    const fcHubs = { type: "FeatureCollection", features: hubFeatures };

    // 4. Legenda Dinâmica com indicação das bolinhas das cidades
    const $legendaEl = $(`#${legendaId}`);
    if ($legendaEl.length) {
        const rotuloAgrup = isCons ? `Consórcio ${nomeRD}` : `RD ${nomeRD}`;
        let descModo = "Redes Internas (Pernambuco)";
        if (modo === 'estaduais') descModo = "Redes Estaduais (PE + PB, CE, PI, BA, AL)";
        else if (modo === 'nacionais') descModo = "Redes Nacionais (Brasil)";

        $legendaEl.html(`
            <div class="d-flex align-items-center justify-content-between mb-1">
                <div class="fw-bold text-slate-800" style="font-size: 0.75rem;">
                    <svg class="aurora-icon text-purple-700 me-1" aria-hidden="true"><use href="#icon-dim-mobilidade-rota"></use></svg> Rotas e Fluxos REGIC: <span class="text-purple-900">${descModo}</span>
                </div>
                <span class="badge bg-purple-100 text-purple-800 border border-purple-200" style="font-size: 0.65rem;">
                    ${rotasFeatures.length} conexões | ${hubFeatures.length} cidades
                </span>
            </div>
            <div class="d-flex flex-wrap gap-x-3 gap-y-1 text-slate-600" style="font-size: 0.68rem;">
                <div class="d-flex align-items-center gap-1.5">
                    <span style="display:inline-block; width:16px; height:3px; background:#7c3aed; border-radius:2px;"></span>
                    <span>Saídas de <b>${rotuloAgrup}</b></span>
                </div>
                <div class="d-flex align-items-center gap-1.5">
                    <span style="display:inline-block; width:16px; height:3px; background:#0d9488; border-radius:2px;"></span>
                    <span>Entradas em <b>${rotuloAgrup}</b></span>
                </div>
                <div class="d-flex align-items-center gap-1.5">
                    <span style="display:inline-block; width:16px; height:2px; background:#cbd5e1; border-radius:2px;"></span>
                    <span>Demais fluxos</span>
                </div>
                <div class="d-flex align-items-center gap-1.5">
                    <span style="display:inline-block; width:8px; height:8px; background:#4A235A; border:1.5px solid #fff; border-radius:50%;"></span>
                    <span>Polos de Atração</span>
                </div>
                <div class="d-flex align-items-center gap-1.5">
                    <span style="display:inline-block; width:7px; height:7px; background:#7c3aed; border:1px solid #fff; border-radius:50%;"></span>
                    <span>Cidades de <b>${rotuloAgrup}</b></span>
                </div>
                <div class="d-flex align-items-center gap-1.5">
                    <span style="display:inline-block; width:5.5px; height:5.5px; background:#94a3b8; border:1px solid #fff; border-radius:50%;"></span>
                    <span>Cidades de Referência</span>
                </div>
            </div>
        `);
    }

    const fitBounds = (mapInst) => {
        try {
            const bounds = new maplibregl.LngLatBounds();
            // Adiciona nós das rotas para enquadrar perfeitamente a malha ativa
            if (rotasFeatures.length > 0) {
                rotasFeatures.forEach(rf => {
                    const c = rf.geometry.coordinates;
                    if (c && c.length > 0) {
                        bounds.extend(c[0]);
                        bounds.extend(c[c.length - 1]);
                    }
                });
            }
            // Para internas ou se rotas for vazia, adiciona os polígonos
            if (modo === 'internas' || bounds.isEmpty()) {
                geoData.features.forEach(ft => {
                    const coords = ft.geometry.coordinates;
                    const proc = (c) => { if (Array.isArray(c) && typeof c[0] === 'number' && typeof c[1] === 'number') bounds.extend(c); };
                    if (ft.geometry.type === 'Polygon') coords[0].forEach(proc);
                    else if (ft.geometry.type === 'MultiPolygon') coords.forEach(p => p[0].forEach(proc));
                });
            }
            if (!bounds.isEmpty()) {
                mapInst.fitBounds(bounds, { padding: 35, animate: false });
            }
        } catch (e) {
            console.warn("[REGIC] fitBounds erro:", e);
        }
    };

    // Definição das Expressões de Estilo das Bolinhas de Cidades
    const circleRadiusExpr = [
        'case',
        // Polo de atração (inflow > 0): escala proporcional suave
        ['>', ['get', 'total_inflow'], 0],
        [
            'interpolate', ['linear'], ['get', 'total_inflow'],
            1, 5.0,
            10, 7.5,
            35, 11.0,
            100, 16.0,
            250, 22.0
        ],
        // Cidade emissora com conexões ativas de saída: raio 4.5
        ['>', ['get', 'total_outflow'], 0], 4.5,
        // Cidade pertencente à RD/Consórcio selecionado: raio 4.0
        ['boolean', ['get', 'pertence_rd'], false], 4.0,
        // Bolinha de referência da cidade padrão: raio 3.0 (nunca some!)
        3.0
    ];

    const circleColorExpr = [
        'case',
        // Polo de atração na RD selecionada: roxo profundo
        ['all', ['boolean', ['get', 'pertence_rd'], false], ['>', ['get', 'total_inflow'], 0]], '#4A235A',
        // Polo de atração externo: roxo violeta
        ['>', ['get', 'total_inflow'], 0], '#8B5CF6',
        // Pertence à RD (emissora ou referência da região): roxo institucional
        ['boolean', ['get', 'pertence_rd'], false], '#7C3AED',
        // Emissora externa na rede: verde teal (#0D9488) combinando com a linha de entrada
        ['>', ['get', 'total_outflow'], 0], '#0D9488',
        // Cidade de referência em PE: slate neutro
        ['boolean', ['get', 'is_pe'], false], '#94A3B8',
        // Cidade de referência de outros estados: slate claro
        '#CBD5E1'
    ];

    const circleStrokeWidthExpr = [
        'case',
        ['>', ['get', 'total_inflow'], 0], 2.0,
        ['boolean', ['get', 'pertence_rd'], false], 1.8,
        ['>', ['get', 'total_outflow'], 0], 1.5,
        1.0
    ];

    const circleOpacityExpr = [
        'case',
        ['>', ['get', 'total_inflow'], 0], 1.0,
        ['boolean', ['get', 'pertence_rd'], false], 1.0,
        ['>', ['get', 'total_outflow'], 0], 0.95,
        ['boolean', ['get', 'is_pe'], false], 0.85,
        0.70
    ];

    const attachOrUpdateRotasLayers = (mapa) => {
        if (mapa.getSource('rd_cluster_src_' + containerId)) {
            mapa.getSource('rd_cluster_src_' + containerId).setData(geoData);
        }
        if (mapa.getLayer('rd_cluster_fill_' + containerId)) {
            mapa.setPaintProperty('rd_cluster_fill_' + containerId, 'fill-color', [
                'case',
                ['boolean', ['get', 'is_pe'], false], '#F8FAFC',
                '#F1F5F9'
            ]);
            mapa.setPaintProperty('rd_cluster_fill_' + containerId, 'fill-opacity', 0.85);
        }
        if (mapa.getLayer('rd_cluster_line_' + containerId)) {
            mapa.setPaintProperty('rd_cluster_line_' + containerId, 'line-color', [
                'case',
                ['boolean', ['get', 'pertence_rd'], false], '#7c3aed',
                ['boolean', ['get', 'is_pe'], false], '#CBD5E1',
                '#E2E8F0'
            ]);
            mapa.setPaintProperty('rd_cluster_line_' + containerId, 'line-width', [
                'case',
                ['boolean', ['get', 'pertence_rd'], false], 2.2,
                0.6
            ]);
        }

        // Fonte e Layer das Linhas
        if (mapa.getSource('rd_rotas_src_' + containerId)) {
            mapa.getSource('rd_rotas_src_' + containerId).setData(fcRotas);
        } else {
            mapa.addSource('rd_rotas_src_' + containerId, { type: 'geojson', data: fcRotas });
            mapa.addLayer({
                id: 'rd_rotas_line_' + containerId,
                type: 'line',
                source: 'rd_rotas_src_' + containerId,
                layout: {
                    'line-join': 'round',
                    'line-cap': 'round',
                    'visibility': 'visible'
                },
                paint: {
                    'line-color': [
                        'case',
                        ['boolean', ['get', 'pertence_rd_origem'], false], '#7c3aed',
                        ['boolean', ['get', 'pertence_rd_destino'], false], '#0d9488',
                        '#94A3B8'
                    ],
                    'line-width': [
                        'case',
                        ['boolean', ['get', 'pertence_rd_qualquer'], false],
                        ['interpolate', ['linear'], ['get', 'valor'], 1, 2.0, 5, 3.8, 10, 6.0],
                        ['interpolate', ['linear'], ['get', 'valor'], 1, 1.0, 5, 2.0, 10, 3.5]
                    ],
                    'line-opacity': [
                        'case',
                        ['boolean', ['get', 'pertence_rd_qualquer'], false], 0.95,
                        0.35
                    ]
                }
            });

            const popupRota = new maplibregl.Popup({ closeButton: false, closeOnClick: false, className: 'hover-popup-aurora' });
            mapa.on('mousemove', 'rd_rotas_line_' + containerId, (e) => {
                mapa.getCanvas().style.cursor = 'pointer';
                if (!e.features.length) return;
                const p = e.features[0].properties;
                const oUf = p.origem_uf ? ` (${p.origem_uf})` : '';
                const dUf = p.destino_uf ? ` (${p.destino_uf})` : '';
                popupRota.setLngLat(e.lngLat).setHTML(`
                    <div style="font-family: Jost; padding: 4px; min-width: 200px;">
                        <div style="font-size: 10px; color: #7c3aed; font-weight: 800; text-transform: uppercase; margin-bottom: 3px;">
                            <svg class="aurora-icon" aria-hidden="true"><use href="#icon-dim-mobilidade-rota"></use></svg> Fluxo Territorial REGIC
                        </div>
                        <div style="font-size: 12px; font-weight: 900; color: #ff5a26; border-bottom: 1px solid #e2e8f0; padding-bottom: 4px; margin-bottom: 6px;">
                            ${p.origem_nome}${oUf} <span style="color:#7c3aed;">➔</span> ${p.destino_nome}${dUf}
                        </div>
                        <div style="background: #f5f3ff; border: 1px solid #ddd6fe; border-radius: 6px; padding: 4px 8px;">
                            <span style="color:#5b21b6; font-size:11px; font-weight:700;">${obterNomeAmigavel(siglaChave)}:</span>
                            <span style="color:#4c1d95; font-size:12px; font-weight:900;">${p.valor} conexões</span>
                        </div>
                    </div>
                `).addTo(mapa);
            });
            mapa.on('mouseleave', 'rd_rotas_line_' + containerId, () => {
                mapa.getCanvas().style.cursor = '';
                popupRota.remove();
            });
        }

        if (mapa.getLayer('rd_rotas_line_' + containerId)) {
            mapa.setLayoutProperty('rd_rotas_line_' + containerId, 'visibility', 'visible');
        }

        // Fonte e Layer dos Hubs e Bolinhas de Cidades
        if (mapa.getSource('rd_hubs_src_' + containerId)) {
            mapa.getSource('rd_hubs_src_' + containerId).setData(fcHubs);
        } else {
            mapa.addSource('rd_hubs_src_' + containerId, { type: 'geojson', data: fcHubs });
            mapa.addLayer({
                id: 'rd_rotas_hubs_' + containerId,
                type: 'circle',
                source: 'rd_hubs_src_' + containerId,
                layout: { 'visibility': 'visible' },
                paint: {
                    'circle-radius': circleRadiusExpr,
                    'circle-color': circleColorExpr,
                    'circle-stroke-width': circleStrokeWidthExpr,
                    'circle-stroke-color': '#FFFFFF',
                    'circle-opacity': circleOpacityExpr
                }
            });

            const popupHub = new maplibregl.Popup({ closeButton: false, closeOnClick: false, className: 'hover-popup-aurora' });
            mapa.on('mousemove', 'rd_rotas_hubs_' + containerId, (e) => {
                mapa.getCanvas().style.cursor = 'pointer';
                if (!e.features.length) return;
                const p = e.features[0].properties;
                const dUf = p.destino_uf ? ` (${p.destino_uf})` : '';
                const rotuloAgrup = isCons ? `Consórcio ${nomeRD}` : `RD ${nomeRD}`;
                const badgeRD = p.pertence_rd ? `<span style="background:#7c3aed; color:#fff; font-size:9px; padding:2px 6px; border-radius:10px; margin-left:4px;">${rotuloAgrup}</span>` : '';
                
                let tagTipo = '';
                let corpoInfo = '';

                if (p.total_inflow > 0) {
                    tagTipo = `<div style="font-size: 10px; color: #4A235A; font-weight: 800; text-transform: uppercase;"><svg class="aurora-icon" aria-hidden="true"><use href="#icon-dim-analise-estrategica"></use></svg> Polo de Atração / Destino</div>`;
                    corpoInfo = `
                        <div style="background: #f8fafc; border: 1px solid #e2e8f0; border-radius: 6px; padding: 4px 8px; font-size: 11px;">
                            <span style="color:#64748b;">Total Recebido (${obterNomeAmigavel(siglaChave)}):</span> <b style="color:#0C2856;">${p.total_inflow} conexões</b>
                            ${p.total_outflow > 0 ? `<br/><span style="color:#64748b;">Total Emitido:</span> <b style="color:#7c3aed;">${p.total_outflow} conexões</b>` : ''}
                        </div>
                    `;
                } else if (p.total_outflow > 0) {
                    tagTipo = `<div style="font-size: 10px; color: #0d9488; font-weight: 800; text-transform: uppercase;"><svg class="aurora-icon" aria-hidden="true"><use href="#icon-acao-chat-enviar"></use></svg> Cidade Emissora de Conexões</div>`;
                    corpoInfo = `
                        <div style="background: #f0fdfa; border: 1px solid #ccfbf1; border-radius: 6px; padding: 4px 8px; font-size: 11px;">
                            <span style="color:#0f766e;">Conexões Emitidas (${obterNomeAmigavel(siglaChave)}):</span> <b style="color:#115e59;">${p.total_outflow} conexões</b>
                        </div>
                    `;
                } else {
                    tagTipo = `<div style="font-size: 10px; color: #64748b; font-weight: 800; text-transform: uppercase;"><svg class="aurora-icon" aria-hidden="true"><use href="#icon-nav-municipios"></use></svg> Município de Referência</div>`;
                    corpoInfo = `
                        <div style="background: #f8fafc; border: 1px solid #e2e8f0; border-radius: 6px; padding: 4px 8px; font-size: 11px; color: #64748b;">
                            Nó municipal de referência territorial na rede REGIC
                        </div>
                    `;
                }

                popupHub.setLngLat(e.lngLat).setHTML(`
                    <div style="font-family: Jost; padding: 4px; min-width: 190px;">
                        ${tagTipo}
                        <div style="font-size: 13px; font-weight: 900; color: #ff5a26; margin: 3px 0;">
                            ${p.destino_nome}${dUf} ${badgeRD}
                        </div>
                        ${corpoInfo}
                    </div>
                `).addTo(mapa);
            });
            mapa.on('mouseleave', 'rd_rotas_hubs_' + containerId, () => {
                mapa.getCanvas().style.cursor = '';
                popupHub.remove();
            });
        }

        if (mapa.getLayer('rd_rotas_hubs_' + containerId)) {
            mapa.setLayoutProperty('rd_rotas_hubs_' + containerId, 'visibility', 'visible');
            mapa.setPaintProperty('rd_rotas_hubs_' + containerId, 'circle-radius', circleRadiusExpr);
            mapa.setPaintProperty('rd_rotas_hubs_' + containerId, 'circle-color', circleColorExpr);
            mapa.setPaintProperty('rd_rotas_hubs_' + containerId, 'circle-stroke-width', circleStrokeWidthExpr);
            mapa.setPaintProperty('rd_rotas_hubs_' + containerId, 'circle-stroke-color', '#FFFFFF');
            mapa.setPaintProperty('rd_rotas_hubs_' + containerId, 'circle-opacity', circleOpacityExpr);
        }

        fitBounds(mapa);
        mapa.resize();
        ocultarSpinnerRD('rd_spinner_map_cluster0');
    };

    if (instMapa && instMapa.getSource('rd_cluster_src_' + containerId)) {
        attachOrUpdateRotasLayers(instMapa);
        return;
    }

    if (instMapa) instMapa.remove();
    let mapa = new maplibregl.Map({
        container: containerId,
        style: window.obterEstiloBaseMapa(),
        center: [-37.8, -8.3], zoom: 7, preserveDrawingBuffer: true
    });
    mapa.addControl(new maplibregl.NavigationControl({ showCompass: false }), 'top-right');
    mapa.on('load', () => {
        mapa.resize();
        mapa.addSource('rd_cluster_src_' + containerId, { type: 'geojson', data: geoData });
        mapa.addLayer({
            id: 'rd_cluster_fill_' + containerId,
            type: 'fill',
            source: 'rd_cluster_src_' + containerId,
            paint: { 'fill-color': '#F8FAFC', 'fill-opacity': 0.85 }
        });
        mapa.addLayer({
            id: 'rd_cluster_line_' + containerId,
            type: 'line',
            source: 'rd_cluster_src_' + containerId,
            paint: { 'line-color': '#CBD5E1', 'line-width': 0.6 }
        });

        attachOrUpdateRotasLayers(mapa);
    });

    setInst(mapa);
}

function renderizarMapaClusterRD(cNum, containerId, legendaId, siglaChave, geojsonStr, indicadores, demografia, instMapa, setInst, listaIndicadoresHover) {
    const slot = (cNum === 0) ? 0 : 1;
    const dom = document.getElementById(containerId);
    if (!dom || !geojsonStr) {
        ocultarSpinnerRD(`rd_spinner_map_cluster${slot}`);
        return;
    }

    const isCons = Boolean(dadosBrutosRD && (dadosBrutosRD.is_consorcio || window.tipoAgrupamentoRegioes === 'consorcio'));
    const geoData = typeof geojsonStr === 'string' ? JSON.parse(geojsonStr) : JSON.parse(JSON.stringify(geojsonStr));
    const normText = (str) => String(str || '').normalize("NFD").replace(/[\u0300-\u036f]/g, "").toUpperCase().trim();

    let minVal = Infinity, maxVal = -Infinity;

    const findRegicMun = (ftProps, nName) => (dadosBrutosRD.regic_rd || []).find(d => {
        const dIbge = d.ibge6 || d.ibge6_clean;
        if (ftProps.ibge6 && dIbge && String(ftProps.ibge6).slice(0, 6) === String(dIbge).slice(0, 6)) return true;
        return normText(d.municipio) === nName;
    });

    geoData.features.forEach(ft => {
        const normName = normText(ft.properties.municipio || ft.properties.Município || ft.properties.name || '');
        const ftIbge6 = ft.properties.ibge6 ? String(ft.properties.ibge6).slice(0, 6) : '';
        let valFloat = null;
        
        // Determinar se o município pertence à RD ou Consórcio atualmente selecionado no filtro
        const pertenceRDSelecionada = (dadosBrutosRD?.demografia_rd || []).some(m =>
            (ftIbge6 && m.ibge6 && String(m.ibge6).slice(0, 6) === ftIbge6) || normText(m.municipio) === normName
        );
        ft.properties.pertence_rd = pertenceRDSelecionada;

        // Determinar o valor primário a colorir ou transformar em bolha
        if (cNum === 0) {
            const matchRegic = findRegicMun(ft.properties, normName);
            if (matchRegic && matchRegic[siglaChave] !== undefined && matchRegic[siglaChave] !== null && matchRegic[siglaChave] !== "-") {
                valFloat = parseFloat(String(matchRegic[siglaChave]).replace(',', '.'));
            }
        } else if (cNum === 5) {
            if (siglaChave === 'capag') {
                const matchDemo = demografia.find(d => {
                    if (ft.properties.ibge6 && d.ibge6 && String(ft.properties.ibge6).slice(0, 6) === String(d.ibge6).slice(0, 6)) return true;
                    return normText(d.municipio) === normName;
                });
                let cLet = matchDemo ? (matchDemo.capag || matchDemo.CAPAG || '') : '';
                if (!cLet || cLet === 'N.D.' || cLet === 'UNDEFINED' || cLet === '-') {
                    const itemC = (indicadores || []).find(i => {
                        const matchMun = (ft.properties.ibge6 && i.ibge6 && String(i.ibge6).slice(0, 6) === String(ft.properties.ibge6).slice(0, 6)) || normText(i.nm_municipio) === normName;
                        return matchMun && (String(i.nm_indicador || '').toLowerCase().trim() === 'capag' || String(i.sigla_indicador || '').toLowerCase().trim() === 'capag');
                    });
                    if (itemC && itemC.indicador) cLet = String(itemC.indicador).trim().toUpperCase();
                }
                const mapC = { 'A': 4, 'B': 3, 'C': 2, 'D': 1 };
                valFloat = mapC[String(cLet).toUpperCase().trim()] || 0;
            } else {
                valFloat = extrairValorFiscal(normName, siglaChave, obterAnoFiscalReferencia(dadosBrutosRD?.fiscais_rd), dadosBrutosRD?.fiscais_rd, ft.properties.ibge6);
            }
        } else if (siglaChave === 'pop_2026') {
            const matchDemo = demografia.find(d => {
                if (ft.properties.ibge6 && d.ibge6 && String(ft.properties.ibge6).slice(0, 6) === String(d.ibge6).slice(0, 6)) return true;
                return normText(d.municipio) === normName;
            });
            if (matchDemo) valFloat = parseFloat(matchDemo.pop_2026);
        } else {
            const items = (indicadores || []).filter(i => {
                const matchMun = (ft.properties.ibge6 && i.ibge6 && String(i.ibge6).slice(0, 6) === String(ft.properties.ibge6).slice(0, 6)) || normText(i.nm_municipio) === normName;
                return matchMun && String(i.sigla_indicador || '').toLowerCase().trim() === siglaChave.toLowerCase();
            }).sort((a, b) => b.ano - a.ano);
            let valRaw = items.length ? items[0].indicador : null;
            valFloat = valRaw ? parseFloat(String(valRaw).replace(',', '.')) : null;
        }
        
        if (valFloat !== null && !isNaN(valFloat)) {
            if (DICIONARIO_INDICADORES[siglaChave]?.tipo === 'percentual' && valFloat <= 1 && valFloat > 0) {
                valFloat = valFloat * 100;
            }
            ft.properties.val_cluster = valFloat;
            if (cNum === 0 || pertenceRDSelecionada) {
                if (valFloat < minVal) minVal = valFloat;
                if (valFloat > maxVal) maxVal = valFloat;
            }
        } else {
            ft.properties.val_cluster = -9999;
        }

        // Recolher dados para o Hover/Tooltip
        const hoverData = [];
        listaIndicadoresHover.forEach(sig => {
            if (sig === siglaChave) return;
            let valFmt = '-';
            
            if (cNum === 0) {
                const matchRegic = (dadosBrutosRD.regic_rd || []).find(d => normText(d.municipio) === normName);
                if (matchRegic && matchRegic[sig] !== undefined && matchRegic[sig] !== null && matchRegic[sig] !== "-") {
                    valFmt = formatarValorAmigavel(matchRegic[sig], sig);
                }
            } else if (cNum === 5) {
                if (sig === 'capag') {
                    const matchDemo = demografia.find(d => {
                        if (ft.properties.ibge6 && d.ibge6 && String(ft.properties.ibge6).slice(0, 6) === String(d.ibge6).slice(0, 6)) return true;
                        return normText(d.municipio) === normName;
                    });
                    let cLet = matchDemo ? (matchDemo.capag || matchDemo.CAPAG || '') : '';
                    if (!cLet || cLet === 'N.D.' || cLet === 'UNDEFINED' || cLet === '-') {
                        const itemC = (indicadores || []).find(i => {
                            const matchMun = (ft.properties.ibge6 && i.ibge6 && String(i.ibge6).slice(0, 6) === String(ft.properties.ibge6).slice(0, 6)) || normText(i.nm_municipio) === normName;
                            return matchMun && (String(i.nm_indicador || '').toLowerCase().trim() === 'capag' || String(i.sigla_indicador || '').toLowerCase().trim() === 'capag');
                        });
                        if (itemC && itemC.indicador) cLet = String(itemC.indicador).trim().toUpperCase();
                    }
                    valFmt = cLet || '-';
                } else {
                    let vF = extrairValorFiscal(normName, sig, obterAnoFiscalReferencia(dadosBrutosRD?.fiscais_rd), dadosBrutosRD?.fiscais_rd, ft.properties.ibge6);
                    valFmt = formatarValorAmigavel(vF, sig);
                }
            } else if (sig === 'pop_2026') {
                const matchDemo = demografia.find(d => {
                    if (ft.properties.ibge6 && d.ibge6 && String(ft.properties.ibge6).slice(0, 6) === String(d.ibge6).slice(0, 6)) return true;
                    return normText(d.municipio) === normName;
                });
                if (matchDemo && matchDemo.pop_2026) valFmt = formatarValorAmigavel(matchDemo.pop_2026, sig);
            } else {
                const indItem = (indicadores || []).filter(i => {
                    const matchMun = (ft.properties.ibge6 && i.ibge6 && String(i.ibge6).slice(0, 6) === String(ft.properties.ibge6).slice(0, 6)) || normText(i.nm_municipio) === normName;
                    return matchMun && String(i.sigla_indicador || '').toLowerCase().trim() === sig.toLowerCase();
                }).sort((a, b) => b.ano - a.ano);
                if (indItem.length) valFmt = formatarValorAmigavel(indItem[0].indicador, sig);
            }
            
            hoverData.push({
                sigla: sig,
                nome: obterNomeAmigavel(sig),
                valorFmt: valFmt
            });
        });
        ft.properties.hover_data = JSON.stringify(hoverData);

        // Se for o Cluster 0, gravamos também o Nome do Arranjo para a Tooltip
        if (cNum === 0) {
            const matchRegic = (dadosBrutosRD.regic_rd || []).find(d => normText(d.municipio) === normName);
            if (matchRegic) {
                ft.properties.arranjo_nome = matchRegic.nome_arranjo && matchRegic.nome_arranjo !== "-" ? matchRegic.nome_arranjo : (matchRegic.nome_cidade && matchRegic.nome_cidade !== "-" ? matchRegic.nome_cidade : "");
                ft.properties.hierarquia = matchRegic.hierarquia && matchRegic.hierarquia !== "-" ? matchRegic.hierarquia : "N/I";
                ft.properties.rd_nome = matchRegic.regiao_de_desenvolvimento || "";
            }
        }
    });

    if (minVal === Infinity) minVal = 0;
    if (maxVal === -Infinity || maxVal === minVal) maxVal = minVal + 1;

    // Definição de Cores do Mapa
    let colorMin = '#E3F2FD', colorMax = '#0D47A1';
    if (cNum === 0) { colorMin = '#F4ECF7'; colorMax = '#4A235A'; } // Roxo para a Dimensão 0 de Redes
    else if (cNum === 5) { colorMin = '#E8F8F5'; colorMax = '#117864'; } // Verde esmeralda para a Dimensão 5 Fiscal

    const fillColorExpr = (cNum === 0 && isCons) ? [
        'case',
        ['==', ['get', 'val_cluster'], -9999], '#F1F5F9',
        ['!', ['boolean', ['get', 'pertence_rd'], false]], '#E2E8F0',
        ['interpolate', ['linear'], ['get', 'val_cluster'], minVal, colorMin, maxVal, colorMax]
    ] : [
        'case',
        ['==', ['get', 'val_cluster'], -9999], '#F1F5F9',
        ['interpolate', ['linear'], ['get', 'val_cluster'], minVal, colorMin, maxVal, colorMax]
    ];

    const fillOpacityExpr = (cNum === 0 && isCons) ? [
        'case',
        ['!', ['boolean', ['get', 'pertence_rd'], false]], 0.45,
        0.88
    ] : 0.85;

    const $legendaEl = $(`#${legendaId}`);
    if ($legendaEl.length) {
        const minLegendTxt = siglaChave === 'capag' ? 'D (Vulnerável)' : `Min: ${formatarValorAmigavel(minVal, siglaChave)}`;
        const maxLegendTxt = siglaChave === 'capag' ? 'A (Forte)' : `Max: ${formatarValorAmigavel(maxVal, siglaChave)}`;
        $legendaEl.html(`
            <div class="fw-bold text-slate-800 mb-1" style="font-size: 0.75rem;">${obterNomeAmigavel(siglaChave)} (${cNum === 0 ? 'Visão Estadual' : 'Visão Regional'})</div>
            <div class="d-flex align-items-center gap-2">
                <span class="text-slate-500 font-bold" style="font-size: 0.68rem;">${minLegendTxt}</span>
                <div style="height: 10px; width: 100px; background: linear-gradient(to right, ${colorMin}, ${colorMax}); border-radius: 4px; border: 1px solid #cbd5e1;"></div>
                <span class="text-slate-800 font-black" style="font-size: 0.68rem;">${maxLegendTxt}</span>
            </div>
        `);
    }

    const fitBounds = (mapInst) => {
        try {
            const bounds = new maplibregl.LngLatBounds();
            geoData.features.forEach(ft => {
                const coords = ft.geometry.coordinates;
                const proc = (c) => { if (Array.isArray(c) && c[0] < -34.0 && c[1] < -7.0) bounds.extend(c); };
                if (ft.geometry.type === 'Polygon') coords[0].forEach(proc);
                else if (ft.geometry.type === 'MultiPolygon') coords.forEach(p => p[0].forEach(proc));
            });
            if (!bounds.isEmpty()) mapInst.fitBounds(bounds, { padding: 20, animate: false });
        } catch (e) {}
    };

    if (instMapa && instMapa.getSource('rd_cluster_src_' + containerId)) {
        instMapa.getSource('rd_cluster_src_' + containerId).setData(geoData);
        
        if (instMapa.getLayer('rd_cluster_circle_' + containerId)) {
            instMapa.removeLayer('rd_cluster_circle_' + containerId);
        }
        if (instMapa.getSource('rd_cluster_pts_' + containerId)) {
            instMapa.removeSource('rd_cluster_pts_' + containerId);
        }
        if (instMapa.getLayer('rd_rotas_line_' + containerId)) {
            instMapa.setLayoutProperty('rd_rotas_line_' + containerId, 'visibility', 'none');
        }
        if (instMapa.getLayer('rd_rotas_hubs_' + containerId)) {
            instMapa.setLayoutProperty('rd_rotas_hubs_' + containerId, 'visibility', 'none');
        }
        if (instMapa.getLayer('rd_cluster_fill_' + containerId)) {
            instMapa.setLayoutProperty('rd_cluster_fill_' + containerId, 'visibility', 'visible');
            instMapa.setPaintProperty('rd_cluster_fill_' + containerId, 'fill-color', fillColorExpr);
            instMapa.setPaintProperty('rd_cluster_fill_' + containerId, 'fill-opacity', fillOpacityExpr);
        }
        if (instMapa.getLayer('rd_cluster_line_' + containerId)) {
            instMapa.setLayoutProperty('rd_cluster_line_' + containerId, 'visibility', 'visible');
            if (cNum === 0) {
                instMapa.setPaintProperty('rd_cluster_line_' + containerId, 'line-color', [
                    'case',
                    ['boolean', ['get', 'pertence_rd'], false], '#1c1917',
                    '#94A3B8'
                ]);
                instMapa.setPaintProperty('rd_cluster_line_' + containerId, 'line-width', [
                    'case',
                    ['boolean', ['get', 'pertence_rd'], false], 2.2,
                    0.6
                ]);
            }
        }

        fitBounds(instMapa);
        instMapa.resize();
        ocultarSpinnerRD(`rd_spinner_map_cluster${slot}`);
        return;
    }

    if (instMapa) instMapa.remove();
    let mapa = new maplibregl.Map({
        container: containerId,
        style: window.obterEstiloBaseMapa(),
        center: [-37.8, -8.3], zoom: 7, preserveDrawingBuffer: true
    });

    mapa.addControl(new maplibregl.NavigationControl({ showCompass: false }), 'top-right');
    mapa.on('load', () => {
        mapa.resize();
        mapa.addSource('rd_cluster_src_' + containerId, { type: 'geojson', data: geoData });
        
        // Layer de Polígonos
        mapa.addLayer({ 
            id: 'rd_cluster_fill_' + containerId, 
            type: 'fill', 
            source: 'rd_cluster_src_' + containerId, 
            paint: { 
                'fill-color': fillColorExpr, 
                'fill-opacity': fillOpacityExpr 
            } 
        });

        // Layer de Linhas (Contornos - Destaca a RD no mapa do Estado)
        mapa.addLayer({ 
            id: 'rd_cluster_line_' + containerId, 
            type: 'line', 
            source: 'rd_cluster_src_' + containerId, 
            paint: { 
                'line-color': cNum === 0 ? [
                    'case',
                    ['boolean', ['get', 'pertence_rd'], false], '#1c1917',
                    '#94A3B8'
                ] : '#1c1917', 
                'line-width': cNum === 0 ? [
                    'case',
                    ['boolean', ['get', 'pertence_rd'], false], 2.2,
                    0.6
                ] : 1.0 
            } 
        });

        const popup = new maplibregl.Popup({ closeButton: false, closeOnClick: false, className: 'hover-popup-aurora' });
        
        const actOnMouseMove = (e) => {
            mapa.getCanvas().style.cursor = 'pointer';
            if (!e.features.length) return;
            const p = e.features[0].properties;
            
            // Caso seja modo Consórcio e o município não pertença ao consórcio selecionado
            if (isCons && !p.pertence_rd) {
                popup.setLngLat(e.lngLat).setHTML(`
                    <div style="font-family: Jost, sans-serif; padding: 4px; min-width: 170px;">
                      <div style="font-weight: 900; color: #475569; border-bottom: 2px solid #e2e8f0; padding-bottom: 4px; margin-bottom: 6px; text-transform: uppercase; font-size: 13px;">${p.municipio || p.name}</div>
                      <div style="display: flex; align-items: center; gap: 6px; color: #64748b; font-size: 11px; font-weight: 700;">
                        <span style="display: inline-block; width: 8px; height: 8px; border-radius: 50%; background: #94a3b8;"></span>
                        Não consorciado
                      </div>
                    </div>
                `).addTo(mapa);
                return;
            }

            const valChaveFmt = p.val_cluster === -9999 ? '-' : formatarValorAmigavel(p.val_cluster, siglaChave);
            let hoverRows = '';

            if (p.hover_data) {
                const arr = JSON.parse(p.hover_data);
                hoverRows = arr.slice(0, 4).map(item => `
                    <div style="font-size: 11px; margin-top: 6px;">
                      <span style="color:#64748b; font-weight:700;">${item.nome}:</span> 
                      <span style="color:#0C2856; font-weight:800;">${item.valorFmt}</span>
                    </div>
                `).join('');
            }

            let arranjoTag = '';
            if (cNum === 0 && p.arranjo_nome) {
                const badgeText = isCons ? 'Consorciado' : 'RD Selecionada';
                const badgeRD = p.pertence_rd ? `<span style="background:#1c1917; color:#fff; font-size:9px; padding:2px 6px; border-radius:10px; margin-left:4px;">${badgeText}</span>` : '';
                arranjoTag = `<div style="font-size: 10px; color: #8E44AD; font-weight: 800; margin-bottom: 6px; text-transform: uppercase;"><svg class="aurora-icon" aria-hidden="true"><use href="#icon-acao-mapa-redes"></use></svg> Polo: ${p.arranjo_nome} ${badgeRD}<br/><span style="color:#64748b;">Nível: ${p.hierarquia || 'N/I'}</span></div>`;
            }

            popup.setLngLat(e.lngLat).setHTML(`
                <div style="font-family: Jost, sans-serif; padding: 4px; min-width: 200px;">
                  <div style="font-weight: 900; color: #1c1917; border-bottom: 2px solid #e2e8f0; padding-bottom: 6px; margin-bottom: 8px; text-transform: uppercase; font-size: 13px;">${p.municipio || p.name}</div>
                  ${arranjoTag}
                  <div style="background-color: #f0f9ff; padding: 6px 8px; border-radius: 6px; border: 1px solid #bae6fd;">
                    <span style="color:#0369a1; font-weight:800; font-size: 12px;">${obterNomeAmigavel(siglaChave)}:</span> 
                    <span style="color:#0c4a6e; font-weight:900; font-size: 13px;">${valChaveFmt}</span>
                  </div>
                  <div style="margin-top: 8px; padding-top: 4px;">
                    ${hoverRows}
                  </div>
                </div>
            `).addTo(mapa);
        };

        mapa.on('mousemove', 'rd_cluster_fill_' + containerId, actOnMouseMove);
        mapa.on('mouseleave', 'rd_cluster_fill_' + containerId, () => { mapa.getCanvas().style.cursor = ''; popup.remove(); });

        fitBounds(mapa);
        ocultarSpinnerRD(`rd_spinner_map_cluster${slot}`);
    });

    setInst(mapa);
}

function renderizarMatrizMunicipiosRD(muns, ind) {
    const normText = (str) => String(str || '').normalize("NFD").replace(/[\u0300-\u036f]/g, "").toUpperCase().trim();
    const siglasAlvo = new Set(['pibpc', 'capag', 'ivcad', 'ideb_9ano', 'mvi', 'dist_centro_3_mais_km', 'leitos_sus_por_mil']);
    const indPorIbge = {};
    const indPorNome = {};

    (ind || []).forEach(i => {
        const sigRaw = String(i.sigla_indicador || '').toLowerCase().trim();
        const nmIndRaw = String(i.nm_indicador || '').toLowerCase().trim();
        const sig = (sigRaw === 'capag' || nmIndRaw === 'capag') ? 'capag' : sigRaw;
        if (!siglasAlvo.has(sig)) return;

        const anoNum = parseFloat(i.ano) || 0;
        const ib = i.ibge6 ? String(i.ibge6).slice(0, 6) : '';
        const nm = normText(i.nm_municipio);

        if (ib) {
            if (!indPorIbge[ib]) indPorIbge[ib] = {};
            if (!indPorIbge[ib][sig] || anoNum > indPorIbge[ib][sig].ano) {
                indPorIbge[ib][sig] = { ano: anoNum, val: i.indicador };
            }
        }
        if (nm) {
            if (!indPorNome[nm]) indPorNome[nm] = {};
            if (!indPorNome[nm][sig] || anoNum > indPorNome[nm][sig].ano) {
                indPorNome[nm][sig] = { ano: anoNum, val: i.indicador };
            }
        }
    });

    const redesPorIbge = {};
    if (window._redesRecorteAtual && Array.isArray(window._redesRecorteAtual.municipios)) {
        window._redesRecorteAtual.municipios.forEach(rm => {
            if (rm.ibge6) redesPorIbge[String(rm.ibge6).slice(0, 6)] = rm;
        });
    }

    const dadosMatriz = muns.map(m => {
        const normName = normText(m.municipio || '');
        const ib = m.ibge6 ? String(m.ibge6).slice(0, 6) : '';
        const getInd = (s) => {
            if (ib && redesPorIbge[ib] && redesPorIbge[ib][s] !== undefined && redesPorIbge[ib][s] !== null) {
                return redesPorIbge[ib][s];
            }
            const hit = (ib && indPorIbge[ib] && indPorIbge[ib][s]) || (normName && indPorNome[normName] && indPorNome[normName][s]);
            if (hit && hit.val !== undefined && hit.val !== null && hit.val !== '') return hit.val;
            if (s === 'capag' && (m.capag || m.CAPAG) && String(m.capag || m.CAPAG).trim() !== 'n.d.') {
                return String(m.capag || m.CAPAG).trim().toUpperCase();
            }
            return '-';
        };

        const fmtNumOpt = (raw, dec = 1, suf = '') => {
            if (raw === '-' || raw === null || raw === undefined || raw === '') return '-';
            const n = parseFloat(String(raw).replace(',', '.'));
            return isNaN(n) ? '-' : n.toLocaleString('pt-BR', { minimumFractionDigits: dec, maximumFractionDigits: dec }) + suf;
        };

        return {
            municipio: m.municipio,
            pop: parseFloat(m.pop_2026) || 0,
            pibpc: formatarValorAmigavel(getInd('pibpc'), 'pibpc'),
            capag: getInd('capag'),
            ivcad: formatarValorAmigavel(getInd('ivcad'), 'ivcad'),
            ideb9: formatarValorAmigavel(getInd('ideb_9ano'), 'ideb_9ano'),
            mvi: formatarValorAmigavel(getInd('mvi'), 'mvi'),
            dist3: fmtNumOpt(getInd('dist_centro_3_mais_km'), 1, ' km'),
            leitos: fmtNumOpt(getInd('leitos_sus_por_mil'), 2, '')
        };
    });

    if ($.fn.DataTable.isDataTable('#rd_tabela_matriz_municipios') && dtMatrizRD) {
        dtMatrizRD.clear().rows.add(dadosMatriz).draw(false);
    } else {
        dtMatrizRD = $('#rd_tabela_matriz_municipios').DataTable({
            data: dadosMatriz,
            language: {
                emptyTable: "Nenhum município encontrado nesta região",
                info: "Mostrando _START_ a _END_ de _TOTAL_ municípios",
                infoEmpty: "Mostrando 0 de 0 municípios",
                infoFiltered: "(filtrado de _MAX_ municípios)",
                lengthMenu: "Exibir _MENU_ por página",
                search: "Buscar município:",
                zeroRecords: "Nenhum município corresponde à busca",
                paginate: { first: "Primeiro", last: "Último", next: "Próximo", previous: "Anterior" }
            },
            pageLength: 10,
            columns: [
                {
                    title: "Município",
                    data: "municipio",
                    className: "fw-bold",
                    render: (d) => `<button type="button" class="btn btn-link p-0 text-start fw-bold text-slate-900 hover:text-[#ff5a26] text-decoration-none" onclick="window.irParaMunicipio && window.irParaMunicipio('${String(d).replace(/'/g, "\\'")}')" title="Abrir Ficha Municipal de ${d}">${d} <svg class="aurora-icon text-[10px] text-slate-400 ms-1" aria-hidden="true"><use href="#icon-nav-link-externo"></use></svg></button>`
                },
                { title: "População (2026)", data: "pop", render: d => d.toLocaleString('pt-BR') },
                { title: "PIB per Capita", data: "pibpc" },
                {
                    title: "CAPAG",
                    data: "capag",
                    render: (d) => {
                        const val = String(d || '-').trim().toUpperCase();
                        let cls = 'bg-slate-100 text-slate-700 border border-slate-200';
                        if (val.startsWith('A')) cls = 'bg-emerald-100 text-emerald-800 border border-emerald-200';
                        else if (val === 'B') cls = 'bg-sky-100 text-sky-800 border border-sky-200';
                        else if (val === 'C') cls = 'bg-amber-100 text-amber-800 border border-amber-200';
                        else if (val === 'D') cls = 'bg-rose-100 text-rose-800 border border-rose-200';
                        return `<span class="badge rounded-pill px-2.5 py-1 text-xs font-black ${cls}">${val}</span>`;
                    }
                },
                { title: "IVCAD", data: "ivcad" },
                { title: "IDEB (9º ano)", data: "ideb9" },
                { title: "MVI", data: "mvi" },
                { title: "Dist. Centro 3+", data: "dist3" },
                { title: "Leitos SUS/mil", data: "leitos" }
            ]
        });
    }
    ocultarSpinnerRD('rd_spinner_matriz');
}

/* ==========================================================================
   RESUMO EXECUTIVO REGIONAL INTEGRADO (6 DIMENSÕES DE DESENVOLVIMENTO)
   ========================================================================== */
function renderizarResumoExecutivoRegional(data, nomeRD, referencia, redesRecorte = null) {
    try {
        const $container = $('#rd_container_resumo_executivo');
        if (!$container.length) return;
        $container.empty();
        $('#rd_indicadores').empty();
        $('#rd_dimensoes').hide();

        if (!data) return;
        const muns = data.demografia_rd || [];
        const ind = data.indicadores_rd || [];
        const inis = data.iniciativas_rd || [];
        const fisc = data.fiscais_rd || [];
        const regic = data.regic_rd || [];

        if (!muns.length) return;
        if (document.getElementById('subaba_rd_diagnostico').hasAttribute('data-incompleto')) {
            $container.text('Dados insuficientes para gerar o resumo e o relatório completo.');
            $('<button type="button" class="btn btn-sm btn-outline-dark rounded-pill ms-2 d-print-none">')
                .text('Tentar novamente').on('click', window.carregarDadosRegioes).appendTo($container);
            return;
        }

        const normText = (str) => String(str || '').normalize("NFD").replace(/[\u0300-\u036f]/g, "").toUpperCase().trim();

        const safeNum = (v, fallback = 0) => {
            if (v === null || v === undefined) return fallback;
            const n = parseFloat(String(v).replace(',', '.'));
            return isNaN(n) ? fallback : n;
        };

        const safeFmt = (v, dec = 1, suffix = '') => {
            const n = safeNum(v, null);
            return (n !== null && n > 0) ? (numeroRegional(n, dec) + suffix) : '-';
        };

        // Helper: formatador de valores monetários compactos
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

        // Helper: calcular mediana de um indicador
        const getMed = (sigla) => {
            let vals = [];
            const sigAlvo = String(sigla || '').toLowerCase().trim();
            muns.forEach(m => {
                const normName = normText(m.municipio || '');
                if (!normName) return;
                const items = (ind || []).filter(i => {
                    const munMatch = normText(i.nm_municipio).includes(normName) || (m.ibge6 && i.ibge6 && String(i.ibge6).slice(0, 6) === String(m.ibge6).slice(0, 6));
                    return munMatch && String(i.sigla_indicador || '').toLowerCase().trim() === sigAlvo;
                }).sort((a, b) => (Number(b.ano) || 0) - (Number(a.ano) || 0));
                if (items.length) {
                    let v = safeNum(items[0].indicador, NaN);
                    if (!isNaN(v)) vals.push(v);
                }
            });
            if (!vals.length) return 0;
            vals.sort((a, b) => a - b);
            let mid = Math.floor(vals.length / 2);
            return vals.length % 2 !== 0 ? vals[mid] : (vals[mid - 1] + vals[mid]) / 2;
        };

        // Helper: calcular média ponderada por população
        const getMediaPondPop = (sigla) => {
            let somaValPond = 0;
            let somaPop = 0;
            const sigAlvo = String(sigla || '').toLowerCase().trim();
            muns.forEach(m => {
                const pop = safeNum(m.pop_2026, 0);
                const normName = normText(m.municipio || '');
                if (!normName || pop <= 0) return;
                const items = (ind || []).filter(i => {
                    const munMatch = normText(i.nm_municipio).includes(normName) || (m.ibge6 && i.ibge6 && String(i.ibge6).slice(0, 6) === String(m.ibge6).slice(0, 6));
                    return munMatch && String(i.sigla_indicador || '').toLowerCase().trim() === sigAlvo;
                }).sort((a, b) => (Number(b.ano) || 0) - (Number(a.ano) || 0));
                if (items.length) {
                    let v = safeNum(items[0].indicador, NaN);
                    if (!isNaN(v)) {
                        somaValPond += (v * pop);
                        somaPop += pop;
                    }
                }
            });
            return somaPop > 0 ? (somaValPond / somaPop) : 0;
        };

        // 1. Dados Macro
        const { popTotal, pibTotal, participacaoPop, participacaoPib, anoPib } = referencia;
        let poloPrincipal = '-';
        let maxPopMun = 0;
        muns.forEach(m => {
            let p = safeNum(m.pop_2026, 0);
            if (p > maxPopMun) {
                maxPopMun = p;
                poloPrincipal = m.municipio || '-';
            }
        });

        // 2. Dimensão 0: Redes & Centralidade (+ Pernambuco em Rede)
        const cgtMed = getMed('cgt');
        const arranjosQtd = muns.filter(m => (m.arranjos_produtivos_locais && m.arranjos_produtivos_locais !== '-' && m.arranjos_produtivos_locais !== '')).length;
        const rr = (redesRecorte && redesRecorte.resumo) ? redesRecorte.resumo : null;
        const rEq = (redesRecorte && redesRecorte.equipamentos) ? redesRecorte.equipamentos : {};
        const rAder = (redesRecorte && Array.isArray(redesRecorte.aderencia)) ? redesRecorte.aderencia : [];
        const rAderUnid = (redesRecorte && redesRecorte.aderencia_unidade) ? redesRecorte.aderencia_unidade : null;
        const rHabs = (redesRecorte && Array.isArray(redesRecorte.habilitacoes)) ? redesRecorte.habilitacoes : [];
        const rAreas = (redesRecorte && Array.isArray(redesRecorte.areas_cine)) ? redesRecorte.areas_cine : [];
        const fmtR = numeroRegional;

        const pop22R = rr ? Number(rr.pop_2022 || 0) : 0;
        const pctIsolR = (rr && pop22R > 0) ? (Number(rr.pop_isolada_60km || 0) / pop22R) * 100 : 0;
        const distMedC3 = rr ? rr.dist_med_c3_km : null;

        let textoRedes = rr
            ? `Polarizada por <strong>${poloPrincipal}</strong> (${maxPopMun > 0 ? maxPopMun.toLocaleString('pt-BR') : '-'} hab.), a região fica a uma distância rodoviária média de <strong>${fmtR(distMedC3, 1)} km</strong> de um centro nível 3+, com <strong>${fmtR(rr.n_mun_isolados_60km)}</strong> município(s) isolado(s) (&gt;60 km) e <strong>${fmtR(rr.n_mun_bypass || 0)}</strong> em bypass (escolhem polo mais distante pela oferta).`
            : `A articulação da rede urbana regional tem como polo estruturador o município de <strong>${poloPrincipal}</strong> (maior contingente com ${maxPopMun > 0 ? maxPopMun.toLocaleString('pt-BR') : '-'} habitantes) e Centralidade de Gestão (CGT) de <strong>${cgtMed > 0 ? cgtMed.toFixed(2) : '-'}</strong>.`;

        const aderUnidTxt = rAderUnid
            ? `<div class="mb-2"><strong>Aderência deste recorte à Rede Imediata (REGIC 2018):</strong> rede predominante <b>${rAderUnid.rede_modal}</b> concentra <b>${fmtR(rAderUnid.pct_pop_match, 1)}%</b> da população e <b>${fmtR(rAderUnid.pct_mun_match, 1)}%</b> dos municípios (${rAderUnid.n_redes_cruzadas} rede(s) cruzada(s)).</div>`
            : '';
        const aderResumoHTML = rAder.length
            ? `<div class="mb-2"><strong>Aderência Estadual da Divisão (Matriz 27×27):</strong> ${rAder.map(a => `${a.divisao_alvo_label}: <b>${fmtR(a.pct_populacao_match, 1)}%</b> pop.`).join(' • ')}.</div>`
            : '';
        const detalheRedes = `${aderUnidTxt}${aderResumoHTML}<strong>Centro 3+, Isolamento &amp; Bypass:</strong> municípios a &gt;60 km de centro Sub-Regional 3B+ são isolados; bypass indica deslocamento para centro mais distante que o vizinho por maior oferta de serviços.`;

        // 3. Dimensão 1: Demografia Regional
        let pctUrbMed = getMediaPondPop('perc_pop_urb') || getMed('perc_pop_urb');
        const rdPopMed = getMed('rd_pop');
        const indEnvMed = getMed('ind_envelhecimento');
        const pctPiaMed = getMed('pct_pia');

        let estagioRegional = 'janela favorável de bônus demográfico';
        if (indEnvMed > 70) estagioRegional = 'transição demográfica adiantada com envelhecimento acelerado';
        else if (pctPiaMed > 65) estagioRegional = 'amplo contingente populacional em idade produtiva (PIA)';

        let textoDemo = `A taxa média de urbanização é de <strong>${safeFmt(pctUrbMed, 1, '%')}</strong>. A Razão de Dependência situa-se em <strong>${safeFmt(rdPopMed, 1)}</strong> com Índice de Envelhecimento mediano de <strong>${safeFmt(indEnvMed, 1)}</strong>, caracterizando ${estagioRegional}.`;

        // 4. Dimensão 2: Dinâmica Econômica
        const pibpcMed = getMed('pibpc');
        const vAgro = getMed('vab_agro');
        const vInd = getMed('vab_ind');
        const vServ = getMed('vab_serv');
        const vAdm = getMed('vab_adm');
        const totalVab = (vAgro + vInd + vServ + vAdm) || 1;
        const pctAgro = numeroRegional(vAgro / totalVab * 100, 1);
        const pctInd = numeroRegional(vInd / totalVab * 100, 1);
        const pctServ = numeroRegional(vServ / totalVab * 100, 1);
        const pctAdm = numeroRegional(vAdm / totalVab * 100, 1);

        let setorLider = 'Serviços';
        let maxV = vServ;
        if (vInd > maxV) { setorLider = 'Indústria'; maxV = vInd; }
        if (vAgro > maxV) { setorLider = 'Agropecuária'; maxV = vAgro; }
        if (vAdm > maxV) { setorLider = 'Administração pública'; maxV = vAdm; }

        let cobFibra = getMed('cob_fibra');
        if (cobFibra <= 1 && cobFibra > 0) cobFibra *= 100;

        const frasePib = participacaoPib ? `Em ${anoPib}, a região respondeu por <strong>${participacaoPib}</strong> do PIB estadual. ` : '';
        const textoEcon = frasePib + `O valor adicionado bruto (VAB) se distribui entre serviços (${pctServ}%), administração pública (${pctAdm}%), indústria (${pctInd}%) e agropecuária (${pctAgro}%).`;

        // 5. Dimensão 3: Capital Humano & Educação
        const ideb5Med = getMed('ideb_5ano');
        const ideb9Med = getMed('ideb_9ano');
        const tdiMed = getMed('tdi_9ano');
        const idhmMed = getMed('idhm');

        let textoEdu = `Na educação básica, a região atinge nota mediana no IDEB de <strong>${safeFmt(ideb5Med, 1)}</strong> nos Anos Iniciais e <strong>${safeFmt(ideb9Med, 1)}</strong> nos Anos Finais, com distorção idade-série de <strong>${safeFmt(tdiMed, 1, '%')}</strong> no ensino fundamental. O IDHM médio situa-se em <strong>${safeFmt(idhmMed, 3)}</strong>, demandando políticas de equalização educacional e retenção juvenil.`;

        // 6. Dimensão 4: Vulnerabilidade Social
        const ivcadMed = getMed('ivcad');
        const txCadMed = getMed('tx_cad_pessoas');
        let drMed = getMed('ivcad_dr');
        if (drMed <= 1 && drMed > 0) drMed *= 100;
        const aguaMed = getMed('pct_agua_rede');
        const aguaCad = rr && rr.pct_agua_cadunico != null ? rr.pct_agua_cadunico : aguaMed;
        const leitosMilR = (rr && pop22R > 0) ? (Number(rr.leitos_sus || 0) / (pop22R / 1000)) : null;
        const pctIcsapR = (rr && Number(rr.internacoes_total || 0) > 0) ? (Number(rr.icsap_total || 0) / Number(rr.internacoes_total)) * 100 : null;

        let textoSocial = rr
            ? `O IVCAD mediano é <strong>${safeFmt(ivcadMed, 3)}</strong>, com <strong>${safeFmt(txCadMed, 1, '%')}</strong> da população no CadÚnico e <strong>${fmtR(aguaCad, 1)}%</strong> de água na rede (CadÚnico/MDS 08/2026). Na Saúde SUS, oferece <strong>${fmtR(leitosMilR, 2)}</strong> leitos/mil hab., retenção de <strong>${fmtR(rr.retencao_media_pct, 0)}% / ${fmtR(rr.retencao_alta_pct, 0)}%</strong> (Méd./Alta), tempo médio de <strong>${fmtR(rr.saude_m_tempo_med_min, 0)} min</strong> e <strong>${fmtR(pctIcsapR, 1)}%</strong> de ICSAP.`
            : `O Índice de Vulnerabilidade Social (IVCAD) registra mediana regional de <strong>${safeFmt(ivcadMed, 3)}</strong>, com <strong>${safeFmt(txCadMed, 1, '% da população')}</strong> inscrita no CadÚnico. A dimensão de Disponibilidade de Recursos (IVCAD-DR) em <strong>${safeFmt(drMed, 1, '%')}</strong> reflete dependência de transferências de renda. O abastecimento de água (CadÚnico/MDS 08/2026) atende <strong>${safeFmt(aguaMed, 1, '%')}</strong> das famílias.`;

        // 7. Dimensão 5: Gestão & Finanças Públicas
        const anoRef = (typeof obterAnoFiscalReferencia === 'function') ? obterAnoFiscalReferencia(fisc) : 2024;
        let totalRCL = 0, totalInvest = 0, totalRec = 0, totalTransf = 0;
        let countCapag = { 'A': 0, 'B': 0, 'C': 0, 'D': 0 };

        muns.forEach(m => {
            const normName = normText(m.municipio || '');
            let rcl = (typeof extrairValorFiscal === 'function') ? safeNum(extrairValorFiscal(normName, 'fisc_rcl', anoRef, fisc), 0) : 0;
            let inv = (typeof extrairValorFiscal === 'function') ? safeNum(extrairValorFiscal(normName, 'fisc_investimentos', anoRef, fisc), 0) : 0;
            let rec = (typeof extrairValorFiscal === 'function') ? safeNum(extrairValorFiscal(normName, 'fisc_rec_total', anoRef, fisc), 0) : 0;
            let tu = (typeof extrairValorFiscal === 'function') ? safeNum(extrairValorFiscal(normName, 'fisc_transf_uniao_corr', anoRef, fisc), 0) : 0;

            totalRCL += rcl;
            totalInvest += inv;
            totalRec += rec;
            totalTransf += tu;

            let cLetter = String(m.capag || m.CAPAG || '').trim().toUpperCase();
            if (!cLetter || cLetter === 'N.D.' || cLetter === 'UNDEFINED' || cLetter === '-') {
                const itemC = (ind || []).find(i => {
                    const matchMun = (m.ibge6 && i.ibge6 && String(i.ibge6).slice(0, 6) === String(m.ibge6).slice(0, 6)) || normText(i.nm_municipio) === normName;
                    return matchMun && (String(i.nm_indicador || '').toLowerCase().trim() === 'capag' || String(i.sigla_indicador || '').toLowerCase().trim() === 'capag');
                });
                if (itemC && itemC.indicador) cLetter = String(itemC.indicador).trim().toUpperCase();
            }
            if (countCapag[cLetter] !== undefined) countCapag[cLetter]++;
        });

        const capagAptos = (countCapag['A'] || 0) + (countCapag['B'] || 0);
        const pctCapagAptos = muns.length > 0 ? ((capagAptos / muns.length) * 100).toFixed(0) : '0';
        let pctDep = totalRec > 0 ? (totalTransf / totalRec) * 100 : 0;

        let modaCapag = 'B';
        let maxC = -1;
        Object.keys(countCapag).forEach(k => {
            if (countCapag[k] > maxC && countCapag[k] > 0) {
                maxC = countCapag[k];
                modaCapag = k;
            }
        });

        let textoFiscal = `No equilíbrio fiscal, as administrações do território somam Receita Corrente Líquida de <strong>${formataMoedaCompacta(totalRCL)}</strong> e <strong>${formataMoedaCompacta(totalInvest)}</strong> em investimentos. Apresenta <strong>${capagAptos} municípios (${pctCapagAptos}%)</strong> habilitados com CAPAG A ou B perante o Tesouro Nacional, com dependência média de transferências correntes em <strong>${numeroRegional(pctDep, 1)}%</strong> da receita total.`;

        const renderInfoCard = (num, titulo, icone, valorAncora, subAncora, linhas, sinteseCurta, sinteseCompleta) => {
            const rowsHtml = linhas.map(([lbl, val]) => `
                <div class="d-flex justify-content-between align-items-center py-1.5 border-b border-slate-100 text-xs">
                    <span class="text-slate-600">${lbl}</span>
                    <strong class="text-slate-900 font-bold text-end">${val}</strong>
                </div>`).join('');
            const detalheHtml = sinteseCompleta ? `
                <details class="mt-3 pt-2.5 border-t border-slate-100 rd-card-details">
                    <summary class="text-xs font-bold text-[#c2410c] cursor-pointer select-none list-none d-flex align-items-center justify-content-between">
                        <span>Aprofundar análise</span>
                        <svg class="aurora-icon text-[10px]" aria-hidden="true"><use href="#icon-acao-expandir-dropdown"></use></svg>
                    </summary>
                    <div class="mt-2.5 text-xs text-slate-600 leading-relaxed text-start">${sinteseCompleta}</div>
                </details>` : '';
            return `
                <div class="aurora-info-card">
                    <div>
                        <div class="d-flex align-items-center justify-content-between mb-3">
                            <span class="text-sm font-bold text-slate-700">${num} &middot; ${titulo}</span>
                            <div class="w-8 h-8 rounded-xl bg-slate-50 text-slate-500 flex items-center justify-center text-xs">
                                ${window.auroraIcon(icone)}
                            </div>
                        </div>
                        <div class="mb-3 pb-3 border-b border-slate-100">
                            <div class="text-2xl font-black text-slate-900 tracking-tight leading-tight">${valorAncora}</div>
                            <div class="text-xs font-semibold text-slate-600 mt-0.5">${subAncora}</div>
                        </div>
                        <div class="mb-3">${rowsHtml}</div>
                        <p class="text-xs text-slate-600 leading-relaxed mb-0 text-start">${sinteseCurta}</p>
                    </div>
                    ${detalheHtml}
                </div>`;
        };

        const panorama = [];
        if (maxV > 0) panorama.push(`O setor com maior participação no valor adicionado regional é <strong>${setorLider.toLocaleLowerCase('pt-BR')}</strong>.`);
        if (rAderUnid?.rede_modal && rAderUnid.pct_pop_match != null) {
            panorama.push(`A rede urbana de <strong>${rAderUnid.rede_modal}</strong> abrange <strong>${fmtR(rAderUnid.pct_pop_match, 1)}%</strong> da população do território.`);
        }
        if (rr?.n_mun_isolados_60km != null) {
            const isolados = Number(rr.n_mun_isolados_60km);
            panorama.push(isolados === 0
                ? 'Nenhum município fica a mais de 60 km de um centro urbano de nível 3 ou superior.'
                : `${fmtR(isolados)} ${isolados === 1 ? 'município fica' : 'municípios ficam'} a mais de 60 km de um centro urbano de nível 3 ou superior.`);
        }
        if (!panorama.length) panorama.push(`O município mais populoso do território é <strong>${poloPrincipal}</strong>.`);

        const matPres10kR = (rr && pop22R > 0) ? (Number(rr.matriculas_sup_pres || 0) / (pop22R / 10000)) : null;
        const pctSupPresR = (rr && Number(rr.matriculas_sup_total || 0) > 0) ? (Number(rr.matriculas_sup_pres || 0) / Number(rr.matriculas_sup_total)) * 100 : null;

        const detalheEconExtra = rr
            ? `<div class="mb-2 pt-2 border-t border-slate-100"><strong>Rede Corporativa (CNPJ Matriz → Filial):</strong> <b>${fmtR(rr.filiais_comandadas || 0)}</b> filiais comandadas por matrizes locais e <b>${fmtR(rr.filiais_recebidas_fora || 0)}</b> filiais recebidas de fora.</div>`
            : '';

        const detalheEduExtra = rr
            ? `<div class="mb-1"><strong>Ensino Superior (Censo 2024):</strong> <b>${fmtR(rr.matriculas_sup_pres)}</b> matrículas presenciais (${fmtR(pctSupPresR, 1)}%) vs. <b>${fmtR(rr.matriculas_sup_ead)}</b> em EAD.</div>`
              + (rAreas.length ? `<div><strong>Principais Áreas Cine/OCDE:</strong> ${rAreas.slice(0, 4).map(a => `${a.area_cine} (${a.modalidade}: <b>${fmtR(a.matriculas)}</b>)`).join(' • ')}.</div>` : '')
            : '';

        const detalheSaudeExtra = rr
            ? `<div class="mb-2"><strong>Oferta Hospitalar &amp; Equipamentos CNES:</strong> <b>${fmtR(rr.n_hospitais_sus)}</b> hospitais, <b>${fmtR(rr.leitos_sus)}</b> leitos SUS (<b>${fmtR(rr.leitos_uti_sus)}</b> UTI). Equipamentos: Tomógrafo (<b>${fmtR(rEq.tomo || 0)}</b>), Ressonância (<b>${fmtR(rEq.rm || 0)}</b>), Mamógrafo (<b>${fmtR(rEq.mamo || 0)}</b>), Hemodiálise (<b>${fmtR(rEq.hd || 0)}</b>), PET-CT (<b>${fmtR(rEq.pet || 0)}</b>).</div>`
              + (rHabs.length ? `<div class="mb-2"><strong>Habilitações Alta Complexidade:</strong> ${rHabs.slice(0, 6).map(h => `${String(h.grupo_hc || '').toUpperCase()} (<b>${h.n_hospitais}</b>)`).join(' • ')}.</div>` : '')
              + `<div class="mb-2"><strong>Fluxos SUS (SIH 2025):</strong> retenção regional de <b>${fmtR(rr.retencao_media_pct, 1)}%</b> na média complexidade (<b>${fmtR(rr.saude_m_tempo_med_min, 0)} min</b>) e <b>${fmtR(rr.retencao_alta_pct, 1)}%</b> na alta complexidade (<b>${fmtR(rr.saude_a_tempo_med_min, 0)} min</b>); evasão fora de PE de <b>${fmtR(rr.evasao_fora_pe_pct, 2)}%</b>.</div>`
            : '';

        const htmlResumo = `
            <div class="grid grid-cols-1 lg:grid-cols-12 gap-5 mb-6">
                <div class="lg:col-span-8 aurora-bento-narrative d-flex flex-column justify-content-center">
                    <div class="d-flex align-items-center gap-2 mb-2.5">
                        <span class="w-2 h-2 rounded-full bg-[#ff5a26]"></span>
                        <span class="text-sm font-bold text-[#c2410c]">Panorama regional &middot; ${nomeRD}</span>
                    </div>
                    <p class="text-sm md:text-base text-slate-700 leading-relaxed mb-0 max-w-3xl text-start">
                        ${panorama.join(' ')}
                    </p>
                </div>
                <div class="lg:col-span-4 aurora-bento-highlights d-flex flex-column justify-content-center">
                    <div class="text-sm font-bold text-slate-600 mb-3">Destaques do território</div>
                    <div class="grid grid-cols-2 gap-4">
                        <div>
                            <div class="text-[11px] font-semibold text-slate-600">Maior população</div>
                            <div class="text-sm font-black text-slate-900 mt-0.5" title="${poloPrincipal}">${poloPrincipal}</div>
                        </div>
                        <div>
                            <div class="text-[11px] font-semibold text-slate-600">Urbanização</div>
                            <div class="text-sm font-black text-slate-900 mt-0.5">${safeFmt(pctUrbMed, 1, '%')}</div>
                        </div>
                        <div>
                            <div class="text-[11px] font-semibold text-slate-600">PIB per capita mediano</div>
                            <div class="text-sm font-black text-slate-900 mt-0.5">${pibpcMed > 0 ? 'R$ ' + fmtR(pibpcMed) : '—'}</div>
                        </div>
                        <div>
                            <div class="text-[11px] font-semibold text-slate-600">CAPAG A/B</div>
                            <div class="text-sm font-black text-slate-900 mt-0.5">${capagAptos} ${capagAptos === 1 ? 'município' : 'municípios'} (${pctCapagAptos}%)</div>
                        </div>
                    </div>
                </div>
            </div>
        `;
        const htmlIndicadores = `
            <div class="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-5">
                ${renderInfoCard(
                    '01', 'Redes e centralidade', 'icon-dim-fiscal-transferencias',
                    poloPrincipal,
                    rr ? `Distância média a um centro de nível 3 ou superior: ${fmtR(distMedC3, 1)} km` : 'Município mais populoso',
                    rr ? [
                        ['Aderência à Rede Imediata', rAderUnid ? `${fmtR(rAderUnid.pct_pop_match, 1)}% pop. (${rAderUnid.rede_modal})` : `${fmtR(rr.n_redes_imediatas)} redes`],
                        ['Isolados (>60 km) / Bypass', `${fmtR(rr.n_mun_isolados_60km)} (${fmtR(pctIsolR, 1)}%) • ${fmtR(rr.n_mun_bypass || 0)} bypass`],
                        ['Redes / GREs / GERES', `${fmtR(rr.n_redes_imediatas)} / ${fmtR(rr.n_gres)} / ${fmtR(rr.n_geres)}`]
                    ] : [
                        ['Centralidade (CGT)', cgtMed > 0 ? numeroRegional(cgtMed, 2) : '-'],
                        ['Arranjos (APL)', `${arranjosQtd} municípios`],
                        ['Municípios na região', `${muns.length} municípios`]
                    ],
                    textoRedes,
                    detalheRedes
                )}
                ${renderInfoCard(
                    '02', 'Demografia', 'icon-nav-sobre-equipe',
                    popTotal.toLocaleString('pt-BR'),
                    participacaoPop ? `${participacaoPop} da população de Pernambuco (2026)` : 'População estimada (2026)',
                    [
                        ['Taxa de Urbanização', safeFmt(pctUrbMed, 1, '%')],
                        ['Razão de Dependência', safeFmt(rdPopMed, 1)],
                        rr ? ['Domicílios Resp. Mulher (2022)', `${fmtR(rr.pct_dom_resp_mulher, 1)}%`] : ['Índice de Envelhecimento', safeFmt(indEnvMed, 1)]
                    ],
                    textoDemo,
                    gerarSinteseCluster(1, muns, ind, nomeRD)
                )}
                ${renderInfoCard(
                    '03', 'Economia e conectividade', 'icon-dim-economia-pib',
                    formataMoedaCompacta(pibTotal),
                    `Setor líder: ${setorLider}`,
                    [
                        ['PIB per capita mediano', pibpcMed > 0 ? 'R$ ' + fmtR(pibpcMed) : '—'],
                        rr?.ibc_anatel_pond != null
                            ? ['Conectividade (IBC Anatel)', `${fmtR(rr.ibc_anatel_pond, 1)} / 100`]
                            : ['Cobertura de fibra óptica', safeFmt(cobFibra, 1, '%')],
                        ...(rr?.total_ativas != null ? [['Empresas ativas (CNPJ)', fmtR(rr.total_ativas)
                            + (rr.total_mei != null ? ` (${fmtR(rr.total_mei)} MEI)` : '')]] : [])
                    ],
                    textoEcon,
                    `${gerarSinteseCluster(2, muns, ind, nomeRD)}<br/><br/>${gerarSinteseCluster(3, muns, ind, nomeRD)}${detalheEconExtra}`
                )}
                ${renderInfoCard(
                    '04', 'Capital humano', 'icon-dim-educacao',
                    `IDEB ${safeFmt(ideb5Med, 1)}`,
                    `Anos Iniciais (5º) • Anos Finais: ${safeFmt(ideb9Med, 1)}`,
                    [
                        ['Distorção Idade-Série (TDI)', safeFmt(tdiMed, 1, '%')],
                        ['IDHM Médio', safeFmt(idhmMed, 3)],
                        rr ? ['Superior Presencial / 10k hab.', `${fmtR(matPres10kR, 1)} (${fmtR(pctSupPresR, 1)}% pres.)`] : ['Anos Finais (IDEB 9º)', safeFmt(ideb9Med, 1)]
                    ],
                    textoEdu,
                    detalheEduExtra
                )}
                ${renderInfoCard(
                    '05', 'Saúde e saneamento', 'icon-dim-vulnerabilidade-social',
                    `IVCAD ${safeFmt(ivcadMed, 3)}`,
                    `${safeFmt(txCadMed, 1, '%')} da população no CadÚnico`,
                    rr ? [
                        ['Água / Esgoto (CadÚnico 08/2026)', `${fmtR(aguaCad, 1)}% / ${fmtR(rr.pct_esgoto_cadunico, 1)}%`],
                        ['Leitos SUS / mil (UTI)', `${fmtR(leitosMilR, 2)} (${fmtR(rr.leitos_uti_sus)} UTI)`],
                        ['Retenção (Méd./Alta) • ICSAP', `${fmtR(rr.retencao_media_pct, 0)}% / ${fmtR(rr.retencao_alta_pct, 0)}% • ${fmtR(pctIcsapR, 1)}%`]
                    ] : [
                        ['Dep. de Renda (IVCAD-DR)', safeFmt(drMed, 1, '%')],
                        ['Água (CadÚnico/MDS 08/2026)', safeFmt(aguaMed, 1, '%')],
                        ['CadÚnico Regional', safeFmt(txCadMed, 1, '%')]
                    ],
                    textoSocial,
                    `${detalheSaudeExtra}${gerarSinteseCluster(4, muns, ind, nomeRD)}`
                )}
                ${renderInfoCard(
                    '06', 'Gestão fiscal', 'icon-nav-gastos-estaduais',
                    `CAPAG ${modaCapag}`,
                    `CAPAG A/B: ${capagAptos} municípios (${pctCapagAptos}%)`,
                    [
                        ['RCL Consolidada', formataMoedaCompacta(totalRCL)],
                        ['Investimentos Líquidos', formataMoedaCompacta(totalInvest)],
                        ['Dependência de Repasses', `${numeroRegional(pctDep, 1)}%`]
                    ],
                    textoFiscal,
                    gerarSinteseCluster(5, muns, ind, nomeRD)
                )}
            </div>
        `;

        $container.html(htmlResumo);
        if ($('#rd_indicadores').length) {
            $('#rd_indicadores').html(htmlIndicadores);
            $('#rd_dimensoes').show();
        } else {
            $container.append(htmlIndicadores);
        }
    } catch (errResumo) {
        console.error("[Regioes] Erro ao renderizar resumo executivo regional:", errResumo);
    }
}

// ==========================================================================
// CAMADAS TERRITORIAIS NO MAPA 1 (ESPELHO DO MAPA GERAL DE MUNICÍPIOS)
// ==========================================================================
window.camadasTerritoriaisRegioesAtivas = {
    indigena: false, rodovias: false, mananciais: false, biomas: false, quilombolas: false, semiarido: false
};

window.toggleCamadaTerritorialRegioes = async function (tipo, visivel) {
    window.camadasTerritoriaisRegioesAtivas[tipo] = !!visivel;
    const mapa = mapasRD[0];
    if (!mapa) return;

    if (!mapa.isStyleLoaded()) {
        mapa.once('idle', () => {
            window.toggleCamadaTerritorialRegioes(tipo, window.camadasTerritoriaisRegioesAtivas[tipo]);
        });
        return;
    }

    const specs = {
        indigena: {
            loader: window.carregarTerrasIndigenasGeoJSON,
            src: 'rd_terras_indigenas_src',
            layers: [
                { id: 'rd_terras_indigenas_fill', type: 'fill', paint: { 'fill-color': '#d97706', 'fill-opacity': 0.35 } },
                { id: 'rd_terras_indigenas_line', type: 'line', paint: { 'line-color': '#92400e', 'line-width': 1.5 } }
            ]
        },
        rodovias: {
            loader: window.carregarRodoviasGeoJSON,
            src: 'rd_rodovias_src',
            layers: [
                { id: 'rd_rodovias_line', type: 'line', paint: { 'line-color': '#2563eb', 'line-width': 1.8, 'line-opacity': 0.85 } }
            ]
        },
        mananciais: {
            loader: window.carregarMananciaisGeoJSON,
            src: 'rd_mananciais_src',
            layers: [
                {
                    id: 'rd_mananciais_pulse',
                    type: 'circle',
                    paint: {
                        'circle-radius': ['interpolate', ['linear'], ['zoom'], 6, 7, 10, 11, 14, 16],
                        'circle-color': '#0284c7',
                        'circle-opacity': 0.25,
                        'circle-stroke-width': 0
                    }
                },
                {
                    id: 'rd_mananciais_circle',
                    type: 'circle',
                    paint: {
                        'circle-radius': ['interpolate', ['linear'], ['zoom'], 6, 4.5, 10, 7.5, 14, 11],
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
            src: 'rd_biomas_src',
            layers: [
                {
                    id: 'rd_biomas_fill',
                    type: 'fill',
                    paint: {
                        'fill-color': [
                            'match',
                            ['get', 'name_biome'],
                            'Caatinga', '#eab308',
                            'Mata Atlântica', '#16a34a',
                            'Sistema Costeiro', '#0d9488',
                            '#94a3b8'
                        ],
                        'fill-opacity': 0.38
                    }
                },
                {
                    id: 'rd_biomas_line',
                    type: 'line',
                    paint: {
                        'line-color': [
                            'match',
                            ['get', 'name_biome'],
                            'Caatinga', '#a16207',
                            'Mata Atlântica', '#166534',
                            'Sistema Costeiro', '#115e59',
                            '#64748b'
                        ],
                        'line-width': 1.5,
                        'line-opacity': 0.75
                    }
                }
            ]
        },
        quilombolas: {
            loader: window.carregarQuilombolasGeoJSON,
            src: 'rd_quilombolas_src',
            layers: [
                { id: 'rd_quilombolas_fill', type: 'fill', paint: { 'fill-color': '#9333ea', 'fill-opacity': 0.35 } },
                { id: 'rd_quilombolas_line', type: 'line', paint: { 'line-color': '#6b21a8', 'line-width': 1.5 } }
            ]
        },
        semiarido: {
            loader: window.carregarSemiaridoGeoJSON,
            src: 'rd_semiarido_src',
            layers: [
                { id: 'rd_semiarido_fill', type: 'fill', paint: { 'fill-color': '#ea580c', 'fill-opacity': 0.18 } },
                { id: 'rd_semiarido_line', type: 'line', paint: { 'line-color': '#9a3412', 'line-width': 1.2, 'line-dasharray': [2, 2] } }
            ]
        }
    };

    const spec = specs[tipo];
    if (!spec) return;

    const ativoAgora = () => !!window.camadasTerritoriaisRegioesAtivas[tipo];

    try {
        if (ativoAgora() && !mapa.getSource(spec.src) && typeof spec.loader === 'function') {
            const fc = await spec.loader();
            if (fc && !mapa.getSource(spec.src)) {
                mapa.addSource(spec.src, { type: 'geojson', data: fc });
                spec.layers.forEach(l => {
                    if (!mapa.getLayer(l.id)) {
                        mapa.addLayer({ id: l.id, type: l.type, source: spec.src, paint: l.paint });
                    }
                });
            }
        }
        const visStr = ativoAgora() ? 'visible' : 'none';
        spec.layers.forEach(l => {
            if (mapa.getLayer(l.id)) {
                mapa.setLayoutProperty(l.id, 'visibility', visStr);
            }
        });
    } catch (e) {
        console.warn(`[Regiões] Erro ao alternar camada territorial (${tipo}):`, e);
    }
};

window.reaplicarCamadasTerritoriaisRegioes = function () {
    const mapa = mapasRD[0];
    if (!mapa) return;
    const aplicar = () => {
        Object.keys(window.camadasTerritoriaisRegioesAtivas).forEach(k => {
            if (window.camadasTerritoriaisRegioesAtivas[k]) {
                window.toggleCamadaTerritorialRegioes(k, true);
            }
        });
    };
    if (mapa.isStyleLoaded()) aplicar();
    else mapa.once('idle', aplicar);
};

// ==========================================================================
// NAVEGAÇÃO RÁPIDA E SCROLLSPY NA ABA REGIÕES
// ==========================================================================
window.toggleRankingCluster0 = function () {
    const col = document.getElementById('rd_chart0_collapse');
    const btn = document.getElementById('rd_btn_toggle_chart0');
    if (!col) return;
    const abrir = col.classList.contains('d-none');
    col.classList.toggle('d-none', !abrir);
    if (btn) {
        btn.setAttribute('aria-expanded', abrir ? 'true' : 'false');
        const span = btn.querySelector('span');
        if (span) span.textContent = abrir ? 'Ocultar Ranking' : 'Ver Ranking';
    }
    if (abrir && dadosBrutosRD) {
        renderizarChartCluster0RD(varAtivaCluster[0], dadosBrutosRD.regic_rd, dadosBrutosRD.rd || 'Região de Desenvolvimento');
    }
};

window.toggleRankingCluster1 = function () {
    const col = document.getElementById('rd_chart1_collapse');
    const btn = document.getElementById('rd_btn_toggle_chart1');
    if (!col) return;
    const abrir = col.classList.contains('d-none');
    col.classList.toggle('d-none', !abrir);
    if (btn) {
        btn.setAttribute('aria-expanded', abrir ? 'true' : 'false');
        const span = btn.querySelector('span');
        if (span) span.textContent = abrir ? 'Ocultar Ranking' : 'Ver Ranking';
    }
    if (abrir && dadosBrutosRD) {
        const c = Number(window.clusterMultiAtivoRD) || 1;
        renderizarChartClusterRD(c, varAtivaCluster[c], dadosBrutosRD.indicadores_rd || [], dadosBrutosRD.demografia_rd || []);
    }
};

window.toggleHistCluster1 = async function () {
    const col = document.getElementById('rd_hist1_collapse');
    const btn = document.getElementById('rd_btn_toggle_hist1');
    if (!col) return;
    const abrir = col.classList.contains('d-none');
    col.classList.toggle('d-none', !abrir);
    if (btn) {
        btn.setAttribute('aria-expanded', abrir ? 'true' : 'false');
        const span = btn.querySelector('span');
        if (span) span.textContent = abrir ? 'Ocultar Série' : 'Série Histórica';
    }
    if (abrir && dadosBrutosRD) {
        const c = Number(window.clusterMultiAtivoRD) || 1;
        const sig = varAtivaCluster[c];
        mostrarSpinnerRD('rd_spinner_hist_cluster1');
        await garantirIndicadorMapaRD(sig, true);
        renderizarChartEvolucaoRD(c, sig, dadosBrutosRD.indicadores_rd || []);
        ocultarSpinnerRD('rd_spinner_hist_cluster1');
        setTimeout(() => {
            if (histChartsRD[1] && typeof histChartsRD[1].resize === 'function') {
                histChartsRD[1].resize();
            }
        }, 60);
    }
};

function alternarPainelRD(botao, aberto) {
    const corpo = document.getElementById(botao.getAttribute('aria-controls'));
    botao.setAttribute('aria-expanded', String(aberto));
    corpo.inert = !aberto;
    if (aberto && corpo.closest('#eco_rd_conteudo')) {
        requestAnimationFrame(() => corpo.querySelectorAll('[_echarts_instance_]').forEach(el => {
            window.echarts?.getInstanceByDom(el)?.resize();
        }));
    }
}

window.rolarParaSecaoRegioes = async function (id) {
    let alvo = document.getElementById(id);
    if (!alvo) return;
    if (alvo.closest('#sec_desenvolvimento_regional')) {
        await hidratarSecaoRegioes('sec_desenvolvimento_regional');
        if (!alvo.offsetWidth) alvo = document.getElementById('sec_desenvolvimento_regional');
    }
    const botao = alvo.querySelector(':scope > .rd-toggle');
    if (botao) alternarPainelRD(botao, true);
    const foco = botao || alvo;
    if (!botao) foco.tabIndex = -1;
    foco.focus({ preventScroll: true });
    alvo.scrollIntoView({ block: 'start', behavior: matchMedia('(prefers-reduced-motion: reduce)').matches ? 'instant' : 'smooth' });
};

function inicializarBuscaRD(nav) {
    const busca = nav.querySelector('#rd_busca');
    const lista = nav.querySelector('#rd_opcoes');
    const trocar = nav.querySelector('.rd-trocar');
    const seletor = document.getElementById('regioes_f_rd');
    const normalizar = texto => texto.normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLowerCase().trim();
    function filtrar() {
        lista.replaceChildren();
        const termo = normalizar(busca.value);
        for (const item of seletor.options) {
            if (!normalizar(item.text).includes(termo)) continue;
            const opcao = document.createElement('button');
            opcao.type = 'button';
            opcao.className = 'dropdown-item';
            opcao.textContent = item.text;
            if (item.selected) opcao.setAttribute('aria-current', 'true');
            opcao.onclick = () => {
                bootstrap.Dropdown.getOrCreateInstance(trocar).hide();
                document.getElementById('regional_titulo_rd').scrollIntoView();
                seletor.focus({ preventScroll: true });
                if (!item.selected) $(seletor).val(item.value).trigger('change');
            };
            lista.append(opcao);
        }
        if (!lista.childElementCount) lista.textContent = 'Nenhum território encontrado.';
    }
    trocar.addEventListener('show.bs.dropdown', () => {
        busca.value = '';
        filtrar();
    });
    trocar.addEventListener('shown.bs.dropdown', () => busca.focus());
    busca.addEventListener('input', filtrar);
}

window.inicializarScrollspyRegioes = function () {
    const contentArea = document.querySelector('.aurora-content-area');
    const nav = document.getElementById('rd_scrollspy_nav');
    if (!contentArea || !nav?.querySelector('#rd_busca') || nav.dataset.spyBound) return;
    nav.dataset.spyBound = '1';
    inicializarBuscaRD(nav);
    const painel = document.getElementById('subaba_rd_diagnostico');
    painel.querySelectorAll('[data-painel]').forEach(bloco => {
        const secao = document.createElement('section');
        secao.id = bloco.id;
        bloco.id += '_corpo';
        const botao = document.createElement('button');
        botao.type = 'button';
        botao.className = 'rd-toggle';
        botao.textContent = bloco.dataset.painel;
        botao.setAttribute('aria-controls', bloco.id);
        botao.onclick = () => alternarPainelRD(botao, bloco.inert);
        bloco.before(secao);
        secao.append(botao, bloco);
        alternarPainelRD(botao, !secao.closest('#eco_rd_conteudo'));
    });
    painel.querySelectorAll('[data-expandir]').forEach(acao => {
        acao.onclick = () => {
            const abrir = acao.dataset.expandir === 'true';
            painel.querySelectorAll('.rd-toggle').forEach(btn => alternarPainelRD(btn, abrir));
            if (abrir) hidratarSecaoRegioes('sec_desenvolvimento_regional');
        };
    });
    const links = [...nav.querySelectorAll('[data-rd-spy]')];
    links.forEach(btn => { btn.onclick = () => window.rolarParaSecaoRegioes(btn.dataset.rdSpy); });
    function marcarSecao() {
        if (!nav.offsetWidth) return;
        const limite = contentArea.getBoundingClientRect().top + nav.offsetHeight + 24;
        let ativo = links[0];
        for (const btn of links) {
            const el = document.getElementById(btn.dataset.rdSpy);
            if (el.offsetWidth && el.getBoundingClientRect().top <= limite) ativo = btn;
        }
        links.forEach(btn => {
            if (btn === ativo) btn.setAttribute('aria-current', 'location');
            else btn.removeAttribute('aria-current');
        });
    }
    nav.addEventListener('show.bs.dropdown', marcarSecao);
    contentArea.addEventListener('scroll', marcarSecao, { passive: true });
};

function renderizarResumoTerritorialRedes(data, redesRecorte = null) {
    const container = document.getElementById('rd_resumo_territorial_cards');
    if (!container || !data) return;

    const muns = data.demografia_rd || [];
    const totalMuns = muns.length;
    const semiaridoCount = muns.filter(m => String(m.semiarido || '').toLowerCase() === 'sim').length;
    const biomaMap = {};
    muns.forEach(m => {
        const b = String(m.bioma || '').trim();
        if (b && b !== 'n.d.') biomaMap[b] = (biomaMap[b] || 0) + 1;
    });
    const biomaPredom = Object.entries(biomaMap).sort((a, b) => b[1] - a[1])[0]?.[0] || '-';

    const regicList = data.regic_rd || [];
    const polosSet = new Set();
    regicList.forEach(r => {
        const niv = String(r.hierarquia_urbana || r.nivel_regic || '').toLowerCase();
        if (niv.includes('metropole') || niv.includes('capital') || niv.includes('sub-regional') || niv.includes('zona')) {
            if (r.municipio) polosSet.add(r.municipio);
        }
    });
    const polosTxt = polosSet.size > 0 ? Array.from(polosSet).slice(0, 3).join(', ') + (polosSet.size > 3 ? ` (+${polosSet.size - 3})` : '') : 'Sem polo de nível 3+ interno';

    const k = (redesRecorte && redesRecorte.resumo) ? redesRecorte.resumo : {};
    const distMed = k.dist_media_centro3_km != null ? `${Number(k.dist_media_centro3_km).toFixed(1).replace('.', ',')} km` : '-';
    const isolados = k.qtd_isolados_60km != null ? `${k.qtd_isolados_60km} mun. (${Number(k.pct_pop_isolada_60km || 0).toFixed(1).replace('.', ',')}%)` : '-';
    const aderencia = k.aderencia_unidade_pct != null ? `${Number(k.aderencia_unidade_pct).toFixed(1).replace('.', ',')}%` : '-';
    const ibc = k.ibc_anatel_medio != null ? `${Number(k.ibc_anatel_medio).toFixed(1).replace('.', ',')} pts` : '-';

    container.innerHTML = `
      <div class="p-3.5 rounded-xl bg-slate-50/80 border border-slate-200">
        <div class="text-[10px] font-black uppercase tracking-wider text-[#c2410c] mb-1">Centralidade &amp; Polos REGIC</div>
        <div class="text-sm font-black text-slate-900 mb-1">${polosSet.size} polo(s) de referência</div>
        <div class="text-xs text-slate-600 leading-relaxed">${polosTxt}</div>
      </div>
      <div class="p-3.5 rounded-xl bg-slate-50/80 border border-slate-200">
        <div class="text-[10px] font-black uppercase tracking-wider text-[#c2410c] mb-1">Acessibilidade &amp; Aderência</div>
        <div class="d-flex justify-content-between text-xs text-slate-700 mb-1"><span>Dist. média a Centro 3+</span><strong>${distMed}</strong></div>
        <div class="d-flex justify-content-between text-xs text-slate-700 mb-1"><span>Isolados (&gt;60 km)</span><strong>${isolados}</strong></div>
        <div class="d-flex justify-content-between text-xs text-slate-700"><span>Aderência Rede Imediata</span><strong>${aderencia}</strong></div>
      </div>
      <div class="p-3.5 rounded-xl bg-slate-50/80 border border-slate-200">
        <div class="text-[10px] font-black uppercase tracking-wider text-[#c2410c] mb-1">Perfil Territorial</div>
        <div class="d-flex justify-content-between text-xs text-slate-700 mb-1"><span>No Semiárido</span><strong>${semiaridoCount} de ${totalMuns} mun.</strong></div>
        <div class="d-flex justify-content-between text-xs text-slate-700 mb-1"><span>Bioma predominante</span><strong>${biomaPredom}</strong></div>
        <div class="d-flex justify-content-between text-xs text-slate-700"><span>Conectividade (IBC)</span><strong>${ibc}</strong></div>
      </div>
    `;
}

window.abrirRegiaoNaAbaMapas = function (modo = 'redes') {
    if (typeof window.abrirAbaMapasComRecorte !== 'function' || !dadosBrutosRD) return;
    const tipo = dadosBrutosRD.tipo || window.tipoAgrupamentoRegioes || 'rd';
    const labels = {
        rd: 'RD',
        geres: 'GERES',
        gre: 'GRE',
        consorcio: 'Consórcio',
        rede_imediata: 'Rede Imediata',
        rede_regional: 'Rede Regional'
    };
    const ibges = (dadosBrutosRD.demografia_rd || [])
        .map(m => String(m.ibge6 || '').slice(0, 6))
        .filter(Boolean);
    window.abrirAbaMapasComRecorte({
        modo: modo,
        regTipo: tipo,
        regTipoLabel: labels[tipo] || 'Recorte',
        regNome: dadosBrutosRD.rd || '',
        ibges: ibges,
        lente: modo === 'redes' ? 'redes' : undefined
    });
};

window.redimensionarMapasRegioes = function () {
    if (typeof mapasRD === 'object' && mapasRD) Object.values(mapasRD).forEach(m => m && typeof m.resize === 'function' && m.resize());
    if (typeof chartsRD === 'object' && chartsRD) Object.values(chartsRD).forEach(c => c && typeof c.resize === 'function' && c.resize());
    if (typeof histChartsRD === 'object' && histChartsRD) Object.values(histChartsRD).forEach(h => h && typeof h.resize === 'function' && h.resize());
};

if (document.readyState === 'loading') {
    document.addEventListener('DOMContentLoaded', window.inicializarScrollspyRegioes);
} else {
    window.inicializarScrollspyRegioes();
}
