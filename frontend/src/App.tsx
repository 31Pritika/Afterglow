import { BrowserRouter, Route, Routes } from 'react-router-dom'
import CreatePage from './pages/CreatePage'
import HealthPage from './pages/HealthPage'
import KeepsakePage from './pages/KeepsakePage'
import LandingPage from './pages/LandingPage'
import RoomPage from './pages/RoomPage'

export default function App() {
  return (
    <BrowserRouter>
      <Routes>
        <Route path="/" element={<LandingPage />} />
        <Route path="/create" element={<CreatePage />} />
        <Route path="/r/:code" element={<RoomPage />} />
        <Route path="/k/:code" element={<KeepsakePage />} />
        <Route path="/health" element={<HealthPage />} />
      </Routes>
    </BrowserRouter>
  )
}
