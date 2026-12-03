import { Test, TestingModule } from '@nestjs/testing';
import { BrandsService } from './brands.service.js';
import { PrismaService } from '../prisma/prisma.service.js';

describe('BrandsService', () => {
  let service: BrandsService;

  beforeEach(async () => {
    const module: TestingModule = await Test.createTestingModule({
      providers: [BrandsService, { provide: PrismaService, useValue: {} }],
    }).compile();

    service = module.get<BrandsService>(BrandsService);
  });

  it('should be defined', () => {
    expect(service).toBeDefined();
  });
});
