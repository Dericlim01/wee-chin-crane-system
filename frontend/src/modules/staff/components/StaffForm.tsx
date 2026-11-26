import { useEffect, useState, type FormEvent } from 'react';
import { api, ApiError, type FieldError } from '../../../shared/api/client';
import { formatApiError } from '../../../shared/api/errors';
import type { WorkerAccount } from '../../workers/workers.types';
import type { StaffMember } from '../staff.types';
import { StaffIcon } from './StaffIcon';
import '../staff-form.css';
export function StaffForm({
  member,
  roles,
  canWorkers,
  canAccounts,
  onSaved,
  onCancel,
  onAccessError,
}: {
  member: StaffMember | null;
  roles: readonly string[];
  canWorkers: boolean;
  canAccounts: boolean;
  onSaved: () => Promise<void>;
  onCancel: () => void;
  onAccessError: (error: Error) => void;
}) {
  const [values, setValues] = useState({
    displayName: member?.displayName ?? '',
    role: member?.role ?? 'worker',
    code: member?.code ?? '',
    active: member?.active ?? true,
    loginEnabled: member?.loginActive ?? true,
    loginMode: member?.accountId ? 'keep' : canWorkers ? 'none' : 'create',
    username: member?.username?.toLowerCase() ?? '',
    password: '',
    accountId: '',
  });
  const [busy, setBusy] = useState(false),
    [error, setError] = useState('');
  const [fields, setFields] = useState<FieldError[]>([]);
  const [accountSearch, setAccountSearch] = useState(''),
    [accounts, setAccounts] = useState<WorkerAccount[]>([]);
  const [accountError, setAccountError] = useState(''),
    [loadingAccounts, setLoadingAccounts] = useState(false),
    [retry, setRetry] = useState(0);
  useEffect(() => {
    if (values.loginMode !== 'existing') return;
    let cancelled = false;
    setLoadingAccounts(true);
    setAccountError('');
    const timer = window.setTimeout(() => {
      api<{ items: WorkerAccount[] }>(
        `/worker-accounts?search=${encodeURIComponent(accountSearch)}&pageSize=100&unlinked=true`,
      )
        .then((result) => {
          if (!cancelled) setAccounts(result.items);
        })
        .catch((e) => {
          if (!cancelled) {
            setAccountError(e.message);
            if (e instanceof ApiError && [401, 403].includes(e.status)) onAccessError(e);
          }
        })
        .finally(() => {
          if (!cancelled) setLoadingAccounts(false);
        });
    }, 200);
    return () => {
      cancelled = true;
      clearTimeout(timer);
    };
  }, [values.loginMode, accountSearch, retry]);
  function field(key: string) {
    const text = fields
      .filter((f) => f.field === key)
      .map((f) => f.message)
      .join(' ');
    return text ? <span className="field-error">{text}</span> : null;
  }
  function invalid(key: string) {
    return fields.some((f) => f.field === key);
  }
  const codeRequired =
    !!member?.workerId || (!member && values.role === 'worker') || values.loginMode === 'existing';
  async function save(event: FormEvent) {
    event.preventDefault();
    setBusy(true);
    setError('');
    setFields([]);
    try {
      await api(
        member ? `/staff/${encodeURIComponent(member.id)}` : '/staff',
        member ? 'PUT' : 'POST',
        {
          displayName: values.displayName,
          role: values.role,
          code: values.code,
          active: values.active,
          workerVersion: member?.workerVersion ?? null,
          loginMode: values.loginMode,
          loginEnabled: member?.workerId || values.code ? values.loginEnabled : true,
          ...(values.loginMode === 'create'
            ? { username: values.username.trim().toLowerCase(), password: values.password }
            : {}),
          ...(values.loginMode === 'keep' && values.password ? { password: values.password } : {}),
          ...(values.loginMode === 'existing' ? { accountId: values.accountId } : {}),
        },
      );
      await onSaved();
    } catch (e) {
      setError(formatApiError(e));
      if (e instanceof ApiError) {
        setFields(e.fields);
        if ([401, 403].includes(e.status)) onAccessError(e);
      }
    } finally {
      setBusy(false);
    }
  }
  return (
    <section className="panel staff-editor">
      <div className="staff-editor-heading">
        <span className="staff-editor-mark">
          <StaffIcon name="staff" />
        </span>
        <h2>{member ? 'Edit staff' : 'Add staff'}</h2>
      </div>
      {error && (
        <div role="alert" className="notice error">
          {error} Entered values are preserved.
        </div>
      )}
      <form onSubmit={(e) => void save(e)}>
        <fieldset disabled={busy}>
          <div
            className={`form-grid staff-editor-grid${!canWorkers ? ' staff-editor-no-code' : ''}`}
          >
            <label className="staff-name-field">
              <span>
                <span className="required-marker">*</span> Name
              </span>
              <input
                required
                maxLength={100}
                value={values.displayName}
                onChange={(e) => setValues({ ...values, displayName: e.target.value })}
                aria-invalid={invalid('displayName')}
              />
              {field('displayName')}
            </label>
            <label className="staff-role-field">
              <span>
                <span className="required-marker">*</span> Role
              </span>
              <select
                required
                value={values.role}
                onChange={(e) =>
                  setValues({
                    ...values,
                    role: e.target.value,
                    loginMode:
                      e.target.value !== 'worker' && values.loginMode === 'none'
                        ? 'create'
                        : values.loginMode,
                  })
                }
              >
                {roles
                  .filter((role) => canAccounts || role === 'worker')
                  .map((role) => (
                    <option key={role}>{role}</option>
                  ))}
              </select>
              {field('role')}
            </label>
            {canWorkers && (
              <label className="staff-code-field">
                <span>{codeRequired && <span className="required-marker">*</span>} Staff code</span>
                <input
                  required={codeRequired}
                  maxLength={64}
                  value={values.code}
                  onChange={(e) => setValues({ ...values, code: e.target.value })}
                  aria-invalid={invalid('code')}
                />
                <small className="help">Used for job assignments. Optional for other roles.</small>
                {field('code')}
              </label>
            )}
            <label className="check staff-toggle staff-active-control">
              <span className="staff-checkbox">
                <input
                  type="checkbox"
                  checked={values.active}
                  onChange={(e) => setValues({ ...values, active: e.target.checked })}
                />
                <StaffIcon name="check" />
              </span>
              <span>Staff active</span>
            </label>
            {!member?.accountId && canAccounts && (
              <label>
                Sign-in access
                <select
                  value={values.loginMode}
                  onChange={(e) =>
                    setValues({ ...values, loginMode: e.target.value, password: '', accountId: '' })
                  }
                >
                  {values.role === 'worker' && canWorkers && (
                    <option value="none">Not enabled</option>
                  )}
                  <option value="create">Create sign-in details</option>
                  {canWorkers && <option value="existing">Link existing sign-in</option>}
                </select>
                {field('loginMode')}
              </label>
            )}
            {values.loginMode === 'existing' && (
              <>
                <label>
                  Search existing sign-ins
                  <input value={accountSearch} onChange={(e) => setAccountSearch(e.target.value)} />
                </label>
                <label>
                  <span>
                    <span className="required-marker">*</span> Existing sign-in
                  </span>
                  <select
                    required
                    value={values.accountId}
                    disabled={loadingAccounts || !!accountError}
                    onChange={(e) => setValues({ ...values, accountId: e.target.value })}
                  >
                    <option value="">{loadingAccounts ? 'Loading…' : 'Choose a sign-in'}</option>
                    {values.accountId && !accounts.some((a) => a.id === values.accountId) && (
                      <option value={values.accountId}>Selected sign-in</option>
                    )}
                    {accounts.map((a) => (
                      <option key={a.id} value={a.id}>
                        {a.displayName} ({a.username})
                      </option>
                    ))}
                  </select>
                  {field('accountId')}
                </label>
              </>
            )}
            {['create', 'keep'].includes(values.loginMode) && (
              <>
                <label className="staff-username-field">
                  <span>
                    {values.loginMode === 'create' && <span className="required-marker">*</span>}{' '}
                    Username
                  </span>
                  <input
                    required
                    pattern="[a-zA-Z0-9._-]{3,50}"
                    maxLength={50}
                    autoComplete="off"
                    autoCapitalize="none"
                    spellCheck={false}
                    readOnly={values.loginMode === 'keep'}
                    value={values.username}
                    onChange={(e) =>
                      setValues({ ...values, username: e.target.value.toLowerCase() })
                    }
                    aria-invalid={invalid('username')}
                  />
                  {field('username')}
                </label>
                <label className="staff-password-field">
                  <span>
                    {values.loginMode === 'create' && <span className="required-marker">*</span>}{' '}
                    {values.loginMode === 'keep' ? 'New password (optional)' : 'Initial password'}
                  </span>
                  <input
                    type="password"
                    required={values.loginMode === 'create'}
                    minLength={12}
                    maxLength={72}
                    autoComplete="new-password"
                    value={values.password}
                    onChange={(e) => setValues({ ...values, password: e.target.value })}
                    aria-invalid={invalid('password')}
                  />
                  {field('password')}
                </label>
              </>
            )}
            {values.loginMode !== 'none' && (!!member?.workerId || !!values.code) && (
              <label className="check staff-toggle staff-login-control">
                <span className="staff-checkbox">
                  <input
                    type="checkbox"
                    checked={values.loginEnabled}
                    onChange={(e) => setValues({ ...values, loginEnabled: e.target.checked })}
                  />
                  <StaffIcon name="check" />
                </span>
                <span>Sign-in enabled</span>
              </label>
            )}
          </div>
          {accountError && (
            <div className="notice error" role="alert">
              {accountError}{' '}
              <button type="button" onClick={() => setRetry((v) => v + 1)}>
                Retry sign-ins
              </button>
            </div>
          )}
          {values.loginMode !== 'none' && (
            <p className="help staff-password-help">
              Passwords need at least 12 characters and at most 72 UTF-8 bytes. Inactive staff
              cannot sign in.
            </p>
          )}
          <div className="actions staff-form-actions">
            <button
              className="primary"
              disabled={values.loginMode === 'existing' && (loadingAccounts || !!accountError)}
            >
              <StaffIcon name={member ? 'check' : 'plus'} />
              {busy ? 'Saving…' : member ? 'Save changes' : 'Create staff'}
            </button>
            <button type="button" onClick={onCancel}>
              Cancel
            </button>
          </div>
        </fieldset>
      </form>
    </section>
  );
}
