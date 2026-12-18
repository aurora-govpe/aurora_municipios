# Brand Core & Design System — Plataforma Aurora (SEPLAG-PE)

> Documento extraído do código-fonte de `aurora_municipios` (CSS modular em `www/style.css` e `www/css/*.css`, templates Go `templates/*.html`, scripts `www/js/*.js` e ativos em `www/images/` e `www/logos/`).
> **Stack visual:** Tailwind CSS (CDN), Bootstrap 5.3.2, CSS customizado sem pipeline de build Node/Tailwind CLI, Font Awesome 6.4.0, Material Symbols Outlined e ECharts 5.5.0 / MapLibre GL 3.6.2.

---

## 1. Paleta de Cores

### 1.1 Tokens Oficiais da Marca (`www/css/core.css` — `:root`)

| Token CSS | Hex / Valor | Papel Semântico |
| :--- | :--- | :--- |
| `--aurora-orange` | `#ff5a26` | Cor primária oficial: botões `.btn-primary`, borda ativa, foco acessível (`:focus-visible`), spinner de carregamento, switches ativos e destaques da marca. |
| `--aurora-orange-hover` | `#e04010` | Estado `hover`, `focus-visible` e `active` de botões e controles primários. |
| `--aurora-orange-dark` | `#c2410c` | Cor primária escura: texto de `.btn-outline-primary`, ênfase (`strong`) em `.aurora-markdown`, links ativos do scrollspy e rótulos de seção. |
| `--aurora-amber` | `#f59e0b` | Acento secundário solar: gradiente do símbolo Aurora, borda esquerda de `.diag-box-paradigma` e alertas de atenção. |
| `--aurora-navy` | `#0c2854` | Azul-marinho institucional: fundo da sidebar do Estúdio Cartográfico (`.aurora-mapas-sidebar`), botões ativos em `ficha.css` e drawer do mapa (`rgba(12, 40, 84, 0.96)`). |
| `--azul-escuro` / `--sidebar-bg` | `#0C2856` | Variante do navy institucional: fundo da sidebar nativa, título da tela de carregamento (`.loading-title`), subabas ativas de municípios e estados hover de badges. |
| `--aurora-dark` | `#1c1917` | Neutro escuro quente (Stone 900): base de gradientes para o cabeçalho do chat Aurora, modais (`modalMetadado`) e card da IA na landing page. |
| `--aurora-creme` | `#fbf7e8` | Fundo creme institucional: cabeçalho da sidebar cartográfica (`.aurora-mapas-sidebar-header`) e superfícies editoriais quentes. |
| `--aurora-bg` | `#f7f4f2` | Fundo quente alternativo da plataforma. |

### 1.2 Fundos, Superfícies, Textos e Bordas (UI Neutrals)

| Papel Semântico | Hex / Valor | Onde é Aplicado |
| :--- | :--- | :--- |
| Fundo geral da aplicação | `#F8FAFC` | `html, body`, `body.login-page`, `#login-section`, `.aurora-mapas-shell`, `.aurora-combo-subkpi` e `.diag-box-paradigma`. |
| Superfície de cards e topbar | `#FFFFFF` | `.aurora-topbar`, `body .card`, `.aurora-kpi-card`, `.aurora-info-card`, `.aurora-combo-card`, `.aurora-bento-narrative`, `.resumo-dim-card`. |
| Fundo suave de mapas | `#FAFAFA` | `.map-clean-container` |
| Fundo do canvas cartográfico | `#e2e8f0` | `.aurora-mapas-canvas-wrap` |
| Destaques Bento (Creme/Laranja suave) | `rgba(255, 247, 237, 0.55)` | `.aurora-bento-highlights` (borda: `rgba(254, 215, 170, 0.75)`). |
| Fundo de ícone KPI padrão | `#fff7ed` | `.aurora-kpi-icon` / `.kpi-modern-icon` (cor do ícone: `#ea580c`). |
| Texto principal (títulos e números) | `#0f172a` / `#1e293b` | `.aurora-kpi-number`, `.aurora-combo-subkpi-value`, títulos `slate-900` / `slate-800`. |
| Texto secundário / corpo | `#334155` / `#475569` | Botões da topbar (`.btn-light`), corpo de texto e rótulos de formulário. |
| Texto auxiliar / muted | `#64748b` / `#94a3b8` | `.aurora-kpi-header`, `.aurora-kpi-subtitle`, `.aurora-kpi-footer`, `.aurora-combo-subkpi-label`. |
| Bordas padrão e hover | `#e2e8f0` / `#cbd5e1` | Bordas de cards (`#e2e8f0`), estado hover (`#cbd5e1`), divisores internos (`#f1f5f9`), inputs (`#D1D5DB`, `#ced4da`). |
| Tokens da Sidebar Nativa | `rgba(255,255,255,0.08)` / `0.15` / `0.7` | `--sidebar-hover`, `--sidebar-active` e `--sidebar-text` respectivamente. |

### 1.3 Variáveis Legadas e Institucionais (`www/css/core.css` — `:root`)

| Token CSS | Hex | Uso Observado |
| :--- | :--- | :--- |
| `--roxo` | `#400FFF` | Variável global de acento |
| `--azul-medio` | `#0066FF` | Variável global de acento |
| `--azul-claro` | `#00B7FF` | Borda inferior e indicador de status de membros técnicos em `templates/sobre.html` |
| `--verde-agua` | `#3AEBC6` | Variável global de acento |
| `--verde-card` | `#3BB631` | Variável global de card |
| `--verde-escuro` | `#43CC37` | Variável global de acento |
| `--verde-vivo` | `#4AE220` | Variável global de acento |
| `--verde-limao` | `#95E53C` | Variável global de acento |
| `--amarelo` | `#FFCE00` | Borda inferior e indicador de status de secretários em `templates/sobre.html` |
| `--amarelo-laranja` | `#FB8000` | Variável global de acento |
| `--laranja` | `#FF6700` | Variável global de acento |
| `--vermelho` | `#ED282C` | Variável global de alerta |
| `--cinza-claro` | `#F2F2F2` | Variável global neutra |
| `--cinza-medio` | `#CCCCCC` | Variável global neutra |
| `--cinza-escuro` | `#666666` | Variável global neutra |

### 1.4 Semântica, Polaridade, Alertas e CAPAG

| Categoria | Fundo | Texto | Borda | Classe / Origem |
| :--- | :--- | :--- | :--- | :--- |
| **Polaridade Alta (Positiva)** | `#ECFDF5` | `#047857` | `#A7F3D0` | `.badge-polaridade-alta` (`ficha.css`) |
| **Polaridade Baixa** | `#F0F9FF` | `#0369A1` (`#0284c7` print) | `#BAE6FD` | `.badge-polaridade-baixa` (`ficha.css`) |
| **Polaridade Neutra** | `#F1F5F9` | `#475569` (`#64748b` print) | `#CBD5E1` | `.badge-polaridade-neutra` (`ficha.css`) |
| **Alerta de Erro** | `bg-rose-50` (`#fff1f2`) | `text-rose-900` / `800` / `600` | `border-rose-200` | `.aurora-alert-erro` (`www/js/core.js`) |
| **CAPAG A+** | `#70AD47` | `#ffffff` | — | `.badge-capag-aplus` (`ficha.css`) |
| **CAPAG A** | `#92D050` | `#ffffff` | — | `.badge-capag-a` (`ficha.css`) |
| **CAPAG B+** | `#00B0B9` | `#ffffff` | — | `.badge-capag-bplus` (`ficha.css`) |
| **CAPAG B** | `#00A8A8` | `#ffffff` | — | `.badge-capag-b` (`ficha.css`) |
| **CAPAG C** | `#C55A11` | `#ffffff` | — | `.badge-capag-c` (`ficha.css`) |
| **CAPAG D** | `#843C0C` | `#ffffff` | — | `.badge-capag-d` (`ficha.css`) |
| **CAPAG ND** | `#595959` | `#ffffff` | — | `.badge-capag-nd` (`ficha.css`) |
| **CAPAG NE** | `#404040` | `#ffffff` | — | `.badge-capag-ne` (`ficha.css`) |

### 1.5 Paletas de Gráficos, Mapas e Dimensões

- **Paleta das 12 Regiões de Desenvolvimento (`RD_PALETTE` em `www/js/mapas.js`):**
  `#2563eb`, `#0d9488`, `#d97706`, `#7c3aed`, `#db2777`, `#059669`, `#ea580c`, `#4f46e5`, `#0284c7`, `#b45309`, `#9333ea`, `#16a34a`.
- **Modalidades de Gastos Estaduais (`MOD_META` em `www/js/gastos_estaduais.js`):**
  - MOD 40 (Transf. a Municípios): `#4f46e5` (bg `#eef2ff`)
  - MOD 41 (Fundo a Fundo): `#0d9488` (bg `#f0fdfa`)
  - MOD 50 (Inst. Privadas): `#d97706` (bg `#fffbeb`)
  - MOD 70 (Consórcios Públicos): `#7c3aed` (bg `#f5f3ff`)
  - MOD 90 (Aplicações Diretas): `#ff5a26` (bg `#fff7ed`)
- **Cores Temáticas por Dimensão de KPI (`obterConfigKPI_Mun` em `www/js/kpi_estetica_modal.js`):**
  - Segurança (`mvi`, `feminicidio`, `cvp`): `#C0392B`
  - Educação (`ideb`, `idepe`, `alfabetizacao`): `#2E86C1`
  - Fluxo escolar (`tdi`, `aba_`, `rep_`): `#D35400`
  - Aprendizagem / Economia (`apr_`, `creche`, `pib`, `vab`, `idhm`): `#16A085`
  - Saúde (`pre_natal`, `infantil`, `dcnt`): `#8E44AD`
  - Saneamento (`agua`, `esgoto`): `#0284C7`
  - Vulnerabilidade (`cad_`, `ivcad`, `gini`): `#7C3AED`
  - Cozinhas / Mães de PE: `#DB2777`
  - Transferências (`pcp`, `cofin`): `#D97706`
  - Tecnologia (`fibra`, `4g`, `anatel`): `#0EA5E9`
  - Comércio Exterior (`exp_`, `imp_`): `#2563EB`
  - Demografia (`rd_`, `pia`, `envelhecimento`): `#2980B9`
  - Fiscal (fallback): `#F39C12` | Social (fallback): `#E67E22` | Padrão: `#1a3c6e`

### 1.6 Cores das Marcas e Brasões (SVGs)

- **Símbolo Aurora (`aurora_simbolo.svg`):** `#f59e0b`, `#ff5a26`, `#ffaa00` (disco solar e raios) e `#231b18` (silhueta inferior).
- **Logo SEPLAG (`seplag-nome-positivo.svg`):** monocromático `#0F2759`.
- **Logo Governo de Pernambuco (`governo-pe-colorido-cmyk.svg`):** brasão em `#162d66` e letras em `#1d4e9e`, `#0e88d3`, `#009ddb`, `#5dbabc`, `#46ae66`, `#7fcc28`, `#fabc09`, `#f89c0e`, `#f47216`, `#df1a21`.

---

## 2. Tipografia

### 2.1 Famílias de Fontes
- **Fonte Principal (Global):** `'Jost', sans-serif` — carregada via Google Fonts (`https://fonts.googleapis.com/css2?family=Jost:ital,wght@0,100..900;1,100..900&display=swap`) em `templates/base.html` e via `@import` em `www/css/core.css`. Aplicada globalmente em `html`, `body`, títulos, botões, inputs, `DataTables` e `bootstrap-select`.
- **Fonte Monospace (Badges de fonte de dados):** `ui-monospace, SFMono-Regular, Menlo, Monaco, Consolas, monospace` (`.diag-fonte-badge` em `www/css/ficha.css`).
- **Fontes de Ícones:**
  - **Font Awesome 6.4.0** (`https://cdnjs.cloudflare.com/ajax/libs/font-awesome/6.4.0/css/all.min.css`, classes `fas`).
  - **Material Symbols Outlined** (`font-variation-settings: 'FILL' 0, 'wght' 700, 'GRAD' 0, 'opsz' 48`).

### 2.2 Pesos e Hierarquia Tipográfica

| Elemento | Tamanho (`font-size`) | Peso (`font-weight`) | Espaçamento / Caixa |
| :--- | :--- | :--- | :--- |
| **Hero H1 (`landing.html`)** | `text-3xl md:text-5xl` | `900` (`font-black`) | `tracking-tight`, `leading-tight` |
| **Título de Seção (`h2`)** | `text-2xl` (`1.5rem`) | `900` (`font-black`) | `uppercase`, `tracking-tight` |
| **Subtítulo de Seção (`h3`)** | `text-xl` (`1.25rem`) | `900` (`font-black`) | `uppercase`, `tracking-tight` |
| **Título da Marca (Topbar)** | `1.15rem` (mobile `0.95rem`) | `900` (`fw-black`) | `letter-spacing: -0.3px` |
| **Subtítulo da Marca (Topbar)** | `0.65rem` | `900` (`font-black`) | `uppercase`, `letter-spacing: 0.1em` |
| **Valor KPI (`.aurora-kpi-number`)** | `1.875rem` (`.kpi-compact`: `1.45rem`) | `900` | `line-height: 1.1`, `letter-spacing: -0.025em` |
| **Cabeçalho KPI (`.aurora-kpi-header`)** | `0.75rem` | `800` | `uppercase`, `letter-spacing: 0.04em`, `line-height: 1.25` |
| **Subtítulo e Rodapé KPI** | `0.75rem` (`.kpi-compact`: `0.7rem`) | `600` | `line-height: 1.3`, `letter-spacing: 0.01em` |
| **Sub-KPI Combo (Label / Valor)** | `0.65rem` / `0.875rem` | `700` / `900` | Label em `uppercase`, `letter-spacing: 0.02em` |
| **Títulos de Seção no Mapa** | `0.7rem` | `800` | `uppercase`, `letter-spacing: 0.08em` |
| **Loading Title** | `1.25rem` | `900` | `uppercase`, `letter-spacing: 1px` |

---

## 3. Logos, Ícones e Ativos Existentes

### 3.1 Arquivos de Imagem e Vetor Mapeados

| Caminho Exato | Tipo / Dimensões | Onde é Utilizado |
| :--- | :--- | :--- |
| `www/images/aurora_simbolo.svg` | SVG (`viewBox="0 0 100 100"`) | Cabeçalho do chat Aurora e botão flutuante inferior direito (`templates/base.html`). |
| `www/logos/seplag-nome-positivo.svg` | SVG (`326.24 × 127.328`, `viewBox="0 0 326.24 127.328"`, preenchimento `#0F2759`) | Topbar institucional (`height: 42px`, `templates/base.html`). |
| `www/logos/governo-pe-colorido-cmyk.svg` | SVG (`1096.1 × 483.71`, `viewBox="0 0 1096.1 483.71"`, policromático) | Topbar institucional (`height: 42px`, `templates/base.html`). |
| `www/images/brasao_gov_pe.png` | PNG | Hero banner (`landing.html`, `max-height: 110px`), capas de impressão `.capa-relatorio` (`width: 120px` em `regioes.html`, `ufs.html`, `ficha.html`, `gastos_estaduais.html`) e marca d'água 5% em `body::before` (`@media print`). |
| `www/images/bandeiras/PE.png` | PNG (52×36px na UI) | Cabeçalho da aba `UFs` (`templates/ufs.html`; bandeiras de municípios carregadas dinamicamente em `#ficha_bandeira_municipio`). |
| `www/images/fotos/*.png` | PNG (96×96px circular) | 12 retratos da equipe em `templates/sobre.html` (`sec_seplag.png`, `hugo_medeiros.png`, `julia_barreto.png`, `maria_fernanda_ribeiro.png`, `paula_guedes.png`, `diogo_bezerra.png`, `carlos_alberto_gomes.png`, `andre_leite.png`, `marcos.wasiliew.png`, `karina_falcao.png`, `sec_saespri.png`, `rafael_amorim.png`). |

> **Observação sobre PWA e Favicons:** Não há arquivo `manifest.json` em `www/` nem tags `<link rel="icon">` ou `<link rel="manifest">` declaradas em `templates/base.html`.

### 3.2 Código SVG Inline do Símbolo Aurora

Presente em `www/images/aurora_simbolo.svg` (e replicado sem o círculo de fundo dentro do container `.aurora-brand-sol` em `templates/base.html`):

```svg
<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 100 100" style="width: 100%; height: 100%; fill: #231b18;">
  <defs>
    <linearGradient id="auroraSunGrad" x1="0%" y1="0%" x2="100%" y2="100%">
      <stop offset="0%" stop-color="#f59e0b"/>
      <stop offset="100%" stop-color="#ff5a26"/>
    </linearGradient>
  </defs>
  <circle cx="50" cy="50" r="48" fill="url(#auroraSunGrad)"/>
  <circle cx="50" cy="45" r="28" fill="#ffaa00"/>
  <path d="M50 8 L50 2M22 22 L17 17M8 50 L2 50M78 22 L83 17M92 50 L98 50" stroke="#ffaa00" stroke-width="4" stroke-linecap="round"/>
  <path d="M10 75 Q 35 60, 60 75 T 100 70 L 100 90 Z" fill="#231b18"/>
</svg>
```

---

## 4. Componentes e Padrões Visuais

### 4.1 Raios de Borda (`border-radius`)
- **`24px` (`rounded-3xl`):** `.aurora-kpi-card`, `.kpi-modern-card`, `.aurora-info-card`, cards de navegação e hero banner.
- **`20px` (`1.25rem` / `rounded-2xl`):** `.aurora-bento-narrative`, `.aurora-bento-highlights`, `.aurora-combo-card`, `.resumo-exec-banner`, `.diag-card`, tabelas limpas.
- **`18px`:** `.aurora-kpi-card.kpi-compact`.
- **`16px` (`1rem`):** `body .card`, `.resumo-dim-card`, `.map-clean-container`.
- **`14px`:** `.aurora-kpi-icon`, `.aurora-mapas-drawer`.
- **`12px`:** `.aurora-combo-subkpi`, `.aurora-mapas-legend-card`.
- **`10px`:** `.aurora-topbar-tabs .btn`, `.aurora-mapas-chip`, `.aurora-mapas-layer-row`, `.aurora-mapas-search-box`.
- **`9px` / `8px` / `6px`:** `.aurora-kpi-action-btn` (`9px`), `.dt-cell-card` (`8px`), `.kpi-actions-container button` (`6px`).
- **`9999px` / `50%` (`rounded-pill` / `rounded-full`):** badges, barra de busca DataTables, `#btn-back-to-top`, botão flutuante do chat e `.btn-solicitar-acesso`.

### 4.2 Sombras e Efeitos de Elevação
- **Repouso (Cards):** `0 1px 3px 0 rgba(0, 0, 0, 0.04)` (KPI / Info / Combo) e `0 4px 24px rgba(0, 0, 0, 0.02)` (`body .card`).
- **Hover de Cards:** `transform: translateY(-2px)` com `box-shadow: 0 10px 20px -5px rgba(0, 0, 0, 0.08)` (KPI) ou `0 8px 20px -6px rgba(0, 0, 0, 0.08)` (Info/Combo).
- **Destaque Laranja Aurora:**
  - Hero banner: `0 16px 36px -8px rgba(255, 90, 38, 0.35)`
  - `.resumo-exec-banner`: `0 10px 25px -5px rgba(255, 90, 38, 0.35), 0 8px 10px -6px rgba(255, 90, 38, 0.2)`
  - Botão flutuante do chat: `0 8px 24px rgba(255, 90, 38, 0.45)`
  - Botão `.btn-primary`: `0 4px 12px rgba(255, 90, 38, 0.28)`
- **Glassmorphism (Mapas e Sticky Bars):** `backdrop-filter: blur(8px)` a `blur(10px)` sobre fundos translúcidos (`rgba(255, 255, 255, 0.95)` ou `rgba(12, 40, 84, 0.96)`).

### 4.3 Gradientes Recorrentes
- **Laranja Solar Aurora (Hero / Banners Executivos):** `linear-gradient(135deg, #ff5a26 0%, #ea580c 55%, #c2410c 100%)`
- **Sol Aurora (Logo / Ícone):** `linear-gradient(135deg, #f59e0b, #ff5a26)`
- **Escuro Terracota (IA / Modais):** `linear-gradient(135deg, #1c1917 0%, #292524 60%, #431407 100%)` com borda/destaque `#ff5a26`.

### 4.4 Padrões de Componentes Estruturais
- **Banner Bento (`Regiões`, `UFs`, `Municípios`):** grid `8 + 4` colunas com `.aurora-bento-narrative` (branco) à esquerda e `.aurora-bento-highlights` (creme translúcido com borda âmbar suave) à direita.
- **KPI Card 5 Linhas (máx. 4/linha em `lg:grid-cols-4`):** `.aurora-kpi-card` / `.kpi-modern-card` (L1 cabeçalho + ícone; L2 valor; L3 `.aurora-kpi-subtitle`; L4 `.aurora-kpi-footer`; L5 `.aurora-kpi-actions`).
- **Info Card (máx. 3/linha em `lg:grid-cols-3`):** `.aurora-info-card` com cabeçalho numerado, métrica âncora, mini-tabela e acordeão `<details class="rd-card-details">`.
- **Combo Card (máx. 3/linha em `lg:grid-cols-3`):** `.aurora-combo-card` com grid interno `2×2` de `.aurora-combo-subkpi`.
- **Impressão PDF (`@media print`):** página A4 paisagem (`margin: 5mm 8mm`), capa dedicada `.capa-relatorio` (`98vh`), marca d'água do brasão estadual a `5%` de opacidade e grids travados em `25%`, `33.333%` e `50%`.
