# F.E.C. Soluções em Refrigeração

Aplicação web de atendimento residencial para a F.E.C. O site público permite consultar serviços e enviar pedidos de orçamento/agendamento; a equipe acompanha solicitações e mantém preços pelo painel protegido.

## Stack

- Node.js 20 ou superior e TypeScript
- Express para API e entrega das páginas existentes
- PostgreSQL para serviços, pedidos e usuários administrativos
- Cookie de sessão assinado, `httpOnly`, `SameSite=Strict` e `Secure` em produção

## Rodar localmente no Windows

1. Instale Node.js 20+ e Docker Desktop (ou PostgreSQL 14+).
2. Para subir o banco local, rode `docker compose up -d postgres`. A senha do compose é apenas para desenvolvimento local.
3. Copie `.env.example` para `.env` e ajuste `DATABASE_URL`, `SESSION_SECRET`, `ADMIN_EMAIL` e `ADMIN_PASSWORD`. Use uma senha administrativa com pelo menos 12 caracteres e um segredo aleatório com 32 ou mais.
4. Instale as dependências e crie as tabelas/serviços iniciais:

   ```powershell
   npm.cmd install
   npm.cmd run db:init
   ```

5. Inicie em desenvolvimento:

   ```powershell
   npm.cmd run dev
   ```

6. Acesse `http://localhost:3000/` e `http://localhost:3000/admin/`.

Para gerar a versão compilada, use `npm.cmd run build`; para iniciá-la, `npm.cmd start` a partir da raiz do projeto.

## Subir a aplicação com Docker

1. Instale Docker Desktop com Docker Compose v2.
2. Copie `.env.example` para `.env` e troque `SESSION_SECRET`, `ADMIN_PASSWORD` e `POSTGRES_PASSWORD` por valores fortes. Mantenha a senha do banco em caracteres alfanuméricos para o formato da URL PostgreSQL usado no Compose.
3. Construa a imagem e inicie a aplicação e o banco:

   ```powershell
   docker compose up --build -d
   ```

O Compose inicializa o schema e o catálogo antes de iniciar a API. Acesse `http://localhost:3000/` e `http://localhost:3000/admin/`; ajuste a porta externa com `APP_PORT`. O volume `fec-postgres` mantém os dados quando os containers são atualizados. Para encerrar sem apagar os dados, use `docker compose down`; `docker compose down -v` remove também o banco persistido.

O Dockerfile usa build multi-stage: compila TypeScript numa imagem e executa apenas dependências de produção, como usuário sem privilégios. O container da aplicação serve o site e a API na mesma origem. No Compose, o banco só é publicado no loopback local para facilitar desenvolvimento; em hospedagem, termine HTTPS num proxy reverso e use banco com backup. Se o banco gerenciado exigir TLS, configure `DATABASE_SSL=true` para a aplicação e ajuste a conexão para o endpoint do provedor.

## API disponível

- `GET /api/health`: verifica API e banco.
- `GET /api/services`: lista serviços e preços ativos.
- `POST /api/requests`: registra pedido; os valores de serviço são lidos do banco, não confiados ao navegador.
- `POST /api/admin/login`, `POST /api/admin/logout`, `GET /api/admin/me`: sessão administrativa.
- `GET /api/admin/requests`, `PATCH /api/admin/requests/:id/status`: operação de pedidos autenticada.
- `POST /api/admin/services`, `PATCH /api/admin/services/:id`, `DELETE /api/admin/services/:id`: manutenção de preços autenticada.

## Produção

Defina `NODE_ENV=production`, um `SESSION_SECRET` exclusivo e credenciais de banco restritas. Coloque a aplicação atrás de HTTPS e configure backup e retenção para os dados de clientes. O usuário administrativo é criado durante a inicialização quando ainda não existe; alterar as variáveis de ambiente depois não troca a senha já cadastrada.

O formulário ainda usa janelas previstas pelo calendário do navegador. A equipe confirma disponibilidade pelo WhatsApp; não há bloqueio de agenda em tempo real. Os preços iniciais também são referências e precisam ser revisados antes da divulgação comercial. As informações de clientes incluem telefone e endereço, então publique aviso de privacidade e defina quem pode acessá-las e por quanto tempo serão guardadas.
