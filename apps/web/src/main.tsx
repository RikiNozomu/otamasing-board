import { StrictMode } from "react";
import { createRoot } from "react-dom/client";
import { BrowserRouter, Route, Routes } from "react-router";
import { AuthProvider, RequireAuth } from "./lib/auth";
import { AdminPage } from "./pages/admin";
import { AuthPage } from "./pages/auth-page";
import { JoinPage } from "./pages/join";
import { PresentPage } from "./pages/present";
import { RoomPage } from "./pages/room";
import { RoomsPage } from "./pages/rooms";
import { StartPage } from "./pages/start";
import { SettingsPage } from "./pages/settings";
import "./index.css";

createRoot(document.getElementById("root")!).render(
  <StrictMode>
    <BrowserRouter>
      <AuthProvider>
        <Routes>
          <Route path="/login" element={<AuthPage mode="login" />} />
          <Route path="/register" element={<AuthPage mode="register" />} />
          <Route path="/settings" element={<RequireAuth><SettingsPage /></RequireAuth>} />
          <Route path="/rooms" element={<RequireAuth><RoomsPage /></RequireAuth>} />
          <Route path="/rooms/:id" element={<RequireAuth><RoomPage /></RequireAuth>} />
          <Route path="/admin" element={<RequireAuth><AdminPage /></RequireAuth>} />
          <Route path="/p/:token" element={<PresentPage />} />
          <Route path="/join/:token" element={<RequireAuth><JoinPage /></RequireAuth>} />
          <Route path="*" element={<RequireAuth><StartPage /></RequireAuth>} />
        </Routes>
      </AuthProvider>
    </BrowserRouter>
  </StrictMode>,
);
