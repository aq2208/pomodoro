import { NavLink, Route, Routes } from 'react-router-dom';
import TimerView from './routes/TimerView';
import StatsView from './routes/StatsView';
import SettingsView from './routes/SettingsView';
import { TimerProvider, useTimerContext } from './timer/TimerProvider';

function AlertBanner() {
  const { alertMessage } = useTimerContext();
  if (alertMessage === null) return null;
  return <div role="status">{alertMessage}</div>;
}

export default function App() {
  return (
    <TimerProvider>
      <nav>
        <NavLink to="/">Timer</NavLink>
        <NavLink to="/stats">Stats</NavLink>
        <NavLink to="/settings">Settings</NavLink>
      </nav>
      <AlertBanner />
      <Routes>
        <Route path="/" element={<TimerView />} />
        <Route path="/stats" element={<StatsView />} />
        <Route path="/settings" element={<SettingsView />} />
      </Routes>
    </TimerProvider>
  );
}
