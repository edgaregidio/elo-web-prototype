import { Routes, Route, Navigate, Outlet } from 'react-router-dom';
import { LoginVoucher } from './pages/LoginVoucher';
import { Dashboard } from './pages/Dashboard';
import { DefaultLayout } from './components/@core/DefaultLayout';
import { Partners } from './pages/Partners';
import { PartnerDetails } from './pages/PartnerDetails';
import { Vouchers } from './pages/Vouchers';
import { Users } from './pages/Users';
import { Beneficiaries } from './pages/Beneficiaries';
import { Benefits } from './pages/Benefits';
import { Validation } from './pages/Validation';
import UserCreatePage from './pages/UserCreatePage';
import { useAuth } from './features/auth/context/use-auth';

function ProtectedRoute() {
  const { isAuthenticated, isInitializing } = useAuth();

  if (isInitializing) return null;
  
  if (!isAuthenticated) {
    return <Navigate to="/login" replace />;
  }

  return <Outlet />;
}

function LoginRoute() {
  const { isAuthenticated, isInitializing } = useAuth();

  if (isInitializing) return null;
  if (isAuthenticated) return <Navigate to="/dashboard" replace />;

  return <LoginVoucher />;
}

export function MainRoutes() {
  return (
    <Routes>
      {/* Rota pÃƒÂºblica */}
      <Route path="/login" element={<LoginRoute />} />
      
      {/* Rotas protegidas */}
      <Route element={<ProtectedRoute />}>
        <Route path="/" element={<DefaultLayout />}>
          <Route index element={<Navigate to="/dashboard" replace />} />
          <Route path="dashboard" element={<Dashboard />} />
          <Route path="partners" element={<Partners />} />
          <Route path="partners/:partnerId" element={<PartnerDetails />} />
          <Route path="vouchers" element={<Vouchers />} />
          <Route path="validation" element={<Validation />} />
          <Route path="users" element={<Users />} />
          <Route path="users/:userId/edit" element={<UserCreatePage />} />
          <Route path="beneficiaries" element={<Beneficiaries />} />
          <Route path="benefits" element={<Benefits />} />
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
