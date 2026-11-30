import { useId, useRef, useState } from 'react';
import { ArrowRight, Check, Plus } from 'lucide-react';
import { BottomBar, Spinner } from '../../components/ui.jsx';
import { api } from '../../lib/api.js';
import StepLayout from './StepLayout.jsx';

const MAX_LENGTH = 240;
const MIN_LENGTH = 3;
const QUICK_WORDS = ['Choking', 'Seizure / fits', 'Allergic reaction', 'Fall from height', 'Snake or dog bite', 'Heavy bleeding', 'Difficulty breathing', 'Pregnancy emergency'];

/** "Other" alerts need a short description right after sending. It is not re-broadcast. */
export default function DescribeStep({ emergency, headingRef, onDone }) {
  const [text, setText] = useState('');
  const [error, setError] = useState(null);
  const [saving, setSaving] = useState(false);
  const inputRef = useRef(null);
  const fieldId = useId();
  const hintId = useId();
  const errorId = useId();

  function addWord(word) {
    setText((current) => {
      const base = current.trim();
      return (base ? `${base}, ${word.toLowerCase()}` : word).slice(0, MAX_LENGTH);
    });
    setError(null);
    inputRef.current?.focus();
  }

  async function submit(event) {
    event.preventDefault();
    const trimmed = text.trim();
    if (trimmed.length < MIN_LENGTH) {
      setError('Please describe what is happening in at least 3 characters.');
      inputRef.current?.focus();
      return;
    }
    setSaving(true);
    setError(null);
    try {
      const { emergency: updated } = await api(`/api/emergencies/${emergency.id}/description`, {
        method: 'PATCH',
        body: { description: trimmed },
      });
      onDone(updated);
    } catch (requestError) {
      setError(requestError.message);
      setSaving(false);
    }
  }

  return (
    <StepLayout
      title={["What's", 'happening?']}
      headingRef={headingRef}
      titleId="describe-title"
      aside={
        <div className="flex items-center gap-3" role="status">
          <span className="flex h-11 w-11 shrink-0 items-center justify-center rounded-[0.95rem] bg-mint-500 text-white">
            <Check size={20} strokeWidth={3} aria-hidden="true" />
          </span>
          <p className="text-sm text-ink-2">
            <span className="block font-medium text-ink">Alert sent</span>
            Alert <span className="tnum">#{emergency.id}</span> is live.
          </p>
        </div>
      }
    >
    <form onSubmit={submit} noValidate aria-labelledby="describe-title" className="space-y-4">
      <p id={hintId} className="text-ink-2">
        A few words help responders know what to bring. This is required.
      </p>

      <div className="card rounded-[1.9rem] p-4">
        <label htmlFor={fieldId} className="field-label">
          Describe the emergency
        </label>
        <textarea
          ref={inputRef}
          id={fieldId}
          className="field-input"
          rows={3}
          required
          maxLength={MAX_LENGTH}
          value={text}
          onChange={(event) => {
            setText(event.target.value.slice(0, MAX_LENGTH));
            if (error) setError(null);
          }}
          placeholder="e.g. Child choking, can't speak"
          aria-invalid={Boolean(error)}
          aria-describedby={`${hintId} ${error ? errorId : ''}`}
          autoFocus
        />
        <div className="mt-1 flex justify-between gap-3 text-xs font-semibold text-ink-3">
          <span>At least 3 characters</span>
          <span className="tnum">
            {text.length} / {MAX_LENGTH}
          </span>
        </div>
        {error && (
          <p id={errorId} className="field-error" role="alert">
            {error}
          </p>
        )}
      </div>

      <fieldset className="card rounded-[1.9rem] p-4">
        <legend className="mb-2.5 text-sm font-semibold text-ink-2">Quick add</legend>
        <div className="flex flex-wrap gap-2">
          {QUICK_WORDS.map((word) => (
            <button key={word} type="button" className="btn btn-soft btn-sm" onClick={() => addWord(word)}>
              <Plus size={15} aria-hidden="true" />
              {word}
            </button>
          ))}
        </div>
      </fieldset>

      <BottomBar>
        <button type="submit" className="btn btn-dark btn-lg btn-block" disabled={saving}>
          {saving && <Spinner size={20} />}
          {saving ? 'Sharing…' : 'Share with responders'}
          {!saving && <ArrowRight size={20} aria-hidden="true" />}
        </button>
      </BottomBar>
    </form>
    </StepLayout>
  );
}
