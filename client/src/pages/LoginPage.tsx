import React, { useState } from 'react';
import { useNavigate } from 'react-router-dom';
import { useAuth } from '../context/AuthContext';

export function LoginPage() {
  const { login } = useAuth();
  const navigate = useNavigate();
  const [email, setEmail] = useState('admin@brokerage.com');
  const [password, setPassword] = useState('FeedbackFlow123!');
  const [error, setError] = useState('');
  const [submitting, setSubmitting] = useState(false);

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setError('');
    setSubmitting(true);
    try {
      await login(email, password);
      navigate('/');
    } catch (err: any) {
      setError(err.message || 'Login failed');
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <div className="min-h-screen flex items-center justify-center bg-white p-4">
      <div className="w-full max-w-md bg-[#EEF0F3] rounded-3xl p-8">
        <div className="flex items-center gap-3 mb-6">
          <div className="w-10 h-10 rounded-full bg-[#0052FF] text-white font-bold text-sm flex items-center justify-center">
            FF
          </div>
          <div>
            <h1 className="text-2xl font-semibold text-[#0A0B0D]">FeedbackFlow</h1>
            <p className="text-xs text-[#5B616E]">SMS Feedback &amp; Automation</p>
          </div>
        </div>

        <form onSubmit={handleSubmit} className="space-y-4">
          {error && (
            <div className="p-3 rounded-2xl bg-rose-500/10 text-xs font-medium text-rose-700">
              {error}
            </div>
          )}
          <div>
            <label className="block text-xs font-semibold text-[#0A0B0D] mb-1.5">Email</label>
            <input
              type="email"
              required
              value={email}
              onChange={(e) => setEmail(e.target.value)}
              className="w-full px-4 py-3 rounded-2xl bg-white border border-[#EEF0F3] text-sm text-[#0A0B0D] focus:outline-none focus:border-[#0052FF]"
            />
          </div>
          <div>
            <label className="block text-xs font-semibold text-[#0A0B0D] mb-1.5">Password</label>
            <input
              type="password"
              required
              value={password}
              onChange={(e) => setPassword(e.target.value)}
              className="w-full px-4 py-3 rounded-2xl bg-white border border-[#EEF0F3] text-sm text-[#0A0B0D] focus:outline-none focus:border-[#0052FF]"
            />
          </div>
          <button
            type="submit"
            disabled={submitting}
            className="w-full h-11 rounded-full bg-[#0052FF] hover:bg-[#0048E0] text-white text-sm font-semibold disabled:opacity-50"
          >
            {submitting ? 'Signing in...' : 'Sign in'}
          </button>
        </form>

        <div className="mt-6 pt-5 border-t border-[#D8DCE3] text-xs text-[#5B616E] space-y-1">
          <div className="font-semibold text-[#0A0B0D]">Seeded Accounts (Password: FeedbackFlow123!)</div>
          <div>Admin: <code>admin@brokerage.com</code></div>
          <div>Manager: <code>manager@brokerage.com</code></div>
          <div>Support Staff: <code>support@brokerage.com</code></div>
        </div>
      </div>
    </div>
  );
}
