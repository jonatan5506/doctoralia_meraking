# Banco local (Postgres via Docker)

O app grava leads e médicos em dois bancos:

- **Neon (principal):** usado para leitura e gravação, como antes.
- **Local (espelho):** recebe as mesmas gravações. Só funciona se `LOCAL_DATABASE_URL` estiver definida no `.env`.

Regras de falha:

- Neon ok → grava também no local. Se o local falhar, só aparece um aviso no log.
- Neon fora do ar → grava só no local e registra um aviso no log.
- Local fora do ar → grava só na Neon e registra um aviso no log.

## 1. Subir o Postgres local

Pré-requisito: Docker instalado.

```bash
cd app_build
docker compose up -d
```

O banco fica na porta **5433** (para não conflitar com um Postgres já instalado na 5432).

## 2. Criar as tabelas no banco local

```bash
DATABASE_URL="postgresql://leads:leads_local@localhost:5433/leads?schema=public" npx prisma db push
```

## 3. Carga inicial (copiar os dados da Neon)

Faça isso uma vez, depois de criar as tabelas. Use a URL da Neon de uma variável de ambiente, sem colá-la no chat:

```bash
export NEON_URL="cole-aqui-a-url-da-neon"   # pegue do DATABASE_URL do .env

pg_dump "$NEON_URL" -Fc --data-only --no-owner --no-acl -f neon_data.dump

pg_restore --data-only --disable-triggers --no-owner \
  -d "postgresql://leads:leads_local@localhost:5433/leads" neon_data.dump
```

O `pg_dump` precisa ser de uma versão igual ou superior à do servidor Neon. Para ver a versão da Neon, rode `SELECT version();` no DBeaver.

Como o `pg_restore` preserva os `id`, as atualizações feitas depois pelo app encontram os mesmos registros nos dois bancos.

## 4. Conectar pelo DBeaver

Nova conexão → PostgreSQL:

- Host: `localhost`
- Porta: `5433`
- Banco: `leads`
- Usuário: `leads`
- Senha: `leads_local`

## 5. Ativar ou desativar o espelho

- Para ativar, mantenha `LOCAL_DATABASE_URL` no `.env` e reinicie o `npm run dev`.
- Para desativar, remova ou comente essa linha e reinicie o app.

## 6. Comandos úteis

```bash
docker compose down       # para o banco, mantém os dados
docker compose up -d      # sobe de novo
docker compose down -v    # apaga o banco local e todos os dados
```

## Limitação conhecida

Se a Neon ficar fora do ar, os registros gravados só no local **não voltam sozinhos** para a Neon. Essa sincronização ainda não foi implementada.
