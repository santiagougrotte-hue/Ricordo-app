// Propuesta de rediseño: tarjeta de producto. Foto sobre la tabla, nombre, precio a la vista y botón con el precio.
import { useState } from 'react';
import { Link } from 'react-router-dom';
import { AnimatePresence, motion, useReducedMotion } from 'motion/react';
import { useStore } from '../state/store';
import { money } from '../lib/money';
import type { Product } from '../lib/types';
import { Plate } from './Plate';
import { attributeChips } from './HeroCarousel';
import { PackSavings } from '../components/Promo';

export function ProductCard({ product: p, index = 0 }: { product: Product; index?: number }) {
  const { add, quantityOf } = useStore();
  const reduce = useReducedMotion();
  const [bump, setBump] = useState(0);
  const soldOut = p.stock <= 0;
  const inCart = quantityOf(p.id);
  const href = `/cajas/${p.slug}`;
  return (
    <motion.article
      className={'rd-card' + (soldOut ? ' is-out' : '')}
      initial={reduce ? false : { opacity: 0, y: 28 }}
      whileInView={{ opacity: 1, y: 0 }}
      viewport={{ once: true, margin: '-60px' }}
      transition={{ duration: 0.5, delay: reduce ? 0 : (index % 3) * 0.08, ease: [0.22, 1, 0.36, 1] }}
      whileHover={reduce ? undefined : { y: -6 }}
    >
      <Link to={href} className="rd-card-photo" tabIndex={-1} aria-hidden="true">
        <Plate product={p} />
        {soldOut && <span className="rd-card-out">Sin stock</span>}
      </Link>
      <div className="rd-card-body">
        <p className="rd-kicker">{attributeChips(p).slice(0, 2).join(' · ')}</p>
        <h3 className="rd-card-name"><Link to={href}>{p.name}</Link></h3>
        <p className="rd-card-price">
          {p.listPrice && p.listPrice > p.price && <s>{money(p.listPrice)}</s>} {money(p.price)}
          <small>{p.pastaType === 'lasagna' ? ' la bandeja' : ' la caja'}</small>
        </p>
        {!soldOut && <PackSavings product={p} compact />}
        <motion.button
          type="button"
          className="rd-cta rd-cta-sm"
          disabled={soldOut}
          whileTap={reduce ? undefined : { scale: 0.95 }}
          animate={bump && !reduce ? { scale: [1, 1.06, 1] } : undefined}
          transition={{ duration: 0.3 }}
          onClick={() => { if (add(p.id) > 0) setBump((x) => x + 1); }}
        >
          <AnimatePresence mode="wait" initial={false}>
            <motion.span key={bump} initial={{ opacity: 0, y: reduce ? 0 : 8 }} animate={{ opacity: 1, y: 0 }} exit={{ opacity: 0 }} transition={{ duration: 0.15 }}>
              {soldOut ? 'Vuelve pronto' : bump > 0 && inCart > 0 ? `Agregada ✓ (${inCart})` : `Agregar · ${money(p.price)}`}
            </motion.span>
          </AnimatePresence>
        </motion.button>
      </div>
    </motion.article>
  );
}
