const dotenv = require('dotenv');

dotenv.config({ quiet: true });

const app = require('./app');
const { closePool } = require('./db/pool');

const port = process.env.PORT || 3000;

const server = app.listen(port, () => {
  console.log(`Clinic Appointments server listening on http://localhost:${port}`);
});

let shuttingDown = false;

async function shutdown(signal) {
  if (shuttingDown) {
    return;
  }
  shuttingDown = true;
  console.log(`\nReceived ${signal}. Closing HTTP server and PostgreSQL connection pool...`);

  server.close(async () => {
    try {
      await closePool();
      console.log('PostgreSQL connection pool closed cleanly.');
      process.exit(0);
    } catch (err) {
      console.error('Error while closing PostgreSQL pool:', err.message);
      process.exit(1);
    }
  });
}

process.on('SIGINT', () => shutdown('SIGINT'));
process.on('SIGTERM', () => shutdown('SIGTERM'));
