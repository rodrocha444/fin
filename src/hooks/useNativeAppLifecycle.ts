// src/hooks/useNativeAppLifecycle.ts — Integração nativa Capacitor (Android/iOS):
// StatusBar OLED Dark, botão físico/gesto Voltar do Android e sync ao retomar o app.
import { useEffect } from 'react'
import { App as CapacitorApp } from '@capacitor/app'
import { StatusBar, Style } from '@capacitor/status-bar'
import { isNativeApp } from '@/utils/platform'
import { useAuth } from '@/context/AuthContext'
import { syncWithCloud } from '@/services/sync'
import { hasOpenModal } from '@/components/atoms/Modal'

export function useNativeAppLifecycle(): void {
  const { user, isPro } = useAuth()

  // 1. Marca html.native e configura a StatusBar nativa em OLED Dark (#000000)
  useEffect(() => {
    if (!isNativeApp()) return
    document.documentElement.classList.add('native')
    void StatusBar.setStyle({ style: Style.Dark }).catch(() => {})
    void StatusBar.setBackgroundColor({ color: '#000000' }).catch(() => {})
  }, [])

  // 2. Botão físico / gesto Voltar do Android: fecha modal do topo -> volta rota -> minimiza na raiz
  useEffect(() => {
    if (!isNativeApp()) return

    const listenerPromise = CapacitorApp.addListener('backButton', ({ canGoBack }) => {
      if (hasOpenModal()) {
        window.dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape', bubbles: true }))
        return
      }

      const [hash] = window.location.hash.split('?')
      const isRootRoute = hash === '' || hash === '#' || hash === '#/' || hash === '#/budget'

      if (!isRootRoute && canGoBack) {
        window.history.back()
      } else if (!isRootRoute) {
        window.location.hash = '#/budget'
      } else {
        void CapacitorApp.minimizeApp().catch(() => {})
      }
    })

    return () => {
      void listenerPromise.then((h) => h.remove())
    }
  }, [])

  // 3. Dispara sync em nuvem ao retornar o app nativo para primeiro plano (Pro)
  useEffect(() => {
    if (!isNativeApp() || !user?.id || !isPro) return

    const listenerPromise = CapacitorApp.addListener('appStateChange', ({ isActive }) => {
      if (isActive) {
        void syncWithCloud(user.id)
      }
    })

    return () => {
      void listenerPromise.then((h) => h.remove())
    }
  }, [user?.id, isPro])
}
