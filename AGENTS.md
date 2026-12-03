# Backend LDP

Lee la especificación de LDP (REQUERIMIENTOS.md, ARQUITECTURA.md y EMISION_DOCUMENTAL.md) en el directorio vecino. Conserva cada dominio bajo src/modules. Usa la migración versionada para evolucionar el esquema, mantiene synchronize=false y usa una base aislada al verificar cambios de esquema. Los cambios operativos requieren rol en el servidor, validación, control de versión cuando hay una edición o avance, y evento de auditoría en la misma transacción. Ejecuta npm run typecheck y npm run build antes de entregar.
