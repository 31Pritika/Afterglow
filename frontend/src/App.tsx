import { BrowserRouter, Route, Routes } from 'react-router-dom'
import CreatePage from './pages/CreatePage'
import HealthPage from './pages/HealthPage'
import LandingPage from './pages/LandingPage'

export default function App() {
  return (
    <BrowserRouter>
      <Routes>
        <Route path="/" element={<LandingPage />} />
        <Route path="/create" element={<CreatePage />} />
        <Route path="/health" element={<HealthPage />} />
      </Routes>
    </BrowserRouter>
  )
}
