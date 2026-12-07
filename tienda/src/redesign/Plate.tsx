// Tabla de madera redonda con el producto encima, visto desde arriba.
// Mientras no haya fotos cenitales recortadas (PNG sin fondo), usa la foto actual recortada en círculo:
// cuando exista /fotos/<slug>-cenital.png se reemplaza sola (mismo tamaño y forma).
import type { Product } from '../lib/types';

export function Plate({ product, size = 'card', eager = false }: { product: Product; size?: 'hero' | 'card'; eager?: boolean }) {
  const cut = product.media.find((m) => m.kind === 'photo' && /cenital/i.test(m.url));
  const photo = cut ?? product.media.find((m) => m.kind === 'photo');
  return (
    <div className={`rd-plate rd-plate-${size}`}>
      <div className="rd-plate-wood" aria-hidden="true" />
      {photo ? (
        <img
          className={cut ? 'rd-plate-cut' : 'rd-plate-photo'}
          src={photo.url}
          alt={photo.alt || product.name}
          loading={eager ? 'eager' : 'lazy'}
          decoding="async"
          draggable={false}
        />
      ) : (
        <div className="rd-plate-empty"><span>Foto cenital<br />{product.name}</span></div>
      )}
    </div>
  );
}
