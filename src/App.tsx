import { NavLink, Route, Routes } from 'react-router-dom';
import TimerView from './routes/TimerView';
import StatsView from './routes/StatsView';
import SettingsView from './routes/SettingsView';

export default function App() {
  return (
    <>
      <nav>
        <NavLink to="/">Timer</NavLink>
        <NavLink to="/stats">Stats</NavLink>
        <NavLink to="/settings">Settings</NavLink>
      </nav>
      <Routes>
        <Route path="/" element={<TimerView />} />
        <Route path="/stats" element={<StatsView />} />
        <Route path="/settings" element={<SettingsView />} />
      </Routes>
    </>
  );
}
