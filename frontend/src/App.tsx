import React from "react";
import { BrowserRouter, Navigate, Route, Routes } from "react-router-dom";

import { AppShell } from "@/components/layout/AppShell";
import { AuthProvider, useAuth } from "@/context/AuthContext";
import { ThemeProvider } from "@/context/ThemeContext";
import { LandingPage } from "@/pages/LandingPage";
import { LoginPage } from "@/pages/LoginPage";
import { AdministratorDashboard } from "@/pages/administrator/AdministratorDashboard";
import { AdminDashboard } from "@/pages/admin/AdminDashboard";
import { ParentDashboard } from "@/pages/parent/ParentDashboard";
import { StudentDashboard } from "@/pages/student/StudentDashboard";
import { TeacherDashboard } from "@/pages/teacher/TeacherDashboard";
import type { UserRole } from "@/types/educore";

const HOME_BY_ROLE: Record<UserRole, string> = {
  administrator: "/administrator",
  school_admin: "/school-admin",
  admin: "/school-admin",
  teacher: "/teacher",
  parent: "/parent",
  student: "/student",
};

function ProtectedRoleRoute({
  allowedRoles,
  children,
}: {
  allowedRoles: UserRole[];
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
  if (user.role !== "administrator" && !allowedRoles.includes(user.role)) {
    return <Navigate to={HOME_BY_ROLE[user.role]} replace />;
  }

  return <AppShell>{children}</AppShell>;
}

export function App() {
  return (
    <ThemeProvider>
      <AuthProvider>
        <BrowserRouter basename={import.meta.env.BASE_URL}>
        <Routes>
          <Route path="/" element={<LandingPage />} />
          <Route path="/login" element={<LoginPage />} />
          <Route
            path="/administrator"
            element={
              <ProtectedRoleRoute allowedRoles={["administrator"]}>
                <AdministratorDashboard />
              </ProtectedRoleRoute>
            }
          />
          <Route
            path="/school-admin"
            element={
              <ProtectedRoleRoute allowedRoles={["school_admin", "admin"]}>
                <AdminDashboard />
              </ProtectedRoleRoute>
            }
          />
          <Route
            path="/admin"
            element={
              <ProtectedRoleRoute allowedRoles={["school_admin", "admin"]}>
                <AdminDashboard />
              </ProtectedRoleRoute>
            }
          />
          <Route
            path="/teacher"
            element={
              <ProtectedRoleRoute allowedRoles={["teacher"]}>
                <TeacherDashboard />
              </ProtectedRoleRoute>
            }
          />
          <Route
            path="/parent"
            element={
              <ProtectedRoleRoute allowedRoles={["parent"]}>
                <ParentDashboard />
              </ProtectedRoleRoute>
            }
          />
          <Route
            path="/student"
            element={
              <ProtectedRoleRoute allowedRoles={["student"]}>
                <StudentDashboard />
              </ProtectedRoleRoute>
            }
          />
          <Route path="*" element={<LandingPage />} />
        </Routes>
      </BrowserRouter>
    </AuthProvider>
    </ThemeProvider>
  );
}

export default App;
