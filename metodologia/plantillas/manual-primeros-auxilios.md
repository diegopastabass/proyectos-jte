# Manual de primeros auxilios: <nombre del servidor>

> Hoja para que una persona **no técnica** actúe con seguridad cuando algo se cae y la persona de guardia no responde. Solo se hace lo que está escrito aquí. Ante cualquier duda: no tocar y seguir llamando.

| Campo | Valor |
|-------|-------|
| Servidor | <nombre / dirección> |
| Cómo se accede | <escritorio remoto, consola…> (las credenciales **no** van en este archivo) |
| Persona de guardia | Ver calendario de guardia |
| Plan B | <a quién más llamar> |
| Última revisión | AAAA-MM-DD |

## 1. Antes de hacer nada

1. Llama a la persona de guardia. Si no responde en <30> minutos, sigue con este manual.
2. Anota la hora y lo que ves (captura de pantalla si puedes).

## 2. Qué corre en este servidor

| Servicio | Para qué sirve | Cómo saber si funciona |
|----------|----------------|------------------------|
| <api-cliente> | API del dashboard de <Cliente> | Abrir `https://app.jteanalytics.cl/<cliente>/` y ver datos de hoy |

## 3. Acciones seguras

### Reiniciar **un solo** servicio

1. <Pasos exactos, idealmente un único comando o acceso directo ya preparado.>
2. Espera 1 minuto y comprueba que el servicio volvió (tabla de la §2).

### Comprobar que el resto sigue funcionando

1. <Pasos para revisar los demás servicios.>

## 4. No hacer

- No reiniciar el servidor completo si solo falla un servicio.
- No cambiar configuraciones ni probar soluciones que no estén en esta hoja.
- No dar por resuelto el problema sin revisar la tabla de la §2 completa.

## 5. Después

- Avisa al cliente que el servicio se restableció (o que se sigue trabajando).
- Registra lo ocurrido en el issue del incidente.
