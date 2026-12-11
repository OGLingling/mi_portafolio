// Crea las tablas en la base de datos indicada en DATABASE_URL.
// El usuario admin se crea aparte con `npm run create-admin` (contraseña hasheada).
require('dotenv').config();
const { Client } = require('pg');
const fs = require('fs');
const path = require('path');

if (!process.env.DATABASE_URL) {
    console.error('Falta DATABASE_URL en backend/.env');
    process.exit(1);
}

const sql = fs.readFileSync(path.join(__dirname, 'init.sql'), 'utf8');

async function run() {
    const client = new Client({ connectionString: process.env.DATABASE_URL });
    try {
        await client.connect();
        await client.query(sql);
        console.log('Tablas creadas (o ya existían).');
    } catch (err) {
        console.error('Error:', err.message);
        process.exitCode = 1;
    } finally {
        await client.end();
    }
}

run();
