// ==========================================================================
// MÓDULO: BENCHMARKING DE UFs (5 EIXOS ESTRATÉGICOS E DADOS FISCAIS)
// ==========================================================================

var dadosMasterFiscalUFs = [];
var dadosSocioAmbientaisUFs = {}; // Cache por UF
var benchmarksRegiaoUFs = [];
var fatoresIPCAUFs = {};
var dicionarioPeriodosUFs = {};
window.usarValoresReaisUFs = false;
window.moduloUFsIniciado = false;
var chartModalUFsSerie = null;
var chartModalUFsRanking = null;

// Dicionário Unificado de Metadados para Indicadores das UFs (carregado via API/JSON)
var dicionarioMetadadosUFs = {};

// Lista oficial das UFs do Nordeste
const UFS_NORDESTE = ["AL", "BA", "CE", "MA", "PB", "PE", "PI", "RN", "SE"];

// Nomes curtos dos meses para formatação
const MESES_CURTOS_UFS = ["Jan", "Fev", "Mar", "Abr", "Mai", "Jun", "Jul", "Ago", "Set", "Out", "Nov", "Dez"];

// ==========================================================================
// HELPERS TEMPORAIS (SUPORTE A SÉRIES ANUAIS E MENSAIS)
// ==========================================================================

function extrairInfoTemporalSocio(row) {
    let ano = 0;
    let mes = 0;

    // 1. Tenta extrair mês explícito de colunas comuns
    const rawMes = row.mes ?? row.nr_mes ?? row.mes_referencia ?? row.periodo ?? null;
    if (rawMes !== null && rawMes !== undefined && rawMes !== '') {
        const mStr = String(rawMes).trim();
        if (/^\d{4}-\d{1,2}/.test(mStr)) {
            const parts = mStr.split('-');
            ano = parseInt(parts[0], 10);
            mes = parseInt(parts[1], 10);
        } else {
            mes = parseInt(mStr, 10) || 0;
        }
    }

    // 2. Extrai ano (ou formato YYYY-MM / MM/YYYY embutido em ano/data)
    if (!ano && row.ano !== undefined && row.ano !== null) {
        const aStr = String(row.ano).trim();
        if (/^\d{4}-\d{1,2}/.test(aStr)) {
            const parts = aStr.split('-');
            ano = parseInt(parts[0], 10);
            if (!mes) mes = parseInt(parts[1], 10);
        } else if (/^\d{1,2}\/\d{4}$/.test(aStr)) {
            const parts = aStr.split('/');
            if (!mes) mes = parseInt(parts[0], 10);
            ano = parseInt(parts[1], 10);
        } else {
            ano = parseInt(aStr, 10) || 0;
        }
    }

    // 3. Fallback caso venha em campo data/competencia
    if ((!ano || !mes) && (row.data || row.competencia)) {
        const dStr = String(row.data || row.competencia).trim();
        if (/^\d{4}-\d{1,2}/.test(dStr)) {
            const parts = dStr.split('-');
            if (!ano) ano = parseInt(parts[0], 10);
            if (!mes) mes = parseInt(parts[1], 10);
        } else if (/^\d{1,2}\/\d{4}$/.test(dStr)) {
            const parts = dStr.split('/');
            if (!mes) mes = parseInt(parts[0], 10);
            if (!ano) ano = parseInt(parts[1], 10);
        }
    }

    const isMensal = mes >= 1 && mes <= 12;
    const sortKey = ano * 100 + (isMensal ? mes : 0);
    const label = isMensal
        ? `${MESES_CURTOS_UFS[mes - 1]}/${String(ano).slice(-2)}`
        : String(ano);
    const labelCompleto = isMensal
        ? `${MESES_CURTOS_UFS[mes - 1]}/${ano}`
        : String(ano);

    return { ano, mes: isMensal ? mes : 0, isMensal, sortKey, label, labelCompleto };
}

// Helper que garante a presença de Nordeste (NE) e Brasil (BR) em qualquer ranking
function garantirBenchmarksRegionais(rankingArr, config) {
    if (!rankingArr || rankingArr.length === 0) return rankingArr;

    // Define se a agregação automática deve ser média (taxas, %, índices, R$/ha) ou soma (absolutos, R$ totais)
    const usarMedia = config.isPct || config.isIndice || config.isPerCapita || config.isMoedaUnit;

    const temNE = rankingArr.some(d => d.uf === 'Nordeste (NE)');
    const temBR = rankingArr.some(d => d.uf === 'Brasil (BR)');

    // Filtra apenas as UFs reais (exclui benchmarks já existentes)
    const apenasUFs = rankingArr.filter(d => !d.isBenchmark && d.uf.length === 2);

    if (!temNE && apenasUFs.length > 0) {
        const ufsNE = apenasUFs.filter(d => UFS_NORDESTE.includes(d.uf.toUpperCase()));
        if (ufsNE.length > 0) {
            const somaNE = ufsNE.reduce((acc, item) => acc + (Number(item.valor) || 0), 0);
            const valNE = usarMedia ? (somaNE / ufsNE.length) : somaNE;
            rankingArr.push({
                uf: 'Nordeste (NE)',
                valor: valNE,
                isBenchmark: true
            });
        }
    }

    if (!temBR && apenasUFs.length > 0) {
        const somaBR = apenasUFs.reduce((acc, item) => acc + (Number(item.valor) || 0), 0);
        const valBR = usarMedia ? (somaBR / apenasUFs.length) : somaBR;
        rankingArr.push({
            uf: 'Brasil (BR)',
            valor: valBR,
            isBenchmark: true
        });
    }

    return rankingArr;
}

// Helper de Normalização de String para Busca de Metadados
function normKeyUFs(str) {
    return String(str || '').trim().toLowerCase().normalize('NFD').replace(/[\u0300-\u036f]/g, '');
}

// Busca Metadados do Indicador (Dicionário Local UFs ou Metadados Globais da Ficha)
function buscarMetadadoUFs(siglaOrKey) {
    if (!siglaOrKey) return null;

    // 1. Busca exata no dicionário UFs
    if (dicionarioMetadadosUFs[siglaOrKey]) {
        return dicionarioMetadadosUFs[siglaOrKey];
    }

    // 2. Busca normalizada no dicionário UFs
    const sNorm = normKeyUFs(siglaOrKey);
    for (const k in dicionarioMetadadosUFs) {
        if (normKeyUFs(k) === sNorm) {
            return dicionarioMetadadosUFs[k];
        }
    }

    // 3. Busca no dicionário global de metadados da Ficha
    if (window.dadosMetadados && Array.isArray(window.dadosMetadados)) {
        const found = window.dadosMetadados.find(m => 
            normKeyUFs(m.cd_indicador) === sNorm || normKeyUFs(m.nm_indicador) === sNorm
        );
        if (found) return found;
    }

    return null;
}

// Abre o Modal de Metadados (reutiliza o modal unificado #modalMetadado)
window.abrirModalMetadadoUFs = function(siglaOrKey, tipoDado) {
    const meta = buscarMetadadoUFs(siglaOrKey) || {};
    const ref = meta.referencia_analise || {};

    const titulo   = meta.nm_indicador || meta.nm_fantasia || siglaOrKey;
    const badge    = meta.natureza || (tipoDado === 'fiscal' ? 'Contábil / Fiscal' : 'Socioambiental');
    const desc     = ref.interpretacao || meta.interpretacao || 'Indicador estratégico de acompanhamento federativo e benchmarking das UFs.';
    const impacto  = ref.impacto_planejamento || meta.impacto_planejamento || 'Subsidia a análise comparativa de eficiência e alocação de recursos públicos entre os Estados.';
    const limiar   = ref.limiar_corte || meta.limiar_corte || '-';
    const direcao  = ref.direcao_desejavel || meta.direcao_desejavel || '-';
    const fonte    = meta.fonte || 'Bases Oficiais / Órgão Setorial';
    const link     = meta.hiperlink || '';

    $('#modalMetadadoTitle').text(titulo);
    $('#modalMetadadoBadge').text(badge);
    $('#modalMetadadoDesc').text(desc);
    $('#modalMetadadoImpacto').text(impacto);
    $('#modalMetadadoLimiar').text(limiar);
    $('#modalMetadadoDirecao').text(direcao);

    // Renderização da Fórmula KaTeX
    const formulaEl = document.getElementById('modalMetadadoFormula');
    if (formulaEl) {
        if (meta.formula_katex && typeof katex !== 'undefined') {
            try {
                katex.render(meta.formula_katex, formulaEl, { displayMode: true, throwOnError: false });
            } catch (e) {
                formulaEl.innerText = meta.formula_katex;
            }
        } else {
            formulaEl.innerText = meta.formula_katex || 'Fórmula sob apuração contábil / metodológica do órgão de origem.';
        }
    }

    // Renderização de Fonte e Hiperlink (cria o bloco dinamicamente no modal se não existir no HTML)
    let fonteBox = document.getElementById('modalMetadadoFonteContainer');
    if (!fonteBox) {
        const modalBody = document.querySelector('#modalMetadado .modal-body');
        if (modalBody) {
            fonteBox = document.createElement('div');
            fonteBox.id = 'modalMetadadoFonteContainer';
            fonteBox.className = 'mt-3 pt-3 border-top d-flex flex-wrap align-items-center justify-content-between gap-2';
            modalBody.appendChild(fonteBox);
        }
    }

    if (fonteBox) {
        const botaoLinkHtml = link
            ? `<a href="${link}" target="_blank" rel="noopener noreferrer" class="btn btn-sm btn-outline-primary rounded-pill px-3 fw-semibold">
                   <svg class="aurora-icon me-1" aria-hidden="true"><use href="#icon-nav-link-externo"></use></svg> Acessar Fonte Oficial
               </a>`
            : '';

        fonteBox.innerHTML = `
            <div class="text-muted small">
                <svg class="aurora-icon text-primary me-1" aria-hidden="true"><use href="#icon-status-base-oficial"></use></svg>
                <strong>Fonte:</strong> <span id="modalMetadadoFonteTexto">${fonte}</span>
            </div>
            ${botaoLinkHtml}
        `;
    }

    const modalEl = document.getElementById('modalMetadado');
    if (modalEl) {
        const modal = bootstrap.Modal.getOrCreateInstance(modalEl);
        modal.show();
    }
};

// Retorna o Badge compacto de Polaridade / Sinalização (Maior melhor, Menor melhor ou Contextual)
function obterBadgePolaridadeUFs(siglaOrKey, tipoDado, config, polaridadeDb) {
    const mkBadge = (bg, color, icon, title) =>
        `<span class="inline-flex items-center justify-center rounded-pill border" style="width: 24px; height: 22px; background: ${bg}; color: ${color}; border-color: ${color}33; font-size: 0.7rem;" title="${title}">${window.auroraIcon(icon)}</span>`;

    const badgeMaior = mkBadge('#dcfce7', '#15803d', 'icon-status-tendencia-alta', 'Maior melhor');
    const badgeMenor = mkBadge('#dcfce7', '#15803d', 'icon-status-tendencia-baixa', 'Menor melhor');
    const badgeContextual = mkBadge('#f1f5f9', '#475569', 'icon-status-tendencia-estavel', 'Contextual (perfil estrutural)');

    // 1. Prioridade absoluta: coluna polaridade do banco de dados ('positiva' ou 'negativa')
    if (polaridadeDb) {
        const pol = String(polaridadeDb).toLowerCase();
        if (pol === 'positiva') return badgeMaior;
        if (pol === 'negativa') return badgeMenor;
    }

    // 2. Busca no dicionário de metadados
    const meta = buscarMetadadoUFs(siglaOrKey);
    const dirRaw = meta?.referencia_analise?.direcao_desejavel || '';
    if (dirRaw) {
        const dir = normKeyUFs(dirRaw);
        if (dir.includes('maior') || dir.includes('aumento')) return badgeMaior;
        if (dir.includes('menor') || dir.includes('reducao')) return badgeMenor;
    }

    // 3. Fallback pela configuração de isLowerBetter
    if (config && config.isLowerBetter) return badgeMenor;

    return badgeContextual;
}

// Inicialização Lazy do Módulo
window.iniciarModuloUFs = async function() {
    if (window.moduloUFsIniciado) {
        if (typeof window.filtrarUFsLocal === 'function') window.filtrarUFsLocal();
        return;
    }

    try {
        console.log("⚡ [UFs] Inicializando Módulo de Benchmarking das UFs...");
        const basePath = window.basePath || '';
        
        // 0. Carrega dicionário unificado de metadados gerado pelo ETL
        try {
            let resMetaUFs = await window.fetchSeguro(`${basePath}/api/ufs/metadados`);
            if (!resMetaUFs.ok) {
                resMetaUFs = await window.fetchSeguro(`${basePath}/data/json/metadados_indicadores_ufs.json`);
            }
            if (resMetaUFs.ok) {
                dicionarioMetadadosUFs = await resMetaUFs.json();
            }
        } catch (errMeta) {
            console.warn("[UFs] Aviso ao carregar JSON de metadados:", errMeta);
        }

        // Carrega metadados globais se ainda não carregados
        if (!window.dadosMetadados || !Array.isArray(window.dadosMetadados) || window.dadosMetadados.length === 0) {
            try {
                const resMeta = await window.fetchSeguro(`${basePath}/api/ficha/metadados`);
                if (resMeta.ok) {
                    const jMeta = await resMeta.json();
                    window.dadosMetadados = jMeta.indicadores_dicionario || (Array.isArray(jMeta) ? jMeta : []);
                }
            } catch (e) {
                console.warn("[UFs] Falha ao carregar metadados da ficha:", e);
            }
        }

        // 1. Carrega dados fiscais
        let resFiscal = await window.fetchSeguro(`${basePath}/api/ufs/fiscal`);
        if (!resFiscal.ok) {
            resFiscal = await window.fetchSeguro(`${basePath}/data/json/base_painel.json`);
        }

        if (resFiscal.ok) {
            const jsonFiscal = await resFiscal.json();
            dadosMasterFiscalUFs = jsonFiscal.dados || jsonFiscal.data || [];
            if (jsonFiscal.ipca) fatoresIPCAUFs = jsonFiscal.ipca;
            if (jsonFiscal.filtros && jsonFiscal.filtros.periodos_por_ano) {
                dicionarioPeriodosUFs = jsonFiscal.filtros.periodos_por_ano;
            }
        }

        // 2. Carrega filtros e dados iniciais da UF default (PE)
        await carregarDadosUF('PE');

        // 3. Preenche dropdowns de controle
        preencherDropdownsUFs();

        window.moduloUFsIniciado = true;
        console.log("✅ [UFs] Módulo carregado com sucesso!");

    } catch (e) {
        console.error("Erro ao inicializar módulo UFs:", e);
        if (typeof window.mostrarAlertaAurora === 'function') {
            window.mostrarAlertaAurora('#aba_ufs .container-fluid', 'Erro ao carregar Benchmarking das UFs', 'Não foi possível carregar os indicadores comparativos.', () => window.iniciarModuloUFs());
        }
    }
};

// Carrega os indicadores socioambientais de uma UF (via API Go com fallback)
async function carregarDadosUF(uf) {
    if (dadosSocioAmbientaisUFs[uf]) return;

    const basePath = window.basePath || '';
    try {
        const res = await window.fetchSeguro(`${basePath}/api/ufs/data?uf=${encodeURIComponent(uf)}`);
        if (res.ok) {
            const json = await res.json();
            dadosSocioAmbientaisUFs[uf] = json.indicadores || [];
            if (json.benchmarks_regiao && benchmarksRegiaoUFs.length === 0) {
                benchmarksRegiaoUFs = json.benchmarks_regiao;
            }
        }
    } catch (e) {
        console.warn(`[UFs] Aviso ao buscar dados socioambientais para ${uf}:`, e);
        dadosSocioAmbientaisUFs[uf] = [];
    }
}

// Preenche os selects da topbar
const NOMES_UFS_COMPLETOS = {
    "AC": "Acre", "AL": "Alagoas", "AM": "Amazonas", "AP": "Amapá", "BA": "Bahia",
    "CE": "Ceará", "DF": "Distrito Federal", "ES": "Espírito Santo", "GO": "Goiás",
    "MA": "Maranhão", "MG": "Minas Gerais", "MS": "Mato Grosso do Sul", "MT": "Mato Grosso",
    "PA": "Pará", "PB": "Paraíba", "PE": "Pernambuco", "PI": "Piauí", "PR": "Paraná",
    "RJ": "Rio de Janeiro", "RN": "Rio Grande do Norte", "RO": "Rondônia", "RR": "Roraima",
    "RS": "Rio Grande do Sul", "SC": "Santa Catarina", "SE": "Sergipe", "SP": "São Paulo", "TO": "Tocantins"
};

function preencherDropdownsUFs() {
    const listaUFs = [
        "PE", "AL", "BA", "CE", "MA", "PB", "PI", "RN", "SE",
        "AC", "AM", "AP", "DF", "ES", "GO", "MG", "MS", "MT",
        "PA", "PR", "RJ", "RO", "RR", "RS", "SC", "SP", "TO"
    ];

    const $uf = $('#ufs_f_uf');
    $uf.empty();
    listaUFs.forEach(u => {
        const nomeCompleto = NOMES_UFS_COMPLETOS[u] || u;
        $uf.append($('<option></option>').attr('value', u).text(`${u} — ${nomeCompleto}`));
    });
    $uf.val('PE');

    $uf.off('change').on('change', async function() {
        const selUf = $(this).val();
        await carregarDadosUF(selUf);
        window.filtrarUFsLocal();
    });

    popularSelectsComparativoUFs();
    window.filtrarUFsLocal();
}

function popularSelectsComparativoUFs() {
    if (typeof window.popularSelectIndicadorComparativoUFs === 'function') {
        window.popularSelectIndicadorComparativoUFs();
    }
    if (typeof window.renderizarChipsComparativoUFs === 'function') {
        window.renderizarChipsComparativoUFs();
    }
}

// Alterna valores nominais vs corrigidos pelo IPCA
window.toggleIPCAUFs = function() {
    window.usarValoresReaisUFs = !window.usarValoresReaisUFs;
    const btn = document.getElementById('ufs_btn_ipca');
    const lbl = document.getElementById('ufs_btn_ipca_label');

    if (window.usarValoresReaisUFs) {
        if (btn) {
            btn.classList.remove('btn-outline-dark');
            btn.classList.add('btn-primary');
        }
        if (lbl) lbl.innerText = "Valores Reais (IPCA)";
    } else {
        if (btn) {
            btn.classList.remove('btn-primary');
            btn.classList.add('btn-outline-dark');
        }
        if (lbl) lbl.innerText = "Valores Nominais";
    }

    window.filtrarUFsLocal();
    if (window.subabaUFsAtiva === 'comparacao') {
        window.atualizarComparacaoUFs();
    }
};

// Aplica fator de correção de inflação IPCA
function aplicarIPCAUFs(valor, exercicio, isPct) {
    if (!window.usarValoresReaisUFs || isPct) return valor;
    const fator = fatoresIPCAUFs[String(exercicio)];
    if (fator && !isNaN(fator)) {
        return valor * Number(fator);
    }
    return valor;
}

function atualizarCabecalhoUFs() {
    const comparar = window.subabaUFsAtiva === 'comparacao';
    const uf = $('#ufs_f_uf').val() || 'PE';
    const nome = NOMES_UFS_COMPLETOS[uf] || uf;
    const flag = document.getElementById('ufs_img_bandeira');
    flag.hidden = comparar;
    flag.src = `images/bandeiras/${uf}.png`;
    flag.alt = `Bandeira de ${nome}`;
    const titulo = comparar ? 'Comparativo entre UFs' : `${nome} (${uf})`;
    if (!comparar) document.getElementById('capa_nome_uf').textContent = titulo;
    document.getElementById('ufs_header_titulo').textContent = titulo;
    document.getElementById('ufs_header_subtitulo').textContent = window.usarValoresReaisUFs
        ? 'Benchmarking das UFs com valores corrigidos pelo IPCA' : 'Benchmarking das UFs';
    document.getElementById('ufs_sticky_nome_atual').textContent = titulo;
    document.getElementById('ufs_btn_ipca').setAttribute('aria-pressed', String(!!window.usarValoresReaisUFs));
}

window.filtrarUFsLocal = function() {
    const uf = $('#ufs_f_uf').val() || 'PE';
    atualizarCabecalhoUFs();

    // Dados socioambientais da UF
    const baseSocio = dadosSocioAmbientaisUFs[uf] || [];

    // Renderiza o Resumo Executivo das UFs (5 Eixos Estratégicos)
    try {
        renderizarResumoExecutivoUFs(uf, baseSocio);
    } catch (eResumo) {
        console.error("[UFs] Erro nao fatal no resumo executivo:", eResumo);
    }

    renderizarEixoConhecimento(baseSocio, uf);
    renderizarEixoSeguranca(baseSocio, uf);
    renderizarEixoSaude(baseSocio, uf);
    renderizarEixoSustentabilidade(baseSocio, uf);
    renderizarEixoGestaoFiscal(uf);
};

// Formatação padrão de valores
function formatarValorUFs(v, config) {
    if (v === null || v === undefined || !Number.isFinite(Number(v))) return 'Sem dados';
    
    // Percentuais e Índices
    if (config.isPct) return v.toLocaleString('pt-BR', {minimumFractionDigits: 1, maximumFractionDigits: 2}) + '%';
    if (config.isIndice) return v.toLocaleString('pt-BR', {minimumFractionDigits: 1, maximumFractionDigits: 2});
    
    // Potência em kW
    if (config.isPotencia) {
        return Math.round(v).toLocaleString('pt-BR') + ' kW';
    }
    
    // Carga em Toneladas
    if (config.isToneladas) {
        return Math.round(v).toLocaleString('pt-BR') + ' t';
    }
    
    // Valores monetários por unidade (R$/ha ou tarifas R$)
    if (config.isMoedaUnit) {
        const suf = config.suffix ? ` ${config.suffix}` : '';
        return 'R$ ' + v.toLocaleString('pt-BR', {minimumFractionDigits: 2, maximumFractionDigits: 2}) + suf;
    }
    
    if (config.isAbs) return Math.round(v).toLocaleString('pt-BR');
    
    if (config.isPerCapita) {
        if (v > 1e6) {
            return 'R$ ' + (v / 1e6).toLocaleString('pt-BR', {minimumFractionDigits: 2, maximumFractionDigits: 2}) + ' mi';
        }
        return 'R$ ' + v.toLocaleString('pt-BR', {minimumFractionDigits: 2, maximumFractionDigits: 2});
    }

    // Despesas e receitas orçamentárias gerais (Bilhões / Milhões)
    if (Math.abs(v) >= 1e9) {
        return 'R$ ' + (v / 1e9).toLocaleString('pt-BR', {minimumFractionDigits: 2, maximumFractionDigits: 2}) + ' bi';
    }
    if (Math.abs(v) >= 1e6) {
        return 'R$ ' + (v / 1e6).toLocaleString('pt-BR', {minimumFractionDigits: 2, maximumFractionDigits: 2}) + ' mi';
    }
    return 'R$ ' + v.toLocaleString('pt-BR', {minimumFractionDigits: 2, maximumFractionDigits: 2});
}

// Gerador de Cards de KPIs com Ranking, Sinalização, Modal de Metadados, Logo CLP e Título em 2 Linhas
function gerarHTMLCardUFs(titulo, valAtual, valAnt, varPct, config, siglaOrKey, tipoDado, rank, polaridadeDb) {
    let strAtual = formatarValorUFs(valAtual, config);
    let strAnt = formatarValorUFs(valAnt, config);

    // Se for polaridade negativa do DB ou isLowerBetter, menor é melhor
    let isLowerBetter = (polaridadeDb === 'negativa') || (config && config.isLowerBetter) || false;
    let isPositivo = varPct >= 0;
    
    let corVar = isPositivo ? '#137440' : '#b42318';
    let iconeVar = isPositivo ? 'icon-status-tendencia-alta' : 'icon-status-tendencia-baixa';

    if (isLowerBetter) {
        corVar = isPositivo ? '#b42318' : '#137440';
    }

    let strVar = (valAnt && valAnt !== 0) 
        ? `${window.auroraIcon(iconeVar, 'me-1')}${Math.abs(varPct).toLocaleString('pt-BR', {maximumFractionDigits: 1})}%` 
        : '-';

    let badgeRankHtml = (rank && rank > 0)
        ? `<span class="badge bg-slate-100 text-slate-700 border border-slate-200 rounded-pill px-2 py-0.5 font-bold" style="font-size: 0.68rem;"><svg class="aurora-icon text-amber-500 me-1" aria-hidden="true"><use href="#icon-status-ranking-destaque"></use></svg>${rank}º BR</span>`
        : '';

    let badgePolaridadeHtml = obterBadgePolaridadeUFs(siglaOrKey, tipoDado, config, polaridadeDb);

    // Verifica nos metadados unidade de medida e se o indicador pertence ao CLP ("Sim")
    const meta = buscarMetadadoUFs(siglaOrKey) || {};
    const isClp = normKeyUFs(meta.clp) === 'sim';
    const logoClpHtml = isClp 
        ? `<img src="images/logo_clp_ranking.png" alt="Indicador CLP" title="Indicador do Ranking de Competitividade dos Estados (CLP)" style="height: 24px; width: auto; max-width: 64px; object-fit: contain;">` 
        : '';

    const tituloFinal = (titulo === 'DTP/RCL' || siglaOrKey === 'DTP/RCL' || siglaOrKey === 'dtp_rcl') ? 'Pessoal' : titulo;
    const unidadeResumo = meta.unidade
        || (config?.isPct ? 'Percentual (%)'
            : config?.isPerCapita ? 'Valor por habitante (R$/hab.)'
            : config?.isMoedaUnit ? `Valor unitário (R$${config.suffix || ''})`
            : config?.isPotencia ? 'Potência instalada (kW)'
            : config?.isToneladas ? 'Movimentação (toneladas)'
            : config?.isIndice ? 'Índice / Taxa'
            : config?.isAbs ? 'Contagem absoluta'
            : (tipoDado === 'fiscal' ? 'Execução orçamentária (R$)' : 'Indicador estadual'));

    return `
    <div class="col-12 col-md-6 col-lg-4 col-xl-3 mb-2" style="page-break-inside: avoid;">
        <div class="aurora-kpi-card kpi-compact h-100">
            <!-- Linha 1: Nome e Símbolo -->
            <div class="aurora-kpi-header">
                <span class="text-slate-600 flex-1 pe-2" style="display: -webkit-box; -webkit-line-clamp: 2; -webkit-box-orient: vertical; overflow: hidden; min-height: 2.4em;" title="${tituloFinal}">${tituloFinal}</span>
                <div class="aurora-kpi-icon" style="background-color: ${config.color}18 !important; color: ${config.color} !important;">
                    ${window.auroraIcon(config.icon)}
                </div>
            </div>

            <!-- Linha 2: KPI e Linha 3: Unidade de medida -->
            <div class="aurora-kpi-body">
                <span class="aurora-kpi-number">${strAtual}</span>
                <span class="aurora-kpi-subtitle text-truncate w-100" title="${unidadeResumo}">${unidadeResumo}</span>
            </div>

            <!-- Linha 4: Período Anterior + Variação % (separada por linha cinza) -->
            <div class="aurora-kpi-footer">
                <div class="d-flex align-items-baseline gap-1.5 flex-wrap" style="min-width: 0; flex: 1;">
                    <span class="text-slate-600 text-xs">Anterior</span>
                    <span class="fw-bold text-slate-700" style="font-size: 0.78rem;">${strAnt}</span>
                    <span class="fw-bold" style="font-size: 0.74rem; color: ${corVar};" title="Variação em relação ao período anterior">${strVar}</span>
                </div>
                ${logoClpHtml ? `<div class="flex-shrink-0 d-flex align-items-center">${logoClpHtml}</div>` : ''}
            </div>

            <!-- Linha 5: 2 Badges (Ranking BR + Polaridade) e 2 Botões (Metadados + Série) -->
            <div class="aurora-kpi-actions">
                <div class="d-flex align-items-center gap-1.5 flex-wrap">
                    ${badgeRankHtml}
                    ${badgePolaridadeHtml}
                </div>
                <div class="d-flex align-items-center gap-1 flex-shrink-0 d-print-none">
                    <button type="button" class="aurora-kpi-action-btn" onclick="window.abrirModalMetadadoUFs('${siglaOrKey}', '${tipoDado}')" title="Ver Metadados e Informações">
                        <svg class="aurora-icon text-slate-500" aria-hidden="true"><use href="#icon-acao-kpi-metadados"></use></svg>
                    </button>
                    <button type="button" class="aurora-kpi-action-btn" onclick="window.abrirModalUFs('${siglaOrKey}', '${tipoDado}')" title="Ver Série Histórica e Ranking">
                        <svg class="aurora-icon" style="color: #1a3c6e;" aria-hidden="true"><use href="#icon-nav-ir-para"></use></svg>
                    </button>
                </div>
            </div>
        </div>
    </div>
    `;
}
function obterConfigUFs(nomeOuSigla) {
    const s = (nomeOuSigla || "").toLowerCase();

    // Taxas de Segurança (por 100 mil hab) -> formatação decimal
    if (s === 'tx_cvp' || s === 'tx_rfcelular' || s === 'tx_feminicidio' || s === 'tx_mvi' || s.startsWith('taxa de')) {
        let icone = "icon-dim-seguranca-ocorrencia";
        if (s.includes('feminicidio')) icone = "icon-dim-seguranca-feminicidio";
        if (s.includes('mvi') || s.includes('morte')) icone = "icon-dim-seguranca-mvi";
        if (s.includes('cvp') || s.includes('patrimonio')) icone = "icon-dim-seguranca";
        if (s.includes('celular')) icone = "icon-dim-seguranca-celular";
        return { color: "#C0392B", icon: icone, isIndice: true, isLowerBetter: true };
    }

    // Ocorrências e Contagens Absolutas de Segurança
    if (s === 'feminicidio') return { color: "#9B59B6", icon: "icon-dim-seguranca-feminicidio", isAbs: true, isLowerBetter: true };
    if (s === 'mvi') return { color: "#B91C1C", icon: "icon-dim-seguranca-mvi", isAbs: true, isLowerBetter: true };
    if (s === 'n_ab_cvp') return { color: "#D97706", icon: "icon-dim-seguranca", isAbs: true, isLowerBetter: true };
    if (s === 'rf_celular') return { color: "#EA580C", icon: "icon-dim-seguranca-celular", isAbs: true, isLowerBetter: true };
    if (s === 'pop_carceraria') return { color: "#475569", icon: "icon-dim-seguranca-carceraria", isAbs: true, isLowerBetter: true };
    if (s === 'pop_socioeducanda') return { color: "#0284C7", icon: "icon-dim-demografia-populacao", isAbs: true, isLowerBetter: true };

    // 1. Energia Solar e Eólica (kW)
    if (s === 'qtd_energia_solar' || s.includes('energia solar')) {
        return { color: "#F59E0B", icon: "icon-dim-energia-renovavel", isPotencia: true, suffix: " kW" };
    }
    if (s === 'qtd_energia_eolica' || s.includes('energia eólica') || s.includes('energia eolica')) {
        return { color: "#10B981", icon: "icon-dim-energia-renovavel", isPotencia: true, suffix: " kW" };
    }

    // 2. Carga Bruta de Suape (Toneladas) e Movimentação Aeroportuária (Passageiros)
    if (s === 'carga_bruta_suape' || s.includes('suape')) {
        return { color: "#2563EB", icon: "icon-dim-economia-comex", isToneladas: true, suffix: " t" };
    }
    if (s === 'movimentacao_aero' || s.includes('passageiros embarcados')) {
        return { color: "#0284C7", icon: "icon-dim-economia-turismo", isAbs: true };
    }

    // Déficit Habitacional (Contagem absoluta - Menor é melhor)
    if (s === 'deficit_hab' || s.includes('déficit habitacional') || s.includes('deficit habitacional')) {
        return { color: "#D97706", icon: "icon-dim-habitacao-empresas", isAbs: true, isLowerBetter: true };
    }

    // 3. Valor da Produção por Hectare (R$/ha)
    if (s === 'valor_producao_hec_colhido' || s.includes('por hectare')) {
        return { color: "#059669", icon: "icon-dim-agropecuaria", isMoedaUnit: true, suffix: "/ha" };
    }

    // Custos, Tarifas e Perdas (Menor é melhor)
    if (s.includes('custo_medio') || s.includes('tarifa_media')) {
        return { color: "#D97706", icon: "icon-dim-fiscal-emendas", isPerCapita: true, isLowerBetter: true };
    }
    if (s === 'perdas_distribuicao_agua') {
        return { color: "#EF4444", icon: "icon-status-alerta-atencao", isPct: true, isLowerBetter: true };
    }
    if (s === 'consumo_total_medio_agua') {
        return { color: "#3B82F6", icon: "icon-dim-saneamento-agua", isIndice: true };
    }

    // Atendimento de Água e Esgoto (Percentuais)
    if (s.startsWith('abastecimento_') || s.startsWith('esgoto_tratado_')) {
        let icon = s.includes('esgoto') ? "icon-dim-saneamento-esgoto" : "icon-dim-saneamento-agua";
        return { color: "#0284C7", icon: icon, isPct: true };
    }

    // 5. Tarifas e Custos Médios de Água e Esgoto (R$)
    if (s.includes('tarifa_media') || s.includes('custo_medio') || s.includes('receita direta média') || s.includes('despesa média de')) {
        return { color: "#D97706", icon: "icon-dim-fiscal-emendas", isMoedaUnit: true, isLowerBetter: true };
    }

    // Mercado de Trabalho & Demografia
    if (s.includes('desocupação') || s.includes('taxa_desocupacao')) {
        return { color: "#C0392B", icon: "icon-dim-demografia-desocupacao", isPct: true, isLowerBetter: true };
    }
    if (s.includes('ocupada') && !s.includes('pib')) {
        return { color: "#27AE60", icon: "icon-dim-demografia-ocupacao", isAbs: true };
    }
    if (s.includes('população') || s.includes('populacao') || s.includes('pia_media')) {
        return { color: "#2980B9", icon: "icon-nav-sobre-equipe", isAbs: true };
    }
    if (s.includes('trimestres')) {
        return { color: "#64748B", icon: "icon-acao-selecionar-data", isAbs: true };
    }

    // Economia, Produtividade & Turismo
    if (s.includes('pib per capita') || s.includes('pib_per_capita')) {
        return { color: "#16A085", icon: "icon-dim-economia-renda", isPerCapita: true };
    }
    if (s.includes('pib por população ocupada') || s.includes('pib_por_pop_ocupada') || s.includes('produtividade')) {
        return { color: "#0D9488", icon: "icon-dim-economia-trabalho", isPerCapita: true };
    }
    if (s.includes('pib total') || s.includes('pib_total')) {
        return { color: "#2563EB", icon: "icon-dim-economia-pib" };
    }
    if (s === 'iatur_volume_idx' || s === 'iatur_receita_idx' || s.startsWith('iatur_')) {
        const icone = s.includes('receita') ? "icon-dim-economia-recursos" : "icon-dim-economia-turismo";
        return { color: "#0EA5E9", icon: icone, isIndice: true };
    }

    // Educação
    if (s.includes('ideb')) return { color: "#2E86C1", icon: "icon-dim-educacao", isIndice: true };
    if (s.includes('abandono') || s.includes('aba_em')) return { color: "#C0392B", icon: "icon-dim-educacao-abandono", isPct: true, isLowerBetter: true };
    if (s.includes('distorção') || s.includes('tdi_em')) return { color: "#D35400", icon: "icon-dim-educacao-fluxo", isPct: true, isLowerBetter: true };
    if (s.includes('creche') || s.includes('pre_escola')) {
        let isPct = s.includes('pct') || s.includes('%') || (!s.includes('abs') && !s.includes('absoluto'));
        return { color: "#16A085", icon: "icon-dim-educacao-infantil", isPct: isPct, isAbs: !isPct };
    }

    // Meio Ambiente
    if (s.includes('área protegida') || s.includes('area_uc')) return { color: "#27AE60", icon: "icon-dim-sustentabilidade-meio-ambiente", isAbs: true };
    if (s.includes('unidades de conservação') || s.includes('qtd_uc')) return { color: "#059669", icon: "icon-dim-sustentabilidade-meio-ambiente", isAbs: true };

    // Fiscais
    if (s.includes('dtp') || s.includes('pessoal')) return { color: "#F39C12", icon: "icon-dim-fiscal-gestao", isPct: true, isLowerBetter: true };
    if (s.includes('dívida')) return { color: "#C0392B", icon: "icon-dim-fiscal-emendas", isPct: true, isLowerBetter: true };
    if (s.includes('vinculação')) return { color: "#8E44AD", icon: "icon-status-certificado-vinculo", isPct: true };
    if (s.includes('resultado fiscal') || s.includes('resultado orçamentário relativo')) return { color: "#3498DB", icon: "icon-dim-analise-estrategica", isPct: true };
    if (s.includes('per capita')) return { color: "#20C997", icon: "icon-nav-sobre-equipe", isPerCapita: true };
    if (s.includes('resultado')) return { color: "#27AE60", icon: "icon-dim-fiscal-receitas" };
    if (s.includes('receita')) return { color: "#2980B9", icon: "icon-dim-economia-renda" };
    if (s.includes('segurança')) return { color: "#D35400", icon: "icon-dim-seguranca-alt" };
    if (s.includes('saúde')) return { color: "#8E44AD", icon: "icon-dim-saude" };
    if (s.includes('ciência')) return { color: "#9B59B6", icon: "icon-dim-tecnologia-conectividade" };
    if (s.includes('educação')) return { color: "#E67E22", icon: "icon-dim-educacao-leitura" };
    if (s.includes('ambiental')) return { color: "#059669", icon: "icon-dim-sustentabilidade-meio-ambiente" };
    if (s.includes('transporte')) return { color: "#7F8C8D", icon: "icon-dim-infraestrutura-obras" };
    if (s.includes('urbanismo') || s.includes('habitação')) return { color: "#34495E", icon: "icon-nav-municipios" };

    return { color: "#1a3c6e", icon: "icon-nav-ufs" };
}

function extrairSocio(baseSocio, sigla) {
    const rows = baseSocio.filter(d => (d.sigla_indicador === sigla || d.nm_indicador === sigla) && d.valor != null && String(d.valor).trim() !== '' && Number.isFinite(Number(d.valor)));
    if (rows.length === 0) return { valAtual: null, valAnt: null, varPct: 0, ano: '-', mes: 0, rank: 0, polaridade: '' };

    // Ordenação temporal completa (considera ano e mês, se houver)
    rows.sort((a, b) => extrairInfoTemporalSocio(b).sortKey - extrairInfoTemporalSocio(a).sortKey);
    const atual = rows[0];
    const infoAtual = extrairInfoTemporalSocio(atual);

    // Se for mensal, compara com o mês imediatamente anterior (ou mesmo mês do ano anterior se desejar)
    const anterior = rows[1];

    const valAtual = Number(atual.valor);
    const valAnt = anterior ? Number(anterior.valor) : null;
    let varPct = valAnt ? ((valAtual - valAnt) / Math.abs(valAnt)) * 100 : 0;

    return { 
        valAtual, 
        valAnt, 
        varPct, 
        ano: infoAtual.labelCompleto, 
        mes: infoAtual.mes,
        nome: atual.nm_indicador || sigla,
        rank: atual.rank_br || 0,
        polaridade: atual.polaridade ? String(atual.polaridade).trim().toLowerCase() : ''
    };
}

// Extrai o valor mais recente, o anterior e o ranking nacional de um indicador fiscal
function extrairFiscal(uf, nomeInd) {
    const config = obterConfigUFs(nomeInd);
    const rows = dadosMasterFiscalUFs.filter(d => d.uf === uf && String(d.indicador).trim() === nomeInd && d.valor != null && String(d.valor).trim() !== '' && Number.isFinite(Number(d.valor)));
    if (rows.length === 0) return { valAtual: null, valAnt: null, varPct: 0, exercicio: '-', periodo: '-', rank: 0 };

    // Ordena do mais recente para o mais antigo: exercicio desc, periodo desc
    rows.sort((a, b) => {
        let diffAno = Number(b.exercicio) - Number(a.exercicio);
        if (diffAno !== 0) return diffAno;
        return Number(b.periodo) - Number(a.periodo);
    });

    const recAtual = rows[0];
    const anoAtual = Number(recAtual.exercicio);
    const periodoAtual = Number(recAtual.periodo);
    const periodicidadeAtual = recAtual.periodicidade;

    // Tentar encontrar mesmo período no ano anterior
    let recAnt = rows.find(d => Number(d.exercicio) === (anoAtual - 1) && Number(d.periodo) === periodoAtual);
    if (!recAnt && rows.length > 1) {
        recAnt = rows[1];
    }

    let valAtual = Number(recAtual.valor) || 0;
    let anoAnt = recAnt ? Number(recAnt.exercicio) : (anoAtual - 1);
    let valAnt = recAnt ? Number(recAnt.valor) || 0 : null;

    valAtual = aplicarIPCAUFs(valAtual, anoAtual, config.isPct);
    valAnt = valAnt == null ? null : aplicarIPCAUFs(valAnt, anoAnt, config.isPct);

    let varPct = valAnt ? ((valAtual - valAnt) / Math.abs(valAnt)) * 100 : 0;

    // Cálculo do ranking nacional da UF no período mais recente
    let rank = 0;
    const basePeriodoUFs = dadosMasterFiscalUFs.filter(d => 
        String(d.indicador).trim() === nomeInd &&
        Number(d.exercicio) === anoAtual &&
        Number(d.periodo) === periodoAtual &&
        d.periodicidade === periodicidadeAtual &&
        d.valor !== null && !isNaN(d.valor)
    );

    if (basePeriodoUFs.length > 0) {
        let isLowerBetter = config.isLowerBetter || false;
        const sortedUfs = [...basePeriodoUFs].sort((a, b) => {
            let va = Number(a.valor) || 0;
            let vb = Number(b.valor) || 0;
            return isLowerBetter ? (va - vb) : (vb - va);
        });
        const idx = sortedUfs.findIndex(d => d.uf === uf);
        if (idx !== -1) {
            rank = idx + 1;
        }
    }

    return { 
        valAtual, 
        valAnt, 
        varPct, 
        exercicio: anoAtual, 
        periodo: periodoAtual, 
        periodicidade: periodicidadeAtual,
        rank: rank 
    };
}

// =========================================================================
// RENDERIZAÇÃO DOS 5 EIXOS ESTRATÉGICOS
// =========================================================================

function renderizarEixoConhecimento(baseSocio, uf) {
    const listaItens = [];

    const listaSocio = [
        // IDEB
        { sigla: "ideb_5ano_estadual", label: "IDEB Anos Iniciais (5º) - Estadual" },
        { sigla: "ideb_5ano_publica", label: "IDEB Anos Iniciais (5º) - Pública" },
        { sigla: "ideb_5ano_privada", label: "IDEB Anos Iniciais (5º) - Privada" },
        { sigla: "ideb_5ano_total", label: "IDEB Anos Iniciais (5º) - Total" },
        { sigla: "ideb_9ano_estadual", label: "IDEB Anos Finais (9º) - Estadual" },
        { sigla: "ideb_9ano_publica", label: "IDEB Anos Finais (9º) - Pública" },
        { sigla: "ideb_9ano_privada", label: "IDEB Anos Finais (9º) - Privada" },
        { sigla: "ideb_9ano_total", label: "IDEB Anos Finais (9º) - Total" },
        { sigla: "ideb_3ano_estadual", label: "IDEB Ensino Médio (3º) - Estadual" },
        { sigla: "ideb_3ano_privada", label: "IDEB Ensino Médio (3º) - Privada" },
        { sigla: "ideb_3ano_total", label: "IDEB Ensino Médio (3º) - Total" },
        // Fluxo
        { sigla: "aba_em_estadual", label: "Taxa de Abandono - E. Médio (Estadual)" },
        { sigla: "aba_em_publica", label: "Taxa de Abandono - E. Médio (Pública)" },
        { sigla: "aba_em_privada", label: "Taxa de Abandono - E. Médio (Privada)" },
        { sigla: "aba_em_federal", label: "Taxa de Abandono - E. Médio (Federal)" },
        { sigla: "aba_em_municipal", label: "Taxa de Abandono - E. Médio (Municipal)" },
        { sigla: "aba_em_total", label: "Taxa de Abandono - E. Médio (Total)" },
        { sigla: "tdi_em_estadual", label: "Distorção Idade-Série - E. Médio (Estadual)" },
        { sigla: "tdi_em_publica", label: "Distorção Idade-Série - E. Médio (Pública)" },
        { sigla: "tdi_em_privada", label: "Distorção Idade-Série - E. Médio (Privada)" },
        { sigla: "tdi_em_federal", label: "Distorção Idade-Série - E. Médio (Federal)" },
        { sigla: "tdi_em_municipal", label: "Distorção Idade-Série - E. Médio (Municipal)" },
        { sigla: "tdi_em_total", label: "Distorção Idade-Série - E. Médio (Total)" },
        // Infantil
        { sigla: "tx_creche_pct", label: "Taxa Bruta de Creche (%)" },
        { sigla: "tx_liq_creche_pct", label: "Taxa Líquida de Creche (%)" },
        { sigla: "tx_creche_abs", label: "Matrículas em Creche (Abs.)" },
        { sigla: "tx_liq_creche_abs", label: "Matrículas Líquidas em Creche (Abs.)" },
        { sigla: "tx_pre_escola_pct", label: "Taxa Bruta de Pré-escola (%)" },
        { sigla: "tx_liq_pre_escola_pct", label: "Taxa Líquida de Pré-escola (%)" },
        { sigla: "tx_pre_escola_abs", label: "Matrículas em Pré-escola (Abs.)" },
        { sigla: "tx_liq_pre_escola_abs", label: "Matrículas Líquidas em Pré-escola (Abs.)" }
    ];

    listaSocio.forEach(item => {
        const dados = extrairSocio(baseSocio, item.sigla);
        const config = obterConfigUFs(item.sigla);
        listaItens.push({
            siglaOrKey: item.sigla,
            cardHtml: gerarHTMLCardUFs(item.label, dados.valAtual, dados.valAnt, dados.varPct, config, item.sigla, 'socio', dados.rank)
        });
    });

    const fiscais = ["Educação", "Ciência e Tecnologia", "Vinculação - Educação"];
    fiscais.forEach(nomeInd => {
        const d = extrairFiscal(uf, nomeInd);
        listaItens.push({
            siglaOrKey: nomeInd,
            cardHtml: gerarHTMLCardUFs(nomeInd.startsWith("Vinculação") ? nomeInd : `Despesa com ${nomeInd}`, d.valAtual, d.valAnt, d.varPct, obterConfigUFs(nomeInd), nomeInd, 'fiscal', d.rank)
        });
    });

    renderizarGridComSubdimensoes('grid_ufs_conhecimento', listaItens);
}

// Eixo 2: Segurança e Cidadania (Com hierarquia visual automática)
function renderizarEixoSeguranca(baseSocio, uf) {
    const listaItens = [];

    // 1. Indicadores de Segurança e Custódia
    const listaSeguranca = [
        // Ostensivo / Letal
        { sigla: "tx_mvi", label: "Taxa de Mortes Violentas Intencionais" },
        { sigla: "mvi", label: "Mortes Violentas Intencionais" },
        // Ostensivo / Patrimonial
        { sigla: "tx_cvp", label: "Taxa de Crimes Violentos Contra o Patrimônio" },
        { sigla: "n_ab_cvp", label: "Crimes Violentos Contra o Patrimônio" },
        { sigla: "tx_rfcelular", label: "Taxa de Roubo e Furto de Celulares" },
        { sigla: "rf_celular", label: "Roubo e Furto de Celulares" },
        // Prevenção / Violência de Gênero
        { sigla: "tx_feminicidio", label: "Taxa de Feminicídio" },
        { sigla: "feminicidio", label: "Feminicídio" },
        // Custódia e Ressocialização
        { sigla: "pop_carceraria", label: "População Carcerária" },
        { sigla: "pop_socioeducanda", label: "População Socioeducanda" }
    ];

    listaSeguranca.forEach(item => {
        const dados = extrairSocio(baseSocio, item.sigla);
        const config = obterConfigUFs(item.sigla);
        const cardHtml = gerarHTMLCardUFs(item.label, dados.valAtual, dados.valAnt, dados.varPct, config, item.sigla, 'socio', dados.rank);
        listaItens.push({
            siglaOrKey: item.sigla,
            cardHtml: cardHtml
        });
    });

    // 2. Despesas Orçamentárias da Função
    const indsFiscais = ["Segurança Pública", "Direitos da Cidadania", "Judiciária", "Legislativa"];
    indsFiscais.forEach(nomeInd => {
        const d = extrairFiscal(uf, nomeInd);
        const cfg = obterConfigUFs(nomeInd);
        const cardHtml = gerarHTMLCardUFs(`Despesa com ${nomeInd}`, d.valAtual, d.valAnt, d.varPct, cfg, nomeInd, 'fiscal', d.rank);
        listaItens.push({
            siglaOrKey: nomeInd,
            cardHtml: cardHtml
        });
    });

    // Renderiza com agrupamento e pills automáticos
    renderizarGridComSubdimensoes('grid_ufs_seguranca', listaItens);
}

// Eixo 3: Saúde e Qualidade de Vida (Saúde, Saneamento, Habitação, Urbanismo, Assistência Social)
function renderizarEixoSaude(baseSocio, uf) {
    const elGrid = document.getElementById('grid_ufs_saude');
    if (!elGrid) return;

    let html = '';

    // Despesas de Saúde, Assistência e Bem-Estar Social
    const inds = [
        "Saúde", "Vinculação - Saúde", "Saneamento", 
        "Habitação", "Urbanismo", "Assistência Social", 
        "Previdência Social", "Trabalho"
    ];

    inds.forEach(nomeInd => {
        const d = extrairFiscal(uf, nomeInd);
        const cfg = obterConfigUFs(nomeInd);
        let label = nomeInd.startsWith("Vinculação") ? nomeInd : `Despesa com ${nomeInd}`;
        html += gerarHTMLCardUFs(label, d.valAtual, d.valAnt, d.varPct, cfg, nomeInd, 'fiscal', d.rank);
    });

    elGrid.innerHTML = html;
}

function renderizarEixoSustentabilidade(baseSocio, uf) {
    const listaItens = [];

    // Helper para extrair e montar card padronizado
    const adicionarItem = (sigla, label, subdim) => {
        const dados = extrairSocio(baseSocio, sigla);
        const config = obterConfigUFs(sigla);
        const cardHtml = gerarHTMLCardUFs(
            label, dados.valAtual, dados.valAnt, dados.varPct, 
            config, sigla, 'socio', dados.rank, dados.polaridade
        );
        listaItens.push({
            siglaOrKey: sigla,
            subdimensaoFallback: subdim,
            cardHtml: cardHtml
        });
    };

    // 1. Transição Energética e Energia Renovável
    adicionarItem("qtd_energia_solar", "Capacidade em Operação - Energia Solar", "Transição Energética e Renováveis");
    adicionarItem("qtd_energia_eolica", "Capacidade em Operação - Energia Eólica", "Transição Energética e Renováveis");

    // 2. Abastecimento de Água e Eficiência Hídrica
    adicionarItem("abastecimento_pop_agua_pct", "Atendimento Total da População com Água", "Abastecimento de Água e Eficiência Hídrica");
    adicionarItem("abastecimento_pop_urbana_agua_pct", "Atendimento da População Urbana com Água", "Abastecimento de Água e Eficiência Hídrica");
    adicionarItem("abastecimento_pop_rural_agua_pct", "Atendimento da População Rural com Água", "Abastecimento de Água e Eficiência Hídrica");
    adicionarItem("abastecimento_dom_agua_pct", "Domicílios Totais com Água", "Abastecimento de Água e Eficiência Hídrica");
    adicionarItem("abastecimento_dom_urbana_agua_pct", "Domicílios Urbanos com Água", "Abastecimento de Água e Eficiência Hídrica");
    adicionarItem("abastecimento_dom_rural_agua_pct", "Domicílios Rurais com Água", "Abastecimento de Água e Eficiência Hídrica");
    adicionarItem("perdas_distribuicao_agua", "Perdas Totais de Água na Distribuição", "Abastecimento de Água e Eficiência Hídrica");
    adicionarItem("consumo_total_medio_agua", "Consumo Médio per capita de Água", "Abastecimento de Água e Eficiência Hídrica");
    adicionarItem("tarifa_media_agua", "Receita Direta Média - Água", "Abastecimento de Água e Eficiência Hídrica");
    adicionarItem("custo_medio_agua", "Despesa Média de Água (c/ tributos)", "Abastecimento de Água e Eficiência Hídrica");

    // 3. Saneamento e Esgotamento Sanitário
    adicionarItem("abastecimento_pop_esgoto_pct", "Atendimento Total da População com Esgoto", "Saneamento e Esgotamento Sanitário");
    adicionarItem("abastecimento_pop_urbana_esgoto_pct", "Atendimento da População Urbana com Esgoto", "Saneamento e Esgotamento Sanitário");
    adicionarItem("abastecimento_pop_rural_esgoto_pct", "Atendimento da População Rural com Esgoto", "Saneamento e Esgotamento Sanitário");
    adicionarItem("abastecimento_dom_esgoto_pct", "Domicílios Totais com Esgoto", "Saneamento e Esgotamento Sanitário");
    adicionarItem("abastecimento_dom_urbana_esgoto_pct", "Domicílios Urbanos com Esgoto", "Saneamento e Esgotamento Sanitário");
    adicionarItem("abastecimento_dom_rural_esgoto_pct", "Domicílios Rurais com Esgoto", "Saneamento e Esgotamento Sanitário");
    adicionarItem("esgoto_tratado_coletado", "Esgoto Tratado / Coletado", "Saneamento e Esgotamento Sanitário");
    adicionarItem("esgoto_tratado_agua_consumida", "Esgoto Tratado / Água Consumida", "Saneamento e Esgotamento Sanitário");
    adicionarItem("tarifa_media_esgoto", "Receita Direta Média - Esgoto", "Saneamento e Esgotamento Sanitário");
    adicionarItem("custo_medio_esgoto", "Despesa Média de Esgoto (c/ tributos)", "Saneamento e Esgotamento Sanitário");

    // 4. Atividade Econômica, Logística e Agropecuária
    adicionarItem("pib_total_reais", "PIB Total", "Atividade Econômica, Logística e Agro");
    adicionarItem("pib_per_capita", "PIB per capita", "Atividade Econômica, Logística e Agro");
    adicionarItem("pib_por_pop_ocupada", "PIB por População Ocupada", "Atividade Econômica, Logística e Agro");
    adicionarItem("carga_bruta_suape", "Porto de Suape - Carga Bruta Total", "Atividade Econômica, Logística e Agro");
    adicionarItem("movimentacao_aero", "Movimentação Aeroportuária (Passageiros)", "Atividade Econômica, Logística e Agro");
    adicionarItem("iatur_volume_idx", "Índice de Volume das Atividades Turísticas (c/ Ajuste Sazonal)", "Atividade Econômica, Logística e Agro");
    adicionarItem("iatur_receita_idx", "Índice de Receita das Atividades Turísticas (c/ Ajuste Sazonal)", "Atividade Econômica, Logística e Agro");
    adicionarItem("valor_producao_hec_colhido", "Valor da Produção por Hectare Colhido", "Atividade Econômica, Logística e Agro");

    // 5. Dinâmica Demográfica, Mercado de Trabalho e Habitação
    adicionarItem("taxa_desocupacao_media", "Taxa de Desocupação Média (%)", "Mercado de Trabalho e Demografia");
    adicionarItem("pop_ocupada_media", "População Ocupada (Média)", "Mercado de Trabalho e Demografia");
    adicionarItem("populacao_total", "População Total (hab.)", "Mercado de Trabalho e Demografia");
    adicionarItem("pia_media", "População em Idade Ativa (PIA)", "Mercado de Trabalho e Demografia");
    adicionarItem("deficit_hab", "Déficit Habitacional (Domicílios)", "Habitação e Desenvolvimento Urbano");

    // 6. Áreas Protegidas e Unidades de Conservação (SNUC)
    const listaUCs = [
        { sigla: "area_uc_total", label: "Área Total Protegida em UCs (ha)" },
        { sigla: "area_uc_est", label: "Área Protegida em UCs Estaduais (ha)" },
        { sigla: "area_uc_fed", label: "Área Protegida em UCs Federais (ha)" },
        { sigla: "area_uc_mun", label: "Área Protegida em UCs Municipais (ha)" },
        { sigla: "area_uc_pi", label: "Área em Proteção Integral (ha)" },
        { sigla: "area_uc_us", label: "Área em Uso Sustentável (ha)" },
        { sigla: "qtd_uc_total", label: "Total de Unidades de Conservação" },
        { sigla: "qtd_uc_est", label: "Unidades de Conservação Estaduais" },
        { sigla: "qtd_uc_fed", label: "Unidades de Conservação Federais" },
        { sigla: "qtd_uc_mun", label: "Unidades de Conservação Municipais" },
        { sigla: "qtd_uc_pi", label: "Unidades de Conservação em Proteção Integral" },
        { sigla: "qtd_uc_us", label: "Unidades de Conservação em Uso Sustentável" }
    ];
    listaUCs.forEach(u => adicionarItem(u.sigla, u.label, "Unidades de Conservação e Áreas Protegidas"));

    // 7. Despesas Orçamentárias Executadas
    const fiscais = ["Gestão Ambiental", "Transporte", "Agricultura"];
    fiscais.forEach(nomeInd => {
        const d = extrairFiscal(uf, nomeInd);
        const cfg = obterConfigUFs(nomeInd);
        const cardHtml = gerarHTMLCardUFs(`Despesa com ${nomeInd}`, d.valAtual, d.valAnt, d.varPct, cfg, nomeInd, 'fiscal', d.rank);
        listaItens.push({
            siglaOrKey: nomeInd,
            subdimensaoFallback: "Alocação Orçamentária e Infraestrutura",
            cardHtml: cardHtml
        });
    });

    // Renderiza tudo no grid com pills navegáveis e cabeçalhos automáticos
    renderizarGridComSubdimensoes('grid_ufs_sustentabilidade', listaItens);
}

// Eixo 5: Gestão, Transparência e Participação (Resultados Fiscais, Receitas e Despesas)
function renderizarEixoGestaoFiscal(uf) {
    const elResultados = document.getElementById('grid_ufs_fiscal_resultados');
    const elReceitas = document.getElementById('grid_ufs_fiscal_receitas');
    const elDespesas = document.getElementById('grid_ufs_fiscal_despesas');

    if (!elResultados || !elReceitas || !elDespesas) return;

    // Sub-bloco Resultados
    const indsResultados = [
        "DTP/RCL", "Dívida Consolidada Líquida", "Resultado Fiscal",
        "Resultado Primário", "Resultado Nominal", "Resultado Orçamentário",
        "Resultado Orçamentário per capita", "Resultado Orçamentário Relativo"
    ];
    let htmlRes = '';
    indsResultados.forEach(ind => {
        const d = extrairFiscal(uf, ind);
        htmlRes += gerarHTMLCardUFs(ind, d.valAtual, d.valAnt, d.varPct, obterConfigUFs(ind), ind, 'fiscal', d.rank);
    });
    elResultados.innerHTML = htmlRes;

    // Sub-bloco Receitas
    const indsReceitas = [
        "Receita Corrente Líquida", "Receitas Realizadas", "Receitas de Impostos",
        "Receitas de Capital", "Transf. União (Corrente)", "Transf. União (Capital)"
    ];
    let htmlRec = '';
    indsReceitas.forEach(ind => {
        const d = extrairFiscal(uf, ind);
        htmlRec += gerarHTMLCardUFs(ind, d.valAtual, d.valAnt, d.varPct, obterConfigUFs(ind), ind, 'fiscal', d.rank);
    });
    elReceitas.innerHTML = htmlRec;

    // Sub-bloco Despesas
    const indsDespesas = ["Administração", "Despesas de Capital - Emp."];
    let htmlDesp = '';
    indsDespesas.forEach(ind => {
        const d = extrairFiscal(uf, ind);
        htmlDesp += gerarHTMLCardUFs(ind, d.valAtual, d.valAnt, d.varPct, obterConfigUFs(ind), ind, 'fiscal', d.rank);
    });
    elDespesas.innerHTML = htmlDesp;
}

// =========================================================================
// MODAL DE SÉRIE HISTÓRICA E RANKING NACIONAL
// =========================================================================

window.abrirModalUFs = async function(siglaOrKey, tipoDado) {
    const uf = $('#ufs_f_uf').val() || 'PE';

    const modalTitle = document.getElementById('modal_ufs_kpi_titulo');
    const nomeExib = (siglaOrKey === 'DTP/RCL' || siglaOrKey === 'dtp_rcl') ? 'Pessoal' : siglaOrKey;
    if (modalTitle) {
        modalTitle.innerText = `${nomeExib} — Histórico e Comparativo Nacional (${uf})`;
    }

    const modalEl = document.getElementById('modal_ufs_kpi_serie');
    if (!modalEl) return;
    const bsModal = new bootstrap.Modal(modalEl);
    bsModal.show();

    modalEl.addEventListener('shown.bs.modal', async function () {
        if (tipoDado === 'fiscal') {
            await renderizarModalFiscal(siglaOrKey, uf);
        } else {
            await renderizarModalSocio(siglaOrKey, uf);
        }
    }, { once: true });
};

// Renderização do Modal para Dados Fiscais
async function renderizarModalFiscal(indicador, uf) {
    const config = obterConfigUFs(indicador);
    const isPct = config.isPct;

    // Identifica o período e exercício mais recentes disponíveis para este indicador
    const rowsInd = dadosMasterFiscalUFs
        .filter(d => String(d.indicador).trim() === indicador && d.valor !== null && !isNaN(d.valor))
        .sort((a, b) => {
            let diffAno = Number(b.exercicio) - Number(a.exercicio);
            if (diffAno !== 0) return diffAno;
            return Number(b.periodo) - Number(a.periodo);
        });

    if (rowsInd.length === 0) return;

    const recMaisRecente = rowsInd[0];
    const anoMaisRecente = Number(recMaisRecente.exercicio);
    const bim = Number(recMaisRecente.periodo);
    const periodicidade = recMaisRecente.periodicidade;

    // 1. Série Plurianual Completa da UF (mesmo período sazonal em todos os anos)
    const baseSerie = dadosMasterFiscalUFs
        .filter(d => d.uf === uf && String(d.indicador).trim() === indicador && d.periodicidade === periodicidade && Number(d.periodo) === bim)
        .sort((a, b) => parseInt(a.exercicio) - parseInt(b.exercicio));

    const anos = baseSerie.map(d => String(d.exercicio));
    const valores = baseSerie.map(d => {
        let v = Number(d.valor) || 0;
        v = aplicarIPCAUFs(v, d.exercicio, isPct);
        return (isPct || config.isPerCapita) ? v : v / 1e9;
    });

    const metadadosPontos = baseSerie.map(d => ({
        ano: Number(d.exercicio),
        mes: 0,
        isMensal: false,
        label: String(d.exercicio),
        labelCompleto: `${bim}º ${periodicidade === 'Quadrimestral' ? 'Quadrimestre' : 'Bimestre'} de ${d.exercicio}`
    }));

    // Helper interno para atualizar o ranking fiscal para um ano específico
    const atualizarRankingFiscalPorAno = (anoAlvo) => {
        const baseAnoUFs = dadosMasterFiscalUFs.filter(d => {
            if (String(d.indicador).trim() !== indicador) return false;
            if (parseInt(d.exercicio) !== Number(anoAlvo)) return false;
            if (d.periodicidade !== periodicidade) return false;
            if (Number(d.periodo) !== bim) return false;
            return true;
        });

        const isLowerBetter = config.isLowerBetter || false;
        const rankingArr = baseAnoUFs.map(d => {
            let v = Number(d.valor) || 0;
            v = aplicarIPCAUFs(v, anoAlvo, isPct);
            return {
                uf: d.uf,
                valor: (isPct || config.isPerCapita) ? v : v / 1e9
            };
        });

        garantirBenchmarksRegionais(rankingArr, config);
        rankingArr.sort((a, b) => isLowerBetter ? (a.valor - b.valor) : (b.valor - a.valor));

        const descPeriodo = `${bim}º ${periodicidade === 'Quadrimestral' ? 'Quadrimestre' : 'Bimestre'} de ${anoAlvo}`;
        renderGraficoBarrasRanking(rankingArr, uf, indicador, config, descPeriodo);
        renderStorytellingModal(indicador, uf, rankingArr, config, descPeriodo, false);
    };

    // Renderiza o gráfico de linha com clique habilitado para trocar o ano do ranking
    renderGraficoLinhaModal(
        anos,
        valores,
        indicador,
        uf,
        config,
        metadadosPontos,
        function(pontoSelecionado) {
            atualizarRankingFiscalPorAno(pontoSelecionado.ano);
        }
    );

    // 2. Ranking Nacional inicial para o último exercício disponível
    atualizarRankingFiscalPorAno(anoMaisRecente);
}

// Helper para buscar e renderizar o ranking de um período específico (ano + mes opcional) no modal socioambiental
async function atualizarRankingSocioPorPeriodo(sigla, uf, nomeExibicao, config, anoAlvo, mesAlvo) {
    const basePath = window.basePath || '';
    let rankingData = [];
    let benchmarks = [];

    try {
        let url = `${basePath}/api/ufs/ranking?sigla_indicador=${encodeURIComponent(sigla)}`;
        if (anoAlvo) url += `&ano=${encodeURIComponent(anoAlvo)}`;
        if (mesAlvo && mesAlvo > 0) url += `&mes=${encodeURIComponent(mesAlvo)}`;

        const res = await window.fetchSeguro(url);
        if (res.ok) {
            const json = await res.json();
            rankingData = json.ranking || [];
            benchmarks = json.benchmarks || [];
        }
    } catch (e) {
        console.warn("[UFs] Erro ao buscar ranking por período:", e);
    }

    // Fallback no cache local caso a API não filtre por mês ou não retorne dados
    if (rankingData.length === 0) {
        Object.keys(dadosSocioAmbientaisUFs).forEach(sgUf => {
            const lista = dadosSocioAmbientaisUFs[sgUf] || [];
            const encontrado = lista.find(d => {
                if (d.sigla_indicador !== sigla || d.valor === null || isNaN(d.valor)) return false;
                const info = extrairInfoTemporalSocio(d);
                if (anoAlvo && info.ano !== Number(anoAlvo)) return false;
                if (mesAlvo && mesAlvo > 0 && info.mes !== Number(mesAlvo)) return false;
                return true;
            });
            if (encontrado) {
                rankingData.push({ sg_uf: sgUf, valor: Number(encontrado.valor) });
            }
        });
    }

    const rankingArr = rankingData.map(r => ({
        uf: r.sg_uf,
        valor: Number(r.valor) || 0
    }));

    // Adiciona referências regionais (NE e BR) se vierem do banco
    benchmarks.forEach(b => {
        rankingArr.push({
            uf: b.sg_regiao === 'NE' ? 'Nordeste (NE)' : 'Brasil (BR)',
            valor: Number(b.valor) || 0,
            isBenchmark: true
        });
    });

    // Garante NE e BR mesmo se a view regional não tiver o indicador
    garantirBenchmarksRegionais(rankingArr, config);

    // Ordenação respeitando polaridade (menor no topo se isLowerBetter)
    const isLowerBetter = config.isLowerBetter || false;
    rankingArr.sort((a, b) => isLowerBetter ? (a.valor - b.valor) : (b.valor - a.valor));

    const labelPeriodo = (mesAlvo && mesAlvo > 0)
        ? `${MESES_CURTOS_UFS[mesAlvo - 1]}/${anoAlvo}`
        : String(anoAlvo || '');

    renderGraficoBarrasRanking(rankingArr, uf, nomeExibicao, config, labelPeriodo);
    renderStorytellingModal(nomeExibicao, uf, rankingArr, config, labelPeriodo, mesAlvo > 0);
}

// Renderização do Modal para Dados Socioambientais
async function renderizarModalSocio(sigla, uf) {
    const config = obterConfigUFs(sigla);

    // 1. Série histórica completa da UF com parse temporal (ano + mês)
    const baseUF = dadosSocioAmbientaisUFs[uf] || [];
    let serieUF = baseUF
        .filter(d => d.sigla_indicador === sigla && d.valor !== null && !isNaN(d.valor))
        .map(d => ({
            raw: d,
            valor: Number(d.valor),
            tempo: extrairInfoTemporalSocio(d)
        }))
        .sort((a, b) => a.tempo.sortKey - b.tempo.sortKey);

    if (serieUF.length === 0) return;

    const isSerieMensal = serieUF.some(item => item.tempo.isMensal);

    // Se a série for mensal (ex: iatur_volume_idx, iatur_receita_idx), recorta os últimos 10 anos
    if (isSerieMensal) {
        const maisRecente = serieUF[serieUF.length - 1].tempo;
        const sortKeyCorte = (maisRecente.ano - 10) * 100 + maisRecente.mes;
        serieUF = serieUF.filter(item => item.tempo.sortKey >= sortKeyCorte);
    }

    const labelsEixoX = serieUF.map(item => item.tempo.label);
    const valores = serieUF.map(item => item.valor);
    const metadadosPontos = serieUF.map(item => item.tempo);

    const nomeExibicao = serieUF[serieUF.length - 1].raw.nm_indicador || sigla;
    const ultimoPonto = metadadosPontos[metadadosPontos.length - 1];

    // 2. Renderiza gráfico de linha com suporte a clique para atualizar o ranking
    renderGraficoLinhaModal(
        labelsEixoX,
        valores,
        nomeExibicao,
        uf,
        config,
        metadadosPontos,
        async function(pontoSelecionado) {
            await atualizarRankingSocioPorPeriodo(
                sigla,
                uf,
                nomeExibicao,
                config,
                pontoSelecionado.ano,
                pontoSelecionado.mes
            );
        }
    );

    // 3. Carrega o ranking inicial usando o período mais recente como padrão
    await atualizarRankingSocioPorPeriodo(
        sigla,
        uf,
        nomeExibicao,
        config,
        ultimoPonto.ano,
        ultimoPonto.mes
    );
}

// Helper unificado de sufixo para os eixos dos gráficos
function obterSufixoGrafico(config) {
    if (config.isPct) return '%';
    if (config.isIndice) return '';
    if (config.isPotencia) return ' kW';
    if (config.isToneladas) return ' t';
    if (config.isMoedaUnit) return config.suffix ? ` R$${config.suffix}` : ' R$';
    if (config.isAbs) return '';
    if (config.isPerCapita) return ' R$';
    return ' R$ bi';
}

// Gráfico de Linha Plurianual / Mensal (ECharts) com clique interativo para todos os indicadores
function renderGraficoLinhaModal(categorias, valores, indicador, uf, config, metadadosPontos = null, onClickPonto = null) {
    const dom = document.getElementById('modal_ufs_chart_serie');
    if (!dom) return;

    if (chartModalUFsSerie) chartModalUFsSerie.dispose();
    chartModalUFsSerie = echarts.init(dom);

    if (categorias.length === 0) {
        chartModalUFsSerie.clear();
        return;
    }

    const suf = obterSufixoGrafico(config);
    const isMensal = Array.isArray(metadadosPontos) && metadadosPontos.some(p => p.isMensal);
    const podeClicar = typeof onClickPonto === 'function' && Array.isArray(metadadosPontos);

    // Índice selecionado por padrão: o ponto mais recente
    let idxSelecionado = categorias.length - 1;

    const montarDadosSerie = (idxAtivo) => {
        return valores.map((v, idx) => {
            if (podeClicar && idx === idxAtivo) {
                return {
                    value: v,
                    symbolSize: 12,
                    itemStyle: {
                        color: '#ff5a26',
                        borderColor: '#ffffff',
                        borderWidth: 2
                    }
                };
            }
            return v;
        });
    };

    chartModalUFsSerie.setOption({
        tooltip: {
            trigger: 'axis',
            formatter: function(params) {
                const item = params[0];
                const idx = item.dataIndex;
                const tituloPeriodo = (metadadosPontos && metadadosPontos[idx])
                    ? metadadosPontos[idx].labelCompleto
                    : item.name;
                const v = Number(item.value).toLocaleString('pt-BR', {minimumFractionDigits: 1, maximumFractionDigits: 2});
                const dicaClique = podeClicar
                    ? `<br/><span style="font-size:11px;color:#64748b;"><svg class="aurora-icon" aria-hidden="true"><use href="#icon-acao-selecionar-ponteiro"></use></svg> Clique para comparar as UFs neste ${isMensal ? 'mês' : 'ano'}</span>`
                    : '';
                return `<strong>${uf} (${tituloPeriodo})</strong><br/>${indicador}: <strong>${v}${suf}</strong>${dicaClique}`;
            }
        },
        grid: { left: '3%', right: '4%', bottom: isMensal ? '14%' : '8%', top: '15%', containLabel: true },
        xAxis: {
            type: 'category',
            data: categorias,
            boundaryGap: false,
            axisLabel: {
                interval: isMensal ? 'auto' : 0,
                rotate: isMensal ? 30 : 0,
                fontSize: 11
            }
        },
        yAxis: {
            type: 'value',
            scale: isMensal,
            axisLabel: { formatter: '{value}' + suf }
        },
        series: [{
            name: indicador,
            type: 'line',
            data: montarDadosSerie(idxSelecionado),
            smooth: true,
            symbol: 'circle',
            symbolSize: isMensal ? 6 : 8,
            lineStyle: { width: 3, color: config.color },
            itemStyle: { color: config.color },
            areaStyle: {
                color: new echarts.graphic.LinearGradient(0, 0, 0, 1, [
                    { offset: 0, color: config.color + '66' },
                    { offset: 1, color: config.color + '05' }
                ])
            }
        }]
    });

    // Evento de clique em qualquer ponto (mês ou ano) para atualizar o ranking comparativo
    if (podeClicar) {
        chartModalUFsSerie.off('click');
        chartModalUFsSerie.on('click', function(params) {
            const idx = params.dataIndex;
            const ponto = metadadosPontos[idx];
            if (!ponto) return;

            idxSelecionado = idx;
            chartModalUFsSerie.setOption({
                series: [{
                    data: montarDadosSerie(idxSelecionado)
                }]
            });

            onClickPonto(ponto);
        });
    }
}

// Storytelling dinâmico abaixo dos gráficos do modal
function renderStorytellingModal(indicador, uf, rankingArr, config, periodoLabel, isMensal = false) {
    const box = document.getElementById('modal_ufs_kpi_storytelling');
    if (!box) return;

    // Filtra apenas as 27 UFs para calcular a posição exata no ranking estadual
    const apenasUFs = rankingArr.filter(d => !d.isBenchmark);
    const rankPos = apenasUFs.findIndex(d => d.uf === uf) + 1;
    const totalUfs = apenasUFs.length;
    const itemUF = apenasUFs.find(d => d.uf === uf);

    const dicaInterativa = isMensal
        ? `<div class="mt-1 text-muted small"><svg class="aurora-icon text-primary me-1" aria-hidden="true"><use href="#icon-acao-selecionar-ponteiro"></use></svg> <em>Dica: clique em qualquer mês no gráfico da série histórica para atualizar o comparativo nacional.</em></div>`
        : `<div class="mt-1 text-muted small"><svg class="aurora-icon text-primary me-1" aria-hidden="true"><use href="#icon-acao-selecionar-ponteiro"></use></svg> <em>Dica: clique em qualquer ano no gráfico da série histórica para atualizar o comparativo nacional.</em></div>`;

    if (!itemUF) {
        box.innerHTML = `
            <div>
                Dados comparativos consolidados para o indicador <strong>${indicador}</strong> em <strong>${periodoLabel}</strong>.
                ${dicaInterativa}
            </div>
        `;
        return;
    }

    const valFmt = formatarValorUFs(itemUF.valor, config);
    let textoRank = rankPos > 0 ? `ocupando a <strong>${rankPos}ª posição</strong> entre as ${totalUfs} Unidades da Federação` : '';

    box.innerHTML = `
        <div class="d-flex align-items-start gap-2">
            <svg class="aurora-icon text-primary fs-5 mt-0.5" aria-hidden="true"><use href="#icon-status-informacao"></use></svg>
            <div>
                O estado de <strong>${uf}</strong> registrou <strong>${valFmt}</strong> para o indicador <strong>${indicador}</strong> (<strong>${periodoLabel}</strong>), ${textoRank}.
                As barras em destaque (laranja) representam os parâmetros de referência do Nordeste e do Brasil.
                ${dicaInterativa}
            </div>
        </div>
    `;
}
// Gráfico de Barras Horizontais com Ranking Nacional
function renderGraficoBarrasRanking(rankingArr, ufAlvo, indicador, config, periodoLabel) {
    const dom = document.getElementById('modal_ufs_chart_ranking');
    if (!dom) return;

    if (chartModalUFsRanking) chartModalUFsRanking.dispose();
    chartModalUFsRanking = echarts.init(dom);

    if (!rankingArr || rankingArr.length === 0) {
        chartModalUFsRanking.clear();
        return;
    }

    // Inversão para que o 1º lugar do ranking fique no topo do eixo Y categórico
    const dadosReversos = [...rankingArr].reverse();
    const categorias = dadosReversos.map(d => d.uf);
    const valores = dadosReversos.map(d => {
        let isAlvo = d.uf === ufAlvo;
        let isBench = d.isBenchmark;
        let cor = isAlvo ? '#1a3c6e' : (isBench ? '#F39C12' : '#BDC3C7');
        return {
            value: d.valor,
            itemStyle: {
                color: cor,
                borderRadius: [0, 4, 4, 0]
            }
        };
    });

    const suf = obterSufixoGrafico(config);

    chartModalUFsRanking.setOption({
        title: periodoLabel ? {
            text: `Referência: ${periodoLabel}`,
            right: '4%',
            top: 0,
            textStyle: { fontSize: 11, fontWeight: 'bold', color: '#475569' }
        } : undefined,
        tooltip: {
            trigger: 'axis',
            axisPointer: { type: 'shadow' },
            formatter: function(params) {
                const item = params[0];
                const v = Number(item.value).toLocaleString('pt-BR', {minimumFractionDigits: 1, maximumFractionDigits: 2});
                const perStr = periodoLabel ? ` (${periodoLabel})` : '';
                return `<strong>${item.name}${perStr}</strong><br/>${indicador}: <strong>${v}${suf}</strong>`;
            }
        },
        grid: { left: '3%', right: '8%', bottom: '5%', top: periodoLabel ? '10%' : '5%', containLabel: true },
        xAxis: { type: 'value', axisLabel: { formatter: '{value}' + suf } },
        yAxis: { type: 'category', data: categorias, axisLabel: { fontSize: 11, fontWeight: 'bold' } },
        series: [{
            type: 'bar',
            data: valores,
            barMaxWidth: 16
        }]
    });
}

// Redimensionamento de Gráficos no ciclo de vida das abas
window.redimensionarGraficosUFs = function() {
    if (chartModalUFsSerie) chartModalUFsSerie.resize();
    if (chartModalUFsRanking) chartModalUFsRanking.resize();
};

/* ==========================================================================
   RESUMO EXECUTIVO DE BENCHMARKING DAS UFs (5 EIXOS ESTRATÉGICOS)
   ========================================================================== */
function renderizarResumoExecutivoUFs(uf, baseSocio) {
    try {
        const $container = $('#ufs_container_resumo_executivo');
        if (!$container.length) return;
        $container.empty();

        const nomeUF = NOMES_UFS_COMPLETOS[uf] || uf;

        const safeNum = (v, fallback = 0) => {
            if (v === null || v === undefined) return fallback;
            const n = parseFloat(String(v).replace(',', '.'));
            return isNaN(n) ? fallback : n;
        };

        const safeFmt = (v, dec = 1, suffix = '') => {
            const n = safeNum(v, null);
            return (n !== null) ? (n.toLocaleString('pt-BR', { minimumFractionDigits: dec, maximumFractionDigits: dec }) + suffix) : 'Sem dados';
        };

        // Helper formatador de contagem inteira
        const safeFmtInt = (v) => {
            const n = safeNum(v, null);
            return (n !== null) ? Math.round(n).toLocaleString('pt-BR') : 'Sem dados';
        };

        // Helper formatador de moeda compacta
        const formataMoedaCompacta = (v) => {
            if (v == null) return 'Sem dados';
            const num = safeNum(v, 0);
            if (num === 0) return 'R$ 0';
            const abs = Math.abs(num);
            const sinal = num < 0 ? '-' : '';
            if (abs >= 1e9) return `${sinal}R$ ${(abs / 1e9).toLocaleString('pt-BR', { minimumFractionDigits: 1, maximumFractionDigits: 2 })} Bi`;
            if (abs >= 1e6) return `${sinal}R$ ${(abs / 1e6).toLocaleString('pt-BR', { minimumFractionDigits: 1, maximumFractionDigits: 1 })} Mi`;
            if (abs >= 1e3) return `${sinal}R$ ${(abs / 1e3).toLocaleString('pt-BR', { maximumFractionDigits: 0 })} mil`;
            return `${sinal}R$ ${abs.toLocaleString('pt-BR')}`;
        };

        const socioArray = Array.isArray(baseSocio) ? baseSocio : [];

        // Eixo 1: Conhecimento e Inovação
        const ideb3 = extrairSocio(socioArray, 'ideb_3ano_total');
        const ideb5 = extrairSocio(socioArray, 'ideb_5ano_total');
        const abaEM = extrairSocio(socioArray, 'aba_em_total');

        const despEdu = (typeof extrairFiscal === 'function') ? (extrairFiscal(uf, 'Educação') || { valAtual: 0, rank: 0 }) : { valAtual: 0, rank: 0 };

        let textoEixo1 = `No desempenho educacional, registra nota no IDEB do Ensino Médio de <strong>${safeFmt(ideb3.valAtual, 1)}</strong> (${ideb3.rank > 0 ? ideb3.rank + 'º no Brasil' : 'referência estadual'}) e IDEB Anos Iniciais de <strong>${safeFmt(ideb5.valAtual, 1)}</strong> (${ideb5.rank > 0 ? ideb5.rank + 'º BR' : '-'}). A taxa de abandono escolar no Ensino Médio situa-se em <strong>${safeFmt(abaEM.valAtual, 1, '%')}</strong> e despesa orçamentária executada em Educação em <strong>${formataMoedaCompacta(despEdu.valAtual)}</strong> (${despEdu.rank > 0 ? despEdu.rank + 'º em alocação' : '-'}).`;

        // =====================================================================
        // Eixo 2: Segurança e Cidadania (Estatísticas Criminais + Orçamento)
        // =====================================================================
        const txMviItem = (typeof extrairSocio === 'function') ? (extrairSocio(socioArray, 'tx_mvi') || {}) : {};
        const mviItem = (typeof extrairSocio === 'function') ? (extrairSocio(socioArray, 'mvi') || {}) : {};
        const txCvpItem = (typeof extrairSocio === 'function') ? (extrairSocio(socioArray, 'tx_cvp') || {}) : {};
        const txCelItem = (typeof extrairSocio === 'function') ? (extrairSocio(socioArray, 'tx_rfcelular') || {}) : {};
        const femItem = (typeof extrairSocio === 'function') ? (extrairSocio(socioArray, 'tx_feminicidio') || {}) : {};
        const popCarcItem = (typeof extrairSocio === 'function') ? (extrairSocio(socioArray, 'pop_carceraria') || {}) : {};

        const despSeg = (typeof extrairFiscal === 'function') ? (extrairFiscal(uf, 'Segurança Pública') || { valAtual: 0, rank: 0, varPct: 0, exercicio: '-' }) : { valAtual: 0, rank: 0, varPct: 0, exercicio: '-' };
        const despCid = (typeof extrairFiscal === 'function') ? (extrairFiscal(uf, 'Direitos da Cidadania') || { valAtual: 0, rank: 0 }) : { valAtual: 0, rank: 0 };

        let textoEixo2 = `No panorama da segurança pública, a UF aponta Taxa de Mortes Violentas Intencionais (MVI) de <strong>${safeFmt(txMviItem.valAtual, 1)}</strong> por 100 mil hab. (${txMviItem.rank > 0 ? txMviItem.rank + 'ª maior taxa do país' : (safeFmtInt(mviItem.valAtual) + ' vítimas')} em ${txMviItem.ano || '-'}), taxa de crimes patrimoniais (CVP) em <strong>${safeFmt(txCvpItem.valAtual, 1)}</strong> e furto/roubo de celulares em <strong>${safeFmt(txCelItem.valAtual, 1)}</strong>. A população carcerária é de <strong>${safeFmtInt(popCarcItem.valAtual)}</strong> pessoas privadas de liberdade. Para enfrentamento, alocou <strong>${formataMoedaCompacta(despSeg.valAtual)}</strong> na função Segurança Pública (${despSeg.rank > 0 ? despSeg.rank + 'º maior orçamento' : 'orçamento executado'}) e <strong>${formataMoedaCompacta(despCid.valAtual)}</strong> em Cidadania.`;

        // Eixo 3: Saúde e Qualidade de Vida
        const despSaude = (typeof extrairFiscal === 'function') ? (extrairFiscal(uf, 'Saúde') || { valAtual: 0, rank: 0 }) : { valAtual: 0, rank: 0 };
        const despHab = (typeof extrairFiscal === 'function') ? (extrairFiscal(uf, 'Habitação') || { valAtual: 0, rank: 0 }) : { valAtual: 0, rank: 0 };
        const despUrb = (typeof extrairFiscal === 'function') ? (extrairFiscal(uf, 'Urbanismo') || { valAtual: 0, rank: 0 }) : { valAtual: 0, rank: 0 };
        
        const agua = extrairSocio(socioArray, 'abastecimento_pop_agua_pct');

        let textoEixo3 = `O setor de saúde pública e qualidade de vida conta com execução orçamentária de <strong>${formataMoedaCompacta(despSaude.valAtual)}</strong> (${despSaude.rank > 0 ? despSaude.rank + 'º no Brasil' : '-'}), com foco no custeio e investimentos da rede assistencial do SUS. Na infraestrutura de bem-estar urbano, foram alocados <strong>${formataMoedaCompacta(despUrb.valAtual)}</strong> em urbanismo e <strong>${formataMoedaCompacta(despHab.valAtual)}</strong> em habitação social, com atendimento de água em <strong>${safeFmt(agua.valAtual, 1, '%')}</strong>.`;

        // Eixo 4: Desenvolvimento Sustentável
        const pibpc = extrairSocio(socioArray, 'pib_per_capita');
        const desemp = extrairSocio(socioArray, 'taxa_desocupacao_media');

        const despAmb = (typeof extrairFiscal === 'function') ? (extrairFiscal(uf, 'Gestão Ambiental') || { valAtual: 0, rank: 0 }) : { valAtual: 0, rank: 0 };
        const despAgro = (typeof extrairFiscal === 'function') ? (extrairFiscal(uf, 'Agricultura') || { valAtual: 0, rank: 0 }) : { valAtual: 0, rank: 0 };

        let textoEixo4 = `A dinâmica econômica e ambiental da UF apresenta PIB per capita de <strong>${pibpc.valAtual != null ? 'R$ ' + Number(pibpc.valAtual).toLocaleString('pt-BR', { maximumFractionDigits: 0 }) : '-'}</strong> (${pibpc.rank > 0 ? pibpc.rank + 'º no ranking nacional' : '-'}), com taxa de desocupação do trabalho em <strong>${safeFmt(desemp.valAtual, 1, '%')}</strong> (${desemp.rank > 0 ? desemp.rank + 'º BR' : '-'}). Na sustentabilidade produtiva e ambiental, executou <strong>${formataMoedaCompacta(despAgro.valAtual)}</strong> na agricultura e <strong>${formataMoedaCompacta(despAmb.valAtual)}</strong> em gestão e proteção ambiental.`;

        // Eixo 5: Gestão, Transparência & Fiscal
        const rcl = (typeof extrairFiscal === 'function') ? (extrairFiscal(uf, 'Receita Corrente Líquida') || { valAtual: 0, rank: 0 }) : { valAtual: 0, rank: 0 };
        const dtpVal = extrairFiscal(uf, 'DTP/RCL');
        const capital = extrairFiscal(uf, 'Despesas de Capital - Emp.');
        const invest = extrairFiscal(uf, 'Investimentos - Liq.');
        const capagNota = socioArray.filter(d => d.sigla_indicador === 'capag' && /^[A-D][+-]?$/i.test(d.valor))
            .sort((a, b) => extrairInfoTemporalSocio(b).sortKey - extrairInfoTemporalSocio(a).sortKey)[0]?.valor || 'Sem dados';

        const renderInfoCardUF = (num, titulo, icone, iconeCorClass, secaoId, valorAncora, subAncora, linhas, sinteseCompleta) => {
            const rowsHtml = linhas.map(([lbl, val]) => `
                <div class="d-flex justify-content-between align-items-center py-1.5 border-b border-slate-100 text-xs">
                    <span class="text-slate-600">${lbl}</span>
                    <strong class="text-slate-900 font-bold text-end">${val}</strong>
                </div>`).join('');
            const detalheHtml = sinteseCompleta ? `
                <details class="mt-3 pt-2.5 border-t border-slate-100 rd-card-details" onclick="event.stopPropagation()">
                    <summary class="text-xs font-bold text-[#c2410c] cursor-pointer select-none list-none d-flex align-items-center justify-content-between">
                        <span>Ver diagnóstico completo</span>
                        <svg class="aurora-icon text-xs" aria-hidden="true"><use href="#icon-acao-expandir-dropdown"></use></svg>
                    </summary>
                    <div class="mt-2.5 text-xs text-slate-600 leading-relaxed text-start">${sinteseCompleta}</div>
                </details>` : '';
            return `
                <div class="aurora-info-card">
                    <div>
                        <button type="button" class="w-100 text-start d-flex align-items-center justify-content-between mb-3 cursor-pointer" onclick="window.scrollToSection('${secaoId}')" title="Ir para os indicadores de ${titulo}">
                            <span class="text-xs font-black text-slate-500 hover:text-[#c2410c] transition-colors">${num}. ${titulo}</span>
                            <span class="w-8 h-8 rounded-xl ${iconeCorClass} flex items-center justify-center text-xs">
                                ${window.auroraIcon(icone)}
                            </span>
                        </button>
                        <div class="mb-3 pb-3 border-b border-slate-100">
                            <div class="text-2xl font-black text-slate-900 tracking-tight leading-none">${valorAncora}</div>
                            <div class="text-xs font-semibold text-slate-500 mt-1">${subAncora}</div>
                        </div>
                        <div class="mb-1">${rowsHtml}</div>
                    </div>
                    ${detalheHtml}
                </div>`;
        };

        const destaque = (label, item, valor) => `
            <div><div class="text-xs font-semibold text-slate-600">${label}</div>
                <strong class="text-lg text-slate-900">${valor}</strong>
                <small class="d-block text-slate-600">${periodoUFs(item)}${item.rank ? ` (${item.rank}º BR)` : ''}</small>
            </div>`;
        const fiscalPessoal = dtpVal.valAtual == null
            ? 'Sem dados sobre o comprometimento da receita com pessoal.'
            : `No ${periodoUFs(dtpVal)}, a despesa com pessoal em ${nomeUF} correspondeu a <strong>${safeFmt(dtpVal.valAtual, 1, '%')}</strong> da receita corrente líquida (RCL).`;
        const fiscalCapital = capital.valAtual == null ? ''
            : `As despesas de capital empenhadas somaram <strong>${formataMoedaCompacta(capital.valAtual)}</strong> no ${periodoUFs(capital)}.`;
        const htmlResumo = `
            <div class="ufs-resumo grid grid-cols-1 lg:grid-cols-12 gap-4 mb-4">
                <div class="lg:col-span-7 aurora-bento-narrative d-flex flex-column justify-content-center">
                    <h3 class="text-lg font-bold mb-2">Síntese executiva</h3>
                    <p class="text-base text-slate-700 leading-relaxed mb-0">
                        ${fiscalPessoal} ${fiscalCapital}
                    </p>
                </div>
                <div class="lg:col-span-5 aurora-bento-highlights grid grid-cols-2 gap-3">
                    ${destaque('IDEB do ensino médio', ideb3, safeFmt(ideb3.valAtual))}
                    ${destaque('MVI por 100 mil hab.', txMviItem, safeFmt(txMviItem.valAtual))}
                    ${destaque('Desocupação', desemp, safeFmt(desemp.valAtual, 1, '%'))}
                    ${destaque('RCL', rcl, formataMoedaCompacta(rcl.valAtual))}
                </div>
            </div>

           <div class="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-5">
                ${renderInfoCardUF(
                    '01', 'Conhecimento', 'icon-dim-conhecimento-inovacao', 'bg-amber-50 text-amber-600', 'sec_ufs_conhecimento',
                    safeFmt(ideb3.valAtual, 1),
                    `IDEB Ensino Médio (${ideb3.rank > 0 ? ideb3.rank + 'º no Brasil' : 'Referência'})`,
                    [
                        ['IDEB Anos Iniciais (5º)', `${safeFmt(ideb5.valAtual, 1)}${ideb5.rank > 0 ? ' (' + ideb5.rank + 'º BR)' : ''}`],
                        ['Abandono Escolar EM', safeFmt(abaEM.valAtual, 1, '%')],
                        ['Despesa Educação', formataMoedaCompacta(despEdu.valAtual)]
                    ],
                    textoEixo1
                )}
                ${renderInfoCardUF(
                    '02', 'Segurança', 'icon-dim-seguranca', 'bg-rose-50 text-rose-600', 'sec_ufs_seguranca',
                    safeFmt(txMviItem.valAtual, 1),
                    `Taxa MVI / 100k hab. (${txMviItem.rank > 0 ? txMviItem.rank + 'º BR' : txMviItem.ano})`,
                    [
                        ['Crimes Patrimoniais (CVP)', `${safeFmt(txCvpItem.valAtual, 1)}${txCvpItem.rank > 0 ? ' (' + txCvpItem.rank + 'º BR)' : ''}`],
                        ['Furto/Roubo Celulares', safeFmt(txCelItem.valAtual, 1)],
                        ['População Carcerária', safeFmtInt(popCarcItem.valAtual)],
                        ['Despesa Segurança', formataMoedaCompacta(despSeg.valAtual)]
                    ],
                    textoEixo2
                )}
                ${renderInfoCardUF(
                    '03', 'Saúde & Vida', 'icon-dim-saude', 'bg-blue-50 text-blue-600', 'sec_ufs_saude',
                    formataMoedaCompacta(despSaude.valAtual),
                    `Despesa Saúde (${despSaude.rank > 0 ? despSaude.rank + 'º no Brasil' : '-'})`,
                    [
                        ['Despesa Urbanismo', formataMoedaCompacta(despUrb.valAtual)],
                        ['Despesa Habitação', formataMoedaCompacta(despHab.valAtual)],
                        ['Atendimento com água', safeFmt(agua.valAtual, 1, '%')]
                    ],
                    textoEixo3
                )}
                ${renderInfoCardUF(
                    '04', 'Sustentabilidade', 'icon-dim-sustentabilidade-meio-ambiente', 'bg-emerald-50 text-emerald-600', 'sec_ufs_sustentabilidade',
                    pibpc.valAtual != null ? 'R$ ' + Number(pibpc.valAtual).toLocaleString('pt-BR', { maximumFractionDigits: 0 }) : '-',
                    `PIB per Capita (${pibpc.rank > 0 ? pibpc.rank + 'º no Brasil' : '-'})`,
                    [
                        ['Taxa de Desocupação', `${safeFmt(desemp.valAtual, 1, '%')}${desemp.rank > 0 ? ' (' + desemp.rank + 'º BR)' : ''}`],
                        ['Despesa Agricultura', formataMoedaCompacta(despAgro.valAtual)],
                        ['Despesa Ambiental', formataMoedaCompacta(despAmb.valAtual)]
                    ],
                    textoEixo4
                )}
                ${renderInfoCardUF(
                    '05', 'Gestão Fiscal', 'icon-dim-fiscal-gestao', 'bg-purple-50 text-purple-600', 'sec_ufs_gestao',
                    formataMoedaCompacta(rcl.valAtual),
                    `Receita corrente líquida (${periodoUFs(rcl)})`,
                    [
                        ['DTP (% da RCL)', safeFmt(dtpVal.valAtual, 1, '%')],
                        ['CAPAG', capagNota],
                        ['Investimentos liquidados', formataMoedaCompacta(invest.valAtual)]
                    ],
                    `A receita corrente líquida (RCL) é a base de cálculo do comprometimento com pessoal. ${fiscalPessoal} ${fiscalCapital}`
                )}
            </div>
        `;

        $container.html(htmlResumo);
    } catch (eResumo) {
        console.error("[UFs] Erro ao renderizar resumo executivo UFs:", eResumo);
    }
}

window.scrollToSection = function(sectionId) {
    const el = document.getElementById(sectionId);
    const contentArea = document.querySelector('.aurora-content-area');
    if (!el) return;
    if (contentArea) {
        const elRect = el.getBoundingClientRect();
        const parentRect = contentArea.getBoundingClientRect();
        contentArea.scrollTo({ top: Math.max(0, contentArea.scrollTop + (elRect.top - parentRect.top) - 64), behavior: window.matchMedia('(prefers-reduced-motion: reduce)').matches ? 'instant' : 'smooth' });
    } else {
        el.scrollIntoView({ behavior: window.matchMedia('(prefers-reduced-motion: reduce)').matches ? 'instant' : 'smooth', block: 'start' });
    }
};

window.inicializarScrollspyUFs = function() {
    const contentArea = document.querySelector('.aurora-content-area');
    const nav = document.getElementById('ufs_scrollspy_nav');
    if (!contentArea || !nav || nav.dataset.spyBound) return;
    nav.dataset.spyBound = '1';

    const ids = [
        'sec_ufs_resumo_executivo',
        'sec_ufs_conhecimento',
        'sec_ufs_seguranca',
        'sec_ufs_saude',
        'sec_ufs_sustentabilidade',
        'sec_ufs_gestao'
    ];
    contentArea.addEventListener('scroll', () => {
        const aba = document.getElementById('aba_ufs');
        if (!aba || !aba.classList.contains('active')) return;
        const parentTop = contentArea.getBoundingClientRect().top;
        let ativo = ids[0];
        for (let i = 0; i < ids.length; i++) {
            const el = document.getElementById(ids[i]);
            if (el && el.getBoundingClientRect().top - parentTop <= 140) {
                ativo = ids[i];
            }
        }
        nav.querySelectorAll('.ufs-spy-btn').forEach(btn => {
            const isAtivo = btn.getAttribute('data-ufs-spy') === ativo;
            btn.classList.toggle('ufs-spy-active', isAtivo);
            if (isAtivo) btn.setAttribute('aria-current', 'location');
            else btn.removeAttribute('aria-current');
            btn.classList.toggle('border-transparent', !isAtivo);
            btn.classList.toggle('text-slate-600', !isAtivo);
        });
    }, { passive: true });
};

if (document.readyState === 'loading') {
    document.addEventListener('DOMContentLoaded', window.inicializarScrollspyUFs);
} else {
    window.inicializarScrollspyUFs();
}

// =========================================================================
// CONTROLE DE ROLAGEM: SUBIR AO TOPO (UFs)
// =========================================================================

window.subirAoTopoUFs = function() {
    // Rola a janela principal
    window.scrollTo({ top: 0, behavior: window.matchMedia('(prefers-reduced-motion: reduce)').matches ? 'instant' : 'smooth' });
    
    // Caso a rolagem esteja acontecendo dentro de um container com scroll próprio:
    const mainContainer = document.querySelector('main') || document.querySelector('.content-wrapper') || document.getElementById('aba_ufs');
    if (mainContainer) {
        mainContainer.scrollTo({ top: 0, behavior: window.matchMedia('(prefers-reduced-motion: reduce)').matches ? 'instant' : 'smooth' });
    }
    document.documentElement.scrollTo({ top: 0, behavior: window.matchMedia('(prefers-reduced-motion: reduce)').matches ? 'instant' : 'smooth' });
    document.body.scrollTo({ top: 0, behavior: window.matchMedia('(prefers-reduced-motion: reduce)').matches ? 'instant' : 'smooth' });
};

// =========================================================================
// RENDERIZADOR HIERÁRQUICO AUTOMÁTICO DE KPIS (POR SUBDIMENSÃO)
// =========================================================================

const ICONES_SUBDIMENSOES = {
    "Policiamento Ostensivo e Criminalidade Letal": "icon-dim-seguranca text-rose-600",
    "Policiamento Ostensivo e Crimes Patrimoniais": "icon-dim-seguranca-ocorrencia text-amber-600",
    "Prevenção Social e Proteção às Mulheres": "icon-dim-seguranca-feminicidio text-purple-600",
    "Custódia, Sistema Prisional e Ressocialização": "icon-dim-seguranca-carceraria text-slate-600",
    "Alocação Orçamentária e Gestão da Justiça": "icon-dim-fiscal-despesas text-emerald-600",
    
    // Conhecimento e Inovação
    "Educação Básica": "icon-dim-educacao text-blue-600",
    "Fluxo Escolar": "icon-dim-educacao-fluxo text-amber-600",
    "Educação Infantil": "icon-dim-educacao-infantil text-teal-600",
    "Despesas Públicas": "icon-dim-fiscal-recibo text-indigo-600",
    "Gestão e Equilíbrio Fiscal": "icon-dim-fiscal-gestao text-purple-600",

    // Sustentabilidade & Economia
    "Atividade Econômica e Produtividade": "icon-dim-economia-pib text-blue-600",
    "Atividade Econômica, Logística e Agro": "icon-dim-economia-pib text-blue-600",
    "Mercado de Trabalho e Dinâmica Demográfica": "icon-acao-configurar text-emerald-600",
    "Mercado de Trabalho e Demografia": "icon-acao-configurar text-emerald-600",
    "Habitação e Desenvolvimento Urbano": "icon-nav-municipios text-amber-600",
    "Meio Ambiente e Unidades de Conservação": "icon-dim-sustentabilidade-meio-ambiente text-green-600",
    "Unidades de Conservação e Áreas Protegidas": "icon-dim-sustentabilidade-meio-ambiente text-green-600",
    "Alocação Orçamentária e Infraestrutura Sustentável": "icon-dim-fiscal-despesas text-teal-600",
    "Alocação Orçamentária e Infraestrutura": "icon-dim-fiscal-despesas text-teal-600",
    "Transição Energética e Renováveis": "icon-dim-energia-renovavel text-amber-500",
    "Saneamento e Esgotamento Sanitário": "icon-dim-saneamento-esgoto text-cyan-600",
    "Abastecimento de Água e Eficiência Hídrica": "icon-dim-saneamento-agua text-blue-500",
    "Logística e Agropecuária": "icon-dim-economia-comex text-indigo-600"
};

function renderizarGridComSubdimensoes(containerId, itensConfigurados) {
    const elContainer = document.getElementById(containerId);
    if (!elContainer) return;

    // 1. Agrupa os itens por subdimensão mantendo a ordem de aparição
    const grupos = {};
    itensConfigurados.forEach(item => {
        const meta = buscarMetadadoUFs(item.siglaOrKey) || {};
        const sub = meta.subdimensao || item.subdimensaoFallback || "Outros Indicadores";
        if (!grupos[sub]) grupos[sub] = [];
        grupos[sub].push(item);
    });

    const nomesGrupos = Object.keys(grupos);
    let html = '';

    // 2. Cria barra de navegação rápida (Sub-pills) se houver mais de 1 subdimensão
    if (nomesGrupos.length > 1) {
        html += `
            <div class="col-12 mb-3 d-print-none">
                <div class="d-flex align-items-center gap-1.5 flex-wrap p-2 bg-slate-100 rounded-2xl border border-slate-200">
                    <span class="text-xs font-black text-slate-500 px-2 me-1">
                        <svg class="aurora-icon ufs-accent me-1" aria-hidden="true"><use href="#icon-acao-filtrar"></use></svg> Subeixos
                    </span>
        `;
        nomesGrupos.forEach((subNome, idx) => {
            const subId = `${containerId}_sub_${idx}`;
            const icone = ICONES_SUBDIMENSOES[subNome] || "icon-nav-mapas text-slate-500";
            html += `
                <button type="button" 
                        class="btn btn-sm btn-white bg-white border border-slate-200 rounded-pill text-xs fw-bold text-slate-700 shadow-2xs d-flex align-items-center gap-1.5 px-3 py-1 hover:border-slate-400"
                        onclick="document.getElementById('${subId}').scrollIntoView({ behavior: window.matchMedia('(prefers-reduced-motion: reduce)').matches ? 'instant' : 'smooth', block: 'center' })">
                    ${window.auroraIcon(icone, '', 'font-size: 0.75rem;')}
                    ${subNome}
                    <span class="badge bg-slate-100 text-slate-600 rounded-pill ms-1" style="font-size: 0.65rem;">${grupos[subNome].length}</span>
                </button>
            `;
        });
        html += `
                </div>
            </div>
        `;
    }

    // 3. Renderiza cada bloco com seu divisor estilizado e os cards
    nomesGrupos.forEach((subNome, idx) => {
        const subId = `${containerId}_sub_${idx}`;
        const icone = ICONES_SUBDIMENSOES[subNome] || "icon-nav-mapas text-slate-500";
        const cards = grupos[subNome];

        html += `
            <div id="${subId}" class="col-12 mt-3 mb-2" style="scroll-margin-top: 100px;">
                <div class="d-flex align-items-center justify-content-between border-b-2 border-slate-200 pb-2 mb-3">
                    <div class="d-flex align-items-center gap-2">
                        <div class="rounded-lg bg-slate-100 p-2 border border-slate-200 d-flex align-items-center justify-content-center" style="width: 32px; height: 32px;">
                            ${window.auroraIcon(icone)}
                        </div>
                        <h6 class="text-sm font-black text-slate-800 mb-0">${subNome}</h6>
                    </div>
                    <span class="badge bg-slate-100 text-slate-600 border border-slate-200 rounded-pill text-xs px-2.5 py-1 font-bold">
                        ${cards.length} ${cards.length === 1 ? 'indicador' : 'indicadores'}
                    </span>
                </div>
            </div>
        `;

        // Insere o HTML dos cards pertencentes a esse subgrupo
        cards.forEach(c => {
            html += c.cardHtml;
        });
    });

    elContainer.innerHTML = html;
}

// =========================================================================
// SUBABA COMPARATIVO ESTADUAL (ATÉ 10 UFs COM PE FIXO + EVOLUÇÃO & RANKING)
// =========================================================================
window.subabaUFsAtiva = 'painel';
window.ufsCompSelecionadas = ['PE', 'BA', 'CE', 'SP'];
window.ufsCompIndicadorAtivo = 'ideb_3ano_total';
window.ufsCompAnoRankAtivo = null;
window.ufsCompMesRankAtivo = 0;

const UFS_COMP_MAX = 10;
const UFS_COMP_COR_PE = '#ff5a26';
const UFS_COMP_CORES_EXTRAS = [
    '#0d9488', // Teal
    '#4f46e5', // Indigo
    '#7c3aed', // Purple
    '#0284c7', // Sky
    '#059669', // Emerald
    '#d97706', // Amber
    '#e11d48', // Rose
    '#0891b2', // Cyan
    '#475569'  // Slate
];

const UFS_COMP_REGIOES = [
    { nome: 'Nordeste', ufs: ['PE', 'AL', 'BA', 'CE', 'MA', 'PB', 'PI', 'RN', 'SE'] },
    { nome: 'Sudeste', ufs: ['ES', 'MG', 'RJ', 'SP'] },
    { nome: 'Sul', ufs: ['PR', 'RS', 'SC'] },
    { nome: 'Centro-Oeste', ufs: ['DF', 'GO', 'MS', 'MT'] },
    { nome: 'Norte', ufs: ['AC', 'AM', 'AP', 'PA', 'RO', 'RR', 'TO'] }
];

const UFS_COMP_METRICAS = [
    { eixo: '1. Conhecimento e Inovação', tipo: 'socio', key: 'ideb_5ano_total', label: 'IDEB — Anos Iniciais (5º)', menorMelhor: false },
    { eixo: '1. Conhecimento e Inovação', tipo: 'socio', key: 'ideb_9ano_total', label: 'IDEB — Anos Finais (9º)', menorMelhor: false },
    { eixo: '1. Conhecimento e Inovação', tipo: 'socio', key: 'ideb_3ano_total', label: 'IDEB — Ensino Médio', menorMelhor: false },
    { eixo: '1. Conhecimento e Inovação', tipo: 'socio', key: 'aba_em_total', label: 'Abandono Escolar EM (%)', menorMelhor: true },
    { eixo: '1. Conhecimento e Inovação', tipo: 'fiscal', key: 'Educação', label: 'Despesa com Educação', menorMelhor: false },
    { eixo: '2. Segurança e Cidadania', tipo: 'socio', key: 'tx_mvi', label: 'Taxa de Mortes Violentas (MVI)', menorMelhor: true },
    { eixo: '2. Segurança e Cidadania', tipo: 'socio', key: 'tx_cvp', label: 'Taxa de Crimes Patrimoniais (CVP)', menorMelhor: true },
    { eixo: '2. Segurança e Cidadania', tipo: 'fiscal', key: 'Segurança Pública', label: 'Despesa com Segurança Pública', menorMelhor: false },
    { eixo: '3. Saúde e Qualidade de Vida', tipo: 'fiscal', key: 'Saúde', label: 'Despesa com Saúde', menorMelhor: false },
    { eixo: '3. Saúde e Qualidade de Vida', tipo: 'socio', key: 'abastecimento_pop_agua_pct', label: 'Atendimento com Água (%)', menorMelhor: false },
    { eixo: '3. Saúde e Qualidade de Vida', tipo: 'socio', key: 'abastecimento_pop_esgoto_pct', label: 'Atendimento com Esgoto (%)', menorMelhor: false },
    { eixo: '4. Desenvolvimento Sustentável', tipo: 'socio', key: 'pib_total_reais', label: 'PIB Total', menorMelhor: false },
    { eixo: '4. Desenvolvimento Sustentável', tipo: 'socio', key: 'pib_per_capita', label: 'PIB per Capita', menorMelhor: false },
    { eixo: '4. Desenvolvimento Sustentável', tipo: 'socio', key: 'taxa_desocupacao_media', label: 'Taxa de Desocupação (%)', menorMelhor: true },
    { eixo: '5. Gestão Fiscal', tipo: 'fiscal', key: 'Receita Corrente Líquida', label: 'Receita Corrente Líquida (RCL)', menorMelhor: false },
    { eixo: '5. Gestão Fiscal', tipo: 'fiscal', key: 'Investimentos - Liq.', label: 'Investimentos Liquidados', menorMelhor: false },
    { eixo: '5. Gestão Fiscal', tipo: 'fiscal', key: 'DTP/RCL', label: 'Despesa com Pessoal (% RCL)', menorMelhor: true },
    { eixo: '5. Gestão Fiscal', tipo: 'fiscal', key: 'Resultado Primário', label: 'Resultado Primário', menorMelhor: false }
];

let ultimoRanking27Comp = [];

function obterMapaCoresUFsComp(ufsSel) {
    const mapa = { PE: UFS_COMP_COR_PE };
    let idx = 0;
    ufsSel.forEach(uf => {
        if (uf === 'PE') return;
        mapa[uf] = UFS_COMP_CORES_EXTRAS[idx % UFS_COMP_CORES_EXTRAS.length];
        idx++;
    });
    return mapa;
}

window.popularSelectIndicadorComparativoUFs = function () {
    const sel = document.getElementById('ufs_comp_sel_indicador');
    if (!sel || sel.options.length > 0) return;
    const porEixo = {};
    UFS_COMP_METRICAS.forEach(m => {
        if (!porEixo[m.eixo]) porEixo[m.eixo] = [];
        porEixo[m.eixo].push(m);
    });
    sel.innerHTML = Object.entries(porEixo).map(([eixo, itens]) =>
        `<optgroup label="${eixo}">${itens.map(m => `<option value="${m.key}">${m.label}</option>`).join('')}</optgroup>`
    ).join('');
    sel.value = window.ufsCompIndicadorAtivo;
};

window.renderizarChipsComparativoUFs = function () {
    const grid = document.getElementById('ufs_comp_chip_grid');
    if (!grid) return;
    const sel = window.ufsCompSelecionadas.includes('PE')
        ? window.ufsCompSelecionadas
        : ['PE', ...window.ufsCompSelecionadas];
    const corPorUF = obterMapaCoresUFsComp(sel);

    grid.innerHTML = UFS_COMP_REGIOES.map(reg => `
        <div class="ufs-chip-row">
            <span class="ufs-chip-regiao">${reg.nome}</span>
            <div class="ufs-chip-list">
                ${reg.ufs.map(uf => {
                    const isPE = uf === 'PE';
                    const isAtivo = sel.includes(uf);
                    const cor = corPorUF[uf] || '';
                    const style = (!isPE && isAtivo) ? `style="background-color:${cor};border-color:${cor};"` : '';
                    const title = isPE ? 'Pernambuco (referência fixa)' : `${NOMES_UFS_COMPLETOS[uf]} (${uf})`;
                    return `<button type="button" class="ufs-chip ${isPE ? 'ufs-chip-pe' : (isAtivo ? 'active' : '')}" aria-pressed="${isAtivo}" ${isPE ? 'aria-disabled="true"' : ''} ${style} title="${title}" onclick="window.ufsCompAlternarUF('${uf}')">${uf}${isPE ? ' ★' : ''}</button>`;
                }).join('')}
            </div>
        </div>
    `).join('');

    const resumoEl = document.getElementById('ufs_comp_resumo_sel');
    if (resumoEl) {
        const outros = sel.filter(u => u !== 'PE');
        resumoEl.innerHTML = outros.length
            ? `Comparando <strong>Pernambuco</strong> com <strong>${outros.length} ${outros.length === 1 ? 'estado' : 'estados'}</strong> (${sel.join(', ')})`
            : `<strong>Pernambuco</strong> selecionado. Clique em outros estados acima para comparar.`;
    }
};

window.ufsCompAlternarUF = function (uf) {
    if (!uf || uf === 'PE') return;
    const lista = [...window.ufsCompSelecionadas];
    const idx = lista.indexOf(uf);
    const aviso = document.getElementById('ufs_comp_limite_aviso');
    if (idx >= 0) {
        lista.splice(idx, 1);
        if (aviso) {
            aviso.textContent = `Máx. ${UFS_COMP_MAX} UFs simultâneas`;
            aviso.classList.remove('text-danger');
        }
    } else {
        if (lista.length >= UFS_COMP_MAX) {
            if (aviso) {
                aviso.textContent = `Limite atingido: máx. ${UFS_COMP_MAX} UFs simultâneas`;
                aviso.classList.add('text-danger');
            }
            return;
        }
        lista.push(uf);
        if (aviso) {
            aviso.textContent = `Máx. ${UFS_COMP_MAX} UFs simultâneas`;
            aviso.classList.remove('text-danger');
        }
    }
    window.ufsCompSelecionadas = lista.includes('PE') ? lista : ['PE', ...lista];
    window.renderizarChipsComparativoUFs();
    window.atualizarComparacaoUFs();
};

window.ufsCompAplicarPreset = function (preset) {
    const aviso = document.getElementById('ufs_comp_limite_aviso');
    if (aviso) {
        aviso.textContent = `Máx. ${UFS_COMP_MAX} UFs simultâneas`;
        aviso.classList.remove('text-danger');
    }
    let nova = ['PE'];
    if (preset === 'nordeste') {
        nova = ['PE', 'AL', 'BA', 'CE', 'MA', 'PB', 'PI', 'RN', 'SE'];
    } else if (preset === 'vizinhos') {
        nova = ['PE', 'AL', 'BA', 'CE', 'PB', 'PI'];
    } else if (preset === 'sudeste') {
        nova = ['PE', 'ES', 'MG', 'RJ', 'SP'];
    } else if (preset === 'top5') {
        const top = ultimoRanking27Comp
            .map(r => r.uf)
            .filter(u => u && u.length === 2 && u !== 'PE')
            .slice(0, 5);
        nova = top.length ? ['PE', ...top] : ['PE', 'SP', 'PR', 'GO', 'SC', 'MG'];
    } else if (preset === 'limpar') {
        nova = ['PE'];
    }
    window.ufsCompSelecionadas = nova.slice(0, UFS_COMP_MAX);
    window.renderizarChipsComparativoUFs();
    window.atualizarComparacaoUFs();
};

window.ufsCompTrocarIndicador = function (key) {
    if (!key) return;
    window.ufsCompIndicadorAtivo = key;
    window.ufsCompAnoRankAtivo = null;
    window.ufsCompMesRankAtivo = 0;
    const ufsSel = window.ufsCompSelecionadas.length ? window.ufsCompSelecionadas : ['PE'];
    renderizarEvolucaoERankingCompUFs(ufsSel, obterMapaCoresUFsComp(ufsSel));
};

async function renderizarEvolucaoERankingCompUFs(ufsSel, corPorUF) {
    const metrica = UFS_COMP_METRICAS.find(m => m.key === window.ufsCompIndicadorAtivo) || UFS_COMP_METRICAS[2];
    const config = obterConfigUFs(metrica.key);
    const meta = buscarMetadadoUFs(metrica.key) || {};
    const suf = obterSufixoGrafico(config);

    const domEvo = document.getElementById('ufs_comp_chart_evolucao');
    const domRank = document.getElementById('ufs_comp_chart_ranking27');
    if (!domEvo || !domRank || !window.echarts) return;

    const evoTitulo = document.getElementById('ufs_comp_evo_titulo');
    const evoSub = document.getElementById('ufs_comp_evo_subtitulo');
    const rankTitulo = document.getElementById('ufs_comp_rank_titulo');
    const rankSub = document.getElementById('ufs_comp_rank_subtitulo');
    const fonteEl = document.getElementById('ufs_comp_evo_fonte');
    if (evoTitulo) evoTitulo.textContent = `Evolução Histórica — ${metrica.label}`;
    if (fonteEl) fonteEl.innerHTML = `<strong>Fonte dos dados:</strong> ${meta.fonte || 'Bases oficiais federativas'}`;

    const chartEvo = echarts.getInstanceByDom(domEvo) || echarts.init(domEvo);
    const chartRank = echarts.getInstanceByDom(domRank) || echarts.init(domRank);

    // 1. Montar séries temporais (PE + selecionadas + BR + NE)
    const seriesPorUF = {};
    let pontosMap = new Map();
    const isFiscal = metrica.tipo === 'fiscal';
    const divisorFiscal = (!isFiscal || config.isPct || config.isPerCapita || config.isIndice) ? 1 : 1e9;

    const fmtValChart = (v) => {
        if (v == null || !Number.isFinite(Number(v))) return 'Sem dados';
        const num = Number(v);
        if (isFiscal && divisorFiscal === 1e9) {
            return `R$ ${num.toLocaleString('pt-BR', { minimumFractionDigits: 2, maximumFractionDigits: 2 })} bi`;
        }
        return `${num.toLocaleString('pt-BR', { minimumFractionDigits: config.isAbs ? 0 : 1, maximumFractionDigits: 2 })}${suf}`;
    };

    if (!isFiscal) {
        ufsSel.forEach(uf => {
            const rows = (dadosSocioAmbientaisUFs[uf] || [])
                .filter(d => d.sigla_indicador === metrica.key && d.valor != null && !isNaN(d.valor))
                .map(d => ({ val: Number(d.valor), t: extrairInfoTemporalSocio(d) }))
                .sort((a, b) => a.t.sortKey - b.t.sortKey);
            const map = {};
            rows.forEach(r => {
                map[r.t.sortKey] = r.val;
                pontosMap.set(r.t.sortKey, r.t);
            });
            seriesPorUF[uf] = map;
        });
    } else {
        ufsSel.forEach(uf => {
            const rows = dadosMasterFiscalUFs
                .filter(d => d.uf === uf && String(d.indicador).trim() === metrica.key && d.valor != null && Number.isFinite(Number(d.valor)));
            const porAno = {};
            rows.forEach(d => {
                const a = Number(d.exercicio);
                const p = Number(d.periodo) || 0;
                if (!porAno[a] || p > porAno[a].p) {
                    porAno[a] = { p, v: aplicarIPCAUFs(Number(d.valor), a, config.isPct) / divisorFiscal };
                }
            });
            const map = {};
            Object.entries(porAno).forEach(([a, obj]) => {
                const sk = Number(a) * 100;
                map[sk] = obj.v;
                pontosMap.set(sk, { ano: Number(a), mes: 0, isMensal: false, sortKey: sk, label: String(a), labelCompleto: String(a) });
            });
            seriesPorUF[uf] = map;
        });
    }

    let sortKeys = Array.from(pontosMap.keys()).sort((a, b) => a - b);
    const temMensal = sortKeys.some(k => pontosMap.get(k)?.isMensal);
    if (temMensal && sortKeys.length > 36) sortKeys = sortKeys.slice(-36);
    const xLabels = sortKeys.map(k => pontosMap.get(k).label);

    // Benchmarks BR / NE na série histórica
    const benchBRMap = {};
    const benchNEMap = {};
    if (!isFiscal) {
        benchmarksRegiaoUFs
            .filter(b => b.sigla_indicador === metrica.key && b.valor != null && !isNaN(b.valor))
            .forEach(b => {
                const t = extrairInfoTemporalSocio(b);
                if (b.sg_regiao === 'BR') benchBRMap[t.sortKey] = Number(b.valor);
                if (b.sg_regiao === 'NE') benchNEMap[t.sortKey] = Number(b.valor);
            });
    } else {
        sortKeys.forEach(sk => {
            const ano = pontosMap.get(sk).ano;
            const rowsAno = dadosMasterFiscalUFs.filter(d => String(d.indicador).trim() === metrica.key && Number(d.exercicio) === ano && d.valor != null && Number.isFinite(Number(d.valor)));
            const ultPorUF = {};
            rowsAno.forEach(d => {
                const p = Number(d.periodo) || 0;
                if (!ultPorUF[d.uf] || p > ultPorUF[d.uf].p) {
                    ultPorUF[d.uf] = { p, v: aplicarIPCAUFs(Number(d.valor), ano, config.isPct) / divisorFiscal };
                }
            });
            const valsBR = Object.values(ultPorUF).map(o => o.v);
            const valsNE = Object.entries(ultPorUF).filter(([u]) => UFS_NORDESTE.includes(u)).map(([, o]) => o.v);
            if (valsBR.length) benchBRMap[sk] = valsBR.reduce((a, b) => a + b, 0) / valsBR.length;
            if (valsNE.length) benchNEMap[sk] = valsNE.reduce((a, b) => a + b, 0) / valsNE.length;
        });
    }

    const perIni = xLabels[0] || '';
    const perFim = xLabels[xLabels.length - 1] || '';
    if (evoSub) {
        evoSub.textContent = `Pernambuco (destaque em laranja) comparado aos estados selecionados e médias Brasil/Nordeste${perIni && perFim ? ` (${perIni}–${perFim})` : ''}.`;
    }

    const seriesEvo = ufsSel.map(uf => {
        const isPE = uf === 'PE';
        const cor = corPorUF[uf] || UFS_COMP_COR_PE;
        return {
            name: `${NOMES_UFS_COMPLETOS[uf] || uf} (${uf})`,
            type: 'line',
            smooth: true,
            connectNulls: true,
            symbol: 'circle',
            symbolSize: isPE ? 8 : 5,
            z: isPE ? 5 : 3,
            lineStyle: { width: isPE ? 3.5 : 2, color: cor },
            itemStyle: { color: cor },
            data: sortKeys.map(k => seriesPorUF[uf][k] ?? null)
        };
    });

    if (sortKeys.some(k => benchBRMap[k] != null)) {
        seriesEvo.push({
            name: 'Brasil (Média)',
            type: 'line',
            smooth: false,
            connectNulls: true,
            symbol: 'diamond',
            symbolSize: 5,
            z: 2,
            lineStyle: { width: 2, type: 'dashed', color: '#334155' },
            itemStyle: { color: '#334155' },
            data: sortKeys.map(k => benchBRMap[k] ?? null)
        });
    }
    if (sortKeys.some(k => benchNEMap[k] != null)) {
        seriesEvo.push({
            name: 'Nordeste (Média)',
            type: 'line',
            smooth: false,
            connectNulls: true,
            symbol: 'rect',
            symbolSize: 5,
            z: 2,
            lineStyle: { width: 2, type: 'dotted', color: '#b45309' },
            itemStyle: { color: '#b45309' },
            data: sortKeys.map(k => benchNEMap[k] ?? null)
        });
    }

    chartEvo.setOption({
        animation: false,
        textStyle: { fontFamily: 'Jost, sans-serif' },
        tooltip: {
            trigger: 'axis',
            confine: true,
            formatter: items => {
                const validos = items.filter(i => i.value != null).sort((a, b) => metrica.menorMelhor ? (a.value - b.value) : (b.value - a.value));
                return `<strong>${items[0]?.axisValueLabel || ''}</strong><br/>` +
                    validos.map(i => `${i.marker}${i.seriesName}: <strong>${fmtValChart(i.value)}</strong>`).join('<br/>') +
                    `<br/><span style="font-size:10px;color:#64748b;">Clique em um período para atualizar o ranking</span>`;
            }
        },
        legend: {
            bottom: 0,
            type: 'scroll',
            textStyle: { fontFamily: 'Jost, sans-serif', fontSize: 11, fontWeight: 600 }
        },
        grid: { left: 16, right: 18, top: 18, bottom: 52, containLabel: true },
        xAxis: {
            type: 'category',
            data: xLabels,
            boundaryGap: false,
            axisLabel: { fontFamily: 'Jost, sans-serif', fontSize: 11, color: '#475569' }
        },
        yAxis: {
            type: 'value',
            scale: true,
            axisLabel: {
                fontFamily: 'Jost, sans-serif',
                fontSize: 11,
                color: '#475569',
                formatter: v => isFiscal && divisorFiscal === 1e9 ? `${Number(v).toLocaleString('pt-BR')} bi` : `${Number(v).toLocaleString('pt-BR')}${suf}`
            },
            splitLine: { lineStyle: { color: '#f1f5f9' } }
        },
        series: seriesEvo
    }, true);

    chartEvo.off('click');
    chartEvo.on('click', params => {
        const pt = pontosMap.get(sortKeys[params.dataIndex]);
        if (!pt) return;
        window.ufsCompAnoRankAtivo = pt.ano;
        window.ufsCompMesRankAtivo = pt.mes || 0;
        renderizarRanking27CompUFs(metrica, config, ufsSel, corPorUF, divisorFiscal, fmtValChart, suf, isFiscal);
    });

    redimensionarComparacaoUFs.observe(domEvo);
    redimensionarComparacaoUFs.observe(domRank);

    // 2. Renderizar Ranking Nacional (27 UFs)
    const ultimoPonto = sortKeys.length ? pontosMap.get(sortKeys[sortKeys.length - 1]) : null;
    if (!window.ufsCompAnoRankAtivo && ultimoPonto) {
        window.ufsCompAnoRankAtivo = ultimoPonto.ano;
        window.ufsCompMesRankAtivo = ultimoPonto.mes || 0;
    }
    await renderizarRanking27CompUFs(metrica, config, ufsSel, corPorUF, divisorFiscal, fmtValChart, suf, isFiscal);
}

async function renderizarRanking27CompUFs(metrica, config, ufsSel, corPorUF, divisorFiscal, fmtValChart, suf, isFiscal) {
    const domRank = document.getElementById('ufs_comp_chart_ranking27');
    const rankTitulo = document.getElementById('ufs_comp_rank_titulo');
    const rankSub = document.getElementById('ufs_comp_rank_subtitulo');
    if (!domRank || !window.echarts) return;
    const chartRank = echarts.getInstanceByDom(domRank) || echarts.init(domRank);

    const anoAlvo = window.ufsCompAnoRankAtivo;
    const mesAlvo = window.ufsCompMesRankAtivo || 0;
    let rankingArr = [];
    let valBR = null;
    let valNE = null;

    if (!isFiscal) {
        const basePath = window.basePath || '';
        try {
            let url = `${basePath}/api/ufs/ranking?sigla_indicador=${encodeURIComponent(metrica.key)}`;
            if (anoAlvo) url += `&ano=${encodeURIComponent(anoAlvo)}`;
            if (mesAlvo > 0) url += `&mes=${encodeURIComponent(mesAlvo)}`;
            const res = await window.fetchSeguro(url);
            if (res.ok) {
                const json = await res.json();
                rankingArr = (json.ranking || []).map(r => ({ uf: r.sg_uf, valor: Number(r.valor) || 0, ano: r.ano }));
                (json.benchmarks || []).forEach(b => {
                    if (b.sg_regiao === 'BR') valBR = Number(b.valor);
                    if (b.sg_regiao === 'NE') valNE = Number(b.valor);
                });
            }
        } catch (e) {
            console.warn('[UFs Comp] Erro ao carregar ranking 27 UFs:', e);
        }
    } else if (anoAlvo) {
        const ultPorUF = {};
        dadosMasterFiscalUFs
            .filter(d => String(d.indicador).trim() === metrica.key && Number(d.exercicio) === Number(anoAlvo) && d.valor != null && Number.isFinite(Number(d.valor)))
            .forEach(d => {
                const p = Number(d.periodo) || 0;
                if (!ultPorUF[d.uf] || p > ultPorUF[d.uf].p) {
                    ultPorUF[d.uf] = { p, v: aplicarIPCAUFs(Number(d.valor), Number(anoAlvo), config.isPct) / divisorFiscal };
                }
            });
        rankingArr = Object.entries(ultPorUF).map(([uf, o]) => ({ uf, valor: o.v, ano: anoAlvo }));
    }

    if (valBR == null && rankingArr.length) {
        valBR = rankingArr.reduce((a, b) => a + b.valor, 0) / rankingArr.length;
    }
    if (valNE == null && rankingArr.length) {
        const ne = rankingArr.filter(r => UFS_NORDESTE.includes(r.uf));
        if (ne.length) valNE = ne.reduce((a, b) => a + b.valor, 0) / ne.length;
    }

    rankingArr.sort((a, b) => metrica.menorMelhor ? (a.valor - b.valor) : (b.valor - a.valor));
    ultimoRanking27Comp = rankingArr;

    const perTxt = mesAlvo > 0 ? `${MESES_CURTOS_UFS[mesAlvo - 1]}/${anoAlvo}` : (anoAlvo || (rankingArr[0]?.ano || ''));
    if (rankTitulo) rankTitulo.textContent = `Ranking Nacional${perTxt ? ` (${perTxt})` : ''} — ${metrica.label}`;
    if (rankSub) {
        rankSub.textContent = `1º = melhor valor · ${rankingArr.length || 27}º = pior valor · ${metrica.menorMelhor ? 'Quanto menor, melhor' : 'Quanto maior, melhor'}`;
    }

    if (!rankingArr.length) {
        chartRank.clear();
        return;
    }

    const reverso = [...rankingArr].map((d, i) => ({ ...d, pos: i + 1 })).reverse();
    const categorias = reverso.map(d => `${d.pos}º ${d.uf}`);
    const dataBars = reverso.map(d => {
        const isPE = d.uf === 'PE';
        const isSel = ufsSel.includes(d.uf);
        const isNE = UFS_NORDESTE.includes(d.uf);
        const cor = isPE ? UFS_COMP_COR_PE : (isSel ? corPorUF[d.uf] : (isNE ? '#94a3b8' : '#cbd5e1'));
        return {
            value: d.valor,
            uf: d.uf,
            pos: d.pos,
            itemStyle: { color: cor, borderRadius: [0, 4, 4, 0] },
            label: isSel ? {
                show: true,
                position: 'right',
                fontSize: 10,
                fontWeight: 700,
                color: '#1e293b',
                formatter: () => fmtValChart(d.valor).replace('R$ ', '')
            } : { show: false }
        };
    });

    const markLines = [];
    if (valBR != null && Number.isFinite(valBR)) {
        markLines.push({
            xAxis: valBR,
            lineStyle: { color: '#334155', type: 'dashed', width: 2 },
            label: {
                show: true,
                position: 'end',
                formatter: `BR: ${fmtValChart(valBR).replace('R$ ', '')}`,
                color: '#334155',
                fontSize: 10,
                fontWeight: 700,
                backgroundColor: '#f8fafc',
                padding: [2, 4],
                borderRadius: 3
            }
        });
    }
    if (valNE != null && Number.isFinite(valNE)) {
        markLines.push({
            xAxis: valNE,
            lineStyle: { color: '#b45309', type: 'dotted', width: 2 },
            label: {
                show: true,
                position: 'insideEndTop',
                formatter: `NE: ${fmtValChart(valNE).replace('R$ ', '')}`,
                color: '#b45309',
                fontSize: 10,
                fontWeight: 700,
                backgroundColor: '#fffbeb',
                padding: [2, 4],
                borderRadius: 3
            }
        });
    }

    chartRank.setOption({
        animation: false,
        textStyle: { fontFamily: 'Jost, sans-serif' },
        tooltip: {
            trigger: 'axis',
            axisPointer: { type: 'shadow' },
            confine: true,
            formatter: items => {
                const it = items[0];
                const d = it.data;
                return `<strong>${d.pos}º ${NOMES_UFS_COMPLETOS[d.uf] || d.uf} (${d.uf})</strong><br/>${metrica.label}: <strong>${fmtValChart(d.value)}</strong>`;
            }
        },
        grid: { left: 10, right: 56, top: 34, bottom: 24, containLabel: true },
        xAxis: {
            type: 'value',
            axisLabel: {
                fontFamily: 'Jost, sans-serif',
                fontSize: 10,
                color: '#475569',
                formatter: v => isFiscal && divisorFiscal === 1e9 ? `${Number(v).toLocaleString('pt-BR')} bi` : `${Number(v).toLocaleString('pt-BR')}${suf}`
            },
            splitLine: { lineStyle: { color: '#f1f5f9' } }
        },
        yAxis: {
            type: 'category',
            data: categorias,
            axisLabel: { fontFamily: 'Jost, sans-serif', fontSize: 10, fontWeight: 700, color: '#334155' }
        },
        series: [{
            type: 'bar',
            data: dataBars,
            barMaxWidth: 16,
            markLine: markLines.length ? { symbol: 'none', silent: true, data: markLines } : undefined
        }]
    }, true);
}

window.ufsCompSSAtivoEscopo = 'sociais';

const UFS_SS_SOCIAIS = [
    { key: 'ideb_5ano_total', label: 'IDEB 5º ano', menorMelhor: false, grupo: 'sociais' },
    { key: 'ideb_9ano_total', label: 'IDEB 9º ano', menorMelhor: false, grupo: 'sociais' },
    { key: 'ideb_3ano_total', label: 'IDEB Ensino Médio', menorMelhor: false, grupo: 'sociais' },
    { key: 'aba_em_total', label: 'Abandono EM (%)', menorMelhor: true, grupo: 'sociais' },
    { key: 'tx_mvi', label: 'Taxa MVI', menorMelhor: true, grupo: 'sociais' },
    { key: 'tx_cvp', label: 'Taxa CVP', menorMelhor: true, grupo: 'sociais' },
    { key: 'abastecimento_pop_agua_pct', label: 'Atend. Água (%)', menorMelhor: false, grupo: 'sociais' },
    { key: 'abastecimento_pop_esgoto_pct', label: 'Atend. Esgoto (%)', menorMelhor: false, grupo: 'sociais' },
    { key: 'taxa_desocupacao_media', label: 'Desocupação (%)', menorMelhor: true, grupo: 'sociais' },
    { key: 'pib_total_reais', label: 'PIB Total', menorMelhor: false, grupo: 'todos' },
    { key: 'pib_per_capita', label: 'PIB per Capita', menorMelhor: false, grupo: 'todos' }
];

window.ufsCompSSTrocarEscopo = function (escopo) {
    window.ufsCompSSAtivoEscopo = escopo === 'todos' ? 'todos' : 'sociais';
    const bSoc = document.getElementById('ufs_ss_btn_sociais');
    const bTod = document.getElementById('ufs_ss_btn_todos');
    if (bSoc) {
        bSoc.classList.toggle('btn-primary', window.ufsCompSSAtivoEscopo === 'sociais');
        bSoc.classList.toggle('btn-outline-secondary', window.ufsCompSSAtivoEscopo !== 'sociais');
    }
    if (bTod) {
        bTod.classList.toggle('btn-primary', window.ufsCompSSAtivoEscopo === 'todos');
        bTod.classList.toggle('btn-outline-secondary', window.ufsCompSSAtivoEscopo !== 'todos');
    }
    renderizarShiftShareSocialPE();
};

function mapearSeriePorTempo(rows) {
    const map = new Map();
    (rows || []).forEach(d => {
        if (d.valor == null || String(d.valor).trim() === '' || !Number.isFinite(Number(d.valor))) return;
        const t = extrairInfoTemporalSocio(d);
        map.set(t.sortKey, { valor: Number(d.valor), t });
    });
    return map;
}

function renderizarShiftShareSocialPE() {
    const dom = document.getElementById('ufs_comp_chart_shiftshare');
    const pillsEl = document.getElementById('ufs_ss_resumo_pills');
    const avisoEl = document.getElementById('ufs_ss_aviso_ausentes');
    if (!dom || !window.echarts) return;

    const chart = echarts.getInstanceByDom(dom) || echarts.init(dom);
    const peRows = dadosSocioAmbientaisUFs['PE'] || [];
    const escopo = window.ufsCompSSAtivoEscopo || 'sociais';

    const listaAlvo = escopo === 'todos' ? UFS_SS_SOCIAIS : UFS_SS_SOCIAIS.filter(m => m.grupo === 'sociais');
    const itens = [];
    const ausentes = [];

    listaAlvo.forEach(m => {
        const mPE = mapearSeriePorTempo(peRows.filter(d => d.sigla_indicador === m.key));
        const mNE = mapearSeriePorTempo(benchmarksRegiaoUFs.filter(b => b.sigla_indicador === m.key && b.sg_regiao === 'NE'));
        const mBR = mapearSeriePorTempo(benchmarksRegiaoUFs.filter(b => b.sigla_indicador === m.key && b.sg_regiao === 'BR'));

        const chavesComuns = Array.from(mPE.keys())
            .filter(k => mNE.has(k) && mBR.has(k))
            .sort((a, b) => a - b);

        if (chavesComuns.length < 2) {
            ausentes.push(m.label);
            return;
        }

        const kFim = chavesComuns[chavesComuns.length - 1];
        const kIni = chavesComuns[chavesComuns.length - 2];

        const peIni = mPE.get(kIni).valor, peFim = mPE.get(kFim).valor;
        const neIni = mNE.get(kIni).valor, neFim = mNE.get(kFim).valor;
        const brIni = mBR.get(kIni).valor, brFim = mBR.get(kFim).valor;
        if (Math.abs(peIni) < 1e-9 || Math.abs(neIni) < 1e-9 || Math.abs(brIni) < 1e-9) {
            ausentes.push(m.label);
            return;
        }

        const gPE = ((peFim - peIni) / Math.abs(peIni)) * 100;
        const gNE = ((neFim - neIni) / Math.abs(neIni)) * 100;
        const gBR = ((brFim - brIni) / Math.abs(brIni)) * 100;

        itens.push({
            ...m,
            periodoIni: mPE.get(kIni).t.labelCompleto,
            periodoFim: mPE.get(kFim).t.labelCompleto,
            peIni, peFim, neIni, neFim, brIni, brFim,
            gPE, gNE, gBR,
            vBR: gBR,
            vNE: gNE,
            vPE: gPE,
            difNE: gPE - gNE,
            difBR: gPE - gBR,
            melhorNE: m.menorMelhor ? (gPE < gNE) : (gPE > gNE),
            melhorBR: m.menorMelhor ? (gPE < gBR) : (gPE > gBR)
        });
    });

    if (avisoEl) {
        if (ausentes.length) {
            avisoEl.hidden = false;
            avisoEl.textContent = `Sem 2 períodos comuns para PE, NE e BR: ${ausentes.join(', ')}.`;
        } else {
            avisoEl.hidden = true;
            avisoEl.textContent = '';
        }
    }

    if (!itens.length) {
        if (pillsEl) pillsEl.replaceChildren();
        chart.setOption({
            title: { text: 'Sem série comum suficiente para PE, NE e BR', left: 'center', top: 'middle', textStyle: { fontSize: 13, color: '#64748b', fontFamily: 'Jost, sans-serif' } }
        }, true);
        return;
    }

    // Ordenar pelo desempenho de PE (melhor no topo)
    itens.sort((a, b) => a.vPE - b.vPE);

    const acimaNE = itens.filter(i => i.melhorNE).length;
    const acimaBR = itens.filter(i => i.melhorBR).length;
    if (pillsEl) {
        pillsEl.innerHTML = `
            <span class="badge bg-slate-100 text-slate-700 border border-slate-200 rounded-pill px-2.5 py-1 text-xs font-bold">${itens.length} indicadores</span>
            <span class="badge bg-orange-50 text-[#c2410c] border border-orange-200 rounded-pill px-2.5 py-1 text-xs font-bold">PE melhor que NE: ${acimaNE}/${itens.length}</span>
            <span class="badge bg-slate-100 text-slate-800 border border-slate-200 rounded-pill px-2.5 py-1 text-xs font-bold">PE melhor que BR: ${acimaBR}/${itens.length}</span>
        `;
    }

    const alturaIdeal = Math.max(380, itens.length * 64 + 80);
    dom.style.height = `${alturaIdeal}px`;
    chart.resize();

    const fmtPctSinal = v => `${v >= 0 ? '+' : ''}${Number(v).toLocaleString('pt-BR', { minimumFractionDigits: 1, maximumFractionDigits: 1 })}%`;
    const fmtPpSinal = v => `${v >= 0 ? '+' : ''}${Number(v).toLocaleString('pt-BR', { minimumFractionDigits: 1, maximumFractionDigits: 1 })} p.p.`;
    const labels = itens.map(i => `${i.label} (${i.periodoIni}→${i.periodoFim})`);

    const labelBar = {
        show: true,
        fontSize: 10,
        fontWeight: 700,
        fontFamily: 'Jost, sans-serif',
        formatter: p => fmtPctSinal(p.value)
    };

    chart.setOption({
        animation: false,
        textStyle: { fontFamily: 'Jost, sans-serif' },
        tooltip: {
            trigger: 'axis',
            axisPointer: { type: 'shadow' },
            confine: true,
            formatter: params => {
                const it = itens[params[0]?.dataIndex];
                if (!it) return '';
                const cfg = obterConfigUFs(it.key);
                const dirTxt = it.menorMelhor ? 'Variação percentual · Menor é melhor' : 'Variação percentual · Maior é melhor';
                return `<div style="max-width:330px;white-space:normal;font-size:12px;">
                    <strong>${it.label}</strong> (${it.periodoIni} → ${it.periodoFim})<br/>
                    <span style="font-size:10px;color:#64748b;">${dirTxt}</span><br/>
                    <span style="color:#ff5a26;font-weight:700;">● PE:</span> <strong>${fmtPctSinal(it.gPE)}</strong> (${formatarValorUFs(it.peIni, cfg)} → ${formatarValorUFs(it.peFim, cfg)})<br/>
                    <span style="color:#0f766e;font-weight:700;">● NE:</span> <strong>${fmtPctSinal(it.gNE)}</strong> (${formatarValorUFs(it.neIni, cfg)} → ${formatarValorUFs(it.neFim, cfg)})<br/>
                    <span style="color:#0c2854;font-weight:700;">● BR:</span> <strong>${fmtPctSinal(it.gBR)}</strong> (${formatarValorUFs(it.brIni, cfg)} → ${formatarValorUFs(it.brFim, cfg)})<br/>
                    <hr style="margin:4px 0;border-color:#e2e8f0;"/>
                    Dif. PE vs. NE: <strong>${fmtPpSinal(it.difNE)}</strong> · Dif. PE vs. BR: <strong>${fmtPpSinal(it.difBR)}</strong>
                </div>`;
            }
        },
        legend: {
            top: 0,
            textStyle: { fontFamily: 'Jost, sans-serif', fontSize: 11, fontWeight: 700 }
        },
        grid: { left: 16, right: 56, top: 38, bottom: 32, containLabel: true },
        xAxis: {
            type: 'value',
            axisLabel: {
                fontFamily: 'Jost, sans-serif',
                fontSize: 11,
                color: '#475569',
                formatter: v => `${v > 0 ? '+' : ''}${Number(v).toLocaleString('pt-BR', { maximumFractionDigits: 1 })}%`
            },
            splitLine: { lineStyle: { color: '#f1f5f9' } }
        },
        yAxis: {
            type: 'category',
            data: labels,
            axisLabel: { fontFamily: 'Jost, sans-serif', fontSize: 11, fontWeight: 600, color: '#334155' }
        },
        series: [
            {
                name: 'Pernambuco (PE)',
                type: 'bar',
                barMaxWidth: 14,
                itemStyle: { color: '#ff5a26', borderRadius: [0, 4, 4, 0] },
                data: itens.map(i => ({
                    value: Number(i.vPE.toFixed(2)),
                    itemStyle: { borderRadius: i.vPE >= 0 ? [0, 4, 4, 0] : [4, 0, 0, 4] },
                    label: { ...labelBar, position: i.vPE >= 0 ? 'right' : 'left', color: '#c2410c' }
                }))
            },
            {
                name: 'Nordeste (NE)',
                type: 'bar',
                barMaxWidth: 14,
                itemStyle: { color: '#0f766e', borderRadius: [0, 4, 4, 0] },
                data: itens.map(i => ({
                    value: Number(i.vNE.toFixed(2)),
                    itemStyle: { borderRadius: i.vNE >= 0 ? [0, 4, 4, 0] : [4, 0, 0, 4] },
                    label: { ...labelBar, position: i.vNE >= 0 ? 'right' : 'left', color: '#0f766e' }
                }))
            },
            {
                name: 'Brasil (BR)',
                type: 'bar',
                barMaxWidth: 14,
                itemStyle: { color: '#0c2854', borderRadius: [0, 4, 4, 0] },
                data: itens.map(i => ({
                    value: Number(i.vBR.toFixed(2)),
                    itemStyle: { borderRadius: i.vBR >= 0 ? [0, 4, 4, 0] : [4, 0, 0, 4] },
                    label: { ...labelBar, position: i.vBR >= 0 ? 'right' : 'left', color: '#0c2854' }
                }))
            }
        ]
    }, true);

    redimensionarComparacaoUFs.observe(dom);
}

function periodoUFs(d) {
    if (d.valAtual == null) return '';
    if (d.ano) return String(d.ano);
    const unidade = { Bimestral: 'bimestre', Quadrimestral: 'quadrimestre', Semestral: 'semestre' }[d.periodicidade];
    return unidade && d.periodo ? `${d.periodo}º ${unidade} de ${d.exercicio}` : String(d.exercicio);
}

let versaoComparacaoUFs = 0;
const redimensionarComparacaoUFs = new ResizeObserver(entries => {
    for (const { target, contentRect } of entries) {
        if (!contentRect.width) continue;
        if (target.id === 'ufs_comp_tabela') {
            document.getElementById('ufs_tabela_dica').hidden = target.scrollWidth <= target.clientWidth;
        } else {
            echarts.getInstanceByDom(target)?.resize();
        }
    }
});

function graficoComparativoUFs(id, grupos, ufs, cores, obter) {
    const el = document.getElementById(id);
    if (!el || !window.echarts) return;
    const chart = echarts.getInstanceByDom(el) || echarts.init(el);
    const series = [];
    grupos.forEach(({ chaves, divisor = 1 }, eixo) => {
        ufs.forEach((uf, i) => {
            series.push({
                name: uf, type: 'bar', xAxisIndex: eixo, yAxisIndex: eixo,
                itemStyle: { color: cores[i], borderRadius: [0, 3, 3, 0] },
                data: chaves.map(key => {
                    const d = obter(uf, key);
                    return { value: d.valAtual == null ? null : d.valAtual / divisor, periodo: periodoUFs(d) };
                })
            });
        });
    });
    chart.setOption({
        animation: false, aria: { enabled: true },
        textStyle: { fontFamily: getComputedStyle(el).fontFamily },
        tooltip: {
            trigger: 'axis', confine: true,
            formatter: itens => [itens[0]?.axisValueLabel, ...itens.map(item => {
                const { value, periodo } = item.data;
                const unidade = grupos[series[item.seriesIndex].xAxisIndex].unidade;
                const valor = value == null ? 'Sem dados' :
                    `${value.toLocaleString('pt-BR', { maximumFractionDigits: 2 })}${unidade} (${periodo})`;
                return `${item.marker}${item.seriesName}: ${valor}`;
            })].join('<br>')
        },
        legend: { bottom: 0, type: 'scroll', data: ufs, textStyle: { fontWeight: 700 } },
        grid: grupos.map((g, i) => ({ left: 89, right: 22, top: i ? 245 : 10, bottom: i || grupos.length === 1 ? 54 : 159 })),
        xAxis: grupos.map((g, i) => ({ gridIndex: i, type: 'value', max: g.max, splitNumber: 3, interval: g.max === 10 ? 2.5 : undefined,
            axisLabel: { formatter: v => v.toLocaleString('pt-BR') + (g.unidade === '%' ? '%' : '') } })),
        yAxis: grupos.map((g, i) => ({ gridIndex: i, type: 'category', inverse: true,
            axisLabel: { interval: 0 }, data: g.rotulos })),
        series
    }, true);
    redimensionarComparacaoUFs.observe(el);
    const ausentes = grupos.flatMap(g => g.chaves.map((key, i) => {
        const faltam = ufs.filter(uf => obter(uf, key).valAtual == null);
        return faltam.length ? `${g.rotulos[i]} (${faltam.join(', ')})` : '';
    })).filter(Boolean);
    el.nextElementSibling.textContent = ausentes.length ? `Sem dados para ${ausentes.join(', ')}.` : '';
}

window.trocarSubabaUFs = function (subaba) {
    const modo = subaba === 'comparacao' ? 'comparacao' : 'painel';
    window.subabaUFsAtiva = modo;
    atualizarCabecalhoUFs();

    const pPainel = document.getElementById('subaba_ufs_painel');
    const pComp = document.getElementById('subaba_ufs_comparacao');
    const ctrlInd = document.getElementById('ufs_controles_individual');
    const btnPainel = document.getElementById('btn_subaba_ufs_painel');
    const btnComp = document.getElementById('btn_subaba_ufs_comparacao');

    if (pPainel) pPainel.classList.toggle('d-none', modo !== 'painel');
    if (pComp) pComp.classList.toggle('d-none', modo !== 'comparacao');
    if (ctrlInd) ctrlInd.classList.toggle('d-none', modo === 'comparacao');

    const ativarBtn = (btn, ativo) => {
        if (!btn) return;
        btn.setAttribute('aria-pressed', String(ativo));
        btn.classList.toggle('btn-primary', ativo);
        btn.classList.toggle('text-white', ativo);
        btn.classList.toggle('shadow-xs', ativo);
        btn.classList.toggle('text-slate-600', !ativo);
        btn.classList.toggle('bg-transparent', !ativo);
        btn.classList.toggle('border-0', !ativo);
    };
    ativarBtn(btnPainel, modo === 'painel');
    ativarBtn(btnComp, modo === 'comparacao');

    if (modo === 'comparacao') {
        popularSelectsComparativoUFs();
        window.atualizarComparacaoUFs();
    }
};

window.ufsCompInverter1e2 = function () {
    const arr = [...window.ufsCompSelecionadas];
    if (arr.length >= 2) {
        [arr[0], arr[1]] = [arr[1], arr[0]];
        window.ufsCompSelecionadas = arr;
        window.atualizarComparacaoUFs();
    }
};

window.atualizarComparacaoUFs = async function () {
    const versao = ++versaoComparacaoUFs;
    const ufsSel = (window.ufsCompSelecionadas || ['PE'])
        .filter((v, idx, arr) => v && arr.indexOf(v) === idx)
        .slice(0, UFS_COMP_MAX);
    if (!ufsSel.includes('PE')) ufsSel.unshift('PE');
    window.ufsCompSelecionadas = ufsSel;

    window.popularSelectIndicadorComparativoUFs();
    window.renderizarChipsComparativoUFs();

    document.getElementById('capa_nome_uf').textContent = ufsSel.join(' / ');
    const spinner = document.getElementById('ufs_comp_spinner');
    if (spinner) spinner.classList.remove('d-none');

    try {
        await Promise.all(ufsSel.map(u => carregarDadosUF(u)));
    } finally {
        if (spinner && versao === versaoComparacaoUFs) spinner.classList.add('d-none');
    }

    if (versao !== versaoComparacaoUFs || window.subabaUFsAtiva !== 'comparacao') return;
    const corPorUF = obterMapaCoresUFsComp(ufsSel);
    const coresUFs = ufsSel.map(uf => corPorUF[uf]);

    renderizarEvolucaoERankingCompUFs(ufsSel, corPorUF);
    renderizarShiftShareSocialPE();

    const cache = new Map();
    function obter(uf, key, fiscal = false) {
        const id = `${uf}/${key}/${fiscal}`;
        if (!cache.has(id)) cache.set(id, fiscal ? extrairFiscal(uf, key) : extrairSocio(dadosSocioAmbientaisUFs[uf] || [], key));
        return cache.get(id);
    }
    const cardsEl = document.getElementById('ufs_comp_cards_resumo');
    cardsEl.classList.toggle('ufs-dupla', ufsSel.length === 2);
    const destaques = [
        ['População', 'populacao_total'], ['PIB per capita', 'pib_per_capita'],
        ['IDEB (9º ano)', 'ideb_9ano_total'], ['Desocupação', 'taxa_desocupacao_media'],
        ['RCL', 'Receita Corrente Líquida', true], ['DTP / RCL', 'DTP/RCL', true]
    ];
    cardsEl.innerHTML = ufsSel.map(uf => `
        <section class="bg-white rounded-3xl border border-slate-200 p-3" style="border-top: 3px solid ${corPorUF[uf]};">
            <h4 class="d-flex align-items-center gap-2 text-base font-bold mb-3">
                <img src="images/bandeiras/${uf}.png" alt="" width="32" height="22" class="rounded border"/>
                ${NOMES_UFS_COMPLETOS[uf]}
            </h4>
            <dl class="grid grid-cols-2 gap-3 mb-0">
                ${destaques.map(([nome, key, fiscal]) => {
                    const d = obter(uf, key, fiscal);
                    return `<div><dt class="text-xs text-slate-600">${nome}</dt>
                        <dd class="mb-0 font-bold">${formatarValorUFs(d.valAtual, obterConfigUFs(key))}
                        <small class="d-block text-slate-600 font-normal">${periodoUFs(d)}</small></dd></div>`;
                }).join('')}
            </dl>
        </section>`).join('');

    graficoComparativoUFs('ufs_comp_chart_social', [
        { rotulos: ['IDEB 5º ano', 'IDEB 9º ano', 'IDEB médio'], max: 10, unidade: '',
            chaves: ['ideb_5ano_total', 'ideb_9ano_total', 'ideb_3ano_total'] },
        { rotulos: ['Desocupação'], unidade: '%', chaves: ['taxa_desocupacao_media'] }
    ], ufsSel, coresUFs, obter);
    graficoComparativoUFs('ufs_comp_chart_fiscal', [
        { rotulos: ['RCL', 'Receitas', 'Investimentos'], divisor: 1e9, unidade: ' bi',
            chaves: ['Receita Corrente Líquida', 'Receitas Realizadas', 'Investimentos - Liq.'] }
    ], ufsSel, coresUFs, (uf, key) => obter(uf, key, true));

    // Tabela comparativa pelos 5 eixos
    const metricas = [
        { eixo: '1. Conhecimento e Inovação', tipo: 'socio', key: 'ideb_5ano_total', label: 'IDEB — Anos Iniciais (5º)', menorMelhor: false },
        { eixo: '1. Conhecimento e Inovação', tipo: 'socio', key: 'ideb_9ano_total', label: 'IDEB — Anos Finais (9º)', menorMelhor: false },
        { eixo: '1. Conhecimento e Inovação', tipo: 'socio', key: 'ideb_3ano_total', label: 'IDEB — Ensino Médio', menorMelhor: false },
        { eixo: '1. Conhecimento e Inovação', tipo: 'socio', key: 'aba_em_total', label: 'Abandono Escolar EM (%)', menorMelhor: true },
        { eixo: '1. Conhecimento e Inovação', tipo: 'fiscal', key: 'Educação', label: 'Despesa com Educação', menorMelhor: false },
        { eixo: '2. Segurança e Cidadania', tipo: 'socio', key: 'tx_mvi', label: 'Taxa de Mortes Violentas (MVI)', menorMelhor: true },
        { eixo: '2. Segurança e Cidadania', tipo: 'socio', key: 'tx_cvp', label: 'Taxa de Crimes Patrimoniais (CVP)', menorMelhor: true },
        { eixo: '2. Segurança e Cidadania', tipo: 'fiscal', key: 'Segurança Pública', label: 'Despesa com Segurança Pública', menorMelhor: false },
        { eixo: '3. Saúde e Qualidade de Vida', tipo: 'fiscal', key: 'Saúde', label: 'Despesa com Saúde', menorMelhor: false },
        { eixo: '3. Saúde e Qualidade de Vida', tipo: 'socio', key: 'abastecimento_pop_agua_pct', label: 'Atendimento com Água (%)', menorMelhor: false },
        { eixo: '3. Saúde e Qualidade de Vida', tipo: 'socio', key: 'abastecimento_pop_esgoto_pct', label: 'Atendimento com Esgoto (%)', menorMelhor: false },
        { eixo: '4. Desenvolvimento Sustentável', tipo: 'socio', key: 'pib_total_reais', label: 'PIB Total', menorMelhor: false },
        { eixo: '4. Desenvolvimento Sustentável', tipo: 'socio', key: 'pib_per_capita', label: 'PIB per Capita', menorMelhor: false },
        { eixo: '4. Desenvolvimento Sustentável', tipo: 'socio', key: 'taxa_desocupacao_media', label: 'Taxa de Desocupação (%)', menorMelhor: true },
        { eixo: '5. Gestão Fiscal', tipo: 'fiscal', key: 'Receita Corrente Líquida', label: 'Receita Corrente Líquida (RCL)', menorMelhor: false },
        { eixo: '5. Gestão Fiscal', tipo: 'fiscal', key: 'Investimentos - Liq.', label: 'Investimentos Liquidados', menorMelhor: false },
        { eixo: '5. Gestão Fiscal', tipo: 'fiscal', key: 'DTP/RCL', label: 'Despesa com Pessoal (% RCL)', menorMelhor: true },
        { eixo: '5. Gestão Fiscal', tipo: 'fiscal', key: 'Resultado Primário', label: 'Resultado Primário', menorMelhor: false }
    ];

    const tabEl = document.getElementById('ufs_comp_tabela');
    if (tabEl) {
        let eixoAtual = '';
        let tbodyHtml = '';
        metricas.forEach(m => {
            if (m.eixo !== eixoAtual) {
                eixoAtual = m.eixo;
                tbodyHtml += `<tr class="table-light"><td colspan="${ufsSel.length + 1}" class="font-black text-xs text-[#c2410c] py-2">${eixoAtual}</td></tr>`;
            }
            const cfg = obterConfigUFs(m.key);
            const vals = ufsSel.map(uf => {
                const d = obter(uf, m.key, m.tipo === 'fiscal');
                return { val: d.valAtual, rank: d.rank, periodo: periodoUFs(d), fmt: formatarValorUFs(d.valAtual, cfg) };
            });
            const validos = vals.filter(v => Number.isFinite(v.val));
            let melhorVal = null;
            if (validos.length > 1 && validos.every(v => v.periodo && v.periodo === validos[0].periodo)) {
                melhorVal = m.menorMelhor ? Math.min(...validos.map(v => v.val)) : Math.max(...validos.map(v => v.val));
            }
            tbodyHtml += `<tr>
                <th scope="row" class="fw-bold text-slate-700">${m.label}</th>
                ${vals.map(v => {
                    const isBest = melhorVal !== null && v.val === melhorVal;
                    const estrela = isBest ? '<svg class="aurora-icon" role="img" aria-label="Destaque da comparação"><use href="#icon-status-destaque-estrela"></use></svg> ' : '';
                    return `<td class="text-end ${isBest ? 'ufs-melhor' : ''}">${estrela}${v.fmt}
                        <small class="d-block">${v.periodo.replace('º quadrimestre de ', 'º quad. ').replace('º bimestre de ', 'º bim. ')}${v.rank > 0 ? `<br>${v.rank}º BR` : ''}</small></td>`;
                }).join('')}
            </tr>`;
        });

        tabEl.innerHTML = `
          <table class="table table-sm table-hover align-middle mb-0 text-xs">
            <thead class="table-light">
              <tr>
                <th>Indicador</th>
                ${ufsSel.map(uf => `<th scope="col" class="text-end" title="${NOMES_UFS_COMPLETOS[uf]}">${uf}<span class="d-none d-md-inline"> (${NOMES_UFS_COMPLETOS[uf]})</span></th>`).join('')}
              </tr>
            </thead>
            <tbody>${tbodyHtml}</tbody>
          </table>
        `;
        document.getElementById('ufs_tabela_dica').hidden = tabEl.scrollWidth <= tabEl.clientWidth;
        redimensionarComparacaoUFs.observe(tabEl);
    }
};
