import { Routes, Route, Navigate } from 'react-router-dom';
import { LoginVoucher } from './pages/LoginVoucher';
import { Dashboard } from './pages/Dashboard';

export function MainRoutes() {
  return (
    <Routes>
      <Route path="/" element={<LoginVoucher />} />
      <Route path="/dashboard" element={<Dashboard />} />
      
      {/* Redireciona qualquer rota inexistente para o Login */}
      <Route path="*" element={<Navigate to="/" replace />} />
    </Routes>
  );
}