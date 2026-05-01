import { Routes, Route, Navigate, Outlet } from 'react-router-dom';
import { LoginVoucher } from './pages/LoginVoucher';
import { Dashboard } from './pages/Dashboard';
import { DefaultLayout } from './components/@core/DefaultLayout';
import { Partners } from './pages/Partners';

function ProtectedRoute() {
  const isAuth = localStorage.getItem('is_auth') === 'true' || 
                 sessionStorage.getItem('is_auth') === 'true';
  
  if (!isAuth) {
    return <Navigate to="/login" replace />;
  }

  return <Outlet />;
}

export function MainRoutes() {
  return (
    <Routes>
      {/* Rota pública */}
      <Route path="/login" element={<LoginVoucher />} />
      
      {/* Rotas protegidas */}
      <Route element={<ProtectedRoute />}>
        <Route path="/" element={<DefaultLayout />}>
          <Route index element={<Navigate to="/dashboard" replace />} />
          <Route path="dashboard" element={<Dashboard />} />
          <Route path="partners" element={<Partners />} />
        </Route>
      </Route>

      <Route path="*" element={<Navigate to="/login" replace />} />
    </Routes>
  );
}