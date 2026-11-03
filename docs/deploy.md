# Deploy e ambientes

## Desenvolvimento local

```sh
cp .env.example .env        # opcional no início: tudo tem padrão de desenvolvimento
docker compose up
```

Na primeira subida, o serviço `deps` instala as dependências em volumes do Docker (gera o client
Prisma) e compila `packages/shared`. Depois sobem:

| Serviço  | O que faz                                                  | Porta no host |
| -------- | ---------------------------------------------------------- | ------------- |
| `db`     | Postgres 16                                                | 5432          |
| `redis`  | Redis 7                                                    | 6379          |
| `shared` | `tsc --watch` em `packages/shared` (api/worker/web usam o `dist`) | —      |
| `api`    | `prisma migrate deploy` + `tsx watch`                      | 3000          |
| `worker` | `tsx watch`                                                | —             |
| `web`    | Vite com hot reload                                        | 5173          |
| `proxy`  | Caddy: web e api **na mesma origem**                       | **8080**      |

Abra o painel em **http://localhost:8080** (ex.: `http://localhost:8080/p/<token>`). A API não tem
CORS e o cookie de sessão é `httpOnly` + `SameSite=Lax`, então o painel precisa falar com a API pela
mesma origem. O `proxy` manda `/painel/*`, `/admin/*`, `/webhooks/*`, `/dev/*` e `/saude` para a api e
o resto para o Vite. No compose, `VITE_API_URL` fica vazio e `WEB_URL=http://localhost:8080`.

O modo simulador (`WHATSAPP_MODO=simulador`, padrão) troca o envio real por log e expõe
`POST /dev/mensagem`.

Comandos úteis:

```sh
docker compose up -d db redis                       # só banco e fila (apps rodando no host)
docker compose exec api pnpm --filter api test      # testes dentro do container
docker compose exec api pnpm --filter api prisma migrate dev --name <nome>
docker compose run --rm deps                        # reinstalar dependências (mudou o lockfile)
docker compose down -v                              # zera banco e volumes de dependências
```

Os arquivos são montados do host. No Windows/macOS, o hot reload usa polling (`CHOKIDAR_USEPOLLING`).

## CI (GitHub Actions)

`.github/workflows/ci.yml` roda em todo PR e em push para `main`/`master`:

1. `verificar`: Postgres 16 e Redis 7 como serviços, `pnpm install --frozen-lockfile`, `pnpm lint`,
   `pnpm format:check` (por enquanto só informativo), `pnpm -r build`, `prisma migrate deploy` no
   banco do CI e `pnpm -r test`.
2. `imagens`: build dos Dockerfiles de produção de api, worker e web (sem push), com cache do GHA.

O CI usa só valores de teste. Nenhum segredo é necessário. Roda com `TZ=UTC` (para pegar cálculo
feito no fuso do servidor) e com `DATABASE_URL_TESTE` apontando para `pulso_test`, então as suítes
Postgres de `painel.test.ts` e `e2e.test.ts` (esta em `pulso_test_e2e`) rodam lá. Para reproduzir
localmente:

```sh
docker compose up -d db redis
export TZ=UTC DATABASE_URL_TESTE=postgresql://pulso:pulso@localhost:5432/pulso_test
pnpm -r build && pnpm -r test
```

O `prisma migrate deploy` de cada suíte cria o banco se ele não existir.

## Produção (VM única)

Arquitetura: uma VM com Docker Compose (`docker-compose.prod.yml`).

```
Internet ─► Caddy :80/:443 (HTTPS automático, Let's Encrypt)
              ├─ /webhooks/* /painel/* /admin/* /saude ─► api:3000
              └─ resto (SPA, inclui /p/<token>)        ─► web:80 (estáticos)
            api, worker ─► db (Postgres 16), redis (Redis 7, AOF)
            migrate (prisma migrate deploy, roda antes de api/worker)
            backup (pg_dump diário, retenção de 7 dias)
```

`/dev/*` **não** é exposto em produção. Painel e API ficam no mesmo domínio, então o bundle do
painel é gerado com `VITE_API_URL` vazio.

### 1. Criar a VM

- **AWS Lightsail**: instância Linux (Ubuntu 24.04), plano de 2 GB de RAM ou mais. Em *Networking*,
  crie um IP estático e libere as portas 22, 80 e 443 (TCP) e 443 (UDP, HTTP/3).
- **GCP Compute Engine**: `e2-small` ou maior, Ubuntu 24.04, IP externo estático, regras de firewall
  para `tcp:80,443` e `udp:443` (marque "Allow HTTP/HTTPS traffic").

Instale o Docker:

```sh
curl -fsSL https://get.docker.com | sudo sh
sudo usermod -aG docker $USER   # saia e entre de novo na sessão SSH
```

### 2. Domínio

Crie um registro **A** (e AAAA, se houver IPv6) do domínio (ex.: `pulso.suaempresa.com.br`) para o
IP estático da VM. Espere propagar (`dig +short pulso.suaempresa.com.br`). O Caddy só emite o
certificado quando o DNS já aponta para a VM e as portas 80/443 estão abertas.

### 3. Código e variáveis

```sh
git clone <repo> pulso && cd pulso
cp .env.example .env
chmod 600 .env
```

Preencha no `.env` todas as variáveis marcadas `[prod]`:

- `DOMINIO`, `ACME_EMAIL`
- `POSTGRES_PASSWORD` (gere com `openssl rand -base64 32 | tr -d '/+='`)
- `SESSAO_SEGREDO` (`openssl rand -base64 48`), `ADMIN_CHAVE` (`openssl rand -hex 32`)
- `WHATSAPP_MODO=real`, `WHATSAPP_TOKEN`, `WHATSAPP_PHONE_NUMBER_ID`, `WHATSAPP_APP_SECRET`,
  `WHATSAPP_VERIFY_TOKEN`
- `ANTHROPIC_API_KEY`

`DATABASE_URL`, `REDIS_URL`, `WEB_URL` e `NODE_ENV` são definidos pelo `docker-compose.prod.yml`
(a partir de `POSTGRES_*` e `DOMINIO`). Não precisa mexer neles no `.env`.

### 4. Subir

```sh
docker compose -f docker-compose.prod.yml --env-file .env up -d --build
docker compose -f docker-compose.prod.yml ps
curl https://$DOMINIO/saude          # {"ok":true}
```

Ordem de subida: `db`/`redis` saudáveis → `migrate` (aplica as migrações Prisma e sai com 0) →
`api` e `worker` → `caddy`. Todos têm `restart: unless-stopped`, e os logs têm rotação (3 × 10 MB).

### 5. Atualizar (novo deploy)

```sh
git pull
docker compose -f docker-compose.prod.yml --env-file .env up -d --build
docker image prune -f
```

As migrações rodam sozinhas no serviço `migrate` a cada `up`. Para ver o resultado:
`docker compose -f docker-compose.prod.yml logs migrate`.

### 6. Webhook na Meta

1. Em [developers.facebook.com](https://developers.facebook.com/), no app do WhatsApp Business:
   *WhatsApp → Configuração*.
2. **URL de callback**: `https://<DOMINIO>/webhooks/whatsapp`
3. **Token de verificação**: o mesmo valor de `WHATSAPP_VERIFY_TOKEN`.
4. Clique em *Verificar e salvar*. A Meta faz um `GET` com `hub.challenge` e a api responde.
5. Em *Campos do webhook*, assine **messages**.
6. `WHATSAPP_APP_SECRET` = *Configurações do app → Básico → Chave secreta do app* (valida a
   assinatura `X-Hub-Signature-256`).
7. Use um **token permanente** de usuário de sistema (Business Manager → Usuários do sistema) em
   `WHATSAPP_TOKEN`. O token temporário do painel de testes expira em 24 h.

Depois de trocar o `.env`: `docker compose -f docker-compose.prod.yml up -d api worker`.

## Backup do Postgres

O serviço `backup` (imagem `postgres:16-alpine`) roda `scripts/backup-agendador.sh`. Todo dia, em
`BACKUP_HORA` (padrão `03:30`, horário de Brasília), ele executa `scripts/backup.sh`, que:

- gera `pulso-<banco>-AAAAMMDD-HHMMSS.dump` (`pg_dump --format=custom`, comprimido) em
  `BACKUP_HOST_DIR` (padrão `./backups` na VM);
- confere o arquivo com `pg_restore --list` antes de considerá-lo válido;
- apaga dumps com mais de `BACKUP_RETENCAO_DIAS` (padrão 7) dias.

Backup manual na hora:

```sh
docker compose -f docker-compose.prod.yml exec backup sh /scripts/backup.sh
ls -lh backups/
```

**Cópia fora da VM** (recomendado): os dumps ficam no disco da VM. Ative também o snapshot
automático do disco (Lightsail: *Automatic snapshots*; GCP: *snapshot schedule*), ou copie
`backups/` para um bucket com `rclone`/`aws s3 sync` num cron do host.

### Restaurar

```sh
sh scripts/backup-restaurar.sh backups/pulso-pulso-AAAAMMDD-HHMMSS.dump
```

O script pede confirmação (digite `restaurar`), para `api` e `worker` e roda
`pg_restore --clean --if-exists --single-transaction` no banco do container `db`. Se algo falhar,
nada é aplicado. No fim, sobe `api` e `worker` de novo.

Para **testar um backup sem tocar na produção**, restaure num banco temporário:

```sh
C="docker compose -f docker-compose.prod.yml exec -T db"
$C createdb -U pulso pulso_teste
$C pg_restore --no-owner --no-privileges -U pulso -d pulso_teste < backups/<arquivo>.dump
$C psql -U pulso -d pulso_teste -c 'select count(*) from lojas;'
$C dropdb -U pulso pulso_teste
```

Esse fluxo (dump → retenção → restauração num banco novo) foi testado localmente com
`postgres:16-alpine`.

### Restaurar numa VM nova (desastre)

1. Siga os passos 1–3 acima (mesmo `.env`, mesma `POSTGRES_PASSWORD`).
2. Suba só o banco: `docker compose -f docker-compose.prod.yml --env-file .env up -d db`.
3. Copie o dump para `backups/` e rode `sh scripts/backup-restaurar.sh backups/<arquivo>.dump`
   (o `stop api worker` não faz nada se eles ainda não existirem).
4. `docker compose -f docker-compose.prod.yml --env-file .env up -d --build`.
