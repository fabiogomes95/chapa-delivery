// Entrada do app: rotas da loja e do painel.
import { StrictMode } from 'react'
import { createRoot } from 'react-dom/client'
import { BrowserRouter, Route, Routes } from 'react-router-dom'
import AdminLayout from './admin/AdminLayout'
import { AuthProvider, RequireAuth } from './admin/auth'
import BoardPage from './admin/BoardPage'
import CouponsPage from './admin/CouponsPage'
import HistoryPage from './admin/HistoryPage'
import LoginPage from './admin/LoginPage'
import MenuPage from './admin/MenuPage'
import ReportsPage from './admin/ReportsPage'
import StoreSettingsPage from './admin/StoreSettingsPage'
import TeamPage from './admin/TeamPage'
import ZonesPage from './admin/ZonesPage'
// Fontes servidas pelo próprio app (sem depender do Google Fonts)
import '@fontsource/cinzel/700.css'
import '@fontsource/archivo/400.css'
import '@fontsource/archivo/700.css'
import { ConfirmProvider } from './components/ConfirmDialog'
import './index.css'
import { CartProvider } from './lib/cart'
import CheckoutPage from './store/CheckoutPage'
import StorePage from './store/StorePage'
import TrackPage from './store/TrackPage'

function NotFound() {
  return (
    <div className="grid min-h-dvh place-items-center p-6 text-center">
      <div>
        <p className="text-xl font-bold">Página não encontrada.</p>
        <a href="/" className="mt-3 inline-block font-bold text-brand underline">Ir para o cardápio</a>
      </div>
    </div>
  )
}

createRoot(document.getElementById('root')!).render(
  <StrictMode>
    <BrowserRouter>
      <Routes>
        {/* Loja do cliente */}
        <Route path="/" element={<CartProvider><StorePage /></CartProvider>} />
        <Route path="/sacola" element={<CartProvider><CheckoutPage /></CartProvider>} />
        <Route path="/pedido/:token" element={<TrackPage />} />

        {/* Painel do restaurante */}
        <Route path="/painel/*" element={
          <AuthProvider>
            <Routes>
              <Route path="entrar" element={<LoginPage />} />
              <Route element={<RequireAuth><ConfirmProvider><AdminLayout /></ConfirmProvider></RequireAuth>}>
                <Route index element={<BoardPage />} />
                <Route path="historico" element={<HistoryPage />} />
                <Route path="cardapio" element={<MenuPage />} />
                <Route path="entrega" element={<RequireAuth owner><ZonesPage /></RequireAuth>} />
                <Route path="cupons" element={<RequireAuth owner><CouponsPage /></RequireAuth>} />
                <Route path="loja" element={<RequireAuth owner><StoreSettingsPage /></RequireAuth>} />
                <Route path="equipe" element={<RequireAuth owner><TeamPage /></RequireAuth>} />
                <Route path="relatorios" element={<RequireAuth owner><ReportsPage /></RequireAuth>} />
              </Route>
              <Route path="*" element={<NotFound />} />
            </Routes>
          </AuthProvider>
        } />
        <Route path="*" element={<NotFound />} />
      </Routes>
    </BrowserRouter>
  </StrictMode>,
)
