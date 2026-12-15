# ⚡ Guilherme Premiações — site de sorteios/rifas

Site completo de rifa online, no estilo dos sites de premiações: campanhas,
compra de cotas com **números aleatórios**, pagamento via **Pix (QR Code +
copia e cola)**, área **“Minhas cotas”** para o comprador conferir cotas
pagas e campanhas que participa, página de **ganhadores** e **painel
administrador com senha** (só você acessa).

## ⚠️ Entenda antes de publicar (importante)

O **GitHub Pages só hospeda a parte visual** do site — ele não tem banco de
dados. Sem banco, cada celular enxergaria dados diferentes e a senha do
admin ficaria visível no código. Por isso o projeto tem 2 modos:

| | Modo demonstração | Modo online (recomendado) |
|---|---|---|
| Onde ficam os dados | No navegador de cada pessoa | Banco gratuito na nuvem (Supabase) |
| Compradores veem o mesmo site | ❌ | ✅ |
| Senha do admin | No arquivo `config.js` (fraca) | Login real com e-mail + senha |
| Serve para | Testar e mostrar o visual | **Vender de verdade** |

A boa notícia: o Supabase é **grátis** para começar e a configuração leva
uns 10 minutos seguindo o passo a passo abaixo. O site continua hospedado
no GitHub Pages do mesmo jeito.

---

## 1) Testar no seu computador/celular

Abra o arquivo `index.html` no navegador. Já funciona em modo
demonstração, com 2 campanhas de exemplo.

- **Site:** `index.html`
- **Painel admin:** `admin.html` — senha temporária: **`Guilherme@2026`**
  (troque antes de divulgar! Veja o passo 4.)

## 2) Publicar no GitHub Pages

1. Crie uma conta em https://github.com (se ainda não tiver).
2. Clique em **New repository**, dê um nome (ex.: `guilherme-premiacoes`),
   deixe **Public** e clique em **Create repository**.
3. Na página do repositório, clique em **uploading an existing file** e
   arraste **todos os arquivos e pastas** deste projeto
   (`index.html`, `admin.html`, `config.js`, pasta `assets`, etc.).
   Clique em **Commit changes**.
4. Vá em **Settings → Pages**. Em *Build and deployment*, escolha
   **Deploy from a branch**, branch **`main`**, pasta **`/ (root)`** e
   clique em **Save**.
5. Aguarde 1–2 minutos. Seu site estará em:
   `https://SEU-USUARIO.github.io/guilherme-premiacoes/`
   O painel fica em `.../guilherme-premiacoes/admin.html`.

> Toda vez que você alterar um arquivo no GitHub, o site atualiza sozinho.

## 3) Ligar o banco de dados (modo online — para vender de verdade)

1. Crie uma conta grátis em https://supabase.com e clique em
   **New project** (escolha uma senha forte para o banco e guarde).
2. No menu lateral, abra **SQL Editor → New query**.
3. Abra o arquivo `supabase/schema.sql` deste projeto, **troque o e-mail
   `SEU-EMAIL-DE-ADMIN@exemplo.com`** pelo seu e-mail (linha da função
   `is_admin`), cole tudo no editor e clique em **Run**.
4. Crie seu login de administrador: menu **Authentication → Users →
   Add user → Create new user**. Use **o mesmo e-mail** do passo anterior
   e uma senha forte. Marque *Auto Confirm User*.
5. Pegue as chaves do projeto: **Settings → API**. Copie a **Project URL**
   e a chave **`anon public`**.
6. Abra o arquivo `config.js`, cole os dois valores em `supabaseUrl` e
   `supabaseAnonKey`, preencha também `adminEmail` com seu e-mail, e envie
   o arquivo atualizado para o GitHub (upload de novo, substituindo).
7. Pronto! O site passa a funcionar online: todos os compradores no mesmo
   sistema, números únicos gerados no servidor e admin com login real.

## 4) Configurar seus dados

Edite o arquivo **`config.js`** (ou use a aba *Configurações* do painel):

- `whatsapp`: seu número com DDI+DDD, só dígitos (ex.: `5599999999999`)
- `instagram`: seu @ sem o @
- `pixKey`, `pixName`, `pixCity`: sua chave Pix e dados do recebedor
  (o QR Code e o copia e cola são gerados com esses dados)
- **Trocar a senha do modo demonstração:** gere o SHA-256 da nova senha em
  https://emn178.github.io/online-tools/sha256.html e cole em
  `adminPasswordHash`. No modo online a senha é a do Supabase (passo 3.4).

## 5) Como funciona no dia a dia

**Comprador:** escolhe a campanha → quantidade de cotas → informa nome e
WhatsApp → recebe os **números aleatórios** + QR Code Pix → paga e envia o
comprovante no seu WhatsApp → guarda o **código de acesso** para consultar
em **“Minhas cotas”** (cotas pagas, pendentes e campanhas que participa).
A reserva expira em 15 minutos se não pagar, liberando os números.

**Você (admin):** entra em `admin.html` com sua senha →
- **Resumo:** arrecadado, pendentes, cotas pagas, compradores.
- **Pedidos:** buscar comprador, **confirmar o Pix** (as cotas passam a
  valer), cancelar (libera os números), ver números, exportar CSV.
- **Campanhas:** criar/editar/excluir, definir prêmio, valor da cota
  (pode ser bem pequeno, ex.: R$ 0,25), total de cotas, compra mínima,
  data do sorteio e imagem.
- **🥇 Menor Cota (relâmpago):** ao criar a campanha, escolha o tipo
  *Menor Cota* e defina a janela de vendas (ex.: abre 12:00, encerra
  14:00). Fora do horário ninguém compra; a página mostra contagem
  regressiva e o ranking das menores cotas pagas ao vivo. Ao encerrar,
  clique em **“Apurar menor cota”**: ganha o dono do menor número pago
  (ex.: se a menor foi 0017, o dono dela leva o prêmio). Publicar o
  ganhador encerra a campanha automaticamente.
- **Sortear (tipo normal):** informe o número da Loteria Federal e o
  sistema encontra o dono, ou sorteie entre as cotas pagas.
- **Ganhadores:** aparecem na página inicial.
- **Configurações:** WhatsApp, Instagram e dados do Pix.

## 6) Limites e próximos passos

- **Confirmação do Pix é manual** (você confere o comprovante e clica em
  “Confirmar Pix”). Confirmação automática exige um gateway de pagamento
  (Mercado Pago, Asaas, Efí…) com servidor/webhook — dá para adicionar
  depois, sem trocar o site.
- **Domínio próprio** (ex.: `guilhermepremiacoes.com.br`): compre o domínio
  e aponte para o GitHub Pages em *Settings → Pages → Custom domain*.
- **Legal:** sorteios/rifas comerciais no Brasil são regulamentados
  (autorização da Secretaria de Prêmios e Apostas do Ministério da
  Fazenda). Informe-se sobre a regularização da sua operação e deixe o
  regulamento claro em cada campanha. Participação só para maiores de 18.

## Estrutura do projeto

```
index.html          → site público
admin.html          → painel do administrador (senha)
config.js           → suas configurações (WhatsApp, Pix, chaves)
assets/styles.css   → visual do site
assets/store.js     → camada de dados (demonstração ou Supabase)
assets/app.js       → campanhas, compra, Pix, minhas cotas
assets/admin.js     → painel administrador
supabase/schema.sql → banco de dados completo (tabelas + segurança)
```
