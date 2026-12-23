import 'dotenv/config';
import { importDatasetToDatabase } from './import-dataset.ts';
import { pool } from '../src/db/index.ts';

async function main() {
  console.log('Starting Twiggy Genie dataset seed...');
  const summary = await importDatasetToDatabase();
  console.log(JSON.stringify(summary, null, 2));
  if (summary.errors.length > 0) {
    console.warn(`Completed with ${summary.errors.length} validation warning(s).`);
  } else {
    console.log(
      `Seeded ${summary.restaurantsInserted} restaurants and ${summary.dishesInserted} dishes cleanly.`,
    );
  }
}

main()
  .catch((err) => {
    console.error('Seed failed:', err);
    process.exitCode = 1;
  })
  .finally(async () => {
    await pool.end();
  });
