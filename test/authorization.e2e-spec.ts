/**
 * [BACK-END][QA] Criar testes de autorização admin x client
 *
 * Cobre os critérios de aceite do ticket:
 *  - Casos de teste cobrindo acesso client → rota admin (deve bloquear)
 *  - Casos de teste cobrindo login/token de cada papel isoladamente
 *
 * Também valida, como regressão, que o admin NÃO é bloqueado nas mesmas
 * rotas (ou seja, a regra de client não quebra o fluxo do admin).
 *
 * IMPORTANTE — como rodar sem precisar de banco de dados:
 * Este teste substitui UsersRepository e ListingsRepository por dublês
 * (mocks) em memória. O Prisma nunca é instanciado e nenhuma conexão de
 * banco é aberta. Basta ter as dependências do projeto instaladas
 * (`npm install` dentro de backend/) e rodar `npm run test:e2e`.
 */

import type { Server } from "node:http";

import { hash } from "bcryptjs";
import request from "supertest";
import { Test } from "@nestjs/testing";
import type { TestingModule } from "@nestjs/testing";
import type { INestApplication } from "@nestjs/common";
import { APP_GUARD } from "@nestjs/core";
import { JwtModule, JwtService } from "@nestjs/jwt";

import { AuthController } from "src/modules/auth/auth.controller";
import { AuthService } from "src/modules/auth/auth.service";
import { AuthGuard } from "src/modules/auth/auth.guard";
import { UsersController } from "src/modules/users/users.controller";
import { UsersService } from "src/modules/users/users.service";
import { ListingsController } from "src/modules/listings/listings.controller";
import { ListingsService } from "src/modules/listings/listings.service";
import { AdminGuard } from "src/shared/guards";
import { UsersRepository } from "src/shared/database/repositories/users.repositories";
import { ListingsRepository } from "src/shared/database/repositories/listings.repositories";

const ADMIN_PASSWORD = "Senha123!";
const CLIENT_PASSWORD = "Senha123!";

type FakeUser = {
  id: string;
  name: string;
  email: string;
  password: string;
  role: "admin" | "client";
  isVerified: boolean;
  deletedAt: Date | null;
};

type FindUniqueArgs = {
  where?: {
    id?: string;
    email?: string;
  };
};

type UpdateArgs = {
  where: { id: string };
  data: Partial<FakeUser>;
};

describe("Autorização admin x client (e2e)", () => {
  let app: INestApplication;
  let httpServer: Server;
  let jwtService: JwtService;

  let adminUser: FakeUser;
  let clientUser: FakeUser;

  let adminToken: string;
  let clientToken: string;

  beforeAll(async () => {
    adminUser = {
      id: "11111111-1111-4111-8111-111111111111",
      name: "Admin de Teste",
      email: "admin.teste@utfpr.edu.br",
      password: await hash(ADMIN_PASSWORD, 12),
      role: "admin",
      isVerified: true,
      deletedAt: null,
    };

    clientUser = {
      id: "22222222-2222-4222-8222-222222222222",
      name: "Aluno de Teste",
      email: "aluno.teste@utfpr.edu.br",
      password: await hash(CLIENT_PASSWORD, 12),
      role: "client",
      isVerified: true,
      deletedAt: null,
    };

    // "Banco de dados" falso, só na memória, para os testes.
    const usersById = new Map<string, FakeUser>([
      [adminUser.id, adminUser],
      [clientUser.id, clientUser],
    ]);

    // Dublê do UsersRepository: implementa só o que o AuthService, o
    // AdminGuard e o UsersService realmente chamam, sem tocar no Prisma.
    const usersRepositoryMock: Partial<
      Record<keyof UsersRepository, jest.Mock>
    > = {
      findUnique: jest.fn((args: FindUniqueArgs) => {
        const { where } = args;

        if (where?.id) {
          const user = usersById.get(where.id) ?? null;
          return Promise.resolve(user);
        }

        if (where?.email) {
          const targetEmail = where.email;
          const user = [...usersById.values()].find(
            (candidate) => candidate.email === targetEmail,
          );
          return Promise.resolve(user ?? null);
        }

        return Promise.resolve(null);
      }),
      findMany: jest.fn(() => Promise.resolve([...usersById.values()])),
      update: jest.fn((args: UpdateArgs) => {
        const { where, data } = args;
        const user = usersById.get(where.id);

        if (!user) {
          return Promise.resolve(null);
        }

        Object.assign(user, data);
        return Promise.resolve(user);
      }),
      create: jest.fn(),
    };

    // Dublê do ListingsRepository: a rota /listings/admin só precisa listar
    // algo (mesmo que vazio) sem quebrar — o conteúdo dos anúncios não é o
    // que este ticket testa.
    const listingsRepositoryMock: Partial<
      Record<keyof ListingsRepository, jest.Mock>
    > = {
      findMany: jest.fn(() => Promise.resolve([])),
      findUnique: jest.fn(() => Promise.resolve(null)),
      create: jest.fn(),
      update: jest.fn(),
      delete: jest.fn(),
    };

    const moduleRef: TestingModule = await Test.createTestingModule({
      imports: [
        JwtModule.register({
          global: true,
          secret: process.env.JWT_SECRET,
          signOptions: { expiresIn: "7d" },
        }),
      ],
      controllers: [AuthController, UsersController, ListingsController],
      providers: [
        AuthService,
        UsersService,
        ListingsService,
        AdminGuard,
        { provide: APP_GUARD, useClass: AuthGuard },
        { provide: UsersRepository, useValue: usersRepositoryMock },
        { provide: ListingsRepository, useValue: listingsRepositoryMock },
      ],
    }).compile();

    app = moduleRef.createNestApplication();
    await app.init();

    httpServer = app.getHttpServer() as Server;

    jwtService = moduleRef.get(JwtService);
    adminToken = await jwtService.signAsync({ sub: adminUser.id });
    clientToken = await jwtService.signAsync({ sub: clientUser.id });
  });

  afterAll(async () => {
    await app.close();
  });

  describe("Login/token de cada papel isoladamente", () => {
    it("autentica o admin com ambient=admin", async () => {
      const response = await request(httpServer)
        .post("/auth/signin")
        .set("ambient", "admin")
        .send({ email: adminUser.email, password: ADMIN_PASSWORD });

      expect(response.status).toBe(201);
      const adminBody = response.body as { accessToken?: string };
      expect(adminBody.accessToken).toBeDefined();
    });

    it("autentica o estudante (client) com ambient=client", async () => {
      const response = await request(httpServer)
        .post("/auth/signin")
        .set("ambient", "client")
        .send({ email: clientUser.email, password: CLIENT_PASSWORD });

      expect(response.status).toBe(201);
      const clientBody = response.body as { accessToken?: string };
      expect(clientBody.accessToken).toBeDefined();
    });

    it("bloqueia um usuário client tentando logar como admin (ambient=admin)", async () => {
      const response = await request(httpServer)
        .post("/auth/signin")
        .set("ambient", "admin")
        .send({ email: clientUser.email, password: CLIENT_PASSWORD });

      expect(response.status).toBe(401);
    });
  });

  describe("Acesso client → rota admin (deve bloquear)", () => {
    it("client não acessa GET /users (403)", async () => {
      const response = await request(httpServer)
        .get("/users")
        .set("Authorization", `Bearer ${clientToken}`);

      expect(response.status).toBe(403);
    });

    it("client não acessa DELETE /users/:id (403)", async () => {
      const response = await request(httpServer)
        .delete(`/users/${adminUser.id}`)
        .set("Authorization", `Bearer ${clientToken}`);

      expect(response.status).toBe(403);
    });

    it("client não acessa GET /listings/admin (403)", async () => {
      const response = await request(httpServer)
        .get("/listings/admin")
        .set("Authorization", `Bearer ${clientToken}`);

      expect(response.status).toBe(403);
    });

    it("sem token nenhum, a rota admin nunca é liberada por engano (401)", async () => {
      const response = await request(httpServer).get("/users");

      expect(response.status).toBe(401);
    });
  });

  describe("Admin não é bloqueado nas mesmas rotas (fluxo do admin preservado)", () => {
    it("admin acessa GET /users normalmente", async () => {
      const response = await request(httpServer)
        .get("/users")
        .set("Authorization", `Bearer ${adminToken}`);

      expect(response.status).toBe(200);
    });

    it("admin acessa GET /listings/admin normalmente", async () => {
      const response = await request(httpServer)
        .get("/listings/admin")
        .set("Authorization", `Bearer ${adminToken}`);

      expect(response.status).toBe(200);
    });

    it("admin consegue remover outro usuário (client) normalmente", async () => {
      const response = await request(httpServer)
        .delete(`/users/${clientUser.id}`)
        .set("Authorization", `Bearer ${adminToken}`);

      expect(response.status).toBe(200);
    });
  });
});
