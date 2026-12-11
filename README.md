# Portafolio — Lino Ling

Portafolio personal de **Lino Carlos Ling Rodriguez**, estudiante de Ingeniería de Software con Inteligencia Artificial en SENATI.

🔗 **Sitio:** https://oglingling.github.io/mi_portafolio/

## Tecnologías

- **Frontend:** HTML, CSS y JavaScript sin frameworks (animación en canvas, IntersectionObserver)
- **Backend (opcional, solo local):** Node.js, Express, PostgreSQL (Neon o Docker), bcrypt y JWT

## Cómo funciona

| Dónde | De dónde salen los proyectos | Panel admin |
|---|---|---|
| GitHub Pages | `data/projects.json` | Oculto |
| Local con el backend encendido | API → PostgreSQL | Disponible |
| Local sin backend | `data/projects.json` | Visible, pero sin API |

Para añadir un proyecto al sitio público, edita `data/projects.json`.

## Ejecutar el backend en local

```bash
cd backend
cp .env.example .env        # rellena DATABASE_URL, JWT_SECRET, ADMIN_USER y ADMIN_PASSWORD
npm install
npm run setup-db            # crea las tablas
npm run create-admin        # crea el admin con contraseña hasheada; luego borra ADMIN_PASSWORD de .env
npm start                   # API en http://localhost:3000
```

Sirve el frontend con Live Server (puerto 5500) u otro servidor estático. Si usas otro puerto, añádelo a `ALLOWED_ORIGINS`.

Para usar PostgreSQL local en vez de Neon: define `POSTGRES_USER` y `POSTGRES_PASSWORD` en `.env` y ejecuta `docker compose up -d`.

## Seguridad

- Las contraseñas se guardan con bcrypt; las rutas que crean, editan o borran proyectos exigen un token JWT.
- El login bloquea una IP durante 15 minutos tras 5 intentos fallidos.
- Las credenciales solo viven en `backend/.env`, que está en `.gitignore`.
