// Propuesta de rediseño: hero tipo carrusel. Un producto por slide, sobre una tabla que gira como una rueda.
// Precio grande justo debajo del nombre y dentro del botón; todo en la primera pantalla del celular.
import { useCallback, useEffect, useState } from 'react';
import { Link } from 'react-router-dom';
import { AnimatePresence, motion, useReducedMotion, type PanInfo } from 'motion/react';
import { useStore } from '../state/store';
import { money } from '../lib/money';
import { PASTA_LABEL, type Product } from '../lib/types';
import { Plate } from './Plate';

const pad = (n: number) => String(n).padStart(2, '0');

/** Ingredientes cortos para los chips: "Cabutia asada, ajo asado, muzzarella…" → ["Cabutia asada", "ajo asado", "muzzarella"]. */
export function ingredientChips(p: Product, max = 3): string[] {
  return p.filling.split(/,|\s+y\s+|\s+con\s+/).map((s) => s.trim()).filter((s) => s && s.length <= 22).slice(0, max).map((s) => s[0].toUpperCase() + s.slice(1));
}

export function attributeChips(p: Product): string[] {
  return ['Sin TACC', p.pastaType === 'lasagna' ? 'Para 2' : 'Caja x12', 'Hecho a mano'];
}

export function HeroCarousel() {
  const { products, add, quantityOf } = useStore();
  const reduce = useReducedMotion();
  // Los productos que se venden por caja y tienen stock; la salsa no va en el hero.
  const slides = products.filter((p) => p.countsAsBox !== false && p.stock > 0);
  const [i, setI] = useState(0);
  const [dir, setDir] = useState(1);
  const [added, setAdded] = useState(0);
  const n = slides.length;
  const go = useCallback((d: number) => {
    if (!n) return;
    setDir(d);
    setI((x) => (x + d + n) % n);
  }, [n]);

  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'ArrowRight') go(1);
      if (e.key === 'ArrowLeft') go(-1);
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [go]);

  if (!n) return null;
  const p = slides[i % n];
  const inCart = quantityOf(p.id);
  // La tabla gira un "rayo" por producto, acumulando: se ve como una rueda que avanza.
  const turns = (i + 0) * (360 / Math.max(n, 3));

  const onDragEnd = (_: unknown, info: PanInfo) => {
    if (info.offset.x < -60 || info.velocity.x < -400) go(1);
    else if (info.offset.x > 60 || info.velocity.x > 400) go(-1);
  };

  const stagger = {
    hidden: {},
    show: { transition: { staggerChildren: reduce ? 0 : 0.07, delayChildren: reduce ? 0 : 0.12 } },
  };
  const item = {
    hidden: { opacity: 0, y: reduce ? 0 : 18 },
    show: { opacity: 1, y: 0, transition: { duration: reduce ? 0.15 : 0.45, ease: [0.22, 1, 0.36, 1] as const } },
    exit: { opacity: 0, y: reduce ? 0 : -10, transition: { duration: 0.15 } },
  };

  return (
    <section className="rd-hero" aria-roledescription="carrusel" aria-label="Nuestros productos">
      <div className="rd-hero-stage">
        <motion.div
          className="rd-hero-plate"
          drag={reduce ? false : 'x'}
          dragConstraints={{ left: 0, right: 0 }}
          dragElastic={0.25}
          onDragEnd={onDragEnd}
          animate={{ rotate: reduce ? 0 : turns * (dir === 0 ? 1 : 1) }}
          transition={{ type: 'spring', stiffness: 60, damping: 16 }}
        >
          <AnimatePresence mode="popLayout" initial={false}>
            <motion.div
              key={p.id}
              className="rd-hero-plate-food"
              initial={{ opacity: 0, rotate: reduce ? 0 : -40 * dir, scale: reduce ? 1 : 0.85 }}
              animate={{ opacity: 1, rotate: 0, scale: 1 }}
              exit={{ opacity: 0, rotate: reduce ? 0 : 40 * dir, scale: reduce ? 1 : 0.85 }}
              transition={{ duration: reduce ? 0.2 : 0.6, ease: [0.22, 1, 0.36, 1] }}
            >
              <Plate product={p} size="hero" eager />
            </motion.div>
          </AnimatePresence>
        </motion.div>
        <Link to={`/cajas/${p.slug}`} className="rd-hero-detail">Ver detalles</Link>
        <p className="rd-hero-hint" aria-hidden="true">← Arrastrá para ver más →</p>
      </div>

      <div className="rd-hero-copy" aria-live="polite">
        <AnimatePresence mode="wait" initial={false}>
          <motion.div key={p.id} className="rd-slide" variants={stagger} initial="hidden" animate="show" exit="exit">
            <motion.p variants={item} className="rd-kicker">Pasta rellena sin TACC · {PASTA_LABEL[p.pastaType]}</motion.p>
            <motion.h2 variants={item} className="rd-hero-name">{p.name}</motion.h2>
            <motion.p variants={item} className="rd-hero-price">
              {p.listPrice && p.listPrice > p.price && <s>{money(p.listPrice)}</s>} {money(p.price)}
              <small>{p.pastaType === 'lasagna' ? ' la bandeja' : ' la caja de 12'}</small>
            </motion.p>
            <motion.p variants={item} className="rd-hero-desc">{p.description}</motion.p>
            <motion.ul variants={item} className="rd-chips" aria-label="Ingredientes y atributos">
              {attributeChips(p).map((c) => <li key={c} className="rd-chip rd-chip-strong">{c}</li>)}
              {ingredientChips(p).map((c) => <li key={c} className="rd-chip">{c}</li>)}
            </motion.ul>
            <motion.div variants={item}>
              <motion.button
                type="button"
                className="rd-cta"
                whileTap={reduce ? undefined : { scale: 0.96 }}
                onClick={() => { if (add(p.id) > 0) setAdded((x) => x + 1); }}
              >
                <AnimatePresence mode="wait" initial={false}>
                  <motion.span key={added} initial={{ y: reduce ? 0 : 12, opacity: 0 }} animate={{ y: 0, opacity: 1 }} exit={{ y: reduce ? 0 : -12, opacity: 0 }} transition={{ duration: 0.18 }}>
                    {added > 0 && inCart > 0 ? `Agregada ✓ · tenés ${inCart}` : `Agregar caja · ${money(p.price)}`}
                  </motion.span>
                </AnimatePresence>
              </motion.button>
            </motion.div>
          </motion.div>
        </AnimatePresence>

        <div className="rd-hero-nav">
          <button type="button" className="rd-arrow" onClick={() => go(-1)} aria-label="Producto anterior">←</button>
          <p className="rd-counter"><b>{pad(i + 1)}</b> / {pad(n)}</p>
          <ol className="rd-dots" aria-label="Elegir producto">
            {slides.map((s, k) => (
              <li key={s.id}>
                <button type="button" aria-label={s.name} aria-current={k === i} onClick={() => { setDir(k > i ? 1 : -1); setI(k); }} />
              </li>
            ))}
          </ol>
          <button type="button" className="rd-arrow" onClick={() => go(1)} aria-label="Producto siguiente">→</button>
        </div>
      </div>
    </section>
  );
}
