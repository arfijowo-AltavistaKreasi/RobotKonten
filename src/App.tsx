import { Outlet } from 'react-router-dom'
import Header from './components/Header'
import BottomNav from './components/BottomNav'
import InstallPwaBanner from './components/InstallPwaBanner'

export default function App() {
  return (
    <div className="min-h-full flex flex-col">
      <Header />
      <main className="flex-1 pb-24">
        <Outlet />
      </main>
      <InstallPwaBanner />
      <BottomNav />
    </div>
  )
}