import 'dotenv/config';
import { PrismaPg } from '@prisma/adapter-pg';
import { PrismaClient } from '@prisma/client';
import { env } from '../src/config/env.js';

const adapter = new PrismaPg({
  connectionString: env.DATABASE_URL
});

const prisma = new PrismaClient({ adapter });

async function main() {
  const rolesData = [
    {
      name: 'CUSTOMER',
      description: 'Household or community service requester',
    },
    {
      name: 'WORKER',
      description: 'Registered cooperative service worker',
    },
    {
      name: 'COOPERATIVE_ADMIN',
      description: 'Administrator of a worker cooperative',
    },
    {
      name: 'DISTRICT_ADMIN',
      description: 'District Cooperative Officer (DCO)',
    },
    {
      name: 'PLATFORM_ADMIN',
      description: 'System-level platform administrator',
    },
  ];

  const adminPhone = process.env.INITIAL_ADMIN_PHONE;

  if (!adminPhone) {
    throw new Error('INITIAL_ADMIN_PHONE is missing in .env');
  }

  await prisma.$transaction(async (tx) => {
    // 1. Seed system roles
    const rolesMap = {};

    for (const roleItem of rolesData) {
      const role = await tx.role.upsert({
        where: { name: roleItem.name },
        update: { description: roleItem.description },
        create: roleItem,
      });

      rolesMap[role.name] = role.id;
    }

    // 2. Create or retrieve initial Platform Admin
    const platformAdmin = await tx.user.upsert({
      where: { phoneNumber: adminPhone },
      update: {},
      create: {
        phoneNumber: adminPhone,
        phoneVerifiedAt: new Date(),
        accountStatus: 'ACTIVE',
      },
    });

    // 3. Assign PLATFORM_ADMIN role if not already active
    const existingRole = await tx.userRole.findFirst({
      where: {
        userId: platformAdmin.id,
        roleId: rolesMap.PLATFORM_ADMIN,
        revokedAt: null,
      },
    });

    if (!existingRole) {
      await tx.userRole.create({
        data: {
          userId: platformAdmin.id,
          roleId: rolesMap.PLATFORM_ADMIN,
        },
      });
    }
  });

  console.log('Seed completed successfully!');
  console.log('5 system roles are ready.');
  console.log('Initial Platform Admin is ready.');
}

main()
  .catch((error) => {
    console.error('Seed failed:', error);
    process.exitCode = 1;
  })
  .finally(async () => {
    await prisma.$disconnect();
  });
