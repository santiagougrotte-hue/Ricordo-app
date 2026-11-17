import type { Locality, Product, ShippingZone, StoreSettings } from '../types';
import fotoMano from '../../assets/fotos/cabutia-mano.webp';
import fotoCorte from '../../assets/fotos/cabutia-corte.webp';
import videoAmasado from '../../assets/fotos/amasado-masa-nero.mp4';
import fotoCabutiaIng from '../../assets/fotos/cabutia-ingredientes.webp';
import fotoOsobuco from '../../assets/fotos/osobuco-mano.webp';
import fotoOsobucoIng from '../../assets/fotos/osobuco-ingredientes.webp';
import fotoEspinaca from '../../assets/fotos/espinaca-mano.webp';
import fotoEspinacaIng from '../../assets/fotos/espinaca-ingredientes.webp';
import fotoJyq from '../../assets/fotos/jamon-queso-mano.webp';
import fotoJyqIng from '../../assets/fotos/jamon-queso-ingredientes.webp';
import fotoSalsa from '../../assets/fotos/salsa-potes.webp';
import fotoSalsa2 from '../../assets/fotos/salsa-casera.webp';
import fotoLasana from '../../assets/fotos/lasana-para-compartir.webp';
import videoLasana from '../../assets/fotos/lasana-video.mp4';

// Datos de ejemplo — los mismos que netlify/database/migrations/*_example-data. Precios, rellenos y CPs son ilustrativos.
// Gusto real (igual que netlify/database/migrations/*_gusto-cabutia).
export const CABUTIA: Product = {
  id: '00000000-0000-4000-8000-000000000010',
  slug: 'sorrentinos-cabutia',
  name: 'Cabutia',
  pastaType: 'sorrentinos',
  filling: 'Cabutia asada, ajo asado, muzzarella, sardo y almendras picadas',
  description: 'Nueva masa nero: negra por fuera, naranja por dentro. Cada caja trae 12 sorrentinos.',
  unitsPerBox: 12,
  price: 11500,
  stock: 20,
  lowStockThreshold: 4,
  featured: true,
  countsAsBox: true,
  sortOrder: 1,
  media: [
    { id: 'm-cab-1', url: fotoMano, kind: 'photo', alt: 'Sorrentino de masa nero en la mano, sobre la bandeja enharinada', isCover: true, sortOrder: 0 },
    { id: 'm-cab-2', url: fotoCorte, kind: 'photo', alt: 'Sorrentino de cabutia cortado al medio, con el relleno naranja a la vista', isCover: false, sortOrder: 1 },
    { id: 'm-cab-4', url: videoAmasado, kind: 'video', alt: 'Amasando la masa nero y sorrentinos recién hechos', isCover: false, sortOrder: 3 },
    { id: 'm-cab-5', url: fotoCabutiaIng, kind: 'photo', alt: 'Lo que lleva: cabutia asada, sardo, almendras, muzzarella y ajo asado, alrededor de un sorrentino de masa nero', isCover: false, sortOrder: 4 },
  ],
};

// Igual que netlify/database/migrations/*_gusto-osobuco.
export const OSOBUCO: Product = {
  id: '00000000-0000-4000-8000-000000000011',
  slug: 'sorrentinos-osobuco',
  name: 'Osobuco',
  pastaType: 'sorrentinos',
  filling: 'Osobuco braseado 4 horas al vino tinto y vermut, con zanahoria, apio y cebolla',
  description: 'Osobuco braseado durante 4 horas al vino tinto y vermut, con zanahoria, apio y cebolla. Cada caja trae 12 sorrentinos.',
  unitsPerBox: 12,
  price: 14000,
  stock: 20,
  lowStockThreshold: 4,
  featured: true,
  countsAsBox: true,
  sortOrder: 2,
  media: [
    { id: 'm-oso-1', url: fotoOsobuco, kind: 'photo', alt: 'Sorrentino de osobuco en la mano, sobre la bandeja con el resto de la tanda', isCover: true, sortOrder: 0 },
    { id: 'm-oso-2', url: fotoOsobucoIng, kind: 'photo', alt: 'Lo que lleva: osobuco, zanahoria, apio, vino tinto, vermut y cebolla, alrededor de un sorrentino', isCover: false, sortOrder: 1 },
  ],
};

// Igual que netlify/database/migrations/*_gusto-espinaca.
export const ESPINACA: Product = {
  id: '00000000-0000-4000-8000-000000000012',
  slug: 'raviolones-espinaca',
  name: 'Espinaca',
  pastaType: 'sorrentinos',
  filling: 'Espinaca, ricotta, sardo, muzzarella y nueces picadas',
  description: 'Sorrentinos de espinaca, ricotta, queso sardo, muzzarella y nueces picadas. Cada caja trae 12 sorrentinos.',
  unitsPerBox: 12,
  price: 13000,
  stock: 20,
  lowStockThreshold: 4,
  featured: true,
  countsAsBox: true,
  sortOrder: 3,
  media: [
    { id: 'm-esp-1', url: fotoEspinaca, kind: 'photo', alt: 'Sorrentino de espinaca en la mano, sobre la bandeja con el resto de la tanda', isCover: true, sortOrder: 0 },
    { id: 'm-esp-2', url: fotoEspinacaIng, kind: 'photo', alt: 'Lo que lleva: espinaca, ricotta, sardo, muzzarella y nueces, alrededor de un sorrentino', isCover: false, sortOrder: 1 },
  ],
};

// Igual que netlify/database/migrations/*_gusto-jamon-queso.
export const JAMON_QUESO: Product = {
  id: '00000000-0000-4000-8000-000000000013',
  slug: 'sorrentinos-jamon-queso',
  name: 'Jamón y queso',
  pastaType: 'sorrentinos',
  filling: 'Jamón cocido, muzzarella y queso sardo',
  description: 'Sorrentinos de jamón cocido, muzzarella y queso sardo. Cada caja trae 12 sorrentinos.',
  unitsPerBox: 12,
  price: 11000,
  stock: 20,
  lowStockThreshold: 4,
  featured: true,
  countsAsBox: true,
  sortOrder: 4,
  media: [
    { id: 'm-jyq-1', url: fotoJyq, kind: 'photo', alt: 'Sorrentino de jamón y queso en la mano, sobre la bandeja enharinada', isCover: true, sortOrder: 0 },
    { id: 'm-jyq-2', url: fotoJyqIng, kind: 'photo', alt: 'Lo que lleva: jamón cocido y muzzarella, alrededor de un sorrentino', isCover: false, sortOrder: 1 },
  ],
};

// Igual que netlify/database/migrations/*_salsa-de-tomate (en la demo, con stock para poder probarla).
export const SALSA: Product = {
  id: '00000000-0000-4000-8000-000000000020',
  slug: 'salsa-de-tomate',
  name: 'Salsa de tomate',
  pastaType: 'salsa',
  filling: 'Tomate, albahaca, ajo, laurel y aceite de oliva',
  description: 'Salsa de tomate casera para acompañar tus pastas.',
  unitsPerBox: 12,
  price: 4500,
  stock: 20,
  lowStockThreshold: 3,
  featured: false,
  countsAsBox: false,
  sortOrder: 20,
  media: [
    { id: 'm-salsa-1', url: fotoSalsa, kind: 'photo', alt: 'Potes de salsa de tomate Ricordo: tomate, albahaca, ajo, laurel y aceite de oliva', isCover: true, sortOrder: 0 },
    { id: 'm-salsa-2', url: fotoSalsa2, kind: 'photo', alt: 'Salsa de tomate casera, $4.500', isCover: false, sortOrder: 1 },
  ],
};

// Igual que netlify/database/migrations/*_lasana y *_lasana-lanzamiento (en la demo, con stock para probarla).
export const LASANA: Product = {
  id: '00000000-0000-4000-8000-000000000021',
  slug: 'lasana-de-ragu',
  name: 'Lasaña de ragú',
  pastaType: 'lasagna',
  filling: 'Ragú de bondiola y roast beef, zanahoria, cebolla, apio, vino tinto, salsa de tomate casera, muzzarella y sardo',
  description: 'Bandeja de 800 g, para 2 personas. Ragú de bondiola y roast beef cocinado lento con zanahoria, cebolla, apio y vino tinto, salsa de tomate casera, muzzarella y sardo.',
  unitsPerBox: 1,
  price: 16000,
  listPrice: 18000,
  promoEligible: false,
  stock: 8,
  lowStockThreshold: 3,
  featured: false,
  countsAsBox: true,
  sortOrder: 15,
  media: [
    { id: 'm-lasana-1', url: fotoLasana, kind: 'photo', alt: 'Lasaña para compartir: bandeja de lasaña sin TACC con ragú, muzzarella y sardo', isCover: true, sortOrder: 0 },
    { id: 'm-lasana-2', url: videoLasana, kind: 'video', alt: 'Armando la lasaña: capas de masa, ragú, salsa de tomate, muzzarella y sardo', isCover: false, sortOrder: 1 },
  ],
};

/** Productos de ejemplo: ocultos en la tienda (sirven de modelo en el panel). */
export const EXAMPLE_IDS = [1, 2, 3, 4, 5].map((n) => `00000000-0000-4000-8000-00000000000${n}`);

export const SEED_PRODUCTS: Product[] = [
  CABUTIA,
  OSOBUCO,
  ESPINACA,
  JAMON_QUESO,
  SALSA,
  LASANA,
  {
    id: '00000000-0000-4000-8000-000000000001',
    slug: 'sorrentinos-jamon-muzza-nuez',
    name: 'Jamón, muzza y nuez',
    pastaType: 'sorrentinos',
    filling: 'Jamón cocido, muzzarella y nuez',
    description: 'Los más pedidos. Masa fina de arroz y mandioca, relleno cremoso con nuez picada a cuchillo.',
    unitsPerBox: 12,
    price: 9800,
    stock: 14,
    lowStockThreshold: 3,
    featured: true,
  countsAsBox: true,
    sortOrder: 1,
    media: [],
    shotNote: 'sorrentinos en la tabla, enharinados, ¾ desde arriba',
  },
  {
    id: '00000000-0000-4000-8000-000000000002',
    slug: 'ravioles-ricota-espinaca',
    name: 'Ricota y espinaca',
    pastaType: 'ravioles',
    filling: 'Ricota, espinaca y parmesano',
    description: 'El clásico de los domingos. Ricota bien escurrida, espinaca salteada y un toque de nuez moscada.',
    unitsPerBox: 12,
    price: 8500,
    stock: 2,
    lowStockThreshold: 3,
    featured: true,
  countsAsBox: true,
    sortOrder: 2,
    media: [],
    shotNote: 'ravioles crudos en la caja abierta, cenital',
  },
  {
    id: '00000000-0000-4000-8000-000000000003',
    slug: 'cappellacci-zapallo',
    name: 'Zapallo y nuez moscada',
    pastaType: 'cappellacci',
    filling: 'Zapallo asado, queso y nuez moscada',
    description: 'Zapallo asado al horno hasta que se carameliza. Van perfectos con manteca y salvia.',
    unitsPerBox: 12,
    price: 10200,
    stock: 9,
    lowStockThreshold: 3,
    featured: true,
  countsAsBox: true,
    sortOrder: 3,
    media: [],
    shotNote: 'cappellacci cerrados en fila, luz de ventana',
  },
  {
    id: '00000000-0000-4000-8000-000000000004',
    slug: 'sorrentinos-calabaza-queso-azul',
    name: 'Calabaza y queso azul',
    pastaType: 'sorrentinos',
    filling: 'Calabaza, queso azul y cebolla caramelizada',
    description: 'Para los que se animan: dulce de la calabaza, fuerte del azul.',
    unitsPerBox: 12,
    price: 10500,
    stock: 0,
    lowStockThreshold: 3,
    featured: false,
  countsAsBox: true,
    sortOrder: 4,
    media: [],
    shotNote: 'sorrentino cortado al medio mostrando el relleno',
  },
  {
    id: '00000000-0000-4000-8000-000000000005',
    slug: 'ravioles-verdura-pollo',
    name: 'Verdura y pollo',
    pastaType: 'ravioles',
    filling: 'Pollo, acelga y queso',
    description: 'Suaves, para toda la familia. Pollo desmenuzado a mano con acelga.',
    unitsPerBox: 12,
    price: 8900,
    stock: 20,
    lowStockThreshold: 3,
    featured: false,
  countsAsBox: true,
    sortOrder: 5,
    media: [],
    shotNote: 'plato servido con salsa fileto, mesa de madera',
  },
];

// Igual que netlify/database/migrations/*_localidades-distancia. Costos fijos de ejemplo.
const Z = { discountPerBox: 5, discountMax: 10, tollRoundTrip: 0, avgOrdersPerRoute: 1, minFee: 1000 };
export const SEED_ZONES: ShippingZone[] = [
  // Igual que las migraciones envio-por-cajas y envio-por-localidad: todas calculan por localidad, con envío mínimo.
  { id: 'zone-0', name: 'Hudson / Plátanos / Ranelagh', shippingCost: 2000, minBoxes: 3, freeFromBoxes: 4, deliveryWeekday: 5, deliveryMoment: 'a la noche', distancePricing: true, ...Z },
  { id: 'zone-1', name: 'Berazategui', shippingCost: 1500, minBoxes: 3, freeFromBoxes: 4, deliveryWeekday: 6, deliveryMoment: 'a la mañana', distancePricing: true, ...Z },
  { id: 'zone-2', name: 'Quilmes / Bernal / Wilde', shippingCost: 6000, minBoxes: 4, freeFromBoxes: 6, deliveryWeekday: 6, deliveryMoment: 'a la mañana', distancePricing: true, ...Z, tollRoundTrip: 16000 },
  { id: 'zone-3', name: 'CABA', shippingCost: 7500, minBoxes: 5, freeFromBoxes: 8, deliveryWeekday: 6, deliveryMoment: 'a la mañana', distancePricing: true, ...Z, tollRoundTrip: 16000 },
  { id: 'zone-4', name: 'City Bell / La Plata', shippingCost: 9000, minBoxes: 5, freeFromBoxes: 8, deliveryWeekday: 0, deliveryMoment: '', distancePricing: true, ...Z, tollRoundTrip: 16000 },
];

// Igual que la migración envio-por-localidad: [localidad, partido, zona, km ida y vuelta, peaje ida y vuelta].
const LOC: [string, string, string, number, number][] = [
  ['Guillermo E. Hudson', 'Berazategui', 'zone-0', 16, 0], ['Plátanos', 'Berazategui', 'zone-0', 17, 0], ['Ranelagh', 'Berazategui', 'zone-0', 12, 0], ['Juan María Gutiérrez', 'Berazategui', 'zone-0', 18, 0],
  ['Berazategui Centro', 'Berazategui', 'zone-1', 8, 0], ['Berazategui Oeste', 'Berazategui', 'zone-1', 12, 0], ['Villa España', 'Berazategui', 'zone-1', 10, 0], ['Sourigues', 'Berazategui', 'zone-1', 14, 0],
  ['Quilmes Centro', 'Quilmes', 'zone-2', 40, 8000], ['Quilmes Oeste', 'Quilmes', 'zone-2', 28, 0], ['Bernal', 'Quilmes', 'zone-2', 48, 8000], ['Bernal Oeste', 'Quilmes', 'zone-2', 36, 0],
  ['Don Bosco', 'Quilmes', 'zone-2', 52, 8000], ['Ezpeleta', 'Quilmes', 'zone-2', 11, 0], ['Ezpeleta Oeste', 'Quilmes', 'zone-2', 16, 0], ['Wilde', 'Avellaneda', 'zone-2', 56, 8000],
  ['Sarandí', 'Avellaneda', 'zone-2', 60, 8000], ['Avellaneda', 'Avellaneda', 'zone-2', 75, 8000],
  ['CABA', 'CABA', 'zone-3', 85, 12000],
  ['City Bell', 'La Plata', 'zone-4', 60, 16000], ['Gonnet', 'La Plata', 'zone-4', 64, 16000], ['La Plata', 'La Plata', 'zone-4', 80, 16000],
];
export const SEED_LOCALITIES: Locality[] = LOC.map(([name, partido, zoneId, kmRoundTrip, tollRoundTrip], i) => ({ id: i + 1, name, partido, zoneId, kmRoundTrip, tollRoundTrip }));

export const SEED_SETTINGS: StoreSettings = {
  pickupEnabled: true,
  pickupMinBoxes: 2,
  pickupAddress: 'Berazategui (te pasamos la dirección por WhatsApp)',
  whatsappPhone: '5491100000000',
  transferInfo: 'Alias: RICORDO.PASTAS (dato de ejemplo)',
  cutoffWeekday: 4,
  cutoffTime: '13:00',
  promo: {
    enabled: true, name: 'Packs Ricordo', startsAt: '2026-11-17T03:00:00.000Z', endsAt: '2099-12-31T03:00:00.000Z',
    tiers: [{ minBoxes: 3, pct: 10, gifts: 0 }, { minBoxes: 5, pct: 15, gifts: 0 }],
    giftProductId: '00000000-0000-4000-8000-000000000020', giftName: 'Salsa de tomate',
    theme: 'general', message: 'Llevá 3 cajas y ahorrá 10% · llevá 5 y ahorrá 15% (podés combinar gustos)',
  },

};
