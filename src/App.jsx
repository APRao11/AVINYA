import { useEffect } from 'react';
import { Link, Route, Routes, useLocation } from 'react-router-dom';
import AppShell from './components/AppShell.jsx';
import { HelpProvider } from './components/Help.jsx';
import AdminPage from './features/admin/AdminPage.jsx';
import EmergencyFlow from './features/emergency/EmergencyFlow.jsx';
import RegisterPage from './features/responder/RegisterPage.jsx';
import ResponderDashboard from './features/responder/ResponderDashboard.jsx';
import HomePage from './pages/HomePage.jsx';

function ScrollToTop() {
  const { pathname } = useLocation();
  useEffect(() => {
    window.scrollTo(0, 0);
  }, [pathname]);
  return null;
}

function NotFound() {
  return (
    <AppShell pageTitle="Page not found · AVINYA">
      <div className="mx-auto max-w-md px-4 py-16 text-center">
        <p className="text-5xl font-extrabold text-navy-200 tnum">404</p>
        <h1 className="mt-3 text-2xl">This page doesn't exist</h1>
        <p className="mt-2 text-ink-3">If this is an emergency, call 108 or ask for help nearby.</p>
        <div className="mt-6 flex flex-col justify-center gap-2.5 sm:flex-row">
          <Link to="/" className="btn btn-dark">
            Go to home
          </Link>
          <a href="tel:108" className="btn btn-urgent-soft">
            Call 108
          </a>
        </div>
      </div>
    </AppShell>
  );
}

export default function App() {
  return (
    <HelpProvider>
      <ScrollToTop />
      <Routes>
        <Route path="/" element={<HomePage />} />
        <Route path="/emergency" element={<EmergencyFlow />} />
        <Route path="/responder" element={<ResponderDashboard />} />
        <Route path="/responder/register" element={<RegisterPage />} />
        <Route path="/admin" element={<AdminPage />} />
        <Route path="*" element={<NotFound />} />
      </Routes>
    </HelpProvider>
  );
}
