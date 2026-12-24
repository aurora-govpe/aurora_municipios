// www/js/landing.js
// Lógica de interação da Landing Page do Aurora Desenvolvimento Regional

window.rdsPernambuco = [
    "Agreste Central",
    "Agreste Setentrional",
    "Mata Centro",
    "Mata Norte",
    "Mata Sul",
    "Metropolitana",
    "Sertão Central",
    "Sertão do Araripe",
    "Sertão de Itaparica",
    "Sertão do Moxotó",
    "Sertão do Pajeú",
    "Sertão do São Francisco"
];

window.municipiosPernambuco = ["Abreu e Lima", "Afogados da Ingazeira", "Afrânio", "Agrestina", "Água Preta", "Águas Belas", "Alagoinha", "Aliança", "Altinho", "Amaraji", "Angelim", "Araçoiaba", "Araripina", "Arcoverde", "Barra de Guabiraba", "Barreiros", "Belém de Maria", "Belém do São Francisco", "Belo Jardim", "Betânia", "Bezerros", "Bodocó", "Bom Conselho", "Bom Jardim", "Bonito", "Brejão", "Brejinho", "Brejo da Madre de Deus", "Buenos Aires", "Buíque", "Cabo de Santo Agostinho", "Cabrobó", "Cachoeirinha", "Caetés", "Calçado", "Calumbi", "Camaragibe", "Camocim de São Félix", "Camutanga", "Canhotinho", "Capoeiras", "Carnaíba", "Carnaubeira da Penha", "Carpina", "Caruaru", "Casinhas", "Catende", "Cedro", "Chã de Alegria", "Chã Grande", "Condado", "Correntes", "Cortês", "Cumaru", "Cupira", "Custódia", "Dormentes", "Escada", "Exu", "Feira Nova", "Fernando de Noronha", "Ferreiros", "Flores", "Floresta", "Frei Miguelinho", "Gameleira", "Garanhuns", "Glória do Goitá", "Goiana", "Granito", "Gravatá", "Iati", "Ibimirim", "Ibirajuba", "Igarassu", "Iguaracy", "Inajá", "Ingazeira", "Ipojuca", "Ipubi", "Itacuruba", "Itaíba", "Ilha de Itamaracá", "Itambé", "Itapetim", "Itapissuma", "Itaquitinga", "Jaboatão dos Guararapes", "Jaqueira", "Jataúba", "Jatobá", "João Alfredo", "Joaquim Nabuco", "Jucati", "Jupi", "Jurema", "Lagoa do Carro", "Lagoa de Itaenga", "Lagoa do Ouro", "Lagoa dos Gatos", "Lagoa Grande", "Lajedo", "Limoeiro", "Macaparana", "Machados", "Manari", "Maraial", "Mirandiba", "Moreno", "Nazaré da Mata", "Olinda", "Orobó", "Orocó", "Ouricuri", "Palmares", "Palmeirina", "Panelas", "Paranatama", "Parnamirim", "Passira", "Paudalho", "Paulista", "Pedra", "Pesqueira", "Petrolândia", "Petrolina", "Poção", "Pombos", "Primavera", "Quipapá", "Quixaba", "Recife", "Riacho das Almas", "Ribeirão", "Rio Formoso", "Sairé", "Salgadinho", "Salgueiro", "Saloá", "Sanharó", "Santa Cruz", "Santa Cruz da Baixa Verde", "Santa Cruz do Capibaribe", "Santa Filomena", "Santa Maria da Boa Vista", "Santa Maria do Cambucá", "Santa Terezinha", "São Benedito do Sul", "São Bento do Una", "São Caetano", "São João", "São Joaquim do Monte", "São José da Coroa Grande", "São José do Belmonte", "São José do Egito", "São Lourenço da Mata", "São Vicente Férrer", "Serra Talhada", "Serrita", "Sertânia", "Sirinhaém", "Moreilândia", "Solidão", "Surubim", "Tabira", "Tacaimbó", "Tacaratu", "Tamandaré", "Taquaritinga do Norte", "Terezinha", "Terra Nova", "Timbaúba", "Toritama", "Tracunhaém", "Trindade", "Triunfo", "Tupanatinga", "Tuparetama", "Venturosa", "Verdejante", "Vertente do Lério", "Vertentes", "Vicência", "Vitória de Santo Antão", "Xexéu"];

function normalizarTexto(txt) {
    if (!txt) return "";
    return String(txt).trim().toLowerCase().normalize("NFD").replace(/[\u0300-\u036f]/g, "");
}

// Navegação direta para um Município
window.irParaMunicipio = function(nomeMun) {
    if (!nomeMun) return;
    
    // Normaliza e busca correspondência na lista oficial
    const normBuscada = normalizarTexto(nomeMun);
    let munOficial = null;

    for (let i = 0; i < window.municipiosPernambuco.length; i++) {
        const m = window.municipiosPernambuco[i];
        const mNorm = normalizarTexto(m);
        if (mNorm === normBuscada) {
            munOficial = m;
            break;
        }
    }
    if (!munOficial) {
        for (let i = 0; i < window.municipiosPernambuco.length; i++) {
            const m = window.municipiosPernambuco[i];
            const mNorm = normalizarTexto(m);
            if (mNorm.includes(normBuscada) || normBuscada.includes(mNorm)) {
                munOficial = m;
                break;
            }
        }
    }
    if (!munOficial) munOficial = nomeMun;

    console.log("[Landing] Redirecionando para município:", munOficial);

    // Registra alvo pendente para inicialização caso o módulo de ficha ainda não esteja carregado
    window.municipioAlvoBusca = munOficial;

    // 1. Muda para a aba Municípios
    window.mudarAbaAurora('Municípios', null);

    // 2. Tenta selecionar se o módulo já estiver com o dropdown preenchido
    let tentativas = 0;
    const aplicarSelecao = function() {
        tentativas++;
        const $select = $('#ficha_f_municipio');
        if (!$select.length || $select.find('option').length <= 1) {
            if (tentativas < 40) {
                setTimeout(aplicarSelecao, 100);
            }
            return;
        }

        let valorEncontrado = null;
        const normAlvo = normalizarTexto(munOficial);
        $select.find('option').each(function() {
            const v = $(this).val();
            if (normalizarTexto(v) === normAlvo) {
                valorEncontrado = v;
                return false;
            }
        });

        if (valorEncontrado) {
            $select.val(valorEncontrado);
            if (typeof $select.selectpicker === 'function') {
                try {
                    $select.selectpicker('val', valorEncontrado);
                    $select.selectpicker('refresh');
                } catch(e) {}
            }
            if (typeof window.sincronizarBotaoFiltroMunicipio === 'function') {
                window.sincronizarBotaoFiltroMunicipio(valorEncontrado);
            }
            if (typeof window.carregarDadosFicha === 'function') {
                window.carregarDadosFicha(valorEncontrado);
            }
        }
    };

    setTimeout(aplicarSelecao, 150);
};

// Navegação direta para uma Região de Desenvolvimento (RD)
window.irParaRD = function(nomeRD) {
    if (!nomeRD) return;

    const normBuscada = normalizarTexto(nomeRD);
    let rdOficial = null;

    for (let i = 0; i < window.rdsPernambuco.length; i++) {
        const rd = window.rdsPernambuco[i];
        const rdNorm = normalizarTexto(rd);
        if (rdNorm === normBuscada || rdNorm.includes(normBuscada) || normBuscada.includes(rdNorm)) {
            rdOficial = rd;
            break;
        }
    }
    if (!rdOficial) rdOficial = nomeRD;

    console.log("[Landing] Redirecionando para RD:", rdOficial);
    window.rdAlvoBusca = rdOficial;

    window.mudarAbaAurora('Regiões', null);

    let tentativas = 0;
    const aplicarSelecaoRD = function() {
        tentativas++;
        const $select = $('#regioes_f_rd');
        if (!$select.length || $select.find('option').length <= 1) {
            if (tentativas < 40) {
                setTimeout(aplicarSelecaoRD, 100);
            }
            return;
        }

        const normAlvo = normalizarTexto(rdOficial);
        let valorEncontrado = null;

        $select.find('option').each(function() {
            const v = $(this).val();
            if (normalizarTexto(v) === normAlvo || normalizarTexto(v).includes(normAlvo) || normAlvo.includes(normalizarTexto(v))) {
                valorEncontrado = v;
                return false;
            }
        });

        if (valorEncontrado) {
            $select.val(valorEncontrado).trigger('change');
        }
    };

    setTimeout(aplicarSelecaoRD, 150);
};

// ==========================================================================
// CARREGAMENTO DINÂMICO DE MACROINDICADORES (df_indicadores_ufs)
// ==========================================================================
window.carregarDadosLanding = async function() {
    const grid = document.querySelector('.aurora-landing-kpis');
    const status = document.getElementById('landing_status');
    const retry = document.getElementById('landing_retry');
    if (!grid || !status || !retry || grid.dataset.loading) return;
    grid.dataset.loading = 'true';
    grid.setAttribute('aria-busy', 'true');
    status.textContent = 'Carregando indicadores…';
    retry.hidden = true;
    const cards = Array.from(grid.children);
    for (const card of cards) {
        card.querySelector('[id$="_val"]').textContent = '—';
        card.querySelector('[id$="_sub"]').textContent = '';
        card.querySelectorAll('[id*="_rank_"], #landing_pib_per_capita_badge').forEach(el => el.textContent = '');
        card.lastElementChild.hidden = true;
    }
    const basePath = window.basePath || '';

    // 1. Obtém os dados de indicadores da UF 'PE'
    let listaIndicadores = null;
    if (!grid.dataset.retry && window.dadosSocioAmbientaisUFs && Array.isArray(window.dadosSocioAmbientaisUFs['PE']) && window.dadosSocioAmbientaisUFs['PE'].length > 0) {
        listaIndicadores = window.dadosSocioAmbientaisUFs['PE'];
    } else {
        try {
            const res = await window.fetchSeguro(`${basePath}/api/ufs/data?uf=PE`);
            if (res && res.ok) {
                const json = await res.json();
                if (Array.isArray(json?.indicadores)) {
                    listaIndicadores = json.indicadores;
                    if (!window.dadosSocioAmbientaisUFs) window.dadosSocioAmbientaisUFs = {};
                    window.dadosSocioAmbientaisUFs['PE'] = json.indicadores;
                    if (json.benchmarks_regiao && (!window.benchmarksRegiaoUFs || window.benchmarksRegiaoUFs.length === 0)) {
                        window.benchmarksRegiaoUFs = json.benchmarks_regiao;
                    }
                }
            }
        } catch (e) {
            console.warn("[Landing] Aviso ao buscar dados de df_indicadores_ufs para a Landing Page:", e);
        }
    }

    const falha = !Array.isArray(listaIndicadores);
    if (falha) listaIndicadores = [];

    // Helper para buscar o registro mais recente de um indicador
    const buscarMaisRecente = function(siglas) {
        const siglasArr = Array.isArray(siglas) ? siglas : [siglas];
        const rows = listaIndicadores.filter(d =>
            siglasArr.includes(d?.sigla_indicador) &&
            String(d.valor ?? '').trim() !== '' && Number.isFinite(Number(d.valor))
        );
        if (rows.length === 0) return null;
        rows.sort((a, b) => Number(b.ano || 0) - Number(a.ano || 0));
        return rows[0];
    };

    // Helper para formatar números no padrão brasileiro
    const fmtNum = (val, maxDec = 0) => {
        const n = Number(val);
        if (isNaN(n)) return String(val);
        return n.toLocaleString('pt-BR', { maximumFractionDigits: maxDec, minimumFractionDigits: maxDec });
    };

    // 1. População Total
    const itemPop = buscarMaisRecente(['populacao_total', 'populacao']);
    if (itemPop) {
        const elVal = document.getElementById('landing_populacao_val');
        const elRankBr = document.getElementById('landing_populacao_rank_br');
        const elRankNe = document.getElementById('landing_populacao_rank_ne');

        if (elVal) elVal.textContent = fmtNum(itemPop.valor, 0);
        if (elRankBr && itemPop.rank_br) elRankBr.textContent = `${itemPop.rank_br}º no Brasil`;
        if (elRankNe && itemPop.rank_ne) elRankNe.textContent = `${itemPop.rank_ne}º no Nordeste`;
    }

    // 2. PIB Estadual
    const itemPibTot = buscarMaisRecente(['pib_total_reais', 'pib_total', 'pib']);
    if (itemPibTot) {
        const elVal = document.getElementById('landing_pib_total_val');
        const elRankNe = document.getElementById('landing_pib_total_rank_ne');

        const valBi = Number(itemPibTot.valor) / 1e9;
        if (elVal) elVal.textContent = `R$ ${valBi.toLocaleString('pt-BR', { minimumFractionDigits: 1, maximumFractionDigits: 1 })} Bi`;
        if (elRankNe && itemPibTot.rank_ne) {
            elRankNe.textContent = `${itemPibTot.rank_ne}º Maior do NE`;
        } else if (elRankNe && itemPibTot.rank_br) {
            elRankNe.textContent = `${itemPibTot.rank_br}º no Brasil`;
        }
    }

    // 3. PIB per Capita
    const itemPibCap = buscarMaisRecente(['pib_per_capita', 'pib_percapita']);
    if (itemPibCap) {
        const elVal = document.getElementById('landing_pib_per_capita_val');
        const elBadge = document.getElementById('landing_pib_per_capita_badge');

        if (elVal) elVal.textContent = `R$ ${fmtNum(Math.round(itemPibCap.valor), 0)}`;
        if (elBadge && itemPibCap.rank_ne) {
            elBadge.textContent = `${itemPibCap.rank_ne}º no Nordeste`;
        }
    }

    // 4. Área Territorial
    const itemArea = buscarMaisRecente(['area_total_ha', 'area_km2', 'area_territorial']);
    if (itemArea) {
        const elVal = document.getElementById('landing_area_territorial_val');

        let valKm2 = Number(itemArea.valor);
        if (itemArea.sigla_indicador === 'area_total_ha') {
            valKm2 = valKm2 / 100;
        }
        if (elVal) elVal.textContent = `${fmtNum(Math.round(valKm2), 0)} km²`;
    }

    // 5. Total de Municípios e RDs (sincronizados dinamicamente)
    if (window.municipiosPernambuco && window.municipiosPernambuco.length > 0) {
        const elMuns = document.getElementById('landing_total_municipios');
        const elMunsBadge = document.getElementById('landing_total_muns_badge');
        const totalMuns = window.municipiosPernambuco.filter(m => !m.toLowerCase().includes('noronha')).length;
        if (elMuns) elMuns.textContent = totalMuns;
        if (elMunsBadge) elMunsBadge.textContent = totalMuns;
    }
    if (window.rdsPernambuco && window.rdsPernambuco.length > 0) {
        const elRds = document.getElementById('landing_total_rds');
        const elRdsBadge = document.getElementById('landing_total_rds_badge');
        if (elRds) elRds.textContent = window.rdsPernambuco.length;
        if (elRdsBadge) elRdsBadge.textContent = window.rdsPernambuco.length;
    }

    const itens = { landing_populacao_val: itemPop, landing_pib_total_val: itemPibTot,
        landing_pib_per_capita_val: itemPibCap, landing_area_territorial_val: itemArea };
    const total = Object.values(itens).filter(Boolean).length;
    cards.forEach(card => {
        const item = itens[card.querySelector('[id$="_val"]').id];
        const ano = item?.ano;
        card.querySelector('[id$="_sub"]').textContent = !item ? 'Indisponível'
            : Number(ano) > 0 ? 'Referência em ' + ano : 'Ano não informado';
        card.lastElementChild.hidden = !item;
    });
    status.textContent = falha ? 'Não foi possível carregar os indicadores.'
        : !total ? 'Nenhum indicador disponível.'
        : total < cards.length ? 'Alguns indicadores estão indisponíveis.'
        : '';
    retry.hidden = total === cards.length;

    grid.setAttribute('aria-busy', 'false');
    if (retry.hidden) delete grid.dataset.retry;
    else grid.dataset.retry = 'true';
    delete grid.dataset.loading;
};

// Autocomplete em tempo real para a busca da Landing Page
window.inicializarAutocompleteLanding = function() {
    const input = document.getElementById("landing_search_input");
    const box = document.getElementById("landing_search_suggestions");
    if (!input || !box || input.dataset.autocompleteBound) return;
    input.dataset.autocompleteBound = "1";
    input.removeAttribute("onkeydown");

    let indiceAtivo = -1;

    const fechar = () => {
        input.setAttribute("aria-expanded", "false");
        input.removeAttribute("aria-activedescendant");
        box.classList.add("d-none");
        box.innerHTML = "";
        indiceAtivo = -1;
    };

    const selecionarItem = (tipo, nome) => {
        input.value = nome;
        fechar();
        if (tipo === "rd") {
            window.irParaRD(nome);
        } else {
            window.irParaMunicipio(nome);
        }
    };

    const renderizar = (termo) => {
        fechar();
        const norm = normalizarTexto(termo);
        if (!norm || norm.length < 2) {
            return;
        }

        const rds = (window.rdsPernambuco || [])
            .filter(r => normalizarTexto(r).includes(norm))
            .map(r => ({ tipo: "rd", nome: r }));

        const muns = (window.municipiosPernambuco || [])
            .filter(m => normalizarTexto(m).includes(norm))
            .sort((a, b) => {
                const aStarts = normalizarTexto(a).startsWith(norm) ? 0 : 1;
                const bStarts = normalizarTexto(b).startsWith(norm) ? 0 : 1;
                return aStarts - bStarts || a.localeCompare(b, "pt-BR");
            })
            .map(m => ({ tipo: "mun", nome: m }));

        const resultados = [...rds, ...muns]
            .sort((a, b) => Number(normalizarTexto(b.nome) === norm) - Number(normalizarTexto(a.nome) === norm))
            .slice(0, 8);
        input.setAttribute("aria-expanded", "true");
        if (resultados.length === 0) {
            box.innerHTML = '<div role="status" class="px-4 py-3 text-sm text-slate-600">Nenhum município ou região encontrado.</div>';
            box.classList.remove("d-none");
            indiceAtivo = -1;
            return;
        }

        box.innerHTML = resultados.map((item, idx) => {
            const badge = item.tipo === "rd"
                ? `<span class="badge bg-orange-100 text-orange-900 rounded-pill text-[10px] font-bold px-2 py-0.5">Região (RD)</span>`
                : `<span class="badge bg-slate-100 text-slate-700 rounded-pill text-[10px] font-bold px-2 py-0.5">Município</span>`;
            const icon = item.tipo === "rd" ? "icon-nav-regioes" : "icon-nav-municipios";
    const iconCls = item.tipo === "rd" ? "text-[#ff5a26]" : "text-slate-500";
            return `
                <button type="button" role="option" tabindex="-1" aria-selected="false" id="landing_option_${idx}" data-idx="${idx}" data-tipo="${item.tipo}" data-nome="${item.nome}"
                    class="w-100 text-start px-4 py-2.5 border-0 border-bottom border-slate-100 bg-white hover:bg-orange-50 d-flex align-items-center justify-content-between gap-2 text-xs font-bold text-slate-800 cursor-pointer transition-colors">
                    <span class="d-flex align-items-center gap-2">${window.auroraIcon(icon, iconCls)}${item.nome}</span>
                    ${badge}
                </button>`;
        }).join("");

        box.querySelectorAll("button[role='option']").forEach(btn => {
            btn.addEventListener("mousedown", e => e.preventDefault());
            btn.addEventListener("click", () => selecionarItem(btn.dataset.tipo, btn.dataset.nome));
        });

        box.classList.remove("d-none");
        indiceAtivo = -1;
    };

    input.addEventListener("input", () => renderizar(input.value));
    input.addEventListener("focus", () => { if (input.value.trim().length >= 2) renderizar(input.value); });
    window.executarBuscaLanding = () => {
        if (box.classList.contains("d-none")) renderizar(input.value);
        const escolhido = box.querySelector('[aria-selected="true"]') || box.querySelector('[role="option"]');
        if (escolhido) selecionarItem(escolhido.dataset.tipo, escolhido.dataset.nome);
        else input.focus();
    };

    input.addEventListener("keydown", e => {
        if (e.isComposing) return;
        if (e.key === "Escape" || e.key === "Tab") {
            fechar();
            return;
        }
        if (e.key === "Enter") {
            e.preventDefault();
            window.executarBuscaLanding();
            return;
        }
        if (e.key !== "ArrowDown" && e.key !== "ArrowUp") return;
        if (box.classList.contains("d-none")) renderizar(input.value);
        const items = box.querySelectorAll('[role="option"]');
        if (!items.length) return;
        e.preventDefault();
        indiceAtivo = e.key === "ArrowDown" ? (indiceAtivo + 1) % items.length
            : indiceAtivo <= 0 ? items.length - 1 : indiceAtivo - 1;
        items.forEach((el, i) => el.setAttribute("aria-selected", String(i === indiceAtivo)));
        const ativo = items[indiceAtivo];
        input.setAttribute("aria-activedescendant", ativo.id);
        ativo.scrollIntoView({ block: "nearest" });
    });

    input.addEventListener("blur", e => {
        if (e.relatedTarget?.id !== "btn_executar_busca_landing" && !box.contains(e.relatedTarget)) fechar();
    });
    document.addEventListener("click", (e) => {
        if (!input.contains(e.target) && !box.contains(e.target) && !e.target.closest("#btn_executar_busca_landing")) {
            fechar();
        }
    });
};

// Inicialização automática ao carregar o script ou DOM
if (document.readyState === 'loading') {
    document.addEventListener('DOMContentLoaded', function() {
        window.inicializarAutocompleteLanding();
        if (typeof window.carregarDadosLanding === 'function') {
            window.carregarDadosLanding();
        }
    });
} else {
    window.inicializarAutocompleteLanding();
    if (typeof window.carregarDadosLanding === 'function') {
        window.carregarDadosLanding();
    }
}
