import React, { useState } from 'react';
import { Eye, EyeOff, Lock, User, LogIn, AlertCircle, Mail, KeyRound, ArrowLeft, CheckCircle2, Send } from 'lucide-react';
import { loginUser, forgotPassword, resetPasswordWithOtp } from '../services/api';

const Login = ({ onLoginSuccess }) => {
  // 'login' | 'forgot-email' | 'forgot-otp'
  const [mode, setMode] = useState('login');
  const [username, setUsername] = useState('');
  const [password, setPassword] = useState('');
  const [showPassword, setShowPassword] = useState(false);

  // Forgot Password via Email OTP
  const [resetEmail, setResetEmail] = useState('');
  const [otp, setOtp] = useState('');
  const [newPassword, setNewPassword] = useState('');
  const [confirmPassword, setConfirmPassword] = useState('');
  const [showNewPass, setShowNewPass] = useState(false);
  const [showConfirmPass, setShowConfirmPass] = useState(false);

  const [loading, setLoading] = useState(false);
  const [error, setError] = useState('');
  const [successMsg, setSuccessMsg] = useState('');

  const handleSubmit = async (e) => {
    e.preventDefault();
    setError('');
    setSuccessMsg('');

    if (!username.trim() || !password) {
      setError('Please enter both username/email and password.');
      return;
    }

    setLoading(true);
    try {
      const res = await loginUser({ username: username.trim(), password });
      if (res.data?.success && res.data?.token) {
        localStorage.setItem('unity_auth_token', res.data.token);
        localStorage.setItem('unity_auth_user', JSON.stringify(res.data.user || { username: username.trim() }));
        if (onLoginSuccess) onLoginSuccess(res.data.user);
      } else {
        setError(res.data?.message || 'Sign in failed.');
      }
    } catch (err) {
      setError(err.response?.data?.message || 'Invalid username/email or password.');
    } finally {
      setLoading(false);
    }
  };

  const handleSendOtp = async (e) => {
    if (e) e.preventDefault();
    setError('');
    setSuccessMsg('');

    if (!resetEmail.trim()) {
      setError('Please enter your registered email.');
      return;
    }

    setLoading(true);
    try {
      const res = await forgotPassword({ email: resetEmail.trim() });
      setSuccessMsg(res.data?.message || 'If this email is registered, a 6-digit OTP has been sent.');
      setMode('forgot-otp');
    } catch (err) {
      setError(err.response?.data?.message || 'Failed to send OTP email.');
    } finally {
      setLoading(false);
    }
  };

  const handleResetPassword = async (e) => {
    e.preventDefault();
    setError('');
    setSuccessMsg('');

    if (!otp.trim() || otp.trim().length < 6) {
      setError('Please enter the 6-digit OTP code from your email.');
      return;
    }
    if (newPassword.length < 6) {
      setError('New password must be at least 6 characters.');
      return;
    }
    if (newPassword !== confirmPassword) {
      setError('New password and confirmation do not match.');
      return;
    }

    setLoading(true);
    try {
      const res = await resetPasswordWithOtp({
        email: resetEmail.trim(),
        otp: otp.trim(),
        newPassword,
      });
      setMode('login');
      setOtp('');
      setNewPassword('');
      setConfirmPassword('');
      setPassword('');
      setSuccessMsg(res.data?.message || 'Password reset successfully. Sign in with your new password.');
    } catch (err) {
      setError(err.response?.data?.message || 'Invalid or expired OTP code.');
    } finally {
      setLoading(false);
    }
  };

  const openForgotPassword = () => {
    setError('');
    setSuccessMsg('');
    if (!resetEmail && username.includes('@')) {
      setResetEmail(username.trim());
    }
    setMode('forgot-email');
  };

  return (
    <div className="login-page">
      <div className="login-card">
        {/* Unity Mobile Brand Logo */}
        <div className="login-brand">
          <img src="/logo.jpg" alt="Unity Mobile" className="login-logo" />
          <h1 className="login-title">Unity Mobile</h1>
          <p className="login-subtitle">
            {mode === 'login' ? 'Shop Management & Billing System' : 'Reset Password via Email OTP'}
          </p>
        </div>

        {error && (
          <div className="login-error-banner" role="alert">
            <AlertCircle size={16} style={{ flexShrink: 0 }} />
            <span>{error}</span>
          </div>
        )}

        {successMsg && (
          <div className="login-success-banner" role="status">
            <CheckCircle2 size={16} style={{ flexShrink: 0 }} />
            <span>{successMsg}</span>
          </div>
        )}

        {mode === 'login' && (
          <form onSubmit={handleSubmit} className="login-form">
            <div className="login-field">
              <label htmlFor="login-username">Username or Email</label>
              <div className="login-input-wrap">
                <User size={16} className="login-input-icon" />
                <input
                  id="login-username"
                  name="username"
                  type="text"
                  autoComplete="username"
                  placeholder="Enter username or email"
                  value={username}
                  onChange={(e) => setUsername(e.target.value)}
                  disabled={loading}
                />
              </div>
            </div>

            <div className="login-field">
              <label htmlFor="login-password">Password</label>
              <div className="login-input-wrap">
                <Lock size={16} className="login-input-icon" />
                <input
                  id="login-password"
                  name="password"
                  type={showPassword ? 'text' : 'password'}
                  autoComplete="current-password"
                  placeholder="Enter password"
                  value={password}
                  onChange={(e) => setPassword(e.target.value)}
                  disabled={loading}
                  style={{ paddingRight: '46px' }}
                />
                <button
                  type="button"
                  className="login-eye-btn"
                  onClick={() => setShowPassword((prev) => !prev)}
                  aria-label={showPassword ? 'Hide password' : 'Show password'}
                  title={showPassword ? 'Hide password' : 'Show password'}
                >
                  {showPassword ? <EyeOff size={17} /> : <Eye size={17} />}
                </button>
              </div>
            </div>

            <div className="login-forgot-row">
              <button type="button" className="login-link-btn" onClick={openForgotPassword}>
                Forgot Password?
              </button>
            </div>

            <button type="submit" className="login-submit-btn" disabled={loading}>
              <LogIn size={17} />
              <span>{loading ? 'Signing In...' : 'Sign In'}</span>
            </button>
          </form>
        )}

        {mode === 'forgot-email' && (
          <form onSubmit={handleSendOtp} className="login-form">
            <div className="login-field">
              <label htmlFor="reset-email">Registered Recovery Email</label>
              <div className="login-input-wrap">
                <Mail size={16} className="login-input-icon" />
                <input
                  id="reset-email"
                  type="email"
                  autoComplete="email"
                  placeholder="Enter your email"
                  value={resetEmail}
                  onChange={(e) => setResetEmail(e.target.value)}
                  disabled={loading}
                />
              </div>
            </div>

            <button type="submit" className="login-submit-btn" disabled={loading}>
              <Send size={16} />
              <span>{loading ? 'Sending OTP...' : 'Send OTP to Email'}</span>
            </button>

            <div className="login-forgot-row" style={{ justifyContent: 'center', marginTop: '4px' }}>
              <button
                type="button"
                className="login-link-btn"
                onClick={() => {
                  setError('');
                  setSuccessMsg('');
                  setMode('login');
                }}
              >
                <ArrowLeft size={13} style={{ verticalAlign: 'middle', marginRight: '4px' }} />
                Back to Sign In
              </button>
            </div>
          </form>
        )}

        {mode === 'forgot-otp' && (
          <form onSubmit={handleResetPassword} className="login-form">
            <div className="login-field">
              <label htmlFor="reset-otp">6-Digit OTP Code (sent to {resetEmail})</label>
              <div className="login-input-wrap">
                <KeyRound size={16} className="login-input-icon" />
                <input
                  id="reset-otp"
                  type="text"
                  inputMode="numeric"
                  maxLength={6}
                  placeholder="123456"
                  value={otp}
                  onChange={(e) => setOtp(e.target.value.replace(/\D/g, '').slice(0, 6))}
                  disabled={loading}
                />
              </div>
            </div>

            <div className="login-field">
              <label htmlFor="reset-new-password">New Password (min 6 chars)</label>
              <div className="login-input-wrap">
                <Lock size={16} className="login-input-icon" />
                <input
                  id="reset-new-password"
                  type={showNewPass ? 'text' : 'password'}
                  placeholder="Enter new password"
                  value={newPassword}
                  onChange={(e) => setNewPassword(e.target.value)}
                  disabled={loading}
                  style={{ paddingRight: '46px' }}
                />
                <button
                  type="button"
                  className="login-eye-btn"
                  onClick={() => setShowNewPass((p) => !p)}
                  aria-label={showNewPass ? 'Hide password' : 'Show password'}
                >
                  {showNewPass ? <EyeOff size={17} /> : <Eye size={17} />}
                </button>
              </div>
            </div>

            <div className="login-field">
              <label htmlFor="reset-confirm-password">Confirm New Password</label>
              <div className="login-input-wrap">
                <Lock size={16} className="login-input-icon" />
                <input
                  id="reset-confirm-password"
                  type={showConfirmPass ? 'text' : 'password'}
                  placeholder="Confirm new password"
                  value={confirmPassword}
                  onChange={(e) => setConfirmPassword(e.target.value)}
                  disabled={loading}
                  style={{ paddingRight: '46px' }}
                />
                <button
                  type="button"
                  className="login-eye-btn"
                  onClick={() => setShowConfirmPass((p) => !p)}
                  aria-label={showConfirmPass ? 'Hide password' : 'Show password'}
                >
                  {showConfirmPass ? <EyeOff size={17} /> : <Eye size={17} />}
                </button>
              </div>
            </div>

            <button type="submit" className="login-submit-btn" disabled={loading}>
              <KeyRound size={16} />
              <span>{loading ? 'Resetting Password...' : 'Reset Password'}</span>
            </button>

            <div className="login-forgot-row" style={{ justifyContent: 'space-between', marginTop: '4px' }}>
              <button
                type="button"
                className="login-link-btn"
                onClick={() => {
                  setError('');
                  setSuccessMsg('');
                  setMode('login');
                }}
              >
                <ArrowLeft size={13} style={{ verticalAlign: 'middle', marginRight: '4px' }} />
                Back to Sign In
              </button>
              <button type="button" className="login-link-btn" onClick={handleSendOtp} disabled={loading}>
                Resend OTP
              </button>
            </div>
          </form>
        )}

        <div className="login-footer-note">
          Shop #14, Rehma Center, Kachery Road, Multan
        </div>
      </div>
    </div>
  );
};

export default Login;
