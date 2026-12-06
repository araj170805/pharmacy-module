import { useState, useEffect } from 'react';
import { useNavigate } from 'react-router-dom';
import { useForm } from 'react-hook-form';
import { zodResolver } from '@hookform/resolvers/zod';
import { z } from 'zod';
import { Shield, Lock } from 'lucide-react';
import { apiClient, getApiErrorMessage } from '../api/client';
import { useAuth } from '../context/AuthContext';
import { useToast } from '../context/ToastContext';
import { FormField, Modal, inputCls, btnPrimaryCls, btnSecondaryCls } from '../components/ui/TableAndModals';

const loginSchema = z.object({
  email: z.string().trim().min(1, 'Username or email is required'),
  password: z.string().min(1, 'Password is required'),
  clinicCode: z.string().optional(),
});

const setupSchema = z.object({
  clinicCode: z.string().min(2).max(50),
  clinicName: z.string().min(2, 'Clinic name is required'),
  pharmacyName: z.string().min(2, 'Pharmacy name is required'),
  name: z.string().min(2, 'Admin name is required'),
  email: z.string().email('Valid email required'),
  password: z
    .string()
    .min(8, 'Min 8 characters')
    .regex(/[A-Z]/, 'Must include an uppercase letter')
    .regex(/[0-9]/, 'Must include a number'),
});

export function LoginPage() {
  const { login, isAuthenticated } = useAuth();
  const navigate = useNavigate();
  const toast = useToast();
  const [needsSetup, setNeedsSetup] = useState(false);
  const [checkingSetup, setCheckingSetup] = useState(true);
  const [forgotOpen, setForgotOpen] = useState(false);
  const [forgotEmail, setForgotEmail] = useState('');
  const [forgotMsg, setForgotMsg] = useState('');

  useEffect(() => {
    if (isAuthenticated) {
      navigate('/dashboard', { replace: true });
    }
  }, [isAuthenticated, navigate]);

  useEffect(() => {
    apiClient
      .get('/auth/setup-status', { timeout: 5000 })
      .then((res) => setNeedsSetup(Boolean(res.data?.data?.needsInitialSetup)))
      .catch(() => setNeedsSetup(false))
      .finally(() => setCheckingSetup(false));
  }, []);

  const loginForm = useForm({ resolver: zodResolver(loginSchema) });
  const setupForm = useForm({
    resolver: zodResolver(setupSchema),
    defaultValues: { clinicCode: 'default-clinic' },
  });

  const onLogin = async (values) => {
    try {
      const payload = {
        email: values.email.trim(),
        password: values.password,
        ...(values.clinicCode?.trim() ? { clinicCode: values.clinicCode.trim() } : {}),
      };
      await login(payload);
      toast.success('Signed in successfully');
      navigate('/dashboard');
    } catch (err) {
      toast.error(getApiErrorMessage(err, 'Invalid credentials'));
    }
  };

  const onSetup = async (values) => {
    try {
      await apiClient.post('/auth/setup-admin', values);
      toast.success('Administrator account created. Please sign in.');
      setNeedsSetup(false);
      loginForm.setValue('email', values.email);
      loginForm.setValue('clinicCode', values.clinicCode);
    } catch (err) {
      toast.error(getApiErrorMessage(err, 'Setup failed'));
    }
  };

  const onForgotSubmit = async (e) => {
    e.preventDefault();
    try {
      const res = await apiClient.post('/auth/forgot-password', { email: forgotEmail });
      setForgotMsg(res.data?.data?.message || 'Request processed.');
    } catch (err) {
      setForgotMsg(getApiErrorMessage(err));
    }
  };

  return (
    <div className="auth-shell grid min-h-screen bg-slate-50 lg:grid-cols-[minmax(300px,0.9fr)_1.1fr]">
      <aside className="auth-aside hidden flex-col justify-between p-10 lg:flex xl:p-14">
        <div>
          <div className="flex items-center gap-3">
            <span className="flex h-10 w-10 items-center justify-center rounded-xl bg-slate-900 text-white">
              <Shield className="h-5 w-5" />
            </span>
            <span className="text-sm font-semibold tracking-tight text-slate-900">MedCore Pharmacy</span>
          </div>
          <div className="mt-24 max-w-md">
            <p className="mb-3 text-xs font-semibold uppercase tracking-[0.14em] text-teal-700">Pharmacy operations</p>
            <h2 className="text-3xl font-semibold leading-tight tracking-tight text-slate-900 xl:text-4xl">
              A clearer view of your pharmacy, every day.
            </h2>
            <p className="mt-4 max-w-sm text-sm leading-6 text-slate-600">
              Manage medicines, inventory, procurement and billing in one secure workspace.
            </p>
          </div>
        </div>
        <p className="text-xs text-slate-500">Secure access for your pharmacy team</p>
      </aside>

      <main className="auth-main flex min-h-screen items-center justify-center p-4 sm:p-8">
      <div className="w-full max-w-md rounded-2xl border border-slate-200 bg-white p-6 shadow-sm sm:p-8">
        <div className="mb-6 flex items-start gap-3">
          <div className="rounded-xl bg-teal-50 p-2.5 text-teal-700">
            {needsSetup ? <Shield className="h-5 w-5" /> : <Lock className="h-5 w-5" />}
          </div>
          <div className="pt-0.5">
            <h1 className="text-xl font-semibold tracking-tight text-slate-900">
              {needsSetup ? 'Initial Pharmacy Setup' : 'Pharmacy Management Login'}
            </h1>
            <p className="mt-1 text-[13px] leading-5 text-slate-500">
              {needsSetup
                ? 'Create your clinic and primary SUPER_ADMIN account'
                : 'Sign in with your authorized pharmacy credentials'}
            </p>
          </div>
        </div>

        {checkingSetup ? (
          <p className="text-sm text-slate-500 py-6 text-center">Checking system status...</p>
        ) : needsSetup ? (
          <form onSubmit={setupForm.handleSubmit(onSetup)} className="space-y-3.5">
            <FormField label="Clinic Code" required error={setupForm.formState.errors.clinicCode?.message}>
              <input className={inputCls} {...setupForm.register('clinicCode')} />
            </FormField>
            <FormField label="Clinic Name" required error={setupForm.formState.errors.clinicName?.message}>
              <input className={inputCls} placeholder="e.g. City Care Clinic" {...setupForm.register('clinicName')} />
            </FormField>
            <FormField label="Pharmacy Name" required error={setupForm.formState.errors.pharmacyName?.message}>
              <input className={inputCls} placeholder="e.g. City Care Pharmacy" {...setupForm.register('pharmacyName')} />
            </FormField>
            <FormField label="Admin Full Name" required error={setupForm.formState.errors.name?.message}>
              <input className={inputCls} {...setupForm.register('name')} />
            </FormField>
            <FormField label="Admin Email" required error={setupForm.formState.errors.email?.message}>
              <input type="email" className={inputCls} {...setupForm.register('email')} />
            </FormField>
            <FormField label="Password" required error={setupForm.formState.errors.password?.message}>
              <input type="password" className={inputCls} {...setupForm.register('password')} />
            </FormField>
            <button
              type="submit"
              disabled={setupForm.formState.isSubmitting}
              className={`${btnPrimaryCls} w-full py-2`}
            >
              {setupForm.formState.isSubmitting ? 'Creating System...' : 'Complete Setup'}
            </button>
          </form>
        ) : (
          <form onSubmit={loginForm.handleSubmit(onLogin)} className="space-y-4">
            <FormField label="Username or Email" required error={loginForm.formState.errors.email?.message}>
              <input
                type="text"
                className={inputCls}
                placeholder="clinqo or pharmacist@clinic.com"
                {...loginForm.register('email')}
              />
            </FormField>
            <FormField label="Password" required error={loginForm.formState.errors.password?.message}>
              <input
                type="password"
                className={inputCls}
                placeholder="••••••••"
                {...loginForm.register('password')}
              />
            </FormField>
            <FormField label="Clinic Code (optional)">
              <input
                className={inputCls}
                placeholder="Leave blank for default clinic"
                {...loginForm.register('clinicCode')}
              />
            </FormField>
            <div className="flex items-center justify-end">
              <button
                type="button"
                onClick={() => {
                  setForgotMsg('');
                  setForgotOpen(true);
                }}
                className="text-xs font-medium text-slate-600 hover:text-slate-900"
              >
                Forgot password?
              </button>
            </div>
            <button
              type="submit"
              disabled={loginForm.formState.isSubmitting}
              className={`${btnPrimaryCls} w-full py-2`}
            >
              {loginForm.formState.isSubmitting ? 'Signing in...' : 'Sign In'}
            </button>
          </form>
        )}
      </div>

      <Modal open={forgotOpen} onClose={() => setForgotOpen(false)} title="Password Recovery">
        <form onSubmit={onForgotSubmit} className="space-y-4">
          <FormField label="Account Email" required>
            <input
              type="email"
              required
              className={inputCls}
              value={forgotEmail}
              onChange={(e) => setForgotEmail(e.target.value)}
            />
          </FormField>
          {forgotMsg && (
            <p className="rounded-md bg-slate-100 p-2.5 text-xs text-slate-700">{forgotMsg}</p>
          )}
          <div className="flex justify-end gap-2">
            <button type="button" onClick={() => setForgotOpen(false)} className={btnSecondaryCls}>
              Close
            </button>
            <button type="submit" className={btnPrimaryCls}>
              Request Reset
            </button>
          </div>
        </form>
      </Modal>
      </main>
    </div>
  );
}
