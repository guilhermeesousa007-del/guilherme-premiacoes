# ⚡ Baixa automática do Pix (Mercado Pago)

Com a baixa automática, o comprador paga o Pix e **as cotas são confirmadas
sozinhas em segundos**, sem você precisar conferir comprovante no WhatsApp.

## Como funciona
1. Comprador escolhe as cotas → o site cria o pedido (pendente).
2. O servidor (Supabase Edge Function `create-pix-charge`) gera uma
   **cobrança Pix dinâmica** no Mercado Pago, exclusiva daquele pedido.
3. Comprador paga o QR Code/copia e cola.
4. O Mercado Pago avisa o servidor (função `pix-webhook`), que confere o
   pagamento na API oficial e **dá baixa automática** (pedido = pago).
5. A tela do comprador mostra "✅ Pagamento confirmado!" sozinha.

> O Pix comum (chave fixa) não tem como avisar o site — por isso a baixa
> automática precisa de um gateway (Mercado Pago). Ele cobra uma taxa por
> transação (consulte a tabela atual no site do Mercado Pago) e o dinheiro
> cai na sua conta do Mercado Pago, de onde você saca via Pix.

## Pré-requisitos
- Supabase já configurado (modo online) — veja o README principal.
- Conta no **Mercado Pago** com chave Pix cadastrada.

## Passo a passo de ativação

### 1. Criar a aplicação no Mercado Pago
1. Acesse https://www.mercadopago.com.br/developers/panel/app e entre.
2. **Criar aplicação** → nome `Guilherme Premiações` → tipo **Pagamentos online**.
3. Em **Credenciais de produção**, copie o **Access Token** (começa com `APP_USR-`).
   ⚠️ Esse token é secreto: nunca coloque no site/GitHub nem mande no chat.

### 2. Publicar as funções no Supabase
No painel do Supabase → **Edge Functions**:
1. **Deploy a new function** → nome `create-pix-charge` → cole o conteúdo de
   `supabase/functions/create-pix-charge/index.ts` → Deploy.
2. Repita com `pix-webhook` usando `supabase/functions/pix-webhook/index.ts`.
   ⚠️ Na função `pix-webhook`, **desligue o "Verify JWT"** (quem chama é o
   Mercado Pago, não um usuário logado).

### 3. Guardar o token nos Secrets
Supabase → **Edge Functions → Secrets** → adicione:
- `MP_ACCESS_TOKEN` = seu Access Token de produção

### 4. Configurar o webhook no Mercado Pago (recomendado)
1. Na sua aplicação do Mercado Pago → **Webhooks** → configurar notificações.
2. URL: `https://SEU-PROJETO.supabase.co/functions/v1/pix-webhook`
3. Evento: **Pagamentos**.
4. Copie a **chave secreta** gerada e adicione nos Secrets do Supabase como
   `MP_WEBHOOK_SECRET`.

### 5. Ligar no site
No `config.js`, mude:
```js
paymentMode: "mercadopago",
```
e publique. Pronto: a partir daí todo Pix tem baixa automática. Se a cobrança
automática falhar por algum motivo, o site volta sozinho para o Pix manual.

## Testando
Faça uma compra de valor baixo (ex.: 10 cotas de R$ 0,50) pagando de verdade
com outra conta. Em poucos segundos a tela deve mostrar a confirmação e o
pedido aparece como **Pago** no painel, sem você clicar em nada.
