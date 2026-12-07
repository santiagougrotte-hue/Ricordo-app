// Propuesta de rediseño (no enlazada desde la tienda): hero carrusel + grilla de tarjetas nuevas.
import { useStore } from '../state/store';
import { HeroCarousel } from '../redesign/HeroCarousel';
import { ProductCard } from '../redesign/ProductCard';
import { useDocumentTitle } from './useDocumentTitle';
import '../redesign/redesign.css';

export function Propuesta() {
  useDocumentTitle('Propuesta de diseño · Ricordo');
  const { products, status } = useStore();
  if (status === 'loading') return <p className="wrap sec muted">Cargando…</p>;
  const list = [...products].sort((a, b) => Number(a.stock <= 0) - Number(b.stock <= 0) || a.sortOrder - b.sortOrder);
  return (
    <div className="rd">
      <HeroCarousel />
      <section className="rd-grid-sec" aria-labelledby="rd-grid-h">
        <p className="rd-kicker">Hechas a mano en Berazategui</p>
        <h2 id="rd-grid-h" className="rd-grid-title">Todos los gustos</h2>
        <div className="rd-grid">
          {list.map((p, k) => <ProductCard key={p.id} product={p} index={k} />)}
        </div>
      </section>
    </div>
  );
}
