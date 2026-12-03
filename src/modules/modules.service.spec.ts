import { Test, TestingModule } from '@nestjs/testing';
import { ModulesService } from './modules.service.js';
import { PrismaService } from '../prisma/prisma.service.js';

describe('ModulesService', () => {
  let service: ModulesService;

  beforeEach(async () => {
    const module: TestingModule = await Test.createTestingModule({
      providers: [ModulesService, { provide: PrismaService, useValue: {} }],
    }).compile();

    service = module.get<ModulesService>(ModulesService);
  });

  it('should be defined', () => {
    expect(service).toBeDefined();
  });
});
