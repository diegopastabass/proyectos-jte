// Todo el texto de la landing vive aquí para editarlo sin tocar los componentes.
// Las cifras salen del inventario del repo (CATALOGO_FEATURES.md §12, diciembre 2026).
// No agregues cifras, testimonios ni logos de clientes sin confirmarlos.

export const CONTACTO = {
  // Por completar antes de publicar: el formulario arma un correo a esta dirección.
  email: '{{correo_contacto}}',
  // Opcional: número en formato internacional sin "+" ni espacios, p. ej. 56912345678.
  whatsapp: '',
};

export const PORTAL_CLIENTES = '/clientes/';

export type SceneId =
  | 'intro'
  | 'pozos'
  | 'apr'
  | 'tableros'
  | 'agro'
  | 'terreno'
  | 'finanzas'
  | 'panel';

export interface TipoProyecto {
  id: SceneId;
  nav: string;
  eyebrow: string;
  titulo: string;
  texto: string;
  puntos: string[];
  para: string;
}

/**
 * Tipos de proyecto que JTE tiene hoy en producción, en el orden del recorrido.
 * Cada uno corresponde a una escena del mundo isométrico (world/scenes.tsx).
 */
export const TIPOS: TipoProyecto[] = [
  {
    id: 'pozos',
    nav: 'Pozos y DGA',
    eyebrow: 'Pozos y reporte DGA',
    titulo: 'El reporte a la DGA sale solo, todos los días',
    texto:
      'Medimos caudal, totalizador y nivel freático del pozo y enviamos la medición diaria a la Dirección General de Aguas. Cada envío queda guardado con la respuesta de la DGA.',
    puntos: ['Caudal y totalizador', 'Nivel freático', 'Historial de envíos'],
    para: 'Pozos con obligación de monitoreo de extracciones',
  },
  {
    id: 'apr',
    nav: 'Agua potable rural',
    eyebrow: 'APR y SSR',
    titulo: 'Sepa el nivel del estanque antes de que falte el agua',
    texto:
      'Diagrama del sistema en vivo con pozos, bombas y estanques. Si el nivel baja del mínimo o un equipo deja de enviar datos, el comité recibe un aviso por WhatsApp.',
    puntos: ['Diagrama SCADA animado', 'Alertas por WhatsApp', 'Resumen mensual de consumo'],
    para: 'Comités de agua potable rural y servicios sanitarios rurales',
  },
  {
    id: 'tableros',
    nav: 'Tableros eléctricos',
    eyebrow: 'Tableros eléctricos y bombas',
    titulo: 'Detecte la falla de la bomba antes de que se queme',
    texto:
      'Leemos tensión y corriente por fase desde el tablero. El panel calcula desbalance, arranques, energía por metro cúbico y un puntaje de salud de cada bomba.',
    puntos: ['Tensión y corriente por fase', 'Desbalance y arranques', 'kWh por m³ bombeado'],
    para: 'Salas de bombas con tablero y PLC',
  },
  {
    id: 'agro',
    nav: 'Riego y agro',
    eyebrow: 'Riego, viñas e invernaderos',
    titulo: 'Riego, consumo y clima de cada sector en un mapa',
    texto:
      'Riego por sectores sobre el plano del campo, consumo diario y mensual por línea en viñas, y temperatura, humedad y VPD de invernaderos con su rango permitido e informe en PDF.',
    puntos: ['Riego por sectores', 'Consumo por línea', 'Temperatura, humedad y VPD'],
    para: 'Agrícolas, viñas y viveros',
  },
  {
    id: 'terreno',
    nav: 'Gestión en terreno',
    eyebrow: 'Herramientas de gestión en terreno',
    titulo: 'Informes de terreno firmados y en PDF, desde el celular',
    texto:
      'Informes de mantención con fotos y firma del técnico y del cliente, sesiones de medición, checklist de vehículos con alertas de revisión técnica y cotizaciones en PDF.',
    puntos: ['Mantención con firma', 'Checklist de flota', 'Cotizaciones en PDF'],
    para: 'Equipos de mantención y empresas con flota',
  },
  {
    id: 'finanzas',
    nav: 'Conciliación',
    eyebrow: 'Conciliación bancaria',
    titulo: 'Cartola y SII conciliados en minutos, no en días',
    texto:
      'Importa cartolas de BancoEstado y Banco de Chile y el registro de compras y ventas del SII. Un motor sugiere qué movimiento corresponde a cada documento y lleva el balance e IVA por proyecto.',
    puntos: ['Cartolas bancarias', 'RCV del SII', 'Balance e IVA por proyecto'],
    para: 'Administración y finanzas de pymes',
  },
];

export const ESCENA_INTRO = {
  eyebrow: 'Lo que hacemos hoy',
  titulo: 'Recorra las instalaciones que ya monitoreamos',
  texto: 'Baje para pasar por cada tipo de proyecto. Todos terminan en el mismo lugar: un panel web con sus datos.',
};

export const ESCENA_PANEL = {
  eyebrow: 'Un solo lugar',
  titulo: 'Todo llega a un panel web que abre desde el celular',
  texto: 'Cada cliente tiene su propio panel en jteanalytics.cl, con sus datos, sus alertas y sus reportes.',
  puntos: ['Acceso desde cualquier navegador', 'Exportación a Excel', 'Datos en hora de Chile'],
};

export const PROBLEMAS = [
  {
    dolor: 'Se entera del estanque vacío cuando llama un vecino',
    solucion: 'Aviso por WhatsApp cuando el nivel cruza el mínimo o el equipo deja de transmitir.',
  },
  {
    dolor: 'Alguien copia lecturas a mano para cumplir con la DGA',
    solucion: 'La medición diaria se envía sola y queda el respaldo de cada envío.',
  },
  {
    dolor: 'La bomba falla y nadie vio venir el desbalance',
    solucion: 'El panel eléctrico muestra fases, arranques y eficiencia día a día.',
  },
];

export const PASOS = [
  {
    titulo: 'Conectamos sus equipos',
    texto:
      'Usamos el PLC, la RTU o el medidor que ya tiene, o instalamos uno. Los datos viajan por MQTT o por internet móvil.',
  },
  {
    titulo: 'Los datos llegan cada pocos minutos',
    texto:
      'Las lecturas se guardan en nuestra base de datos y aparecen en su panel web, ordenadas en hora de Chile.',
  },
  {
    titulo: 'Recibe alertas y reportes',
    texto:
      'Avisos por WhatsApp, reporte diario a la DGA, exportación a Excel e informes en PDF, según lo que necesite.',
  },
];

export const FUNCIONES = [
  {
    titulo: 'Diagrama del proceso en vivo',
    texto: 'Pozos, bombas, cañerías y estanques animados con el nivel y el caudal reales.',
    destacado: true,
  },
  {
    titulo: 'Alertas por WhatsApp',
    texto: 'Nivel crítico, equipo sin datos por más de 30 minutos y aviso cuando se recupera.',
  },
  {
    titulo: 'Reporte a la DGA',
    texto: 'Caudal, totalizador y nivel freático enviados cada día con su comprobante.',
  },
  {
    titulo: 'Exportación a Excel',
    texto: 'Elija el rango de fechas y descargue las lecturas listas para su planilla.',
  },
  {
    titulo: 'Resumen mensual',
    texto: 'Calendario con el consumo de cada día, horas de bomba y proyección al cierre del mes.',
  },
];

// Cifras tomadas del inventario del repo. Revísalas cuando cambie el inventario.
export const CIFRAS = [
  { valor: '30+', etiqueta: 'instalaciones de agua monitoreadas' },
  { valor: '10', etiqueta: 'aplicaciones de gestión en uso' },
  { valor: '2 a 5 min', etiqueta: 'entre lecturas de cada equipo' },
  { valor: '1 al día', etiqueta: 'reporte automático a la DGA por pozo' },
];

export const PREGUNTAS = [
  {
    p: '¿Tengo que cambiar los equipos que ya tengo instalados?',
    r: 'Normalmente no. Leemos los datos del PLC, la RTU o el medidor existente. Si falta un sensor o un equipo de comunicación, lo cotizamos aparte.',
  },
  {
    p: '¿Qué pasa si se corta internet en la instalación?',
    r: 'El panel muestra hace cuánto llegó el último dato de cada equipo. Si pasan más de 30 minutos sin datos, se envía un aviso por WhatsApp y otro cuando la conexión vuelve.',
  },
  {
    p: '¿Cómo funciona el reporte a la DGA?',
    r: 'Una vez al día tomamos la medición del pozo (caudal, totalizador y nivel freático) y la enviamos con el código de obra. Cada envío queda registrado con la respuesta de la DGA y se puede revisar desde el panel.',
  },
  {
    p: '¿Quién recibe las alertas?',
    r: 'Las personas que usted defina, por WhatsApp. Podemos separar un grupo para el comité o la administración y otro para el equipo técnico.',
  },
  {
    p: '¿Puedo descargar mis datos?',
    r: 'Sí. Los paneles permiten exportar las lecturas a Excel por rango de fechas, y algunos generan informes en PDF.',
  },
  {
    p: '¿Sirve para algo distinto del agua?',
    r: 'Sí. Además de pozos y estanques tenemos clima de invernaderos, riego por sectores y aplicaciones de gestión como mantención, checklist de vehículos, cotizaciones y conciliación bancaria.',
  },
  {
    p: '¿Ya soy cliente, dónde entro a mi panel?',
    r: 'En el portal de clientes encontrará el acceso directo a su panel.',
  },
];

export const TAGLINE =
  'Medimos cada litro y cada amper para que usted decida con datos y no con llamadas de emergencia.';

export const TIPOS_INSTALACION = [
  'Agua potable rural (APR o SSR)',
  'Pozo con reporte a la DGA',
  'Tablero eléctrico o sala de bombas',
  'Riego, viña o invernadero',
  'Gestión en terreno o flota',
  'Conciliación bancaria',
  'Otro',
];
