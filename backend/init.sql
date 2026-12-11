-- Esquema de la base de datos. No contiene usuarios ni contraseñas:
-- el admin se crea con `npm run create-admin`.
CREATE TABLE IF NOT EXISTS users (
    id SERIAL PRIMARY KEY,
    username VARCHAR(50) UNIQUE NOT NULL,
    password VARCHAR(255) NOT NULL -- hash bcrypt, nunca texto plano
);

CREATE TABLE IF NOT EXISTS projects (
    id SERIAL PRIMARY KEY,
    title VARCHAR(255) NOT NULL,
    image_url TEXT,
    description TEXT,
    url TEXT,
    technologies TEXT
);
