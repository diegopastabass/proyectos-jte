/**
 * Texto legible de un error para el log: tipo, mensaje, datos del error de
 * PostgreSQL si los hay (código, detalle, consulta y parámetros) y stack.
 */
export function describirError(error: unknown): string {
  if (!(error instanceof Error)) return `Valor lanzado: ${String(error)}`;

  const e = error as Error & {
    query?: string;
    parameters?: unknown[];
    driverError?: {
      code?: string;
      detail?: string;
      hint?: string;
      position?: string;
    };
    code?: string;
    detail?: string;
    hint?: string;
  };
  const pg = e.driverError ?? e;
  const partes = [`${e.name}: ${e.message}`];
  if (pg.code) partes.push(`  código PostgreSQL: ${pg.code}`);
  if (pg.detail) partes.push(`  detalle: ${pg.detail}`);
  if (pg.hint) partes.push(`  sugerencia: ${pg.hint}`);
  if (e.query)
    partes.push(
      `  consulta: ${e.query.replace(/\s+/g, ' ').trim().slice(0, 600)}`,
    );
  if (e.parameters)
    partes.push(`  parámetros: ${JSON.stringify(e.parameters).slice(0, 300)}`);
  if (e.stack) partes.push(e.stack.split('\n').slice(1, 8).join('\n'));
  return partes.join('\n');
}
