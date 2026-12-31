import { Switch, Route, useLocation } from "wouter";
import { useEffect } from "react";
import { QueryClientProvider } from "@tanstack/react-query";
import { TooltipProvider } from "@/components/ui/tooltip";
import { Toaster } from "@/components/ui/toaster";
import { queryClient } from "./lib/queryClient";
import { AuthProvider } from "@/contexts/auth-context";
import { PlayerProvider } from "@/contexts/player-context";
import { PlaylistProvider } from "@/contexts/playlist-context";
import { OfflineProvider } from "@/contexts/offline-context";
import { LocalLibraryProvider } from "@/contexts/local-library-context";
import { SidebarNav } from "@/components/SidebarNav";
import PlayerBar from "@/components/PlayerBar";
import BottomNav from "@/components/BottomNav";
import { AnalyticsProvider } from "@/components/AnalyticsProvider";
import { AnalyticsConsentBanner } from "@/components/AnalyticsConsentBanner";
import { AppUpdateBanner } from "@/components/AppUpdateBanner";
import { PWAUpdateProvider } from "@/contexts/pwa-update-context";
import NotFound from "@/pages/not-found";
import Home from "@/pages/home";
import Downloads from "@/pages/downloads";
import Library from "@/pages/library";
import LocalPlaylistDetail from "@/pages/local-playlist-detail";
import Upload from "./pages/upload";
import Artist from "./pages/artist";
import Discover from "./pages/discover";
import Tracks from "./pages/tracks";
import ResetPassword from "./pages/reset-password";
import VerifyEmail from "./pages/verify-email";
import Playlists from "./pages/playlists";
import PlaylistDetail from "./pages/playlist-detail";
import SharedPlaylist from "./pages/shared-playlist";
import Dashboard from "./pages/dashboard";
import Analytics from "./pages/analytics";
import MyAlbums from "./pages/albums";
import AlbumDetail from "./pages/album-detail";
import Privacy from "./pages/privacy";

// Scrolls to top on every route change
function ScrollToTop() {
  const [location] = useLocation();
  useEffect(() => {
    window.scrollTo({ top: 0, behavior: "instant" });
  }, [location]);
  return null;
}

function Router() {
  return (
    <>
      <ScrollToTop />
      <Switch>
        <Route path="/" component={Home} />
        <Route path="/discover" component={Discover} />
        <Route path="/tracks" component={Tracks} />
        <Route path="/upload" component={Upload} />
        <Route path="/artist/:slug" component={Artist} />
        <Route path="/playlists" component={Playlists} />
        <Route path="/playlists/link/:token" component={SharedPlaylist} />
        <Route path="/playlists/:id" component={PlaylistDetail} />
        <Route path="/downloads" component={Downloads} />
        <Route path="/library/playlists/:id" component={LocalPlaylistDetail} />
        <Route path="/library" component={Library} />
        <Route path="/albums" component={MyAlbums} />
        <Route path="/albums/:id" component={AlbumDetail} />
        <Route path="/dashboard" component={Dashboard} />
        <Route path="/analytics" component={Analytics} />
        <Route path="/reset-password/:uid/:token" component={ResetPassword} />
        <Route path="/verify-email/:uidb64/:token" component={VerifyEmail} />
        <Route path="/privacy" component={Privacy} />
        <Route component={NotFound} />
      </Switch>
    </>
  );
}

function App() {
  return (
    <QueryClientProvider client={queryClient}>
      <PWAUpdateProvider>
      <AnalyticsProvider>
      <AuthProvider>
        <PlayerProvider>
          <PlaylistProvider>
            <OfflineProvider>
              <LocalLibraryProvider>
                <TooltipProvider>
                  {/* Persistent sidebar on desktop */}
                  <aside className="fixed left-0 top-0 z-50 hidden h-screen w-64 overflow-hidden border-r border-white/10 bg-background p-4 lg:flex lg:flex-col">
                    <SidebarNav />
                  </aside>

                  {/* Page content — offset for sidebar on desktop */}
                  <div className="min-h-screen overflow-x-hidden lg:pl-64">
                    <Toaster />
                    <Router />
                  </div>

                  {/* Global overlays — rendered above all pages */}
                  <BottomNav />
                  <PlayerBar />
                  <AppUpdateBanner />
                  <AnalyticsConsentBanner />
                </TooltipProvider>
              </LocalLibraryProvider>
            </OfflineProvider>
          </PlaylistProvider>
        </PlayerProvider>
      </AuthProvider>
      </AnalyticsProvider>
      </PWAUpdateProvider>
    </QueryClientProvider>
  );
}

export default App;
