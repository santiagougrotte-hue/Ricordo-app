import { lazy, Suspense, useEffect } from 'react';
import { Link, Navigate, Route, Routes, useLocation } from 'react-router-dom';
import { Logo } from './components/Logo';
import { CardLink, FriendLink, HomePage, ScanPage } from './tarjeta/pages';

const AdminRoot = lazy(() => import('./admin/AdminRoot').then((m) => ({ default: m.AdminRoot })));

/** La tarjeta se puede agregar a la pantalla de inicio (en iPhone hace falta para recibir avisos). */
function useInstallableCard(on: boolean) {
  useEffect(() => {
    if (!on) return;
    const tags = [
      Object.assign(document.createElement('link'), { rel: 'manifest', href: '/tarjeta.webmanifest' }),
      Object.assign(document.createElement('link'), { rel: 'apple-touch-icon', href: '/admin-apple-touch.png' }),
    ];
    tags.forEach((t) => document.head.appendChild(t));
    return () => tags.forEach((t) => t.remove());
  }, [on]);
}

export function App() {
  const { pathname } = useLocation();
  const isAdmin = pathname === '/admin' || pathname.startsWith('/admin/');
  useInstallableCard(!isAdmin);
  useEffect(() => { window.scrollTo(0, 0); }, [pathname]);
  if (isAdmin) {
    return (
      <Suspense fallback={<p className="wrap sec muted">Cargando el panel…</p>}>
        <Routes><Route path="/admin/*" element={<AdminRoot />} /></Routes>
      </Suspense>
    );
  }
  return (
    <>
      <a className="skip" href="#main">Saltar al contenido</a>
      <header className="site-head"><div className="wrap head-row"><Link to="/" className="head-logo" aria-label="Ricordo, mi cartoncito"><Logo /></Link></div></header>
      <main id="main" tabIndex={-1}>
        <Routes>
          <Route path="/" element={<HomePage />} />
          <Route path="/s/:code" element={<ScanPage />} />
          <Route path="/t/:token" element={<CardLink />} />
          <Route path="/a/:ref" element={<FriendLink />} />
          {/* Direcciones de la tienda vieja. */}
          <Route path="*" element={<Navigate to="/" replace />} />
        </Routes>
      </main>
    </>
  );
}
