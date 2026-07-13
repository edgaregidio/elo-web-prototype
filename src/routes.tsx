import { Routes, Route, Navigate, Outlet } from 'react-router-dom';
import { LoginVoucher } from './pages/LoginVoucher';
import { Dashboard } from './pages/Dashboard';
import { DefaultLayout } from './components/@core/DefaultLayout';
import { Partners } from './pages/Partners';
import { PartnerDetails } from './pages/PartnerDetails';
import { Vouchers } from './pages/Vouchers';
import { Users } from './pages/Users';
import UserCreatePage from './pages/UserCreatePage';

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
      {/* Rota pÃƒÂºblica */}
      <Route path="/login" element={<LoginVoucher />} />
      
      {/* Rotas protegidas */}
      <Route element={<ProtectedRoute />}>
        <Route path="/" element={<DefaultLayout />}>
          <Route index element={<Navigate to="/dashboard" replace />} />
          <Route path="dashboard" element={<Dashboard />} />
          <Route path="partners" element={<Partners />} />
          <Route path="partners/:partnerId" element={<PartnerDetails />} />
          <Route path="vouchers" element={<Vouchers />} />
          <Route path="users" element={<Users />} />
          <Route path="users/:userId/edit" element={<UserCreatePage />} />
          <Route
            path="create"
            element={<UserCreatePage />}
          />
          <Route
            path="createuser"
            element={<UserCreatePage />}
          />
        </Route>
      </Route>

      <Route path="*" element={<Navigate to="/login" replace />} />
    </Routes>
  );
}




