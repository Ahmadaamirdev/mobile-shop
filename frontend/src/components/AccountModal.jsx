import React, { useState, useEffect } from 'react';
import { X, ShieldCheck, User, Mail, Lock, KeyRound, Send, Check, Eye, EyeOff } from 'lucide-react';
import {
  updateAccountSettings,
  sendChangePasswordOtp,
  changePassword,
} from '../services/api';

const PasswordInput = ({ value, onChange, placeholder, required = true }) => {
  const [visible, setVisible] = useState(false);

  return (
    <div style={{ position: 'relative', width: '100%', display: 'flex', alignItems: 'center' }}>
      <input
        type={visible ? 'text' : 'password'}
        value={value}
        onChange={onChange}
        placeholder={placeholder}
        required={required}
        style={{ width: '100%', paddingRight: '42px' }}
      />
      <button
        type="button"
        className="login-eye-btn"
        style={{ width: '36px', height: '36px' }}
        onClick={() => setVisible((v) => !v)}
        aria-label={visible ? 'Hide password' : 'Show password'}
        title={visible ? 'Hide password' : 'Show password'}
      >
        {visible ? <EyeOff size={16} /> : <Eye size={16} />}
      </button>
    </div>
  );
};

const AccountModal = ({ isOpen, onClose, user, onAccountUpdated, setAlert }) => {
  const [activeTab, setActiveTab] = useState('account'); // 'account' | 'password'

  // Username & Recovery Email form
  const [username, setUsername] = useState('');
  const [email, setEmail] = useState('');
  const [accountPassword, setAccountPassword] = useState('');
  const [savingAccount, setSavingAccount] = useState(false);

  // Change Password form ('current' | 'otp')
  const [verifyMode, setVerifyMode] = useState('current');
  const [currentPassword, setCurrentPassword] = useState('');
  const [otp, setOtp] = useState('');
  const [newPassword, setNewPassword] = useState('');
  const [confirmPassword, setConfirmPassword] = useState('');
  const [sendingOtp, setSendingOtp] = useState(false);
  const [otpSentMsg, setOtpSentMsg] = useState('');
  const [savingPassword, setSavingPassword] = useState(false);

  useEffect(() => {
    if (!isOpen) return undefined;
    setUsername(user?.username || '');
    setEmail(user?.email || '');
    setAccountPassword('');
    setCurrentPassword('');
    setOtp('');
    setNewPassword('');
    setConfirmPassword('');
    setOtpSentMsg('');
    const handleKeyDown = (e) => {
      if (e.key === 'Escape') onClose();
    };
    document.addEventListener('keydown', handleKeyDown);
    return () => document.removeEventListener('keydown', handleKeyDown);
  }, [isOpen, user, onClose]);

  if (!isOpen) return null;

  const persistAuthResult = (data) => {
    if (data?.token) {
      localStorage.setItem('unity_auth_token', data.token);
    }
    if (data?.user) {
      localStorage.setItem('unity_auth_user', JSON.stringify(data.user));
      if (onAccountUpdated) onAccountUpdated(data.user);
    }
  };

  const handleSaveAccount = async (e) => {
    e.preventDefault();
    if (!username.trim() || username.trim().length < 3) {
      setAlert({ type: 'error', message: 'Username must be at least 3 characters.' });
      return;
    }
    if (!accountPassword) {
      setAlert({ type: 'error', message: 'Enter your current password to confirm.' });
      return;
    }

    setSavingAccount(true);
    try {
      const res = await updateAccountSettings({
        username: username.trim(),
        email: email.trim(),
        currentPassword: accountPassword,
      });
      persistAuthResult(res.data);
      setAlert({ type: 'success', message: res.data?.message || 'Account updated successfully.' });
      onClose();
    } catch (err) {
      setAlert({
        type: 'error',
        message: err.response?.data?.message || 'Failed to update account.',
      });
    } finally {
      setSavingAccount(false);
    }
  };

  const handleSendOtp = async () => {
    setOtpSentMsg('');
    setSendingOtp(true);
    try {
      const res = await sendChangePasswordOtp();
      setOtpSentMsg(res.data?.message || 'OTP sent to your recovery email.');
    } catch (err) {
      setAlert({
        type: 'error',
        message: err.response?.data?.message || 'Failed to send OTP.',
      });
    } finally {
      setSendingOtp(false);
    }
  };

  const handleSavePassword = async (e) => {
    e.preventDefault();
    if (verifyMode === 'current' && !currentPassword) {
      setAlert({ type: 'error', message: 'Enter your current password.' });
      return;
    }
    if (verifyMode === 'otp' && !otp.trim()) {
      setAlert({ type: 'error', message: 'Enter the 6-digit OTP sent to your email.' });
      return;
    }
    if (newPassword.length < 6) {
      setAlert({ type: 'error', message: 'New password must be at least 6 characters.' });
      return;
    }
    if (newPassword !== confirmPassword) {
      setAlert({ type: 'error', message: 'New password and confirmation do not match.' });
      return;
    }

    setSavingPassword(true);
    try {
      const payload =
        verifyMode === 'otp'
          ? { otp: otp.trim(), newPassword }
          : { currentPassword, newPassword };
      const res = await changePassword(payload);
      persistAuthResult(res.data);
      setAlert({ type: 'success', message: res.data?.message || 'Password changed successfully.' });
      onClose();
    } catch (err) {
      setAlert({
        type: 'error',
        message: err.response?.data?.message || 'Failed to change password.',
      });
    } finally {
      setSavingPassword(false);
    }
  };

  return (
    <div className="detail-modal-backdrop" onClick={onClose}>
      <div className="detail-modal-card" style={{ maxWidth: '480px' }} onClick={(e) => e.stopPropagation()}>
        <div className="detail-modal-header">
          <div className="detail-modal-header-left">
            <div className="panel-icon-box">
              <ShieldCheck size={18} />
            </div>
            <div style={{ minWidth: 0 }}>
              <h3 className="detail-modal-title">Account Settings</h3>
              <p className="detail-modal-subtitle">Manage username, recovery email, and password</p>
            </div>
          </div>
          <button type="button" className="detail-modal-close" onClick={onClose} aria-label="Close">
            <X size={16} />
          </button>
        </div>

        <div className="detail-modal-body">
          <div className="account-mode-tabs">
            <button
              type="button"
              className={`filter-pill ${activeTab === 'account' ? 'active' : 'inactive'}`}
              onClick={() => setActiveTab('account')}
            >
              <User size={13} /> Username &amp; Email
            </button>
            <button
              type="button"
              className={`filter-pill ${activeTab === 'password' ? 'active' : 'inactive'}`}
              onClick={() => setActiveTab('password')}
            >
              <KeyRound size={13} /> Change Password
            </button>
          </div>

          {activeTab === 'account' ? (
            <form onSubmit={handleSaveAccount} style={{ display: 'flex', flexDirection: 'column', gap: '12px' }}>
              <div className="form-field">
                <label>Username *</label>
                <input
                  type="text"
                  value={username}
                  onChange={(e) => setUsername(e.target.value)}
                  placeholder="e.g. admin"
                  required
                />
              </div>

              <div className="form-field">
                <label>Recovery Email (for Login &amp; Password OTP)</label>
                <input
                  type="email"
                  value={email}
                  onChange={(e) => setEmail(e.target.value)}
                  placeholder="e.g. owner@gmail.com"
                />
              </div>

              <div className="form-field">
                <label>Current Password *</label>
                <PasswordInput
                  value={accountPassword}
                  onChange={(e) => setAccountPassword(e.target.value)}
                  placeholder="Enter current password"
                />
              </div>

              <div className="card-form-actions" style={{ marginTop: '6px' }}>
                <button type="button" className="btn-secondary" onClick={onClose} disabled={savingAccount}>
                  Cancel
                </button>
                <button
                  type="submit"
                  className="btn-primary"
                  disabled={savingAccount}
                  style={{ display: 'inline-flex', alignItems: 'center', gap: '6px' }}
                >
                  <Check size={14} />
                  {savingAccount ? 'Saving...' : 'Save Account'}
                </button>
              </div>
            </form>
          ) : (
            <form onSubmit={handleSavePassword} style={{ display: 'flex', flexDirection: 'column', gap: '12px' }}>
              <div className="form-field">
                <label>Verification Method</label>
                <div className="account-mode-tabs" style={{ marginBottom: 0 }}>
                  <button
                    type="button"
                    className={`filter-pill ${verifyMode === 'current' ? 'active' : 'inactive'}`}
                    onClick={() => setVerifyMode('current')}
                  >
                    <Lock size={12} /> Current Password
                  </button>
                  <button
                    type="button"
                    className={`filter-pill ${verifyMode === 'otp' ? 'active' : 'inactive'}`}
                    onClick={() => setVerifyMode('otp')}
                  >
                    <Mail size={12} /> Email OTP
                  </button>
                </div>
              </div>

              {verifyMode === 'current' ? (
                <div className="form-field">
                  <label>Current Password *</label>
                  <PasswordInput
                    value={currentPassword}
                    onChange={(e) => setCurrentPassword(e.target.value)}
                    placeholder="Enter current password"
                  />
                </div>
              ) : (
                <>
                  <div className="account-otp-row">
                    <div style={{ fontSize: '12px', color: 'var(--text-secondary)', minWidth: 0, overflowWrap: 'anywhere' }}>
                      Send OTP to: <strong>{user?.email || 'No email saved yet'}</strong>
                    </div>
                    <button
                      type="button"
                      className="btn-secondary"
                      onClick={handleSendOtp}
                      disabled={sendingOtp || !user?.email}
                      style={{ display: 'inline-flex', alignItems: 'center', gap: '6px', flexShrink: 0 }}
                    >
                      <Send size={13} />
                      {sendingOtp ? 'Sending...' : 'Send OTP'}
                    </button>
                  </div>
                  {otpSentMsg && (
                    <div className="login-success-banner" style={{ marginBottom: 0 }}>
                      {otpSentMsg}
                    </div>
                  )}
                  <div className="form-field">
                    <label>6-Digit Email OTP *</label>
                    <input
                      type="text"
                      inputMode="numeric"
                      maxLength={6}
                      value={otp}
                      onChange={(e) => setOtp(e.target.value.replace(/\D/g, '').slice(0, 6))}
                      placeholder="123456"
                      required
                    />
                  </div>
                </>
              )}

              <div className="form-field">
                <label>New Password * (min 6 chars)</label>
                <PasswordInput
                  value={newPassword}
                  onChange={(e) => setNewPassword(e.target.value)}
                  placeholder="Enter new password"
                />
              </div>

              <div className="form-field">
                <label>Confirm New Password *</label>
                <PasswordInput
                  value={confirmPassword}
                  onChange={(e) => setConfirmPassword(e.target.value)}
                  placeholder="Re-enter new password"
                />
              </div>

              <div className="card-form-actions" style={{ marginTop: '6px' }}>
                <button type="button" className="btn-secondary" onClick={onClose} disabled={savingPassword}>
                  Cancel
                </button>
                <button
                  type="submit"
                  className="btn-primary"
                  disabled={savingPassword}
                  style={{ display: 'inline-flex', alignItems: 'center', gap: '6px' }}
                >
                  <Check size={14} />
                  {savingPassword ? 'Updating...' : 'Update Password'}
                </button>
              </div>
            </form>
          )}
        </div>
      </div>
    </div>
  );
};

export default AccountModal;
