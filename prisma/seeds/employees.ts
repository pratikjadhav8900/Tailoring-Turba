import { PrismaClient } from '@prisma/client';
import bcrypt from 'bcryptjs';

const prisma = new PrismaClient();

export const CORE_EMPLOYEES = [
  {
    employeeCode: 'TT001',
    name: 'Neeraj Shingavi',
    email: 'neeraj@tailoringturba.com',
    roleTitle: 'Founder',
    role: 'SUPER_ADMIN' as const,
    defaultPassword: 'turba@neeraj123',
    phone: '9822000001',
  },
  {
    employeeCode: 'TT002',
    name: 'Sanjay Shingavi',
    email: 'sanjay@tailoringturba.com',
    roleTitle: 'Co-Founder',
    role: 'ADMIN' as const,
    defaultPassword: 'turba@sanjay123',
    phone: '9822000002',
  },
  {
    employeeCode: 'TT003',
    name: 'Pratik Jadhav',
    email: 'pratik@tailoringturba.com',
    roleTitle: 'Sales, Marketing & Software Developer',
    role: 'ADMIN' as const,
    defaultPassword: 'turba@pratik123',
    phone: '9822000003',
  },
  {
    employeeCode: 'TT004',
    name: 'Mahesh Ghavale',
    email: 'mahesh@tailoringturba.com',
    roleTitle: 'Worker',
    role: 'EMPLOYEE' as const,
    defaultPassword: 'worker@mahesh123',
    phone: '9822000004',
  },
  {
    employeeCode: 'TT005',
    name: 'Ajay',
    email: 'ajay@tailoringturba.com',
    roleTitle: 'Worker',
    role: 'EMPLOYEE' as const,
    defaultPassword: 'worker@ajay123',
    phone: '9822000005',
  },
];

export async function seedEmployees(options?: { preserveExisting?: boolean }) {
  const preserveExisting = options?.preserveExisting ?? false;
  console.log('Synchronizing Tailoring Turba 5 core team members...');

  try {
    for (const emp of CORE_EMPLOYEES) {
      const existing = await prisma.employee.findUnique({
        where: { employeeCode: emp.employeeCode },
        include: { user: true },
      });

      if (existing) {
        if (existing.userId) {
          if (preserveExisting) {
            if (existing.user && !existing.user.emailVerified) {
              await prisma.user.update({
                where: { id: existing.userId },
                data: { emailVerified: new Date() },
              });
            }
          } else {
            // Update User — deliberately NOT touching `password` here.
            await prisma.user.update({
              where: { id: existing.userId },
              data: {
                name: emp.name,
                email: emp.email,
                role: emp.role,
                phone: emp.phone,
                emailVerified: existing.user?.emailVerified ?? new Date(),
              },
            });
          }
        } else {
          const hashedPassword = await bcrypt.hash(emp.defaultPassword, 10);
          const existingUser = await prisma.user.findFirst({
            where: { email: { equals: emp.email, mode: 'insensitive' } },
          });
          const linkedUser = existingUser
            ? await prisma.user.update({
                where: { id: existingUser.id },
                data: {
                  role: emp.role,
                  emailVerified: existingUser.emailVerified ?? new Date(),
                  ...(!existingUser.password ? { password: hashedPassword } : {}),
                },
              })
            : await prisma.user.create({
                data: {
                  name: emp.name,
                  email: emp.email,
                  role: emp.role,
                  phone: emp.phone,
                  password: hashedPassword,
                  emailVerified: new Date(),
                },
              });
          await prisma.employee.update({
            where: { id: existing.id },
            data: { userId: linkedUser.id },
          });
        }

        if (!preserveExisting) {
          await prisma.employee.update({
            where: { id: existing.id },
            data: {
              name: emp.name,
              email: emp.email,
              phone: emp.phone,
              roleTitle: emp.roleTitle,
              isActive: true,
            },
          });
        }

        console.log(`✓ Synchronized ${emp.employeeCode}: ${emp.name} (${emp.roleTitle})`);
      } else {
        const hashedPassword = await bcrypt.hash(emp.defaultPassword, 10);
        const existingUser = await prisma.user.findFirst({
          where: { email: { equals: emp.email, mode: 'insensitive' } },
        });
        const user = existingUser
          ? await prisma.user.update({
              where: { id: existingUser.id },
              data: {
                role: emp.role,
                emailVerified: existingUser.emailVerified ?? new Date(),
                ...(!existingUser.password ? { password: hashedPassword } : {}),
              },
            })
          : await prisma.user.create({
              data: {
                name: emp.name,
                email: emp.email,
                role: emp.role,
                phone: emp.phone,
                password: hashedPassword,
                emailVerified: new Date(),
              },
            });

        await prisma.employee.create({
          data: {
            employeeCode: emp.employeeCode,
            name: emp.name,
            email: emp.email,
            phone: emp.phone,
            roleTitle: emp.roleTitle,
            isActive: true,
            userId: user.id,
          },
        });

        console.log(`✓ Created ${emp.employeeCode}: ${emp.name} (${emp.roleTitle})`);
      }
    }

    console.log('All 5 core team members synchronized.');
  } finally {
    await prisma.$disconnect();
  }
}

export async function ensureCoreEmployees() {
  await seedEmployees({ preserveExisting: true });
}
