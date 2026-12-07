import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { BrowserRouter, Route, Routes } from 'react-router-dom';

const queryClient = new QueryClient();

function HomePage() {
  return (
    <main className="flex min-h-screen items-center justify-center bg-canvas text-ink">
      <div className="text-center">
        <h1 className="text-3xl font-semibold tracking-tight text-primary-dark">Subah Admin Panel</h1>
        <p className="mt-2 text-sm text-ink-secondary">Freshness, delivered every morning.</p>
      </div>
    </main>
  );
}

export function App() {
  return (
    <QueryClientProvider client={queryClient}>
      <BrowserRouter>
        <Routes>
          <Route path="/" element={<HomePage />} />
        </Routes>
      </BrowserRouter>
    </QueryClientProvider>
  );
}

export default App;
