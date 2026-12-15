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
  // Senha temporária: Guilherme@2026  -> TROQUE antes de divulgar o site!
  // Para trocar: gere o SHA-256 da nova senha em https://emn178.github.io/online-tools/sha256.html
  // e cole o resultado abaixo. No modo Supabase o login é por e-mail+senha real.
  adminPasswordHash: "152a7b0c5ec1397a09aa64577743333d7868cda3989d80065392722cd648ad5d",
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

  // Regras gerais
  reservationMinutes: 15,             // tempo para pagar antes de liberar as cotas
  minAge: 18
};
