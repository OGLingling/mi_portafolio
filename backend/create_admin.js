// Crea o actualiza el usuario administrador con la contraseña hasheada (bcrypt).
// Uso: define ADMIN_USER y ADMIN_PASSWORD en backend/.env y ejecuta `npm run create-admin`.
// Después borra ADMIN_PASSWORD del .env: ya no se necesita.
require('dotenv').config();
const { Client } = require('pg');
const bcrypt = require('bcryptjs');

const { DATABASE_URL, ADMIN_USER, ADMIN_PASSWORD } = process.env;

if (!DATABASE_URL || !ADMIN_USER || !ADMIN_PASSWORD) {
    console.error('Necesitas DATABASE_URL, ADMIN_USER y ADMIN_PASSWORD en backend/.env');
    process.exit(1);
}
if (ADMIN_PASSWORD.length < 12) {
    console.error('Usa una contraseña de al menos 12 caracteres.');
    process.exit(1);
}

async function run() {
    const client = new Client({ connectionString: DATABASE_URL });
    try {
        await client.connect();
        const hash = await bcrypt.hash(ADMIN_PASSWORD, 12);
        await client.query(
            `INSERT INTO users (username, password) VALUES ($1, $2)
             ON CONFLICT (username) DO UPDATE SET password = EXCLUDED.password`,
            [ADMIN_USER, hash]
        );
        // Elimina la cuenta antigua con contraseña en texto plano si tenía otro nombre.
        await client.query(`DELETE FROM users WHERE username <> $1 AND password NOT LIKE '$2%'`, [ADMIN_USER]);
        console.log(`Usuario admin "${ADMIN_USER}" guardado con contraseña hasheada.`);
    } catch (err) {
        console.error('Error:', err.message);
        process.exitCode = 1;
    } finally {
        await client.end();
    }
}

run();
