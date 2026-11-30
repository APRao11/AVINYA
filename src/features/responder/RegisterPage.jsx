import { useId, useRef, useState } from 'react';
import { Link, useNavigate } from 'react-router-dom';
import { ArrowRight, Check, Eye, EyeOff, FileUp, GraduationCap, HeartHandshake, Stethoscope } from 'lucide-react';
import AppShell, { TopBar } from '../../components/AppShell.jsx';
import { Notice, Spinner } from '../../components/ui.jsx';
import { api } from '../../lib/api.js';
import { local, RESPONDER_KEY } from '../../lib/storage.js';

const ROLES = [
  {
    value: 'Doctor',
    icon: Stethoscope,
    idLabel: 'Doctor ID',
    idHint: 'Medical council registration number',
    qualificationHint: 'e.g. MBBS, MD (Emergency Medicine)',
    institutionLabel: 'Hospital or clinic',
  },
  {
    value: 'Medical Student',
    icon: GraduationCap,
    idLabel: 'Student ID',
    idHint: 'As printed on your college ID card',
    qualificationHint: 'e.g. MBBS, 3rd year',
    institutionLabel: 'Medical college',
  },
  {
    value: 'Trained Volunteer',
    icon: HeartHandshake,
    idLabel: 'Volunteer or certificate ID',
    idHint: 'e.g. your first-aid certificate number',
    qualificationHint: 'e.g. Red Cross First Aid & CPR, 2025',
    institutionLabel: 'Training organisation or institution',
  },
];

const MAX_DOCUMENT_BYTES = 5 * 1024 * 1024;
const DOCUMENT_TYPES = ['application/pdf', 'image/jpeg', 'image/png'];
const DOCUMENT_EXTENSIONS = /\.(pdf|jpe?g|png)$/i;
const EMAIL = /^[^\s@]+@[^\s@]+\.[^\s@]{2,}$/;
const EMPTY = { name: '', role: '', qualification: '', identity_id: '', institution: '', phone: '', email: '', password: '' };
const FIELD_ORDER = ['name', 'role', 'qualification', 'identity_id', 'institution', 'phone', 'email', 'password', 'document'];

function validate(values, file) {
  const errors = {};
  if (!values.name.trim()) errors.name = 'Enter your full name.';
  if (!values.role) errors.role = 'Choose what kind of responder you are.';
  if (!values.qualification.trim()) errors.qualification = 'Enter your qualification or training details.';
  if (!values.identity_id.trim()) errors.identity_id = 'Enter your Student ID or Doctor ID.';
  if (!values.institution.trim()) errors.institution = 'Enter your institution or hospital.';
  const digits = values.phone.replace(/\D/g, '');
  if (!values.phone.trim()) errors.phone = 'Enter your phone number.';
  else if (!/^\+?[\d\s()-]+$/.test(values.phone.trim()) || digits.length < 10 || digits.length > 15) {
    errors.phone = 'Enter a valid phone number (10 to 15 digits).';
  }
  if (!values.email.trim()) errors.email = 'Enter your email address.';
  else if (!EMAIL.test(values.email.trim())) errors.email = 'Enter a valid email address.';
  if (!values.password) errors.password = 'Create a password.';
  else if (values.password.length < 8) errors.password = 'Use at least 8 characters.';
  if (!file) errors.document = 'Upload your verification document.';
  else if (!DOCUMENT_TYPES.includes(file.type) && !DOCUMENT_EXTENSIONS.test(file.name)) errors.document = 'Upload a PDF, JPG or PNG file.';
  else if (file.size > MAX_DOCUMENT_BYTES) errors.document = 'The document must be 5 MB or smaller.';
  return errors;
}

function formatBytes(bytes) {
  if (bytes >= 1024 * 1024) return `${(bytes / 1024 / 1024).toFixed(1)} MB`;
  return `${Math.max(1, Math.round(bytes / 1024))} KB`;
}

function Field({ id, label, hint, error, children }) {
  const hintId = `${id}-hint`;
  const errorId = `${id}-error`;
  return (
    <div>
      <label htmlFor={id} className="field-label">
        {label}
      </label>
      {children({
        id,
        'aria-invalid': Boolean(error),
        'aria-describedby': [hint ? hintId : null, error ? errorId : null].filter(Boolean).join(' ') || undefined,
      })}
      {hint && !error && (
        <p id={hintId} className="field-hint mt-1.5">
          {hint}
        </p>
      )}
      {error && (
        <p id={errorId} className="field-error">
          {error}
        </p>
      )}
    </div>
  );
}

function FormCard({ number, title, children }) {
  return (
    <section className="card p-5 sm:p-6" aria-label={title}>
      <h2 className="mb-4 flex items-center gap-2.5 text-lg">
        <span className="flex h-7 w-7 items-center justify-center rounded-full bg-navy-800 text-xs font-semibold text-white tnum" aria-hidden="true">
          {number}
        </span>
        {title}
      </h2>
      <div className="grid gap-4">{children}</div>
    </section>
  );
}

export default function RegisterPage() {
  const navigate = useNavigate();
  const formId = useId();
  const [values, setValues] = useState(EMPTY);
  const [file, setFile] = useState(null);
  const [errors, setErrors] = useState({});
  const [serverError, setServerError] = useState(null);
  const [submitting, setSubmitting] = useState(false);
  const [showPassword, setShowPassword] = useState(false);
  const [registered, setRegistered] = useState(null);
  const successRef = useRef(null);
  const errorBoxRef = useRef(null);

  const role = ROLES.find((item) => item.value === values.role);
  const fid = (name) => `${formId}-${name}`;

  function update(name, value) {
    setValues((current) => ({ ...current, [name]: value }));
    if (errors[name]) setErrors((current) => ({ ...current, [name]: undefined }));
  }

  function focusFirstError(found) {
    const first = FIELD_ORDER.find((name) => found[name]);
    if (!first) return;
    const target = first === 'role' ? document.getElementById(fid('role-Doctor')) : document.getElementById(fid(first));
    target?.focus();
  }

  async function submit(event) {
    event.preventDefault();
    setServerError(null);
    const found = validate(values, file);
    setErrors(found);
    if (Object.keys(found).length) {
      focusFirstError(found);
      return;
    }
    const form = new FormData();
    for (const [key, value] of Object.entries(values)) form.set(key, key === 'password' ? value : value.trim());
    form.set('document', file);

    setSubmitting(true);
    try {
      const result = await api('/api/responders', { method: 'POST', formData: form });
      local.set(RESPONDER_KEY, result.responder.id);
      setRegistered({ responder: result.responder, message: result.message });
      window.scrollTo(0, 0);
      setTimeout(() => successRef.current?.focus(), 0);
    } catch (error) {
      if (error.nonJson && error.status) {
        setServerError(`Registration service is unavailable (HTTP ${error.status}). Please try again in a moment.`);
      } else {
        setServerError(error.message);
        if (error.data?.fields) {
          setErrors(error.data.fields);
          focusFirstError(error.data.fields);
        }
      }
      setTimeout(() => errorBoxRef.current?.scrollIntoView({ block: 'center' }), 0);
    } finally {
      setSubmitting(false);
    }
  }

  if (registered) {
    return (
      <AppShell pageTitle="Registration submitted · AVINYA" topBar={<TopBar title="Registration" back="/responder" />}>
        <div className="mx-auto max-w-lg px-4 pt-4">
          <div className="card px-6 pb-7 pt-8 text-center">
            <span className="mx-auto flex h-20 w-20 items-center justify-center rounded-full bg-mint-50">
              <span className="flex h-14 w-14 items-center justify-center rounded-full bg-mint-500 text-white">
                <Check size={30} strokeWidth={3} aria-hidden="true" />
              </span>
            </span>
            <h2 ref={successRef} tabIndex={-1} className="mt-5 text-2xl outline-none">
              You're almost there
            </h2>
            <p className="mt-2 text-ink-2" role="status">
              {registered.message}
            </p>
            <div className="mt-5 flex items-center gap-3 rounded-2xl bg-subtle p-3.5 text-left">
              <span className="flex-1">
                <span className="block text-xs font-semibold text-ink-3">Registered as</span>
                <span className="block font-semibold">{registered.responder.name}</span>
              </span>
              <span className="chip chip-warn">Pending verification</span>
            </div>
            <div className="mt-6 flex flex-col gap-2.5">
              <button
                type="button"
                className="btn btn-dark btn-lg"
                onClick={() => navigate('/responder', { state: { registeredId: registered.responder.id } })}
              >
                Go to responder dashboard
                <ArrowRight size={20} aria-hidden="true" />
              </button>
              <Link to="/" className="btn btn-ghost">
                Back to home
              </Link>
            </div>
          </div>
        </div>
      </AppShell>
    );
  }

  return (
    <AppShell pageTitle="Join as a responder · AVINYA" topBar={<TopBar title="Join as a responder" back="/responder" />}>
      <div className="mx-auto max-w-6xl px-4 sm:px-6 lg:grid lg:grid-cols-[22rem_minmax(0,1fr)] lg:items-start lg:gap-10">
        {/* Intro: big light heading and one dark glass card with the three steps */}
        <div className="mb-6 lg:sticky lg:top-24 lg:mb-0">
          <h2 className="pt-2 text-4xl font-medium tracking-[-0.045em] lg:text-5xl">
            Help people
            <br />
            near you
          </h2>
          <div className="glass-dark relative mt-6 overflow-hidden rounded-[1.75rem] p-5">
            <span aria-hidden="true" className="pointer-events-none absolute -right-14 -top-16 h-48 w-48 rounded-full bg-urgent-500/25 blur-3xl" />
            <div className="relative flex items-start justify-between">
              <span className="flex h-12 w-12 items-center justify-center rounded-2xl bg-white text-urgent-600">
                <Stethoscope size={22} aria-hidden="true" />
              </span>
              <p className="text-right">
                <span className="block text-xs text-white/60">Step</span>
                <span className="num-display text-5xl">
                  1<span className="text-xl text-white/50">/3</span>
                </span>
              </p>
            </div>
            <p className="relative mt-4 text-lg font-medium">Before the ambulance arrives.</p>
            <ol className="relative mt-4 space-y-2.5 text-sm">
              {['Submit your details', 'An admin verifies you', 'Go online and get alerts'].map((label, index) => (
                <li key={label} className="flex items-center gap-2.5">
                  <span
                    className={`flex h-6 w-6 items-center justify-center rounded-full text-xs font-semibold tnum ${
                      index === 0 ? 'bg-sand-200 text-ink' : 'bg-white/12 text-white/70'
                    }`}
                  >
                    {index + 1}
                  </span>
                  <span className={index === 0 ? 'text-white' : 'text-white/65'}>{label}</span>
                </li>
              ))}
            </ol>
          </div>
        </div>

        <form onSubmit={submit} noValidate className="space-y-4" aria-label="Responder registration">
          {serverError && (
            <div ref={errorBoxRef}>
              <Notice tone="error" title="We couldn't submit your registration">
                {serverError}
              </Notice>
            </div>
          )}

          <FormCard number={1} title="About you">
            <Field id={fid('name')} label="Full name" error={errors.name}>
              {(props) => (
                <input {...props} className="field-input" autoComplete="name" value={values.name} onChange={(event) => update('name', event.target.value)} />
              )}
            </Field>

            <fieldset aria-describedby={errors.role ? fid('role-error') : undefined}>
              <legend className="field-label">I am a</legend>
              <div className="grid grid-cols-3 gap-2.5">
                {ROLES.map((option) => {
                  const checked = values.role === option.value;
                  const Icon = option.icon;
                  return (
                    <label
                      key={option.value}
                      className={`flex cursor-pointer flex-col items-center gap-2 rounded-2xl border-2 px-2 py-3.5 text-center text-sm font-semibold transition has-[:focus-visible]:outline-3 has-[:focus-visible]:outline-offset-2 has-[:focus-visible]:outline-info-500 ${
                        checked ? 'border-navy-800 bg-navy-50' : errors.role ? 'border-urgent-600 bg-urgent-50' : 'border-line bg-subtle hover:border-line-strong'
                      }`}
                    >
                      <input
                        id={fid(`role-${option.value.replace(/\s/g, '')}`)}
                        type="radio"
                        name="role"
                        value={option.value}
                        checked={checked}
                        onChange={() => update('role', option.value)}
                        className="sr-only"
                      />
                      <span className={`flex h-11 w-11 items-center justify-center rounded-full ${checked ? 'bg-navy-800 text-white' : 'bg-surface text-navy-700'}`}>
                        <Icon size={22} aria-hidden="true" />
                      </span>
                      <span className="leading-tight">{option.value}</span>
                    </label>
                  );
                })}
              </div>
              {errors.role && (
                <p id={fid('role-error')} className="field-error">
                  {errors.role}
                </p>
              )}
            </fieldset>
          </FormCard>

          <FormCard number={2} title="Credentials">
            <Field id={fid('qualification')} label="Qualification or training" hint={role?.qualificationHint ?? 'Your degree, course or training'} error={errors.qualification}>
              {(props) => <input {...props} className="field-input" value={values.qualification} onChange={(event) => update('qualification', event.target.value)} />}
            </Field>
            <div className="grid gap-4 sm:grid-cols-2">
              <Field id={fid('identity_id')} label={role?.idLabel ?? 'Student ID / Doctor ID'} hint={role?.idHint ?? 'The ID on your document'} error={errors.identity_id}>
                {(props) => <input {...props} className="field-input" value={values.identity_id} onChange={(event) => update('identity_id', event.target.value)} />}
              </Field>
              <Field id={fid('institution')} label={role?.institutionLabel ?? 'Institution or hospital'} hint="Where you work, study or trained" error={errors.institution}>
                {(props) => (
                  <input {...props} className="field-input" autoComplete="organization" value={values.institution} onChange={(event) => update('institution', event.target.value)} />
                )}
              </Field>
            </div>
          </FormCard>

          <FormCard number={3} title="Contact and sign-in">
            <div className="grid gap-4 sm:grid-cols-2">
              <Field id={fid('phone')} label="Phone" error={errors.phone}>
                {(props) => (
                  <input
                    {...props}
                    type="tel"
                    inputMode="tel"
                    autoComplete="tel"
                    className="field-input tnum"
                    placeholder="+91 98450 12345"
                    value={values.phone}
                    onChange={(event) => update('phone', event.target.value)}
                  />
                )}
              </Field>
              <Field id={fid('email')} label="Email" error={errors.email}>
                {(props) => (
                  <input {...props} type="email" inputMode="email" autoComplete="email" className="field-input" value={values.email} onChange={(event) => update('email', event.target.value)} />
                )}
              </Field>
            </div>
            <Field id={fid('password')} label="Password" hint="At least 8 characters" error={errors.password}>
              {(props) => (
                <div className="relative">
                  <input
                    {...props}
                    type={showPassword ? 'text' : 'password'}
                    autoComplete="new-password"
                    className="field-input pr-24"
                    value={values.password}
                    onChange={(event) => update('password', event.target.value)}
                  />
                  <button
                    type="button"
                    className="btn btn-ghost btn-sm absolute right-1.5 top-1/2 -translate-y-1/2"
                    onClick={() => setShowPassword((value) => !value)}
                    aria-pressed={showPassword}
                  >
                    {showPassword ? <EyeOff size={17} aria-hidden="true" /> : <Eye size={17} aria-hidden="true" />}
                    {showPassword ? 'Hide' : 'Show'}
                  </button>
                </div>
              )}
            </Field>
          </FormCard>

          <FormCard number={4} title="Verification document">
            <div>
              <p className="field-hint -mt-2 mb-3" id={fid('document-hint')}>
                Degree, registration certificate, student ID or training certificate. PDF, JPG or PNG, up to 5 MB.
              </p>
              <label
                className={`flex cursor-pointer items-center gap-3.5 rounded-2xl border-2 border-dashed p-4 transition has-[:focus-visible]:outline-3 has-[:focus-visible]:outline-offset-2 has-[:focus-visible]:outline-info-500 ${
                  errors.document ? 'border-urgent-600 bg-urgent-50' : file ? 'border-mint-500 bg-mint-50' : 'border-line-strong bg-subtle hover:border-ink-3'
                }`}
              >
                <span className={`flex h-12 w-12 shrink-0 items-center justify-center rounded-2xl ${file ? 'bg-mint-500 text-white' : 'bg-surface text-navy-700'}`}>
                  {file ? <Check size={22} strokeWidth={3} aria-hidden="true" /> : <FileUp size={22} aria-hidden="true" />}
                </span>
                <span className="min-w-0 flex-1">
                  <span id={fid('document-label')} className="block truncate font-semibold">
                    {file ? file.name : 'Upload verification document'}
                  </span>
                  <span className="block text-sm text-ink-3 tnum">{file ? formatBytes(file.size) : 'Tap to choose a file'}</span>
                </span>
                <span className="btn btn-light btn-sm pointer-events-none">{file ? 'Change' : 'Browse'}</span>
                <input
                  id={fid('document')}
                  type="file"
                  accept=".pdf,.jpg,.jpeg,.png,application/pdf,image/jpeg,image/png"
                  className="sr-only"
                  aria-label="Verification document"
                  aria-describedby={[fid('document-hint'), errors.document ? fid('document-error') : null].filter(Boolean).join(' ')}
                  aria-invalid={Boolean(errors.document)}
                  onChange={(event) => {
                    setFile(event.target.files?.[0] ?? null);
                    setErrors((current) => ({ ...current, document: undefined }));
                  }}
                />
              </label>
              {errors.document && (
                <p id={fid('document-error')} className="field-error">
                  {errors.document}
                </p>
              )}
            </div>
          </FormCard>

          <button type="submit" className="btn btn-dark btn-lg btn-block" disabled={submitting}>
            {submitting && <Spinner size={20} />}
            {submitting ? 'Submitting…' : 'Submit for verification'}
          </button>
          <p className="pb-2 text-center text-sm text-ink-3">
            Already registered?{' '}
            <Link to="/responder" className="font-semibold text-navy-700 underline underline-offset-2">
              Open your dashboard
            </Link>
          </p>
        </form>
      </div>
    </AppShell>
  );
}
