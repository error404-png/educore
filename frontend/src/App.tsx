import React from "react";
import { BrowserRouter, Navigate, Route, Routes } from "react-router-dom";

import { AppShell } from "@/components/layout/AppShell";
import { AuthProvider, useAuth } from "@/context/AuthContext";
import { ThemeProvider } from "@/context/ThemeContext";
import { LoginPage } from "@/pages/LoginPage";
import { AdminDashboard } from "@/pages/admin/AdminDashboard";
import { ParentDashboard } from "@/pages/parent/ParentDashboard";
import { StudentDashboard } from "@/pages/student/StudentDashboard";
import { TeacherDashboard } from "@/pages/teacher/TeacherDashboard";
import type { UserRole } from "@/types/educore";

const HOME_BY_ROLE: Record<UserRole, string> = {
  admin: "/admin",
  teacher: "/teacher",
  parent: "/parent",
  student: "/student",
};

function ProtectedRoleRoute({
  allowedRole,
  children,
}: {
  allowedRole: UserRole;
  children: React.ReactNode;
}) {
  const { user, loading } = useAuth();

  if (loading) {
    return (
      <div className="flex min-h-[100dvh] items-center justify-center bg-background text-sm text-muted-foreground">
        Loading EduCore session...
      </div>
    );
  }
  if (!user) {
    return <Navigate to="/login" replace />;
  }
  if (user.role !== allowedRole) {
    return <Navigate to={HOME_BY_ROLE[user.role]} replace />;
  }

  return <AppShell>{children}</AppShell>;
}

function RootRedirect() {
  const { user, loading } = useAuth();
  if (loading) {
    return (
      <div className="flex min-h-[100dvh] items-center justify-center bg-background text-sm text-muted-foreground">
        Loading EduCore...
      </div>
    );
  }
  if (!user) {
    return <Navigate to="/login" replace />;
  }
  return <Navigate to={HOME_BY_ROLE[user.role]} replace />;
}

export function App() {
  return (
    <ThemeProvider>
      <AuthProvider>
        <BrowserRouter basename={import.meta.env.BASE_URL}>
        <Routes>
          <Route path="/" element={<RootRedirect />} />
          <Route path="/login" element={<LoginPage />} />
          <Route
            path="/admin"
            element={
              <ProtectedRoleRoute allowedRole="admin">
                <AdminDashboard />
              </ProtectedRoleRoute>
            }
          />
          <Route
            path="/teacher"
            element={
              <ProtectedRoleRoute allowedRole="teacher">
                <TeacherDashboard />
              </ProtectedRoleRoute>
            }
          />
          <Route
            path="/parent"
            element={
              <ProtectedRoleRoute allowedRole="parent">
                <ParentDashboard />
              </ProtectedRoleRoute>
            }
          />
          <Route
            path="/student"
            element={
              <ProtectedRoleRoute allowedRole="student">
                <StudentDashboard />
              </ProtectedRoleRoute>
            }
          />
          <Route path="*" element={<RootRedirect />} />
        </Routes>
      </BrowserRouter>
    </AuthProvider>
    </ThemeProvider>
  );
}

export default App;
