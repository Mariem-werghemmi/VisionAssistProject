import { lazy, Suspense } from "react";
import { Navigate, Route, Routes } from "react-router-dom";
import { MotionConfig } from "motion/react";
import ProtectedRoute from "./components/ProtectedRoute";
import Landing from "./pages/Landing";
import Login from "./pages/Login";
import Register from "./pages/Register";
import CaregiverLayout from "./pages/caregiver/CaregiverLayout";
import Overview from "./pages/caregiver/Overview";
import Location from "./pages/caregiver/Location";
import Devices from "./pages/caregiver/Devices";
import Alerts from "./pages/caregiver/Alerts";
import Help from "./pages/caregiver/Help";
import SettingsPage from "./pages/SettingsPage";

// L'espace administrateur est chargé à la demande : les proches ne téléchargent pas son code.
const AdminLayout = lazy(() => import("./pages/admin/AdminLayout"));
const AdminOverview = lazy(() => import("./pages/admin/AdminOverview"));
const AdminDevices = lazy(() => import("./pages/admin/AdminDevices"));
const AdminUsers = lazy(() => import("./pages/admin/AdminUsers"));
const AdminActivity = lazy(() => import("./pages/admin/AdminActivity"));

export default function App() {
  return (
    <MotionConfig reducedMotion="user">
      <Suspense fallback={<div className="center"><span className="va-loader" aria-label="Chargement" /></div>}>
        <Routes>
          <Route path="/" element={<Landing />} />
          <Route path="/login" element={<Login />} />
          <Route path="/register" element={<Register />} />

          {/* Espace proche : accessible une fois connecté */}
          <Route element={<ProtectedRoute />}>
            <Route path="/app" element={<CaregiverLayout />}>
              <Route index element={<Overview />} />
              <Route path="location" element={<Location />} />
              <Route path="devices" element={<Devices />} />
              <Route path="alerts" element={<Alerts />} />
              <Route path="settings" element={<SettingsPage />} />
              <Route path="help" element={<Help />} />
              <Route path="profile" element={<Navigate to="/app/settings" replace />} />
              <Route path="*" element={<Navigate to="/app" replace />} />
            </Route>
          </Route>

          {/* Espace administrateur : rôle admin uniquement */}
          <Route element={<ProtectedRoute roles={["admin"]} />}>
            <Route path="/admin" element={<AdminLayout />}>
              <Route index element={<AdminOverview />} />
              <Route path="devices" element={<AdminDevices />} />
              <Route path="users" element={<AdminUsers />} />
              <Route path="activity" element={<AdminActivity />} />
              <Route path="settings" element={<SettingsPage />} />
              <Route path="*" element={<Navigate to="/admin" replace />} />
            </Route>
          </Route>

          <Route path="*" element={<Navigate to="/" replace />} />
        </Routes>
      </Suspense>
    </MotionConfig>
  );
}
