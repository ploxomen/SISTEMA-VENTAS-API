import { ConflictException, NotFoundException } from '@nestjs/common';
import * as bcrypt from 'bcrypt';
import { UsersService } from './users.service.js';
import type { PrismaService } from '../prisma/prisma.service.js';

describe('UsersService', () => {
  let prisma: any;
  let service: UsersService;

  const dto = {
    documentType: 'DNI' as const,
    documentNumber: '12345678',
    firstName: 'Saul',
    lastName: 'Perez',
    email: 'saul@ventas.pe',
    roleIds: [1, 2],
  };

  beforeEach(() => {
    prisma = {
      user: {
        findFirst: vi.fn().mockResolvedValue(null),
        findUnique: vi.fn(),
        create: vi.fn().mockImplementation(async ({ data }) => ({ id: 1, ...data })),
        update: vi.fn().mockImplementation(async ({ data }) => ({ id: 3, password: 'x', ...data })),
      },
      userRole: { deleteMany: vi.fn(), createMany: vi.fn() },
    };
    prisma.$transaction = vi.fn().mockImplementation(async (cb) => cb(prisma));
    service = new UsersService(prisma as unknown as PrismaService);
  });

  it('crea el usuario con el documento como contraseña hasheada y sin exponerla', async () => {
    const result = await service.create(dto);

    const { data } = prisma.user.create.mock.calls[0][0];
    expect(await bcrypt.compare(dto.documentNumber, data.password)).toBe(true);
    expect(data.userRoles.create).toHaveLength(2);
    expect(result).not.toHaveProperty('password');
  });

  it('rechaza un email ya registrado', async () => {
    prisma.user.findFirst.mockResolvedValue({ email: dto.email, documentNumber: 'x' });
    await expect(service.create(dto)).rejects.toThrow(
      new ConflictException('El correo electrónico ya está registrado'),
    );
    expect(prisma.user.create).not.toHaveBeenCalled();
  });

  it('rechaza un número de documento ya registrado', async () => {
    prisma.user.findFirst.mockResolvedValue({ email: 'otro@ventas.pe', documentNumber: dto.documentNumber });
    await expect(service.create(dto)).rejects.toThrow(
      new ConflictException('El número de documento ya está registrado'),
    );
  });

  it('lanza 404 si el usuario no existe', async () => {
    prisma.user.findUnique.mockResolvedValue(null);
    await expect(service.findOne(99)).rejects.toThrow(NotFoundException);
  });

  it('findOne devuelve los ids de rol y no el detalle de userRoles', async () => {
    prisma.user.findUnique.mockResolvedValue({ id: 3, email: dto.email, userRoles: [{ roleId: 1 }, { roleId: 4 }] });
    const result = await service.findOne(3);
    expect(result.roleIds).toEqual([1, 4]);
    expect(result).not.toHaveProperty('userRoles');
  });

  it('al actualizar sincroniza roles sin duplicados y no envía roleIds al usuario', async () => {
    prisma.user.findUnique.mockResolvedValue({ id: 3, userRoles: [] });
    const result = await service.update(3, { email: 'nuevo@ventas.pe', roleIds: [1, 1, 2] });

    expect(prisma.user.update).toHaveBeenCalledWith({ where: { id: 3 }, data: { email: 'nuevo@ventas.pe' } });
    expect(prisma.userRole.createMany).toHaveBeenCalledWith({
      data: [{ userId: 3, roleId: 1 }, { userId: 3, roleId: 2 }],
      skipDuplicates: true,
    });
    expect(result).not.toHaveProperty('password');
  });
});
