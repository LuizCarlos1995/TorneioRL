import { BrowserRouter, Route, Routes } from 'react-router-dom';
import { GuestOnly, Layout, RequireAuth } from './components/Layout';
import { AdminAuditPage } from './pages/admin/AdminAuditPage';
import { AdminInvitesPage } from './pages/admin/AdminInvitesPage';
import { AdminSeasonsPage } from './pages/admin/AdminSeasonsPage';
import { AdminUsersPage } from './pages/admin/AdminUsersPage';
import { ModerationPage } from './pages/admin/ModerationPage';
import { ForgotPasswordPage } from './pages/auth/ForgotPasswordPage';
import { LoginPage } from './pages/auth/LoginPage';
import { OnboardingPage } from './pages/auth/OnboardingPage';
import { RegisterPage } from './pages/auth/RegisterPage';
import { ResetPasswordPage } from './pages/auth/ResetPasswordPage';
import { VerifyEmailPage } from './pages/auth/VerifyEmailPage';
import { FeedPage } from './pages/FeedPage';
import { HomePage } from './pages/HomePage';
import { PrivacyPage, TermsPage } from './pages/LegalPages';
import { NotFoundPage } from './pages/NotFoundPage';
import { NotificationsPage } from './pages/NotificationsPage';
import { PostPage } from './pages/PostPage';
import { FollowListPage } from './pages/profile/FollowListPage';
import { ProfilePage } from './pages/profile/ProfilePage';
import { RankingPage } from './pages/RankingPage';
import { SettingsPage } from './pages/profile/SettingsPage';
import { BracketLivePage } from './pages/tournaments/BracketLivePage';
import { CreateTournamentPage } from './pages/tournaments/CreateTournamentPage';
import { TournamentPage } from './pages/tournaments/TournamentPage';
import { TournamentsPage } from './pages/tournaments/TournamentsPage';

// Novas áreas de cada fase entram aqui.
export function App() {
  return (
    <BrowserRouter>
      <Routes>
        {/* Sem menus: para capturar na live */}
        <Route path="/campeonatos/:id/chave" element={<BracketLivePage />} />

        <Route element={<Layout />}>
          <Route path="/" element={<HomePage />} />

          <Route
            path="/entrar"
            element={
              <GuestOnly>
                <LoginPage />
              </GuestOnly>
            }
          />
          <Route
            path="/cadastro"
            element={
              <GuestOnly>
                <RegisterPage />
              </GuestOnly>
            }
          />
          <Route path="/esqueci-senha" element={<ForgotPasswordPage />} />
          <Route path="/redefinir-senha" element={<ResetPasswordPage />} />
          <Route path="/verificar-email" element={<VerifyEmailPage />} />
          <Route
            path="/bem-vindo"
            element={
              <RequireAuth>
                <OnboardingPage />
              </RequireAuth>
            }
          />

          <Route path="/feed" element={<FeedPage />} />
          <Route path="/p/:id" element={<PostPage />} />
          <Route path="/campeonatos" element={<TournamentsPage />} />
          <Route
            path="/campeonatos/novo"
            element={
              <RequireAuth>
                <CreateTournamentPage />
              </RequireAuth>
            }
          />
          <Route path="/campeonatos/:id" element={<TournamentPage />} />
          <Route path="/ranking" element={<RankingPage />} />

          <Route path="/u/:gamertag" element={<ProfilePage />} />
          <Route path="/u/:gamertag/seguidores" element={<FollowListPage kind="followers" />} />
          <Route path="/u/:gamertag/seguindo" element={<FollowListPage kind="following" />} />
          <Route
            path="/moderacao"
            element={
              <RequireAuth>
                <ModerationPage />
              </RequireAuth>
            }
          />
          <Route
            path="/admin/convites"
            element={
              <RequireAuth admin>
                <AdminInvitesPage />
              </RequireAuth>
            }
          />
          <Route
            path="/admin/auditoria"
            element={
              <RequireAuth admin>
                <AdminAuditPage />
              </RequireAuth>
            }
          />
          <Route
            path="/notificacoes"
            element={
              <RequireAuth>
                <NotificationsPage />
              </RequireAuth>
            }
          />
          <Route
            path="/configuracoes"
            element={
              <RequireAuth>
                <SettingsPage />
              </RequireAuth>
            }
          />
          <Route
            path="/admin/usuarios"
            element={
              <RequireAuth admin>
                <AdminUsersPage />
              </RequireAuth>
            }
          />

          <Route
            path="/admin/temporadas"
            element={
              <RequireAuth admin>
                <AdminSeasonsPage />
              </RequireAuth>
            }
          />

          <Route path="/termos" element={<TermsPage />} />
          <Route path="/privacidade" element={<PrivacyPage />} />
          <Route path="*" element={<NotFoundPage />} />
        </Route>
      </Routes>
    </BrowserRouter>
  );
}
