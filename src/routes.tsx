import { Routes, Route, Navigate } from 'react-router-dom';
import { LoginVoucher } from './pages/LoginVoucher';
import { Dashboard } from './pages/Dashboard';
import { DefaultLayout } from './components/@core/DefaultLayout';

export function MainRoutes() {
  return (
    <Routes>
      <Route path="/login" element={<LoginVoucher />} />
      
      <Route path="/" element={<DefaultLayout />}>
        <Route index element={<Navigate to="/dashboard" replace />} />
        
        <Route path="dashboard" element={<Dashboard />} />
        
        {/* <Route path="vouchers" element={<VouchersPage />} /> */}
      </Route>

      <Route path="*" element={<Navigate to="/login" replace />} />
    </Routes>
  );
}