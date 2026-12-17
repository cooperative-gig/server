import 'dotenv/config';
import { PrismaPg } from '@prisma/adapter-pg';
import { PrismaClient } from '@prisma/client';

const SYSTEM_ROLES = [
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

const PLATFORM_ADMIN_ROLE = 'PLATFORM_ADMIN';
const LOCAL_INDIAN_PHONE = /^\d{10}$/;
const INDIAN_E164_PHONE = /^\+91\d{10}$/;

function normalizeIndianPhone(phone) {
  if (LOCAL_INDIAN_PHONE.test(phone)) {
    return `+91${phone}`;
  }

  return INDIAN_E164_PHONE.test(phone) ? phone : null;
}

const databaseUrl = process.env.DATABASE_URL?.trim();

if (!databaseUrl) {
  throw new Error('DATABASE_URL is required to run the seed.');
}

const adapter = new PrismaPg({ connectionString: databaseUrl });

const prisma = new PrismaClient({ adapter });

async function main() {
  const configuredAdminPhone = process.env.INITIAL_ADMIN_PHONE?.trim();

  if (!configuredAdminPhone) {
    throw new Error('INITIAL_ADMIN_PHONE is required to run the seed.');
  }

  const adminPhone = normalizeIndianPhone(configuredAdminPhone);

  if (!adminPhone) {
    throw new Error('INITIAL_ADMIN_PHONE must be a 10-digit Indian mobile number.');
  }

  await prisma.$transaction(async (tx) => {
    let platformAdminRole;

    for (const roleData of SYSTEM_ROLES) {
      const role = await tx.role.upsert({
        where: { name: roleData.name },
        update: { description: roleData.description },
        create: roleData,
      });

      if (role.name === PLATFORM_ADMIN_ROLE) {
        platformAdminRole = role;
      }
    }

    const platformAdmin = await tx.user.upsert({
      where: { phoneNumber: adminPhone },
      update: {},
      create: {
        phoneNumber: adminPhone,
        accountStatus: 'ACTIVE',
        // Leave phoneVerifiedAt unset; the account must complete OTP verification.
      },
    });

    const existingAssignment = await tx.userRole.findFirst({
      where: {
        userId: platformAdmin.id,
        roleId: platformAdminRole.id,
        revokedAt: null,
      },
      select: { id: true },
    });

    if (!existingAssignment) {
      await tx.userRole.create({
        data: {
          userId: platformAdmin.id,
          roleId: platformAdminRole.id,
        },
      });
    }
  });

  console.log('Seed completed successfully.');
  console.log(`${SYSTEM_ROLES.length} system roles are ready.`);
  console.log('The configured Platform Admin is ready; phone verification is required before login.');
}

main()
  .catch((error) => {
    console.error('Seed failed:', error.message);
    process.exitCode = 1;
  })
  .finally(async () => {
    await prisma.$disconnect();
  });
