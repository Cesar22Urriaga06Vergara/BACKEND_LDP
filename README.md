# Backend LDP

API NestJS 11, TypeORM y MariaDB/MySQL. Consulta [puesta en marcha, esquema y contratos](../LDP/ARQUITECTURA.md).

1. Crea el esquema vacío en HeidiSQL y copia .env.example a .env. Completa los datos de conexión.
2. Ejecuta `npm ci` y `npm run dev`. La migración inicial corre al arrancar por defecto.
3. Importa el catálogo con `npm run import:catalogo -- ..\LDP\catalogo_operativo.json`.
4. Genera códigos individuales con `npm run crear:actor -- FISICO "Nombre"` y repite con los permisos RUTAS y PLANTA según corresponda.

Compila con `npm run build` y ejecuta el compilado con `npm start`.

Los contratos y la puesta en marcha de esta fase están en [Emisión y control de formatos](../LDP/EMISION_DOCUMENTAL.md).
