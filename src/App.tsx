// src/App.tsx
import React from 'react';
import { BrowserRouter, Routes, Route, Navigate, useLocation } from 'react-router-dom';
import { AuthProvider } from './contexts/AuthContext';
import { RequireAuth } from './routes/RequireAuth';
import { RoleLayout } from './routes/RoleLayout';
import { LoginPage } from './pages/auth/LoginPage';
import { DashboardPage } from './pages/dashboard/DashboardPage';
import { TasksPage } from './pages/tasks/TasksPage';
import { EmployeesPage } from './pages/employees/EmployeesPage';
import { WorkRoutesPage } from './pages/works/WorkRoutesPage';
import { NewWorkPage, WorkDetailPage, WorksPage } from './pages/works/WorksPage';
import { FinancePage } from './pages/finance/FinancePage';
import { ReportsPage } from './pages/reports/ReportsPage';
import { EmployeeEnrollmentPage } from './pages/auth/EmployeeEnrollmentPage';
import { DocumentComposer } from './pages/documents/DocumentComposer';
import { DocumentsPage } from './pages/documents/DocumentsPage';
import { SettingsPage } from './pages/settings/SettingsPage';

const DocumentRedirect = ({ pathname }: { pathname: string }) => {
  const { search, state } = useLocation();
  return <Navigate to={{ pathname, search }} replace state={state} />;
};

export const App: React.FC = () => {
  return (
    <AuthProvider>
      <BrowserRouter>
        <Routes>
          <Route path="/login" element={<LoginPage />} />
          <Route path="/employee-enrollment/:code" element={<RequireAuth><EmployeeEnrollmentPage /></RequireAuth>} />
          <Route
            path="/"
            element={
              <RequireAuth>
                <RoleLayout />
              </RequireAuth>
            }
          >
            <Route index element={<DashboardPage />} />
            <Route path="tasks" element={<TasksPage />} />
            <Route path="works" element={<WorksPage />} />
            <Route path="works/routes" element={<WorkRoutesPage />} />
            <Route path="works/new" element={<NewWorkPage />} />
            <Route path="works/:workId" element={<WorkDetailPage />} />
            <Route path="employees/*" element={<EmployeesPage />} />
            <Route path="finance" element={<FinancePage />} />
            <Route path="finance/personal" element={<FinancePage key="personal" account="household" />} />
            <Route path="documents" element={<DocumentsPage />} />
            <Route path="documents/budget" element={<DocumentComposer key="budget" kind="budget" />} />
            <Route path="documents/report" element={<DocumentComposer key="report" kind="report" />} />
            <Route path="documents/technical-report" element={<DocumentComposer key="technical" kind="report" reportContext="budget" />} />
            <Route path="budgets" element={<DocumentRedirect pathname="/documents" />} />
            <Route path="budgets/document" element={<DocumentRedirect pathname="/documents/budget" />} />
            <Route path="budgets/technical-report" element={<DocumentRedirect pathname="/documents/technical-report" />} />
            <Route path="reports" element={<ReportsPage />} />
            <Route path="reports/document" element={<DocumentComposer key="company" kind="report" reportContext="company" />} />
            <Route path="settings" element={<SettingsPage />} />
          </Route>
          <Route path="*" element={<Navigate to="/" replace />} />
        </Routes>
      </BrowserRouter>
    </AuthProvider>
  );
};

export default App;
