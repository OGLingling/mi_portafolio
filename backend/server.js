require('dotenv').config();
const express = require('express');
const { Pool } = require('pg');
const cors = require('cors');
const bcrypt = require('bcryptjs');
const jwt = require('jsonwebtoken');

// --- Configuración obligatoria (falla rápido si falta algo) ---
const { DATABASE_URL, JWT_SECRET } = process.env;
if (!DATABASE_URL) {
    console.error('Falta DATABASE_URL en backend/.env (mira .env.example).');
    process.exit(1);
}
if (!JWT_SECRET || JWT_SECRET.length < 32) {
    console.error('Falta JWT_SECRET en backend/.env o tiene menos de 32 caracteres.');
    process.exit(1);
}

const port = process.env.PORT || 3000;
const allowedOrigins = (process.env.ALLOWED_ORIGINS || 'http://localhost:5500,http://127.0.0.1:5500')
    .split(',')
    .map(o => o.trim())
    .filter(Boolean);

const app = express();

app.use(cors({
    origin(origin, callback) {
        // Peticiones sin Origin (curl, Postman) se permiten; los navegadores siempre envían Origin.
        if (!origin || allowedOrigins.includes(origin)) return callback(null, true);
        return callback(new Error('Origen no permitido por CORS'));
    }
}));
// Las imágenes llegan comprimidas a ~800px en JPEG desde el frontend; 2 MB sobra.
app.use(express.json({ limit: '2mb' }));

// El modo SSL lo decide la propia DATABASE_URL (?sslmode=require para Neon).
const pool = new Pool({ connectionString: DATABASE_URL });

pool.query('SELECT NOW()')
    .then(() => console.log('Base de datos PostgreSQL conectada con éxito.'))
    .catch(err => console.error('Error conectando a la base de datos:', err.message));

// --- Autenticación ---
function requireAuth(req, res, next) {
    const header = req.headers.authorization || '';
    const [scheme, token] = header.split(' ');
    if (scheme !== 'Bearer' || !token) {
        return res.status(401).json({ error: 'No autenticado' });
    }
    try {
        req.user = jwt.verify(token, JWT_SECRET);
        return next();
    } catch {
        return res.status(401).json({ error: 'Sesión inválida o expirada' });
    }
}

// Freno simple contra fuerza bruta: 5 intentos fallidos por IP cada 15 minutos.
const failedLogins = new Map();
const MAX_ATTEMPTS = 5;
const WINDOW_MS = 15 * 60 * 1000;

function isBlocked(ip) {
    const entry = failedLogins.get(ip);
    if (!entry) return false;
    if (Date.now() - entry.first > WINDOW_MS) {
        failedLogins.delete(ip);
        return false;
    }
    return entry.count >= MAX_ATTEMPTS;
}

function registerFailure(ip) {
    const entry = failedLogins.get(ip);
    if (!entry || Date.now() - entry.first > WINDOW_MS) {
        failedLogins.set(ip, { count: 1, first: Date.now() });
    } else {
        entry.count++;
    }
}

app.post('/api/login', async (req, res) => {
    const ip = req.ip;
    if (isBlocked(ip)) {
        return res.status(429).json({ success: false, message: 'Demasiados intentos. Espera 15 minutos.' });
    }

    const { username, password } = req.body || {};
    if (typeof username !== 'string' || typeof password !== 'string') {
        return res.status(400).json({ success: false, message: 'Datos inválidos' });
    }

    try {
        const result = await pool.query('SELECT id, username, password FROM users WHERE username = $1', [username]);
        const user = result.rows[0];
        // bcrypt.compare solo funciona con hashes; una contraseña en texto plano antigua nunca coincidirá.
        const valid = user ? await bcrypt.compare(password, user.password) : false;

        if (!valid) {
            registerFailure(ip);
            return res.status(401).json({ success: false, message: 'Credenciales inválidas' });
        }

        failedLogins.delete(ip);
        const token = jwt.sign({ sub: user.id, username: user.username }, JWT_SECRET, { expiresIn: '2h' });
        return res.json({ success: true, token });
    } catch (err) {
        console.error(err);
        return res.status(500).json({ error: 'Error del servidor' });
    }
});

// --- Validación de proyectos ---
function validateProject(body, { requireImage }) {
    const { title, imageUrl, description, url, technologies } = body || {};

    if (typeof title !== 'string' || !title.trim() || title.length > 255) return 'Título inválido';
    if (typeof description !== 'string' || !description.trim() || description.length > 2000) return 'Descripción inválida';
    if (!Array.isArray(technologies) || technologies.some(t => typeof t !== 'string')) return 'Tecnologías inválidas';
    if (url) {
        try {
            const parsed = new URL(url);
            if (!['http:', 'https:'].includes(parsed.protocol)) return 'La URL debe empezar con http o https';
        } catch {
            return 'URL inválida';
        }
    }
    if (imageUrl && !/^data:image\/(jpeg|png|webp);base64,/.test(imageUrl)) return 'Imagen inválida';
    if (requireImage && !imageUrl) return 'La imagen es obligatoria';
    return null;
}

function techToString(technologies) {
    return technologies.map(t => t.trim()).filter(Boolean).join(',');
}

// --- Rutas públicas ---
app.get('/api/projects', async (req, res) => {
    try {
        const result = await pool.query('SELECT * FROM projects ORDER BY id DESC');
        const projects = result.rows.map(row => ({
            ...row,
            technologies: row.technologies ? row.technologies.split(',') : []
        }));
        res.json(projects);
    } catch (err) {
        console.error(err);
        res.status(500).json({ error: 'Error obteniendo proyectos' });
    }
});

// --- Rutas protegidas (requieren token) ---
app.post('/api/projects', requireAuth, async (req, res) => {
    const error = validateProject(req.body, { requireImage: true });
    if (error) return res.status(400).json({ error });

    const { title, imageUrl, description, url, technologies } = req.body;
    try {
        const result = await pool.query(
            'INSERT INTO projects (title, image_url, description, url, technologies) VALUES ($1, $2, $3, $4, $5) RETURNING *',
            [title.trim(), imageUrl, description.trim(), url || null, techToString(technologies)]
        );
        res.status(201).json(result.rows[0]);
    } catch (err) {
        console.error(err);
        res.status(500).json({ error: 'Error guardando proyecto' });
    }
});

app.put('/api/projects/:id', requireAuth, async (req, res) => {
    const id = Number(req.params.id);
    if (!Number.isInteger(id)) return res.status(400).json({ error: 'ID inválido' });

    const error = validateProject(req.body, { requireImage: false });
    if (error) return res.status(400).json({ error });

    const { title, imageUrl, description, url, technologies } = req.body;
    try {
        // Si no llega imagen nueva, se conserva la actual.
        const result = await pool.query(
            `UPDATE projects
             SET title = $1, image_url = COALESCE($2, image_url), description = $3, url = $4, technologies = $5
             WHERE id = $6 RETURNING *`,
            [title.trim(), imageUrl || null, description.trim(), url || null, techToString(technologies), id]
        );
        if (result.rows.length === 0) {
            return res.status(404).json({ error: 'Proyecto no encontrado' });
        }
        res.json(result.rows[0]);
    } catch (err) {
        console.error(err);
        res.status(500).json({ error: 'Error actualizando proyecto' });
    }
});

app.delete('/api/projects/:id', requireAuth, async (req, res) => {
    const id = Number(req.params.id);
    if (!Number.isInteger(id)) return res.status(400).json({ error: 'ID inválido' });

    try {
        const result = await pool.query('DELETE FROM projects WHERE id = $1', [id]);
        if (result.rowCount === 0) return res.status(404).json({ error: 'Proyecto no encontrado' });
        res.json({ success: true });
    } catch (err) {
        console.error(err);
        res.status(500).json({ error: 'Error eliminando proyecto' });
    }
});

// Errores no controlados (incluye el rechazo de CORS): sin filtrar detalles internos.
app.use((err, req, res, next) => {
    if (err.message === 'Origen no permitido por CORS') {
        return res.status(403).json({ error: err.message });
    }
    console.error(err);
    res.status(500).json({ error: 'Error del servidor' });
});

app.listen(port, () => {
    console.log(`API Backend corriendo en http://localhost:${port}`);
});
