// www/js/economia_regional.js
// Módulo de Economia Regional por RD (QL, HHI, Shift-Share e Base Setorial RAIS/MTE 2015–2025)
(function () {
    'use strict';

    const STATE = {
        rd: 'Agreste Central',
        tipoRecorte: 'rd',
        ano: 2025,
        referencia: 'PE',
        janela: '5a',
        anoFim: 2025,
        massaCritica: true,
        filtros: null,
        dadosAtual: null,
        cacheRD: {},
        cacheResumoMun: {},
        charts: {
            ql: null,
            hhiComp: null,
            hhiSerie: null,
            ss: null,
            compHHI: null,
            compSS: null
        },
        sortQL: { col: 'ql', asc: false },
        buscaQL: '',
        sortSS: { col: 'delta_total', asc: false },
        buscaSS: '',
        carregadoParaChave: null
    };

    function apiUrl(path) {
        const base = (window.basePath || '').replace(/\/+$/, '');
        return `${base}/api${path}`.replace(/\/+/g, '/');
    }

    async function fetchJsonResiliente(path) {
        const u1 = apiUrl(path);
        const u2 = `api${path}`.replace(/\/+/g, '/');
        try {
            let res = await (window.fetchSeguro ? window.fetchSeguro(u1) : fetch(u1));
        if ((!res || !res.ok) && new URL(u1, document.baseURI).href !== new URL(u2, document.baseURI).href) {
                res = await (window.fetchSeguro ? window.fetchSeguro(u2) : fetch(u2));
            }
            if (res && res.ok) return await res.json();
        } catch (e) {
            console.warn('[Economia Regional] Falha na requisição:', path, e);
        }
        return null;
    }

    function esc(str) {
        return String(str == null ? '' : str)
            .replace(/&/g, '&amp;')
            .replace(/</g, '&lt;')
            .replace(/>/g, '&gt;')
            .replace(/"/g, '&quot;');
    }

    function fmtInt(v) {
        const n = Number(v);
        if (!isFinite(n)) return '-';
        return Math.round(n).toLocaleString('pt-BR');
    }

    function fmtDec(v, dec = 2) {
        const n = Number(v);
        if (!isFinite(n)) return '-';
        return n.toLocaleString('pt-BR', { minimumFractionDigits: dec, maximumFractionDigits: dec });
    }

    function fmtPct(v, dec = 1) {
        const n = Number(v);
        if (!isFinite(n)) return '-';
        return (n * 100).toLocaleString('pt-BR', { minimumFractionDigits: dec, maximumFractionDigits: dec }) + '%';
    }

    function fmtSinalInt(v) {
        const n = Number(v);
        if (!isFinite(n)) return '-';
        const r = Math.round(n);
        const prefix = r > 0 ? '+' : '';
        return prefix + r.toLocaleString('pt-BR');
    }

    function fmtMoedaCompacta(v) {
        const n = Number(v);
        if (!isFinite(n) || n === 0) return 'R$ -';
        const abs = Math.abs(n);
        const sinal = n < 0 ? '-' : '';
        if (abs >= 1e9) return `${sinal}R$ ${(abs / 1e9).toLocaleString('pt-BR', { minimumFractionDigits: 2, maximumFractionDigits: 2 })} Bi`;
        if (abs >= 1e6) return `${sinal}R$ ${(abs / 1e6).toLocaleString('pt-BR', { minimumFractionDigits: 1, maximumFractionDigits: 1 })} Mi`;
        if (abs >= 1e3) return `${sinal}R$ ${(abs / 1e3).toLocaleString('pt-BR', { maximumFractionDigits: 0 })} mil`;
        return `${sinal}R$ ${abs.toLocaleString('pt-BR', { maximumFractionDigits: 0 })}`;
    }

    function rotuloCurto(texto) {
        const nome = texto.replace(/^(\d+) · /, '$1 ');
        if (nome.length <= 14) return nome;
        const corte = nome.lastIndexOf(' ', 14);
        return corte > 0 ? nome.slice(0, corte) + '\n' + nome.slice(corte + 1) : nome;
    }

    async function garantirFiltros() {
        if (STATE.filtros) return STATE.filtros;
        const data = await fetchJsonResiliente('/economia-regional/filtros');
        if (!data?.error && Array.isArray(data?.anos) && data.anos.length &&
            Array.isArray(data.janelas) && data.janelas.some(j => j.periodos?.length)) {
            STATE.filtros = data;
            popularSelectsFiltros();
        }
        return STATE.filtros;
    }

    function popularSelectsFiltros() {
        if (!STATE.filtros) return;
        const selAno = document.getElementById('eco_sel_ano');
        if (selAno && Array.isArray(STATE.filtros.anos)) {
            selAno.innerHTML = STATE.filtros.anos.map(a => `<option value="${a}">${a}</option>`).join('');
            selAno.value = String(STATE.ano);
        }
        const selJan = document.getElementById('eco_sel_janela');
        if (selJan) selJan.value = STATE.janela;
        atualizarSelectAnoFim();
        atualizarBotoesRef();
    }

    function atualizarSelectAnoFim() {
        const selFim = document.getElementById('eco_sel_ano_fim');
        if (!selFim || !STATE.filtros || !Array.isArray(STATE.filtros.janelas)) return;
        const jObj = STATE.filtros.janelas.find(j => j.key === STATE.janela) || STATE.filtros.janelas[STATE.filtros.janelas.length - 1];
        if (!jObj || !Array.isArray(jObj.periodos)) return;
        selFim.innerHTML = jObj.periodos.map(p => `<option value="${p.ano_fim}">${p.label}</option>`).join('');
        const valido = jObj.periodos.some(p => Number(p.ano_fim) === Number(STATE.anoFim));
        if (!valido && jObj.periodos.length) {
            STATE.anoFim = Number(jObj.periodos[0].ano_fim);
        }
        selFim.value = String(STATE.anoFim);
    }

    function atualizarBotoesRef() {
        const btnPE = document.getElementById('eco_btn_ref_pe');
        const btnBR = document.getElementById('eco_btn_ref_br');
        if (!btnPE || !btnBR) return;
        const isPE = STATE.referencia === 'PE';
        btnPE.setAttribute('aria-pressed', String(isPE));
        btnBR.setAttribute('aria-pressed', String(!isPE));
        btnPE.style.background = isPE ? '#ff5a26' : 'transparent';
        btnPE.className = `btn btn-sm rounded-lg font-bold text-xs px-2.5 py-1 ${isPE ? 'text-white' : 'text-slate-700'}`;
        btnBR.style.background = !isPE ? '#ff5a26' : 'transparent';
        btnBR.className = `btn btn-sm rounded-lg font-bold text-xs px-2.5 py-1 ${!isPE ? 'text-white' : 'text-slate-700'}`;
    }

    // Ponto de entrada chamado por regioes.js (somente quando a seção entra na viewport ou é solicitada)
    window.carregarDesenvolvimentoRegionalRD = async function (rd, tipoRecorte, forcar = false) {
        STATE.tipoRecorte = tipoRecorte || 'rd';
        if (rd) STATE.rd = rd;

        const aviso = document.getElementById('eco_rd_aviso_nao_rd');
        const conteudo = document.getElementById('eco_rd_conteudo');
        if (STATE.tipoRecorte !== 'rd') {
            if (aviso) aviso.classList.remove('d-none');
            if (conteudo) conteudo.classList.add('d-none');
            return;
        }
        if (aviso) aviso.classList.add('d-none');
        if (conteudo) conteudo.classList.remove('d-none');

        const chave = `${STATE.rd}|${STATE.ano}|${STATE.referencia}|${STATE.janela}|${STATE.anoFim}|${STATE.massaCritica}`;
        if (!forcar && STATE.carregadoParaChave === chave && STATE.dadosAtual && !conteudo.dataset.estado) {
            redimensionarChartsEco();
            return;
        }

        await window.consultarPainelRD('eco_rd_conteudo', 'os indicadores econômicos', async () => {
            if (!await garantirFiltros()) return null;
            if (STATE.cacheRD[chave]) return STATE.cacheRD[chave];
            const qs = new URLSearchParams({
                rd: STATE.rd,
                ano: String(STATE.ano),
                referencia: STATE.referencia,
                janela: STATE.janela,
                ano_fim: String(STATE.anoFim),
                massa_critica: STATE.massaCritica ? 'true' : 'false'
            }).toString();

            const data = await fetchJsonResiliente(`/economia-regional/rd?${qs}`);
            if (!data || data.error) return null;
            return data.ql?.length || data.hhi_serie?.length || data.shift_share?.length ? data : [];
        }, data => {
            STATE.dadosAtual = data;
            renderizarTudoEco(data);
            STATE.cacheRD[chave] = data;
            STATE.carregadoParaChave = chave;
        }, () => window.carregarDesenvolvimentoRegionalRD(STATE.rd, STATE.tipoRecorte, true));
    };

    window.ecoSetReferencia = function (ref) {
        STATE.referencia = ref === 'BR' ? 'BR' : 'PE';
        atualizarBotoesRef();
        window.carregarDesenvolvimentoRegionalRD(STATE.rd, STATE.tipoRecorte, true);
    };

    window.ecoSetAno = function (ano) {
        STATE.ano = parseInt(ano, 10) || 2025;
        window.carregarDesenvolvimentoRegionalRD(STATE.rd, STATE.tipoRecorte, true);
    };

    window.ecoSetJanela = function (janela) {
        STATE.janela = janela || '5a';
        atualizarSelectAnoFim();
        window.carregarDesenvolvimentoRegionalRD(STATE.rd, STATE.tipoRecorte, true);
    };

    window.ecoSetAnoFim = function (anoFim) {
        STATE.anoFim = parseInt(anoFim, 10) || 2025;
        window.carregarDesenvolvimentoRegionalRD(STATE.rd, STATE.tipoRecorte, true);
    };

    window.ecoSetMassaCritica = function (ativo) {
        STATE.massaCritica = !!ativo;
        window.carregarDesenvolvimentoRegionalRD(STATE.rd, STATE.tipoRecorte, true);
    };

    function renderizarTudoEco(data) {
        if (!data) return;
        const k = data.kpis || {};

        // Alerta eSocial
        const alertaEl = document.getElementById('eco_alerta_esocial');
        if (alertaEl) alertaEl.classList.toggle('d-none', !data.alerta_esocial);

        // KPIs (4 cards, massa salarial real como subtítulo do card de vínculos)
        const setTxt = (id, txt) => { const el = document.getElementById(id); if (el) el.textContent = txt; };
        setTxt('eco_kpi_vinculos', fmtInt(k.vinculos_ativos));
        setTxt('eco_kpi_massa_real_sub', `Massa salarial real (IPCA 2026): ${fmtMoedaCompacta(k.massa_salarial_real)}`);
        setTxt('eco_kpi_vinculos_footer', `RAIS/MTE • 31/12/${data.ano}`);

        setTxt('eco_kpi_n_setores', fmtInt(k.n_setores));
        setTxt('eco_kpi_n_setores_footer', `${fmtDec((k.n_setores / 87) * 100, 1)}% das divisões CNAE 2.0`);

        setTxt('eco_kpi_hhi_norm', fmtDec(k.hhi_norm, 4));
        setTxt('eco_kpi_hhi_rank', k.rank_hhi_pe ? `${k.rank_hhi_pe}ª mais concentrada de ${k.total_rds || 12} RDs` : 'Comparativo estadual');

        setTxt('eco_kpi_setores_esp', fmtInt(k.setores_especializados));
        setTxt('eco_kpi_setores_esp_sub', `Ref. ${data.referencia} • ${data.massa_critica ? 'com massa crítica' : 'todos os setores'}`);
        setTxt('eco_kpi_setores_esp_footer', `${fmtInt(k.setores_especializados_mc)} com massa crítica (≥100 vínc. e ≥0,5%)`);

        setTxt('eco_hhi_ano_lbl', String(data.ano));
        setTxt('eco_ql_badge_info', `Ref. ${data.referencia} (${data.ano}) • Linha base: QL = 1,00`);

        renderizarChartQL(data);
        renderizarTabelaQL();
        renderizarChartHHIComp(data);
        renderizarChartHHISerie(data);
        renderizarChartShiftShare(data);
        renderizarTabelaSS();
        window.renderizarOrientacoesDesenvolvimentoRegional(data.rd, data.orientacoes);
    }

    function garantirChart(key, domId) {
        const dom = document.getElementById(domId);
        if (!dom || typeof echarts === 'undefined') return null;
        if (STATE.charts[key] && STATE.charts[key].getDom() !== dom) {
            STATE.charts[key].dispose();
            STATE.charts[key] = null;
        }
        if (!STATE.charts[key]) {
            STATE.charts[key] = echarts.init(dom);
        }
        return STATE.charts[key];
    }

    function graficoVazio(chart, texto) {
        chart.setOption({
            title: { text: texto, left: 'center', top: 'middle', textStyle: { color: '#475569', fontSize: 12 } }
        }, true);
    }

    function exibirGraficoRegional(chart, opcoes) {
        const id = chart.getDom().id;
        const serie = id === 'eco_chart_hhi_serie';
        const saldo = id === 'eco_chart_ss';
        const estreito = {};
        opcoes.animation = !matchMedia('(prefers-reduced-motion: reduce)').matches;
        opcoes.tooltip.confine = true;
        opcoes.tooltip.extraCssText = 'max-width: min(90%, 310px); white-space: normal; overflow-wrap: anywhere;';
        if (serie) {
            opcoes.grid.top = 36;
            opcoes.grid.bottom = 62;
            opcoes.legend.orient = 'horizontal';
            opcoes.xAxis.axisLabel.hideOverlap = true;
            estreito.legend = { orient: 'vertical', left: 'center', bottom: 0 };
        } else {
            const largura = opcoes.grid.left - 12;
            Object.assign(opcoes.yAxis.axisLabel, {
                width: largura, overflow: 'truncate', interval: 0, formatter: valor => valor
            });
            opcoes.xAxis.axisLabel.hideOverlap = true;
            opcoes.grid.bottom = 44;
            estreito.grid = { left: '36%' };
            estreito.yAxis = { axisLabel: { width: 84, fontSize: 10, lineHeight: 12, formatter: rotuloCurto } };
            estreito.xAxis = { splitNumber: 3 };
            if (saldo) {
                Object.assign(opcoes.legend, { width: 'auto', formatter: nome => nome });
                opcoes.grid.top = 66;
                opcoes.grid.right = 40;
                Object.assign(opcoes.xAxis, { name: 'Vínculos formais', nameLocation: 'middle', nameGap: 26 });
                estreito.legend = {
                    itemWidth: 12, itemHeight: 9, left: 'center', width: 230,
                    formatter: nome => nome.replace('Efeito ', '').replace('Estrutural (Mix)', 'Estrutural').replace('Δ Total (Líquido)', 'Saldo')
                };
                estreito.grid.top = 60;
            }
        }
        chart.setOption({
            baseOption: opcoes,
            media: [
                { query: { maxWidth: 510 }, option: estreito },
                { option: { grid: opcoes.grid, legend: opcoes.legend, yAxis: opcoes.yAxis, xAxis: opcoes.xAxis } }
            ]
        }, true);
    }

    function renderizarChartQL(data) {
        const chart = garantirChart('ql', 'eco_chart_ql');
        if (!chart) return;
        const rows = (data.ql || []).slice(0, 15).reverse();
        if (!rows.length) return graficoVazio(chart, 'Sem setores para este filtro');

        const labels = rows.map(r => `${r.setor} · ${r.nm_setor}`);
        const vals = rows.map(r => ({
            value: Number(r.ql),
            raw: r,
            itemStyle: { color: Number(r.ql) >= 1 ? '#ff5a26' : '#64748b' }
        }));

        exibirGraficoRegional(chart, {
            tooltip: {
                trigger: 'axis',
                axisPointer: { type: 'shadow' },
                formatter: (params) => {
                    const p = params[0];
                    const r = p && p.data && p.data.raw;
                    if (!r) return '';
                    return `
                        <div style="max-width:280px;white-space:normal;font-size:12px;">
                          <strong>${esc(r.setor)} — ${esc(r.nm_setor)}</strong><br/>
                          QL (${esc(data.referencia)}): <strong>${fmtDec(r.ql, 2)}</strong><br/>
                          Vínculos: <strong>${fmtInt(r.valor)}</strong><br/>
                          Part. RD: ${fmtPct(r.part_rd, 2)} | Part. ${esc(data.referencia)}: ${fmtPct(r.part_ref, 2)}<br/>
                          Massa crítica: <strong>${r.flag_massa_critica ? 'Sim' : 'Não'}</strong>
                        </div>`;
                }
            },
            grid: { left: 195, right: 48, top: 18, bottom: 32 },
            xAxis: {
                type: 'value',
                name: `QL (${data.referencia})`,
                nameLocation: 'middle',
                nameGap: 26,
                axisLabel: { fontSize: 11, formatter: (v) => fmtDec(v, 1) },
                splitLine: { lineStyle: { color: '#f1f5f9' } }
            },
            yAxis: {
                type: 'category',
                data: labels,
                axisLabel: { fontSize: 10.5, color: '#334155' },
                axisLine: { lineStyle: { color: '#cbd5e1' } }
            },
            series: [
                {
                    type: 'bar',
                    barWidth: 4,
                    data: vals,
                    itemStyle: { borderRadius: [0, 2, 2, 0] },
                    markLine: {
                        symbol: 'none',
                        silent: true,
                        lineStyle: { color: '#0c2854', type: 'dashed', width: 1.5 },
                        label: { formatter: 'QL = 1', position: 'insideEndTop', color: '#0c2854', fontWeight: 'bold', fontSize: 10 },
                        data: [{ xAxis: 1 }]
                    }
                },
                {
                    type: 'scatter',
                    symbolSize: 10,
                    data: vals,
                    label: {
                        show: true,
                        position: 'right',
                        fontSize: 10,
                        fontWeight: 'bold',
                        color: '#334155',
                        formatter: (p) => fmtDec(p.value, 2)
                    }
                }
            ]
        });
    }

    function renderizarTabelaQL() {
        const tbody = document.getElementById('eco_tbody_ql');
        const cntEl = document.getElementById('eco_ql_contador');
        if (!tbody || !STATE.dadosAtual) return;

        let rows = (STATE.dadosAtual.ql || []).slice();
        if (STATE.buscaQL) {
            const q = STATE.buscaQL.toLowerCase();
            rows = rows.filter(r =>
                String(r.setor).toLowerCase().includes(q) ||
                String(r.nm_setor).toLowerCase().includes(q)
            );
        }

        const { col, asc } = STATE.sortQL;
        rows.sort((a, b) => {
            const va = a[col], vb = b[col];
            if (typeof va === 'string') return asc ? va.localeCompare(vb, 'pt-BR') : vb.localeCompare(va, 'pt-BR');
            if (typeof va === 'boolean') return asc ? (va === vb ? 0 : va ? 1 : -1) : (va === vb ? 0 : va ? -1 : 1);
            return asc ? (Number(va) - Number(vb)) : (Number(vb) - Number(va));
        });

        if (cntEl) cntEl.textContent = `${rows.length} ${rows.length === 1 ? 'setor' : 'setores'}`;

        if (!rows.length) {
            tbody.innerHTML = '<tr><td colspan="6" class="text-center text-slate-400 py-3">Nenhum setor encontrado.</td></tr>';
            return;
        }

        tbody.innerHTML = rows.map(r => {
            const esp = Number(r.ql) >= 1;
            const badgeQL = esp
                ? `<span class="badge bg-orange-50 text-[#c2410c] border border-orange-200 font-bold">${fmtDec(r.ql, 2)}</span>`
                : `<span class="text-slate-600">${fmtDec(r.ql, 2)}</span>`;
            const badgeMC = r.flag_massa_critica
                ? '<span class="badge bg-emerald-50 text-emerald-700 border border-emerald-200 rounded-pill text-[10px]">Sim</span>'
                : '<span class="badge bg-slate-100 text-slate-500 rounded-pill text-[10px]">Nicho</span>';
            return `
                <tr>
                    <td class="fw-semibold text-slate-800"><span class="text-slate-400 me-1">${esc(r.setor)}</span>${esc(r.nm_setor)}</td>
                    <td class="text-end">${fmtInt(r.valor)}</td>
                    <td class="text-end">${fmtPct(r.part_rd, 2)}</td>
                    <td class="text-end text-slate-500">${fmtPct(r.part_ref, 2)}</td>
                    <td class="text-end">${badgeQL}</td>
                    <td class="text-center">${badgeMC}</td>
                </tr>`;
        }).join('');
    }

    window.ecoFiltrarTabelaQL = function (txt) {
        STATE.buscaQL = String(txt || '').trim();
        renderizarTabelaQL();
    };

    window.ecoOrdenarTabelaQL = function (col) {
        if (STATE.sortQL.col === col) STATE.sortQL.asc = !STATE.sortQL.asc;
        else { STATE.sortQL.col = col; STATE.sortQL.asc = (col === 'nm_setor'); }
        renderizarTabelaQL();
    };

    function renderizarChartHHIComp(data) {
        const chart = garantirChart('hhiComp', 'eco_chart_hhi_comp');
        if (!chart) return;
        const rows = (data.hhi_comparativo || []).slice().reverse();
        if (!rows.length) return graficoVazio(chart, 'Sem dados para comparar');
        exibirGraficoRegional(chart, {
            tooltip: {
                trigger: 'axis',
                axisPointer: { type: 'shadow' },
                formatter: (params) => {
                    const p = params[0];
                    const r = p && p.data && p.data.raw;
                    if (!r) return '';
                    return `
                        <div style="font-size:12px;">
                          <strong>${esc(r.rd)}</strong><br/>
                          HHI Normalizado: <strong>${fmtDec(r.hhi_norm, 4)}</strong><br/>
                          HHI Bruto: ${fmtDec(r.hhi, 4)}<br/>
                          Setores ativos: <strong>${fmtInt(r.n_setores)}</strong> de 87
                        </div>`;
                }
            },
            grid: { left: 150, right: 48, top: 12, bottom: 28 },
            xAxis: {
                name: 'HHI normalizado (0 a 1)', nameLocation: 'middle', nameGap: 26,
                type: 'value',
                axisLabel: { fontSize: 10.5, formatter: (v) => fmtDec(v, 2) },
                splitLine: { lineStyle: { color: '#f1f5f9' } }
            },
            yAxis: {
                type: 'category',
                data: rows.map(r => r.rd),
                axisLabel: { fontSize: 10.5, color: '#334155' }
            },
            series: [{
                type: 'bar',
                barMaxWidth: 18,
                data: rows.map(r => ({
                    value: Number(r.hhi_norm),
                    raw: r,
                    itemStyle: {
                        color: r.ativa ? '#ff5a26' : '#0c2854',
                        opacity: r.ativa ? 1 : 0.72,
                        borderRadius: [0, 4, 4, 0]
                    }
                })),
                label: {
                    show: true,
                    position: 'right',
                    fontSize: 10,
                    color: '#334155',
                    formatter: (p) => fmtDec(p.value, 3)
                }
            }]
        });
    }

    function renderizarChartHHISerie(data) {
        const chart = garantirChart('hhiSerie', 'eco_chart_hhi_serie');
        if (!chart) return;
        const serie = data.hhi_serie || [];
        if (!serie.length) return graficoVazio(chart, 'Sem série histórica');
        exibirGraficoRegional(chart, {
            tooltip: {
                trigger: 'axis',
                formatter: (params) => {
                    if (!params || !params.length) return '';
                    const idx = params[0].dataIndex;
                    const r = serie[idx];
                    if (!r) return '';
                    return `
                        <div style="font-size:12px;">
                          <strong>${esc(data.rd)} — ${r.ano}</strong><br/>
                          HHI Normalizado: <strong>${fmtDec(r.hhi_norm, 4)}</strong><br/>
                          Setores ativos: <strong>${fmtInt(r.n_setores)}</strong>
                        </div>`;
                }
            },
            legend: { bottom: 0, textStyle: { fontSize: 11 } },
            grid: { left: 48, right: 46, top: 20, bottom: 42 },
            xAxis: {
                type: 'category',
                data: serie.map(r => String(r.ano)),
                axisLabel: { fontSize: 10.5 }
            },
            yAxis: [
                {
                    type: 'value',
                    name: 'HHI norm.',
                    nameTextStyle: { fontSize: 10, color: '#64748b' },
                    axisLabel: { fontSize: 10.5, formatter: (v) => fmtDec(v, 2) },
                    splitLine: { lineStyle: { color: '#f1f5f9' } }
                },
                {
                    type: 'value',
                    name: 'Setores',
                    nameTextStyle: { fontSize: 10, color: '#64748b' },
                    min: (v) => Math.max(0, Math.floor(v.min - 5)),
                    max: 87,
                    axisLabel: { fontSize: 10.5 },
                    splitLine: { show: false }
                }
            ],
            series: [
                {
                    name: 'HHI Normalizado',
                    type: 'line',
                    smooth: true,
                    symbolSize: 7,
                    itemStyle: { color: '#c2410c' },
                    areaStyle: { color: 'rgba(255, 90, 38, 0.12)' },
                    data: serie.map(r => Number(r.hhi_norm))
                },
                {
                    name: 'Setores Ativos',
                    type: 'line',
                    yAxisIndex: 1,
                    smooth: true,
                    symbolSize: 6,
                    lineStyle: { type: 'dashed', color: '#0c2854' },
                    itemStyle: { color: '#0c2854' },
                    data: serie.map(r => Number(r.n_setores))
                }
            ]
        });
    }

    function renderizarChartShiftShare(data) {
        const pillsEl = document.getElementById('eco_ss_totais_pills');
        const tot = data.shift_share_totais || {};
        if (pillsEl) {
            const clsDelta = Number(tot.delta_total) >= 0 ? 'bg-emerald-50 text-emerald-800 border-emerald-200' : 'bg-rose-50 text-rose-800 border-rose-200';
            const clsComp = Number(tot.ef_competitivo) >= 0 ? 'bg-orange-50 text-[#c2410c] border-orange-200' : 'bg-slate-100 text-slate-700 border-slate-200';
            pillsEl.innerHTML = `
                <span class="badge bg-slate-100 text-slate-700 border border-slate-200 rounded-pill px-2.5 py-1 font-bold">${data.ano_ini || ''}–${data.ano_fim} (${esc(data.referencia)})</span>
                <span class="badge ${clsDelta} border rounded-pill px-2.5 py-1 font-bold">Δ Total: ${fmtSinalInt(tot.delta_total)}</span>
                <span class="badge ${clsComp} border rounded-pill px-2.5 py-1 font-bold">Ef. Competitivo: ${fmtSinalInt(tot.ef_competitivo)}</span>
            `;
        }

        const chart = garantirChart('ss', 'eco_chart_ss');
        if (!chart) return;

        const all = (data.shift_share || []).slice();
        const ganhos = all.filter(r => Number(r.delta_total) > 0).sort((a, b) => Number(b.delta_total) - Number(a.delta_total)).slice(0, 8);
        const perdas = all.filter(r => Number(r.delta_total) < 0).sort((a, b) => Number(a.delta_total) - Number(b.delta_total)).slice(0, 6);
        const selecionados = [...ganhos, ...perdas.reverse()].reverse();

        if (!selecionados.length) {
            if (!all.length && pillsEl) pillsEl.replaceChildren();
            return graficoVazio(chart, all.length ? 'Sem variação no período' : 'Sem dados para o período');
        }

        const labels = selecionados.map(r => `${r.setor} · ${r.nm_setor}`);
        const refLabel = data.referencia === 'BR' ? 'Efeito Nacional (BR)' : 'Efeito Estadual (PE)';

        exibirGraficoRegional(chart, {
            tooltip: {
                trigger: 'axis',
                axisPointer: { type: 'shadow' },
                formatter: (params) => {
                    if (!params || !params.length) return '';
                    const r = selecionados[params[0].dataIndex];
                    if (!r) return '';
                    const badges = [
                        r.flag_novo_setor ? '<span style="color:#15803d;font-weight:700;">[Novo setor]</span>' : '',
                        r.flag_setor_extinto ? '<span style="color:#b91c1c;font-weight:700;">[Setor extinto]</span>' : ''
                    ].filter(Boolean).join(' ');
                    return `
                        <div style="max-width:300px;white-space:normal;font-size:12px;">
                          <strong>${esc(r.setor)} — ${esc(r.nm_setor)}</strong> ${badges}<br/>
                          ${data.ano_ini}: <strong>${fmtInt(r.val_ini)}</strong> → ${data.ano_fim}: <strong>${fmtInt(r.val_fim)}</strong><br/>
                          Δ Total: <strong>${fmtSinalInt(r.delta_total)}</strong><br/>
                          • ${refLabel}: ${fmtSinalInt(r.ef_estadual)}<br/>
                          • Efeito Estrutural (Mix): ${fmtSinalInt(r.ef_estrutural)}<br/>
                          • Efeito Competitivo: <strong>${fmtSinalInt(r.ef_competitivo)}</strong>
                        </div>`;
                }
            },
            legend: { top: 0, textStyle: { fontSize: 11 } },
            grid: { left: 215, right: 32, top: 34, bottom: 26 },
            xAxis: {
                type: 'value',
                axisLabel: { fontSize: 10.5, formatter: (v) => fmtInt(v) },
                splitLine: { lineStyle: { color: '#f1f5f9' } }
            },
            yAxis: {
                type: 'category',
                data: labels,
                axisLabel: { fontSize: 10.5, color: '#334155' }
            },
            series: [
                {
                    name: refLabel,
                    type: 'bar',
                    stack: 'ss',
                    itemStyle: { color: '#0c2854' },
                    data: selecionados.map(r => Math.round(Number(r.ef_estadual)))
                },
                {
                    name: 'Efeito Estrutural (Mix)',
                    type: 'bar',
                    stack: 'ss',
                    itemStyle: { color: '#0f766e' },
                    data: selecionados.map(r => Math.round(Number(r.ef_estrutural)))
                },
                {
                    name: 'Efeito Competitivo',
                    type: 'bar',
                    stack: 'ss',
                    itemStyle: { color: '#ff5a26' },
                    data: selecionados.map(r => Math.round(Number(r.ef_competitivo)))
                },
                {
                    name: 'Δ Total (Líquido)',
                    type: 'scatter',
                    symbol: 'diamond',
                    symbolSize: 8,
                    itemStyle: { color: '#0f172a', borderColor: '#ffffff', borderWidth: 1.5 },
                    data: selecionados.map(r => Math.round(Number(r.delta_total)))
                }
            ]
        });
    }

    function renderizarTabelaSS() {
        const tbody = document.getElementById('eco_tbody_ss');
        const cntEl = document.getElementById('eco_ss_contador');
        if (!tbody || !STATE.dadosAtual) return;

        let rows = (STATE.dadosAtual.shift_share || []).slice();
        if (STATE.buscaSS) {
            const q = STATE.buscaSS.toLowerCase();
            rows = rows.filter(r =>
                String(r.setor).toLowerCase().includes(q) ||
                String(r.nm_setor).toLowerCase().includes(q)
            );
        }

        const { col, asc } = STATE.sortSS;
        rows.sort((a, b) => {
            const va = a[col], vb = b[col];
            if (typeof va === 'string') return asc ? va.localeCompare(vb, 'pt-BR') : vb.localeCompare(va, 'pt-BR');
            return asc ? (Number(va) - Number(vb)) : (Number(vb) - Number(va));
        });

        if (cntEl) cntEl.textContent = `${rows.length} ${rows.length === 1 ? 'setor' : 'setores'}`;

        if (!rows.length) {
            tbody.innerHTML = '<tr><td colspan="7" class="text-center text-slate-400 py-3">Nenhum setor encontrado.</td></tr>';
            return;
        }

        tbody.innerHTML = rows.map(r => {
            const badges = [
                r.flag_novo_setor ? '<span class="badge bg-emerald-50 text-emerald-700 border border-emerald-200 rounded-pill ms-1 text-[9px]">Novo setor</span>' : '',
                r.flag_setor_extinto ? '<span class="badge bg-rose-50 text-rose-700 border border-rose-200 rounded-pill ms-1 text-[9px]">Setor extinto</span>' : ''
            ].join('');
            const clsDelta = Number(r.delta_total) >= 0 ? 'text-emerald-700 fw-bold' : 'text-rose-700 fw-bold';
            const clsComp = Number(r.ef_competitivo) >= 0 ? 'text-[#c2410c] fw-semibold' : 'text-slate-600';
            return `
                <tr>
                    <td class="fw-semibold text-slate-800"><span class="text-slate-400 me-1">${esc(r.setor)}</span>${esc(r.nm_setor)}${badges}</td>
                    <td class="text-end">${fmtInt(r.val_ini)}</td>
                    <td class="text-end">${fmtInt(r.val_fim)}</td>
                    <td class="text-end ${clsDelta}">${fmtSinalInt(r.delta_total)}</td>
                    <td class="text-end text-slate-600">${fmtSinalInt(r.ef_estadual)}</td>
                    <td class="text-end text-slate-600">${fmtSinalInt(r.ef_estrutural)}</td>
                    <td class="text-end ${clsComp}">${fmtSinalInt(r.ef_competitivo)}</td>
                </tr>`;
        }).join('');
    }

    window.ecoFiltrarTabelaSS = function (txt) {
        STATE.buscaSS = String(txt || '').trim();
        renderizarTabelaSS();
    };

    window.ecoOrdenarTabelaSS = function (col) {
        if (STATE.sortSS.col === col) STATE.sortSS.asc = !STATE.sortSS.asc;
        else { STATE.sortSS.col = col; STATE.sortSS.asc = (col === 'nm_setor'); }
        renderizarTabelaSS();
    };

    // Renderiza diagnóstico dinâmico (Bloco A: Capacidades Existentes; Bloco B: Novas Capacidades & Lacunas)
    window.renderizarOrientacoesDesenvolvimentoRegional = function (rd, orientacoes) {
        const nomeEl = document.getElementById('eco_orientacoes_rd_nome');
        const textoEl = document.getElementById('eco_orientacoes_texto');
        const cardsEl = document.getElementById('eco_orientacoes_cards');
        const blocoEl = document.getElementById('eco_bloco_orientacoes');
        if (nomeEl) nomeEl.textContent = rd || 'Região';

        if (!orientacoes || (Array.isArray(orientacoes) && !orientacoes.length)) {
            if (cardsEl) {
                cardsEl.classList.add('d-none');
                cardsEl.innerHTML = '';
            }
            return;
        }

        if (blocoEl) {
            const badge = blocoEl.querySelector('span.badge');
            if (badge && (orientacoes.bloco_a || orientacoes.bloco_b)) {
                badge.textContent = `Diagnóstico Dinâmico v${orientacoes.versao || '1.0'}`;
            }
        }

        if (textoEl && orientacoes.resumo) textoEl.textContent = orientacoes.resumo;

        if (cardsEl && (orientacoes.bloco_a || orientacoes.bloco_b)) {
            const renderGrupo = (grupo, corAccent, icone) => {
                if (!grupo || !Array.isArray(grupo.itens) || !grupo.itens.length) return '';
                const itensHtml = grupo.itens.map(it => `
                    <div class="border-b border-slate-100 last:border-0 pb-2.5 last:pb-0">
                        <div class="text-[11px] font-black uppercase tracking-wide mb-1" style="color:${corAccent};">${esc(it.titulo || '')}</div>
                        <p class="text-xs text-slate-700 leading-relaxed mb-0">${esc(it.texto || '')}</p>
                    </div>
                `).join('');
                return `
                    <div class="bg-white rounded-2xl border border-amber-200/80 p-4 shadow-2xs d-flex flex-column gap-3">
                        <div class="d-flex align-items-center gap-2 pb-2 border-b border-amber-100">
                            ${window.auroraIcon(icone, '', `color:${corAccent};`)}
                            <h5 class="text-sm font-black text-slate-900 uppercase tracking-tight mb-0">${esc(grupo.titulo || '')}</h5>
                        </div>
                        <div class="d-flex flex-column gap-2.5">${itensHtml}</div>
                    </div>
                `;
            };

            const alertas = Array.isArray(orientacoes.alertas_ativos) ? orientacoes.alertas_ativos : [];
            const alertasHtml = alertas.length
                ? `<div class="col-span-full bg-white/80 rounded-xl border border-amber-200/70 px-3 py-2 text-[11px] text-slate-600 d-flex flex-wrap gap-x-4 gap-y-1">
                    ${alertas.map(a => `<span><svg class="aurora-icon text-amber-600 me-1" aria-hidden="true"><use href="#icon-status-informacao"></use></svg>${esc(a)}</span>`).join('')}
                   </div>`
                : '';

            cardsEl.className = 'grid grid-cols-1 lg:grid-cols-2 gap-4 mt-3';
            cardsEl.classList.remove('d-none');
            cardsEl.innerHTML =
                renderGrupo(orientacoes.bloco_a, '#0c2854', 'icon-nav-mapas') +
                renderGrupo(orientacoes.bloco_b, '#c2410c', 'icon-dim-agro-cultivo') +
                alertasHtml;
            return;
        }

        if (cardsEl && Array.isArray(orientacoes.diretrizes) && orientacoes.diretrizes.length) {
            cardsEl.className = 'grid grid-cols-1 md:grid-cols-3 gap-3 mt-3';
            cardsEl.classList.remove('d-none');
            cardsEl.innerHTML = orientacoes.diretrizes.slice(0, 3).map(d => `
                <div class="bg-white rounded-xl border border-amber-200/80 p-3 shadow-2xs">
                    <div class="text-[11px] font-black uppercase text-[#c2410c] mb-1">${esc(d.eixo || 'Diretriz')}</div>
                    <div class="text-xs font-bold text-slate-800 mb-1">${esc(d.titulo || '')}</div>
                    <p class="text-[11px] text-slate-600 mb-0">${esc(d.descricao || '')}</p>
                </div>
            `).join('');
        }
    };

    // Navegação direta a partir de Municípios ou Mapas para Regiões → Desenvolvimento Regional
    window.abrirDesenvolvimentoRegionalRD = function (rd) {
        if (rd) {
            window.rdAlvoBusca = rd;
            window.secaoAlvoRegioes = 'sec_desenvolvimento_regional';
        }
        if (typeof window.mudarAbaAurora === 'function') {
            window.mudarAbaAurora('Regiões', null);
        }
        setTimeout(() => {
            if (typeof window.trocarTipoAgrupamentoRegioes === 'function' && window.tipoAgrupamentoRegioes !== 'rd') {
                window.rdAlvoBusca = rd;
                window.trocarTipoAgrupamentoRegioes('rd');
            } else if (rd && $('#regioes_f_rd').length && $('#regioes_f_rd').val() !== rd) {
                $('#regioes_f_rd').val(rd).trigger('change');
            }
            setTimeout(() => {
                if (typeof window.rolarParaSecaoRegioes === 'function') {
                    window.rolarParaSecaoRegioes('sec_desenvolvimento_regional');
                }
            }, 350);
        }, 180);
    };

    // Bloco contextual compacto da RD na tela de Municípios (carregamento lazy)
    window.carregarBlocoEconomiaRDFicha = async function (rd) {
        const wrap = document.getElementById('ficha_eco_rd_card');
        if (!wrap) return;
        const rdClean = String(rd || '').trim();
        if (!rdClean || rdClean === '-' || rdClean === 'RD') {
            wrap.classList.add('d-none');
            return;
        }
        wrap.classList.remove('d-none');
        const nomeEl = document.getElementById('ficha_eco_rd_nome');
        if (nomeEl) nomeEl.textContent = rdClean;

        const btnEl = document.getElementById('ficha_eco_rd_btn_explorar');
        if (btnEl) btnEl.onclick = () => window.abrirDesenvolvimentoRegionalRD(rdClean);

        let data = STATE.cacheResumoMun[rdClean];
        if (!data) {
            const bodyEl = document.getElementById('ficha_eco_rd_body');
            if (bodyEl) bodyEl.innerHTML = '<div class="text-xs text-slate-500 py-2"><span class="spinner-border spinner-border-sm text-[#ff5a26] me-2"></span>Carregando contexto econômico da RD...</div>';
            data = await fetchJsonResiliente(`/economia-regional/resumo-rd?rd=${encodeURIComponent(rdClean)}`);
            if (data && !data.error) STATE.cacheResumoMun[rdClean] = data;
        }
        if (!data || data.error) {
            wrap.classList.add('d-none');
            return;
        }

        const ss = data.shift_share_5a || {};
        const topQL = Array.isArray(data.top_ql) ? data.top_ql : [];
        const bodyEl = document.getElementById('ficha_eco_rd_body');
        if (!bodyEl) return;

        const topQLHtml = topQL.length
            ? topQL.map(q => `
                <div class="d-flex align-items-center justify-content-between gap-2 text-xs py-1 border-b border-slate-100 last:border-0">
                    <span class="text-slate-700 fw-semibold truncate" title="${esc(q.setor)} — ${esc(q.nm_setor)}"><span class="text-slate-400 me-1">${esc(q.setor)}</span>${esc(q.nm_setor)}</span>
                    <span class="badge bg-orange-50 text-[#c2410c] border border-orange-200 font-bold flex-shrink-0">QL ${fmtDec(q.ql, 2)}</span>
                </div>`).join('')
            : '<div class="text-xs text-slate-500">Sem setores com massa crítica e QL &gt; 1.</div>';

        const clsDelta = Number(ss.delta_total) >= 0 ? 'text-emerald-700' : 'text-rose-700';
        const clsComp = Number(ss.ef_competitivo) >= 0 ? 'text-[#c2410c]' : 'text-slate-600';

        bodyEl.innerHTML = `
            <div class="grid grid-cols-1 md:grid-cols-3 gap-3">
                <div class="bg-slate-50/80 rounded-xl border border-slate-200/80 p-3">
                    <div class="text-[10px] font-black uppercase tracking-wider text-slate-500 mb-1">Base Formal &amp; Diversificação (${data.ano})</div>
                    <div class="text-lg font-black text-slate-900">${fmtInt(data.vinculos_ativos)} <span class="text-xs font-bold text-slate-500">vínculos</span></div>
                    <div class="text-[11px] text-slate-600 mt-0.5">Massa real (IPCA 2026): <strong>${fmtMoedaCompacta(data.massa_salarial_real)}</strong></div>
                    <div class="text-[11px] text-slate-600 mt-1 pt-1 border-t border-slate-200/70 d-flex justify-content-between">
                        <span>HHI norm.: <strong>${fmtDec(data.hhi_norm, 3)}</strong> (${data.rank_hhi_pe}ª/${data.total_rds || 12})</span>
                        <span><strong>${fmtInt(data.n_setores)}</strong> setores</span>
                    </div>
                </div>
                <div class="bg-slate-50/80 rounded-xl border border-slate-200/80 p-3">
                    <div class="text-[10px] font-black uppercase tracking-wider text-slate-500 mb-1">Top 3 Especializações da RD (QL vs PE)</div>
                    ${topQLHtml}
                </div>
                <div class="bg-slate-50/80 rounded-xl border border-slate-200/80 p-3">
                    <div class="text-[10px] font-black uppercase tracking-wider text-slate-500 mb-1">Dinâmica 5 anos (${ss.ano_ini || 2020}–${ss.ano_fim || 2025})</div>
                    <div class="text-lg font-black ${clsDelta}">${fmtSinalInt(ss.delta_total)} <span class="text-xs font-bold text-slate-500">vínculos</span></div>
                    <div class="text-[11px] text-slate-600 mt-0.5">Efeito Competitivo: <strong class="${clsComp}">${fmtSinalInt(ss.ef_competitivo)}</strong></div>
                    <div class="text-[11px] text-slate-500 mt-1 pt-1 border-t border-slate-200/70">Ref. PE • ${fmtInt(data.setores_especializados_mc)} setores especializados (massa crítica)</div>
                </div>
            </div>
        `;
    };

    // =========================================================================
    // SUBABA COMPARATIVO REGIONAL (ATÉ 3 RDs LADO A LADO)
    // =========================================================================
    const COMP_CORES = [
        { border: '#ff5a26', badge: 'bg-[#ff5a26] text-white', bgSoft: 'bg-orange-50/40', line: '#ff5a26' },
        { border: '#16a34a', badge: 'bg-emerald-600 text-white', bgSoft: 'bg-emerald-50/40', line: '#16a34a' },
        { border: '#9333ea', badge: 'bg-purple-600 text-white', bgSoft: 'bg-purple-50/40', line: '#9333ea' }
    ];

    window.trocarSubabaRegioes = function (subaba) {
        const modo = (subaba === 'comparacao' || subaba === 'redes') ? subaba : 'diagnostico';
        const divDiag = document.getElementById('subaba_rd_diagnostico');
        const divComp = document.getElementById('subaba_rd_comparacao');
        const divRedes = document.getElementById('subaba_rd_redes');
        const ctrlInd = document.getElementById('controles_regioes_individual');
        const btnDiag = document.getElementById('btn_subaba_rd_diagnostico');
        const btnComp = document.getElementById('btn_subaba_rd_comparacao');
        const btnRedes = document.getElementById('btn_subaba_rd_redes');

        if (divDiag) divDiag.classList.toggle('d-none', modo !== 'diagnostico');
        if (divComp) divComp.classList.toggle('d-none', modo !== 'comparacao');
        if (divRedes) divRedes.classList.toggle('d-none', modo !== 'redes');
        if (ctrlInd) ctrlInd.classList.toggle('d-none', modo !== 'diagnostico');

        const activeCls = 'btn btn-sm rounded-pill px-3 py-1 font-bold text-xs shadow-xs btn-primary text-white';
        const idleCls = 'btn btn-sm rounded-pill px-3 py-1 font-bold text-xs text-slate-600 bg-transparent border-0';
        [btnDiag, btnComp, btnRedes].forEach(btn => {
            if (!btn) return;
            const ativo = btn.id === 'btn_subaba_rd_' + modo;
            btn.className = ativo ? activeCls : idleCls;
            btn.setAttribute('aria-pressed', String(ativo));
        });
        window.atualizarPdfRegioes();
        if (modo === 'comparacao') {
            window.atualizarComparacaoRegional();
        } else if (modo === 'redes') {
            if (typeof window.iniciarSubabaRedesRegioes === 'function') window.iniciarSubabaRedesRegioes();
        } else {
            setTimeout(() => {
                redimensionarChartsEco();
                if (typeof window.redimensionarMapasRegioes === 'function') window.redimensionarMapasRegioes();
            }, 80);
        }
    };

    function inicializarSelectsCompRegional() {
        const s1 = document.getElementById('rd_comp_sel_1');
        const s2 = document.getElementById('rd_comp_sel_2');
        const s3 = document.getElementById('rd_comp_sel_3');
        if (!s1 || !s2 || !s3 || s1.options.length > 0) return;

        const rds = (STATE.filtros && Array.isArray(STATE.filtros.rds) && STATE.filtros.rds.length)
            ? STATE.filtros.rds.map(r => r.rd)
            : (window.listaRDsCache || ['Agreste Central', 'Metropolitana', 'Sertão do São Francisco']);

        const opts = rds.map(r => `<option value="${esc(r)}">${esc(r)}</option>`).join('');
        s1.innerHTML = opts;
        s2.innerHTML = opts;
        s3.innerHTML = `<option value="">(Nenhuma — comparar 2 RDs)</option>${opts}`;

        const rdAtual = $('#regioes_f_rd').val() || STATE.rd || rds[0];
        s1.value = rds.includes(rdAtual) ? rdAtual : rds[0];
        s2.value = rds.find(r => r !== s1.value) || rds[0];
        const ter = rds.find(r => r !== s1.value && r !== s2.value);
        s3.value = ter || '';

        const selAno = document.getElementById('rd_comp_ano');
        if (selAno && STATE.filtros && Array.isArray(STATE.filtros.anos)) {
            selAno.innerHTML = STATE.filtros.anos.map(a => `<option value="${a}">${a}</option>`).join('');
            selAno.value = String(STATE.filtros.defaults?.ano || STATE.filtros.anos[0]);
            if (!selAno.value) selAno.selectedIndex = 0;
        }
        atualizarSelectAnoFimComp(document.getElementById('rd_comp_janela')?.value || '5a');
    }

    function atualizarSelectAnoFimComp(janela) {
        const selFim = document.getElementById('rd_comp_ano_fim');
        if (!selFim || !STATE.filtros || !Array.isArray(STATE.filtros.janelas)) return;
        const jObj = STATE.filtros.janelas.find(j => j.key === janela) || STATE.filtros.janelas[STATE.filtros.janelas.length - 1];
        if (!jObj?.periodos?.length) {
            selFim.replaceChildren();
            return;
        }
        selFim.innerHTML = jObj.periodos.map(p => `<option value="${p.ano_fim}">${esc(p.label)}</option>`).join('');
        selFim.value = String(jObj.periodos[0].ano_fim);
    }

    window.rdCompMudarJanela = function (janela) {
        atualizarSelectAnoFimComp(janela);
        window.atualizarComparacaoRegional();
    };

    window.rdCompInverter1e2 = function () {
        const s1 = document.getElementById('rd_comp_sel_1');
        const s2 = document.getElementById('rd_comp_sel_2');
        if (!s1 || !s2) return;
        const tmp = s1.value;
        s1.value = s2.value;
        s2.value = tmp;
        window.atualizarComparacaoRegional();
    };

    window.atualizarComparacaoRegional = async function () {
        const painel = document.getElementById('subaba_rd_comparacao');
        painel.querySelectorAll('[id^="rd_comp_badge_muns"]').forEach(el => el.textContent = '—');
        painel.toggleAttribute('data-filtros-indisponiveis', !STATE.filtros);
        await window.consultarPainelRD(painel.id, 'a comparação regional', async () => {
            if (!await garantirFiltros()) return null;
            inicializarSelectsCompRegional();
            painel.removeAttribute('data-filtros-indisponiveis');
            const rds = [1, 2, 3].map(i => document.getElementById('rd_comp_sel_' + i).value).filter(Boolean);
            const ano = document.getElementById('rd_comp_ano').value;
            const anoFim = document.getElementById('rd_comp_ano_fim').value;
            if (rds.length < 2 || !ano || !anoFim) return [];
            const qs = new URLSearchParams({
                rds: rds.join(','),
                ano,
                referencia: document.getElementById('rd_comp_ref').value,
                janela: document.getElementById('rd_comp_janela').value,
                ano_fim: anoFim
            });
            const data = await fetchJsonResiliente(`/economia-regional/comparar?${qs}`);
            if (data?.error || !Array.isArray(data?.regioes)) return null;
            return data.regioes.length >= 2 ? data : [];
        }, renderizarComparacaoRegional, window.atualizarComparacaoRegional);
    };

    function renderizarComparacaoRegional(data) {
        const regs = data.regioes || [];
        // Atualiza badges nos seletores
        for (let idx = 1; idx <= 3; idx++) {
            const b = document.getElementById(`rd_comp_badge_muns${idx}`);
            const item = regs[idx - 1];
            if (b) b.textContent = item ? `${item.qtd_municipios} municípios` : '-';
        }

        // 1. Cards de resumo lado a lado
        const cardsEl = document.getElementById('rd_comp_cards_resumo');
        if (cardsEl) {
            cardsEl.className = `grid grid-cols-1 ${regs.length === 2 ? 'md:grid-cols-2' : 'md:grid-cols-3'} gap-4 mb-4`;
            cardsEl.innerHTML = regs.map((r, i) => {
                const cor = COMP_CORES[i % COMP_CORES.length];
                const ss = r.shift_share || {};
                const clsDelta = Number(ss.delta_total) >= 0 ? 'text-emerald-700' : 'text-rose-700';
                const clsComp = Number(ss.ef_competitivo) >= 0 ? 'text-[#c2410c]' : 'text-slate-600';
                return `
                    <div class="bg-white rounded-2xl border border-slate-200 shadow-sm p-4" style="border-top: 4px solid ${cor.border};">
                        <div class="d-flex justify-content-between align-items-start gap-2 mb-3">
                            <div>
                                <span class="badge ${cor.badge} rounded-pill px-2.5 py-0.5 text-[10px] font-bold mb-1">RD ${i + 1}</span>
                                <h4 class="text-lg font-black text-slate-900 mb-0">${esc(r.rd)}</h4>
                            </div>
                            <button type="button" class="btn btn-sm btn-outline-secondary rounded-pill px-2.5 py-1 text-[11px] font-bold" onclick="window.abrirDesenvolvimentoRegionalRD('${esc(r.rd)}'); window.trocarSubabaRegioes('diagnostico');" title="Abrir diagnóstico completo desta RD">
                                Detalhar <svg class="aurora-icon ms-1" aria-hidden="true"><use href="#icon-nav-ir-para"></use></svg>
                            </button>
                        </div>
                        <div class="space-y-1.5 text-xs">
                            <div class="d-flex justify-content-between py-1 border-b border-slate-100"><span class="text-slate-500">População (2026)</span><strong>${fmtInt(r.populacao)}</strong></div>
                            <div class="d-flex justify-content-between py-1 border-b border-slate-100"><span class="text-slate-500">PIB Consolidado</span><strong>${fmtMoedaCompacta(r.pib_total)}</strong></div>
                            <div class="d-flex justify-content-between py-1 border-b border-slate-100"><span class="text-slate-500">Vínculos Formais (${data.ano})</span><strong>${fmtInt(r.vinculos_ativos)}</strong></div>
                            <div class="d-flex justify-content-between py-1 border-b border-slate-100"><span class="text-slate-500">Massa Real (IPCA 2026)</span><strong>${fmtMoedaCompacta(r.massa_salarial_real)}</strong></div>
                            <div class="d-flex justify-content-between py-1 border-b border-slate-100"><span class="text-slate-500">HHI norm. / Setores</span><strong>${fmtDec(r.hhi_norm, 3)} (${fmtInt(r.n_setores)}/87)</strong></div>
                            <div class="d-flex justify-content-between py-1 border-b border-slate-100"><span class="text-slate-500">Δ Vínculos (${ss.ano_ini}–${ss.ano_fim})</span><strong class="${clsDelta}">${fmtSinalInt(ss.delta_total)}</strong></div>
                            <div class="d-flex justify-content-between py-1"><span class="text-slate-500">Efeito Competitivo (${data.referencia})</span><strong class="${clsComp}">${fmtSinalInt(ss.ef_competitivo)}</strong></div>
                        </div>
                    </div>`;
            }).join('');
        }

        // 2. Gráfico HHI Série Histórica Comparada
        const chHHI = garantirChart('compHHI', 'rd_comp_chart_hhi');
        if (chHHI && regs.length) {
            const anos = [...new Set(regs.flatMap(r => (r.hhi_serie || []).map(p => String(p.ano))))].sort();
            if (!anos.length) graficoVazio(chHHI, 'Sem série histórica');
            else chHHI.setOption({
                animation: !matchMedia('(prefers-reduced-motion: reduce)').matches,
                tooltip: { trigger: 'axis', confine: true, valueFormatter: v => fmtDec(v, 3) },
                legend: { bottom: 0, type: 'scroll', textStyle: { fontSize: 11 } },
                grid: { left: 48, right: 20, top: 18, bottom: 52 },
                xAxis: { type: 'category', data: anos, axisLabel: { fontSize: 10.5 } },
                yAxis: { type: 'value', axisLabel: { fontSize: 10.5, formatter: v => fmtDec(v, 2) }, splitLine: { lineStyle: { color: '#f1f5f9' } } },
                series: regs.map((r, i) => ({
                    name: r.rd,
                    type: 'line',
                    smooth: true,
                    symbolSize: 7,
                    itemStyle: { color: COMP_CORES[i % COMP_CORES.length].line },
                    data: anos.map(ano => (r.hhi_serie || []).find(p => String(p.ano) === ano)?.hhi_norm ?? null)
                }))
            }, true);
        }

        // 3. Gráfico Shift-Share Comparado
        const chSS = garantirChart('compSS', 'rd_comp_chart_ss');
        if (chSS && regs.length) {
            const cats = ['Referência', 'Estrutural', 'Competitivo', 'Saldo'];
            chSS.setOption({
                animation: !matchMedia('(prefers-reduced-motion: reduce)').matches,
                tooltip: { trigger: 'axis', confine: true, axisPointer: { type: 'shadow' }, valueFormatter: v => fmtInt(v) + ' vínculos' },
                legend: { bottom: 0, type: 'scroll', textStyle: { fontSize: 11 } },
                grid: { left: 62, right: 16, top: 20, bottom: 88 },
                xAxis: { type: 'category', data: cats, axisLabel: { fontSize: 10.5, interval: 0, rotate: 40 } },
                yAxis: { type: 'value', axisLabel: { fontSize: 10.5, formatter: v => fmtInt(v) }, splitLine: { lineStyle: { color: '#f1f5f9' } } },
                series: regs.map((r, i) => {
                    const ss = r.shift_share || {};
                    return {
                        name: r.rd,
                        type: 'bar',
                        barMaxWidth: 26,
                        itemStyle: { color: COMP_CORES[i % COMP_CORES.length].line, borderRadius: [3, 3, 0, 0] },
                        data: [
                            Math.round(Number(ss.ef_estadual || 0)),
                            Math.round(Number(ss.ef_estrutural || 0)),
                            Math.round(Number(ss.ef_competitivo || 0)),
                            Math.round(Number(ss.delta_total || 0))
                        ]
                    };
                })
            }, true);
        }

        // 4. Grid Top 5 QL por RD
        const qlGrid = document.getElementById('rd_comp_ql_grid');
        if (qlGrid) {
            qlGrid.className = `grid grid-cols-1 ${regs.length === 2 ? 'md:grid-cols-2' : 'md:grid-cols-3'} gap-4`;
            qlGrid.innerHTML = regs.map((r, i) => {
                const cor = COMP_CORES[i % COMP_CORES.length];
                const top = Array.isArray(r.top_ql) ? r.top_ql : [];
                const rowsHtml = top.length
                    ? top.map(q => `
                        <div class="d-flex justify-content-between align-items-center gap-2 py-1.5 border-b border-slate-100 last:border-0 text-xs">
                            <div class="truncate" title="${esc(q.setor)} — ${esc(q.nm_setor)}">
                                <span class="text-slate-400 me-1">${esc(q.setor)}</span>
                                <span class="fw-semibold text-slate-800">${esc(q.nm_setor)}</span>
                                <div class="text-[10px] text-slate-500">${fmtInt(q.valor)} vínculos • ${fmtPct(q.part_rd, 1)} da RD</div>
                            </div>
                            <span class="badge bg-orange-50 text-[#c2410c] border border-orange-200 font-bold flex-shrink-0">QL ${fmtDec(q.ql, 2)}</span>
                        </div>`).join('')
                    : '<div class="text-xs text-slate-500">Sem setores com massa crítica e QL &gt; 1.</div>';
                return `
                    <div class="bg-slate-50/70 rounded-2xl border border-slate-200 p-3">
                        <div class="d-flex justify-content-between align-items-center mb-2 pb-1.5 border-b border-slate-200/80">
                            <strong class="text-xs text-slate-900">${esc(r.rd)}</strong>
                            <span class="badge ${cor.badge} rounded-pill text-[10px]">${fmtInt(r.setores_especializados_mc)} esp.</span>
                        </div>
                        ${rowsHtml}
                    </div>`;
            }).join('');
        }
    }

    function redimensionarChartsEco() {
        Object.values(STATE.charts).forEach(ch => {
            if (ch && typeof ch.resize === 'function') ch.resize();
        });
    }
    window.redimensionarChartsEcoRegional = redimensionarChartsEco;

    window.addEventListener('resize', redimensionarChartsEco);
})();
