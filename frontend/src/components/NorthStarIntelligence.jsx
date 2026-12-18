import { useLayoutEffect, useRef } from 'react';
import gsap from 'gsap';
import { ScrollTrigger } from 'gsap/ScrollTrigger';
import { ArrowRight, Check, Crown, Lock, Sparkle } from './icons';
import { getProFeatureIcon } from './ProStudioIcons';
import { useCardPointerFx } from '../lib/proMotion';
import '../styles/northstar-intelligence.css';

export const AI_FEATURES = [
  {
    key: 'ai_summarization',
    tool: 'summarize',
    name: 'PDF Summarization',
    description: 'Turn long PDFs into clear takeaways, tuned to the way you need to read.',
    pricingDescription: 'Intelligent document insights.',
    action: 'Unlock AI Summarization',
    highlights: ['Smart summaries', 'Key insights', 'Source-grounded takeaways', 'Concise, detailed & executive styles'],
    theme: 'blue',
    font: 'space',
    Illustration: SummaryIllustration,
  },
  {
    key: 'ai_notes',
    tool: 'notes',
    name: 'AI Notes',
    description: 'Transform dense documents into structured notes ready for a focused review.',
    pricingDescription: 'Structured learning assistance.',
    action: 'Unlock AI Notes',
    highlights: ['Topic-wise notes', 'Important definitions', 'Key concepts', 'Quick revision'],
    theme: 'purple',
    font: 'outfit',
    Illustration: NotesIllustration,
  },
  {
    key: 'ai_mcq_generator',
    tool: 'mcq',
    name: 'MCQ Generator',
    description: 'Build a source-grounded quiz and check your understanding as you go.',
    pricingDescription: 'Personalized practice quizzes.',
    action: 'Unlock MCQ Generator',
    highlights: ['AI-generated questions', 'Easy, medium & hard', 'Interactive quizzes', 'Instant scores & explanations'],
    theme: 'emerald',
    font: 'sora',
    Illustration: McqIllustration,
  },
];

function SummaryIllustration() {
  return (
    <div className="nsi-art nsi-art--summary" aria-hidden="true">
      <div className="nsi-summary-stack">
        <div className="nsi-summary-page nsi-summary-page--back nsi-paper">
          <span className="nsi-art-caption">SOURCE PDF · 24 PAGES</span>
          <i /><i /><i /><i /><i /><i />
        </div>
        <div className="nsi-summary-page nsi-summary-page--front nsi-paper">
          <span className="nsi-art-caption">DOCUMENT</span>
          <i /><i /><i /><i /><i />
        </div>
        <div className="nsi-summary-output nsi-paper">
          <span className="nsi-summary-spark">✦</span>
          <span className="nsi-art-caption">KEY INSIGHTS</span>
          <i /><i /><i />
          <span className="nsi-summary-tag">3 min read</span>
        </div>
      </div>
    </div>
  );
}

function NotesIllustration() {
  return (
    <div className="nsi-art nsi-art--notes" aria-hidden="true">
      <div className="nsi-notebook">
        <div className="nsi-notebook__back" />
        <div className="nsi-notebook__page">
          <span className="nsi-art-caption">CHAPTER NOTES</span>
          <i className="nsi-note-highlight" />
          <i /><i /><i className="nsi-note-short" />
          <i className="nsi-note-highlight nsi-note-highlight--small" />
          <i /><i className="nsi-note-short" />
          <span className="nsi-note-check"><Check size={13} /></span>
        </div>
        <div className="nsi-notebook__cover">
          <span className="nsi-cover-mark">N</span>
          <span>STUDY<br />EDITION</span>
        </div>
        <div className="nsi-pen"><i /></div>
      </div>
    </div>
  );
}

function McqIllustration() {
  return (
    <div className="nsi-art nsi-art--mcq" aria-hidden="true">
      <div className="nsi-quiz-card nsi-quiz-card--back">
        <span className="nsi-art-caption">QUESTION 02</span>
        <i /><i className="nsi-quiz-line-short" />
        <span className="nsi-quiz-option"><b>A</b><i /></span>
        <span className="nsi-quiz-option"><b>B</b><i /></span>
      </div>
      <div className="nsi-quiz-card nsi-quiz-card--front">
        <span className="nsi-art-caption">QUESTION 01 <b>01 / 03</b></span>
        <i /><i className="nsi-quiz-line-short" />
        <span className="nsi-quiz-option"><b>A</b><i /></span>
        <span className="nsi-quiz-option nsi-quiz-option--correct">
          <b>B</b><i /><Check className="nsi-quiz-check" size={13} />
        </span>
        <span className="nsi-quiz-option"><b>C</b><i /></span>
      </div>
      <span className="nsi-quiz-score"><Check size={13} /> Correct</span>
    </div>
  );
}

function IntelligenceCard({ item, feature, catalogLoaded, isPro, isVerified, onUnlock, onOpen, pointerFx }) {
  const Icon = getProFeatureIcon(item.key);
  const Illustration = item.Illustration;
  const available = Boolean(feature?.implemented && feature?.enabled && feature?.route);
  const action = () => {
    if (!available) return;
    if (!isPro) onUnlock(feature);
    else onOpen(feature);
  };

  return (
    <article
      className={`nsi-card nsi-card--${item.theme}`}
      data-nsi-card={item.theme}
      {...pointerFx}
    >
      <div className="nsi-card__topline">
        <span className="nsi-card__icon"><Icon size={18} /></span>
        <span className={`nsi-card__status ${available ? '' : 'nsi-card__status--pending'}`}>
          {available
            ? <><Lock size={11} /> PRO EXCLUSIVE</>
            : !catalogLoaded && !feature ? 'CHECKING AVAILABILITY' : 'RELEASE PENDING'}
        </span>
      </div>
      <Illustration />
      <div className="nsi-card__content">
        <h3 className={`nsi-card__title nsi-font--${item.font}`}>{item.name}</h3>
        <p className="nsi-card__description">{item.description}</p>
        <ul className="nsi-card__highlights">
          {item.highlights.map((highlight) => <li key={highlight}><Check size={14} />{highlight}</li>)}
        </ul>
      </div>
      {available ? (
        <button
          type="button"
          className="nsi-card__button"
          data-magnetic=""
          onClick={action}
        >
          {!isPro ? item.action : isVerified ? 'Open AI Tool' : 'Verify email to continue'}
          <ArrowRight size={15} />
        </button>
      ) : (
        <button type="button" className="nsi-card__button nsi-card__button--disabled" disabled>
          {!catalogLoaded && !feature ? 'Checking AI availability…' : 'AI feature not available yet'}
        </button>
      )}
    </article>
  );
}

export default function NorthStarIntelligence({
  features = [],
  catalogLoaded = false,
  isPro,
  isVerified,
  onUnlock,
  onOpen,
}) {
  const root = useRef(null);
  const pointerFx = useCardPointerFx();

  useLayoutEffect(() => {
    const element = root.current;
    if (!element || navigator.connection?.saveData) return undefined;
    gsap.registerPlugin(ScrollTrigger);
    const media = gsap.matchMedia();
    media.add({
      motion: '(prefers-reduced-motion: no-preference)',
      desktop: '(min-width: 768px) and (hover: hover) and (pointer: fine)',
    }, ({ conditions }) => {
      if (!conditions.motion) return undefined;
      const desktop = conditions.desktop;
      const context = gsap.context(() => {
        gsap.fromTo(element.querySelector('[data-nsi-heading]'),
          { yPercent: 110, clipPath: 'inset(0 0 100% 0)' },
          {
            yPercent: 0,
            clipPath: 'inset(0 0 0% 0)',
            duration: desktop ? 0.8 : 0.34,
            ease: 'power3.out',
            scrollTrigger: {
              trigger: element.querySelector('.nsi-heading-mask'),
              start: 'top 92%',
              end: 'top 48%',
              scrub: desktop ? 0.65 : false,
              once: !desktop,
            },
          });

        element.querySelectorAll('[data-nsi-card]').forEach((card) => {
          const illustration = card.querySelector('.nsi-art');
          const scrollTrigger = {
            trigger: card,
            start: 'top 92%',
            end: 'center 58%',
            scrub: desktop ? 0.65 : false,
            once: !desktop,
          };
          if (card.dataset.nsiCard === 'blue') {
            gsap.fromTo(illustration.querySelectorAll('.nsi-paper'),
              { y: desktop ? 34 : 18, opacity: 0.65 },
              { y: 0, opacity: 1, duration: desktop ? 1 : 0.32, stagger: 0.12, ease: 'power2.out', scrollTrigger });
          } else if (card.dataset.nsiCard === 'purple') {
            gsap.fromTo(illustration.querySelector('.nsi-notebook__cover'),
              { x: desktop ? -14 : -8, rotateY: desktop ? -5 : -2, opacity: 0.68 },
              { x: 0, rotateY: 0, opacity: 1, duration: desktop ? 1 : 0.34, ease: 'power2.out', scrollTrigger });
            gsap.fromTo(illustration.querySelectorAll('.nsi-notebook__page > i, .nsi-note-check'),
              { x: desktop ? 12 : 6, opacity: 0.3 },
              { x: 0, opacity: 1, duration: desktop ? 1 : 0.34, stagger: 0.07, ease: 'power2.out', scrollTrigger });
          } else {
            gsap.fromTo(illustration.querySelectorAll('.nsi-quiz-card'),
              { y: desktop ? 28 : 16, rotateY: desktop ? -4 : -2, opacity: 0.55 },
              { y: 0, rotateY: 0, opacity: 1, duration: desktop ? 1 : 0.34, stagger: 0.16, ease: 'power2.out', scrollTrigger });
            gsap.fromTo(illustration.querySelectorAll('.nsi-quiz-check, .nsi-quiz-score'),
              { scale: 0.55, opacity: 0 },
              { scale: 1, opacity: 1, duration: desktop ? 0.55 : 0.28, stagger: 0.16, ease: 'back.out(1.7)', scrollTrigger });
          }
        });
      }, element);
      return () => context.revert();
    }, element);
    return () => media.revert();
  }, []);

  const featureByKey = new Map(features.map((feature) => [feature.key, feature]));

  return (
    <section ref={root} className="nsi-section" aria-labelledby="nsi-title">
      <header className="nsi-header">
        <div className="nsi-header__eyebrow"><Sparkle size={14} /> NORTHSTAR INTELLIGENCE</div>
        <span className="nsi-exclusive"><Crown size={12} /> PRO EXCLUSIVE</span>
        <h2 id="nsi-title" className="nsi-heading-mask">
          <span data-nsi-heading="">WORK SMARTER WITH AI.</span>
        </h2>
        <p>Read less. Learn faster. Unlock more from your documents.</p>
      </header>
      <div className="nsi-grid" aria-label="NorthStar Intelligence AI tools">
        {AI_FEATURES.map((item) => (
          <IntelligenceCard
            key={item.key}
            item={item}
            feature={featureByKey.get(item.key)}
            catalogLoaded={catalogLoaded}
            isPro={isPro}
            isVerified={isVerified}
            onUnlock={onUnlock}
            onOpen={onOpen}
            pointerFx={pointerFx}
          />
        ))}
      </div>
    </section>
  );
}

export function IntelligencePlanSummary({ features = [], catalogLoaded = false }) {
  const featureByKey = new Map(features.map((feature) => [feature.key, feature]));
  return (
    <section className="nsi-plan" aria-labelledby="nsi-plan-title">
      <div className="nsi-plan__head">
        <div>
          <span className="nsi-plan__eyebrow"><Sparkle size={11} /> AI POWERED</span>
          <h3 id="nsi-plan-title">NORTHSTAR INTELLIGENCE</h3>
        </div>
        <Crown size={19} aria-hidden="true" />
      </div>
      <ul className="nsi-plan__list">
        {AI_FEATURES.map((item) => {
          const feature = featureByKey.get(item.key);
          const available = Boolean(feature?.implemented && feature?.enabled && feature?.route);
          const Icon = getProFeatureIcon(item.key);
          return (
            <li className={`nsi-plan__item nsi-plan__item--${item.theme}`} key={item.key}>
              <span className="nsi-plan__icon"><Icon size={16} /></span>
              <span className="nsi-plan__copy">
                <strong>{item.name}</strong>
                <small>{item.pricingDescription}</small>
              </span>
              <span className={`nsi-plan__availability ${available ? '' : 'nsi-plan__availability--pending'}`}>
                {available ? 'Included' : !catalogLoaded && !feature ? 'Checking…' : 'Unavailable'}
              </span>
            </li>
          );
        })}
      </ul>
    </section>
  );
}
