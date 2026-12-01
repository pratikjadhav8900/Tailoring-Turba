const { execSync } = require('child_process');

console.log('🏁 Running custom build runner...');

try {
  // 1. Generate Prisma Client
  console.log('📦 Generating Prisma Client...');
  execSync('npx prisma generate', { stdio: 'inherit' });

  // 2. Apply pending Prisma migrations on Vercel production builds only
  if (process.env.VERCEL_ENV === 'production') {
    const migrationDbUrl = process.env.DATABASE_URL_UNPOOLED || process.env.DATABASE_URL;
    if (!migrationDbUrl) {
      throw new Error('DATABASE_URL_UNPOOLED or DATABASE_URL must be set for production migrations.');
    }
    console.log('🗄️ Applying pending Prisma migrations (production)...');
    execSync('npx prisma migrate deploy', {
      stdio: 'inherit',
      env: { ...process.env, DATABASE_URL: migrationDbUrl },
    });

    console.log('👥 Ensuring core staff accounts exist (production)...');
    execSync(
      'npx tsx -e "import { ensureCoreEmployees } from \'./prisma/seeds/employees\'; ensureCoreEmployees().catch((e) => { console.error(e); process.exit(1); });"',
      {
        stdio: 'inherit',
        env: { ...process.env, DATABASE_URL: migrationDbUrl },
      }
    );
  }

  // 3. Build Next.js
  console.log('🚀 Compiling Next.js production build...');
  execSync('npx next build', { stdio: 'inherit' });

  console.log('✨ Build process finished successfully!');
} catch (error) {
  console.error('❌ Build runner failed:', error.message);
  process.exit(1);
}
