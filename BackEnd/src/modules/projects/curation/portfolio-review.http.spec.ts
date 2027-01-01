/**
 * Who may read, run, apply and dismiss an ordering assessment. Real global
 * guards and JWT strategy over HTTP; the service is a stand-in.
 */
import { INestApplication } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { APP_GUARD } from '@nestjs/core';
import { JwtService } from '@nestjs/jwt';
import { PassportModule } from '@nestjs/passport';
import { Test } from '@nestjs/testing';
import request from 'supertest';
import { Role } from '../../../common/enums/role.enum';
import { JwtAuthGuard } from '../../../common/guards/jwt-auth.guard';
import { RolesGuard } from '../../../common/guards/roles.guard';
import { StaffTokenService } from '../../auth/staff-token.service';
import { JwtStrategy } from '../../auth/strategies/jwt.strategy';
import { PortfolioReviewController } from './portfolio-review.controller';
import { PortfolioReviewService } from './portfolio-review.service';

const SECRET = 'test-secret';
const ID = '33333333-3333-4333-8333-333333333333';

describe('Portfolio review endpoints (HTTP, real guards)', () => {
  let app: INestApplication;
  let tokens: Record<'editor' | 'contentManager' | 'superAdmin' | 'vendorReviewer', string>;
  const service = {
    latest: jest.fn(async () => ({ review: null, stale: false, scheduleActive: false })),
    run: jest.fn(async (by: string) => ({ id: ID, by })),
    apply: jest.fn(async (id: string, by: string) => ({ id, by })),
    dismiss: jest.fn(async (id: string, by: string) => ({ id, by })),
  };
  const http = () => request(app.getHttpServer());
  const bearer = (t: string) => ({ Authorization: `Bearer ${t}` });
  const writes = [
    ['post', '/portfolio-reviews/run'],
    ['post', `/portfolio-reviews/${ID}/apply`],
    ['post', `/portfolio-reviews/${ID}/dismiss`],
  ] as const;

  beforeAll(async () => {
    for (const k of ['JWT_PRIVATE_KEY', 'JWT_PUBLIC_KEY', 'JWT_ISSUER', 'JWT_AUDIENCE']) delete process.env[k];
    const moduleRef = await Test.createTestingModule({
      imports: [PassportModule],
      controllers: [PortfolioReviewController],
      providers: [
        JwtStrategy,
        { provide: PortfolioReviewService, useValue: service },
        { provide: ConfigService, useValue: { get: (key: string) => (key === 'jwt.secret' ? SECRET : undefined) } },
        { provide: APP_GUARD, useClass: JwtAuthGuard },
        { provide: APP_GUARD, useClass: RolesGuard },
      ],
    }).compile();
    app = moduleRef.createNestApplication();
    await app.init();
    const signer = new StaffTokenService(new JwtService({}), { hsSecret: SECRET, issuer: 'msp-website', audience: ['msp-admin', 'vendor-service'], expiresIn: '15m' });
    const sign = (role: string) => signer.signAccess({ sub: 'u1', email: 'staff@example.test', role });
    tokens = {
      editor: await sign(Role.Editor),
      contentManager: await sign(Role.ContentManager),
      superAdmin: await sign(Role.SuperAdmin),
      vendorReviewer: await sign(Role.VendorReviewer),
    };
  });

  afterAll(() => app.close());
  beforeEach(() => jest.clearAllMocks());

  it('refuses every endpoint to an anonymous visitor', async () => {
    await http().get('/portfolio-reviews/latest').expect(401);
    for (const [, path] of writes) await http().post(path).expect(401);
    expect(service.latest).not.toHaveBeenCalled();
    expect(service.apply).not.toHaveBeenCalled();
  });

  it('lets an editor read but not run, apply or dismiss', async () => {
    await http().get('/portfolio-reviews/latest').set(bearer(tokens.editor)).expect(200);
    for (const [, path] of writes) await http().post(path).set(bearer(tokens.editor)).expect(403);
    expect(service.run).not.toHaveBeenCalled();
    expect(service.apply).not.toHaveBeenCalled();
    expect(service.dismiss).not.toHaveBeenCalled();
  });

  it('refuses a role outside content work entirely', async () => {
    await http().get('/portfolio-reviews/latest').set(bearer(tokens.vendorReviewer)).expect(403);
    for (const [, path] of writes) await http().post(path).set(bearer(tokens.vendorReviewer)).expect(403);
  });

  it('lets a content manager and a super admin decide, recorded under their own identity', async () => {
    for (const token of [tokens.contentManager, tokens.superAdmin]) {
      await http().post('/portfolio-reviews/run').set(bearer(token)).expect(201);
      await http().post(`/portfolio-reviews/${ID}/apply`).set(bearer(token)).send({ by: 'someone-else@example.test' }).expect(201);
      await http().post(`/portfolio-reviews/${ID}/dismiss`).set(bearer(token)).expect(201);
    }
    expect(service.apply).toHaveBeenCalledWith(ID, 'staff@example.test');
    expect(service.dismiss).toHaveBeenCalledWith(ID, 'staff@example.test');
    expect(service.run).toHaveBeenCalledWith('staff@example.test');
  });

  it('refuses an id that is not an id', async () => {
    await http().post('/portfolio-reviews/not-an-id/apply').set(bearer(tokens.contentManager)).expect(400);
    expect(service.apply).not.toHaveBeenCalled();
  });
});
