# Rox City · Sistema SDR

Painel de leads, MQLs, agendamentos e capacidade dos closers.

- **Site:** publicado pelo GitHub Pages a cada envio para `main` (`.github/workflows/pages.yml`).
- **Login:** por e-mail, com link de acesso enviado pelo Supabase. Só entram e-mails da tabela `permitidos`.
- **Dados:** Supabase (Postgres). Tudo o que é preenchido fica salvo, com histórico em `log_alteracoes` e o texto original de cada registro em `registros_texto`.

## Configuração (uma vez)

1. No Supabase, abra **SQL Editor**, cole `supabase/schema.sql` e rode.
2. Em **Authentication → URL Configuration**, coloque o endereço do site em **Site URL** e em **Redirect URLs**.
3. Em `config.js`, preencha `supabaseUrl` e `supabaseAnonKey` (Project Settings → API).

## Papéis

- **admin:** vê tudo, registra dias, muda time, metas e acessos.
- **leitor:** só vê o painel.
