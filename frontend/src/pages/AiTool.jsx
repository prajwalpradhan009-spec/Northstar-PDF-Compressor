import { useEffect, useRef, useState } from 'react';
import { Link } from 'react-router-dom';
import { getProFeatureIcon } from '../components/ProStudioIcons';
import { CheckCircle2, Crown, Download } from '../components/icons';
import { useAuth } from '../context/AuthContext';
import { useSubscription } from '../context/SubscriptionContext';
import { useToast } from '../context/ToastContext';
import { generateAi } from '../lib/api';
import { downloadBlob, formatBytes } from '../lib/format';
import { useCardPointerFx, useProScrollAnimations } from '../lib/proMotion';
import '../styles/ai-studio.css';

const tools = {
  summarize: { key: 'ai_summarization', name: 'AI Summarization', action: 'Generate summary', output: 'Summary', choices: ['concise', 'detailed', 'executive'] },
  notes: { key: 'ai_notes', name: 'AI Notes', action: 'Generate notes', output: 'Study notes' },
  mcq: { key: 'ai_mcq_generator', name: 'AI MCQ Generator', action: 'Generate questions', output: 'Practice questions', choices: ['easy', 'medium', 'hard'] },
};
const progress = { uploading: 'Uploading PDF…', reading: 'Reading PDF text…', generating: 'Generating with AI…' };

function resultSections(tool, result) {
  if (tool === 'summarize') return [
    { text: result.summary }, { title: 'Key takeaways', bullets: result.takeaways },
  ];
  if (tool === 'notes') return [
    ...result.sections.map(section => ({ title: section.heading, bullets: section.bullets })),
    { title: 'Key concepts', bullets: result.keyConcepts },
    { title: 'Definitions', terms: result.definitions },
  ];
  return result.questions.map((q, i) => ({
    title: (i + 1) + '. ' + q.question,
    choices: q.options.map((option, index) => String.fromCharCode(65 + index) + '. ' + option),
    answer: 'Correct answer · ' + q.answer + '. ' + q.options[q.answer.charCodeAt(0) - 65],
    text: q.explanation,
  }));
}

function asText(sections) {
  return sections.map(s => [
    s.title, ...(s.bullets || []).map(b => '• ' + b), ...(s.choices || []),
    ...(s.terms || []).map(t => t.term + ' — ' + t.definition), s.answer, s.text,
  ].filter(Boolean).join('\n')).join('\n\n');
}

export default function AiTool({ tool }) {
  const meta = tools[tool];
  const Icon = getProFeatureIcon(meta.key);
  const { user, isAuthenticated, isVerified, loading } = useAuth();
  const { proFeatures, catalog, isPro, openUpgradeModal, refreshCatalog } = useSubscription();
  const { success, error: toastError } = useToast();
  const feature = proFeatures.find(f => f.key === meta.key);
  const [file, setFile] = useState(null);
  const [choice, setChoice] = useState(tool === 'mcq' ? 'medium' : 'concise');
  const [phase, setPhase] = useState('');
  const [failure, setFailure] = useState('');
  const [output, setOutput] = useState(null);
  const [quizAnswers, setQuizAnswers] = useState({});
  const root = useRef(null);
  const resultRef = useRef(null);
  const request = useRef(null);
  const pointer = useCardPointerFx();
  const allowed = Boolean(isPro && isAuthenticated && isVerified && feature?.enabled && feature?.implemented);
  useProScrollAnimations(root, [allowed, loading]);
  useEffect(() => { document.title = meta.name + ' — NorthStar Pro'; }, [meta]);
  useEffect(() => {
    setOutput(null); setFile(null); setFailure(''); setPhase(''); setQuizAnswers({});
    return () => { request.current?.abort(); request.current = null; };
  }, [user?.id, allowed]);
  useEffect(() => {
    if (output) resultRef.current?.scrollIntoView({ block: 'start', behavior: window.matchMedia('(prefers-reduced-motion: reduce)').matches ? 'instant' : 'smooth' });
  }, [output]);

  async function run(event) {
    event.preventDefault();
    if (!allowed || !file || request.current) return;
    const controller = new AbortController();
    request.current = controller;
    setPhase('uploading'); setFailure(''); setOutput(null);
    setQuizAnswers({});
    const form = new FormData();
    form.append('files', file);
    if (meta.choices) form.append(tool === 'mcq' ? 'difficulty' : 'style', choice);
    try {
      const data = await generateAi(tool, form, controller.signal, setPhase);
      if (!controller.signal.aborted) setOutput(data);
    } catch (err) {
      if (!controller.signal.aborted) setFailure(err instanceof TypeError ? 'Connection interrupted. Please retry.' : err.message);
    } finally {
      if (request.current === controller) { request.current = null; setPhase(''); }
    }
  }
  const sections = output ? resultSections(tool, output.result) : [];
  async function copy() {
    try { await navigator.clipboard.writeText(asText(sections)); success('Copied to clipboard.'); }
    catch { toastError('Clipboard access is unavailable. Download the text instead.'); }
  }

  return (
    <div ref={root} data-surface="silver" className="ns-saas-page account-workspace page page--top ai-studio">
      <Link to="/pro-tools" className="ai-back">← Pro Studio</Link>
      <header className="ai-header" data-pro-section="" {...pointer}>
        <span className="ns-premium-pill"><Crown size={12} /> NorthStar Pro</span>
        <div className="ai-title"><Icon size={36} /><h1 data-pro-reveal="heading">{meta.name}</h1></div>
        {feature && <p>{feature.description}</p>}
      </header>
      <section className="ai-panel" aria-label="PDF generation" data-pro-section="">
        {loading ? <p role="status">Checking access…</p> : !catalog ? (
          <><p>Waiting for the tool catalog.</p><button className="ns-btn-pro" onClick={() => refreshCatalog()}>Reload catalog</button></>
        ) : !feature?.enabled ? <p>This tool is currently unavailable.</p> : !isAuthenticated ? (
          <Link className="ns-btn-pro" to="/signin" state={{ from: '/pro-tools/' + tool }}>Sign in to use {meta.name}</Link>
        ) : !isVerified ? <Link className="ns-btn-pro" to="/verify-email">Verify your email</Link> : !isPro ? (
          <button className="ns-btn-pro" onClick={() => openUpgradeModal(feature)}>Unlock with Pro</button>
        ) : (
          <form onSubmit={run}>
            <fieldset disabled={Boolean(phase)}>
              <label className="ai-label" htmlFor="ai-file">Source PDF</label>
              <input id="ai-file" required type="file" accept=".pdf,application/pdf" onChange={e => { setFile(e.target.files?.[0] || null); setOutput(null); setFailure(''); }} />
              <p className="ai-hint">{file ? formatBytes(file.size) + ' · ' : ''}Generation sends selectable PDF text to the studio’s AI provider.</p>
              {meta.choices && <><label className="ai-label" htmlFor="ai-option">{tool === 'mcq' ? 'Question difficulty' : 'Summary style'}</label>
                <select id="ai-option" value={choice} onChange={e => { setChoice(e.target.value); setOutput(null); setFailure(''); }}>
                  {meta.choices.map(value => <option key={value} value={value}>{value[0].toUpperCase() + value.slice(1)}</option>)}
                </select></>}
              <button className="ns-btn-pro" type="submit" disabled={!file || Boolean(phase)}><Icon size={17} />{failure ? 'Retry generation' : meta.action}</button>
            </fieldset>
            {phase && <div className="ai-progress" role="status"><span className="spinner" aria-hidden="true" />{progress[phase]}</div>}
            {failure && <p role="alert" className="ai-error">{failure}</p>}
          </form>
        )}
      </section>
      {allowed && output && <article ref={resultRef} className="ai-panel ai-result" aria-label={meta.output}>
        <div className="ai-result-head"><h2>{meta.output}</h2><div className="ai-actions">
          <button className="ns-btn-pro ns-btn-pro--outline ns-btn-pro--sm" onClick={copy}>Copy</button>
          <button className="ns-btn-pro ns-btn-pro--sm" onClick={() => downloadBlob(new Blob([asText(sections)], { type: 'text/plain;charset=utf-8' }), file.name.replace(/\.pdf$/i, '') + '-' + tool + '.txt')}><Download size={14} /> Download .txt</button>
        </div></div>
        {output.emptyPages > 0 && <p className="ai-hint">Pages without readable text were skipped ({output.emptyPages}).</p>}
        {tool === 'mcq' ? (
          <>
            <p className="ai-quiz-score" role="status">
              {Object.keys(quizAnswers).length === output.result.questions.length
                ? `Quiz complete · ${Object.entries(quizAnswers).filter(([index, answer]) => answer === output.result.questions[index].answer.charCodeAt(0) - 65).length} / ${output.result.questions.length} correct`
                : `${Object.keys(quizAnswers).length} of ${output.result.questions.length} answered`}
            </p>
            {output.result.questions.map((question, questionIndex) => {
              const selected = quizAnswers[questionIndex];
              const correctIndex = question.answer.charCodeAt(0) - 65;
              return (
                <section className="ai-quiz-question" key={questionIndex}>
                  <h3>{questionIndex + 1}. {question.question}</h3>
                  <div className="ai-quiz-options" role="group" aria-label={`Answers for question ${questionIndex + 1}`}>
                    {question.options.map((option, optionIndex) => {
                      const correct = optionIndex === correctIndex;
                      const chosen = selected === optionIndex;
                      return (
                        <button
                          type="button"
                          className={`ai-quiz-option${selected !== undefined && correct ? ' ai-quiz-option--correct' : ''}${chosen && !correct ? ' ai-quiz-option--incorrect' : ''}`}
                          key={optionIndex}
                          aria-pressed={chosen}
                          disabled={selected !== undefined}
                          onClick={() => setQuizAnswers((answers) => ({ ...answers, [questionIndex]: optionIndex }))}
                        >
                          <span className="ai-quiz-option__letter">{String.fromCharCode(65 + optionIndex)}</span>
                          <span>{option}</span>
                          {selected !== undefined && correct && <CheckCircle2 size={17} aria-label="Correct answer" />}
                          {chosen && !correct && <span className="ai-quiz-option__wrong" aria-label="Your answer was incorrect">×</span>}
                        </button>
                      );
                    })}
                  </div>
                  {selected !== undefined && (
                    <div className={`ai-quiz-feedback${selected === correctIndex ? ' ai-quiz-feedback--correct' : ' ai-quiz-feedback--incorrect'}`} role="status">
                      <strong>{selected === correctIndex ? 'Correct' : 'Not quite'}</strong>
                      <p>{question.explanation}</p>
                    </div>
                  )}
                </section>
              );
            })}
          </>
        ) : sections.map((s, i) => <section key={i}>
          {s.title && <h3>{s.title}</h3>}
          {s.bullets && <ul>{s.bullets.map((b, j) => <li key={j}>{b}</li>)}</ul>}
          {s.terms && <dl>{s.terms.map((t, j) => <div key={j}><dt>{t.term}</dt><dd>{t.definition}</dd></div>)}</dl>}
          {s.text && <p>{s.text}</p>}
        </section>)}
      </article>}
    </div>
  );
}
