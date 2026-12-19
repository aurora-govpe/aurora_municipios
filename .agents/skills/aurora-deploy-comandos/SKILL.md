---
name: aurora-deploy-comandos
description: >-
  Fornece os comandos prontos para o usuário publicar alterações do repositório
  aurora_municipios no GitHub e no Docker Hub, sem executá-los automaticamente.
  Use sempre que o usuário pedir os comandos para subir, publicar, commitar,
  fazer push ou atualizar o GitHub e/ou Docker Hub.
---

# Comandos de Publicação — GitHub e Docker Hub (`aurora_municipios`)

Quando o usuário pedir os comandos para subir as alterações para o GitHub e/ou Docker Hub:

1. **Nunca execute** `git commit`, `git push`, `docker build` ou `docker push` por conta própria (conforme `AGENTS.md`). Apenas gere os blocos de comando prontos para copiar e rodar.
2. **Verifique o branch atual** com `git status -sb` antes de responder (se houver dúvida), para garantir o nome correto do branch (padrão: `main`).
3. **Personalize a mensagem do `git commit`** de acordo com as alterações feitas na conversa atual (formato Conventional Commits, ex.: `feat(...)`, `fix(...)`, `docs(...)`).
4. **Inclua sempre o `cd` explícito** para a pasta do projeto antes do `git status`.

## Modelo de Resposta

### 1. Subir para o GitHub

```powershell
cd C:\Users\hugo.vasconcelos\Documents\projetos\aurora\aurora_municipios
git status
git add .
git commit -m "<tipo>(<escopo>): <resumo curto das alterações>"
git push origin main
```

### 2. Subir para o Docker Hub (`hugoavmedeiros/aurora_municipios-api:latest`)

*(Se ainda não estiver autenticado na sessão atual, rode `docker login` antes.)*

```powershell
cd C:\Users\hugo.vasconcelos\Documents\projetos\aurora\aurora_municipios
Start-Process "C:\Program Files\Docker\Docker\Docker Desktop.exe"
do { Start-Sleep -Seconds 3; docker info *> $null } until ($LASTEXITCODE -eq 0)
docker build -t hugoavmedeiros/aurora_municipios-api:latest .
docker push hugoavmedeiros/aurora_municipios-api:latest
Stop-Process -Name "Docker Desktop" -Force -ErrorAction SilentlyContinue
wsl --shutdown
```
