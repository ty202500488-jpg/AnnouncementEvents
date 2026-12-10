const path = require('path');
const { Pool } = require('pg');
require('dotenv').config({ path: path.join(__dirname, '.env') });

const useConnectionString = Boolean(process.env.DATABASE_URL && String(process.env.DATABASE_URL).trim());
const useSsl =
    String(process.env.DB_SSL || '').toLowerCase() === 'true' ||
    (useConnectionString && !/localhost|127\.0\.0\.1/i.test(process.env.DATABASE_URL));

const poolConfig = useConnectionString
    ? {
          connectionString: process.env.DATABASE_URL.trim(),
          ...(useSsl ? { ssl: { rejectUnauthorized: false } } : {}),
          connectionTimeoutMillis: 10000
      }
    : {
          user: process.env.DB_USER || 'postgres',
          host: process.env.DB_HOST || 'localhost',
          database: process.env.DB_NAME || 'announcement_events',
          password: String(process.env.DB_PASSWORD || ''),
          port: Number(process.env.DB_PORT || 5432),
          ...(useSsl ? { ssl: { rejectUnauthorized: false } } : {}),
          connectionTimeoutMillis: 5000
      };

const pool = new Pool(poolConfig);

pool.query('SELECT NOW()', (err, res) => {
    if (err) {
        console.error('❌ DATABASE CONNECTION FAILED:', err.message);
        console.error('💡 TIP: Verify DB_USER, DB_PASSWORD, DB_NAME, and DB_PORT in server/.env');
    } else {
        console.log('✅ DATABASE CONNECTED SUCCESSFULLY at:', res.rows[0].now);
    }
});

pool.on('error', (err) => {
    console.error('Unexpected error on idle database client:', err.message);
});

module.exports = pool;
