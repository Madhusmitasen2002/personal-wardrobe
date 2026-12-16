import { useState } from 'react';
import { Link, useNavigate } from 'react-router-dom';
import { GoogleLogin } from '@react-oauth/google';
import { useAuth } from '../context/AuthContext';
import LoadingSpinner from '../components/LoadingSpinner';
import './LoginPage.css';

const HAS_GOOGLE_AUTH = Boolean(import.meta.env.VITE_GOOGLE_CLIENT_ID);

export default function LoginPage() {
  const { login, loginWithGoogle, verifyMfaLogin } = useAuth();
  const navigate = useNavigate();

  const [form, setForm] = useState({ email: '', password: '' });
  const [mfaToken, setMfaToken] = useState('');
  const [mfaCode, setMfaCode] = useState('');
  const [useBackupCode, setUseBackupCode] = useState(false);
  const [error, setError] = useState('');
  const [loading, setLoading] = useState(false);
  const [showPassword, setShowPassword] = useState(false);

  const handleChange = (e) => {
    setForm({ ...form, [e.target.name]: e.target.value });
    if (error) setError('');
  };

  const handleSubmit = async (e) => {
    e.preventDefault();
    if (!form.email || !form.password) {
      setError('Please fill in all fields');
      return;
    }
    setLoading(true);
    setError('');
    try {
      const result = await login(form.email, form.password);
      if (result?.mfaRequired) {
        setMfaToken(result.mfaToken);
        return;
      }
      navigate('/wardrobe');
    } catch (err) {
      setError(err.response?.data?.message || 'Login failed. Please try again.');
    } finally {
      setLoading(false);
    }
  };

  const handleMfaSubmit = async (e) => {
    e.preventDefault();
    if (!mfaCode.trim()) {
      setError(useBackupCode ? 'Please enter a backup code' : 'Please enter the 6-digit authenticator code');
      return;
    }
    setLoading(true);
    setError('');
    try {
      await verifyMfaLogin(
        mfaToken,
        useBackupCode ? { backupCode: mfaCode.trim() } : { code: mfaCode.trim() }
      );
      navigate('/wardrobe');
    } catch (err) {
      setError(err.response?.data?.message || 'Invalid verification code');
    } finally {
      setLoading(false);
    }
  };

  return (
    <div className="auth-page">
      {/* Decorative blobs */}
      <div className="auth-page__blob auth-page__blob--1" />
      <div className="auth-page__blob auth-page__blob--2" />

      <div className="auth-card animate-slide-up">
        <div className="auth-card__header">
          <div className="auth-card__icon">
            <svg width="32" height="32" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.6" strokeLinecap="round" strokeLinejoin="round" style={{ color: 'var(--accent-warm)' }}>
              <path d="M12 4a3 3 0 0 0-3 3c0 .8.4 1.5 1 2l-7.5 9.5A1.5 1.5 0 0 0 3.7 21h16.6a1.5 1.5 0 0 0 1.2-2.5L14 9c.6-.5 1-1.2 1-2a3 3 0 0 0-3-3z"/>
            </svg>
          </div>
          <h1 className="auth-card__title">Welcome back</h1>
          <p className="auth-card__subtitle">Sign in to access your wardrobe</p>
        </div>

        {error && (
          <div className="auth-card__error animate-fade-in">
            <svg width="16" height="16" viewBox="0 0 16 16" fill="none">
              <circle cx="8" cy="8" r="7" stroke="currentColor" strokeWidth="1.5" />
              <path d="M8 4.5v4M8 10.5v.5" stroke="currentColor" strokeWidth="1.5" strokeLinecap="round" />
            </svg>
            {error}
          </div>
        )}

        {mfaToken ? (
          <form onSubmit={handleMfaSubmit} className="auth-card__form">
            <div className="form-field">
              <label htmlFor="login-mfa" className="form-field__label">
                {useBackupCode ? 'Backup Recovery Code' : '6-Digit Authenticator Code'}
              </label>
              <div className="form-field__input-wrapper">
                <input
                  id="login-mfa"
                  type="text"
                  value={mfaCode}
                  onChange={(e) => {
                    setMfaCode(e.target.value);
                    if (error) setError('');
                  }}
                  placeholder={useBackupCode ? 'e.g. A1B2C3D4' : '123456'}
                  className="form-field__input"
                  autoFocus
                />
              </div>
            </div>

            <button type="submit" className="auth-card__submit" disabled={loading}>
              {loading ? <LoadingSpinner size={20} /> : 'Verify & Sign In'}
            </button>

            <button
              type="button"
              className="auth-card__link"
              style={{ background: 'none', border: 'none', cursor: 'pointer', marginTop: 8 }}
              onClick={() => {
                setUseBackupCode((prev) => !prev);
                setMfaCode('');
                setError('');
              }}
            >
              {useBackupCode ? 'Use 6-digit authenticator code instead' : 'Use a backup recovery code'}
            </button>
          </form>
        ) : (
        <form onSubmit={handleSubmit} className="auth-card__form">
          <div className="form-field">
            <label htmlFor="login-email" className="form-field__label">Email</label>
            <div className="form-field__input-wrapper">
              <svg className="form-field__icon" width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.5">
                <path d="M4 4h16c1.1 0 2 .9 2 2v12c0 1.1-.9 2-2 2H4c-1.1 0-2-.9-2-2V6c0-1.1.9-2 2-2z" />
                <polyline points="22,6 12,13 2,6" />
              </svg>
              <input
                id="login-email"
                type="email"
                name="email"
                value={form.email}
                onChange={handleChange}
                placeholder="you@example.com"
                autoComplete="email"
                className="form-field__input"
              />
            </div>
          </div>

          <div className="form-field">
            <label htmlFor="login-password" className="form-field__label">Password</label>
            <div className="form-field__input-wrapper">
              <svg className="form-field__icon" width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.5">
                <rect x="3" y="11" width="18" height="11" rx="2" ry="2" />
                <path d="M7 11V7a5 5 0 0 1 10 0v4" />
              </svg>
              <input
                id="login-password"
                type={showPassword ? 'text' : 'password'}
                name="password"
                value={form.password}
                onChange={handleChange}
                placeholder="Enter your password"
                autoComplete="current-password"
                className="form-field__input"
              />
              <button
                type="button"
                className="form-field__toggle"
                onClick={() => setShowPassword(!showPassword)}
                tabIndex={-1}
                aria-label={showPassword ? 'Hide password' : 'Show password'}
              >
                {showPassword ? (
                  <svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.5">
                    <path d="M17.94 17.94A10.07 10.07 0 0 1 12 20c-7 0-11-8-11-8a18.45 18.45 0 0 1 5.06-5.94M9.9 4.24A9.12 9.12 0 0 1 12 4c7 0 11 8 11 8a18.5 18.5 0 0 1-2.16 3.19m-6.72-1.07a3 3 0 1 1-4.24-4.24" />
                    <line x1="1" y1="1" x2="23" y2="23" />
                  </svg>
                ) : (
                  <svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.5">
                    <path d="M1 12s4-8 11-8 11 8 11 8-4 8-11 8-11-8-11-8z" />
                    <circle cx="12" cy="12" r="3" />
                  </svg>
                )}
              </button>
            </div>
          </div>

          <button type="submit" className="auth-card__submit" disabled={loading}>
            {loading ? <LoadingSpinner size={20} /> : 'Sign In'}
          </button>

          {HAS_GOOGLE_AUTH && (
            <div style={{ marginTop: 14, display: 'flex', flexDirection: 'column', alignItems: 'center', gap: 10 }}>
              <span style={{ fontSize: '0.78rem', color: 'var(--text-muted)' }}>or continue with</span>
              <GoogleLogin
                onSuccess={async (cred) => {
                  setError('');
                  setLoading(true);
                  try {
                    const result = await loginWithGoogle(cred.credential);
                    if (result?.mfaRequired) {
                      setMfaToken(result.mfaToken);
                      return;
                    }
                    navigate('/wardrobe');
                  } catch (err) {
                    setError(err.response?.data?.message || 'Google Sign-In failed');
                  } finally {
                    setLoading(false);
                  }
                }}
                onError={() => setError('Google Sign-In was cancelled or failed')}
              />
            </div>
          )}
        </form>
        )}

        <p className="auth-card__footer">
          Don&apos;t have an account?{' '}
          <Link to="/register" className="auth-card__link">Create one</Link>
        </p>
      </div>
    </div>
  );
}
