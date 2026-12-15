/* ============================================================
   CONFIGURAÇÃO DO SITE — edite apenas este arquivo para começar
   ============================================================ */
window.SITE_CONFIG = {
  // Identidade
  brandName: "Guilherme Premiações",
  brandShort: "GP",
  tagline: "Sua sorte pode estar a uma cota de distância",
  city: "Balsas - MA",

  // Contatos (troque pelos seus)
  whatsapp: "5599999999999",          // DDI+DDD+número, só dígitos
  instagram: "guilhermeesousa.ofcc01", // sem @

  // Pix que receberá os pagamentos
  pixKey: "troque-sua-chave-pix@email.com",
  pixName: "GUILHERME SOUSA",         // nome do recebedor (máx. 25 caracteres)
  pixCity: "BALSAS",                  // cidade do recebedor (máx. 15 caracteres)

  // Painel administrador (modo demonstração/local)
  // Senha definida pelo administrador (guardada só como hash SHA-256).
  // Para trocar: gere o SHA-256 da nova senha em https://emn178.github.io/online-tools/sha256.html
  // e cole o resultado abaixo. No modo Supabase o login é por e-mail+senha real.
  adminPasswordHash: "f5e490683d047367fee66457dc7f3487c848c1c1236bee52e8044cb3b505650b",
  adminEmail: "",                     // e-mail do admin no Supabase Auth (modo online)

  /* ------------------------------------------------------------
     MODO ONLINE (recomendado para vender de verdade)
     1) Crie um projeto grátis em https://supabase.com
     2) Rode o arquivo supabase/schema.sql no SQL Editor
     3) Cole abaixo a URL e a chave "anon public" do projeto
     Enquanto estiver vazio, o site roda em MODO DEMONSTRAÇÃO:
     os dados ficam salvos só no navegador de quem acessa.
     ------------------------------------------------------------ */
  supabaseUrl: "",
  supabaseAnonKey: "",

  /* Baixa automática do Pix:
     "manual"      = comprador envia comprovante e você confirma no painel
     "mercadopago" = Pix dinâmico via Mercado Pago; pagou, o sistema dá
                     baixa sozinho e as cotas são confirmadas na hora.
                     Requer Supabase online + funções publicadas
                     (veja supabase/BAIXA-AUTOMATICA.md). */
  paymentMode: "manual",

  // Regras gerais
  reservationMinutes: 15,             // tempo para pagar antes de liberar as cotas
  minAge: 18
};
