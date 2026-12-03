// Semilla inicial: rol Administrador, módulos del menú y un usuario admin.
// Uso: npm run build && node prisma/seed.mjs  (lee DATABASE_URL y SEED_ADMIN_* del .env)
import 'dotenv/config';
import bcrypt from 'bcrypt';
import { PrismaClient } from '../dist/generated/prisma/client.js';

const prisma = new PrismaClient();
const email = process.env.SEED_ADMIN_EMAIL ?? 'admin@sistemaventas.com';
const password = process.env.SEED_ADMIN_PASSWORD;
if (!password) throw new Error('Falta SEED_ADMIN_PASSWORD');

const role =
  (await prisma.role.findFirst({ where: { name: 'Administrador' } })) ??
  (await prisma.role.create({
    data: { name: 'Administrador', icon: 'shield', description: 'Acceso total' },
  }));

const groups = [
  {
    name: 'Inventario',
    icon: 'package',
    modules: [
      { name: 'Productos', icon: 'box', url: '/dashboard/product' },
      { name: 'Marcas', icon: 'tag', url: '/dashboard/brand' },
      { name: 'Categorías', icon: 'layers', url: '/dashboard/categorie' },
      { name: 'Proveedores', icon: 'truck', url: '/dashboard/supplier' },
    ],
  },
  {
    name: 'Ventas',
    icon: 'shopping-cart',
    modules: [{ name: 'Punto de venta', icon: 'credit-card', url: '/dashboard/pos' }],
  },
  {
    name: 'Seguridad',
    icon: 'lock',
    modules: [
      { name: 'Usuarios', icon: 'users', url: '/dashboard/user' },
      { name: 'Roles', icon: 'shield', url: '/dashboard/role' },
    ],
  },
];

for (const g of groups) {
  const group =
    (await prisma.moduleGroup.findFirst({ where: { name: g.name } })) ??
    (await prisma.moduleGroup.create({
      data: { name: g.name, icon: g.icon, description: g.name },
    }));
  for (const m of g.modules) {
    const mod =
      (await prisma.module.findFirst({ where: { url: m.url } })) ??
      (await prisma.module.create({
        data: { ...m, description: m.name, moduleGroupId: group.id },
      }));
    const linked = await prisma.moduleRol.findFirst({
      where: { moduleId: mod.id, rolId: role.id },
    });
    if (!linked) {
      await prisma.moduleRol.create({ data: { moduleId: mod.id, rolId: role.id } });
    }
  }
}

const user = await prisma.user.upsert({
  where: { email },
  update: {},
  create: {
    documentType: 'DNI',
    documentNumber: '00000000',
    firstName: 'Admin',
    lastName: 'Sistema',
    email,
    password: await bcrypt.hash(password, 10),
    status: 'ONLINE',
  },
});
await prisma.userRole.upsert({
  where: { userId_roleId: { userId: user.id, roleId: role.id } },
  update: { isActive: true },
  create: { userId: user.id, roleId: role.id, isActive: true },
});
console.log('Semilla lista. Admin:', email);
await prisma.$disconnect();
