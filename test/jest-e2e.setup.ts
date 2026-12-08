// Esse arquivo roda ANTES de qualquer import do código da aplicação.
//
// O backend valida (em src/shared/config/env.ts) que DATABASE_URL e
// JWT_SECRET existem assim que o módulo é carregado, mesmo que o teste não
// use banco de dados de verdade. Como os testes de autorização não tocam
// no Prisma (os repositórios são substituídos por dublês em memória), aqui
// só precisamos satisfazer essa validação com valores de mentira — nenhuma
// conexão real é aberta.
process.env.DATABASE_URL ??=
  "postgresql://usuario:senha@localhost:5432/banco_fake_para_teste?schema=public";
process.env.JWT_SECRET ??= "segredo-usado-somente-nestes-testes-e2e";
