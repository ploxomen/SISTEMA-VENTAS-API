import { Test, TestingModule } from '@nestjs/testing';
import { INestApplication, ValidationPipe } from '@nestjs/common';
import request from 'supertest';
import { App } from 'supertest/types';
import { AppModule } from './../src/app.module.js';

// Requiere DATABASE_URL de una base de PRUEBAS (por ejemplo una rama de Neon).
// E2E_USER / E2E_PASSWORD son opcionales: sin ellos se omiten los casos autenticados.
const user = process.env.E2E_USER;
const password = process.env.E2E_PASSWORD;

describe('API (e2e)', () => {
  let app: INestApplication<App>;

  beforeAll(async () => {
    const moduleFixture: TestingModule = await Test.createTestingModule({
      imports: [AppModule],
    }).compile();

    app = moduleFixture.createNestApplication();
    app.useGlobalPipes(new ValidationPipe({ whitelist: true, transform: true }));
    await app.init();
  });

  afterAll(async () => {
    await app.close();
  });

  it('rechaza con 401 una ruta protegida sin token', () => {
    return request(app.getHttpServer()).get('/products').expect(401);
  });

  it('rechaza con 401 un token inválido', () => {
    return request(app.getHttpServer())
      .get('/products')
      .set('Authorization', 'Bearer token-falso')
      .expect(401);
  });

  it('POST /auth/login con credenciales incorrectas responde 401', () => {
    return request(app.getHttpServer())
      .post('/auth/login')
      .send({ email: 'no-existe@test.local', password: 'incorrecta' })
      .expect(401);
  });

  it.runIf(user && password)('login válido entrega accessToken y abre rutas protegidas', async () => {
    const login = await request(app.getHttpServer())
      .post('/auth/login')
      .send({ email: user, password })
      .expect(200);
    expect(login.body.accessToken).toEqual(expect.any(String));

    const auth = { Authorization: `Bearer ${login.body.accessToken}` };
    await request(app.getHttpServer()).get('/products').set(auth).expect(200);
    await request(app.getHttpServer()).get('/suppliers').set(auth).expect(200);
  });
});
