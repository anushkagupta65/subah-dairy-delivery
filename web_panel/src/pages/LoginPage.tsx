import { useState, type FormEvent } from 'react';
import { Navigate, useNavigate } from 'react-router-dom';
import { Button, Card, CardBody, ErrorBanner, Input } from '../components/ui';
import { errorMessage, post } from '../services/api';
import { useAuth, type AdminUser } from '../services/auth';

export function LoginPage() {
  const { user, login } = useAuth();
  const navigate = useNavigate();
  const [mode, setMode] = useState<'password' | 'otp'>('password');
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [phone, setPhone] = useState('');
  const [otp, setOtp] = useState('');
  const [step, setStep] = useState<'phone' | 'otp'>('phone');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  if (user) return <Navigate to="/" replace />;

  const submit = async (e: FormEvent) => {
    e.preventDefault();
    setBusy(true);
    setError(null);
    try {
      if (mode === 'password') {
        const r = await post<{ accessToken: string; user: AdminUser }>('/auth/admin/login', { email, password });
        login(r.accessToken, r.user);
        navigate('/', { replace: true });
      } else if (step === 'phone') {
        await post('/auth/request-otp', { phone });
        setStep('otp');
      } else {
        const r = await post<{ accessToken: string; user: AdminUser }>('/auth/verify-otp', { phone, otp });
        if (r.user.role !== 'ADMIN') {
          setError('This number is not an admin account. Riders and customers use the Subah mobile app.');
          return;
        }
        login(r.accessToken, r.user);
        navigate('/', { replace: true });
      }
    } catch (err) {
      setError(errorMessage(err));
    } finally {
      setBusy(false);
    }
  };

  return (
    <main className="flex min-h-screen items-center justify-center bg-canvas px-4">
      <div className="w-full max-w-sm">
        <div className="mb-6 text-center">
          <span className="mx-auto mb-3 flex size-12 items-center justify-center rounded-lg bg-primary text-xl font-bold text-white">S</span>
          <h1 className="text-2xl font-semibold tracking-tight text-primary-dark">Subah Admin</h1>
          <p className="mt-1 text-sm text-ink-secondary">Freshness, delivered every morning.</p>
        </div>
        <Card>
          <CardBody>
            {mode === 'password' ? (
              <form onSubmit={submit} className="flex flex-col gap-4">
                <Input label="Email" type="email" autoComplete="username" placeholder="admin@subah.test" value={email} onChange={(e) => setEmail(e.target.value)} autoFocus required />
                <Input label="Password" type="password" autoComplete="current-password" value={password} onChange={(e) => setPassword(e.target.value)} required />
                <ErrorBanner message={error} />
                <Button type="submit" isLoading={busy}>
                  Sign in
                </Button>
                <button
                  type="button"
                  className="text-xs text-ink-secondary hover:text-ink"
                  onClick={() => {
                    setMode('otp');
                    setError(null);
                  }}
                >
                  Sign in with phone OTP instead
                </button>
              </form>
            ) : (
              <form onSubmit={submit} className="flex flex-col gap-4">
                <Input label="Admin phone number" inputMode="tel" placeholder="90000 00001" value={phone} onChange={(e) => setPhone(e.target.value)} disabled={step === 'otp'} autoFocus required />
                {step === 'otp' && (
                  <Input
                    label="One-time password"
                    inputMode="numeric"
                    maxLength={6}
                    placeholder="6-digit OTP"
                    value={otp}
                    onChange={(e) => setOtp(e.target.value.replace(/\D/g, ''))}
                    hint="Demo environment: use the mock OTP from the README."
                    autoFocus
                    required
                  />
                )}
                <ErrorBanner message={error} />
                <Button type="submit" isLoading={busy}>
                  {step === 'phone' ? 'Send OTP' : 'Verify & sign in'}
                </Button>
                {step === 'otp' && (
                  <button
                    type="button"
                    className="text-xs text-ink-secondary hover:text-ink"
                    onClick={() => {
                      setStep('phone');
                      setOtp('');
                    }}
                  >
                    Use a different number
                  </button>
                )}
                <button
                  type="button"
                  className="text-xs text-ink-secondary hover:text-ink"
                  onClick={() => {
                    setMode('password');
                    setStep('phone');
                    setError(null);
                  }}
                >
                  Sign in with email and password instead
                </button>
              </form>
            )}
          </CardBody>
        </Card>
      </div>
    </main>
  );
}
